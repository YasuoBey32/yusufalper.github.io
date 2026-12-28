// İmza veritabanı: sıralı 8 baytlık önek dizileri üzerinde ikili arama.
import { CFG } from './config.js';
import { fromHex, sha256Text } from './hash.js';

const state = { info: null, sets: {}, source: '', loaded: false, loading: null };

function makeSet(buf) {
  const u8 = new Uint8Array(buf);
  const n = Math.floor(u8.length / 8);
  // 8 baytı iki adet büyük-endian Uint32 olarak karşılaştır
  const dv = new DataView(u8.buffer, u8.byteOffset, n * 8);
  return {
    n,
    has(prefix /* Uint8Array(8) */) {
      const p = new DataView(prefix.buffer, prefix.byteOffset, 8);
      const ph = p.getUint32(0), pl = p.getUint32(4);
      let lo = 0, hi = n - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >>> 1;
        const h = dv.getUint32(mid * 8), l = dv.getUint32(mid * 8 + 4);
        if (h < ph || (h === ph && l < pl)) lo = mid + 1;
        else if (h > ph || l > pl) hi = mid - 1;
        else return true;
      }
      return false;
    }
  };
}

async function fetchBuf(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
  return r.arrayBuffer();
}

// base: veritabanı klasörünün URL'i (sonu / ile biter)
export async function loadDb(base) {
  base = base || CFG.dbBase;
  if (state.loading) return state.loading;
  state.loading = (async () => {
    const info = await (await fetch(base + 'version.json', { cache: 'no-cache' })).json();
    const v = '?v=' + info.version;
    const keys = Object.keys(info.files);
    const bufs = await Promise.all(keys.map((k) => fetchBuf(base + info.files[k].file + v)));
    keys.forEach((k, i) => { state.sets[k] = makeSet(bufs[i]); });
    state.info = info; state.source = base; state.loaded = true;
    return info;
  })();
  try { return await state.loading; } finally { state.loading = null; }
}

export function dbInfo() { return state.info; }
export function dbLoaded() { return state.loaded; }
export function dbCounts() {
  const o = {};
  for (const k in state.sets) o[k] = state.sets[k].n;
  return o;
}

export function lookupHash(kind, hex) {
  const s = state.sets[kind];
  if (!s || !hex) return false;
  return s.has(fromHex(hex.slice(0, 16)));
}

export function lookupHashes(h) {
  if (!h) return null;
  if (lookupHash('sha256', h.sha256)) return 'sha256';
  if (lookupHash('md5', h.md5)) return 'md5';
  if (lookupHash('sha1', h.sha1)) return 'sha1';
  return null;
}

export async function lookupDomain(host) {
  const s = state.sets.domains;
  if (!s || !host) return false;
  const hx = await sha256Text(host.toLowerCase());
  return s.has(fromHex(hx.slice(0, 16)));
}

// Uzak sürümle karşılaştır (güncelleme denetimi)
export async function remoteVersion(base) {
  const r = await fetch((base || CFG.updateBase) + 'version.json?t=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
