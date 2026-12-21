import type { ExistingTitle } from "./types";

/** Jaccard similarity at or above this value is a near-duplicate. */
export const DUPLICATE_TOKEN_THRESHOLD = 0.8;

export const PROTECTED_BRANDS = ["OxGord", "Fuel Rider", "MotorUp America", "Cabrillo"] as const;

export function canonicalBrand(value: string): string {
  const compact = value.toLowerCase().replace(/[^a-z]/g, "");
  if (compact === "ox" || compact.includes("oxgord")) return "OxGord";
  if (compact.includes("fuel")) return "Fuel Rider";
  if (compact.includes("motor")) return "MotorUp America";
  if (compact === "cab" || compact.includes("cabrillo")) return "Cabrillo";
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
  "cabrillo",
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

type Prepared = { brand: string; tokens: Set<string> };

function preparedTitle(title: string): Prepared["tokens"] | null {
  const normalized = normalizeTitle(title);
  if (!normalized) return null;
  return new Set(normalized.split(" ").filter(Boolean));
}

function jaccard(left: Set<string>, right: Set<string>): number {
  let shared = 0;
  const [small, large] = left.size <= right.size ? [left, right] : [right, left];
  for (const token of small) if (large.has(token)) shared += 1;
  const union = left.size + right.size - shared;
  return union === 0 ? 0 : shared / union;
}

function setsCollide(left: Set<string>, right: Set<string>): boolean {
  if (left.size === 0 || right.size === 0) return false;
  const ratio = left.size < right.size ? left.size / right.size : right.size / left.size;
  if (ratio < DUPLICATE_TOKEN_THRESHOLD) return false;
  return jaccard(left, right) >= DUPLICATE_TOKEN_THRESHOLD;
}

type Indexed = Prepared & { tokensByRarity: string[] };

function prefixLength(size: number): number {
  return size - Math.ceil(DUPLICATE_TOKEN_THRESHOLD * size) + 1;
}

/** Index of titles that can be probed for a cross-brand collision without comparing every pair. */
export type CollisionIndex = {
  find(title: string, brand: string): { brand: string; sku: string } | null;
  add(row: ExistingTitle): void;
};

export function createCollisionIndex(rows: ExistingTitle[]): CollisionIndex {
  const entries: (Indexed & { row: ExistingTitle })[] = [];
  const frequency = new Map<string, number>();
  const postings = new Map<string, number[]>();

  const reindex = (position: number) => {
    const entry = entries[position];
    entry.tokensByRarity = [...entry.tokens].sort((a, b) => (frequency.get(a)! - frequency.get(b)!) || a.localeCompare(b));
  };

  const add = (row: ExistingTitle) => {
    const tokens = preparedTitle(row.title);
    if (!tokens) return;
    for (const token of tokens) frequency.set(token, (frequency.get(token) || 0) + 1);
    entries.push({ brand: canonicalBrand(row.brand), tokens, tokensByRarity: [], row });
    // Frequencies changed, so prefixes are rebuilt once per add only for the new row's tokens.
    // Full rebuild of rarity order is required when frequencies change. For a bulk load, build once.
  };

  for (const row of rows) add(row);
  for (let i = 0; i < entries.length; i++) reindex(i);
  const publish = () => {
    postings.clear();
    entries.forEach((entry, index) => {
      for (const token of entry.tokensByRarity.slice(0, prefixLength(entry.tokens.size))) {
        const list = postings.get(token) || [];
        list.push(index);
        postings.set(token, list);
      }
    });
  };
  publish();

  const find = (title: string, brand: string) => {
    const tokens = preparedTitle(title);
    if (!tokens) return null;
    const ordered = [...tokens].sort((a, b) => ((frequency.get(a) || 0) - (frequency.get(b) || 0)) || a.localeCompare(b));
    const mine = canonicalBrand(brand);
    let best = Infinity;
    let match: ExistingTitle | null = null;
    const seen = new Set<number>();
    for (const token of ordered.slice(0, prefixLength(tokens.size))) {
      for (const index of postings.get(token) || []) {
        if (seen.has(index) || index >= best) continue;
        seen.add(index);
        const other = entries[index];
        if (other.brand === mine) continue;
        if (!setsCollide(tokens, other.tokens)) continue;
        best = index;
        match = other.row;
      }
    }
    return match ? { brand: match.brand, sku: match.sku } : null;
  };

  return {
    find,
    add(row: ExistingTitle) {
      add(row);
      for (let i = 0; i < entries.length; i++) reindex(i);
      publish();
    },
  };
}

/** Pairs whose brands differ. Same-brand titles are allowed to match. Order matches a left-to-right scan. */
export function crossBrandDuplicatePairs<T extends { brand: string; title: string }>(titles: T[]): { left: T; right: T }[] {
  const frequency = new Map<string, number>();
  const rows = titles.map((row, index) => {
    const tokens = preparedTitle(row.title);
    if (!tokens) return null;
    for (const token of tokens) frequency.set(token, (frequency.get(token) || 0) + 1);
    return { index, brand: canonicalBrand(row.brand), tokens };
  });
  const ordered = rows.map((row) => row && ({
    ...row,
    tokensByRarity: [...row.tokens].sort((a, b) => (frequency.get(a)! - frequency.get(b)!) || a.localeCompare(b)),
  }));
  const postings = new Map<string, number[]>();
  ordered.forEach((row, index) => {
    if (!row) return;
    for (const token of row.tokensByRarity.slice(0, prefixLength(row.tokens.size))) {
      const list = postings.get(token) || [];
      list.push(index);
      postings.set(token, list);
    }
  });
  const hits: [number, number][] = [];
  for (let i = 0; i < ordered.length; i++) {
    const row = ordered[i];
    if (!row) continue;
    const seen = new Set<number>();
    for (const token of row.tokensByRarity.slice(0, prefixLength(row.tokens.size))) {
      for (const j of postings.get(token) || []) {
        if (j <= i || seen.has(j)) continue;
        seen.add(j);
        const other = ordered[j];
        if (!other || other.brand === row.brand) continue;
        if (setsCollide(row.tokens, other.tokens)) hits.push([i, j]);
      }
    }
  }
  hits.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return hits.map(([left, right]) => ({ left: titles[left], right: titles[right] }));
}

export function findCollision(
  title: string,
  brand: string,
  existing: ExistingTitle[],
  batch: ExistingTitle[],
  existingIndex?: CollisionIndex,
): { brand: string; sku: string } | null {
  const query = preparedTitle(title);
  if (!query) return null;
  for (const other of batch) {
    const tokens = preparedTitle(other.title);
    if (tokens && setsCollide(query, tokens)) return { brand: other.brand, sku: other.sku };
  }
  if (existingIndex) return existingIndex.find(title, brand);
  const mine = canonicalBrand(brand);
  for (const other of existing) {
    if (canonicalBrand(other.brand) === mine) continue;
    const tokens = preparedTitle(other.title);
    if (tokens && setsCollide(query, tokens)) return { brand: other.brand, sku: other.sku };
  }
  return null;
}
