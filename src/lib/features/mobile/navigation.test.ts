import { describe, expect, test } from 'bun:test';
import { popMobileView, pushMobileView, replaceMobileView, type MobileView } from './navigation.ts';

describe('mobile navigation stack', () => {
  test('pushes and pops views while keeping at least one root view', () => {
    const root: MobileView[] = [{ kind: 'home' }];
    const withExplorer = pushMobileView(root, { kind: 'explorer', tabId: 'tab-1' });
    expect(withExplorer).toHaveLength(2);
    expect(withExplorer[1]).toEqual({ kind: 'explorer', tabId: 'tab-1' });

    const withEditor = pushMobileView(withExplorer, { kind: 'editor', tabId: 'tab-1', cardId: 89631139 });
    expect(withEditor).toHaveLength(3);

    const poppedOnce = popMobileView(withEditor);
    expect(poppedOnce).toEqual(withExplorer);

    const poppedTwice = popMobileView(poppedOnce);
    expect(poppedTwice).toEqual(root);

    const poppedAtRoot = popMobileView(poppedTwice);
    expect(poppedAtRoot).toEqual(root);
  });

  test('skips duplicate consecutive pushes and supports replace', () => {
    const s1 = pushMobileView([{ kind: 'home' }], { kind: 'explorer', tabId: 'a' });
    const s2 = pushMobileView(s1, { kind: 'explorer', tabId: 'a' });
    expect(s2).toBe(s1);

    const replaced = replaceMobileView(s2, { kind: 'explorer', tabId: 'b' });
    expect(replaced).toEqual([{ kind: 'home' }, { kind: 'explorer', tabId: 'b' }]);
  });
});
