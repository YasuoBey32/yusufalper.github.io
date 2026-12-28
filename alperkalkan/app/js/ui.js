// Ortak arayüz yardımcıları
import { esc } from './report.js';
export { esc };
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const S = { status: null, settings: loadSettings(), lastDevice: null, ignore: loadIgnore() };
function loadSettings() { try { return Object.assign({ vtKey: '', vtAuto: false, notifyClean: true }, JSON.parse(localStorage.getItem('ak_settings') || '{}')); } catch (e) { return { vtKey: '', vtAuto: false, notifyClean: true }; } }
export function saveSettings() { localStorage.setItem('ak_settings', JSON.stringify(S.settings)); }
function loadIgnore() { try { return new Set(JSON.parse(localStorage.getItem('ak_ignore') || '[]')); } catch (e) { return new Set(); } }
export function ignore(key, on = true) { if (on) S.ignore.add(key); else S.ignore.delete(key); localStorage.setItem('ak_ignore', JSON.stringify([...S.ignore])); }
export function isIgnored(key) { return key && S.ignore.has(key); }

let toastT;
export function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }

export const ICON = {
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  file: '<svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  qr: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 14h3v3M21 14v.01M17 21h4v-4M14 18v3"/></svg>',
  radar: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12 18.4 5.6"/></svg>',
  phone: '<svg viewBox="0 0 24 24"><rect x="6.5" y="2.5" width="11" height="19" rx="2.6"/><path d="M10.5 18.5h3"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5M5 20h14"/></svg>',
  shield: '<svg viewBox="0 0 24 24"><path d="M12 2.5 20 5.6v6.1c0 4.9-3.4 8.8-8 10-4.6-1.2-8-5.1-8-10V5.6z"/><path d="m8.5 12 2.4 2.4 4.6-4.8"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  box: '<svg viewBox="0 0 24 24"><path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7M12 11v10"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  dl: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  paste: '<svg viewBox="0 0 24 24"><rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  img: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></svg>'
};

export function scoreColor(s) { return s >= 70 ? 'var(--red)' : s >= 40 ? 'var(--amber)' : s >= 15 ? 'var(--blue)' : 'var(--mint)'; }
export function vkey(s) { return s >= 70 ? 'danger' : s >= 40 ? 'warn' : s >= 15 ? 'low' : 'ok'; }
export function vlabel(s) { return s >= 70 ? 'Tehlikeli' : s >= 40 ? 'Şüpheli' : s >= 15 ? 'Düşük risk' : 'Temiz'; }

// Halka gösterge (dairesel)
export function ring(value, size = 104, stroke = 9, color, label = '/100') {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(100, value)) / 100);
  return `<div class="mini" style="width:${size}px;height:${size}px"><svg viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="${stroke}"/><circle class="val" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color || scoreColor(value)}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}" style="filter:drop-shadow(0 0 6px ${color || scoreColor(value)})"/></svg><div class="n">${Math.round(value)}<small>${label}</small></div></div>`;
}

let sheetClose = null;
export function openSheet(html, onClose) {
  const sh = $('#sheet'); $('#sheetBody').innerHTML = html; sh.hidden = false; sheetClose = onClose || null;
  sh.querySelector('.sheet__panel').scrollTop = 0;
  document.body.style.overflow = 'hidden';
  return $('#sheetBody');
}
export function closeSheet() { const sh = $('#sheet'); if (sh.hidden) return false; sh.hidden = true; document.body.style.overflow = ''; const f = sheetClose; sheetClose = null; if (f) f(); return true; }
export function sheetHead(title, sub) { return `<div class="sheet-h"><div class="grow"><h2>${esc(title)}</h2>${sub ? `<div class="muted small">${sub}</div>` : ''}</div><button class="x" data-close aria-label="Kapat">${ICON.x}</button></div>`; }

export function confirmBox(title, text, okLabel = 'Evet', danger = false) {
  return new Promise((res) => {
    const b = openSheet(`${sheetHead(title)}<p class="muted">${text}</p><div class="grid2" style="margin-top:16px"><button class="btn btn-g" data-r="0">Vazgeç</button><button class="btn ${danger ? 'btn-d' : 'btn-p'}" data-r="1">${esc(okLabel)}</button></div>`, () => res(false));
    b.querySelectorAll('[data-r]').forEach((x) => x.onclick = () => { const v = x.dataset.r === '1'; sheetClose = null; closeSheet(); res(v); });
  });
}

export function ago(t) {
  if (!t) return 'Hiç';
  const d = (Date.now() - t) / 1000;
  if (d < 60) return 'Az önce'; if (d < 3600) return Math.floor(d / 60) + ' dk önce'; if (d < 86400) return Math.floor(d / 3600) + ' saat önce';
  if (d < 86400 * 30) return Math.floor(d / 86400) + ' gün önce';
  return new Date(t).toLocaleDateString('tr-TR');
}
export function num(n) { return Number(n || 0).toLocaleString('tr-TR'); }
export function sevChip(s) { return `<span class="sev sev-${s}">${esc(s)}</span>`; }
export async function copy(text) { try { await navigator.clipboard.writeText(text); toast('Kopyalandı'); } catch (e) { toast('Kopyalanamadı'); } }
export function download(name, text, mime = 'text/html') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
