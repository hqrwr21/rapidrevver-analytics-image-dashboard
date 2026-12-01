import type {
  FitmentRow,
  GenerateInput,
  GenerateResult,
  ItemKind,
  MarketplaceId,
  PresetItem,
  TitleLimits,
  TitlePreset,
  VehicleRow,
} from "./types";
import { findCollision } from "./duplicates.ts";

/** Amazon title 75 and highlights 125, joined by ", ". eBay 80 and Walmart 150 have no highlights. */
export const GEN_LIMITS: Record<Exclude<MarketplaceId, "custom">, TitleLimits> = {
  amazon: { title: 75, highlights: 125 },
  ebay: { title: 80, highlights: 0 },
  walmart: { title: 150, highlights: 0 },
};

export const GEN_FIT_WORDS = ["for", "Compatible with", "Designed for", "Fits", "For"] as const;

export const GEN_HL_DEFAULTS = "{v}|{n} {v}|{first}";

export const GEN_PHRASES = ["Snap-On", "Direct Fit", "OEM Style", "Heavy Duty"];

/** Reference item order for Wheel Skins and Hubcaps. */
export const GEN_REF_FORMATS: Record<string, PresetItem[]> = {
  "Wheel Skins": [
    { id: "brand", label: "Brand", kind: "T", source: "brand", format: "{v}" },
    { id: "size", label: "Size", kind: "T", source: "attr:Size", format: "{v}" },
    { id: "style", label: "Style", kind: "TH", source: "attr:Style", format: "{v}" },
    { id: "color", label: "Color", kind: "TH", source: "attr:Color", format: "{v}" },
    { id: "product", label: "Product", kind: "T", source: "attr:Product", format: "{v}" },
    { id: "fitment", label: "Fitment", kind: "TH", source: "fitment", format: "{v}" },
    { id: "pack", label: "Pack", kind: "O", source: "attr:Pack", format: "{v}" },
  ],
  Hubcaps: [
    { id: "brand", label: "Brand", kind: "T", source: "brand", format: "{v}" },
    { id: "size", label: "Size", kind: "T", source: "attr:Size", format: "{v}" },
    { id: "color", label: "Color", kind: "TH", source: "attr:Color", format: "{v}" },
    { id: "product", label: "Product", kind: "T", source: "attr:Product", format: "{v}" },
    { id: "fitment", label: "Fitment", kind: "TH", source: "fitment", format: "{v}" },
    { id: "pack", label: "Pack", kind: "O", source: "attr:Pack", format: "{v}" },
  ],
};

export function defaultPreset(category: string): TitlePreset {
  const known = GEN_REF_FORMATS[category];
  return {
    category,
    items: known
      ? known.map((item) => ({ ...item }))
      : [
          { id: "brand", label: "Brand", kind: "T", source: "brand", format: "{v}" },
          { id: "product", label: "Product", kind: "T", source: "attr:Product", format: "{v}" },
          { id: "fitment", label: "Fitment", kind: "TH", source: "fitment", format: "{v}" },
        ],
    phrases: [...GEN_PHRASES],
    leadIn: GEN_FIT_WORDS[0],
  };
}

export function limitsFor(marketplace: MarketplaceId, custom?: TitleLimits): TitleLimits {
  if (marketplace === "custom") return custom || { title: 150, highlights: 0 };
  return GEN_LIMITS[marketplace];
}

/** Full range, or end-year shortened to two digits: 2002-2020 -> 2002-20, never 02-20. */
export function genYrText(years: number[], mode: "full" | "short"): string {
  const sorted = [...new Set(years.filter((year) => Number.isFinite(year) && year > 0))].sort((a, b) => a - b);
  if (sorted.length === 0) return "";
  const start = sorted[0];
  const end = sorted[sorted.length - 1];
  if (start === end) return String(start);
  if (mode === "full") return `${start}-${end}`;
  return `${start}-${String(end).slice(-2)}`;
}

export function chevy(make: string): string {
  return make.trim().toLowerCase() === "chevrolet" ? "Chevy" : make.trim();
}

export function vehicleKind(bodyType: string, vehicleType: string): "SUV" | "Van" | "Car" | "Truck" {
  const body = `${bodyType} ${vehicleType}`.toLowerCase();
  if (body.includes("sport utility") || body.includes("suv")) return "SUV";
  if (body.includes("van")) return "Van";
  if (body.includes("car")) return "Car";
  return "Truck";
}

export function pluralKind(kind: string): string {
  if (kind === "SUV") return "SUVs";
  if (kind.endsWith("s")) return kind;
  return `${kind}s`;
}

function wordKey(token: string): string {
  return token.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/** True when this word is already in the title or highlights. */
export function isSaid(said: Set<string>, token: string): boolean {
  const key = wordKey(token);
  if (!key) return false;
  return said.has(key);
}

function remember(said: Set<string>, text: string) {
  for (const token of text.split(/\s+/)) {
    const key = wordKey(token);
    if (key) said.add(key);
  }
}

function deduped(text: string, said: Set<string>): string {
  const kept = text.split(/\s+/).filter(Boolean).filter((token) => !isSaid(said, token));
  return kept.join(" ");
}

export function applyFormat(format: string, label: string, value: string): string[] {
  const pattern = format || GEN_HL_DEFAULTS;
  const first = value.split(/[\s|/]+/).filter(Boolean)[0] || value;
  return pattern.split("|").map((alt) =>
    alt.replaceAll("{v}", value).replaceAll("{n}", label).replaceAll("{first}", first).replace(/\s+/g, " ").trim(),
  ).filter(Boolean);
}

type Group = { make: string; model: string; trim: string; years: number[] };

function groupsFor(rows: FitmentRow[]): Group[] {
  const map = new Map<string, Group>();
  for (const row of rows) {
    const make = chevy(row.make);
    const model = row.model.trim();
    const trim = row.trim.trim();
    const key = `${make}\0${model}\0${trim}`;
    const group = map.get(key) || { make, model, trim, years: [] };
    if (row.year) group.years.push(row.year);
    map.set(key, group);
  }
  return [...map.values()];
}

function typesFor(fits: FitmentRow[], vehicles: VehicleRow[]): string[] {
  const kinds = new Set<string>();
  for (const fit of fits) {
    const matches = vehicles.filter((vehicle) => {
      const makeOk = chevy(vehicle.make).toLowerCase() === chevy(fit.make).toLowerCase();
      const modelOk = vehicle.model.trim().toLowerCase() === fit.model.trim().toLowerCase();
      const yearOk = !fit.year || vehicle.year === fit.year;
      const trimOk = !fit.trim || vehicle.submodel.trim().toLowerCase() === fit.trim.trim().toLowerCase();
      return makeOk && modelOk && yearOk && trimOk;
    });
    const pool = matches.length ? matches : vehicles.filter((vehicle) =>
      chevy(vehicle.make).toLowerCase() === chevy(fit.make).toLowerCase()
      && vehicle.model.trim().toLowerCase() === fit.model.trim().toLowerCase(),
    );
    for (const vehicle of pool) kinds.add(vehicleKind(vehicle.bodyType, vehicle.vehicleType));
  }
  return [...kinds];
}

/** Most specific fitment first, down to level-5 "Select <Make> <Types>" or "Vehicles". */
export function genFitLevels(fits: FitmentRow[], vehicles: VehicleRow[], universal: boolean): string[] {
  if (universal) {
    const makes = [...new Set(fits.map((fit) => chevy(fit.make)).filter(Boolean))];
    const types = typesFor(fits, vehicles);
    if (makes.length === 1 && types.length === 1) return [`Select ${makes[0]} ${pluralKind(types[0])}`, "Vehicles"];
    if (makes.length === 1) return [`Select ${makes[0]} Vehicles`, "Vehicles"];
    return ["Vehicles"];
  }
  if (fits.length === 0) return [];
  const group = groupsFor(fits)[0];
  const types = typesFor(fits.filter((fit) => chevy(fit.make) === group.make && fit.model.trim() === group.model), vehicles);
  const full = genYrText(group.years, "full");
  const short = genYrText(group.years, "short");
  const levels: string[] = [];
  const push = (value: string) => {
    const text = value.replace(/\s+/g, " ").trim();
    if (text && !levels.includes(text)) levels.push(text);
  };
  if (group.trim && full) push(`${full} ${group.make} ${group.model} ${group.trim}`);
  if (group.trim && short && short !== full) push(`${short} ${group.make} ${group.model} ${group.trim}`);
  if (full) push(`${full} ${group.make} ${group.model}`);
  if (short && short !== full) push(`${short} ${group.make} ${group.model}`);
  if (!full && group.trim) push(`${group.make} ${group.model} ${group.trim}`);
  push(`${group.make} ${group.model}`);
  if (types.length === 1) push(`Select ${group.make} ${pluralKind(types[0])}`);
  else if (types.length > 1) push(`Select ${group.make} Vehicles`);
  push("Vehicles");
  return levels;
}

type Piece = { item: PresetItem; alternatives: string[] };

function pieceText(item: PresetItem, productBrand: string, attributes: Record<string, string>, fitment: string, phrase: string): string[] {
  if (item.source === "brand") return applyFormat(item.format || "{v}", item.label, productBrand);
  if (item.source === "fitment") return fitment ? [`${GEN_FIT_WORDS.includes(phrase as typeof GEN_FIT_WORDS[number]) ? phrase : "for"} ${fitment}`.replace(/\s+/g, " ").trim()] : [];
  if (item.source === "phrase") return phrase ? [phrase] : [];
  if (item.source.startsWith("attr:")) {
    const key = item.source.slice(5);
    const value = attributes[key] || "";
    if (!value) return [];
    return applyFormat(item.format || "{v}", item.label, value);
  }
  return [];
}

type Built = { title: string; highlights: string; mandatoryMissing: boolean };

function joinCount(parts: string[], sep: string): number {
  return parts.join(sep).length;
}

function genFill(pieces: Piece[], limits: TitleLimits, said: Set<string>): Built {
  const title: string[] = [];
  const highlights: string[] = [];
  let mandatoryMissing = false;
  const allowHighlights = limits.highlights > 0;

  const commit = (bucket: string[], sep: string, text: string, max: number): boolean => {
    const fresh = deduped(text, said);
    if (!fresh) return true;
    const next = [...bucket, fresh];
    if (joinCount(next, sep) > max) return false;
    bucket.push(fresh);
    remember(said, fresh);
    return true;
  };

  for (const piece of pieces) {
    const text = piece.alternatives[0];
    if (!text) {
      if (piece.item.kind === "T") mandatoryMissing = true;
      continue;
    }
    const kind: ItemKind = piece.item.kind;
    if (piece.item.highlightsFirst && allowHighlights) {
      if (!commit(highlights, ", ", text, limits.highlights) && kind === "T") mandatoryMissing = true;
      continue;
    }
    if (kind === "T") {
      if (!commit(title, " ", text, limits.title)) mandatoryMissing = true;
      continue;
    }
    if (kind === "TH") {
      if (!commit(title, " ", text, limits.title)) {
        if (allowHighlights) commit(highlights, ", ", text, limits.highlights);
      }
      continue;
    }
    commit(title, " ", text, limits.title);
  }

  return { title: title.join(" "), highlights: highlights.join(", "), mandatoryMissing };
}

export type VariantOptions = {
  leadIn: string;
  fitLevel: number;
  dropOptional: boolean;
  phrase: string;
  reverseOptional: boolean;
};

function piecesFor(input: GenerateInput, fitment: string, options: VariantOptions): Piece[] {
  let items = input.preset.items.filter((item) => {
    if (item.source.startsWith("attr:")) return input.checkedAttributes.includes(item.source.slice(5));
    return true;
  });
  if (options.reverseOptional) {
    const optional = items.filter((item) => item.kind === "O");
    const rest = items.filter((item) => item.kind !== "O");
    items = [...optional, ...rest];
  }
  return items.filter((item) => !(options.dropOptional && item.kind === "O")).map((item) => {
    if (item.id === "style" && options.phrase) return { item, alternatives: [options.phrase] };
    const alternatives = pieceText(item, input.product.brand, input.product.attributes, fitment, options.leadIn);
    return { item, alternatives: alternatives.length ? alternatives : [""] };
  });
}

export function genVariants(input: GenerateInput): VariantOptions[] {
  const levels = Math.max(1, genFitLevels(input.fitment, input.vehicles, input.fitmentMode === "universal").length);
  const phrases = ["", ...input.preset.phrases];
  const variants: VariantOptions[] = [];
  const push = (options: VariantOptions) => {
    variants.push(options);
  };
  push({ leadIn: input.preset.leadIn || "for", fitLevel: 0, dropOptional: false, phrase: "", reverseOptional: false });
  for (const leadIn of GEN_FIT_WORDS) {
    push({ leadIn, fitLevel: 0, dropOptional: false, phrase: "", reverseOptional: false });
  }
  for (let fitLevel = 0; fitLevel < levels; fitLevel++) {
    push({ leadIn: input.preset.leadIn || "for", fitLevel, dropOptional: false, phrase: "", reverseOptional: false });
  }
  push({ leadIn: input.preset.leadIn || "for", fitLevel: 0, dropOptional: true, phrase: "", reverseOptional: false });
  push({ leadIn: input.preset.leadIn || "for", fitLevel: 0, dropOptional: false, phrase: "", reverseOptional: true });
  for (const phrase of phrases) {
    if (!phrase) continue;
    push({ leadIn: input.preset.leadIn || "for", fitLevel: 0, dropOptional: false, phrase, reverseOptional: false });
  }
  return variants;
}

function renderVariant(input: GenerateInput, options: VariantOptions): Built & { fitment: string } {
  const levels = genFitLevels(input.fitment, input.vehicles, input.fitmentMode === "universal");
  const fitment = levels[Math.min(options.fitLevel, Math.max(0, levels.length - 1))] || "";
  const limits = limitsFor(input.marketplace, input.customLimits);
  const built = genFill(piecesFor(input, fitment, options), limits, new Set());
  return { ...built, fitment };
}

export function renderedTitles(input: GenerateInput): string[] {
  return [...new Set(genVariants(input).map((options) => renderVariant(input, options).title).filter(Boolean))];
}

export function generateTitle(input: GenerateInput): GenerateResult {
  if (!input.product || !input.product.vpn) {
    return { status: "No data", title: "", highlights: "", notes: "No data", variants: [] };
  }
  const specific = input.fitmentMode !== "universal";
  if (specific && input.fitment.length === 0) {
    return { status: "Missing fitment", title: "", highlights: "", notes: "Missing fitment", variants: [] };
  }

  const variants = genVariants(input);
  const rendered = variants.map((options) => ({ options, built: renderVariant(input, options) }));
  const usable = rendered.filter((entry) => entry.built.title && !entry.built.mandatoryMissing);
  const pool = usable.length ? usable : rendered;
  const tried: string[] = [];
  let flagged: { brand: string; sku: string } | null = null;

  for (const entry of pool) {
    const title = entry.built.title;
    if (!title || tried.includes(title)) continue;
    tried.push(title);
    const hit = findCollision(title, input.product.brand, input.existingTitles, input.batchTitles);
    if (!hit) {
      const status = entry.built.mandatoryMissing ? "Mandatory missing" : "OK";
      return {
        status,
        title,
        highlights: entry.built.highlights,
        notes: status === "OK" ? "" : "Mandatory missing",
        variants: tried,
      };
    }
    flagged = hit;
  }

  const fallback = pool[0]?.built || rendered[0].built;
  const notes = flagged ? `Duplicate of ${flagged.brand} ${flagged.sku}` : fallback.mandatoryMissing ? "Mandatory missing" : "";
  return {
    status: fallback.mandatoryMissing ? "Mandatory missing" : "OK",
    title: fallback.title,
    highlights: fallback.highlights,
    notes,
    variants: tried,
  };
}

/** Bulk rows in the open category honor the checklist. Other categories use every filled column. */
/** Status and notes often repeat the same flag. Keep one copy. */
export function resultNotes(status: string, notes: string): string {
  return [...new Set([status === "OK" ? "" : status, notes].filter(Boolean))].join("; ");
}

export function checkedForBulk(activeCategory: string, rowCategory: string, checked: string[], available: string[]): string[] {
  if (rowCategory.trim() && activeCategory.trim().toLowerCase() === rowCategory.trim().toLowerCase()) return checked;
  return available;
}

export function attributeColumns(products: { category: string; attributes: Record<string, string> }[], category: string): string[] {
  const keys = new Set<string>();
  for (const product of products) {
    if (category && product.category.toLowerCase() !== category.toLowerCase()) continue;
    for (const [key, value] of Object.entries(product.attributes)) {
      if (value && value.trim()) keys.add(key);
    }
  }
  return [...keys].sort((a, b) => a.localeCompare(b));
}
