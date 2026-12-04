import type { ComponentRef, RefObject } from 'react';
import type { ScrollView } from 'react-native';

/**
 * Mouse handling for the rail (web only, see useRailPointer.web.ts). On phones the ScrollView already
 * scrolls with touch, with momentum and snapping, so there is nothing to add.
 */
export function useRailPointer(_scroll: RefObject<ComponentRef<typeof ScrollView> | null>, _enabled: boolean) {
  return { wasDragged: () => false };
}
