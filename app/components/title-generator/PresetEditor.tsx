"use client";

import React from "react";
import type { PresetFormat, PresetItem, ProductRow, TitlePreset } from "../../../lib/title-engine/types";
import { isSizeSource, UNIT_CHOICES } from "../../../lib/title-engine/units";

const BRANDS = ["OxGord", "Fuel Rider", "MotorUP America", "Cabrillo"];
const KINDS = [
  { id: "T" as const, label: "Mandatory for Title" },
  { id: "TH" as const, label: "Mandatory Title + Highlight" },
  { id: "O" as const, label: "Optional" },
];

const SUGGESTED = [
  { needs: ["sys:radial"], text: "for {Radial size} {Vehicle type} Wheels|for {Radial size} Wheels" },
  { needs: ["v:Wheel Diameter (in)"], text: "Fits {Wheel Diameter (in)} Inch {Vehicle type} Wheels|Fits {Wheel Diameter (in)} Inch Wheels" },
  { needs: ["v:Mounting / Installation Type"], text: "Easy {Mounting / Installation Type} Installation, No Tools Required|Easy {Mounting / Installation Type} Installation" },
  { needs: ["v:Material"], text: "Made of Durable {Material}|{Material} Construction" },
  { needs: ["v:Color", "v:Finish"], text: "{Color} {Finish} Finish|{Color} Finish" },
];

type Placement = { id: string; where: "title" | "hl" | "skip" };

type Props = {
  preset: TitlePreset;
  onChange: (next: TitlePreset) => void;
  columns: string[];
  preview?: ProductRow;
  hasFitment: boolean;
  hasVehicles: boolean;
  placement: Placement[];
  formats: PresetFormat[];
  onFormats: (next: PresetFormat[]) => void;
  brand: string;
  onBrand: (brand: string) => void;
  vehicleType?: string;
};

function rankLabel(kind: PresetItem["kind"], index: number): string {
  const prefix = kind === "T" ? "T" : kind === "TH" ? "TH" : "O";
  return `${prefix}${index + 1}`;
}

const CATALOG_LABEL: Record<string, string> = {
  "gen:brand": "Brand name",
  "gen:ptype": "Part type (SEMA)",
  "gen:fit": "Fitment",
  "gen:vtype": "Vehicle type",
  "gen:univ": "Universal fit",
  "v:Wheel Diameter (in)": "Size",
  "v:Color": "Color",
  "v:Finish": "Finish",
  "v:Material": "Material",
  "v:Quantity (Set Of)": "Pack",
  "v:Mounting / Installation Type": "Mounting",
  "sys:radial": "Radial size",
  "sys:cat": "Category",
};

function chipName(item: PresetItem): string {
  if (item.source.startsWith("kw:")) {
    const text = item.text || "";
    const shown = text.length > 34 ? `${text.slice(0, 33)}…` : text;
    return shown ? `“${shown}”` : "Keyword";
  }
  return CATALOG_LABEL[item.source] || item.label;
}

export function exampleFormats(): PresetFormat[] {
  const items: PresetItem[] = [
    { id: "ex-brand", label: "Brand name", kind: "T", source: "gen:brand", format: "{v}" },
    { id: "ex-ptype", label: "Part type (SEMA)", kind: "T", source: "gen:ptype", format: "{v}" },
    { id: "ex-color", label: "Color", kind: "T", source: "v:Color", format: "{v}" },
    { id: "ex-mount", label: "Mounting / Installation Type", kind: "T", source: "v:Mounting / Installation Type", format: "{v}" },
    { id: "ex-qty", label: "Quantity (Set Of)", kind: "TH", source: "v:Quantity (Set Of)", format: "{n} Pc|{n}-Pack" },
    { id: "ex-fit", label: "Fitment", kind: "TH", source: "gen:fit", fitWords: ["for", "Compatible with"] },
    { id: "ex-mat", label: "Material", kind: "TH", source: "v:Material", format: "{v}" },
    { id: "ex-finish", label: "Finish", kind: "TH", source: "v:Finish", format: "{v}" },
    { id: "ex-vtype", label: "Vehicle type", kind: "TH", source: "gen:vtype", format: "{v}" },
    { id: "ex-series", label: "Wheel Series", kind: "O", source: "attr:Wheel Series", format: "{v}" },
    { id: "ex-radial", label: "Radial size", kind: "O", source: "sys:radial", format: "{v}" },
    { id: "ex-desc", label: "Description", kind: "O", source: "attr:Description", format: "{v}" },
  ];
  return [
    { name: "Hubcaps, Impostors, Wheel Simulators -Fuel Rider", items },
    { name: "Hubcaps, Impostors, Wheel Simulators -OxGord", items: items.map((item) => ({ ...item })) },
  ];
}

function UnitField({ item, onUnit }: { item: PresetItem; onUnit: (unit: string) => void }) {
  const current = item.unit?.trim() ? item.unit.trim() : (isSizeSource(item.source) ? "inch" : "none");
  const known = (UNIT_CHOICES as readonly string[]).includes(current);
  const [custom, setCustom] = React.useState(!known);
  return (
    <label className="flex items-center gap-1 text-xs text-slate-600">
      Unit
      <select aria-label={`${item.label} unit`} className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm" value={custom || !known ? "custom" : current} onChange={(event) => {
        if (event.target.value === "custom") { setCustom(true); return; }
        setCustom(false);
        onUnit(event.target.value);
      }}>
        {UNIT_CHOICES.map((choice) => <option key={choice} value={choice}>{choice}</option>)}
        <option value="custom">Type a unit…</option>
      </select>
      {custom || !known ? <input aria-label={`${item.label} custom unit`} className="w-24 rounded-lg border border-slate-300 px-2 py-2 text-sm" value={known ? "" : item.unit || ""} placeholder="unit" onChange={(event) => onUnit(event.target.value)} /> : null}
    </label>
  );
}

function columnValue(preview: ProductRow | undefined, names: string[]): string {
  if (!preview) return "";
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  for (const [key, value] of Object.entries(preview.attributes)) {
    if (wanted.has(key.toLowerCase()) && value.trim()) return value.trim();
  }
  return "";
}

function fillExample(template: string, preview: ProductRow | undefined, vehicleType: string): string {
  const first = template.split("|")[0];
  return first.replace(/\{([^}]+)\}/g, (_match, name: string) => {
    const lower = name.trim().toLowerCase();
    if (lower === "vehicle type") return vehicleType || "Truck";
    if (lower.includes("radial")) return columnValue(preview, ["radial size", "radial"]) || "R16";
    if (lower.includes("diameter") || lower === "size") return (columnValue(preview, ["size", "wheel diameter", "wheel diameter (in)", "wheel size", "diameter", "rim size"]) || "16").replace(/"$/, "");
    if (lower.includes("mount")) return columnValue(preview, ["mounting", "style", "installation"]) || "Snap-On";
    if (lower === "material") return columnValue(preview, ["material"]) || "ABS Plastic";
    if (lower === "color") return columnValue(preview, ["color", "color/finish"]) || "Silver";
    if (lower === "finish") return columnValue(preview, ["finish", "color/finish"]) || "Chrome Plated";
    return "";
  }).replace(/\s+/g, " ").trim();
}

export function availableAttributes(columns: string[]): { source: string; label: string }[] {
  const known: Record<string, { source: string; label: string }> = {
    size: { source: "v:Wheel Diameter (in)", label: "Size" },
    diameter: { source: "v:Wheel Diameter (in)", label: "Size" },
    "rim size": { source: "v:Wheel Diameter (in)", label: "Size" },
    "rim diameter": { source: "v:Wheel Diameter (in)", label: "Size" },
    "wheel diameter": { source: "v:Wheel Diameter (in)", label: "Size" },
    "wheel diameter (in)": { source: "v:Wheel Diameter (in)", label: "Size" },
    "wheel size": { source: "v:Wheel Diameter (in)", label: "Size" },
    color: { source: "v:Color", label: "Color" },
    "color/finish": { source: "v:Color", label: "Color" },
    finish: { source: "v:Finish", label: "Finish" },
    material: { source: "v:Material", label: "Material" },
    pack: { source: "v:Quantity (Set Of)", label: "Pack" },
    quantity: { source: "v:Quantity (Set Of)", label: "Pack" },
    "quantity (set of)": { source: "v:Quantity (Set Of)", label: "Pack" },
    "number of pieces": { source: "v:Quantity (Set Of)", label: "Pack" },
    mounting: { source: "v:Mounting / Installation Type", label: "Mounting" },
    "mounting / installation type": { source: "v:Mounting / Installation Type", label: "Mounting" },
    style: { source: "v:Mounting / Installation Type", label: "Mounting" },
    "radial size": { source: "sys:radial", label: "Radial size" },
    description: { source: "attr:Description", label: "Description" },
    category: { source: "sys:cat", label: "Category" },
    "wheel series": { source: "attr:Wheel Series", label: "Wheel Series" },
    "part type": { source: "gen:ptype", label: "Part type (SEMA)" },
  };
  const specials = [
    { source: "gen:brand", label: "Brand name" },
    { source: "gen:ptype", label: "Part type (SEMA)" },
    { source: "gen:fit", label: "Fitment" },
    { source: "gen:vtype", label: "Vehicle type" },
  ];
  const fromColumns = columns.map((column) => known[column.trim().toLowerCase()] || { source: `attr:${column}`, label: column });
  const seen = new Set<string>();
  return [...specials, ...fromColumns].filter((item) => {
    if (seen.has(item.source)) return false;
    seen.add(item.source);
    return true;
  });
}

export default function PresetEditor({ preset, onChange, columns, preview, hasFitment, hasVehicles, placement, formats, onFormats, brand, onBrand, vehicleType = "" }: Props) {
  const dragFrom = React.useRef<number | null>(null);
  const idSeq = React.useRef(0);
  function nextId(prefix: string) {
    idSeq.current += 1;
    return `${prefix}-${idSeq.current}`;
  }
  const [editing, setEditing] = React.useState<string | null>(null);
  const [keyword, setKeyword] = React.useState("");
  const [formatName, setFormatName] = React.useState("");
  const [armedDelete, setArmedDelete] = React.useState("");
  const [activeFormat, setActiveFormat] = React.useState("");
  const [otherBrand, setOtherBrand] = React.useState(!BRANDS.includes(brand));
  const placed = new Map(placement.map((item) => [item.id, item.where]));

  function commit(items: PresetItem[]) {
    onChange({ ...preset, items });
  }

  function move(from: number, to: number, kind: PresetItem["kind"]) {
    if (from < 0 || from >= preset.items.length) return;
    const items = [...preset.items];
    const [moved] = items.splice(from, 1);
    const next = { ...moved, kind };
    const index = Math.max(0, Math.min(to > from ? to - 1 : to, items.length));
    items.splice(index, 0, next);
    commit(items);
  }

  function addItem(partial: Omit<PresetItem, "id">) {
    commit([...preset.items, { ...partial, id: nextId(partial.source) }]);
  }

  function addKeyword(kind: PresetItem["kind"]) {
    const text = keyword.trim();
    if (!text) return;
    addItem({ label: "Keyword", kind, source: nextId("kw:"), text });
    setKeyword("");
  }

  function hasData(item: PresetItem): boolean {
    if (item.source.startsWith("kw:")) return true;
    if (item.source === "gen:brand" || item.source === "brand") return Boolean(brand.trim());
    if (item.source === "gen:fit" || item.source === "fitment") return hasFitment;
    if (item.source === "gen:vtype") return hasVehicles;
    if (item.source === "gen:univ") return true;
    if (item.source === "gen:ptype" || item.source === "sys:cat") return Boolean(preview?.category || columnValue(preview, ["category", "part type"]));
    if (!preview) return false;
    const known: Record<string, string[]> = {
      "v:Wheel Diameter (in)": ["size", "diameter", "rim size", "wheel diameter", "wheel diameter (in)", "wheel size"],
      "v:Color": ["color", "color/finish"],
      "v:Finish": ["finish", "color/finish"],
      "v:Material": ["material"],
      "v:Quantity (Set Of)": ["pack", "quantity", "quantity (set of)", "number of pieces"],
      "v:Mounting / Installation Type": ["mounting", "style", "mounting / installation type"],
      "sys:radial": ["radial size", "radial"],
      "sys:cat": ["category"],
      "gen:ptype": ["part type", "category"],
    };
    const names = [item.label, item.source, item.source.replace(/^attr:/, ""), ...(known[item.source] || [])];
    return Boolean(columnValue(preview, names));
  }

  const catalog = new Set(availableAttributes(columns).map((option) => option.source));
  const unused = availableAttributes(columns).filter((option) => !preset.items.some((item) => item.source === option.source));
  const suggestions = SUGGESTED.filter((phrase) => phrase.needs.every((need) => catalog.has(need)) && !preset.items.some((item) => item.text === phrase.text));

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <label htmlFor="gen-brand" className="w-full text-sm font-semibold text-slate-800 sm:w-28">Brand name</label>
        <select id="gen-brand" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:w-52" value={otherBrand ? "__other" : brand} onChange={(event) => {
          if (event.target.value === "__other") { setOtherBrand(true); return; }
          setOtherBrand(false);
          onBrand(event.target.value);
        }}>
          {BRANDS.map((name) => <option key={name} value={name}>{name}</option>)}
          <option value="__other">Other…</option>
        </select>
        {otherBrand ? <input className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm sm:w-52" value={brand} placeholder="Type the brand name" onChange={(event) => onBrand(event.target.value)} /> : null}
        <p className="min-w-0 flex-1 text-xs leading-5 text-slate-500">Used in the Preview and for request rows with a blank Brand column (a Brand typed in the request sheet still wins). Add the “Brand name” attribute below to put it in the title.</p>
      </div>
      {KINDS.map((row) => {
        const chips = preset.items.map((item, index) => ({ item, index })).filter(({ item }) => item.kind === row.id);
        return (
          <div key={row.id} className="flex flex-col gap-2 rounded-lg bg-slate-50 p-2 sm:flex-row sm:items-center" onDragOver={(event) => event.preventDefault()} onDrop={() => {
            const from = dragFrom.current;
            dragFrom.current = null;
            if (from === null) return;
            const last = chips.length ? chips[chips.length - 1].index + 1 : preset.items.length;
            move(from, last, row.id);
          }}>
            <span className="w-full text-[11px] font-extrabold uppercase leading-tight tracking-wide text-slate-500 sm:w-32">{row.label}</span>
            <div className="flex min-w-0 flex-1 flex-wrap gap-2">
              {chips.length === 0 ? <span className="text-xs text-slate-400">Drag a chip here</span> : null}
              {chips.map(({ item, index }, rank) => {
                const where = placed.get(item.id) || "skip";
                return (
                    <span key={item.id} draggable onDragStart={(event) => { dragFrom.current = index; event.dataTransfer?.setData("text/plain", String(index)); if (event.dataTransfer) event.dataTransfer.effectAllowed = "move"; }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
                    event.stopPropagation();
                    const from = dragFrom.current;
                    dragFrom.current = null;
                    if (from === null) return;
                    move(from, index, row.id);
                  }} className={`inline-flex max-w-full items-center gap-1 rounded-full border bg-white py-1 pl-2 pr-1 text-sm ${item.kind === "O" ? "border-dashed border-slate-400" : item.kind === "T" ? "border-2 border-blue-600" : "border-blue-600"} ${editing === item.id ? "ring-2 ring-blue-500" : ""} ${hasData(item) ? "" : "opacity-50"}`}>
                    <button type="button" className="inline-flex items-center gap-1" onClick={() => setEditing((current) => current === item.id ? null : item.id)}>
                      <b className={`text-xs ${item.kind === "O" ? "text-slate-500" : "text-blue-700"}`}>{rankLabel(item.kind, rank)}</b>
                      <span className="truncate">{chipName(item)}</span>
                      <span title={where === "title" ? "Title" : where === "hl" ? "Highlights" : "Not used"} className={`inline-block h-2 w-2 rounded-full ${where === "title" ? "bg-blue-600" : where === "hl" ? "bg-slate-500" : "border border-slate-400"}`} />
                    </button>
                    <button type="button" aria-label={`Remove ${chipName(item)}`} className="px-1 text-slate-400 hover:text-red-600" onClick={() => commit(preset.items.filter((entry) => entry.id !== item.id))}>×</button>
                  </span>
                );
              })}
            </div>
          </div>
        );
      })}
      {editing ? (() => {
        const item = preset.items.find((entry) => entry.id === editing);
        if (!item) return null;
        const keywordItem = item.source.startsWith("kw:");
        return (
          <div className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3 sm:flex-row sm:flex-wrap sm:items-center">
            <span className="text-sm font-medium text-slate-800">{chipName(item)}</span>
            {keywordItem ? <input className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" value={item.text || ""} onChange={(event) => commit(preset.items.map((entry) => entry.id === item.id ? { ...entry, text: event.target.value } : entry))} /> : item.source === "gen:fit" ? <span className="text-xs text-slate-500">Fitment is shortened automatically.</span> : <input className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder='Title wording, e.g. {v}"|{v} inch' value={item.format ?? ""} onChange={(event) => commit(preset.items.map((entry) => entry.id === item.id ? { ...entry, format: event.target.value } : entry))} />}
            {item.source !== "gen:fit" ? <input className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Highlights wording" value={item.hlFormat ?? ""} onChange={(event) => commit(preset.items.map((entry) => entry.id === item.id ? { ...entry, hlFormat: event.target.value } : entry))} /> : null}
            {!keywordItem && item.source !== "gen:fit" ? <UnitField item={item} onUnit={(unit) => commit(preset.items.map((entry) => entry.id === item.id ? { ...entry, unit } : entry))} /> : null}
            <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={!!item.highlightsFirst} onChange={(event) => commit(preset.items.map((entry) => entry.id === item.id ? { ...entry, highlightsFirst: event.target.checked } : entry))} /> Highlights first</label>
            <button type="button" className="text-sm text-slate-600" onClick={() => setEditing(null)}>Done</button>
          </div>
        );
      })() : null}
      {unused.length ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">Add attribute</span>
          {unused.map((option) => (
            <button key={option.source} type="button" className="rounded-full border border-dashed border-blue-600 px-3 py-1 text-xs font-medium text-blue-700" onClick={() => addItem({ label: option.label, kind: "O", source: option.source, format: "{v}", unit: isSizeSource(option.source) ? "inch" : undefined })}>+ {option.label}</button>
          ))}
        </div>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row">
        <input className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Add a keyword… e.g. Rim Covers   or   Snap-On|Snap-On Install" value={keyword} onChange={(event) => setKeyword(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addKeyword("TH"); } }} />
        <button type="button" className="rounded-md border border-blue-600 px-3 py-2 text-xs font-bold text-blue-700" onClick={() => addKeyword("T")}>+ Mandatory for Title</button>
        <button type="button" className="rounded-md border border-blue-600 px-3 py-2 text-xs font-bold text-blue-700" onClick={() => addKeyword("TH")}>+ Mandatory Title + Highlight</button>
        <button type="button" className="rounded-md border border-blue-600 px-3 py-2 text-xs font-bold text-blue-700" onClick={() => addKeyword("O")}>+ Optional</button>
      </div>
      {suggestions.length ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">Suggested phrases (joined attributes — click to add as Optional):</span>
          {suggestions.map((phrase) => (
            <button key={phrase.text} type="button" title={phrase.text} className="rounded-full border border-dashed border-blue-600 px-3 py-1 text-xs text-blue-700" onClick={() => addItem({ label: "Keyword", kind: "O", source: nextId("kw:"), text: phrase.text })}>+ {fillExample(phrase.text, preview, vehicleType || "Truck")}</button>
          ))}
        </div>
      ) : null}
      <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
          <strong>Preset formats</strong>
          <span title="Click a format to load its keyword and attribute order. Click × twice to delete." className="cursor-help text-slate-500">ⓘ</span>
          <span className="text-xs text-slate-500">click one to load its keyword + attribute order</span>
        </div>
        <div className="mb-2 flex flex-wrap gap-2">
          {formats.length === 0 ? <span className="text-xs text-slate-500">No preset formats saved yet.</span> : null}
          {formats.map((format) => {
            const active = activeFormat === format.name && JSON.stringify(format.items) === JSON.stringify(preset.items);
            const armed = armedDelete === format.name;
            return (
                <span key={format.name} className={`inline-flex overflow-hidden rounded-full border border-blue-600 shadow-sm ${active ? "bg-blue-600" : "bg-white"}`}>
                <button type="button" className={`px-3 py-1 text-xs font-bold ${active ? "text-white" : "text-blue-700"}`} onClick={() => { onChange({ ...preset, items: format.items.map((item) => ({ ...item })), universalPhrase: format.universalPhrase }); setActiveFormat(format.name); setArmedDelete(""); }}>{format.name}</button>
                <button type="button" className={`border-l border-blue-600 px-2 text-xs ${armed ? "bg-red-600 text-white" : "text-blue-700"}`} onClick={() => {
                  if (!armed) { setArmedDelete(format.name); return; }
                  onFormats(formats.filter((entry) => entry.name !== format.name));
                  setArmedDelete("");
                }}>{armed ? "Delete?" : "×"}</button>
              </span>
            );
          })}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" placeholder="Preset format name, e.g. Wheel Skins – Amazon 75" value={formatName} onChange={(event) => setFormatName(event.target.value)} />
          <button type="button" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white" onClick={() => {
            const name = formatName.trim();
            if (!name || preset.items.length === 0) return;
            const next = formats.filter((format) => format.name !== name);
            next.push({ name, items: preset.items.map((item) => ({ ...item })), universalPhrase: preset.universalPhrase });
            next.sort((a, b) => a.name.localeCompare(b.name));
            onFormats(next);
            setFormatName("");
          }}>Save preset format</button>
        </div>
      </div>
    </div>
  );
}
