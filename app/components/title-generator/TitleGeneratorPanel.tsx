"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Download, FileSpreadsheet, UploadCloud } from "lucide-react";
import { getTitleStoreStatus, readTitleDataset, writeTitleDataset } from "../../actions/title-data";
import { Button, Card } from "../ui";
import {
  attributeColumns,
  checkedForBulk,
  defaultPreset,
  generateTitle,
  highlightsReason,
  isThinFallback,
  limitsFor,
  renderedTitles,
} from "../../../lib/title-engine/generate";
import { createCollisionIndex, crossBrandDuplicatePairs } from "../../../lib/title-engine/duplicates";
import type { ExistingTitle, GenerateResult, MarketplaceId, PresetFormat, TitlePreset } from "../../../lib/title-engine/types";
import PresetEditor, { exampleFormats } from "./PresetEditor";
import {
  parseBulkMatrix,
  parseCsvMatrix,
  parseFitmentMatrix,
  parseFitmentWorkbook,
  parseProductMatrix,
  parseTitleMatrix,
  parseTitleWorkbook,
  parseVehicleMatrix,
  pickProductSheet,
  type FitmentUpload,
  type ProductUpload,
  type SheetMatrix,
  type TitleUpload,
  type VehicleUpload,
} from "../../../lib/title-data/parse";
import { createFitmentIndex, droppedFitmentParts, findProductByPart, keepDroppedFitment } from "../../../lib/title-data/part-number";
import { listingBrand } from "../../../lib/title-engine/compliance";
import { combinedBodyStyle, listingBodyStyle, modelRepeatsStyle } from "../../../lib/title-engine/body-style";
import { enrichAttributes } from "../../../lib/title-engine/derive-attributes";
import { BULK_PREVIEW_LIMIT, TITLE_TEMPLATES, bulkPreview, commitNotice, type TemplateName } from "../../../lib/title-data/templates";

type Kind = "products" | "fitment" | "vehicles" | "titles";
type Pending = { kind: Kind; rows: unknown[]; invalid: number; notes: string[]; label: string };

const MARKETPLACES: { id: MarketplaceId; label: string }[] = [
  { id: "amazon", label: "Amazon" },
  { id: "ebay", label: "eBay" },
  { id: "walmart", label: "Walmart" },
  { id: "custom", label: "Custom" },
];

function marketId(value: string): MarketplaceId {
  const text = value.toLowerCase();
  if (text.includes("ebay")) return "ebay";
  if (text.includes("walmart")) return "walmart";
  if (text.includes("custom")) return "custom";
  return "amazon";
}

function takeFile(event: React.ChangeEvent<HTMLInputElement>, done: (file: File) => void) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (file) done(file);
}

async function sheetsFromFile(file: File): Promise<SheetMatrix[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || file.type.includes("csv") || file.type.startsWith("text/")) {
    return [{ name: file.name.replace(/\.[^.]+$/, ""), matrix: parseCsvMatrix(await file.text()) }];
  }
  const XLSX = await import("xlsx");
  const book = XLSX.read(await file.arrayBuffer(), { type: "array" });
  return book.SheetNames.map((sheetName) => ({
    name: sheetName,
    matrix: XLSX.utils.sheet_to_json(book.Sheets[sheetName], { header: 1, raw: false, defval: "" }) as string[][],
  }));
}

async function matrixFromFile(file: File): Promise<string[][]> {
  const sheets = await sheetsFromFile(file);
  return sheets[0]?.matrix || [];
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function downloadTemplate(name: TemplateName) {
  const template = TITLE_TEMPLATES[name];
  downloadBlob(template.filename, new Blob([`\uFEFF${template.csv}`], { type: "text/csv;charset=utf-8" }));
}

function categoryWithProducts(list: { category: string }[], current: string): string {
  if (list.some((item) => item.category.toLowerCase() === current.toLowerCase())) return current;
  const counts = new Map<string, number>();
  for (const item of list) if (item.category) counts.set(item.category, (counts.get(item.category) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || current;
}

function downloadCsv(filename: string, rows: Record<string, string>[]) {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const body = rows.map((row) => headers.map((header) => `"${String(row[header] ?? "").replace(/"/g, '""')}"`).join(","));
  downloadBlob(filename, new Blob([`\uFEFF${headers.join(",")}\r\n${body.join("\r\n")}`], { type: "text/csv;charset=utf-8" }));
}

async function downloadXlsx(filename: string, rows: Record<string, string>[]) {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), "Titles");
  const bytes = XLSX.write(book, { bookType: "xlsx", type: "array" });
  downloadBlob(filename, new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
}

function previewVehicleType(rows: { part: string; make: string; model?: string }[], vehicles: { make: string; model: string; bodyType: string; vehicleType: string }[], vpn: string, products: ProductUpload[]): string {
  const product = findProductByPart(products, vpn);
  const matched = product ? createFitmentIndex(rows, products).forProduct(product) : rows.filter((row) => row.part.toLowerCase() === vpn.trim().toLowerCase());
  const styles = matched.flatMap((row) => vehicles
    .filter((vehicle) => vehicle.make.toLowerCase() === row.make.toLowerCase() && (!row.model || vehicle.model.toLowerCase() === row.model.toLowerCase()))
    .map((vehicle) => listingBodyStyle(vehicle.bodyType, vehicle.vehicleType))
    .filter((style) => style && !modelRepeatsStyle(row.model || "", style)));
  return combinedBodyStyle(styles);
}

function splitPresetFile(data: unknown): { presets: TitlePreset[]; formats: PresetFormat[] } {
  if (Array.isArray(data)) return { presets: data as TitlePreset[], formats: [] };
  if (data && typeof data === "object" && Array.isArray((data as { presets?: unknown }).presets)) {
    const file = data as { presets: TitlePreset[]; formats?: PresetFormat[] };
    return { presets: file.presets, formats: Array.isArray(file.formats) ? file.formats : [] };
  }
  return { presets: [], formats: [] };
}

function sampleBundle() {
  const product = {
    vpn: "WS17",
    brand: "OxGord",
    category: "Wheel Skins",
    attributes: { Size: "17", Style: "Snap-On", Color: "Black", Finish: "Chrome Plated", Material: "ABS Plastic", Pack: "4", "Radial size": "R17" },
  };
  const other = {
    vpn: "WS18",
    brand: "OxGord",
    category: "Wheel Skins",
    attributes: { Size: "17", Style: "Snap-On", Color: "Chrome", Pack: "4", "Radial size": "R17" },
  };
  const fitment = [2025, 2026].flatMap((year) => [
    { part: "WS17", make: "Nissan", model: "Frontier", trim: "SV", year },
    { part: "WS18", make: "Nissan", model: "Frontier", trim: "SV", year },
  ]);
  const vehicles = [{ year: 2025, make: "Nissan", model: "Frontier", submodel: "SV", bodyType: "Truck", vehicleType: "Truck" }];
  const preset = defaultPreset("Wheel Skins");
  const base = {
    marketplace: "amazon" as const,
    product: other,
    fitment: fitment.filter((row) => row.part === "WS18"),
    vehicles,
    preset,
    fitmentMode: "specific" as const,
    checkedAttributes: ["Size", "Style", "Color", "Pack", "Radial size"],
    existingTitles: [],
    batchTitles: [],
  };
  const titles = renderedTitles(base).map((title) => ({
    brand: "Fuel Rider",
    sku: "FR-WS18",
    marketplace: "Amazon",
    title,
  }));
  return { products: [product, other], fitment, vehicles, titles, presets: [preset] };
}

export default function TitleGeneratorPanel() {
  const [section, setSection] = useState<"ingest" | "generate" | "titles" | "dupes">("ingest");
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [bucket, setBucket] = useState("");
  const [prefix, setPrefix] = useState("title-data/");
  const [products, setProducts] = useState<ProductUpload[]>([]);
  const [fitment, setFitment] = useState<FitmentUpload[]>([]);
  const [vehicles, setVehicles] = useState<VehicleUpload[]>([]);
  const [titles, setTitles] = useState<TitleUpload[]>([]);
  const [presets, setPresets] = useState<TitlePreset[]>([]);
  const [formats, setFormats] = useState<PresetFormat[]>([]);
  const [previewBrand, setPreviewBrand] = useState("OxGord");
  const [pending, setPending] = useState<Pending | null>(null);
  const [category, setCategory] = useState("Wheel Skins");
  const [checked, setChecked] = useState<string[]>(["Size", "Style", "Color", "Pack", "Radial size"]);
  const [vpn, setVpn] = useState("WS17");
  const [marketplace, setMarketplace] = useState<MarketplaceId>("amazon");
  const [customTitle, setCustomTitle] = useState(150);
  const [customHighlights, setCustomHighlights] = useState(0);
  const [highlightsOn, setHighlightsOn] = useState(true);
  const [bulkRows, setBulkRows] = useState<Record<string, string>[]>([]);
  const [bulkFile, setBulkFile] = useState<File | null>(null);
  const [bulkRun, setBulkRun] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [bulkError, setBulkError] = useState("");
  const [bulkNotice, setBulkNotice] = useState("");
  const [singleRun, setSingleRun] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [singleError, setSingleError] = useState("");
  const [singleResult, setSingleResult] = useState<GenerateResult | null>(null);
  const [singleStamp, setSingleStamp] = useState("");
  const [copied, setCopied] = useState("");
  const [message, setMessage] = useState("");
  const singleResultsRef = useRef<HTMLDivElement>(null);
  const bulkResultsRef = useRef<HTMLDivElement>(null);
  const scrollTarget = useRef<"single" | "bulk" | null>(null);
  useEffect(() => {
    getTitleStoreStatus().then(async (status) => {
      setConfigured(status.configured);
      setBucket(status.bucket);
      setPrefix(status.prefix || "title-data/");
      if (!status.configured) {
        setMessage("Data bucket not configured. Uploads stay in this session until B2_DATA_BUCKET and its key are available.");
        return;
      }
      const [loadedProducts, loadedFitment, loadedVehicles, loadedTitles, loadedPresets] = await Promise.all([
        readTitleDataset("products"),
        readTitleDataset("fitment"),
        readTitleDataset("vehicles"),
        readTitleDataset("titles"),
        readTitleDataset("presets"),
      ]);
      const nextProducts = Array.isArray(loadedProducts) ? loadedProducts as ProductUpload[] : [];
      setProducts(nextProducts);
      setCategory((current) => categoryWithProducts(nextProducts, current));
      setFitment(Array.isArray(loadedFitment) ? loadedFitment as FitmentUpload[] : []);
      setVehicles(Array.isArray(loadedVehicles) ? loadedVehicles as VehicleUpload[] : []);
      setTitles(Array.isArray(loadedTitles) ? loadedTitles as TitleUpload[] : []);
      const stored = splitPresetFile(loadedPresets);
      setPresets(stored.presets);
      setFormats(stored.formats);
    }).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Could not reach title storage."));
  }, []);

  const columns = useMemo(() => attributeColumns(products, category), [products, category]);
  const savedPreset = presets.find((item) => item.category.toLowerCase() === category.toLowerCase());
  const preset = savedPreset && !isThinFallback(savedPreset) ? savedPreset : defaultPreset(category, columns);
  function presetForProduct(product: ProductUpload | undefined) {
    const rowCategory = product?.category || category;
    const saved = presets.find((item) => item.category.toLowerCase() === rowCategory.toLowerCase());
    return saved && !isThinFallback(saved) ? saved : defaultPreset(rowCategory, attributeColumns(products, rowCategory));
  }
  const limits = limitsFor(marketplace, { title: customTitle, highlights: customHighlights });

  const fitmentIndex = useMemo(() => createFitmentIndex(fitment, products), [fitment, products]);

  const preview = useMemo(() => {
    const product = findProductByPart(products, vpn);
    if (!product) return null;
    return generateTitle({
      marketplace,
      customLimits: { title: customTitle, highlights: customHighlights, highlightsOn: marketplace === "custom" ? highlightsOn : undefined },
      product: { ...product, brand: listingBrand(previewBrand || product.brand) },
      fitment: fitmentIndex.forProduct(product),
      vehicles,
      preset: presetForProduct(product),
      fitmentMode: "specific",
      fitmentLoaded: fitment.length > 0,
      checkedAttributes: checked,
      existingTitles: titles,
      batchTitles: [],
    });
  }, [products, vpn, fitment, fitmentIndex, vehicles, preset, checked, titles, marketplace, customTitle, customHighlights, highlightsOn, previewBrand]);

  const singleStampNow = JSON.stringify({
    vpn: vpn.trim().toLowerCase(),
    marketplace,
    category,
    brand: previewBrand,
    items: preset.items,
    customTitle,
    customHighlights,
    highlightsOn,
  });

  function singleBlocker(): string {
    if (products.length === 0) return "No products loaded. Upload a product file on Ingestion, or load the sample.";
    if (!vpn.trim()) return "Enter a VPN, then click Generate.";
    if (!findProductByPart(products, vpn)) {
      const examples = products.slice(0, 3).map((item) => item.vpn).join(", ");
      return `VPN “${vpn.trim()}” was not found in the ${products.length} loaded product${products.length === 1 ? "" : "s"}. Loaded VPNs include ${examples}.`;
    }
    if (preset.items.length === 0) return `No preset for “${category}”. Add attributes or keywords, or load a preset format, then click Generate.`;
    return "";
  }

  function reveal(which: "single" | "bulk") {
    scrollTarget.current = which;
  }

  useEffect(() => {
    if (scrollTarget.current !== "single") return;
    const node = singleResultsRef.current;
    node?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (singleRun === "loading") return;
    scrollTarget.current = null;
    node?.focus({ preventScroll: true });
  }, [singleRun, singleResult, singleError]);

  useEffect(() => {
    if (scrollTarget.current !== "bulk") return;
    const node = bulkResultsRef.current;
    node?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (bulkRun === "loading") return;
    scrollTarget.current = null;
    node?.focus({ preventScroll: true });
  }, [bulkRun, bulkRows, bulkError]);

  function generateSingle() {
    const problem = singleBlocker();
    if (problem) {
      setSingleResult(null);
      setSingleError(problem);
      setSingleRun("error");
      reveal("single");
      return;
    }
    setSingleRun("loading");
    setSingleError("");
    reveal("single");
    window.setTimeout(() => {
      const product = findProductByPart(products, vpn);
      if (!product) {
        setSingleError(singleBlocker() || "VPN was not found.");
        setSingleRun("error");
        return;
      }
      if (product.category) setCategory(product.category);
      const existingIndex = createCollisionIndex(titles);
      setSingleResult(generateTitle({
        marketplace,
        customLimits: { title: customTitle, highlights: customHighlights, highlightsOn: marketplace === "custom" ? highlightsOn : undefined },
        product: { ...product, brand: listingBrand(previewBrand || product.brand) },
        fitment: fitmentIndex.forProduct(product),
        vehicles,
        preset: presetForProduct(product),
        fitmentMode: "specific",
        fitmentLoaded: fitment.length > 0,
        checkedAttributes: checked,
        existingTitles: titles,
        batchTitles: [],
      }, existingIndex));
      setSingleStamp(singleStampNow);
      setSingleRun("ready");
    }, 50);
  }

  async function persist(kind: Kind | "presets", rows: unknown, mode: "replace" | "append"): Promise<string | null> {
    if (!configured) return null;
    const result = await writeTitleDataset(kind, rows, mode);
    return result.ok ? null : result.error;
  }

  async function copyText(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      return;
    } catch {
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      setCopied(ok ? label : `${label} failed`);
    }
  }

  async function onUpload(kind: Kind, file: File) {
    try {
      const sheets = await sheetsFromFile(file);
      const parsed = kind === "products" ? parseProductMatrix((pickProductSheet(sheets) || sheets[0]).matrix)
        : kind === "fitment" ? (sheets.length > 1 ? parseFitmentWorkbook(sheets) : parseFitmentMatrix(sheets[0]?.matrix || []))
        : kind === "vehicles" ? parseVehicleMatrix(sheets[0]?.matrix || [])
        : sheets.length > 1 ? parseTitleWorkbook(sheets, file.name) : parseTitleMatrix(sheets[0]?.matrix || [], { filename: file.name });
      setPending({ kind, rows: parsed.rows, invalid: parsed.invalid, notes: parsed.notes, label: file.name });
      if (parsed.notes.length) setMessage(parsed.notes.join(" "));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not read that file");
    }
  }

  async function commit(mode: "replace" | "append" | "keep-dropped") {
    if (!pending) return;
    if (pending.rows.length === 0) {
      setMessage(pending.notes.join(" ") || "Nothing to save.");
      return;
    }
    const apply = <T,>(current: T[]) => (mode === "append" ? [...current, ...(pending.rows as T[])] : pending.rows as T[]);
    let error: string | null = null;
    let savedCount = pending.rows.length;
    if (pending.kind === "products") {
      const next = apply(products);
      setProducts(next);
      setCategory((current) => categoryWithProducts(next, current));
      error = await persist("products", next, "replace");
    } else if (pending.kind === "fitment") {
      const incoming = pending.rows as FitmentUpload[];
      const dropped = mode === "append" ? [] : droppedFitmentParts(fitment, incoming);
      const next = mode === "keep-dropped" ? keepDroppedFitment(fitment, incoming, dropped) : apply(fitment);
      savedCount = next.length;
      setFitment(next);
      error = await persist("fitment", next, "replace");
    } else if (pending.kind === "vehicles") {
      const next = apply(vehicles);
      setVehicles(next);
      error = await persist("vehicles", next, "replace");
    } else {
      const next = apply(titles);
      setTitles(next);
      error = await persist("titles", next, "replace");
    }
    const notice = commitNotice(mode, savedCount, pending.kind, !error, Boolean(configured));
    setMessage(notice || `${error} The rows are in this session only.`);
    setPending(null);
  }

  function loadSample() {
    const sample = sampleBundle();
    setProducts(sample.products);
    setFitment(sample.fitment);
    setVehicles(sample.vehicles);
    setTitles(sample.titles);
    setPresets(sample.presets);
    setFormats(exampleFormats());
    setCategory("Wheel Skins");
    setVpn("WS17");
    setChecked(["Size", "Style", "Color", "Pack", "Radial size"]);
    setSection("generate");
    setMessage("Sample Wheel Skins loaded in this session. WS18 collides with every Fuel Rider variant.");
  }

  async function savePresetFile(nextPresets: TitlePreset[], nextFormats: PresetFormat[]) {
    setPresets(nextPresets);
    setFormats(nextFormats);
    const error = await persist("presets", { presets: nextPresets, formats: nextFormats }, "replace");
    if (error) setMessage(`${error} The preset is in this session only.`);
  }

  function updatePreset(next: TitlePreset) {
    const rest = presets.filter((item) => item.category.toLowerCase() !== next.category.toLowerCase());
    savePresetFile([...rest, next], formats);
  }

  async function generateBulk() {
    if (products.length === 0) {
      setBulkRows([]);
      setBulkNotice("");
      setBulkError("No products loaded. Upload a product file on Ingestion, or load the sample.");
      setBulkRun("error");
      reveal("bulk");
      return;
    }
    if (!bulkFile) {
      setBulkError("Choose a request sheet, then click Generate.");
      setBulkRun("error");
      reveal("bulk");
      return;
    }
    setBulkRun("loading");
    setBulkError("");
    setBulkNotice("");
    reveal("bulk");
    let matrix: string[][];
    try {
      matrix = await matrixFromFile(bulkFile);
    } catch (error) {
      setBulkRows([]);
      setBulkError(error instanceof Error ? error.message : "Could not read that file.");
      setBulkRun("error");
      return;
    }
    const parsed = parseBulkMatrix(matrix);
    if (parsed.rows.length === 0) {
      setBulkRows([]);
      setBulkError(parsed.notes.join(" ") || "The sheet has no request rows to generate.");
      setBulkRun("error");
      return;
    }
    const batch: ExistingTitle[] = [];
    const existingIndex = createCollisionIndex(titles);
    let missingVpn = 0;
    let missingPreset = 0;
    const output: Record<string, string>[] = [];
    for (let index = 0; index < parsed.rows.length; index += 1) {
      if (index > 0 && index % 250 === 0) await new Promise((resolve) => window.setTimeout(resolve, 0));
      const row = parsed.rows[index];
      const product = findProductByPart(products, row.vpn);
      const rowFitment = product ? fitmentIndex.forProduct(product) : [];
      const rowCategory = product?.category || category;
      const savedRow = presets.find((item) => item.category.toLowerCase() === rowCategory.toLowerCase());
      const rowPreset = savedRow && !isThinFallback(savedRow) ? savedRow : defaultPreset(rowCategory, attributeColumns(products, rowCategory));
      if (!product) missingVpn += 1;
      if (product && rowPreset.items.length === 0) missingPreset += 1;
      const result = !product
        ? { status: "No data" as const, title: "", highlights: "", notes: "VPN not found", output: "VPN not found", variants: [], placement: [] }
        : rowPreset.items.length === 0
        ? { status: "No data" as const, title: "", highlights: "", notes: "Missing preset", output: "Missing preset", variants: [], placement: [] }
        : generateTitle({
          marketplace: marketId(row.marketplace),
          customLimits: { title: customTitle, highlights: customHighlights, highlightsOn: marketId(row.marketplace) === "custom" ? highlightsOn : undefined },
          product: { ...product, brand: listingBrand(row.brand || previewBrand || product.brand) },
          fitment: rowFitment,
          vehicles,
          preset: rowPreset,
          fitmentMode: row.fitmentMode,
          fitmentLoaded: fitment.length > 0,
          specificExplicit: row.specificExplicit === true,
          checkedAttributes: checkedForBulk(category, product?.category || "", checked, attributeColumns(products, product?.category || category)),
          existingTitles: titles,
          batchTitles: batch,
        }, existingIndex);
      if (result.title) batch.push({ brand: row.brand || previewBrand || product?.brand || "", sku: row.sku || row.vpn, marketplace: row.marketplace, title: result.title });
      const flags = result.notes;
      output.push({
        "Output (characters)": result.output,
        Marketplace: row.marketplace,
        Brand: row.brand || previewBrand || product?.brand || "",
        "Marketplace SKU": row.sku,
        VPN: row.vpn,
        Fitment: row.fitmentMode === "universal" || result.notes.includes("No fitment found") ? "Universal" : "Specific",
        Title: result.title,
        Highlights: result.highlights,
        Notes: flags,
      });
    }
    const notes = [
      parsed.notes.join(" "),
      parsed.invalid ? `${parsed.invalid} request row${parsed.invalid === 1 ? "" : "s"} skipped.` : "",
      missingVpn ? `${missingVpn} row${missingVpn === 1 ? "" : "s"} use a VPN that is not in the loaded products.` : "",
      missingPreset ? `${missingPreset} row${missingPreset === 1 ? "" : "s"} have no preset items.` : "",
    ].filter(Boolean).join(" ");
    setBulkNotice(notes);
    setBulkRows(output);
    setBulkRun("ready");
  }

  const [pairs, setPairs] = useState<{ left: TitleUpload; right: TitleUpload }[]>([]);
  const [pairsReady, setPairsReady] = useState(false);
  useEffect(() => {
    if (section !== "dupes") return;
    let cancel = false;
    const handle = window.setTimeout(() => {
      const found = crossBrandDuplicatePairs(titles);
      if (cancel) return;
      setPairs(found);
      setPairsReady(true);
    }, 0);
    return () => { cancel = true; window.clearTimeout(handle); };
  }, [section, titles]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Title Generator</h2>
        <p className="mt-1 text-sm text-slate-500">Build marketplace titles from product attributes and SEMA fitment, without repeating another brand&apos;s title.</p>
      </div>
      {configured && bucket ? <p className="text-xs text-slate-500">Stored in bucket {bucket}, under {prefix}. Files are read on the server. This screen does not publish links.</p> : null}
      {configured === false ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
          Data bucket not configured. Title storage uses the existing B2_DATA_BUCKET, B2_DATA_KEY_ID, and B2_DATA_APP_KEY. Files stay under title-data/ and are only read through the server. The generator still runs on a sample or files uploaded in this session.
          <button type="button" className="ml-3 font-semibold underline" onClick={loadSample}>Load sample</button>
        </div>
      ) : null}
      {message ? <p className="text-sm text-slate-600">{message}</p> : null}
      <p className="text-sm text-slate-600">{products.length.toLocaleString()} products · {fitment.length.toLocaleString()} fitment rows · {vehicles.length.toLocaleString()} vehicles · {titles.length.toLocaleString()} existing titles</p>
      <div className="flex flex-wrap gap-2">
        {(["ingest", "generate", "titles", "dupes"] as const).map((id) => (
          <button key={id} type="button" onClick={() => { if (id === "dupes") setPairsReady(false); setSection(id); }} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${section === id ? "bg-blue-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
            {id === "ingest" ? "Ingestion" : id === "generate" ? "Generator" : id === "titles" ? "Existing titles" : "Duplicates"}
          </button>
        ))}
      </div>

      {section === "ingest" ? (
        <div className="grid gap-4 lg:grid-cols-3">
          {([
            ["products", "Product rows", "VPN, brand, category, and attribute columns"],
            ["fitment", "SEMA fitment", "Part, make, model, trim, years"],
            ["vehicles", "ACES vehicles", "Year, Make, Model, VehicleType, BodyType"],
          ] as const).map(([kind, title, help]) => (
            <Card key={kind} className="space-y-3 p-5">
              <h3 className="font-semibold text-slate-800">{title}</h3>
              <p className="text-xs text-slate-500">{help}</p>
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white">
                  <UploadCloud className="h-4 w-4" /> Upload CSV/XLSX
                  <input id={`${kind}-file`} type="file" accept=".csv,.xlsx,.xls,text/csv" className="hidden" onChange={(event) => takeFile(event, (file) => void onUpload(kind, file))} />
                </label>
                <Button variant="outline" onClick={() => downloadTemplate(kind)}><Download className="mr-2 h-4 w-4" /> Download CSV template</Button>
              </div>
              <p className="text-xs text-slate-500">{kind === "products" ? products.length : kind === "fitment" ? fitment.length : vehicles.length} stored</p>
            </Card>
          ))}
          {pending ? (
            <Card className="space-y-3 p-5 lg:col-span-3">
              <h3 className="font-semibold text-slate-800">Preview {pending.label}</h3>
              <p className="text-sm text-slate-600">{pending.rows.length} valid rows, {pending.invalid} invalid. {pending.kind === "fitment" ? `${createFitmentIndex(pending.rows as FitmentUpload[], products).unmatched(products).length} rows do not match a product VPN.` : ""} {pending.notes.join(" ")}</p>
              {pending.kind === "fitment" && droppedFitmentParts(fitment, pending.rows as FitmentUpload[]).length > 0 ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">This upload would drop fitment for {droppedFitmentParts(fitment, pending.rows as FitmentUpload[]).length} part{droppedFitmentParts(fitment, pending.rows as FitmentUpload[]).length === 1 ? "" : "s"} that already have it, including {droppedFitmentParts(fitment, pending.rows as FitmentUpload[]).slice(0, 8).join(", ")}. Replace anyway, or keep the existing fitment for those parts.</p>
              ) : null}
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <tbody>
                    {pending.rows.slice(0, 6).map((row, index) => (
                      <tr key={index} className="border-t border-slate-100">
                        <td className="p-2 font-mono text-slate-700">{JSON.stringify(row)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void commit("replace")}>Replace</Button>
                {pending.kind === "fitment" && droppedFitmentParts(fitment, pending.rows as FitmentUpload[]).length > 0 ? (
                  <Button variant="outline" onClick={() => void commit("keep-dropped")}>Keep existing fitment for dropped parts</Button>
                ) : null}
                <Button variant="outline" onClick={() => void commit("append")}>Append</Button>
                <Button variant="secondary" onClick={() => setPending(null)}>Cancel</Button>
              </div>
            </Card>
          ) : null}
        </div>
      ) : null}

      {section === "generate" ? (
        <div className="space-y-4">
          <Card className="space-y-4 p-5">
            <div className="flex flex-wrap gap-3">
              <label className="text-sm text-slate-600">Category
                <input className="mt-1 block rounded-lg border border-slate-300 px-3 py-2" value={category} onChange={(event) => setCategory(event.target.value)} />
              </label>
              <label className="text-sm text-slate-600">Marketplace
                <select className="mt-1 block rounded-lg border border-slate-300 px-3 py-2" value={marketplace} onChange={(event) => setMarketplace(event.target.value as MarketplaceId)}>
                  {MARKETPLACES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </label>
              {marketplace === "custom" ? (
                <>
                  <label className="text-sm text-slate-600">Title limit
                    <input type="number" className="mt-1 block w-24 rounded-lg border border-slate-300 px-3 py-2" value={customTitle} onChange={(event) => setCustomTitle(Number(event.target.value))} />
                  </label>
                  <label className="mt-6 flex items-center gap-2 text-sm text-slate-600">
                    <input type="checkbox" checked={highlightsOn} onChange={(event) => setHighlightsOn(event.target.checked)} /> Highlights
                  </label>
                  <label className="text-sm text-slate-600">Highlights limit
                    <input type="number" className="mt-1 block w-24 rounded-lg border border-slate-300 px-3 py-2" value={customHighlights} onChange={(event) => setCustomHighlights(Number(event.target.value))} />
                  </label>
                </>
              ) : null}
            </div>
            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-end">
              <label className="min-w-0 flex-1 text-sm font-medium text-slate-800" htmlFor="gen-vpn">VPN
                <input id="gen-vpn" className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal" value={vpn} onChange={(event) => setVpn(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); generateSingle(); } }} />
              </label>
              <button type="button" onClick={generateSingle} disabled={singleRun === "loading"} className="rounded-lg bg-blue-600 px-6 py-2.5 text-base font-semibold text-white disabled:opacity-60">
                {singleRun === "loading" ? "Generating…" : "Generate"}
              </button>
            </div>
            <div ref={singleResultsRef} tabIndex={-1} aria-live="polite" className="scroll-mt-24 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
              {singleRun === "loading" ? <p className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-800" role="status">Generating the title…</p> : null}
              {singleRun === "error" ? <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800" role="alert">{singleError}</p> : null}
              {singleRun === "idle" && singleBlocker() ? <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950" role="status">{singleBlocker()}</p> : null}
              {singleRun === "idle" && !singleBlocker() ? <p className="text-sm text-slate-500">Click Generate to build the title and highlights for this VPN.</p> : null}
              {singleRun === "ready" && singleResult ? (
                <div className="rounded-xl border border-blue-200 bg-white p-4 text-sm shadow-sm">
                  {singleStamp !== singleStampNow ? <p className="mb-3 text-xs font-medium text-amber-800">The preset or VPN changed. Click Generate to update this result.</p> : null}
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Title</p>
                    <button type="button" className="text-xs font-semibold text-blue-700" onClick={() => void copyText("title", singleResult.title)}>{copied === "title" ? "Copied" : copied === "title failed" ? "Copy failed" : "Copy"}</button>
                  </div>
                  <p className="mt-1 font-medium text-slate-900">{singleResult.title || "—"}</p>
                  <p className="mt-1 text-slate-500">{singleResult.title.length}/{limits.title || "no limit"} title characters</p>
                  {marketplace === "amazon" || (marketplace === "custom" && highlightsOn) ? (
                    <>
                      <div className="mt-3 flex items-center justify-between gap-3">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Highlights</p>
                        <button type="button" className="text-xs font-semibold text-blue-700" onClick={() => void copyText("highlights", singleResult.highlights)}>{copied === "highlights" ? "Copied" : copied === "highlights failed" ? "Copy failed" : "Copy"}</button>
                      </div>
                      <p className="mt-1 text-slate-800">{singleResult.highlights || highlightsReason(marketplace, highlightsOn, singleResult.highlights)}</p>
                      <p className="mt-1 text-slate-500">{singleResult.highlights.length}/{marketplace === "amazon" ? limits.highlights : customHighlights || "no limit"} highlight characters</p>
                    </>
                  ) : <p className="mt-3 text-slate-500">{highlightsReason(marketplace, highlightsOn, "")}</p>}
                  {singleResult.notes.includes("No fitment found") ? <p className="mt-2 text-sm text-amber-900">{singleResult.notes.split(" No fitment found")[0] === singleResult.notes ? singleResult.notes : "No fitment found, so this title uses Universal Fit."}</p> : null}
                  {singleResult.notes.replace("No fitment found, so this title uses Universal Fit.", "").trim() ? <p className="mt-2 font-medium text-red-700">{singleResult.notes.replace("No fitment found, so this title uses Universal Fit.", "").trim()}</p> : null}
                </div>
              ) : null}
            </div>
            <PresetEditor
              preset={preset}
              onChange={updatePreset}
              columns={columns}
              preview={(() => { const product = findProductByPart(products, vpn); return product ? { ...product, attributes: enrichAttributes(product) } : undefined; })()}
              hasFitment={(() => { const product = findProductByPart(products, vpn); return product ? fitmentIndex.forProduct(product).length > 0 : false; })()}
              hasVehicles={vehicles.length > 0}
              placement={preview?.placement || []}
              formats={formats}
              onFormats={(next) => savePresetFile(presets, next)}
              brand={previewBrand}
              onBrand={setPreviewBrand}
              vehicleType={previewVehicleType(fitment, vehicles, vpn, products)}
            />
          </Card>
          <Card className="space-y-3 p-5">
            <h3 className="font-semibold text-slate-800">Bulk requests</h3>
            <p className="text-xs text-slate-500">Columns: Marketplace, Brand, Marketplace SKU, VPN, Fitment Specific/Universal. A blank Brand uses the Brand name above.</p>
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800">
                <UploadCloud className="h-4 w-4" /> {bulkFile ? bulkFile.name : "Choose request sheet"}
                <input id="bulk-request-file" type="file" accept=".csv,.xlsx,.xls,text/csv" className="hidden" onChange={(event) => {
                  const file = event.target.files?.[0] || null;
                  event.target.value = "";
                  setBulkFile(file);
                  setBulkRun("idle");
                  setBulkError("");
                  setBulkNotice("");
                  setBulkRows([]);
                }} />
              </label>
              <Button variant="outline" onClick={() => downloadTemplate("bulk")}><Download className="mr-2 h-4 w-4" /> Download CSV template</Button>
              <button type="button" onClick={() => void generateBulk()} disabled={bulkRun === "loading"} className="rounded-lg bg-blue-600 px-6 py-2.5 text-base font-semibold text-white disabled:opacity-60">
                {bulkRun === "loading" ? "Generating…" : "Generate"}
              </button>
            </div>
            <div ref={bulkResultsRef} tabIndex={-1} aria-live="polite" className="scroll-mt-24 space-y-3 outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
              {bulkRun === "loading" ? <p className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-800" role="status">Generating titles…</p> : null}
              {bulkRun === "error" ? <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800" role="alert">{bulkError}</p> : null}
              {bulkRun === "idle" ? <p className="text-sm text-slate-500">{bulkFile ? `${bulkFile.name} is ready. Click Generate to build the titles.` : "Choose a request sheet, then click Generate. Results show up here."}</p> : null}
              {bulkRun === "ready" && bulkNotice ? <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950" role="status">{bulkNotice}</p> : null}
              {bulkRun === "ready" && bulkRows.length > 0 ? (
                <>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={() => downloadCsv("title-generator.csv", bulkRows)}><Download className="mr-2 h-4 w-4" /> CSV</Button>
                    <Button variant="outline" onClick={() => void downloadXlsx("title-generator.xlsx", bulkRows)}><FileSpreadsheet className="mr-2 h-4 w-4" /> XLSX</Button>
                  </div>
                  {bulkPreview(bulkRows).hidden > 0 ? <p className="text-sm text-slate-600">Showing the first {BULK_PREVIEW_LIMIT.toLocaleString()} of {bulkRows.length.toLocaleString()} rows. The CSV and XLSX downloads include every row.</p> : null}
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full min-w-[760px] text-left text-xs">
                      <thead className="bg-slate-50"><tr>{Object.keys(bulkRows[0]).map((header) => <th key={header} className="p-2">{header}</th>)}</tr></thead>
                      <tbody>
                        {bulkPreview(bulkRows).shown.map((row, index) => (
                          <tr key={index} className="border-t border-slate-100">
                            {Object.entries(row).map(([key, value]) => <td key={key} className={`p-2 ${value.startsWith("Duplicate") || value.includes("Missing") || value.includes("No data") || value.includes("Mandatory") || value.includes("not found") ? "font-semibold text-red-700" : "text-slate-700"}`}>{value}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : null}
            </div>
          </Card>
        </div>
      ) : null}

      {section === "titles" ? (
        <Card className="space-y-3 p-5">
          <h3 className="font-semibold text-slate-800">Existing titles</h3>
          <p className="text-sm text-slate-500">OxGord, Fuel Rider, MotorUP America, and Cabrillo are checked against each other. Same-brand titles are allowed. Upload the multi-tab title workbook, a brand tab CSV, or the Dynamic Sheet export. Live titles are imported; Proposed columns are ignored.</p>
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white">
              <UploadCloud className="h-4 w-4" /> Upload titles CSV/XLSX
              <input id="titles-file" type="file" accept=".csv,.xlsx,.xls,text/csv" className="hidden" onChange={(event) => takeFile(event, (file) => void onUpload("titles", file))} />
            </label>
            <Button variant="outline" onClick={() => downloadTemplate("titles")}><Download className="mr-2 h-4 w-4" /> Download CSV template</Button>
          </div>
          <p className="text-xs text-slate-500">{titles.length} stored</p>
          {pending?.kind === "titles" ? (
            <div className="space-y-2">
              <p className="text-sm">{pending.rows.length} valid, {pending.invalid} invalid. {pending.notes.join(" ")}</p>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <tbody>
                    {pending.rows.slice(0, 6).map((row, index) => (
                      <tr key={index} className="border-t border-slate-100">
                        <td className="p-2 font-mono text-slate-700">{JSON.stringify(row)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex gap-2">
                <Button onClick={() => void commit("replace")}>Replace</Button>
                <Button variant="outline" onClick={() => void commit("append")}>Append</Button>
              </div>
            </div>
          ) : null}
        </Card>
      ) : null}

      {section === "dupes" ? (
        <Card className="space-y-3 p-5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-semibold text-slate-800">Cross-brand duplicates</h3>
            <Button variant="outline" onClick={() => downloadCsv("title-duplicates.csv", pairs.map((pair) => ({
              brand_a: pair.left.brand, sku_a: pair.left.sku, title_a: pair.left.title,
              brand_b: pair.right.brand, sku_b: pair.right.sku, title_b: pair.right.title,
            })))}>Export</Button>
          </div>
          <p className="text-sm text-slate-500">{pairsReady ? (pairs.length === 1 ? "1 pair" : `${pairs.length} pairs`) : `Checking ${titles.length.toLocaleString()} titles…`}</p>
          {pairsReady ? <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <tbody>
                {pairs.slice(0, 50).map((pair, index) => (
                  <tr key={index} className="border-t border-slate-100">
                    <td className="p-2 font-medium text-slate-800">{pair.left.brand} {pair.left.sku}</td>
                    <td className="p-2 text-slate-600">{pair.left.title}</td>
                    <td className="p-2 font-medium text-slate-800">{pair.right.brand} {pair.right.sku}</td>
                    <td className="p-2 text-slate-600">{pair.right.title}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div> : null}
        </Card>
      ) : null}
    </div>
  );
}
