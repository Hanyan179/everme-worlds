//! A resolved, pinned destination and bounded requests. Never use the application's general client.

mod resolver;

use std::{
    collections::BTreeSet,
    net::{IpAddr, SocketAddr},
    time::Duration,
};

use axum::http::StatusCode;
use reqwest::{
    Client, Method, Url,
    header::{HeaderMap, HeaderValue},
};
use serde_json::Value;

use super::{
    super::{
        AiCredentialMode, AiProtocol, StoredProvider, aad, decrypt_secret, normalize_url, valid_env_name,
    },
    Failure,
};

pub(super) const MAX_BYTES: usize = 1024 * 1024;
const ENV_KEYS: &[&str] = &[
    "OPENAI_API_KEY",
    "ANTHROPIC_API_KEY",
    "GEMINI_API_KEY",
    "DEEPSEEK_API_KEY",
    "DASHSCOPE_API_KEY",
    "DASHSCOPE_INTL_API_KEY",
    "MOONSHOT_API_KEY",
    "ZHIPU_API_KEY",
    "ZAI_API_KEY",
    "XAI_API_KEY",
    "OPENROUTER_API_KEY",
    "SILICONFLOW_API_KEY",
    "ARK_API_KEY",
];

// No Debug/Serialize implementation; plaintext is kept only for this operation.
struct Secret(Vec<u8>);

impl Drop for Secret {
    fn drop(&mut self) {
        self.0.fill(0);
    }
}

fn credential(provider: &StoredProvider) -> Result<Secret, Failure> {
    let missing = Failure::new("ai_credential_missing", StatusCode::BAD_REQUEST);
    let secret = match provider.credential.mode {
        AiCredentialMode::None => return Ok(Secret(Vec::new())),
        AiCredentialMode::Env => {
            let name = provider.credential.env_var.as_deref().ok_or(missing)?;
            if !valid_env_name(name)
                || !(ENV_KEYS.contains(&name)
                    || name.strip_prefix("AI_PROVIDER_").is_some_and(|suffix| !suffix.is_empty()))
            {
                return Err(Failure::new("ai_env_reference_blocked", StatusCode::BAD_REQUEST));
            }
            Secret(std::env::var(name).map_err(|_| missing)?.into_bytes())
        }
        AiCredentialMode::Stored => {
            let encrypted = provider.credential.encrypted_api_key.as_ref().ok_or(missing)?;
            Secret(
                decrypt_secret(encrypted, &aad(&provider.id, provider.protocol, &provider.base_url))
                    .map_err(|_| {
                        Failure::new("ai_encryption_unavailable", StatusCode::SERVICE_UNAVAILABLE)
                    })?,
            )
        }
    };
    if secret.0.is_empty() || secret.0.len() > 8192 || !secret.0.iter().all(|b| (0x21..=0x7e).contains(b)) {
        return Err(missing);
    }
    Ok(secret)
}

fn canonical(ip: IpAddr) -> IpAddr {
    match ip {
        IpAddr::V6(v6) => v6.to_ipv4_mapped().map_or(ip, IpAddr::V4),
        IpAddr::V4(_) => ip,
    }
}

fn private(ip: IpAddr) -> bool {
    match canonical(ip) {
        IpAddr::V4(v4) => v4.is_private(),
        IpAddr::V6(v6) => v6.is_unique_local(),
    }
}

/// Special-use destinations remain forbidden even when the owner chose a local provider.
fn always_blocked(ip: IpAddr) -> bool {
    match canonical(ip) {
        IpAddr::V4(v4) => {
            let [a, b, c, _] = v4.octets();
            v4.is_unspecified()
                || v4.is_multicast()
                || v4.is_link_local()
                || v4.is_broadcast()
                || v4.is_documentation()
                || a == 0
                || a >= 240
                || (a == 100 && (64..=127).contains(&b))
                || (a == 198 && (b == 18 || b == 19))
                || (a == 192 && b == 0 && c == 0)
                || v4.octets() == [168, 63, 129, 16]
        }
        IpAddr::V6(v6) => {
            let s = v6.segments();
            v6.is_unspecified() || v6.is_multicast() || v6.is_unicast_link_local()
                || s[..4] == [0xfd00,0xec2,0,0] // cloud instance metadata, regardless of local policy
                || (!v6.is_loopback() && !v6.is_unique_local() && (
                    s[0] & 0xe000 != 0x2000 || (s[0] == 0x2001 && s[1] < 0x200)
                    || (s[0] == 0x2001 && s[1] == 0xdb8) || s[0] == 0x2002
                    || (s[0] == 0x3fff && s[1] & 0xf000 == 0)
                ))
        }
    }
}

#[derive(Clone, Copy)]
enum LocalPolicy {
    Public,
    Loopback,
    Docker,
    OllamaLiteral,
}

fn policy(provider: &StoredProvider, host: &str) -> LocalPolicy {
    if host == "localhost" || host.parse::<IpAddr>().is_ok_and(|ip| canonical(ip).is_loopback()) {
        LocalPolicy::Loopback
    } else if host == "host.docker.internal" {
        LocalPolicy::Docker
    } else if (provider.protocol == AiProtocol::Ollama || provider.preset_id == "ollama")
        && host.parse::<IpAddr>().is_ok_and(private)
    {
        LocalPolicy::OllamaLiteral
    } else {
        LocalPolicy::Public
    }
}

fn allows(policy: LocalPolicy, ip: IpAddr) -> bool {
    let ip = canonical(ip);
    if always_blocked(ip) {
        return false;
    }
    match policy {
        LocalPolicy::Loopback => ip.is_loopback(),
        LocalPolicy::Docker => ip.is_loopback() || private(ip),
        LocalPolicy::OllamaLiteral => private(ip),
        LocalPolicy::Public => !crate::net_guard::is_blocked_ip(&ip),
    }
}

pub(super) fn is_explicit_local(provider: &StoredProvider) -> bool {
    Url::parse(&provider.base_url)
        .ok()
        .and_then(|url| url.host_str().map(str::to_owned))
        .is_some_and(|host| !matches!(policy(provider, host.trim_matches(['[', ']'])), LocalPolicy::Public))
}

fn validate_addresses(policy: LocalPolicy, addresses: &[SocketAddr]) -> Result<(), Failure> {
    if addresses.is_empty() || addresses.len() > 16 || addresses.iter().any(|addr| !allows(policy, addr.ip()))
    {
        return Err(Failure::blocked());
    }
    Ok(())
}

pub(super) struct ProviderClient {
    client: Client,
    pub(super) base: Url,
    addresses: BTreeSet<IpAddr>,
    secret: Secret,
    pub(super) server_local: bool,
}

impl ProviderClient {
    pub(super) async fn new(provider: &StoredProvider) -> Result<Self, Failure> {
        Self::with_timeout(provider, super::OPERATION_TIMEOUT).await
    }

    pub(super) async fn with_timeout(provider: &StoredProvider, timeout: Duration) -> Result<Self, Failure> {
        let raw = normalize_url(&provider.base_url, provider.protocol, &provider.preset_id)
            .ok_or_else(Failure::blocked)?;
        let base = Url::parse(&raw).map_err(|_| Failure::blocked())?;
        let host = base.host_str().ok_or_else(Failure::blocked)?.trim_matches(['[', ']']).to_owned();
        let port = base.port_or_known_default().ok_or_else(Failure::blocked)?;
        let local_policy = policy(provider, &host);
        let secret = credential(provider)?;
        let addresses = resolver::resolve(&host, port, local_policy).await?;
        let mut headers = HeaderMap::new();
        headers.insert(reqwest::header::ACCEPT, HeaderValue::from_static("application/json"));
        if provider.protocol == AiProtocol::Anthropic {
            headers.insert("anthropic-version", HeaderValue::from_static("2026-10-21"));
        }
        if !secret.0.is_empty() {
            let (name, bytes) = match provider.protocol {
                AiProtocol::Anthropic => ("x-api-key", secret.0.clone()),
                AiProtocol::GoogleGemini => ("x-goog-api-key", secret.0.clone()),
                _ => ("authorization", [b"Bearer ".as_slice(), secret.0.as_slice()].concat()),
            };
            let mut bytes = bytes;
            let value = HeaderValue::from_bytes(&bytes);
            bytes.fill(0);
            let mut value =
                value.map_err(|_| Failure::new("ai_credential_missing", StatusCode::BAD_REQUEST))?;
            value.set_sensitive(true);
            headers.insert(name, value);
        }
        let client = Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(3))
            .timeout(timeout)
            .default_headers(headers)
            .resolve_to_addrs(&host, &addresses)
            .build()
            .map_err(|_| Failure::new("ai_connection_failed", StatusCode::BAD_GATEWAY))?;
        Ok(Self {
            client,
            base,
            addresses: addresses.into_iter().map(|addr| canonical(addr.ip())).collect(),
            secret,
            server_local: !matches!(local_policy, LocalPolicy::Public),
        })
    }

    pub(super) fn contains_secret(&self, value: &str) -> bool {
        !self.secret.0.is_empty()
            && value.as_bytes().windows(self.secret.0.len()).any(|window| window == self.secret.0)
    }

    /// Hold only a trailing prefix of the credential. A credential echoed across multiple
    /// upstream events must never become visible through a sequence of otherwise safe deltas.
    pub(super) fn safe_prefix(&self, text: &str) -> Result<usize, Failure> {
        if self.contains_secret(text) {
            return Err(Failure::invalid_response());
        }
        let bytes = text.as_bytes();
        let key = &self.secret.0;
        let keep = (1..=bytes.len().min(key.len().saturating_sub(1)))
            .rev()
            .find(|&n| bytes.ends_with(&key[..n]))
            .unwrap_or(0);
        Ok(bytes.len() - keep)
    }

    pub(super) async fn response(
        &self,
        method: Method,
        url: Url,
        body: Option<&Value>,
        accept: &'static str,
        limit: usize,
    ) -> Result<reqwest::Response, Failure> {
        // Endpoints and paging parameters are constructed locally, never followed from upstream URLs.
        if url.origin() != self.base.origin() {
            return Err(Failure::blocked());
        }
        let mut request = self.client.request(method, url).header(reqwest::header::ACCEPT, accept);
        if let Some(body) = body {
            request = request.json(body);
        }
        let response = request.send().await.map_err(|error| request_error(&error))?;
        if !response.remote_addr().is_some_and(|addr| self.addresses.contains(&canonical(addr.ip()))) {
            return Err(Failure::blocked());
        }
        let status = response.status();
        if status.is_redirection() {
            return Err(Failure::new("ai_redirect_blocked", StatusCode::BAD_GATEWAY));
        }
        if !status.is_success() {
            let code = match status.as_u16() {
                401 | 403 => "ai_auth_failed",
                429 => "ai_rate_limited",
                500..=599 => "ai_upstream_unavailable",
                _ => "ai_upstream_rejected",
            };
            return Err(Failure::new(code, StatusCode::BAD_GATEWAY));
        }
        if response.content_length().is_some_and(|length| length > limit as u64) {
            return Err(Failure::new("ai_response_too_large", StatusCode::BAD_GATEWAY));
        }
        Ok(response)
    }

    pub(super) async fn json(
        &self,
        method: Method,
        url: Url,
        body: Option<&Value>,
    ) -> Result<Value, Failure> {
        self.json_limited(method, url, body, MAX_BYTES).await
    }

    pub(super) async fn json_limited(
        &self,
        method: Method,
        url: Url,
        body: Option<&Value>,
        limit: usize,
    ) -> Result<Value, Failure> {
        let mut response = self.response(method, url, body, "application/json", limit).await?;
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|error| request_error(&error))? {
            if bytes.len().saturating_add(chunk.len()) > limit {
                return Err(Failure::new("ai_response_too_large", StatusCode::BAD_GATEWAY));
            }
            bytes.extend_from_slice(&chunk);
        }
        let value = serde_json::from_slice(&bytes).map_err(|_| Failure::invalid_response());
        bytes.fill(0);
        value
    }
}

pub(super) fn request_error(error: &reqwest::Error) -> Failure {
    if error.is_timeout() {
        Failure::new("ai_timeout", StatusCode::GATEWAY_TIMEOUT)
    } else {
        Failure::new("ai_connection_failed", StatusCode::BAD_GATEWAY)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn metadata_special_use_and_mapped_ips_are_never_allowed() {
        for ip in [
            "0.0.0.0",
            "0.1.2.3",
            "169.254.169.254",
            "168.63.129.16",
            "100.100.100.200",
            "224.0.0.1",
            "255.255.255.255",
            "198.18.0.1",
            "192.0.2.1",
            "240.0.0.1",
            "::",
            "ff02::1",
            "fe80::1",
            "fec0::1",
            "fd00:ec2::254",
            "::ffff:169.254.169.254",
            "::ffff:100.100.100.200",
            "2001:db8::1",
            "2002:7f00:1::",
            "64:ff9b::7f00:1",
        ] {
            let ip = ip.parse().unwrap();
            for policy in
                [LocalPolicy::Public, LocalPolicy::Loopback, LocalPolicy::Docker, LocalPolicy::OllamaLiteral]
            {
                assert!(!allows(policy, ip), "forbidden {ip}");
            }
        }
    }

    #[test]
    fn public_dns_cannot_rebind_to_private_or_mixed_answers() {
        let public = "93.184.216.34:443".parse().unwrap();
        let private = "10.0.0.1:443".parse().unwrap();
        assert!(validate_addresses(LocalPolicy::Public, &[public]).is_ok());
        assert!(validate_addresses(LocalPolicy::Public, &[public, private]).is_err());
        assert!(validate_addresses(LocalPolicy::Public, &[]).is_err());
        assert!(validate_addresses(LocalPolicy::Public, &[public; 17]).is_err());
        assert!(!allows(LocalPolicy::Public, "::ffff:127.0.0.1".parse().unwrap()));
        assert!(!allows(LocalPolicy::Public, "fd00::1".parse().unwrap()));
    }

    #[test]
    fn explicit_local_policy_is_narrow() {
        assert!(allows(LocalPolicy::Loopback, "127.0.0.1".parse().unwrap()));
        assert!(allows(LocalPolicy::Loopback, "::1".parse().unwrap()));
        assert!(!allows(LocalPolicy::Loopback, "10.0.0.1".parse().unwrap()));
        assert!(allows(LocalPolicy::Docker, "192.168.65.254".parse().unwrap()));
        assert!(!allows(LocalPolicy::Docker, "8.8.8.8".parse().unwrap()));
        assert!(allows(LocalPolicy::OllamaLiteral, "fd00::1234".parse().unwrap()));
        assert!(allows(LocalPolicy::OllamaLiteral, "10.0.0.1".parse().unwrap()));
        assert!(!allows(LocalPolicy::Public, "10.0.0.1".parse().unwrap()));
        assert!(allows(LocalPolicy::Public, "2606:4700:4700::1111".parse().unwrap()));
    }
}
