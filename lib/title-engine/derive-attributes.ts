/** Read-time Size and Pack for wheel products when the catalog columns are empty. */

const SIZE_COLUMNS = ["wheel diameter (in)", "wheel diameter", "wheel size", "rim size", "rim diameter", "size", "diameter"];
const PACK_COLUMNS = ["quantity (set of)", "quantity", "pack", "number of pieces", "set of"];
const TEXT_COLUMNS = ["description", "title", "extended description", "invoice description"];
const WHEEL = /wheel|hubcap|trim ring|center cap|simulator|impostor|wheel cover|wheel skin/i;
const NOT_SIZE = /\b(depth|height|width|bolt|pkg|package)\b/i;

export type AttributeProduct = {
  category: string;
  attributes: Record<string, string>;
};

function columnValue(attributes: Record<string, string>, names: string[]): string {
  for (const name of names) {
    for (const [column, value] of Object.entries(attributes)) {
      if (column.trim().toLowerCase() === name && value.trim()) return value.trim();
    }
  }
  return "";
}

export function isWheelProduct(category: string, attributes: Record<string, string>): boolean {
  const partType = columnValue(attributes, ["part type"]);
  return WHEEL.test(`${category} ${partType}`);
}

function parseMeasure(raw: string): string {
  const text = raw.trim();
  const mixed = text.match(/^(\d+)-(\d+)\/(\d+)$/);
  if (mixed) {
    const whole = Number(mixed[1]);
    const num = Number(mixed[2]);
    const den = Number(mixed[3]);
    if (den) return String(Math.round((whole + num / den) * 1000) / 1000);
  }
  const fraction = text.match(/^(\d+)\/(\d+)$/);
  if (fraction && Number(fraction[2])) return String(Math.round((Number(fraction[1]) / Number(fraction[2])) * 1000) / 1000);
  if (/^\d+(?:\.\d+)?$/.test(text)) return text;
  return "";
}

function explicitSize(text: string): string[] {
  const found: string[] = [];
  const pattern = /(\d+(?:\.\d+)?|\d+-\d+\/\d+|\d+\/\d+)\s*(?:inch|in\b|")/gi;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    const before = text.slice(Math.max(0, start - 16), start);
    const after = text.slice(start + match[0].length, start + match[0].length + 18);
    if (NOT_SIZE.test(before) || NOT_SIZE.test(after)) continue;
    if (/\d\s*-\s*$/.test(before) || /^\s*-\s*\d/.test(after)) continue;
    const value = parseMeasure(match[1]);
    if (!value) continue;
    const inches = Number(value);
    const labeled = /\b(dia|diameter|wheel|wheels|rim)\b/i.test(`${before} ${after}`);
    if (inches < 12 && !/\b(wheel|wheels|rim)\b/i.test(`${before} ${after}`)) continue;
    if (inches > 24.5) continue;
    if (!labeled && inches < 12) continue;
    found.push(value);
  }
  return [...new Set(found)];
}

function explicitPack(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/\bset\s+of\s+(\d+)\b/gi)) found.push(match[1]);
  for (const match of text.matchAll(/\b(\d+)\s*(?:pc|pcs|piece|pieces|pack)\b/gi)) found.push(match[1]);
  return [...new Set(found)];
}

function texts(attributes: Record<string, string>): string[] {
  return TEXT_COLUMNS.map((name) => columnValue(attributes, [name])).filter(Boolean);
}

export function deriveWheelSize(category: string, attributes: Record<string, string>): string {
  const explicit = columnValue(attributes, SIZE_COLUMNS);
  if (explicit) return explicit;
  if (!isWheelProduct(category, attributes)) return "";
  const values = texts(attributes).flatMap(explicitSize);
  const unique = [...new Set(values)];
  return unique.length === 1 ? unique[0] : "";
}

export function derivePack(category: string, attributes: Record<string, string>): string {
  const explicit = columnValue(attributes, PACK_COLUMNS);
  if (explicit) return explicit;
  if (!isWheelProduct(category, attributes)) return "";
  const values = texts(attributes).flatMap(explicitPack);
  const unique = [...new Set(values)];
  return unique.length === 1 ? unique[0] : "";
}

export function enrichAttributes(product: AttributeProduct): Record<string, string> {
  const attributes = { ...product.attributes };
  const size = deriveWheelSize(product.category, attributes);
  const pack = derivePack(product.category, attributes);
  if (size && !columnValue(attributes, SIZE_COLUMNS)) attributes.Size = size;
  if (pack && !columnValue(attributes, PACK_COLUMNS)) attributes["Quantity (Set Of)"] = pack;
  return attributes;
}
