// İkili AndroidManifest.xml (AXML) ayrıştırıcı. Çıktı: basit eleman ağacı.
const RES_STRING_POOL = 0x0001, RES_XML = 0x0003, RES_XML_START_NS = 0x0100, RES_XML_END_NS = 0x0101,
  RES_XML_START_EL = 0x0102, RES_XML_END_EL = 0x0103, RES_XML_RESMAP = 0x0180;

// Sık kullanılan android: öznitelik kaynak kimlikleri (isim dizesi boşsa yedek)
const ATTR_IDS = {
  0x01010001: 'label', 0x01010002: 'icon', 0x01010003: 'name', 0x01010006: 'permission', 0x0101000f: 'debuggable',
  0x01010010: 'exported', 0x0101000e: 'enabled', 0x0101001c: 'priority', 0x0101020c: 'minSdkVersion', 0x01010270: 'targetSdkVersion',
  0x0101021b: 'versionCode', 0x0101021c: 'versionName', 0x01010024: 'value', 0x01010025: 'resource', 0x010104ec: 'usesCleartextTraffic',
  0x0101001d: 'protectionLevel', 0x01010280: 'allowBackup', 0x0101057a: 'requestLegacyExternalStorage', 0x01010018: 'process',
  0x01010021: 'authorities', 0x0101000c: 'persistent', 0x0101001e: 'excludeFromRecents', 0x01010027: 'scheme', 0x01010028: 'host'
};

function readPool(dv, off, u8) {
  const hdrSize = dv.getUint16(off + 2, true);
  const count = dv.getUint32(off + 8, true);
  const flags = dv.getUint32(off + 16, true);
  const stringsStart = dv.getUint32(off + 20, true);
  const utf8 = (flags & 0x100) !== 0;
  const strs = new Array(count);
  const td = utf8 ? new TextDecoder('utf-8', { fatal: false }) : null;
  for (let i = 0; i < count; i++) {
    const so = off + stringsStart + dv.getUint32(off + hdrSize + i * 4, true);
    try {
      if (utf8) {
        let p = so;
        let n = u8[p++]; if (n & 0x80) p++; // utf16 uzunluk
        let blen = u8[p++]; if (blen & 0x80) blen = ((blen & 0x7f) << 8) | u8[p++];
        strs[i] = td.decode(u8.subarray(p, p + blen));
      } else {
        let p = so;
        let n = dv.getUint16(p, true); p += 2;
        if (n & 0x8000) { n = ((n & 0x7fff) << 16) | dv.getUint16(p, true); p += 2; }
        let s = '';
        for (let k = 0; k < n; k++) s += String.fromCharCode(dv.getUint16(p + k * 2, true));
        strs[i] = s;
      }
    } catch (e) { strs[i] = ''; }
  }
  return strs;
}

function typedValue(dv, p, strs) {
  const dataType = dv.getUint8(p + 3);
  const data = dv.getUint32(p + 4, true);
  switch (dataType) {
    case 0x03: return strs[data] ?? '';
    case 0x12: return data !== 0; // boolean
    case 0x10: return data | 0; // int dec
    case 0x11: return data >>> 0; // int hex
    case 0x01: return '@0x' + data.toString(16); // reference
    case 0x02: return '?0x' + data.toString(16);
    case 0x04: return new DataView(new Uint32Array([data]).buffer).getFloat32(0, true);
    default: return data;
  }
}

export function parseAxml(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length < 8 || dv.getUint16(0, true) !== RES_XML) throw new Error('AXML değil');
  let strs = [], resMap = [];
  const root = { tag: '#root', attrs: {}, children: [] };
  const stack = [root];
  let off = dv.getUint16(2, true);
  const end = Math.min(u8.length, dv.getUint32(4, true) || u8.length);
  while (off + 8 <= end) {
    const type = dv.getUint16(off, true), hsize = dv.getUint16(off + 2, true), size = dv.getUint32(off + 4, true);
    if (size < 8 || off + size > u8.length) break;
    if (type === RES_STRING_POOL) strs = readPool(dv, off, u8);
    else if (type === RES_XML_RESMAP) { const n = (size - hsize) / 4; for (let i = 0; i < n; i++) resMap.push(dv.getUint32(off + hsize + i * 4, true)); }
    else if (type === RES_XML_START_EL) {
      const ext = off + hsize;
      const nameIdx = dv.getUint32(ext + 4, true);
      const attrStart = dv.getUint16(ext + 8, true), attrSize = dv.getUint16(ext + 10, true), attrCount = dv.getUint16(ext + 12, true);
      const el = { tag: strs[nameIdx] || '?', attrs: {}, children: [] };
      for (let i = 0; i < attrCount; i++) {
        const ap = ext + attrStart + i * attrSize;
        const an = dv.getUint32(ap + 4, true);
        let name = strs[an] || '';
        if ((!name || /^\s*$/.test(name)) && resMap[an] && ATTR_IDS[resMap[an]]) name = ATTR_IDS[resMap[an]];
        else if (resMap[an] && ATTR_IDS[resMap[an]]) name = ATTR_IDS[resMap[an]]; // obfuscated adlara karşı kimliği tercih et
        const raw = dv.getUint32(ap + 8, true);
        let val = raw !== 0xffffffff ? strs[raw] : typedValue(dv, ap + 12, strs);
        if (name) el.attrs[name] = val;
      }
      stack[stack.length - 1].children.push(el);
      stack.push(el);
    } else if (type === RES_XML_END_EL) { if (stack.length > 1) stack.pop(); }
    else if (type === RES_XML_START_NS || type === RES_XML_END_NS) { /* yok say */ }
    off += size;
  }
  return root.children[0] || root;
}

function* walk(el) { yield el; for (const c of el.children || []) yield* walk(c); }

// Manifestten güvenlik için gerekli özet
export function summarizeManifest(m) {
  const out = {
    package: m.attrs.package || '', versionName: String(m.attrs.versionName ?? ''), versionCode: m.attrs.versionCode ?? '',
    minSdk: null, targetSdk: null, permissions: [], debuggable: false, cleartext: false, allowBackup: null,
    hasLauncher: false, activities: 0, services: [], receivers: [], providers: 0,
    accessibility: [], deviceAdmin: [], notificationListener: [], smsReceivers: [], bootReceivers: [], label: '',
    customPermissions: [], queries: false, appName: ''
  };
  for (const el of walk(m)) {
    const a = el.attrs;
    switch (el.tag) {
      case 'uses-sdk': out.minSdk = a.minSdkVersion ?? null; out.targetSdk = a.targetSdkVersion ?? null; break;
      case 'uses-permission': case 'uses-permission-sdk-23': if (a.name) out.permissions.push(String(a.name)); break;
      case 'permission': if (a.name) out.customPermissions.push(String(a.name)); break;
      case 'queries': out.queries = true; break;
      case 'application':
        out.debuggable = a.debuggable === true; out.cleartext = a.usesCleartextTraffic === true;
        out.allowBackup = a.allowBackup ?? null; out.label = typeof a.label === 'string' ? a.label : '';
        out.appName = a.name ? String(a.name) : '';
        break;
      case 'activity': case 'activity-alias': {
        out.activities++;
        for (const f of el.children.filter((c) => c.tag === 'intent-filter')) {
          const acts = f.children.filter((c) => c.tag === 'action').map((c) => c.attrs.name);
          const cats = f.children.filter((c) => c.tag === 'category').map((c) => c.attrs.name);
          if (acts.includes('android.intent.action.MAIN') && (cats.includes('android.intent.category.LAUNCHER') || cats.includes('android.intent.category.LEANBACK_LAUNCHER'))) {
            if (a.enabled !== false) out.hasLauncher = true;
          }
        }
        break;
      }
      case 'service': {
        const name = String(a.name || ''); const perm = String(a.permission || '');
        out.services.push(name);
        const acts = [];
        for (const f of el.children.filter((c) => c.tag === 'intent-filter')) for (const c of f.children) if (c.tag === 'action') acts.push(c.attrs.name);
        if (perm === 'android.permission.BIND_ACCESSIBILITY_SERVICE' || acts.includes('android.accessibilityservice.AccessibilityService')) out.accessibility.push(name);
        if (perm === 'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE') out.notificationListener.push(name);
        break;
      }
      case 'receiver': {
        const name = String(a.name || ''); const perm = String(a.permission || '');
        out.receivers.push(name);
        const acts = []; let prio = 0;
        for (const f of el.children.filter((c) => c.tag === 'intent-filter')) {
          if (typeof f.attrs.priority === 'number') prio = Math.max(prio, f.attrs.priority);
          for (const c of f.children) if (c.tag === 'action') acts.push(c.attrs.name);
        }
        if (perm === 'android.permission.BIND_DEVICE_ADMIN' || acts.includes('android.app.action.DEVICE_ADMIN_ENABLED')) out.deviceAdmin.push(name);
        if (acts.some((x) => /SMS_RECEIVED|SMS_DELIVER|WAP_PUSH/.test(x || ''))) out.smsReceivers.push({ name, prio });
        if (acts.some((x) => /BOOT_COMPLETED|QUICKBOOT_POWERON|USER_PRESENT/.test(x || ''))) out.bootReceivers.push(name);
        break;
      }
      case 'provider': out.providers++; break;
    }
  }
  out.permissions = [...new Set(out.permissions)];
  return out;
}
