//! Recover only proxy-synthesized DNS answers; never connect to their reserved IP range.
//! The fallback resolver receives a hostname, never provider credentials, paths or content.

use std::{
    collections::BTreeSet,
    future::Future,
    net::{IpAddr, Ipv4Addr, SocketAddr},
    time::Duration,
};

use axum::http::StatusCode;
use reqwest::{Client, Url};
use serde::Deserialize;

use super::{Failure, LocalPolicy, canonical, validate_addresses};

const DNS_TIMEOUT: Duration = Duration::from_secs(3);
const MAX_DOH_BYTES: usize = 64 * 1024;
const DOH_HOST: &str = "cloudflare-dns.com";
const DOH_URL: &str = "https://cloudflare-dns.com/dns-query";
// Cloudflare's published bootstrap addresses avoid resolving the resolver through fake-IP DNS.
// https://developers.cloudflare.com/1.1.1.1/ip-addresses/
const DOH_ADDRESSES: [SocketAddr; 2] = [
    SocketAddr::new(IpAddr::V4(Ipv4Addr::new(1, 1, 1, 1)), 443),
    SocketAddr::new(IpAddr::V4(Ipv4Addr::new(1, 0, 0, 1)), 443),
];

const fn proxy_failure() -> Failure {
    Failure::new("ai_dns_proxy_failed", StatusCode::BAD_GATEWAY)
}

fn is_fake_ip(ip: IpAddr) -> bool {
    matches!(canonical(ip), IpAddr::V4(v4) if v4.octets()[0] == 198 && matches!(v4.octets()[1], 18 | 19))
}

fn needs_public_resolution(policy: LocalPolicy, host: &str, addresses: &[SocketAddr]) -> bool {
    matches!(policy, LocalPolicy::Public)
        && host.parse::<IpAddr>().is_err()
        && host.trim_end_matches('.').contains('.')
        && !addresses.is_empty()
        && addresses.len() <= 16
        && addresses.iter().all(|address| is_fake_ip(address.ip()))
}

pub(super) async fn resolve(host: &str, port: u16, policy: LocalPolicy) -> Result<Vec<SocketAddr>, Failure> {
    let addresses = if let Ok(ip) = host.parse::<IpAddr>() {
        vec![SocketAddr::new(ip, port)]
    } else {
        tokio::time::timeout(DNS_TIMEOUT, tokio::net::lookup_host((host, port)))
            .await
            .map_err(|_| Failure::new("ai_timeout", StatusCode::GATEWAY_TIMEOUT))?
            .map_err(|_| Failure::new("ai_dns_failed", StatusCode::BAD_GATEWAY))?
            .take(17)
            .collect::<Vec<_>>()
    };
    checked_addresses(policy, host, port, addresses, public_lookup(host)).await
}

async fn checked_addresses(
    policy: LocalPolicy,
    host: &str,
    port: u16,
    addresses: Vec<SocketAddr>,
    public_lookup: impl Future<Output = Result<Vec<IpAddr>, Failure>>,
) -> Result<Vec<SocketAddr>, Failure> {
    if !needs_public_resolution(policy, host, &addresses) {
        validate_addresses(policy, &addresses)?;
        return Ok(addresses);
    }
    // No fallback to fake, private or mixed answers, including when the trusted resolver fails.
    let resolved = public_lookup
        .await?
        .into_iter()
        .map(canonical)
        .collect::<BTreeSet<_>>()
        .into_iter()
        .map(|ip| SocketAddr::new(ip, port))
        .collect::<Vec<_>>();
    validate_addresses(LocalPolicy::Public, &resolved).map_err(|_| proxy_failure())?;
    Ok(resolved)
}

fn resolver_client(host: &str, addresses: &[SocketAddr]) -> Result<Client, Failure> {
    // A separate client prevents provider authorization from being sent to the resolver.
    Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(DNS_TIMEOUT)
        .timeout(DNS_TIMEOUT)
        .resolve_to_addrs(host, addresses)
        .build()
        .map_err(|_| proxy_failure())
}

async fn public_lookup(host: &str) -> Result<Vec<IpAddr>, Failure> {
    let client = resolver_client(DOH_HOST, &DOH_ADDRESSES)?;
    let endpoint = Url::parse(DOH_URL).map_err(|_| proxy_failure())?;
    lookup_with_client(&client, &endpoint, &DOH_ADDRESSES, host).await
}

async fn lookup_with_client(
    client: &Client,
    endpoint: &Url,
    peers: &[SocketAddr],
    host: &str,
) -> Result<Vec<IpAddr>, Failure> {
    tokio::time::timeout(DNS_TIMEOUT, async {
        let (v4, v6) = tokio::try_join!(
            query(client, endpoint, peers, host, 1),
            query(client, endpoint, peers, host, 28)
        )?;
        Ok(v4.into_iter().chain(v6).collect())
    })
    .await
    .map_err(|_| proxy_failure())?
}

async fn query(
    client: &Client,
    endpoint: &Url,
    peers: &[SocketAddr],
    host: &str,
    record_type: u16,
) -> Result<Vec<IpAddr>, Failure> {
    let mut url = endpoint.clone();
    url.query_pairs_mut().append_pair("name", host).append_pair("type", &record_type.to_string());
    let mut response = client
        .get(url)
        .header(reqwest::header::ACCEPT, "application/dns-json")
        .send()
        .await
        .map_err(|_| proxy_failure())?;
    if !response.remote_addr().is_some_and(|peer| peers.contains(&peer))
        || !response.status().is_success()
        || response.content_length().is_some_and(|length| length > MAX_DOH_BYTES as u64)
    {
        return Err(proxy_failure());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| proxy_failure())? {
        if bytes.len().saturating_add(chunk.len()) > MAX_DOH_BYTES {
            return Err(proxy_failure());
        }
        bytes.extend_from_slice(&chunk);
    }
    parse_answer(&bytes, host, record_type)
}

#[derive(Deserialize)]
struct DnsQuestion {
    name: String,
    #[serde(rename = "type")]
    record_type: u16,
}

#[derive(Deserialize)]
struct DnsAnswer {
    #[serde(rename = "type")]
    record_type: u16,
    data: String,
}

#[derive(Deserialize)]
struct DnsResponse {
    #[serde(rename = "Status")]
    status: u16,
    #[serde(rename = "TC")]
    truncated: bool,
    #[serde(rename = "Question")]
    questions: Vec<DnsQuestion>,
    #[serde(rename = "Answer", default)]
    answers: Vec<DnsAnswer>,
}

fn parse_answer(bytes: &[u8], host: &str, record_type: u16) -> Result<Vec<IpAddr>, Failure> {
    let response: DnsResponse = serde_json::from_slice(bytes).map_err(|_| proxy_failure())?;
    if response.status != 0
        || response.truncated
        || response.questions.len() != 1
        || response.questions[0].record_type != record_type
        || !response.questions[0].name.trim_end_matches('.').eq_ignore_ascii_case(host.trim_end_matches('.'))
        || response.answers.len() > 64
    {
        return Err(proxy_failure());
    }
    response
        .answers
        .into_iter()
        .filter(|answer| answer.record_type != 5) // CNAMEs contain no connection destination or follow-up URL.
        .map(|answer| {
            let ip: IpAddr = answer.data.parse().map_err(|_| proxy_failure())?;
            if answer.record_type != record_type
                || !matches!((record_type, ip), (1, IpAddr::V4(_)) | (28, IpAddr::V6(_)))
            {
                return Err(proxy_failure());
            }
            Ok(ip)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};
    use wiremock::{
        Mock, MockServer, ResponseTemplate,
        matchers::{method, path, query_param},
    };

    const HOST: &str = "api.example.com";

    fn fake_addresses() -> Vec<SocketAddr> {
        vec!["198.18.3.123:443".parse().unwrap()]
    }

    fn answer(record_type: u16, data: &[&str]) -> Value {
        json!({
            "Status": 0, "TC": false,
            "Question": [{"name": format!("{HOST}."), "type": record_type}],
            "Answer": data.iter().map(|ip| json!({"name": HOST, "type": record_type, "data": ip})).collect::<Vec<_>>()
        })
    }

    fn parse(value: &Value, record_type: u16) -> Result<Vec<IpAddr>, Failure> {
        parse_answer(&serde_json::to_vec(value).unwrap(), HOST, record_type)
    }

    #[test]
    fn only_all_fake_ip_answers_for_public_hostnames_trigger_recovery() {
        let fake = fake_addresses();
        assert!(needs_public_resolution(LocalPolicy::Public, HOST, &fake));
        for host in ["198.18.3.123", "::ffff:198.18.3.123", "localhost", "single-label"] {
            assert!(!needs_public_resolution(LocalPolicy::Public, host, &fake));
        }
        for policy in [LocalPolicy::Docker, LocalPolicy::Loopback, LocalPolicy::OllamaLiteral] {
            assert!(!needs_public_resolution(policy, HOST, &fake));
        }
        for other in ["10.0.0.1:443", "169.254.169.254:443", "93.184.216.34:443", "127.0.0.1:443"] {
            assert!(!needs_public_resolution(LocalPolicy::Public, HOST, &[fake[0], other.parse().unwrap()]));
        }
        assert!(!needs_public_resolution(LocalPolicy::Public, HOST, &[]));
        assert!(!needs_public_resolution(LocalPolicy::Public, HOST, &[fake[0]; 17]));
    }

    #[tokio::test]
    async fn recovery_revalidates_deduplicates_and_keeps_the_provider_port() {
        let ips = vec!["93.184.216.34".parse().unwrap(), "93.184.216.34".parse().unwrap()];
        let result = checked_addresses(LocalPolicy::Public, HOST, 8443, fake_addresses(), async { Ok(ips) })
            .await
            .unwrap();
        assert_eq!(result, vec!["93.184.216.34:8443".parse::<SocketAddr>().unwrap()]);
        for ips in [
            vec![],
            vec!["127.0.0.1"],
            vec!["198.18.3.123"],
            vec!["169.254.169.254"],
            vec!["93.184.216.34", "10.0.0.1"],
            vec!["::ffff:10.0.0.1"],
        ] {
            let result = checked_addresses(LocalPolicy::Public, HOST, 443, fake_addresses(), async {
                Ok(ips.into_iter().map(|ip| ip.parse().unwrap()).collect())
            })
            .await;
            assert_eq!(result.unwrap_err().code, "ai_dns_proxy_failed");
        }
        let result = checked_addresses(LocalPolicy::Public, HOST, 443, fake_addresses(), async {
            Err(proxy_failure())
        })
        .await;
        assert_eq!(result.unwrap_err().code, "ai_dns_proxy_failed");
    }

    #[tokio::test]
    async fn literals_and_mixed_answers_stay_blocked_without_querying_the_resolver() {
        for (host, addresses) in [
            ("198.18.3.123", fake_addresses()),
            (HOST, vec![fake_addresses()[0], "10.0.0.1:443".parse().unwrap()]),
            (HOST, vec!["169.254.169.254:443".parse().unwrap()]),
        ] {
            let result = checked_addresses(LocalPolicy::Public, host, 443, addresses, async {
                panic!("blocked destinations must never reach the fallback resolver")
            })
            .await;
            assert_eq!(result.unwrap_err().code, "ai_target_blocked");
        }
    }

    #[test]
    fn dns_answers_validate_status_question_family_and_complete_response() {
        assert_eq!(parse(&answer(1, &["93.184.216.34"]), 1).unwrap().len(), 1);
        assert!(parse(&answer(28, &[]), 28).unwrap().is_empty());
        let mut cname = answer(1, &["93.184.216.34"]);
        cname["Answer"].as_array_mut().unwrap().insert(0, json!({"type":5,"data":"edge.example.com."}));
        assert_eq!(parse(&cname, 1).unwrap().len(), 1);
        for (key, value) in [
            ("Status", json!(3)),
            ("TC", json!(true)),
            ("Question", json!([])),
            ("Question", json!([{"name":"other.example.com.","type":1}])),
            ("Question", json!([{"name":HOST,"type":28}])),
        ] {
            let mut body = answer(1, &["93.184.216.34"]);
            body[key] = value;
            assert_eq!(parse(&body, 1).unwrap_err().code, "ai_dns_proxy_failed");
        }
        assert!(parse(&answer(1, &["not-an-ip"]), 1).is_err());
        assert!(parse(&answer(1, &["2606:4700:4700::1111"]), 1).is_err());
        assert!(parse_answer(b"not JSON", HOST, 1).is_err());
    }

    async fn mock_lookup(mock: &MockServer) -> Result<Vec<IpAddr>, Failure> {
        let endpoint = Url::parse(&format!("{}/dns-query", mock.uri())).unwrap();
        let peers = [*mock.address()];
        let client = resolver_client(endpoint.host_str().unwrap(), &peers).unwrap();
        lookup_with_client(&client, &endpoint, &peers, HOST).await
    }

    #[tokio::test]
    async fn doh_queries_both_families_without_provider_credentials() {
        let mock = MockServer::start().await;
        for (kind, ips) in [(1, vec!["93.184.216.34"]), (28, vec!["2606:4700:4700::1111"])] {
            Mock::given(method("GET"))
                .and(path("/dns-query"))
                .and(query_param("name", HOST))
                .and(query_param("type", kind.to_string()))
                .respond_with(ResponseTemplate::new(200).set_body_json(answer(kind, &ips)))
                .expect(1)
                .mount(&mock)
                .await;
        }
        assert_eq!(mock_lookup(&mock).await.unwrap().len(), 2);
        for request in mock.received_requests().await.unwrap() {
            assert_eq!(request.headers.get("accept").unwrap(), "application/dns-json");
            for header in ["authorization", "x-api-key", "x-goog-api-key", "cookie"] {
                assert!(!request.headers.contains_key(header));
            }
            assert!(request.body.is_empty());
            assert_eq!(request.url.query_pairs().count(), 2);
        }
        mock.verify().await;
    }

    #[tokio::test]
    async fn doh_rejects_redirects_errors_and_oversized_payloads() {
        let target = MockServer::start().await;
        Mock::given(method("GET")).respond_with(ResponseTemplate::new(200)).expect(0).mount(&target).await;
        for response in [
            ResponseTemplate::new(302).insert_header("location", target.uri()),
            ResponseTemplate::new(401).set_body_string("upstream private details"),
            ResponseTemplate::new(200).set_body_string("x".repeat(MAX_DOH_BYTES + 1)),
            ResponseTemplate::new(200).set_body_string("not JSON"),
        ] {
            let mock = MockServer::start().await;
            Mock::given(method("GET")).respond_with(response).mount(&mock).await;
            assert_eq!(mock_lookup(&mock).await.unwrap_err().code, "ai_dns_proxy_failed");
        }
        target.verify().await;
    }

    #[tokio::test]
    async fn doh_combined_lookup_is_bounded_by_three_seconds() {
        let mock = MockServer::start().await;
        Mock::given(method("GET"))
            .respond_with(ResponseTemplate::new(200).set_delay(Duration::from_secs(5)))
            .mount(&mock)
            .await;
        let start = std::time::Instant::now();
        assert_eq!(mock_lookup(&mock).await.unwrap_err().code, "ai_dns_proxy_failed");
        assert!(start.elapsed() < Duration::from_secs(4));
    }
}
