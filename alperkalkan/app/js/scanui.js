// Tarama akışları: dosya taraması, cihaz taraması, rapor ve uygulama ayrıntı sayfaları.
import { $, $$, S, esc, toast, ICON, ring, openSheet, closeSheet, sheetHead, confirmBox, num, sevChip, copy, vkey, vlabel, scoreColor, ignore, isIgnored, download } from './ui.js';
import { analyzeFile, applyVt, fmt, finalize } from './engines.js';
import { combineScore, verdictOf } from './urlcheck.js';
import { dbInfo, dbCounts } from './db.js';
import { famInfo } from './encyclopedia.js';
import { compact, addHistory, pdfData, htmlReport, dt } from './report.js';
import { vtFile, vtUpload, guiLink } from './vt.js';
import { K, isNative, readNativeFile, on } from './native.js';
import { evalPerms, permCategories, rules, permInfo } from './rules.js';
import { CFG } from './config.js';

// ======================= Tam ekran tarayıcı =======================
export function scanner({ title, sub, stages = [] }) {
  const el = $('#scanner');
  el.innerHTML = `<p class="eyebrow">AlperKalkan</p><h2>${esc(title)}</h2><p class="muted small center" id="scSub">${esc(sub || '')}</p>
  <div class="radar"><div class="ring r1"></div><div class="ring r2"></div><div class="ring r3"></div><div class="ring r4"></div><div class="cross"></div><div class="sweep"></div><div class="shield"><img src="icons/emblem.png" alt=""></div><div id="blips"></div></div>
  <div class="counters"><div class="counter"><b id="c1">0</b><small id="c1l">Uygulama</small></div><div class="counter"><b id="c2">0</b><small id="c2l">Dosya</small></div><div class="counter bad"><b id="c3">0</b><small>Tehdit</small></div><div class="counter"><b id="c4">0:00</b><small>Süre</small></div></div>
  <div class="progress indet" id="scProg"><b></b></div><div class="cur" id="scCur"></div>
  <div class="stages">${stages.map((s, i) => `<div class="stage" data-st="${i}"><i></i><span>${esc(s)}</span></div>`).join('')}</div>
  <div class="livefeed" id="scFeed"></div>
  <button class="btn btn-g" id="scCancel" style="margin-top:18px">Taramayı durdur</button>`;
  el.hidden = false; document.body.style.overflow = 'hidden';
  const t0 = Date.now(); let cancelFn = null; let lastBlip = 0;
  const timer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); $('#c4').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 500);
  $('#scCancel').onclick = () => { $('#scCancel').disabled = true; $('#scCancel').textContent = 'Durduruluyor…'; if (cancelFn) cancelFn(); };
  const api = {
    cancelled: false,
    onCancel(fn) { cancelFn = () => { api.cancelled = true; fn && fn(); }; },
    stage(i, st) { if (el.hidden) return; const s = el.querySelector(`[data-st="${i}"]`); if (s) { s.classList.remove('run', 'done'); if (st) s.classList.add(st); if (st === 'done') s.querySelector('i').textContent = '✓'; } },
    set(o) {
      if (el.hidden || !$('#c1')) return;
      if (o.c1 != null) $('#c1').textContent = num(o.c1); if (o.c2 != null) $('#c2').textContent = num(o.c2); if (o.c3 != null) $('#c3').textContent = num(o.c3);
      if (o.l1) $('#c1l').textContent = o.l1; if (o.l2) $('#c2l').textContent = o.l2;
      if (o.cur != null) $('#scCur').textContent = o.cur; if (o.sub != null) $('#scSub').textContent = o.sub;
      if (o.pct === null) $('#scProg').classList.add('indet'); else if (o.pct != null) { $('#scProg').classList.remove('indet'); $('#scProg b').style.width = Math.round(o.pct * 100) + '%'; }
    },
    blip(bad) {
      if (el.hidden || !$('#blips')) return;
      const now = Date.now(); if (!bad && now - lastBlip < 260) return; lastBlip = now;
      const b = document.createElement('i'); b.className = 'blip' + (bad ? ' bad' : '');
      const a = Math.random() * Math.PI * 2, r = 14 + Math.random() * 32;
      b.style.left = 50 + Math.cos(a) * r + '%'; b.style.top = 50 + Math.sin(a) * r + '%';
      const box = $('#blips'); box.appendChild(b); if (!bad) setTimeout(() => b.remove(), 2300); if (box.children.length > 40) box.firstChild.remove();
    },
    feed(html) { const f = $('#scFeed'); if (!f) return; f.insertAdjacentHTML('afterbegin', html); while (f.children.length > 4) f.lastChild.remove(); },
    close() { clearInterval(timer); el.hidden = true; el.innerHTML = ''; document.body.style.overflow = ''; },
    elapsed() { return Date.now() - t0; }
  };
  return api;
}

const tick = () => new Promise((r) => setTimeout(r, 0));
function dbLabel() { const i = dbInfo(); return i ? `${num(dbCounts().sha256)} imza · ${i.date.slice(0, 10)}` : 'yüklenmedi'; }

// ======================= Dosya taraması =======================
export async function scanFiles(files, { vt = false } = {}) {
  files = [...files]; if (!files.length) return;
  const sc = scanner({ title: files.length > 1 ? `${files.length} dosya taranıyor` : 'Dosya taranıyor', sub: 'Tarama tamamen bu cihazda yapılıyor; dosyalar hiçbir yere yüklenmiyor.', stages: ['Özet (SHA-256/MD5/SHA-1) ve imza kontrolü', 'Sezgisel motorlar', vt ? 'VirusTotal özet sorgusu' : 'Rapor'] });
  sc.set({ l1: 'Taranan', l2: 'İç dosya', c1: 0, c2: 0, c3: 0 });
  let stop = false; sc.onCancel(() => { stop = true; });
  const reports = []; let threats = 0, inner = 0;
  for (let i = 0; i < files.length && !stop; i++) {
    const f = files[i];
    sc.stage(0, 'run'); sc.set({ cur: f.name, pct: i / files.length });
    let bytes, truncated = false;
    try {
      if (f.size > 400 * 1024 * 1024) { bytes = new Uint8Array(await f.slice(0, 64 * 1024 * 1024).arrayBuffer()); truncated = true; }
      else bytes = new Uint8Array(await f.arrayBuffer());
    } catch (e) { toast('Okunamadı: ' + f.name); continue; }
    await tick(); sc.stage(0, 'done'); sc.stage(1, 'run');
    let rep = await analyzeFile({ name: f.name, bytes, size: f.size, truncated, onChild: (n) => { inner++; sc.set({ c2: inner, cur: f.name + ' › ' + n }); sc.blip(); } });
    if (truncated) { rep.hashes = null; }
    sc.stage(1, 'done');
    if (vt && S.settings.vtKey && rep.hashes) {
      sc.stage(2, 'run'); sc.set({ cur: 'VirusTotal: ' + f.name });
      try { rep = applyVt(rep, await vtFile(rep.hashes.sha256, S.settings.vtKey)); } catch (e) { rep.vtError = e.message; }
      sc.stage(2, 'done');
    }
    rep.source = 'file';
    reports.push({ rep, file: f, bytes: bytes.length <= 32 * 1024 * 1024 ? bytes : null });
    if (rep.score >= 40) { threats++; sc.blip(true); } else sc.blip();
    sc.set({ c1: i + 1, c3: threats });
    sc.feed(itemHtml({ icon: rep.score >= 40 ? '⚠️' : '📄', t: f.name, s: `${rep.type.label} · ${rep.detected}/${rep.applicable} motor`, score: rep.score }));
  }
  sc.set({ pct: 1 }); sc.stage(2, 'done');
  await new Promise((r) => setTimeout(r, 450));
  sc.close();
  if (!reports.length) return;
  const recScore = Math.max(...reports.map((r) => r.rep.score));
  const rec = addHistory({ kind: reports.length > 1 ? 'files' : 'file', title: reports.length > 1 ? `${reports.length} dosya taraması` : reports[0].rep.name, score: recScore, verdict: verdictOf(recScore), db: dbLabel(), summary: { files: reports.length, threats, suspicious: reports.filter((r) => r.rep.score >= 15 && r.rep.score < 40).length, duration: sc.elapsed() }, files: reports.map((r) => compact(r.rep)) });
  if (reports.length === 1) showReport(reports[0].rep, { file: reports[0].file, bytes: reports[0].bytes, rec });
  else showFileList(reports, rec);
}

export function itemHtml({ icon, img, t, s, score, attrs = '' }) {
  const k = score == null ? '' : vkey(score);
  return `<button class="item" ${attrs}><span class="ico">${img ? `<img src="${img}" alt="">` : icon || '📄'}</span><span class="grow"><div class="t">${esc(t)}</div><div class="s">${esc(s || '')}</div></span>${score == null ? '' : `<span class="badge ${k}">${score}</span>`}</button>`;
}

function showFileList(reports, rec) {
  const b = openSheet(`${sheetHead('Tarama sonuçları', `${reports.length} dosya · ${rec.summary.threats} tehdit`)}
  <div class="list">${reports.sort((a, b) => b.rep.score - a.rep.score).map((r, i) => itemHtml({ icon: r.rep.score >= 40 ? '⚠️' : '✅', t: r.rep.name, s: `${vlabel(r.rep.score)} · ${r.rep.detected}/${r.rep.applicable} motor · ${fmt(r.rep.size)}`, score: r.rep.score, attrs: `data-i="${i}"` })).join('')}</div>
  <div class="grid2" style="margin-top:14px"><button class="btn btn-g" id="exHtml">${ICON.dl} HTML rapor</button><button class="btn btn-g" id="exPdf">${ICON.file} PDF rapor</button></div>`);
  $$('[data-i]', b).forEach((x) => x.onclick = () => { const r = reports[+x.dataset.i]; showReport(r.rep, { file: r.file, bytes: r.bytes, back: () => showFileList(reports, rec) }); });
  $('#exHtml', b).onclick = () => exportRec(rec, 'html'); $('#exPdf', b).onclick = () => exportRec(rec, 'pdf');
}

// ======================= Rapor sayfası =======================
export function showReport(rep, ctx = {}) {
  const v = rep.verdict || verdictOf(rep.score);
  const ignKey = rep.hashes ? 'file:' + rep.hashes.sha256 : null;
  const ign = isIgnored(ignKey);
  rep.motors = rep.motors || []; rep.findings = rep.findings || []; rep.children = rep.children || [];
  const motors = rep.motors.filter((m) => m.status !== 'na');
  const na = rep.motors.filter((m) => m.status === 'na');
  const fams = [...new Set(rep.findings.map((f) => f.fam).filter(Boolean))];
  const b = openSheet(`${sheetHead('Tarama raporu', esc(rep.path && rep.path !== rep.name ? rep.path : rep.name))}
  <div class="card glass ${v.key === 'danger' ? 'bg-danger' : v.key === 'warn' ? 'bg-warn' : v.key === 'ok' ? 'bg-ok' : ''}"><div class="rhead">${ring(rep.score)}<div class="grow"><div class="verdict v-${v.key}">${v.label}${ign ? ' · yoksayıldı' : ''}</div>
  <div style="margin-top:4px"><b style="font-size:20px;font-family:var(--f-d)">${rep.detected}/${rep.applicable}</b> <span class="muted small">motor tespit etti</span></div><div class="muted small" style="margin-top:4px">${esc(rep.type?.label || '')} · ${fmt(rep.size || 0)}${rep.ms != null ? ' · ' + rep.ms + ' ms' : ''}</div></div></div></div>
  ${rep.vtError ? `<div class="notice warn" style="margin-top:10px">${esc(rep.vtError)}</div>` : ''}
  <div class="sec"><h3>Bulgular</h3><span class="muted small">${rep.findings.filter((f) => f.sev !== 'bilgi').length} uyarı</span></div>
  ${rep.findings.length ? rep.findings.map(findHtml).join('') : '<div class="find"><b>Hiçbir motor sorun bulmadı</b><p>Dosya bilinen zararlı listelerinde yok ve sezgisel motorlar şüpheli bir yapı bulmadı.</p></div>'}
  ${rep.children?.length ? `<div class="sec"><h3>Arşiv içeriği</h3><span class="muted small">${rep.children.length} dosya</span></div><div class="list">${rep.children.slice(0, 60).map((c, i) => itemHtml({ icon: c.score >= 40 ? '⚠️' : '📄', t: c.name, s: `${vlabel(c.score)} · ${c.type?.label || ''}`, score: c.score, attrs: `data-ch="${i}"` })).join('')}</div>` : ''}
  <div class="sec"><h3>Motorlar</h3><span class="muted small">${motors.length} uygulanan</span></div>
  <div class="motors">${motors.map((m) => `<div class="motor"><span>${esc(m.name)}</span><span class="st ${m.status}"><i></i>${esc(m.status === 'detected' ? m.label : m.status === 'low' ? 'Düşük risk' : 'Temiz')}</span></div>`).join('')}</div>
  ${na.length ? `<p class="tiny dim" style="margin:8px 2px 0">Bu dosya türüne uygulanmayan: ${na.map((m) => esc(m.name)).join(', ')}</p>` : ''}
  ${fams.length ? `<div class="sec"><h3>Tehdit türü</h3></div>${fams.map((f) => { const e = famInfo(f); return e ? `<button class="item" data-fam="${f}"><span class="ico">${e.icon}</span><span class="grow"><div class="t">${esc(e.name)}</div><div class="s">Ne yapmalı? Ansiklopedide aç</div></span></button>` : ''; }).join('')}` : ''}
  ${rep.hashes ? `<div class="sec"><h3>Parmak izleri</h3></div><div class="card"><dl class="kv"><dt>SHA-256</dt><dd class="mono" data-copy="${rep.hashes.sha256}">${rep.hashes.sha256}</dd><dt>SHA-1</dt><dd class="mono" data-copy="${rep.hashes.sha1}">${rep.hashes.sha1}</dd><dt>MD5</dt><dd class="mono" data-copy="${rep.hashes.md5}">${rep.hashes.md5}</dd>${rep.meta?.entropy != null ? `<dt>Entropi</dt><dd>${rep.meta.entropy} / 8</dd>` : ''}${rep.apk ? `<dt>Paket</dt><dd>${esc(rep.apk.package)} ${esc(rep.apk.versionName || '')}</dd>` : ''}</dl><p class="tiny dim" style="margin:8px 0 0">Kopyalamak için özete dokun.</p></div>` : ''}
  <div class="sec"><h3>İşlemler</h3></div>
  <div class="list" id="acts">
    ${ctx.path && isNative ? `<button class="btn btn-w btn-block" data-a="quar">${ICON.box} Karantinaya al</button><button class="btn btn-d btn-block" data-a="del">${ICON.trash} Dosyayı sil</button>` : ''}
    ${ctx.pkg && isNative ? `<button class="btn btn-d btn-block" data-a="uninst">${ICON.trash} Uygulamayı kaldır</button>` : ''}
    ${rep.hashes ? `<button class="btn btn-g btn-block" data-a="vt">${ICON.shield} VirusTotal’da sorgula ${S.settings.vtKey ? '(sadece özet)' : ''}</button>` : ''}
    ${rep.hashes && isNative && S.settings.vtKey && (ctx.path || ctx.bytes) && (rep.size || 0) <= 32 * 1024 * 1024 ? `<button class="btn btn-g btn-block" data-a="vtup">${ICON.up} Dosyayı VirusTotal’a gönder</button>` : ''}
    ${ignKey ? `<button class="btn btn-g btn-block" data-a="ign">${ign ? 'Yoksaymayı kaldır' : 'Yoksay (güveniyorum)'}</button>` : ''}
    <div class="grid2"><button class="btn btn-g" data-a="html">${ICON.dl} HTML</button><button class="btn btn-g" data-a="pdf">${ICON.file} PDF</button></div>
    ${ctx.back ? `<button class="btn btn-g btn-block" data-a="back">← Listeye dön</button>` : ''}
  </div>
  <p class="foot">Sezgisel bulgular kesin hüküm değildir. “Tehlikeli” sonuçlar imza eşleşmesi veya birden çok güçlü gösterge içerir.</p>`);
  $$('[data-copy]', b).forEach((x) => x.onclick = () => copy(x.dataset.copy));
  $$('[data-fam]', b).forEach((x) => x.onclick = () => import('./tools.js').then((m) => m.showFamily(x.dataset.fam, () => showReport(rep, ctx))));
  $$('[data-ch]', b).forEach((x) => x.onclick = () => { const c = rep.children[+x.dataset.ch]; if (!c.motors) c.motors = []; if (!c.type) c.type = { label: '' }; if (!c.verdict) c.verdict = verdictOf(c.score || 0); showReport(c, { back: () => showReport(rep, ctx) }); });
  const rec = ctx.rec || { kind: 'file', title: rep.name, time: Date.now(), score: rep.score, verdict: rep.verdict, db: dbLabel(), summary: { files: 1, threats: rep.score >= 40 ? 1 : 0 }, files: [compact(rep)] };
  $$('[data-a]', b).forEach((x) => x.onclick = async () => {
    const a = x.dataset.a;
    if (a === 'back') return ctx.back();
    if (a === 'html') return exportRec(rec, 'html');
    if (a === 'pdf') return exportRec(rec, 'pdf');
    if (a === 'ign') { ignore(ignKey, !ign); toast(ign ? 'Yoksayma kaldırıldı' : 'Bu dosya bir daha uyarı vermeyecek'); return showReport(rep, ctx); }
    if (a === 'quar') { if (!(await confirmBox('Karantinaya al', `“${esc(rep.name)}” uygulamanın özel klasörüne taşınacak ve çalıştırılamaz hale getirilecek. Araçlar › Karantina’dan geri yükleyebilirsin.`, 'Karantinaya al'))) return showReport(rep, ctx); try { await K.quarantine({ path: ctx.path, reason: rep.findings[0]?.title || '', threat: rep.verdict.label }); toast('Karantinaya alındı'); ctx.onDone && ctx.onDone('quar'); closeSheet(); } catch (e) { toast('Karantinaya alınamadı: ' + e.message); } return; }
    if (a === 'del') { if (!(await confirmBox('Dosyayı sil', `“${esc(rep.name)}” kalıcı olarak silinecek. Bu işlem geri alınamaz.`, 'Kalıcı olarak sil', true))) return showReport(rep, ctx); const r = await K.deleteFile({ path: ctx.path }); toast(r.deleted ? 'Dosya silindi' : 'Silinemedi (izin yok)'); if (r.deleted) { ctx.onDone && ctx.onDone('del'); closeSheet(); } return; }
    if (a === 'uninst') return uninstallFlow(ctx.pkg, rep.name, ctx.onDone);
    if (a === 'vt') {
      if (!S.settings.vtKey) { window.open(guiLink(rep.hashes.sha256), '_blank'); return; }
      x.disabled = true; x.textContent = 'VirusTotal sorgulanıyor…';
      try { const r = await vtFile(rep.hashes.sha256, S.settings.vtKey); const nr = applyVt(rep, r); toast(r.found ? `VirusTotal: ${r.malicious}/${r.total}` : 'VirusTotal’da kaydı yok'); showReport(nr, ctx); }
      catch (e) { if (e.code === 'cors') { toast('Tarayıcı izin vermedi; VirusTotal sayfası açılıyor'); window.open(guiLink(rep.hashes.sha256), '_blank'); } else toast(e.message, 4000); x.disabled = false; x.textContent = 'VirusTotal’da sorgula'; }
      return;
    }
    if (a === 'vtup') {
      if (!(await confirmBox('Dosyayı VirusTotal’a gönder', 'Dosyanın KENDİSİ VirusTotal’a yüklenecek. Yüklenen dosyalar VirusTotal’ın güvenlik ortaklarıyla paylaşılır ve herkese açık hale gelebilir. Kişisel belge, fotoğraf veya şifre içeren dosyaları gönderme.', 'Evet, gönder'))) return showReport(rep, ctx);
      toast('Yükleniyor… analiz 1-3 dakika sürebilir', 5000);
      try { const r = await vtUpload({ key: S.settings.vtKey, name: rep.name, path: ctx.path, bytes: ctx.bytes, sha256: rep.hashes.sha256 }, (st) => toast('VirusTotal: ' + (st === 'completed' ? 'tamamlandı' : 'analiz ediliyor…'))); showReport(applyVt(rep, r), ctx); }
      catch (e) { toast(e.message, 4000); }
    }
  });
}

export function findHtml(f) {
  const motor = { sig: 'Kalkan İmza', sig2: 'Kalkan İmza+', eicar: 'EICAR Test', type: 'Tür ve Uzantı', apk: 'APK İzin Analizi', apkx: 'APK Yapı ve Kod', pe: 'PE / EXE', macro: 'Makro', pdf: 'PDF', script: 'Betik', archive: 'Arşiv', entropy: 'Entropi', url: 'Gömülü Bağlantılar', vt: 'VirusTotal', Bağlantı: 'Bağlantı' }[f.motor] || f.motor || '';
  return `<div class="find"><div class="h"><b>${esc(f.title)}</b>${sevChip(f.sev)}</div><p>${esc(f.desc)}</p>${motor ? `<div class="m">${esc(motor)}</div>` : ''}</div>`;
}

export async function exportRec(rec, kind) {
  const base = 'AlperKalkan-' + new Date(rec.time || Date.now()).toISOString().slice(0, 16).replace(/[:T]/g, '-');
  if (kind === 'pdf') {
    if (isNative) { try { const r = await K.savePdf({ report: pdfData(rec), name: base + '.pdf' }); toast('PDF kaydedildi: İndirilenler/AlperKalkan'); return r; } catch (e) { toast('PDF oluşturulamadı: ' + e.message); return; } }
    // web: yazdır → PDF olarak kaydet
    const pa = $('#printArea'); const html = htmlReport(rec);
    pa.innerHTML = html.replace(/^[\s\S]*?<body>/, '').replace(/<\/body>[\s\S]*$/, '') + '<style>' + (html.match(/<style>([\s\S]*?)<\/style>/) || [])[1] + '</style>';
    toast('Yazdır penceresinde “PDF olarak kaydet”i seç', 3500);
    setTimeout(() => { window.print(); }, 300);
    return;
  }
  const html = htmlReport(rec);
  if (isNative) { try { await K.saveFile({ name: base + '.html', mime: 'text/html', text: html }); toast('HTML rapor kaydedildi: İndirilenler/AlperKalkan'); } catch (e) { toast('Kaydedilemedi: ' + e.message); } }
  else download(base + '.html', html);
}

async function uninstallFlow(pkg, label, onDone) {
  if (!(await confirmBox('Uygulamayı kaldır', `Android, “${esc(label)}” uygulamasını kaldırmadan önce senden onay isteyecek; açılan pencerede “Tamam”a bas. Uygulama cihaz yöneticisiyse önce yönetici yetkisini kaldırman gerekir.`, 'Kaldırmayı başlat', true))) return;
  await K.uninstall({ pkg });
  // kullanıcı geri dönünce kontrol et
  const check = async () => { const r = await K.isInstalled({ pkg }); if (!r.installed) { toast(`${label} kaldırıldı`); onDone && onDone('uninstalled'); closeSheet(); } else toast('Uygulama hâlâ yüklü. Yöneticiyse önce yetkisini kaldır.', 4000); };
  const h = () => { if (document.visibilityState === 'visible') { document.removeEventListener('visibilitychange', h); setTimeout(check, 700); } };
  document.addEventListener('visibilitychange', h);
}

// ======================= Uygulama ayrıntısı =======================
let iconCache = {};
export async function loadIcons(pkgs) {
  const need = pkgs.filter((p) => !(p in iconCache)); if (!need.length || !K) return iconCache;
  for (let i = 0; i < need.length; i += 40) { const r = await K.getIcons({ packages: need.slice(i, i + 40), size: 72 }); Object.assign(iconCache, r.icons); need.slice(i, i + 40).forEach((p) => { if (!(p in iconCache)) iconCache[p] = null; }); }
  return iconCache;
}
export function icon(pkg) { return iconCache[pkg] || null; }

export function appScore(a) { return Math.max(a.score || 0, a.deep?.score || 0); }
export function appFindings(a) {
  const seen = new Set(); const out = [];
  for (const f of [...(a.findings || []), ...((a.deep && a.deep.findings) || [])]) { if (seen.has(f.title)) continue; seen.add(f.title); out.push(f); }
  const R = { kritik: 4, yüksek: 3, orta: 2, düşük: 1, bilgi: 0 };
  return out.sort((x, y) => R[y.sev] - R[x.sev]);
}

export async function showApp(a, opts = {}) {
  await loadIcons([a.pkg]);
  const sc = appScore(a), fs = appFindings(a);
  const cats = {}; const R = rules();
  for (const p of a.permissions || []) { const inf = permInfo(p); if (!inf) continue; (cats[inf.cat] = cats[inf.cat] || []).push({ p, inf, g: (a.granted || []).includes(p) }); }
  const inst = a.installer ? ({ 'com.android.vending': 'Google Play Store', 'com.sec.android.app.samsungapps': 'Galaxy Store', 'com.huawei.appmarket': 'Huawei AppGallery', 'com.xiaomi.market': 'Xiaomi GetApps' }[a.installer] || a.installer) : (a.system ? 'Sistem' : 'Bilinmiyor (dışarıdan yüklenmiş)');
  const ignKey = 'app:' + a.pkg + ':' + (a.sha256 || a.versionCode);
  const b = openSheet(`${sheetHead(a.label, esc(a.pkg))}
  <div class="card glass ${vkey(sc) === 'danger' ? 'bg-danger' : vkey(sc) === 'warn' ? 'bg-warn' : ''}"><div class="rhead">${ring(sc)}<div class="grow"><div class="row"><span class="ico" style="width:40px;height:40px;border-radius:12px;overflow:hidden;background:var(--card2)">${icon(a.pkg) ? `<img src="${icon(a.pkg)}" width="40" height="40">` : ''}</span><div class="verdict v-${vkey(sc)}">${vlabel(sc)}</div></div>
  <div class="muted small" style="margin-top:6px">Sürüm ${esc(a.versionName)} · ${fmt(a.apkSize || 0)}<br>Kaynak: ${esc(inst)}${a.sideloaded ? ' ⚠' : ''}<br>Yüklenme: ${a.firstInstall ? new Date(a.firstInstall).toLocaleDateString('tr-TR') : '-'}</div></div></div></div>
  ${a.dbMatch ? '<div class="notice warn" style="margin-top:10px">Bu uygulamanın APK dosyası bilinen zararlı yazılım veritabanında kayıtlı.</div>' : ''}
  <div class="row wrap" style="gap:6px;margin-top:10px">${a.accessibilityEnabled ? '<span class="chip" style="color:#ff8692">Erişilebilirlik AÇIK</span>' : ''}${a.adminActive ? '<span class="chip" style="color:#ffc65a">Cihaz yöneticisi</span>' : ''}${a.notifListenerEnabled ? '<span class="chip" style="color:#ffc65a">Bildirim okuyor</span>' : ''}${a.canInstallUnknown ? '<span class="chip" style="color:#ffc65a">APK yükleyebilir</span>' : ''}${!a.hasLauncher && !a.system ? '<span class="chip">Simgesi gizli</span>' : ''}${a.system ? '<span class="chip">Sistem</span>' : ''}${a.debuggable ? '<span class="chip">debuggable</span>' : ''}</div>
  <div class="sec"><h3>Bulgular</h3></div>${fs.length ? fs.map(findHtml).join('') : '<div class="find"><b>Sorun bulunmadı</b><p>İzin kombinasyonları ve imza kontrolü temiz.</p></div>'}
  ${a.deep ? `<p class="tiny dim" style="margin:8px 2px">APK kodu derinlemesine analiz edildi: ${a.deep.detected}/${a.deep.applicable} motor.</p>` : ''}
  <div class="sec"><h3>İzinler</h3><span class="muted small">${(a.granted || []).length} verilmiş / ${(a.permissions || []).length}</span></div>
  <div class="card">${Object.keys(cats).length ? Object.entries(cats).map(([c, l]) => `<div class="perm"><i class="${l.some((x) => x.g) ? 'g' : ''}">${l.some((x) => x.g) ? 'VERİLDİ' : 'İSTİYOR'}</i><div><b>${esc(R.categories[c] || c)}</b><div class="muted small">${esc(l[0].inf.tr)}</div></div></div>`).join('') : '<p class="muted small" style="margin:0">Hassas izin yok.</p>'}</div>
  ${a.sha256 ? `<div class="sec"><h3>APK özeti</h3></div><div class="card"><div class="mono" data-copy="${a.sha256}">${a.sha256}</div></div>` : ''}
  <div class="sec"><h3>İşlemler</h3></div><div class="list">
    ${!a.system || a.updatedSystem ? `<button class="btn btn-d btn-block" data-a="un">${ICON.trash} Uygulamayı kaldır</button>` : ''}
    ${a.adminActive ? `<button class="btn btn-w btn-block" data-a="admin">Cihaz yöneticisi yetkisini kaldır</button>` : ''}
    ${a.accessibilityEnabled ? `<button class="btn btn-w btn-block" data-a="acc">Erişilebilirlik hizmetini kapat</button>` : ''}
    ${a.canInstallUnknown ? `<button class="btn btn-g btn-block" data-a="unk">APK yükleme iznini kapat</button>` : ''}
    ${!a.deep ? `<button class="btn btn-g btn-block" data-a="deep">${ICON.radar} APK kodunu derin analiz et</button>` : `<button class="btn btn-g btn-block" data-a="rep">Tam motor raporunu aç</button>`}
    <button class="btn btn-g btn-block" data-a="set">Uygulama ayarlarını aç</button>
    ${a.sha256 ? `<button class="btn btn-g btn-block" data-a="vt">${ICON.shield} VirusTotal’da sorgula</button>` : ''}
    <button class="btn btn-g btn-block" data-a="ign">${isIgnored(ignKey) ? 'Yoksaymayı kaldır' : 'Yoksay (güveniyorum)'}</button>
    ${opts.back ? '<button class="btn btn-g btn-block" data-a="back">← Geri</button>' : ''}
  </div>`);
  $$('[data-copy]', b).forEach((x) => x.onclick = () => copy(x.dataset.copy));
  $$('[data-a]', b).forEach((x) => x.onclick = async () => {
    const t = x.dataset.a;
    if (t === 'back') return opts.back();
    if (t === 'un') return uninstallFlow(a.pkg, a.label, opts.onDone);
    if (t === 'admin') return K.openSettings({ target: 'admins' });
    if (t === 'acc') return K.openSettings({ target: 'accessibility' });
    if (t === 'unk') return K.openSettings({ target: 'unknown', pkg: a.pkg });
    if (t === 'set') return K.openSettings({ target: 'app', pkg: a.pkg });
    if (t === 'ign') { ignore(ignKey, !isIgnored(ignKey)); toast(isIgnored(ignKey) ? 'Uygulama yoksayıldı' : 'Yoksayma kaldırıldı'); return showApp(a, opts); }
    if (t === 'rep') return showReport(a.deep, { pkg: a.pkg, back: () => showApp(a, opts), onDone: opts.onDone });
    if (t === 'vt') { if (!S.settings.vtKey) return window.open(guiLink(a.sha256), '_blank'); try { const r = await vtFile(a.sha256, S.settings.vtKey); toast(r.found ? `VirusTotal: ${r.malicious}/${r.total} motor zararlı dedi` : 'VirusTotal’da kaydı yok (yaygın olmayan uygulama)', 4500); } catch (e) { toast(e.message, 4000); } return; }
    if (t === 'deep') {
      x.disabled = true; x.textContent = 'APK analiz ediliyor…';
      try { a.deep = await deepApk(a); showApp(a, opts); } catch (e) { toast('APK okunamadı: ' + e.message); x.disabled = false; }
    }
  });
}

export async function deepApk(a) {
  const bytes = await readNativeFile(a.sourceDir);
  const rep = await analyzeFile({ name: (a.label || a.pkg) + '.apk', path: a.sourceDir, bytes, hashes: a.sha256 ? { sha256: a.sha256, md5: a.md5, sha1: a.sha1 } : undefined, sideloaded: a.sideloaded, defaultSms: a.defaultSms });
  rep.source = 'app'; rep.pkg = a.pkg;
  return rep;
}

// ======================= Cihaz taraması =======================
export async function ensureStorage() {
  const st = await K.getStatus();
  if (st.allFiles) return true;
  return new Promise((res) => {
    const b = openSheet(`${sheetHead('Dosya erişimi gerekiyor')}<p class="muted">Depolamadaki tüm klasörleri (İndirilenler, WhatsApp belgeleri, arşivler…) tarayabilmem için Android’in <b>“Tüm dosyalara erişim”</b> iznine ihtiyacım var. Açılan ekranda <b>AlperKalkan</b>’ı bulup izni aç, sonra geri dön.</p><div class="notice" style="margin-top:10px">Dosyaların hiçbir yere gönderilmez; tarama tamamen telefonunda yapılır.</div><div class="list" style="margin-top:14px"><button class="btn btn-p btn-block" id="grant">İzni ver</button><button class="btn btn-g btn-block" id="appsOnly">Sadece uygulamaları tara</button></div>`, () => res(false));
    $('#grant', b).onclick = async () => { const r = await K.requestAllFiles(); closeSheet(); res(r.granted ? true : false); if (!r.granted) toast('İzin verilmedi; sadece uygulamalar taranacak'); };
    $('#appsOnly', b).onclick = () => { closeSheet(); res(false); };
  });
}

export async function runDeviceScan(mode = 'quick', { includeSystem = false, media = false } = {}) {
  const full = mode === 'full';
  let storage = await ensureStorage();
  const sc = scanner({ title: full ? 'Tam cihaz taraması' : 'Hızlı tarama', sub: full ? 'Tüm uygulamalar, tüm depolama ve arşivler taranıyor.' : 'Uygulamalar, İndirilenler ve mesajlaşma klasörleri taranıyor.', stages: ['Yüklü uygulamalar (imza + izinler)', 'Uygulama kodlarının derin analizi', storage ? (full ? 'Tüm depolama (özet + imza)' : 'İndirilenler ve mesaj klasörleri') : 'Depolama (izin verilmedi)', 'Şüpheli dosyaların derin analizi'] });
  let stopped = false; sc.onCancel(() => { stopped = true; K.cancel(); });
  const t0 = Date.now(); let threats = 0;
  // 1) uygulamalar
  sc.stage(0, 'run'); sc.set({ l1: 'Uygulama', l2: 'Dosya', pct: 0 });
  const l1 = on('appProgress', (e) => { sc.set({ c1: e.done, pct: e.done / e.total * 0.35, cur: e.label }); sc.blip(); });
  let apps = [];
  try { apps = (await K.listApps({ includeSystem: full ? includeSystem : false, hash: true })).apps; } catch (e) { toast('Uygulamalar okunamadı: ' + e.message); }
  l1.remove();
  for (const a of apps) { if (appScore(a) >= 40 && !isIgnored('app:' + a.pkg + ':' + (a.sha256 || a.versionCode))) { threats++; sc.blip(true); } }
  sc.set({ c1: apps.length, c3: threats }); sc.stage(0, 'done');
  // 2) derin APK analizi
  if (!stopped) {
    sc.stage(1, 'run');
    const deepList = apps.filter((a) => !a.system && (a.apkSize || 0) <= (full ? 150 : 100) * 1024 * 1024 && (full || a.sideloaded || a.score >= 15 || a.dbMatch));
    for (let i = 0; i < deepList.length && !stopped; i++) {
      const a = deepList[i]; sc.set({ cur: 'APK kodu: ' + a.label, pct: 0.35 + 0.2 * (i / Math.max(1, deepList.length)) });
      try { const before = appScore(a); a.deep = await deepApk(a); const after = appScore(a); if (after >= 40 && before < 40) { threats++; sc.blip(true); sc.set({ c3: threats }); } else sc.blip(); if (after >= 40) sc.feed(itemHtml({ icon: '⚠️', t: a.label, s: appFindings(a)[0]?.title || '', score: after })); } catch (e) { /* okunamadı */ }
      await tick();
    }
    sc.stage(1, 'done');
  }
  // 3) depolama
  let walk = null; const fileReps = [];
  if (!stopped && storage) {
    sc.stage(2, 'run'); sc.set({ pct: null, cur: 'Klasörler taranıyor…' });
    const l2 = on('storageProgress', (e) => { sc.set({ c2: e.files, cur: e.current, sub: `${fmt(e.bytes)} incelendi · ${num(e.candidates)} dosya derin analize ayrıldı` }); sc.blip(); if (e.hits > 0) sc.set({ c3: threats + e.hits }); });
    try { walk = await K.scanStorage({ mode: full ? 'full' : 'quick', deep: media }); } catch (e) { toast('Depolama taranamadı: ' + e.message); }
    l2.remove(); sc.stage(2, 'done');
  }
  // 4) aday dosyaların derin analizi
  if (!stopped && walk) {
    sc.stage(3, 'run');
    const list = [...(walk.hits || []).map((h) => Object.assign(h, { hit: true })), ...(walk.candidates || [])];
    for (let i = 0; i < list.length && !stopped; i++) {
      const f = list[i]; sc.set({ cur: f.path, pct: 0.6 + 0.4 * (i / Math.max(1, list.length)) });
      let rep;
      try {
        const bytes = f.size <= CFG.maxDeepBytes ? await readNativeFile(f.path) : null;
        if (bytes) rep = await analyzeFile({ name: f.name, path: f.path, bytes, size: f.size, hashes: f.sha256 ? { sha256: f.sha256, md5: f.md5, sha1: f.sha1 } : undefined });
      } catch (e) { /* */ }
      if (!rep && f.hit) rep = finalize({ name: f.name, path: f.path, size: f.size, hashes: { sha256: f.sha256, md5: f.md5, sha1: f.sha1 }, type: { label: 'Dosya' }, findings: [{ motor: 'sig', sev: 'kritik', title: 'Bilinen zararlı yazılım (imza eşleşmesi)', desc: 'Dosyanın özeti bilinen zararlı yazılım veritabanında kayıtlı.', fam: 'known' }], children: [], urls: [], meta: {} }, new Set(['sig']), performance.now());
      if (!rep) continue;
      rep.source = 'device';
      if (rep.score >= 15) fileReps.push(rep);
      if (rep.score >= 40 && !isIgnored('file:' + rep.hashes?.sha256)) { threats++; sc.blip(true); sc.set({ c3: threats }); sc.feed(itemHtml({ icon: '⚠️', t: f.name, s: rep.findings[0]?.title || '', score: rep.score })); } else sc.blip();
      if (i % 3 === 0) await tick();
    }
    sc.stage(3, 'done');
  }
  sc.set({ pct: 1 });
  await new Promise((r) => setTimeout(r, 500));
  sc.close();
  const res = { mode, time: Date.now(), duration: Date.now() - t0, apps, walk, fileReps, storage, stopped, includeSystem };
  S.lastDevice = res;
  const rec = deviceRecord(res);
  addHistory(rec); res.rec = rec;
  localStorage.setItem('ak_lastScan', String(Date.now()));
  showDeviceResult(res);
  return res;
}

function deviceRecord(res) {
  const riskyApps = res.apps.filter((a) => appScore(a) >= 15).sort((a, b) => appScore(b) - appScore(a));
  const threatsA = res.apps.filter((a) => appScore(a) >= 40 && !isIgnored('app:' + a.pkg + ':' + (a.sha256 || a.versionCode)));
  const threatsF = res.fileReps.filter((r) => r.score >= 40 && !isIgnored('file:' + r.hashes?.sha256));
  const score = combineScore([...threatsA, ...threatsF].map((x) => ({ sev: (x.score ?? appScore(x)) >= 70 ? 'kritik' : 'yüksek' })));
  return {
    kind: 'device', title: res.mode === 'full' ? 'Tam cihaz taraması' : 'Hızlı tarama', time: res.time, score, verdict: verdictOf(score), db: dbLabel(),
    summary: { apps: res.apps.length, files: res.walk?.files || 0, threats: threatsA.length + threatsF.length, suspicious: riskyApps.filter((a) => appScore(a) < 40).length + res.fileReps.filter((r) => r.score < 40).length, duration: res.duration, stopped: res.stopped },
    apps: riskyApps.slice(0, 80).map((a) => ({ pkg: a.pkg, label: a.label, score: appScore(a), sideloaded: a.sideloaded, findings: appFindings(a).map((f) => ({ sev: f.sev, title: f.title, desc: f.desc, fam: f.fam })) })),
    files: res.fileReps.sort((a, b) => b.score - a.score).slice(0, 80).map(compact)
  };
}

export async function showDeviceResult(res) {
  const rec = res.rec || deviceRecord(res);
  const threatsA = res.apps.filter((a) => appScore(a) >= 40 && !isIgnored('app:' + a.pkg + ':' + (a.sha256 || a.versionCode))).sort((a, b) => appScore(b) - appScore(a));
  const threatsF = res.fileReps.filter((r) => r.score >= 40 && !isIgnored('file:' + r.hashes?.sha256)).sort((a, b) => b.score - a.score);
  const lowA = res.apps.filter((a) => appScore(a) >= 15 && appScore(a) < 40).sort((a, b) => appScore(b) - appScore(a));
  const lowF = res.fileReps.filter((r) => r.score >= 15 && r.score < 40);
  await loadIcons([...threatsA, ...lowA].map((a) => a.pkg));
  const n = threatsA.length + threatsF.length;
  const b = openSheet(`${sheetHead(rec.title, dt(rec.time) + (res.stopped ? ' · yarıda durduruldu' : ''))}
  <div class="card glass ${n ? 'bg-danger' : 'bg-ok'}"><div class="rhead">${ring(n ? rec.score : 100, 104, 9, n ? 'var(--red)' : 'var(--mint)', n ? 'risk' : 'güvenli')}<div class="grow"><div class="verdict ${n ? 'v-danger' : 'v-ok'}">${n ? n + ' tehdit bulundu' : 'Tehdit bulunamadı'}</div><div class="muted small" style="margin-top:6px">${num(res.apps.length)} uygulama · ${num(res.walk?.files || 0)} dosya · ${fmt(res.walk?.bytes || 0)}<br>${Math.round(res.duration / 1000)} sn · ${esc(dbLabel())}</div></div></div></div>
  ${!res.storage ? '<div class="notice warn" style="margin-top:10px">Dosya erişim izni verilmediği için depolama taranmadı.</div>' : ''}
  ${res.walk?.skippedHash ? `<p class="tiny dim" style="margin:8px 2px">${num(res.walk.skippedHash)} büyük medya dosyasının sadece türü kontrol edildi (Ayarlar’dan “medyayı da özetle” seçilebilir).</p>` : ''}
  ${n ? `<div class="sec"><h3>Tehditler</h3><span class="muted small">Dokun ve işlem yap</span></div><div class="list">${threatsA.map((a) => itemHtml({ img: icon(a.pkg), icon: '📱', t: a.label, s: appFindings(a)[0]?.title || '', score: appScore(a), attrs: `data-app="${esc(a.pkg)}"` })).join('')}${threatsF.map((r, i) => itemHtml({ icon: '⚠️', t: r.name, s: r.findings[0]?.title || r.path, score: r.score, attrs: `data-tf="${i}"` })).join('')}</div>` : ''}
  ${lowA.length + lowF.length ? `<div class="sec"><h3>Dikkat edilmesi gerekenler</h3><span class="muted small">${lowA.length + lowF.length}</span></div><div class="list">${lowA.map((a) => itemHtml({ img: icon(a.pkg), icon: '📱', t: a.label, s: appFindings(a)[0]?.title || '', score: appScore(a), attrs: `data-app="${esc(a.pkg)}"` })).join('')}${lowF.map((r, i) => itemHtml({ icon: '📄', t: r.name, s: r.findings[0]?.title || '', score: r.score, attrs: `data-lf="${i}"` })).join('')}</div>` : ''}
  <div class="grid2" style="margin-top:16px"><button class="btn btn-g" id="exHtml">${ICON.dl} HTML rapor</button><button class="btn btn-g" id="exPdf">${ICON.file} PDF rapor</button></div>
  <button class="btn btn-g btn-block" id="allApps" style="margin-top:10px">Taranan tüm uygulamaları gör (${res.apps.length})</button>`);
  const refresh = () => { res.rec = deviceRecord(res); showDeviceResult(res); };
  $$('[data-app]', b).forEach((x) => x.onclick = () => { const a = res.apps.find((y) => y.pkg === x.dataset.app); showApp(a, { back: () => showDeviceResult(res), onDone: (k) => { if (k === 'uninstalled') res.apps = res.apps.filter((y) => y !== a); refresh(); } }); });
  $$('[data-tf]', b).forEach((x) => x.onclick = () => { const r = threatsF[+x.dataset.tf]; showReport(r, { path: r.path, back: () => showDeviceResult(res), onDone: () => { res.fileReps = res.fileReps.filter((y) => y !== r); refresh(); } }); });
  $$('[data-lf]', b).forEach((x) => x.onclick = () => { const r = lowF[+x.dataset.lf]; showReport(r, { path: r.path, back: () => showDeviceResult(res), onDone: () => { res.fileReps = res.fileReps.filter((y) => y !== r); refresh(); } }); });
  $('#exHtml', b).onclick = () => exportRec(rec, 'html'); $('#exPdf', b).onclick = () => exportRec(rec, 'pdf');
  $('#allApps', b).onclick = () => import('./tools.js').then((m) => m.showAuditor(res.apps, () => showDeviceResult(res)));
}
