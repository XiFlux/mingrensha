import type { CreateRoomOptions, RoomAck, RoomCommand, RoomListing, RoomView } from '../../contracts/room';
import { AccountError, request } from './account';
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
export const roomCommand = (code: string, command: RoomCommand, csrf: string, password?:string, signal?:AbortSignal) => request<RoomAck>(`/rooms/${code}/commands`, { ...command,...(password===undefined?{}:{password}) }, csrf, signal);
export function watchRoom(code: string, view: (v: RoomView) => void, status: (connected: boolean, reason?: string) => void) {
    let stream:EventSource|null=null,stopped=false;
    let retryTimer: number | undefined;
    let backoff = 1000;
    const cancelRetry = () => { window.clearTimeout(retryTimer); retryTimer = undefined; };
    function retryClosed(current: EventSource) {
        if (stopped || stream !== current || !navigator.onLine || retryTimer !== undefined) return;
        retryTimer = window.setTimeout(async () => {
            retryTimer = undefined;
            if (stopped || stream !== current) return;
            try {
                const snapshot = await roomView(code);
                if (stopped || stream !== current) return;
                view(snapshot);
                connect();
            } catch (error) {
                if (stopped || stream !== current) return;
                if (error instanceof AccountError && (error.status === 401 || error.code === 'ROOM_NOT_FOUND')) {
                    stopped = true;
                    status(false, error.status === 401 ? 'unauthenticated' : 'gone');
                } else {
                    retryClosed(current);
                }
            }
        }, backoff);
        backoff = Math.min(8000, backoff * 2);
    }
    const connect=()=>{
        if(stopped)return;
        cancelRetry();
        stream?.close();status(false);
        const current=new EventSource(`/api/v1/rooms/${code}/events`,{withCredentials:true});stream=current;
        current.onopen=()=>{if(!stopped&&stream===current){backoff=1000;status(true);}};
        current.onerror=()=>{
            if (stopped || stream !== current) return;
            status(false);
            if (current.readyState === EventSource.CLOSED) retryClosed(current);
        };
        current.addEventListener('view',event=>{
            if(stopped||stream!==current)return;
            try{view(JSON.parse((event as MessageEvent).data));}catch{status(false);}
        });
        current.addEventListener('terminated',event=>{
            if(stopped||stream!==current)return;
            stopped=true;cancelRetry();current.close();
            try{status(false,JSON.parse((event as MessageEvent).data).reason);}catch{status(false);}
        });
    };
    const offline=()=>{if(stopped)return;cancelRetry();stream?.close();stream=null;status(false);};
    window.addEventListener('online',connect);window.addEventListener('offline',offline);
    if(navigator.onLine)connect();else status(false);
    return ()=>{stopped=true;cancelRetry();stream?.close();window.removeEventListener('online',connect);window.removeEventListener('offline',offline);};
}
