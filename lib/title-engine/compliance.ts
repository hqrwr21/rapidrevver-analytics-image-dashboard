import { canonicalBrand, PROTECTED_BRANDS } from "./duplicates.ts";

const DIRECTIONAL = /[\u200e\u200f\ufeff]/g;
const RESTRICTED = /[!$?_{}^¬¦]/g;
const VENDOR_NAMES = ["coast to coast", "coast to coast international", "keystone", "dorman", "cci"];
const PROMO = [
  "best seller",
  "bestseller",
  "free shipping",
  "on sale",
  "guaranteed",
  "cheap",
  "hot item",
  "limited time",
];

export function stripInvisible(value: string): string {
  return value.replace(DIRECTIONAL, "").replace(/\s+/g, " ").trim();
}

function stripVendors(value: string): string {
  let text = value;
  for (const vendor of VENDOR_NAMES) {
    text = text.replace(new RegExp(`\\b${vendor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "ig"), " ");
  }
  return text.replace(/\s+/g, " ").trim();
}

function stripPromo(value: string): string {
  let text = value;
  for (const phrase of PROMO) {
    text = text.replace(new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "ig"), " ");
  }
  return text.replace(/\s+/g, " ").trim();
}

function collapseRepeats(value: string): string {
  const words = value.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  const seen = new Map<string, number>();
  for (const word of words) {
    const key = word.toLowerCase().replace(/[^a-z0-9]+/g, "");
    if (out.length && key && key === out[out.length - 1].toLowerCase().replace(/[^a-z0-9]+/g, "")) continue;
    if (key) {
      const count = seen.get(key) || 0;
      if (count >= 2) continue;
      seen.set(key, count + 1);
    }
    out.push(word);
  }
  return out.join(" ");
}

function ensureBrandLead(title: string, brand: string): string {
  const lead = canonicalBrand(brand) || brand.trim();
  if (!lead || !title) return title;
  const compactTitle = title.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const compactBrand = lead.toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (compactTitle.startsWith(compactBrand)) {
    const rest = title.slice(title.toLowerCase().indexOf(lead.toLowerCase()) >= 0 ? lead.length : 0).trim();
    if (title.toLowerCase().startsWith(lead.toLowerCase())) return `${lead}${title.slice(lead.length)}`;
    return `${lead} ${rest}`.trim();
  }
  for (const other of PROTECTED_BRANDS) {
    if (canonicalBrand(other) === canonicalBrand(lead)) continue;
    const pattern = new RegExp(`^${other.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    if (pattern.test(title)) return `${lead} ${title.replace(pattern, "").trim()}`.trim();
  }
  return `${lead} ${title}`.trim();
}

/** Amazon Rule and notes: length is enforced by the generator; this cleans wording. */
export function sanitizeListingText(value: string, options: { brand?: string; title?: boolean } = {}): string {
  let text = stripInvisible(value);
  text = text.replace(RESTRICTED, " ");
  text = stripVendors(text);
  text = stripPromo(text);
  text = collapseRepeats(text);
  text = text.replace(/\s+,/g, ",").replace(/,+/g, ",").replace(/\s+/g, " ").trim();
  if (options.title && options.brand) text = ensureBrandLead(text, options.brand);
  if (options.brand) {
    const canonical = canonicalBrand(options.brand);
    if (canonical === "MotorUP America") {
      text = text.replace(/\bMotorUp America\b/g, "MotorUP America").replace(/\bMotorup America\b/g, "MotorUP America");
    }
  }
  return text;
}

export function listingBrand(value: string): string {
  const canonical = canonicalBrand(stripInvisible(value));
  return canonical || stripInvisible(value);
}
