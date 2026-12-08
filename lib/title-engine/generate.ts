import type {
  GenerateInput,
  GenerateResult,
  MarketplaceId,
  PresetItem,
  TitleLimits,
  TitlePreset,
} from "./types";
import { findCollision, type CollisionIndex } from "./duplicates.ts";
import { buildInput, referencePresetItems, referenceYearText } from "./reference-build.ts";

/** Amazon title 75 and highlights 125, joined by ", ". eBay 80 and Walmart 150 have no highlights. */
export const GEN_LIMITS: Record<Exclude<MarketplaceId, "custom">, TitleLimits> = {
  amazon: { title: 75, highlights: 125 },
  ebay: { title: 80, highlights: 0 },
  walmart: { title: 150, highlights: 0 },
};

export const GEN_FIT_WORDS = ["for", "Compatible with", "Designed for", "Fits", "For"] as const;

export const GEN_HL_DEFAULTS = "{v}|{n} {v}|{first}";

export const GEN_PHRASES = ["Snap-On", "Direct Fit", "OEM Style", "Heavy Duty"];

/** Wheel Skins and Hubcaps share the original reference format, including the highlights phrase. */
export const GEN_REF_FORMATS: Record<string, PresetItem[]> = {
  "Wheel Skins": referencePresetItems(),
  Hubcaps: referencePresetItems(),
};

const TITLE_EXTRAS: { needs: string[]; item: PresetItem }[] = [
  { needs: ["size", "wheel diameter"], item: { id: "size", label: "Size", kind: "TH", source: "v:Wheel Diameter (in)", format: '{v}"|{v} inch', hlFormat: "Fits {v} Inch Wheels" } },
];

const CATALOG_EXTRAS: { needs: string[]; item: PresetItem }[] = [
  { needs: ["color/finish", "color", "finish"], item: { id: "color", label: "Color", kind: "TH", source: "v:Color", format: "{v}", hlFormat: "{v} Finish", highlightsFirst: true } },
  { needs: ["material"], item: { id: "material", label: "Material", kind: "TH", source: "v:Material", format: "{v}", hlFormat: "Durable {v} Construction", highlightsFirst: true } },
  { needs: ["pack", "quantity"], item: { id: "pack", label: "Quantity (Set Of)", kind: "TH", source: "v:Quantity (Set Of)", format: "{n} Pc|{n}-Pack", hlFormat: "Set of {n}", highlightsFirst: true } },
  { needs: ["mounting", "style"], item: { id: "mount", label: "Mounting / Installation Type", kind: "O", source: "v:Mounting / Installation Type", format: "{first}", hlFormat: "Easy {v} Installation", highlightsFirst: true } },
];

/** A saved preset that is only the old Brand + Category + Fitment fallback cannot fill highlights. */
export function isThinFallback(preset: TitlePreset): boolean {
  const sources = preset.items.map((item) => item.source).sort().join("|");
  return sources === "gen:brand|gen:fit|sys:cat" || sources === "brand|fitment|sys:cat";
}

export function defaultPreset(category: string, columns?: string[]): TitlePreset {
  const known = GEN_REF_FORMATS[category];
  if (known) {
    return { category, items: known.map((item) => ({ ...item })), phrases: [...GEN_PHRASES], leadIn: GEN_FIT_WORDS[0] };
  }
  const available = columns?.map((column) => column.toLowerCase());
  const include = (needs: string[]) => !available || needs.some((need) => available.includes(need));
  const items: PresetItem[] = [
    { id: "brand", label: "Brand name", kind: "T", source: "gen:brand", format: "{v}" },
    { id: "category", label: "Category", kind: "T", source: "sys:cat", format: "{v}" },
  ];
  for (const extra of TITLE_EXTRAS) {
    if (include(extra.needs)) items.push({ ...extra.item });
  }
  items.push({ id: "fitment", label: "Fitment", kind: "TH", source: "gen:fit", fitWords: ["for", "Compatible with"] });
  for (const extra of CATALOG_EXTRAS) {
    if (include(extra.needs)) items.push({ ...extra.item });
  }
  return { category, items, phrases: [...GEN_PHRASES], leadIn: GEN_FIT_WORDS[0] };
}

export function highlightsReason(marketplace: MarketplaceId, highlightsOn: boolean, highlights: string): string {
  if (highlights.trim()) return "";
  if (marketplace === "ebay" || marketplace === "walmart") return "This marketplace has no highlights.";
  if (marketplace === "custom" && !highlightsOn) return "Highlights are turned off.";
  return "Nothing was left for the highlights. The title had room for every item.";
}

export function limitsFor(marketplace: MarketplaceId, custom?: TitleLimits): TitleLimits {
  if (marketplace === "custom") return custom || { title: 150, highlights: 0 };
  return GEN_LIMITS[marketplace];
}

/** Gaps stay gaps. A same-century span shortens only the end year: 2002-2020 -> 2002-20, never 02-20. */
export function genYrText(years: number[], mode: "full" | "short"): string {
  return referenceYearText(new Set(years.filter((year) => Number.isFinite(year) && year > 0)), mode === "short");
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

function isFitSource(source: string): boolean {
  return source === "gen:fit" || source === "fitment";
}

function withFitWords(input: GenerateInput, words: string[]): GenerateInput {
  return {
    ...input,
    preset: {
      ...input.preset,
      items: input.preset.items.map((item) => isFitSource(item.source) ? { ...item, fitWords: words } : item),
    },
  };
}

function candidates(input: GenerateInput): GenerateInput[] {
  const fit = input.preset.items.find((item) => isFitSource(item.source));
  const words = fit?.fitWords?.length ? fit.fitWords : ["for", "Compatible with"];
  const list = [input];
  for (let index = 1; index < words.length; index += 1) list.push(withFitWords(input, [...words.slice(index), ...words.slice(0, index)]));
  const withoutPack = {
    ...input,
    preset: { ...input.preset, items: input.preset.items.filter((item) => item.source !== "v:Quantity (Set Of)" && item.id !== "pack") },
  };
  list.push(withoutPack);
  return list;
}

export function renderedTitles(input: GenerateInput): string[] {
  return [...new Set(candidates(input).map((variant) => buildInput(variant).title).filter(Boolean))];
}

export function generateTitle(input: GenerateInput, existingIndex?: CollisionIndex): GenerateResult {
  if (!input.product || !input.product.vpn) {
    return { status: "No data", title: "", highlights: "", notes: "No data", output: "No data", variants: [], placement: [] };
  }
  const tried: string[] = [];
  let flagged: { brand: string; sku: string } | null = null;
  let last = buildInput(input);
  for (const variant of candidates(input)) {
    const built = buildInput(variant);
    last = built;
    if (!built.title) {
      const status = built.noFit ? "Missing fitment" : built.missMand.length ? "Mandatory missing" : "No data";
      const notes = built.notes || resultNotes(status, built.left.join("; "));
      return { status, title: "", highlights: built.hl || "", notes, output: built.out || status, variants: tried, placement: built.placement };
    }
    if (tried.includes(built.title)) continue;
    tried.push(built.title);
    const hit = findCollision(built.title, input.product.brand, input.existingTitles, input.batchTitles, existingIndex);
    if (!hit) {
      const status = built.missMand.length ? "Mandatory missing" : built.noFit ? "Missing fitment" : "OK";
      const notes = resultNotes(status, built.left.join("; "));
      return { status, title: built.title, highlights: built.hl || "", notes, output: built.out, variants: tried, placement: built.placement };
    }
    flagged = hit;
  }
  const notes = flagged ? `Duplicate of ${flagged.brand} ${flagged.sku}` : last.missMand.length ? "Mandatory missing" : "";
  return {
    status: last.noFit ? "Missing fitment" : last.missMand.length ? "Mandatory missing" : "OK",
    title: last.title,
    highlights: last.hl || "",
    notes,
    output: last.out || (last.noFit ? "Missing fitment" : "No data"),
    variants: tried,
    placement: last.placement,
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
