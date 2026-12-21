export type LayoutMode = 'desktop' | 'compact' | 'mobile';

export const DESKTOP_MIN_WIDTH = 1200;
export const COMPACT_MIN_WIDTH = 768;
export const COMPACT_MIN_HEIGHT = 600;
export const MOBILE_LANDSCAPE_MAX_HEIGHT = 500;

/**
 * Pure breakpoint rule shared by the reactive store and tests.
 * Pointer type never decides the mode; it only tunes interaction details.
 */
export function resolveLayoutMode(viewport: { width: number; height: number }): LayoutMode {
  const { width, height } = viewport;
  if (width < COMPACT_MIN_WIDTH || height < MOBILE_LANDSCAPE_MAX_HEIGHT) return 'mobile';
  if (width < DESKTOP_MIN_WIDTH || height < COMPACT_MIN_HEIGHT) return 'compact';
  return 'desktop';
}

/** Height covered by the soft keyboard, from the visual viewport. */
export function resolveKeyboardInset(layoutHeight: number, visualHeight: number, visualOffsetTop = 0): number {
  const inset = Math.round(layoutHeight - visualHeight - visualOffsetTop);
  // Small differences come from browser chrome animating, not a keyboard.
  return inset > 80 ? inset : 0;
}
