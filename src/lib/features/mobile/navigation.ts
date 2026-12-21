export type MobileView =
  | { kind: 'home' }
  | { kind: 'explorer'; tabId: string }
  | { kind: 'editor'; tabId: string; cardId: number | null }
  | { kind: 'settings' };

export function pushMobileView(stack: MobileView[], view: MobileView): MobileView[] {
  const top = stack[stack.length - 1];
  if (
    top &&
    top.kind === view.kind &&
    (view.kind !== 'explorer' || (top.kind === 'explorer' && top.tabId === view.tabId)) &&
    (view.kind !== 'editor' || (top.kind === 'editor' && top.tabId === view.tabId && top.cardId === view.cardId))
  ) {
    return stack;
  }
  return [...stack, view];
}

export function popMobileView(stack: MobileView[]): MobileView[] {
  if (stack.length <= 1) return stack;
  return stack.slice(0, -1);
}

export function replaceMobileView(stack: MobileView[], view: MobileView): MobileView[] {
  if (stack.length === 0) return [view];
  return [...stack.slice(0, -1), view];
}
