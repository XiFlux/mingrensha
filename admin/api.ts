export async function api<T>(path: string, method = 'GET', body?: unknown, csrf?: string): Promise<T> {
  const multipart = body instanceof FormData;
  const response = await fetch(`/api/v1${path}`, {
    method, credentials: 'same-origin',
    headers: { ...(method !== 'GET' && !multipart ? { 'Content-Type': 'application/json' } : {}), ...(csrf ? { 'X-CSRF-Token': csrf } : {}) },
    body: body === undefined ? undefined : multipart ? body : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error?.message ?? `请求失败（${response.status}）`), { status: response.status, code: data.error?.code,issues:data.error?.issues });
  return data as T;
}
