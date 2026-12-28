// Capacitor köprüsü. Web/PWA sürümünde K = null; cihaz özellikleri gizlenir.
const C = window.Capacitor;
export const isNative = !!(C && C.isNativePlatform && C.isNativePlatform());
export const K = isNative ? ((C.Plugins && C.Plugins.Kalkan) || (C.registerPlugin && C.registerPlugin('Kalkan'))) : null;
export const AppPlugin = isNative ? C.Plugins && C.Plugins.App : null;
export function fileUrl(path) { return C.convertFileSrc(path.startsWith('file://') ? path : 'file://' + path); }
export async function readNativeFile(path) {
  const r = await fetch(fileUrl(path));
  if (!r.ok) throw new Error('Dosya okunamadı (' + r.status + ')');
  return new Uint8Array(await r.arrayBuffer());
}
export function on(event, fn) { if (!K) return { remove() {} }; const h = K.addListener(event, fn); return { remove() { Promise.resolve(h).then((x) => x && x.remove && x.remove()); } }; }
export const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
