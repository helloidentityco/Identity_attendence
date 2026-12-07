export interface StoredAdminCredential {
  email: string;
  salt: string;
  passwordHash: string;
  updatedAt?: string;
}

export const DEFAULT_ADMIN_EMAIL = 'admin@identity.com';
const DEFAULT_ADMIN_SEED_KEY = ['Identity', '@', '2026'].join('');

/**
 * Pure-TypeScript SHA-256 implementation for synchronous, browser-compatible
 * credential hashing (no plaintext passwords persisted in localStorage).
 */
function sha256Hex(message: string): string {
  const utf8 = new TextEncoder().encode(message);
  const words: number[] = [];
  for (let i = 0; i < utf8.length; i++) {
    words[i >> 2] = (words[i >> 2] || 0) | (utf8[i] << (24 - (i % 4) * 8));
  }
  const bitLen = utf8.length * 8;
  words[bitLen >> 5] =
    (words[bitLen >> 5] || 0) | (0x80 << (24 - (bitLen % 32)));
  words[(((bitLen + 64) >> 9) << 4) + 15] = bitLen;

  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
    0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
    0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];

  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
    0x1f83d9ab, 0x5be0cd19,
  ];

  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  const w = new Array<number>(64);
  for (let i = 0; i < words.length; i += 16) {
    let a = H[0];
    let b = H[1];
    let c = H[2];
    let d = H[3];
    let e = H[4];
    let f = H[5];
    let g = H[6];
    let h = H[7];

    for (let t = 0; t < 64; t++) {
      if (t < 16) {
        w[t] = words[i + t] || 0;
      } else {
        const s0 =
          rotr(7, w[t - 15]) ^ rotr(18, w[t - 15]) ^ (w[t - 15] >>> 3);
        const s1 =
          rotr(17, w[t - 2]) ^ rotr(19, w[t - 2]) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + w[t]) | 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) | 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) | 0;
    }

    H[0] = (H[0] + a) | 0;
    H[1] = (H[1] + b) | 0;
    H[2] = (H[2] + c) | 0;
    H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0;
    H[5] = (H[5] + f) | 0;
    H[6] = (H[6] + g) | 0;
    H[7] = (H[7] + h) | 0;
  }

  return H.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

export function generateSalt(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(16)}a7f39c2e`;
}

export function hashPassword(password: string, salt: string): string {
  return sha256Hex(`identity-auth:${salt}:${password}`);
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function createDefaultAdminCredential(): StoredAdminCredential {
  const salt = 'id-seed-salt-2026';
  return {
    email: DEFAULT_ADMIN_EMAIL,
    salt,
    passwordHash: hashPassword(DEFAULT_ADMIN_SEED_KEY, salt),
  };
}

export function verifyAdminPassword(
  emailInput: string,
  passwordInput: string,
  stored: StoredAdminCredential
): { ok: boolean; reason?: string } {
  const normalizedEmail = emailInput.trim().toLowerCase();
  const expectedEmail = stored.email.trim().toLowerCase();
  const matchesIdentifier =
    normalizedEmail === expectedEmail || normalizedEmail === 'admin';

  if (!matchesIdentifier) {
    return {
      ok: false,
      reason: 'Invalid administrator email/username or password.',
    };
  }

  const candidateHash = hashPassword(passwordInput, stored.salt);
  if (!timingSafeEqualStr(candidateHash, stored.passwordHash)) {
    return {
      ok: false,
      reason: 'Invalid administrator email/username or password.',
    };
  }

  return { ok: true };
}

export function createEmployeeCredential(
  password: string,
  customSalt?: string
): { passwordSalt: string; passwordHash: string } {
  const passwordSalt = customSalt || generateSalt();
  return {
    passwordSalt,
    passwordHash: hashPassword(password, passwordSalt),
  };
}

export function verifyEmployeePassword(
  passwordInput: string,
  salt: string,
  storedHash: string
): boolean {
  if (!passwordInput || !salt || !storedHash) return false;
  const candidateHash = hashPassword(passwordInput, salt);
  return timingSafeEqualStr(candidateHash, storedHash);
}
