// AlperKalkan · ana uygulama: yönlendirme, ana ekran, tarama sekmesi, bağlantı/QR, geçmiş, ayarlar.
import { CFG } from './config.js';
import { $, $$, S, esc, toast, ICON, ring, openSheet, closeSheet, sheetHead, confirmBox, num, ago, vkey, vlabel, saveSettings, scoreColor, copy } from './ui.js';
import { loadDb, dbInfo, dbCounts, dbLoaded, remoteVersion } from './db.js';
import { loadRules } from './rules.js';
import { checkUrl } from './urlcheck.js';
import { K, isNative, isIOS, isStandalone, fileUrl, AppPlugin, on } from './native.js';
import { scanFiles, runDeviceScan, showReport, showDeviceResult, findHtml, exportRec, itemHtml, showApp, scanner, grantAllFiles, waitResume } from './scanui.js';
import * as T from './tools.js';
import { loadHistory, removeHistory, saveHistory, addHistory, dt } from './report.js';
import { vtUrl, VtError } from './vt.js';
import { famInfo } from './encyclopedia.js';

let tab = 'home', scanSeg = isNative ? 'device' : 'file';
const view = $('#view');

// ---------------------------------------------------------------- başlangıç
async function boot() {
  $('#topSub').textContent = isNative ? 'Antivirüs · Android' : 'Antivirüs · Web';
  try { await loadRules('rules/'); } catch (e) { console.warn(e); }
  if (isNative) { try { S.status = await K.getStatus(); } catch (e) { S.status = null; } }
  await initDb();
  if (isNative && !allGranted(S.status)) await onboarding();
  render();
  if (S.status && S.status.launch) handleLaunch(S.status.launch);
  if (isNative) {
    on('launchAction', handleLaunch);
    if (AppPlugin) AppPlugin.addListener('backButton', () => {
      if (!$('#scanner').hidden) return;
      if (closeSheet()) return;
      if (tab !== 'home') return go('home');
      AppPlugin.exitApp();
    });
    window.addEventListener('ak-status', async () => { S.status = await K.getStatus(); if (tab === 'home') render(); });
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState !== 'visible' || onbOpen) return;
      S.status = await K.getStatus();
      if (!allGranted(S.status) && $('#scanner').hidden) { closeSheet(); await onboarding(); render(); return; }
      if (tab === 'home' && $('#sheet').hidden) render();
    });
  }
  setTimeout(autoUpdate, 4000);
}


// ---------------------------------------------------------------- izin karşılama ekranı (zorunlu)
const PERMS = [
  { k: 'allFiles', i: '📁', t: 'Tüm dosyalara erişim', d: 'Depolamadaki tüm dosyaları, indirilenleri, WhatsApp/Telegram belgelerini ve arşivleri tarayabilmem için.' },
  { k: 'appsVisible', i: '📱', t: 'Yüklü uygulamaları görme', d: 'Telefonundaki uygulamaları imza ve izin analiziyle denetlemek için. Kurulumda otomatik verilir.' },
  { k: 'notifications', i: '🔔', t: 'Bildirimler', d: 'Tehdit bulunduğunda ve gerçek zamanlı koruma çalışırken seni anında uyarmak için.' },
  { k: 'battery', i: '🔋', t: 'Pil optimizasyonundan muafiyet', d: 'Gerçek zamanlı koruma ve zamanlanmış taramaların Android tarafından durdurulmaması için.' },
  { k: 'location', i: '📶', t: 'Konum (Wi-Fi ağ adı)', d: 'Android, bağlı Wi-Fi ağının adını ve şifreleme türünü sadece konum izniyle gösteriyor. Konumun hiçbir yere gönderilmez.' },
  { k: 'camera', i: '🔳', t: 'Kamera', d: 'QR kodlarını açmadan önce taramak için. Görüntü kaydedilmez.' }
];
export function allGranted(st) { return !!st && PERMS.every((p) => st[p.k]); }
let onbOpen = false;
const tried = {};
async function onboarding() {
  onbOpen = true;
  document.body.classList.add('onb');
  return new Promise((resolve) => {
    const draw = () => {
      const st = S.status || {};
      const n = PERMS.filter((p) => st[p.k]).length;
      view.innerHTML = `<div class="view onbv">
        <div class="onb-hero"><img src="icons/emblem.png" alt="" width="92" height="92"><p class="eyebrow">AlperKalkan ${esc(CFG.version)} · Kurulum</p><h1>Korumayı başlatalım</h1><p class="lead">Telefonunu eksiksiz koruyabilmem için aşağıdaki izinlerin hepsi gerekli. Her biri sadece cihaz içi tarama için kullanılır; hiçbir verin bir sunucuya gönderilmez.</p></div>
        <div class="onb-prog"><div class="row between"><b>${n}/${PERMS.length} izin verildi</b><span class="muted small">${n === PERMS.length ? 'Hazır' : 'Kalan: ' + (PERMS.length - n)}</span></div><div class="progress"><b style="width:${Math.round(n / PERMS.length * 100)}%"></b></div></div>
        <div class="permlist">${PERMS.map((p) => `<div class="permrow ${st[p.k] ? 'ok' : ''}"><span class="pi">${p.i}</span><div class="grow"><b>${p.t}</b><span>${p.d}</span></div>${st[p.k] ? '<span class="tick" aria-label="verildi">✓</span>' : `<button class="btn btn-p btn-sm" data-g="${p.k}">${tried[p.k] ? 'Ayarlardan aç' : 'İzin ver'}</button>`}</div>`).join('')}</div>
        <button class="btn btn-p btn-block btn-lg" id="onbGo" ${n === PERMS.length ? '' : 'disabled'}>${n === PERMS.length ? 'Devam' : 'Devam için tüm izinleri ver'}</button>
        <p class="foot">İzinleri istediğin zaman Ayarlar › Uygulamalar › AlperKalkan’dan yönetebilirsin. Bir izin kapatılırsa bu ekran yeniden açılır.</p></div>`;
      $$('[data-g]').forEach((b) => b.onclick = () => grant(b.dataset.g));
      $('#onbGo').onclick = () => { if (!allGranted(S.status)) return; localStorage.setItem('ak_onboarded', '1'); document.body.classList.remove('onb'); onbOpen = false; document.removeEventListener('visibilitychange', vis); resolve(); };
    };
    const refresh = async () => { try { S.status = await K.getStatus(); } catch (e) { /* */ } draw(); };
    const vis = () => { if (document.visibilityState === 'visible') setTimeout(refresh, 350); };
    document.addEventListener('visibilitychange', vis);
    const grant = async (k) => {
      try {
        if (tried[k] && k !== 'allFiles' && k !== 'battery') { await K.openSettings({ target: k === 'notifications' ? 'notifications' : 'app' }); await waitResume(); }
        else if (k === 'allFiles') { await grantAllFiles(); }
        else if (k === 'notifications') { const r = await K.requestNotifications(); if (!r.granted) tried[k] = true; }
        else if (k === 'location') { const r = await K.requestLocation(); if (!r.granted) tried[k] = true; }
        else if (k === 'camera') { const r = await K.requestCamera(); if (!r.granted) tried[k] = true; }
        else if (k === 'battery') { const r = await K.requestBattery(); if (!r.granted) await waitResume(); }
        else if (k === 'appsVisible') { await K.openSettings({ target: 'app' }); await waitResume(); }
      } catch (e) { toast('Ayar açılamadı: ' + (e.message || e)); tried[k] = true; }
      await refresh();
      if (S.status && S.status[k]) toast('İzin verildi ✓', 1600);
      else if (tried[k]) toast('İzin verilmedi. “Ayarlardan aç” ile uygulama ayarlarından açabilirsin.', 3500);
    };
    draw();
  });
}

async function initDb() {
  let base = CFG.dbBase;
  if (isNative && S.status && S.status.dbDir) base = fileUrl(S.status.dbDir) + '/';
  try { await loadDb(base); } catch (e) { try { if (base !== CFG.dbBase) await loadDb(CFG.dbBase); } catch (e2) { console.warn(e2); } }
  pill();
}
function pill() {
  const p = $('#dbPill'), i = dbInfo();
  p.className = 'pill ' + (i ? 'ok' : 'bad');
  p.querySelector('span').textContent = i ? `${num(dbCounts().sha256)} imza` : 'Veritabanı yok';
  p.onclick = () => go('settings');
}
async function appUpdateCheck() {
  try {
    const v = await K.checkAppUpdate({ url: CFG.site + 'version.json' }); const cur = CFG.versionCode || 0;
    if (v.versionCode > cur) { S.appUpdate = { version: v.version, url: new URL(v.apk, CFG.site).href }; if (tab === 'home' && $('#sheet').hidden && !onbOpen) render(); }
  } catch (e) { /* çevrimdışı */ }
}
async function autoUpdate() {
  if (isNative && navigator.onLine) appUpdateCheck();
  const last = +localStorage.getItem('ak_dbcheck') || 0;
  if (Date.now() - last < 12 * 3600 * 1000 || !navigator.onLine) return;
  localStorage.setItem('ak_dbcheck', String(Date.now()));
  try { await updateDb(true); } catch (e) { /* sessiz */ }
}
async function updateDb(silent) {
  if (isNative) {
    const r = await K.dbUpdate({ base: CFG.updateBase });
    if (r.updated) { S.status = await K.getStatus(); await initDb(); toast('İmza veritabanı güncellendi'); }
    else if (!silent) toast('Veritabanı zaten güncel');
    return r;
  }
  const rv = await remoteVersion(CFG.updateBase);
  const cur = dbInfo()?.version || 0;
  if (rv.version > cur) { await loadDb(CFG.dbBase); pill(); toast('İmza veritabanı güncellendi'); return { updated: true }; }
  if (!silent) toast('Veritabanı zaten güncel');
  return { updated: false };
}

async function handleLaunch(a) {
  if (!a || !a.action) return;
  if (a.action === 'app' && a.target) { try { const app = await K.describeApp({ pkg: a.target, hash: true }); showApp(app); } catch (e) { toast('Uygulama artık yüklü değil'); } }
  else if (a.action === 'file' && a.target) T.openFilePath(a.target);
  else if (a.action === 'events') T.showEvents();
}

// ---------------------------------------------------------------- yönlendirme
$$('#tabs button').forEach((b) => b.onclick = () => go(b.dataset.tab));
function go(t) { tab = t; $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t)); closeSheet(); render(); window.scrollTo(0, 0); }
function render() {
  const fn = { home: renderHome, scan: renderScan, tools: renderTools, history: renderHistory, settings: renderSettings }[tab];
  view.innerHTML = `<div class="view">${fn()}</div>`;
  bind[tab] && bind[tab]();
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSheet(); });
const bind = {};

// ---------------------------------------------------------------- ana ekran
function protection() {
  const tips = []; let score = 100;
  const i = dbInfo();
  const dbAgeDays = i ? (Date.now() - new Date(i.date.replace(' +03', '+03:00').replace(' ', 'T')).getTime()) / 86400000 : 999;
  if (!i) { score -= 30; tips.push({ k: 'bad', i: '⛔', t: 'İmza veritabanı yüklenemedi', s: 'Ayarlar’dan güncellemeyi dene.', go: 'settings' }); }
  else if (dbAgeDays > 14) { score -= 6; tips.push({ k: '', i: '🗄', t: 'Veritabanı ' + Math.floor(dbAgeDays) + ' günlük', s: 'Yeni zararlıları tanımak için güncelle.', go: 'settings' }); }
  if (S.appUpdate) tips.unshift({ k: 'ok', i: '⬆️', t: 'Yeni sürüm: AlperKalkan ' + S.appUpdate.version, s: 'Güncellemeyi indirip yükle; mevcut sürümün üstüne kurulur.', url: S.appUpdate.url });
  if (isNative) {
    const st = S.status || {};
    const last = +localStorage.getItem('ak_lastScan') || 0;
    if (!last) { score -= 10; tips.push({ k: 'bad', i: '🔍', t: 'Henüz cihaz taraması yapmadın', s: 'İlk tam taramayı başlat; genelde 1-2 dakika sürer.', act: 'full' }); }
    else if (Date.now() - last > 7 * 86400000) { score -= 6; tips.push({ k: '', i: '🔍', t: 'Son tarama ' + ago(last), s: 'Haftada en az bir tarama önerilir.', act: 'quick' }); }
    if (!st.realtime) { score -= 8; tips.push({ k: '', i: '⚡', t: 'Gerçek zamanlı koruma kapalı', s: 'Yeni uygulamalar ve indirmeler otomatik taransın.', tool: 'realtime', btn: 'Aç' }); }
    if (!st.allFiles) { score -= 8; tips.push({ k: '', i: '📁', t: 'Dosya erişimi verilmedi', s: 'Depolamayı tarayabilmem için gerekli.', perm: 'files', btn: 'İzin ver' }); }
    if (!st.notifications) { score -= 3; tips.push({ k: '', i: '🔔', t: 'Bildirimler kapalı', s: 'Tehdit uyarılarını kaçırırsın.', tool: 'notif', btn: 'Aç' }); }
    if (!st.scheduleHours) tips.push({ k: '', i: '🗓', t: 'Zamanlanmış tarama kapalı', s: 'Arka planda düzenli tarama ayarla.', tool: 'schedule' });
    const ld = S.lastDevice; const threats = ld?.rec?.summary?.threats ?? (+localStorage.getItem('ak_lastThreats') || 0);
    if (threats) { score -= Math.min(60, threats * 25); tips.unshift({ k: 'bad', i: '☣️', t: threats + ' tehdit çözülmeyi bekliyor', s: 'Son taramanın sonuçlarını aç.', device: true }); }
    let dev = null; try { dev = JSON.parse(localStorage.getItem('ak_dev') || 'null'); } catch (e) { /* */ }
    if (!dev) tips.push({ k: '', i: '🛡', t: 'Cihaz güvenliği kontrol edilmedi', s: 'Ekran kilidi, USB hata ayıklama, root, yama yaşı…', tool: 'device' });
    else {
      let pen = 0; if (dev.lock === 'bad') pen += 15;
      pen += Math.max(0, (dev.bad || 0) - (dev.lock === 'bad' ? 1 : 0)) * 6 + (dev.warn || 0) * 2;
      score -= Math.min(25, pen);
      if (dev.bad) tips.push({ k: 'bad', i: '🛡', t: dev.bad + ' cihaz ayarı risk oluşturuyor', s: dev.lock === 'bad' ? 'Ekran kilidi yok. Cihaz güvenliği listesini aç.' : 'Cihaz güvenliği listesini aç.', tool: 'device' });
    }
    if (st.quarantine) tips.push({ k: 'ok', i: '🗃', t: st.quarantine + ' dosya karantinada', s: 'Karantina yöneticisini aç.', tool: 'quarantine' });
  } else {
    if (!isStandalone) tips.push({ k: '', i: '📲', t: 'Ana ekrana ekle', s: isIOS ? 'Safari’de Paylaş › Ana Ekrana Ekle. Uygulama gibi açılır, çevrimdışı da çalışır.' : 'Tarayıcı menüsünden “Ana ekrana ekle”yi seç.', ios: true });
    tips.push({ k: 'ok', i: '📄', t: 'Şüpheli bir dosya mı geldi?', s: 'E-posta eki, indirilen APK, PDF, Office belgesi… Açmadan önce tara.', seg: 'file' });
    tips.push({ k: 'ok', i: '🔗', t: 'SMS’teki bağlantı güvenli mi?', s: 'Kargo, e-Devlet, banka bağlantılarını açmadan kontrol et.', seg: 'link' });
  }
  score = Math.max(0, Math.min(100, Math.round(score)));
  return { score, tips };
}
function renderHome() {
  const p = protection(), i = dbInfo();
  const sc = isNative ? p.score : (i ? 100 : 40);
  const col = sc >= 80 ? 'var(--mint)' : sc >= 55 ? 'var(--amber)' : 'var(--red)';
  const R = 108, C = 2 * Math.PI * R;
  const title = isNative ? (sc >= 80 ? 'Korunuyorsun' : sc >= 55 ? 'Birkaç adım kaldı' : 'Dikkat gerekiyor') : (i ? 'Kalkan hazır' : 'Veritabanı yükleniyor');
  const sub = isNative ? (sc >= 80 ? 'Cihazın iyi durumda. Düzenli taramaya devam.' : 'Aşağıdaki önerileri tamamlayarak korumayı güçlendir.') : 'Dosyalarını, bağlantılarını ve QR kodlarını cihazında tarar. Hiçbir şey yüklenmez.';
  const st = S.status || {};
  return `<section class="hero"><div class="shieldwrap"><div class="pulse"></div><div class="pulse d2"></div>
  <svg class="gauge" viewBox="0 0 250 250"><defs><linearGradient id="gg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${col}"/><stop offset="1" stop-color="${sc >= 80 ? '#1fa8ff' : col}"/></linearGradient></defs><circle class="trk" cx="125" cy="125" r="${R}" fill="none" stroke-width="12"/><circle class="val" id="gv" cx="125" cy="125" r="${R}" fill="none" stroke="url(#gg)" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C}" style="filter:drop-shadow(0 0 10px ${col})"/></svg>
  <div class="core"><img class="em" src="icons/emblem.png" alt=""><div class="score">${isNative ? `<span id="sv">0</span><small>/100</small>` : `<small style="font-size:13px">${i ? 'Web Kalkanı' : '…'}</small>`}</div></div></div>
  <div class="status-t">${title}</div><p class="lead" style="max-width:340px">${sub}</p></section>
  <div class="stats">
    ${isNative ? `<div class="stat"><small>Son tarama</small><b>${ago(+localStorage.getItem('ak_lastScan') || 0)}</b></div><div class="stat"><small>Gerçek zamanlı</small><b class="${st.realtime ? 'v-ok' : 'v-warn'}">${st.realtime ? 'Açık' : 'Kapalı'}</b></div>` : `<div class="stat"><small>Tarama</small><b>Cihazında</b></div><div class="stat"><small>Yükleme</small><b class="v-ok">Yok</b></div>`}
    <div class="stat"><small>İmza veritabanı</small><b>${i ? num(dbCounts().sha256) + ' imza' : '-'}</b></div><div class="stat"><small>Güncelleme</small><b>${i ? i.date.slice(0, 10).split('-').reverse().join('.') : '-'}</b></div>
  </div>
  <div class="actions">
    ${isNative ? `<button class="act" data-q="quick"><span class="ic">${ICON.radar}</span>Hızlı tara</button>` : `<button class="act" data-seg="file"><span class="ic">${ICON.file}</span>Dosya tara</button>`}
    <button class="act" data-seg="link"><span class="ic">${ICON.link}</span>Bağlantı</button>
    <button class="act" data-seg="qr"><span class="ic">${ICON.qr}</span>QR kod</button>
  </div>
  ${isNative ? `<button class="btn btn-p btn-block" data-q="full" style="margin-top:12px">${ICON.shield} Tam cihaz taraması</button>` : ''}
  <div class="sec"><h3>${isNative ? 'Öneriler' : 'Neler yapabilirim?'}</h3></div>
  ${p.tips.map((t, k) => `<button class="tip ${t.k}" data-tip="${k}"><span class="dot">${t.i}</span><div class="grow"><b>${esc(t.t)}</b><span>${esc(t.s)}</span></div>${t.btn ? `<span class="tipbtn">${esc(t.btn)}</span>` : ''}</button>`).join('') || '<div class="tip ok"><span class="dot">✓</span><div><b>Her şey yolunda</b><span>Önerilen tüm korumalar açık.</span></div></div>'}
  ${!isNative ? `<div class="card" style="margin-top:14px"><div class="row"><span style="font-size:26px">📱</span><div class="grow"><b>Telefonunun tamamını taramak mı istiyorsun?</b><div class="muted small">iPhone ve tarayıcılar hiçbir uygulamanın cihazı taramasına izin vermez. Android’de AlperKalkan uygulamalarını, dosyalarını ve ayarlarını tarar.</div></div></div><a class="btn btn-g btn-block" style="margin-top:10px;text-decoration:none" href="${CFG.site}" target="_blank" rel="noopener">Android uygulamasını indir</a></div>` : ''}
  <p class="foot">AlperKalkan ${CFG.version} · Yusuf Alper · <a href="${CFG.site}" target="_blank" rel="noopener">yusufalper.com.tr</a></p>`;
}
bind.home = () => {
  const p = protection(); const sc = isNative ? p.score : (dbInfo() ? 100 : 40);
  requestAnimationFrame(() => { const g = $('#gv'); if (g) { const C = 2 * Math.PI * 108; g.style.strokeDashoffset = C * (1 - sc / 100); } });
  const sv = $('#sv'); if (sv) { let n = 0; const t = setInterval(() => { n = Math.min(sc, n + Math.max(1, Math.round(sc / 30))); sv.textContent = n; if (n >= sc) clearInterval(t); }, 30); }
  $$('[data-q]').forEach((b) => b.onclick = () => runDeviceScan(b.dataset.q).then(() => render()));
  $$('[data-seg]').forEach((b) => b.onclick = () => { scanSeg = b.dataset.seg; go('scan'); });
  $$('[data-tip]').forEach((b) => b.onclick = async () => {
    const t = p.tips[+b.dataset.tip];
    if (t.go) return go(t.go);
    if (t.act) return runDeviceScan(t.act).then(() => render());
    if (t.tool) return openTool(t.tool);
    if (t.perm) { const ok = await grantAllFiles(); S.status = await K.getStatus(); toast(ok ? 'Dosya erişimi verildi ✓' : 'İzin verilmedi'); return render(); }
    if (t.url) return window.open(t.url, '_blank');
    if (t.device && S.lastDevice) return showDeviceResult(S.lastDevice);
    if (t.seg) { scanSeg = t.seg; return go('scan'); }
    if (t.ios) return showInstallHelp();
  });
};
function showInstallHelp() {
  openSheet(`${sheetHead('Ana ekrana ekle')}${isIOS ? `<ol class="muted" style="padding-left:20px;line-height:1.7"><li>Bu sayfayı <b>Safari</b>’de aç.</li><li>Alttaki <b>Paylaş</b> düğmesine dokun.</li><li><b>Ana Ekrana Ekle</b>’yi seç, sonra <b>Ekle</b>.</li><li>AlperKalkan simgesinden aç: tam ekran ve çevrimdışı çalışır.</li></ol>` : '<p class="muted">Chrome menüsünden (⋮) <b>Ana ekrana ekle</b> veya <b>Uygulamayı yükle</b>’yi seç.</p>'}<button class="btn btn-g btn-block" data-close>Tamam</button>`);
}

// ---------------------------------------------------------------- tarama sekmesi
function renderScan() {
  const segs = [['device', 'Cihaz'], ['file', 'Dosya'], ['link', 'Bağlantı'], ['qr', 'QR kod']];
  return `<p class="eyebrow">Tara</p><h1>Ne taramak istersin?</h1>
  <div class="seg">${segs.map(([k, l]) => `<button data-s="${k}" class="${scanSeg === k ? 'on' : ''}">${l}</button>`).join('')}</div><div id="segBody">${segBody()}</div>`;
}
function segBody() {
  if (scanSeg === 'device') {
    if (!isNative) return `<div class="card glass center" style="padding:24px 18px"><div style="font-size:46px">📵</div><h2 style="margin-top:6px">Cihaz taraması bu sürümde yok</h2><p class="muted">iPhone ve web tarayıcıları, güvenlik gereği hiçbir uygulamanın telefondaki diğer uygulamaları, dosyaları veya ayarları taramasına izin vermez. Bu bir AlperKalkan eksikliği değil, Apple’ın ve tarayıcıların koruma kuralı.</p><p class="muted">Bu yüzden web sürümü <b>sana verdiğin</b> dosyaları, bağlantıları ve QR kodları tarar. Android’de ise uygulama tüm cihazı tarayabilir.</p><div class="grid2" style="margin-top:12px"><button class="btn btn-p" data-s2="file">Dosya tara</button><button class="btn btn-g" data-s2="link">Bağlantı kontrol</button></div></div>`;
    const sysOn = localStorage.getItem('ak_sys') === '1', media = localStorage.getItem('ak_media') === '1';
    return `<div class="card glass"><div class="row"><span style="font-size:30px">⚡</span><div class="grow"><b>Hızlı tarama</b><div class="muted small">Yüklü uygulamalar (imza, güven ve izin analizi), sistem ayarları, İndirilenler, Belgeler, WhatsApp/Telegram/Bluetooth dosyaları. Genelde 1 dakikadan kısa.</div></div></div><button class="btn btn-p btn-block" data-run="quick" style="margin-top:12px">${ICON.radar} Hızlı taramayı başlat</button></div>
    <div class="card glass"><div class="row"><span style="font-size:30px">🛡</span><div class="grow"><b>Tam tarama</b><div class="muted small">Tüm uygulamalar ve sistem bileşenleri, tüm depolama klasörleri (iç içe her klasör, SD kart dahil), APK’lar, belgeler ve ZIP arşivlerinin içi. İlk tarama genelde 1-3 dakika; sonrakiler önbellek sayesinde çok daha hızlı.</div></div></div>
    <div class="opt"><div><b>Büyük medya dosyalarını da özetle</b><span>16 MB üstü video/fotoğrafların da parmak izini al (yavaş).</span></div><button class="sw ${media ? 'on' : ''}" data-tg="ak_media"></button></div>
    <button class="btn btn-g btn-block" data-run="full" style="margin-top:6px">Tam taramayı başlat</button></div>
    ${S.lastDevice ? `<button class="tip" id="lastRes"><span class="dot">📋</span><div><b>Son tarama sonuçları</b><span>${esc(S.lastDevice.rec.title)} · ${ago(S.lastDevice.time)} · ${S.lastDevice.rec.summary.threats} tehdit</span></div></button>` : ''}`;
  }
  if (scanSeg === 'file') {
    return `<div class="drop" id="drop"><div class="big">${ICON.up}</div><h2>Dosya seç veya buraya bırak</h2><p class="muted small">APK, ZIP, PDF, Word/Excel, EXE, betikler… her tür dosya. Birden fazla seçebilirsin.</p><button class="btn btn-p" id="pick" style="margin-top:8px">${ICON.file} Dosya seç</button></div>
    <div class="card" style="margin-top:12px"><div class="opt"><div><b>VirusTotal ile de kontrol et</b><span>${S.settings.vtKey ? 'Sadece dosyanın özeti (SHA-256) sorgulanır; dosya gönderilmez.' : 'Ayarlar’a kendi ücretsiz VirusTotal API anahtarını ekleyince açılır.'}</span></div><button class="sw ${S.settings.vtAuto && S.settings.vtKey ? 'on' : ''}" id="vtsw" ${S.settings.vtKey ? '' : 'disabled style="opacity:.4"'}></button></div></div>
    <div class="notice" style="margin-top:10px">🔒 Dosyaların bu cihazdan çıkmaz. Tüm motorlar ${isNative ? 'telefonunda' : 'tarayıcında'} çalışır; ${dbInfo() ? num(dbCounts().sha256) : ''} bilinen zararlı imzası ve 13 tarama motoru kullanılır.</div>`;
  }
  if (scanSeg === 'link') {
    return `<div class="card glass"><label class="muted small" for="url">SMS, WhatsApp veya e-postadaki bağlantıyı yapıştır</label><div class="row" style="margin-top:8px"><input class="field" id="url" placeholder="ör. ptt-kargo-teslimat.xyz/takip" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="url"><button class="btn btn-g" id="paste" title="Yapıştır" style="padding:12px">${ICON.paste}</button></div><button class="btn btn-p btn-block" id="chk" style="margin-top:10px">${ICON.shield} Kontrol et</button><p class="tiny dim" style="margin:8px 0 0">Bağlantı açılmaz; adres sadece incelenir. ${num(dbCounts().domains || 0)} zararlı alan adı + taklit (e-Devlet, banka, kargo) ve punycode kontrolleri.</p></div><div id="urlRes"></div>`;
  }
  if (scanSeg === 'qr') {
    return `<div class="card glass"><div class="qrbox" id="qrbox" hidden><video id="qrv" playsinline muted></video><div class="frame"></div><div class="laser"></div></div>
    <div id="qrIntro" class="center" style="padding:10px 0"><div style="font-size:44px">🔳</div><h2>QR kodu tara</h2><p class="muted small">Restoran menüsü, otopark, kargo notu, fatura… QR kodun götürdüğü adresi açmadan kontrol et.</p></div>
    <div class="grid2" style="margin-top:10px"><button class="btn btn-p" id="qrCam">${ICON.cam} Kamerayla</button><button class="btn btn-g" id="qrImg">${ICON.img} Görselden</button></div></div><div id="qrRes"></div>`;
  }
  return '';
}
let qrStream = null, qrTimer = null;
function stopQr() { if (qrTimer) cancelAnimationFrame(qrTimer); qrTimer = null; if (qrStream) qrStream.getTracks().forEach((t) => t.stop()); qrStream = null; }
bind.scan = () => {
  $$('[data-s]').forEach((b) => b.onclick = () => { stopQr(); scanSeg = b.dataset.s; render(); });
  $$('[data-s2]').forEach((b) => b.onclick = () => { scanSeg = b.dataset.s2; render(); });
  if (scanSeg === 'device' && isNative) {
    $$('[data-run]').forEach((b) => b.onclick = () => runDeviceScan(b.dataset.run, { media: localStorage.getItem('ak_media') === '1' }).then(() => render()));
    $$('[data-tg]').forEach((b) => b.onclick = () => { const k = b.dataset.tg; localStorage.setItem(k, localStorage.getItem(k) === '1' ? '0' : '1'); b.classList.toggle('on'); });
    if ($('#lastRes')) $('#lastRes').onclick = () => showDeviceResult(S.lastDevice);
  }
  if (scanSeg === 'file') {
    const fp = $('#filePick'); fp.value = '';
    $('#pick').onclick = (e) => { e.stopPropagation(); fp.click(); };
    $('#drop').onclick = () => fp.click();
    fp.onchange = () => { if (fp.files.length) scanFiles(fp.files, { vt: S.settings.vtAuto && !!S.settings.vtKey }); };
    const d = $('#drop');
    d.ondragover = (e) => { e.preventDefault(); d.classList.add('over'); }; d.ondragleave = () => d.classList.remove('over');
    d.ondrop = (e) => { e.preventDefault(); d.classList.remove('over'); if (e.dataTransfer.files.length) scanFiles(e.dataTransfer.files, { vt: S.settings.vtAuto && !!S.settings.vtKey }); };
    const vs = $('#vtsw'); if (vs && S.settings.vtKey) vs.onclick = () => { S.settings.vtAuto = !S.settings.vtAuto; saveSettings(); vs.classList.toggle('on', S.settings.vtAuto); };
  }
  if (scanSeg === 'link') {
    const go2 = () => doUrl($('#url').value);
    $('#chk').onclick = go2; $('#url').onkeydown = (e) => { if (e.key === 'Enter') go2(); };
    $('#paste').onclick = async () => { try { const t = await navigator.clipboard.readText(); $('#url').value = t.trim(); if (t.trim()) go2(); } catch (e) { toast('Panoya erişilemedi; uzun basıp yapıştır'); } };
  }
  if (scanSeg === 'qr') {
    $('#qrCam').onclick = startQr;
    const qp = $('#qrPick'); qp.value = '';
    $('#qrImg').onclick = () => qp.click();
    qp.onchange = async () => { const f = qp.files[0]; if (!f) return; try { const txt = await decodeImage(f); if (txt) onQr(txt); else toast('Görselde QR kod bulunamadı'); } catch (e) { toast('Görsel okunamadı'); } };
  }
};

async function doUrl(raw, target = '#urlRes', fromQr = false) {
  raw = String(raw || '').trim(); if (!raw) return toast('Bir bağlantı yaz veya yapıştır');
  const r = await checkUrl(raw);
  const box = $(target); if (!box) return;
  if (!r.ok) { box.innerHTML = `<div class="notice warn" style="margin-top:12px">${esc(r.error)}</div>`; return; }
  const v = r.verdict;
  const rec = addHistory({ kind: 'url', title: (fromQr ? 'QR: ' : '') + (r.uhost || r.host || r.url), score: r.score, verdict: v, summary: { threats: r.score >= 40 ? 1 : 0 }, url: r });
  box.innerHTML = `<div class="card glass ${v.key === 'danger' ? 'bg-danger' : v.key === 'warn' ? 'bg-warn' : v.key === 'ok' ? 'bg-ok' : ''}" style="margin-top:12px"><div class="rhead">${ring(r.score)}<div class="grow"><div class="verdict v-${v.key}">${v.label}</div><div class="mono" style="margin-top:6px">${esc(r.url)}</div>${r.uhost && r.uhost !== r.host ? `<div class="small" style="margin-top:4px;color:#ffc65a">Gerçek görünüm: ${esc(r.uhost)}</div>` : ''}${r.note ? `<div class="small v-ok" style="margin-top:4px">${esc(r.note)}</div>` : ''}</div></div></div>
  <div style="margin-top:10px">${r.findings.length ? r.findings.map(findHtml).join('') : '<div class="find"><b>Belirgin bir oltalama işareti yok</b><p>Adres zararlı listelerde yok ve taklit kontrollerinden geçti. Yine de bilgi girmeden önce adres çubuğunu kontrol et.</p></div>'}</div>
  <div class="grid2" style="margin-top:10px">${isNative && S.settings.vtKey ? `<button class="btn btn-g" id="vtu">${ICON.shield} VirusTotal</button>` : `<a class="btn btn-g" style="text-decoration:none" target="_blank" rel="noopener" href="https://www.virustotal.com/gui/search/${encodeURIComponent(encodeURIComponent(r.url))}">${ICON.ext} VirusTotal</a>`}<button class="btn btn-g" id="cpy">Kopyala</button></div>
  ${famInfo('phishing') && r.score >= 40 ? `<button class="tip" id="fam" style="margin-top:10px"><span class="dot">🎣</span><div><b>Oltalamaya düştüysen ne yapmalı?</b><span>Adım adım öneriler</span></div></button>` : ''}`;
  if ($('#cpy')) $('#cpy').onclick = () => copy(r.url);
  if ($('#fam')) $('#fam').onclick = () => T.showFamily('phishing');
  if ($('#vtu')) $('#vtu').onclick = async () => { const b = $('#vtu'); b.disabled = true; b.textContent = 'Sorgulanıyor…'; try { const x = await vtUrl(r.url, S.settings.vtKey); toast(`VirusTotal: ${x.malicious}/${x.total} motor zararlı dedi`, 5000); b.textContent = `VirusTotal: ${x.malicious}/${x.total}`; } catch (e) { toast(e.message, 4000); b.disabled = false; b.textContent = 'VirusTotal'; } };
  void rec;
}

async function startQr() {
  try {
    if (isNative) { const g = await K.requestCamera(); if (!g.granted) return toast('Kamera izni verilmedi'); }
    qrStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
  } catch (e) { return toast('Kamera açılamadı: ' + (e.message || e.name)); }
  const v = $('#qrv'); v.srcObject = qrStream; await v.play();
  $('#qrbox').hidden = false; $('#qrIntro').hidden = true;
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true });
  const det = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
  let last = 0;
  const loop = async (ts) => {
    if (!qrStream) return;
    if (ts - last > 180 && v.videoWidth) {
      last = ts;
      try {
        let txt = null;
        if (det) { const c = await det.detect(v); if (c[0]) txt = c[0].rawValue; }
        if (!txt) { const w = Math.min(720, v.videoWidth), h = Math.round(w * v.videoHeight / v.videoWidth); cv.width = w; cv.height = h; ctx.drawImage(v, 0, 0, w, h); const id = ctx.getImageData(0, 0, w, h); const q = window.jsQR(id.data, w, h, { inversionAttempts: 'dontInvert' }); if (q) txt = q.data; }
        if (txt) { if (navigator.vibrate) navigator.vibrate(60); stopQr(); $('#qrbox').hidden = true; $('#qrIntro').hidden = false; return onQr(txt); }
      } catch (e) { /* */ }
    }
    qrTimer = requestAnimationFrame(loop);
  };
  qrTimer = requestAnimationFrame(loop);
}
async function decodeImage(file) {
  const img = await createImageBitmap(file);
  const tries = [1, 0.6, 0.35];
  for (const s of tries) {
    const w = Math.max(200, Math.round(img.width * Math.min(1, 1400 / img.width) * s)), h = Math.round(w * img.height / img.width);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h);
    const q = window.jsQR(x.getImageData(0, 0, w, h).data, w, h); if (q) return q.data;
  }
  return null;
}
function onQr(txt) {
  const box = $('#qrRes');
  const head = `<div class="card" style="margin-top:12px"><div class="muted small">QR kodun içeriği</div><div class="mono" style="margin-top:4px;font-size:13px">${esc(txt.slice(0, 600))}</div></div>`;
  if (/^https?:\/\//i.test(txt) || /^www\./i.test(txt) || /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(txt)) { box.innerHTML = head + '<div id="qrUrl"></div>'; return doUrl(txt, '#qrUrl', true); }
  if (/^WIFI:/i.test(txt)) {
    const g = (k) => (txt.match(new RegExp('[;:]' + k + ':((?:\\\\.|[^;])*)', 'i')) || [])[1] || '';
    const t = g('T').toUpperCase() || 'nopass', ssid = g('S'), hidden = /true/i.test(g('H'));
    const bad = t === 'NOPASS' || t === '' || t === 'WEP';
    box.innerHTML = head + `<div class="card glass ${bad ? 'bg-warn' : 'bg-ok'}" style="margin-top:10px"><h3>📶 Wi-Fi ağı: ${esc(ssid)}</h3><p class="muted small">Şifreleme: <b>${t === 'NOPASS' ? 'Yok (açık ağ)' : esc(t)}</b>${hidden ? ' · gizli ağ' : ''}</p>${bad ? `<p class="small" style="color:#ffc65a">${t === 'WEP' ? 'WEP kolayca kırılabilen eski bir şifreleme.' : 'Şifresiz ağda trafiğin başkaları tarafından görülebilir.'} Bu ağda banka ve giriş işlemi yapma.</p>` : '<p class="small v-ok">Ağ şifreli. Yine de tanımadığın yerlerdeki QR ağlarına dikkat et; sahte erişim noktası olabilir.</p>'}</div>`;
    return;
  }
  if (/^(SMSTO|SMS|MATMSG|MAILTO|TEL):/i.test(txt)) {
    const kind = txt.split(':')[0].toUpperCase();
    box.innerHTML = head + `<div class="find" style="margin-top:10px"><div class="h"><b>${kind.startsWith('SMS') ? 'Hazır SMS gönderme' : kind === 'TEL' ? 'Telefon araması' : 'E-posta gönderme'}</b><span class="sev sev-${kind.startsWith('SMS') ? 'orta' : 'düşük'}">${kind.startsWith('SMS') ? 'orta' : 'düşük'}</span></div><p>${kind.startsWith('SMS') ? 'Bu QR kod, hazır yazılmış bir SMS’i bir numaraya göndertmek istiyor. Kısa numaralara (ör. 4-5 haneli) giden SMS’ler ücretli abonelik başlatabilir.' : kind === 'TEL' ? 'QR kod bir numarayı arattırmak istiyor. Numarayı tanımıyorsan arama; ücretli hat olabilir.' : 'QR kod hazır bir e-posta oluşturuyor.'}</p></div>`;
    return;
  }
  if (/^(BEGIN:VCARD|MECARD:)/i.test(txt)) { box.innerHTML = head + '<div class="find" style="margin-top:10px"><b>Kişi kartı (vCard)</b><p>QR kod rehbere eklenecek bir kişi bilgisi içeriyor. Bağlantı veya komut yok.</p></div>'; return; }
  if (/^(bitcoin|ethereum|tron|usdt):/i.test(txt) || /^(bc1|[13])[a-zA-HJ-NP-Z0-9]{25,39}$/.test(txt) || /^0x[a-fA-F0-9]{40}$/.test(txt)) { box.innerHTML = head + '<div class="find" style="margin-top:10px"><div class="h"><b>Kripto para adresi</b><span class="sev sev-orta">orta</span></div><p>Bu bir ödeme adresi. Sahte QR etiketleri, ödemeyi dolandırıcının cüzdanına yönlendirmek için sık kullanılır. Adresi alıcıdan başka bir kanaldan teyit et.</p></div>'; return; }
  box.innerHTML = head + '<div class="find" style="margin-top:10px"><b>Düz metin</b><p>QR kodda bağlantı veya komut yok; sadece metin var.</p></div>';
}

// ---------------------------------------------------------------- araçlar
const TOOLS = [
  { k: 'realtime', i: '⚡', t: 'Gerçek zamanlı koruma', d: 'Yeni uygulama ve indirmeleri anında tarar', a: true },
  { k: 'schedule', i: '🗓', t: 'Zamanlanmış tarama', d: 'Arka planda düzenli tarama', a: true },
  { k: 'auditor', i: '🔐', t: 'İzin denetçisi', d: 'Hangi uygulama kamera, mikrofon, konum, SMS kullanıyor', a: true },
  { k: 'privacy', i: '🕶', t: 'Gizlilik puanı', d: 'Telefonunun gizlilik durumu ve öneriler', a: true },
  { k: 'device', i: '🛡', t: 'Cihaz güvenliği', d: 'Ekran kilidi, USB hata ayıklama, root, yama yaşı', a: true },
  { k: 'wifi', i: '📶', t: 'Wi-Fi güvenliği', d: 'Şifreleme, DNS, sahte ağ ve proxy kontrolü', a: true },
  { k: 'cleaner', i: '🧹', t: 'Temizleyici', d: 'Gereksiz, kopya ve büyük dosyalar', a: true },
  { k: 'quarantine', i: '🗃', t: 'Karantina', d: 'Karantinaya alınan dosyalar', a: true },
  { k: 'events', i: '🗒', t: 'Olay günlüğü', d: 'Arka planda yakalananlar', a: true },
  { k: 'ency', i: '📚', t: 'Tehdit ansiklopedisi', d: 'Zararlı türleri ve ne yapmalı', a: false },
  { k: 'report', i: '📄', t: 'Rapor oluştur', d: 'Son taramayı PDF/HTML olarak kaydet', a: false },
  { k: 'link', i: '🔗', t: 'Bağlantı / QR kontrol', d: 'Oltalama bağlantılarını yakala', a: false }
];
function renderTools() {
  const st = S.status || {};
  return `<p class="eyebrow">Araçlar</p><h1>Güvenlik araçları</h1><p class="lead">${isNative ? 'Telefonunu her açıdan denetle.' : 'Bazı araçlar cihaz erişimi gerektirdiği için sadece Android uygulamasında çalışır.'}</p>
  <div class="tools" style="margin-top:14px">${TOOLS.map((t) => `<button class="tool ${t.a && !isNative ? 'off' : ''}" data-t="${t.k}"><span class="ic">${t.i}</span><b>${t.t}</b><span>${t.d}</span>${t.a && !isNative ? '<span class="tag">Android</span>' : t.k === 'realtime' ? `<span class="tag ${st.realtime ? 'on' : ''}">${st.realtime ? 'AÇIK' : 'KAPALI'}</span>` : t.k === 'schedule' && st.scheduleHours ? '<span class="tag on">AÇIK</span>' : t.k === 'quarantine' && st.quarantine ? `<span class="tag">${st.quarantine}</span>` : ''}</button>`).join('')}</div>`;
}
bind.tools = () => $$('[data-t]').forEach((b) => b.onclick = () => openTool(b.dataset.t));
async function openTool(k) {
  const t = TOOLS.find((x) => x.k === k);
  if (t && t.a && !isNative) return T.androidOnly(t.t);
  try {
    switch (k) {
      case 'realtime': return await T.showRealtime();
      case 'notif': { await K.requestNotifications(); S.status = await K.getStatus(); return render(); }
      case 'schedule': return await T.showSchedule();
      case 'auditor': return await T.showAuditor();
      case 'privacy': return await T.showPrivacy();
      case 'device': return await T.showDevice();
      case 'wifi': return await T.showWifi();
      case 'cleaner': return await T.showCleaner();
      case 'quarantine': return await T.showQuarantine();
      case 'events': return await T.showEvents();
      case 'ency': return T.showEncyclopedia();
      case 'link': scanSeg = 'link'; return go('scan');
      case 'report': { const h = loadHistory(); if (!h.length) return toast('Önce bir tarama yap'); return openRecord(h[0]); }
    }
  } catch (e) { toast('Hata: ' + (e.message || e)); }
}

// ---------------------------------------------------------------- geçmiş
const KIND = { file: ['📄', 'Dosya'], files: ['🗂', 'Dosyalar'], url: ['🔗', 'Bağlantı'], device: ['📱', 'Cihaz'], qr: ['🔳', 'QR'] };
function renderHistory() {
  const h = loadHistory();
  return `<p class="eyebrow">Geçmiş</p><div class="row between"><h1>Taramalar</h1>${h.length ? '<button class="chip" id="clrH">Temizle</button>' : ''}</div>
  ${h.length ? `<div class="list" style="margin-top:14px">${h.map((r, i) => itemHtml({ icon: KIND[r.kind]?.[0] || '📄', t: r.title, s: `${KIND[r.kind]?.[1] || ''} · ${ago(r.time)} · ${r.summary?.threats ? r.summary.threats + ' tehdit' : r.verdict?.label || ''}`, score: r.score, attrs: `data-h="${i}"` })).join('')}</div>` : '<div class="empty"><div class="e">🕘</div>Henüz tarama yok. Yaptığın taramalar ve raporları burada saklanır (sadece bu cihazda).</div>'}`;
}
bind.history = () => {
  const h = loadHistory();
  $$('[data-h]').forEach((b) => b.onclick = () => openRecord(h[+b.dataset.h]));
  if ($('#clrH')) $('#clrH').onclick = async () => { if (await confirmBox('Geçmişi temizle', 'Tüm tarama kayıtları bu cihazdan silinecek.', 'Temizle', true)) { saveHistory([]); render(); } };
};
function openRecord(r) {
  if ((r.kind === 'file') && r.files && r.files[0]) return showReport(normalizeRep(r.files[0]), { rec: r });
  const files = (r.files || []).map(normalizeRep);
  const b = openSheet(`${sheetHead(r.title, dt(r.time))}
  <div class="card glass"><div class="rhead">${ring(r.score)}<div class="grow"><div class="verdict v-${r.verdict?.key || 'ok'}">${r.verdict?.label || ''}</div><div class="muted small" style="margin-top:6px">${r.summary?.apps != null ? num(r.summary.apps) + ' uygulama · ' : ''}${r.summary?.files != null ? num(r.summary.files) + ' dosya · ' : ''}${r.summary?.threats || 0} tehdit${r.db ? '<br>' + esc(r.db) : ''}</div></div></div></div>
  ${r.kind === 'url' ? `<div class="mono" style="margin:12px 0">${esc(r.url.url)}</div>${r.url.findings.map(findHtml).join('') || '<div class="find"><b>Belirgin bir oltalama işareti yok</b></div>'}` : ''}
  ${(r.apps || []).length ? `<div class="sec"><h3>Uygulamalar</h3></div><div class="list">${r.apps.map((a) => itemHtml({ icon: '📱', t: a.label, s: (a.findings[0] && a.findings[0].title) || a.pkg, score: a.score })).join('')}</div>` : ''}
  ${files.length ? `<div class="sec"><h3>Dosyalar</h3></div><div class="list">${files.map((f, i) => itemHtml({ icon: f.score >= 40 ? '⚠️' : '📄', t: f.name, s: (f.findings[0] && f.findings[0].title) || f.type?.label || '', score: f.score, attrs: `data-f="${i}"` })).join('')}</div>` : ''}
  <div class="grid2" style="margin-top:14px"><button class="btn btn-g" id="eh">${ICON.dl} HTML</button><button class="btn btn-g" id="ep">${ICON.file} PDF</button></div>
  <button class="btn btn-d btn-block" id="del" style="margin-top:10px">${ICON.trash} Kaydı sil</button>`);
  $$('[data-f]', b).forEach((x) => x.onclick = () => showReport(files[+x.dataset.f], { rec: r, back: () => openRecord(r) }));
  $('#eh', b).onclick = () => exportRec(r, 'html'); $('#ep', b).onclick = () => exportRec(r, 'pdf');
  $('#del', b).onclick = () => { removeHistory(r.id); closeSheet(); render(); };
}
function normalizeRep(c) {
  return Object.assign({ motors: [], findings: [], children: [], meta: {} }, c, { type: typeof c.type === 'string' ? { label: c.type } : c.type || { label: '' }, children: (c.children || []).map((x) => Object.assign({ motors: [], findings: [], children: [], type: { label: '' }, meta: {} }, x)) });
}

// ---------------------------------------------------------------- ayarlar
function renderSettings() {
  const i = dbInfo(), c = dbCounts();
  return `<p class="eyebrow">Ayarlar</p><h1>Ayarlar</h1>
  <div class="sec"><h3>İmza veritabanı</h3></div>
  <div class="card glass"><dl class="kv"><dt>Sürüm</dt><dd>${i ? i.version : '-'}</dd><dt>Tarih</dt><dd>${i ? esc(i.date) : '-'}</dd><dt>Zararlı dosya</dt><dd>${num(c.sha256)} SHA-256 · ${num((c.md5 || 0) + (c.sha1 || 0))} MD5/SHA-1</dd><dt>Zararlı alan adı</dt><dd>${num(c.domains)}</dd></dl>
  <p class="tiny dim" style="margin:10px 0">Kaynaklar: ${i ? i.sources.map((s) => esc(s.name)).join(' · ') : ''}. Veritabanı ${isNative ? 'telefonda' : 'tarayıcıda'} saklanır; tarama sırasında internet gerekmez.</p>
  <button class="btn btn-p btn-block" id="upd">Güncellemeleri denetle</button></div>
  <div class="sec"><h3>VirusTotal (isteğe bağlı)</h3></div>
  <div class="card"><p class="muted small" style="margin-top:0">Kendi ücretsiz VirusTotal API anahtarını girersen, dosyanın <b>sadece SHA-256 özeti</b> VirusTotal’da sorgulanır ve 70’ten fazla antivirüsün sonucu rapora eklenir. Dosyanın kendisi, sen “Dosyayı VirusTotal’a gönder” demedikçe asla gönderilmez. Anahtar sadece bu cihazda saklanır.</p>
  <input class="field" id="vtk" type="password" placeholder="VirusTotal API anahtarı" value="${esc(S.settings.vtKey)}" autocomplete="off" spellcheck="false">
  <div class="grid2" style="margin-top:10px"><button class="btn btn-g" id="vts">Kaydet</button><button class="btn btn-g" id="vtt">Anahtarı dene</button></div>
  <p class="tiny dim" style="margin:8px 0 0">Anahtar almak için virustotal.com’a ücretsiz üye ol › profil › API key. Ücretsiz anahtar dakikada 4 sorguyla sınırlıdır.${!isNative ? ' Not: Tarayıcılar VirusTotal’a doğrudan bağlanmaya izin vermediği için web sürümünde sorgu düğmesi VirusTotal sayfasını açar.' : ''}</p></div>
  ${isNative ? `<div class="sec"><h3>İzinler</h3></div><div class="card">
    <div class="opt"><div><b>Tüm dosyalara erişim</b><span>Depolama taraması ve temizleyici için</span></div><button class="btn btn-g btn-sm" data-perm="files">${S.status?.allFiles ? 'Verildi ✓' : 'İzin ver'}</button></div>
    <div class="opt"><div><b>Bildirimler</b><span>Tehdit uyarıları için</span></div><button class="btn btn-g btn-sm" data-perm="notif">${S.status?.notifications ? 'Verildi ✓' : 'İzin ver'}</button></div>
    <div class="opt"><div><b>Konum</b><span>Sadece Wi-Fi ağ adını görmek için (Android kuralı)</span></div><button class="btn btn-g btn-sm" data-perm="loc">${S.status?.location ? 'Verildi ✓' : 'İzin ver'}</button></div>
    <div class="opt"><div><b>Kamera</b><span>QR kod taraması için</span></div><button class="btn btn-g btn-sm" data-perm="cam">${S.status?.camera ? 'Verildi ✓' : 'İzin ver'}</button></div>
    <div class="opt"><div><b>Pil optimizasyonu muafiyeti</b><span>Gerçek zamanlı koruma kesintisiz çalışsın</span></div><button class="btn btn-g btn-sm" data-perm="bat">${S.status?.battery ? 'Verildi ✓' : 'İzin ver'}</button></div>
    <div class="opt"><div><b>Uygulama özet önbelleği</b><span>Yeniden taramaları hızlandırır; sıfırlarsan bir sonraki tarama tüm APK’ları yeniden özetler</span></div><button class="btn btn-g btn-sm" data-perm="cache">Sıfırla</button></div></div>` : ''}
  <div class="sec"><h3>Gizlilik</h3></div>
  <div class="card"><p class="muted small" style="margin:0">AlperKalkan reklam, takip veya analitik içermez; hesap istemez. Dosyaların, uygulama listen ve tarama sonuçların hiçbir sunucuya gönderilmez. İnternet sadece imza veritabanını güncellemek ve senin açtığın isteğe bağlı VirusTotal sorguları için kullanılır.</p></div>
  <div class="sec"><h3>Hakkında</h3></div>
  <div class="card"><div class="row"><img src="icons/icon-192.png" width="52" height="52" style="border-radius:14px" alt=""><div class="grow"><b style="font-family:var(--f-d)">AlperKalkan ${CFG.version}</b><div class="muted small">Türkçe antivirüs · ${isNative ? 'Android' : 'Web (PWA)'}</div><div class="muted small">Geliştiren: Yusuf Alper</div></div></div>
  <p class="muted small">AlperKalkan; imza veritabanı, APK/manifest analizi, PE, Office makro, PDF, betik, arşiv ve entropi motorlarıyla dosyaları ${isNative ? 've telefonunu ' : ''}cihaz üzerinde tarar. Hiçbir antivirüs her tehdidi yakalayamaz; şüphelendiğin durumda VirusTotal ile ikinci görüş al.</p>
  <div class="grid2"><a class="btn btn-g btn-sm" style="text-decoration:none" href="${CFG.site}" target="_blank" rel="noopener">${ICON.ext} Web sitesi</a><button class="btn btn-g btn-sm" id="ency">📚 Ansiklopedi</button></div></div>
  <button class="btn btn-d btn-block" id="reset" style="margin-top:16px">Tüm uygulama verilerini sıfırla</button>
  <p class="foot">© 2026 Yusuf Alper · yusufalper.com.tr</p>`;
}
bind.settings = () => {
  $('#upd').onclick = async () => { const b = $('#upd'); b.disabled = true; b.textContent = 'Denetleniyor…'; try { await updateDb(false); render(); } catch (e) { toast('Güncelleme alınamadı: ' + e.message); b.disabled = false; b.textContent = 'Güncellemeleri denetle'; } };
  $('#vts').onclick = () => { S.settings.vtKey = $('#vtk').value.trim(); if (!S.settings.vtKey) S.settings.vtAuto = false; saveSettings(); toast(S.settings.vtKey ? 'Anahtar kaydedildi' : 'Anahtar silindi'); };
  $('#vtt').onclick = async () => { const k = $('#vtk').value.trim(); if (!k) return toast('Önce anahtarı yaz'); try { const { vtFile } = await import('./vt.js'); const r = await vtFile('275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f', k); toast(r.found ? `Anahtar çalışıyor ✓ (EICAR: ${r.malicious}/${r.total})` : 'Anahtar çalışıyor ✓'); } catch (e) { toast(e.message, 4500); } };
  $$('[data-perm]').forEach((b) => b.onclick = async () => { const p = b.dataset.perm; if (p === 'files') await grantAllFiles(); if (p === 'notif') await K.requestNotifications(); if (p === 'loc') await K.requestLocation(); if (p === 'cam') await K.requestCamera(); if (p === 'bat') { await K.requestBattery(); await waitResume(); } if (p === 'cache') { await K.clearHashCache(); toast('Önbellek sıfırlandı'); } S.status = await K.getStatus(); render(); });
  $('#ency').onclick = () => T.showEncyclopedia();
  $('#reset').onclick = async () => { if (await confirmBox('Verileri sıfırla', 'Geçmiş, ayarlar, yoksayılanlar ve VirusTotal anahtarı silinecek. Karantinadaki dosyalar etkilenmez.', 'Sıfırla', true)) { ['ak_history', 'ak_settings', 'ak_ignore', 'ak_lastScan', 'ak_dev', 'ak_sys', 'ak_media', 'ak_dbcheck'].forEach((k) => localStorage.removeItem(k)); location.reload(); } };
};

boot();
