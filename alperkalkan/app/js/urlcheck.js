// Bağlantı (URL) oltalama denetimi: veritabanı + Türkiye'ye özel taklit kontrolleri + genel sezgiler.
import { lookupDomain, dbLoaded } from './db.js';

// ---- Punycode çözücü (RFC 3492) ----
function punyDecode(input) {
  const base = 36, tMin = 1, tMax = 26, skew = 38, damp = 700;
  let n = 128, i = 0, bias = 72; const out = [];
  let b = input.lastIndexOf('-'); if (b < 0) b = 0;
  for (let j = 0; j < b; j++) out.push(input.charCodeAt(j));
  const adapt = (delta, num, first) => { delta = first ? Math.floor(delta / damp) : delta >> 1; delta += Math.floor(delta / num); let k = 0; while (delta > ((base - tMin) * tMax) >> 1) { delta = Math.floor(delta / (base - tMin)); k += base; } return k + Math.floor(((base - tMin + 1) * delta) / (delta + skew)); };
  for (let idx = b > 0 ? b + 1 : 0; idx < input.length;) {
    const oldi = i;
    for (let w = 1, k = base; ; k += base) {
      const c = input.charCodeAt(idx++);
      const digit = c - 48 < 10 ? c - 22 : c - 65 < 26 ? c - 65 : c - 97 < 26 ? c - 97 : base;
      if (digit >= base) throw new Error('puny');
      i += digit * w;
      const t = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias;
      if (digit < t) break;
      w *= base - t;
    }
    bias = adapt(i - oldi, out.length + 1, oldi === 0);
    n += Math.floor(i / (out.length + 1)); i %= out.length + 1;
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out);
}
export function toUnicodeHost(host) {
  return host.split('.').map((l) => { if (l.startsWith('xn--')) { try { return punyDecode(l.slice(4)); } catch (e) { return l; } } return l; }).join('.');
}

// ---- Kayıtlı alan adı (eTLD+1) için küçük bir ek liste ----
const MULTI = new Set(['com.tr', 'gov.tr', 'org.tr', 'net.tr', 'edu.tr', 'bel.tr', 'k12.tr', 'av.tr', 'gen.tr', 'web.tr', 'biz.tr', 'info.tr', 'tv.tr', 'pol.tr', 'tsk.tr', 'dr.tr', 'name.tr', 'tel.tr', 'kep.tr',
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'com.br', 'com.au', 'co.jp', 'co.in', 'com.cn', 'com.ru', 'co.za', 'com.mx', 'com.ar', 'co.kr', 'com.ua',
  'firebaseapp.com', 'web.app', 'vercel.app', 'netlify.app', 'github.io', 'pages.dev', 'workers.dev', 'blogspot.com', 'herokuapp.com', 'glitch.me', 'r2.dev',
  'ngrok-free.app', 'ngrok.io', '000webhostapp.com', 'wixsite.com', 'weebly.com', 'square.site', 'godaddysites.com', 'webflow.io', 'onrender.com', 'replit.app', 'repl.co',
  'azurewebsites.net', 'appspot.com', 'duckdns.org', 'serveo.net', 'trycloudflare.com', 'framer.website', 'myshopify.com', 'carrd.co', 'gitbook.io', 'notion.site', 'surge.sh', 'web.core.windows.net']);
const FREE_HOSTING = new Set(['firebaseapp.com', 'web.app', 'vercel.app', 'netlify.app', 'github.io', 'pages.dev', 'workers.dev', 'blogspot.com', 'herokuapp.com', 'glitch.me', 'r2.dev', 'ngrok-free.app', 'ngrok.io', '000webhostapp.com', 'wixsite.com', 'weebly.com', 'square.site', 'godaddysites.com', 'webflow.io', 'onrender.com', 'replit.app', 'repl.co', 'azurewebsites.net', 'appspot.com', 'duckdns.org', 'serveo.net', 'trycloudflare.com', 'framer.website', 'carrd.co', 'surge.sh', 'web.core.windows.net']);
export function registrable(host) {
  const p = host.split('.');
  if (p.length <= 2) return host;
  const last2 = p.slice(-2).join('.'), last3 = p.slice(-3).join('.');
  if (MULTI.has(last3)) return p.slice(-4).join('.');
  if (MULTI.has(last2)) return last3;
  return last2;
}
function suffixOf(host) { const p = host.split('.'); const l2 = p.slice(-2).join('.'), l3 = p.slice(-3).join('.'); return MULTI.has(l3) ? l3 : MULTI.has(l2) ? l2 : p[p.length - 1]; }

// ---- Türkiye'de oltalamada en çok taklit edilen markalar ve resmi alan adları ----
export const BRANDS = [
  { k: ['edevlet', 'e-devlet', 'turkiye-gov', 'turkiyegov', 'edevletgiris'], name: 'e-Devlet', off: ['turkiye.gov.tr'] },
  { k: ['ptt', 'pttkargo', 'pttavm'], name: 'PTT', off: ['ptt.gov.tr', 'pttavm.com', 'pttkargo.com.tr', 'pttbank.com.tr'] },
  { k: ['yurtici', 'yurticikargo'], name: 'Yurtiçi Kargo', off: ['yurticikargo.com'] },
  { k: ['araskargo', 'aras-kargo'], name: 'Aras Kargo', off: ['araskargo.com.tr'] },
  { k: ['mngkargo', 'mng-kargo'], name: 'MNG Kargo', off: ['mngkargo.com.tr'] },
  { k: ['suratkargo', 'surat-kargo'], name: 'Sürat Kargo', off: ['suratkargo.com.tr'] },
  { k: ['hepsijet'], name: 'HepsiJet', off: ['hepsijet.com'] },
  { k: ['trendyol'], name: 'Trendyol', off: ['trendyol.com', 'trendyolexpress.com', 'trendyolgo.com'] },
  { k: ['hepsiburada'], name: 'Hepsiburada', off: ['hepsiburada.com'] },
  { k: ['sahibinden'], name: 'sahibinden.com', off: ['sahibinden.com'] },
  { k: ['dolap'], name: 'Dolap', off: ['dolap.com'] },
  { k: ['ziraat', 'ziraatbank'], name: 'Ziraat Bankası', off: ['ziraatbank.com.tr', 'ziraatkatilim.com.tr', 'ziraat.com.tr'] },
  { k: ['garanti', 'garantibbva', 'bonuskart'], name: 'Garanti BBVA', off: ['garantibbva.com.tr', 'garanti.com.tr', 'bonus.com.tr'] },
  { k: ['isbank', 'isbankasi', 'iscep'], name: 'İş Bankası', off: ['isbank.com.tr', 'maximum.com.tr'] },
  { k: ['akbank'], name: 'Akbank', off: ['akbank.com', 'axess.com.tr'] },
  { k: ['yapikredi', 'worldcard'], name: 'Yapı Kredi', off: ['yapikredi.com.tr', 'worldcard.com.tr'] },
  { k: ['halkbank'], name: 'Halkbank', off: ['halkbank.com.tr'] },
  { k: ['vakifbank'], name: 'VakıfBank', off: ['vakifbank.com.tr'] },
  { k: ['qnb', 'finansbank', 'enpara'], name: 'QNB / Enpara', off: ['qnb.com.tr', 'enpara.com', 'qnbfinansbank.com'] },
  { k: ['denizbank'], name: 'DenizBank', off: ['denizbank.com'] },
  { k: ['papara'], name: 'Papara', off: ['papara.com'] },
  { k: ['ininal'], name: 'ininal', off: ['ininal.com'] },
  { k: ['sgk'], name: 'SGK', off: ['sgk.gov.tr'] },
  { k: ['gib', 'ivd', 'hazine'], name: 'Gelir İdaresi', off: ['gib.gov.tr', 'hmb.gov.tr'] },
  { k: ['hgs', 'ogs', 'kgm'], name: 'HGS / KGM', off: ['hgs.com.tr', 'kgm.gov.tr', 'ptt.gov.tr'] },
  { k: ['mhrs'], name: 'MHRS', off: ['mhrs.gov.tr'] },
  { k: ['egm', 'emniyet', 'trafikceza'], name: 'Emniyet', off: ['egm.gov.tr'] },
  { k: ['turkcell', 'bip', 'paycell'], name: 'Turkcell', off: ['turkcell.com.tr', 'paycell.com.tr', 'bip.com'] },
  { k: ['vodafone'], name: 'Vodafone', off: ['vodafone.com.tr', 'vodafone.com'] },
  { k: ['turktelekom', 'turk-telekom'], name: 'Türk Telekom', off: ['turktelekom.com.tr'] },
  { k: ['thy', 'turkishairlines', 'milesandsmiles'], name: 'THY', off: ['turkishairlines.com', 'thy.com'] },
  { k: ['instagram'], name: 'Instagram', off: ['instagram.com', 'cdninstagram.com'] },
  { k: ['whatsapp'], name: 'WhatsApp', off: ['whatsapp.com', 'whatsapp.net', 'wa.me'] },
  { k: ['facebook'], name: 'Facebook', off: ['facebook.com', 'fb.com', 'fb.me', 'facebook.net', 'fbcdn.net', 'meta.com'] },
  { k: ['netflix'], name: 'Netflix', off: ['netflix.com'] },
  { k: ['appleid', 'icloud'], name: 'Apple', off: ['apple.com', 'icloud.com'] },
  { k: ['paypal'], name: 'PayPal', off: ['paypal.com'] },
  { k: ['binance'], name: 'Binance', off: ['binance.com', 'binance.tr'] },
  { k: ['btcturk'], name: 'BtcTurk', off: ['btcturk.com'] },
  { k: ['getir'], name: 'Getir', off: ['getir.com'] },
  { k: ['yemeksepeti'], name: 'Yemeksepeti', off: ['yemeksepeti.com'] },
  { k: ['steam', 'steamcommunity'], name: 'Steam', off: ['steampowered.com', 'steamcommunity.com'] },
  { k: ['microsoft', 'office365', 'outlook'], name: 'Microsoft', off: ['microsoft.com', 'live.com', 'office.com', 'outlook.com', 'microsoftonline.com', 'windows.com', 'office365.com', 'sharepoint.com', 'onedrive.com', 'msn.com', 'bing.com'] },
  { k: ['google', 'gmail'], name: 'Google', off: ['google.com', 'google.com.tr', 'gmail.com', 'youtube.com', 'goo.gl', 'g.co', 'googleapis.com', 'googleusercontent.com', 'gstatic.com', 'googlevideo.com', 'android.com', 'withgoogle.com', 'googlesyndication.com'] }
];
const SHORTENERS = new Set(['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'cutt.ly', 'shorturl.at', 'rb.gy', 'tiny.cc', 'buff.ly', 'rebrand.ly', 'bl.ink', 't.ly', 'v.gd', 'qr.co', 'shorte.st', 'adf.ly', 'bitly.com', 'lnkd.in', 's.id', 'urlz.fr', 'tr.ee', 'linktr.ee', 'clck.ru', 'u.to', 'kutt.it', 'surl.li', 'gg.gg', 'short.gy']);
const BAD_TLDS = new Set(['top', 'xyz', 'icu', 'sbs', 'cfd', 'click', 'buzz', 'monster', 'rest', 'zip', 'mov', 'cyou', 'bond', 'lol', 'quest', 'gq', 'ml', 'cf', 'ga', 'tk', 'cam', 'support', 'help', 'live', 'online', 'site', 'website', 'shop', 'store', 'fun', 'pw', 'work', 'country', 'kim', 'ru', 'su', 'win', 'bid', 'loan', 'date', 'racing', 'review', 'party', 'trade', 'men', 'stream', 'download', 'xin', 'vip', 'info', 'today', 'life', 'world', 'one', 'link']);
const PATH_WORDS = ['giris', 'login', 'signin', 'dogrula', 'dogrulama', 'verify', 'odeme', 'payment', 'iade', 'kargo-takip', 'kargotakip', 'teslimat', 'ceza', 'borc', 'aidat', 'hediye', 'kampanya', 'cekilis', 'odul', 'kazandiniz', 'guncelle', 'update', 'account', 'hesap', 'sifre', 'password', 'kart', 'secure', 'guvenlik', 'banka', 'e-devlet', 'edevlet', 'destek', 'wallet', 'airdrop', 'bonus'];
const DL_EXT = /\.(apk|xapk|apks|exe|scr|msi|bat|cmd|vbs|js|jar|ps1|hta|lnk|iso|img|dmg|zip|rar|7z)(\?|#|$)/i;

function lev(a, b) {
  if (Math.abs(a.length - b.length) > 3) return 9;
  const m = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return m[a.length][b.length];
}
const OFFICIAL = new Set(BRANDS.flatMap((b) => b.off));
const deTr = (s) => s.replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c');
// Kiril/Yunan harflerinin Latin benzerleri (homograf)
const CONFUSE = { 'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x', 'і': 'i', 'ј': 'j', 'ԁ': 'd', 'ɡ': 'g', 'ո': 'n', 'ѕ': 's', 'ν': 'v', 'ο': 'o', 'α': 'a', 'ρ': 'p', 'τ': 't', 'κ': 'k' };

export function normalizeUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return null;
  if (/^(javascript|data|vbscript|file):/i.test(s)) return { special: s.split(':')[0].toLowerCase(), raw: s };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'http://' + s;
  try { return new URL(s); } catch (e) { return null; }
}

export async function checkUrl(raw) {
  const findings = [];
  const add = (sev, title, desc, fam = 'phishing') => findings.push({ sev, title, desc, fam, motor: 'Bağlantı' });
  const u = normalizeUrl(raw);
  if (!u) return { ok: false, error: 'Geçerli bir bağlantı değil.', findings: [], score: 0 };
  if (u.special) {
    add('yüksek', `${u.special}: bağlantısı`, 'Bu bir web adresi değil; tıklandığında doğrudan kod çalıştırabilen veya içerik gömen bir bağlantı türü. Mesajla gelen böyle bir bağlantıyı açma.');
    return finish({ url: u.raw, host: '', findings });
  }
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  const uhost = toUnicodeHost(host);
  const reg = registrable(host), sfx = suffixOf(host), tld = host.split('.').pop();
  const regLabel = reg.slice(0, reg.length - sfx.length - 1) || reg;
  const info = { url: u.href, host, uhost, registrable: reg, scheme: u.protocol.replace(':', ''), tld };
  // 1) imza veritabanı (alan ve üst alanları)
  if (dbLoaded()) {
    const parts = host.split('.'); let hit = null;
    for (let i = 0; i <= parts.length - 2; i++) { const h = parts.slice(i).join('.'); if (h === sfx) break; if (await lookupDomain(h)) { hit = h; break; } }
    if (hit) add('kritik', 'Zararlı bağlantı listesinde', `“${hit}” alan adı, oltalama ve zararlı yazılım dağıtan siteler listesinde (OpenPhish, Phishing Army, CERT-PL ve diğer kaynaklar) kayıtlı. Bu sayfaya bilgi girme, dosya indirme.`);
  }
  if (OFFICIAL.has(reg) || OFFICIAL.has(host)) info.official = BRANDS.find((b) => b.off.includes(reg) || b.off.includes(host))?.name;
  // 2) IP adresi
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':') || /^\[/.test(u.host)) add('yüksek', 'Alan adı yerine IP adresi', 'Bağlantı bir alan adı yerine doğrudan IP adresine gidiyor. Gerçek kurumlar böyle bağlantı göndermez.');
  // 3) punycode / homograf
  if (host.includes('xn--')) {
    const mixed = /[^\x00-\x7f]/.test(uhost);
    const latinized = deTr([...uhost].map((c) => CONFUSE[c] || c).join(''));
    const looks = BRANDS.find((b) => b.k.some((k) => latinized.replace(/[^a-z0-9]/g, '').includes(k.replace(/-/g, ''))));
    add(looks ? 'kritik' : 'orta', 'Uluslararası karakterli alan adı (punycode)', `Adres aslında “${uhost}” olarak görünüyor.${looks ? ` Bu, ${looks.name} adresini taklit eden benzer harfli bir alan adı olabilir.` : ''} ${mixed ? 'Latin harflerine benzeyen farklı alfabelerden harfler içeriyor.' : ''}`.trim());
  }
  // 4) marka taklidi
  if (!info.official) {
    const flat = deTr(host).replace(/[^a-z0-9]/g, '');
    for (const b of BRANDS) {
      const parts = deTr(host).split(/[.-]/);
      const kw = b.k.find((k) => k.replace(/-/g, '').length >= 8 ? flat.includes(k.replace(/-/g, '')) : (parts.includes(k) || (k.includes('-') && deTr(host).includes(k))));
      if (kw) { add('yüksek', `${b.name} taklidi olabilir`, `Adreste “${kw}” geçiyor ama resmi ${b.name} alan adı değil (resmi: ${b.off.join(', ')}). Oltalama sayfaları güven vermek için marka adını alt alan adına veya farklı bir uzantıya koyar.`); break; }
    }
    // yazım hatası (typosquat)
    for (const o of OFFICIAL) {
      const ol = o.split('.')[0];
      if (ol.length >= 5 && regLabel !== ol && lev(regLabel, ol) <= (ol.length > 8 ? 2 : 1)) { add('yüksek', 'Benzer yazılmış alan adı', `“${reg}” resmi “${o}” adresine çok benziyor ama aynı değil. Harf değiştirerek yapılan taklitlere dikkat.`); break; }
    }
  }
  // 5) ücretsiz barındırma + marka/oturum kelimeleri
  if (FREE_HOSTING.has(sfx) && findings.length) add('orta', 'Ücretsiz barındırma servisinde', `Sayfa ${sfx} üzerinde barındırılıyor. Bu servisleri herkes saniyeler içinde açabilir; kurum sayfaları burada olmaz.`);
  else if (FREE_HOSTING.has(sfx)) add('düşük', 'Ücretsiz barındırma servisinde', `Sayfa ${sfx} üzerinde. Meşru olabilir; ancak giriş veya ödeme isteniyorsa dikkatli ol.`);
  // 6) kısaltıcı
  if (SHORTENERS.has(host) || SHORTENERS.has(reg)) add('orta', 'Bağlantı kısaltıcı', 'Kısaltılmış bağlantı asıl adresi gizler. Açmadan önce gönderene sor ya da kısaltıcının önizleme özelliğini kullan.');
  // 7) TLD
  if (BAD_TLDS.has(tld) && !info.official) add(findings.length ? 'orta' : 'düşük', `Riskli uzantı: .${tld}`, `.${tld} uzantısı ucuz ve denetimsiz olduğu için oltalama sitelerinde çok sık kullanılıyor.`);
  // 8) yapı
  if (u.username || u.password || /@/.test(u.href.split('?')[0].replace(/^[a-z]+:\/\//i, '').split('/')[0])) add('yüksek', 'Adreste “@” işareti', 'Adreste “@” işareti var; tarayıcı “@” öncesini yok sayar ve seni asıl olarak sonrasındaki siteye götürür. Klasik bir gizleme hilesi.');
  if (u.port && !['80', '443', ''].includes(u.port)) add('orta', 'Standart dışı port', `Bağlantı :${u.port} portunu kullanıyor. Normal web siteleri bunu nadiren yapar.`);
  if (info.scheme === 'http' && !info.official) add('düşük', 'Şifrelenmemiş bağlantı (http)', 'Bağlantı HTTPS değil; girdiğin bilgiler açıkta gider. Hiçbir giriş veya kart bilgisini http sayfasına yazma.');
  const sub = host.split('.').length - sfx.split('.').length - 1;
  if (sub >= 3) add('orta', 'Çok fazla alt alan adı', 'Adres çok katmanlı (ör. giris.banka.guvenlik.ornek.xyz). Asıl site en sondaki iki parçadır.');
  if (host.length > 50) add('düşük', 'Çok uzun alan adı', 'Uzun ve karmaşık alan adları, asıl alanı gizlemek için kullanılır.');
  if ((host.match(/-/g) || []).length >= 4) add('düşük', 'Çok sayıda tire', 'Alan adında çok fazla tire var (ör. e-devlet-giris-dogrulama). Oltalama alanlarında yaygın.');
  const pathq = deTr(decodeURIComponent((u.pathname + u.search).toLowerCase()).replace(/%/g, ''));
  const words = PATH_WORDS.filter((w) => pathq.includes(w) || deTr(host).includes(w));
  if (words.length >= 2 && !info.official) add('orta', 'Oltalama anahtar kelimeleri', `Adreste “${words.slice(0, 4).join('”, “')}” gibi giriş/ödeme/ceza kelimeleri geçiyor. Kargo, ceza, iade ve hediye bahaneli SMS dolandırıcılığında tipik.`);
  if (DL_EXT.test(u.pathname)) { const ext = u.pathname.match(DL_EXT)[1].toLowerCase(); add(['apk', 'xapk', 'apks'].includes(ext) ? 'yüksek' : 'orta', `Dosya indirme bağlantısı (.${ext})`, ext.startsWith('apk') || ext === 'xapk' || ext === 'apks' ? 'Bağlantı doğrudan bir Android uygulaması (APK) indiriyor. SMS veya WhatsApp ile gelen APK bağlantıları, Türkiye’de bankacılık zararlılarının en yaygın bulaşma yoludur. Yükleme.' : 'Bağlantı doğrudan çalıştırılabilir veya arşiv dosyası indiriyor. Kaynağından emin değilsen indirme.'); }
  if (/%[0-9a-f]{2}/i.test(u.hostname) || (u.href.match(/%[0-9a-f]{2}/gi) || []).length > 12) add('düşük', 'Yoğun kodlanmış karakterler', 'Adreste çok sayıda kodlanmış karakter var; içerik gizlenmeye çalışılıyor olabilir.');
  if (/(redirect|url|next|goto|target|dest)=https?/i.test(u.search)) add('düşük', 'Yönlendirme parametresi', 'Bağlantı başka bir adrese yönlendiriyor. Asıl gideceğin yer, parametredeki ikinci adrestir.');
  const imp = findings.some((f) => /taklidi|Benzer yazılmış|punycode/.test(f.title));
  const others = findings.filter((f) => !/taklidi|Benzer yazılmış/.test(f.title) && (f.sev === 'orta' || f.sev === 'yüksek')).length;
  if (imp && others >= 2) add('yüksek', 'Birden çok oltalama işareti bir arada', 'Marka taklidi ile birlikte başka şüpheli işaretler de var. Bu bağlantı büyük olasılıkla bir dolandırıcılık sayfasıdır; açma, bilgi girme.');
  return finish(Object.assign(info, { findings }));
}

const W = { kritik: 100, yüksek: 45, orta: 18, düşük: 6, bilgi: 0 };
export function combineScore(findings) {
  let keep = 1;
  for (const f of findings) { const w = W[f.sev] || 0; if (w >= 100) return 100; keep *= 1 - w / 100; }
  return Math.round((1 - keep) * 100);
}
export function verdictOf(score) {
  if (score >= 70) return { key: 'danger', label: 'Tehlikeli' };
  if (score >= 40) return { key: 'warn', label: 'Şüpheli' };
  if (score >= 15) return { key: 'low', label: 'Düşük risk' };
  return { key: 'ok', label: 'Temiz' };
}
function finish(r) {
  r.score = combineScore(r.findings); r.verdict = verdictOf(r.score); r.ok = true;
  if (r.official && r.score < 40) r.note = `Resmi ${r.official} alan adı.`;
  return r;
}

// Metin içindeki adresleri çıkar
export function extractUrls(text, max = 200) {
  const re = /\bhttps?:\/\/[^\s"'<>()\\^`{|}]{4,300}/gi;
  const out = new Set(); let m;
  while ((m = re.exec(text)) && out.size < max) out.add(m[0].replace(/[.,;:!?)\]]+$/, ''));
  return [...out];
}
