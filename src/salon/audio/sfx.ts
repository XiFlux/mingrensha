/**
 * 桌面拟音使用本地采样与 Web Audio 合成，共用小厅混响和限幅。
 * 声音设计取材于 1930 年代赌场牌桌：纸牌拍在绿呢上、黄铜服务铃、玻璃杯、
 * 手枪与汤普森冲锋枪、木质按钮。统一经过一段“小厅混响”与压缩器，保证同一空间感。
 */
import type { CardKind, SeatPos } from '../game/types';
import { connectMusic, duckMusic, setMusicVolume } from './music';
import { connectCardVoices, enqueueVoice, setCardVoiceVolume, type VoiceKey } from './cardVoice';

export type SfxName =
  | 'paper-plane' | 'fireball-charge' | 'fireball-launch' | 'fireball-impact' | 'fireball-lock'
  | 'pet-chirp' | 'pet-evolve'
  | 'ui' | 'select' | 'target' | 'deselect'
  | 'slap' | 'draw' | 'discard' | 'flip'
  | 'shot' | 'dodge' | 'heal' | 'glass' | 'riffle' | 'drum' | 'volley' | 'burst' | 'tear' | 'swipe' | 'silenced'
  | 'cock' | 'vest' | 'mirror' | 'engine'
  | 'armor' | 'hurt' | 'hp-loss' | 'death' | 'bell' | 'chip' | 'alert' | 'win' | 'lose'
  | 'ink-boil' | 'flood-wash' | 'shield-forge' | 'cai-ruler' | 'cai-mercy'
  | 'bridge-break' | 'sleeve-slip' | 'lift' | 'land' | 'huidi' | 'fenggong' | 'skill';

interface Prefs { on: boolean; vol: number; musicVol: number; voiceVol: number; skillVol:number }
const defaultVoice = 0.85;
const defaultMusic = 0.5;
const KEY = 'mrs.sfx';

function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      const clamp = (n: unknown, fallback: number) => typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback;
      const vol = clamp(p.vol, 0.7);
      return { on: p.on !== false, vol, musicVol: clamp(p.musicVol, vol === 0 ? 0 : defaultMusic), voiceVol: clamp(p.voiceVol, vol === 0 ? 0 : defaultVoice), skillVol:clamp(p.skillVol,clamp(p.voiceVol,vol===0?0:defaultVoice)) };
    }
  } catch { /* 隐私模式下读不到偏好，用默认值 */ }
  return { on: true, vol: 0.7, musicVol: defaultMusic, voiceVol: defaultVoice, skillVol:defaultVoice };
}

let prefs = loadPrefs();
const listeners = new Set<() => void>();

export function getSfxPrefs(): Prefs { return prefs; }
export function setSfxPrefs(p: Partial<Prefs>) {
  prefs = { ...prefs, ...p };
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* 忽略 */ }
  if (prefs.on && gestureSeen && (!ctx || connectPlayback)) unlockAudio();
  if (master && ctx) master.gain.setTargetAtTime(prefs.on ? prefs.vol : 0, ctx.currentTime, 0.02);
  if (!prefs.on || prefs.vol <= 0) stopFireBrewLoop();
  setMusicVolume(prefs.on ? prefs.musicVol : 0);
  setCardVoiceVolume(prefs.on ? prefs.voiceVol : 0,prefs.on?prefs.skillVol:0);
  listeners.forEach((f) => f());
}
export function subscribeSfx(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let dry: GainNode | null = null;
let wet: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let fireBuf: AudioBuffer | null = null;
let crackleBuf: AudioBuffer | null = null;
let connectPlayback: (() => void) | undefined;
let resuming: Promise<void> | undefined;

const recordings: Partial<Record<SfxName, string>> = {
  'ink-boil':'ink-boil', 'flood-wash':'flood-wash', 'shield-forge':'shield-forge',
  'bridge-break': 'bridge-break', 'sleeve-slip': 'sleeve-slip',
  win: 'win', lose: 'lose',
  slap: 'felt-slap', draw: 'paper-draw', dodge: 'silk-dodge',
  'hp-loss': 'wood-impact', bell: 'turn-bell', armor: 'armor-clink',
};
const hitTakes = { normal: ['hit-felt-a','hit-felt-b'], heavy: ['hit-heavy-a','hit-heavy-b'] };
const nextHitTake = { normal: 0, heavy: 0 };
const buffers = new Map<string, AudioBuffer>();

function loadRecordings(c: AudioContext) {
  const base = import.meta.env.DEV ? '/assets/audio/' : './assets/audio/';
  for (const file of [...Object.values(recordings), ...hitTakes.normal, ...hitTakes.heavy]) {
    void fetch(base + file + '.wav')
      .then(response => {
        if (!response.ok) throw Error(String(response.status));
        return response.arrayBuffer();
      })
      .then(bytes => c.decodeAudioData(bytes))
      .then(buffer => buffers.set(file, buffer))
      .catch(() => { /* The synthesized voice covers loading and unavailable audio files. */ });
  }
}

function makeImpulse(c: AudioContext, seconds: number, decay: number) {
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  const left = buf.getChannelData(0);
  const right = buf.getChannelData(1);
  let lowLeft = 0, lowRight = 0;
  for (let i = 0; i < len; i++) {
    // 两声道共享小厅衰减曲线，各自使用独立的低通噪声。
    const envelope = Math.pow(1 - i / len, decay);
    lowLeft += (Math.random() * 2 - 1 - lowLeft) * 0.35;
    lowRight += (Math.random() * 2 - 1 - lowRight) * 0.35;
    left[i] = lowLeft * envelope;
    right[i] = lowRight * envelope;
  }
  return buf;
}

function prepareAudio(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  const c = new AC();
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.knee.value = 10;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.2;
  const m = c.createGain();
  m.gain.value = prefs.on ? prefs.vol : 0;
  const effectsChannel = c.createGain();
  m.connect(effectsChannel).connect(comp).connect(c.destination);
  const d = c.createGain();
  d.connect(m);
  const rv = c.createConvolver();
  rv.buffer = makeImpulse(c, 1.6, 3.2);
  const w = c.createGain();
  w.gain.value = 0.55;
  w.connect(rv).connect(m);
  const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  // Warm brown/pink turbulent fire buffer (3s seamless loop) for roaring flame rumble & blasts.
  const fLen = c.sampleRate * 3;
  const fb = c.createBuffer(1, fLen, c.sampleRate);
  const fd = fb.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, brown = 0;
  for (let i = 0; i < fLen; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + w * 0.029;
    b1 = 0.985 * b1 + w * 0.032;
    b2 = 0.950 * b2 + w * 0.048;
    brown = Math.max(-1, Math.min(1, (brown + w * 0.06) * 0.992));
    fd[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2) * 1.9 + brown * 0.72));
  }
  // Crossfade loop ends so the roaring fire never clicks on repeat.
  const xfade = Math.min(2048, Math.floor(fLen * 0.05));
  for (let i = 0; i < xfade; i++) {
    const k = i / xfade;
    fd[i] = fd[i] * k + fd[fLen - xfade + i] * (1 - k);
  }
  // Stochastic crisp ember crackles/pops buffer (3s loop).
  const cb = c.createBuffer(1, fLen, c.sampleRate);
  const cd = cb.getChannelData(0);
  for (let i = 0; i < fLen; i++) {
    if (Math.random() < 0.0022) {
      const amp = (0.35 + Math.random() * 0.65) * (Math.random() < 0.5 ? 1 : -1);
      const decayLen = 14 + Math.floor(Math.random() * 48);
      for (let j = 0; j < decayLen && i + j < fLen; j++) {
        cd[i + j] += amp * Math.exp(-j / (decayLen * 0.28)) * (Math.random() * 0.6 + 0.4);
      }
    }
  }
  ctx = c; master = m; dry = d; wet = w; noiseBuf = nb; fireBuf = fb; crackleBuf = cb;
  // Some desktops allow autoplay. Warming the graph alone must stay silent.
  connectPlayback = () => {
    connectMusic(c, comp, prefs.on ? prefs.musicVol : 0);
    connectCardVoices(c, comp, effectsChannel, prefs.on ? prefs.voiceVol : 0,prefs.on?prefs.skillVol:0);
  };
  loadRecordings(c);
  return c;
}

function ensure(): AudioContext | null {
  const c = prepareAudio();
  if (connectPlayback) {
    connectPlayback();
    connectPlayback = undefined;
  }
  return c;
}

/** 浏览器要求用户手势后才能出声：首次点击/按键时解锁 */
let gestureSeen = false;
export function unlockAudio() {
  gestureSeen = true;
  if (!prefs.on) return;
  const c = ensure();
  if (c?.state === 'suspended' && !resuming) {
    const clear = () => { resuming = undefined; };
    resuming = c.resume().then(clear, clear);
  }
}

// ───────── 合成基元 ─────────

interface Out { node: AudioNode; t: number }

/** 单次声音的输出总线：声像 + 干湿比 */
function bus(pan: number, send: number, gain = 1): Out | null {
  const c = ensure();
  // Audio time is frozen during resume; sources queued by this first click
  // begin as soon as the device is ready, including on touch and keyboard.
  if (!c || !dry || !wet || (c.state !== 'running' && !resuming)) return null;
  const g = c.createGain();
  g.gain.value = gain;
  const p = c.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  g.connect(p);
  p.connect(dry);
  if (send > 0) {
    const s = c.createGain();
    s.gain.value = send;
    p.connect(s).connect(wet);
  }
  return { node: g, t: c.currentTime + 0.005 };
}

function env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

interface NoiseOpt { type?: BiquadFilterType; f: number; f2?: number; q?: number; peak: number; a?: number; d: number; sweep?: number; buf?: 'white' | 'fire' | 'crackle' }
function noise(out: Out, at: number, o: NoiseOpt) {
  const c = ctx!;
  const t = out.t + at;
  const src = c.createBufferSource();
  src.buffer = o.buf === 'fire' ? (fireBuf ?? noiseBuf) : o.buf === 'crackle' ? (crackleBuf ?? noiseBuf) : noiseBuf;
  src.loop = true;
  src.playbackRate.value = 0.9 + Math.random() * 0.2;
  const flt = c.createBiquadFilter();
  flt.type = o.type ?? 'bandpass';
  flt.frequency.setValueAtTime(o.f, t);
  if (o.f2) flt.frequency.exponentialRampToValueAtTime(o.f2, t + (o.sweep ?? (o.a ?? 0.002) + o.d));
  flt.Q.value = o.q ?? 0.8;
  const g = c.createGain();
  const a = o.a ?? 0.002;
  env(g, t, o.peak, a, o.d);
  src.connect(flt).connect(g).connect(out.node);
  const off = Math.random() * 1.5;
  src.start(t, off);
  src.stop(t + a + o.d + 0.05);
}

// ───────── 玛金火球持续酝酿熊熊燃烧循环音 ─────────
interface FireBrewLoop {
  stop: () => void;
  update: (opt: { pan: number; chaos: boolean; locked: boolean }) => void;
}
let fireLoop: FireBrewLoop | null = null;
let fireLoopDesired: { pan: number; chaos: boolean; locked: boolean } | null = null;

function stopFireBrewLoop() {
  if (!fireLoop) return;
  const cur = fireLoop;
  fireLoop = null;
  cur.stop();
}

function startFireBrewLoopInternal(opt: { pan: number; chaos: boolean; locked: boolean }) {
  if (!prefs.on || prefs.vol <= 0 || document.hidden) return;
  const c = ensure();
  if (!c || !dry || !wet || !fireBuf || !crackleBuf || (c.state !== 'running' && !resuming)) return;
  stopFireBrewLoop();
  const now = c.currentTime + 0.005;
  const out = c.createGain();
  out.gain.setValueAtTime(0.0001, now);
  out.gain.exponentialRampToValueAtTime(opt.chaos ? 0.52 : 0.42, now + 0.18);
  const panner = c.createStereoPanner();
  panner.pan.setValueAtTime(Math.max(-1, Math.min(1, opt.pan)), now);
  const wetSend = c.createGain();
  wetSend.gain.value = 0.24;
  out.connect(panner);
  panner.connect(dry);
  panner.connect(wetSend).connect(wet);

  // Layer 1: deep roaring hearth bed with slow billowing LFO
  const bed = c.createBufferSource();
  bed.buffer = fireBuf; bed.loop = true;
  const bedFlt = c.createBiquadFilter();
  bedFlt.type = 'lowpass'; bedFlt.frequency.setValueAtTime(opt.chaos ? 460 : 360, now); bedFlt.Q.value = 1.3;
  const bedLfo = c.createOscillator();
  bedLfo.frequency.setValueAtTime(opt.chaos ? 2.8 : 1.75, now);
  const bedLfoG = c.createGain(); bedLfoG.gain.value = 125;
  bedLfo.connect(bedLfoG).connect(bedFlt.frequency);
  const bedG = c.createGain(); bedG.gain.value = 0.85;
  bed.connect(bedFlt).connect(bedG).connect(out);

  // Layer 2: roaring mid-band flame tongues
  const roar = c.createBufferSource();
  roar.buffer = fireBuf; roar.loop = true; roar.playbackRate.value = 1.18;
  const roarFlt = c.createBiquadFilter();
  roarFlt.type = 'bandpass'; roarFlt.frequency.setValueAtTime(opt.chaos ? 1120 : 820, now); roarFlt.Q.value = 0.95;
  const roarLfo = c.createOscillator();
  roarLfo.frequency.setValueAtTime(opt.chaos ? 4.4 : 2.9, now);
  const roarLfoG = c.createGain(); roarLfoG.gain.value = 260;
  roarLfo.connect(roarLfoG).connect(roarFlt.frequency);
  const roarG = c.createGain(); roarG.gain.value = 0.65;
  roar.connect(roarFlt).connect(roarG).connect(out);

  // Layer 3: lively high-frequency ember crackles
  const crack = c.createBufferSource();
  crack.buffer = crackleBuf; crack.loop = true;
  const crackFlt = c.createBiquadFilter();
  crackFlt.type = 'highpass'; crackFlt.frequency.value = 2100;
  const crackG = c.createGain(); crackG.gain.value = 0.58;
  crack.connect(crackFlt).connect(crackG).connect(out);

  bed.start(now, Math.random() * 1.4);
  roar.start(now, 1.3 + Math.random() * 1.2);
  crack.start(now, Math.random() * 1.5);
  bedLfo.start(now); roarLfo.start(now);

  let stopped = false;
  fireLoop = {
    update(next) {
      if (stopped || !ctx) return;
      const t = ctx.currentTime;
      const boost = next.locked ? 1.24 : 1;
      out.gain.setTargetAtTime((next.chaos ? 0.52 : 0.42) * boost, t, 0.06);
      panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, next.pan)), t, 0.08);
      bedFlt.frequency.setTargetAtTime((next.chaos ? 460 : 360) * (next.locked ? 1.18 : 1), t, 0.08);
      roarFlt.frequency.setTargetAtTime((next.chaos ? 1120 : 820) * (next.locked ? 1.25 : 1), t, 0.08);
      bedLfo.frequency.setTargetAtTime(next.chaos ? 2.8 : next.locked ? 2.4 : 1.75, t, 0.08);
      roarLfo.frequency.setTargetAtTime(next.chaos ? 4.4 : next.locked ? 3.8 : 2.9, t, 0.08);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      const t = c.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setTargetAtTime(0.0001, t, 0.035);
      const stopAt = t + 0.16;
      try { bed.stop(stopAt); roar.stop(stopAt); crack.stop(stopAt); bedLfo.stop(stopAt); roarLfo.stop(stopAt); } catch { /* ignore */ }
      window.setTimeout(() => {
        try { out.disconnect(); panner.disconnect(); wetSend.disconnect(); } catch { /* ignore */ }
      }, 220);
    },
  };
}

export function setFireBrewing(active: boolean, opt: { seat?: SeatPos; chaos?: boolean; locked?: boolean } = {}) {
  if (!active) {
    fireLoopDesired = null;
    stopFireBrewLoop();
    return;
  }
  const desired = {
    pan: opt.seat ? PAN[opt.seat] : 0,
    chaos: !!opt.chaos,
    locked: !!opt.locked,
  };
  fireLoopDesired = desired;
  if (fireLoop) fireLoop.update(desired);
  else startFireBrewLoopInternal(desired);
}

export function setFireBrewLocked(locked: boolean) {
  if (!fireLoopDesired) return;
  if (fireLoopDesired.locked === locked) return;
  fireLoopDesired = { ...fireLoopDesired, locked };
  fireLoop?.update(fireLoopDesired);
}

interface ToneOpt { f: number; f2?: number; type?: OscillatorType; peak: number; a?: number; d: number; sweep?: number }
function tone(out: Out, at: number, o: ToneOpt) {
  const c = ctx!;
  const t = out.t + at;
  const osc = c.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.f, t);
  if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.sweep ?? o.d));
  const g = c.createGain();
  const a = o.a ?? 0.003;
  env(g, t, o.peak, a, o.d);
  osc.connect(g).connect(out.node);
  osc.start(t);
  osc.stop(t + a + o.d + 0.05);
}

/** 铃/杯类：一组非谐泛音 */
function bellish(out: Out, at: number, f: number, peak: number, d: number, ratios = [1, 2.76, 5.4, 8.93]) {
  ratios.forEach((r, i) => tone(out, at, { f: f * r, peak: peak / (1 + i * 1.6), a: 0.002, d: d / (1 + i * 0.7) }));
}

const jitter = (n: number) => 1 + (Math.random() * 2 - 1) * n;

// ───────── 具体音色 ─────────

const voices: Record<SfxName, (o: Out, n: number) => void> = {
  'paper-plane': o => {
    noise(o,0,{f:5400,f2:2300,peak:.29,d:.042});
    noise(o,.065,{f:3800,f2:1700,peak:.22,d:.055});
    noise(o,.17,{f:1700,f2:610,peak:.14,a:.10,d:.43});
  },
  'fireball-charge': o => {
    // Blazing ignition flare leading into the continuous roaring fire loop
    tone(o,0,{f:68,f2:156,peak:.30,a:.08,d:.38});
    noise(o,0,{type:'lowpass',buf:'fire',f:280,f2:2100,q:1.1,peak:.68,a:.06,d:.42});
    noise(o,.03,{type:'bandpass',buf:'fire',f:620,f2:1900,q:1.0,peak:.45,a:.09,d:.36});
    noise(o,.05,{type:'highpass',buf:'crackle',f:2200,peak:.42,a:.02,d:.34});
  },
  'fireball-launch': o => {
    // Heavy flaming catapult whoosh + roaring tail
    tone(o,0,{type:'triangle',f:260,f2:76,peak:.32,a:.012,d:.26});
    noise(o,0,{type:'bandpass',buf:'fire',f:340,f2:2900,q:.95,peak:.82,a:.025,d:.28});
    noise(o,.02,{type:'lowpass',buf:'fire',f:2400,f2:420,q:.7,peak:.58,a:.015,d:.32});
    noise(o,.03,{type:'highpass',buf:'crackle',f:2500,peak:.38,a:.01,d:.26});
  },
  'fireball-impact': (o, n) => {
    // Visceral pyroblast combustion burst: sub-bass shock + flashover fire roar + crackling embers
    const heavy = n >= 2 ? 1.18 : 1;
    tone(o,0,{f:132,f2:32,peak:Math.min(1,.78*heavy),a:.002,d:.42});
    tone(o,.004,{type:'triangle',f:235,f2:58,peak:Math.min(1,.44*heavy),a:.002,d:.24});
    noise(o,0,{type:'highpass',f:3000,peak:.58,a:.001,d:.035});
    noise(o,0,{type:'lowpass',buf:'fire',f:4400,f2:210,q:.8,peak:Math.min(1,.96*heavy),a:.004,d:.58});
    noise(o,.012,{type:'bandpass',buf:'fire',f:1050,f2:320,q:.85,peak:Math.min(1,.82*heavy),a:.018,d:.52});
    noise(o,.035,{type:'highpass',buf:'crackle',f:2000,peak:.72,a:.01,d:.56});
    noise(o,.09,{type:'bandpass',f:2600,f2:760,q:.9,peak:.34,a:.03,d:.38});
  },
  'fireball-lock': o => {
    // Crisp magnetic crosshair lock-on chime + ember spark
    bellish(o,0,1480,.14,.14,[1,1.98,3.2]);
    noise(o,0,{type:'bandpass',buf:'crackle',f:3400,q:2,peak:.22,a:.001,d:.04});
  },
  'pet-chirp': o => {
    // Cute playful spirit-cat purr/chirp chime on pet click
    tone(o,0,{type:'sine',f:660,f2:980,peak:.14,a:.012,d:.09,sweep:.075});
    tone(o,.075,{type:'sine',f:920,f2:780,peak:.11,a:.01,d:.11,sweep:.08});
    bellish(o,.04,1320,.08,.22,[1,2.01]);
  },
  'pet-evolve': o => {
    // Radiant cyan-bell spirit cat awakening/upgrade flourish
    [587.3, 880, 1174.7, 1568].forEach((f, i) => bellish(o, i * 0.065, f, 0.14, 0.65, [1, 2, 3.01]));
    noise(o,0,{type:'bandpass',f:1400,f2:4200,q:1.4,peak:.22,a:.08,d:.36});
  },
  'cai-ruler': o => {
    noise(o,0,{type:'bandpass',f:2600,f2:1350,q:1.2,peak:.16,a:.025,d:.12});
    bellish(o,.12,660,.12,.31,[1,2.37,4.1]);
  },
  'cai-mercy': o => {
    tone(o,0,{type:'sine',f:330,peak:.13,a:.045,d:.29});
    bellish(o,.18,495,.10,.39,[1,2,3.82]);
  },
  'ink-boil': o => {
    for(let i=0;i<11;i++) tone(o,i*.083,{f:117+i*37%94,f2:295+i*17%130,peak:.28,d:.065,a:.007});
  },
  'flood-wash': o => {
    noise(o,0,{f:260,f2:1700,peak:.45,a:.28,d:.50});
    noise(o,.28,{f:2750,f2:650,peak:.32,a:.06,d:.72});
  },
  'shield-forge': o => {
    [0.09,.15,.22,.29,.35,.42].forEach((t,i)=>bellish(o,t,485+i*34,.13,.06));
    bellish(o,.46,320,.34,.27);bellish(o,.94,645,.14,.06);
  },
  // 木质按钮：短促、温和
  ui: (o) => {
    noise(o, 0, { f: 1500 * jitter(0.1), q: 3, peak: 0.25, d: 0.03 });
    tone(o, 0, { f: 520, f2: 380, type: 'triangle', peak: 0.12, d: 0.035 });
  },
  // 手牌上抬：纸张轻擦
  select: (o) => noise(o, 0, { type: 'bandpass', f: 5200, f2: 2600, q: 1.2, peak: 0.22, a: 0.004, d: 0.05 }),
  deselect: (o) => noise(o, 0, { type: 'bandpass', f: 2400, f2: 3800, q: 1.2, peak: 0.16, a: 0.004, d: 0.045 }),
  // 选择目标：黄铜小钮
  target: (o) => {
    bellish(o, 0, 1850, 0.12, 0.18, [1, 2.4, 4.1]);
    noise(o, 0, { f: 6000, q: 2, peak: 0.08, d: 0.012 });
  },
  // 牌拍在绿呢上
  slap: (o) => {
    noise(o, 0, { f: 2300 * jitter(0.1), q: 0.7, peak: 0.55, d: 0.07 });
    noise(o, 0, { type: 'lowpass', f: 380, q: 0.5, peak: 0.6, d: 0.06 });
    noise(o, 0, { type: 'highpass', f: 6500, q: 0.7, peak: 0.2, d: 0.012 });
  },
  // 从牌堆滑出一张
  draw: (o) => {
    noise(o, 0, { f: 1400, f2: 3800, q: 1.1, peak: 0.3, a: 0.03, d: 0.11, sweep: 0.12 });
    noise(o, 0.13, { f: 2600, q: 0.8, peak: 0.12, d: 0.03 });
  },
  // 一叠牌丢进弃牌堆
  discard: (o, n) => {
    const k = Math.min(5, Math.max(2, n));
    for (let i = 0; i < k; i++) noise(o, i * 0.045 * jitter(0.3), { f: 2000 * jitter(0.2), q: 0.8, peak: 0.28, d: 0.05 });
    noise(o, k * 0.045, { type: 'lowpass', f: 420, peak: 0.35, d: 0.07 });
  },
  // 判定翻牌
  flip: (o) => {
    noise(o, 0, { f: 3200, f2: 1600, q: 1, peak: 0.25, a: 0.01, d: 0.06 });
    noise(o, 0.08, { f: 2200, q: 0.7, peak: 0.35, d: 0.06 });
  },
  // 【杀】：手枪
  shot: (o) => {
    noise(o, 0, { type: 'highpass', f: 2500, q: 0.7, peak: 0.9, d: 0.025 });
    noise(o, 0, { type: 'lowpass', f: 3200, f2: 500, q: 0.6, peak: 1, a: 0.001, d: 0.16 });
    tone(o, 0, { f: 150, f2: 42, peak: 0.9, a: 0.001, d: 0.22 });
  },
  // 【闪】：侧身闪过
  dodge: (o) => {
    noise(o, 0, { f: 500, f2: 2600, q: 2.2, peak: 0.35, a: 0.09, d: 0.16, sweep: 0.13 });
    noise(o, 0.12, { f: 2600, f2: 700, q: 2.2, peak: 0.2, a: 0.01, d: 0.14 });
  },
  // 回复体力：温暖的双音钟
  heal: (o) => {
    bellish(o, 0, 659.3, 0.22, 1.1, [1, 2, 3.01]);
    bellish(o, 0.11, 987.8, 0.18, 1.2, [1, 2, 3.01]);
  },
  // 【酒】：碰杯
  glass: (o) => {
    bellish(o, 0, 2350 * jitter(0.02), 0.2, 0.5, [1, 1.47, 2.31, 3.6]);
    bellish(o, 0.085, 2480 * jitter(0.02), 0.12, 0.4, [1, 1.47, 2.31, 3.6]);
  },
  // 【无中生有】：洗牌
  riffle: (o) => {
    for (let i = 0; i < 14; i++) noise(o, i * 0.018 * jitter(0.25), { type: 'highpass', f: 3000 * jitter(0.2), q: 0.7, peak: 0.18 * jitter(0.3), d: 0.012 });
    noise(o, 0.27, { f: 1800, q: 0.7, peak: 0.35, d: 0.06 });
    noise(o, 0.27, { type: 'lowpass', f: 400, peak: 0.3, d: 0.05 });
  },
  // 【决斗】：两声定音鼓
  drum: (o) => {
    for (const at of [0, 0.22]) {
      tone(o, at, { f: 110, f2: 58, peak: 0.85, a: 0.002, d: 0.42 });
      noise(o, at, { type: 'lowpass', f: 900, peak: 0.35, d: 0.08 });
    }
  },
  // 【帮派火并】：几声零散枪响
  volley: (o) => {
    [0, 0.17, 0.29, 0.5].forEach((at, i) => {
      const s = 0.75 - i * 0.12;
      noise(o, at, { type: 'highpass', f: 2200, peak: 0.7 * s, d: 0.02 });
      noise(o, at, { type: 'lowpass', f: 2800, f2: 450, peak: 0.85 * s, a: 0.001, d: 0.14 });
      tone(o, at, { f: 140 * jitter(0.1), f2: 45, peak: 0.6 * s, a: 0.001, d: 0.18 });
    });
  },
  // 【枪林弹雨】：汤普森连射
  burst: (o) => {
    for (let i = 0; i < 7; i++) {
      const at = i * 0.068;
      noise(o, at, { type: 'highpass', f: 2800, peak: 0.55, d: 0.015 });
      noise(o, at, { type: 'lowpass', f: 2400, f2: 600, peak: 0.6, a: 0.001, d: 0.07 });
      tone(o, at, { f: 120, f2: 60, peak: 0.45, a: 0.001, d: 0.08 });
    }
  },
  // 【过河拆桥】：撕纸
  'bridge-break': (o, n) => voices.tear(o, n),
  'sleeve-slip': (o, n) => voices.swipe(o, n),
  tear: (o) => {
    for (let i = 0; i < 16; i++) noise(o, i * 0.017 * jitter(0.4), { f: 1700 * jitter(0.35), q: 1.5, peak: 0.25 * jitter(0.5), d: 0.02 });
  },
  // 【顺手牵羊】：一把抽走
  swipe: (o) => {
    noise(o, 0, { f: 3600, f2: 1100, q: 1.4, peak: 0.32, a: 0.015, d: 0.13 });
    noise(o, 0.1, { f: 1800, f2: 4200, q: 1.2, peak: 0.2, a: 0.01, d: 0.08 });
  },
  // 【暗杀】：消音枪
  silenced: (o) => {
    noise(o, 0, { type: 'lowpass', f: 1200, f2: 300, q: 1, peak: 0.75, a: 0.001, d: 0.07 });
    noise(o, 0, { f: 4200, q: 3, peak: 0.25, d: 0.02 });
    tone(o, 0.05, { f: 2400, f2: 1800, type: 'triangle', peak: 0.05, d: 0.08 });
  },
  // 武器入手：拉枪栓
  cock: (o) => {
    for (const [at, f] of [[0, 3600], [0.11, 2700], [0.15, 4200]] as const) {
      noise(o, at, { f, q: 6, peak: 0.45, d: 0.025 });
      tone(o, at, { f: f / 2, type: 'square', peak: 0.04, d: 0.015 });
    }
  },
  // 防弹衣：厚布闷响
  vest: (o) => {
    noise(o, 0, { type: 'lowpass', f: 700, peak: 0.6, d: 0.12 });
    noise(o, 0.02, { f: 1400, q: 0.8, peak: 0.2, a: 0.02, d: 0.1 });
  },
  // 护心镜：金属轻响
  mirror: (o) => {
    bellish(o, 0, 1250, 0.2, 0.6, [1, 2.13, 3.47, 5.1]);
    noise(o, 0, { type: 'lowpass', f: 900, peak: 0.25, d: 0.05 });
  },
  // 座驾：发动机低鸣
  engine: (o) => {
    const c = ctx!;
    const t = o.t;
    const osc = c.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(48, t);
    osc.frequency.linearRampToValueAtTime(72, t + 0.35);
    osc.frequency.linearRampToValueAtTime(58, t + 0.7);
    const lfo = c.createOscillator();
    lfo.frequency.value = 22;
    const lfoG = c.createGain();
    lfoG.gain.value = 0.5;
    const am = c.createGain();
    am.gain.value = 0.5;
    lfo.connect(lfoG).connect(am.gain);
    const flt = c.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = 420;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.45, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    osc.connect(am).connect(flt).connect(g).connect(o.node);
    osc.start(t); lfo.start(t);
    osc.stop(t + 0.85); lfo.stop(t + 0.85);
  },
  // 首次加载采样期间，用相同的短枪响轮廓衔接。
  hurt: (o, n) => {
    const heavy = n >= 2;
    noise(o, 0, {type:'bandpass', f:2100, f2:1120, peak:.60, a:.002, d:.039});
    noise(o, .014, {type:'bandpass', f:1250, f2:570, peak:.28, a:.002, d:heavy ? .10 : .067});
    tone(o, .002, {f:heavy ? 273 : 305, f2:heavy ? 142 : 184, peak:heavy ? .45 : .31, a:.003, d:heavy ? .14 : .09});
  },
  'hp-loss': (o) => tone(o, 0, {f:136, f2:91, peak:.38, a:.007, d:.13}),
  armor: (o) => bellish(o, 0, 840, .23, .20, [1, 1.69, 2.87]),
  // 阵亡：低沉的锣
  death: (o) => {
    bellish(o, 0, 98, 0.55, 2.4, [1, 1.52, 2.03, 2.74, 3.3]);
    noise(o, 0, { type: 'lowpass', f: 600, peak: 0.4, d: 0.2 });
    tone(o, 0.15, { f: 196, f2: 147, type: 'triangle', peak: 0.1, a: 0.05, d: 1.3 });
  },
  // 轮到本人：前台服务铃
  bell: (o) => {
    noise(o, 0, { type: 'highpass', f: 5000, peak: 0.15, d: 0.01 });
    bellish(o, 0.004, 1568, 0.32, 1.6, [1, 2.71, 4.95, 7.6]);
  },
  // 他人回合开始：筹码相碰
  chip: (o) => {
    for (const [at, f] of [[0, 3100], [0.055, 3500]] as const) {
      tone(o, at, { f: f * jitter(0.03), type: 'triangle', peak: 0.1, d: 0.05 });
      noise(o, at, { f: f * 1.3, q: 4, peak: 0.2, d: 0.02 });
    }
  },
  // 需要本人响应：两声提示
  alert: (o) => {
    bellish(o, 0, 1175, 0.18, 0.35, [1, 2.76]);
    bellish(o, 0.13, 1568, 0.2, 0.5, [1, 2.76]);
  },
  // 拿起一张牌：指尖抽离，短而轻
  lift: (o) => noise(o, 0, { f: 3400, f2: 5200, q: 1.4, peak: 0.16, a: 0.01, d: 0.06 }),
  // 牌落入手中或弃牌区：比出牌拍桌更轻的一声“嗒”
  land: (o) => {
    noise(o, 0, { f: 1800 * jitter(0.08), q: 0.9, peak: 0.3, d: 0.045 });
    noise(o, 0, { type: 'lowpass', f: 320, q: 0.5, peak: 0.28, d: 0.05 });
  },
  // 技能成立的短提示（减少动态效果时代替整段演出声）
  skill: (o) => {
    bellish(o, 0, 784, 0.16, 0.5, [1, 2.4, 3.9]);
    tone(o, 0, { f: 98, f2: 70, peak: 0.35, a: 0.004, d: 0.3 });
  },
  // 【毁堤】三节点：蓄势（水声渐涨）→ 冲击（低频轰响）→ 退水（滤波噪声下沉）
  huidi: (o) => {
    noise(o, 0, { type: 'lowpass', f: 300, f2: 1600, q: 0.7, peak: 0.35, a: 0.55, d: 0.15, sweep: 0.62 });
    tone(o, 0.05, { f: 55, f2: 82, peak: 0.25, a: 0.5, d: 0.2, sweep: 0.6 });
    noise(o, 0.95, { type: 'lowpass', f: 2200, f2: 260, q: 0.6, peak: 0.9, a: 0.004, d: 0.55 });
    tone(o, 0.95, { f: 72, f2: 34, peak: 1, a: 0.003, d: 0.8 });
    noise(o, 1.0, { f: 900, q: 0.6, peak: 0.35, a: 0.02, d: 0.35 });
    noise(o, 1.9, { type: 'lowpass', f: 1400, f2: 180, q: 0.6, peak: 0.3, a: 0.12, d: 0.9, sweep: 0.9 });
  },
  // 【逢共】三节点：衣料与纸张翻动 → 转场的清亮上滑 → 落印的闷响
  fenggong: (o) => {
    for (let i = 0; i < 9; i++) noise(o, 0.1 + i * 0.045 * jitter(0.3), { f: 2600 * jitter(0.3), q: 1.1, peak: 0.16 * jitter(0.4), a: 0.008, d: 0.05 });
    tone(o, 0.65, { f: 523, f2: 1046, type: 'triangle', peak: 0.1, a: 0.3, d: 0.9, sweep: 1.1 });
    bellish(o, 1.35, 1318, 0.08, 0.8, [1, 2.4]);
    noise(o, 2.2, { type: 'lowpass', f: 500, q: 0.6, peak: 0.8, a: 0.002, d: 0.12 });
    tone(o, 2.2, { f: 110, f2: 60, peak: 0.7, a: 0.002, d: 0.3 });
  },
  // 胜利：大三和弦带大七度，爵士风味的上行琶音
  win: (o) => {
    [523.3, 659.3, 784, 987.8, 1046.5].forEach((f, i) => bellish(o, i * 0.11, f, 0.2, 1.8, [1, 2, 3.01]));
  },
  // 败北：下行小调 + 低锣
  lose: (o) => {
    [587.3, 466.2, 392, 311.1].forEach((f, i) => bellish(o, i * 0.2, f, 0.16, 1.4, [1, 2, 3.01]));
    bellish(o, 0.8, 98, 0.35, 2.2, [1, 1.52, 2.03, 2.74]);
  },
};

/** 空间感：本人在左下，对手按座位分布在声场里 */
const PAN: Record<SeatPos, number> = { self: -0.25, leftUpper: -0.6, rightUpper: 0.6, left: -0.6, topLeft: -0.4, top: 0, topRight: 0.4, right: 0.6 };
export function playCardVoice(kind: CardKind, female: boolean, seat?: SeatPos) {
  playVoice(`${female ? 'female' : 'male'}/${kind}`, seat);
}

export function playVoice(key: VoiceKey, seat?: SeatPos) {
  if (!prefs.on || (!gestureSeen && ctx?.state !== 'running')) return;
  enqueueVoice(key, seat ? PAN[seat] * 0.45 : 0);
}

const SEND: Partial<Record<SfxName, number>> = { 'fireball-impact': 0.34, 'fireball-launch': 0.24, 'fireball-charge': 0.22, 'fireball-lock': 0.12, 'pet-evolve': 0.32, 'pet-chirp': 0.16, 'bridge-break': 0.09, 'sleeve-slip': 0.04, ui: 0.05, select: 0.05, deselect: 0.05, target: 0.15, shot: 0.25, slap: .10, draw: .07, dodge: .14, hurt: .075, 'hp-loss': .07, volley: 0.45, burst: 0.55, death: 0.7, bell: 0.45, win: 0.08, lose: 0.12, heal: 0.4, glass: 0.4, drum: 0.5 };
const GAIN: Partial<Record<SfxName, number>> = { 'fireball-impact': 1.05, 'fireball-launch': 0.94, 'fireball-charge': 0.88, 'bridge-break': 0.83, 'sleeve-slip': 0.92, shot: 0.45, volley: 0.62, burst: 0.7, ui: 0.8, 'hp-loss': .43, hurt: .90, huidi: .44, fenggong: .48 };

/** 优先级：本人决策提醒 > 濒死/伤亡/伤害 > 卡牌动作 > 普通点击。高优先级声音响起后的短时间内，低优先级的点击类声音让路 */
const PRIORITY: Partial<Record<SfxName, number>> = { 'fireball-impact': 3, 'fireball-launch': 3, 'fireball-lock': 1, 'pet-evolve': 3, 'pet-chirp': 1, 'flood-wash': 3, 'shield-forge': 3, 'cai-mercy': 4, alert: 4, bell: 4, death: 3, hurt: 3, win: 3, lose: 3, huidi: 3, fenggong: 3, ui: 0, select: 0, deselect: 0, target: 0, chip: 0, lift: 1, land: 1 };
let loudUntil = 0;

let lastAt: Partial<Record<SfxName, number>> = {};

export function playSfx(name: SfxName, opt: { seat?: SeatPos; n?: number; delay?: number; signal?: AbortSignal } = {}) {
  if (!prefs.on || prefs.vol <= 0) return;
  const run = () => {
    if (!prefs.on || prefs.vol <= 0 || opt.signal?.aborted) return;
    const now = performance.now();
    // 同一音色 40ms 内不叠加，避免批量状态更新时爆音
    if (name !== 'hurt' && now - (lastAt[name] ?? 0) < 40) return;
    const pri = PRIORITY[name] ?? 2;
    if (pri === 0 && now < loudUntil) return;
    if (pri >= 3) loudUntil = now + 160;
    lastAt[name] = now;
    const o = bus(opt.seat ? PAN[opt.seat] : 0, SEND[name] ?? 0.25, GAIN[name] ?? 1);
    if (!o || !ctx) return;
    if (pri >= 3) duckMusic(name === 'huidi' || name === 'fenggong' ? 1.25 : 0.48);
    let file = recordings[name];
    if (name === 'hurt') {
      const tier = (opt.n ?? 1) >= 2 ? 'heavy' : 'normal';
      const takes = hitTakes[tier];
      file = takes[nextHitTake[tier]++ % takes.length];
    }
    const recording = file && buffers.get(file);
    // Keep the physical attack under both decoded samples and their synth fallback.
    if (name === 'hurt' && (opt.n ?? 1) >= 2) {
      tone(o, 0, {f:136, f2:49, peak:.48, a:.002, d:.17});
      noise(o, 0, {type:'highpass', f:3100, peak:.32, a:.001, d:.021});
    } else if (name === 'armor') {
      noise(o, 0, {type:'bandpass', f:4200, f2:1950, peak:.34, a:.001, d:.025});
      tone(o, .004, {f:1850, f2:1470, peak:.09, a:.001, d:.085});
    }
    if (!recording) {
      voices[name](o, opt.n ?? 1);
      return;
    }
    const source = ctx.createBufferSource();
    source.buffer = recording;
    source.playbackRate.value = name === 'bell' || name === 'win' || name === 'lose' || name === 'ink-boil' || name === 'shield-forge' || name === 'flood-wash' ? 1 : jitter(.032);
    if (opt.signal) {
      const c = ctx;
      const fade = c.createGain();
      source.connect(fade).connect(o.node);
      const stop = () => {
        fade.gain.setTargetAtTime(0, c.currentTime, 0.035);
        source.stop(c.currentTime + 0.16);
      };
      opt.signal.addEventListener('abort', stop, { once: true });
      source.onended = () => { opt.signal?.removeEventListener('abort', stop); fade.disconnect(); source.disconnect(); };
    } else source.connect(o.node);
    source.start(o.t);
  };
  if (opt.delay) window.setTimeout(run, opt.delay);
  else run();
}

/** 各牌名打出时的音色 */
export function cardSfx(kind: CardKind): SfxName {
  switch (kind) {
    case 'sha': return 'shot';
    // 闪的牌面只发落牌声，闪避音由结算事件发出。
    case 'shan': return 'slap';
    case 'jiu': return 'glass';
    case 'wuzhong': return 'riffle';
    case 'juedou': return 'drum';
    case 'nanman': return 'volley';
    case 'wanjian': return 'burst';
    // 锦囊成功结算后才响专属拟音。
    case 'chai': case 'shun': return 'slap';
    case 'ansha': return 'silenced';
    case 'tommy': case 'browning': case 'mauser': case 'sniper': return 'cock';
    case 'vest': return 'vest';
    case 'mirror': return 'mirror';
    case 'car': case 'moto': return 'engine';
    default: return 'slap';
  }
}

/** 全局按钮点击声与首次手势解锁。手牌与座位目标另有专门音效，这里跳过。 */
export function installUiSounds() {
  const warm = () => { if (prefs.on) prepareAudio(); };
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(warm, { timeout: 400 });
  else window.setTimeout(warm, 0);
  const unlock = () => {
    unlockAudio();
    if (fireLoopDesired && !fireLoop && prefs.on && prefs.vol > 0 && !document.hidden) {
      startFireBrewLoopInternal(fireLoopDesired);
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopFireBrewLoop();
    else if (fireLoopDesired && !fireLoop) startFireBrewLoopInternal(fireLoopDesired);
  });
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });
  document.addEventListener('click', (e) => {
    if (!gestureSeen && e.isTrusted) unlockAudio();
    const el = (e.target as Element | null)?.closest?.('button, [role="button"], input[type="checkbox"], select');
    if (!el || (el as HTMLButtonElement).disabled) return;
    if (el.closest('.hand-card, .seat-target, [data-sfx="none"]')) return;
    playSfx('ui');
  }, { capture: true });
}
