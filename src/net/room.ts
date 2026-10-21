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
    let stream:EventSource|null=null,stopped=false;
    const connect=()=>{
        if(stopped)return;
        stream?.close();status(false);
        const current=new EventSource(`/api/v1/rooms/${code}/events`,{withCredentials:true});stream=current;
        current.onopen=()=>{if(!stopped&&stream===current)status(true);};
        current.onerror=()=>{if(!stopped&&stream===current)status(false);};
        current.addEventListener('view',event=>{
            if(stopped||stream!==current)return;
            try{view(JSON.parse((event as MessageEvent).data));}catch{status(false);}
        });
        current.addEventListener('terminated',event=>{
            if(stopped||stream!==current)return;
            stopped=true;current.close();
            try{status(false,JSON.parse((event as MessageEvent).data).reason);}catch{status(false);}
        });
    };
    const offline=()=>{if(stopped)return;stream?.close();stream=null;status(false);};
    window.addEventListener('online',connect);window.addEventListener('offline',offline);
    if(navigator.onLine)connect();else status(false);
    return ()=>{stopped=true;stream?.close();window.removeEventListener('online',connect);window.removeEventListener('offline',offline);};
}
