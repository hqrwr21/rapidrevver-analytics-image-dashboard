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
  /** "{v}" "{n}" "{first}" with "|" alternatives. */
  format?: string;
};

export type TitlePreset = {
  category: string;
  items: PresetItem[];
  /** Extra keyword phrases the generator may swap in. */
  phrases: string[];
  leadIn: string;
};

export type ProductRow = {
  vpn: string;
  brand: string;
  category: string;
  attributes: Record<string, string>;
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
  checkedAttributes: string[];
  existingTitles: ExistingTitle[];
  batchTitles: ExistingTitle[];
};

export type GenerateResult = {
  status: "OK" | "Missing fitment" | "No data" | "Mandatory missing";
  title: string;
  highlights: string;
  notes: string;
  variants: string[];
};
