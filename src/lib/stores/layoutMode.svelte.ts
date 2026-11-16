import { resolveKeyboardInset, resolveLayoutMode, type LayoutMode } from './layoutMode.ts';

export type { LayoutMode } from './layoutMode.ts';

export const layoutState = $state({
  mode: 'desktop' as LayoutMode,
  coarsePointer: false,
  /** Height of the soft keyboard when the visual viewport is smaller than the layout viewport. */
  keyboardInset: 0,
});

/**
 * Tracks the responsive layout mode. Only the web variant adapts its layout;
 * the desktop host always stays in `desktop` mode.
 */
export function startLayoutModeSync(options: { adaptive: boolean }): () => void {
  const root = document.documentElement;
  if (!options.adaptive) {
    layoutState.mode = 'desktop';
    root.dataset.layout = 'desktop';
    return () => {
      delete root.dataset.layout;
    };
  }

  const queries = [
    window.matchMedia(`(min-width: 1200px)`),
    window.matchMedia(`(min-width: 768px)`),
    window.matchMedia(`(max-height: 500px)`),
    window.matchMedia(`(max-height: 600px)`),
  ];
  const coarse = window.matchMedia('(pointer: coarse)');

  const syncMode = () => {
    const next = resolveLayoutMode({ width: window.innerWidth, height: window.innerHeight });
    layoutState.mode = next;
    layoutState.coarsePointer = coarse.matches;
    root.dataset.layout = next;
    root.dataset.pointer = coarse.matches ? 'coarse' : 'fine';
  };

  const viewport = window.visualViewport;
  const syncKeyboard = () => {
    if (!viewport) return;
    const inset = resolveKeyboardInset(window.innerHeight, viewport.height, viewport.offsetTop);
    if (inset === layoutState.keyboardInset) return;
    layoutState.keyboardInset = inset;
    root.style.setProperty('--keyboard-inset', `${inset}px`);
  };

  syncMode();
  syncKeyboard();
  for (const query of [...queries, coarse]) query.addEventListener('change', syncMode);
  viewport?.addEventListener('resize', syncKeyboard);

  return () => {
    for (const query of [...queries, coarse]) query.removeEventListener('change', syncMode);
    viewport?.removeEventListener('resize', syncKeyboard);
    delete root.dataset.layout;
    delete root.dataset.pointer;
    root.style.removeProperty('--keyboard-inset');
  };
}
