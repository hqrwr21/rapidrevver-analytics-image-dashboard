import type { ExistingTitle } from "./types";

/** Jaccard similarity at or above this value is a near-duplicate. */
export const DUPLICATE_TOKEN_THRESHOLD = 0.8;

export const PROTECTED_BRANDS = ["OxGord", "Fuel Rider", "MotorUp America"] as const;

export function canonicalBrand(value: string): string {
  const compact = value.toLowerCase().replace(/[^a-z]/g, "");
  if (compact === "ox" || compact.includes("oxgord")) return "OxGord";
  if (compact.includes("fuel")) return "Fuel Rider";
  if (compact.includes("motor")) return "MotorUp America";
  return value.trim();
}

const BRAND_FORMS = [
  "motorup america",
  "motor up america",
  "motorup",
  "motor up",
  "fuel rider",
  "fuelrider",
  "oxgord",
];

const STOPWORDS = new Set(["by", "for", "with", "the", "a", "an", "and", "of", "to", "on"]);

/** Case, punctuation, whitespace, and brand names removed. */
export function normalizeTitle(title: string): string {
  let text = title.toLowerCase();
  for (const brand of BRAND_FORMS) {
    text = text.replaceAll(brand, " ");
  }
  return text
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter((token) => token && !STOPWORDS.has(token))
    .join(" ");
}

export function tokenSet(title: string): Set<string> {
  return new Set(normalizeTitle(title).split(" ").filter(Boolean));
}

export function sameWordSet(a: string, b: string): boolean {
  const left = tokenSet(a);
  const right = tokenSet(b);
  if (left.size === 0 || left.size !== right.size) return false;
  for (const token of left) if (!right.has(token)) return false;
  return true;
}

export function tokenSimilarity(a: string, b: string): number {
  const left = tokenSet(a);
  const right = tokenSet(b);
  if (left.size === 0 && right.size === 0) return 1;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  const union = left.size + right.size - shared;
  return union === 0 ? 0 : shared / union;
}

export function titlesCollide(a: string, b: string): boolean {
  const left = normalizeTitle(a);
  const right = normalizeTitle(b);
  if (!left || !right) return false;
  if (left === right) return true;
  if (sameWordSet(a, b)) return true;
  return tokenSimilarity(a, b) >= DUPLICATE_TOKEN_THRESHOLD;
}

/** Pairs whose brands differ. Same-brand titles are allowed to match. */
export function crossBrandDuplicatePairs<T extends { brand: string; title: string }>(titles: T[]): { left: T; right: T }[] {
  const found: { left: T; right: T }[] = [];
  for (let i = 0; i < titles.length; i++) {
    for (let j = i + 1; j < titles.length; j++) {
      if (canonicalBrand(titles[i].brand) === canonicalBrand(titles[j].brand)) continue;
      if (titlesCollide(titles[i].title, titles[j].title)) found.push({ left: titles[i], right: titles[j] });
    }
  }
  return found;
}

export function findCollision(
  title: string,
  brand: string,
  existing: ExistingTitle[],
  batch: ExistingTitle[],
): { brand: string; sku: string } | null {
  for (const other of batch) {
    if (titlesCollide(title, other.title)) return { brand: other.brand, sku: other.sku };
  }
  const mine = canonicalBrand(brand);
  for (const other of existing) {
    if (canonicalBrand(other.brand) === mine) continue;
    if (titlesCollide(title, other.title)) return { brand: other.brand, sku: other.sku };
  }
  return null;
}
