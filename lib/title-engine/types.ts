export type ItemKind = "T" | "TH" | "O";

export type MarketplaceId = "amazon" | "ebay" | "walmart" | "custom";

export type PresetItem = {
  id: string;
  label: string;
  kind: ItemKind;
  /** When true, prefer highlights before the title. */
  highlightsFirst?: boolean;
  /** Attribute key, "brand", "fitment", or "phrase". */
  source: string;
  /** "{v}" "{n}" "{first}" with "|" alternatives. Empty string means the plain value. */
  format?: string;
  /** Highlights wording. Empty string means the same words as the title. */
  hlFormat?: string;
  /** Unit appended to this attribute, such as inch, in, ", or mm. "none" keeps the bare value. Size defaults to inch when unset. */
  unit?: string;
  /** Keyword text, with "|" alternatives and {Attribute} tokens. */
  text?: string;
  /** Fitment lead-ins, most preferred first. */
  fitWords?: string[];
};

export type PresetFormat = {
  name: string;
  items: PresetItem[];
  universalPhrase?: string;
};

export type TitlePreset = {
  category: string;
  items: PresetItem[];
  /** Extra keyword phrases the generator may swap in. */
  phrases: string[];
  leadIn: string;
  /** Phrase used on Universal rows. Defaults to "Universal Fit". */
  universalPhrase?: string;
};

export type ProductRow = {
  vpn: string;
  brand: string;
  category: string;
  attributes: Record<string, string>;
  altVpns?: string[];
};

export type FitmentRow = {
  part: string;
  make: string;
  model: string;
  trim: string;
  year: number;
};

export type VehicleRow = {
  year: number;
  make: string;
  model: string;
  vehicleType: string;
  submodel: string;
  bodyType: string;
};

export type ExistingTitle = {
  brand: string;
  sku: string;
  marketplace: string;
  title: string;
};

export type TitleLimits = {
  title: number;
  highlights: number;
  /** Custom only. When true and highlights is 0, highlights have no character limit. */
  highlightsOn?: boolean;
};

export type GenerateInput = {
  marketplace: MarketplaceId;
  customLimits?: TitleLimits;
  product: ProductRow;
  fitment: FitmentRow[];
  vehicles: VehicleRow[];
  preset: TitlePreset;
  /** Specific uses the tightest fitment. Universal uses the level-5 phrase. */
  fitmentMode: "specific" | "universal";
  /** True when a fitment file is loaded. A missing file must not fall back to universal. */
  fitmentLoaded?: boolean;
  /** True when the user or a bulk row explicitly chose Specific. */
  specificExplicit?: boolean;
  checkedAttributes: string[];
  existingTitles: ExistingTitle[];
  batchTitles: ExistingTitle[];
};

export type GenerateResult = {
  status: "OK" | "Missing fitment" | "No data" | "Mandatory missing";
  title: string;
  highlights: string;
  notes: string;
  /** Original bulk output cell, such as "Title 75/75 · Highlights 109/125". */
  output: string;
  variants: string[];
  /** Where each preset item landed for this title. Does not change the title or highlights text. */
  placement: { id: string; where: "title" | "hl" | "skip" }[];
};
