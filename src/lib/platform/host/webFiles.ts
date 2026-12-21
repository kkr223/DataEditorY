import type { WebFilePersistence } from './webFilePersistence.ts';

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** Pure-JS SHA-256 fallback for non-secure contexts (e.g. Android file:// or content://). */
export function sha256HexSync(bytes: Uint8Array): string {
  const len = bytes.length;
  const totalLen = Math.ceil((len + 9) / 64) * 64;
  const padded = new Uint8Array(totalLen);
  padded.set(bytes);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  const bitLenHi = Math.floor(len / 0x20000000);
  const bitLenLo = (len << 3) >>> 0;
  view.setUint32(totalLen - 8, bitLenHi, false);
  view.setUint32(totalLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25))
        ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14))
        ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15))
        ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13))
        ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('');
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle?.digest) {
    try {
      const digest = await subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
      return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    } catch {
      // Fall through to pure-JS SHA-256 in restricted/non-secure contexts.
    }
  }
  return sha256HexSync(bytes);
}

/** Browser file bytes and persistent identities shared by imports and downloads. */
export class WebFileStore {
  private readonly files = new Map<string, Uint8Array>();
  private readonly workspaceIds = new Map<string, string>();

  constructor(
    private readonly storage: () => Pick<Storage, 'getItem' | 'setItem'>,
    private readonly persistence?: WebFilePersistence,
  ) {}

  private readStorage(key: string): string | null {
    try {
      return this.storage().getItem(key);
    } catch {
      return null;
    }
  }

  private writeStorage(key: string, value: string): void {
    try {
      this.storage().setItem(key, value);
    } catch {
      // Storage may be unavailable in opaque origins (e.g. Android content://).
    }
  }

  private async readPersistence(path: string): Promise<Uint8Array | undefined> {
    if (!this.persistence) return undefined;
    try {
      return await this.persistence.read(path);
    } catch {
      return undefined;
    }
  }

  private async writePersistence(path: string, bytes: Uint8Array): Promise<void> {
    if (!this.persistence) return;
    try {
      await this.persistence.write(path, bytes);
    } catch {
      // Persistence is best-effort; keep working from in-memory bytes.
    }
  }

  private async fingerprint(path: string, bytes: Uint8Array) {
    const name = path.split(/[\\/]/).at(-1) ?? '';
    const hash = await sha256Hex(bytes);
    return `${encodeURIComponent(name)}.${hash}`;
  }

  async import(file: File) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const fingerprint = await this.fingerprint(file.name, bytes);
    const path = `vfs://imports/${fingerprint}/${file.name}`;
    await this.writePersistence(path, bytes);
    this.files.set(path, bytes);
    return path;
  }

  private async find(path: string) {
    const bytes = this.files.get(path) ?? await this.readPersistence(path);
    if (bytes) this.files.set(path, bytes);
    return bytes;
  }

  async read(path: string) {
    const bytes = await this.find(path);
    if (!bytes) throw new Error(`File is not available: ${path}`);
    return bytes;
  }

  async workspaceId(path: string): Promise<string> {
    const cached = this.workspaceIds.get(path);
    if (cached) return cached;
    const fingerprint = await this.fingerprint(path, await this.read(path));
    const id = this.readStorage(`dataeditory.web.file.${fingerprint}`) ?? fingerprint;
    this.workspaceIds.set(path, id);
    return id;
  }

  async write(path: string, bytes: Uint8Array) {
    const fingerprint = await this.fingerprint(path, bytes);
    const id = await this.exists(path)
      ? await this.workspaceId(path)
      : this.readStorage(`dataeditory.web.file.${fingerprint}`) ?? fingerprint;
    // Retain identity across edits so reimporting a downloaded revision restores its workspace.
    await this.writePersistence(path, bytes);
    this.writeStorage(`dataeditory.web.file.${fingerprint}`, id);
    this.workspaceIds.set(path, id);
    this.files.set(path, bytes);
  }

  async exists(path: string) {
    return (await this.find(path)) !== undefined;
  }

  list(path: string) {
    return [...this.files.keys()].filter((key) => key.startsWith(path));
  }
}
