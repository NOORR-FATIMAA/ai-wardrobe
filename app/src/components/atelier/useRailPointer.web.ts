import { useEffect, useRef, type ComponentRef, type RefObject } from 'react';
import type { ScrollView } from 'react-native';

/**
 * Mouse handling for the rail in the browser: drag to scroll with gentle inertia, the mouse wheel
 * scrolls sideways (until an end of the rail, then the page scrolls as usual), and a drag never counts
 * as a click on the garment under the pointer. Trackpads and touch scroll natively.
 */
export function useRailPointer(scroll: RefObject<ComponentRef<typeof ScrollView> | null>, enabled: boolean) {
  const enabledRef = useRef(enabled);
  const draggedAt = useRef(0);

  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  useEffect(() => {
    const node = (scroll.current as unknown as { getScrollableNode?: () => HTMLElement } | null)?.getScrollableNode?.();
    if (!node) return;
    let down = false;
    let startX = 0;
    let startLeft = 0;
    let lastX = 0;
    let lastTime = 0;
    let velocity = 0;
    let frame = 0;

    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || !enabledRef.current) return;
      cancelAnimationFrame(frame);
      down = true;
      startX = lastX = e.clientX;
      startLeft = node.scrollLeft;
      lastTime = performance.now();
      velocity = 0;
    };
    const onMove = (e: PointerEvent) => {
      if (!down) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 4) {
        node.scrollLeft = startLeft - dx;
        node.style.cursor = 'grabbing';
        draggedAt.current = performance.now();
      }
      const now = performance.now();
      velocity = (e.clientX - lastX) / Math.max(1, now - lastTime);
      lastX = e.clientX;
      lastTime = now;
    };
    const onUp = () => {
      if (!down) return;
      down = false;
      node.style.cursor = '';
      if (performance.now() - draggedAt.current > 120) return;
      // Inertia: keep gliding at the release speed, slowing down.
      let speed = -velocity * 16;
      const glide = () => {
        if (Math.abs(speed) < 0.4) return;
        node.scrollLeft += speed;
        speed *= 0.93;
        frame = requestAnimationFrame(glide);
      };
      glide();
    };
    const onWheel = (e: WheelEvent) => {
      if (!enabledRef.current) return;
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; // sideways already (trackpad)
      const max = node.scrollWidth - node.clientWidth;
      if ((e.deltaY < 0 && node.scrollLeft <= 0) || (e.deltaY > 0 && node.scrollLeft >= max - 1)) return;
      e.preventDefault();
      cancelAnimationFrame(frame);
      node.scrollLeft += e.deltaY;
    };
    const noNativeDrag = (e: Event) => e.preventDefault();

    node.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    node.addEventListener('wheel', onWheel, { passive: false });
    node.addEventListener('dragstart', noNativeDrag);
    return () => {
      cancelAnimationFrame(frame);
      node.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      node.removeEventListener('wheel', onWheel);
      node.removeEventListener('dragstart', noNativeDrag);
    };
  }, [scroll]);

  return { wasDragged: () => performance.now() - draggedAt.current < 200 };
}
