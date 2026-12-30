import type { GenerateInput, PresetItem, VehicleRow } from "./types";
import { normalizePartType } from "../title-data/parse.ts";
import { enrichAttributes } from "./derive-attributes.ts";
import { applyChosenUnit, bareMeasurement, isSizeSource, resolvedUnit, templateHasUnit } from "./units.ts";

/** Highlights are one subtitle line. The original rejects " | ". */
export const HIGHLIGHT_SEPARATOR = ", ";

const FIT_WORDS = { amazon: ["Compatible with", "for"], other: ["Compatible with", "Designed for", "Fits", "For"] };
const LEVEL_NAMES: Record<number, string> = {
  1: "full",
  2: "make, model and trim — years left out (Select)",
  3: "years, make and model — trims left out (Select)",
  4: "make and model only (Select)",
  5: "make and vehicle type (Select)",
};
const MAKE_SHORT: Record<string, string> = { Chevrolet: "Chevy" };
const TYPE_PLURAL: Record<string, string> = { SUV: "SUVs", Truck: "Trucks", Car: "Cars", Van: "Vans" };
const FIT_ONLY = new Set(["gen:fit", "gen:vtype", "gen:ptype"]);
const TOKENS: Record<string, string> = {
  brand: "gen:brand",
  years: "gen:years",
  makes: "gen:makes",
  models: "gen:models",
  "part type (sema)": "gen:ptype",
  "wheel size": "sys:size",
  "vehicle type": "gen:vtype",
  "radial size": "sys:radial",
};
const GLUE = new Set(["for", "with", "and", "the", "of", "a", "an", "to", "in", "on", "by", "fits"]);

export type RefItem = {
  id?: string;
  key: string;
  fmt?: string | null;
  hlFmt?: string | null;
  unit?: string;
  text?: string;
  where?: "hl";
  words?: string[];
  opt?: boolean;
  tonly?: boolean;
};

export type RefVehicle = { make: string; model: string; sub: string; from: number; to: number; segs?: string[] };
export type AcesHit = { y: number; mk: string; md: string; sb: string; st: string };
export type RefFit = { d: { veh: RefVehicle[]; aces?: AcesHit[]; label?: string } };
export type RefLimits = { title: number; hl: number; hlOn: boolean };
export type RefContext = { market: string; brand: string; fit: "Specific" | "Universal"; lim: RefLimits };
export type RefRecipe = { items: RefItem[]; univ?: string };
export type RefRow = { vpn: string; d: Record<string, string> };

export type RefBuilt = {
  title: string;
  hl: string | null;
  missMand: string[];
  left: string[];
  noFit: boolean;
  out: string;
  notes: string;
  placement: { id: string; where: "title" | "hl" | "skip" }[];
};

const clean = (value: unknown) => String(value == null ? "" : value).replace(/\s+/g, " ").trim();

function fitRange(from: number, to: number): string {
  const start = Math.min(from, to);
  const end = Math.max(from, to);
  return start === end ? String(start) : `${start}-${end}`;
}

/** Gaps stay gaps. A same-century span shortens only the end year: 2002-2020 -> 2002-20, never 02-20. */
export function referenceYearText(years: Set<number>, short: boolean): string {
  const sorted = [...years].filter((year) => Number.isFinite(year) && year > 0).sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < sorted.length;) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
    const start = sorted[i];
    const end = sorted[j];
    if (start === end) out.push(String(start));
    else if (short && Math.floor(start / 100) === Math.floor(end / 100)) out.push(`${start}-${String(end).slice(2)}`);
    else out.push(`${start}-${end}`);
    i = j + 1;
  }
  return out.join(", ");
}

function yearsOf(vehicle: RefVehicle): Set<number> {
  const years = new Set<number>();
  const spans = vehicle.segs && vehicle.segs.length ? vehicle.segs : [fitRange(vehicle.from, vehicle.to)];
  for (const span of spans) {
    const match = String(span).match(/^(\d{4})(?:-(\d{4}))?$/);
    if (!match) continue;
    for (let year = Number(match[1]); year <= Number(match[2] || match[1]); year += 1) years.add(year);
  }
  return years;
}

const acesIndexCache = new WeakMap<AcesHit[], Map<string, AcesHit[]>>();
const vehicleAcesCache = new WeakMap<VehicleRow[], AcesHit[]>();

function acesIndex(aces: AcesHit[]): Map<string, AcesHit[]> {
  const cached = acesIndexCache.get(aces);
  if (cached) return cached;
  const index = new Map<string, AcesHit[]>();
  for (const row of aces) {
    const key = `${row.mk}\0${row.md}`;
    const list = index.get(key);
    if (list) list.push(row);
    else index.set(key, [row]);
  }
  acesIndexCache.set(aces, index);
  return index;
}

function acesFor(vehicles: VehicleRow[]): AcesHit[] {
  const cached = vehicleAcesCache.get(vehicles);
  if (cached) return cached;
  const aces = vehicles.map((vehicle) => ({
    y: vehicle.year,
    mk: vehicle.make.toLowerCase(),
    md: vehicle.model.toLowerCase(),
    sb: vehicle.submodel.toLowerCase(),
    st: styleOf(vehicle.bodyType, vehicle.vehicleType),
  }));
  vehicleAcesCache.set(vehicles, aces);
  return aces;
}

function bareDiameter(value: string): string {
  const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*(?:["”]|in(?:ch(?:es)?)?)$/i);
  return match ? match[1] : value.trim();
}

function firstAlternative(value: string): string {
  const first = value.split("|").map((part) => part.trim()).find(Boolean);
  return first || value.trim();
}

function vehicleTypes(lines: { make?: string; model?: string; sub?: string; from?: number; to?: number; segs?: string[] }[], aces: AcesHit[]): string[] {
  const index = acesIndex(aces);
  const counts = new Map<string, number>();
  for (const line of lines) {
    const pool = index.get(`${String(line.make || "").toLowerCase()}\0${String(line.model || "").toLowerCase()}`) || [];
    if (!pool.length) continue;
    const years = yearsOf({ make: line.make || "", model: line.model || "", sub: line.sub || "", from: line.from || 0, to: line.to || 0, segs: line.segs });
    const sub = String(line.sub || "").toLowerCase();
    let hit = pool.filter((row) => years.has(row.y) && (!sub || row.sb === sub));
    if (!hit.length) hit = pool.filter((row) => years.has(row.y));
    if (!hit.length) hit = pool;
    for (const style of new Set(hit.map((row) => row.st))) counts.set(style, (counts.get(style) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map((entry) => entry[0]);
}

type Level = { lvl: number; text: string };
const fitCache = new WeakMap<RefFit, Level[]>();

export function referenceFitLevels(fit: RefFit): Level[] {
  const cached = fitCache.get(fit);
  if (cached) return cached;
  const vehicles = (fit.d.veh || []).map((vehicle) => ({
    make: vehicle.make || "",
    model: vehicle.model || "",
    sub: vehicle.sub || "",
    ys: yearsOf(vehicle),
  })).filter((vehicle) => vehicle.make && vehicle.ys.size);
  const makeOrder = new Map<string, number>();
  for (const vehicle of vehicles) if (!makeOrder.has(vehicle.make)) makeOrder.set(vehicle.make, makeOrder.size);
  const yearKey = (years: Set<number>) => [...years].sort((a, b) => a - b).join(",");
  const union = (list: { ys: Set<number> }[]) => {
    const years = new Set<number>();
    for (const vehicle of list) for (const year of vehicle.ys) years.add(year);
    return years;
  };
  const groupBy = <T,>(rows: T[], fn: (row: T) => string) => {
    const groups = new Map<string, T[]>();
    for (const row of rows) {
      const key = fn(row);
      const list = groups.get(key) || [];
      list.push(row);
      groups.set(key, list);
    }
    return [...groups.values()];
  };
  const trimText = (subs: string[]) => subs.length === 1 ? ` ${subs[0]}` : subs.length ? ` (${subs.join(", ")})` : "";
  const levelOne: { make: string; model: string; ys: Set<number>; subs: string[] }[] = [];
  for (const models of groupBy(vehicles, (vehicle) => `${vehicle.make}\u0001${vehicle.model}`)) {
    for (const group of groupBy(models, (vehicle) => yearKey(vehicle.ys))) {
      const subs = group.some((vehicle) => !vehicle.sub) ? [] : [...new Set(group.map((vehicle) => vehicle.sub))];
      levelOne.push({ make: group[0].make, model: group[0].model, ys: group[0].ys, subs });
    }
  }
  const entries1 = groupBy(levelOne, (vehicle) => [vehicle.make, yearKey(vehicle.ys), vehicle.subs.join("\u0002")].join("\u0001")).map((group) => ({
    make: group[0].make,
    ys: group[0].ys,
    name: `${group[0].make} ${group.map((vehicle) => vehicle.model).filter(Boolean).join(", ")}`.trim()
      + (group[0].subs.length === 1 && group.length === 1 ? ` ${group[0].subs[0]}` : group[0].subs.length ? ` (${group[0].subs.join(", ")})` : ""),
  }));
  const hasTrims = vehicles.some((vehicle) => vehicle.sub);
  const makes = [...makeOrder.keys()];
  const entries2 = makes.map((make) => `${make} ` + groupBy(vehicles.filter((vehicle) => vehicle.make === make), (vehicle) => vehicle.model).map((group) =>
    group[0].model + trimText(group.some((vehicle) => !vehicle.sub) ? [] : [...new Set(group.map((vehicle) => vehicle.sub))])).join(", "));
  const modelYears = groupBy(vehicles, (vehicle) => `${vehicle.make}\u0001${vehicle.model}`).map((group) => ({ make: group[0].make, model: group[0].model, ys: union(group) }));
  const entries3 = groupBy(modelYears, (vehicle) => `${vehicle.make}\u0001${yearKey(vehicle.ys)}`).map((group) => ({
    make: group[0].make,
    ys: group[0].ys,
    name: `${group[0].make} ${group.map((vehicle) => vehicle.model).filter(Boolean).join(", ")}`.trim(),
  }));
  const entries4 = makes.map((make) => `${make} ${[...new Set(vehicles.filter((vehicle) => vehicle.make === make).map((vehicle) => vehicle.model))].join(", ")}`);
  const entries5 = makes.map((make) => {
    const types = vehicleTypes((fit.d.veh || []).filter((vehicle) => vehicle.make === make), fit.d.aces || []);
    return `${make} ${types.length ? types.map((type) => TYPE_PLURAL[type] || `${type}s`).join("/") : "Vehicles"}`;
  });
  const sortEntries = (rows: { make: string; ys: Set<number>; name: string }[]) => rows.sort((a, b) =>
    (makeOrder.get(a.make)! - makeOrder.get(b.make)!) || (Math.min(...a.ys) - Math.min(...b.ys)) || a.name.localeCompare(b.name));
  const out: Level[] = [];
  const seen = new Set<string>();
  const put = (lvl: number, text: string) => {
    if (text && !seen.has(text)) { seen.add(text); out.push({ lvl, text }); }
  };
  sortEntries(entries1);
  for (const short of [false, true]) put(1, entries1.map((entry) => `${referenceYearText(entry.ys, short)} ${entry.name}`).join("; "));
  put(2, `Select ${entries2.join("; ")}`);
  sortEntries(entries3);
  for (const short of [false, true]) put(3, `${hasTrims ? "Select " : ""}${entries3.map((entry) => `${referenceYearText(entry.ys, short)} ${entry.name}`).join("; ")}`);
  put(4, `Select ${entries4.join("; ")}`);
  put(5, `Select ${entries5.join(", ")}`);
  fitCache.set(fit, out);
  return out;
}

type Candidate = { s: string; lvl: number; short?: boolean };

function fitCandidates(fit: RefFit, market: string, maxLevel: number, prefer?: string[]): Candidate[] {
  const words = prefer && prefer.length ? prefer : market.toLowerCase() === "amazon" ? FIT_WORDS.amazon : FIT_WORDS.other;
  const out: Candidate[] = [];
  for (const level of referenceFitLevels(fit)) {
    if (level.lvl > maxLevel) break;
    let short = level.text;
    for (const [full, abbr] of Object.entries(MAKE_SHORT)) short = short.replace(new RegExp(`\\b${full}\\b`, "g"), abbr);
    for (const word of words) out.push({ s: `${word} ${level.text}`, lvl: level.lvl });
    if (short !== level.text) for (const word of words) out.push({ s: `${word} ${short}`, lvl: level.lvl, short: true });
  }
  return out;
}

function defaultFormat(key: string): string {
  if (/^v:Wheel Diameter/i.test(key)) return '{v}"|{v} inch';
  if (/^v:Quantity/i.test(key)) return "{n} Pc|{n}-Pack";
  if (key === "sys:radial") return "{v}|for {v} Wheels|for {v} {Vehicle type} Wheels";
  return "";
}

const HIGHLIGHT_DEFAULTS: [RegExp, string][] = [
  [/^v:Mounting/i, "Easy {v} Installation|Easy {v} Installation, No Tools Required"],
  [/^v:Material$/i, "{v}|Durable {v} Construction"],
  [/^v:(Color|Finish)$/i, "{v}|{v} Finish"],
  [/^v:Quantity/i, "Set of {n}|Complete Set of {n}"],
  [/^v:Wheel Diameter/i, "Fits {v} Inch Wheels"],
  [/^sys:radial$/, "for {v} Wheels|for {v} {Vehicle type} Wheels|Custom Fit for {v} {Vehicle type} Wheels"],
];

function defaultHighlight(key: string): string {
  return (HIGHLIGHT_DEFAULTS.find(([pattern]) => pattern.test(key)) || [])[1] || "";
}

function formatOf(item: RefItem): string {
  return (item.fmt == null ? defaultFormat(item.key) : item.fmt) || "";
}

function highlightFormatOf(item: RefItem): string {
  return (item.hlFmt == null ? defaultHighlight(item.key) : item.hlFmt) || "";
}

function columnText(row: RefRow, key: string): string {
  if (row.d[key]) return row.d[key];
  const found = Object.keys(row.d).find((column) => column.toLowerCase() === key.toLowerCase());
  return found ? row.d[found] : "";
}

function valueOf(row: RefRow, key: string, fit: RefFit | null, recipe: RefRecipe, ctx: RefContext): string {
  switch (key) {
    case "gen:brand": return ctx.brand;
    case "gen:univ": return recipe.univ || "";
    case "gen:fit": {
      const levels = fit ? referenceFitLevels(fit) : [];
      return levels.length ? `Compatible with ${levels[0].text}` : "";
    }
    case "gen:years": {
      const vehicles = fit ? fit.d.veh || [] : [];
      return vehicles.length ? fitRange(Math.min(...vehicles.map((vehicle) => Number(vehicle.from))), Math.max(...vehicles.map((vehicle) => Number(vehicle.to)))) : "";
    }
    case "gen:makes": return fit ? [...new Set((fit.d.veh || []).map((vehicle) => vehicle.make).filter(Boolean))].join(", ") : "";
    case "gen:models": return fit ? [...new Set((fit.d.veh || []).map((vehicle) => vehicle.model).filter(Boolean))].join(", ") : "";
    case "gen:ptype": return fit?.d.label || "";
    case "gen:vtype": return fit ? vehicleTypes(fit.d.veh || [], fit.d.aces || []).join("/") : "";
    default: return columnText(row, key);
  }
}

function tokenValue(name: string, row: RefRow, fit: RefFit | null, recipe: RefRecipe, ctx: RefContext): string {
  const lower = name.toLowerCase();
  if (TOKENS[lower]) return valueOf(row, TOKENS[lower], fit, recipe, ctx);
  const key = Object.keys(row.d).find((column) => column.toLowerCase() === lower);
  return key ? row.d[key] : "";
}

function fillTemplate(template: string, value: string, row: RefRow, fit: RefFit | null, recipe: RefRecipe, ctx: RefContext): string | null {
  let ok = true;
  const text = template.replace(/\{([^{}]+)\}/g, (_match, name: string) => {
    const lower = name.trim().toLowerCase();
    const replacement = lower === "v" ? value
      : lower === "n" ? (String(value).match(/\d+(?:\.\d+)?/) || [""])[0]
      : lower === "first" ? String(value).split(/\s*[/,;]\s*/)[0].trim()
      : clean(tokenValue(name.trim(), row, fit, recipe, ctx));
    if (!replacement) ok = false;
    return replacement;
  });
  return ok ? clean(text) : null;
}

function variantsOf(item: RefItem, row: RefRow, fit: RefFit | null, recipe: RefRecipe, ctx: RefContext, which?: "hl"): { vs: string[] } | { none: string } {
  const keyword = item.key.startsWith("kw:");
  const value = keyword ? "" : clean(valueOf(row, item.key, fit, recipe, ctx));
  if (!keyword && !value) return { none: "no value" };
  const template = which === "hl" && highlightFormatOf(item).trim() ? highlightFormatOf(item) : keyword ? (item.text || "") : formatOf(item).trim() || "{v}";
  const unit = keyword ? "" : resolvedUnit(item.key, item.unit);
  const measured = !keyword && (isSizeSource(item.key) || Boolean(unit) || item.unit != null);
  const bare = measured ? bareMeasurement(value) : value;
  const forms = [...new Set(template.split("|").flatMap((part) => {
    const fill = measured && templateHasUnit(part) ? bare : measured && unit ? formatWithUnitSafe(bare, unit) : bare;
    const filled = fillTemplate(part, measured ? fill : value, row, fit, recipe, ctx);
    if (!filled) return [];
    const rendered = measured ? applyChosenUnit(filled, bare, unit) : filled;
    // Inch keeps the shorter quote form so a tight title can still fit.
    if (measured && unit === "inch" && rendered === formatWithUnitSafe(bare, "inch")) return [rendered, `${bare}"`];
    return [rendered];
  }).filter(Boolean))].sort((a, b) => a.length - b.length);
  return forms.length ? { vs: forms } : { none: keyword ? "empty, or a {value} in it has no data" : "format left nothing" };
}

function formatWithUnitSafe(bare: string, unit: string): string {
  if (!unit) return bare;
  if (unit === '"' || unit === "”") return `${bare}"`;
  return `${bare} ${unit}`;
}

function itemLabel(item: RefItem): string {
  if (item.key.startsWith("kw:")) return `Keyword${item.text ? ` “${item.text}”` : ""}`;
  if (item.key === "gen:fit") return "Fitment";
  if (item.key === "sys:cat") return "Category";
  return item.key.replace(/^[a-z]+:/, "");
}

type Piece = {
  i: number;
  label: string;
  opt: boolean;
  tonly: boolean;
  fit?: boolean;
  vs: string[];
  hvs: string[];
  tcs: Candidate[];
  hcs: Candidate[];
  s?: string;
  grown?: boolean;
};

function kindOf(item: RefItem): "t" | "m" | "o" {
  if (item.opt) return "o";
  if (item.tonly) return "t";
  return "m";
}

export function outputText(built: Pick<RefBuilt, "title" | "hl" | "noFit" | "missMand"> & { lim: RefLimits }): string {
  if (built.noFit) return "Missing fitment";
  const limit = (max: number) => (max && Number.isFinite(max) ? `/${max}` : "");
  return `Title ${built.title.length}${limit(built.lim.title)}`
    + (built.hl != null ? ` · Highlights ${built.hl.length}${limit(built.lim.hl)}` : "")
    + (built.missMand.length ? ` · Mandatory missing: ${built.missMand.join(", ")}` : "");
}

/** The original genBuild, including the highlights line. */
export function referenceBuild(row: RefRow, recipe: RefRecipe, ctx: RefContext, fit: RefFit | null): RefBuilt {
  const limits = ctx.lim;
  const specificFit = ctx.fit === "Specific" ? fit : null;
  const noFit = ctx.fit === "Specific" && !specificFit;
  const items = recipe.items || [];
  const where = items.map(() => "skip" as "title" | "hl" | "skip");
  const left: string[] = [];
  const missMand: string[] = [];
  const placementOf = () => items.map((item, index) => ({ id: item.id || `${item.key}:${index}`, where: where[index] }));
  const empty: RefBuilt = { title: "", hl: limits.hlOn ? "" : null, missMand, left, noFit: true, out: "Missing fitment", notes: "Missing fitment — Specific was chosen but this VPN has no SEMA fitment, so no title / highlights were generated", placement: placementOf() };
  if (noFit) return empty;
  const pieces: Piece[] = [];
  items.forEach((item, index) => {
    if (ctx.fit === "Specific" ? item.key === "gen:univ" : FIT_ONLY.has(item.key)) return;
    const label = itemLabel(item).replace(/ — .*$/, "");
    const kind = kindOf(item);
    const optional = kind === "o";
    const titleOnly = kind === "t";
    if (item.key === "gen:fit") {
      if (!specificFit) return;
      const titleCandidates = fitCandidates(specificFit, ctx.market, limits.hlOn && !titleOnly ? 4 : 5, item.words);
      const highlightCandidates = limits.hlOn && !titleOnly ? fitCandidates(specificFit, ctx.market, 5, item.words) : [];
      pieces.push({ i: index, label, opt: optional, tonly: titleOnly, fit: true, vs: [], hvs: [], tcs: titleCandidates, hcs: highlightCandidates });
      return;
    }
    const titleForms = variantsOf(item, row, specificFit, recipe, ctx);
    if ("none" in titleForms) {
      left.push(`${optional ? "Optional" : "MANDATORY"} ${label}: ${titleForms.none}`);
      if (!optional) missMand.push(label);
      return;
    }
    const highlightForms = highlightFormatOf(item).trim() ? variantsOf(item, row, specificFit, recipe, ctx, "hl") : titleForms;
    pieces.push({ i: index, label, opt: optional, tonly: titleOnly, vs: titleForms.vs, hvs: "vs" in highlightForms ? highlightForms.vs : titleForms.vs, tcs: [], hcs: [] });
  });
  const shortest = (candidates: { s: string }[]) => candidates.length ? Math.min(...candidates.map((candidate) => candidate.s.length)) : Infinity;
  const minTitle = (piece: Piece) => piece.fit ? shortest(piece.tcs) : piece.vs[0].length;
  const minHighlight = (piece: Piece) => piece.fit ? shortest(piece.hcs) : piece.hvs[0].length;
  const titleMax = limits.title || Infinity;
  const highlightMax = limits.hl || Infinity;
  const title: Piece[] = [];
  const highlights: Piece[] = [];
  let titleUsed = 0;
  let highlightUsed = 0;
  const wordsOf = (text: string) => String(text).toLowerCase().match(/[a-z0-9]+/g) || [];
  const said = new Set<string>();
  const alreadySaid = (piece: Piece) => {
    if (piece.fit) return false;
    const words = wordsOf(piece.vs[0]);
    return words.length > 0 && words.every((word) => said.has(word));
  };
  const remember = (piece: Piece, forms: string[]) => { if (!piece.fit) wordsOf(forms[0]).forEach((word) => said.add(word)); };
  const addTitle = (piece: Piece) => {
    const need = minTitle(piece) + (title.length ? 1 : 0);
    if (titleUsed + need > titleMax) return false;
    title.push(piece);
    titleUsed += need;
    remember(piece, piece.vs);
    return true;
  };
  const addHighlight = (piece: Piece) => {
    if (!limits.hlOn) return false;
    const need = minHighlight(piece) + (highlights.length ? HIGHLIGHT_SEPARATOR.length : 0);
    if (highlightUsed + need > highlightMax) return false;
    highlights.push(piece);
    highlightUsed += need;
    remember(piece, piece.hvs);
    return true;
  };
  const skipSaid = (piece: Piece) => {
    if (!alreadySaid(piece)) return false;
    left.push(`${piece.label}: left out — its words are already in the text`);
    return true;
  };
  const prefersHighlights = (piece: Piece) => items[piece.i].where === "hl" && limits.hlOn;
  const addPreferred = (piece: Piece) => (prefersHighlights(piece) ? addHighlight(piece) || addTitle(piece) : addTitle(piece));
  for (const piece of pieces.filter((entry) => entry.tonly && !skipSaid(entry) && !addTitle(entry))) {
    missMand.push(piece.label);
    left.push(`MANDATORY (title) ${piece.label}: didn't fit the title`);
  }
  for (const piece of pieces.filter((entry) => !entry.opt && !entry.tonly && !skipSaid(entry) && !addPreferred(entry)).sort((a, b) => (b.fit ? 1 : 0) - (a.fit ? 1 : 0))) {
    if (addHighlight(piece)) {
      if (piece.fit) left.push("Fitment moved to highlights");
      continue;
    }
    missMand.push(piece.label);
    left.push(`MANDATORY ${piece.label}: didn't fit the title${limits.hlOn ? " or the highlights" : ""}`);
  }
  const growFit = (bucket: Piece[], max: number, which: "title" | "highlights") => {
    const piece = bucket.find((entry) => entry.fit && !entry.grown);
    if (!piece) return 0;
    const candidates = which === "title" ? piece.tcs : piece.hcs;
    const minimum = shortest(candidates);
    const spare = max - (which === "title" ? titleUsed : highlightUsed);
    const chosen = candidates.find((candidate) => candidate.s.length - minimum <= spare);
    if (!chosen) return 0;
    piece.s = chosen.s;
    piece.grown = true;
    if (chosen.lvl > 1) left.push(`Fitment shortened to ${LEVEL_NAMES[chosen.lvl]} (${which})`);
    if (chosen.short) left.push(`Chevrolet shortened to Chevy (${which})`);
    return chosen.s.length - minimum;
  };
  titleUsed += growFit(title, titleMax, "title");
  highlightUsed += growFit(highlights, highlightMax, "highlights");
  for (const piece of pieces.filter((entry) => entry.opt)) {
    if (skipSaid(piece)) continue;
    if (addPreferred(piece)) continue;
    if (addHighlight(piece)) {
      if (piece.fit) left.push("Fitment moved to highlights");
      continue;
    }
    left.push(`Optional ${piece.label}: no room left`);
  }
  titleUsed += growFit(title, titleMax, "title");
  highlightUsed += growFit(highlights, highlightMax, "highlights");
  const formOf = (piece: Piece, which: "title" | "hl") => piece.s || (piece.fit ? "" : which === "title" ? piece.vs[0] : piece.hvs[0]);
  const fieldOf = (piece: Piece) => (title.includes(piece) ? "title" : highlights.includes(piece) ? "hl" : "");
  const merged = new Map<number, "title" | "hl">();
  const takeOut = (piece: Piece) => {
    const field = fieldOf(piece);
    const bucket = field === "title" ? title : highlights;
    const index = bucket.indexOf(piece);
    if (index < 0) return;
    bucket.splice(index, 1);
    const freed = formOf(piece, field === "title" ? "title" : "hl").length + (bucket.length ? (field === "title" ? 1 : HIGHLIGHT_SEPARATOR.length) : 0);
    if (field === "title") titleUsed -= freed;
    else highlightUsed -= freed;
  };
  const grow = (which: "title" | "highlights") => {
    const bucket = which === "title" ? title : highlights;
    for (const piece of bucket.slice().sort((a, b) => a.i - b.i)) {
      if (piece.fit || !bucket.includes(piece)) continue;
      const forms = which === "title" ? piece.vs : piece.hvs;
      const minimum = forms[0].length;
      const base = new Set(wordsOf(forms[0]));
      let chosen = forms[0];
      for (const form of [...forms].reverse()) {
        if (form === forms[0]) break;
        const formWords = new Set(wordsOf(form));
        const absorb = bucket.filter((other) => other !== piece && !other.fit && (() => {
          const words = wordsOf(formOf(other, fieldOf(other) === "title" ? "title" : "hl"));
          return words.length && words.every((word) => formWords.has(word));
        })());
        const elsewhere = new Set<string>();
        for (const other of [...title, ...highlights]) {
          if (other !== piece && !absorb.includes(other)) wordsOf(formOf(other, fieldOf(other) === "title" ? "title" : "hl")).forEach((word) => elsewhere.add(word));
        }
        if (!wordsOf(form).every((word) => base.has(word) || GLUE.has(word) || !elsewhere.has(word))) continue;
        const saved = absorb.reduce((total, other) => total + formOf(other, fieldOf(other) === "title" ? "title" : "hl").length + (which === "title" ? 1 : HIGHLIGHT_SEPARATOR.length), 0);
        const spare = which === "title" ? titleMax - titleUsed : highlightMax - highlightUsed;
        if (form.length - minimum - saved > spare) continue;
        for (const other of absorb) {
          takeOut(other);
          merged.set(other.i, which === "title" ? "title" : "hl");
          left.push(`${other.label}: merged into “${form}”`);
        }
        if (which === "title") titleUsed += form.length - minimum;
        else highlightUsed += form.length - minimum;
        chosen = form;
        break;
      }
      piece.s = chosen;
    }
  };
  grow("title");
  grow("highlights");
  title.sort((a, b) => a.i - b.i).forEach((piece) => { where[piece.i] = "title"; });
  highlights.sort((a, b) => (b.fit ? 1 : 0) - (a.fit ? 1 : 0) || a.i - b.i).forEach((piece) => { where[piece.i] = "hl"; });
  merged.forEach((field, index) => { where[index] = field; });
  const placed = { title: [] as string[], hl: [] as string[], skip: [] as string[] };
  items.forEach((item, index) => {
    const text = String(item.text || "");
    placed[where[index]].push(item.key.startsWith("kw:") ? `“${text.length > 28 ? `${text.slice(0, 27)}…` : text}”` : itemLabel(item).replace(/ — .*$/, ""));
  });
  const builtTitle = title.map((piece) => piece.s).join(" ");
  const builtHighlights = limits.hlOn ? highlights.map((piece) => piece.s).join(HIGHLIGHT_SEPARATOR) : null;
  const notes = [
    placed.title.length ? `In title: ${placed.title.join(", ")}` : "",
    placed.hl.length ? `In highlights: ${placed.hl.join(", ")}` : "",
    placed.skip.length ? `Not used: ${placed.skip.join(", ")}` : "",
    ...left,
  ].filter(Boolean).join(" · ");
  const result: RefBuilt = { title: builtTitle, hl: builtHighlights, missMand, left, noFit: false, out: "", notes, placement: placementOf() };
  result.out = outputText({ ...result, lim: limits });
  return result;
}

export const ATTRIBUTE_ALIASES: Record<string, string[]> = {
  "v:Wheel Diameter (in)": ["wheel diameter (in)", "wheel diameter", "wheel size", "rim size", "rim diameter", "size", "diameter"],
  "v:Mounting / Installation Type": ["style", "mounting", "mounting / installation type", "installation"],
  "v:Color": ["color", "color/finish", "colorfinish"],
  "v:Finish": ["finish"],
  "v:Material": ["material"],
  "v:Quantity (Set Of)": ["pack", "quantity", "quantity (set of)", "set of", "number of pieces"],
  "sys:radial": ["radial", "radial size", "sys:radial"],
  "sys:cat": ["category", "cat", "our category", "part type"],
};

export function columnMatchesAliases(column: string, aliases: string[]): boolean {
  const key = column.trim().toLowerCase();
  const compact = key.replace(/[^a-z0-9]+/g, "");
  return aliases.some((alias) => {
    const name = alias.toLowerCase();
    const aliasCompact = name.replace(/[^a-z0-9]+/g, "");
    if (key === name || compact === aliasCompact) return true;
    // Short aliases such as "size" must not match "Radial size".
    return aliasCompact.length >= 8 && (key.includes(name) || compact.includes(aliasCompact));
  });
}

function lookupAttribute(attributes: Record<string, string>, key: string): string {
  if (attributes[key]) return attributes[key];
  const names = [key, ...(ATTRIBUTE_ALIASES[key] || [])];
  for (const alias of names) {
    for (const [column, columnValue] of Object.entries(attributes)) {
      if (columnMatchesAliases(column, [alias]) && columnValue.trim()) return columnValue;
    }
  }
  return "";
}

function shortenMaterial(value: string): string {
  if (/acrylonitrile butadiene styrene/i.test(value)) return "ABS Plastic";
  return value;
}

export function combineColorFinish(color: string, finish: string): string {
  const shade = firstAlternative(color);
  const coat = firstAlternative(finish);
  if (!shade) return coat;
  if (!coat) return shade;
  const finishKey = coat.toLowerCase();
  if (finishKey.includes("chrome")) return "Chrome";
  if (finishKey.includes("polish")) return "Polished";
  if (finishKey.includes("gloss")) {
    if (/^silver$/i.test(shade)) return shade;
    return /gloss/i.test(shade) ? shade : `Gloss ${shade}`;
  }
  if (finishKey.includes("matte")) return /matte/i.test(shade) ? shade : `Matte ${shade}`;
  if (finishKey.includes("paint")) return shade;
  return shade;
}

export function displayPartNoun(value: string): string {
  return normalizePartType(value);
}

export function listingCategory(category: string, attributes: Record<string, string>): string {
  if (/restyling|grille accessories/i.test(category)) {
    const partType = lookupAttribute(attributes, "Part Type") || lookupAttribute(attributes, "part type");
    if (partType) return displayPartNoun(partType);
  }
  if (!category) {
    const partType = lookupAttribute(attributes, "Part Type");
    if (partType) return displayPartNoun(partType);
  }
  return displayPartNoun(category);
}

export function productIsUniversal(attributes: Record<string, string>): boolean {
  for (const [column, value] of Object.entries(attributes)) {
    if (/fit type|fitment mode|universal/i.test(column) && /^univ/i.test(value.trim())) return true;
  }
  return false;
}

export function readAttribute(attributes: Record<string, string>, key: string): string {
  return attributeValue(attributes, key);
}

function attributeValue(attributes: Record<string, string>, key: string): string {
  let value = lookupAttribute(attributes, key);
  if (key === "v:Color") {
    const color = lookupAttribute(attributes, "v:Color");
    const finish = lookupAttribute(attributes, "v:Finish");
    value = combineColorFinish(color, finish);
  }
  if (!value) return "";
  if (key === "v:Finish") return firstAlternative(value);
  if (key === "v:Material") return shortenMaterial(firstAlternative(value));
  if (key === "v:Wheel Diameter (in)") return bareDiameter(value);
  if (key === "sys:cat") return displayPartNoun(value);
  return value;
}

function styleOf(bodyType: string, vehicleType: string): string {
  const body = `${bodyType} ${vehicleType}`.toLowerCase();
  if (body.includes("sport utility") || /\bsuv\b/.test(body)) return "SUV";
  if (body.includes("van")) return "Van";
  if (body.includes("car")) return "Car";
  return "Truck";
}

export function inputToReference(input: GenerateInput): { row: RefRow; recipe: RefRecipe; ctx: RefContext; fit: RefFit | null } {
  const groups = new Map<string, RefVehicle>();
  for (const row of input.fitment) {
    const key = `${row.make}\u0001${row.model}\u0001${row.trim}`;
    const group = groups.get(key) || { make: row.make, model: row.model, sub: row.trim, from: row.year, to: row.year, segs: [] as string[] };
    if (row.year > 0) group.segs!.push(String(row.year));
    group.from = Math.min(group.from || row.year, row.year || group.from);
    group.to = Math.max(group.to || row.year, row.year || group.to);
    groups.set(key, group);
  }
  const aces = acesFor(input.vehicles);
  const fit = input.fitment.length ? { d: { veh: [...groups.values()], aces, label: input.product.category } } : null;
  const data: Record<string, string> = { ...enrichAttributes(input.product) };
  const category = listingCategory(input.product.category, input.product.attributes);
  if (category) data["sys:cat"] = category;
  for (const item of input.preset.items) {
    const value = attributeValue(data, item.source);
    if (value && !data[item.source]) data[item.source] = value;
  }
  const radial = attributeValue(data, "sys:radial");
  const diameter = attributeValue(data, "v:Wheel Diameter (in)");
  if (/^\d+$/.test(radial)) data["sys:radial"] = `R${radial}`;
  else if (radial) data["sys:radial"] = radial;
  else if (/^\d+(?:\.\d+)?$/.test(diameter)) data["sys:radial"] = `R${diameter}`;
  const limits = input.marketplace === "custom"
    ? { title: input.customLimits?.title || 0, hl: input.customLimits?.highlights || 0, hlOn: input.customLimits?.highlightsOn !== false && (input.customLimits?.highlightsOn || (input.customLimits?.highlights || 0) > 0) }
    : input.marketplace === "amazon"
      ? { title: 75, hl: 125, hlOn: true }
      : input.marketplace === "ebay"
        ? { title: 80, hl: 0, hlOn: false }
        : { title: 150, hl: 0, hlOn: false };
  const presetItems = input.fitmentMode === "universal" && !input.preset.items.some((item) => item.source === "gen:univ")
    ? [...input.preset.items, { id: "universal", label: "Universal fit", kind: "TH" as const, source: "gen:univ", format: "{v}" }]
    : input.preset.items;
  const items: RefItem[] = presetItems.map((item) => {
    const key = item.source === "brand" ? "gen:brand" : item.source === "fitment" ? "gen:fit" : item.source;
    if (key.startsWith("attr:")) {
      const value = attributeValue(input.product.attributes, key.slice(5));
      if (value) data[key] = value;
    }
    return {
      id: item.id,
      key,
      fmt: item.format,
      hlFmt: item.hlFormat,
      unit: item.unit,
      text: item.text,
      where: item.highlightsFirst ? "hl" : undefined,
      words: item.fitWords,
      opt: item.kind === "O",
      tonly: item.kind === "T",
    };
  });
  return {
    row: { vpn: input.product.vpn, d: data },
    recipe: { items, univ: input.preset.universalPhrase || "Universal Fit" },
    ctx: {
      market: input.marketplace === "custom" ? "Custom" : input.marketplace === "ebay" ? "eBay" : input.marketplace === "walmart" ? "Walmart" : "Amazon",
      brand: input.product.brand,
      fit: input.fitmentMode === "universal" ? "Universal" : "Specific",
      lim: limits,
    },
    fit,
  };
}

export function buildInput(input: GenerateInput): RefBuilt {
  const parts = inputToReference(input);
  return referenceBuild(parts.row, parts.recipe, parts.ctx, parts.fit);
}

export const REFERENCE_HIGHLIGHTS = "Custom Wheel Covers/ Tire Cap for R17 Truck Styled/ Alloy Wheels/Rims Only -ABS Plastic Impostor Wheels Skins";

export function referencePresetItems(): PresetItem[] {
  return [
    { id: "brand", label: "Brand", kind: "TH", source: "gen:brand", format: "{v}" },
    { id: "size", label: "Size", kind: "TH", source: "v:Wheel Diameter (in)", format: '{v}"|{v} inch', hlFormat: "", unit: "inch" },
    { id: "style", label: "Installation", kind: "TH", source: "v:Mounting / Installation Type", format: "{first}", hlFormat: "" },
    { id: "color", label: "Color", kind: "TH", source: "v:Color", format: "", hlFormat: "" },
    { id: "noun", label: "Keyword", kind: "TH", source: "kw:ref-noun", text: "Rim Covers" },
    { id: "fitment", label: "Fitment", kind: "TH", source: "gen:fit", fitWords: ["for", "Compatible with"] },
    { id: "pack", label: "Pack", kind: "TH", source: "v:Quantity (Set Of)", format: "{n} Pc|{n}-Pack", hlFormat: "" },
    {
      id: "highlights",
      label: "Highlights phrase",
      kind: "TH",
      source: "kw:ref-hl",
      highlightsFirst: true,
      text: "Custom Wheel Covers/ Tire Cap for {Radial size} {Vehicle type} Styled/ Alloy Wheels/Rims Only -ABS Plastic Impostor Wheels Skins"
        + "|Custom Wheel Covers/ Tire Cap for {Radial size} Styled/ Alloy Wheels/Rims Only -ABS Plastic Impostor Wheels Skins"
        + "|Custom Wheel Covers/ Tire Cap for {Radial size} {Vehicle type} Styled Alloy Wheels -ABS Impostor Wheel Skins"
        + "|Wheel Covers for {Radial size} {Vehicle type} Styled Alloy Wheels -ABS Impostor Skins|Wheel Covers for {Radial size} Alloy Wheels",
    },
  ];
}
