// Araçlar: gerçek zamanlı koruma, zamanlanmış tarama, izin denetçisi, gizlilik puanı, Wi-Fi, cihaz güvenliği, temizleyici, karantina, olaylar, ansiklopedi.
import { $, $$, S, esc, toast, ICON, ring, openSheet, closeSheet, sheetHead, confirmBox, num, ago, vkey, vlabel, saveSettings } from './ui.js';
import { K, isNative, on } from './native.js';
import { fmt } from './engines.js';
import { CATEGORIES, famInfo } from './encyclopedia.js';
import { rules, permInfo } from './rules.js';
import { scanner, showApp, loadIcons, icon, appScore, appFindings, itemHtml, showReport } from './scanui.js';
import { analyzeFile } from './engines.js';
import { readNativeFile } from './native.js';

export function androidOnly(name) {
  openSheet(`${sheetHead(name)}<div class="center" style="padding:6px 0 4px"><div style="font-size:44px">📱</div></div><p class="muted">Bu özellik telefonun kendisine erişmeyi gerektiriyor; bu yüzden sadece <b>Android uygulamasında</b> çalışıyor.</p><p class="muted">iPhone ve tarayıcılar, güvenlik gereği hiçbir uygulamanın cihazdaki diğer uygulamaları, dosyaları veya sistem ayarlarını taramasına izin vermez. Web sürümü sana verdiğin dosyaları, bağlantıları ve QR kodları tarar.</p><a class="btn btn-p btn-block" href="https://yusufalper.com.tr/alperkalkan/" target="_blank" rel="noopener" style="margin-top:12px;text-decoration:none">Android uygulamasını indir</a>`);
}

// ---------------- Gerçek zamanlı koruma ----------------
export async function showRealtime() {
  const st = await K.getStatus();
  const b = openSheet(`${sheetHead('Gerçek zamanlı koruma')}
  <div class="card glass ${st.realtime ? 'bg-ok' : ''}"><div class="opt"><div><b>${st.realtime ? 'Koruma açık' : 'Koruma kapalı'}</b><span>Yeni yüklenen veya güncellenen her uygulama ve İndirilenler / WhatsApp / Telegram / Bluetooth klasörlerine düşen her dosya anında taranır.</span></div><button class="sw ${st.realtime ? 'on' : ''}" id="rt"></button></div>
  <div class="opt"><div><b>Temiz sonuçları da bildir</b><span>Kapalıysa sadece tehdit bulunduğunda bildirim gelir.</span></div><button class="sw ${st.notifyClean ? 'on' : ''}" id="nc"></button></div></div>
  <div class="list" style="margin-top:10px">
    <div class="tip ${st.notifications ? 'ok' : ''}"><span class="dot">${st.notifications ? '✓' : '🔔'}</span><div><b>Bildirim izni</b><span>${st.notifications ? 'Verildi.' : 'Tehdit uyarılarını gösterebilmem için gerekli.'}</span></div></div>
    <div class="tip ${st.allFiles ? 'ok' : ''}"><span class="dot">${st.allFiles ? '✓' : '📁'}</span><div><b>Dosya erişimi</b><span>${st.allFiles ? 'Verildi; indirme klasörleri izleniyor.' : 'İndirilen dosyaları izleyebilmem için gerekli. Olmadan sadece uygulama yüklemeleri taranır.'}</span></div></div>
  </div>
  <p class="muted small" style="margin-top:12px">Android, arka planda çalışan korumaların kalıcı bir bildirim göstermesini zorunlu tutar. Pil tasarrufu modları korumayı durdurabilir; gerekirse AlperKalkan için pil optimizasyonunu kapat.</p>
  <div class="grid2"><button class="btn btn-g btn-sm" id="bat">Pil ayarları</button><button class="btn btn-g btn-sm" id="ev">Olay günlüğü</button></div>`);
  $('#rt', b).onclick = async () => {
    const en = !st.realtime;
    if (en) { const n = await K.requestNotifications(); if (!n.granted) toast('Bildirim izni olmadan uyarı gösteremem'); if (!st.allFiles) { const ok = await confirmBox('Dosya erişimi', 'İndirilen dosyaları da anında taramam için “Tüm dosyalara erişim” iznini açmak ister misin?', 'İzni aç'); if (ok) await K.requestAllFiles(); } }
    try { await K.setRealtime({ enabled: en, notifyClean: st.notifyClean }); toast(en ? 'Gerçek zamanlı koruma açıldı' : 'Koruma kapatıldı'); } catch (e) { toast('Başlatılamadı: ' + e.message); }
    showRealtime(); window.dispatchEvent(new Event('ak-status'));
  };
  $('#nc', b).onclick = async () => { await K.setRealtime({ enabled: st.realtime, notifyClean: !st.notifyClean }); showRealtime(); };
  $('#bat', b).onclick = () => K.openSettings({ target: 'battery' });
  $('#ev', b).onclick = () => showEvents(showRealtime);
}

// ---------------- Olay günlüğü ----------------
export async function showEvents(back) {
  const { events } = await K.getEvents();
  const kind = (e) => e.kind === 'app' ? (e.replaced ? 'Güncellenen uygulama' : 'Yeni uygulama') : e.kind === 'file' ? 'İndirilen dosya' : 'Zamanlanmış tarama';
  const b = openSheet(`${sheetHead('Olay günlüğü', 'Gerçek zamanlı koruma ve zamanlanmış taramalar')}
  ${events.length ? `<div class="list">${events.slice(0, 150).map((e, i) => e.kind === 'scheduled'
    ? itemHtml({ icon: (e.threats || []).length ? '⚠️' : '🗓', t: `${kind(e)}: ${(e.threats || []).length} tehdit`, s: `${ago(e.time)} · ${e.apps} uygulama · ${num(e.files)} dosya`, score: (e.threats || []).length ? 80 : 0, attrs: `data-e="${i}"` })
    : itemHtml({ icon: e.kind === 'app' ? '📱' : '📄', t: e.label || e.name || e.pkg, s: `${kind(e)} · ${ago(e.time)}${e.findings && e.findings.length ? ' · ' + e.findings[0].title : ''}`, score: e.score, attrs: `data-e="${i}"` })).join('')}</div><button class="btn btn-g btn-block" id="clr" style="margin-top:12px">Günlüğü temizle</button>` : '<div class="empty"><div class="e">🗒</div>Henüz olay yok. Gerçek zamanlı korumayı veya zamanlanmış taramayı açtığında burada görünür.</div>'}
  ${back ? '<button class="btn btn-g btn-block" id="bk" style="margin-top:10px">← Geri</button>' : ''}`);
  $$('[data-e]', b).forEach((x) => x.onclick = async () => {
    const e = events[+x.dataset.e];
    if (e.kind === 'app') { try { const a = await K.describeApp({ pkg: e.pkg, hash: true }); showApp(a, { back: () => showEvents(back) }); } catch (er) { toast('Uygulama artık yüklü değil'); } }
    else if (e.kind === 'file') openFilePath(e.path, () => showEvents(back));
    else if (e.kind === 'scheduled') openSheet(`${sheetHead('Zamanlanmış tarama', ago(e.time))}${(e.threats || []).length ? `<div class="list">${e.threats.map((t) => itemHtml({ icon: t.kind === 'app' ? '📱' : '📄', t: t.label || t.name, s: (t.findings && t.findings[0] && t.findings[0].title) || t.path || '', score: t.score })).join('')}</div>` : '<div class="empty"><div class="e">✅</div>Tehdit bulunmadı.</div>'}<button class="btn btn-g btn-block" id="bk2" style="margin-top:12px">← Geri</button>`).querySelector('#bk2').onclick = () => showEvents(back);
  });
  if ($('#clr', b)) $('#clr', b).onclick = async () => { await K.clearEvents(); showEvents(back); };
  if ($('#bk', b)) $('#bk', b).onclick = back;
}

export async function openFilePath(path, back) {
  const info = await K.fileInfo({ path });
  if (!info.exists) { toast('Dosya artık yok (silinmiş veya taşınmış)'); return; }
  toast('Dosya analiz ediliyor…');
  try { const bytes = await readNativeFile(path); const rep = await analyzeFile({ name: info.name, path, bytes, size: info.size }); showReport(rep, { path, back }); }
  catch (e) { toast('Dosya okunamadı: ' + e.message); }
}

// ---------------- Zamanlanmış tarama ----------------
export async function showSchedule() {
  const st = await K.getStatus();
  const opts = [[0, 'Kapalı'], [24, 'Her gün'], [72, '3 günde bir'], [168, 'Haftada bir']];
  const b = openSheet(`${sheetHead('Zamanlanmış tarama')}<p class="muted small" style="margin-top:0">Android, taramayı şarj yeterliyken uygun bir anda arka planda çalıştırır (JobScheduler). Uygulamalar ve İndirilenler/mesaj klasörleri taranır; sonuç bildirimle gelir.</p>
  <div class="list">${opts.map(([h, l]) => `<button class="item" data-h="${h}"><span class="cbx ${st.scheduleHours === h ? 'on' : ''}"></span><span class="grow"><div class="t">${l}</div></span></button>`).join('')}</div>
  <div class="card" style="margin-top:12px"><dl class="kv"><dt>Durum</dt><dd>${st.scheduled ? 'Planlı' : 'Planlı değil'}</dd><dt>Son arka plan taraması</dt><dd>${ago(st.lastBgScan)}</dd></dl></div>
  <button class="btn btn-p btn-block" id="now" style="margin-top:12px">${ICON.radar} Şimdi çalıştır</button>`);
  $$('[data-h]', b).forEach((x) => x.onclick = async () => { const h = +x.dataset.h; if (h) await K.requestNotifications(); await K.setSchedule({ hours: h }); toast(h ? 'Zamanlanmış tarama ayarlandı' : 'Zamanlanmış tarama kapatıldı'); showSchedule(); });
  $('#now', b).onclick = async () => {
    const sc = scanner({ title: 'Arka plan taraması', sub: 'Zamanlanmış taramanın aynısı şimdi çalışıyor.', stages: ['Uygulamalar ve klasörler'] });
    sc.stage(0, 'run'); sc.onCancel(() => K.cancel());
    try { const r = await K.runBackgroundScan(); sc.close(); openSheet(`${sheetHead('Arka plan taraması bitti')}<p class="muted">${r.apps} uygulama ve ${num(r.files)} dosya tarandı. ${r.threats.length ? r.threats.length + ' tehdit bulundu.' : 'Tehdit bulunmadı.'}</p>${r.threats.length ? `<div class="list">${r.threats.map((t) => itemHtml({ icon: t.kind === 'app' ? '📱' : '📄', t: t.label || t.name, s: (t.findings && t.findings[0] && t.findings[0].title) || '', score: t.score })).join('')}</div>` : ''}<button class="btn btn-g btn-block" style="margin-top:12px" data-close>Tamam</button>`); }
    catch (e) { sc.close(); toast(e.message); }
  };
}

// ---------------- İzin denetçisi + gizlilik ----------------
let appsCache = null;
async function getApps(sys) {
  if (appsCache && appsCache.sys === sys && Date.now() - appsCache.t < 120000) return appsCache.apps;
  toast('Uygulamalar okunuyor…', 1500);
  const r = await K.listApps({ includeSystem: sys, hash: false });
  appsCache = { sys, apps: r.apps, t: Date.now() };
  return r.apps;
}
const CAT_ICON = { camera: '📷', mic: '🎙', location: '📍', bglocation: '🛰', sms: '✉️', calls: '📞', contacts: '👥', storage: '🗂', phone: '📱', calendar: '📅', body: '❤️', accounts: '🔑', overlay: '🪟', install: '📦', usage: '📊', accessibility: '♿', admin: '🛡', notif: '🔔', nearby: '📡', media: '🖼' };
export function appCats(a) {
  const g = new Set();
  for (const p of a.granted || []) { const i = permInfo(p); if (i) g.add(i.cat); }
  for (const p of a.permissions || []) { const i = permInfo(p); if (i && ['overlay', 'install', 'usage'].includes(i.cat)) g.add(i.cat); }
  if (a.accessibilityEnabled) g.add('accessibility'); else g.delete('accessibility');
  if (a.adminActive) g.add('admin'); else g.delete('admin');
  if (a.notifListenerEnabled) g.add('notif'); else g.delete('notif');
  if (!a.canInstallUnknown) g.delete('install');
  return g;
}
export async function showAuditor(given, back) {
  let sys = false, filter = null, sort = 'risk';
  let apps = given || await getApps(sys);
  await loadIcons(apps.map((a) => a.pkg));
  const R = rules();
  const render = async () => {
    const counts = {};
    for (const a of apps) for (const c of appCats(a)) counts[c] = (counts[c] || 0) + 1;
    let list = apps.filter((a) => !filter || appCats(a).has(filter));
    const cmp = { risk: (a, b) => appScore(b) - appScore(a), name: (a, b) => a.label.localeCompare(b.label, 'tr'), perms: (a, b) => appCats(b).size - appCats(a).size, date: (a, b) => (b.firstInstall || 0) - (a.firstInstall || 0) }[sort];
    list.sort(cmp);
    const b = openSheet(`${sheetHead('İzin denetçisi', `${apps.length} uygulama · hangi uygulama neye erişiyor?`)}
    <div class="row wrap" style="gap:6px">${Object.keys(R.categories).filter((c) => counts[c]).sort((a, b) => counts[b] - counts[a]).map((c) => `<button class="chip ${filter === c ? 'on' : ''}" data-f="${c}">${CAT_ICON[c] || ''} ${esc(R.categories[c])} <b>${counts[c]}</b></button>`).join('')}</div>
    <div class="row between" style="margin:12px 0 8px"><select class="field" id="srt" style="width:auto;padding:8px 10px;font-size:13px"><option value="risk">Riske göre</option><option value="perms">İzin sayısına göre</option><option value="name">Ada göre</option><option value="date">Yükleme tarihine göre</option></select>${given ? '' : `<button class="chip ${sys ? 'on' : ''}" id="sys">Sistem uygulamaları</button>`}</div>
    ${filter ? `<p class="muted small">${esc(R.categories[filter])}: ${list.length} uygulamada bu erişim açık. ${esc((Object.values(R.perms).find((p) => p.cat === filter) || {}).tr || '')}</p>` : ''}
    <div class="list">${list.slice(0, 400).map((a, i) => { const cs = [...appCats(a)]; return itemHtml({ img: icon(a.pkg), icon: '📱', t: a.label, s: cs.length ? cs.map((c) => CAT_ICON[c] || '').join(' ') + ` · ${cs.length} hassas erişim` : 'Hassas erişim yok', score: appScore(a), attrs: `data-p="${esc(a.pkg)}"` }); }).join('')}</div>
    ${back ? '<button class="btn btn-g btn-block" id="bk" style="margin-top:12px">← Geri</button>' : ''}`);
    $('#srt', b).value = sort; $('#srt', b).onchange = (e) => { sort = e.target.value; render(); };
    $$('[data-f]', b).forEach((x) => x.onclick = () => { filter = filter === x.dataset.f ? null : x.dataset.f; render(); });
    if ($('#sys', b)) $('#sys', b).onclick = async () => { sys = !sys; apps = await getApps(sys); await loadIcons(apps.map((a) => a.pkg)); render(); };
    $$('[data-p]', b).forEach((x) => x.onclick = () => showApp(apps.find((a) => a.pkg === x.dataset.p), { back: render }));
    if ($('#bk', b)) $('#bk', b).onclick = back;
  };
  render();
}

export function privacyScore(apps, dev) {
  const W = rules().privacyWeights; let pen = 0; const per = [];
  for (const a of apps) { if (a.system && !a.updatedSystem) continue; let p = 0; for (const c of appCats(a)) p += W[c] || 0; if (a.sideloaded) p *= 1.5; pen += p; if (p) per.push({ a, p }); }
  const nUser = apps.filter((a) => !a.system || a.updatedSystem).length || 1;
  let score = 100 - Math.min(70, pen / Math.max(8, nUser) * 4.5);
  const devPen = dev ? dev.bad * 6 + dev.warn * 2 : 0;
  score = Math.max(0, Math.round(score - Math.min(30, devPen)));
  per.sort((x, y) => y.p - x.p);
  return { score, top: per.slice(0, 8), pen, devPen };
}
export async function showPrivacy() {
  const [apps, dev] = await Promise.all([getApps(false), K.deviceSecurity()]);
  await loadIcons(apps.map((a) => a.pkg));
  const p = privacyScore(apps, dev);
  const counts = {}; for (const a of apps) for (const c of appCats(a)) counts[c] = (counts[c] || 0) + 1;
  const R = rules();
  const b = openSheet(`${sheetHead('Gizlilik puanı', 'Uygulamalara verdiğin izinler ve cihaz ayarlarından hesaplanır')}
  <div class="card glass"><div class="rhead">${ring(p.score, 110, 10, p.score >= 75 ? 'var(--mint)' : p.score >= 50 ? 'var(--amber)' : 'var(--red)', 'gizlilik')}<div class="grow"><div class="verdict ${p.score >= 75 ? 'v-ok' : p.score >= 50 ? 'v-warn' : 'v-danger'}">${p.score >= 75 ? 'İyi durumda' : p.score >= 50 ? 'Geliştirilebilir' : 'Zayıf'}</div><div class="muted small" style="margin-top:6px">${apps.length} kullanıcı uygulaması · cihaz kontrolünde ${dev.bad} kritik, ${dev.warn} uyarı</div></div></div></div>
  <div class="sec"><h3>Erişim özeti</h3></div>
  <div class="grid3">${['camera', 'mic', 'location', 'bglocation', 'sms', 'contacts', 'calls', 'accessibility', 'notif'].map((c) => `<div class="stat center"><small>${CAT_ICON[c]} ${esc(R.categories[c])}</small><b>${counts[c] || 0}</b></div>`).join('')}</div>
  <div class="sec"><h3>En çok erişen uygulamalar</h3></div>
  <div class="list">${p.top.map(({ a }) => itemHtml({ img: icon(a.pkg), icon: '📱', t: a.label, s: [...appCats(a)].map((c) => R.categories[c]).join(', '), score: appScore(a), attrs: `data-p="${esc(a.pkg)}"` })).join('') || '<div class="empty">Hassas izin kullanan uygulama yok.</div>'}</div>
  <div class="sec"><h3>Öneriler</h3></div>
  <div class="list">${[counts.bglocation ? `<div class="tip"><span class="dot">🛰</span><div><b>${counts.bglocation} uygulama arka planda konumunu görebiliyor</b><span>Ayarlar › Konum › Uygulama izinleri’nden “Sadece kullanırken”e çevir.</span></div></div>` : '', counts.accessibility ? `<div class="tip bad"><span class="dot">♿</span><div><b>${counts.accessibility} erişilebilirlik hizmeti açık</b><span>Bunlar ekranındaki her şeyi okuyabilir. Tanımadıklarını kapat.</span></div></div>` : '', counts.sms ? `<div class="tip"><span class="dot">✉️</span><div><b>${counts.sms} uygulama SMS okuyabiliyor</b><span>Mesajlaşma uygulaması dışındakilerden SMS iznini al.</span></div></div>` : '', counts.mic ? `<div class="tip"><span class="dot">🎙</span><div><b>${counts.mic} uygulamanın mikrofon izni var</b><span>Android 12+ üst çubuktaki yeşil nokta mikrofon/kamera kullanımını gösterir.</span></div></div>` : '', '<div class="tip ok"><span class="dot">💡</span><div><b>Kullanmadığın uygulamaları kaldır</b><span>Android, uzun süre açılmayan uygulamaların izinlerini otomatik sıfırlayabilir: Ayarlar › Uygulamalar › Kullanılmayan uygulamalar.</span></div></div>'].join('')}</div>
  <button class="btn btn-g btn-block" id="aud" style="margin-top:12px">İzin denetçisini aç</button>`);
  $$('[data-p]', b).forEach((x) => x.onclick = () => showApp(apps.find((a) => a.pkg === x.dataset.p), { back: showPrivacy }));
  $('#aud', b).onclick = () => showAuditor(null, showPrivacy);
}

// ---------------- Cihaz güvenliği ----------------
const STI = { ok: ['✓', 'ok'], warn: ['!', ''], bad: ['✕', 'bad'], info: ['i', 'ok'], unknown: ['?', ''] };
export async function showDevice() {
  const r = await K.deviceSecurity();
  localStorage.setItem('ak_dev', JSON.stringify({ t: Date.now(), bad: r.bad, warn: r.warn, score: r.score }));
  const order = { bad: 0, warn: 1, unknown: 2, info: 3, ok: 4 };
  const items = r.items.sort((a, b) => order[a.status] - order[b.status]);
  const b = openSheet(`${sheetHead('Cihaz güvenliği', esc(r.device) + ' · Android ' + esc(r.android))}
  <div class="card glass"><div class="rhead">${ring(r.score, 104, 9, r.score >= 80 ? 'var(--mint)' : r.score >= 55 ? 'var(--amber)' : 'var(--red)', 'güvenlik')}<div class="grow"><div class="verdict ${r.bad ? 'v-danger' : r.warn ? 'v-warn' : 'v-ok'}">${r.bad ? r.bad + ' kritik sorun' : r.warn ? r.warn + ' uyarı' : 'Her şey yolunda'}</div><div class="muted small" style="margin-top:6px">${r.ok} kontrol geçti · ${r.items.length} kontrol yapıldı</div></div></div></div>
  <div class="list" style="margin-top:12px">${items.map((it, i) => `<div class="tip ${STI[it.status][1]}" style="flex-direction:column;gap:8px"><div class="row" style="width:100%;align-items:flex-start"><span class="dot">${STI[it.status][0]}</span><div class="grow"><b>${esc(it.title)}</b><span>${esc(it.detail)}</span>${it.fix && it.status !== 'ok' ? `<span style="display:block;margin-top:4px;color:#bcd9ff">${esc(it.fix)}</span>` : ''}</div></div>${it.action && it.status !== 'ok' ? `<button class="btn btn-g btn-sm" data-act="${it.action}" style="align-self:flex-end">Ayarı aç</button>` : ''}</div>`).join('')}</div>
  <p class="foot">Root tespiti ve önyükleme durumu cihazın verdiği bilgilere dayanır; gizlenmiş root her zaman yakalanamaz.</p>`);
  $$('[data-act]', b).forEach((x) => x.onclick = async () => { if (x.dataset.act === 'location') { await K.requestLocation(); return showWifi(); } K.openSettings({ target: x.dataset.act }); });
}

// ---------------- Wi-Fi ----------------
export async function showWifi() {
  let r = await K.wifiInfo();
  const b = openSheet(`${sheetHead('Wi-Fi güvenliği')}
  ${!r.enabled || !r.connected ? `<div class="empty"><div class="e">📶</div>${!r.enabled ? 'Wi-Fi kapalı.' : 'Bir Wi-Fi ağına bağlı değilsin.'}</div><button class="btn btn-g btn-block" data-act="wifi">Wi-Fi ayarlarını aç</button>` : `
  <div class="card glass"><div class="row between"><div class="grow"><div class="eyebrow">Bağlı ağ</div><h2 style="word-break:break-all">${esc(r.ssid || 'Gizli ağ adı')}</h2><div class="muted small" style="margin-top:4px">${esc(r.security || 'Güvenlik türü bilinmiyor')} · ${r.frequency ? (r.frequency > 4900 ? '5 GHz' : '2.4 GHz') : ''} · ${r.rssi} dBm · ${r.linkSpeed} Mbps</div></div><div style="font-size:36px">${r.security === 'OPEN' || r.security === 'WEP' ? '🔓' : '🔒'}</div></div>
  <dl class="kv" style="margin-top:12px"><dt>IP adresi</dt><dd>${esc(r.ip)}</dd><dt>Ağ geçidi</dt><dd>${esc(r.gateway || '-')}</dd><dt>DNS</dt><dd>${esc((r.dns || []).join(', ') || '-')}</dd>${r.privateDns != null ? `<dt>Özel DNS</dt><dd>${r.privateDns ? 'Etkin' + (r.privateDnsName ? ' (' + esc(r.privateDnsName) + ')' : '') : 'Kapalı'}</dd>` : ''}<dt>İnternet doğrulandı</dt><dd>${r.validated ? 'Evet' : 'Hayır'}</dd>${r.bssid && r.bssid !== '02:00:00:00:00:00' ? `<dt>BSSID</dt><dd class="mono">${esc(r.bssid)}</dd>` : ''}</dl></div>
  ${r.needsLocation ? `<div class="notice" style="margin-top:10px">Android, ağ adını ve şifreleme türünü göstermek için konum izni istiyor. Konumun hiçbir yere gönderilmez.<br><button class="btn btn-p btn-sm" id="loc" style="margin-top:8px">Konum izni ver</button></div>` : ''}
  <div class="list" style="margin-top:12px">${r.items.map((it) => `<div class="tip ${STI[it.status][1]}"><span class="dot">${STI[it.status][0]}</span><div class="grow"><b>${esc(it.title)}</b><span>${esc(it.detail)}</span>${it.fix && it.status !== 'ok' ? `<span style="display:block;margin-top:4px;color:#bcd9ff">${esc(it.fix)}</span>` : ''}</div></div>`).join('')}</div>
  ${(r.nearby || []).length ? `<details class="more" style="margin-top:8px"><summary>Çevredeki ağlar (${r.nearby.length})</summary><div class="list">${r.nearby.sort((a, b) => b.level - a.level).map((n) => itemHtml({ icon: n.sec === 'OPEN' || n.sec === 'WEP' ? '🔓' : '🔒', t: n.ssid || '(gizli ağ)', s: `${n.sec} · ${n.level} dBm`, score: n.sec === 'OPEN' ? 45 : n.sec === 'WEP' ? 70 : null })).join('')}</div></details>` : ''}
  <button class="btn btn-g btn-block" data-act="wifi" style="margin-top:10px">Wi-Fi ayarlarını aç</button>`}`);
  $$('[data-act]', b).forEach((x) => x.onclick = () => K.openSettings({ target: x.dataset.act }));
  if ($('#loc', b)) $('#loc', b).onclick = async () => { const g = await K.requestLocation(); if (g.granted) showWifi(); else toast('Konum izni verilmedi'); };
}

// ---------------- Temizleyici ----------------
export async function showCleaner() {
  const st = await K.getStatus();
  if (!st.allFiles) { const g = await K.requestAllFiles(); if (!g.granted) return toast('Temizleyici için dosya erişimi gerekiyor'); }
  const sc = scanner({ title: 'Gereksiz dosyalar aranıyor', sub: 'Geçici dosyalar, kopyalar, kurulu APK’lar ve büyük dosyalar.', stages: ['Depolama taranıyor', 'Kopyalar karşılaştırılıyor'] });
  sc.stage(0, 'run'); sc.set({ l1: 'Grup', l2: 'Dosya' }); sc.onCancel(() => K.cancel());
  const l = on('cleanerProgress', (e) => { sc.set({ c2: e.files, cur: e.current, c1: e.groups }); if (e.current === 'Kopyalar karşılaştırılıyor') { sc.stage(0, 'done'); sc.stage(1, 'run'); } sc.blip(); });
  let r; try { r = await K.cleanerScan(); } catch (e) { l.remove(); sc.close(); return toast(e.message); }
  l.remove(); sc.close();
  const sel = new Set();
  [...r.junk, ...r.apks, ...r.empty].forEach((x) => sel.add(x.path));
  r.duplicates.forEach((g) => g.files.slice(1).forEach((f) => sel.add(f.path)));
  const sizeOf = new Map(); [...r.junk, ...r.apks, ...r.large, ...r.empty].forEach((x) => sizeOf.set(x.path, x.size)); r.duplicates.forEach((g) => g.files.forEach((f) => sizeOf.set(f.path, f.size)));
  const render = () => {
    const tot = [...sel].reduce((s, p) => s + (sizeOf.get(p) || 0), 0);
    const group = (id, title, desc, items, key = 'path') => items.length ? `<div class="sec"><h3>${title}</h3><button class="chip" data-all="${id}">Tümü</button></div><p class="muted small" style="margin:-4px 0 8px">${desc}</p><div class="list">${items.slice(0, 150).map((x) => `<button class="item" data-sel="${esc(x[key])}"><span class="cbx ${sel.has(x[key]) ? 'on' : ''}"></span><span class="grow"><div class="t">${esc(x.name)}</div><div class="s">${esc(x.reason || x.path)}</div></span><span class="badge">${fmt(x.size)}</span></button>`).join('')}</div>` : '';
    const b = openSheet(`${sheetHead('Temizleyici', `${num(r.files)} dosya incelendi · ${fmt(r.bytes)}`)}
    <div class="card glass"><div class="row between"><div><div class="muted small">Seçilen</div><div style="font-family:var(--f-d);font-size:26px;font-weight:700">${fmt(tot)}</div></div><button class="btn btn-p" id="go" ${sel.size ? '' : 'disabled'}>${ICON.trash} Temizle</button></div></div>
    ${group('junk', `Gereksiz dosyalar · ${fmt(r.junkBytes)}`, 'Geçici dosyalar, yarım indirmeler, küçük resim önbelleği, günlükler.', r.junk)}
    ${group('apks', `Kurulu uygulamaların APK’ları · ${fmt(r.apkBytes)}`, 'Bu APK’ların uygulaması zaten yüklü (aynı veya daha yeni sürüm).', r.apks)}
    ${r.duplicates.length ? `<div class="sec"><h3>Kopya dosyalar · ${fmt(r.dupBytes)}</h3></div><p class="muted small" style="margin:-4px 0 8px">İçeriği birebir aynı (SHA-256) dosyalar. En eski kopya korunur, diğerleri seçilir.</p>${r.duplicates.slice(0, 60).map((g) => `<div class="card" style="padding:10px;margin-bottom:8px"><div class="small muted" style="margin-bottom:6px">${g.files.length} kopya · ${fmt(g.size)} her biri</div><div class="list">${g.files.map((f, i) => `<button class="item" data-sel="${esc(f.path)}"><span class="cbx ${sel.has(f.path) ? 'on' : ''}"></span><span class="grow"><div class="t">${esc(f.name)}${i === 0 ? ' · en eski' : ''}</div><div class="s">${esc(f.path)}</div></span></button>`).join('')}</div></div>`).join('')}` : ''}
    ${group('large', 'Büyük dosyalar (100 MB+)', 'Otomatik seçilmez; gerçekten gerekmiyorsa seç.', r.large)}
    ${group('empty', 'Boş klasörler', 'İçinde hiçbir şey olmayan klasörler.', r.empty)}
    <div class="card" style="margin-top:12px"><div class="row between"><div><b>AlperKalkan önbelleği</b><div class="muted small">${fmt(r.ownCache)}</div></div><button class="btn btn-g btn-sm" id="cc">Temizle</button></div></div>
    <p class="foot">Android 6’dan itibaren hiçbir uygulama diğer uygulamaların önbelleğini silemez; bunun için Ayarlar › Depolama’yı kullan.</p>`);
    $$('[data-sel]', b).forEach((x) => x.onclick = () => { const p = x.dataset.sel; sel.has(p) ? sel.delete(p) : sel.add(p); render(); });
    $$('[data-all]', b).forEach((x) => x.onclick = () => { const items = r[x.dataset.all]; const allOn = items.every((i) => sel.has(i.path)); items.forEach((i) => allOn ? sel.delete(i.path) : sel.add(i.path)); render(); });
    $('#cc', b).onclick = async () => { const c = await K.clearCache(); toast(fmt(c.freed) + ' temizlendi'); };
    $('#go', b).onclick = async () => {
      if (!(await confirmBox('Seçilenleri sil', `${sel.size} dosya/klasör (${fmt(tot)}) kalıcı olarak silinecek.`, 'Kalıcı olarak sil', true))) return render();
      const res = await K.cleanerDelete({ paths: [...sel] });
      openSheet(`${sheetHead('Temizlik tamamlandı')}<div class="center"><div style="font-size:46px">🧹</div><h2>${fmt(res.freed)} boşaltıldı</h2><p class="muted">${res.deleted} öge silindi${res.failed ? `, ${res.failed} öge silinemedi` : ''}.</p></div><button class="btn btn-g btn-block" data-close>Tamam</button>`);
    };
  };
  render();
}

// ---------------- Karantina ----------------
export async function showQuarantine() {
  const { items } = await K.listQuarantine();
  items.sort((a, b) => b.time - a.time);
  const b = openSheet(`${sheetHead('Karantina', 'Karantinadaki dosyalar çalıştırılamaz ve başka uygulamalarca görülemez')}
  ${items.length ? `<div class="list">${items.map((q, i) => `<div class="card" style="padding:12px"><div class="row"><span style="font-size:22px">☣️</span><div class="grow"><div style="font-weight:750;word-break:break-all">${esc(q.name)}</div><div class="muted small" style="word-break:break-all">${esc(q.path)}</div><div class="muted tiny">${fmt(q.size)} · ${ago(q.time)}${q.reason ? ' · ' + esc(q.reason) : ''}</div></div></div><div class="grid2" style="margin-top:10px"><button class="btn btn-g btn-sm" data-r="${i}">Geri yükle</button><button class="btn btn-d btn-sm" data-d="${i}">Kalıcı sil</button></div></div>`).join('')}</div>` : '<div class="empty"><div class="e">🗃</div>Karantina boş.</div>'}`);
  $$('[data-r]', b).forEach((x) => x.onclick = async () => { const q = items[+x.dataset.r]; if (!(await confirmBox('Geri yükle', `“${esc(q.name)}” eski konumuna geri yüklenecek. Tehlikeli olarak işaretlendiyse açmadan önce emin ol.`, 'Geri yükle'))) return showQuarantine(); const r = await K.restoreQuarantine({ id: q.id }); toast('Geri yüklendi: ' + r.path.split('/').pop()); showQuarantine(); });
  $$('[data-d]', b).forEach((x) => x.onclick = async () => { const q = items[+x.dataset.d]; if (!(await confirmBox('Kalıcı sil', `“${esc(q.name)}” tamamen silinecek.`, 'Sil', true))) return showQuarantine(); await K.deleteQuarantine({ id: q.id }); toast('Silindi'); showQuarantine(); });
}

// ---------------- Ansiklopedi ----------------
export function showEncyclopedia() {
  const b = openSheet(`${sheetHead('Tehdit ansiklopedisi', 'Zararlı türleri, nasıl bulaştıkları ve ne yapman gerektiği')}
  <div class="list">${Object.entries(CATEGORIES).map(([k, c]) => itemHtml({ icon: c.icon, t: c.name, s: `Risk: ${c.risk}${c.families ? ' · ' + c.families.slice(0, 3).join(', ') : ''}`, attrs: `data-k="${k}"` })).join('')}</div>`);
  $$('[data-k]', b).forEach((x) => x.onclick = () => showFamily(x.dataset.k, showEncyclopedia));
}
export function showFamily(k, back) {
  const c = famInfo(k); if (!c) return;
  const b = openSheet(`${sheetHead(c.name, 'Risk düzeyi: ' + c.risk)}<div class="center" style="font-size:46px;margin:4px 0 10px">${c.icon}</div>
  <div class="card"><h3>Nedir?</h3><p class="muted" style="margin:6px 0 0">${esc(c.what)}</p></div>
  <div class="card"><h3>Nasıl bulaşır?</h3><p class="muted" style="margin:6px 0 0">${esc(c.how)}</p></div>
  <div class="card"><h3>Ne yapmalısın?</h3><ol style="margin:8px 0 0;padding-left:20px;color:var(--muted)">${c.todo.map((t) => `<li style="margin:4px 0">${esc(t)}</li>`).join('')}</ol></div>
  ${c.families ? `<div class="card"><h3>Bilinen aileler</h3><div class="row wrap" style="gap:6px;margin-top:8px">${c.families.map((f) => `<span class="chip">${esc(f)}</span>`).join('')}</div></div>` : ''}
  <p class="foot">Paran veya hesabın risk altındaysa önce bankanın 7/24 hattını ara. Oltalama sitelerini USOM’a (usom.gov.tr) bildirebilir, dolandırıcılık için 155 Polis İmdat’a başvurabilirsin.</p>
  ${back ? '<button class="btn btn-g btn-block" id="bk">← Geri</button>' : ''}`);
  if ($('#bk', b)) $('#bk', b).onclick = back;
}
