export type OnlineCard = { id:string;kind:'sha'|'shan'|'tao'|'wuzhong'|'juedou';suit:'spade'|'heart'|'club'|'diamond';rank:number };
export type OnlineCharacter = {
    id: string;
    name: string;
    portrait: string;
    focus: string;
    hp: number;
    maxHp: number;
};
export type RoomMember = {
    uid: string;
    nickname: string;
    seat: number;
    charId: string;
    ready: boolean;
    confirmed: boolean;
    online: boolean;
    reconnectUntil: number;
    role?: string;
    hp: number;
    maxHp: number;
    alive: boolean;
    handCount: number;
};
export type RoomPrompt = {
    id: string;
    kind: 'attack' | 'duel' | 'rescue';
    responder: number;
    source: number;
    victim: number;
    asked: number;
    passed?: number[];
    deadline: number;
};
/** Personal projection. Other hands, private roles, account IDs and deck order are absent. */
export type RoomView = {
    code: string;
    engine: 'identity5-basic-v1';
    catalogId: string;
    host: number;
    version: number;
    matchId: string;
    status: 'waiting' | 'playing' | 'finished' | 'closed';
    preparation: 'gathering' | 'choosing' | '';
    self: number;
    members: RoomMember[];
    characters: OnlineCharacter[];
    cardFaces: Record<string, {
        name: string;
        type: string;
        artwork: {
            path: string;
            zoom: number;
            focus: string;
        };
    }>;
    hand: OnlineCard[];
    deckCount: number;
    discardCount: number;
    turn: number;
    round: number;
    shaUsed: boolean;
    discarding: boolean;
    deadline: number;
    prompt: RoomPrompt | null;
    result: string;
    log: string[];
    serverTime: number;
};
export type RoomCommand = {
    commandId: string;
    expectedVersion: number;
    matchId: string;
    kind: 'join' | 'choose' | 'ready' | 'confirm' | 'start' | 'leave' | 'play' | 'respond' | 'pass' | 'discard' | 'end';
    charId?: string;
    cardId?: string;
    target?: number;
    promptId?: string;
};
export type RoomAck = {
    view: RoomView;
    appliedVersion: number;
    duplicate: boolean;
};
export type RoomListing = { code:string;host:string;members:number;status:RoomView['status'];hasPassword:boolean };
export type CreateRoomOptions = { private:boolean;password:string };
