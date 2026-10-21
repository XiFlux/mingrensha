/** Public player cards never contain login names, internal UUIDs, roles or connection details. */
export type PlayerCard = { uid: string; nickname: string; createdAt: string };
export type Relationship = 'self' | 'none' | 'friends' | 'incoming' | 'outgoing';
export type PlayerMatch = PlayerCard & { relationship: Relationship };
export type FriendEntry = PlayerMatch & { updatedAt: string };
export type Listing<T> = { items: T[]; total: number; limit: number; offset: number };
export type FriendKind = 'accepted' | 'incoming' | 'outgoing';
export type FriendAction = 'request' | 'accept' | 'reject' | 'cancel' | 'remove';
