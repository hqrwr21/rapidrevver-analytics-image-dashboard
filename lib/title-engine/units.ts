/** Per-attribute units. Size defaults to inch when a preset has no unit saved. */

const SIZE_SOURCE = /^(v:Wheel Diameter \(in\)|attr:(size|diameter|rim size|rim diameter|wheel diameter|wheel diameter \(in\)|wheel size))$/i;
const UNIT_TOKEN = String.raw`(?:"|”|inches|inch|in|mm|cm)`;

export const UNIT_CHOICES = ["inch", "in", '"', "mm", "none"] as const;

export function isSizeSource(source: string): boolean {
  return SIZE_SOURCE.test(source.trim());
}

/** Empty means no unit. Size with no saved unit resolves to inch. Explicit "none" stays empty. */
export function resolvedUnit(source: string, unit?: string): string {
  const raw = (unit ?? "").trim();
  if (!raw) return isSizeSource(source) ? "inch" : "";
  if (raw.toLowerCase() === "none") return "";
  return raw;
}

export function bareMeasurement(value: string): string {
  const trimmed = value.trim();
  const match = trimmed.match(new RegExp(`^(\\d+(?:\\.\\d+)?)\\s*${UNIT_TOKEN}?$`, "i"));
  return match ? match[1] : trimmed;
}

export function formatWithUnit(bare: string, unit: string): string {
  if (!unit) return bare;
  if (unit === '"' || unit === "”") return `${bare}"`;
  return `${bare} ${unit}`;
}

function unitAfter(text: string, bare: string): boolean {
  const escaped = bare.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^\\d.])${escaped}\\s*${UNIT_TOKEN}(?![a-z])`, "i").test(text);
}

/** Rewrite the unit attached to this measurement. Leaves other words alone. */
export function applyChosenUnit(text: string, bare: string, unit: string): string {
  if (!bare || !/^\d+(?:\.\d+)?$/.test(bare)) return text;
  const escaped = bare.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const attached = new RegExp(`(^|[^\\d.])(${escaped})(\\s*)(${UNIT_TOKEN})(?![a-z])`, "ig");
  let next = text.replace(attached, (match, lead: string, number: string, _space: string, found: string) => {
    // The default inch unit keeps " and inch, including the shorter quote form used to fit length limits.
    if (unit === "inch" && /^(?:"|”|inches|inch|in)$/i.test(found)) return match;
    return `${lead}${formatWithUnit(number, unit)}`;
  });
  if (unit && !unitAfter(next, bare)) {
    next = next.replace(new RegExp(`(^|[^\\d.])(${escaped})(?![\\d.])`), (_match, lead: string, number: string) => `${lead}${formatWithUnit(number, unit)}`);
  }
  return dedupeUnits(next);
}

export function dedupeUnits(text: string): string {
  return text
    .replace(/(\d(?:\.\d+)?)\s*"\s*(?:inches|inch|in)\b/gi, '$1"')
    .replace(/(\d(?:\.\d+)?)\s+(inches|inch|in|mm|cm)\s+\2\b/gi, "$1 $2")
    .replace(/(\d(?:\.\d+)?)\s*"\s*"/g, '$1"');
}

export function templateHasUnit(template: string): boolean {
  return new RegExp(`\\{v\\}\\s*${UNIT_TOKEN}`, "i").test(template);
}
