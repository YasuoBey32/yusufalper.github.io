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
import { appClass, appRisk, isThreatApp, isTrusted, TRUST_LABEL, clsLabel } from './appclass.js';

// ======================= Tam ekran tarayıcı =======================
export function scanner({ title, sub, stages = [] }) {
  const el = $('#scanner');
  el.innerHTML = `<p class="eyebrow">AlperKalkan</p><h2>${esc(title)}</h2><p class="muted small center" id="scSub">${esc(sub || '')}</p>
  <div class="radar"><div class="ring r1"></div><div class="ring r2"></div><div class="ring r3"></div><div class="ring r4"></div><div class="cross"></div><div class="sweep"></div><div class="shield"><img src="icons/emblem.png" alt=""></div><div id="blips"></div></div>
  <div class="counters"><div class="counter"><b id="c1">0</b><small id="c1l">Uygulama</small></div><div class="counter"><b id="c2">0</b><small id="c2l">Dosya</small></div><div class="counter bad"><b id="c3">0</b><small>Tehdit</small></div><div class="counter"><b id="c4">0:00</b><small>Süre</small></div></div>
  <div class="progress indet" id="scProg"><b></b></div><div class="cur" id="scCur"></div>
  <div class="stages">${stages.map((s, i) => `<div class="stage" data-st="${i}"><i>${i + 1}</i><span>${esc(s)}</span><em class="sm" data-sm="${i}"></em></div>`).join('')}</div>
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
    meta(i, t) { const m = el.querySelector(`[data-sm="${i}"]`); if (m) m.textContent = t; },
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
  return `<button class="item" ${attrs}><span class="ico">${img ? `<img src="${esc(img)}" alt="">` : icon || '📄'}</span><span class="grow"><div class="t">${esc(t)}</div><div class="s">${esc(s || '')}</div></span>${score == null ? '' : `<span class="badge ${k}">${score}</span>`}</button>`;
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
  ${fams.length ? `<div class="sec"><h3>Tehdit türü</h3></div>${fams.map((f) => { const e = famInfo(f); return e ? `<button class="item" data-fam="${esc(f)}"><span class="ico">${e.icon}</span><span class="grow"><div class="t">${esc(e.name)}</div><div class="s">Ne yapmalı? Ansiklopedide aç</div></span></button>` : ''; }).join('')}` : ''}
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

export function appScore(a) { return appRisk(a); }
export function appFindings(a) {
  const seen = new Set(); const out = [];
  const src = [...(a.findings || []), ...((a.deep && a.deep.findings) || []).filter((f) => f.sev !== 'bilgi' || isTrusted(a)), ...(a.privacy || [])];
  for (const f of src) { if (seen.has(f.title)) continue; seen.add(f.title); out.push(f); }
  const R = { kritik: 4, yüksek: 3, orta: 2, düşük: 1, bilgi: 0 };
  return out.sort((x, y) => R[y.sev] - R[x.sev]);
}

export async function showApp(a, opts = {}) {
  await loadIcons([a.pkg]);
  const sc = appScore(a), fs = appFindings(a);
  const cats = {}; const R = rules();
  for (const p of a.permissions || []) { const inf = permInfo(p); if (!inf) continue; (cats[inf.cat] = cats[inf.cat] || []).push({ p, inf, g: (a.granted || []).includes(p) }); }
  const inst = a.installer ? ({ 'com.android.vending': 'Google Play Store', 'com.sec.android.app.samsungapps': 'Galaxy Store', 'com.huawei.appmarket': 'Huawei AppGallery', 'com.xiaomi.market': 'Xiaomi GetApps' }[a.installer] || a.installer) : (a.system ? 'Sistem' : 'Bilinmiyor (dışarıdan yüklenmiş)');
  const cls = appClass(a);
  const ignKey = 'app:' + a.pkg + ':' + (a.sha256 || a.versionCode);
  const b = openSheet(`${sheetHead(a.label, esc(a.pkg))}
  <div class="card glass ${cls === 'threat' ? 'bg-danger' : cls === 'review' ? 'bg-warn' : 'bg-ok'}"><div class="rhead">${cls === 'threat' || cls === 'review' ? ring(sc) : ring(100, 104, 9, 'var(--mint)', 'güvenli')}<div class="grow"><div class="row"><span class="ico" style="width:40px;height:40px;border-radius:12px;overflow:hidden;background:var(--card2)">${icon(a.pkg) ? `<img src="${icon(a.pkg)}" width="40" height="40">` : ''}</span><div class="verdict v-${cls === 'threat' ? 'danger' : cls === 'review' ? 'warn' : 'ok'}">${cls === 'threat' ? 'Tehdit' : cls === 'review' ? 'İncelenmeli' : 'Güvenli'}</div></div>
  <div class="muted small" style="margin-top:6px">Sürüm ${esc(a.versionName)} · ${fmt(a.apkSize || 0)}<br>Kaynak: ${esc(inst)}${a.sideloaded ? ' ⚠' : ''}<br><span class="trustchip tc-${esc(a.trust || 'none')}">${isTrusted(a) ? '✓ ' : ''}${esc(a.trustLabel || TRUST_LABEL[a.trust] || '')}</span><br>Yüklenme: ${a.firstInstall ? new Date(a.firstInstall).toLocaleDateString('tr-TR') : '-'}</div></div></div></div>
  ${a.dbMatch ? '<div class="notice warn" style="margin-top:10px">Bu uygulamanın APK dosyası bilinen zararlı yazılım veritabanında kayıtlı.</div>' : ''}
  <div class="row wrap" style="gap:6px;margin-top:10px">${a.accessibilityEnabled ? '<span class="chip" style="color:#ff8692">Erişilebilirlik AÇIK</span>' : ''}${a.adminActive ? '<span class="chip" style="color:#ffc65a">Cihaz yöneticisi</span>' : ''}${a.notifListenerEnabled ? '<span class="chip" style="color:#ffc65a">Bildirim okuyor</span>' : ''}${a.canInstallUnknown ? '<span class="chip" style="color:#ffc65a">APK yükleyebilir</span>' : ''}${!a.hasLauncher && !a.system ? '<span class="chip">Simgesi gizli</span>' : ''}${a.system ? '<span class="chip">Sistem</span>' : ''}${a.debuggable ? '<span class="chip">debuggable</span>' : ''}</div>
  ${cls === 'privacy' ? '<div class="notice" style="margin-top:10px">Bu uygulama güvenilir bir kaynaktan geliyor; tehdit değil. Aşağıdakiler sadece hassas verilere erişimi hakkında bilgi.</div>' : ''}
  <div class="sec"><h3>${cls === 'privacy' ? 'Gizlilik · riskli izinler' : 'Bulgular'}</h3><span class="muted small">${clsLabel(cls)}</span></div>${fs.length ? fs.map(findHtml).join('') : '<div class="find"><b>Sorun bulunmadı</b><p>İmza kontrolü ve izin analizi temiz.</p></div>'}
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
  const rep = await analyzeFile({ name: (a.label || a.pkg) + '.apk', path: a.sourceDir, bytes, hashes: a.sha256 ? { sha256: a.sha256, md5: a.md5, sha1: a.sha1 } : undefined, sideloaded: a.sideloaded, defaultSms: a.defaultSms, trusted: isTrusted(a) || a.trust === 'store' });
  rep.source = 'app'; rep.pkg = a.pkg;
  return rep;
}

// ======================= Cihaz taraması =======================
// Depolama izni: ayar sayfasını aç, uygulamaya geri dönülünce (resume) yeniden kontrol et.
export function waitResume(timeout = 120000) {
  return new Promise((res) => {
    let done = false; const fin = () => { if (done) return; done = true; document.removeEventListener('visibilitychange', h); res(); };
    const h = () => { if (document.visibilityState === 'visible') setTimeout(fin, 450); };
    document.addEventListener('visibilitychange', h); setTimeout(fin, timeout);
  });
}
export async function grantAllFiles() {
  let st = await K.getStatus(); if (st.allFiles) return true;
  const r = await (K.openAllFilesSettings ? K.openAllFilesSettings() : K.requestAllFiles());
  if (r && r.granted) return true;
  await waitResume();
  st = await K.getStatus(); S.status = st;
  return !!st.allFiles;
}
export async function ensureStorage() {
  const st = await K.getStatus(); S.status = st;
  if (st.allFiles) return true;
  return new Promise((res) => {
    let settled = false; const done = (v) => { if (settled) return; settled = true; res(v); };
    const b = openSheet(`${sheetHead('Depolama taraması için izin gerekli')}
    <div class="permhero"><span class="pi">📁</span><div><b>Tüm dosyalara erişim</b><span>İndirilenler, WhatsApp/Telegram belgeleri, arşivler ve SD kart</span></div></div>
    <p class="muted">Tam taramada telefonundaki <b>bütün dosyaları</b> imza veritabanıyla karşılaştırıp şüpheli APK, belge ve arşivleri derin analiz ederim. Android bunun için <b>“Tüm dosyalara erişim”</b> iznini istiyor.</p>
    <ol class="steps"><li><b>Ayarları aç</b>’a dokun.</li><li>Açılan ekranda <b>AlperKalkan</b> için <b>“Tüm dosyalara erişime izin ver”</b> anahtarını aç.</li><li>Geri tuşuyla uygulamaya dön; izin otomatik kontrol edilir.</li></ol>
    <div class="notice" style="margin-top:10px">🔒 Dosyaların hiçbir yere gönderilmez; tarama tamamen telefonunda yapılır.</div>
    <div class="list" style="margin-top:14px"><button class="btn btn-p btn-block" id="grant">Ayarları aç</button><button class="btn btn-g btn-block" id="recheck">İzni verdim, kontrol et</button><button class="btn btn-g btn-block" id="appsOnly">Depolama olmadan devam et</button></div>`, () => done(false));
    $('#grant', b).onclick = async () => { const ok = await grantAllFiles(); if (ok) { toast('Dosya erişimi verildi ✓'); closeSheet(); done(true); } else toast('İzin hâlâ kapalı. Anahtarı açıp geri dön.', 3500); };
    $('#recheck', b).onclick = async () => { const s2 = await K.getStatus(); S.status = s2; if (s2.allFiles) { toast('Dosya erişimi verildi ✓'); closeSheet(); done(true); } else toast('İzin henüz verilmemiş', 2500); };
    $('#appsOnly', b).onclick = () => { closeSheet(); done(false); };
  });
}

function fmtDur(ms) { const s = Math.round(ms / 1000); return s < 60 ? s + ' sn' : Math.floor(s / 60) + ' dk ' + (s % 60) + ' sn'; }

export async function runDeviceScan(mode = 'quick', { media = false } = {}) {
  const full = mode === 'full';
  const storage = await ensureStorage();
  const sc = scanner({
    title: full ? 'Tam cihaz taraması' : 'Hızlı tarama',
    sub: full ? 'Uygulamalar, sistem bileşenleri, tüm depolama ve arşivlerin içi taranıyor.' : 'Uygulamalar, sistem ayarları, İndirilenler ve mesajlaşma klasörleri taranıyor.',
    stages: ['Yüklü uygulamalar · imza, güven ve izin analizi', 'Sistem bileşenleri ve cihaz güvenliği', storage ? (full ? 'Depolama dosyaları · tüm klasörler, SD kart' : 'Depolama · İndirilenler ve mesaj klasörleri') : 'Depolama (dosya erişimi verilmedi)', 'Arşivler, APK’lar ve belgelerin derin analizi']
  });
  let stopped = false; sc.onCancel(() => { stopped = true; K.cancel(); });
  const t0 = Date.now(); let threats = 0; const steps = [];
  const stageT = () => { const t = Date.now(); return () => Date.now() - t; };
  // 1) kullanıcı uygulamaları
  let el = stageT();
  sc.stage(0, 'run'); sc.set({ l1: 'Uygulama', l2: 'Dosya', pct: 0, sub: 'Uygulama listesi ve imza sertifikaları okunuyor…' });
  const l1 = on('appProgress', (e) => { sc.set({ c1: e.done, c3: threats + (e.threats || 0), pct: e.done / e.total * 0.3, cur: e.label + ' · ' + e.pkg, sub: `${e.done}/${e.total} uygulama · ${e.hashed || 0} özet alındı · ${e.cached || 0} önbellekten` }); sc.meta(0, `${e.done}/${e.total}`); sc.blip(e.threats > threats); });
  let apps = [], appMeta = {};
  try { const r = await K.listApps({ includeSystem: false, hash: true, threads: 4 }); apps = r.apps; appMeta = r; } catch (e) { toast('Uygulamalar okunamadı: ' + e.message); }
  l1.remove();
  // mağaza dışı ve güvenilmeyen uygulamaların APK kodunu derin analiz et
  const deepList = apps.filter((a) => !isTrusted(a) && a.sideloaded && (a.apkSize || 0) <= 120 * 1024 * 1024);
  for (let i = 0; i < deepList.length && !stopped; i++) {
    const a = deepList[i]; sc.set({ cur: 'APK kodu: ' + a.label, sub: `Mağaza dışı uygulamaların kodu inceleniyor (${i + 1}/${deepList.length})`, pct: 0.3 + 0.08 * (i / deepList.length) });
    try { a.deep = await deepApk(a); } catch (e) { /* okunamadı */ }
    sc.blip(); await tick();
  }
  for (const a of apps) if (isThreatApp(a) && !isIgnored('app:' + a.pkg + ':' + (a.sha256 || a.versionCode))) { threats++; sc.feed(itemHtml({ icon: '⚠️', t: a.label, s: appFindings(a)[0]?.title || '', score: appRisk(a) })); }
  sc.set({ c1: apps.length, c3: threats }); sc.meta(0, `${apps.length} · ${fmtDur(el())}`); sc.stage(0, 'done');
  steps.push({ t: 'Yüklü uygulamalar', d: `${apps.length} uygulama · ${appMeta.hashed || 0} APK özeti alındı, ${appMeta.cached || 0} önbellekten · ${deepList.length} mağaza dışı uygulamanın kodu incelendi`, ms: el() });
  // 2) sistem
  let sys = [], dev = null; el = stageT();
  if (!stopped) {
    sc.stage(1, 'run'); sc.set({ sub: 'Ön yüklü sistem uygulamaları ve platform imzaları doğrulanıyor…', cur: 'Sistem bileşenleri' });
    const l2 = on('appProgress', (e) => { sc.set({ cur: e.label + ' · ' + e.pkg, pct: 0.38 + 0.1 * e.done / e.total }); sc.meta(1, `${e.done}/${e.total}`); sc.blip(); });
    try { sys = (await K.listApps({ onlySystem: true, hash: false, threads: 4 })).apps; } catch (e) { /* */ }
    l2.remove();
    sc.set({ cur: 'Ekran kilidi, root, hata ayıklama, güvenlik yaması…' });
    try { dev = await K.deviceSecurity(); localStorage.setItem('ak_dev', JSON.stringify({ t: Date.now(), bad: dev.bad, warn: dev.warn, score: dev.score, lock: (dev.items.find((x) => x.id === 'lock') || {}).status })); } catch (e) { /* */ }
    sc.set({ c1: apps.length + sys.length }); sc.meta(1, `${sys.length} · ${fmtDur(el())}`); sc.stage(1, 'done');
    steps.push({ t: 'Sistem bileşenleri ve cihaz güvenliği', d: `${sys.length} ön yüklü bileşen doğrulandı (hiçbiri tehdit sayılmaz)${dev ? ` · ${dev.items.length} cihaz kontrolü: ${dev.bad} kritik, ${dev.warn} uyarı` : ''}`, ms: el() });
  }
  // 3) depolama
  let walk = null; const fileReps = []; el = stageT();
  if (!stopped && storage) {
    sc.stage(2, 'run'); sc.set({ pct: null, cur: 'Klasörler taranıyor…', sub: 'Her dosyanın parmak izi imza veritabanıyla karşılaştırılıyor' });
    const l3 = on('storageProgress', (e) => { sc.set({ c2: e.files, cur: e.current, sub: `${fmt(e.bytes)} incelendi · ${num(e.candidates)} dosya derin analize ayrıldı` }); sc.meta(2, num(e.files)); sc.blip(e.hits > 0); if (e.hits > 0) sc.set({ c3: threats + e.hits }); });
    try { walk = await K.scanStorage({ mode: full ? 'full' : 'quick', deep: media }); } catch (e) { toast('Depolama taranamadı: ' + e.message); }
    l3.remove(); sc.meta(2, `${num(walk?.files || 0)} · ${fmtDur(el())}`); sc.stage(2, 'done');
    if (walk) steps.push({ t: 'Depolama dosyaları', d: `${num(walk.files)} dosya · ${num(walk.dirs || 0)} klasör · ${fmt(walk.bytes)} · ${(walk.hits || []).length} imza eşleşmesi`, ms: el() });
  } else if (!storage) { sc.stage(2, 'done'); steps.push({ t: 'Depolama dosyaları', d: 'Dosya erişim izni verilmediği için atlandı', ms: 0, skip: true }); }
  // 4) arşiv / derin analiz
  el = stageT(); let deepN = 0, archives = 0, inner = 0;
  if (!stopped && walk) {
    sc.stage(3, 'run');
    const list = [...(walk.hits || []).map((h) => Object.assign(h, { hit: true })), ...(walk.candidates || [])];
    for (let i = 0; i < list.length && !stopped; i++) {
      const f = list[i]; sc.set({ cur: f.path, pct: 0.55 + 0.45 * (i / Math.max(1, list.length)), sub: `${i + 1}/${list.length} dosya · ${archives} arşiv açıldı · ${inner} iç dosya` }); sc.meta(3, `${i + 1}/${list.length}`);
      let rep;
      try {
        const bytes = f.size <= CFG.maxDeepBytes ? await readNativeFile(f.path) : null;
        if (bytes) rep = await analyzeFile({ name: f.name, path: f.path, bytes, size: f.size, hashes: f.sha256 ? { sha256: f.sha256, md5: f.md5, sha1: f.sha1 } : undefined, onChild: () => { inner++; } });
      } catch (e) { /* */ }
      if (!rep && f.hit) rep = finalize({ name: f.name, path: f.path, size: f.size, hashes: { sha256: f.sha256, md5: f.md5, sha1: f.sha1 }, type: { label: 'Dosya' }, findings: [{ motor: 'sig', sev: 'kritik', title: 'Bilinen zararlı yazılım (imza eşleşmesi)', desc: 'Dosyanın özeti bilinen zararlı yazılım veritabanında kayıtlı.', fam: 'known' }], children: [], urls: [], meta: {} }, new Set(['sig']), performance.now());
      if (!rep) continue;
      deepN++; if (rep.children && rep.children.length) archives++;
      rep.source = 'device';
      if (rep.score >= 15) fileReps.push(rep);
      if (rep.score >= 40 && !isIgnored('file:' + rep.hashes?.sha256)) { threats++; sc.blip(true); sc.set({ c3: threats }); sc.feed(itemHtml({ icon: '⚠️', t: f.name, s: rep.findings[0]?.title || '', score: rep.score })); } else sc.blip();
      if (i % 3 === 0) await tick();
    }
    sc.meta(3, `${deepN} · ${fmtDur(el())}`); sc.stage(3, 'done');
    steps.push({ t: 'Arşivler ve derin analiz', d: `${deepN} dosya 13 motorla incelendi · ${archives} arşivin içi açıldı (${inner} iç dosya)`, ms: el() });
  } else sc.stage(3, 'done');
  sc.set({ pct: 1 });
  await new Promise((r) => setTimeout(r, 500));
  sc.close();
  const res = { mode, time: Date.now(), duration: Date.now() - t0, apps, sys, dev, walk, fileReps, storage, stopped, steps, appMeta };
  S.lastDevice = res;
  const rec = deviceRecord(res);
  addHistory(rec); res.rec = rec;
  localStorage.setItem('ak_lastScan', String(Date.now()));
  localStorage.setItem('ak_lastThreats', String(rec.summary.threats));
  showDeviceResult(res);
  return res;
}

function threatLists(res) {
  const ign = (a) => isIgnored('app:' + a.pkg + ':' + (a.sha256 || a.versionCode));
  const threatsA = res.apps.filter((a) => isThreatApp(a) && !ign(a)).sort((a, b) => appRisk(b) - appRisk(a));
  const reviewA = res.apps.filter((a) => appClass(a) === 'review' && !ign(a)).sort((a, b) => appRisk(b) - appRisk(a));
  const privacyA = res.apps.filter((a) => appClass(a) === 'privacy').sort((a, b) => (b.permRisk || 0) - (a.permRisk || 0));
  const threatsF = res.fileReps.filter((r) => r.score >= 40 && !isIgnored('file:' + r.hashes?.sha256)).sort((a, b) => b.score - a.score);
  const lowF = res.fileReps.filter((r) => r.score >= 15 && r.score < 40);
  return { threatsA, reviewA, privacyA, threatsF, lowF };
}

function deviceRecord(res) {
  const L = threatLists(res);
  const score = combineScore([...L.threatsA.map((a) => ({ sev: appRisk(a) >= 90 ? 'kritik' : 'yüksek' })), ...L.threatsF.map((x) => ({ sev: x.score >= 70 ? 'kritik' : 'yüksek' }))]);
  const trustCount = {}; for (const a of [...res.apps, ...(res.sys || [])]) trustCount[a.trust || 'none'] = (trustCount[a.trust || 'none'] || 0) + 1;
  return {
    kind: 'device', title: res.mode === 'full' ? 'Tam cihaz taraması' : 'Hızlı tarama', time: res.time, score, verdict: verdictOf(score), db: dbLabel(),
    summary: { apps: res.apps.length, system: (res.sys || []).length, files: res.walk?.files || 0, bytes: res.walk?.bytes || 0, threats: L.threatsA.length + L.threatsF.length, suspicious: L.reviewA.length + L.lowF.length, privacy: L.privacyA.length, duration: res.duration, stopped: res.stopped, storage: res.storage, trust: trustCount, devBad: res.dev?.bad || 0, devWarn: res.dev?.warn || 0 },
    steps: res.steps || [],
    apps: [...L.threatsA, ...L.reviewA].slice(0, 80).map((a) => ({ pkg: a.pkg, label: a.label, score: appRisk(a), cls: appClass(a), trust: a.trustLabel, sideloaded: a.sideloaded, findings: appFindings(a).map((f) => ({ sev: f.sev, title: f.title, desc: f.desc, fam: f.fam })) })),
    privacy: L.privacyA.slice(0, 80).map((a) => ({ pkg: a.pkg, label: a.label, trust: a.trustLabel, reasons: (a.privacy || []).map((f) => f.title) })),
    files: res.fileReps.sort((a, b) => b.score - a.score).slice(0, 80).map(compact)
  };
}

export async function showDeviceResult(res) {
  const rec = res.rec || deviceRecord(res);
  const { threatsA, reviewA, privacyA, threatsF, lowF } = threatLists(res);
  await loadIcons([...threatsA, ...reviewA, ...privacyA.slice(0, 40)].map((a) => a.pkg));
  const n = threatsA.length + threatsF.length, sm = rec.summary;
  const tc = sm.trust || {};
  const devItems = (res.dev?.items || []).filter((x) => x.status === 'bad' || x.status === 'warn');
  const b = openSheet(`${sheetHead(rec.title, dt(rec.time) + (res.stopped ? ' · yarıda durduruldu' : ''))}
  <div class="card glass ${n ? 'bg-danger' : 'bg-ok'}"><div class="rhead">${ring(n ? rec.score : 100, 104, 9, n ? 'var(--red)' : 'var(--mint)', n ? 'risk' : 'güvenli')}<div class="grow"><div class="verdict ${n ? 'v-danger' : 'v-ok'}">${n ? n + ' tehdit bulundu' : 'Tehdit bulunamadı'}</div><div class="muted small" style="margin-top:6px">${n ? 'Aşağıdaki tehditleri kaldır veya karantinaya al.' : 'Yüklü uygulamalarda ve taranan dosyalarda bilinen veya güçlü göstergeli zararlı yazılım yok.'}</div></div></div></div>
  <div class="sumgrid">
    <div><b>${num(sm.apps)}</b><small>Uygulama</small></div><div><b>${num(sm.system || 0)}</b><small>Sistem bileşeni</small></div>
    <div><b>${num(sm.files)}</b><small>Dosya</small></div><div><b>${fmt(sm.bytes || 0)}</b><small>İncelenen veri</small></div>
    <div><b class="${n ? 'v-danger' : 'v-ok'}">${n}</b><small>Tehdit</small></div><div><b>${fmtDur(sm.duration)}</b><small>Süre</small></div>
  </div>
  ${!res.storage ? `<div class="notice warn" style="margin-top:10px">Dosya erişim izni verilmediği için depolama taranmadı.<br><button class="btn btn-p btn-sm" id="grantSt" style="margin-top:8px">İzni ver ve depolamayı tara</button></div>` : ''}
  ${n ? `<div class="sec"><h3>Tehditler</h3><span class="muted small">Dokun ve işlem yap</span></div><div class="list">${threatsA.map((a) => itemHtml({ img: icon(a.pkg), icon: '📱', t: a.label, s: appFindings(a)[0]?.title || '', score: appRisk(a), attrs: `data-app="${esc(a.pkg)}"` })).join('')}${threatsF.map((r, i) => itemHtml({ icon: '⚠️', t: r.name, s: r.findings[0]?.title || r.path, score: r.score, attrs: `data-tf="${i}"` })).join('')}</div>` : ''}
  ${reviewA.length + lowF.length ? `<div class="sec"><h3>İncelemeni önerdiklerim</h3><span class="muted small">Tehdit sayılmaz</span></div><p class="tiny dim" style="margin:-4px 2px 8px">Mağaza dışından gelen ve hassas izin isteyen uygulamalar ile düşük riskli dosyalar. Tanıyorsan sorun yok.</p><div class="list">${reviewA.map((a) => itemHtml({ img: icon(a.pkg), icon: '📱', t: a.label, s: (appFindings(a)[0]?.title || '') + ' · ' + (a.trustLabel || ''), score: appRisk(a), attrs: `data-app="${esc(a.pkg)}"` })).join('')}${lowF.map((r, i) => itemHtml({ icon: '📄', t: r.name, s: r.findings[0]?.title || '', score: r.score, attrs: `data-lf="${i}"` })).join('')}</div>` : ''}
  ${privacyA.length ? `<div class="sec"><h3>Gizlilik · riskli izinler</h3><span class="muted small">${privacyA.length} uygulama · bilgi</span></div><p class="tiny dim" style="margin:-4px 2px 8px">Bunlar güvenilir kaynaklardan (sistem, üretici, resmi mağaza) gelen uygulamalar; tehdit değiller. Sadece hassas verilere erişebildikleri için listeleniyorlar.</p><div class="list">${privacyA.slice(0, 40).map((a) => itemHtml({ img: icon(a.pkg), icon: '🔐', t: a.label, s: (a.privacy || []).map((f) => f.title).slice(0, 2).join(' · ') + ' — ' + (TRUST_LABEL[a.trust] || ''), attrs: `data-app="${esc(a.pkg)}"` })).join('')}</div>${privacyA.length > 40 ? `<p class="tiny dim">+${privacyA.length - 40} uygulama daha (İzin denetçisinde)</p>` : ''}` : ''}
  ${devItems.length ? `<div class="sec"><h3>Cihaz ayarları</h3><span class="muted small">${sm.devBad} kritik · ${sm.devWarn} uyarı</span></div><div class="list">${devItems.map((it) => `<div class="tip ${it.status === 'bad' ? 'bad' : ''}"><span class="dot">${it.status === 'bad' ? '✕' : '!'}</span><div class="grow"><b>${esc(it.title)}</b><span>${esc(it.detail)}</span></div>${it.action ? `<button class="btn btn-g btn-sm" data-act="${esc(it.action)}">Aç</button>` : ''}</div>`).join('')}</div>` : ''}
  <div class="sec"><h3>Tarama adımları</h3></div>
  <div class="card steplist">${(rec.steps || []).map((st) => `<div class="stp ${st.skip ? 'skip' : ''}"><i>${st.skip ? '–' : '✓'}</i><div class="grow"><b>${esc(st.t)}</b><span>${esc(st.d)}</span></div><em>${st.ms ? fmtDur(st.ms) : ''}</em></div>`).join('')}</div>
  <div class="sec"><h3>Güven dağılımı</h3></div>
  <div class="card"><div class="trustbar">${['platform', 'system', 'vendor', 'known', 'store', 'none'].filter((k) => tc[k]).map((k) => `<span class="tb-${k}" style="flex:${tc[k]}" title="${TRUST_LABEL[k]}"></span>`).join('')}</div><div class="trustlegend">${['platform', 'system', 'vendor', 'known', 'store', 'none'].filter((k) => tc[k]).map((k) => `<span><i class="tb-${k}"></i>${TRUST_LABEL[k]} <b>${tc[k]}</b></span>`).join('')}</div><p class="tiny dim" style="margin:8px 0 0">${esc(dbLabel())} · Tehdit sayılan: imza eşleşmesi veya güvenilmeyen kaynaktan gelen uygulamada birlikte görülen güçlü zararlı göstergeleri.</p></div>
  <div class="grid2" style="margin-top:16px"><button class="btn btn-g" id="exHtml">${ICON.dl} HTML rapor</button><button class="btn btn-g" id="exPdf">${ICON.file} PDF rapor</button></div>
  <button class="btn btn-g btn-block" id="allApps" style="margin-top:10px">Taranan tüm uygulamaları gör (${res.apps.length})</button>`);
  const refresh = () => { res.rec = deviceRecord(res); showDeviceResult(res); };
  $$('[data-app]', b).forEach((x) => x.onclick = () => { const a = res.apps.find((y) => y.pkg === x.dataset.app); showApp(a, { back: () => showDeviceResult(res), onDone: (k) => { if (k === 'uninstalled') res.apps = res.apps.filter((y) => y !== a); refresh(); } }); });
  $$('[data-tf]', b).forEach((x) => x.onclick = () => { const r = threatsF[+x.dataset.tf]; showReport(r, { path: r.path, back: () => showDeviceResult(res), onDone: () => { res.fileReps = res.fileReps.filter((y) => y !== r); refresh(); } }); });
  $$('[data-lf]', b).forEach((x) => x.onclick = () => { const r = lowF[+x.dataset.lf]; showReport(r, { path: r.path, back: () => showDeviceResult(res), onDone: () => { res.fileReps = res.fileReps.filter((y) => y !== r); refresh(); } }); });
  $$('[data-act]', b).forEach((x) => x.onclick = () => K.openSettings({ target: x.dataset.act }));
  if ($('#grantSt', b)) $('#grantSt', b).onclick = async () => { const ok = await grantAllFiles(); if (ok) { closeSheet(); runDeviceScan(res.mode); } else toast('İzin verilmedi'); };
  $('#exHtml', b).onclick = () => exportRec(rec, 'html'); $('#exPdf', b).onclick = () => exportRec(rec, 'pdf');
  $('#allApps', b).onclick = () => import('./tools.js').then((m) => m.showAuditor(res.apps, () => showDeviceResult(res)));
}
