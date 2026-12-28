// İzin kuralları (perm-rules.json) değerlendirici. Java tarafındaki RuleEngine ile aynı mantık.
let RULES = null;
export async function loadRules(base = 'rules/') {
  if (RULES) return RULES;
  RULES = await (await fetch(base + 'perm-rules.json')).json();
  return RULES;
}
export function setRules(r) { RULES = r; }
export function rules() { return RULES; }

const short = (p) => String(p).replace(/^android\.permission\./, '');

// input: { permissions: [...], flags: {accessibility, deviceAdmin, notifListener, noLauncher, smsHighPrio, sideloaded, boot, debuggable} }
export function evalPerms(input) {
  if (!RULES) return [];
  const set = new Set();
  for (const p of input.permissions || []) set.add(short(p));
  for (const [k, v] of Object.entries(input.flags || {})) if (v) set.add('@' + k);
  if (set.has('BIND_ACCESSIBILITY_SERVICE')) set.add('@accessibility');
  const matched = [];
  for (const r of RULES.combos) {
    if (!(r.all || []).every((t) => set.has(t))) continue;
    if (r.any && r.any.filter((t) => set.has(t)).length < (r.anyMin || 1)) continue;
    if (r.plus && r.plus.filter((t) => set.has(t)).length < (r.plusMin || 1)) continue;
    if (r.none && r.none.some((t) => set.has(t))) continue;
    matched.push(r);
  }
  const strong = matched.filter((r) => !r.weak);
  const out = matched.filter((r) => {
    if (!r.weak) return true;
    return !strong.some((s) => (r.all || []).every((t) => (s.all || []).includes(t) || (s.any || []).includes(t)));
  });
  return out.map((r) => ({ id: r.id, sev: r.sev, title: r.title, desc: r.desc, fam: r.fam }));
}

// İzin -> kategori listesi (izin denetçisi için)
export function permCategories(perms) {
  const cats = new Set();
  for (const p of perms || []) { const d = RULES && RULES.perms[short(p)]; if (d) cats.add(d.cat); }
  return [...cats];
}
export function permInfo(p) { return RULES && RULES.perms[short(p)]; }
