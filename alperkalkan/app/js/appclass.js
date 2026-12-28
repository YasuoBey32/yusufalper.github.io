// Uygulama sınıflandırması (tek kaynak): tehdit / incele / gizlilik / temiz.
// Tehdit = imza (SHA-256) eşleşmesi VEYA güvenilmeyen + mağaza dışı uygulamada birbirini tamamlayan güçlü zararlı göstergeleri.
// Sistem, ön yüklü, platform/üretici/bilinen yayıncı imzalı uygulamalar ASLA tehdit sayılmaz.
export const TRUST_LABEL = { platform: 'Platform imzalı', system: 'Sistem uygulaması', vendor: 'Üretici imzalı', known: 'Doğrulanmış yayıncı', store: 'Resmi mağaza', none: 'Bilinmeyen kaynak' };
export function isTrusted(a) { return !!(a && (a.trusted || a.system || a.updatedSystem || ['platform', 'system', 'vendor', 'known'].includes(a.trust))); }

const STRONG_DEEP = /Bankacılık truva atı kodu|Gelen SMS’leri gizleyebilir|Uzaktan kontrol \(RAT\)|Kilitleme \+ şifreleme|Bilinen zararlı yazılım/;
export function appClass(a) {
  if (!a) return 'clean';
  if (isTrusted(a)) return (a.privacy && a.privacy.length) || (a.findings && a.findings.length) ? 'privacy' : 'clean';
  let c = a.cls || legacy(a);
  if (a.dbMatch) return 'threat';
  if (a.deep && c !== 'threat' && a.sideloaded) {
    const df = a.deep.findings || [];
    const strong = df.filter((f) => f.sev === 'kritik' || (f.sev === 'yüksek' && STRONG_DEEP.test(f.title)));
    if (strong.length) c = 'threat';
    else if (df.some((f) => f.sev === 'yüksek' || f.sev === 'orta') && (c === 'clean' || c === 'privacy')) c = 'review';
  }
  return c;
}
function legacy(a) { const s = a.score || 0; return s >= 15 && a.sideloaded ? 'review' : (a.findings && a.findings.length ? 'privacy' : 'clean'); }
export function isThreatApp(a) { return appClass(a) === 'threat'; }
export function appRisk(a) {
  const c = appClass(a), s = Math.max(a.score || 0, (a.deep && a.deep.score) || 0);
  if (c === 'threat') return Math.max(70, s);
  if (c === 'review') return Math.max(15, Math.min(39, s || 20));
  return 0;
}
export function clsLabel(c) { return { threat: 'Tehdit', review: 'İncelenmeli', privacy: 'Gizlilik bilgisi', clean: 'Temiz' }[c] || 'Temiz'; }
