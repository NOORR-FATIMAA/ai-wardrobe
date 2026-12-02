import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { DoubleSide, type Group, type Mesh } from 'three';
import type { WardrobeItem } from '@/lib/types';
import { clamp, DragRotate, type DragState } from './controls';
import { aspectOf, useItemPicture, useTexture } from './textures';

// Wardrobe dimensions (scene units ≈ metres × 2).
export const W = 4.2;
const H = 4.6;
const D = 1.3;
const T = 0.08; // panel thickness
const RAIL_Y = 1.45;
const TOP_SHELF_Y = 1.75;
const FLOOR_Y = -H / 2 + T;
const HANGER_GAP = 0.62;
const INNER = W / 2 - T - 0.62; // half the usable rail width (keeps wide garments inside the walls)

const COLORS = {
  body: '#EEE9F7',
  inner: '#F8F6FC',
  edge: '#D9D1EA',
  brass: '#C9A86A',
  handle: '#B8975A',
  hanger: '#7A5A3A',
  light: '#FFE9C2',
};

/** Which part of the wardrobe a piece goes in. */
export function placeOf(item: WardrobeItem): 'rail' | 'shelf' | 'floor' {
  if (item.category === 'shoes') return 'floor';
  if (item.category === 'bag' || item.category === 'accessory') return 'shelf';
  return 'rail';
}

/** How far the rail can scroll (scene units) to reach every hanging piece. */
export function railScrollRange(count: number) {
  return Math.max(0, (count - 1) * HANGER_GAP - INNER * 2);
}

/**
 * The 3D wardrobe: a lacquered armoire whose doors swing open, the user's clothes on hangers along a
 * brass rail (scrolled with `drag.scroll`), bags and accessories on the top shelf, shoes on the floor.
 * Tapping a piece selects it: it slides out towards the viewer, enlarged, and the rest dim.
 */
export function Wardrobe3D({
  items,
  drag,
  open,
  selectedId,
  onSelect,
  reduceMotion,
}: {
  items: WardrobeItem[];
  drag: React.MutableRefObject<DragState>;
  open: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  reduceMotion?: boolean;
}) {
  const rail = useMemo(() => items.filter((i) => placeOf(i) === 'rail'), [items]);
  const shelf = useMemo(() => items.filter((i) => placeOf(i) === 'shelf').slice(0, 5), [items]);
  const floor = useMemo(() => items.filter((i) => placeOf(i) === 'floor').slice(0, 5), [items]);
  const railGroup = useRef<Group>(null);
  // Start the rail centred when it is shorter than the wardrobe.
  const railWidth = (rail.length - 1) * HANGER_GAP;
  const railStart = railWidth < INNER * 2 ? -railWidth / 2 : -INNER;

  useFrame((_, delta) => {
    const s = drag.current;
    if (!s.dragging && s.mode === 'scroll' && Math.abs(s.velocity) > 0.0005) {
      s.scroll = clamp(s.scroll + s.velocity, 0, railScrollRange(rail.length));
      s.velocity *= 0.9;
    }
    if (railGroup.current) {
      const target = -s.scroll;
      railGroup.current.position.x += (target - railGroup.current.position.x) * (reduceMotion ? 1 : 1 - Math.pow(0.0005, Math.min(delta, 0.05)));
    }
  });

  return (
    <DragRotate state={drag} minYaw={-0.6} maxYaw={0.6} reduceMotion={reduceMotion}>
      <group position={[0, 0.1, 0]} onPointerMissed={() => onSelect(null)}>
        <Cabinet open={open} reduceMotion={reduceMotion} />

        {/* Rail and hangers */}
        <mesh position={[0, RAIL_Y, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.035, 0.035, W - T * 2, 16]} />
          <meshStandardMaterial color={COLORS.brass} metalness={0.7} roughness={0.3} />
        </mesh>
        <group ref={railGroup}>
          {rail.map((item, i) => (
            <Hanging
              key={item.id}
              item={item}
              x={railStart + i * HANGER_GAP}
              index={i}
              scroll={drag}
              selected={selectedId === item.id}
              dimmed={Boolean(selectedId) && selectedId !== item.id}
              onSelect={onSelect}
              reduceMotion={reduceMotion}
            />
          ))}
        </group>

        {/* Top shelf: bags and accessories */}
        {shelf.map((item, i) => (
          <Standing
            key={item.id}
            item={item}
            position={[(i - (shelf.length - 1) / 2) * 0.75, TOP_SHELF_Y + T / 2, -0.1]}
            height={0.55}
            selected={selectedId === item.id}
            dimmed={Boolean(selectedId) && selectedId !== item.id}
            onSelect={onSelect}
          />
        ))}

        {/* Floor: shoes */}
        {floor.map((item, i) => (
          <Standing
            key={item.id}
            item={item}
            position={[(i - (floor.length - 1) / 2) * 0.78, FLOOR_Y, 0.15]}
            height={0.42}
            selected={selectedId === item.id}
            dimmed={Boolean(selectedId) && selectedId !== item.id}
            onSelect={onSelect}
          />
        ))}
      </group>
    </DragRotate>
  );
}

/** The armoire: back, sides, top, bottom, top shelf, plinth, a warm light inside, and two doors. */
function Cabinet({ open, reduceMotion }: { open: boolean; reduceMotion?: boolean }) {
  const panel = (key: string, args: [number, number, number], position: [number, number, number], color = COLORS.body) => (
    <mesh key={key} position={position} castShadow receiveShadow>
      <boxGeometry args={args} />
      <meshStandardMaterial color={color} roughness={0.55} metalness={0.05} />
    </mesh>
  );
  return (
    <group>
      {panel('back', [W, H, T], [0, 0, -D / 2], COLORS.inner)}
      {panel('left', [T, H, D], [-W / 2 + T / 2, 0, 0])}
      {panel('right', [T, H, D], [W / 2 - T / 2, 0, 0])}
      {panel('top', [W + 0.12, T * 1.6, D + 0.12], [0, H / 2 + T * 0.3, 0], COLORS.edge)}
      {panel('bottom', [W, T, D], [0, -H / 2 + T / 2, 0])}
      {panel('shelf', [W - T * 2, T * 0.8, D - 0.1], [0, TOP_SHELF_Y, -0.05], COLORS.inner)}
      {panel('plinth', [W + 0.12, 0.18, D + 0.12], [0, -H / 2 - 0.09, 0], COLORS.edge)}
      {/* Warm closet light under the top shelf */}
      <mesh position={[0, TOP_SHELF_Y - 0.07, 0.2]}>
        <boxGeometry args={[W * 0.6, 0.03, 0.06]} />
        <meshBasicMaterial color={COLORS.light} />
      </mesh>
      <pointLight position={[0, TOP_SHELF_Y - 0.3, 0.4]} intensity={2.2} distance={6} decay={1.4} color={COLORS.light} />
      <Door side="left" open={open} reduceMotion={reduceMotion} />
      <Door side="right" open={open} reduceMotion={reduceMotion} />
    </group>
  );
}

/** A door hinged on the wardrobe's outer edge; swings open to ~105° when `open`. */
function Door({ side, open, reduceMotion }: { side: 'left' | 'right'; open: boolean; reduceMotion?: boolean }) {
  const hinge = useRef<Group>(null);
  const sign = side === 'left' ? -1 : 1;
  const width = W / 2;
  useFrame((_, delta) => {
    if (!hinge.current) return;
    const target = open ? sign * -1.85 : 0;
    const ease = reduceMotion ? 1 : 1 - Math.pow(0.02, Math.min(delta, 0.05));
    hinge.current.rotation.y += (target - hinge.current.rotation.y) * ease;
  });
  return (
    <group ref={hinge} position={[sign * (W / 2), 0, D / 2 + T / 2]}>
      <group position={[-sign * (width / 2), 0, 0]}>
        <mesh castShadow>
          <boxGeometry args={[width - 0.02, H, T]} />
          <meshStandardMaterial color={COLORS.body} roughness={0.45} />
        </mesh>
        {/* Raised panel detail */}
        <mesh position={[0, 0, T / 2 + 0.005]}>
          <boxGeometry args={[width - 0.45, H - 0.6, 0.01]} />
          <meshStandardMaterial color={COLORS.edge} roughness={0.6} />
        </mesh>
        {/* Handle near the meeting edge */}
        <mesh position={[-sign * (width / 2 - 0.2), 0, T / 2 + 0.06]}>
          <cylinderGeometry args={[0.025, 0.025, 0.7, 12]} />
          <meshStandardMaterial color={COLORS.handle} metalness={0.8} roughness={0.25} />
        </mesh>
      </group>
    </group>
  );
}

/** A piece on a hanger: wooden hook and bar, the garment picture below it, gently swaying. */
function Hanging({
  item,
  x,
  index,
  scroll,
  selected,
  dimmed,
  onSelect,
  reduceMotion,
}: {
  item: WardrobeItem;
  x: number;
  index: number;
  scroll: React.MutableRefObject<DragState>;
  selected: boolean;
  dimmed: boolean;
  onSelect: (id: string | null) => void;
  reduceMotion?: boolean;
}) {
  const texture = useTexture(useItemPicture(item));
  const group = useRef<Group>(null);
  const garment = useRef<Mesh>(null);
  const aspect = aspectOf(texture);
  const height = 2.05;
  const width = Math.min(1.25, height * aspect);
  // Each hanger sits at a slight angle so the row reads in depth.
  const baseAngle = ((index % 3) - 1) * 0.22;

  useFrame(({ clock }, delta) => {
    const g = group.current;
    if (!g) return;
    const dt = Math.min(delta, 0.05);
    const ease = reduceMotion ? 1 : 1 - Math.pow(0.002, dt);
    // Pieces scrolled outside the wardrobe hide; the selected piece comes forward and faces the viewer.
    const worldX = x - scroll.current.scroll;
    const inside = Math.abs(worldX) <= INNER + 0.05;
    // Selected: move to the centre of the wardrobe (the rail group is offset by -scroll).
    const targetX = selected ? scroll.current.scroll : x;
    g.position.x += (targetX - g.position.x) * ease;
    const targetZ = selected ? 1.9 : 0;
    const targetY = RAIL_Y + (selected ? -0.2 : 0);
    const targetScale = selected ? 1.35 : inside ? 1 : 0.001;
    const targetRot = selected ? 0 : baseAngle;
    g.position.z += (targetZ - g.position.z) * ease;
    g.position.y += (targetY - g.position.y) * ease;
    const sc = g.scale.x + (targetScale - g.scale.x) * ease;
    g.scale.setScalar(sc);
    g.rotation.y += (targetRot - g.rotation.y) * ease;
    if (!reduceMotion) g.rotation.z = Math.sin(clock.elapsedTime * 1.1 + index) * 0.015;
    if (garment.current) {
      const material = garment.current.material as { opacity: number };
      material.opacity += ((dimmed ? 0.35 : 1) - material.opacity) * ease;
    }
  });

  const pick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelect(selected ? null : item.id);
  };

  return (
    <group ref={group} position={[x, RAIL_Y, 0]}>
      {/* Hook */}
      <mesh position={[0, 0.08, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.07, 0.012, 8, 20, Math.PI * 1.4]} />
        <meshStandardMaterial color={COLORS.brass} metalness={0.7} roughness={0.3} />
      </mesh>
      {/* Shoulder bar */}
      <mesh position={[0, -0.12, 0]}>
        <boxGeometry args={[Math.max(0.7, width * 0.75), 0.05, 0.05]} />
        <meshStandardMaterial color={COLORS.hanger} roughness={0.6} />
      </mesh>
      {/* The garment */}
      <mesh ref={garment} position={[0, -0.12 - height / 2, 0.02]} onClick={pick}>
        <planeGeometry args={[width, height]} />
        {texture ? (
          // Unlit: a clothing photo should look exactly like the photo, not shaded like the cabinet.
          // `key` makes this a new material (not the placeholder's, reused with the map added), and the
          // colour is set explicitly: a reused material can keep a black colour once `color` is removed.
          <meshBasicMaterial key="photo" map={texture} color="#FFFFFF" transparent alphaTest={0.05} side={DoubleSide} toneMapped={false} />
        ) : (
          <meshBasicMaterial key="placeholder" color="#D9D1EA" transparent side={DoubleSide} />
        )}
      </mesh>
    </group>
  );
}

/** A piece standing on a shelf or the floor (shoes, bags, accessories). */
function Standing({
  item,
  position,
  height,
  selected,
  dimmed,
  onSelect,
}: {
  item: WardrobeItem;
  position: [number, number, number];
  height: number;
  selected: boolean;
  dimmed: boolean;
  onSelect: (id: string | null) => void;
}) {
  const texture = useTexture(useItemPicture(item));
  const group = useRef<Group>(null);
  const mesh = useRef<Mesh>(null);
  const width = Math.min(0.85, height * aspectOf(texture));
  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    const ease = 1 - Math.pow(0.002, Math.min(delta, 0.05));
    const targetZ = selected ? 1.9 : 0;
    const targetScale = selected ? 2.2 : 1;
    g.position.z += (position[2] + targetZ - g.position.z) * ease;
    g.scale.setScalar(g.scale.x + (targetScale - g.scale.x) * ease);
    if (mesh.current) {
      const material = mesh.current.material as { opacity: number };
      material.opacity += ((dimmed ? 0.35 : 1) - material.opacity) * ease;
    }
  });
  return (
    <group ref={group} position={position}>
      <mesh
        ref={mesh}
        position={[0, height / 2, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(selected ? null : item.id);
        }}
      >
        <planeGeometry args={[width, height]} />
        {texture ? (
          // `key` makes this a new material (not the placeholder's, reused with the map added), and the
          // colour is set explicitly: a reused material can keep a black colour once `color` is removed.
          <meshBasicMaterial key="photo" map={texture} color="#FFFFFF" transparent alphaTest={0.05} side={DoubleSide} toneMapped={false} />
        ) : (
          <meshBasicMaterial key="placeholder" color="#D9D1EA" transparent side={DoubleSide} />
        )}
      </mesh>
    </group>
  );
}

/** Lights for the wardrobe scene. */
export function WardrobeLights() {
  return (
    <>
      <hemisphereLight args={['#FFFFFF', '#CFC6E6', 1.1]} />
      <directionalLight position={[3, 5, 6]} intensity={1.6} />
      <directionalLight position={[-4, 2, 3]} intensity={0.5} color="#E7E0FF" />
    </>
  );
}
