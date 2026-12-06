/**
 * Kaspa kHeavyHash, matching rusty-kaspa's miner loop:
 * cSHAKE256("ProofOfWorkHash") over prePow || timestamp || 32 zero bytes || nonce,
 * then a 64×64 full-rank 4-bit matrix (xoshiro256++ seeded by prePow),
 * then cSHAKE256("HeavyHash").
 *
 * The two cSHAKE IVs are the published initial Keccak states from
 * crypto/hashes/src/pow_hashers.rs, padding already mixed in, so the
 * inner loop is: XOR the message lanes, Keccak-f[1600], take 32 bytes.
 */

const MASK64 = (1n << 64n) - 1n;

const POW_IV = [
  1242148031264380989n,
  3008272977830772284n,
  2188519011337848018n,
  1992179434288343456n,
  8876506674959887717n,
  5399642050693751366n,
  1745875063082670864n,
  8605242046444978844n,
  17936695144567157056n,
  3343109343542796272n,
  1123092876221303306n,
  4963925045340115282n,
  17037383077651887893n,
  16629644495023626889n,
  12833675776649114147n,
  3784524041015224902n,
  1082795874807940378n,
  13952716920571277634n,
  13411128033953605860n,
  15060696040649351053n,
  9928834659948351306n,
  5237849264682708699n,
  12825353012139217522n,
  6706187291358897596n,
  196324915476054915n,
];

const HEAVY_IV = [
  4239941492252378377n,
  8746723911537738262n,
  8796936657246353646n,
  1272090201925444760n,
  16654558671554924250n,
  8270816933120786537n,
  13907396207649043898n,
  6782861118970774626n,
  9239690602118867528n,
  11582319943599406348n,
  17596056728278508070n,
  15212962468105129023n,
  7812475424661425213n,
  3370482334374859748n,
  5690099369266491460n,
  8596393687355028144n,
  570094237299545110n,
  9119540418498120711n,
  16901969272480492857n,
  13372017233735502424n,
  14372891883993151831n,
  5171152063242093102n,
  10573107899694386186n,
  6096431547456407061n,
  1592359455985097269n,
];

export function readU64LE(bytes: Uint8Array, offset: number): bigint {
  let x = 0n;
  for (let i = 0; i < 8; i++) x |= BigInt(bytes[offset + i] ?? 0) << BigInt(8 * i);
  return x;
}

export function writeU64LE(bytes: Uint8Array, offset: number, value: bigint): void {
  let x = value & MASK64;
  for (let i = 0; i < 8; i++) {
    bytes[offset + i] = Number(x & 0xffn);
    x >>= 8n;
  }
}

function rotl64(x: bigint, n: number): bigint {
  const v = x & MASK64;
  return ((v << BigInt(n)) | (v >> BigInt(64 - n))) & MASK64;
}

const RC = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];

const ROT = [
  [0, 36, 3, 41, 18],
  [1, 44, 10, 45, 2],
  [62, 6, 43, 15, 61],
  [28, 55, 25, 21, 56],
  [27, 20, 39, 8, 14],
];

function keccakF1600(a: bigint[]): void {
  const c = new Array<bigint>(5);
  const d = new Array<bigint>(5);
  const b = new Array<bigint>(25);
  for (let round = 0; round < 24; round++) {
    for (let x = 0; x < 5; x++) {
      c[x] = a[x] ^ a[x + 5] ^ a[x + 10] ^ a[x + 15] ^ a[x + 20];
    }
    for (let x = 0; x < 5; x++) {
      d[x] = c[(x + 4) % 5] ^ rotl64(c[(x + 1) % 5], 1);
    }
    for (let i = 0; i < 25; i++) a[i] = (a[i] ^ d[i % 5]) & MASK64;
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        b[y + ((2 * x + 3 * y) % 5) * 5] = rotl64(a[x + 5 * y], ROT[x][y]);
      }
    }
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        const i = x + 5 * y;
        a[i] = (b[i] ^ ((~b[((x + 1) % 5) + 5 * y]) & b[((x + 2) % 5) + 5 * y])) & MASK64;
      }
    }
    a[0] = (a[0] ^ RC[round]) & MASK64;
  }
}

function squeeze32(lanes: bigint[]): Uint8Array {
  const out = new Uint8Array(32);
  for (let i = 0; i < 4; i++) writeU64LE(out, i * 8, lanes[i]);
  return out;
}

/** cSHAKE256 domain ProofOfWorkHash, 80-byte Kaspa layout. */
export function powHash(
  prePow: Uint8Array,
  timestamp: bigint,
  nonce: bigint,
): Uint8Array {
  const lanes = POW_IV.slice();
  for (let i = 0; i < 4; i++) lanes[i] ^= readU64LE(prePow, i * 8);
  lanes[4] ^= timestamp & MASK64;
  lanes[9] ^= nonce & MASK64;
  keccakF1600(lanes);
  return squeeze32(lanes);
}

function heavyHashFinal(mixed: Uint8Array): Uint8Array {
  const lanes = HEAVY_IV.slice();
  for (let i = 0; i < 4; i++) lanes[i] ^= readU64LE(mixed, i * 8);
  keccakF1600(lanes);
  return squeeze32(lanes);
}

function xoshiro256pp(seed: Uint8Array): () => bigint {
  let s0 = readU64LE(seed, 0);
  let s1 = readU64LE(seed, 8);
  let s2 = readU64LE(seed, 16);
  let s3 = readU64LE(seed, 24);
  if ((s0 | s1 | s2 | s3) === 0n) s0 = 1n;
  return () => {
    const result = (rotl64((s0 + s3) & MASK64, 23) + s0) & MASK64;
    const t = (s1 << 17n) & MASK64;
    s2 ^= s0;
    s3 ^= s1;
    s1 ^= s2;
    s0 ^= s3;
    s2 ^= t;
    s3 = rotl64(s3, 45);
    return result;
  };
}

/** Gaussian elimination rank over the reals, as in kaspad heavyhash.go. */
export function matrixRank(mat: Uint8Array): number {
  const rows: number[][] = [];
  for (let i = 0; i < 64; i++) {
    const row: number[] = [];
    for (let j = 0; j < 64; j++) row.push(mat[i * 64 + j]);
    rows.push(row);
  }
  const eps = 1e-9;
  const picked = new Array<boolean>(64).fill(false);
  let rank = 0;
  for (let col = 0; col < 64; col++) {
    let row = 0;
    for (; row < 64; row++) {
      if (!picked[row] && Math.abs(rows[row][col]) > eps) break;
    }
    if (row === 64) continue;
    rank++;
    picked[row] = true;
    const pivot = rows[row][col];
    for (let p = col + 1; p < 64; p++) rows[row][p] /= pivot;
    for (let k = 0; k < 64; k++) {
      if (k === row || Math.abs(rows[k][col]) <= eps) continue;
      const factor = rows[k][col];
      for (let p = col + 1; p < 64; p++) rows[k][p] -= rows[row][p] * factor;
    }
  }
  return rank;
}

/** 64×64 matrix of nibbles 0–15, regenerated until full rank. Row-major. */
export function generateMatrix(prePow: Uint8Array): Uint8Array {
  const next = xoshiro256pp(prePow);
  const mat = new Uint8Array(64 * 64);
  for (let attempt = 0; attempt < 8; attempt++) {
    for (let i = 0; i < 64; i++) {
      for (let j = 0; j < 64; j += 16) {
        let val = next();
        for (let shift = 0; shift < 16; shift++) {
          mat[i * 64 + j + shift] = Number((val >> BigInt(4 * shift)) & 0xfn);
        }
      }
    }
    if (matrixRank(mat) === 64) return mat;
  }
  return mat;
}

export type HashTrace = {
  pow: Uint8Array;
  mixed: Uint8Array;
  heavy: Uint8Array;
  product: Uint16Array;
};

export function kHeavyHash(
  prePow: Uint8Array,
  timestamp: bigint,
  nonce: bigint,
  matrix: Uint8Array,
): HashTrace {
  const pow = powHash(prePow, timestamp, nonce);
  const vector = new Uint16Array(64);
  for (let i = 0; i < 32; i++) {
    vector[i * 2] = pow[i] >> 4;
    vector[i * 2 + 1] = pow[i] & 0x0f;
  }
  const product = new Uint16Array(64);
  for (let i = 0; i < 64; i++) {
    let sum = 0;
    const base = i * 64;
    for (let j = 0; j < 64; j++) sum += matrix[base + j] * vector[j];
    product[i] = sum >>> 10;
  }
  const mixed = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    mixed[i] = pow[i] ^ ((product[i * 2] << 4) | (product[i * 2 + 1] & 0x0f));
  }
  return { pow, mixed, heavy: heavyHashFinal(mixed), product };
}

/** True when the hash, read as a little-endian integer, is below 2^(256-bits). */
export function meetsTarget(hash: Uint8Array, zeroBits: number): boolean {
  let left = zeroBits;
  for (let i = 31; i >= 0 && left > 0; i--) {
    const byte = hash[i];
    if (left >= 8) {
      if (byte !== 0) return false;
      left -= 8;
    } else {
      return byte >> (8 - left) === 0;
    }
  }
  return true;
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, "0");
  return hex;
}

/** Miner-facing order: bytes reversed, so a small PoW integer shows leading zeros. */
export function powHex(bytes: Uint8Array): string {
  let hex = "";
  for (let i = bytes.length - 1; i >= 0; i--) hex += bytes[i].toString(16).padStart(2, "0");
  return hex;
}

export function hexToBytes(hex: string, size: number): Uint8Array | null {
  const clean = hex.trim().toLowerCase().replace(/^0x/, "");
  if (clean.length !== size * 2 || /[^0-9a-f]/.test(clean)) return null;
  const out = new Uint8Array(size);
  for (let i = 0; i < size; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export const DEMO_PREPOW = Uint8Array.from({ length: 32 }, (_, i) => (i * 17 + 42) & 0xff);
export const DEMO_TIMESTAMP = 1_700_000_000_000n;
