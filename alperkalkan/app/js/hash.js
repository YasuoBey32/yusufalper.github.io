// AlperKalkan · özet (hash) fonksiyonları. SHA-256 / SHA-1 tarayıcının kendi kripto motoruyla, MD5 saf JS.
const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
export function toHex(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i++) s += HEX[b[i]];
  return s;
}
export function fromHex(h) {
  const out = new Uint8Array(h.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16);
  return out;
}

// ---- MD5 (RFC 1321), artımlı olmayan ama hızlı Int32 uygulaması ----
const K = new Int32Array(64);
for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
const R = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
export function md5(data) {
  const len = data.length;
  const nBlocks = ((len + 8) >>> 6) + 1;
  // son blok(lar)ı ayrı tampona kopyala, gövdeyi doğrudan oku
  const fullEnd = Math.floor(len / 64) * 64;
  const tail = new Uint8Array(nBlocks * 64 - fullEnd);
  tail.set(data.subarray(fullEnd));
  tail[len - fullEnd] = 0x80;
  const bitLen = len * 8;
  const tv = new DataView(tail.buffer);
  tv.setUint32(tail.length - 8, bitLen >>> 0, true);
  tv.setUint32(tail.length - 4, Math.floor(bitLen / 4294967296), true);
  let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
  const M = new Int32Array(16);
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const block = (view, off) => {
    for (let j = 0; j < 16; j++) M[j] = view.getInt32(off + j * 4, true);
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) & 15; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) & 15; }
      else { F = C ^ (B | ~D); g = (7 * i) & 15; }
      const tmp = D; D = C; C = B;
      const x = (A + F + K[i] + M[g]) | 0;
      B = (B + ((x << R[i]) | (x >>> (32 - R[i])))) | 0;
      A = tmp;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  };
  for (let off = 0; off < fullEnd; off += 64) block(dv, off);
  for (let off = 0; off < tail.length; off += 64) block(tv, off);
  const out = new Uint8Array(16); const ov = new DataView(out.buffer);
  ov.setInt32(0, a0, true); ov.setInt32(4, b0, true); ov.setInt32(8, c0, true); ov.setInt32(12, d0, true);
  return toHex(out);
}

export async function digest(alg, data) {
  const d = await crypto.subtle.digest(alg, data);
  return toHex(d);
}

export async function hashAll(data) {
  const [sha256, sha1] = await Promise.all([digest('SHA-256', data), digest('SHA-1', data)]);
  return { sha256, sha1, md5: md5(data) };
}

export async function sha256Text(s) {
  return digest('SHA-256', new TextEncoder().encode(s));
}
