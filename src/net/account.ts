import type { Session, SetupInput, SetupStatus } from '../../contracts/account';

export class AccountError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); }
}

export async function request<T>(path: string, body?: unknown, csrf?: string, signal?: AbortSignal, headers?: Record<string,string>): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', signal,
      headers: body === undefined ? undefined : { ...headers, 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch { throw new AccountError('账号服务暂时无法连接，请稍后重试。', 0); }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new AccountError(data?.error?.message ?? '账号服务暂时不可用，请稍后重试。', response.status, data?.error?.code);
  if (data === null) throw new AccountError('账号服务暂时不可用，请稍后重试。', response.status);
  return data as T;
}

export async function readSession(): Promise<Session | null> {
  try { return await request<Session>('/me'); }
  catch (error) { if (error instanceof AccountError && error.status === 401) return null; throw error; }
}
export const login = (username: string, password: string) => request<Session>('/auth/login', { username, password });
export const register = (username: string, nickname: string, password: string) => request('/auth/register', { username, nickname, password });
export const logout = (csrf: string) => request('/auth/logout', {}, csrf);
export const readSetup = () => request<SetupStatus>('/setup');
export const initializeAdministrator = (input: SetupInput) => request('/setup', input);
