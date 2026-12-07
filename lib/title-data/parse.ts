export type ParsedUpload<T> = {
  rows: T[];
  invalid: number;
  notes: string[];
};

function headerKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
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

export type ProductUpload = { vpn: string; brand: string; category: string; attributes: Record<string, string> };
export type FitmentUpload = { part: string; make: string; model: string; trim: string; year: number };
export type VehicleUpload = { year: number; make: string; model: string; vehicleType: string; submodel: string; bodyType: string };
export type TitleUpload = { brand: string; sku: string; marketplace: string; title: string };
export type BulkUpload = { marketplace: string; brand: string; sku: string; vpn: string; fitmentMode: "specific" | "universal" };

export function parseProductMatrix(matrix: string[][]): ParsedUpload<ProductUpload> {
  if (matrix.length === 0) return { rows: [], invalid: 0, notes: ["Empty file"] };
  const headers = matrix[0].map(headerKey);
  const vpn = index(headers, ["vpn", "part", "partnumber", "partno", "sku"]);
  const brand = index(headers, ["brand"]);
  const category = index(headers, ["category", "cat"]);
  if (vpn < 0) return { rows: [], invalid: matrix.length - 1, notes: ["Need a VPN or part number column"] };
  const reserved = new Set([vpn, brand, category]);
  const rows: ProductUpload[] = [];
  let invalid = 0;
  matrix.slice(1).forEach((cells) => {
    const id = (cells[vpn] || "").trim();
    if (!id) { invalid += 1; return; }
    const attributes: Record<string, string> = {};
    headers.forEach((header, position) => {
      if (reserved.has(position) || !header) return;
      const value = (cells[position] || "").trim();
      if (value) attributes[matrix[0][position].trim()] = value;
    });
    rows.push({
      vpn: id,
      brand: brand >= 0 ? (cells[brand] || "").trim() : "",
      category: category >= 0 ? (cells[category] || "").trim() : "",
      attributes,
    });
  });
  return { rows, invalid, notes: [] };
}

export function parseFitmentMatrix(matrix: string[][]): ParsedUpload<FitmentUpload> {
  if (matrix.length === 0) return { rows: [], invalid: 0, notes: ["Empty file"] };
  const headers = matrix[0].map(headerKey);
  const part = index(headers, ["part", "vpn", "partnumber", "partno"]);
  const make = index(headers, ["make"]);
  const model = index(headers, ["model"]);
  const trim = index(headers, ["trim", "submodel"]);
  const year = index(headers, ["year", "years", "yearstart"]);
  if (part < 0 || make < 0 || model < 0) return { rows: [], invalid: Math.max(0, matrix.length - 1), notes: ["Need part, make, and model columns"] };
  const rows: FitmentUpload[] = [];
  let invalid = 0;
  let lines = 0;
  matrix.slice(1).forEach((cells) => {
    const id = (cells[part] || "").trim();
    const makeValue = (cells[make] || "").trim();
    const modelValue = (cells[model] || "").trim();
    if (!id || !makeValue || !modelValue) { invalid += 1; return; }
    lines += 1;
    const years = year >= 0 ? yearsOf(cells[year] || "") : [];
    const trimValue = trim >= 0 ? (cells[trim] || "").trim() : "";
    if (years.length === 0) rows.push({ part: id, make: makeValue, model: modelValue, trim: trimValue, year: 0 });
    else years.forEach((value) => rows.push({ part: id, make: makeValue, model: modelValue, trim: trimValue, year: value }));
  });
  const notes = rows.length === lines ? [] : [`Year ranges were expanded into one row per year (${rows.length.toLocaleString()} stored rows from ${lines.toLocaleString()} lines).`];
  return { rows, invalid, notes };
}

export function parseVehicleMatrix(matrix: string[][]): ParsedUpload<VehicleUpload> {
  if (matrix.length === 0) return { rows: [], invalid: 0, notes: ["Empty file"] };
  const headers = matrix[0].map(headerKey);
  const year = index(headers, ["year"]);
  const make = index(headers, ["make"]);
  const model = index(headers, ["model"]);
  const vehicleType = index(headers, ["vehicletype", "type"]);
  const submodel = index(headers, ["submodel", "trim"]);
  const bodyType = index(headers, ["bodytype", "body"]);
  if (year < 0 || make < 0 || model < 0) return { rows: [], invalid: Math.max(0, matrix.length - 1), notes: ["Need Year, Make, and Model columns"] };
  const rows: VehicleUpload[] = [];
  let invalid = 0;
  matrix.slice(1).forEach((cells) => {
    const yearValue = Number((cells[year] || "").trim());
    const makeValue = (cells[make] || "").trim();
    const modelValue = (cells[model] || "").trim();
    if (!yearValue || !makeValue || !modelValue) { invalid += 1; return; }
    rows.push({
      year: yearValue,
      make: makeValue,
      model: modelValue,
      vehicleType: vehicleType >= 0 ? (cells[vehicleType] || "").trim() : "",
      submodel: submodel >= 0 ? (cells[submodel] || "").trim() : "",
      bodyType: bodyType >= 0 ? (cells[bodyType] || "").trim() : "",
    });
  });
  return { rows, invalid, notes: [] };
}

export function parseTitleMatrix(matrix: string[][]): ParsedUpload<TitleUpload> {
  if (matrix.length === 0) return { rows: [], invalid: 0, notes: ["Empty file"] };
  const headers = matrix[0].map(headerKey);
  const brand = index(headers, ["brand"]);
  const sku = index(headers, ["sku", "part", "vpn", "partnumber", "marketplacesku"]);
  const marketplace = index(headers, ["marketplace", "channel"]);
  const title = index(headers, ["title", "existingtitle"]);
  if (brand < 0 || sku < 0 || title < 0) return { rows: [], invalid: Math.max(0, matrix.length - 1), notes: ["Need brand, SKU/part, and title columns"] };
  const rows: TitleUpload[] = [];
  let invalid = 0;
  matrix.slice(1).forEach((cells) => {
    const brandValue = (cells[brand] || "").trim();
    const skuValue = (cells[sku] || "").trim();
    const titleValue = (cells[title] || "").trim();
    if (!brandValue || !skuValue || !titleValue) { invalid += 1; return; }
    rows.push({
      brand: brandValue,
      sku: skuValue,
      marketplace: marketplace >= 0 ? (cells[marketplace] || "").trim() : "",
      title: titleValue,
    });
  });
  return { rows, invalid, notes: [] };
}

export function parseBulkMatrix(matrix: string[][]): ParsedUpload<BulkUpload> {
  if (matrix.length === 0) return { rows: [], invalid: 0, notes: ["Empty file"] };
  const headers = matrix[0].map(headerKey);
  const marketplace = index(headers, ["marketplace"]);
  const brand = index(headers, ["brand"]);
  const sku = index(headers, ["marketplacesku", "sku"]);
  const vpn = index(headers, ["vpn", "part", "partnumber"]);
  const fitment = index(headers, ["fitment", "fitmentspecificuniversal", "fitmentmode"]);
  if (vpn < 0) return { rows: [], invalid: Math.max(0, matrix.length - 1), notes: ["Need a VPN column"] };
  const rows: BulkUpload[] = [];
  let invalid = 0;
  matrix.slice(1).forEach((cells) => {
    const id = (cells[vpn] || "").trim();
    if (!id) { invalid += 1; return; }
    const mode = (fitment >= 0 ? cells[fitment] || "" : "").toLowerCase();
    rows.push({
      marketplace: marketplace >= 0 ? (cells[marketplace] || "").trim() : "Amazon",
      brand: brand >= 0 ? (cells[brand] || "").trim() : "",
      sku: sku >= 0 ? (cells[sku] || "").trim() : "",
      vpn: id,
      fitmentMode: mode.startsWith("univ") ? "universal" : "specific",
    });
  });
  return { rows, invalid, notes: [] };
}
