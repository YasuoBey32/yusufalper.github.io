// İsteğe bağlı VirusTotal (API v3). Varsayılan: sadece özet (hash) sorgusu; dosya yalnızca kullanıcı açıkça isterse gönderilir.
import { K, isNative } from './native.js';
import { mapVtLabel } from './encyclopedia.js';
const API = 'https://www.virustotal.com/api/v3';
const stamps = [];
async function rate() { // ücretsiz API: dakikada 4 istek
  const now = Date.now(); while (stamps.length && now - stamps[0] > 60000) stamps.shift();
  if (stamps.length >= 4) { const wait = 60000 - (now - stamps[0]) + 300; await new Promise((r) => setTimeout(r, wait)); return rate(); }
  stamps.push(Date.now());
}
export class VtError extends Error { constructor(msg, code) { super(msg); this.code = code; } }
async function req(path, key, method = 'GET', body = null, ctype = null) {
  await rate();
  const headers = { 'x-apikey': key, accept: 'application/json' };
  if (ctype) headers['Content-Type'] = ctype;
  let status, text;
  if (isNative) { const r = await K.httpRequest({ url: API + path, method, headers, body }); status = r.status; text = r.data; }
  else {
    try { const r = await fetch(API + path, { method, headers, body }); status = r.status; text = await r.text(); }
    catch (e) { throw new VtError('Tarayıcı, VirusTotal’a doğrudan bağlanmaya izin vermiyor (CORS). Android uygulamasında çalışır; burada “VirusTotal’da aç” ile özeti kendin sorgulayabilirsin.', 'cors'); }
  }
  if (status === 401 || status === 403) throw new VtError('VirusTotal API anahtarı geçersiz.', 'auth');
  if (status === 429) throw new VtError('VirusTotal günlük/dakikalık sorgu kotası doldu. Biraz sonra tekrar dene.', 'quota');
  let json = null; try { json = JSON.parse(text); } catch (e) { /* */ }
  return { status, json };
}
function parseStats(attr) {
  const s = attr.last_analysis_stats || attr.stats || {};
  const total = (s.malicious || 0) + (s.suspicious || 0) + (s.undetected || 0) + (s.harmless || 0) + (s.timeout || 0) + (s['type-unsupported'] || 0) + (s.failure || 0);
  const label = attr.popular_threat_classification?.suggested_threat_label || '';
  return { found: true, malicious: (s.malicious || 0), suspicious: s.suspicious || 0, harmless: s.harmless || 0, undetected: s.undetected || 0, total: total || ((s.malicious || 0) + (s.undetected || 0)), label, fam: label ? mapVtLabel(label) : null, date: attr.last_analysis_date ? new Date(attr.last_analysis_date * 1000).toISOString() : null, names: (attr.names || []).slice(0, 3) };
}
export function guiLink(sha256) { return 'https://www.virustotal.com/gui/file/' + sha256; }
export async function vtFile(sha256, key) {
  const { status, json } = await req('/files/' + sha256, key);
  if (status === 404) return { found: false, link: guiLink(sha256) };
  if (status !== 200 || !json) throw new VtError('VirusTotal yanıtı alınamadı (' + status + ').');
  return Object.assign(parseStats(json.data.attributes), { link: guiLink(sha256) });
}
async function poll(id, key, onTick) {
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, i ? 15000 : 8000));
    const { json } = await req('/analyses/' + id, key);
    const st = json?.data?.attributes?.status;
    if (onTick) onTick(st, i);
    if (st === 'completed') return json;
  }
  throw new VtError('VirusTotal analizi zamanında bitmedi; birkaç dakika sonra raporu tekrar sorgula.');
}
export async function vtUpload({ key, name, path, bytes, sha256 }, onTick) {
  if (!isNative) throw new VtError('Dosya göndermek için Android uygulamasını kullan ya da virustotal.com’a kendin yükle.', 'cors');
  let b64 = null;
  if (!path && bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)); b64 = btoa(s); }
  await rate();
  const r = await K.vtUpload({ apiKey: key, name, path, base64: b64 });
  if (r.status === 401) throw new VtError('VirusTotal API anahtarı geçersiz.', 'auth');
  if (r.status === 429) throw new VtError('VirusTotal kotası doldu.', 'quota');
  const id = JSON.parse(r.data)?.data?.id; if (!id) throw new VtError('Yükleme başarısız (' + r.status + ').');
  await poll(id, key, onTick);
  return vtFile(sha256, key);
}
export async function vtUrl(url, key) {
  const id = btoa(unescape(encodeURIComponent(url))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  let { status, json } = await req('/urls/' + id, key);
  if (status === 404) {
    const r = await req('/urls', key, 'POST', 'url=' + encodeURIComponent(url), 'application/x-www-form-urlencoded');
    const aid = r.json?.data?.id; if (!aid) throw new VtError('Adres gönderilemedi.');
    const a = await poll(aid, key);
    return Object.assign(parseStats(a.data.attributes), { link: 'https://www.virustotal.com/gui/url/' + id });
  }
  if (status !== 200) throw new VtError('VirusTotal yanıtı alınamadı (' + status + ').');
  return Object.assign(parseStats(json.data.attributes), { link: 'https://www.virustotal.com/gui/url/' + id });
}
