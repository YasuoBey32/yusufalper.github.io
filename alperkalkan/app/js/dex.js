// DEX dize tablosu okuyucu (yalnızca string_ids). Zararlı API/dize göstergelerini aramak için.
function uleb(u8, p) { let r = 0, s = 0, b; do { b = u8[p++]; r |= (b & 0x7f) << s; s += 7; } while (b & 0x80 && s < 35); return [r >>> 0, p]; }
export function dexStrings(u8, limit = 300000) {
  if (u8.length < 0x70 || u8[0] !== 0x64 || u8[1] !== 0x65 || u8[2] !== 0x78) return null;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const n = Math.min(dv.getUint32(0x38, true), limit), off = dv.getUint32(0x3c, true);
  const td = new TextDecoder('utf-8', { fatal: false });
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const so = dv.getUint32(off + i * 4, true);
    if (so >= u8.length) { out[i] = ''; continue; }
    let [len, p] = uleb(u8, so);
    let e = p; while (e < u8.length && u8[e] !== 0) e++;
    out[i] = td.decode(u8.subarray(p, Math.min(e, p + 4096)));
  }
  return out;
}
