import { installedBaseRules, voiceAssets } from '../packages/catalog';
import type { CardKind, SkillVoiceKey } from '../game/types';
import { duckMusic } from './music';

export type VoiceKey = `${'male' | 'female'}/${CardKind}` | SkillVoiceKey;

export type AuditionState = 'loading' | 'playing' | 'ended' | 'unavailable';
type Request = {
  key:VoiceKey;
  buffer: Promise<AudioBuffer | null>;
  pan: number;
  offset?: number;
  notify?: (state: AuditionState) => void;
};
let ctx: AudioContext | undefined;
let channel: GainNode | undefined;
let effects: GainNode | undefined;
let cardVolume = 0, skillVolume = 0;
const isCard = (key:string)=>key.startsWith('male/')||key.startsWith('female/');
const volumeFor = (key:string)=>isCard(key)?cardVolume:skillVolume;
let version = 0;
let pending: Request | undefined;
let current: { source: AudioBufferSourceNode; gain: GainNode; start: number } | undefined;
const queue: Request[] = [];
const buffers = new Map<string, Promise<AudioBuffer | null>>();
const idle = new Set<() => void>();

function loadSample(url: string, context: AudioContext) {
  let buffer = buffers.get(url);
  if (!buffer) {
    buffer = fetch(url)
      .then(response => {
        if (!response.ok) throw new Error('Voice HTTP ' + response.status);
        return response.arrayBuffer();
      }).then(bytes => context.decodeAudioData(bytes)).catch(() => {
        buffers.delete(url);
        return null;
      });
    buffers.set(url, buffer);
  }
  return buffer;
}

async function sample(key:VoiceKey,context:AudioContext){
  const [actor,kind]=key.split('/');
  const path=isCard(key)?installedBaseRules()?.cards[kind as CardKind]?.voices?.[actor as 'male'|'female']:undefined;
  const url = path?.startsWith('/api/') ? path : path && import.meta.env.BASE_URL+path.replace(/^\//,'');
  const urls=isCard(key)?(url?[url]:[]):voiceAssets(key);
  for(const url of urls){
    const buffer=await loadSample(url,context);
    if(buffer)return buffer;
  }
  return null;
}

function release() {
  if (ctx && effects) effects.gain.setTargetAtTime(1, ctx.currentTime, 0.10);
  for (const done of idle) done();
  idle.clear();
}

function interrupt() {
  version++;
  const item = pending;
  pending = undefined;
  if (ctx && current) {
    if (item) item.offset = (item.offset ?? 0) + Math.max(0, ctx.currentTime - current.start);
    current.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
    current.source.stop(ctx.currentTime + 0.035);
    current = undefined;
  }
  return item;
}

export function clearCardVoices() {
  interrupt()?.notify?.('ended');
  for (const item of queue.splice(0)) item.notify?.('ended');
  release();
}

async function playNext() {
  if (pending || !ctx || !channel || !effects) return;
  if (!queue.length) { release(); return; }
  if (ctx.state !== 'running') return;
  const token = version;
  const item = pending = queue.shift()!;
  const buffer = await item.buffer;
  if (token !== version) return;
  if (document.hidden || ctx.state !== 'running') { clearCardVoices(); return; }
  if(!volumeFor(item.key)){pending=undefined;item.notify?.('ended');void playNext();return;}
  channel.gain.setValueAtTime(volumeFor(item.key),ctx.currentTime);
  const offset = item.offset ?? 0;
  if (!buffer || offset >= buffer.duration) {
    pending = undefined;
    item.notify?.(buffer ? 'ended' : 'unavailable');
    void playNext();
    return;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const pan = ctx.createStereoPanner();
  pan.pan.value = item.pan;
  const gain = ctx.createGain();
  source.connect(gain).connect(pan).connect(channel);
  const now = ctx.currentTime;
  effects.gain.setTargetAtTime(0.56, now, 0.018);
  duckMusic(buffer.duration - offset);
  const start = now + 0.013;
  current = { source, gain, start };
  source.onended = () => {
    source.disconnect(); gain.disconnect(); pan.disconnect();
    if (token !== version) return;
    current = undefined;
    pending = undefined;
    item.notify?.('ended');
    void playNext();
  };
  source.start(start, offset);
  item.notify?.('playing');
}

export function connectCardVoices(context: AudioContext, output: AudioNode, effectsChannel: GainNode, initial: number, skillInitial=initial) {
  ctx = context;
  effects = effectsChannel;
  channel = context.createGain();
  channel.gain.value = cardVolume = initial;
  skillVolume=skillInitial;
  channel.connect(output);
  context.addEventListener('statechange', () => {
    if (context.state === 'running') void playNext();
    else clearCardVoices();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearCardVoices(); });
}

export function setCardVoiceVolume(cards:number,skills=cards) {
  cardVolume=cards;skillVolume=skills;
  if(!cards&&!skills){clearCardVoices();return;}
  if(pending && ctx && channel) {
    if(!volumeFor(pending.key)){interrupt()?.notify?.('ended');void playNext();}
    else channel.gain.setTargetAtTime(volumeFor(pending.key),ctx.currentTime,.02);
  }
}

export function enqueueVoice(key: VoiceKey, pan: number) {
  if (!ctx || !volumeFor(key) || document.hidden) return;
  queue.push({ key, buffer: sample(key, ctx), pan });
  void playNext();
}

/** Give the listener immediate control, then resume the interrupted battle line. */
export function auditionVoice(key: VoiceKey, notify: (state: AuditionState) => void) {
  if (!ctx || !volumeFor(key) || document.hidden) {
    notify('unavailable');
    return;
  }
  const previous = interrupt();
  if (previous?.notify) previous.notify('ended');
  else if (previous) queue.unshift(previous);
  const item: Request = { key, buffer: sample(key, ctx), pan: 0, notify };
  queue.unshift(item);
  notify('loading');
  void playNext();
  return () => {
    if (pending === item) interrupt();
    else {
      const index = queue.indexOf(item);
      if (index < 0) return;
      queue.splice(index, 1);
    }
    void playNext();
  };
}

export async function afterCardVoices() {
  if (pending || queue.length) await new Promise<void>(resolve => idle.add(resolve));
}
