/** Shared part-number matching for products, fitment, titles, and bulk requests. */

export type PartIdentity = {
  vpn: string;
  altVpns?: string[];
};

const PREFIX = /^(iwc|cci)/i;

export function normalizePart(value: string): string {
  return value.trim().toLowerCase();
}

/** Strip a leading IWC/CCI vendor prefix when a suffix remains. */
export function stripVendorPrefix(value: string): string {
  const trimmed = value.trim();
  if (PREFIX.test(trimmed) && trimmed.length > 3) return trimmed.slice(3);
  return trimmed;
}

export function partIds(product: PartIdentity): string[] {
  const ids = [product.vpn, ...(product.altVpns || [])].map((value) => value.trim()).filter(Boolean);
  return [...new Set(ids)];
}

function sameProduct(left: PartIdentity, right: PartIdentity): boolean {
  return normalizePart(left.vpn) === normalizePart(right.vpn);
}

function exactHit(product: PartIdentity, query: string): boolean {
  const needle = normalizePart(query);
  return partIds(product).some((id) => normalizePart(id) === needle);
}

/**
 * Prefer an exact match on VPN or an alternate part number.
 * Fall back to a unique IWC/CCI-stripped match. Ambiguous stripped hits are ignored.
 */
type ProductLookup<T extends PartIdentity> = {
  exact: Map<string, T>;
  stripped: Map<string, T[]>;
};

const lookupCache = new WeakMap<PartIdentity[], ProductLookup<PartIdentity>>();

function productLookup<T extends PartIdentity>(products: T[]): ProductLookup<T> {
  const cached = lookupCache.get(products);
  if (cached) return cached as ProductLookup<T>;
  const exact = new Map<string, T>();
  const stripped = new Map<string, T[]>();
  for (const product of products) {
    for (const id of partIds(product)) {
      const key = normalizePart(id);
      if (!exact.has(key)) exact.set(key, product);
      const bare = normalizePart(stripVendorPrefix(id));
      const list = stripped.get(bare) || [];
      if (!list.includes(product)) list.push(product);
      stripped.set(bare, list);
    }
  }
  const built = { exact, stripped };
  lookupCache.set(products, built);
  return built;
}

export function findProductByPart<T extends PartIdentity>(products: T[], query: string): T | undefined {
  const needle = query.trim();
  if (!needle) return undefined;
  const lookup = productLookup(products);
  const exact = lookup.exact.get(normalizePart(needle));
  if (exact) return exact;
  const stripped = lookup.stripped.get(normalizePart(stripVendorPrefix(needle))) || [];
  return stripped.length === 1 ? stripped[0] : undefined;
}

export function productOwnsPart(product: PartIdentity, query: string, products: PartIdentity[]): boolean {
  const owner = findProductByPart(products, query);
  if (owner) return sameProduct(owner, product);
  return exactHit(product, query);
}

export type FitmentIndex<T extends { part: string }> = {
  forProduct(product: PartIdentity): T[];
  unmatched(products: PartIdentity[]): T[];
};

export function createFitmentIndex<T extends { part: string }>(fitment: T[], products: PartIdentity[]): FitmentIndex<T> {
  const byProduct = new Map<string, T[]>();
  const unmatched: T[] = [];
  for (const row of fitment) {
    const owner = findProductByPart(products, row.part);
    if (!owner) {
      unmatched.push(row);
      continue;
    }
    const key = normalizePart(owner.vpn);
    const list = byProduct.get(key);
    if (list) list.push(row);
    else byProduct.set(key, [row]);
  }
  return {
    forProduct(product) {
      return byProduct.get(normalizePart(product.vpn)) || [];
    },
    unmatched() {
      return unmatched;
    },
  };
}

export function fitmentForProduct<T extends { part: string }>(fitment: T[], product: PartIdentity, products: PartIdentity[]): T[] {
  if (fitment.length > 200 || products.length > 50) return createFitmentIndex(fitment, products).forProduct(product);
  return fitment.filter((row) => productOwnsPart(product, row.part, products));
}

function coverageKeys(part: string): string[] {
  const exact = normalizePart(part);
  const stripped = normalizePart(stripVendorPrefix(part));
  return exact === stripped ? [exact] : [exact, stripped];
}

/** Parts in `current` that the incoming upload would leave without fitment. */
export function droppedFitmentParts(current: { part: string }[], incoming: { part: string }[]): string[] {
  const incomingKeys = new Set(incoming.flatMap((row) => coverageKeys(row.part)));
  const dropped = new Set<string>();
  for (const row of current) {
    if (!coverageKeys(row.part).some((key) => incomingKeys.has(key))) dropped.add(row.part);
  }
  return [...dropped].sort((a, b) => a.localeCompare(b));
}

export function keepDroppedFitment<T extends { part: string }>(current: T[], incoming: T[], dropped: string[]): T[] {
  const keep = new Set(dropped.map(normalizePart));
  return [...incoming, ...current.filter((row) => keep.has(normalizePart(row.part)))];
}
