// AlperKalkan tarama motorları. Her motor dosyayı bağımsız inceler; sonuç VirusTotal tarzı "X/Y motor" raporudur.
import { hashAll } from './hash.js';
import { lookupHashes, dbLoaded, lookupDomain } from './db.js';
import { parseAxml, summarizeManifest } from './axml.js';
import { dexStrings } from './dex.js';
import { isOle, readCfb, extractVba } from './ole.js';
import { evalPerms, strongHeuristic } from './rules.js';
import { checkUrl, extractUrls, combineScore, verdictOf, registrable } from './urlcheck.js';

const fflate = () => globalThis.fflate;
export const MOTORS = [
  { id: 'sig', name: 'Kalkan İmza', d: 'SHA-256 ile 140 bini aşkın bilinen zararlı dosya veritabanında arama' },
  { id: 'sig2', name: 'Kalkan İmza+', d: 'MD5 ve SHA-1 ile ek imza listeleri' },
  { id: 'eicar', name: 'EICAR Test', d: 'Antivirüs test dosyası tanıma' },
  { id: 'type', name: 'Tür ve Uzantı', d: 'Gerçek dosya türü, çift uzantı, gizlenmiş uzantı' },
  { id: 'apk', name: 'APK İzin Analizi', d: 'AndroidManifest izin ve bileşen kombinasyonları' },
  { id: 'apkx', name: 'APK Yapı ve Kod', d: 'DEX kodundaki API’ler, paketleyiciler, gömülü yükler, imza' },
  { id: 'pe', name: 'PE / EXE Analizi', d: 'Windows çalıştırılabilir başlıkları, bölümler ve içe aktarımlar' },
  { id: 'macro', name: 'Makro Analizi', d: 'Office VBA makroları, otomatik çalışma, uzak şablon, DDE' },
  { id: 'pdf', name: 'PDF Analizi', d: 'JavaScript, otomatik eylem, gömülü dosya, dış komut' },
  { id: 'script', name: 'Betik Analizi', d: 'PowerShell, JS, VBS, BAT gizleme ve indirme kalıpları' },
  { id: 'archive', name: 'Arşiv Tarayıcı', d: 'ZIP içindeki dosyaları tek tek tarar; şifreli/bomba arşiv kontrolü' },
  { id: 'entropy', name: 'Entropi', d: 'Şifrelenmiş/paketlenmiş içerik tespiti' },
  { id: 'url', name: 'Gömülü Bağlantılar', d: 'Dosya içindeki adresleri zararlı alan listesinde arar' }
];
const MOTOR_NAME = Object.fromEntries(MOTORS.map((m) => [m.id, m.name]));
const SEV_RANK = { bilgi: 0, düşük: 1, orta: 2, yüksek: 3, kritik: 4 };
const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
const EXEC_EXT = new Set(['exe', 'scr', 'com', 'pif', 'bat', 'cmd', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'wsh', 'hta', 'ps1', 'msi', 'jar', 'apk', 'lnk', 'cpl', 'dll', 'reg', 'iso', 'xapk', 'apks', 'sh', 'elf', 'appx', 'msix', 'gadget', 'inf', 'scf', 'url', 'chm']);
const DOC_EXT = new Set(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'jpg', 'jpeg', 'png', 'gif', 'txt', 'mp3', 'mp4', 'rtf', 'odt', 'csv', 'zip', 'rar', 'webp', 'heic', 'mov', 'avi']);
const TEXT_EXT = new Set(['txt', 'js', 'mjs', 'vbs', 'vbe', 'ps1', 'psm1', 'bat', 'cmd', 'sh', 'py', 'pl', 'rb', 'php', 'hta', 'html', 'htm', 'svg', 'xml', 'wsf', 'jse', 'json', 'csv', 'reg', 'inf', 'url', 'desktop', 'lua', 'ini', 'cfg', 'md', 'xhtml', 'shtml', 'eml', 'mht', 'mhtml']);

function ext(name) { const m = /\.([A-Za-z0-9]{1,6})$/.exec(name || ''); return m ? m[1].toLowerCase() : ''; }
function startsWith(u8, arr, off = 0) { for (let i = 0; i < arr.length; i++) if (u8[off + i] !== arr[i]) return false; return true; }
function ascii(u8, max = 4 * 1024 * 1024) { const n = Math.min(u8.length, max); let s = ''; const CH = 65536; for (let i = 0; i < n; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, Math.min(n, i + CH))); return s; }
function decodeText(u8, max = 8 * 1024 * 1024) {
  const b = u8.subarray(0, Math.min(u8.length, max));
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  return new TextDecoder('utf-8', { fatal: false }).decode(b);
}
function isMostlyText(u8) {
  const n = Math.min(u8.length, 4096); if (!n) return false;
  if ((u8[0] === 0xff && u8[1] === 0xfe) || (u8[0] === 0xfe && u8[1] === 0xff)) return true;
  let bad = 0; for (let i = 0; i < n; i++) { const c = u8[i]; if (c === 0) return false; if (c < 9 || (c > 13 && c < 32)) bad++; }
  return bad / n < 0.02;
}
export function entropy(u8, max = 8 * 1024 * 1024) {
  const n = Math.min(u8.length, max); if (!n) return 0;
  const f = new Uint32Array(256); for (let i = 0; i < n; i++) f[u8[i]]++;
  let e = 0; for (let i = 0; i < 256; i++) if (f[i]) { const p = f[i] / n; e -= p * Math.log2(p); }
  return e;
}

export function detectType(u8, name) {
  const e = ext(name);
  if (u8.length >= 4 && startsWith(u8, [0x50, 0x4b, 0x03, 0x04]) || startsWith(u8, [0x50, 0x4b, 0x05, 0x06])) return { t: 'zip', label: 'ZIP arşivi' };
  if (startsWith(u8, [0x4d, 0x5a])) return { t: 'pe', label: 'Windows çalıştırılabilir (PE)' };
  if (startsWith(u8, [0x7f, 0x45, 0x4c, 0x46])) return { t: 'elf', label: 'Linux/Android çalıştırılabilir (ELF)' };
  if (startsWith(u8, [0x64, 0x65, 0x78, 0x0a])) return { t: 'dex', label: 'Android DEX kodu' };
  if (isOle(u8)) return { t: 'ole', label: 'OLE2 belge (Office 97-2003 / MSI)' };
  const head = ascii(u8.subarray(0, 1024));
  if (head.indexOf('%PDF-') >= 0 && head.indexOf('%PDF-') < 1024) return { t: 'pdf', label: 'PDF belgesi' };
  if (head.startsWith('{\\rt')) return { t: 'rtf', label: 'RTF belgesi' };
  if (startsWith(u8, [0x4c, 0x00, 0x00, 0x00, 0x01, 0x14, 0x02, 0x00])) return { t: 'lnk', label: 'Windows kısayolu (LNK)' };
  if (startsWith(u8, [0x52, 0x61, 0x72, 0x21])) return { t: 'rar', label: 'RAR arşivi' };
  if (startsWith(u8, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) return { t: '7z', label: '7-Zip arşivi' };
  if (startsWith(u8, [0x1f, 0x8b])) return { t: 'gz', label: 'GZIP arşivi' };
  if (startsWith(u8, [0xca, 0xfe, 0xba, 0xbe])) return { t: 'macho', label: 'Java sınıfı / Mach-O' };
  if (startsWith(u8, [0xff, 0xd8, 0xff])) return { t: 'jpg', label: 'JPEG görsel' };
  if (startsWith(u8, [0x89, 0x50, 0x4e, 0x47])) return { t: 'png', label: 'PNG görsel' };
  if (startsWith(u8, [0x47, 0x49, 0x46, 0x38])) return { t: 'gif', label: 'GIF görsel' };
  if (head.startsWith('RIFF') && head.substr(8, 4) === 'WEBP') return { t: 'webp', label: 'WebP görsel' };
  if (head.substr(4, 4) === 'ftyp') return { t: 'mp4', label: 'MP4/MOV/HEIC medya' };
  if (startsWith(u8, [0x49, 0x44, 0x33]) || (u8[0] === 0xff && (u8[1] & 0xe0) === 0xe0)) return { t: 'mp3', label: 'Ses dosyası' };
  if (u8.length > 0x8006 && ascii(u8.subarray(0x8001, 0x8006)) === 'CD001') return { t: 'iso', label: 'ISO disk görüntüsü' };
  if (isMostlyText(u8)) {
    const low = head.toLowerCase();
    if (/<html|<!doctype html|<script|<form/.test(low) || ['html', 'htm', 'hta', 'xhtml', 'shtml', 'mht', 'mhtml'].includes(e)) return { t: 'html', label: 'HTML sayfası' };
    if (/<svg/.test(low)) return { t: 'svg', label: 'SVG görsel (metin)' };
    return { t: 'text', label: 'Metin / betik' };
  }
  return { t: 'bin', label: 'İkili veri' };
}

// ------------------------------------------------------------------
export async function analyzeFile(input) {
  const { name, bytes } = input;
  const depth = input.depth || 0;
  const t0 = performance.now();
  const rep = { name, path: input.path || name, size: input.size ?? bytes.length, findings: [], motors: [], children: [], urls: [], meta: {} };
  const add = (motor, sev, title, desc, fam = null) => rep.findings.push({ motor, sev, title, desc, fam });
  const ran = new Set(['sig', 'sig2', 'eicar', 'type', 'entropy']);
  const truncated = input.truncated === true;
  // --- özetler ---
  rep.hashes = input.hashes || await hashAll(bytes);
  const typ = detectType(bytes, name); rep.type = typ;
  const e = ext(name);
  // --- İmza ---
  if (dbLoaded()) {
    const hit = lookupHashes(rep.hashes);
    if (hit === 'sha256') add('sig', 'kritik', 'Bilinen zararlı yazılım (imza eşleşmesi)', 'Bu dosyanın SHA-256 özeti, MalwareBazaar / URLhaus / AlienVault kaynaklı bilinen zararlı dosya veritabanında kayıtlı. Dosya birebir aynı olduğu için yanlış alarm ihtimali yok denecek kadar azdır. Açma, karantinaya al veya sil.', 'known');
    else if (hit) add('sig2', 'kritik', `Bilinen zararlı yazılım (${hit.toUpperCase()} eşleşmesi)`, 'Dosyanın özeti ek imza listelerinde zararlı olarak kayıtlı.', 'known');
  } else rep.meta.dbMissing = true;
  // --- EICAR ---
  if (bytes.length <= 4096) {
    const s = ascii(bytes, 4096);
    if (s.indexOf(EICAR) >= 0) add('eicar', 'kritik', 'EICAR antivirüs test dosyası', 'Bu, antivirüslerin çalışıp çalışmadığını denemek için kullanılan zararsız standart test dosyası. Gerçek bir virüs değil; AlperKalkan’ın onu yakalaması korumanın çalıştığını gösterir.', 'eicar');
  }
  // --- Tür / uzantı ---
  analyzeName(name, typ, add);
  // --- Türe göre derin analiz ---
  try {
    if (typ.t === 'zip') {
      ran.add('archive');
      const zr = await analyzeZip(bytes, name, rep, add, depth, ran, input);
      if (zr && zr.kind === 'apk') { ran.add('apk'); ran.add('apkx'); }
      if (zr && zr.kind === 'office') ran.add('macro');
    } else if (typ.t === 'pe') { ran.add('pe'); analyzePe(bytes, add, rep); }
    else if (typ.t === 'elf') { ran.add('pe'); analyzeElf(bytes, add, rep); }
    else if (typ.t === 'ole') { ran.add('macro'); analyzeOle(bytes, add, rep); }
    else if (typ.t === 'rtf') { ran.add('macro'); analyzeRtf(bytes, add); }
    else if (typ.t === 'pdf') { ran.add('pdf'); ran.add('url'); analyzePdf(bytes, add, rep); }
    else if (typ.t === 'dex') { ran.add('apkx'); analyzeDex(bytes, add, rep); }
    else if (typ.t === 'lnk') { ran.add('script'); analyzeLnk(bytes, add); }
    else if (typ.t === 'gz') { ran.add('archive'); await analyzeGz(bytes, name, rep, add, depth, input); }
    else if (typ.t === 'rar' || typ.t === '7z') { ran.add('archive'); add('archive', 'bilgi', `${typ.t.toUpperCase()} arşivinin içi açılamadı`, 'Bu arşiv biçimi telefonda açılamıyor; sadece dosyanın kendisi imza ile kontrol edildi. İçindekileri çıkarıp ayrıca taratabilirsin.'); }
    else if (typ.t === 'iso') { ran.add('archive'); add('type', ['iso', 'img'].includes(e) ? 'orta' : 'yüksek', 'Disk görüntüsü (ISO)', 'ISO dosyaları, içindeki .exe/.lnk dosyalarının Windows uyarılarını atlatması için zararlı e-postalarda sıkça kullanılır. Beklemediğin bir ISO’yu açma.', 'dropper'); }
    if (['text', 'html', 'svg'].includes(typ.t)) { ran.add('script'); ran.add('url'); await analyzeScript(bytes, name, typ, add, rep); }
  } catch (err) { add('type', 'bilgi', 'Analiz tamamlanamadı', 'Dosya yapısı beklenenden farklı veya bozuk: ' + (err && err.message || err)); }
  // --- Entropi ---
  const ent = entropy(bytes); rep.meta.entropy = +ent.toFixed(2);
  if (['pe', 'elf', 'dex'].includes(typ.t) && ent > 7.4) add('entropy', 'orta', 'Çok yüksek entropi (paketlenmiş/şifrelenmiş)', `Entropi ${ent.toFixed(2)}/8. Çalıştırılabilir dosyalarda bu kadar yüksek rastgelelik, kodun gizlenmek için paketlendiğini veya şifrelendiğini gösterir.`, 'packer');
  else if (typ.t === 'bin' && ent > 7.9 && bytes.length > 4096 && !['jpg', 'png', 'mp4', 'mp3', 'webp', 'gif', 'heic', 'mov', 'zip', 'gz', 'enc', 'aes', 'gpg', 'pgp', 'kdbx'].includes(e)) add('entropy', 'düşük', 'Tanımsız ve şifreli görünen veri', `Bilinen bir dosya türüne benzemiyor ve tamamen rastgele görünüyor (entropi ${ent.toFixed(2)}). Fidye yazılımının şifrelediği bir dosya veya gizlenmiş bir yük olabilir.`);
  // --- Gömülü bağlantılar ---
  if (rep.urls.length) {
    ran.add('url');
    const bad = [];
    for (const u of rep.urls.slice(0, 150)) { try { const h = new URL(u).hostname.toLowerCase(); const parts = h.split('.'); for (let i = 0; i <= parts.length - 2; i++) { if (await lookupDomain(parts.slice(i).join('.'))) { bad.push(u); break; } } } catch (err) { /* */ } }
    if (bad.length) add('url', 'yüksek', 'Zararlı bağlantı içeriyor', `Dosyanın içinde zararlı/oltalama listesinde kayıtlı ${bad.length} adres var: ${bad.slice(0, 3).map(shortUrl).join(', ')}`, 'phishing');
    rep.meta.badUrls = bad;
  }
  // --- Çocuk sonuçlarını taşı (arşiv) ---
  for (const c of rep.children) {
    const worst = c.findings.filter((f) => SEV_RANK[f.sev] >= 2);
    if (worst.length) {
      const top = worst.sort((a, b) => SEV_RANK[b.sev] - SEV_RANK[a.sev])[0];
      add('archive', top.sev, `Arşivdeki dosya: ${c.name}`, `${top.title}. ${top.desc}`, top.fam);
    }
  }
  if (truncated) add('type', 'bilgi', 'Dosyanın sadece başı incelendi', 'Dosya çok büyük olduğu için derin analiz ilk bölümle sınırlandı; imza kontrolü tüm dosya için yapıldı.');
  return finalize(rep, ran, t0);
}

function shortUrl(u) { return u.length > 60 ? u.slice(0, 57) + '…' : u; }

export function finalize(rep, ran, t0) {
  rep.score = combineScore(rep.findings);
  rep.verdict = verdictOf(rep.score);
  // motor durumları
  rep.motors = MOTORS.map((m) => {
    const fs = rep.findings.filter((f) => f.motor === m.id);
    const top = fs.reduce((a, f) => Math.max(a, SEV_RANK[f.sev]), -1);
    let status = 'na';
    if (ran.has(m.id) || fs.length) status = top >= 2 ? 'detected' : top === 1 ? 'low' : 'clean';
    if (m.id === 'sig' && rep.meta.dbMissing) status = 'na';
    return { id: m.id, name: m.name, status, sev: top >= 0 ? Object.keys(SEV_RANK)[top] : null, label: top >= 2 ? (fs.find((f) => SEV_RANK[f.sev] === top).title) : top === 1 ? 'Düşük risk' : status === 'na' ? 'Uygulanamaz' : 'Temiz' };
  });
  if (rep.vt) {
    const v = rep.vt;
    rep.motors.push({ id: 'vt', name: 'VirusTotal', status: v.malicious > 0 ? 'detected' : 'clean', label: v.found ? `${v.malicious}/${v.total} motor zararlı dedi` : 'Kayıt yok', sev: v.malicious > 0 ? 'yüksek' : null });
  }
  const applicable = rep.motors.filter((m) => m.status !== 'na');
  rep.detected = applicable.filter((m) => m.status === 'detected').length;
  rep.applicable = applicable.length;
  rep.findings.sort((a, b) => SEV_RANK[b.sev] - SEV_RANK[a.sev]);
  rep.ms = Math.round(performance.now() - (t0 || performance.now()));
  rep.families = [...new Set(rep.findings.filter((f) => f.fam && SEV_RANK[f.sev] >= 2).map((f) => f.fam))];
  rep.time = Date.now();
  return rep;
}

export function applyVt(rep, vt) {
  rep.vt = vt;
  if (vt && vt.found && vt.malicious > 0) {
    const sev = vt.malicious >= 5 ? 'kritik' : vt.malicious >= 2 ? 'yüksek' : 'orta';
    rep.findings.push({ motor: 'vt', sev, title: `VirusTotal: ${vt.malicious}/${vt.total} motor zararlı dedi`, desc: `VirusTotal’daki antivirüs motorlarının ${vt.malicious} tanesi bu dosyayı zararlı olarak işaretlemiş${vt.label ? ` (etiket: ${vt.label})` : ''}.`, fam: vt.fam || 'known' });
  }
  const ran = new Set(rep.motors.filter((m) => m.status !== 'na' && m.id !== 'vt').map((m) => m.id));
  return finalize(rep, ran, performance.now() - (rep.ms || 0));
}

// ------------------------------------------------------------------
function analyzeName(name, typ, add) {
  const base = String(name || '').split('/').pop();
  if (/[\u202e\u202d\u200f\u2066-\u2069]/.test(base)) add('type', 'yüksek', 'Ters yön karakteriyle gizlenmiş ad', 'Dosya adında yazı yönünü çeviren görünmez bir karakter var (ör. “faturaexe.pdf” aslında “fatura‮fdp.exe”). Uzantıyı gizlemek için kullanılan bir zararlı hilesi.', 'dropper');
  const parts = base.toLowerCase().split('.');
  if (parts.length >= 3) {
    const last = parts[parts.length - 1], prev = parts[parts.length - 2];
    if (EXEC_EXT.has(last) && DOC_EXT.has(prev)) add('type', 'yüksek', `Çift uzantı: .${prev}.${last}`, `Dosya “.${prev}” gibi görünüyor ama aslında “.${last}”. Windows ve bazı telefonlar son uzantıyı gizlediği için kullanıcıyı kandırmaya yönelik klasik bir yöntem.`, 'dropper');
  }
  if (/\s{6,}\.[a-z0-9]+$/i.test(base)) add('type', 'orta', 'Uzantıdan önce çok sayıda boşluk', 'Ad, gerçek uzantıyı ekranın dışına itmek için boşluklarla doldurulmuş.', 'dropper');
  const e = ext(base);
  const isExecType = ['pe', 'elf', 'dex'].includes(typ.t);
  if (isExecType && e && !['exe', 'dll', 'sys', 'scr', 'com', 'cpl', 'ocx', 'drv', 'efi', 'mui', 'so', 'elf', 'bin', 'dex', 'odex', 'vdex', 'o', 'ko', 'node', 'pyd', 'msi', 'tmp', 'dat', ''].includes(e)) add('type', 'yüksek', 'Uzantısı ile içeriği uyuşmuyor', `Adı “.${e}” ama içerik aslında ${typ.label}. Çalıştırılabilir bir dosyanın belge/görsel gibi gösterilmesi ciddi bir uyarı işaretidir.`, 'dropper');
  if (typ.t === 'zip' && ['jpg', 'jpeg', 'png', 'pdf', 'mp3', 'mp4', 'txt'].includes(e)) add('type', 'orta', 'Uzantısı ile içeriği uyuşmuyor', `Adı “.${e}” ama içerik bir ZIP/APK arşivi.`, 'dropper');
  if (['scr', 'pif', 'com', 'cpl', 'hta', 'vbe', 'jse', 'wsf', 'scf', 'gadget'].includes(e)) add('type', 'orta', `Riskli dosya türü: .${e}`, `.${e} dosyaları doğrudan kod çalıştırır ve günlük kullanımda neredeyse hiç gerekmez; zararlı ekler arasında sık görülür.`);
}

// ------------------------------------------------------------------
async function analyzeZip(bytes, name, rep, add, depth, ran, input) {
  const ff = fflate();
  const entries = [];
  // Merkezi dizini oku (şifreleme bayrağı, sıkıştırma oranı için)
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) { add('archive', 'bilgi', 'ZIP dizini okunamadı', 'Arşiv bozuk veya eksik indirilmiş olabilir.'); return null; }
  let cdOff = dv.getUint32(eocd + 16, true); const cdCount = dv.getUint16(eocd + 10, true);
  if (cdOff === 0xffffffff) cdOff = -1;
  let p = cdOff;
  const td = new TextDecoder('utf-8', { fatal: false });
  for (let i = 0; i < cdCount && p >= 0 && p + 46 <= bytes.length; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    const nm = td.decode(bytes.subarray(p + 46, p + 46 + nl));
    entries.push({ name: nm, flags, method, csize, usize, enc: (flags & 1) === 1 });
    p += 46 + nl + xl + cl;
  }
  const names = entries.map((x) => x.name);
  const has = (n) => names.includes(n);
  const total = entries.reduce((a, x) => a + x.usize, 0);
  rep.meta.entries = entries.length;
  // Zip bombası
  if (total > 1024 * 1024 * 1024 || (bytes.length > 0 && total / bytes.length > 200 && total > 200 * 1024 * 1024)) add('archive', 'yüksek', 'Sıkıştırma bombası olabilir', `Arşiv ${fmt(bytes.length)} ama açılınca ${fmt(total)} oluyor. Cihazı veya antivirüsü kilitlemek için hazırlanmış bir “zip bombası” olabilir.`);
  const isApk = has('AndroidManifest.xml') && (has('classes.dex') || names.some((n) => /^classes\d*\.dex$/.test(n)) || has('resources.arsc'));
  const isOffice = has('[Content_Types].xml');
  if (isApk) { rep.type = { t: 'apk', label: 'Android uygulaması (APK)' }; await analyzeApk(bytes, entries, rep, add, input); return { kind: 'apk' }; }
  if (isOffice) { const k = names.some((n) => n.startsWith('word/')) ? 'Word' : names.some((n) => n.startsWith('xl/')) ? 'Excel' : names.some((n) => n.startsWith('ppt/')) ? 'PowerPoint' : 'Office'; rep.type = { t: 'ooxml', label: `${k} belgesi (Office Open XML)` }; analyzeOoxml(bytes, entries, rep, add); return { kind: 'office' }; }
  if (has('META-INF/MANIFEST.MF') && names.some((n) => n.endsWith('.class'))) rep.type = { t: 'jar', label: 'Java arşivi (JAR)' };
  if (names.some((n) => /\.(apk|xapk)$/i.test(n)) && /\.(xapk|apks|apkm)$/i.test(name)) rep.type = { t: 'xapk', label: 'Bölünmüş Android paketi (XAPK/APKS)' };
  // Şifreli girişler
  const encs = entries.filter((x) => x.enc);
  if (encs.length) {
    const execInside = encs.filter((x) => EXEC_EXT.has(ext(x.name)));
    add('archive', execInside.length ? 'yüksek' : 'düşük', 'Şifreli arşiv', execInside.length ? `Arşiv parola korumalı ve içinde çalıştırılabilir dosya var (${execInside.slice(0, 3).map((x) => x.name).join(', ')}). Zararlılar antivirüs taramasından kaçmak için bu yöntemi kullanır; parolası mesajın içinde verilen arşivlere dikkat.` : 'Arşivdeki bazı dosyalar parola korumalı olduğu için içerikleri taranamadı.', execInside.length ? 'dropper' : null);
  }
  // Çalıştırılabilir içerik bilgisi
  const execs = entries.filter((x) => !x.enc && EXEC_EXT.has(ext(x.name)) && !x.name.endsWith('/'));
  if (execs.length && entries.length <= 5 && !rep.type.t.match(/jar|xapk/)) add('archive', 'orta', 'Arşivde tek başına çalıştırılabilir dosya', `Küçük bir arşivin içinde çalıştırılabilir dosya var: ${execs.slice(0, 3).map((x) => x.name).join(', ')}. E-posta/mesaj ekiyle gelen bu tür arşivler sık kullanılan bir bulaşma yoludur.`, 'dropper');
  // Özyinelemeli tarama
  if (depth >= 3) { add('archive', 'bilgi', 'İç içe arşiv sınırı', 'Üç seviyeden derin arşivler taranmadı.'); return { kind: 'zip' }; }
  const MAXE = 400, MAXB = 120 * 1024 * 1024;
  const pick = entries.filter((x) => !x.enc && !x.name.endsWith('/') && x.usize > 0 && x.usize < 60 * 1024 * 1024);
  let budget = MAXB, scanned = 0;
  const want = new Set();
  for (const x of pick) { if (scanned >= MAXE || budget - x.usize < 0) break; want.add(x.name); budget -= x.usize; scanned++; }
  if (pick.length > scanned) add('archive', 'bilgi', 'Arşivin bir kısmı tarandı', `${pick.length} dosyanın ${scanned} tanesi tarandı (boyut/sayı sınırı).`);
  let files = {};
  try { files = ff.unzipSync(bytes, { filter: (f) => want.has(f.name) }); } catch (err) { add('archive', 'bilgi', 'Arşiv açılamadı', String(err.message || err)); return { kind: 'zip' }; }
  for (const [n, data] of Object.entries(files)) {
    if (input.onChild) input.onChild(n);
    const child = await analyzeFile({ name: n, bytes: data, depth: depth + 1, path: (input.path || name) + ' › ' + n });
    rep.children.push(child);
  }
  return { kind: 'zip' };
}

async function analyzeGz(bytes, name, rep, add, depth, input) {
  try {
    const out = fflate().gunzipSync(bytes);
    if (out.length > 200 * 1024 * 1024) { add('archive', 'yüksek', 'Sıkıştırma bombası olabilir', 'Açılmış boyutu aşırı büyük.'); return; }
    const inner = name.replace(/\.(gz|tgz)$/i, (m) => (m.toLowerCase() === '.tgz' ? '.tar' : ''));
    if (depth < 3) {
      if (/\.tar$/i.test(inner) || ascii(out.subarray(257, 262)) === 'ustar') {
        // TAR girişlerini tara
        let p = 0, n = 0;
        while (p + 512 <= out.length && n < 300) {
          const nm = ascii(out.subarray(p, p + 100)).replace(/\0.*$/, ''); if (!nm) break;
          const sz = parseInt(ascii(out.subarray(p + 124, p + 136)).replace(/\0.*$/, '').trim() || '0', 8) || 0;
          const tflag = String.fromCharCode(out[p + 156]);
          if ((tflag === '0' || tflag === '\0') && sz > 0) rep.children.push(await analyzeFile({ name: nm, bytes: out.subarray(p + 512, p + 512 + sz), depth: depth + 1, path: (input.path || name) + ' › ' + nm }));
          p += 512 + Math.ceil(sz / 512) * 512; n++;
        }
      } else rep.children.push(await analyzeFile({ name: inner || 'icerik', bytes: out, depth: depth + 1, path: (input.path || name) + ' › ' + (inner || 'içerik') }));
    }
  } catch (err) { add('archive', 'bilgi', 'GZIP açılamadı', String(err.message || err)); }
}

// ------------------------------------------------------------------
// APK
const PACKERS = [
  [/libjiagu(_\w+)?\.so$/, 'Qihoo 360 Jiagu'], [/libshell(a|x)?[-\w]*\.so$/, 'Tencent Legu'], [/libsecexe\.so$|libsecmain\.so$/, 'Bangcle'],
  [/libDexHelper(-x86)?\.so$/, 'SecNeo / DexHelper'], [/libexec(main)?\.so$/, 'ijiami'], [/libprotectClass\.so$/, 'APKProtect'],
  [/libtup\.so$|libtosprotection/, 'Tencent'], [/libnqshield\.so$/, 'NQ Shield'], [/libapkprotect\.so$/, 'APKProtect'], [/libbaiduprotect\.so$/, 'Baidu'],
  [/libsgmain\.so$/, 'Alibaba'], [/libnesec\.so$/, 'NetEase'], [/libmobisec\.so$/, 'Mobisec'], [/libpairipcore\.so$/, 'Google Pairip (Play koruması)'], [/libdexprotector/, 'DexProtector'], [/libapp_guard|libAppGuard/, 'AppGuard']
];
const DEX_IND = [
  { re: /^Ldalvik\/system\/(Dex|InMemoryDex|PathClass)ClassLoader;$/, k: 'dyn', t: 'Çalışırken kod yükleme (DexClassLoader)' },
  { re: /^performGlobalAction$|^dispatchGesture$/, k: 'accctl', t: 'Erişilebilirlikle dokunma/gezinme taklidi' },
  { re: /^getRootInActiveWindow$/, k: 'accread', t: 'Erişilebilirlikle ekran içeriği okuma' },
  { re: /^sendTextMessage$|^sendMultipartTextMessage$/, k: 'smssend', t: 'SMS gönderme kodu' },
  { re: /^abortBroadcast$/, k: 'smsabort', t: 'Gelen SMS’i gizleme (abortBroadcast)' },
  { re: /^content:\/\/sms(\/inbox)?$/, k: 'smsread', t: 'SMS kutusunu okuma' },
  { re: /^setComponentEnabledSetting$/, k: 'hide', t: 'Uygulama simgesini gizleme' },
  { re: /^\/system\/(x?bin|sbin)\/su$|^\/sbin\/su$|^\/su\/bin\/su$|^which su$/, k: 'su', t: 'Root (su) komutu çağırma' },
  { re: /^Ljava\/lang\/Runtime;$/, k: 'exec', t: 'Runtime sınıfı (komut çalıştırabilir)' },
  { re: /^lockNow$|^resetPassword$|^wipeData$/, k: 'admin', t: 'Ekranı kilitleme / cihazı silme (yönetici API)' },
  { re: /^android\.settings\.ACCESSIBILITY_SETTINGS$/, k: 'accsettings', t: 'Kullanıcıyı erişilebilirlik ayarlarına yönlendirme' },
  { re: /^android\.app\.action\.ADD_DEVICE_ADMIN$/, k: 'addadmin', t: 'Cihaz yöneticisi olma isteği' },
  { re: /^createScreenCaptureIntent$|^Landroid\/media\/projection\/MediaProjection;$/, k: 'screencap', t: 'Ekran görüntüsü / kaydı alma' },
  { re: /^setRecordingHint$|^Landroid\/media\/MediaRecorder;$/, k: 'rec', t: 'Ses/video kaydetme' },
  { re: /^getInstalledPackages$|^getInstalledApplications$/, k: 'pkglist', t: 'Yüklü uygulamaları listeleme' },
  { re: /^Ljavax\/crypto\/Cipher;$/, k: 'crypto', t: 'Şifreleme' },
  { re: /^Lde\/robv\/android\/xposed\/|^re\.frida\.server$|^frida-(agent|gadget|server)/, k: 'hook', t: 'Kanca (Xposed/Frida) çerçevesi' },
  { re: /^Lokhttp3\/WebSocket;$|^socket\.io$/, k: 'ws', t: 'Sürekli uzak bağlantı (WebSocket)' },
  { re: /^api\.telegram\.org$|^https:\/\/api\.telegram\.org/, k: 'tg', t: 'Telegram botuna veri gönderme' },
  { re: /^\/proc\/net\/tcp$|^getprop ro\.secure$/, k: 'recon', t: 'Sistem keşfi' },
  { re: /^injects?$|^inject_list$|^overlay_url$|^webview_inject$/i, k: 'inject', t: 'Banka uygulamasına sahte ekran enjeksiyonu kalıbı' },
  { re: /^(com\.garanti|com\.ziraat|com\.akbank|com\.ykb|com\.pozitron\.iscep|com\.vakifbank|com\.tmob\.denizbank|finansbank|com\.ingbanktr|tr\.com\.sekerbilisim|com\.teb|com\.halkbank|com\.kuveytturk|com\.albarakaturk|com\.qnb|com\.enpara|com\.papara)/, k: 'banks', t: 'Türk banka uygulama paket adları' },
  { re: /^(com\.binance|com\.btcturk|com\.paribu|com\.coinbase|io\.metamask|com\.wallet\.crypto\.trustapp|piuk\.blockchain)/, k: 'crypto_wallets', t: 'Kripto cüzdan uygulama paket adları' }
];

async function analyzeApk(bytes, entries, rep, add, input) {
  const ff = fflate();
  const names = entries.map((x) => x.name);
  const dexNames = names.filter((n) => /^classes\d*\.dex$/.test(n));
  const want = new Set(['AndroidManifest.xml', ...dexNames.slice(0, 12)]);
  const files = ff.unzipSync(bytes, { filter: (f) => want.has(f.name) });
  let man = null;
  try { man = summarizeManifest(parseAxml(files['AndroidManifest.xml'])); } catch (err) { add('apk', 'orta', 'Manifest okunamadı', 'AndroidManifest.xml bozuk veya kasıtlı olarak bozulmuş (analiz araçlarını atlatmak için kullanılan bir teknik).', 'packer'); }
  if (man) {
    rep.apk = man;
    const flags = {
      accessibility: man.accessibility.length > 0, deviceAdmin: man.deviceAdmin.length > 0, notifListener: man.notificationListener.length > 0,
      noLauncher: !man.hasLauncher, smsHighPrio: man.smsReceivers.some((r) => r.prio >= 999), boot: man.bootReceivers.length > 0 || man.permissions.includes('android.permission.RECEIVE_BOOT_COMPLETED'),
      debuggable: man.debuggable, sideloaded: !!input.sideloaded, defaultSms: !!input.defaultSms
    };
    rep.apk.flags = flags;
    // Güven: yüklü güvenilir uygulama (sistem/üretici/mağaza) ise izinler sadece bilgi. Değilse tek başına izin kombinasyonu en fazla 'düşük';
    // ancak birbirini tamamlayan güçlü göstergeler (banker/SMS çalıcı profili) varsa yüksek.
    const trusted = !!input.trusted;
    const heur = trusted ? null : strongHeuristic(man.permissions, flags);
    rep.meta.heuristic = heur;
    if (heur) add('apk', 'yüksek', 'Güçlü zararlı yazılım göstergeleri', heur + '. Bu yetenekler birlikte, Türkiye’de yaygın bankacılık truva atlarının ve SMS çalıcıların tipik imzasıdır.', 'banker');
    for (const f of evalPerms({ permissions: man.permissions, flags })) {
      const sev = trusted ? 'bilgi' : heur ? f.sev : (f.sev === 'yüksek' || f.sev === 'orta' ? 'düşük' : f.sev);
      add('apk', sev, f.title, f.desc, f.fam);
    }
    if (!man.hasLauncher && man.activities > 0) add('apk', 'düşük', 'Uygulama menüsünde simgesi yok', 'Yüklendikten sonra uygulama çekmecesinde görünmeyecek. Klavye, duvar kağıdı veya eklenti uygulamalarında normaldir; diğerlerinde kendini gizleme belirtisidir.');
    if (man.smsReceivers.some((r) => r.prio >= 999)) add('apk', 'orta', 'SMS’leri ilk yakalamak için en yüksek öncelik', 'Gelen SMS’leri diğer uygulamalardan önce yakalamak için en yüksek önceliği ayarlamış. Kod hırsızlığında görülür.', 'smsstealer');
    if (man.targetSdk != null && man.targetSdk < 23) add('apk', 'orta', `Eski Android hedefi (targetSdk ${man.targetSdk})`, 'Uygulama, izinlerin yüklemede sorulmadan topluca verildiği eski Android sürümlerini hedefliyor. Zararlılar izin pencerelerinden kaçmak için bunu kullanır.');
    const dangerous = man.permissions.filter((p) => /READ_SMS|RECEIVE_SMS|SEND_SMS|READ_CALL_LOG|RECORD_AUDIO|CAMERA|ACCESS_FINE_LOCATION|READ_CONTACTS|SYSTEM_ALERT_WINDOW|REQUEST_INSTALL_PACKAGES|BIND_ACCESSIBILITY|BIND_DEVICE_ADMIN|PACKAGE_USAGE_STATS|READ_PHONE_STATE|MANAGE_EXTERNAL_STORAGE|ACCESS_BACKGROUND_LOCATION|QUERY_ALL_PACKAGES/.test(p));
    rep.meta.dangerousPerms = dangerous.length;
    add('apk', 'bilgi', `${man.package || 'Paket'} · ${man.permissions.length} izin`, `Sürüm ${man.versionName || '?'} · hassas izin sayısı ${dangerous.length}${man.accessibility.length ? ' · erişilebilirlik hizmeti var' : ''}${man.deviceAdmin.length ? ' · cihaz yöneticisi bileşeni var' : ''}.`);
  }
  // Yapı
  const libs = names.filter((n) => /^lib\/[^/]+\/[^/]+\.so$/.test(n)).map((n) => n.split('/').pop());
  const packer = [];
  for (const [re, nm] of PACKERS) if (libs.some((l) => re.test(l))) packer.push(nm);
  if (packer.length) {
    const g = packer.every((x) => /Google Pairip|Alibaba/.test(x));
    add('apkx', g || input.trusted ? 'bilgi' : 'düşük', `Kod paketleyici/koruyucu: ${[...new Set(packer)].join(', ')}`, g ? 'Kopyalamaya karşı ticari koruma; meşru uygulamalarda yaygın.' : 'Uygulama kodunu gizleyen bir paketleyici kullanılmış. Meşru uygulamalar da kullanabilir ama zararlıların analizden kaçmak için en sık başvurduğu yoldur.', 'packer');
  }
  const embedded = names.filter((n) => /^(assets|res\/raw)\/.*\.(apk|dex|jar|zip|bin|dat)$/i.test(n) && !/\.(dat)$/i.test(n) || /^assets\/.*\.(apk|dex|jar)$/i.test(n));
  const embApk = embedded.filter((n) => /\.(apk|dex|jar)$/i.test(n));
  const gPackerE = packer.length && !packer.every((x) => /Google Pairip|Alibaba/.test(x));
  if (embApk.length) add('apkx', !input.trusted && (rep.meta.heuristic || gPackerE) ? 'yüksek' : 'bilgi', 'İçinde gömülü APK/DEX paketi var', `Uygulamanın içinde ayrı APK/DEX dosyaları gömülü: ${embApk.slice(0, 3).join(', ')}. Eklenti, oyun motoru veya SDK’larda yaygındır; tek başına zararlı göstergesi değildir. Başka güçlü göstergelerle birlikteyse “dropper” davranışı olabilir.`, 'dropper');
  if (dexNames.length > 8) add('apkx', 'bilgi', `${dexNames.length} DEX dosyası`, 'Çok büyük bir uygulama (multidex).');
  // İmza: debug sertifikası
  const tail = ascii(bytes.subarray(Math.max(0, bytes.length - 2 * 1024 * 1024)));
  const metaSig = names.filter((n) => /^META-INF\/.*\.(RSA|DSA|EC)$/i.test(n));
  if (/Android Debug/.test(tail)) add('apkx', 'düşük', 'Hata ayıklama sertifikasıyla imzalanmış', 'APK, geliştiricinin test sertifikasıyla imzalanmış. Resmi mağaza uygulamaları böyle dağıtılmaz; değiştirilmiş veya amatör bir uygulama olabilir.');
  if (!metaSig.length && tail.indexOf('APK Sig Block 42') < 0) add('apkx', 'orta', 'İmzasız APK', 'Uygulama dijital olarak imzalanmamış; Android normalde bunu yüklemez. Bozuk veya üzerinde oynanmış olabilir.');
  // DEX göstergeleri
  const hits = new Map(); const urls = new Set();
  const own = man && man.package ? man.package.split('.').slice(0, 2).join('.') : '\u0000';
  for (const dn of dexNames) {
    const d = files[dn]; if (!d) continue;
    const strs = dexStrings(d); if (!strs) continue;
    for (const s of strs) {
      if (s.length < 2 || s.length > 300) continue;
      for (const ind of DEX_IND) if (!hits.has(ind.k) && ind.re.test(s) && !((ind.k === 'banks' || ind.k === 'crypto_wallets') && s.startsWith(own))) hits.set(ind.k, ind.t);
      if (urls.size < 300 && /^https?:\/\/[a-z0-9.-]+/i.test(s)) urls.add(s);
    }
  }
  rep.urls.push(...[...urls].filter((u) => !/schemas\.android\.com|w3\.org|apache\.org|google\.com|googleapis|gstatic|android\.com|facebook\.com|github\.com|crashlytics|firebase|ietf\.org|xmlpull|ns\.adobe|purl\.org/.test(u)));
  rep.meta.dexIndicators = [...hits.values()];
  const H = (k) => hits.has(k);
  const permHas = (p) => man && man.permissions.includes('android.permission.' + p);
  if (H('accctl') && H('accread') && (H('banks') || H('inject') || H('crypto_wallets'))) add('apkx', 'kritik', 'Bankacılık truva atı kodu', `Kodda erişilebilirlik ile ekran okuma + otomatik dokunma ve ${H('banks') ? 'Türk banka uygulamalarının paket adları' : H('crypto_wallets') ? 'kripto cüzdan paket adları' : 'sahte ekran enjeksiyonu kalıpları'} birlikte bulunuyor. Bu, hesap ele geçiren bankacılık zararlılarına özgü bir imzadır.`, 'banker');
  else if (H('banks') && permHas('SYSTEM_ALERT_WINDOW') && !(H('accread') && man && man.accessibility.length)) add('apkx', 'orta', 'Banka uygulama adları + ekran üstü pencere', 'Kodda Türk bankalarının uygulama paket adları var ve uygulama diğer uygulamaların üstüne pencere çizebiliyor. Ödeme/cüzdan uygulamalarında meşru olabilir; değilse sahte ekran (overlay) saldırısı riski.', 'banker');
  else if (H('banks') && H('accread') && man && man.accessibility.length) add('apkx', 'yüksek', 'Banka uygulamalarını hedefleyen kod', 'Kodda Türk bankalarının uygulama paket adları ve ekran okuma/üstüne çizme yetenekleri var. Banka uygulaması değilse bu çok şüpheli.', 'banker');
  if (H('smsabort')) add('apkx', 'yüksek', 'Gelen SMS’leri gizleyebilir', 'Kodda gelen SMS’i diğer uygulamalardan saklayan abortBroadcast çağrısı var. Kullanıcının bankadan gelen kodu görmemesi için kullanılır.', 'smsstealer');
  if (H('hide') && man && !man.hasLauncher) add('apkx', 'orta', 'Simgesini kendisi gizliyor', 'Kod, yüklendikten sonra uygulama simgesini menüden kaldırıyor.', 'dropper');
  const gPacker = packer.length && !packer.every((x) => /Google Pairip|Alibaba/.test(x));
  if (H('dyn') && (gPacker || (H('crypto') && embedded.length))) add('apkx', 'orta', 'Şifreli kodu çalışırken yüklüyor', 'Kodun bir kısmını şifreli/paketli tutup çalışırken açıyor (DexClassLoader + paketleyici veya gömülü yük). Analizden kaçma ve sonradan zararlı yük indirme için kullanılır.', 'dropper');
  else if (H('dyn') && input.sideloaded) add('apkx', 'düşük', 'Çalışırken kod yükleme', 'Uygulama ek kodu çalışırken yükleyebiliyor. Büyük uygulamalarda normaldir; mağaza dışı uygulamalarda dikkat.');
  if (H('su') && H('exec')) add('apkx', input.sideloaded || (man && !man.hasLauncher) ? 'orta' : 'düşük', 'Root (su) erişimi', 'Kodda “su” yolları ve komut çalıştırma var. Banka uygulamaları ve antivirüsler bunu root tespiti için kullanır; ancak mağaza dışı veya simgesi gizli bir uygulamada root yetkisi elde etme girişimi olabilir.', 'rootkit');
  if (H('tg')) add('apkx', 'orta', 'Telegram botuna veri gönderiyor', 'Kodda Telegram bot API adresi var. Türkiye’de yayılan SMS çalıcı zararlılar topladığı kodları çoğunlukla Telegram botlarına yollar.', 'smsstealer');
  if (H('screencap') && H('accctl') && H('ws')) add('apkx', 'yüksek', 'Uzaktan kontrol (RAT) yetenekleri', 'Ekran kaydı, otomatik dokunma ve sürekli uzak bağlantı bir arada. Cihazın uzaktan yönetilmesine imkan veren RAT zararlılarına benziyor.', 'rat');
  if (H('admin') && H('crypto') && man && man.deviceAdmin.length) add('apkx', 'yüksek', 'Kilitleme + şifreleme', 'Cihazı kilitleme/silme ve şifreleme kodları birlikte. Fidye yazılımı davranışı.', 'ransomware');
  if (hits.size) add('apkx', 'bilgi', 'Kodda bulunan yetenekler', [...hits.values()].join(' · '));
  if (input.trusted) for (const f of rep.findings) if ((f.motor === 'apk' || f.motor === 'apkx') && f.sev !== 'kritik') f.sev = 'bilgi';
}

function analyzeDex(bytes, add, rep) {
  const strs = dexStrings(bytes) || [];
  const hits = new Map();
  for (const s of strs) for (const ind of DEX_IND) if (!hits.has(ind.k) && ind.re.test(s)) hits.set(ind.k, ind.t);
  if (hits.size) add('apkx', hits.has('banks') && hits.has('accctl') ? 'yüksek' : 'bilgi', 'DEX kodunda bulunan yetenekler', [...hits.values()].join(' · '), hits.has('banks') ? 'banker' : null);
  rep.urls.push(...strs.filter((s) => /^https?:\/\//.test(s)).slice(0, 200));
}

// ------------------------------------------------------------------
// Office Open XML
function analyzeOoxml(bytes, entries, rep, add) {
  const ff = fflate();
  const names = entries.map((x) => x.name);
  const vba = names.filter((n) => /vbaProject\.bin$/i.test(n));
  const want = new Set([...vba, ...names.filter((n) => /\.rels$/.test(n) || /(document|settings|workbook)\.xml$/.test(n) || /oleObject\d*\.bin$/.test(n) || /^xl\/macrosheets\//.test(n) || /activeX\d*\.bin$/.test(n))].slice(0, 80));
  const files = ff.unzipSync(bytes, { filter: (f) => want.has(f.name) });
  let ranMacro = false;
  for (const n of vba) { ranMacro = true; try { analyzeOle(files[n], add, rep, true); } catch (err) { add('macro', 'orta', 'VBA makro projesi içeriyor', 'Belgede makro projesi (vbaProject.bin) var ama içeriği çözülemedi.', 'macro'); } }
  if (names.some((n) => /^xl\/macrosheets\//.test(n))) add('macro', 'yüksek', 'Excel 4.0 (XLM) makro sayfası', 'Belgede eski tip Excel 4.0 makro sayfası var. Bu teknik, VBA korumalarını atlatmak için zararlı belgelerde sık kullanılır.', 'macro');
  const ole = names.filter((n) => /oleObject\d*\.bin$/.test(n));
  if (ole.length) add('macro', 'orta', 'Gömülü OLE nesnesi', `Belgenin içine ${ole.length} nesne gömülmüş. Tıklanınca dosya çalıştıran zararlı ekler bu yöntemi kullanabilir.`, 'macro');
  if (names.some((n) => /activeX\d*\.bin$/.test(n))) add('macro', 'düşük', 'ActiveX denetimi', 'Belgede ActiveX denetimi var; bazı istismarlarda kullanılır.');
  for (const [n, d] of Object.entries(files)) {
    if (!/\.rels$|\.xml$/.test(n)) continue;
    const s = new TextDecoder().decode(d);
    if (/\.rels$/.test(n)) {
      const re = /Type="[^"]*\/(attachedTemplate|oleObject|frame|subDocument|externalLink)"[^>]*Target="(https?:[^"]+|\\\\[^"]+|file:[^"]+)"[^>]*TargetMode="External"|Target="(https?:[^"]+|\\\\[^"]+)"[^>]*TargetMode="External"[^>]*Type="[^"]*\/(attachedTemplate|oleObject|frame|subDocument)"/g;
      let m;
      while ((m = re.exec(s))) {
        const type = m[1] || m[4], tgt = m[2] || m[3];
        add('macro', 'yüksek', type === 'attachedTemplate' ? 'Uzak şablon enjeksiyonu' : 'Dış kaynaktan nesne yükleme', `Belge açılınca dışarıdan içerik çekiyor: ${shortUrl(tgt)}. Belgenin kendisi temiz görünse bile makrolu bir şablonu veya istismarı internetten indirmek için kullanılan bir tekniktir (ör. Follina, CVE-2022-30190).`, 'macro');
        if (/^https?:/.test(tgt)) rep.urls.push(tgt);
      }
      if (/mhtml:|ms-msdt:|search-ms:/i.test(s)) add('macro', 'kritik', 'Protokol istismarı (ms-msdt/mhtml)', 'Belge, Windows’ta komut çalıştırmaya yarayan ms-msdt/mhtml protokolünü çağırıyor (Follina tipi istismar).', 'macro');
    } else {
      if (/DDEAUTO|\bDDE\b/.test(s) && /instrText|fldSimple|ddeLink/i.test(s)) add('macro', 'yüksek', 'DDE ile komut çalıştırma', 'Belgede DDE alanı var. Makro olmadan komut çalıştırmak için kullanılan eski bir teknik.', 'macro');
      for (const u of extractUrls(s, 50)) if (!/schemas\.(openxmlformats|microsoft)\.com|purl\.org|w3\.org/.test(u)) rep.urls.push(u);
    }
  }
  if (!ranMacro && !vba.length) add('macro', 'bilgi', 'Makro yok', 'Belgede VBA makro projesi bulunmadı.');
}

// OLE (doc/xls/ppt/vbaProject.bin)
const AUTOEXEC = /\b(AutoOpen|Auto_Open|AutoExec|AutoClose|Auto_Close|Document_Open|DocumentOpen|Document_Close|DocumentBeforeClose|Document_New|NewDocument|Workbook_Open|Workbook_Activate|Workbook_Close|Workbook_BeforeClose|Presentation_Open|InkPicture1_Painted|Frame1_Layout|MultiPage1_Layout|TextBox1_Change|UserForm_Initialize|App_WorkbookOpen)\b/i;
const VBA_SUS = [
  [/\bShell\s*\(|\.Shell\b|WScript\.Shell|Shell\.Application|ShellExecute/i, 'Komut/program çalıştırma (Shell)', 'yüksek'],
  [/powershell|cmd(\.exe)?\s*\/c|mshta|rundll32|regsvr32|certutil|bitsadmin|wmic/i, 'Sistem araçlarını çağırma (PowerShell, cmd, mshta…)', 'yüksek'],
  [/URLDownloadToFile|DownloadString|DownloadFile|Net\.WebClient|Invoke-WebRequest|MSXML2\.(Server)?XMLHTTP|WinHttp\.WinHttpRequest|Microsoft\.XMLHTTP|InternetExplorer\.Application/i, 'İnternetten dosya indirme', 'yüksek'],
  [/ADODB\.Stream|SaveToFile|\.Write\b.*\bBinary/i, 'Diske dosya yazma', 'orta'],
  [/CreateObject|GetObject/i, 'COM nesnesi oluşturma', 'düşük'],
  [/Declare\s+(PtrSafe\s+)?Function|Lib\s+"kernel32"|VirtualAlloc|RtlMoveMemory|CreateThread|EnumSystemLanguageGroups/i, 'Windows API ile bellek/kod enjeksiyonu', 'kritik'],
  [/winmgmts|Win32_Process/i, 'WMI ile işlem başlatma', 'yüksek'],
  [/Chr[BW]?\$?\s*\(\s*\d+\s*\)\s*&\s*Chr/i, 'Chr() zinciriyle metin gizleme', 'orta'],
  [/StrReverse|Base64|FromBase64|DecodeBase64/i, 'Metin gizleme/çözme (Base64, ters çevirme)', 'orta'],
  [/Environ\s*\(\s*"(TEMP|APPDATA|USERPROFILE)/i, 'Geçici klasöre bırakma', 'orta'],
  [/CallByName|Application\.Run|ExecuteExcel4Macro/i, 'Dolaylı çağrı ile gizleme', 'orta'],
  [/Kill\s|DeleteFile|\.Delete\b/i, 'İz silme', 'düşük'],
  [/\.exe"|\.dll"|\.scr"|\.vbs"|\.js"|\.hta"|\.bat"/i, 'Çalıştırılabilir dosya adı geçiyor', 'orta']
];
function analyzeOle(bytes, add, rep, fromOoxml = false) {
  const cfb = readCfb(bytes);
  const paths = cfb.streams.map((s) => s.path);
  if (paths.some((p) => /EncryptedPackage$/.test(p))) add('macro', 'orta', 'Parola korumalı Office belgesi', 'Belge şifreli olduğu için içi taranamadı. Parolası mesajda verilen şifreli belgeler zararlıların bilinen bir kaçış yoludur.', 'macro');
  if (paths.some((p) => /Equation Native$/i.test(p))) add('macro', 'yüksek', 'Denklem Düzenleyici nesnesi', 'Belgede eski Denklem Düzenleyici nesnesi var. CVE-2017-11882 istismarında kullanılan bu bileşen, güncel olmayan Office’lerde kod çalıştırabilir.', 'macro');
  if (paths.some((p) => /Ole10Native$/i.test(p))) add('macro', 'orta', 'Gömülü dosya (OLE paketi)', 'Belgenin içine bir dosya gömülmüş; çift tıklanınca çalıştırılabilir.', 'macro');
  const v = extractVba(cfb);
  rep.meta.macros = v.modules.map((m) => m.name);
  if (!v.hasVba) { if (!fromOoxml) add('macro', 'bilgi', 'Makro yok', 'Belgede VBA makrosu bulunmadı.'); return; }
  const code = v.modules.map((m) => m.code).join('\n');
  rep.meta.macroCode = code.slice(0, 20000);
  const auto = code.match(AUTOEXEC);
  const sus = VBA_SUS.filter(([re]) => re.test(code));
  const strong = sus.filter((s) => s[2] === 'yüksek' || s[2] === 'kritik');
  if (auto && strong.length) add('macro', 'kritik', 'Otomatik çalışan zararlı makro', `Makro, belge açılır açılmaz çalışıyor (${auto[0]}) ve şunları yapıyor: ${strong.map((s) => s[1].toLowerCase()).join(', ')}. Bu, e-posta ile yayılan zararlı Office belgelerinin (Emotet, Qakbot, Dridex tipi) birebir davranışıdır. “İçeriği Etkinleştir”e asla basma.`, 'macro');
  else if (auto) add('macro', 'yüksek', 'Belge açılınca otomatik çalışan makro', `Makro, belge açılınca kendiliğinden çalışacak şekilde ayarlanmış (${auto[0]}). Güvenmediğin belgelerde “İçeriği Etkinleştir”e basma.`, 'macro');
  else add('macro', 'orta', 'VBA makrosu içeriyor', `Belgede ${v.modules.length || 'bir'} makro modülü var. Makrolar bilgisayarda komut çalıştırabilir.`, 'macro');
  for (const [, t, sev] of sus) add('macro', auto ? sev : (sev === 'kritik' ? 'yüksek' : sev === 'yüksek' ? 'orta' : 'düşük'), 'Makroda: ' + t, `Makro kodunda ${t.toLowerCase()} için kullanılan ifadeler bulundu.`, 'macro');
  rep.urls.push(...extractUrls(code, 50));
}

function analyzeRtf(bytes, add) {
  const s = ascii(bytes, 8 * 1024 * 1024).toLowerCase();
  if (/\\objupdate/.test(s) && /\\object/.test(s)) add('macro', 'yüksek', 'Otomatik güncellenen gömülü nesne', 'RTF içinde açılışta kendiliğinden yüklenen bir nesne var (\\objupdate). İstismar belgelerinde kullanılır.', 'macro');
  if (/equation\.3|0002ce02-0000-0000-c000-000000000046/.test(s)) add('macro', 'kritik', 'Denklem Düzenleyici istismarı (CVE-2017-11882)', 'RTF belgesi, eski Office sürümlerinde kod çalıştıran Denklem Düzenleyici açığını hedefleyen nesne içeriyor.', 'macro');
  if (/\\objdata/.test(s) && /d0cf11e0/.test(s)) add('macro', 'orta', 'RTF içinde gömülü OLE verisi', 'RTF belgesinin içinde onaltılık kodlanmış OLE nesnesi var.', 'macro');
  if (/\\objhtml|\\objocx/.test(s)) add('macro', 'orta', 'RTF içinde ActiveX/HTML nesnesi', 'Belgede etkileşimli nesne var.');
}

// ------------------------------------------------------------------
// PDF
function analyzePdf(bytes, add, rep) {
  let s = ascii(bytes, 24 * 1024 * 1024);
  const normal = (t) => t.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  let text = normal(s);
  // Sıkıştırılmış akışları aç ve onları da tara (JS genelde FlateDecode akışlarında saklanır)
  const ff = fflate(); let inflated = '', nStreams = 0;
  const re = /stream\r?\n/g; let m;
  while ((m = re.exec(s)) && nStreams < 400) {
    const start = m.index + m[0].length; const endIdx = s.indexOf('endstream', start); if (endIdx < 0) break;
    const dict = s.slice(Math.max(0, m.index - 300), m.index);
    if (/FlateDecode/.test(dict)) { try { const out = ff.unzlibSync(bytes.subarray(start, endIdx)); if (out.length < 8 * 1024 * 1024) inflated += '\n' + ascii(out, 2 * 1024 * 1024); } catch (err) { try { const out = ff.inflateSync(bytes.subarray(start + 2, endIdx)); inflated += '\n' + ascii(out, 2 * 1024 * 1024); } catch (e2) { /* */ } } }
    nStreams++; re.lastIndex = endIdx;
  }
  text += normal(inflated);
  const c = (re2) => (text.match(re2) || []).length;
  const js = c(/\/JavaScript\b/g) + c(/\/JS\b/g), oa = c(/\/OpenAction\b/g), aa = c(/\/AA\b/g), launch = c(/\/Launch\b/g), emb = c(/\/EmbeddedFile\b/g), xfa = c(/\/XFA\b/g), rich = c(/\/RichMedia\b/g), submit = c(/\/SubmitForm\b/g), uri = c(/\/URI\b/g), gotor = c(/\/GoToE\b|\/GoToR\b/g);
  rep.meta.pdf = { js, openAction: oa, aa, launch, embedded: emb, xfa, uri, streams: nStreams };
  if (/[#]([0-9a-fA-F]{2})/.test(s.match(/\/[A-Za-z#0-9]{2,20}/g)?.filter((x) => x.includes('#')).join('') || '')) add('pdf', 'orta', 'Gizlenmiş PDF komut adları', 'PDF komut adları onaltılık kodlarla yazılmış (ör. /J#61vaScript). Analizden kaçma tekniği.');
  if (js && (oa || aa)) add('pdf', 'yüksek', 'Açılışta çalışan JavaScript', 'PDF, açıldığı anda JavaScript çalıştıracak şekilde ayarlanmış. Zararlı PDF’lerin büyük kısmı PDF okuyucu açıklarını bu yolla tetikler.', 'pdfexploit');
  else if (js) add('pdf', 'orta', 'JavaScript içeriyor', 'PDF içinde JavaScript kodu var. Form hesaplamaları için meşru olabilir; ancak beklemediğin bir PDF’te dikkat.', 'pdfexploit');
  if (launch) add('pdf', 'yüksek', 'Dış program çalıştırma (/Launch)', 'PDF, bilgisayarda bir dosya veya komut çalıştırmaya çalışan /Launch eylemi içeriyor.', 'pdfexploit');
  if (emb) add('pdf', js || launch ? 'yüksek' : 'orta', 'Gömülü dosya', `PDF’in içine ${emb} dosya gömülmüş.${js || launch ? ' Kod çalıştırma ile birlikte bu, gömülü zararlıyı bırakma (dropper) davranışıdır.' : ''}`, 'dropper');
  if (xfa) add('pdf', 'düşük', 'XFA formu', 'Eski XFA formları bazı istismarlarda kullanılmıştır.');
  if (rich) add('pdf', 'orta', 'RichMedia (Flash) içerik', 'PDF içinde gömülü Flash/medya var; eski istismar yöntemi.', 'pdfexploit');
  if (submit) add('pdf', 'düşük', 'Form verisini gönderme', 'PDF formu girilen bilgileri bir adrese gönderebilir.');
  if (gotor) add('pdf', 'düşük', 'Başka belgeye/dosyaya atlama', 'PDF başka bir dosyayı açmaya yönlendiriyor.');
  if (/\/AcroForm/.test(text) && uri && /(sifre|şifre|password|giris|login|kart|iban)/i.test(text)) add('pdf', 'orta', 'Oltalama formu', 'PDF içinde bağlantılar ve şifre/kart gibi bilgi isteyen ifadeler var.', 'phishing');
  if (/(eval\s*\(|unescape\s*\(|String\.fromCharCode|util\.printf|Collab\.collectEmailInfo|getAnnots|spell\.customDictionaryOpen|media\.newPlayer)/.test(text)) add('pdf', 'yüksek', 'İstismar kalıbı içeren PDF JavaScript', 'PDF JavaScript’inde bilinen Adobe Reader açıklarında kullanılan fonksiyonlar (util.printf, Collab.collectEmailInfo, getAnnots…) veya gizleme (eval/unescape) var.', 'pdfexploit');
  const urlRe = /\/URI\s*\(([^)]{4,300})\)/g; let um; while ((um = urlRe.exec(text)) && rep.urls.length < 200) rep.urls.push(um[1]);
  if (!js && !launch && !emb && !oa) add('pdf', 'bilgi', 'Aktif içerik yok', 'JavaScript, otomatik eylem veya gömülü dosya bulunmadı.');
}

// ------------------------------------------------------------------
// PE / ELF
const PE_API = {
  inject: ['VirtualAllocEx', 'WriteProcessMemory', 'CreateRemoteThread', 'NtUnmapViewOfSection', 'ZwUnmapViewOfSection', 'QueueUserAPC', 'SetThreadContext', 'NtCreateThreadEx', 'RtlCreateUserThread'],
  keylog: ['SetWindowsHookExA', 'SetWindowsHookExW', 'GetAsyncKeyState', 'GetKeyboardState', 'GetForegroundWindow'],
  antidbg: ['IsDebuggerPresent', 'CheckRemoteDebuggerPresent', 'NtQueryInformationProcess', 'OutputDebugStringA'],
  net: ['URLDownloadToFileA', 'URLDownloadToFileW', 'InternetOpenUrlA', 'InternetOpenUrlW', 'InternetReadFile', 'HttpSendRequestA', 'WinHttpOpen', 'WSAStartup', 'connect'],
  exec: ['WinExec', 'ShellExecuteA', 'ShellExecuteW', 'ShellExecuteExW', 'CreateProcessA', 'CreateProcessW'],
  crypt: ['CryptEncrypt', 'CryptGenKey', 'BCryptEncrypt', 'CryptAcquireContextW'],
  persist: ['RegSetValueExA', 'RegSetValueExW', 'CreateServiceA', 'CreateServiceW'],
  priv: ['AdjustTokenPrivileges', 'LookupPrivilegeValueA', 'OpenProcessToken'],
  screen: ['BitBlt', 'GetDC', 'CreateCompatibleBitmap']
};
function analyzePe(b, add, rep) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const peOff = dv.getUint32(0x3c, true);
  if (peOff + 24 > b.length || dv.getUint32(peOff, true) !== 0x00004550) { add('pe', 'orta', 'Bozuk PE başlığı', 'MZ ile başlıyor ama geçerli bir PE başlığı yok.'); return; }
  const machine = dv.getUint16(peOff + 4, true), nSec = dv.getUint16(peOff + 6, true), ts = dv.getUint32(peOff + 8, true), optSize = dv.getUint16(peOff + 20, true), chars = dv.getUint16(peOff + 22, true);
  const opt = peOff + 24, magic = dv.getUint16(opt, true), is64 = magic === 0x20b;
  const subsystem = dv.getUint16(opt + 68, true);
  const ddOff = opt + (is64 ? 112 : 96);
  const dd = (i) => ({ rva: dv.getUint32(ddOff + i * 8, true), size: dv.getUint32(ddOff + i * 8 + 4, true) });
  const secs = [];
  const secStart = opt + optSize;
  for (let i = 0; i < Math.min(nSec, 96); i++) {
    const o = secStart + i * 40; if (o + 40 > b.length) break;
    const nm = ascii(b.subarray(o, o + 8)).replace(/\0.*$/, '');
    const vsize = dv.getUint32(o + 8, true), va = dv.getUint32(o + 12, true), rsize = dv.getUint32(o + 16, true), raw = dv.getUint32(o + 20, true), ch = dv.getUint32(o + 36, true);
    secs.push({ nm, vsize, va, rsize, raw, ch, ent: raw < b.length ? entropy(b.subarray(raw, Math.min(b.length, raw + rsize))) : 0 });
  }
  const isDll = (chars & 0x2000) !== 0;
  const mname = { 0x14c: 'x86', 0x8664: 'x64', 0xaa64: 'ARM64', 0x1c0: 'ARM' }[machine] || '0x' + machine.toString(16);
  const clr = dd(14).size > 0, signed = dd(4).size > 0;
  rep.meta.pe = { arch: mname, dll: isDll, dotnet: clr, signed, sections: secs.map((s) => `${s.nm} (${s.ent.toFixed(1)})`), compiled: ts ? new Date(ts * 1000).toISOString().slice(0, 10) : null, gui: subsystem === 2 };
  add('pe', 'bilgi', `${isDll ? 'DLL' : 'EXE'} · ${mname}${clr ? ' · .NET' : ''}`, `Derleme tarihi ${rep.meta.pe.compiled || '?'} · ${secs.length} bölüm · ${signed ? 'dijital imzalı (imzanın geçerliliği telefonda doğrulanamaz)' : 'dijital imza yok'}.`);
  const rva2off = (rva) => { for (const s of secs) if (rva >= s.va && rva < s.va + Math.max(s.vsize, s.rsize)) return rva - s.va + s.raw; return -1; };
  const packed = secs.filter((s) => /^(UPX\d|\.aspack|\.adata|\.MPRESS\d|\.petite|\.nsp\d|\.themida|\.vmp\d|\.enigma\d|PEC2|\.packed|\.mew|FSG!|\.yP|\.perplex|\.boom|kkrunchy)/i.test(s.nm));
  if (packed.length) add('pe', 'orta', `Paketlenmiş: ${packed.map((s) => s.nm).join(', ')}`, 'Program UPX/Themida/VMProtect gibi bir paketleyiciyle sıkıştırılmış veya korunmuş. Meşru programlar da kullanabilir; zararlılarda gizlenmek için çok yaygın.', 'packer');
  const wx = secs.filter((s) => (s.ch & 0x80000000) && (s.ch & 0x20000000));
  if (wx.length) add('pe', 'orta', 'Hem yazılabilir hem çalıştırılabilir bölüm', `“${wx.map((s) => s.nm).join(', ')}” bölümü hem yazılabilir hem çalıştırılabilir. Kendini çalışırken açan (paketlenmiş) kodlarda görülür.`, 'packer');
  const hiEnt = secs.filter((s) => s.ent > 7.2 && s.rsize > 4096 && !/rsrc/.test(s.nm));
  if (hiEnt.length && !packed.length) add('pe', 'düşük', 'Şifreli görünen kod bölümü', `${hiEnt.map((s) => s.nm).join(', ')} bölümünün entropisi çok yüksek.`, 'packer');
  if (secs.some((s) => s.rsize === 0 && s.vsize > 0 && (s.ch & 0x20000000))) add('pe', 'düşük', 'Diskte boş, bellekte dolan kod bölümü', 'Bir bölüm diskte boş ama çalışınca doldurulacak; paketleyici izi.', 'packer');
  // İçe aktarımlar
  const imps = new Set(); const dlls = [];
  const imp = dd(1);
  if (imp.rva) {
    let o = rva2off(imp.rva);
    for (let i = 0; o > 0 && i < 256 && o + 20 <= b.length; i++, o += 20) {
      const ilt = dv.getUint32(o, true), nameRva = dv.getUint32(o + 12, true), iat = dv.getUint32(o + 16, true);
      if (!nameRva) break;
      const no = rva2off(nameRva); if (no < 0) break;
      dlls.push(ascii(b.subarray(no, no + 64)).replace(/\0.*$/, '').toLowerCase());
      let t = rva2off(ilt || iat); const step = is64 ? 8 : 4;
      for (let k = 0; t > 0 && k < 2000 && t + step <= b.length; k++, t += step) {
        const v = is64 ? Number(dv.getBigUint64(t, true) & 0xffffffffn) : dv.getUint32(t, true);
        const ord = is64 ? (dv.getUint32(t + 4, true) & 0x80000000) : (v & 0x80000000);
        if (!v && !ord) break; if (ord) continue;
        const ho = rva2off(v); if (ho < 0) continue;
        imps.add(ascii(b.subarray(ho + 2, ho + 66)).replace(/\0.*$/, ''));
      }
    }
  }
  rep.meta.pe.imports = imps.size; rep.meta.pe.dlls = dlls.slice(0, 30);
  const g = (k) => PE_API[k].filter((x) => imps.has(x));
  if (g('inject').length >= 2) add('pe', 'yüksek', 'Başka işlemlere kod enjekte etme', `İçe aktarılan fonksiyonlar: ${g('inject').join(', ')}. Başka bir programın belleğine kod yazıp çalıştırmak için kullanılır (process injection).`, 'trojan');
  if (g('keylog').includes('GetAsyncKeyState') || g('keylog').some((x) => x.startsWith('SetWindowsHookEx'))) add('pe', g('keylog').length >= 2 ? 'orta' : 'düşük', 'Klavye izleme', `Klavye/pencere izleyen fonksiyonlar: ${g('keylog').join(', ')}. Tuş kaydedici (keylogger) yeteneği.`, 'spyware');
  if (g('antidbg').length >= 2) add('pe', 'düşük', 'Hata ayıklayıcı tespiti', `Analiz edilip edilmediğini kontrol ediyor: ${g('antidbg').join(', ')}.`);
  if (g('net').some((x) => x.startsWith('URLDownloadToFile')) && g('exec').length) add('pe', 'yüksek', 'İndir ve çalıştır', 'Program internetten dosya indirip çalıştırabiliyor (URLDownloadToFile + çalıştırma). İndirici (downloader) truva atlarının temel davranışı.', 'dropper');
  if (g('crypt').length && imps.has('FindFirstFileW') && imps.has('FindNextFileW') && (imps.has('MoveFileExW') || imps.has('WriteFile'))) add('pe', 'orta', 'Dosyaları gezip şifreleme', 'Dosya gezinme ve şifreleme fonksiyonları birlikte. Fidye yazılımlarının temel yapısı (yedekleme ve şifreleme araçları da kullanabilir).', 'ransomware');
  if (imps.size > 0 && imps.size < 8 && !clr) add('pe', 'orta', 'Çok az içe aktarım', `Sadece ${imps.size} fonksiyon içe aktarılıyor; gerçek içe aktarımlar paketlenmiş/gizlenmiş olabilir.`, 'packer');
  // Dizeler
  const s = ascii(b, 12 * 1024 * 1024);
  const strHits = [];
  if (/vssadmin(\.exe)?\s+delete\s+shadows|wmic\s+shadowcopy\s+delete|bcdedit\s+\/set\s+\{default\}\s+recoveryenabled\s+no/i.test(s)) strHits.push(['kritik', 'Gölge kopyaları silme komutu', 'Windows yedeklerini (gölge kopya) silen komut içeriyor. Fidye yazılımlarının neredeyse tamamında bulunur.', 'ransomware']);
  if (/Software\\Microsoft\\Windows\\CurrentVersion\\Run/i.test(s)) strHits.push(['düşük', 'Başlangıçta çalışma kaydı', 'Windows açılışında otomatik çalışmak için Run kayıt anahtarını kullanıyor.', null]);
  if (/(your files (have been|are) encrypted|dosyalar(ınız)? şifrelendi|bitcoin|\.onion\b|decrypt(or|ion) key)/i.test(s)) strHits.push(['yüksek', 'Fidye notu ifadeleri', 'Program içinde “dosyalarınız şifrelendi”, bitcoin veya .onion adresi gibi fidye notu ifadeleri var.', 'ransomware']);
  if (/(stratum\+tcp|xmrig|cryptonight|monero|minexmr|nanopool)/i.test(s)) strHits.push(['yüksek', 'Kripto para madencisi', 'Gizli kripto para madenciliği (XMRig/Monero) izleri var.', 'miner']);
  if (/(Login Data|Web Data|\\Google\\Chrome\\User Data|logins\.json|key4\.db|wallet\.dat|Local State)/.test(s) && /(Telegram|discord|Exodus|Electrum|MetaMask)/i.test(s)) strHits.push(['yüksek', 'Tarayıcı şifresi ve cüzdan çalma', 'Tarayıcıların kayıtlı şifre dosyaları ile Telegram/Discord/kripto cüzdan yolları birlikte geçiyor. Bilgi hırsızı (stealer) zararlılarına özgü.', 'stealer']);
  if (/api\.telegram\.org\/bot|discord(app)?\.com\/api\/webhooks/i.test(s)) strHits.push(['orta', 'Telegram/Discord’a veri gönderme', 'Program topladığı verileri bir Telegram botuna veya Discord webhook’una gönderebilir.', 'stealer']);
  if (/(-enc(odedcommand)?\s+[A-Za-z0-9+/=]{40,}|IEX\s*\(|Invoke-Expression)/i.test(s)) strHits.push(['orta', 'Gömülü gizli PowerShell komutu', 'Programın içinde kodlanmış PowerShell komutu var.', 'trojan']);
  for (const [sev, t, d, fam] of strHits) add('pe', sev, t, d, fam);
  rep.urls.push(...extractUrls(s, 80).filter((u) => !/microsoft\.com|verisign|digicert|symantec|globalsign|sectigo|usertrust|comodo|thawte|godaddy|w3\.org|xmlsoap|openssl|entrust|letsencrypt/i.test(u)));
  // Overlay (dosya sonuna eklenmiş veri)
  const last = secs.reduce((a, x) => Math.max(a, x.raw + x.rsize), 0);
  const ov = b.length - last - (signed ? dd(4).size : 0);
  if (last && ov > 1024 * 1024 && ov > b.length * 0.3) add('pe', 'düşük', 'Dosya sonuna eklenmiş büyük veri', `${fmt(ov)} ek veri var. Kurulum programlarında normaldir; zararlılarda gizli yük taşımak için kullanılır.`);
}
function analyzeElf(b, add, rep) {
  const s = ascii(b, 8 * 1024 * 1024);
  rep.meta.elf = { bits: b[4] === 2 ? 64 : 32, arch: { 3: 'x86', 62: 'x86-64', 40: 'ARM', 183: 'ARM64', 8: 'MIPS' }[b[18] | (b[19] << 8)] || '?' };
  add('pe', 'bilgi', `ELF ${rep.meta.elf.bits}-bit · ${rep.meta.elf.arch}`, 'Linux/Android yerel çalıştırılabilir dosya.');
  if (/UPX!/.test(s)) add('pe', 'orta', 'UPX ile paketlenmiş', 'Yerel program UPX ile sıkıştırılmış; IoT zararlılarında (Mirai vb.) çok yaygın.', 'packer');
  if (/(\/bin\/busybox|POST \/cdn-cgi\/|\/dev\/watchdog|attack_|scanner_init|killer_init)/.test(s)) add('pe', 'yüksek', 'IoT botnet izleri', 'Mirai/Gafgyt türü IoT botnet zararlılarında görülen dizeler var.', 'botnet');
  if (/(stratum\+tcp|xmrig|cryptonight)/i.test(s)) add('pe', 'yüksek', 'Kripto para madencisi', 'XMRig/Monero madenci izleri var.', 'miner');
  if (/(\/system\/xbin\/su|ro\.debuggable|dirtycow|towelroot|\/proc\/self\/mem)/i.test(s)) add('pe', 'orta', 'Root/istismar izleri', 'Android’de yetki yükseltme (root) istismarlarında kullanılan dizeler var.', 'rootkit');
}
function analyzeLnk(b, add) {
  const s = ascii(b, 1024 * 1024) + new TextDecoder('utf-16le').decode(b.subarray(0, Math.min(b.length, 1024 * 1024)));
  if (/powershell|cmd\.exe|mshta|wscript|cscript|rundll32|regsvr32|certutil|bitsadmin|curl\s|conhost/i.test(s)) add('script', 'yüksek', 'Komut çalıştıran kısayol', 'Kısayol dosyası bir belgeyi değil, PowerShell/cmd/mshta gibi bir sistem aracını çalıştırıyor. Son yıllarda zararlı e-posta eklerinde en sık görülen yöntemlerden biri.', 'dropper');
  else add('script', 'düşük', 'Windows kısayolu', 'Kısayol dosyaları başka bir programı çalıştırır; nereye işaret ettiğinden emin ol.');
}

// ------------------------------------------------------------------
// Betikler ve HTML
const SCRIPT_RULES = [
  [/-e(nc|ncodedcommand|c)?\s+[A-Za-z0-9+/=]{40,}/i, 'yüksek', 'Kodlanmış PowerShell komutu (-enc)', 'PowerShell komutu Base64 ile gizlenmiş. Gerçek komutu saklamak için kullanılan en yaygın zararlı tekniği.', 'trojan'],
  [/\b(IEX|Invoke-Expression)\b/i, 'yüksek', 'Invoke-Expression (IEX)', 'Metni kod olarak çalıştırıyor; genelde indirilen bir betiği doğrudan bellekte çalıştırmak için kullanılır.', 'trojan'],
  [/(DownloadString|DownloadFile|DownloadData|Invoke-WebRequest|iwr\s|Start-BitsTransfer|Net\.WebClient|curl\s+-[a-z]*o|wget\s)/i, 'orta', 'İnternetten dosya/kod indirme', 'Betik internetten dosya veya kod indiriyor.', 'dropper'],
  [/-w(indowstyle)?\s+h(idden)?\b|-nop\b|-noni\b|-ep\s+bypass|-exec(utionpolicy)?\s+bypass/i, 'orta', 'Gizli pencere / güvenlik politikasını atlama', 'PowerShell gizli pencerede ve yürütme politikası atlanarak çalıştırılıyor.', 'trojan'],
  [/FromBase64String|\[Convert\]::|atob\s*\(|base64_decode\s*\(|base64\s+-d/i, 'orta', 'Base64 çözme', 'Gizlenmiş içeriği çalışırken çözüyor.'],
  [/\beval\s*\(|new\s+Function\s*\(|execScript|setTimeout\s*\(\s*["'`]/i, 'orta', 'Dinamik kod çalıştırma (eval)', 'Metni kod olarak çalıştırıyor; gizlenmiş JavaScript’in tipik göstergesi.'],
  [/unescape\s*\(|String\.fromCharCode\s*\((\s*\d+\s*,){8,}|\\x[0-9a-f]{2}(\\x[0-9a-f]{2}){30,}|\\u00[0-9a-f]{2}(\\u00[0-9a-f]{2}){20,}/i, 'orta', 'Karakter kodlarıyla gizleme', 'Kod, karakter kodları veya kaçış dizileriyle okunamaz hale getirilmiş.'],
  [/ActiveXObject|WScript\.Shell|Shell\.Application|Scripting\.FileSystemObject|CreateObject\s*\(\s*["'](WScript|Shell|MSXML2|ADODB)/i, 'orta', 'Windows sistem nesneleri (WScript/ActiveX)', 'Betik Windows’ta komut çalıştırabilen veya dosya yazabilen nesneler oluşturuyor.', 'trojan'],
  [/certutil(\.exe)?\s+.*-(urlcache|decode)|bitsadmin\s+\/transfer|mshta\s+(https?|javascript|vbscript)|regsvr32\s+.*\/i:https?|rundll32\s+.*(javascript|url\.dll|shell32\.dll,ShellExec_RunDLL)/i, 'yüksek', 'Sistem aracı kötüye kullanımı (LOLBin)', 'certutil, bitsadmin, mshta, regsvr32 gibi meşru Windows araçlarını zararlı indirmek/çalıştırmak için kullanıyor.', 'dropper'],
  [/vssadmin\s+delete\s+shadows|wbadmin\s+delete|bcdedit\s+.*recoveryenabled\s+no|cipher\s+\/w/i, 'kritik', 'Yedekleri silme', 'Windows yedeklerini siliyor. Fidye yazılımı davranışı.', 'ransomware'],
  [/reg(\.exe)?\s+add\s+.*\\CurrentVersion\\Run|schtasks(\.exe)?\s+\/create|New-ScheduledTask|Startup\\/i, 'orta', 'Kalıcılık (başlangıçta çalışma)', 'Kendini Windows açılışında veya zamanlanmış görevle tekrar çalışacak şekilde kaydediyor.', 'trojan'],
  [/Set-MpPreference\s+-Disable|Add-MpPreference\s+-ExclusionPath|netsh\s+(advfirewall|firewall)\s+set.*off|sc\s+stop\s+WinDefend/i, 'yüksek', 'Antivirüsü/güvenlik duvarını kapatma', 'Windows Defender’ı veya güvenlik duvarını devre dışı bırakmaya çalışıyor.', 'trojan'],
  [/\b(nc|ncat|netcat)\s+(-e|-c)\s|\/dev\/tcp\/\d|bash\s+-i\s+>&|python\s+-c\s+['"]import\s+socket|socat\s+exec/i, 'yüksek', 'Ters kabuk (reverse shell)', 'Saldırgana uzaktan komut satırı açan ters kabuk komutu var.', 'rat'],
  [/curl\s+[^|]+\|\s*(ba|z)?sh|wget\s+[^|]+\|\s*(ba|z)?sh|chmod\s+\+x\s+\/tmp\//i, 'orta', 'İndir ve çalıştır (Linux)', 'İnternetten betik indirip doğrudan çalıştırıyor.', 'dropper'],
  [/document\.write\s*\(\s*unescape|<iframe[^>]+(width|height)\s*=\s*["']?0|visibility\s*:\s*hidden[^>]*<iframe/i, 'orta', 'Gizli çerçeve / enjeksiyon', 'Sayfaya görünmez çerçeve veya gizlenmiş kod enjekte ediyor.'],
  [/coinhive|cryptonight|CoinImp|webminepool|miner\.start\(/i, 'yüksek', 'Tarayıcı içi kripto madenci', 'Sayfa ziyaretçinin işlemcisini kripto para kazmak için kullanıyor.', 'miner'],
  [/navigator\.clipboard\.writeText\s*\([^)]*(powershell|cmd|mshta)/i, 'yüksek', 'Panoya komut kopyalayan sahte doğrulama (ClickFix)', '“Robot olmadığını doğrula” bahanesiyle panoya zararlı bir komut kopyalayıp Win+R ile çalıştırmanı istiyor (ClickFix saldırısı).', 'trojan']
];
async function analyzeScript(bytes, name, typ, add, rep) {
  let s = decodeText(bytes);
  const e = ext(name);
  const fired = new Set();
  const run = (text, layer) => {
    for (const [re, sev, t, d, fam] of SCRIPT_RULES) if (!fired.has(t) && re.test(text)) { fired.add(t); add('script', sev, layer ? t + ' (çözülmüş katmanda)' : t, d, fam); }
  };
  run(s, 0);
  // PowerShell -EncodedCommand argümanını çöz (UTF-16LE)
  for (const m of s.matchAll(/-e(?:nc|ncodedcommand|c)?\s+([A-Za-z0-9+/=]{20,})/gi)) {
    try { const bin = atob(m[1]); let dec = ''; for (let i = 0; i + 1 < bin.length; i += 2) dec += String.fromCharCode(bin.charCodeAt(i) | (bin.charCodeAt(i + 1) << 8)); run(dec, 1); rep.meta.decodedPs = dec.slice(0, 500); } catch (err) { /* */ }
  }
  // Base64 bloklarını çöz ve tekrar tara (bir katman)
  const blobs = s.match(/[A-Za-z0-9+/]{200,}={0,2}/g) || [];
  if (blobs.length) {
    const longest = blobs.reduce((a, x) => Math.max(a, x.length), 0);
    if (['js', 'vbs', 'ps1', 'bat', 'cmd', 'hta', 'html', 'htm', 'wsf', 'svg', 'jse', 'vbe', 'sh'].includes(e) || typ.t === 'html') add('script', longest > 2000 ? 'orta' : 'düşük', 'Uzun Base64 veri bloğu', `Betik içinde ${blobs.length} adet uzun (en uzunu ${longest} karakter) kodlanmış veri var. Gömülü zararlı yük olabilir.`);
    for (const bl of blobs.slice(0, 8)) {
      try {
        const bin = atob(bl.slice(0, 400000));
        let dec = bin;
        if (/^(.\0){20}/s.test(bin)) dec = bin.replace(/\0/g, '');
        if (/^MZ/.test(bin)) { add('script', 'yüksek', 'Betik içine gömülü EXE', 'Base64 ile kodlanmış bir Windows programı betiğin içine gömülmüş. Diske bırakılıp çalıştırılmak üzere hazırlanmış (dropper).', 'dropper'); break; }
        if (/^PK\x03\x04/.test(bin)) add('script', 'orta', 'Betik içine gömülü arşiv', 'Base64 ile kodlanmış bir ZIP/APK betiğin içine gömülmüş.', 'dropper');
        run(dec, 1);
      } catch (err) { /* */ }
    }
  }
  // Uzun tek satır / yoğun gizleme
  const lines = s.split('\n'); const longLine = lines.reduce((a, l) => Math.max(a, l.length), 0);
  if (['js', 'vbs', 'jse', 'vbe', 'hta', 'wsf'].includes(e) && longLine > 5000 && /[A-Za-z0-9_$]{1,3}\[[^\]]+\]\s*\(/.test(s)) add('script', 'orta', 'Yoğun gizlenmiş kod', 'Kod tek satıra sıkıştırılmış ve değişken adları anlamsız; obfuscator ile gizlenmiş.');
  if (['js', 'jse', 'vbs', 'vbe', 'wsf', 'hta'].includes(e) && !fired.size) add('script', 'düşük', `Windows betik dosyası (.${e})`, 'Bu dosya Windows’ta çift tıklanınca doğrudan çalışır. E-posta ile gelen .js/.vbs dosyalarını açma.');
  // HTML oltalama
  if (typ.t === 'html' || typ.t === 'svg') {
    const low = s.toLowerCase();
    const pw = /<input[^>]+type\s*=\s*["']?password/i.test(s);
    const brand = ['e-devlet', 'turkiye.gov', 'ziraat', 'garanti', 'akbank', 'yapı kredi', 'yapikredi', 'iş bankası', 'isbank', 'halkbank', 'vakıfbank', 'qnb', 'enpara', 'papara', 'ptt', 'microsoft', 'office 365', 'outlook', 'gmail', 'instagram', 'whatsapp', 'apple id', 'paypal', 'netflix'].filter((b) => low.includes(b));
    const actions = [...s.matchAll(/<form[^>]+action\s*=\s*["']([^"']+)/gi)].map((m) => m[1]);
    const ext2 = actions.filter((a) => /^https?:/i.test(a));
    if (pw && (brand.length || ext2.length)) add('script', brand.length && ext2.length ? 'kritik' : 'yüksek', 'Oltalama (sahte giriş) sayfası', `Sayfada şifre alanı var${brand.length ? ` ve ${brand.slice(0, 3).join(', ')} gibi markalar geçiyor` : ''}${ext2.length ? `; form bilgileri ${ext2.map((a) => { try { return new URL(a).hostname; } catch (er) { return a; } }).slice(0, 2).join(', ')} adresine gönderiliyor` : ''}. E-posta eki olarak gelen HTML giriş sayfaları neredeyse her zaman oltalamadır.`, 'phishing');
    else if (pw) add('script', 'orta', 'Şifre isteyen yerel sayfa', 'Bu HTML dosyası şifre alanı içeriyor. Bir dosyadan açılan sayfaya şifre girme.', 'phishing');
    if (/(api\.telegram\.org\/bot|discord(app)?\.com\/api\/webhooks)/i.test(s)) add('script', 'yüksek', 'Bilgileri Telegram/Discord’a gönderiyor', 'Sayfa girilen bilgileri bir Telegram botuna veya Discord’a yolluyor; oltalama kitlerinin bilinen yöntemi.', 'phishing');
    if (/<meta[^>]+http-equiv\s*=\s*["']?refresh[^>]+url=\s*https?:/i.test(s) && s.length < 3000) add('script', 'orta', 'Otomatik yönlendirme sayfası', 'Açılınca seni hemen başka bir siteye yönlendiriyor.', 'phishing');
    if (/(msSaveOrOpenBlob|download\s*=|new\s+Blob\s*\()/i.test(s) && blobs.length) add('script', 'yüksek', 'HTML kaçakçılığı (HTML smuggling)', 'Sayfa, içinde gizlediği bir dosyayı tarayıcıda birleştirip indirtiyor. E-posta filtrelerini atlatmak için kullanılan bir teknik.', 'dropper');
    if (typ.t === 'svg' && /<script|onload\s*=|javascript:/i.test(s)) add('script', 'orta', 'Kod içeren SVG', 'Görsel gibi görünen SVG dosyasının içinde çalıştırılabilir kod var.', 'phishing');
  }
  rep.urls.push(...extractUrls(s, 150));
}

function fmt(n) { if (n < 1024) return n + ' B'; if (n < 1048576) return (n / 1024).toFixed(1) + ' KB'; if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB'; return (n / 1073741824).toFixed(2) + ' GB'; }
export { fmt, ext, registrable, checkUrl };
