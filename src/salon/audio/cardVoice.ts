import type { CardKind } from '../game/types';
import { duckMusic } from './music';

type Request = { buffer: Promise<AudioBuffer | null>; pan: number };
let ctx: AudioContext | undefined;
let channel: GainNode | undefined;
let effects: GainNode | undefined;
let volume = 0;
let version = 0;
let busy = false;
let current: { source: AudioBufferSourceNode; gain: GainNode } | undefined;
const queue: Request[] = [];
const buffers = new Map<string, Promise<AudioBuffer | null>>();
const idle = new Set<() => void>();

function sample(key: string, context: AudioContext) {
  let buffer = buffers.get(key);
  if (!buffer) {
    buffer = fetch(import.meta.env.BASE_URL + 'assets/audio/voices/' + key + '.ogg')
      .then(response => {
        if (!response.ok) throw new Error('Voice HTTP ' + response.status);
        return response.arrayBuffer();
      }).then(bytes => context.decodeAudioData(bytes)).catch(() => {
        buffers.delete(key);
        return null;
      });
    buffers.set(key, buffer);
  }
  return buffer;
}

function release() {
  if (ctx && effects) effects.gain.setTargetAtTime(1, ctx.currentTime, 0.10);
  for (const done of idle) done();
  idle.clear();
}

export function clearCardVoices() {
  version++;
  queue.length = 0;
  busy = false;
  if (ctx && current) {
    current.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
    current.source.stop(ctx.currentTime + 0.035);
    current = undefined;
  }
  release();
}

async function playNext() {
  if (busy || !ctx || !channel || !effects) return;
  if (!queue.length) { release(); return; }
  if (ctx.state !== 'running') return;
  busy = true;
  const token = version;
  const item = queue.shift()!;
  const buffer = await item.buffer;
  if (token !== version) return;
  if (!volume || document.hidden || ctx.state !== 'running') { clearCardVoices(); return; }
  if (!buffer) { busy = false; void playNext(); return; }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const pan = ctx.createStereoPanner();
  pan.pan.value = item.pan;
  const gain = ctx.createGain();
  source.connect(gain).connect(pan).connect(channel);
  const now = ctx.currentTime;
  effects.gain.setTargetAtTime(0.56, now, 0.018);
  duckMusic(buffer.duration);
  current = { source, gain };
  source.onended = () => {
    source.disconnect(); gain.disconnect(); pan.disconnect();
    if (token !== version) return;
    current = undefined;
    busy = false;
    void playNext();
  };
  source.start(now + 0.013);
}

export function connectCardVoices(context: AudioContext, output: AudioNode, effectsChannel: GainNode, initial: number) {
  ctx = context;
  effects = effectsChannel;
  channel = context.createGain();
  channel.gain.value = volume = initial;
  channel.connect(output);
  context.addEventListener('statechange', () => {
    if (context.state === 'running') void playNext();
    else clearCardVoices();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearCardVoices(); });
}

export function setCardVoiceVolume(next: number) {
  volume = next;
  if (!next) clearCardVoices();
  if (ctx && channel) channel.gain.setTargetAtTime(next, ctx.currentTime, 0.02);
}

export function enqueueCardVoice(kind: CardKind, female: boolean, pan: number) {
  if (!ctx || !volume || document.hidden) return;
  queue.push({ buffer: sample((female ? 'female/' : 'male/') + kind, ctx), pan });
  void playNext();
}

export async function afterCardVoices() {
  if (busy || queue.length) await new Promise<void>(resolve => idle.add(resolve));
}
