import { popMobileView, pushMobileView, replaceMobileView, type MobileView } from './navigation.ts';

export type { MobileView } from './navigation.ts';

type OverlayEntry = {
  id: symbol;
  close: () => void;
};

export const mobileNavState = $state<{
  stack: MobileView[];
  overlays: OverlayEntry[];
}>({
  stack: [{ kind: 'home' }],
  overlays: [],
});

export function getCurrentMobileView(): MobileView {
  return mobileNavState.stack[mobileNavState.stack.length - 1] ?? { kind: 'home' };
}

function pushHistoryMarker(marker: string) {
  try {
    window.history.pushState({ deyMobileMarker: marker }, '');
  } catch {
    // Ignore in restricted file:// or sandboxed environments.
  }
}

export function navigatePush(view: MobileView) {
  const next = pushMobileView(mobileNavState.stack, view);
  if (next === mobileNavState.stack) return;
  mobileNavState.stack = next;
  pushHistoryMarker(`view:${view.kind}`);
}

export function navigateReplace(view: MobileView) {
  mobileNavState.stack = replaceMobileView(mobileNavState.stack, view);
}

export function navigateReset(view: MobileView) {
  mobileNavState.stack = [view];
}

export function navigatePop() {
  if (mobileNavState.overlays.length > 0) {
    const topOverlay = mobileNavState.overlays[mobileNavState.overlays.length - 1];
    mobileNavState.overlays = mobileNavState.overlays.slice(0, -1);
    topOverlay.close();
    return true;
  }

  if (mobileNavState.stack.length > 1) {
    mobileNavState.stack = popMobileView(mobileNavState.stack);
    return true;
  }

  return false;
}

export function registerMobileOverlay(close: () => void): () => void {
  const id = Symbol('mobile-overlay');
  mobileNavState.overlays = [...mobileNavState.overlays, { id, close }];
  pushHistoryMarker('overlay');
  return () => {
    mobileNavState.overlays = mobileNavState.overlays.filter((entry) => entry.id !== id);
  };
}

export function startMobileHistorySync(): () => void {
  const handlePopState = () => {
    navigatePop();
  };
  window.addEventListener('popstate', handlePopState);
  return () => {
    window.removeEventListener('popstate', handlePopState);
  };
}
