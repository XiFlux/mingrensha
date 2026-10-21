import type { RoomAck, RoomCommand, RoomView } from '../../contracts/room';
import { request } from './account';
export const currentRoom = () => request<{
    code: string;
}>('/rooms/current');
export const createRoom = (csrf: string, commandId: string) => request<RoomView>('/rooms', { commandId }, csrf);
export const roomView = (code: string) => request<RoomView>(`/rooms/${code}`);
export const roomPreview = (code: string) => request<{
    version: number;
    status: string;
}>(`/rooms/${code}/preview`);
export const roomCommand = (code: string, command: RoomCommand, csrf: string) => request<RoomAck>(`/rooms/${code}/commands`, command, csrf);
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
