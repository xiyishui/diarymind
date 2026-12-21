/**
 * Supabase 接入（不引入 SDK，直接用 REST）：
 * - Auth：邮箱 + 密码注册/登录/刷新；会话存 localStorage
 * - Data：PostgREST，带 apikey 与 Bearer access_token
 * 行级安全（RLS）在服务端保证每个用户只能读写自己的行。
 */

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export function getSupabaseConfig(): SupabaseConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  return { url: url.replace(/\/+$/, ""), anonKey };
}

function requireConfig(): SupabaseConfig {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    throw new Error("云同步未配置：请在 .env.local 填写 NEXT_PUBLIC_SUPABASE_URL 与 NEXT_PUBLIC_SUPABASE_ANON_KEY");
  }
  return cfg;
}

export interface Session {
  access_token: string;
  refresh_token: string;
  /** unix 秒 */
  expires_at: number;
  user: { id: string; email?: string };
}

const STORAGE_KEY = "diarymind-supabase-session";

export function loadSession(): Session | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<Session>;
    if (!s.access_token || !s.refresh_token || !s.expires_at || !s.user?.id) return null;
    return {
      access_token: s.access_token,
      refresh_token: s.refresh_token,
      expires_at: s.expires_at,
      user: { id: s.user.id, email: s.user.email },
    };
  } catch {
    return null;
  }
}

export function saveSession(session: Session | null): void {
  if (typeof window === "undefined") return;
  try {
    if (session) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* localStorage 不可用时忽略（刷新后需重新登录） */
  }
}

interface AuthResponse {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  expires_in?: number;
  user?: { id?: string; email?: string };
  [key: string]: unknown;
}

function toSession(data: AuthResponse): Session {
  if (!data.access_token || !data.refresh_token || !data.user?.id) {
    throw new Error("登录响应缺少会话信息");
  }
  const expiresAt =
    typeof data.expires_at === "number"
      ? data.expires_at
      : Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600);
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: expiresAt,
    user: { id: data.user.id, email: data.user.email },
  };
}

function errorText(data: unknown): string {
  if (data && typeof data === "object") {
    const d = data as Record<string, unknown>;
    for (const key of ["error_description", "msg", "message", "error"]) {
      if (typeof d[key] === "string" && d[key]) return d[key] as string;
    }
  }
  return "";
}

async function authFetch(path: string, body?: unknown): Promise<AuthResponse> {
  const cfg = requireConfig();
  let res: Response;
  try {
    res = await fetch(`${cfg.url}/auth/v1/${path}`, {
      method: "POST",
      headers: { apikey: cfg.anonKey, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("网络不可用，请检查网络后重试");
  }
  const data = (await res.json().catch(() => ({}))) as AuthResponse;
  if (!res.ok) throw new Error(errorText(data) || `请求失败（${res.status}）`);
  return data;
}

/** 注册；若项目开启了邮箱确认，返回 null（需要先去邮箱点确认） */
export async function signUp(email: string, password: string): Promise<Session | null> {
  const data = await authFetch("signup", { email, password });
  if (!data.access_token) return null;
  return toSession(data);
}

export async function signIn(email: string, password: string): Promise<Session> {
  const data = await authFetch("token?grant_type=password", { email, password });
  return toSession(data);
}

export async function refreshSession(session: Session): Promise<Session> {
  const data = await authFetch("token?grant_type=refresh_token", {
    refresh_token: session.refresh_token,
  });
  const next = toSession(data);
  saveSession(next);
  return next;
}

/** access_token 快过期了就刷新一次 */
export async function ensureFreshSession(session: Session): Promise<Session> {
  if (session.expires_at * 1000 - Date.now() > 60_000) return session;
  return refreshSession(session);
}

export async function signOutRemote(session: Session): Promise<void> {
  const cfg = getSupabaseConfig();
  if (!cfg) return;
  try {
    await fetch(`${cfg.url}/auth/v1/logout`, {
      method: "POST",
      headers: { apikey: cfg.anonKey, Authorization: `Bearer ${session.access_token}` },
    });
  } catch {
    /* 本地退出即可 */
  }
}

/** 带认证的 PostgREST 请求；返回原始 Response 由调用方检查状态 */
export async function restFetch(
  cfg: SupabaseConfig,
  session: Session,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const extra = (init.headers ?? {}) as Record<string, string>;
  try {
    return await fetch(`${cfg.url}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${session.access_token}`,
        "Content-Type": "application/json",
        ...extra,
      },
    });
  } catch {
    throw new Error("网络不可用，请检查网络后重试");
  }
}
