// ---- Title & Highlights Generator ---------------------------------------------------------------
// Per user 2026-10-26: a checklist of what goes into the listing, kept per Marketplace > Brand > Category >
// Fitment (Universal / Specific). The attributes offered are the ones with data for that category's VPNs:
// vendor data (Level 1), our system, and the prepped SEMA fitment, plus typed keywords. ONE priority list
// (drag, ▲▼ or type the number): the title takes items in that order while they fit; whatever doesn't fit
// goes to the highlights (ONE subtitle-style line - Amazon, or Custom when switched on; eBay and Walmart are
// title only). Fitment stays in the title when a version of it fits (genFitLevels), else it leads the
// highlights. An item's format can hold a short and a long form ("{v}\"|{v} inch"); the leftover title room
// goes to the most detailed fitment first, then to the longer forms (the reference titles fill up to 75).
// Saved in gen_recipes.
const GEN_MARKETS = ['Amazon', 'eBay', 'Walmart', 'Custom'];
const GEN_BRANDS = ['OxGord', 'Fuel Rider', 'MotorUp America', 'Cabrillo', 'Custom'];   // Cabrillo added 2026-11-12 (user)
// Strict limits (user 2026-10-26). Custom = typed per checklist (title, highlights on/off, highlights).
const GEN_LIMITS = { amazon: { title: 75, hl: 125, hlOn: true }, ebay: { title: 80, hl: 0, hlOn: false }, walmart: { title: 150, hl: 0, hlOn: false } };
const GEN_HL_SEP = ', ';   // highlights read as one subtitle line (user: no " | ")
// Fitment lead-in, most preferred first ("Compatible with" whenever it fits)
const GEN_FIT_WORDS = { amazon: ['Compatible with', 'for'], other: ['Compatible with', 'Designed for', 'Fits', 'For'] };
// Fitment shortening steps (user 2026-10-26): drop the years first, then the trims, then the models.
// "Select" is added whenever years or trims are left out, so the listing doesn't claim it fits them all.
const GEN_LVL_NAMES = { 1: 'full', 2: 'make, model and trim — years left out (Select)', 3: 'years, make and model — trims left out (Select)',
  4: 'make and model only (Select)', 5: 'make and vehicle type (Select)' };
const GEN_MAKE_SHORT = { Chevrolet: 'Chevy' };   // only when the full name won't fit
const GEN_VT_PLURAL = { SUV: 'SUVs', Truck: 'Trucks', Car: 'Cars', Van: 'Vans' };
// Per user 2026-10-26: Marketplace, Brand and Fitment come from each request row, so a checklist is kept
// per CATEGORY only. genSel.market / brand / fit are just "Preview as" settings for the checklist preview.
const GEN_SEL_KEY = 'genSel.v1';
let genSel = { market: 'Amazon', brand: 'OxGord', cat: '', fit: 'Specific' };
try { const s = JSON.parse(localStorage.getItem(GEN_SEL_KEY) || 'null'); if (s) genSel = Object.assign(genSel, s); } catch (e) {}
if (!GEN_MARKETS.includes(genSel.market)) genSel.market = 'Amazon';
// genSel.brand = the "Brand name" box above the priority rows (user 2026-11-12): any typed name, used by the
// preview and by request rows whose Brand column is blank
if (typeof genSel.brand !== 'string' || genSel.brand === 'Custom') genSel.brand = 'OxGord';
if (genSel.fit !== 'Universal') genSel.fit = 'Specific';
const genSaveSel = () => { try { localStorage.setItem(GEN_SEL_KEY, JSON.stringify(genSel)); } catch (e) {} };
let GEN_RECIPES = new Map(), GEN_PRESETS = new Map(), GEN_CAT_PRESET = new Map(), genDrafts = new Map(), genCur = null, genCurKey = '', genSample = '';
let genPresetDelArm = '';   // a preset armed for delete (click twice)
// Preset formats (user 2026-11-12): name -> {items, univ}; genFmtDelArm = a format armed for delete (click × twice)
let GEN_FORMATS = new Map(), genFmtDelArm = '', genFmtMsg = { cls: '', html: '' };
let genFitMap = null, genPoolRows = [], genCat = [], genCatMap = new Map(), genDrag = null, genDragOk = false;

const genMarketName = () => genSel.market;
const genBrandName = () => genSel.brand;
const genKey = () => genSel.cat;
const genReady = () => !!genSel.cat;
// Fitment-only items: used on Specific rows, left out (quietly) on Universal rows - and the other way round
const GEN_FIT_ONLY = new Set(['gen:fit', 'gen:vtype', 'gen:ptype']);
const genClean = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const genNewRecipe = () => ({ items: [], titleMax: 0, hlMax: 0, hlOn: true, univ: 'Universal Fit' });
// Checklists saved before the single list had separate title / highlights lists: title first, then highlights
// Years / makes / models alone are not offered any more (user: "year alone is illogical") - a checklist
// that still has them gets the whole fitment (years + make + model + trim) in that place instead.
const GEN_FIT_PARTS = new Set(['gen:years', 'gen:makes', 'gen:models']);
const genItems = rc => {
  const raw = rc.items || [...(rc.title || []), ...(rc.hl || []).filter(h => !(rc.title || []).some(t => t.key === h.key))].map(it => ({ key: it.key }));
  if (!raw.some(it => GEN_FIT_PARTS.has(it.key))) return raw;
  const out = [];
  raw.forEach(it => { const k = GEN_FIT_PARTS.has(it.key) ? 'gen:fit' : it.key; if (!out.some(o => o.key === k)) out.push(k === it.key ? it : { key: k }); });
  return out;
};
const genItemLabel = (key, it) => key.startsWith('kw:') ? 'Keyword' + (it && it.text ? ` “${it.text}”` : '')
  : (genCatMap.get(key) || {}).label || (key === 'gen:fit' ? 'Fitment' : key === 'sys:cat' ? 'Category' : key.replace(/^[a-z]+:/, ''));
// Short | long forms offered when an attribute is ticked (as in the reference wheel skin titles)
// Radial size reads as a phrase when there's room (user 2026-10-26: "for R16 Truck Wheels"); a form whose
// {Vehicle type} has no value drops out, so it falls back to "for R16 Wheels" / "R16".
const genDefaultFmt = key => /^v:Wheel Diameter/i.test(key) ? '{v}"|{v} inch' : /^v:Quantity/i.test(key) ? '{n} Pc|{n}-Pack'
  : key === 'sys:radial' ? '{v}|for {v} Wheels|for {v} {Vehicle type} Wheels' : '';
// Fuller highlights wording offered when an attribute is ticked (cohesion, user 2026-10-26) - editable per item
const GEN_HL_DEFAULTS = [
  [/^v:Mounting/i, 'Easy {v} Installation|Easy {v} Installation, No Tools Required'],
  [/^v:Material$/i, '{v}|Durable {v} Construction'],
  [/^v:(Color|Finish)$/i, '{v}|{v} Finish'],
  [/^v:Quantity/i, 'Set of {n}|Complete Set of {n}'],
  [/^v:Wheel Diameter/i, 'Fits {v} Inch Wheels'],
  [/^sys:radial$/, 'for {v} Wheels|for {v} {Vehicle type} Wheels|Custom Fit for {v} {Vehicle type} Wheels'],
];
const genDefaultHl = key => (GEN_HL_DEFAULTS.find(([re]) => re.test(key)) || [])[1] || '';
// An item's wordings: what was typed, else the default for that attribute (also for items saved before the
// defaults existed). An emptied box ('') means "plain value" and stays that way.
const genFmtOf = it => (it.fmt == null ? genDefaultFmt(it.key) : it.fmt) || '';
const genHlFmtOf = it => (it.hlFmt == null ? genDefaultHl(it.key) : it.hlFmt) || '';
// Reference formats (user 2026-10-27, "Wheel Skins/ Hubcaps Title/ Highlight Ref Format"): shown under the
// keyword box for their categories, with "Use this format" = this priority order. A category with no preset
// also uses its reference format in bulk requests. Fitment leads with "for" as in the reference; wordings are
// fixed ('' = plain value) so the title reads exactly like the example.
const GEN_REF_FORMATS = [{
  cats: ['Wheel Skins', 'Hubcaps'], name: 'Wheel Skins / Hubcaps',
  title: 'OxGord 17" Snap-On Black Rim Covers for 2025-2026 Nissan Frontier SV 4-Pack',
  hl: 'Custom Wheel Covers/ Tire Cap for R17 Truck Styled/ Alloy Wheels/Rims Only -ABS Plastic Impostor Wheels Skins',
  titleParts: ['Brand', 'Wheel size (17" / 17 inch)', 'Installation (Snap-On)', 'Color', '“Rim Covers”', 'for + Fitment (years make model trim)', 'Pack (4-Pack / 4 Pc)'],
  hlParts: ['“Custom Wheel Covers/ Tire Cap for”', 'Radial size (R17)', 'Vehicle type (Truck)', '“Styled/ Alloy Wheels/Rims Only -ABS Plastic Impostor Wheels Skins”'],
  items: [
    { key: 'gen:brand' },
    { key: 'v:Wheel Diameter (in)', fmt: '{v}"|{v} inch', hlFmt: '' },
    { key: 'v:Mounting / Installation Type', fmt: '{first}', hlFmt: '' },   // "Snap-On/Center Retention" -> "Snap-On"
    { key: 'v:Color', fmt: '', hlFmt: '' },
    { key: 'kw:ref-noun', text: 'Rim Covers' },
    { key: 'gen:fit', words: ['for', 'Compatible with'] },
    { key: 'v:Quantity (Set Of)', fmt: '{n} Pc|{n}-Pack', hlFmt: '' },
    // the full reference phrase when there's room; shorter ones when the fitment also had to go in the highlights
    { key: 'kw:ref-hl', where: 'hl', text: 'Custom Wheel Covers/ Tire Cap for {Radial size} {Vehicle type} Styled/ Alloy Wheels/Rims Only -ABS Plastic Impostor Wheels Skins' +
      '|Custom Wheel Covers/ Tire Cap for {Radial size} Styled/ Alloy Wheels/Rims Only -ABS Plastic Impostor Wheels Skins' +
      '|Custom Wheel Covers/ Tire Cap for {Radial size} {Vehicle type} Styled Alloy Wheels -ABS Impostor Wheel Skins' +
      '|Wheel Covers for {Radial size} {Vehicle type} Styled Alloy Wheels -ABS Impostor Skins|Wheel Covers for {Radial size} Alloy Wheels' },
  ],
}];
const genRefFor = cat => GEN_REF_FORMATS.find(r => r.cats.some(c => hubLvlNorm(c) === hubLvlNorm(cat))) || null;
// One-click phrases joining several attributes (cohesion), offered when the category has the attributes
const GEN_PHRASES = [
  { needs: ['sys:radial'], text: 'for {Radial size} {Vehicle type} Wheels|for {Radial size} Wheels' },
  { needs: ['v:Wheel Diameter (in)'], text: 'Fits {Wheel Diameter (in)} Inch {Vehicle type} Wheels|Fits {Wheel Diameter (in)} Inch Wheels' },
  { needs: ['v:Mounting / Installation Type'], text: 'Easy {Mounting / Installation Type} Installation, No Tools Required|Easy {Mounting / Installation Type} Installation' },
  { needs: ['v:Material'], text: 'Made of Durable {Material}|{Material} Construction' },
  { needs: ['v:Color', 'v:Finish'], text: '{Color} {Finish} Finish|{Color} Finish' },
];
// Limits for a marketplace name; anything that isn't Amazon / eBay / Walmart is Custom and uses the limits
// typed in the Bulk request box (0 = none)
function genLimits(market) {
  const L = GEN_LIMITS[String(market || '').trim().toLowerCase()];
  if (L) return Object.assign({ fixed: true }, L);
  const num = id => Math.max(0, parseInt(document.getElementById(id).value, 10) || 0);
  return { title: num('genBkTitleMax'), hl: num('genBkHlMax'), hlOn: document.getElementById('genBkHlOn').checked, fixed: false };
}
const genCtx = () => ({ market: genMarketName(), brand: genBrandName(), fit: genSel.fit, lim: genLimits(genSel.market) });
// Request-row values, matched ignoring case / spacing; anything else is kept as typed (a custom marketplace / brand)
const genCanonMarket = s => GEN_MARKETS.find(m => m !== 'Custom' && hubLvlNorm(m) === hubLvlNorm(s)) || String(s || '').trim();
const genCanonBrand = s => GEN_BRANDS.find(b => b !== 'Custom' && hubLvlNorm(b) === hubLvlNorm(s)) || String(s || '').trim();
const genCanonFit = s => {
  const t = hubLvlNorm(s);
  return /^u/.test(t) ? { fit: 'Universal' } : /^s/.test(t) ? { fit: 'Specific' }
    : { fit: 'Specific', note: t ? `Fitment “${String(s).trim()}” not recognised — used Specific` : 'Fitment blank — used Specific' };
};
const genRoom = (arr, max, sep) => max ? max - arr.join(sep).length - (arr.length ? sep.length : 0) : Infinity;

// ---- Fitment shortener: SEMA lines -> the most detailed text that fits ----
// Level 1 = year(s) make model (trims); 2 = "Select" make model (trims), no years; 3 = year(s) make models,
// no trims ("Select" when it had trims); 4 = "Select" make models; 5 = "Select" make + vehicle type
// ("Select Toyota Trucks"). Years never stand alone. Whatever shares exactly the same years is merged
// (trims of a model, models of a make). Years stay exact (a gap stays a gap: "1974, 1987-1991"); levels
// with years are tried with full years, then short years ("1987-91"). Entries are joined with "; ".
const genFitCache = new WeakMap();
function genYears(v) {
  const s = new Set();
  (v.segs && v.segs.length ? v.segs : [fitRange(v.from, v.to)]).forEach(g => {
    const m = String(g).match(/^(\d{4})(?:-(\d{4}))?$/);
    if (m) for (let y = +m[1]; y <= +(m[2] || m[1]); y++) s.add(y);
  });
  return s;
}
function genYrText(set, short) {
  const ys = [...set].sort((a, b) => a - b), out = [];
  for (let i = 0; i < ys.length;) {
    let j = i;
    while (j + 1 < ys.length && ys[j + 1] === ys[j] + 1) j++;
    const a = ys[i], b = ys[j];
    out.push(a === b ? String(a) : short && Math.floor(a / 100) === Math.floor(b / 100) ? `${a}-${String(b).slice(2)}` : `${a}-${b}`);
    i = j + 1;
  }
  return out.join(', ');
}
function genFitLevels(f) {
  if (genFitCache.has(f)) return genFitCache.get(f);
  const veh = (f.d.veh || []).map(v => ({ make: v.make || '', model: v.model || '', sub: v.sub || '', ys: genYears(v) })).filter(v => v.make && v.ys.size);
  const makeIdx = new Map();
  veh.forEach(v => { if (!makeIdx.has(v.make)) makeIdx.set(v.make, makeIdx.size); });
  const yk = s => [...s].sort((a, b) => a - b).join(',');
  const union = list => { const s = new Set(); list.forEach(v => v.ys.forEach(y => s.add(y))); return s; };
  const groupBy = (arr, fn) => { const m = new Map(); arr.forEach(v => { const k = fn(v); if (!m.has(k)) m.set(k, []); m.get(k).push(v); }); return [...m.values()]; };
  const sortE = arr => arr.sort((a, b) => (makeIdx.get(a.make) - makeIdx.get(b.make)) || (Math.min(...a.ys) - Math.min(...b.ys)) || a.name.localeCompare(b.name));
  // level 1: per make + model, lines with the same years merge their trims (a line without a trim = all
  // trims); then models of one make with the same years AND trims merge ("F-250 Super Duty, F-350 Super Duty (XL, XLT)")
  const t1 = [];
  groupBy(veh, v => v.make + '\u0001' + v.model).forEach(ms => groupBy(ms, v => yk(v.ys)).forEach(g => {
    const subs = g.some(v => !v.sub) ? [] : [...new Set(g.map(v => v.sub))];
    t1.push({ make: g[0].make, model: g[0].model, ys: g[0].ys, subs });
  }));
  const e1 = groupBy(t1, v => [v.make, yk(v.ys), v.subs.join('\u0002')].join('\u0001')).map(g => ({ make: g[0].make, ys: g[0].ys,
    name: `${g[0].make} ${g.map(v => v.model).filter(Boolean).join(', ')}`.trim()
      + (g[0].subs.length === 1 && g.length === 1 ? ` ${g[0].subs[0]}` : g[0].subs.length ? ` (${g[0].subs.join(', ')})` : '') }));   // one trim reads "Equinox LT"
  const hasTrims = veh.some(v => v.sub), makes = [...makeIdx.keys()];
  const trimTxt = subs => subs.length === 1 ? ` ${subs[0]}` : subs.length ? ` (${subs.join(', ')})` : '';
  // level 2: no years - per make, each model with all its trims ("Select Chevrolet Equinox LT, Blazer (LT, RS)")
  const e2 = makes.map(mk => `${mk} ` + groupBy(veh.filter(v => v.make === mk), v => v.model).map(g =>
    g[0].model + trimTxt(g.some(v => !v.sub) ? [] : [...new Set(g.map(v => v.sub))])).join(', '));
  // level 3: no trims - per make + model all years; models of one make with the same years merge
  const mm = groupBy(veh, v => v.make + '\u0001' + v.model).map(g => ({ make: g[0].make, model: g[0].model, ys: union(g) }));
  const e3 = groupBy(mm, v => v.make + '\u0001' + yk(v.ys)).map(g => ({ make: g[0].make, ys: g[0].ys, name: `${g[0].make} ${g.map(v => v.model).filter(Boolean).join(', ')}`.trim() }));
  // level 4: no years, no trims - makes + models; level 5: makes + vehicle type ("Select Toyota Trucks")
  const e4 = makes.map(mk => `${mk} ${[...new Set(veh.filter(v => v.make === mk).map(v => v.model))].join(', ')}`);
  const e5 = makes.map(mk => {
    const ts = genVtTypes((f.d.veh || []).filter(v => v.make === mk));
    return `${mk} ${ts.length ? ts.map(t => GEN_VT_PLURAL[t] || t + 's').join('/') : 'Vehicles'}`;
  });
  const out = [], seen = new Set();
  const put = (lvl, text) => { if (text && !seen.has(text)) { seen.add(text); out.push({ lvl, text }); } };
  sortE(e1); [false, true].forEach(sh => put(1, e1.map(e => `${genYrText(e.ys, sh)} ${e.name}`).join('; ')));
  put(2, 'Select ' + e2.join('; '));
  sortE(e3); [false, true].forEach(sh => put(3, (hasTrims ? 'Select ' : '') + e3.map(e => `${genYrText(e.ys, sh)} ${e.name}`).join('; ')));
  put(4, 'Select ' + e4.join('; '));
  put(5, 'Select ' + e5.join(', '));
  genFitCache.set(f, out);
  return out;
}
// Fitment texts (up to maxLvl) in order of preference: most detailed first; within a level the full make
// name before the short one (Chevrolet before Chevy), then the most preferred lead-in - so the first one
// that fits is the answer (detail beats wording, and Chevy only when it keeps more detail)
// prefer = the fitment item's own lead-in order (a reference format may want "for" first), else the marketplace's
function genFitCands(f, market, maxLvl, prefer) {
  const words = prefer && prefer.length ? prefer : String(market).toLowerCase() === 'amazon' ? GEN_FIT_WORDS.amazon : GEN_FIT_WORDS.other, out = [];
  for (const c of genFitLevels(f)) {
    if (c.lvl > maxLvl) break;
    let short = c.text;
    Object.entries(GEN_MAKE_SHORT).forEach(([a, b]) => { short = short.replace(new RegExp(`\\b${a}\\b`, 'g'), b); });
    words.forEach(w => out.push({ s: `${w} ${c.text}`, lvl: c.lvl }));
    if (short !== c.text) words.forEach(w => out.push({ s: `${w} ${short}`, lvl: c.lvl, short: true }));
  }
  return out;
}
// A value by attribute name for {Name} in keywords / formats: brand, years, makes, models, our-system
// columns by label, or any vendor column (case doesn't matter)
const GEN_TOK = { brand: 'gen:brand', years: 'gen:years', makes: 'gen:makes', models: 'gen:models', 'part type (sema)': 'gen:ptype', 'wheel size': 'sys:size', 'vehicle type': 'gen:vtype', 'radial size': 'sys:radial' };
function genTokVal(name, x, f, rc, ctx) {
  const lo = name.toLowerCase();
  if (GEN_TOK[lo]) return genVal(x, GEN_TOK[lo], f, rc, ctx);
  const sys = HUB_VB_SYS.find(c => c.label.toLowerCase() === lo);
  if (sys) return hubVbColText(x, sys.key);
  const k = Object.keys(x.d).find(c => c.toLowerCase() === lo);
  return k ? x.d[k] : '';
}
// Fill one form: {v} = the item's value, {n} = its first number, {Name} = another attribute. null when a token is empty.
function genFill(tpl, v, x, f, rc, ctx) {
  let ok = true;
  const s = tpl.replace(/\{([^{}]+)\}/g, (m, name) => {
    const lo = name.trim().toLowerCase();
    // {first} = the value up to a "/" "," ";" ("Snap-On/Center Retention" -> "Snap-On")
    const r = lo === 'v' ? v : lo === 'n' ? (String(v).match(/\d+(?:\.\d+)?/) || [''])[0] : lo === 'first' ? String(v).split(/\s*[\/,;]\s*/)[0].trim()
      : genClean(genTokVal(name.trim(), x, f, rc, ctx));
    if (!r) ok = false;
    return r;
  });
  return ok ? genClean(s) : null;
}
// The forms an item can take for one VPN, shortest first: {vs} or {none: reason}
// which = 'hl': the item's highlights wording (it.hlFmt) when it has one - a fuller, more marketable phrase
// for the highlights ("Easy {v} Installation") while the title keeps the short form
function genVariants(it, x, f, rc, ctx, which) {
  const kw = it.key.startsWith('kw:');
  const v = kw ? '' : genClean(genVal(x, it.key, f, rc, ctx));
  if (!kw && !v) return { none: 'no value' };
  const tpl = which === 'hl' && genHlFmtOf(it).trim() ? genHlFmtOf(it) : kw ? (it.text || '') : genFmtOf(it).trim() || '{v}';
  const vs = [...new Set(tpl.split('|').map(t => genFill(t, v, x, f, rc, ctx)).filter(Boolean))].sort((a, b) => a.length - b.length);
  return vs.length ? { vs } : { none: kw ? 'empty, or a {value} in it has no data' : 'format left nothing' };
}

function genLoad() {
  GEN_PRESETS = new Map(); GEN_CAT_PRESET = new Map(); genFitMap = null;
  try {
    queryDb(`SELECT name, data, updated_at FROM gen_presets ORDER BY name COLLATE NOCASE`).forEach(r => {
      try { GEN_PRESETS.set(r.name, Object.assign(JSON.parse(r.data), { _at: r.updated_at })); } catch (e) {}
    });
    queryDb(`SELECT category, preset FROM gen_cat_preset`).forEach(r => GEN_CAT_PRESET.set(r.category, r.preset));
  } catch (e) { /* tables appear after ensureSchema */ }
  GEN_FORMATS = new Map();
  try {
    queryDb(`SELECT name, data, updated_at FROM gen_formats ORDER BY name COLLATE NOCASE`).forEach(r => {
      try { GEN_FORMATS.set(r.name, Object.assign(JSON.parse(r.data), { _at: r.updated_at })); } catch (e) {}
    });
  } catch (e) {}
  genRecipesBuild();
  genCurKey = null; genOpen();
}
// GEN_RECIPES = category -> the setup it uses (its assigned preset). Bulk requests and the editor read this.
function genRecipesBuild() {
  GEN_RECIPES = new Map();
  GEN_CAT_PRESET.forEach((p, cat) => { if (GEN_PRESETS.has(p)) GEN_RECIPES.set(cat, GEN_PRESETS.get(p)); });
}
const genPresetUsers = name => [...GEN_CAT_PRESET].filter(([, p]) => p === name).map(([c]) => c).sort();
// Point the working checklist at the current selection. Unsaved edits are kept as a draft per checklist,
// so stepping to another category and back doesn't lose them.
function genOpen(stepsToo = true) {
  const k = genReady() ? genKey() : '';
  if (k !== genCurKey) {
    genCurKey = k;
    const src = k && (genDrafts.get(k) || GEN_RECIPES.get(k));
    genCur = k ? Object.assign(genNewRecipe(), src ? JSON.parse(JSON.stringify(src)) : {}) : null;
    if (genCur && (genCur.title || genCur.hl)) { genCur.items = genItems(Object.assign({}, genCur, { items: null })); delete genCur.title; delete genCur.hl; }
    else if (genCur) genCur.items = genItems(genCur);
    genSample = ''; genPresetMsg = { cls: '', html: '' };
  }
  if (stepsToo) genRenderSteps();
  genRenderBody();
}
function genTouch(parts = 'all') {   // the working checklist changed
  if (!genCur) return;
  genDrafts.set(genCurKey, genCur);
  genRenderHead();
  if (parts === 'all') { genRenderChecklist(); genRenderLists(); }
  genRenderPreview();
}
function genPool() {
  if (!hubVbRows) hubVbBuildRows();
  return genSel.cat ? hubVbRows.filter(x => x.cat === genSel.cat) : [];
}
function genFitOf(x) {   // prepped SEMA fitment for a vendor row (by VPN or PIES part number, with or without IWC / CCI)
  if (!genFitMap) {
    genFitMap = new Map();
    FIT.forEach(f => { const a = hubVlKey(f.part); [a, fitStrip(a)].forEach(k => { if (k && !genFitMap.has(k)) genFitMap.set(k, f); }); });
  }
  for (const k of [hubVlKey(x.vpn), hubVlKey(x.d['PIES Part Number'])]) {
    if (!k) continue;
    const f = genFitMap.get(k) || genFitMap.get(fitStrip(k));
    if (f) return f;
  }
  return null;
}
function genVal(x, key, f, rc, ctx) {
  switch (key) {
    case 'gen:brand': return ctx.brand;
    case 'gen:univ': return rc.univ || '';
    case 'gen:fit': { const L = f ? genFitLevels(f) : []; return L.length ? 'Compatible with ' + L[0].text : ''; }
    case 'gen:years': {
      const v = f ? (f.d.veh || []) : [];
      return v.length ? fitRange(Math.min(...v.map(a => +a.from)), Math.max(...v.map(a => +a.to))) : '';
    }
    case 'gen:makes': return f ? (f.d.makes || []).join(', ') : '';
    case 'gen:models': return f ? (f.d.models || []).join(', ') : '';
    case 'gen:ptype': return f ? f.d.label || '' : '';
    case 'gen:vtype': return genVehType(f);
    default: return hubVbColText(x, key);
  }
}
// Attributes offered for the category: listing items, fitment (Specific) and every vendor / our-system
// column with data for the category's VPNs. Photo and link columns are left out.
function genCatalog(pool) {
  const out = [], fits = new Map(), ctx = genCtx();
  pool.forEach(x => fits.set(x, genFitOf(x)));
  const add = (key, label, group, isFit) => {
    let n = 0, sample = '';
    pool.forEach(x => {
      const f = fits.get(x);
      if (isFit && !f) return;
      const v = genClean(genVal(x, key, f, genCur, ctx));
      if (v) { n++; if (!sample) sample = v; }
    });
    return { key, label, group, n, sample };
  };
  out.push(add('gen:brand', 'Brand name', 'LISTING'));   // value = request row's Brand, else the Brand name box
  out.push(add('gen:univ', 'Universal fit phrase (Universal rows only — type it in the box, e.g. Universal Fit)', 'LISTING'));
  [['gen:fit', 'Fitment — years + make + model + trim, shortened to fit the title, else moved to the highlights'], ['gen:vtype', 'Vehicle type — SUV / Truck / Car / Van (ACES reference)'],
    ['gen:ptype', 'Part type (SEMA)']].forEach(([k, l]) => out.push(add(k, l, 'FITMENT (SEMA) — Specific rows only', true)));
  const skip = new Set(['sys:photo', 'sys:gallery', 'sys:photos', 'sys:brands', 'sys:skus']);
  const cols = [];
  hubVbColCatalog().forEach(c => {
    if (skip.has(c.key) || /^v:(Main Image|Additional Image \d+)$/.test(c.key)) return;
    let n = 0, url = 0, sample = '';
    pool.forEach(x => { const v = genClean(hubVbColText(x, c.key)); if (!v) return; n++; if (/^https?:\/\//i.test(v)) url++; if (!sample) sample = v; });
    if (!n || url > n / 2) return;
    const group = c.key === 'sys:radial' ? 'PRODUCT ATTRIBUTES' : c.key.startsWith('sys:') ? 'OUR SYSTEM' : c.group === 'ATTRIBUTES' ? 'PRODUCT ATTRIBUTES' : c.group;
    cols.push({ key: c.key, label: c.key === 'sys:size' ? 'Wheel size' : c.label, group, n, sample });
  });
  // product attributes first (most-filled on top), then our system, Hollander, and the reference-only vendor groups
  const rank = g => { const i = GEN_GRP_ORDER.indexOf(g); return i < 0 ? GEN_GRP_ORDER.length : i; };
  cols.map((c, i) => [c, i]).sort((a, b) => rank(a[0].group) - rank(b[0].group)
    || (a[0].group === 'PRODUCT ATTRIBUTES' ? b[0].n - a[0].n : 0) || a[1] - b[1]).forEach(([c]) => out.push(c));
  return out;
}
const GEN_GRP_ORDER = ['PRODUCT ATTRIBUTES', 'OUR SYSTEM', 'WHEEL FITMENT (Hollander)', 'IDENTITY'];
// One VPN through a checklist. ctx = {market, brand, fit, lim}. Returns {title, hl (null = no highlights
// for this marketplace), left[] (what was skipped / shortened / moved, and why), where[] (per item:
// 'title' | 'hl' | 'skip'), missMand[] (mandatory items that didn't make it), f, noFit}.
// Items are Mandatory for Title (genKind 't': title only), Mandatory Title + Highlight ('m': title or the
// highlights) or Optional ('o') - user 2026-10-26 / 2026-11-12; optional ones go in only where there's room;
// fill both fields as much as the limits allow (SEO).
//  0  Mandatory for Title, in priority order, join the title first; one that doesn't fit is "Mandatory missing"
//  1  mandatory, in priority order, join the title at their shortest form while they fit; the rest go
//     to the highlights (fitment first); one that fits in neither is flagged "Mandatory missing"
//  2  optional, in priority order, take any room left: title first, then the highlights
//  3  leftover room in each field -> the most detailed fitment first, then the longer form of each item
//  Each field lists its items in priority order (the highlights start with the fitment when it's there).
function genBuild(x, rc, ctx) {
  const lim = ctx.lim, f = ctx.fit === 'Specific' ? genFitOf(x) : null, noFit = ctx.fit === 'Specific' && !f;
  const items = genItems(rc), where = items.map(() => 'skip'), left = [], missMand = [];
  // Specific means the listing must carry its fitment (user 2026-10-26): none -> "Missing fitment", nothing generated
  if (noFit) return { title: '', hl: lim.hlOn ? '' : null, left: [], where, missMand, placed: { title: [], hl: [], skip: [] }, f, noFit, lim };
  const os = [];
  items.forEach((it, i) => {
    if (ctx.fit === 'Specific' ? it.key === 'gen:univ' : GEN_FIT_ONLY.has(it.key)) return;   // not for this row's fitment type
    const label = genItemLabel(it.key, it).replace(/ — .*$/, ''), kind = genKind(it), opt = kind === 'o', tonly = kind === 't';
    if (it.key === 'gen:fit') {
      if (!f) return;
      // with highlights, the title keeps at least make + model; the highlights may go down to make + vehicle type
      // (a title-only fitment may shorten all the way, since it can't move to the highlights)
      const tcs = genFitCands(f, ctx.market, lim.hlOn && !tonly ? 4 : 5, it.words), hcs = lim.hlOn && !tonly ? genFitCands(f, ctx.market, 5, it.words) : [];
      os.push({ i, label, opt, tonly, fit: true, tcs, hcs });
      return;
    }
    const r = genVariants(it, x, f, rc, ctx);
    if (r.none) { left.push(`${opt ? 'Optional' : 'MANDATORY'} ${label}: ${r.none}`); if (!opt) missMand.push(label); return; }
    const h = genHlFmtOf(it).trim() ? genVariants(it, x, f, rc, ctx, 'hl') : r;
    os.push({ i, label, opt, tonly, vs: r.vs, hvs: h.vs || r.vs });
  });
  const shortest = cs => cs.length ? Math.min(...cs.map(c => c.s.length)) : Infinity;
  const minT = o => o.fit ? shortest(o.tcs) : o.vs[0].length, minH = o => o.fit ? shortest(o.hcs) : o.hvs[0].length;
  const tmax = lim.title || Infinity, hmax = lim.hl || Infinity, T = [], H = [];
  let tUsed = 0, hUsed = 0;
  // No repeats (cohesion, user 2026-10-26): an item whose words are all already in the title / highlights
  // ("Silver" twice, "Wheel Skins" + "Wheel Skins/ Impostor") is left out - it counts as said, not missing
  const wordsOf = s => String(s).toLowerCase().match(/[a-z0-9]+/g) || [], said = new Set();
  const isSaid = o => { if (o.fit) return false; const w = wordsOf(o.vs[0]); return w.length > 0 && w.every(x => said.has(x)); };
  const say = (o, vs) => { if (!o.fit) wordsOf(vs[0]).forEach(x => said.add(x)); };
  const addT = o => { const need = minT(o) + (T.length ? 1 : 0); if (tUsed + need > tmax) return false; T.push(o); tUsed += need; say(o, o.vs); return true; };
  const addH = o => {
    if (!lim.hlOn) return false;
    const need = minH(o) + (H.length ? GEN_HL_SEP.length : 0);
    if (hUsed + need > hmax) return false;
    H.push(o); hUsed += need; say(o, o.hvs); return true;
  };
  const skipSaid = o => { if (!isSaid(o)) return false; left.push(`${o.label}: left out — its words are already in the text`); return true; };
  // An item with it.where = 'hl' (e.g. the reference highlights phrase) tries the highlights first and only goes
  // in the title when the marketplace has none / they're full
  const prefHl = o => items[o.i].where === 'hl' && lim.hlOn;
  const addPref = o => (prefHl(o) ? addH(o) || addT(o) : addT(o));
  // 0 Mandatory for Title (user 2026-11-12): first claim on the title, never moved to the highlights
  os.filter(o => o.tonly && !skipSaid(o) && !addT(o)).forEach(o => {
    missMand.push(o.label);
    left.push(`MANDATORY (title) ${o.label}: didn't fit the title`);
  });
  // 1 Mandatory Title + Highlight
  os.filter(o => !o.opt && !o.tonly && !skipSaid(o) && !addPref(o)).sort((a, b) => (b.fit ? 1 : 0) - (a.fit ? 1 : 0)).forEach(o => {
    if (addH(o)) { if (o.fit) left.push('Fitment moved to highlights'); return; }
    missMand.push(o.label);
    left.push(`MANDATORY ${o.label}: didn't fit the title${lim.hlOn ? ' or the highlights' : ''}`);
  });
  // 2 a mandatory fitment takes its most detailed version that fits BEFORE any optional item gets room
  //   (an optional item must never cost the fitment its years or trims)
  const growFit = (arr, max, which) => {
    const fo = arr.find(o => o.fit && !o.grown); if (!fo) return 0;
    const cs = which === 'title' ? fo.tcs : fo.hcs, m = shortest(cs), spare = max - (which === 'title' ? tUsed : hUsed);
    const c = cs.find(c => c.s.length - m <= spare);
    fo.s = c.s; fo.grown = true;
    if (c.lvl > 1) left.push(`Fitment shortened to ${GEN_LVL_NAMES[c.lvl]} (${which})`);
    if (c.short) left.push(`Chevrolet shortened to Chevy (${which})`);
    return c.s.length - m;
  };
  tUsed += growFit(T, tmax, 'title');
  hUsed += growFit(H, hmax, 'highlights');
  // 3 optional
  os.filter(o => o.opt).forEach(o => {
    if (skipSaid(o)) return;
    if (addPref(o)) return;
    if (addH(o)) { if (o.fit) left.push('Fitment moved to highlights'); return; }
    left.push(`Optional ${o.label}: no room left`);
  });
  tUsed += growFit(T, tmax, 'title');   // an optional fitment that just got in
  hUsed += growFit(H, hmax, 'highlights');
  // 4 leftover room -> the longer form of each item, in priority order. A longer form is only taken when
  //   the words it adds aren't already in the title / highlights (no "…SUV/Truck Wheels, SUV/Truck" or
  //   "Silver Finish, Chrome Plated Finish"); small joining words don't count.
  const GLUE = new Set(['for', 'with', 'and', 'the', 'of', 'a', 'an', 'to', 'in', 'on', 'by', 'fits']);
  const formOf = (o, which) => o.s || (o.fit ? '' : which === 'title' ? o.vs[0] : o.hvs[0]);
  const wordsElsewhere = o => {
    const w = new Set();
    T.forEach(p => { if (p !== o) wordsOf(formOf(p, 'title')).forEach(x => w.add(x)); });
    H.forEach(p => { if (p !== o) wordsOf(formOf(p, 'hl')).forEach(x => w.add(x)); });
    return w;
  };
  //   A longer form that already says everything a smaller item says ABSORBS it: "for R17 Truck Wheels"
  //   replaces both "for R17 Wheels" and a separate "Truck" (a mandatory item absorbed this way is included).
  const fieldOf = p => (T.includes(p) ? 'title' : H.includes(p) ? 'hl' : '');
  const merged = new Map();   // item index -> the field of the phrase that absorbed it
  const takeOut = p => {
    const f = fieldOf(p), arr = f === 'title' ? T : H, k = arr.indexOf(p); if (k < 0) return 0;
    arr.splice(k, 1);
    const freed = formOf(p, f).length + (arr.length ? (f === 'title' ? 1 : GEN_HL_SEP.length) : 0);
    if (f === 'title') tUsed -= freed; else hUsed -= freed;
    return { f, freed };
  };
  const grow = which => {
    const arr = which === 'title' ? T : H;
    arr.slice().sort((a, b) => a.i - b.i).forEach(o => {
      if (o.fit || !arr.includes(o)) return;   // absorbed by an earlier phrase
      const vs = which === 'title' ? o.vs : o.hvs, m = vs[0].length, base = new Set(wordsOf(vs[0]));
      for (const s of [...vs].reverse()) {
        if (s === vs[0]) break;
        const sw = new Set(wordsOf(s));
        // only items in the same field are absorbed (a highlights phrase never takes words out of the title)
        const absorb = arr.filter(p => p !== o && !p.fit && (() => { const w = wordsOf(formOf(p, fieldOf(p))); return w.length && w.every(x => sw.has(x)); })());
        const other = new Set();
        [...T, ...H].forEach(p => { if (p !== o && !absorb.includes(p)) wordsOf(formOf(p, fieldOf(p))).forEach(x => other.add(x)); });
        if (!wordsOf(s).every(x => base.has(x) || GLUE.has(x) || !other.has(x))) continue;
        const saved = absorb.reduce((n, p) => n + formOf(p, fieldOf(p)).length + (which === 'title' ? 1 : GEN_HL_SEP.length), 0);
        const spare = (which === 'title' ? tmax - tUsed : hmax - hUsed);
        if (s.length - m - saved > spare) continue;
        absorb.forEach(p => { takeOut(p); merged.set(p.i, which === 'title' ? 'title' : 'hl'); left.push(`${p.label}: merged into “${s}”`); });
        if (which === 'title') tUsed += s.length - m; else hUsed += s.length - m;
        o.s = s;
        return;
      }
      o.s = vs[0];
    });
  };
  grow('title');
  grow('highlights');
  T.sort((a, b) => a.i - b.i).forEach(o => { where[o.i] = 'title'; });
  H.sort((a, b) => (b.fit ? 1 : 0) - (a.fit ? 1 : 0) || a.i - b.i).forEach(o => { where[o.i] = 'hl'; });
  merged.forEach((w, i) => { where[i] = w; });   // said inside another item's phrase
  const placed = { title: [], hl: [], skip: [] };   // item names by where they landed (notes)
  items.forEach((it, i) => {
    const kw = it.key.startsWith('kw:'), t = String(it.text || '');
    placed[where[i]].push(kw ? `“${t.length > 28 ? t.slice(0, 27) + '…' : t}”` : genItemLabel(it.key, it).replace(/ — .*$/, ''));
  });
  return { title: T.map(o => o.s).join(' '), hl: lim.hlOn ? H.map(o => o.s).join(GEN_HL_SEP) : null, left, where, missMand, placed, f, noFit, lim };
}
// The Preview's notes as one line for downloads: "No fitment data · In title: … · In highlights: … · Not used: … · <why>"
function genNotes(b) {
  const p = b.placed || { title: [], hl: [], skip: [] };
  return [b.noFit ? 'Missing fitment — Specific was chosen but this VPN has no SEMA fitment, so no title / highlights were generated' : '',
    p.title.length ? 'In title: ' + p.title.join(', ') : '', p.hl.length ? 'In highlights: ' + p.hl.join(', ') : '',
    p.skip.length ? 'Not used: ' + p.skip.join(', ') : '', ...b.left].filter(Boolean);
}
// One preview card. scope + i let the Copy links find the built text again.
// pick = a checkbox's HTML: shown in its own column on the left of the card (user 2026-10-26)
function genCardWrap(cls, inner, pick) {
  return pick ? `<div class="gen-card has-pick${cls}"><div class="gen-pick">${pick}</div><div class="gen-card-body">${inner}</div></div>` : `<div class="gen-card${cls}">${inner}</div>`;
}
function genBadCardHtml(head, out, note, pick) {
  return genCardWrap(' is-bad', `<div class="gen-card-head">${head}<span class="note" style="font-weight:700; margin-left:auto;">${htmlEsc(out)}</span></div><div class="gen-left">${htmlEsc(note)}</div>`, pick);
}
function genCardHtml(head, b, scope, i, pick) {
  const len = (s, max) => `<div class="gen-len${max && s.length > max ? ' over' : ''}">${s.length} ${max ? '/ ' + max + ' ' : ''}characters</div>`;
  const cp = w => `<a href="#" class="hub-gs-link" data-gen-copy="${w}" data-gen-scope="${scope}" data-gen-ci="${i}">Copy</a>`;
  if (b.noFit) return genCardWrap(' is-bad', (head ? `<div class="gen-card-head">${head}<span class="note" style="font-weight:700; margin-left:auto;">Missing fitment</span></div>` : '') +
    '<div class="gen-left">&#9888; Missing fitment — Specific fitment was chosen but this VPN has no SEMA fitment loaded, so no title or highlights were generated.</div>', pick);
  const n = genNotes(b);
  return genCardWrap('', (head ? `<div class="gen-card-head">${head}<span class="note" style="font-weight:700; margin-left:auto;">${htmlEsc(genOutText(b))}</span></div>` : '') +
    `<div class="gen-out-label">Title ${cp('title')}</div>` +
    `<div class="gen-title-out">${b.title ? htmlEsc(b.title) : '<span class="hub-muted">—</span>'}</div>` + len(b.title, b.lim.title) +
    (b.hl != null ? `<div class="gen-out-label">Highlights ${cp('hl')}</div>` +
      `<div class="gen-hl-out">${b.hl ? htmlEsc(b.hl) : '<span class="hub-muted">—</span>'}</div>` + len(b.hl, b.lim.hl) : '') +
    (n.length ? `<div class="gen-left">Notes: ${n.map(htmlEsc).join(' · ')}</div>` : ''), pick);
}
// Selection bar above a list of cards: Select all – Clear selection · N selected · Download selected (scope 'bk' | 'pv')
function genSelBarHtml(scope, n) {
  return `<span class="gen-selbar"><a href="#" class="hub-gs-link" data-gen-sel-all="${scope}">Select all</a> – <a href="#" class="hub-gs-link" data-gen-sel-none="${scope}">Clear selection</a>` +
    `<span class="note" data-gen-sel-count="${scope}">${n ? `${uplPl(n, 'row')} selected` : 'None selected'}</span>` +
    `<button type="button" class="btn-primary" data-gen-sel-dl="${scope}"${n ? '' : ' disabled'}>&#11123; Download selected${n ? ` (${n.toLocaleString()})` : ''}</button></span>`;
}
function genSelBarUpdate(scope, n) {
  const c = document.querySelector(`[data-gen-sel-count="${scope}"]`), b = document.querySelector(`[data-gen-sel-dl="${scope}"]`);
  if (c) c.textContent = n ? `${uplPl(n, 'row')} selected` : 'None selected';
  if (b) { b.disabled = !n; b.innerHTML = `&#11123; Download selected${n ? ` (${n.toLocaleString()})` : ''}`; }
}
// "Title 72/75 · Highlights 118/125", or "Missing fitment" when Specific fitment is missing
function genOutText(b) {
  const lim = n => (n ? '/' + n : '');
  if (b.noFit) return 'Missing fitment';
  return `Title ${b.title.length}${lim(b.lim.title)}` + (b.hl != null ? ` · Highlights ${b.hl.length}${lim(b.lim.hl)}` : '') +
    (b.missMand && b.missMand.length ? ` · Mandatory missing: ${b.missMand.join(', ')}` : '');
}

function genRenderHead() {
  document.getElementById('genCount').textContent = GEN_PRESETS.size ? `(${GEN_PRESETS.size} preset${GEN_PRESETS.size === 1 ? '' : 's'} · ${GEN_RECIPES.size} categor${GEN_RECIPES.size === 1 ? 'y' : 'ies'} set up)` : '';
  const el = document.getElementById('genSaved'), p = GEN_CAT_PRESET.get(genCurKey);
  el.innerHTML = !genCur ? '' : genDrafts.has(genCurKey) ? `<b style="color:#b7791f;">&#9679; Unsaved changes${p ? ` to “${htmlEsc(p)}”` : ''}</b>`
    : p ? `&#10003; Uses preset “${htmlEsc(p)}”` : 'No preset for this category yet';
}
function genRenderSteps() {
  const box = document.getElementById('genSteps');
  if (!HUB_L1.length) { box.innerHTML = ''; return; }
  if (!hubVbRows) hubVbBuildRows();
  const cats = new Map();
  hubVbRows.forEach(x => cats.set(x.cat, (cats.get(x.cat) || 0) + 1));
  const pool = genPool(), nFit = pool.filter(x => genFitOf(x)).length;
  box.innerHTML =
    `<div class="gen-step"><span class="gen-step-label">Category</span>` +
      `<select id="genCat"><option value="">Choose a category…</option>${[...cats].sort((a, b) => a[0].localeCompare(b[0])).map(([c, n]) =>
        `<option value="${htmlEsc(c)}"${genSel.cat === c ? ' selected' : ''}>${htmlEsc(shortCategoryLabel(c))} (${n.toLocaleString()} VPNs)${GEN_CAT_PRESET.has(c) ? ` · preset: ${htmlEsc(GEN_CAT_PRESET.get(c))}` : ''}</option>`).join('')}</select>` +
      (genSel.cat ? `<span class="note">${nFit.toLocaleString()} of ${pool.length.toLocaleString()} VPNs in this category have SEMA fitment</span>` : '') +
      '<span class="note">Marketplace, brand and fitment come from each row of the request sheet; the titles follow the category’s preset.</span></div>' +
    (genSel.cat && genCurKey === genSel.cat ? genPresetPickHtml() : '');
  genRenderHead();
}
function genRenderBody() {
  const el = document.getElementById('genBody'), act = document.getElementById('genActions');
  const ready = HUB_L1.length && genReady();
  act.style.display = ready ? '' : 'none';
  if (!ready) {
    document.getElementById('genStatus').innerHTML = '';
    el.innerHTML = `<div class="hub-empty">${!HUB_L1.length ? 'No vendor product data loaded yet — the checklist is built from it.' : 'Pick a category.'}</div>`;
    genRenderHead();
    return;
  }
  genPoolRows = genPool();
  genCat = genCatalog(genPoolRows);
  genCatMap = new Map(genCat.map(c => [c.key, c]));
  // priority chips + Save preset right under the Preset dropdown, then the checklist, then the preview (user 2026-10-26)
  el.innerHTML = `<div id="genLists"></div><div class="gen-grid"><div>
      <div class="gen-findrow"><strong style="font-size:13px;">Checklist</strong><input type="text" id="genFind" placeholder="Find an attribute…" autocomplete="off">
        <span class="note">${genCat.length} attributes with data · counts = of ${genPoolRows.length.toLocaleString()} VPNs</span></div>
      <div class="gen-check-wrap" id="genCheck"></div></div></div><div id="genPreview"></div>`;
  genRenderChecklist(); genRenderLists(); genRenderPreview(); genRenderHead();
  document.getElementById('genDlNote').textContent = `${genPoolRows.length.toLocaleString()} VPNs in ${shortCategoryLabel(genSel.cat)}`;
}
function genRenderChecklist() {
  const wrap = document.getElementById('genCheck'); if (!wrap || !genCur) return;
  const q = (document.getElementById('genFind').value || '').trim().toLowerCase(), scroll = wrap.scrollTop;
  const pos = new Map(genCur.items.map((it, i) => [it.key, { n: genRankTxt(genCur.items, i), k: genKind(it) }]));
  let html = '', grp = null;
  genCat.forEach(c => {
    if (q && !c.label.toLowerCase().includes(q) && !c.group.toLowerCase().includes(q)) return;
    if (c.group !== grp) { grp = c.group; html += `<tr class="gen-grp"><td colspan="6">${htmlEsc(grp)}</td></tr>`; }
    const p = pos.get(c.key), cb = (mo, on) => `<td class="gen-cb"><input type="checkbox" data-gen-pick="${mo}" data-key="${htmlEsc(c.key)}"${on ? ' checked' : ''}><span class="gen-badge">${on ? p.n : ''}</span></td>`;
    html += GEN_KINDS.map(k => cb(k, p && p.k === k)).join('') +
      `<td>${htmlEsc(c.label)}</td><td class="gen-n">${c.n.toLocaleString()} / ${genPoolRows.length.toLocaleString()}</td>` +
      `<td class="gen-sample" title="${htmlEsc(c.sample)}">${htmlEsc(c.sample)}</td></tr>`;
  });
  wrap.innerHTML = `<table class="gen-check"><thead><tr><th class="gen-cb" title="Must be in the title">Mandatory<br>for Title</th>` +
    `<th class="gen-cb" title="Must be in the title or the highlights">Mandatory<br>Title + Highlight</th>` +
    `<th class="gen-cb" title="Added only when there's room left">Optional</th><th>Attribute</th><th>Has data</th><th>Example</th></tr></thead>` +
    `<tbody>${html || '<tr><td colspan="6" class="hub-empty">No attribute name contains that.</td></tr>'}</tbody></table>`;
  wrap.scrollTop = scroll;
}
// Priority order as drag-and-drop chips (user 2026-10-26): a Mandatory row (M1, M2…) and an Optional row
// (O1, O2…). Drag a chip to reorder; drop it on the other row to switch Mandatory / Optional. Click a chip
// to edit its wordings below the rows. The order of the chips is also the word order in the title.
let genEditKey = '';   // the item open in the chip editor
function genListHtml() {
  const arr = genCur.items, ei = arr.findIndex(it => it.key === genEditKey);
  if (ei < 0) genEditKey = '';
  const head = '<span class="note" style="font-weight:400; margin-left:auto;" title="Custom = the limits in the Bulk request box">Limits by each row’s marketplace: Amazon 75 + 125 · eBay 80 · Walmart 150 · Custom as set above</span>';
  const name = it => it.key.startsWith('kw:') ? `“${String(it.text || '').length > 34 ? String(it.text).slice(0, 33) + '…' : it.text || ''}”` : genItemLabel(it.key, it).replace(/ — .*$/, '');
  const chip = i => {
    const it = arr[i], noData = !it.key.startsWith('kw:') && !genCatMap.has(it.key);
    return `<span class="gen-chipi${it.opt ? ' is-opt' : ''}${genKind(it) === 't' ? ' is-tonly' : ''}${i === ei ? ' is-sel' : ''}${noData ? ' is-nodata' : ''}" draggable="true" data-gen-i="${i}" ` +
      `title="${htmlEsc(name(it))}${noData ? ' (no data in this category)' : ''} — drag to reorder (drop on another row to switch Mandatory for Title / Mandatory Title + Highlight / Optional); click to edit">` +
      `<b>${genRankTxt(arr, i)}</b> ${htmlEsc(name(it))}<span class="gen-where" data-gen-where="${i}"></span>` +
      `<button type="button" data-gen-chip-rm title="Remove">&times;</button></span>`;
  };
  const row = k => `<div class="gen-chiprow" data-gen-row="${k}"><span class="gen-chiprow-label">${GEN_KIND_NAME[k]}</span>` +
    (genKindIdx(arr, k).map(chip).join('') || `<span class="hub-muted">Drag a chip here, or tick ${GEN_KIND_NAME[k]} in the checklist</span>`) + '</div>';
  let editor = '';
  if (ei >= 0) {
    const it = arr[ei], kw = it.key.startsWith('kw:');
    editor = `<div class="gen-list" data-gen-list="items"><div class="gen-item gen-edit${kw ? ' is-kw' : ''}" data-gen-i="${ei}">` +
      `<b class="gen-edit-rank">${genRankTxt(arr, ei)}</b><span class="gen-item-label">${htmlEsc(kw ? 'Keyword' : genItemLabel(it.key, it))}</span>` +
      (kw ? `<input type="text" class="gen-bl" placeholder="Keyword text" title="Typed text. {Attribute name} inserts a value; short|long gives two forms." value="${htmlEsc(it.text || '')}">`
        : it.key === 'gen:fit' ? '<span class="note">Fitment is shortened automatically — no wording to set.</span>'
        : `<input type="text" class="gen-bl" placeholder="Title wording {v}" title="Title wording. {v} = the value, {n} = its number, {Attribute name} = another value. Short|long forms: the longest that fits is used, e.g. {v}&quot;|{v} inch" value="${htmlEsc(genFmtOf(it))}">`) +
      (it.key === 'gen:fit' ? '' : `<input type="text" class="gen-bl gen-bl2" placeholder="Highlights wording (same)" title="Used when this item lands in the highlights - a fuller phrase, e.g. Easy {v} Installation or Durable {v} Construction. Empty = same as the title wording." value="${htmlEsc(genHlFmtOf(it))}">`) +
      `<button type="button" class="gen-mo${it.opt ? ' is-opt' : ''}" data-gen-mo title="Click to switch: Mandatory for Title → Mandatory Title + Highlight → Optional">${GEN_KIND_NAME[genKind(it)]}</button>` +
      (it.key === 'gen:fit' ? '' : `<label class="note" title="Goes in the highlights first; in the title only when the marketplace has no highlights (eBay / Walmart) or they're full">` +
        `<input type="checkbox" data-gen-prefhl${it.where === 'hl' ? ' checked' : ''}> Highlights first</label>`) +
      `<span class="gen-where" data-gen-where="${ei}"></span>` +
      `<button type="button" data-gen-rm title="Remove">&times; Remove</button><button type="button" data-gen-edit-close title="Close">Done</button></div></div>`;
  }
  // Instructions text supplied by the user 2026-11-12 (replaces the old one-line "drag to arrange…" hint)
  const instr = `<div class="note gen-instr" style="margin:4px 0 8px; line-height:1.45;">` +
    `<p style="margin:0 0 6px;">Use each product’s Keywords and Attributes to create cohesive, SEO-optimized titles and highlights, following their listed priority order and maximum title character limit.</p>` +
    `<p style="margin:0 0 2px;"><b>Placement Rules:</b></p><ul style="margin:0 0 6px 18px; padding:0;">` +
      `<li><b>Mandatory Title:</b> All listed keywords/attributes must appear in the title.</li>` +
      `<li><b>Mandatory Title + Highlights:</b> Prioritize title placement in listed order, subject to available characters. Include fitment in the title if space permits; otherwise, use the next prioritized keywords/attributes and move fitment to the highlights.</li></ul>` +
    `<p style="margin:0 0 2px;"><b>Fitment Optimization:</b> Include the most detailed fitment possible (year range, make, model, trim), applying these space-saving steps in order:</p><ol style="margin:0 0 6px 18px; padding:0;">` +
      `<li>Shorten years first (e.g., 2002–2020 &rarr; 02–20).</li>` +
      `<li>Remove trim details if necessary.</li>` +
      `<li>Abbreviate recognizable makes/models (e.g., Chevrolet &rarr; Chevy).</li>` +
      `<li>If fitment is extensive, summarize compatible vehicles accurately without misleading generalizations.</li></ol>` +
    `<p style="margin:0 0 6px;"><b>Amazon Compliance:</b> Introduce vehicle compatibility using “for,” “compatible with,” “fits,” or “intended for” after the product name.</p>` +
    `<p style="margin:0;"><b>Goal:</b> Maximize keyword relevance, search visibility, readability, and character utilization while preserving mandatory information and accurate vehicle compatibility.</p></div>`;
  // Brand name box right above the Mandatory for Title row (user 2026-11-12)
  // a real dropdown (user 2026-11-12): OxGord / Fuel Rider / MotorUp America / Cabrillo, plus "Other…" = a text box
  const brands = GEN_BRANDS.filter(b => b !== 'Custom'), isOther = !brands.includes(genSel.brand);
  const brandBox = `<div class="gen-brand-row"><label for="genBrandSel"><b>Brand name</b></label>` +
    `<select id="genBrandSel">${brands.map(b => `<option value="${htmlEsc(b)}"${b === genSel.brand ? ' selected' : ''}>${htmlEsc(b)}</option>`).join('')}` +
      `<option value="__other"${isOther ? ' selected' : ''}>Other…</option></select>` +
    `<input type="text" id="genBrandIn" value="${isOther ? htmlEsc(genSel.brand || '') : ''}" placeholder="Type the brand name" autocomplete="off"${isOther ? '' : ' style="display:none;"'}>` +
    `<span class="note">Used in the Preview and for request rows with a blank Brand column (a Brand typed in the request sheet still wins). Add the “Brand name” attribute below to put it in the title.</span></div>`;
  return `<div class="gen-prio"><div class="gen-list-head">Priority order${head}</div>` + instr + brandBox +
    GEN_KINDS.map(row).join('') + editor +
    `<div class="gen-kw-row"><input type="text" id="genKw" placeholder="Add a keyword… e.g. Rim Covers   or   Snap-On|Snap-On Install" autocomplete="off">` +
      `<button type="button" data-gen-kw="t">+ Mandatory for Title</button><button type="button" data-gen-kw="m">+ Mandatory Title + Highlight</button><button type="button" data-gen-kw="o">+ Optional</button></div>` +
    genPhrasesHtml() + genFormatsHtml() + '</div>';   // Reference format panel removed (user 2026-11-12)
}
// "Preset formats" bar (user 2026-11-12) - replaces the two help paragraphs that sat here. Saved formats float
// as pill buttons: click = load that keyword + attribute priority order into the list (an unsaved change until
// the category's preset is saved); × = delete (click twice). Name box + "Save preset format" saves the current
// list under any name (same name = replace). The old help text is kept as the ⓘ tooltip.
const GEN_HELP_TIP = 'Mandatory for Title items must be in the title (shortened if needed - flagged "Mandatory missing" if they still don\'t fit). ' +
  'Mandatory Title + Highlight items always go in (title first, else the highlights). Optional items fill whatever room is left. Words already in the text aren\'t repeated.\n\n' +
  'In a keyword or wording box: {v} = the value, {n} = its number ("Set Of 4" -> 4), {first} = its first part, {Color} or any attribute name = that value. ' +
  'Use | for a short and a long form, e.g. {v}"|{v} inch -> 17" or 17 inch. The colour tag on each chip shows where it landed for the preview VPN.';
function genFormatsHtml() {
  const same = d => JSON.stringify(genItems(d)) === JSON.stringify(genCur.items);
  const pills = [...GEN_FORMATS].map(([n, d]) => {
    const it = genItems(d), c = k => it.filter(x => genKind(x) === k).length, armed = genFmtDelArm === n;
    return `<span class="gen-fmt-pill${same(d) ? ' is-on' : ''}${armed ? ' is-armed' : ''}">` +
      `<button type="button" data-gen-fmt-use="${htmlEsc(n)}" title="Load “${htmlEsc(n)}” into the priority order — ${c('t')} title · ${c('m')} title + highlight · ${c('o')} optional${d._at ? ' · saved ' + htmlEsc(String(d._at).slice(0, 10)) : ''}">${htmlEsc(n)}</button>` +
      `<button type="button" class="gen-fmt-x" data-gen-fmt-del="${htmlEsc(n)}" title="${armed ? 'Click again to delete' : 'Delete this preset format'}">${armed ? 'Delete?' : '&times;'}</button></span>`;
  }).join('');
  return `<div class="gen-fmts"><div class="gen-fmts-head"><strong>Preset formats</strong>` +
      `<span class="gen-help" title="${htmlEsc(GEN_HELP_TIP)}">&#9432;</span>` +
      `<span class="note">click one to load its keyword + attribute order</span></div>` +
    `<div class="gen-fmt-pills">${pills || '<span class="hub-muted">No preset formats saved yet — arrange the priority order, name it below and save.</span>'}</div>` +
    `<div class="gen-fmt-save"><input type="text" id="genFmtName" placeholder="Preset format name, e.g. Wheel Skins – Amazon 75" autocomplete="off">` +
      `<button type="button" class="btn-primary" data-gen-fmt-save>Save preset format</button></div>` +
    (genFmtMsg.html ? `<div class="note hub-upl-status ${genFmtMsg.cls}" style="margin:4px 0 0;">${genFmtMsg.html}</div>` : '') + '</div>';
}
async function genFormatAction(what, name) {
  const msg = (cls, html) => { genFmtMsg = { cls, html }; genRenderLists(); };
  if (!genCur) return;
  if (what !== 'del') genFmtDelArm = '';
  try {
    if (what === 'use') {
      const d = GEN_FORMATS.get(name); if (!d) return;
      genCur.items = JSON.parse(JSON.stringify(genItems(d)));
      if (d.univ != null) genCur.univ = d.univ;
      genEditKey = '';
      genFmtMsg = { cls: 'ok', html: `&#10003; Loaded “${htmlEsc(name)}” — check the Preview, then <b>Save changes</b> to keep it in this category’s preset.` };
      return genTouch();
    }
    if (!usingLiveDb) return msg('warn', 'Connect the database first — preset formats are saved in it.');
    if (what === 'save') {
      name = genClean(document.getElementById('genFmtName').value);
      if (!name) return msg('warn', 'Type a name for the preset format first.');
      if (!genCur.items.length) return msg('warn', 'The priority order is empty — tick some attributes or add keywords first.');
      const existed = GEN_FORMATS.has(name), data = { items: genCur.items, univ: genCur.univ };
      db.run(`INSERT OR REPLACE INTO gen_formats (name, data, updated_at) VALUES (?, ?, datetime('now','localtime'))`, [name, JSON.stringify(data)]);
      await persistDb();
      GEN_FORMATS.set(name, Object.assign(JSON.parse(JSON.stringify(data)), { _at: ymdLocal(new Date()) }));
      GEN_FORMATS = new Map([...GEN_FORMATS].sort((a, b) => a[0].localeCompare(b[0], undefined, { sensitivity: 'base' })));
      return msg('ok', `&#10003; ${existed ? 'Replaced' : 'Saved'} preset format “${htmlEsc(name)}” — ${uplPl(genCur.items.length, 'item')}.`);
    }
    if (what === 'del') {
      if (genFmtDelArm !== name) { genFmtDelArm = name; genFmtMsg = { cls: '', html: '' }; return genRenderLists(); }
      db.run(`DELETE FROM gen_formats WHERE name = ?`, [name]);
      await persistDb();
      GEN_FORMATS.delete(name); genFmtDelArm = '';
      return msg('ok', `&#10003; Preset format “${htmlEsc(name)}” deleted.`);
    }
  } catch (e) { console.error(e); msg('fail', `&#10007; ${htmlEsc(e.message || String(e))}`); }
}
// "Suggested phrases": GEN_PHRASES the category has the attributes for and the list doesn't have yet, each
// shown with an example from the preview VPN. A click adds it as an Optional keyword.
function genPhrasesHtml() {
  const have = new Set(genCur.items.filter(it => it.key.startsWith('kw:')).map(it => it.text));
  const x = genPoolRows.find(r => r.vpn === genSample) || genPoolRows[0], ctx = genCtx(), f = x ? genFitOf(x) : null;
  const sug = GEN_PHRASES.map((p, i) => ({ p, i })).filter(({ p }) => p.needs.every(k => genCatMap.has(k)) && !have.has(p.text));
  if (!sug.length || !x) return '';
  const example = p => p.text.split('|').map(t => genFill(t, '', x, f, genCur, ctx)).find(Boolean) || p.text.split('|').pop();
  return `<div class="gen-phrases"><span class="note">Suggested phrases (joined attributes — click to add as Optional):</span>` +
    sug.map(({ p, i }) => `<button type="button" data-gen-phrase="${i}" title="${htmlEsc(p.text)}">+ ${htmlEsc(example(p))}</button>`).join('') + '</div>';
}
// The category's reference format (the example title / highlights and their building blocks), right below
// the keyword box; "Use this format" puts its priority order in the list (then save it as the preset)
function genRefHtml() {
  const ref = genRefFor(genCurKey); if (!ref) return '';
  const parts = a => a.map(p => `<span class="gen-ref-part">${htmlEsc(p)}</span>`).join('<span class="gen-ref-plus">+</span>');
  return `<div class="gen-ref"><div class="gen-ref-head"><strong>Reference format — ${htmlEsc(ref.name)}</strong>` +
      `<span class="note">the phrasing to follow for cohesion</span>` +
      `<button type="button" data-gen-ref="${GEN_REF_FORMATS.indexOf(ref)}" title="Set the priority order to build titles / highlights like this example (then Save changes or Save as new preset)">Use this format</button></div>` +
    `<div class="gen-ref-row"><span class="gen-ref-lbl">Title</span><span class="gen-ref-ex">${htmlEsc(ref.title)}</span><span class="note">${ref.title.length} characters</span></div>` +
    `<div class="gen-ref-parts">${parts(ref.titleParts)}</div>` +
    `<div class="gen-ref-row"><span class="gen-ref-lbl">Highlights</span><span class="gen-ref-ex">${htmlEsc(ref.hl)}</span><span class="note">${ref.hl.length} characters</span></div>` +
    `<div class="gen-ref-parts">${parts(ref.hlParts)}</div></div>`;
}
function genRenderLists() {   // the priority list, then the preset save buttons right after it (user 2026-10-26)
  const el = document.getElementById('genLists'); if (!el || !genCur) return;
  el.innerHTML = genListHtml() + genPresetSaveHtml();
}
// ---- Presets: a named setup of the priority list (items, mandatory / optional, order, wordings, keywords).
// User 2026-10-26: checklists and presets merged - presets are the only saved setups. Each category is
// assigned one (gen_cat_preset); bulk requests use it; one preset can serve several categories, and
// saving it updates all of them.
let genPresetMsg = { cls: '', html: '' };
// The preset dropdown - its own step right after Category: lists every saved preset; picking one assigns it
// to the category. The saved priority order of the assigned preset shows under it.
function genPresetPickHtml() {
  const names = [...GEN_PRESETS.keys()], cur = GEN_CAT_PRESET.get(genCurKey) || '';
  const desc = n => { const it = genItems(GEN_PRESETS.get(n)), c = k => it.filter(x => genKind(x) === k).length, u = genPresetUsers(n);
    return `${c('t')} title · ${c('m')} title + highlight · ${c('o')} optional${u.length ? ' · used by ' + u.map(shortCategoryLabel).join(', ') : ' · not used yet'}`; };
  return `<div class="gen-step"><span class="gen-step-label">Preset</span>` +
    `<select id="genPresetSel" title="The preset this category uses - bulk requests build its titles from it. Lists every saved preset.">` +
      `<option value="">${cur ? '— none (basic Brand + Category + Fitment) —' : names.length ? `Choose a saved preset… (${names.length} saved)` : 'No presets saved yet'}</option>` +
      names.map(n => `<option value="${htmlEsc(n)}"${n === cur ? ' selected' : ''}>${htmlEsc(n)} — ${htmlEsc(desc(n))}</option>`).join('') + '</select>' +
    `<span class="note">${cur ? `${htmlEsc(shortCategoryLabel(genCurKey))} uses “${htmlEsc(cur)}” — its priority order is below.` : 'Pick a saved preset, or build the priority order below and save it as a new one.'}</span></div>`;
}
// Save buttons, right after the priority order
function genPresetSaveHtml() {
  const cur = GEN_CAT_PRESET.get(genCurKey) || '', users = cur ? genPresetUsers(cur) : [];
  const armed = cur && genPresetDelArm === cur, dirty = genDrafts.has(genCurKey);
  return `<div class="gen-presets"><strong>Save preset</strong>` +
    // the button shows its state: "Save changes … ●" while there are unsaved edits, "✓ Saved" otherwise
    `<button type="button" class="btn-primary${cur && !dirty ? ' is-clean' : ''}" data-gen-preset="save"${cur ? '' : ' disabled'} title="${cur ? `Save the list below into “${htmlEsc(cur)}” — updates every category using it` : 'Choose a preset, or save the list as a new one'}">` +
      (!cur ? 'Save changes' : dirty ? `Save changes to “${htmlEsc(cur)}” &#9679;` : `&#10003; “${htmlEsc(cur)}” saved — no changes`) + '</button>' +
    `<button type="button" data-gen-preset="del"${cur ? '' : ' disabled'}${armed ? ' class="is-armed"' : ''}>${armed ? `Click again to delete “${htmlEsc(cur)}”` : 'Delete preset'}</button>` +
    `<span class="gen-presets-sep"></span>` +
    `<input type="text" id="genPresetName" placeholder="New preset name, e.g. Wheel Skins – Amazon SEO" autocomplete="off">` +
    `<button type="button" data-gen-preset="new" title="Save the list below as a new preset and use it for this category">Save as new preset</button>` +
    (cur && users.length > 1 ? `<span class="note" style="flex-basis:100%;">“${htmlEsc(cur)}” is shared by ${users.map(c => htmlEsc(shortCategoryLabel(c))).join(', ')} — saving changes updates all of them.</span>` : '') +
    (genPresetMsg.html ? `<span class="note hub-upl-status ${genPresetMsg.cls}" style="margin:0; flex-basis:100%;">${genPresetMsg.html}</span>` : '') + '</div>';
}
// The preset's saved priority order, so it can be checked before Apply: "M1 Brand · M2 Wheel Diameter … | O1 Material …"
function genPresetOrderHtml(p) {
  const items = genItems(p);
  const name = it => it.key.startsWith('kw:') ? `“${String(it.text || '').slice(0, 30)}${String(it.text || '').length > 30 ? '…' : ''}”` : genItemLabel(it.key, it).replace(/ — .*$/, '');
  const row = k => items.map((it, i) => [it, i]).filter(([it]) => genKind(it) === k)
    .map(([it, i]) => `<span class="gen-po"><b>${genRankTxt(items, i)}</b> ${htmlEsc(name(it))}</span>`).join('');
  return `<div class="gen-preset-order"><span class="note">Saved priority order:</span>` +
    GEN_KINDS.map(k => `<div>${row(k) || `<span class="hub-muted">no ${GEN_KIND_NAME[k]} items</span>`}</div>`).join('') + '</div>';
}
// what: 'assign' (value = preset name or '' for none), 'save' (into the category's preset), 'new' (save as a
// new preset and assign it), 'del' (click twice; categories using it fall back to none)
async function genPresetAction(what, value) {
  const cat = genCurKey;
  const done = (cls, html, reopen) => {
    genPresetMsg = { cls, html };
    genRecipesBuild();
    if (reopen) { genCurKey = null; genOpen(); genPresetMsg = { cls, html }; }
    genRenderSteps(); genRenderHead(); genRenderChecklist(); genRenderLists(); genRenderPreview();
  };
  if (!genCur || !cat) return;
  if (!usingLiveDb) return done('warn', 'Connect the database first — presets are saved in it.');
  const now = `datetime('now','localtime')`;
  const putPreset = (name, data) => {
    db.run(`INSERT OR REPLACE INTO gen_presets (name, data, updated_at) VALUES (?, ?, ${now})`, [name, JSON.stringify(data)]);
    GEN_PRESETS.set(name, Object.assign(JSON.parse(JSON.stringify(data)), { _at: ymdLocal(new Date()) }));
    GEN_PRESETS = new Map([...GEN_PRESETS].sort((a, b) => a[0].localeCompare(b[0], undefined, { sensitivity: 'base' })));
  };
  const assign = name => {
    if (name) { db.run(`INSERT OR REPLACE INTO gen_cat_preset (category, preset, updated_at) VALUES (?, ?, ${now})`, [cat, name]); GEN_CAT_PRESET.set(cat, name); }
    else { db.run(`DELETE FROM gen_cat_preset WHERE category = ?`, [cat]); GEN_CAT_PRESET.delete(cat); }
  };
  try {
    genPresetDelArm = what === 'del' ? genPresetDelArm : '';
    if (what === 'assign') {
      const lost = genDrafts.has(cat);
      assign(value); await persistDb();
      genDrafts.delete(cat);
      return done('ok', (value ? `&#10003; ${htmlEsc(shortCategoryLabel(cat))} now uses “${htmlEsc(value)}”.` : `&#10003; ${htmlEsc(shortCategoryLabel(cat))} has no preset now (bulk requests use Brand + Category + Fitment).`) +
        (lost ? ' Unsaved changes to the previous list were dropped.' : ''), true);
    }
    if (what === 'save' || what === 'new') {
      if (!genCur.items.length) return done('warn', 'The priority list is empty — tick some attributes first.');
      const data = { items: genCur.items, univ: genCur.univ };
      let name = GEN_CAT_PRESET.get(cat);
      if (what === 'new') {
        name = genClean(document.getElementById('genPresetName').value);
        if (!name) return done('warn', 'Type a name for the new preset first.');
        if (GEN_PRESETS.has(name)) return done('warn', `A preset called “${htmlEsc(name)}” already exists — pick it in the dropdown, or use another name.`);
      }
      if (!name) return done('warn', 'Choose a preset in the dropdown, or save the list as a new preset.');
      putPreset(name, data);
      if (what === 'new') assign(name);
      await persistDb();
      genDrafts.delete(cat);
      const users = genPresetUsers(name), when = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
      done('ok', `&#10003; ${what === 'new' ? 'Saved new preset' : 'Saved'} “${htmlEsc(name)}” at ${when} — ${uplPl(genCur.items.length, 'item')}` +
        (users.length > 1 ? `, used by ${users.map(c => htmlEsc(shortCategoryLabel(c))).join(', ')}.` : ` for ${htmlEsc(shortCategoryLabel(cat))}.`) + ' Bulk requests use it from now on.');
      const sb = document.querySelector('[data-gen-preset="save"]'); if (sb) sb.classList.add('is-flash');   // visible "it saved", even with no changes
      return;
    }
    if (what === 'del') {
      const name = GEN_CAT_PRESET.get(cat); if (!name) return;
      if (genPresetDelArm !== name) { genPresetDelArm = name; genPresetMsg = { cls: '', html: '' }; return genRenderLists(); }
      const users = genPresetUsers(name);
      db.run(`DELETE FROM gen_presets WHERE name = ?`, [name]);
      db.run(`DELETE FROM gen_cat_preset WHERE preset = ?`, [name]);
      await persistDb();
      GEN_PRESETS.delete(name); users.forEach(c => { GEN_CAT_PRESET.delete(c); genDrafts.delete(c); });
      genPresetDelArm = '';
      return done('ok', `&#10003; Preset “${htmlEsc(name)}” deleted` + (users.length ? ` — ${users.map(c => htmlEsc(shortCategoryLabel(c))).join(', ')} now ha${users.length === 1 ? 's' : 've'} no preset.` : '.'), true);
    }
  } catch (e) { console.error(e); done('fail', `&#10007; ${htmlEsc(e.message || String(e))}`); }
}
function genAddKeyword(k) {   // k = 't' | 'm' | 'o'
  const inp = document.getElementById('genKw'), text = genClean(inp && inp.value);
  if (!text || !genCur) return;
  const n = { key: 'kw:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text };
  genSetKind(n, k || 'm');
  genCur.items.push(n);
  genTouch();
  const again = document.getElementById('genKw'); if (again) again.focus();
}
// Preview: one VPN, every VPN of the uploaded request that is in this category, or every VPN in the
// category - as cards, GEN_PV_PAGE at a time ("Show more")
const GEN_PV_PAGE = 25;
let genPvMode = 'one', genPvShown = GEN_PV_PAGE, genPvSel = new Set();   // genPvSel: ticked preview rows ('r' + request row / 'v' + VPN)
// Download the ticked preview rows (every ticked one, also those not shown yet) in the bulk-result columns
function genPvDownload() {
  const el = document.getElementById('genPreview'), list = (el._list || []).filter(o => genPvSel.has(o.key));
  if (!list.length || !genCur) return;
  const rows = list.map(o => {
    const b = genBuild(o.r, genCur, o.ctx);
    return [genOutText(b), o.ctx.market, o.ctx.brand, o.msku, o.r.vpn, o.ctx.fit, b.title, b.hl == null ? '' : b.hl, genNotes(b).join(' · ')];
  });
  const blob = hubXlsx([GEN_BK_HEAD, ...rows], { sheet: 'Titles and highlights', widths: [34, 14, 18, 22, 18, 12, 70, 70, 60] });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `Titles and highlights - ${genSel.cat} - selected ${ymdLocal(new Date())}.xlsx`.replace(/[\\/:*?"<>|]/g, '-');
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function genReqHas(vpn) {
  if (!genBkReq) return false;
  if (!genBkReq.keys) { genBkReq.keys = new Set(); genBkReq.rows.forEach(r => { const k = hubVlKey(r[3]); if (k) { genBkReq.keys.add(k); genBkReq.keys.add(fitStrip(k)); } }); }
  const k = hubVlKey(vpn);
  return !!k && (genBkReq.keys.has(k) || genBkReq.keys.has(fitStrip(k)));
}
function genRenderPreview() {
  const el = document.getElementById('genPreview'); if (!el || !genCur) return;
  const rows = genPoolRows.slice().sort((a, b) => a.vpn.localeCompare(b.vpn, undefined, { numeric: true }));
  if (!rows.length) { el.innerHTML = ''; return; }
  // requested mode: every request row whose VPN is in this category, with that row's own marketplace / brand / fitment
  const byKey = new Map(); rows.forEach(r => { const k = hubVlKey(r.vpn); if (k) { byKey.set(k, r); if (!byKey.has(fitStrip(k))) byKey.set(fitStrip(k), r); } });
  const reqList = [];
  (genBkReq ? genBkReq.rows : []).forEach((q, qi) => {
    const k = hubVlKey(q[3]), r = k && (byKey.get(k) || byKey.get(fitStrip(k)));
    if (!r) return;
    const market = genCanonMarket(q[0]) || genSel.market, fit = genCanonFit(q[4]).fit;
    reqList.push({ r, key: 'r' + qi, msku: q[2] || '', ctx: { market, brand: genCanonBrand(q[1]) || genSel.brand, fit, lim: genLimits(market) },
      sub: [market, genCanonBrand(q[1]), q[2], fit].filter(Boolean).join(' · ') });
  });
  if (genPvMode === 'req' && !reqList.length) genPvMode = 'one';
  let x = rows.find(r => r.vpn === genSample);
  if (!x) { x = (genSel.fit === 'Specific' && rows.find(r => genFitOf(r))) || rows[0]; genSample = x.vpn; }
  const one = genPvMode === 'one', req = genPvMode === 'req', ctx = genCtx();
  const list = req ? reqList : (genPvMode === 'all' ? rows : [x]).map(r => ({ r, key: 'v' + r.vpn, msku: '', ctx, sub: r.vendor || '' }));
  const keys = new Set(list.map(o => o.key));
  genPvSel = new Set([...genPvSel].filter(k => keys.has(k)));   // ticks only for what this list shows
  const pick = o => one ? '' : `<input type="checkbox" data-gen-pick-row="pv" data-k="${htmlEsc(o.key)}"${genPvSel.has(o.key) ? ' checked' : ''} title="Select this row for “Download selected”">`;
  const built = list.slice(0, one ? 1 : genPvShown).map(o => Object.assign({ b: genBuild(o.r, genCur, o.ctx) }, o));
  const opt = (v, t) => `<option value="${v}"${genPvMode === v ? ' selected' : ''}>${t}</option>`;
  const sel = (id, vals, cur, tip) => `<select id="${id}" title="${tip}">${vals.map(v => `<option${v === cur ? ' selected' : ''}>${htmlEsc(v)}</option>`).join('')}</select>`;
  const noFit = one ? 0 : list.filter(o => o.ctx.fit === 'Specific' && !genFitOf(o.r)).length;
  el.innerHTML = `<div class="gen-preview"><div class="gen-list-head">Preview <select id="genPvMode" title="Which VPNs to preview">` +
      opt('one', 'One VPN') + (reqList.length ? opt('req', `Requested part numbers (${reqList.length.toLocaleString()})`) : '') +
      opt('all', `All VPNs in this category (${rows.length.toLocaleString()})`) + '</select>' +
      (one ? `<select id="genSample" title="Example VPN">${rows.map(r =>
        `<option value="${htmlEsc(r.vpn)}"${r === x ? ' selected' : ''}>${htmlEsc(r.vpn)}${!genFitOf(r) ? ' (no fitment)' : ''}</option>`).join('')}</select>` : '') +
      (req ? '<span class="note" style="font-weight:400;">each row with its own marketplace, brand and fitment</span>'
        : `<span class="note" style="font-weight:400;">as</span>` + sel('genPvMarket', GEN_MARKETS, genSel.market, 'Preview as this marketplace (its limits)') +
          sel('genPvFit', ['Specific', 'Universal'], genSel.fit, 'Preview with this fitment type')) +
      (one ? '' : `<span class="note" style="font-weight:400;">${built.length.toLocaleString()} of ${list.length.toLocaleString()} shown${noFit ? ` · ${noFit.toLocaleString()} missing fitment` : ''}</span>` +
        genSelBarHtml('pv', genPvSel.size)) + '</div>' +
    (one ? genCardHtml(`<b>${htmlEsc(x.vpn)}</b>`, built[0].b, 'pv', 0)
      : built.map((o, i) => genCardHtml(`<b>${htmlEsc(o.r.vpn)}</b> <span class="hub-muted">${htmlEsc(o.sub)}</span>`, o.b, 'pv', i, pick(o))).join('') +
        (list.length > built.length ? `<button type="button" class="btn-link hub-lvl-btn" data-gen-pv-more>Show ${Math.min(GEN_PV_PAGE, list.length - built.length)} more</button>` : '')) + '</div>';
  el._built = built.map(o => o.b);
  el._list = one ? [] : list;
  const b = built[0].b;   // the item tags follow the first VPN shown
  document.querySelectorAll('#genLists [data-gen-where]').forEach(t => {
    const w = b.where[+t.dataset.genWhere];
    t.className = 'gen-where' + (w === 'title' ? ' w-title' : w === 'hl' ? ' w-hl' : '');
    t.textContent = w === 'title' ? 'Title' : w === 'hl' ? 'Highlights' : 'Not used';
    t.title = `${t.textContent} (preview VPN)`;   // the chips show it as a coloured dot
  });
}
// Separate priority counters (user 2026-10-26): Mandatory items are M1, M2…, Optional ones O1, O2… They stay
// in one list (so where each word sits in the title is still set by dragging), but the numbers, the number
// box and ▲▼ work within the item's own kind.
// Three kinds (user 2026-11-12): 't' = Mandatory for Title (must be in the title, T1, T2…), 'm' = Mandatory
// Title + Highlight (title first, else the highlights, TH1, TH2…), 'o' = Optional (O1, O2…).
// Stored as it.opt (Optional) + it.tonly (Mandatory for Title); older items without tonly stay Title + Highlight.
const GEN_KINDS = ['t', 'm', 'o'];
const GEN_KIND_NAME = { t: 'Mandatory for Title', m: 'Mandatory Title + Highlight', o: 'Optional' };
const GEN_KIND_PRE = { t: 'T', m: 'TH', o: 'O' };
const genKind = it => (it.opt ? 'o' : it.tonly ? 't' : 'm');
function genSetKind(it, k) { it.opt = k === 'o'; if (k === 't') it.tonly = true; else delete it.tonly; }
const genKindIdx = (a, k) => a.map((it, i) => (genKind(it) === k ? i : -1)).filter(i => i >= 0);   // indexes of one kind, in order
const genRank = (a, i) => genKindIdx(a, genKind(a[i])).indexOf(i) + 1;
const genRankTxt = (a, i) => GEN_KIND_PRE[genKind(a[i])] + genRank(a, i);
function genMoveRank(list, from, rank) {   // to the given rank (1-based) among the item's own kind
  const a = genCur[list], ks = genKindIdx(a, genKind(a[from])), r = Math.min(ks.length, Math.max(1, rank));
  genMove(list, from, ks[r - 1]);
}
function genMove(list, from, to) {
  const a = genCur[list];
  if (to < 0 || to >= a.length || from === to) return;
  const [it] = a.splice(from, 1);
  a.splice(to, 0, it);
  genTouch();
}
function genDownload() {
  if (!genCur || !genPoolRows.length) return;
  const ctx = genCtx();
  const built = genPoolRows.slice().sort((a, b) => a.vpn.localeCompare(b.vpn, undefined, { numeric: true })).map(x => ({ x, b: genBuild(x, genCur, ctx) }));
  const head = ['Output (characters)', 'VPN', 'Vendor', 'VPN status', 'Marketplace', 'Brand', 'Category', 'Fitment', 'Title', ...(ctx.lim.hlOn ? ['Highlights'] : []), 'Notes'];
  const rows = built.map(({ x, b }) => [genOutText(b), x.vpn, x.vendor, x.status, genMarketName(), genBrandName(), genSel.cat,
    genSel.fit, b.title, ...(ctx.lim.hlOn ? [b.hl] : []), genNotes(b).join(' · ')]);
  const blob = hubXlsx([head, ...rows], { sheet: 'Titles and highlights',
    widths: [30, 18, 12, 14, 12, 16, 18, 10, 70, ...(ctx.lim.hlOn ? [70] : []), 50] });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `Titles and highlights - ${genMarketName()} - ${genBrandName()} - ${genSel.cat} - ${genSel.fit} - ${ymdLocal(new Date())}.xlsx`.replace(/[\\/:*?"<>|]/g, '-');
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  const noFit = built.filter(o => o.b.noFit).length, gaps = built.filter(o => o.b.left.length).length;
  const st = document.getElementById('genStatus');
  st.className = 'note hub-upl-status ok';
  st.innerHTML = `<span class="lead"><b>&#10003; Downloaded</b></span> — ${uplPl(built.length, 'VPN')}.` +
    (noFit ? ` ${noFit.toLocaleString()} are “Missing fitment” (no SEMA fitment, so not generated).` : '') +
    (gaps ? ` ${gaps.toLocaleString()} have notes (no value, didn't fit, fitment shortened or moved).` : '') +
    (genDrafts.has(genCurKey) ? ' The list has unsaved changes — click Save preset to keep them.' : '');
}
// ---- Bulk request: one row per listing -> Output / Title / Highlights filled in ----
const GEN_BK_HEAD = ['Output (characters)', 'Marketplace', 'Brand', 'Marketplace SKU', 'VPN', 'Fitment', 'Title', 'Highlights', 'Notes'];
let genBkLast = null;
// Blank template with dropdowns (user 2026-10-26). Marketplace / Brand also take a typed name (a custom one);
// Fitment must be Specific or Universal.
function genBkTemplate() {
  const blob = hubXlsx([GEN_BK_HEAD.slice(0, 8)], { sheet: 'Title request', widths: [30, 14, 18, 22, 18, 12, 70, 70], lists: [
    { col: 1, values: GEN_MARKETS, loose: true, prompt: 'Amazon, eBay, Walmart - or Custom / type another marketplace name' },
    { col: 2, values: GEN_BRANDS.filter(b => b !== 'Custom'), loose: true, prompt: 'OxGord, Fuel Rider, MotorUp America, Cabrillo - or type another brand' },
    { col: 5, values: ['Specific', 'Universal'], prompt: 'Specific = the VPN\'s SEMA fitment goes in; Universal = the universal phrase' }] });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'Title and highlights request - template.xlsx';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
// Header positions by name; anything missing falls back to the template's column
function genBkCols(head) {
  const h = head.map(s => String(s == null ? '' : s).trim().toLowerCase());
  const find = (re, not) => h.findIndex(s => re.test(s) && !(not && not.test(s)));
  const pick = (i, def) => (i >= 0 ? i : def);
  return {
    out: pick(find(/output|character/), 0),
    market: pick(find(/market ?place|channel/, /sku/), 1),
    brand: pick(find(/brand/), 2),
    msku: pick(find(/(market ?place|channel|listing).*sku|^sku$|seller sku/), 3),
    vpn: pick(find(/vpn|vendor part|part ?(number|#)/), 4),
    fit: find(/fitment|universal|specific/, /note/),   // no default: an older sheet without the column = Specific
  };
}
// The last request is kept (also in this browser) so it can be rerun after changing a checklist:
// genBkReq = {file, rows: [[market, brand, marketplace SKU, VPN, fitment], …]}
const GEN_BK_REQ_KEY = 'genBkReq.v1', GEN_BK_PAGE = 25;
let genBkReq = null, genBkShown = GEN_BK_PAGE;
try { const s = JSON.parse(localStorage.getItem(GEN_BK_REQ_KEY) || 'null'); if (s && Array.isArray(s.rows)) genBkReq = s; } catch (e) {}
const genBkRerunBtn = () => {   // always shown; disabled until a request has been uploaded
  const b = document.getElementById('btnGenBkRerun');
  b.disabled = !genBkReq;
  b.title = genBkReq ? `Run ${genBkReq.file} (${genBkReq.rows.length.toLocaleString()} rows) again with the current checklists (unsaved changes included) and the settings above`
    : 'Upload a request first — after that it is remembered and can be rerun here without uploading again';
  b.innerHTML = '&#8635; Rerun last request' + (genBkReq ? ` <span style="font-weight:400;">(${htmlEsc(genBkReq.file)})</span>` : '');
};
async function genBkUpload(file, say) {
  const fileName = htmlEsc(file.name);
  say('', 'Reading ' + fileName + '…');
  let req;
  try {
    const rows = /\.xlsx$/i.test(file.name) ? await hubReadXlsx(file) : parseCsvRows((await file.text()).replace(/^﻿/, ''));
    const hi = rows.findIndex(r => r.some(c => String(c == null ? '' : c).trim() !== ''));
    if (hi < 0) throw new Error('The file is empty.');
    const C = genBkCols(rows[hi]), cell = (r, i) => String(r[i] == null ? '' : r[i]).trim();
    const data = rows.slice(hi + 1).filter(r => cell(r, C.vpn) || cell(r, C.market) || cell(r, C.msku));
    if (!data.length) throw new Error('No request rows found under the header row.');
    req = { file: file.name, rows: data.map(r => [cell(r, C.market), cell(r, C.brand), cell(r, C.msku), cell(r, C.vpn), C.fit >= 0 ? cell(r, C.fit) : '']) };
  } catch (e) { throw new Error('could not read ' + file.name + ' — ' + e.message); }
  genBkReq = req;
  try { localStorage.setItem(GEN_BK_REQ_KEY, JSON.stringify(req)); } catch (e) {}
  genBkRerunBtn();
  genBkRun(say);
  return true;
}
// Run (or rerun) the stored request with the checklists as they are now (unsaved changes included)
function genBkRun(say) {
  if (!genBkReq) return;
  const fileName = htmlEsc(genBkReq.file);
  {
    const { vm } = hubXtMaps();
    const recipes = new Map(), drafted = new Set();   // checklists by category, matched ignoring case / spacing; an unsaved draft wins over the saved one
    GEN_RECIPES.forEach((rc, k) => recipes.set(hubLvlNorm(k), rc));
    genDrafts.forEach((rc, k) => { recipes.set(hubLvlNorm(k), rc); drafted.add(hubLvlNorm(k)); });
    const n = { ok: 0, noData: 0, noFit: 0, noMarket: 0, deflt: 0, draft: 0, fitNote: 0, mand: 0 };
    const out = genBkReq.rows.map(r => {
      const market = genCanonMarket(r[0]), brand = genCanonBrand(r[1]) || genClean(genSel.brand), msku = r[2], vpnIn = r[3], F = genCanonFit(r[4]), fit = F.fit;
      const row = (o, t, h, notes, b) => ({ cells: [o, market, brand, msku, vpnIn, fit, t, h, notes], bad: o.startsWith('No data') || o.startsWith('Missing') || o.includes('Mandatory missing'), b });
      if (!market) { n.noMarket++; return row('Missing marketplace', '', '', 'Fill in the Marketplace column.'); }
      const k = hubVlKey(vpnIn);
      let x = k ? (vm.get(k) || vm.get(fitStrip(k))) : null;
      if (!x && k) {   // in our VPNs but not in the vendor data: brand / category / fitment only
        const g = fitOurGroups(vpnIn)[0];
        if (g) x = { vpn: g.vpn, vendor: g.vendor, d: {}, g, cat: g.category.value || '(No category)', status: g.status.label, size: '(No size)' };
      }
      if (!x) { n.noData++; return row('No data', '', '', vpnIn ? 'VPN not found in our database' : 'No VPN in this row'); }
      const rk = hubLvlNorm(x.cat);
      let rc = recipes.get(rk);
      const notes = [];
      if (F.note) { n.fitNote++; notes.push(F.note); }
      if (drafted.has(rk)) { n.draft++; notes.push('Used unsaved changes to the preset'); }
      if (!rc) {
        n.deflt++;
        // no preset: Brand + Category + Fitment (the reference-format fallback was removed with its panel, user 2026-11-12)
        rc = { items: [{ key: 'gen:brand' }, { key: 'sys:cat' }, { key: 'gen:fit' }, { key: 'gen:univ' }], univ: 'Universal Fit' };
        notes.push(`No preset for ${x.cat} — used Brand, Category, Fitment`);
      }
      const b = genBuild(x, rc, { market, brand, fit, lim: genLimits(market) });
      if (b.noFit) n.noFit++; else n.ok++;
      if (b.missMand.length) n.mand++;
      if (hubVlKey(x.vpn) !== k) notes.push(`Matched to ${x.vpn}`);
      return row(genOutText(b), b.title, b.hl == null ? '' : b.hl, notes.concat(genNotes(b)).join(' · '), b);
    });
    if (!genBkLast || genBkLast.file !== genBkReq.file || genBkLast.rows.length !== out.length) genBkSel = new Set();   // keep the ticks on a rerun of the same request
    genBkLast = { file: genBkReq.file, rows: out };
    genBkShown = GEN_BK_PAGE;
    genBkRender();
    const res = document.getElementById('genBkResult');
    if (res.firstElementChild) res.firstElementChild.scrollIntoView({ behavior: 'smooth', block: 'start' });   // the cards sit below the column notes
    const when = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const parts = [`<b class="lead">${n.noData || n.noMarket ? '&#9888; Request done with ' + uplPl(n.noData + n.noMarket, 'row') + ' not generated' : '&#10003; Request done'}</b> — ${fileName} (run ${when}): ${uplPl(out.length, 'row')}.`];
    parts.push(`${n.ok.toLocaleString()} generated` + (n.noFit ? `, ${n.noFit.toLocaleString()} “Missing fitment” (Specific, but no SEMA fitment — not generated)` : '') + '.');
    if (n.noData) parts.push(`${uplPl(n.noData, 'row')} “No data” (VPN not in our database).`);
    if (n.noMarket) parts.push(`${uplPl(n.noMarket, 'row')} missing the marketplace.`);
    if (n.deflt) parts.push(`${uplPl(n.deflt, 'row')} had no preset for their category and used Brand, Category, Fitment — pick or save one below, then Rerun.`);
    if (n.draft) parts.push(`${uplPl(n.draft, 'row')} used unsaved changes to a preset (Save preset to keep them).`);
    if (n.fitNote) parts.push(`${uplPl(n.fitNote, 'row')} had a blank or unknown Fitment and used Specific.`);
    if (n.mand) parts.push(`${uplPl(n.mand, 'row')} could not fit every Mandatory item (or one had no value) — see “Mandatory missing” in the output.`);
    parts.push('Previews are below — download them as .xlsx, or change a checklist and click ↻ Rerun last request.');
    if (say) say(n.noData || n.noMarket || n.noFit ? 'warn' : 'ok', parts.join(' '));
    else uplSay(document.getElementById('genBkStatus'), n.noData || n.noMarket || n.noFit ? 'warn' : 'ok', parts.join(' '));
  }
  try { genRenderPreview(); } catch (e) { console.error(e); }   // the checklist preview can show the requested part numbers
}
// Results as preview cards (same as the checklist's Preview), GEN_BK_PAGE at a time; the download has every row.
// Each card has a checkbox (user 2026-10-26): Select all / Clear selection + Download selected. The ticks are
// row numbers of the request, so they survive "Show more" and a rerun of the same request.
let genBkSel = new Set();
function genBkRender() {
  const box = document.getElementById('genBkResult');
  if (!genBkLast) { box.innerHTML = ''; return; }
  const { rows } = genBkLast, shown = rows.slice(0, genBkShown);
  const head = r => `<b>${htmlEsc(r.cells[4] || '(no VPN)')}</b> <span class="hub-muted">${htmlEsc([r.cells[1], r.cells[2], r.cells[3], r.cells[5]].filter(Boolean).join(' · '))}</span>`;
  const pick = i => `<input type="checkbox" data-gen-pick-row="bk" data-k="${i}"${genBkSel.has(i) ? ' checked' : ''} title="Select this row for “Download selected”">`;
  box.innerHTML = `<div class="hub-xt-sum"><strong>Results: ${uplPl(rows.length, 'row')}</strong>${genSelBarHtml('bk', genBkSel.size)}
      <span class="btns"><span class="note" id="genBkDlStatus"></span>
        <button type="button" class="btn-link hub-lvl-btn" data-gen-bk-dl>&#11123; Download all (.xlsx)</button></span></div>
    <div class="gen-bk-cards">` +
    shown.map((r, i) => r.b ? genCardHtml(head(r), r.b, 'bk', i, pick(i)) : genBadCardHtml(head(r), r.cells[0], r.cells[8], pick(i))).join('') + '</div>' +
    (rows.length > shown.length ? `<button type="button" class="btn-link hub-lvl-btn" data-gen-bk-more>Show ${Math.min(GEN_BK_PAGE, rows.length - shown.length)} more (${(rows.length - shown.length).toLocaleString()} left)</button>` : '');
}
function genBkDownload(onlySel) {
  if (!genBkLast) return;
  const rows = genBkLast.rows.filter((r, i) => !onlySel || genBkSel.has(i));
  if (!rows.length) return;
  const blob = hubXlsx([GEN_BK_HEAD, ...rows.map(r => r.cells)], { sheet: 'Titles and highlights', widths: [34, 14, 18, 22, 18, 12, 70, 70, 60] });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${genBkLast.file.replace(/\.(xlsx|csv)$/i, '')} - generated${onlySel ? ' (selected)' : ''} ${ymdLocal(new Date())}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  document.getElementById('genBkDlStatus').textContent = `✓ Downloaded ${uplPl(rows.length, 'row')}${onlySel ? ' (selected)' : ''} from ${genBkLast.file}.`;
}
(() => {
  uplWire('btnGenBkUp', 'genBkFile', 'genBkStatus', genBkUpload);
  genBkRerunBtn();
  document.getElementById('genBulk').addEventListener('click', e => {
    if (e.target.closest('#genBkTpl')) { e.preventDefault(); genBkTemplate(); }
    else if (e.target.closest('[data-gen-bk-dl]')) genBkDownload(false);
    else if (e.target.closest('[data-gen-bk-more]')) { genBkShown += GEN_BK_PAGE; genBkRender(); }
    else if (e.target.closest('#btnGenBkRerun')) {
      const st = document.getElementById('genBkStatus');
      if (!HUB_L1.length) return uplSay(st, 'warn', 'Connect the database first — the request is matched against our product data.');
      try { genBkRun(); } catch (err) { console.error(err); uplSay(st, 'fail', `<b class="lead">&#10007; Rerun failed:</b> ${htmlEsc(err.message || String(err))}`); }
    }
  });
})();
(function wireGen() {
  const sec = document.getElementById('hubSecGen');
  const setSel = (k, v) => { genSel[k] = v; genSaveSel(); document.getElementById('genStatus').innerHTML = ''; genOpen(); };
  sec.addEventListener('click', e => {
    const t = e.target;
    let b;
    if ((b = t.closest('[data-gen-load]'))) return setSel('cat', b.dataset.genLoad);
    // selection on the output cards: 'bk' = bulk results (request row numbers), 'pv' = preview list (row keys)
    if ((b = t.closest('[data-gen-sel-all], [data-gen-sel-none]'))) {
      e.preventDefault();
      const scope = b.dataset.genSelAll || b.dataset.genSelNone, all = b.hasAttribute('data-gen-sel-all');
      if (scope === 'bk') genBkSel = all && genBkLast ? new Set(genBkLast.rows.map((r, i) => i)) : new Set();   // every row, not only the ones shown
      else genPvSel = all ? new Set((document.getElementById('genPreview')._list || []).map(o => o.key)) : new Set();
      const S = scope === 'bk' ? genBkSel : genPvSel;
      document.querySelectorAll(`[data-gen-pick-row="${scope}"]`).forEach(c => { c.checked = S.has(scope === 'bk' ? +c.dataset.k : c.dataset.k); });
      return genSelBarUpdate(scope, S.size);
    }
    if ((b = t.closest('[data-gen-sel-dl]'))) return b.dataset.genSelDl === 'bk' ? genBkDownload(true) : genPvDownload();
    if ((b = t.closest('[data-gen-copy]'))) {
      e.preventDefault();
      const ci = +b.dataset.genCi || 0;
      const built = b.dataset.genScope === 'bk' ? genBkLast && genBkLast.rows[ci] && genBkLast.rows[ci].b
        : (document.getElementById('genPreview')._built || [])[ci];
      if (!built) return;
      const txt = b.dataset.genCopy === 'title' ? built.title : built.hl || '';
      navigator.clipboard.writeText(txt).then(() => { b.textContent = 'Copied ✓'; setTimeout(() => { b.textContent = 'Copy'; }, 1600); });
      return;
    }
    if (genCur && (b = t.closest('[data-gen-ref]'))) {   // "Use this format": the reference format's priority order
      const ref = GEN_REF_FORMATS[+b.dataset.genRef];
      genCur.items = JSON.parse(JSON.stringify(ref.items));
      genEditKey = '';
      genPresetMsg = { cls: 'ok', html: `&#10003; Priority order set to the ${htmlEsc(ref.name)} reference format — check the Preview, then <b>Save changes</b> (or Save as new preset) to keep it.` };
      return genTouch();
    }
    if (genCur && (b = t.closest('[data-gen-phrase]'))) {
      genCur.items.push({ key: 'kw:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text: GEN_PHRASES[+b.dataset.genPhrase].text, opt: true });
      return genTouch();
    }
    if (genCur && (b = t.closest('[data-gen-chip-rm]'))) { genCur.items.splice(+b.closest('.gen-chipi').dataset.genI, 1); return genTouch(); }
    if (genCur && (b = t.closest('.gen-chipi'))) {   // click a chip = open / close its editor
      const it = genCur.items[+b.dataset.genI];
      genEditKey = genEditKey === it.key ? '' : it.key;
      genRenderLists(); return genRenderPreview();
    }
    if (t.closest('[data-gen-edit-close]')) { genEditKey = ''; genRenderLists(); return genRenderPreview(); }
    const item = t.closest('.gen-item');
    if (item && genCur) {
      const list = item.closest('[data-gen-list]').dataset.genList, i = +item.dataset.genI;
      if ((b = t.closest('[data-gen-mv]'))) return genMoveRank(list, i, genRank(genCur[list], i) + +b.dataset.genMv);
      if (t.closest('[data-gen-mo]')) { const it = genCur[list][i]; genSetKind(it, GEN_KINDS[(GEN_KINDS.indexOf(genKind(it)) + 1) % 3]); return genTouch(); }
      if (t.closest('[data-gen-rm]')) { genCur[list].splice(i, 1); return genTouch(); }
    }
    if (t.closest('[data-gen-pv-more]')) { genPvShown += GEN_PV_PAGE; return genRenderPreview(); }
    if ((b = t.closest('[data-gen-preset]'))) return genPresetAction(b.dataset.genPreset);
    if ((b = t.closest('[data-gen-kw]'))) return genAddKeyword(b.dataset.genKw);
    if ((b = t.closest('[data-gen-fmt-use]'))) return genFormatAction('use', b.dataset.genFmtUse);
    if ((b = t.closest('[data-gen-fmt-del]'))) return genFormatAction('del', b.dataset.genFmtDel);
    if (t.closest('[data-gen-fmt-save]')) return genFormatAction('save');
    if (t.closest('#btnGenSave')) return GEN_CAT_PRESET.get(genCurKey) ? genPresetAction('save') : genPresetAction('new');
    if (t.closest('#btnGenDl')) return genDownload();
  });
  sec.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'genCat') return setSel('cat', t.value);
    if (t.id === 'genSample') { genSample = t.value; return genRenderPreview(); }
    if (t.hasAttribute('data-gen-prefhl') && genCur) {
      const it = genCur.items[+t.closest('.gen-item').dataset.genI];
      if (t.checked) it.where = 'hl'; else delete it.where;
      return genTouch();
    }
    if (t.dataset.genPickRow) {
      const bk = t.dataset.genPickRow === 'bk', S = bk ? genBkSel : genPvSel, k = bk ? +t.dataset.k : t.dataset.k;
      if (t.checked) S.add(k); else S.delete(k);
      return genSelBarUpdate(t.dataset.genPickRow, S.size);
    }
    if (t.id === 'genPresetSel') return genPresetAction('assign', t.value);
    if (t.id === 'genBrandSel') {   // Brand name dropdown; "Other…" shows the text box
      const inp = document.getElementById('genBrandIn');
      if (t.value === '__other') { inp.style.display = ''; genSel.brand = inp.value; inp.focus(); }
      else { inp.style.display = 'none'; genSel.brand = t.value; }
      genSaveSel(); return genRenderPreview();
    }
    if (t.id === 'genPvMode') { genPvMode = t.value; genPvShown = GEN_PV_PAGE; genPvSel = new Set(); return genRenderPreview(); }
    const pv = { genPvMarket: 'market', genPvBrand: 'brand', genPvFit: 'fit' }[t.id];   // "Preview as" - not part of the checklist
    if (pv) { genSel[pv] = t.value; genSaveSel(); return genRenderPreview(); }
    if (/^genBk(TitleMax|HlMax|HlOn)$/.test(t.id)) return genRenderPreview();   // Custom limits feed the preview too
    if (!genCur) return;
    if (t.hasAttribute('data-gen-pick')) {   // 't' / 'm' / 'o' (see GEN_KINDS); ticking one moves the item to that kind
      const key = t.dataset.key, k = t.dataset.genPick, a = genCur.items, it = a.find(x => x.key === key);
      if (t.checked) {
        if (it) genSetKind(it, k);
        else { const n = Object.assign({ key }, genDefaultFmt(key) ? { fmt: genDefaultFmt(key) } : {}, genDefaultHl(key) ? { hlFmt: genDefaultHl(key) } : {}); genSetKind(n, k); a.push(n); }
      }
      else genCur.items = a.filter(x => x.key !== key);
      return genTouch();
    }
    if (t.dataset.genOpt) { genCur[t.dataset.genOpt] = t.type === 'checkbox' ? t.checked : Math.max(0, parseInt(t.value, 10) || 0); return genTouch(); }
    if (t.classList.contains('gen-pos')) {
      const item = t.closest('.gen-item'), list = item.closest('[data-gen-list]').dataset.genList, i = +item.dataset.genI;
      const rank = parseInt(t.value, 10) || 1;
      if (rank === genRank(genCur[list], i)) return;
      genMoveRank(list, i, rank);
    }
  });
  sec.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'genFind') return genRenderChecklist();
    if (t.id === 'genBrandIn') { genSel.brand = t.value; genSaveSel(); return genRenderPreview(); }   // preview only - keeps focus in the box
    if (!genCur) return;
    if (t.hasAttribute('data-gen-univ')) { genCur.univ = t.value; return genTouch('preview'); }
    if (t.classList.contains('gen-bl')) {
      const it = genCur.items[+t.closest('.gen-item').dataset.genI];
      if (t.classList.contains('gen-bl2')) it.hlFmt = t.value;
      else if (it.key.startsWith('kw:')) it.text = t.value; else it.fmt = t.value;
      return genTouch('preview');
    }
  });
  sec.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'genKw') { e.preventDefault(); genAddKeyword('m'); }
    else if (e.target.id === 'genPresetName') { e.preventDefault(); genPresetAction('new'); }
    else if (e.target.id === 'genFmtName') { e.preventDefault(); genFormatAction('save'); }
  });
  // Drag the priority chips: before / after another chip (by the pointer's side of it), or onto a row's empty
  // space (= last of that row). Dropping on the other row switches the item Mandatory <-> Optional.
  const clearDrop = () => sec.querySelectorAll('.drop-before, .drop-after, .drop-into').forEach(n => n.classList.remove('drop-before', 'drop-after', 'drop-into'));
  sec.addEventListener('dragstart', e => {
    const c = e.target.closest && e.target.closest('.gen-chipi');
    if (!c || !genCur) return;
    genDrag = { i: +c.dataset.genI };
    c.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', c.dataset.genI); } catch (er) {}
  });
  const target = e => {
    if (!genDrag) return null;
    const row = e.target.closest && e.target.closest('[data-gen-row]'); if (!row) return null;
    const c = e.target.closest('.gen-chipi');
    if (!c) return { row };
    const r = c.getBoundingClientRect();
    return { row, c, after: e.clientX > r.left + r.width / 2 };
  };
  sec.addEventListener('dragover', e => {
    const tg = target(e); if (!tg) return;
    e.preventDefault(); clearDrop();
    if (tg.c) tg.c.classList.add(tg.after ? 'drop-after' : 'drop-before'); else tg.row.classList.add('drop-into');
  });
  sec.addEventListener('drop', e => {
    const tg = target(e); if (!tg) return;
    e.preventDefault();
    const a = genCur.items, from = genDrag.i, it = a[from], k = tg.row.dataset.genRow;
    genDrag = null; clearDrop();
    let to;
    if (tg.c) to = +tg.c.dataset.genI + (tg.after ? 1 : 0);
    else {
      const ks = genKindIdx(a, k), ts = genKindIdx(a, 't');
      to = ks.length ? ks[ks.length - 1] + 1 : k === 'o' ? a.length : k === 't' ? 0 : ts.length ? ts[ts.length - 1] + 1 : 0;
    }
    a.splice(from, 1);
    if (from < to) to--;
    genSetKind(it, k);
    a.splice(to, 0, it);
    genTouch();
  });
  sec.addEventListener('dragend', () => { genDrag = null; clearDrop(); sec.querySelectorAll('.dragging').forEach(n => n.classList.remove('dragging')); });
})();

// ---- Vehicle reference (ACES ExportVehicle) -> vehicle type per fitment ---------------------------
// Per user 2026-10-26: the generator's "Vehicle type" (SUV / Truck / Car / Van, as in "R17 SUV Styled").
// ACES files SUVs under VehicleType "Truck" with BodyType "Sport Utility", so both columns decide.
// Each SEMA line is matched on make + model + its years (+ submodel when it has one); a trim spelled
// differently falls back to make + model + years, and years the reference doesn't have yet (it starts at
// 2007) fall back to make + model in any year. Several types = all of them, most lines first ("SUV/Truck").
const VR_STYLE_SQL = `CASE WHEN body_type LIKE 'Sport Utility%' THEN 'SUV' WHEN vehicle_type = 'Van' OR body_type LIKE '%Van%' THEN 'Van'
  WHEN vehicle_type = 'Car' THEN 'Car' ELSE 'Truck' END`;
let VR = null, genVtCache = new WeakMap();   // VR: "make|model" (lower case) -> [{y, sb, st}]
function vrLoad() {
  VR = new Map(); genVtCache = new WeakMap();
  let info = null;
  try {
    queryDb(`SELECT year y, lower(make) mk, lower(model) md, lower(submodel) sb, ${VR_STYLE_SQL} st FROM vehicle_ref GROUP BY 1, 2, 3, 4, 5`).forEach(r => {
      const k = r.mk + '|' + r.md;
      if (!VR.has(k)) VR.set(k, []);
      VR.get(k).push(r);
    });
    info = queryDb(`SELECT COUNT(*) n, MIN(year) a, MAX(year) b, COUNT(DISTINCT make) mk FROM vehicle_ref`)[0];
  } catch (e) { /* table appears after ensureSchema */ }
  const el = document.getElementById('vrCount');
  if (el) el.innerHTML = info && info.n ? `<b>Stored: ${info.n.toLocaleString()} vehicles, ${info.a}–${info.b}, ${info.mk.toLocaleString()} makes.</b>` : '<b>Nothing stored yet.</b>';
}
function genVehType(f) {
  if (!f) return '';
  if (genVtCache.has(f)) return genVtCache.get(f);
  const out = genVtTypes(f.d.veh || []).join('/');
  genVtCache.set(f, out);
  return out;
}
// Vehicle types for SEMA lines [{make, model, sub, from, to, segs}], most lines first: ['SUV', 'Truck']
function genVtTypes(lines) {
  if (!VR) vrLoad();
  const cnt = new Map();
  lines.forEach(v => {
    const rs = VR.get(String(v.make || '').toLowerCase() + '|' + String(v.model || '').toLowerCase());
    if (!rs) return;
    const ys = genYears(v), sb = String(v.sub || '').toLowerCase();
    let hit = rs.filter(r => ys.has(r.y) && (!sb || r.sb === sb));
    if (!hit.length) hit = rs.filter(r => ys.has(r.y));
    if (!hit.length) hit = rs;
    new Set(hit.map(r => r.st)).forEach(s => cnt.set(s, (cnt.get(s) || 0) + 1));
  });
  return [...cnt].sort((a, b) => b[1] - a[1]).map(e => e[0]);
}
async function vrUpload(file, say) {
  uplNeedDb();
  const files = [...(document.getElementById('vrFile').files || [])];
  const norm = s => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const txt = s => String(s == null ? '' : s).trim().replace(/^(-?\d+)\.0$/, '$1');
  const want = { year: ['year'], make: ['make'], model: ['model'], submodel: ['submodel'], vehicle_type: ['vehicletype', 'vehicletypename'],
    body_type: ['bodytype', 'bodytypename'], doors: ['bodynumdoors', 'bodynumberofdoors', 'doors'], bed_length: ['bedlength'] };
  const now = new Date().toISOString().slice(0, 19).replace('T', ' '), recs = [], per = [];
  let skipped = 0;
  for (const f of files) {
    say('', `Reading ${htmlEsc(f.name)}…`);
    const rows = /\.xlsx$/i.test(f.name) ? await hubReadXlsx(f) : parseCsvRows((await f.text()).replace(/^﻿/, ''));
    const hi = rows.findIndex(r => (r || []).map(norm).includes('year') && r.map(norm).includes('make'));
    if (hi < 0) throw new Error(`${f.name}: no header row with Year and Make columns.`);
    const H = rows[hi].map(norm), col = {};
    Object.entries(want).forEach(([k, names]) => { col[k] = H.findIndex(h => names.includes(h)); });
    if (col.model < 0 || col.vehicle_type < 0) throw new Error(`${f.name}: needs Year, Make, Model and VehicleType columns.`);
    let n = 0;
    rows.slice(hi + 1).forEach(r => {
      const o = {}; Object.keys(want).forEach(k => { o[k] = col[k] >= 0 ? txt(r[col[k]]) : ''; });
      if (!/^\d{4}$/.test(o.year) || !o.make || !o.model) { if ((r || []).some(c => txt(c))) skipped++; return; }
      recs.push([+o.year, o.make, o.model, o.submodel, o.vehicle_type || null, o.body_type, o.doors, o.bed_length, f.name, now]);
      n++;
    });
    per.push(`${htmlEsc(f.name)} (${n.toLocaleString()})`);
  }
  if (!recs.length) throw new Error('no rows with a 4-digit year, make and model.');
  say('', `Saving ${uplPl(recs.length, 'vehicle')}…`);
  const before = queryDb(`SELECT COUNT(*) c FROM vehicle_ref`)[0].c;
  db.run('BEGIN');
  const st = db.prepare(`INSERT OR REPLACE INTO vehicle_ref (year, make, model, submodel, vehicle_type, body_type, doors, bed_length, source_file, loaded_at) VALUES (?,?,?,?,?,?,?,?,?,?)`);
  try { recs.forEach(a => st.run(a)); db.run('COMMIT'); }
  catch (e) { try { db.run('ROLLBACK'); } catch (_) {} throw new Error('nothing was saved — ' + e.message); }
  finally { st.free(); }
  await persistDb();
  const added = queryDb(`SELECT COUNT(*) c FROM vehicle_ref`)[0].c - before;
  vrLoad();
  try { if (genCur) genOpen(); } catch (e) { console.error(e); }
  say(skipped ? 'warn' : 'ok', (skipped ? `<b class="lead">&#9888; Upload complete with ${uplPl(skipped, 'row')} skipped</b>` : '<b class="lead">&#10003; Upload complete</b>') +
    ` — ${per.join(', ')}: ${added.toLocaleString()} new vehicles, ${(recs.length - added).toLocaleString()} already stored (replaced).` +
    (skipped ? ` ${uplPl(skipped, 'row')} had no 4-digit year, make or model.` : ' No errors.') + ' The generator’s Vehicle type uses it right away.');
  return true;
}
uplWire('btnVrUp', 'vrFile', 'vrStatus', vrUpload);

