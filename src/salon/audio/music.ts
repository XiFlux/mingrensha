export type MusicScene = 'salon' | 'table' | 'endgame' | null;

type Track = Exclude<MusicScene, null>;
interface Playing {
  track: Track;
  source: AudioBufferSourceNode;
  started: number;
  offset: number;
  fade: GainNode;
}

let context: AudioContext | undefined;
let level: GainNode | undefined;
let accent: GainNode | undefined;
let scene: MusicScene = 'salon';
let focused = false;
let resumeAt = 0;
let volume = 0;
let current: Playing | undefined;
let loading: Track | undefined;
let revision = 0;
let duckUntil = 0;
const buffers = new Map<Track, Promise<AudioBuffer>>();

function bufferFor(track: Track, ctx: AudioContext) {
  let buffer = buffers.get(track);
  if (!buffer) {
    const url = import.meta.env.BASE_URL + 'assets/audio/music/' + track + '.ogg';
    buffer = fetch(url).then(response => {
      if (!response.ok) throw new Error('Music HTTP ' + response.status);
      return response.arrayBuffer();
    }).then(bytes => ctx.decodeAudioData(bytes)).catch(error => {
      buffers.delete(track);
      throw error;
    });
    buffers.set(track, buffer);
  }
  return buffer;
}

function fadeOut(playing: Playing, now: number, duration: number) {
  const gain = playing.fade.gain;
  gain.cancelAndHoldAtTime(now);
  gain.linearRampToValueAtTime(0, now + duration);
  playing.source.stop(now + duration + 0.02);
}

function sync() {
  const ctx = context;
  if (!ctx || !level || !accent) return;
  const now = ctx.currentTime;
  const audible = volume > 0 && !document.hidden;
  level.gain.setTargetAtTime(audible ? volume * (focused ? 0.42 : 0.80) : 0, now, 0.045);
  if (!scene || !audible || ctx.state !== 'running') {
    if (loading) { revision++; loading = undefined; }
    if (current) {
      if (current.track === scene && current.source.buffer) {
        resumeAt = (current.offset + now - current.started) % current.source.buffer.duration;
      }
      fadeOut(current, now, scene === null ? 0.46 : 0.14);
      current = undefined;
    }
    return;
  }
  if (current?.track === scene) {
    if (loading) { revision++; loading = undefined; }
    return;
  }
  if (loading === scene) return;
  const wanted = scene;
  const ticket = ++revision;
  loading = wanted;
  void bufferFor(wanted, ctx).then(buffer => {
    if (ticket !== revision) return;
    loading = undefined;
    if (document.hidden || ctx.state !== 'running' || !volume || !accent) return;
    const start = ctx.currentTime;
    const duration = current ? 1.15 : 0.55;
    if (current) fadeOut(current, start, duration);
    const fade = ctx.createGain();
    fade.gain.setValueAtTime(0, start);
    fade.gain.linearRampToValueAtTime(1, start + duration);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(fade).connect(accent);
    source.onended = () => { source.disconnect(); fade.disconnect(); };
    const offset = resumeAt % buffer.duration;
    current = { track: wanted, source, fade, started: start, offset };
    source.start(start, offset);
  }).catch(() => {
    if (ticket === revision) loading = undefined;
  });
}

/** Share the final compressor with the table sounds, while keeping separate mix levels. */
export function connectMusic(ctx: AudioContext, output: AudioNode, initialVolume: number) {
  context = ctx;
  volume = initialVolume;
  level = ctx.createGain();
  level.gain.value = 0;
  accent = ctx.createGain();
  accent.connect(level).connect(output);
  ctx.addEventListener('statechange', sync);
  document.addEventListener('visibilitychange', sync);
  sync();
}

export function setMusicVolume(value: number) {
  volume = value;
  sync();
}

export function setMusicScene(next: MusicScene, lowerForDecision = false) {
  if (next !== scene) resumeAt = 0;
  scene = next;
  focused = lowerForDecision;
  sync();
}

/** Briefly make room for a turn bell, a decision or a major skill accent. */
export function duckMusic(seconds: number) {
  if (!context || !accent || !current) return;
  const now = context.currentTime;
  duckUntil = Math.max(duckUntil, now + seconds);
  const gain = accent.gain;
  gain.cancelAndHoldAtTime(now);
  gain.setTargetAtTime(0.53, now, 0.032);
  gain.setTargetAtTime(1, duckUntil, 0.22);
}
