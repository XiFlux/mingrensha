import type { CreateRoomOptions, RoomAck, RoomCommand, RoomListing, RoomView } from '../../contracts/room';
import { request } from './account';
export const currentRoom = () => request<{
    code: string;
}>('/rooms/current');
export const createRoom = (csrf: string, commandId: string, options:CreateRoomOptions) => request<RoomView>('/rooms', { commandId,...options }, csrf);
export const listRooms = () => request<{rooms:RoomListing[]}>('/rooms');
export const roomView = (code: string) => request<RoomView>(`/rooms/${code}`);
export const roomPreview = (code: string) => request<{
    version: number;
    status: string;
    matchId: string;
    hasPassword: boolean;
}>(`/rooms/${code}/preview`);
export const roomCommand = (code: string, command: RoomCommand, csrf: string, password?:string) => request<RoomAck>(`/rooms/${code}/commands`, { ...command,...(password===undefined?{}:{password}) }, csrf);
export function watchRoom(code: string, view: (v: RoomView) => void, status: (connected: boolean, reason?: string) => void) {
    const stream = new EventSource(`/api/v1/rooms/${code}/events`, { withCredentials: true });
    stream.onopen = () => status(true);
    stream.onerror = () => status(false);
    stream.addEventListener('view', event => { try {
        view(JSON.parse((event as MessageEvent).data));
    }
    catch {
        status(false);
    } });
    stream.addEventListener('terminated', event => { stream.close(); try {
        status(false, JSON.parse((event as MessageEvent).data).reason);
    }
    catch {
        status(false);
    } });
    return () => stream.close();
}
