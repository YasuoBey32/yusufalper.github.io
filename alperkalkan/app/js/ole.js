// OLE2 / Compound File Binary (doc, xls, ppt, vbaProject.bin, msi) okuyucu + VBA makro kaynak çözücü (MS-OVBA).
const SIG = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
export function isOle(u8) { return u8.length > 512 && SIG.every((b, i) => u8[i] === b); }

export function readCfb(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const secSize = 1 << dv.getUint16(0x1e, true);
  const miniSize = 1 << dv.getUint16(0x20, true);
  const nFat = dv.getUint32(0x2c, true);
  const dirStart = dv.getUint32(0x30, true);
  const cutoff = dv.getUint32(0x38, true) || 4096;
  const miniFatStart = dv.getUint32(0x3c, true);
  let difatStart = dv.getUint32(0x44, true);
  const secOff = (n) => (n + 1) * secSize;
  const maxSec = Math.floor(u8.length / secSize);
  // DIFAT -> FAT sektör listesi
  const fatSecs = [];
  for (let i = 0; i < 109 && fatSecs.length < nFat; i++) { const s = dv.getUint32(0x4c + i * 4, true); if (s < 0xfffffffa) fatSecs.push(s); }
  let guard = 0;
  while (difatStart < 0xfffffffa && fatSecs.length < nFat && guard++ < 10000 && difatStart < maxSec) {
    const o = secOff(difatStart);
    for (let i = 0; i < secSize / 4 - 1 && fatSecs.length < nFat; i++) { const s = dv.getUint32(o + i * 4, true); if (s < 0xfffffffa) fatSecs.push(s); }
    difatStart = dv.getUint32(o + secSize - 4, true);
  }
  const perSec = secSize / 4;
  const fat = new Uint32Array(fatSecs.length * perSec);
  fatSecs.forEach((s, k) => { const o = secOff(s); if (o + secSize <= u8.length) for (let i = 0; i < perSec; i++) fat[k * perSec + i] = dv.getUint32(o + i * 4, true); });
  const chain = (start, table) => { const out = []; let s = start, g = 0; while (s < 0xfffffffa && s < table.length && g++ < 2000000) { out.push(s); s = table[s]; } return out; };
  const readChain = (start, size) => {
    const secs = chain(start, fat); const out = new Uint8Array(size != null ? size : secs.length * secSize);
    let p = 0;
    for (const s of secs) { if (p >= out.length) break; const o = secOff(s); const n = Math.min(secSize, out.length - p, Math.max(0, u8.length - o)); out.set(u8.subarray(o, o + n), p); p += n; }
    return out;
  };
  // Dizin
  const dirBytes = readChain(dirStart);
  const ents = [];
  const ddv = new DataView(dirBytes.buffer);
  for (let o = 0; o + 128 <= dirBytes.length; o += 128) {
    const nl = ddv.getUint16(o + 64, true);
    let name = '';
    for (let i = 0; i < Math.max(0, Math.min(32, nl / 2 - 1)); i++) name += String.fromCharCode(ddv.getUint16(o + i * 2, true));
    ents.push({ name, type: dirBytes[o + 66], left: ddv.getUint32(o + 68, true), right: ddv.getUint32(o + 72, true), child: ddv.getUint32(o + 76, true), start: ddv.getUint32(o + 116, true), size: ddv.getUint32(o + 120, true), path: '' });
  }
  if (!ents.length) throw new Error('OLE dizini boş');
  // mini akış
  const root = ents[0];
  const miniStream = root.start < 0xfffffffa ? readChain(root.start, root.size) : new Uint8Array(0);
  const mfBytes = miniFatStart < 0xfffffffa ? readChain(miniFatStart) : new Uint8Array(0);
  const miniFat = new Uint32Array(mfBytes.length / 4);
  const mdv = new DataView(mfBytes.buffer);
  for (let i = 0; i < miniFat.length; i++) miniFat[i] = mdv.getUint32(i * 4, true);
  // yolları kur
  const seen = new Set();
  const visit = (idx, parent) => {
    if (idx >= ents.length || idx === 0xffffffff || seen.has(idx)) return;
    seen.add(idx);
    const e = ents[idx]; e.path = parent ? parent + '/' + e.name : e.name;
    visit(e.left, parent); visit(e.right, parent);
    if (e.type === 1 || e.type === 5) visit(e.child, idx === 0 ? '' : e.path);
  };
  visit(root.child, '');
  const streams = ents.filter((e) => e.type === 2 && e.path);
  const read = (e) => {
    if (e.size < cutoff) {
      const secs = chain(e.start, miniFat); const out = new Uint8Array(e.size); let p = 0;
      for (const s of secs) { if (p >= out.length) break; const o = s * miniSize; const n = Math.min(miniSize, out.length - p); out.set(miniStream.subarray(o, o + n), p); p += n; }
      return out;
    }
    return readChain(e.start, e.size);
  };
  return { entries: ents, streams, storages: ents.filter((e) => e.type === 1).map((e) => e.path), read };
}

// MS-OVBA 2.4.1 sıkıştırılmış kap çözücü
export function ovbaDecompress(u8, start = 0) {
  if (u8[start] !== 0x01) throw new Error('kap imzası yok');
  const out = [];
  let p = start + 1;
  while (p + 2 <= u8.length) {
    const hdr = u8[p] | (u8[p + 1] << 8);
    const chunkSize = (hdr & 0x0fff) + 3;
    const compressed = (hdr >> 15) & 1;
    const chunkEnd = Math.min(u8.length, p + chunkSize);
    p += 2;
    const chunkStartOut = out.length;
    if (!compressed) { for (let i = 0; i < 4096 && p < u8.length; i++) out.push(u8[p++]); continue; }
    while (p < chunkEnd) {
      const flags = u8[p++];
      for (let bit = 0; bit < 8 && p < chunkEnd; bit++) {
        if (((flags >> bit) & 1) === 0) out.push(u8[p++]);
        else {
          if (p + 1 >= chunkEnd + 1) break;
          const tok = u8[p] | (u8[p + 1] << 8); p += 2;
          const dpos = out.length - chunkStartOut;
          let bc = 4; while ((1 << bc) < dpos) bc++;
          bc = Math.max(bc, 4); if (bc > 12) bc = 12;
          const lenMask = 0xffff >> bc;
          const off = (tok >> (16 - bc)) + 1, len = (tok & lenMask) + 3;
          const src = out.length - off;
          if (src < 0) throw new Error('geçersiz kopya');
          for (let i = 0; i < len; i++) out.push(out[src + i]);
        }
      }
    }
    p = chunkEnd;
    if (out.length > 20 * 1024 * 1024) break;
  }
  return new Uint8Array(out);
}

// Bir akışta sıkıştırılmış VBA kaynağını bul (olevba'nın yedek yöntemi: "\x00Attribut")
function findVbaSource(stream) {
  const pat = [0x00, 0x41, 0x74, 0x74, 0x72, 0x69, 0x62, 0x75, 0x74];
  for (let i = 3; i + pat.length < stream.length; i++) {
    let ok = true;
    for (let k = 0; k < pat.length; k++) if (stream[i + k] !== pat[k]) { ok = false; break; }
    if (ok && stream[i - 3] === 0x01) {
      try { const d = ovbaDecompress(stream, i - 3); return new TextDecoder('windows-1254', { fatal: false }).decode(d); } catch (e) { /* sonraki */ }
    }
  }
  return null;
}

export function extractVba(cfb) {
  const modules = [];
  let hasVbaStorage = cfb.storages.some((s) => /(^|\/)(VBA|_VBA_PROJECT_CUR|Macros)$/i.test(s)) || cfb.streams.some((e) => /_VBA_PROJECT$/i.test(e.path));
  for (const e of cfb.streams) {
    if (!/(^|\/)VBA\//i.test(e.path) && !/^(VBA|Macros)/i.test(e.path)) continue;
    if (/(_VBA_PROJECT|dir|PROJECT|PROJECTwm|__SRP_\d+)$/i.test(e.name)) continue;
    if (e.size > 30 * 1024 * 1024) continue;
    const src = findVbaSource(cfb.read(e));
    if (src) modules.push({ name: e.name, code: src });
  }
  return { hasVba: hasVbaStorage || modules.length > 0, modules };
}
