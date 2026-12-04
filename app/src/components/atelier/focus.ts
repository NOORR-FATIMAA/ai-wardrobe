import type { PressableStateCallbackType } from 'react-native';

/** Pressable state; react-native-web also reports keyboard focus, which the typings leave out. */
export type PressState = PressableStateCallbackType & { focused?: boolean };

// Focus rings are for keyboard users: in the browser, show them after Tab or arrow keys, hide them once
// the mouse or a finger is used (like CSS :focus-visible). On phones they never show.
let keyboard = false;
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Tab' || e.key.startsWith('Arrow') || e.key === 'Enter' || e.key === ' ') keyboard = true;
  }, true);
  window.addEventListener('pointerdown', () => {
    keyboard = false;
  }, true);
}

/** Whether to draw the focus ring for a pressable that has focus. */
export function showRing(focused: boolean | undefined): boolean {
  return Boolean(focused) && keyboard;
}
