export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

let baseUrl = (process.env.EXPO_PUBLIC_API_URL ?? '').trim().replace(/\/+$/, '');
let token: string | null = null;
let unauthorized: (() => void) | null = null;

export const getBaseUrl = () => baseUrl;
export const setBaseUrl = (u: string) => { baseUrl = u.trim().replace(/\/+$/, ''); };
export const setToken = (t: string | null) => { token = t; };
export const onUnauthorized = (fn: (() => void) | null) => { unauthorized = fn; };
/** Photos are stored as /uploads/x.jpg on the server; photos from other sites are already full addresses. */
export const assetUrl = (u?: string | null) => (!u ? undefined : /^https?:/i.test(u) ? u : `${baseUrl}${u}`);

const headersFor = (json: boolean): Record<string, string> => {
  const h: Record<string, string> = { 'X-Requested-With': 'ammas', 'X-Client': 'app' };
  if (token) h.Authorization = `Bearer ${token}`;
  if (json) h['Content-Type'] = 'application/json';
  return h;
};

async function send(path: string, method: string, headers: Record<string, string>, body?: BodyInit | null): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/v1${path}`, { method, headers, body });
  } catch {
    throw new ApiError(0, 'No connection to the server. Nothing was saved.', 'OFFLINE');
  }
  if (!res.ok) {
    const data = await res.clone().json().catch(() => ({}));
    if (res.status === 401 && token && path !== '/auth/login') unauthorized?.();
    throw new ApiError(res.status, data?.error ?? 'Something went wrong.', data?.code);
  }
  return res;
}

/** JSON in, JSON out. `form` sends a file upload (multipart); the boundary header is added by fetch. */
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const method = opts.method ?? (opts.body || opts.form ? 'POST' : 'GET');
  const res = opts.form
    ? await send(path, method, headersFor(false), opts.form)
    : await send(path, method, headersFor(!!opts.body), opts.body ? JSON.stringify(opts.body) : undefined);
  return (await res.json().catch(() => ({}))) as T;
}

/** Plain text (CSV exports, SVG QR codes). */
export async function apiText(path: string): Promise<string> {
  const res = await send(path, 'GET', headersFor(false));
  return res.text();
}

export const uid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r % 4) + 8).toString(16);
  });

/** ?a=1&b=2 without relying on URLSearchParams (partly implemented on some React Native versions). */
export const qs = (o: Record<string, string | number | undefined>) =>
  Object.entries(o).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');
