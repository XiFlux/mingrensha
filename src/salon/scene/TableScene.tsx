import { Html } from '@react-three/drei';
import { WindowRain } from '../ui/WindowRain';
import { Canvas, invalidate, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Card, SeatPos, TableCard } from '../game/types';
import { InkBoil } from './InkBoil';
import { TableSurface, TableSceneBoundary } from './TableSurface';
import { cardBackTexture, cardTexture } from './textures';
import { screenAnchors, transferAnchorSnapshots } from './transferAnchors';
import { GLSL_NOISE_2D } from './vfx/shaders/noise';
import { stageFrameTime } from './vfx/cameraShake';
import { useAmbientFrames, useCameraShakeRig, useVisibleDemandLoop } from './vfx/stageFrames';

const CARD_W = 1.24;
const CARD_H = 1.72;
const CARD_T = 0.014;

/** 公共出牌区的中心 x：略向左偏，给右下角的牌堆与弃牌区让位 */
const PLAY_CX = -0.9;

/** 各座位在桌沿上的出牌起点 */
const SEAT_ANCHOR: Record<SeatPos, [number, number, number]> = {
  rightUpper: [6.4, 1.2, -1.8],
  leftUpper: [-6.4, 1.2, -1.8],
  self: [-4.8, 1.4, 3.6],
  right: [6.6, 1.2, 0.4],
  topRight: [4.4, 1.2, -3.4],
  top: [0, 1.2, -4.0],
  topLeft: [-4.4, 1.2, -3.4],
  left: [-6.6, 1.2, 0.4],
};

const BACK = { tex: null as THREE.Texture | null };

// A box has six separate draw groups. The four thin paper edges share a
// finish, so keep their triangles together while preserving both face UVs.
const cardGeometry = new THREE.BoxGeometry(CARD_W, CARD_T, CARD_H);
const indices = cardGeometry.getIndex()!;
const reordered = [0, 1, 4, 5, 2, 3].flatMap(face => {
  const { start, count } = cardGeometry.groups[face];
  return Array.from(indices.array.slice(start, start + count));
});
cardGeometry.setIndex(reordered);
cardGeometry.clearGroups();
cardGeometry.addGroup(0, 24, 0);
cardGeometry.addGroup(24, 6, 1);
cardGeometry.addGroup(30, 6, 2);

function CardMaterials({ texture }: { texture: THREE.Texture | null }) {
  const back = useMemo(() => (BACK.tex ??= cardBackTexture(() => invalidate())), []);
  return <>
    <meshStandardMaterial attach="material-0" color="#d8ccb4" />
    <meshStandardMaterial attach="material-1" map={texture ?? back} roughness={0.72} />
    <meshStandardMaterial attach="material-2" map={back} roughness={0.72} />
  </>;
}

function CardMesh({ texture }: { texture: THREE.Texture | null }) {
  // Keep the flying card on the same GPU program as the already-visible deck,
  // including its shadow pass. The parent group supplies its animated transform.
  return <instancedMesh args={[cardGeometry, undefined, 1]} castShadow receiveShadow>
    <CardMaterials texture={texture}/>
  </instancedMesh>;
}

/** 公共区排布：最新 4 张平铺；更早的牌缩到 70% 叠在左侧 */
const SPREAD = 4;
function slotPos(i: number, n: number): [number, number, number, number, number] {
  const m = Math.min(SPREAD, n);
  const old = n - m;
  if (i < old) {
    const j = i % 4;
    return [PLAY_CX - 1.95 + j * 0.05, 0.008 + i * 0.003, 0.0 + j * 0.04, -0.06 + j * 0.02, 0.7];
  }
  const k = i - old;
  const center = old ? PLAY_CX + 0.45 : PLAY_CX;
  const width = old ? 3.7 : 4.4;
  const gap = Math.min(CARD_W + 0.22, m > 1 ? (width - CARD_W) / (m - 1) : 0);
  const x = center + (k - (m - 1) / 2) * gap;
  return [x, 0.02 + i * 0.004, 0.12, 0, 1];
}

function FlyingCard({ tc, index, total, seat, reduced, duration, label, showLabel = true, labelAbove = false }: { tc: TableCard; index: number; total: number; seat: SeatPos; reduced: boolean; duration: number; label: string; showLabel?: boolean; labelAbove?: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  const [landed, setLanded] = useState(reduced);
  const born = useRef<number | null>(null);
  const buildingStart = useRef<THREE.Vector3 | null>(null);
  const fallbackStart = SEAT_ANCHOR[seat];
  const [tx, ty, tz, baseRotation, sc] = useMemo(() => slotPos(index, total), [index, total]);
  const { camera, size, invalidate: wake } = useThree();
  useLayoutEffect(() => wake(), [wake, index, total, reduced, duration, tc.note]);

  // Capture a building card's visible origin once, outside the animation loop.
  useLayoutEffect(() => {
    if (tc.fromZone !== 'building' || buildingStart.current || landed || reduced) return;
    const captured = (tc.from === 0 ? transferAnchorSnapshots.get(`card:${tc.card.id}`) : undefined)
      ?? transferAnchorSnapshots.get(`${tc.from}:building`);
    const rect = captured ? undefined : document.querySelector(`[data-pid="${tc.from}"] .building-chip`)?.getBoundingClientRect();
    if (!captured && !rect) return;
    const x = captured?.x ?? rect!.left + rect!.width / 2;
    const y = captured?.y ?? rect!.top + rect!.height / 2;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(x / size.width * 2 - 1, 1 - y / size.height * 2), camera);
    buildingStart.current = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0), -1.2), new THREE.Vector3());
  }, [tc, camera, size, landed, reduced]);

  useEffect(() => {
    let alive = true;
    cardTexture(tc.card).then((t) => alive && setTex(t));
    return () => {
      alive = false;
    };
  }, [tc.card]);

  useFrame((state) => {
    const g = ref.current;
    if (!g) return;
    const now = stageFrameTime();
    if (born.current === null) born.current = now;
    const rot = tc.note === '响应' ? -0.095 : baseRotation;
    g.scale.setScalar(g.scale.x + (sc - g.scale.x) * (reduced ? 1 : 0.2));
    const p = reduced ? 1 : Math.min(1, (now - born.current) / duration);
    const e = 1 - Math.pow(1 - p, 3);
    const arc = Math.sin(p * Math.PI) * 0.9;
    // 到位后平滑跟随（公共区重新排布时）
    if (p >= 1) {
      if (!landed) setLanded(true);
      if (reduced) g.position.set(tx, ty, tz);
      g.position.x += (tx - g.position.x) * 0.25;
      g.position.y += (ty - g.position.y) * 0.25;
      g.position.z += (tz - g.position.z) * 0.25;
      g.rotation.y += (rot - g.rotation.y) * 0.25;
      g.rotation.x = 0;
      if (Math.max(Math.abs(tx - g.position.x), Math.abs(ty - g.position.y), Math.abs(tz - g.position.z), Math.abs(sc - g.scale.x), Math.abs(rot - g.rotation.y)) > .001) {
        state.invalidate();
      } else {
        g.position.set(tx, ty, tz);
        g.rotation.y = rot;
        g.scale.setScalar(sc);
      }
    } else {
      state.invalidate();
      const x = buildingStart.current?.x ?? fallbackStart[0];
      const y = buildingStart.current?.y ?? fallbackStart[1];
      const z = buildingStart.current?.z ?? fallbackStart[2];
      g.position.set(x + (tx - x) * e, y + (ty - y) * e + arc, z + (tz - z) * e);
      g.rotation.y = rot + (1 - e) * 0.6;
      g.rotation.x = (1 - e) * -0.5;
    }
  });

  return (
    <group ref={ref} position={fallbackStart}>
      <CardMesh texture={tex} />
      {tc.card.virtual && (
        <Html position={[CARD_W / 2 - 0.12, 0.03, -CARD_H / 2 + 0.14]} center zIndexRange={[6, 0]} className="table-virtual">
          <span>虚</span>
        </Html>
      )}
      {landed && tc.cancelled && (
        <Html position={[0, 0.04, 0]} center zIndexRange={[6, 0]} className="table-cancelled">
          <span>已抵消</span>
        </Html>
      )}
      {landed && showLabel && (
        <Html position={[0, 0.02, labelAbove ? -CARD_H / 2 - 0.2 : CARD_H / 2 + 0.2]} center zIndexRange={[5, 0]} className="pile-label table-note">
          <span>{label}</span>
        </Html>
      )}
    </group>
  );
}

const MAX_LAYERS = 24;
function layerOffset(i: number): [number, number, number] {
  return [((i * 7) % 3) * .006, i * CARD_T * 1.05, ((i * 5) % 3) * .006];
}

// All face-down sheets in a pile use one instanced mesh. The top discard
// stays separate so its visible face can change without rebuilding the stack.
function StackedBacks({ count }: { count: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const stack = mesh.current!;
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < MAX_LAYERS; i++) {
      stack.setMatrixAt(i, matrix.makeTranslation(...layerOffset(i)));
    }
    stack.instanceMatrix.needsUpdate = true;
  }, []);
  return <instancedMesh ref={mesh} args={[cardGeometry, undefined, MAX_LAYERS]} count={count}
    frustumCulled={false} castShadow receiveShadow><CardMaterials texture={null}/></instancedMesh>;
}

function Pile({ position, count, label, faceTex, rot = 0.08, scale = 1, boiling = false }: { boiling?: boolean; position: [number, number, number]; count: number; label: string; faceTex?: THREE.Texture | null; rot?: number; scale?: number }) {
  const layers = Math.min(MAX_LAYERS, Math.ceil(count / 2));
  return (
    <group name={label==='牌堆'?'draw-stack':'discard-stack'} position={position} rotation-y={rot} scale={scale}>
      {layers > 0 && <StackedBacks count={faceTex ? layers - 1 : layers}/>}
      {layers > 0 && faceTex && <group position={layerOffset(layers - 1)}><CardMesh texture={faceTex}/></group>}
      <Html position={[CARD_W / 2 + 0.54, 0.05, 0]} center zIndexRange={[5, 0]} className="pile-label">
        <span data-pile={label === '牌堆' ? 'deck' : 'discard'} data-boiling={boiling||undefined}>
          {label} {count}
        </span>
      </Html>
    </group>
  );
}

/** 与牌同尺寸的圆角细线框贴图：1px 旧黄铜，透明度 0.5 */
let FRAME_TEX: THREE.CanvasTexture | null = null;
function cardFrameTexture() {
  if (FRAME_TEX) return FRAME_TEX;
  const W = 256;
  const H = Math.round((W * CARD_H) / CARD_W);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.strokeStyle = 'rgba(181,152,96,0.5)';
  g.lineWidth = 3;
  const r = 14;
  g.beginPath();
  g.roundRect(3, 3, W - 6, H - 6, r);
  g.stroke();
  FRAME_TEX = new THREE.CanvasTexture(c);
  FRAME_TEX.colorSpace = THREE.SRGBColorSpace;
  FRAME_TEX.anisotropy = 8;
  return FRAME_TEX;
}

function DiscardPile({ position, count, top, scale = 1 }: { position: [number, number, number]; count: number; top: TableCard['card'] | null; scale?: number }) {
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    let alive = true;
    if (top) cardTexture(top).then((t) => alive && setTex(t));
    else setTex(null);
    return () => {
      alive = false;
    };
  }, [top]);
  const frame = useMemo(() => cardFrameTexture(), []);
  return (
    <group name="discard-zone" position={position} scale={scale}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.003, 0]}>
        <planeGeometry args={[CARD_W, CARD_H]} />
        <meshBasicMaterial map={frame} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      {count > 0 ? (
        <Pile position={[0, 0, 0]} count={count} label="弃牌" faceTex={tex} rot={0} />
      ) : (
        <Html position={[CARD_W / 2 + 0.54, 0.05, 0]} center zIndexRange={[5, 0]} className="pile-label">
          <span data-pile="discard">弃牌 0</span>
        </Html>
      )}
    </group>
  );
}

/** 地面只接收阴影，背景环境由二维远景层承担 */
function Floor() {
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, -0.01, 0]} receiveShadow>
      <planeGeometry args={[60, 40]} />
      <shadowMaterial transparent opacity={0.45} />
    </mesh>
  );
}

export { screenAnchors } from './transferAnchors';

function stackHeight(count: number) {
  return Math.max(0, Math.min(MAX_LAYERS, Math.ceil(count / 2)) - 1) * CARD_T * 1.05 + CARD_T / 2;
}

// Keep a strip of exposed felt between the *edges* of the two full-height stacks.
function pileLayout(height: number) {
  const small = height <= 800;
  const x = small ? 2.67 : 2.43;
  return {scale:small ? .8 : 1, deck:[x,0,small ? -.12 : -.24] as Vec, discard:[x+.46,0,small ? 1.90 : 2.26] as Vec};
}

const pileZones = ['deck', 'discard'] as const;
function DeckProjector({deck,discard}: {deck:Vec;discard:Vec}) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    for (let i = 0; i < pileZones.length; ++i) {
      const zone = pileZones[i];
      v.fromArray(zone === 'deck' ? deck : discard).project(camera);
      screenAnchors[zone].x = (v.x + 1) * .5 * size.width;
      screenAnchors[zone].y = (1 - v.y) * .5 * size.height;
    }
  });
  return null;
}

type Vec = [number, number, number];
interface Waypoint {
  /** 到达此点的时间（毫秒，自生成起） */
  t: number;
  pos: Vec;
  rotY: number;
  rotX?: number;
  /** 两点之间的弧高 */
  arc?: number;
}

interface FxCard {
  id: string;
  card: Card;
  path: Waypoint[];
  label?: string;
  /** 显示标签的时间窗（毫秒） */
  labelWindow?: [number, number];
}

function easeInOut(p: number) {
  return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
}

function PathCard({ fx, onDone }: { fx: FxCard; onDone: (id: string) => void }) {
  const ref = useRef<THREE.Group>(null);
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  const [showLabel, setShowLabel] = useState(false);
  const born = useRef<number | null>(null);
  const done = useRef(false);
  useEffect(() => {
    let alive = true;
    cardTexture(fx.card).then((t) => alive && setTex(t));
    return () => {
      alive = false;
    };
  }, [fx.card]);
  useFrame((state) => {
    const g = ref.current;
    if (!g) return;
    const now = stageFrameTime();
    if (born.current === null) born.current = now;
    const t = now - born.current;
    const path = fx.path;
    const last = path[path.length - 1];
    if (t >= last.t) {
      if (!done.current) {
        done.current = true;
        onDone(fx.id);
      }
      g.visible = false;
      return;
    }
    state.invalidate();
    let i = 0;
    while (i < path.length - 2 && t >= path[i + 1].t) i++;
    const a = path[i];
    const b = path[i + 1];
    const p = t <= a.t ? 0 : Math.min(1, (t - a.t) / Math.max(1, b.t - a.t));
    const e = easeInOut(p);
    g.visible = t >= path[0].t;
    g.position.set(a.pos[0] + (b.pos[0] - a.pos[0]) * e, a.pos[1] + (b.pos[1] - a.pos[1]) * e + Math.sin(p * Math.PI) * (b.arc ?? 0), a.pos[2] + (b.pos[2] - a.pos[2]) * e);
    g.rotation.y = a.rotY + (b.rotY - a.rotY) * e;
    g.rotation.x = (a.rotX ?? 0) + ((b.rotX ?? 0) - (a.rotX ?? 0)) * e;
    if (fx.labelWindow) {
      const on = t >= fx.labelWindow[0] && t < fx.labelWindow[1];
      if (on !== showLabel) setShowLabel(on);
    }
  });
  return (
    <group ref={ref} position={fx.path[0].pos} visible={false}>
      <CardMesh texture={tex} />
      {showLabel && fx.label && (
        <Html position={[0, 0.02, CARD_H / 2 + 0.2]} center zIndexRange={[5, 0]} className="pile-label table-note discard-note">
          <span>{fx.label}</span>
        </Html>
      )}
    </group>
  );
}

/** 回合结束清桌：离开公共区的牌依次飞入弃牌堆；弃牌阶段的牌先在桌前摊开展示 */
function DiscardFxLayer({ table, discardFx, seats, names, reduced, landing }: { landing: Vec; table: TableCard[]; discardFx: TableSceneProps['discardFx']; seats: Record<number, SeatPos>; names: Record<number, string>; reduced: boolean }) {
  const [items, setItems] = useState<FxCard[]>([]);
  const prevTable = useRef<TableCard[]>(table);
  const seenDiscard = useRef<number | null>(discardFx?.key ?? null);

  // 公共区被清空的牌：从原位置飞入弃牌堆
  useEffect(() => {
    const prev = prevTable.current;
    prevTable.current = table;
    if (reduced) return;
    const keep = new Set(table.map((t) => t.seq));
    const gone = prev.map((tc, i) => ({ tc, i })).filter(({ tc }) => !keep.has(tc.seq));
    if (!gone.length) return;
    const add: FxCard[] = gone.map(({ tc, i }, k) => {
      const [x, y, z, rot] = slotPos(i, prev.length);
      const t0 = 120 + k * 70;
      return {
        id: `retire-${tc.seq}`,
        card: tc.card,
        path: [
          { t: 0, pos: [x, y, z], rotY: rot },
          { t: t0, pos: [x, y, z], rotY: rot },
          { t: t0 + 480, pos: landing, rotY: 0.08, arc: 0.7 },
        ],
      };
    });
    setItems((s) => [...s, ...add]);
  }, [table, reduced]);

  // 弃牌阶段：从座位飞到桌前一排展示，停留片刻后飞入弃牌堆
  useEffect(() => {
    if (!discardFx || discardFx.key === seenDiscard.current) return;
    seenDiscard.current = discardFx.key;
    if (reduced) return;
    const from = SEAT_ANCHOR[seats[discardFx.pid]];
    const n = discardFx.cards.length;
    const gap = Math.min(CARD_W + 0.15, 3.6 / Math.max(1, n));
    const add: FxCard[] = discardFx.cards.map((card, k) => {
      const x = PLAY_CX + (k - (n - 1) / 2) * gap;
      // 弃牌与清桌同时发生，公共区此时正好空出，直接在公共区中央展示
      const show: Vec = [x, 0.05 + k * 0.004, 0.3];
      const rot = ((k * 29) % 5) * 0.02 - 0.04;
      const t0 = k * 90;
      return {
        id: `discard-${discardFx.key}-${card.id}`,
        card,
        label: k === Math.floor((n - 1) / 2) ? `${names[discardFx.pid]} 弃置` : undefined,
        labelWindow: [t0 + 420, 1500],
        path: [
          { t: t0, pos: from, rotY: rot + 0.5, rotX: -0.5 },
          { t: t0 + 420, pos: show, rotY: rot, arc: 0.9 },
          { t: 1500 + k * 70, pos: show, rotY: rot },
          { t: 1980 + k * 70, pos: landing, rotY: 0.08, arc: 0.6 },
        ],
      };
    });
    setItems((s) => [...s, ...add]);
  }, [discardFx, seats, names, reduced]);

  const onDone = (id: string) => setItems((s) => s.filter((x) => x.id !== id));
  return (
    <>
      {items.map((fx) => (
        <PathCard key={fx.id} fx={fx} onDone={onDone} />
      ))}
    </>
  );
}

/** 依据画面宽高比调整镜头，保证桌面在不同分辨率下完整 */
function CameraRig({ reduced }: { reduced: boolean }) {
  useCameraShakeRig(reduced);
  const { camera, size, invalidate } = useThree();
  useLayoutEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const aspect = size.width / size.height;
    // 俯视约 46°
    const dist = aspect < 1.7 ? 13.6 : 12.8;
    const angle = (46 * Math.PI) / 180;
    cam.position.set(0, Math.sin(angle) * dist, Math.cos(angle) * dist + 0.4);
    cam.fov = aspect < 1.7 ? 40 : 38;
    cam.lookAt(0, -0.2, 0.5);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    invalidate();
  }, [camera, size, invalidate]);
  return null;
}

export interface TableSceneProps {
  table: TableCard[];
  seats: Record<number, SeatPos>;
  deckCount: number;
  discard: TableCard['card'][];
  hiddenDiscardIds?: string[];
  inkStarted?: number;
  reduced: boolean;
  flyMs: number;
  names: Record<number, string>;
  lastDraw: { pid: number; count: number; key: number } | null;
  discardFx: { pid: number; cards: Card[]; key: number } | null;
  /** 当前行动者的座位，用于桌面光斑；对局结束时为 null */
  turnSeat: SeatPos | null;
}

/** 每个座位前方的桌面位置：在角色框与公共出牌区之间，用于筹码与当前回合光斑 */
const SEAT_FRONT: Record<SeatPos, [number, number, number]> = {
  rightUpper: [3.5, 0, -1],
  leftUpper: [-3.5, 0, -1],
  self: [-3.35, 0, 2.05],
  left: [-5.5, 0, .86],
  topLeft: [-2.3, 0, -1.95],
  top: [0.85, 0, -2.05],
  topRight: [2.1, 0, -2.15],
  right: [5.5, 0, .86],
};

const feltVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;
const feltFragment = /* glsl */ `
  ${GLSL_NOISE_2D}
  varying vec2 vUv;
  uniform float uBreath;
  void main() {
    vec2 p = 2. * vUv - 1.;
    float r2 = dot(p,p);
    float edge = 1. - smoothstep(.48, 1., r2);
    float core = exp(-4.8*r2), halo = exp(-2.2*r2);
    float grain = noise2D(vUv * vec2(140.,92.));
    vec3 tint = mix(vec3(.24,.50,.34), vec3(.95,.76,.40), core);
    float alpha = edge * (.22*halo + .28*core) * (.9 + .1*grain) * uBreath;
    gl_FragColor = vec4(tint, alpha);
  }
`;

function TurnGlow({ seat, reduced }: { seat: SeatPos | null; reduced: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const uniforms = useMemo(() => ({ uBreath: { value: 1 } }), []);
  const origin = useMemo(() => new THREE.Vector3(), []);
  const target = seat ? SEAT_FRONT[seat] : null;
  const wake = useThree(state => state.invalidate);
  const placed = useRef(false);
  const started = useRef(0);
  useAmbientFrames(!!target && !reduced, 8);
  useLayoutEffect(() => {
    if (target && ref.current) {
      if (reduced || !placed.current) ref.current.position.set(target[0], .002, target[2]);
      origin.copy(ref.current.position);
      started.current = stageFrameTime();
    }
    placed.current = !!target;
    if (!document.hidden) wake();
  }, [origin, target, reduced, wake]);
  useFrame(state => {
    if (!ref.current || !target || document.hidden) return;
    const t = (stageFrameTime() - started.current) * .001;
    const moving = !reduced && t < .33;
    const lag = moving ? (1 + 24*t) * Math.exp(-24*t) : 0;
    ref.current.position.set(target[0] + (origin.x-target[0])*lag, .002, target[2] + (origin.z-target[2])*lag);
    uniforms.uBreath.value = reduced ? 1 : 1 + .045*Math.sin(t*1.4);
    if (moving) state.invalidate();
  });
  if (!target) return null;
  return <group ref={ref} name="turn-felt-bounce">
    <mesh rotation-x={-Math.PI / 2}>
      <planeGeometry args={[3.6, 2.35]} />
      <shaderMaterial uniforms={uniforms} vertexShader={feltVertex} fragmentShader={feltFragment}
        transparent depthWrite={false} toneMapped={false} />
    </mesh>
    <pointLight position={[0, 1.7, 0]} color="#ffd394" intensity={9} distance={7} decay={2} />
  </group>;
}

function BoardPiles({table, seats, names, reduced, deckCount, discard, hiddenDiscardIds = [], discardFx, inkStarted}: TableSceneProps) {
  const height = useThree(t => t.size.height);
  const layout = pileLayout(height);
  const visible = discard.filter(card => !hiddenDiscardIds.includes(card.id));
  const deckY = stackHeight(deckCount) * layout.scale;
  const landing: Vec = [layout.discard[0], stackHeight(visible.length) * layout.scale + .015, layout.discard[2]];
  return <>
    <Pile position={layout.deck} count={deckCount} label="牌堆" scale={layout.scale} boiling={inkStarted!==undefined&&!reduced}/>
    <DiscardPile position={layout.discard} count={visible.length} top={visible[visible.length-1] ?? null} scale={layout.scale}/>
    <DeckProjector deck={[layout.deck[0],deckY,layout.deck[2]]} discard={landing}/>
    {inkStarted !== undefined && !reduced && <group position={[layout.deck[0],deckY+.015,layout.deck[2]]} scale={layout.scale}>
      <InkBoil key={inkStarted} started={inkStarted}/>
    </group>}
    <DiscardFxLayer table={table} discardFx={discardFx} seats={seats} names={names} reduced={reduced} landing={landing}/>
  </>;
}

function BoardObjects(props: TableSceneProps) {
  const { table, seats, reduced, flyMs, names, turnSeat } = props;
  const frameloop = useVisibleDemandLoop();
  return (
    <Canvas
      className="scene"
      frameloop={frameloop}
      shadows
      dpr={[1, 1.5]}
      gl={{ antialias: true, alpha: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      camera={{ fov: 38, near: 0.1, far: 120 }}
    >
      <CameraRig reduced={reduced} />
      <ambientLight intensity={0.32} color="#d9c7a6" />
      <hemisphereLight args={['#f1d9a8', '#1a120d', 0.35]} />
      <spotLight
        position={[0, 11, 1.5]}
        angle={0.62}
        penumbra={0.75}
        intensity={260}
        decay={2}
        color="#fff0d8"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-radius={6}
      />
      <pointLight position={[-9, 5, -6]} intensity={30} color="#e7b46a" />
      <pointLight position={[9, 5, -6]} intensity={30} color="#e7b46a" />
      <Floor />
      <TurnGlow seat={turnSeat} reduced={reduced} />
      <BoardPiles {...props}/>
      {table.map((tc, i) => (
        <FlyingCard key={tc.seq} tc={tc} index={i} total={table.length} seat={seats[tc.from]} reduced={reduced} duration={flyMs} label={`${names[tc.from]} ${tc.note}`.trim()} showLabel={i >= table.length - SPREAD} labelAbove={(table.length - 1 - i) % 2 === 1} />
      ))}
    </Canvas>
  );
}

export function TableScene(props: TableSceneProps) {
  return <>
    <div className="salon-board" aria-hidden="true"><WindowRain scene="table" reduced={props.reduced}/></div>
    <TableSceneBoundary fallback={<TableSurface {...props} />}>
      <BoardObjects {...props} />
    </TableSceneBoundary>
  </>;
}
