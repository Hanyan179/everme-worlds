// 後端 admin REST API 的薄客戶端：登入拿 JWT、快取、401 自動重登一次。
// 憑證從環境變數來（見 index.ts），token 只存在記憶體、不落地。

/**
 * unknown → 可讀的文字。字串原樣、其餘 JSON.stringify。
 * 原本寫 `String(v)`：後端的 error 欄位若是物件，錯誤訊息就變成一行 `[object Object]`。
 */
function toText(v: unknown): string {
  return typeof v === 'string' ? v : JSON.stringify(v);
}

export interface ApiConfig {
  baseUrl: string;
  username?: string;
  password?: string;
  /** 預先簽好的 JWT（可選；設了就跳過 username/password 登入流程）。 */
  token?: string;
}

export interface RequestOptions {
  query?: Record<string, unknown>;
  requestId?: string;
  requireMaintenance?: boolean;
  body?: unknown;
  /** 預設 true（帶 Bearer）。公開端點（health/vitals）設 false。 */
  auth?: boolean;
}

export class SiteRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

export class ApiClient {
  private token?: string;

  // Discovery (initialize, tools/list) must not open an owner's profile.
  constructor(private config: ApiConfig | (() => ApiConfig)) {}

  get origin(): string {
    return new URL(this.cfg.baseUrl).origin;
  }

  private get cfg(): ApiConfig {
    if (typeof this.config === 'function') this.config = this.config();
    return this.config;
  }

  private async login(): Promise<string> {
    if (!this.cfg.username || !this.cfg.password) {
      throw new Error(
        '缺少後台憑證：請設定 KOIMSURAI_ADMIN_USERNAME + KOIMSURAI_ADMIN_PASSWORD（或直接給 KOIMSURAI_ADMIN_TOKEN）',
      );
    }
    const res = await fetch(`${this.cfg.baseUrl}/api/auth/login`, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: this.cfg.username, password: this.cfg.password }),
    });
    if (!res.ok) {
      throw new Error(`後台登入失敗 (${res.status})——檢查帳密與後端是否在 ${this.cfg.baseUrl}`);
    }
    const data = (await res.json()) as { token?: string };
    if (!data.token) throw new Error('登入回應缺少 token');
    this.token = data.token;
    return this.token;
  }

  private async ensureToken(): Promise<string> {
    return this.token ?? this.cfg.token ?? this.login();
  }

  async recordingAudio(id: string): Promise<Uint8Array> {
    if (!/^[1-9]\d*$/.test(id)) throw Error('Invalid recording ID.');
    return this.privateMedia('/api/admin/recordings/' + id + '/audio', 'audio/');
  }

  async filmCut(id: string, track: string, revision: number): Promise<Uint8Array> {
    if (
      !/^[a-f0-9]{32}$/.test(id) ||
      !['voice', 'music'].includes(track) ||
      !Number.isSafeInteger(revision) ||
      revision < 1
    )
      throw Error('Invalid film version.');
    return this.privateMedia('/api/admin/scene-films/' + id + '/cuts/' + track + '/' + revision, 'video/mp4');
  }

  private async privateMedia(path: string, type: string): Promise<Uint8Array> {
    const send = (token: string) =>
      fetch(this.cfg.baseUrl + path, {
        headers: { authorization: 'Bearer ' + token },
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(180000),
      });
    let response = await send(await this.ensureToken());
    if (response.status === 401 && this.cfg.username && this.cfg.password) {
      await response.body?.cancel();
      response = await send(await this.login());
    }
    if (!response.ok || !response.body || !response.headers.get('content-type')?.startsWith(type)) {
      await response.body?.cancel();
      throw new SiteRequestError(response.status, 'Cannot read private media.');
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 50 * 1024 * 1024) {
        await reader.cancel();
        throw Error('Media is too large.');
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  }

  async request<T = unknown>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
    const { query, body, auth = true } = opts;
    const url = new URL(`${this.cfg.baseUrl}${path}`);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, toText(v));
      }
    }

    // Managed attachments go to the private manuscript service as bytes. A Blob can be sent
    // again after a session refresh without changing the bytes or adding a multipart envelope.
    const payload =
      body instanceof Blob || body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined;
    const send = (bearer?: string): Promise<Response> =>
      fetch(url, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(payload instanceof FormData ? 180000 : 30000),
        headers: {
          ...(typeof payload === 'string' ? { 'content-type': 'application/json' } : {}),
          ...(opts.requestId ? { 'Idempotency-Key': opts.requestId } : {}),
          ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
        },
        body: payload,
      });

    let res: Response;
    if (auth) {
      res = await send(await this.ensureToken());
      // token 過期 / 失效 → 清掉重登一次（僅在有帳密時）
      if (res.status === 401 && this.cfg.username && this.cfg.password) {
        this.token = undefined;
        res = await send(await this.login());
      }
    } else {
      res = await send();
    }

    if (res.ok && opts.requireMaintenance && res.headers.get('x-everme-maintenance') !== '1') {
      await res.body?.cancel();
      throw Error('This site does not advertise safe draft retries. Update the Everme backend before writing.');
    }
    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }

    if (!res.ok) {
      const msg =
        parsed && typeof parsed === 'object'
          ? ((parsed as Record<string, unknown>).error ?? (parsed as Record<string, unknown>).message ?? text)
          : text || res.statusText;
      const code = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>).code : undefined;
      throw new SiteRequestError(
        res.status,
        `${method} ${path} → ${res.status}: ${toText(msg)}`,
        typeof code === 'string' ? code : undefined,
      );
    }
    return parsed as T;
  }

  /** 上傳檔案（multipart/form-data，欄位名 file——對齊後端 multer.single('file')）。
   *  Bearer 認證 + 401 自動清 token 重登一次。FormData 每次 send 重建（body 只能消費一次）。 */
  async uploadFile<T = unknown>(path: string, bytes: Uint8Array, filename: string, contentType?: string): Promise<T> {
    const send = (bearer: string): Promise<Response> => {
      const form = new FormData();
      // @types/node 26 起 Uint8Array 泛型化為 Uint8Array<ArrayBufferLike>;Blob/BlobPart 要
      // Uint8Array<ArrayBuffer>。bytes 為上傳檔案資料（fs/網路,非 SharedArrayBuffer）→ 收斂型別安全。
      const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], contentType ? { type: contentType } : {});
      form.append('file', blob, filename);
      // 不手動設 content-type：讓 fetch 自動帶 multipart boundary。
      return fetch(`${this.cfg.baseUrl}${path}`, {
        method: 'POST',
        redirect: 'error',
        headers: { authorization: `Bearer ${bearer}` },
        body: form,
      });
    };

    let res = await send(await this.ensureToken());
    if (res.status === 401 && this.cfg.username && this.cfg.password) {
      this.token = undefined;
      res = await send(await this.login());
    }

    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }
    if (!res.ok) {
      const msg =
        parsed && typeof parsed === 'object'
          ? ((parsed as Record<string, unknown>).error ?? (parsed as Record<string, unknown>).message ?? text)
          : text || res.statusText;
      throw new Error(`POST ${path} → ${res.status}: ${toText(msg)}`);
    }
    return parsed as T;
  }
}
