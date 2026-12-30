import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { titlesCollide, findCollision, normalizeTitle, crossBrandDuplicatePairs, canonicalBrand } from "./duplicates.ts";
import { attributeColumns, checkedForBulk, defaultPreset, genYrText, generateTitle, chevy, renderedTitles, limitsFor, resultNotes, highlightsReason, isThinFallback } from "./generate.ts";
import { combinedBodyStyle, listingBodyStyle } from "./body-style.ts";
import type { GenerateInput, TitlePreset } from "./types.ts";
import { parseCsvMatrix, parseProductMatrix } from "../title-data/parse.ts";
import { columnMatchesAliases, readAttribute } from "./reference-build.ts";
import { derivePack, deriveWheelSize, enrichAttributes } from "./derive-attributes.ts";

const REFERENCE = 'OxGord 17" Snap-On Black Rim Covers for 2025-2026 Nissan Frontier SV 4-Pack';

function wheelInput(overrides: Partial<GenerateInput> = {}): GenerateInput {
  return {
    marketplace: "amazon",
    product: {
      vpn: "WS17",
      brand: "OxGord",
      category: "Wheel Skins",
      attributes: {
        Size: "17",
        Style: "Snap-On",
        Color: "Black",
        Pack: "4",
        "Radial size": "R17",
      },
    },
    fitment: [
      { part: "WS17", make: "Nissan", model: "Frontier", trim: "SV", year: 2025 },
      { part: "WS17", make: "Nissan", model: "Frontier", trim: "SV", year: 2026 },
    ],
    vehicles: [{ year: 2025, make: "Nissan", model: "Frontier", submodel: "SV", bodyType: "Truck", vehicleType: "Truck" }],
    preset: { ...defaultPreset("Wheel Skins"), leadIn: "for" },
    fitmentMode: "specific",
    checkedAttributes: ["Size", "Style", "Color", "Pack", "Radial size"],
    existingTitles: [],
    batchTitles: [],
    ...overrides,
  };
}

describe("csv ingestion", () => {
  it("keeps inch marks inside unquoted cells and counts a blank part as invalid", () => {
    const matrix = parseCsvMatrix('VPN,Brand,Size\nWS99,OxGord,18"\n,Missing,17"\n');
    const parsed = parseProductMatrix(matrix);
    assert.equal(parsed.rows.length, 1);
    assert.equal(parsed.invalid, 1);
    assert.equal(parsed.rows[0].attributes.Size, '18"');
  });
});

describe("year text and Chevy", () => {
  it("shortens only the end year of a same-century span and keeps gaps", () => {
    const span = Array.from({ length: 2020 - 2002 + 1 }, (_, index) => 2002 + index);
    assert.equal(genYrText(span, "short"), "2002-20");
    assert.notEqual(genYrText(span, "short"), "02-20");
    assert.equal(genYrText([1974, 1987, 1988, 1989, 1990, 1991], "short"), "1974, 1987-91");
    assert.equal(genYrText([2025, 2026], "full"), "2025-2026");
  });

  it("keeps Chevrolet when it fits and shortens it only when the title is out of room", () => {
    assert.equal(chevy("Chevrolet"), "Chevy");
    const fitment = [{ part: "WS17", make: "Chevrolet", model: "Silverado", trim: "LT", year: 2024 }];
    const fitted = generateTitle(wheelInput({ fitment }));
    assert.match(fitted.title, /Chevrolet Silverado/);
    const shortenedPack = generateTitle(wheelInput({
      marketplace: "custom",
      customLimits: { title: fitted.title.length - 1, highlights: 0 },
      fitment,
    }));
    const tight = generateTitle(wheelInput({
      marketplace: "custom",
      customLimits: { title: shortenedPack.title.length - 1, highlights: 0 },
      fitment,
    }));
    assert.match(tight.title, /Chevy Silverado/);
  });
});

describe("wheel skins reference title", () => {
  it("builds the Amazon title at exactly 75 characters", () => {
    const result = generateTitle(wheelInput());
    assert.equal(result.title, REFERENCE);
    assert.equal(result.title.length, 75);
    assert.equal(result.highlights, "Custom Wheel Covers/ Tire Cap for R17 Truck Styled/ Alloy Wheels/Rims Only -ABS Plastic Impostor Wheels Skins");
    assert.equal(result.highlights.length, 109);
    assert.equal(result.status, "OK");
  });

  it("sends TH overflow to highlights and drops optional items that do not fit", () => {
    const result = generateTitle(wheelInput({
      marketplace: "custom",
      customLimits: { title: 40, highlights: 125 },
    }));
    assert.equal(result.status, "OK");
    assert.ok(result.title.length <= 40);
    assert.match(result.title, /OxGord/);
    assert.match(result.title, /Snap-On/);
    assert.match(result.title, /Rim Covers/);
    assert.match(result.highlights, /Nissan Frontier/);
    assert.equal(result.title.includes("4-Pack"), false);
  });
});

describe("T / TH / O and missing data", () => {
  it("flags a mandatory item that cannot fit", () => {
    const preset = defaultPreset("Wheel Skins");
    preset.items = preset.items.filter((item) => item.id === "brand" || item.id === "product");
    const result = generateTitle(wheelInput({
      preset,
      marketplace: "custom",
      customLimits: { title: 5, highlights: 0 },
      fitmentMode: "universal",
    }));
    assert.equal(result.status, "Mandatory missing");
  });

  it("flags missing fitment and missing products", () => {
    const missing = generateTitle(wheelInput({ fitment: [] }));
    assert.equal(missing.status, "Missing fitment");
    assert.match(missing.notes, /no SEMA fitment/);
    assert.equal(generateTitle(wheelInput({ product: { vpn: "", brand: "", category: "", attributes: {} } })).status, "No data");
  });

  it("falls back to universal when a loaded fitment file has no rows for the product", () => {
    const fallback = generateTitle(wheelInput({ fitment: [], fitmentLoaded: true }));
    assert.equal(fallback.status, "OK");
    assert.match(fallback.title, /Universal Fit/);
    assert.match(fallback.notes, /No fitment found/);
    assert.equal(/\b(for|Compatible with)\s*$/i.test(fallback.title), false);
    assert.equal(/\b(for|Compatible with)\s*$/i.test(fallback.highlights), false);
    const explicit = generateTitle(wheelInput({ fitment: [], fitmentLoaded: true, specificExplicit: true }));
    assert.equal(explicit.status, "Missing fitment");
    const fitted = generateTitle(wheelInput({ fitmentLoaded: true }));
    assert.equal(fitted.title, REFERENCE);
    assert.equal(fitted.notes.includes("No fitment found"), false);
    const hubcap = generateTitle(wheelInput({
      fitment: [],
      fitmentLoaded: true,
      product: { vpn: "105115S", brand: "OxGord", category: "Hubcaps", attributes: { Size: "15", Style: "Snap-On", Color: "Silver", Pack: "4" } },
      preset: defaultPreset("Hubcaps"),
    }));
    assert.match(hubcap.title, /Universal Fit/);
    assert.equal(/\b(for|Compatible with)\s*$/i.test(`${hubcap.title} ${hubcap.highlights}`), false);
  });

  it("reads Color/Finish and a size written as 14 Inch", () => {
    const result = generateTitle({
      marketplace: "amazon",
      product: {
        vpn: "49514BLK",
        brand: "Fuel Rider",
        category: "Wheel Cover",
        attributes: { Size: "14 Inch", "Color/Finish": "Gloss Black | Painted", Material: "ABS Plastic", Pack: "Set of 4" },
      },
      fitment: [{ part: "49514BLK", make: "Mitsubishi", model: "Mirage", trim: "ES", year: 2017 }],
      vehicles: [{ year: 2017, make: "Mitsubishi", model: "Mirage", vehicleType: "Car", submodel: "ES", bodyType: "Sedan" }],
      preset: defaultPreset("Wheel Cover"),
      fitmentMode: "specific",
      checkedAttributes: [],
      existingTitles: [],
      batchTitles: [],
    });
    assert.match(result.title, /14 inch|14"/);
    assert.equal(result.title.includes("Inch inch"), false);
    assert.match(result.highlights, /Gloss Black/);
    assert.match(result.highlights, /ABS Plastic/);
    assert.equal(result.highlights.includes("Painted"), false);
    assert.equal(result.title.includes("Wheel Cover"), true);
    assert.equal(result.notes.includes("Mandatory missing"), false);
    assert.equal(highlightsReason("amazon", true, result.highlights), "");
    assert.match(highlightsReason("ebay", true, ""), /no highlights/);
    assert.match(highlightsReason("amazon", true, ""), /title had room/);
  });

  it("reads wheel diameter, wheel size, and diameter as Size", () => {
    assert.equal(readAttribute({ "Wheel Diameter (in)": "16" }, "v:Wheel Diameter (in)"), "16");
    assert.equal(readAttribute({ "Wheel Size": "17 Inch" }, "v:Wheel Diameter (in)"), "17");
    assert.equal(readAttribute({ Diameter: "8 Inch" }, "v:Wheel Diameter (in)"), "8");
    assert.equal(readAttribute({ "Radial size": "R16" }, "v:Wheel Diameter (in)"), "");
    assert.equal(columnMatchesAliases("Radial size", ["size"]), false);
    assert.equal(columnMatchesAliases("Wheel Diameter (in)", ["wheel diameter"]), true);
    const hubcaps = defaultPreset("Hubcaps", ["Wheel Diameter (in)", "Color", "Finish", "Material", "Quantity (Set Of)", "Mounting / Installation Type"]);
    assert.equal(hubcaps.items.some((item) => item.source === "v:Wheel Diameter (in)" && item.label === "Size"), true);
    const grille = defaultPreset("Grille Accessories", ["Color", "Finish", "Material", "Number Of Pieces", "Mounting / Installation Type"]);
    assert.equal(grille.items.some((item) => item.source === "v:Wheel Diameter (in)"), false);
    assert.equal(grille.items.some((item) => item.source === "v:Color"), true);
    assert.equal(grille.items.some((item) => item.source === "v:Material"), true);
    assert.equal(grille.items.some((item) => item.source === "v:Quantity (Set Of)"), true);
    assert.equal(grille.items.some((item) => item.source === "v:Mounting / Installation Type"), true);
  });

  it("derives wheel size and pack from description text when the columns are empty", () => {
    const trim = {
      category: "Trim Rings",
      attributes: {
        Title: "Coast to Coast Wheel Trim Ring 13 Inch Dia Chrome ABS Set Of 4",
        Description: "13 Inch Dia Chrome ABS Set Of 4",
        "Extended Description": "13 Inch Diameter 1-3/4 Inch Depth Chrome Plated ABS Plastic Set Of 4",
      },
    };
    assert.equal(readAttribute(enrichAttributes(trim), "v:Wheel Diameter (in)"), "13");
    assert.equal(readAttribute(enrichAttributes(trim), "v:Quantity (Set Of)"), "4");
    assert.equal(deriveWheelSize("Center Caps", { Description: "OEM, 2-1/4 Inch Diameter, 0.625 Inch Height" }), "");
    assert.equal(deriveWheelSize("Center Caps", { Description: "For 16 Inch Wheels" }), "16");
    assert.equal(deriveWheelSize("Trim Rings", { Description: "Fits 19-1/2 Inch Wheels" }), "19.5");
    assert.equal(deriveWheelSize("Door Handle Covers", { Description: "16 Inch Door Handle" }), "");
    assert.equal(derivePack("Center Caps", { Title: "Chrome Aluminum Set Of 4", Description: "Set Of 2" }), "");
    assert.equal(derivePack("Center Caps", { Title: "Chrome Plated Aluminum Set Of 4", Description: "Set Of 4" }), "4");
    const preset = defaultPreset("Trim Rings", attributeColumns([{ category: "Trim Rings", attributes: trim.attributes }], "Trim Rings"));
    assert.equal(preset.items.some((item) => item.source === "v:Wheel Diameter (in)"), true);
    assert.equal(preset.items.some((item) => item.source === "v:Quantity (Set Of)"), true);
  });

  it("adds a Size unit in titles and highlights without doubling it", () => {
    const fitment = [{ part: "18916S", make: "Chevrolet", model: "Impala", trim: "LS", year: 2002 }];
    const vehicles = [{ year: 2002, make: "Chevrolet", model: "Impala", vehicleType: "Car", submodel: "LS", bodyType: "Sedan" }];
    const product = { vpn: "18916S", brand: "Fuel Rider", category: "Center Caps", attributes: { "Wheel Diameter (in)": '16"', Color: "Silver" } };
    const saved = (unit?: string, format = "{v}", hlFormat = "{v}"): TitlePreset => ({
      category: "Center Caps",
      phrases: [],
      leadIn: "for",
      items: [
        { id: "brand", label: "Brand", kind: "T", source: "gen:brand", format: "{v}" },
        { id: "size", label: "Size", kind: "TH", source: "v:Wheel Diameter (in)", format, hlFormat, unit, highlightsFirst: true },
        { id: "fitment", label: "Fitment", kind: "TH", source: "gen:fit", fitWords: ["for"] },
      ],
    });
    const run = (preset: TitlePreset) => generateTitle({ marketplace: "amazon", product, fitment, vehicles, preset, fitmentMode: "specific", checkedAttributes: [], existingTitles: [], batchTitles: [] });
    const legacy = run(saved(undefined));
    assert.match(`${legacy.title} ${legacy.highlights}`, /16 inch|16"/);
    assert.equal(/16 inch inch|16" inch|16 inch"/.test(`${legacy.title} ${legacy.highlights}`), false);
    assert.equal(legacy.title.length <= 75, true);
    const bare = run(saved("none"));
    assert.match(`${bare.title} ${bare.highlights}`, /\b16\b/);
    assert.equal(/16\s*(inch|in|")/i.test(`${bare.title} ${bare.highlights}`), false);
    const inTitle = run({ ...saved(undefined, "{v}", ""), items: saved(undefined, "{v}", "").items.map((item) => item.id === "size" ? { ...item, highlightsFirst: false } : item) });
    assert.match(inTitle.title, /16 inch|16"/);
    const metric = run(saved("mm"));
    assert.match(`${metric.title} ${metric.highlights}`, /16 mm/);
    assert.equal(/16 mm mm/.test(`${metric.title} ${metric.highlights}`), false);
    for (const category of ["Wheel Skins", "Hubcaps", "Trim Rings", "Center Caps", "Wheel Simulators", "Wheel Cover"]) {
      const preset = defaultPreset(category, ["Wheel Diameter (in)", "Color", "Material", "Quantity (Set Of)"]);
      const size = preset.items.find((item) => item.source === "v:Wheel Diameter (in)");
      assert.equal(size?.unit || "inch", "inch");
      const result = generateTitle({ marketplace: "amazon", product: { ...product, category }, fitment, vehicles, preset, fitmentMode: "specific", checkedAttributes: [], existingTitles: [], batchTitles: [] });
      assert.match(`${result.title} ${result.highlights}`, /16 inch|16"|16 Inch/);
      assert.equal(result.title.length <= 75, true);
    }
  });

  it("uses the specific body style instead of the generic Car label", () => {
    assert.equal(listingBodyStyle("Sedan", "Car"), "Sedan");
    assert.equal(listingBodyStyle("Hatchback", "Car"), "Hatchback");
    assert.equal(listingBodyStyle("Coupe", "Car"), "Coupe");
    assert.equal(listingBodyStyle("Wagon", "Car"), "Wagon");
    assert.equal(listingBodyStyle("Sport Utility", "Truck"), "SUV");
    assert.equal(listingBodyStyle("Crew Cab Pickup", "Truck"), "Crew Cab");
    assert.equal(listingBodyStyle("U/K", "Car"), "");
    assert.equal(listingBodyStyle("", "Car"), "");
    assert.equal(combinedBodyStyle(["Coupe", "Convertible"]), "");
    assert.equal(combinedBodyStyle(["Crew Cab", "Extended Cab", "Standard Cab"]), "Pickup");
    assert.equal(combinedBodyStyle(["SUV", "Crew Cab", "Extended Cab"]), "Pickup/SUV");
    const vehicles = [
      { year: 2008, make: "Toyota", model: "Prius", vehicleType: "Car", submodel: "Base", bodyType: "Hatchback" },
      { year: 2012, make: "Chevrolet", model: "Camaro", vehicleType: "Car", submodel: "LS", bodyType: "Coupe" },
      { year: 2012, make: "Chevrolet", model: "Camaro", vehicleType: "Car", submodel: "LT", bodyType: "Convertible" },
    ];
    const preset = defaultPreset("Wheel Skins");
    const prius = generateTitle({
      marketplace: "amazon",
      product: { vpn: "IMP324X", brand: "OxGord", category: "Wheel Skins", attributes: { Size: "15", Style: "Snap-On", Color: "Chrome", Pack: "4", "Radial size": "R15" } },
      fitment: [{ part: "IMP324X", make: "Toyota", model: "Prius", trim: "Base", year: 2008 }],
      vehicles,
      preset,
      fitmentMode: "specific",
      checkedAttributes: [],
      existingTitles: [],
      batchTitles: [],
    });
    assert.match(prius.highlights, /Hatchback/);
    assert.equal(/\bCar\b/.test(`${prius.title} ${prius.highlights}`), false);
    const camaro = generateTitle({
      marketplace: "amazon",
      product: { vpn: "IMP339X", brand: "OxGord", category: "Wheel Skins", attributes: { Size: "19", Style: "Snap-On", Color: "Chrome", Pack: "4", "Radial size": "R19" } },
      fitment: [
        { part: "IMP339X", make: "Chevrolet", model: "Camaro", trim: "LS", year: 2012 },
        { part: "IMP339X", make: "Chevrolet", model: "Camaro", trim: "LT", year: 2012 },
      ],
      vehicles,
      preset,
      fitmentMode: "specific",
      checkedAttributes: [],
      existingTitles: [],
      batchTitles: [],
    });
    assert.equal(/\bCar\b|\bCoupe\b|\bConvertible\b/.test(`${camaro.title} ${camaro.highlights}`), false);
    assert.equal(prius.highlights.length <= 125, true);
  });

  it("leaves size and material out of a category that has neither column", () => {
    const preset = defaultPreset("Door Mirror Cover", ["Color/Finish", "Pack", "Description"]);
    assert.equal(preset.items.some((item) => item.source === "v:Wheel Diameter (in)"), false);
    assert.equal(preset.items.some((item) => item.source === "v:Material"), false);
    assert.equal(preset.items.some((item) => item.source === "v:Color" && item.highlightsFirst), true);
    assert.equal(isThinFallback(defaultPreset("Wheel Cover")), false);
    assert.equal(isThinFallback({ category: "Wheel Cover", items: [
      { id: "brand", label: "Brand name", kind: "T", source: "gen:brand" },
      { id: "category", label: "Category", kind: "T", source: "sys:cat" },
      { id: "fitment", label: "Fitment", kind: "TH", source: "gen:fit" },
    ], phrases: [], leadIn: "for" }), true);
  });

  it("rotates fitment wording when the preset still calls the source fitment", () => {
    const preset = defaultPreset("Hubcaps");
    preset.items = preset.items.map((item) => item.source === "gen:fit" ? { ...item, source: "fitment" } : item);
    const first = generateTitle(wheelInput({ preset }));
    const varied = generateTitle(wheelInput({
      preset,
      existingTitles: [{ brand: "Fuel Rider", sku: "FR-1", marketplace: "Amazon", title: first.title }],
    }));
    assert.notEqual(varied.title, first.title);
    assert.equal(varied.notes.includes("Duplicate"), false);
  });
});

describe("cross-brand duplicates", () => {
  it("treats brand-stripped and reordered titles as the same", () => {
    assert.equal(normalizeTitle("OxGord Black Rim Covers"), normalizeTitle("Fuel Rider black, rim covers"));
    assert.equal(titlesCollide("OxGord Black Rim Covers", "Covers Rim Black by Fuel Rider"), true);
    assert.equal(titlesCollide("OxGord Red Hubcaps", "Fuel Rider Blue Hubcaps"), false);
    assert.equal(canonicalBrand("Cabrillo"), "Cabrillo");
    assert.equal(canonicalBrand("cab"), "Cabrillo");
    assert.equal(canonicalBrand("cabrillo-media"), "Cabrillo");
    assert.equal(normalizeTitle("Cabrillo Black Rim Covers"), normalizeTitle("OxGord black, rim covers"));
    assert.equal(titlesCollide("Cabrillo Black Rim Covers", "Covers Rim Black by OxGord"), true);
  });

  it("varies the lead-in before flagging, then names the other brand", () => {
    const blocked = generateTitle(wheelInput());
    const varied = generateTitle(wheelInput({
      existingTitles: [{ brand: "Fuel Rider", sku: "FR-1", marketplace: "Amazon", title: blocked.title }],
    }));
    assert.equal(varied.notes, "");
    assert.notEqual(varied.title, blocked.title);

    const allBlocked = generateTitle(wheelInput({
      existingTitles: renderedTitles(wheelInput()).map((title) => ({
        brand: "Fuel Rider",
        sku: "FR-1",
        marketplace: "Amazon",
        title,
      })),
    }));
    assert.match(allBlocked.notes, /Duplicate of Fuel Rider FR-1/);
  });

  it("does not collide with the same brand", () => {
    const first = generateTitle(wheelInput());
    const again = generateTitle(wheelInput({
      existingTitles: [{ brand: "OxGord", sku: "OX-9", marketplace: "Amazon", title: first.title }],
    }));
    assert.equal(again.title, first.title);
    assert.equal(again.notes, "");
    assert.equal(findCollision(first.title, "OxGord", [{ brand: "OxGord", sku: "OX-9", marketplace: "Amazon", title: first.title }], []), null);
  });

  it("reports only cross-brand pairs", () => {
    const pairs = crossBrandDuplicatePairs([
      { brand: "OxGord", sku: "A", title: "Black Rim Covers" },
      { brand: "OxGord", sku: "B", title: "Black Rim Covers" },
      { brand: "MotorUp America", sku: "C", title: "black rim covers" },
      { brand: "Cabrillo", sku: "D", title: "Black Rim Covers" },
    ]);
    assert.equal(pairs.length, 5);
    assert.equal(pairs.every((pair) => pair.left.brand !== pair.right.brand), true);
  });
});

describe("marketplace limits and unicode", () => {
  it("keeps eBay at 80 and Walmart at 150 with no highlights", () => {
    assert.deepEqual(limitsFor("ebay"), { title: 80, highlights: 0 });
    assert.deepEqual(limitsFor("walmart"), { title: 150, highlights: 0 });
    const ebay = generateTitle(wheelInput({ marketplace: "ebay" }));
    const walmart = generateTitle(wheelInput({ marketplace: "walmart" }));
    assert.ok(ebay.title.length <= 80);
    assert.equal(ebay.highlights, "");
    assert.ok(walmart.title.length <= 150);
    assert.equal(walmart.highlights, "");
  });

  it("keeps unicode attribute text in the title", () => {
    const result = generateTitle(wheelInput({
      product: {
        vpn: "WS17",
        brand: "OxGord",
        category: "Wheel Skins",
        attributes: { Size: "17", Style: "Snap-On", Color: "蓝色", Pack: "4", "Radial size": "R17" },
      },
    }));
    assert.match(result.title, /蓝色/);
  });

  it("does not repeat the same status in the notes", () => {
    assert.equal(resultNotes("No data", "No data"), "No data");
    assert.equal(resultNotes("OK", ""), "");
    assert.equal(resultNotes("OK", "Duplicate of Fuel Rider FR-1"), "Duplicate of Fuel Rider FR-1");
  });

  it("uses the checklist for the open category only", () => {
    assert.deepEqual(checkedForBulk("Wheel Skins", "Wheel Skins", ["Color"], ["Color", "Pack"]), ["Color"]);
    assert.deepEqual(checkedForBulk("Wheel Skins", "Hubcaps", ["Color"], ["Color", "Pack"]), ["Color", "Pack"]);
  });
});
