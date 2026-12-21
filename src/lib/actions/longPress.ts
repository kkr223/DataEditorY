import type { ActionReturn } from 'svelte/action';

export type LongPressOptions = {
  delay?: number;
  moveTolerance?: number;
  disabled?: boolean;
  onLongPress: (event: PointerEvent) => void;
};

export function shouldCancelLongPressMove(
  startX: number,
  startY: number,
  currentX: number,
  currentY: number,
  tolerance: number,
): boolean {
  const dx = currentX - startX;
  const dy = currentY - startY;
  return dx * dx + dy * dy > tolerance * tolerance;
}

export function longPress(
  node: HTMLElement,
  initialOptions: LongPressOptions,
): ActionReturn<LongPressOptions> {
  let options = initialOptions;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let activePointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let suppressUntil = 0;

  const prevTouchCallout = node.style.getPropertyValue('-webkit-touch-callout');
  const prevUserSelect = node.style.userSelect;
  node.style.setProperty('-webkit-touch-callout', 'none');
  node.style.userSelect = 'none';

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    activePointerId = null;
  }

  function handlePointerDown(event: PointerEvent) {
    if (options.disabled || event.pointerType === 'mouse' || event.button !== 0) return;
    clearTimer();
    activePointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    const delay = options.delay ?? 450;
    timer = setTimeout(() => {
      timer = null;
      activePointerId = null;
      suppressUntil = Date.now() + 500;
      options.onLongPress(event);
    }, delay);
  }

  function handlePointerMove(event: PointerEvent) {
    if (activePointerId === null || event.pointerId !== activePointerId) return;
    const tolerance = options.moveTolerance ?? 10;
    if (shouldCancelLongPressMove(startX, startY, event.clientX, event.clientY, tolerance)) {
      clearTimer();
    }
  }

  function handlePointerEnd(event: PointerEvent) {
    if (activePointerId === null || event.pointerId !== activePointerId) return;
    clearTimer();
  }

  function handleClick(event: MouseEvent) {
    if (Date.now() <= suppressUntil) {
      event.preventDefault();
      event.stopPropagation();
      suppressUntil = 0;
    }
  }

  function handleContextMenu(event: MouseEvent) {
    if (Date.now() <= suppressUntil) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  node.addEventListener('pointerdown', handlePointerDown);
  node.addEventListener('pointermove', handlePointerMove);
  node.addEventListener('pointerup', handlePointerEnd);
  node.addEventListener('pointercancel', handlePointerEnd);
  node.addEventListener('click', handleClick, true);
  node.addEventListener('contextmenu', handleContextMenu);

  return {
    update(nextOptions: LongPressOptions) {
      options = nextOptions;
      if (options.disabled) clearTimer();
    },
    destroy() {
      clearTimer();
      node.removeEventListener('pointerdown', handlePointerDown);
      node.removeEventListener('pointermove', handlePointerMove);
      node.removeEventListener('pointerup', handlePointerEnd);
      node.removeEventListener('pointercancel', handlePointerEnd);
      node.removeEventListener('click', handleClick, true);
      node.removeEventListener('contextmenu', handleContextMenu);
      if (prevTouchCallout) node.style.setProperty('-webkit-touch-callout', prevTouchCallout);
      else node.style.removeProperty('-webkit-touch-callout');
      node.style.userSelect = prevUserSelect;
    },
  };
}
