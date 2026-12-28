// Tarama kayıtları (geçmiş) ve dışa aktarılabilir rapor (HTML + PDF verisi).
import { fmt } from './engines.js';
import { famInfo } from './encyclopedia.js';
import { CFG } from './config.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export { esc };
export const SEV_ORDER = ['kritik', 'yüksek', 'orta', 'düşük', 'bilgi'];
export function dt(t) { return new Date(t).toLocaleString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }

// Dosya raporunu geçmişte saklanacak kadar küçült
export function compact(rep) {
  return {
    name: rep.name, path: rep.path, size: rep.size, type: rep.type?.label, hashes: rep.hashes, score: rep.score, verdict: rep.verdict,
    detected: rep.detected, applicable: rep.applicable, ms: rep.ms, time: rep.time,
    motors: (rep.motors || []).map((m) => ({ id: m.id, name: m.name, status: m.status, label: m.label })),
    findings: (rep.findings || []).map((f) => ({ sev: f.sev, title: f.title, desc: f.desc, fam: f.fam, motor: f.motor })),
    children: (rep.children || []).slice(0, 200).map((c) => ({ name: c.name, score: c.score, verdict: c.verdict, findings: (c.findings || []).filter((f) => f.sev !== 'bilgi').slice(0, 4).map((f) => ({ sev: f.sev, title: f.title, desc: f.desc, fam: f.fam })) })),
    vt: rep.vt || null, apk: rep.apk ? { package: rep.apk.package, versionName: rep.apk.versionName, permissions: rep.apk.permissions } : null, meta: rep.meta ? { entropy: rep.meta.entropy, pe: rep.meta.pe, pdf: rep.meta.pdf, macros: rep.meta.macros } : null,
    source: rep.source || null, pkg: rep.pkg || null
  };
}

const HKEY = 'ak_history';
export function loadHistory() { try { return JSON.parse(localStorage.getItem(HKEY) || '[]'); } catch (e) { return []; } }
export function saveHistory(list) {
  let l = list.slice(0, 120);
  for (;;) { try { localStorage.setItem(HKEY, JSON.stringify(l)); return; } catch (e) { if (l.length <= 5) return; l = l.slice(0, Math.floor(l.length * 0.7)); } }
}
export function addHistory(rec) { rec.id = rec.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6); rec.time = rec.time || Date.now(); const h = loadHistory(); h.unshift(rec); saveHistory(h); return rec; }
export function removeHistory(id) { saveHistory(loadHistory().filter((r) => r.id !== id)); }

// ---------- Rapor verisi ----------
function fileRows(r) {
  const rows = [];
  rows.push({ title: `${r.name}`, text: `${r.type || ''} · ${fmt(r.size || 0)} · Skor ${r.score}/100 (${r.verdict?.label}) · ${r.detected}/${r.applicable} motor tespit etti${r.path && r.path !== r.name ? '\nKonum: ' + r.path : ''}${r.hashes ? '\nSHA-256: ' + r.hashes.sha256 : ''}`, sev: r.verdict?.key === 'danger' ? 'yüksek' : r.verdict?.key === 'warn' ? 'orta' : r.verdict?.key === 'low' ? 'düşük' : 'temiz' });
  for (const f of r.findings || []) if (f.sev !== 'bilgi') rows.push({ sev: f.sev, title: f.title, text: f.desc });
  for (const c of r.children || []) if (c.score >= 15) rows.push({ sev: c.score >= 70 ? 'yüksek' : c.score >= 40 ? 'orta' : 'düşük', title: 'Arşiv içi: ' + c.name, text: (c.findings || []).map((f) => f.title).join(' · ') });
  return rows;
}
export function pdfData(rec) {
  const out = { title: 'AlperKalkan Tarama Raporu', subtitle: `${rec.title} · ${dt(rec.time)}`, summary: [], sections: [] };
  const s = rec.summary || {};
  out.summary.push({ k: 'Sonuç', v: rec.verdict?.label || '-', c: rec.verdict?.key === 'ok' ? 'ok' : rec.verdict?.key === 'danger' ? 'bad' : 'warn' });
  out.summary.push({ k: 'Risk puanı', v: (rec.score ?? 0) + '/100' });
  if (s.apps != null) out.summary.push({ k: 'Uygulama', v: String(s.apps) });
  if (s.system != null) out.summary.push({ k: 'Sistem bileşeni', v: String(s.system) });
  if (s.files != null) out.summary.push({ k: 'Dosya', v: String(s.files) });
  out.summary.push({ k: 'Tehdit', v: String(s.threats || 0), c: s.threats ? 'bad' : 'ok' });
  if (s.suspicious != null) out.summary.push({ k: rec.kind === 'device' ? 'İncelenmeli' : 'Şüpheli', v: String(s.suspicious), c: s.suspicious ? 'warn' : 'ok' });
  if (s.privacy != null) out.summary.push({ k: 'Gizlilik bilgisi', v: String(s.privacy) });
  if (s.duration != null) out.summary.push({ k: 'Süre', v: Math.round(s.duration / 1000) + ' sn' });
  if (rec.db) out.summary.push({ k: 'İmza veritabanı', v: rec.db });
  if (rec.kind === 'url') {
    const u = rec.url;
    out.sections.push({ title: 'Bağlantı', rows: [{ title: u.url, text: `Alan adı: ${u.uhost || u.host} · Kayıtlı alan: ${u.registrable || '-'}${u.note ? '\n' + u.note : ''}`, sev: u.verdict?.key === 'ok' ? 'temiz' : '' }, ...u.findings.map((f) => ({ sev: f.sev, title: f.title, text: f.desc }))] });
  }
  if (rec.steps && rec.steps.length) out.sections.push({ title: 'Tarama adımları', rows: rec.steps.map((st) => ({ sev: st.skip ? '' : 'temiz', title: st.t + (st.ms ? ' · ' + Math.round(st.ms / 1000) + ' sn' : ''), text: st.d })) });
  if (rec.apps && rec.apps.length) out.sections.push({ title: rec.kind === 'device' ? 'Tehditler ve incelenmesi önerilen uygulamalar' : 'Uygulamalar', rows: rec.apps.map((a) => ({ sev: a.score >= 70 ? 'yüksek' : a.score >= 40 ? 'orta' : a.score >= 15 ? 'düşük' : 'temiz', title: `${a.label} (${a.pkg}) · ${a.score}/100`, text: (a.findings || []).filter((f) => f.sev !== 'bilgi').map((f) => '• ' + f.title + ': ' + f.desc).join('\n') || 'Sorun bulunmadı.' })) });
  if (rec.privacy && rec.privacy.length) out.sections.push({ title: 'Gizlilik · riskli izinler (tehdit değil)', rows: rec.privacy.map((a) => ({ sev: '', title: `${a.label} (${a.pkg})`, text: (a.trust ? a.trust + '\n' : '') + (a.reasons || []).join(' · ') })) });
  if (rec.files && rec.files.length) out.sections.push({ title: rec.kind === 'device' ? 'Dosyalar' : 'Dosya analizi', rows: rec.files.flatMap(fileRows) });
  const fams = [...new Set([...(rec.files || []).flatMap((f) => (f.findings || []).map((x) => x.fam)), ...(rec.apps || []).flatMap((a) => (a.findings || []).map((x) => x.fam)), ...((rec.url && rec.url.findings) || []).map((x) => x.fam)].filter(Boolean))];
  const famRows = fams.map(famInfo).filter(Boolean).filter((f) => f.risk !== 'Zararsız' || fams.length === 1).map((f) => ({ title: f.name, text: f.what + '\nNe yapmalı: ' + f.todo.join(' ') }));
  if (famRows.length) out.sections.push({ title: 'Tehdit türleri ve öneriler', rows: famRows });
  out.footer = `Bu rapor AlperKalkan ${CFG.version} ile cihaz üzerinde, dosyalar hiçbir sunucuya yüklenmeden oluşturuldu. Sezgisel bulgular kesin hüküm değildir; “Tehlikeli” sonuçlar imza eşleşmesi veya çok sayıda güçlü gösterge içerir. Yusuf Alper · ${CFG.site}`;
  return out;
}

export function htmlReport(rec) {
  const d = pdfData(rec);
  const col = (sev) => ({ kritik: '#b3122a', yüksek: '#e5484d', orta: '#d68a00', düşük: '#3b82c4', temiz: '#0f9f6e' }[sev] || '#8a93a6');
  const rows = (r) => r.map((x) => `<div class="row">${x.sev ? `<span class="sev" style="background:${col(x.sev)}">${esc(x.sev.toLocaleUpperCase('tr'))}</span>` : '<span></span>'}<div><b>${esc(x.title)}</b>${x.text ? `<p>${esc(x.text).replace(/\n/g, '<br>')}</p>` : ''}</div></div>`).join('');
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(d.title)} · ${esc(rec.title)}</title>
<style>body{margin:0;font-family:Manrope,system-ui,-apple-system,Segoe UI,sans-serif;background:#f3f5fa;color:#1a1f2b}header{background:#0b1220;color:#fff;padding:28px 24px;border-bottom:4px solid #2ee6a6}header h1{margin:0;font-size:22px}header p{margin:6px 0 0;color:#b8c2d6;font-size:14px}main{max-width:860px;margin:0 auto;padding:20px}
.sum{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}.box{background:#fff;border-radius:12px;padding:12px 14px;box-shadow:0 2px 8px rgba(20,30,60,.06)}.box small{color:#6b7285;display:block}.box b{font-size:18px}
h2{font-size:16px;margin:26px 0 8px;border-bottom:1px solid #dde3ee;padding-bottom:6px}.row{display:grid;grid-template-columns:72px 1fr;gap:10px;background:#fff;border-radius:10px;padding:10px 12px;margin:6px 0;box-shadow:0 1px 4px rgba(20,30,60,.05)}.row p{margin:4px 0 0;color:#444b5a;font-size:13.5px;line-height:1.5;word-break:break-word}.sev{color:#fff;font-size:10.5px;font-weight:800;border-radius:20px;text-align:center;padding:3px 0;height:fit-content}footer{color:#6b7285;font-size:12px;margin:26px 0 40px;line-height:1.5}
@media print{body{background:#fff}.row,.box{box-shadow:none;border:1px solid #e3e8f0}}</style></head><body>
<header><h1>🛡 ${esc(d.title)}</h1><p>${esc(d.subtitle)}</p></header><main><div class="sum">${d.summary.map((s) => `<div class="box"><small>${esc(s.k)}</small><b style="color:${s.c === 'bad' ? '#d92d3f' : s.c === 'warn' ? '#d68a00' : s.c === 'ok' ? '#0f9f6e' : '#0b1220'}">${esc(s.v)}</b></div>`).join('')}</div>
${d.sections.map((s) => `<h2>${esc(s.title)}</h2>${rows(s.rows)}`).join('')}<footer>${esc(d.footer)}</footer></main></body></html>`;
}
