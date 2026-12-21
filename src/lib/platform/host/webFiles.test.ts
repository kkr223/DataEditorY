import { expect, test } from 'bun:test';
import { sha256HexSync, WebFileStore } from './webFiles.ts';
import { createSafeStorage } from './safeStorage.ts';
import { resolveFileInputAccept } from './web.ts';

function stores() {
  const values = new Map<string, string>();
  const files = new Map<string, Uint8Array>();
  const storage = () => ({
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  });
  return () => new WebFileStore(storage, {
    read: async (path) => files.get(path),
    write: async (path, bytes) => { files.set(path, bytes.slice()); },
  });
}

test('workspace identity survives reimporting in a different order after reload', async () => {
  const createStore = stores();
  const first = createStore();
  const a = new File(['a'], 'a.cdb');
  const b = new File(['b'], 'b.cdb');
  const aId = await first.workspaceId(await first.import(a));
  const bId = await first.workspaceId(await first.import(b));
  const reloaded = createStore();
  expect(await reloaded.workspaceId(await reloaded.import(b))).toBe(bId);
  expect(await reloaded.workspaceId(await reloaded.import(a))).toBe(aId);
});

test('same-name files with different contents have independent workspaces', async () => {
  const store = stores()();
  const first = await store.import(new File(['a'], 'cards.cdb'));
  const second = await store.import(new File(['b'], 'cards.cdb'));
  expect(first).not.toBe(second);
  expect(await store.workspaceId(first)).not.toBe(await store.workspaceId(second));
});

test('saved revisions restore metadata identity when downloaded and reimported', async () => {
  const createStore = stores();
  const store = createStore();
  const path = await store.import(new File(['original'], 'cards.cdb'));
  const id = await store.workspaceId(path);
  const saved = new TextEncoder().encode('edited');
  await store.write(path, saved);
  const reloaded = createStore();
  const imported = await reloaded.import(new File([saved], 'cards.cdb'));
  expect(await reloaded.workspaceId(imported)).toBe(id);
});

test('save as keeps source and destination workspace identities independent', async () => {
  const store = stores()();
  const source = await store.import(new File(['original'], 'cards.cdb'));
  const id = await store.workspaceId(source);
  const destination = 'vfs://exports/new/other.cdb';
  await store.write(destination, await store.read(source));
  expect(await store.workspaceId(destination)).not.toBe(id);
  expect(await store.workspaceId(source)).toBe(id);
});

test('recent paths restore imported bytes after a page reload', async () => {
  const createStore = stores();
  const path = await createStore().import(new File(['original'], 'cards.cdb'));
  const reloaded = createStore();
  expect(await reloaded.exists(path)).toBe(true);
  expect(new TextDecoder().decode(await reloaded.read(path))).toBe('original');
  expect(await reloaded.exists('vfs://imports/old/missing.cdb')).toBe(false);
});

test('recent paths restore the latest saved snapshot and its workspace identity', async () => {
  const createStore = stores();
  const store = createStore();
  const path = await store.import(new File(['original'], 'cards.cdb'));
  const id = await store.workspaceId(path);
  await store.write(path, new TextEncoder().encode('saved'));
  const reloaded = createStore();
  expect(new TextDecoder().decode(await reloaded.read(path))).toBe('saved');
  expect(await reloaded.workspaceId(path)).toBe(id);
});

test('recent paths restore newly created and exported CDB files', async () => {
  const createStore = stores();
  const path = 'vfs://exports/new/cards.cdb';
  await createStore().write(path, new TextEncoder().encode('exported'));
  expect(new TextDecoder().decode(await createStore().read(path))).toBe('exported');
});

test('pure-JS SHA-256 fallback matches Web Crypto SHA-256 across inputs', async () => {
  const samples = [
    new Uint8Array([]),
    new TextEncoder().encode('abc'),
    new TextEncoder().encode('a'.repeat(55)),
    new TextEncoder().encode('a'.repeat(56)),
    new TextEncoder().encode('a'.repeat(64)),
    new Uint8Array(Array.from({ length: 257 }, (_, i) => i & 0xff)),
  ];
  for (const sample of samples) {
    const subtleDigest = await crypto.subtle.digest('SHA-256', sample);
    const expected = Array.from(new Uint8Array(subtleDigest), (b) => b.toString(16).padStart(2, '0')).join('');
    expect(sha256HexSync(sample)).toBe(expected);
  }
});

test('WebFileStore imports and writes files when crypto.subtle, localStorage, and IndexedDB are blocked', async () => {
  const originalCrypto = globalThis.crypto;
  Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
  try {
    const throwingStore = new WebFileStore(
      () => { throw new DOMException('Blocked', 'SecurityError'); },
      {
        read: async () => { throw new DOMException('Blocked', 'SecurityError'); },
        write: async () => { throw new DOMException('Blocked', 'SecurityError'); },
      },
    );
    const path = await throwingStore.import(new File(['cdb-bytes'], 'cards.cdb'));
    expect(new TextDecoder().decode(await throwingStore.read(path))).toBe('cdb-bytes');
    const id = await throwingStore.workspaceId(path);
    expect(id).toContain('cards.cdb.');
    await throwingStore.write(path, new TextEncoder().encode('updated-bytes'));
    expect(new TextDecoder().decode(await throwingStore.read(path))).toBe('updated-bytes');
  } finally {
    Object.defineProperty(globalThis, 'crypto', { value: originalCrypto, configurable: true });
  }
});

test('createSafeStorage falls back to memory when native storage throws SecurityError', () => {
  const storage = createSafeStorage(() => {
    throw new DOMException('Access is denied', 'SecurityError');
  });
  expect(storage.getItem('theme')).toBeNull();
  storage.setItem('theme', 'light');
  expect(storage.getItem('theme')).toBe('light');
  storage.removeItem('theme');
  expect(storage.getItem('theme')).toBeNull();
});

test('resolveFileInputAccept omits custom extensions on Android while keeping desktop and image filters', () => {
  const androidUa = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36';
  const desktopUa = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36';
  const cdbOptions = { filters: [{ name: 'CDB', extensions: ['cdb'] }] };
  const imageOptions = { filters: [{ name: 'Images', extensions: ['png', 'jpg'] }] };

  expect(resolveFileInputAccept(cdbOptions, androidUa)).toBe('');
  expect(resolveFileInputAccept(imageOptions, androidUa)).toBe('.png,.jpg');
  expect(resolveFileInputAccept(cdbOptions, desktopUa)).toBe('.cdb');
});
