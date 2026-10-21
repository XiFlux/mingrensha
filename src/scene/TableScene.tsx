import { Html } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Card, SeatPos, TableCard } from '../game/types';
import { COLORS } from '../theme';
import { cardBackTexture, cardTexture, chipTexture, feltTexture, playAreaTexture, woodTexture } from './textures';

/** 椭圆桌面半轴（世界单位） */
const A = 6.4;
const B = 3.6;
const RAIL = 0.62;
const CARD_W = 1.24;
const CARD_H = 1.72;
const CARD_T = 0.014;

/** 公共出牌区的中心 x：略向左偏，给右下角的牌堆与弃牌区让位 */
const PLAY_CX = -0.9;

/** 各座位在桌沿上的出牌起点 */
const SEAT_ANCHOR: Record<SeatPos, [number, number, number]> = {
  self: [-4.8, 1.4, 3.6],
  right: [6.6, 1.2, 0.4],
  topRight: [4.4, 1.2, -3.4],
  top: [0, 1.2, -4.0],
  topLeft: [-4.4, 1.2, -3.4],
  left: [-6.6, 1.2, 0.4],
};

function ellipseShape(a: number, b: number, seg = 128) {
  const s = new THREE.Shape();
  for (let i = 0; i <= seg; i++) {
    const t = (i / seg) * Math.PI * 2;
    const x = Math.cos(t) * a;
    const y = Math.sin(t) * b;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  return s;
}

function ellipsePath(a: number, b: number, seg = 128) {
  const p = new THREE.Path();
  for (let i = 0; i <= seg; i++) {
    const t = -(i / seg) * Math.PI * 2;
    const x = Math.cos(t) * a;
    const y = Math.sin(t) * b;
    if (i === 0) p.moveTo(x, y);
    else p.lineTo(x, y);
  }
  return p;
}

function ringGeometry(aOut: number, bOut: number, aIn: number, bIn: number, depth: number, bevel: number) {
  const shape = ellipseShape(aOut, bOut);
  shape.holes.push(ellipsePath(aIn, bIn));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 96 });
  g.rotateX(-Math.PI / 2);
  return g;
}

function ellipseTube(a: number, b: number, y: number, radius: number) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < 160; i++) {
    const t = (i / 160) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(t) * a, y, Math.sin(t) * b));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  return new THREE.TubeGeometry(curve, 320, radius, 10, true);
}

function Table() {
  const felt = useMemo(() => {
    const t = feltTexture();
    t.repeat.set(0.16, 0.16);
    return t;
  }, []);
  const wood = useMemo(() => {
    const t = woodTexture();
    t.repeat.set(0.09, 0.32);
    return t;
  }, []);
  const deco = useMemo(() => playAreaTexture(), []);
  const railGeo = useMemo(() => ringGeometry(A + RAIL, B + RAIL, A - 0.02, B - 0.02, 0.5, 0.11), []);
  const apronGeo = useMemo(() => ringGeometry(A + RAIL - 0.12, B + RAIL - 0.12, A - 0.3, B - 0.3, 0.55, 0.04), []);
  const feltGeo = useMemo(() => new THREE.ShapeGeometry(ellipseShape(A + 0.05, B + 0.05), 1).rotateX(-Math.PI / 2), []);
  const brassIn = useMemo(() => ellipseTube(A + 0.02, B + 0.02, 0.24, 0.035), []);
  const brassOut = useMemo(() => ellipseTube(A + RAIL + 0.1, B + RAIL + 0.1, -0.02, 0.028), []);

  const brass = (
    <meshStandardMaterial color={COLORS.brass} metalness={0.85} roughness={0.42} envMapIntensity={0.6} />
  );

  return (
    <group>
      {/* 绿呢桌面 */}
      <mesh geometry={feltGeo} receiveShadow>
        <meshStandardMaterial map={felt} roughness={0.96} metalness={0} color="#cfe0d8" />
      </mesh>
      {/* 公共出牌区印花 */}
      <mesh rotation-x={-Math.PI / 2} position={[PLAY_CX, 0.004, 0.25]} receiveShadow>
        <planeGeometry args={[4.7, 4.05]} />
        <meshStandardMaterial map={deco} transparent roughness={0.95} depthWrite={false} />
      </mesh>
      {/* 胡桃木桌沿 */}
      <mesh geometry={railGeo} position={[0, -0.24, 0]} castShadow receiveShadow>
        <meshStandardMaterial map={wood} roughness={0.48} metalness={0.05} color="#d9c2b0" />
      </mesh>
      {/* 桌裙 */}
      <mesh geometry={apronGeo} position={[0, -0.85, 0]} receiveShadow>
        <meshStandardMaterial map={wood} roughness={0.6} color="#9c8676" />
      </mesh>
      {/* 黄铜嵌条 */}
      <mesh geometry={brassIn} castShadow>
        {brass}
      </mesh>
      <mesh geometry={brassOut}>{brass}</mesh>
    </group>
  );
}

function Chips({ position, colors, count }: { position: [number, number, number]; colors: string[]; count: number[] }) {
  const tex = useMemo(() => colors.map((c) => chipTexture(c)), [colors]);
  return (
    <group position={position}>
      {count.map((n, s) =>
        Array.from({ length: n }, (_, i) => (
          <mesh key={`${s}-${i}`} position={[s * 0.36 - (count.length - 1) * 0.18, 0.035 + i * 0.062, (s % 2) * 0.12]} rotation-y={i * 0.7} castShadow receiveShadow>
            <cylinderGeometry args={[0.17, 0.17, 0.058, 32]} />
            <meshStandardMaterial attach="material-0" map={tex[s]} roughness={0.5} />
            <meshStandardMaterial attach="material-1" color={colors[s]} roughness={0.45} />
            <meshStandardMaterial attach="material-2" color={colors[s]} roughness={0.45} />
          </mesh>
        )),
      )}
    </group>
  );
}

function Ashtray({ position }: { position: [number, number, number] }) {
  const geo = useMemo(() => {
    const pts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.34, 0),
      new THREE.Vector2(0.38, 0.03),
      new THREE.Vector2(0.38, 0.1),
      new THREE.Vector2(0.33, 0.11),
      new THREE.Vector2(0.28, 0.05),
      new THREE.Vector2(0, 0.05),
    ];
    return new THREE.LatheGeometry(pts, 48);
  }, []);
  return (
    <mesh geometry={geo} position={position} castShadow receiveShadow>
      <meshStandardMaterial color="#8f7444" metalness={0.8} roughness={0.38} />
    </mesh>
  );
}

const BACK = { tex: null as THREE.Texture | null };

function CardMesh({ texture }: { texture: THREE.Texture | null }) {
  const back = useMemo(() => (BACK.tex ??= cardBackTexture()), []);
  return (
    <mesh castShadow receiveShadow>
      <boxGeometry args={[CARD_W, CARD_T, CARD_H]} />
      <meshStandardMaterial attach="material-0" color="#d8ccb4" />
      <meshStandardMaterial attach="material-1" color="#d8ccb4" />
      <meshStandardMaterial attach="material-2" map={texture ?? back} roughness={0.72} color={texture ? '#ffffff' : '#ffffff'} />
      <meshStandardMaterial attach="material-3" map={back} roughness={0.72} />
      <meshStandardMaterial attach="material-4" color="#d8ccb4" />
      <meshStandardMaterial attach="material-5" color="#d8ccb4" />
    </mesh>
  );
}

function slotPos(i: number, n: number): [number, number, number, number] {
  const maxSpan = 3.4;
  const gap = Math.min(CARD_W + 0.22, n > 1 ? (maxSpan - CARD_W) / (n - 1) : 0);
  const x = PLAY_CX + (i - (n - 1) / 2) * gap;
  const rot = ((i * 37) % 7) * 0.012 - 0.036;
  return [x, 0.012 + i * 0.004, 0.12, rot];
}

function FlyingCard({ tc, index, total, seat, reduced, duration, label, showLabel = true }: { tc: TableCard; index: number; total: number; seat: SeatPos; reduced: boolean; duration: number; label: string; showLabel?: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  const [landed, setLanded] = useState(reduced);
  const born = useRef<number | null>(null);
  const start = SEAT_ANCHOR[seat];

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
    const now = state.clock.elapsedTime * 1000;
    if (born.current === null) born.current = now;
    const [tx, ty, tz, rot] = slotPos(index, total);
    const p = reduced ? 1 : Math.min(1, (now - born.current) / duration);
    const e = 1 - Math.pow(1 - p, 3);
    const arc = Math.sin(p * Math.PI) * 0.9;
    // 到位后平滑跟随（公共区重新排布时）
    if (p >= 1) {
      if (!landed) setLanded(true);
      g.position.x += (tx - g.position.x) * 0.25;
      g.position.y += (ty - g.position.y) * 0.25;
      g.position.z += (tz - g.position.z) * 0.25;
      g.rotation.y += (rot - g.rotation.y) * 0.25;
      g.rotation.x = 0;
    } else {
      g.position.set(start[0] + (tx - start[0]) * e, start[1] + (ty - start[1]) * e + arc, start[2] + (tz - start[2]) * e);
      g.rotation.y = rot + (1 - e) * 0.6;
      g.rotation.x = (1 - e) * -0.5;
    }
  });

  return (
    <group ref={ref} position={start}>
      <CardMesh texture={tex} />
      {landed && showLabel && (
        <Html position={[0, 0.02, CARD_H / 2 + 0.2]} center zIndexRange={[5, 0]} className="pile-label table-note">
          <span>{label}</span>
        </Html>
      )}
    </group>
  );
}

function Pile({ position, count, label, faceTex }: { position: [number, number, number]; count: number; label: string; faceTex?: THREE.Texture | null }) {
  const layers = Math.min(24, Math.ceil(count / 2));
  return (
    <group position={position} rotation-y={0.08}>
      {Array.from({ length: layers }, (_, i) => (
        <group key={i} position={[((i * 7) % 3) * 0.006, i * CARD_T * 1.05, ((i * 5) % 3) * 0.006]}>
          <CardMesh texture={i === layers - 1 ? faceTex ?? null : null} />
        </group>
      ))}
      <Html position={[0, 0.05, CARD_H / 2 + 0.22]} center zIndexRange={[5, 0]} className="pile-label">
        <span>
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

function DiscardPile({ position, count, top }: { position: [number, number, number]; count: number; top: TableCard['card'] | null }) {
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
    <group position={position}>
      <mesh rotation-x={-Math.PI / 2} rotation-z={-0.08} position={[0, 0.003, 0]}>
        <planeGeometry args={[CARD_W, CARD_H]} />
        <meshBasicMaterial map={frame} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      {count > 0 ? (
        <Pile position={[0, 0, 0]} count={count} label="弃牌" faceTex={tex} />
      ) : (
        <Html position={[0, 0.05, CARD_H / 2 + 0.22]} center zIndexRange={[5, 0]} className="pile-label">
          <span>弃牌 0</span>
        </Html>
      )}
    </group>
  );
}

/** 地面只接收阴影，背景环境由二维远景层承担 */
function Floor() {
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, -1.45, 0]} receiveShadow>
      <planeGeometry args={[60, 40]} />
      <shadowMaterial transparent opacity={0.45} />
    </mesh>
  );
}

/** 牌堆与弃牌区：收进桌心一侧，任何分辨率下都不被右侧角色框压住 */
const DECK_POS: [number, number, number] = [2.65, 0, -0.75];


/** 牌堆顶在屏幕上的位置（像素，相对画布左上），二维手牌的摸牌动画从这里起飞 */
export const screenAnchors = { deck: { x: 0, y: 0 }, discard: { x: 0, y: 0 } };

function deckTopY(count: number) {
  return Math.min(24, Math.ceil(count / 2)) * CARD_T * 1.05;
}

function DeckProjector({ deckCount }: { deckCount: number }) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    v.set(DECK_POS[0], deckTopY(deckCount) + 0.05, DECK_POS[2]).project(camera);
    screenAnchors.deck.x = ((v.x + 1) / 2) * size.width;
    screenAnchors.deck.y = ((1 - v.y) / 2) * size.height;
    v.set(...discardTop()).project(camera);
    screenAnchors.discard.x = ((v.x + 1) / 2) * size.width;
    screenAnchors.discard.y = ((1 - v.y) / 2) * size.height;
  });
  return null;
}

/* ---------- 弃牌与回合清桌的过渡：先摊开展示，再飞入弃牌堆 ---------- */

const DISCARD_POS: [number, number, number] = [2.65, 0, 1.35];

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
    const now = state.clock.elapsedTime * 1000;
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

function discardTop(): Vec {
  return [DISCARD_POS[0], 0.42, DISCARD_POS[2]];
}

/** 回合结束清桌：离开公共区的牌依次飞入弃牌堆；弃牌阶段的牌先在桌前摊开展示 */
function DiscardFxLayer({ table, discardFx, seats, names, reduced }: { table: TableCard[]; discardFx: TableSceneProps['discardFx']; seats: Record<number, SeatPos>; names: Record<number, string>; reduced: boolean }) {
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
          { t: t0 + 480, pos: discardTop(), rotY: 0.08, arc: 0.7 },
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
          { t: 1980 + k * 70, pos: discardTop(), rotY: 0.08, arc: 0.6 },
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
function CameraRig() {
  const { camera, size } = useThree();
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const aspect = size.width / size.height;
    // 俯视约 46°
    const dist = aspect < 1.7 ? 13.6 : 12.8;
    const angle = (46 * Math.PI) / 180;
    cam.position.set(0, Math.sin(angle) * dist, Math.cos(angle) * dist + 0.4);
    cam.fov = aspect < 1.7 ? 40 : 38;
    cam.lookAt(0, -0.2, 0.5);
    cam.updateProjectionMatrix();
  }, [camera, size]);
  return null;
}

export interface TableSceneProps {
  animateAfter?:number;
  frameloop?: 'always' | 'demand';
  table: TableCard[];
  seats: Record<number, SeatPos>;
  deckCount: number;
  discard: TableCard['card'][];
  discardCount?: number;
  hiddenDiscardIds?: string[];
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
  self: [-3.7, 0, 2.55],
  left: [-3.85, 0, 0.6],
  topLeft: [-2.3, 0, -1.95],
  top: [0.85, 0, -2.05],
  topRight: [2.1, 0, -2.15],
  right: [3.75, 0, 0.35],
};

/** 筹码堆为固定道具：配色按座位固定，提升为模块常量，避免每次重渲染重建条纹贴图 */
const CHIP_STYLE: Record<SeatPos, { colors: string[]; count: number[] }> = {
  self: { colors: ['#B59860', '#7a2a26'], count: [4, 2] },
  left: { colors: ['#1d4d40'], count: [4] },
  topLeft: { colors: ['#7a2a26', '#E8DCC5'], count: [4, 3] },
  top: { colors: ['#B59860'], count: [5] },
  topRight: { colors: ['#1d4d40', '#B59860'], count: [3, 4] },
  right: { colors: ['#E8DCC5', '#7a2a26'], count: [3, 3] },
};

/** 当前行动者座位前的桌面暖光斑：随行动者切换平移（约 250ms），减少动态效果时直接跳转 */
function TurnGlow({ seat, reduced }: { seat: SeatPos | null; reduced: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grd.addColorStop(0, 'rgba(255,214,150,1)');
    grd.addColorStop(0.45, 'rgba(240,190,120,0.55)');
    grd.addColorStop(1, 'rgba(240,190,120,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  const target = seat ? SEAT_FRONT[seat] : null;
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m || !target) return;
    const k = reduced ? 1 : Math.min(1, dt * 14);
    m.position.x += (target[0] - m.position.x) * k;
    m.position.z += (target[2] - m.position.z) * k;
  });
  if (!target) return null;
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} position={[target[0], 0.002, target[2]]}>
      <planeGeometry args={[2.8, 2.0]} />
      <meshBasicMaterial map={tex} transparent opacity={0.18} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

function AnimationFrames({eventKey}:{eventKey:string}){
  const invalidate=useThree(state=>state.invalidate);
  useEffect(()=>{let raf=0;const until=performance.now()+2600;const frame=()=>{invalidate();if(performance.now()<until)raf=requestAnimationFrame(frame);};raf=requestAnimationFrame(frame);return()=>cancelAnimationFrame(raf);},[eventKey,invalidate]);
  return null;
}
export function TableScene({ table, seats, deckCount, discard, discardCount, hiddenDiscardIds = [], reduced, flyMs, names, discardFx, turnSeat, frameloop = 'always',animateAfter=-1 }: TableSceneProps) {
  return (
    <Canvas
      className="scene"
      frameloop={frameloop}
      shadows
      dpr={[1, 1.5]}
      gl={{ antialias: true, alpha: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      camera={{ fov: 38, near: 0.1, far: 120 }}
    >
      <CameraRig />
      {frameloop==='demand'&&<AnimationFrames eventKey={`${table.map(c=>c.seq).join(',')}:${discardFx?.key??0}:${turnSeat}`}/>}
      <ambientLight intensity={0.32} color="#d9c7a6" />
      <hemisphereLight args={['#f1d9a8', '#1a120d', 0.35]} />
      <spotLight
        position={[0, 11, 1.5]}
        angle={0.62}
        penumbra={0.75}
        intensity={260}
        decay={2}
        color="#ffd9a0"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-radius={6}
      />
      <pointLight position={[-9, 5, -6]} intensity={30} color="#e7b46a" />
      <pointLight position={[9, 5, -6]} intensity={30} color="#e7b46a" />
      <Floor />
      <Table />
      {[...new Set(Object.values(seats))].map((seat) => (
        <Chips key={seat} position={SEAT_FRONT[seat]} colors={CHIP_STYLE[seat].colors} count={CHIP_STYLE[seat].count} />
      ))}
      <TurnGlow seat={turnSeat} reduced={reduced} />
      <Ashtray position={[-5.2, 0, -1.55]} />
      <Pile position={DECK_POS} count={deckCount} label="牌堆" />
      <DeckProjector deckCount={deckCount} />
      <DiscardPile position={DISCARD_POS} count={discardCount ?? discard.length} top={discard.filter(c => !hiddenDiscardIds.includes(c.id)).slice(-1)[0] ?? null} />
      {table.map((tc, i) => (
        <FlyingCard key={tc.seq} tc={tc} index={i} total={table.length} seat={seats[tc.from]} reduced={reduced||tc.seq<=animateAfter} duration={flyMs} label={`${names[tc.from]} ${tc.note}`.trim()} showLabel={table.length <= 4 || i >= table.length - 3} />
      ))}
      <DiscardFxLayer table={table} discardFx={discardFx} seats={seats} names={names} reduced={reduced} />
    </Canvas>
  );
}
