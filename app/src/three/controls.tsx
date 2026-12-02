import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PanResponder, type GestureResponderHandlers } from 'react-native';
import type { Group } from 'three';

/** Shared, mutable drag state read every frame by the 3D scene (no React re-render per move). */
export interface DragState {
  /** Target rotation around the vertical axis, in radians. */
  yaw: number;
  /** Target tilt, in radians. */
  pitch: number;
  /** Horizontal scroll of a rail or carousel, in scene units (for scenes that scroll). */
  scroll: number;
  /** Last horizontal speed, for inertia after release. */
  velocity: number;
  dragging: boolean;
  /** Which part of the scene the current drag moves. */
  mode: 'rotate' | 'scroll';
  /** Last interaction time, so idle animations can wait. */
  touchedAt: number;
}

interface Options {
  minYaw?: number;
  maxYaw?: number;
  /** Radians (or scroll units) per pixel dragged. */
  sensitivity?: number;
  scrollSensitivity?: number;
  /** Decide per drag whether it rotates or scrolls, from where it started (0..1 of the view's height). */
  modeFor?: (startYRatio: number) => 'rotate' | 'scroll';
  minScroll?: number;
  maxScroll?: number;
}

/**
 * Drag to rotate (and optionally scroll) a 3D scene, with touch or a mouse. The responder only takes
 * over once the finger has moved, so taps still reach the 3D objects (picking a garment). Spread
 * `panHandlers` on the View around the canvas and pass `state` to <DragRotate>.
 */
export function useDragControls({
  minYaw = -Math.PI,
  maxYaw = Math.PI,
  sensitivity = 0.008,
  scrollSensitivity = 0.01,
  modeFor,
  minScroll = 0,
  maxScroll = 0,
}: Options = {}): {
  state: React.MutableRefObject<DragState>;
  panHandlers: GestureResponderHandlers;
  onLayout: (e: { nativeEvent: { layout: { height: number } } }) => void;
  /** Scrolls by `delta` (for buttons), within the limits. */
  scrollBy: (delta: number) => void;
} {
  const state = useRef<DragState>({ yaw: 0, pitch: 0, scroll: 0, velocity: 0, dragging: false, mode: 'rotate', touchedAt: 0 });
  const height = useRef(1);
  const start = useRef({ yaw: 0, scroll: 0 });
  const limits = useRef({ minYaw, maxYaw, minScroll, maxScroll });
  const modeForRef = useRef(modeFor);
  useEffect(() => {
    limits.current = { minYaw, maxYaw, minScroll, maxScroll };
    modeForRef.current = modeFor;
  }, [minYaw, maxYaw, minScroll, maxScroll, modeFor]);

  // The handlers read refs only while a gesture happens, never during render.
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderGrant: (e) => {
        const s = state.current;
        s.dragging = true;
        s.touchedAt = Date.now();
        const decide = modeForRef.current;
        s.mode = decide ? decide(e.nativeEvent.locationY / height.current) : 'rotate';
        start.current = { yaw: s.yaw, scroll: s.scroll };
      },
      onPanResponderMove: (_, g) => {
        const s = state.current;
        const l = limits.current;
        s.touchedAt = Date.now();
        if (s.mode === 'scroll') {
          s.scroll = clamp(start.current.scroll - g.dx * scrollSensitivity, l.minScroll, l.maxScroll);
          s.velocity = -g.vx * scrollSensitivity * 16;
        } else {
          s.yaw = clamp(start.current.yaw + g.dx * sensitivity, l.minYaw, l.maxYaw);
          s.velocity = g.vx * sensitivity * 16;
        }
      },
      onPanResponderRelease: () => {
        state.current.dragging = false;
      },
      onPanResponderTerminate: () => {
        state.current.dragging = false;
      },
      onPanResponderTerminationRequest: () => false,
    }),
  );

  return useMemo(
    () => ({
      state,
      panHandlers: responder.panHandlers,
      onLayout: (e: { nativeEvent: { layout: { height: number } } }) => {
        height.current = Math.max(1, e.nativeEvent.layout.height);
      },
      scrollBy: (delta: number) => {
        const s = state.current;
        s.mode = 'scroll';
        s.velocity = 0;
        s.touchedAt = Date.now();
        s.scroll = clamp(s.scroll + delta, limits.current.minScroll, limits.current.maxScroll);
      },
    }),
    [responder],
  );
}

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * A group that follows the drag state: eases towards the target yaw/pitch, keeps a little inertia after
 * release, and (optionally) turns slowly by itself when nobody has touched it for a while.
 */
export function DragRotate({
  state,
  children,
  autoRotate = 0,
  minYaw = -Math.PI,
  maxYaw = Math.PI,
  reduceMotion,
}: {
  state: React.MutableRefObject<DragState>;
  children: ReactNode;
  /** Radians per second while idle (0 = off). */
  autoRotate?: number;
  minYaw?: number;
  maxYaw?: number;
  reduceMotion?: boolean;
}) {
  const group = useRef<Group>(null);
  useFrame((_, delta) => {
    const s = state.current;
    const g = group.current;
    if (!g) return;
    const dt = Math.min(delta, 0.05);
    if (!s.dragging && s.mode === 'rotate') {
      // Inertia, then gentle auto-rotation after 3 s idle.
      if (Math.abs(s.velocity) > 0.0001) {
        s.yaw = clamp(s.yaw + s.velocity, minYaw, maxYaw);
        s.velocity *= 0.92;
      } else if (autoRotate && !reduceMotion && Date.now() - s.touchedAt > 3000) {
        s.yaw += autoRotate * dt;
        if (s.yaw > maxYaw || s.yaw < minYaw) s.yaw = clamp(s.yaw, minYaw, maxYaw);
      }
    }
    const ease = reduceMotion ? 1 : 1 - Math.pow(0.001, dt);
    g.rotation.y += (s.yaw - g.rotation.y) * ease;
    g.rotation.x += (s.pitch - g.rotation.x) * ease;
  });
  return <group ref={group}>{children}</group>;
}
