import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createFitmentIndex, droppedFitmentParts, findProductByPart, keepDroppedFitment } from "./part-number.ts";
import {
  parseCsvMatrix,
  parseFitmentMatrix,
  parseFitmentWorkbook,
  parseProductMatrix,
  parseTitleMatrix,
  parseTitleWorkbook,
  pickFitmentSheet,
  pickProductSheet,
} from "./parse.ts";
import { canonicalBrand } from "../title-engine/duplicates.ts";
import { defaultPreset, generateTitle } from "../title-engine/generate.ts";
import { attributeColumns } from "../title-engine/generate.ts";

function fixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
}

function matrix(name: string) {
  return parseCsvMatrix(fixture(name));
}

describe("Coast to Coast product workbook", () => {
  it("loads the two-row header, falls back to PIES, and never uses Manufacturer Brand", () => {
    const parsed = parseProductMatrix(matrix("products-consolidated.csv"));
    assert.equal(parsed.invalid, 0);
    assert.equal(parsed.rows.length, 9);
    assert.equal(parsed.rows.every((row) => row.brand !== "Coast To Coast"), true);
    const skins = parsed.rows.find((row) => row.vpn === "IMP19X");
    assert.deepEqual(skins?.altVpns, ["IWCIMP19X"]);
    assert.equal(skins?.category, "Wheel Skins");
    const missingVpn = parsed.rows.find((row) => row.vpn === "56317BLK");
    assert.equal(missingVpn?.category, "Wheel Cover");
    const blankVpn = parsed.rows.find((row) => row.vpn === "56417GB");
    assert.equal(blankVpn?.vpn, "56417GB");
    const prefixed = parsed.rows.find((row) => row.vpn === "CCIDH68101A");
    assert.equal(prefixed?.category, "Door Handle Covers");
    assert.equal(parsed.rows.find((row) => row.vpn === "56417GB")?.brand, "");
    assert.equal(parsed.rows.find((row) => row.vpn === "56417GB")?.attributes["Our Listed Brands"] || "", "");
  });

  it("prefers a Consolidated sheet when a workbook has more than one tab", () => {
    const sheets = [
      { name: "VPNs not in PIES", matrix: [["Keystone VPN"], ["1516P"]] },
      { name: "Consolidated", matrix: matrix("products-consolidated.csv") },
    ];
    assert.equal(pickProductSheet(sheets)?.name, "Consolidated");
  });
});

describe("part-number joins", () => {
  it("matches IWC/CCI prefixes without colliding unrelated parts", () => {
    const products = parseProductMatrix(matrix("products-consolidated.csv")).rows;
    assert.equal(findProductByPart(products, "IWCIMP19X")?.vpn, "IMP19X");
    assert.equal(findProductByPart(products, "CCIGI168")?.vpn, "GI168");
    assert.equal(findProductByPart(products, "CCIPC255")?.vpn, "PC255");
    assert.equal(findProductByPart(products, "DH68101A")?.vpn, "CCIDH68101A");
    assert.equal(findProductByPart(products, "IMP19X")?.vpn, "IMP19X");
    const fitment = parseFitmentMatrix(matrix("sema-fitment.csv")).rows;
    const index = createFitmentIndex(fitment, products);
    const skins = findProductByPart(products, "IMP19X")!;
    const makes = new Set(index.forProduct(skins).map((row) => `${row.make} ${row.model}`));
    assert.equal(makes.has("Toyota Sequoia"), true);
    assert.equal(makes.has("Toyota Tundra"), true);
  });
});

describe("existing titles", () => {
  it("imports live OxGord titles and skips unlisted rows", () => {
    const parsed = parseTitleMatrix(matrix("titles-oxgord.csv"), { filename: "existing_titles__OxGord.csv" });
    assert.equal(parsed.rows.length, 4);
    assert.equal(parsed.rows.every((row) => row.brand === "OxGord" && row.marketplace === "Amazon"), true);
    assert.equal(parsed.rows.some((row) => /Proposed/.test(row.title)), false);
    assert.match(parsed.notes.join(" "), /Proposed/);
  });

  it("treats a blank Fuel Rider A1 as the part-number column", () => {
    const parsed = parseTitleMatrix(matrix("titles-fuel-rider.csv"), { filename: "existing_titles__Fuel_Rider.csv" });
    assert.equal(parsed.rows.length, 3);
    assert.equal(parsed.rows[0].brand, "Fuel Rider");
    assert.equal(parsed.rows.some((row) => row.sku === "IMP19X"), true);
  });

  it("loads MotorUP America with no live titles and skips unverified recovery files", () => {
    const parsed = parseTitleMatrix(matrix("titles-motorup.csv"), { filename: "existing_titles__MotorUP_America.csv" });
    assert.equal(parsed.rows.length, 0);
    assert.match(parsed.notes.join(" "), /No live titles|Skipped/);
    const recovered = parseTitleMatrix(matrix("titles-oxgord.csv"), { filename: "motorup_recovered_unverified__MotorUP_America.csv" });
    assert.equal(recovered.rows.length, 0);
    assert.match(recovered.notes.join(" "), /unverified/i);
  });

  it("reads a multi-tab workbook and the Dynamic Sheet export", () => {
    const book = parseTitleWorkbook([
      { name: "Rule and notes", matrix: matrix("titles-rule-and-notes.csv") },
      { name: "OxGord", matrix: matrix("titles-oxgord.csv") },
      { name: "Fuel Rider", matrix: matrix("titles-fuel-rider.csv") },
      { name: "MotorUP America", matrix: matrix("titles-motorup.csv") },
    ], "Active Keystone Title & Highlights Worksheet.xlsx");
    assert.equal(book.rows.filter((row) => row.brand === "OxGord").length, 4);
    assert.equal(book.rows.filter((row) => row.brand === "Fuel Rider").length, 3);
    assert.equal(book.rows.filter((row) => row.brand === "MotorUP America").length, 0);
    const dynamic = parseTitleMatrix(matrix("dynamic-sheet.csv"), { filename: "amazon_detail_page__Dynamic_Sheet.csv" });
    assert.equal(dynamic.rows.length > 0, true);
    assert.equal(dynamic.rows.every((row) => !row.brand.includes("\u200e")), true);
    assert.equal(dynamic.rows.some((row) => row.brand === "OxGord"), true);
    const errors = parseTitleMatrix(parseCsvMatrix("Brand,Keystone PN,title\nOxGord,AAA,#ERROR!\nFuel Rider,BBB,#PAGE_NOT_FOUND\nOxGord,CCC,OxGord 16 inch Chrome Hubcaps\n"), { filename: "amazon_detail_page__Dynamic_Sheet.csv" });
    assert.equal(errors.rows.length, 1);
    assert.equal(errors.rows[0].sku, "CCC");
  });

  it("keeps MotorUp America stored titles compatible with MotorUP America", () => {
    assert.equal(canonicalBrand("MotorUp America"), "MotorUP America");
    assert.equal(canonicalBrand("MotorUP America"), "MotorUP America");
  });
});

describe("Sema fitment workbook", () => {
  it("selects Sema Data instead of the first tab and keeps year gaps", () => {
    const sheets = [
      { name: "Tutorial Links", matrix: [["Tutorial Title", "Video"], ["Part 1", "https://example"]] },
      { name: "Sema Data", matrix: matrix("sema-fitment.csv") },
      { name: "2-By Year Range", matrix: matrix("fitment-year-range.csv") },
    ];
    const picked = pickFitmentSheet(sheets);
    assert.equal(picked.sheet?.name, "Sema Data");
    const parsed = parseFitmentWorkbook(sheets);
    const years = parsed.rows.filter((row) => row.part === "DH68565BLK" && row.make === "Chevrolet" && row.model === "Silverado 1500" && !row.trim).map((row) => row.year);
    assert.equal(years.includes(2019), false);
    assert.equal(years.includes(2018), true);
    assert.equal(years.includes(2020), true);
  });

  it("clears IMP346X error trims and still loads Kia Soul", () => {
    const parsed = parseFitmentMatrix(matrix("sema-fitment.csv"));
    const soul = parsed.rows.filter((row) => row.part === "IMP346X");
    assert.equal(soul.length > 0, true);
    assert.equal(soul.every((row) => row.trim !== "#ERROR!" && row.trim !== "!"), true);
    assert.match(parsed.notes.join(" "), /Cleared/);
  });

  it("parses From Year/To Year with a warning and rejects derived SEO sheets", () => {
    const ranged = parseFitmentMatrix(matrix("fitment-year-range.csv"));
    assert.equal(ranged.rows.some((row) => row.year === 2019), true);
    assert.match(ranged.notes.join(" "), /year ranges/i);
    const derived = parseFitmentMatrix(matrix("fitment-seo-derived.csv"));
    assert.equal(derived.rows.length, 0);
    assert.match(derived.notes.join(" "), /Sema Data/);
    const legacy = parseFitmentMatrix(matrix("fitment-ctc.csv"));
    assert.equal(legacy.rows.some((row) => row.part === "56317BLK"), true);
  });

  it("warns when a replacement would drop existing fitment and can keep those parts", () => {
    const current = parseFitmentMatrix(matrix("fitment-ctc.csv")).rows;
    const incoming = parseFitmentMatrix(matrix("sema-fitment.csv")).rows;
    const dropped = droppedFitmentParts(current, incoming);
    assert.equal(dropped.includes("56317BLK"), true);
    const kept = keepDroppedFitment(current, incoming, dropped);
    assert.equal(kept.some((row) => row.part === "56317BLK"), true);
    assert.equal(kept.some((row) => row.part === "IMP19X"), true);
  });
});

describe("generated titles from the new catalog", () => {
  const products = parseProductMatrix(matrix("products-consolidated.csv")).rows;
  const fitment = parseFitmentMatrix(matrix("sema-fitment.csv")).rows;
  const vehicles = [
    { year: 2017, make: "Mitsubishi", model: "Mirage", vehicleType: "Car", submodel: "ES", bodyType: "Sedan" },
    { year: 2004, make: "Toyota", model: "Tundra", vehicleType: "Truck", submodel: "", bodyType: "Pickup" },
    { year: 2021, make: "Chevrolet", model: "Silverado 2500 HD", vehicleType: "Truck", submodel: "LT", bodyType: "Pickup" },
    { year: 2006, make: "Chevrolet", model: "Impala", vehicleType: "Car", submodel: "", bodyType: "Sedan" },
    { year: 2024, make: "Chevrolet", model: "Trax", vehicleType: "SUV", submodel: "LS", bodyType: "Sport Utility" },
  ];

  function run(vpn: string, brand: string) {
    const product = findProductByPart(products, vpn)!;
    const preset = defaultPreset(product.category, attributeColumns(products, product.category));
    return generateTitle({
      marketplace: "amazon",
      product: { ...product, brand },
      fitment: createFitmentIndex(fitment, products).forProduct(product),
      vehicles,
      preset,
      fitmentMode: "specific",
      fitmentLoaded: fitment.length > 0,
      checkedAttributes: [],
      existingTitles: [],
      batchTitles: [],
    });
  }

  it("builds compliant Amazon titles for the acceptance parts", () => {
    const skins = run("IMP19X", "Fuel Rider");
    assert.equal(skins.status, "OK");
    assert.equal(skins.title.length <= 75, true);
    assert.match(skins.title, /^Fuel Rider/);
    assert.match(skins.title, /16"|16 inch/);
    assert.match(skins.title, /Chrome/);
    assert.equal(skins.highlights.length <= 125, true);
    assert.equal(skins.highlights.length > 0, true);
    assert.equal(/Coast to Coast|Keystone|Dorman|\bCCI\b/.test(`${skins.title} ${skins.highlights}`), false);

    const caps = run("49514BLK", "Fuel Rider");
    assert.equal(caps.status, "OK");
    assert.equal(/Alloy Wheels\/Rims Only|Impostor Wheels Skins/.test(caps.highlights), false);
    assert.equal(caps.title.length <= 75, true);

    const grille = run("GI168", "OxGord");
    assert.equal(grille.status, "OK");
    assert.match(`${grille.title} ${grille.highlights}`, /Chrome|ABS|4/);

    const pillar = run("PC255", "OxGord");
    assert.equal(pillar.status, "OK");
    assert.match(pillar.title, /Pillar|Cover/);

    const universal = run("105115S", "OxGord");
    assert.equal(universal.status, "OK");
    assert.match(universal.title, /Universal Fit/);

    const missingVpn = run("56317BLK", "Fuel Rider");
    assert.equal(missingVpn.status, "OK");
    assert.match(missingVpn.title, /Universal Fit/);
    assert.match(missingVpn.notes, /No fitment found/);
    assert.equal(/\b(for|Compatible with)\s*$/i.test(missingVpn.title), false);
    const legacyFitment = parseFitmentMatrix(matrix("fitment-ctc.csv")).rows;
    const legacyProduct = findProductByPart(products, "56317BLK")!;
    const legacy = generateTitle({
      marketplace: "amazon",
      product: { ...legacyProduct, brand: "Fuel Rider" },
      fitment: createFitmentIndex(legacyFitment, products).forProduct(legacyProduct),
      vehicles: [{ year: 2023, make: "Toyota", model: "Prius", vehicleType: "Car", submodel: "LE", bodyType: "Hatchback" }],
      preset: defaultPreset(legacyProduct.category, attributeColumns(products, legacyProduct.category)),
      fitmentMode: "specific",
      checkedAttributes: [],
      existingTitles: [],
      batchTitles: [],
    });
    assert.equal(legacy.status, "OK");
    assert.match(legacy.title, /Prius/);
    assert.match(`${legacy.title} ${legacy.highlights}`, /ABS Plastic/);

    const trax = run("56417GB", "Fuel Rider");
    assert.equal(trax.status, "OK");
    assert.match(trax.title, /Trax|Chevy|Chevrolet/);
  });

  it("does not give Hubcaps the Wheel Skins impostor preset", () => {
    const preset = defaultPreset("Hubcaps");
    assert.equal(preset.items.some((item) => /Impostor Wheels Skins/.test(item.text || "")), false);
    assert.equal(defaultPreset("Wheel Skins").items.some((item) => /Impostor/.test(item.text || "")), true);
  });
});
