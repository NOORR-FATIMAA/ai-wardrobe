import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { BufferAttribute, Color, DoubleSide, PlaneGeometry, type Group, type Mesh } from 'three';
import type { WardrobeItem } from '@/lib/types';
import { clamp, DragRotate, type DragState } from './controls';
import { garmentGeometry, useInflatedMaterial } from './inflate';
import { aspectOf, useItemPicture, useTexture } from './textures';

// An atelier display: a dark wall with one long, thin rail. Clothes hang close together on wire
// hangers, overlapping a little, each casting a soft shadow on the wall. Shoes, bags and accessories sit
// on a low ledge below. (Scene units: about half a metre each.)
const RAIL_Y = 1.55;
const RAIL_LENGTH = 40;
const WALL_Z = -0.75;
const HANGER_GAP = 0.8;
const GARMENT_H = 2.35;
const GARMENT_DEPTH = 0.24; // how far the thickest part of a garment stands out (it is 3D, not a card)
const LEDGE_Y = -1.75;

export const ATELIER = {
  wallTop: '#4B4E5D',
  wallBottom: '#2A2C36',
  floor: '#30323C',
  rail: '#C8CBD2',
  wire: '#B9BCC4',
  ledge: '#3A3843',
};

/** Which part of the display a piece goes on. */
export function placeOf(item: WardrobeItem): 'rail' | 'ledge' {
  return item.category === 'shoes' || item.category === 'bag' || item.category === 'accessory' ? 'ledge' : 'rail';
}

/** The rail scrolls from -range to +range (scene units) so every piece can be brought to the centre. */
export function railScrollRange(count: number) {
  return Math.max(0, ((count - 1) * HANGER_GAP) / 2);
}

/**
 * The 3D wardrobe. Drag (or `drag.scroll`) slides the rail; tapping a piece lifts it off the rail towards
 * the viewer, turned to face front, at `focusX` (left of centre when a side panel is open), while the
 * rest dim. Tap empty space to put it back.
 */
export function Wardrobe3D({
  items,
  drag,
  selectedId,
  onSelect,
  focusX = 0,
  reduceMotion,
}: {
  items: WardrobeItem[];
  drag: React.MutableRefObject<DragState>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Where the picked piece is shown, in scene units from the centre. */
  focusX?: number;
  reduceMotion?: boolean;
}) {
  const rail = useMemo(() => items.filter((i) => placeOf(i) === 'rail'), [items]);
  const ledge = useMemo(() => items.filter((i) => placeOf(i) === 'ledge').slice(0, 7), [items]);
  const railGroup = useRef<Group>(null);
  const range = railScrollRange(rail.length);
  const selectedIndex = rail.findIndex((i) => i.id === selectedId);

  useFrame((_, delta) => {
    const s = drag.current;
    if (!s.dragging && Math.abs(s.velocity) > 0.0005) {
      s.scroll = clamp(s.scroll + s.velocity, -range, range);
      s.velocity *= 0.9;
    }
    const g = railGroup.current;
    if (g) {
      // With a piece picked, the rail slides so the gap it left lines up behind it.
      const target = selectedIndex >= 0 ? focusX - railX(selectedIndex, rail.length) : -s.scroll;
      g.position.x += (target - g.position.x) * (reduceMotion ? 1 : 1 - Math.pow(0.001, Math.min(delta, 0.05)));
    }
  });

  return (
    <DragRotate state={drag} minYaw={-0.25} maxYaw={0.25} reduceMotion={reduceMotion}>
      <group onPointerMissed={() => onSelect(null)}>
        <Room />
        {/* The rail, with wall brackets */}
        <mesh position={[0, RAIL_Y, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.022, 0.022, RAIL_LENGTH, 12]} />
          <meshStandardMaterial color={ATELIER.rail} metalness={0.35} roughness={0.3} />
        </mesh>
        {[-12, -6, 0, 6, 12].map((x) => (
          <mesh key={x} position={[x + 3, RAIL_Y, WALL_Z / 2]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.018, 0.018, -WALL_Z, 8]} />
            <meshStandardMaterial color={ATELIER.rail} metalness={0.35} roughness={0.3} />
          </mesh>
        ))}

        <group ref={railGroup}>
          {rail.map((item, i) => (
            <Hanging
              key={item.id}
              item={item}
              x={railX(i, rail.length)}
              index={i}
              rail={railGroup}
              focusX={focusX}
              selected={selectedId === item.id}
              dimmed={Boolean(selectedId) && selectedId !== item.id}
              onSelect={onSelect}
              reduceMotion={reduceMotion}
            />
          ))}
        </group>

        {/* Ledge: shoes, bags, accessories */}
        <mesh position={[0, LEDGE_Y - 0.05, WALL_Z + 0.35]}>
          <boxGeometry args={[RAIL_LENGTH, 0.1, 0.7]} />
          <meshStandardMaterial color={ATELIER.ledge} roughness={0.8} />
        </mesh>
        {ledge.map((item, i) => (
          <Standing
            key={item.id}
            item={item}
            position={[(i - (ledge.length - 1) / 2) * 0.82, LEDGE_Y, WALL_Z + 0.4]}
            height={item.category === 'shoes' ? 0.42 : 0.55}
            selected={selectedId === item.id}
            dimmed={Boolean(selectedId) && selectedId !== item.id}
            focusX={focusX}
            onSelect={onSelect}
          />
        ))}
      </group>
    </DragRotate>
  );
}

/** Rail position of the i-th of n hanging pieces (the row is centred on the rail). */
function railX(i: number, n: number) {
  return i * HANGER_GAP - ((n - 1) * HANGER_GAP) / 2;
}

/** The studio: a slate wall that is lighter at the top (like a lit gallery wall) and a darker floor. */
function Room() {
  const wall = useMemo(() => {
    const geometry = new PlaneGeometry(60, 14, 1, 12);
    const top = new Color(ATELIER.wallTop);
    const bottom = new Color(ATELIER.wallBottom);
    const position = geometry.getAttribute('position');
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const t = Math.min(1, Math.max(0, (position.getY(i) + 3) / 8));
      const c = bottom.clone().lerp(top, t * t);
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    return geometry;
  }, []);
  return (
    <group>
      <mesh position={[0, 0, WALL_Z]} geometry={wall}>
        <meshStandardMaterial vertexColors roughness={0.95} />
      </mesh>
      <mesh position={[0, LEDGE_Y - 0.1, 3]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[60, 8]} />
        <meshStandardMaterial color={ATELIER.floor} roughness={0.7} />
      </mesh>
    </group>
  );
}

/** A wire hanger: hook over the rail, two sloping shoulders and a bottom bar. */
function WireHanger({ width }: { width: number }) {
  const half = width / 2;
  const drop = 0.26;
  const shoulder = Math.hypot(half, drop);
  const angle = Math.atan2(drop, half);
  const wire = <meshStandardMaterial color={ATELIER.wire} metalness={0.4} roughness={0.35} />;
  return (
    <group>
      {/* Hook over the rail */}
      <mesh position={[0, 0.05, 0]} rotation={[0, 0, Math.PI * 0.15]}>
        <torusGeometry args={[0.06, 0.009, 6, 18, Math.PI * 1.3]} />
        {wire}
      </mesh>
      <mesh position={[0, -0.05, 0]}>
        <cylinderGeometry args={[0.009, 0.009, 0.1, 6]} />
        {wire}
      </mesh>
      {/* Shoulders */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[(side * half) / 2, -0.1 - drop / 2, 0]} rotation={[0, 0, side * (Math.PI / 2 - angle)]}>
          <cylinderGeometry args={[0.009, 0.009, shoulder, 6]} />
          {wire}
        </mesh>
      ))}
      {/* Bottom bar */}
      <mesh position={[0, -0.1 - drop, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.009, 0.009, width, 6]} />
        {wire}
      </mesh>
    </group>
  );
}

/** A piece on a wire hanger: a 3D garment (front and back), with its shadow on the wall. */
function Hanging({
  item,
  x,
  index,
  rail,
  focusX,
  selected,
  dimmed,
  onSelect,
  reduceMotion,
}: {
  item: WardrobeItem;
  x: number;
  index: number;
  rail: React.RefObject<Group | null>;
  focusX: number;
  selected: boolean;
  dimmed: boolean;
  onSelect: (id: string | null) => void;
  reduceMotion?: boolean;
}) {
  const texture = useTexture(useItemPicture(item));
  const group = useRef<Group>(null);
  const shadow = useRef<Mesh>(null);
  const width = Math.min(1.6, GARMENT_H * aspectOf(texture));
  const material = useInflatedMaterial(texture, GARMENT_DEPTH, width, GARMENT_H);
  const geometry = garmentGeometry(width, GARMENT_H);
  // Alternate depth a touch so overlapping pieces never flicker, and vary each one's angle slightly.
  const depth = (index % 2) * 0.09;
  const baseAngle = ((index * 37) % 5 - 2) * 0.04;

  useFrame(({ clock }, delta) => {
    const g = group.current;
    if (!g) return;
    const dt = Math.min(delta, 0.05);
    const ease = reduceMotion ? 1 : 1 - Math.pow(0.003, dt);
    const railOffset = rail.current?.position.x ?? 0;
    // Pieces turn towards the middle of the view, like clothes on a real rail seen from the front: the
    // further to the side, the more you see of their side.
    const worldX = x + railOffset;
    const facing = Math.max(-0.75, Math.min(0.75, -worldX * 0.16));
    // Picked: lifted off the rail towards the viewer at focusX (the rail group moves, so undo its offset).
    const targetX = selected ? focusX - railOffset : x;
    const targetY = selected ? RAIL_Y - 0.1 : RAIL_Y;
    const targetZ = selected ? 1.5 : depth;
    const swing = selected && !reduceMotion ? Math.sin(clock.elapsedTime * 0.6) * 0.35 : 0;
    const targetRot = selected ? swing : baseAngle + facing;
    const targetScale = selected ? 1.15 : 1;
    g.position.x += (targetX - g.position.x) * ease;
    g.position.y += (targetY - g.position.y) * ease;
    g.position.z += (targetZ - g.position.z) * ease;
    g.rotation.y += (targetRot - g.rotation.y) * ease;
    g.scale.setScalar(g.scale.x + (targetScale - g.scale.x) * ease);
    if (!reduceMotion) g.rotation.z = Math.sin(clock.elapsedTime * 0.9 + index * 1.7) * 0.012;
    if (material) {
      const target = dimmed ? 0.28 : 1;
      material.opacity += (target - material.opacity) * ease;
      material.transparent = material.opacity < 0.98;
    }
    // The shadow stays on the wall, falling a little down and to the right of the piece; it grows
    // softer and further away as the piece is lifted towards the viewer.
    const s = shadow.current;
    if (s) {
      const lift = Math.max(0, g.position.z - depth);
      s.position.set(0.22 + lift * 0.12, -0.12 - GARMENT_H / 2 - 0.16 - lift * 0.1, (WALL_Z + 0.02 - g.position.z) / g.scale.x);
      s.rotation.y = -g.rotation.y;
      const m = s.material as { opacity: number };
      m.opacity = (dimmed ? 0.1 : 0.32) / (1 + lift * 0.6);
    }
  });

  const pick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelect(selected ? null : item.id);
  };

  return (
    <group ref={group} position={[x, RAIL_Y, depth]}>
      <WireHanger width={Math.max(0.75, Math.min(width * 0.72, 1.05))} />
      {material ? (
        <group position={[0, -0.14 - GARMENT_H / 2, 0]}>
          <mesh geometry={geometry} material={material} onClick={pick} />
          {/* The back: the same garment mirrored, bulging the other way */}
          <mesh geometry={geometry} material={material} rotation={[0, Math.PI, 0]} onClick={pick} />
        </group>
      ) : (
        <mesh position={[0, -0.14 - GARMENT_H / 2, 0]} onClick={pick}>
          <planeGeometry args={[0.9, GARMENT_H * 0.8]} />
          <meshBasicMaterial color="#555867" transparent opacity={0.5} side={DoubleSide} />
        </mesh>
      )}
      {texture ? (
        <mesh ref={shadow} renderOrder={-1}>
          <planeGeometry args={[width * 1.04, GARMENT_H * 1.03]} />
          <meshBasicMaterial key="shadow" map={texture} color="#000000" transparent depthWrite={false} opacity={0.55} />
        </mesh>
      ) : null}
    </group>
  );
}

/** A piece standing on the ledge (shoes, bags, accessories). */
function Standing({
  item,
  position,
  height,
  selected,
  dimmed,
  focusX,
  onSelect,
}: {
  item: WardrobeItem;
  position: [number, number, number];
  height: number;
  selected: boolean;
  dimmed: boolean;
  focusX: number;
  onSelect: (id: string | null) => void;
}) {
  const texture = useTexture(useItemPicture(item));
  const group = useRef<Group>(null);
  const mesh = useRef<Mesh>(null);
  const width = Math.min(0.85, height * aspectOf(texture));
  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    const ease = 1 - Math.pow(0.003, Math.min(delta, 0.05));
    const target = selected ? [focusX, -0.2, 1.6] : position;
    g.position.x += (target[0] - g.position.x) * ease;
    g.position.y += (target[1] - g.position.y) * ease;
    g.position.z += (target[2] - g.position.z) * ease;
    g.scale.setScalar(g.scale.x + ((selected ? 1.5 / height : 1) - g.scale.x) * ease);
    if (mesh.current) {
      const m = mesh.current.material as { opacity: number };
      m.opacity += ((dimmed ? 0.3 : 1) - m.opacity) * ease;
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
          <meshBasicMaterial key="photo" map={texture} color="#FFFFFF" transparent alphaTest={0.05} side={DoubleSide} toneMapped={false} />
        ) : (
          <meshBasicMaterial key="placeholder" color="#5A5766" transparent side={DoubleSide} />
        )}
      </mesh>
    </group>
  );
}

/** Studio lighting: a soft key light from the front left, a cool rim light behind that outlines the
 * garments' edges, a gentle fill, and a pool of light on the wall above the rail. */
export function WardrobeLights() {
  return (
    <>
      <hemisphereLight args={['#FFFFFF', '#3A3C48', 0.85]} />
      <directionalLight position={[-3.5, 4.5, 7]} intensity={2.1} />
      <directionalLight position={[4, 3, -3]} intensity={1.3} color="#DDE4FF" />
      <spotLight position={[0, 6, 4]} angle={0.95} penumbra={1} intensity={45} distance={18} decay={1.6} />
    </>
  );
}

/** Eases the camera to distance `z` (closer on wide screens, so the clothes stay large), starting a
 * little further back for a short dolly-in when the display appears. */
export function CameraRig({ z, reduceMotion }: { z: number; reduceMotion?: boolean }) {
  const camera = useThree((state) => state.camera);
  useFrame((_, delta) => {
    const ease = reduceMotion ? 1 : 1 - Math.pow(0.02, Math.min(delta, 0.05));
    camera.position.z += (z - camera.position.z) * ease;
  });
  return null;
}
