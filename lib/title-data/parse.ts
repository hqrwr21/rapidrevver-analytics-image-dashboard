export type ParsedUpload<T> = {
  rows: T[];
  invalid: number;
  notes: string[];
};

export function headerKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function cleanCell(value: string): string {
  return value.replace(/[\u200e\u200f\ufeff]/g, "").replace(/\s+/g, " ").trim();
}

const PART_NOUNS: Record<string, string> = {
  exteriormirrorcover: "Mirror Covers",
  exteriormirrorcovr: "Mirror Covers",
  doormirrorcover: "Mirror Covers",
  exteriordoorhndlecvr: "Door Handle Covers",
  extriordrhandlcvr: "Door Handle Covers",
  doorhandlecover: "Door Handle Covers",
  tailgatehandlecover: "Tailgate Handle Covers",
  bodypillarcover: "Pillar Post Covers",
  sidemolding: "Side Molding",
  grilleinsert: "Grille Inserts",
  bumpergrilleinsert: "Grille Inserts",
  wheelcover: "Wheel Cover",
  wheelcentercap: "Center Caps",
  wheelsimulator: "Wheel Simulators",
  wheeltrimring: "Trim Rings",
};

export function normalizePartType(value: string): string {
  const compact = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (PART_NOUNS[compact]) return PART_NOUNS[compact];
  const spaced = value.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_/]+/g, " ").replace(/\s+/g, " ").trim();
  return spaced || value.trim();
}

export function parseCsvMatrix(text: string): string[][] {
  let source = text;
  if (source.charCodeAt(0) === 0xfeff) source = source.slice(1);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else cell += char;
      continue;
    }
    if (char === '"') {
      if (cell.length === 0) quoted = true;
      else cell += char;
    } else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
    } else cell += char;
  }
  if (cell || row.length) {
    row.push(cell);
    if (row.some((value) => value.trim())) rows.push(row);
  }
  return rows;
}

function index(headers: string[], names: string[]): number {
  return headers.findIndex((header) => names.includes(header));
}

function indexPreferred(headers: string[], names: string[]): number {
  for (const name of names) {
    const found = headers.findIndex((header) => header === name);
    if (found >= 0) return found;
  }
  return -1;
}

const SHEET_ERROR = /^#(?:ERROR!|N\/A|VALUE!|REF!|DIV\/0!|NAME\?|NULL!|GETTING_DATA|NUM!|PAGE_NOT_FOUND!?)$/i;
const DERIVED_FITMENT = /textjoin|sizeforbullet|tutorialtitle|partcount|rowcount|len/;

export function isSheetError(value: string): boolean {
  const text = value.trim();
  return Boolean(text) && (SHEET_ERROR.test(text) || /^#[A-Z0-9_\/]+!?$/i.test(text));
}

function usable(value: string): string {
  return isSheetError(value) ? "" : value;
}

function yearsOf(value: string): number[] {
  const text = value.trim();
  const range = text.match(/^(\d{4})\s*-\s*(\d{2,4})$/);
  if (range) {
    const start = Number(range[1]);
    const endRaw = range[2];
    let end = endRaw.length === 2 ? Number(String(start).slice(0, 2) + endRaw) : Number(endRaw);
    if (endRaw.length === 2 && end < start) end += 100;
    const years: number[] = [];
    for (let year = Math.min(start, end); year <= Math.max(start, end); year++) years.push(year);
    return years;
  }
  const year = Number(text);
  return Number.isFinite(year) && year > 1900 ? [year] : [];
}

const PRODUCT_VPN_HEADERS = ["vpn", "part", "partnumber", "partno", "sku", "keystonevpn", "keystonepartnumber", "keystonepn", "piespartnumber"];
const TITLE_SKU_HEADERS = ["keystonepartnumber", "keystonepn", "sku", "part", "vpn", "partnumber", "marketplacesku", "listingsku", "asin"];
const TITLE_LIVE_HEADERS = ["titlelive", "title", "existingtitle"];
const INFO_TAB = /^(rule and notes|rules? and notes|read me|readme|notes|missing from product data)$/i;

export type SheetMatrix = { name: string; matrix: string[][] };
export type ProductUpload = { vpn: string; brand: string; category: string; attributes: Record<string, string>; altVpns?: string[] };
export type FitmentUpload = { part: string; make: string; model: string; trim: string; year: number };
export type VehicleUpload = { year: number; make: string; model: string; vehicleType: string; submodel: string; bodyType: string };
export type TitleUpload = { brand: string; sku: string; marketplace: string; title: string; highlights?: string };
export type BulkUpload = { marketplace: string; brand: string; sku: string; vpn: string; fitmentMode: "specific" | "universal"; specificExplicit?: boolean };
export type TitleParseOptions = { brandHint?: string; filename?: string };

function findHeaderRow(matrix: string[][], test: (headers: string[]) => boolean, limit = 5): number {
  const max = Math.min(limit, matrix.length);
  for (let i = 0; i < max; i++) {
    if (test(matrix[i].map(headerKey))) return i;
  }
  return -1;
}

function cell(cells: string[], position: number): string {
  return position >= 0 ? usable(cleanCell(cells[position] || "")) : "";
}

export function brandFromLabel(value: string): string {
  const text = cleanCell(value).replace(/[_-]+/g, " ");
  const compact = text.toLowerCase().replace(/[^a-z]/g, "");
  if (compact.includes("oxgord")) return "OxGord";
  if (compact.includes("fuel")) return "Fuel Rider";
  if (compact.includes("motor")) return "MotorUP America";
  if (compact.includes("cabrillo")) return "Cabrillo";
  return text;
}

export function brandFromFilename(filename: string): string {
  const base = filename.replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "");
  const parts = base.split(/__+/);
  const tail = parts[parts.length - 1] || base;
  return brandFromLabel(tail);
}

function looksUnverified(filename: string, sheetName = ""): boolean {
  return /unverified|recovered/i.test(`${filename} ${sheetName}`);
}

function isInfoTab(name: string): boolean {
  return INFO_TAB.test(name.trim()) || /rule and notes/i.test(name);
}

export function pickProductSheet(sheets: SheetMatrix[]): SheetMatrix | undefined {
  const named = sheets.find((sheet) => /consolidated/i.test(sheet.name));
  if (named) return named;
  return sheets.find((sheet) => findHeaderRow(sheet.matrix, (headers) => PRODUCT_VPN_HEADERS.some((name) => headers.includes(name))) >= 0) || sheets[0];
}

export function parseProductMatrix(matrix: string[][]): ParsedUpload<ProductUpload> {
  if (matrix.length === 0) return { rows: [], invalid: 0, notes: ["Empty file"] };
  const headerAt = findHeaderRow(matrix, (headers) => PRODUCT_VPN_HEADERS.some((name) => headers.includes(name)));
  if (headerAt < 0) return { rows: [], invalid: Math.max(0, matrix.length - 1), notes: ["Need a VPN or part number column"] };
  const rawHeaders = matrix[headerAt];
  const headers = rawHeaders.map(headerKey);
  const keystone = index(headers, ["keystonevpn", "keystonepartnumber", "keystonepn"]);
  const pies = index(headers, ["piespartnumber"]);
  const fallbackVpn = index(headers, ["vpn", "part", "partnumber", "partno", "sku"]);
  const brand = index(headers, ["brand"]);
  const listedBrands = index(headers, ["ourlistedbrands"]);
  const category = index(headers, ["ourcategory", "category", "cat"]);
  const partType = index(headers, ["parttype"]);
  const manufacturer = index(headers, ["manufacturerbrand"]);
  const vpnCol = keystone >= 0 ? keystone : fallbackVpn >= 0 ? fallbackVpn : pies;
  if (vpnCol < 0) return { rows: [], invalid: Math.max(0, matrix.length - headerAt - 1), notes: ["Need a VPN or part number column"] };
  const reserved = new Set([keystone, pies, fallbackVpn, brand, category].filter((position) => position >= 0));
  const rows: ProductUpload[] = [];
  let invalid = 0;
  matrix.slice(headerAt + 1).forEach((cells) => {
    const keystoneValue = cell(cells, keystone);
    const piesValue = cell(cells, pies);
    const fallbackValue = cell(cells, fallbackVpn);
    const id = keystoneValue || fallbackValue || piesValue;
    if (!id) { invalid += 1; return; }
    const attributes: Record<string, string> = {};
    headers.forEach((header, position) => {
      if (reserved.has(position) || !header) return;
      const value = cell(cells, position);
      if (value) attributes[rawHeaders[position].trim()] = value;
    });
    if (listedBrands >= 0 && cell(cells, listedBrands) && !attributes[rawHeaders[listedBrands].trim()]) {
      attributes[rawHeaders[listedBrands].trim()] = cell(cells, listedBrands);
    }
    const ourCategory = cell(cells, category);
    const typeValue = cell(cells, partType);
    const brandValue = brand >= 0 ? cell(cells, brand) : "";
    const manufacturerValue = manufacturer >= 0 ? cell(cells, manufacturer) : "";
    const listingBrand = brandValue && headerKey(brandValue) !== "coasttocoast" && headerKey(brandValue) !== headerKey(manufacturerValue) ? brandValue : "";
    const altVpns = [...new Set([keystoneValue, piesValue, fallbackValue].filter((value) => value && value.toLowerCase() !== id.toLowerCase()))];
    rows.push({
      vpn: id,
      brand: listingBrand,
      category: ourCategory || (typeValue ? normalizePartType(typeValue) : ""),
      attributes,
      ...(altVpns.length ? { altVpns } : {}),
    });
  });
  const notes = headerAt > 0 ? [`Skipped ${headerAt} banner row${headerAt === 1 ? "" : "s"} above the column headers.`] : [];
  return { rows, invalid, notes };
}

function fitmentHeaderRow(matrix: string[][]): number {
  return findHeaderRow(matrix, (headers) => {
    const part = PRODUCT_VPN_HEADERS.some((name) => headers.includes(name)) || headers.includes("part");
    return part && headers.includes("make") && headers.includes("model");
  });
}

function isDerivedFitment(matrix: string[][], sheetName = ""): boolean {
  if (/sema data|1-by row|2-by year range/i.test(sheetName)) return false;
  if (/tutorial|size mapping|scratch|prepped|seo|part make|part model|sheet3|unique year|sorted by year/i.test(sheetName)) return true;
  if (matrix.length === 0) return true;
  const headerAt = Math.max(0, fitmentHeaderRow(matrix));
  const headers = (matrix[headerAt] || matrix[0] || []).map(headerKey);
  const hasYear = headers.some((header) => ["year", "years", "yearstart", "fromyear", "toyear"].includes(header));
  if (headers.some((header) => DERIVED_FITMENT.test(header)) && !hasYear) return true;
  return fitmentHeaderRow(matrix) >= 0 && !hasYear;
}

export function pickFitmentSheet(sheets: SheetMatrix[]): { sheet?: SheetMatrix; notes: string[] } {
  const named = (pattern: RegExp) => sheets.find((sheet) => pattern.test(sheet.name.trim()));
  const sema = named(/^sema data$/i);
  if (sema) return { sheet: sema, notes: [`Imported the ${sema.name} tab.`] };
  const byRow = named(/^1-by row$/i);
  if (byRow) return { sheet: byRow, notes: [`Imported the ${byRow.name} tab because Sema Data was not in the workbook.`] };
  const structured = sheets.find((sheet) => !isDerivedFitment(sheet.matrix, sheet.name) && fitmentHeaderRow(sheet.matrix) >= 0);
  if (structured) return { sheet: structured, notes: sheets.length > 1 ? [`Imported the ${structured.name} tab.`] : [] };
  return { notes: ["This workbook has no Sema Data or 1-By Row tab. Upload Sema Data, 1-By Row, or a Part/Make/Model/Year fitment sheet. Saved fitment was not changed."] };
}

export function parseFitmentMatrix(matrix: string[][]): ParsedUpload<FitmentUpload> {
  if (matrix.length === 0) return { rows: [], invalid: 0, notes: ["Empty file"] };
  if (isDerivedFitment(matrix)) {
    return { rows: [], invalid: 0, notes: ["This sheet is a derived fitment view. Upload Sema Data or 1-By Row so year gaps stay intact."] };
  }
  const headerAt = fitmentHeaderRow(matrix);
  if (headerAt < 0) return { rows: [], invalid: Math.max(0, matrix.length - 1), notes: ["Need part, make, and model columns"] };
  const headers = matrix[headerAt].map(headerKey);
  const part = indexPreferred(headers, ["part", "partnumber", "vpn", "partno", "keystonevpn", "keystonepartnumber", "keystonepn", "piespartnumber"]);
  const make = index(headers, ["make"]);
  const model = index(headers, ["model"]);
  const trim = index(headers, ["trim", "submodel"]);
  const year = index(headers, ["year", "years", "yearstart"]);
  const fromYear = index(headers, ["fromyear"]);
  const toYear = index(headers, ["toyear"]);
  if (part < 0 || make < 0 || model < 0) return { rows: [], invalid: Math.max(0, matrix.length - headerAt - 1), notes: ["Need part, make, and model columns"] };
  const rows: FitmentUpload[] = [];
  const seen = new Set<string>();
  let invalid = 0;
  let lines = 0;
  let clearedErrors = 0;
  let duplicates = 0;
  let expanded = false;
  matrix.slice(headerAt + 1).forEach((cells) => {
    const id = cell(cells, part);
    const makeValue = cell(cells, make);
    const modelValue = cell(cells, model);
    if (!id || !makeValue || !modelValue || isSheetError(id) || isSheetError(makeValue) || isSheetError(modelValue)) { invalid += 1; return; }
    lines += 1;
    let years = year >= 0 ? yearsOf(cells[year] || "") : [];
    if (years.length === 0 && fromYear >= 0) {
      const start = Number(cell(cells, fromYear));
      const end = toYear >= 0 ? Number(cell(cells, toYear) || start) : start;
      if (Number.isFinite(start) && start > 1900) {
        years = [];
        for (let value = Math.min(start, end || start); value <= Math.max(start, end || start); value++) years.push(value);
      }
    }
    let trimValue = trim >= 0 ? cell(cells, trim) : "";
    if (isSheetError(trimValue) || trimValue === "!") {
      if (trimValue) clearedErrors += 1;
      trimValue = "";
    }
    const push = (yearValue: number) => {
      const key = `${id.toLowerCase()}\0${yearValue}\0${makeValue.toLowerCase()}\0${modelValue.toLowerCase()}\0${trimValue.toLowerCase()}`;
      if (seen.has(key)) { duplicates += 1; return; }
      seen.add(key);
      rows.push({ part: id, make: makeValue, model: modelValue, trim: trimValue, year: yearValue });
    };
    if (years.length === 0) push(0);
    else {
      if (years.length > 1) expanded = true;
      years.forEach(push);
    }
  });
  const notes = [
    headerAt > 0 ? `Skipped ${headerAt} banner row${headerAt === 1 ? "" : "s"} above the column headers.` : "",
    fromYear >= 0 && year < 0 ? "This sheet stores year ranges. Ranges can hide missing years; Sema Data is preferred." : "",
    expanded ? `Year ranges were expanded into one row per year (${rows.length.toLocaleString()} stored rows from ${lines.toLocaleString()} lines).` : "",
    duplicates ? `Removed ${duplicates.toLocaleString()} duplicate fitment row${duplicates === 1 ? "" : "s"}.` : "",
    clearedErrors ? `Cleared ${clearedErrors} spreadsheet error or restricted trim value${clearedErrors === 1 ? "" : "s"}.` : "",
  ].filter(Boolean);
  return { rows, invalid, notes };
}

export function parseFitmentWorkbook(sheets: SheetMatrix[]): ParsedUpload<FitmentUpload> {
  const picked = pickFitmentSheet(sheets);
  if (!picked.sheet) return { rows: [], invalid: 0, notes: picked.notes };
  if (isDerivedFitment(picked.sheet.matrix, picked.sheet.name) && !/^sema data$/i.test(picked.sheet.name.trim()) && !/^1-by row$/i.test(picked.sheet.name.trim())) {
    return { rows: [], invalid: 0, notes: ["This sheet is a derived fitment view. Upload Sema Data or 1-By Row so year gaps stay intact."] };
  }
  const parsed = parseFitmentMatrix(picked.sheet.matrix);
  return { ...parsed, notes: [...picked.notes, ...parsed.notes] };
}

export function parseVehicleMatrix(matrix: string[][]): ParsedUpload<VehicleUpload> {
  if (matrix.length === 0) return { rows: [], invalid: 0, notes: ["Empty file"] };
  const headerAt = findHeaderRow(matrix, (headers) => headers.includes("year") && headers.includes("make") && headers.includes("model"));
  const start = headerAt >= 0 ? headerAt : 0;
  const headers = matrix[start].map(headerKey);
  const year = index(headers, ["year"]);
  const make = index(headers, ["make"]);
  const model = index(headers, ["model"]);
  const vehicleType = index(headers, ["vehicletype", "type"]);
  const submodel = index(headers, ["submodel", "trim"]);
  const bodyType = index(headers, ["bodytype", "body"]);
  if (year < 0 || make < 0 || model < 0) return { rows: [], invalid: Math.max(0, matrix.length - 1), notes: ["Need Year, Make, and Model columns"] };
  const rows: VehicleUpload[] = [];
  let invalid = 0;
  matrix.slice(start + 1).forEach((cells) => {
    const yearValue = Number((cells[year] || "").trim());
    const makeValue = cell(cells, make);
    const modelValue = cell(cells, model);
    if (!yearValue || !makeValue || !modelValue) { invalid += 1; return; }
    rows.push({
      year: yearValue,
      make: makeValue,
      model: modelValue,
      vehicleType: vehicleType >= 0 ? cell(cells, vehicleType) : "",
      submodel: submodel >= 0 ? cell(cells, submodel) : "",
      bodyType: bodyType >= 0 ? cell(cells, bodyType) : "",
    });
  });
  return { rows, invalid, notes: [] };
}

function titleHeaderRow(matrix: string[][]): number {
  return findHeaderRow(matrix, (headers) => {
    const hasTitle = TITLE_LIVE_HEADERS.some((name) => headers.includes(name));
    const hasSku = TITLE_SKU_HEADERS.some((name) => headers.includes(name)) || headers.includes("listed") || headers.includes("asin");
    return hasTitle && hasSku;
  });
}

function leadingBrand(title: string): string {
  const text = cleanCell(title);
  for (const brand of ["MotorUP America", "MotorUp America", "Fuel Rider", "OxGord", "Cabrillo"]) {
    if (text.toLowerCase().startsWith(brand.toLowerCase())) return brandFromLabel(brand);
  }
  return "";
}

export function parseTitleMatrix(matrix: string[][], options: TitleParseOptions = {}): ParsedUpload<TitleUpload> {
  if (matrix.length === 0) return { rows: [], invalid: 0, notes: ["Empty file"] };
  if (looksUnverified(options.filename || "", options.brandHint || "")) {
    return { rows: [], invalid: 0, notes: ["Skipped unverified recovery data. Live titles were not imported."] };
  }
  const headerAt = titleHeaderRow(matrix);
  if (headerAt < 0) {
    const headers = matrix[0].map(headerKey);
    const brand = index(headers, ["brand", "brandname"]);
    const sku = index(headers, TITLE_SKU_HEADERS);
    const title = index(headers, TITLE_LIVE_HEADERS);
    if (brand < 0 || sku < 0 || title < 0) return { rows: [], invalid: Math.max(0, matrix.length - 1), notes: ["Need brand, SKU/part, and title columns"] };
  }
  const start = headerAt >= 0 ? headerAt : 0;
  const rawHeaders = matrix[start];
  const headers = rawHeaders.map(headerKey);
  if (!headers[0] && (headers.includes("asin") || headers.includes("listed"))) headers[0] = "keystonepartnumber";
  const brandCol = index(headers, ["brand"]);
  const brandNameCol = index(headers, ["brandname"]);
  const sku = indexPreferred(headers, TITLE_SKU_HEADERS);
  const marketplace = index(headers, ["marketplace", "channel"]);
  const title = indexPreferred(headers, TITLE_LIVE_HEADERS);
  const highlights = index(headers, ["highlightslive", "itemhighlights", "highlights"]);
  const listed = index(headers, ["listed"]);
  const proposed = index(headers, ["proposednewtitle"]);
  const asinCol = index(headers, ["asin"]);
  if (sku < 0 || title < 0) return { rows: [], invalid: Math.max(0, matrix.length - start - 1), notes: ["Need brand, SKU/part, and title columns"] };
  const hint = options.brandHint ? brandFromLabel(options.brandHint) : brandFromFilename(options.filename || "");
  const rows: TitleUpload[] = [];
  let invalid = 0;
  let skipped = 0;
  const skippedByBrand = new Map<string, number>();
  matrix.slice(start + 1).forEach((cells) => {
    const listedValue = listed >= 0 ? cell(cells, listed).toLowerCase() : "";
    const titleValue = cell(cells, title);
    const skuValue = cell(cells, sku) || cell(cells, asinCol);
    const brandValue = brandFromLabel(cell(cells, brandCol) || cell(cells, brandNameCol) || hint || leadingBrand(titleValue));
    if (listedValue === "no" || listedValue === "n" || !titleValue || isSheetError(titleValue)) {
      skipped += 1;
      const key = brandValue || "Unknown";
      skippedByBrand.set(key, (skippedByBrand.get(key) || 0) + 1);
      return;
    }
    if (!skuValue || !brandValue) { invalid += 1; return; }
    const row: TitleUpload = {
      brand: brandValue,
      sku: skuValue,
      marketplace: marketplace >= 0 ? cell(cells, marketplace) || "Amazon" : "Amazon",
      title: titleValue,
    };
    const highlightValue = highlights >= 0 ? cell(cells, highlights) : "";
    if (highlightValue) row.highlights = highlightValue;
    rows.push(row);
  });
  const notes: string[] = [];
  if (proposed >= 0) notes.push("Imported live titles only. Proposed title columns were ignored.");
  if (skipped) {
    const detail = [...skippedByBrand.entries()].map(([brand, count]) => `${brand} ${count}`).join(", ");
    notes.push(`Skipped ${skipped} unlisted or blank row${skipped === 1 ? "" : "s"}${detail ? ` (${detail})` : ""}.`);
  }
  if (rows.length === 0 && skipped) notes.push("No live titles were found.");
  return { rows, invalid, notes };
}

export function parseTitleWorkbook(sheets: SheetMatrix[], filename = ""): ParsedUpload<TitleUpload> {
  if (looksUnverified(filename)) {
    return { rows: [], invalid: 0, notes: ["Skipped unverified recovery data. Live titles were not imported."] };
  }
  if (sheets.length === 1) {
    const only = sheets[0];
    if (isInfoTab(only.name)) return { rows: [], invalid: 0, notes: [`Skipped the ${only.name} tab.`] };
    const labeled = brandFromLabel(only.name);
    const hint = /^(OxGord|Fuel Rider|MotorUP America|Cabrillo)$/.test(labeled) ? labeled : "";
    return parseTitleMatrix(only.matrix, { filename, brandHint: hint });
  }
  const rows: TitleUpload[] = [];
  let invalid = 0;
  const notes: string[] = [];
  let used = 0;
  for (const sheet of sheets) {
    if (isInfoTab(sheet.name) || looksUnverified(filename, sheet.name)) {
      notes.push(`Skipped the ${sheet.name} tab.`);
      continue;
    }
    if (titleHeaderRow(sheet.matrix) < 0 && sheet.matrix[0] && !sheet.matrix[0].map(headerKey).includes("brand")) {
      notes.push(`Skipped the ${sheet.name} tab.`);
      continue;
    }
    const parsed = parseTitleMatrix(sheet.matrix, { filename, brandHint: brandFromLabel(sheet.name) });
    rows.push(...parsed.rows);
    invalid += parsed.invalid;
    notes.push(...parsed.notes.map((note) => `${sheet.name}: ${note}`));
    used += 1;
  }
  if (used === 0) notes.push("No title tabs were found.");
  return { rows, invalid, notes };
}

export function parseBulkMatrix(matrix: string[][]): ParsedUpload<BulkUpload> {
  if (matrix.length === 0) return { rows: [], invalid: 0, notes: ["Empty file"] };
  const headerAt = findHeaderRow(matrix, (headers) => PRODUCT_VPN_HEADERS.some((name) => headers.includes(name)));
  const start = headerAt >= 0 ? headerAt : 0;
  const headers = matrix[start].map(headerKey);
  const marketplace = index(headers, ["marketplace"]);
  const brand = index(headers, ["brand"]);
  const sku = index(headers, ["marketplacesku", "sku"]);
  const vpn = index(headers, ["vpn", "part", "partnumber", "keystonevpn", "keystonepn", "keystonepartnumber", "piespartnumber"]);
  const fitment = index(headers, ["fitment", "fitmentspecificuniversal", "fitmentmode"]);
  if (vpn < 0) return { rows: [], invalid: Math.max(0, matrix.length - 1), notes: ["Need a VPN column"] };
  const rows: BulkUpload[] = [];
  let invalid = 0;
  matrix.slice(start + 1).forEach((cells) => {
    const id = cell(cells, vpn);
    if (!id) { invalid += 1; return; }
    const mode = (fitment >= 0 ? cells[fitment] || "" : "").toLowerCase();
    rows.push({
      marketplace: marketplace >= 0 ? cell(cells, marketplace) || "Amazon" : "Amazon",
      brand: brand >= 0 ? brandFromLabel(cell(cells, brand)) : "",
      sku: sku >= 0 ? cell(cells, sku) : "",
      vpn: id,
      fitmentMode: mode.startsWith("univ") ? "universal" : "specific",
      specificExplicit: mode.startsWith("spec"),
    });
  });
  return { rows, invalid, notes: [] };
}
