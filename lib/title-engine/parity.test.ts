import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import vm from "node:vm";
import { buildInput, referenceBuild, type RefContext, type RefFit, type RefRecipe, type RefRow } from "./reference-build.ts";
import { generateTitle } from "./generate.ts";
import type { GenerateInput } from "./types.ts";

function element() {
  return {
    value: "0", checked: true, style: {}, disabled: false, files: [], innerHTML: "", textContent: "", className: "",
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {}, removeEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    closest() { return null; }, appendChild() {}, remove() {}, click() {},
    setAttribute() {}, getAttribute() { return null; }, hasAttribute() { return false; },
    dataset: {}, focus() {},
  };
}

const context = vm.createContext({
  console, setTimeout, clearTimeout, Map, Set, WeakMap, JSON, Math, Date, RegExp, String, Number, Object, Array, parseInt,
  document: { getElementById: () => element(), querySelector: () => element(), querySelectorAll: () => [], createElement: () => element(), body: element() },
  localStorage: { getItem: () => null, setItem() {} },
  uplWire() {}, queryDb: () => [], db: { run() {}, prepare: () => ({ run() {}, free() {} }) },
  persistDb: async () => {}, uplNeedDb() {},
  hubLvlNorm: (value: string) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, ""),
  fitRange: (from: number, to: number) => { const start = Math.min(+from, +to); const end = Math.max(+from, +to); return start === end ? String(start) : `${start}-${end}`; },
  HUB_VB_SYS: [], hubVbColText: (row: RefRow, key: string) => row?.d?.[key] || "", hubVbColCatalog: () => [],
  FIT: [], hubVlKey: (value: string) => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, ""), fitStrip: (value: string) => value,
  htmlEsc: (value: string) => String(value ?? ""), uplPl: (count: number, word: string) => `${count} ${word}`, uplSay() {},
  HUB_L1: [], usingLiveDb: false, ymdLocal: () => "2026-12-02", hubXlsx: () => ({}),
  URL: { createObjectURL: () => "blob:", revokeObjectURL() {} },
  navigator: { clipboard: { writeText: async () => {} } },
});

vm.runInContext(readFileSync(new URL("../../docs/reference/title-highlights-generator/title_highlights_generator.js", import.meta.url), "utf8"), context);

function original(row: RefRow, recipe: RefRecipe, ctx: RefContext, fit: RefFit | null) {
  context.row = row;
  context.recipe = recipe;
  context.ctx = ctx;
  context.fit = fit;
  return vm.runInContext(`
    VR = new Map();
    for (const row of (fit && fit.d.aces) || []) {
      const key = row.mk + "|" + row.md;
      if (!VR.has(key)) VR.set(key, []);
      VR.get(key).push({ y: row.y, sb: row.sb, st: row.st });
    }
    genFitOf = () => fit;
    genBuild(row, recipe, ctx);
  `, context) as { title: string; hl: string | null };
}

const wheelFit: RefFit = {
  d: {
    veh: [{ make: "Nissan", model: "Frontier", sub: "SV", from: 2025, to: 2026 }],
    aces: [
      { y: 2025, mk: "nissan", md: "frontier", sb: "sv", st: "Truck" },
      { y: 2026, mk: "nissan", md: "frontier", sb: "sv", st: "Truck" },
    ],
  },
};

const wheelRow: RefRow = {
  vpn: "WS17",
  d: {
    "v:Wheel Diameter (in)": "17",
    "v:Mounting / Installation Type": "Snap-On",
    "v:Color": "Black",
    "v:Quantity (Set Of)": "4",
    "sys:radial": "R17",
  },
};

const referenceRecipe: RefRecipe = {
  univ: "Universal Fit",
  items: [
    { key: "gen:brand" },
    { key: "v:Wheel Diameter (in)", fmt: '{v}"|{v} inch', hlFmt: "" },
    { key: "v:Mounting / Installation Type", fmt: "{first}", hlFmt: "" },
    { key: "v:Color", fmt: "", hlFmt: "" },
    { key: "kw:ref-noun", text: "Rim Covers" },
    { key: "gen:fit", words: ["for", "Compatible with"] },
    { key: "v:Quantity (Set Of)", fmt: "{n} Pc|{n}-Pack", hlFmt: "" },
    { key: "kw:ref-hl", where: "hl", text: "Custom Wheel Covers/ Tire Cap for {Radial size} {Vehicle type} Styled/ Alloy Wheels/Rims Only -ABS Plastic Impostor Wheels Skins|Custom Wheel Covers/ Tire Cap for {Radial size} Styled/ Alloy Wheels/Rims Only -ABS Plastic Impostor Wheels Skins|Wheel Covers for {Radial size} Alloy Wheels" },
  ],
};

function limits(market: string): RefContext["lim"] {
  if (market === "Amazon") return { title: 75, hl: 125, hlOn: true };
  if (market === "eBay") return { title: 80, hl: 0, hlOn: false };
  if (market === "Walmart") return { title: 150, hl: 0, hlOn: false };
  return { title: 0, hl: 0, hlOn: true };
}

function compare(name: string, row: RefRow, recipe: RefRecipe, ctx: RefContext, fit: RefFit | null) {
  const left = original(row, recipe, ctx, fit);
  const right = referenceBuild(row, recipe, ctx, fit);
  assert.equal(right.title, left.title, `${name} title`);
  assert.equal(right.hl, left.hl, `${name} highlights`);
}

describe("original highlights parity", () => {
  it("matches the built-in Wheel Skins example on Amazon, eBay, and Walmart", () => {
    for (const market of ["Amazon", "eBay", "Walmart"]) {
      compare(market, wheelRow, referenceRecipe, { market, brand: "OxGord", fit: "Specific", lim: limits(market) }, wheelFit);
    }
    const amazon = referenceBuild(wheelRow, referenceRecipe, { market: "Amazon", brand: "OxGord", fit: "Specific", lim: limits("Amazon") }, wheelFit);
    assert.equal(amazon.title, 'OxGord 17" Snap-On Black Rim Covers for 2025-2026 Nissan Frontier SV 4-Pack');
    assert.equal(amazon.hl, "Custom Wheel Covers/ Tire Cap for R17 Truck Styled/ Alloy Wheels/Rims Only -ABS Plastic Impostor Wheels Skins");
    assert.equal(amazon.hl?.length, 109);
  });

  it("matches Fuel Rider, MotorUp, universal, and an overflowing keyword", () => {
    compare("Fuel Rider", wheelRow, referenceRecipe, { market: "Amazon", brand: "Fuel Rider", fit: "Specific", lim: limits("Amazon") }, wheelFit);
    compare("MotorUp", wheelRow, referenceRecipe, { market: "Amazon", brand: "MotorUp America", fit: "Specific", lim: limits("Amazon") }, wheelFit);
    compare("Cabrillo", wheelRow, referenceRecipe, { market: "Amazon", brand: "Cabrillo", fit: "Specific", lim: limits("Amazon") }, wheelFit);
    compare("universal", wheelRow, referenceRecipe, { market: "Amazon", brand: "OxGord", fit: "Universal", lim: limits("Amazon") }, wheelFit);
    const crowded: RefRecipe = {
      univ: "Universal Fit",
      items: [
        ...referenceRecipe.items,
        { key: "kw:extra", opt: true, text: "Heavy Duty ABS Plastic No Tools Required Direct Fit OEM Style Replacement" },
      ],
    };
    compare("overflow", wheelRow, crowded, { market: "Amazon", brand: "OxGord", fit: "Specific", lim: limits("Amazon") }, wheelFit);
  });

  it("matches the dashboard adapter for the same Wheel Skins row", () => {
    const input: GenerateInput = {
      marketplace: "amazon",
      product: {
        vpn: "WS17",
        brand: "OxGord",
        category: "Wheel Skins",
        attributes: { Size: "17", Style: "Snap-On", Color: "Black", Pack: "4", "Radial size": "R17" },
      },
      fitment: [
        { part: "WS17", make: "Nissan", model: "Frontier", trim: "SV", year: 2025 },
        { part: "WS17", make: "Nissan", model: "Frontier", trim: "SV", year: 2026 },
      ],
      vehicles: [{ year: 2025, make: "Nissan", model: "Frontier", submodel: "SV", bodyType: "Truck", vehicleType: "Truck" }, { year: 2026, make: "Nissan", model: "Frontier", submodel: "SV", bodyType: "Truck", vehicleType: "Truck" }],
      preset: generatePreset(),
      fitmentMode: "specific",
      checkedAttributes: ["Size", "Style", "Color", "Pack", "Radial size"],
      existingTitles: [],
      batchTitles: [],
    };
    const ours = generateTitle(input);
    const originalAmazon = original(wheelRow, referenceRecipe, { market: "Amazon", brand: "OxGord", fit: "Specific", lim: limits("Amazon") }, wheelFit);
    assert.equal(ours.title, originalAmazon.title);
    assert.equal(ours.highlights, originalAmazon.hl);
    assert.equal(buildInput(input).hl, originalAmazon.hl);
  });
});

function generatePreset() {
  return {
    category: "Wheel Skins",
    leadIn: "for",
    phrases: [],
    universalPhrase: "Universal Fit",
    items: referenceRecipe.items.map((item, index) => ({
      id: String(index),
      label: item.key,
      kind: item.opt ? "O" as const : "TH" as const,
      source: item.key,
      format: item.fmt ?? undefined,
      hlFormat: item.hlFmt,
      text: item.text,
      highlightsFirst: item.where === "hl",
      fitWords: item.words,
    })),
  };
}
