/** HTTP API v1. Password hashes, session tokens and internal database fields are never returned. */
export type User = {
  id: string;
  username: string;
  nickname: string;
  role: 'player' | 'content_admin' | 'system_admin';
  status: 'active' | 'banned';
  createdAt: string;
};
export type Session = { user: User; csrfToken: string; connection?: { ip: string; protocol: 'http' | 'https' } };
export type UserListing = { items: User[]; total: number; limit: number; offset: number };
export type APIError = { error: { code: string; message: string } };
export type UserPatch = { nickname?: string; role?: User['role']; status?: User['status']; reason: string };
