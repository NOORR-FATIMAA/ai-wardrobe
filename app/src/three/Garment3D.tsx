import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import { DoubleSide, type Group, type Mesh } from 'three';
import type { WardrobeItem } from '@/lib/types';
import { DragRotate, type DragState } from './controls';
import { aspectOf, useItemPicture, useTexture } from './textures';

const CARD = '#FFFFFF';
const CARD_EDGE = '#E4DEEF';

/**
 * A piece as a 3D photo card: a thick, light card with the picture printed on its front (and, mirrored,
 * on its back, so it looks right while turning). Transparent cut-outs show the card behind them.
 */
export function PhotoCard({
  item,
  height = 1.6,
  depth = 0.08,
  onPress,
  dimmed,
}: {
  item: WardrobeItem;
  height?: number;
  depth?: number;
  onPress?: (e: ThreeEvent<MouseEvent>) => void;
  dimmed?: boolean;
}) {
  const texture = useTexture(useItemPicture(item));
  const width = height * Math.min(1, Math.max(0.7, aspectOf(texture)));
  const opacity = dimmed ? 0.35 : 1;
  return (
    <group>
      <mesh onClick={onPress}>
        <boxGeometry args={[width, height, depth]} />
        <meshStandardMaterial color={CARD} emissive={CARD} emissiveIntensity={0.8} roughness={0.5} transparent opacity={opacity} />
      </mesh>
      {/* Thin coloured rim, so the card reads as a solid object from the side */}
      <mesh scale={[1.002, 1.002, 0.6]}>
        <boxGeometry args={[width, height, depth]} />
        <meshStandardMaterial color={CARD_EDGE} roughness={0.6} transparent opacity={opacity} />
      </mesh>
      {texture ? (
        <>
          <mesh position={[0, 0, depth / 2 + 0.002]}>
            <planeGeometry args={[width * 0.9, height * 0.9]} />
            <meshBasicMaterial key="photo" map={texture} color="#FFFFFF" transparent alphaTest={0.05} toneMapped={false} opacity={opacity} />
          </mesh>
          <mesh position={[0, 0, -depth / 2 - 0.002]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[width * 0.9, height * 0.9]} />
            <meshBasicMaterial key="photo-back" map={texture} color="#FFFFFF" transparent alphaTest={0.05} toneMapped={false} opacity={opacity * 0.9} />
          </mesh>
        </>
      ) : null}
    </group>
  );
}

/** A round podium with a soft top, for turntables and outfits. */
export function Podium({ radius = 1.4, y = -1.2 }: { radius?: number; y?: number }) {
  return (
    <group position={[0, y, 0]}>
      <mesh>
        <cylinderGeometry args={[radius, radius * 1.04, 0.22, 64]} />
        <meshStandardMaterial color="#EEE9F7" roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.115, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[radius * 0.82, radius * 0.86, 64]} />
        <meshBasicMaterial color="#A78BFA" side={DoubleSide} />
      </mesh>
    </group>
  );
}

/** Gentle up-and-down float for a child group. */
export function Float({ children, amplitude = 0.06, speed = 1.2, reduceMotion }: { children: React.ReactNode; amplitude?: number; speed?: number; reduceMotion?: boolean }) {
  const group = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (group.current && !reduceMotion) group.current.position.y = Math.sin(clock.elapsedTime * speed) * amplitude;
  });
  return <group ref={group}>{children}</group>;
}

/** Item page: the piece on a podium, turning slowly; drag to spin. */
export function Turntable({ item, drag, reduceMotion }: { item: WardrobeItem; drag: React.MutableRefObject<DragState>; reduceMotion?: boolean }) {
  return (
    <>
      <Podium radius={1.3} y={-1.45} />
      <DragRotate state={drag} autoRotate={0.45} reduceMotion={reduceMotion}>
        <Float reduceMotion={reduceMotion}>
          <group position={[0, 0.25, 0]}>
            <PhotoCard item={item} height={2.4} depth={0.1} />
          </group>
        </Float>
      </DragRotate>
    </>
  );
}

/** Home and intro: the pieces in a slowly turning ring; drag to spin, tap one to open it. */
export function StyleRing({
  items,
  drag,
  onPress,
  reduceMotion,
  radius = 2.3,
}: {
  items: WardrobeItem[];
  drag: React.MutableRefObject<DragState>;
  onPress?: (item: WardrobeItem) => void;
  reduceMotion?: boolean;
  radius?: number;
}) {
  const shown = useMemo(() => items.slice(0, 10), [items]);
  return (
    <DragRotate state={drag} autoRotate={0.35} reduceMotion={reduceMotion}>
      {shown.map((item, i) => {
        const angle = (i / shown.length) * Math.PI * 2;
        return (
          <group key={item.id} position={[Math.sin(angle) * radius, 0, Math.cos(angle) * radius]} rotation={[0, angle, 0]}>
            <Float amplitude={0.08} speed={1 + (i % 3) * 0.25} reduceMotion={reduceMotion}>
              <PhotoCard
                item={item}
                height={1.5}
                depth={0.06}
                onPress={
                  onPress
                    ? (e) => {
                        e.stopPropagation();
                        onPress(item);
                      }
                    : undefined
                }
              />
            </Float>
          </group>
        );
      })}
    </DragRotate>
  );
}

/** One bar per category: height = share worn recently, with the total as a faint outline. */
export function Bars3D({
  data,
  drag,
  reduceMotion,
}: {
  data: { label: string; share: number; color: string }[];
  drag: React.MutableRefObject<DragState>;
  reduceMotion?: boolean;
}) {
  const gap = 0.75;
  const start = -((data.length - 1) * gap) / 2;
  return (
    <DragRotate state={drag} minYaw={-0.8} maxYaw={0.8} reduceMotion={reduceMotion}>
      <group position={[0, -1.1, 0]} rotation={[0.25, 0, 0]}>
        <mesh position={[0, -0.06, 0]}>
          <boxGeometry args={[data.length * gap + 0.4, 0.1, 1.3]} />
          <meshStandardMaterial color="#EEE9F7" emissive="#EEE9F7" emissiveIntensity={0.5} roughness={0.5} />
        </mesh>
        {data.map((d, i) => (
          <Bar key={d.label} x={start + i * gap} share={d.share} color={d.color} delay={i * 0.08} reduceMotion={reduceMotion} />
        ))}
      </group>
    </DragRotate>
  );
}

const BAR_MAX = 2.4;

function Bar({ x, share, color, delay, reduceMotion }: { x: number; share: number; color: string; delay: number; reduceMotion?: boolean }) {
  const mesh = useRef<Mesh>(null);
  const [started] = useState(() => performance.now() / 1000 + delay);
  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const t = reduceMotion ? 1 : Math.min(1, Math.max(0, (performance.now() / 1000 - started) / 0.9));
    const eased = 1 - Math.pow(1 - t, 3);
    const h = Math.max(0.04, share * BAR_MAX * eased);
    m.scale.y = h;
    m.position.y = h / 2;
  });
  return (
    <group position={[x, 0, 0]}>
      {/* Full-height ghost bar: what "all of it worn" would look like */}
      <mesh position={[0, BAR_MAX / 2, 0]}>
        <boxGeometry args={[0.46, BAR_MAX, 0.46]} />
        <meshStandardMaterial color={color} transparent opacity={0.14} />
      </mesh>
      <mesh ref={mesh}>
        <boxGeometry args={[0.46, 1, 0.46]} />
        <meshStandardMaterial color={color} roughness={0.35} />
      </mesh>
    </group>
  );
}

/** Soft studio lights shared by the small 3D scenes. */
export function StudioLights() {
  return (
    <>
      <hemisphereLight args={['#FFFFFF', '#CFC6E6', 1.3]} />
      <directionalLight position={[3, 5, 6]} intensity={1.5} />
      <directionalLight position={[-4, 2, -3]} intensity={0.5} color="#E7E0FF" />
    </>
  );
}
