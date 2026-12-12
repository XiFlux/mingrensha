import type { CreateRoomOptions, RoomAck, RoomCommand, RoomListing, RoomView, RoomWireView } from '../../contracts/room';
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
// Scope the cached projection to a single SSE connection or the command's
// captured base view. Never retain a whole personal view as a global cache.
type CharacterRef = { key: string; characters: RoomView['characters'] };
function characterKey(v: RoomWireView) {
    if (v.engine !== 'salon-v4' || v.status === 'closed' || !v.catalogId || !v.salonRulesDigest) return '';
    return `v1:${v.code}:${v.catalogId}:${v.mode ?? 'identity5'}:${v.salonRulesDigest}`;
}
function characterRef(v?: RoomView): CharacterRef | undefined {
    const key = v && characterKey(v);
    if (v?.characters.length && key) return {key, characters: v.characters};
}
function restoreCharacters(v: RoomWireView, ref?: CharacterRef): RoomView | undefined {
    if (Array.isArray(v.characters)) return {...v, characters: v.characters};
    if (v.characters === null && ref && ref.key === characterKey(v)) return {...v, characters: ref.characters};
}

export async function roomCommand(code: string, command: RoomCommand, csrf: string, password?: string, signal?: AbortSignal, base?: RoomView): Promise<RoomAck> {
    const ref = command.kind === 'join' || base?.code !== code ? undefined : characterRef(base);
    const headers = ref ? {'X-MRS-Character-Ref': ref.key} : undefined;
    const ack = await request<Omit<RoomAck, 'view'> & {view: RoomWireView}>(`/rooms/${code}/commands`,
        {...command, ...(password === undefined ? {} : {password})}, csrf, signal, headers);
    let view = restoreCharacters(ack.view, ref);
    if (!view) {
        // A delayed acknowledgement must keep its own receipt and version.
        const full = await request<RoomView>(`/rooms/${code}`, undefined, undefined, signal);
        view = restoreCharacters(ack.view, characterRef(full));
        if (!view) throw new AccountError('无法还原本桌角色目录，请重新连接。', 0);
    }
    return {...ack, view};
}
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
        let ref: CharacterRef | undefined;
        const current=new EventSource(`/api/v1/rooms/${code}/events?characterRefs=1`,{withCredentials:true});stream=current;
        current.onopen=()=>{if(!stopped&&stream===current){ref=undefined;backoff=1000;status(true);}};
        current.onerror=()=>{
            if (stopped || stream !== current) return;
            status(false);
            if (current.readyState === EventSource.CLOSED) retryClosed(current);
        };
        current.addEventListener('view',event=>{
            if(stopped||stream!==current)return;
            try {
                const frame = restoreCharacters(JSON.parse((event as MessageEvent).data), ref);
                if (!frame) {
                    current.close();
                    status(false);
                    retryClosed(current);
                    return;
                }
                ref = characterRef(frame);
                view(frame);
            } catch { status(false); }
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
