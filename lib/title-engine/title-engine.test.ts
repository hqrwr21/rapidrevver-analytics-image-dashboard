import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { titlesCollide, findCollision, normalizeTitle } from "./duplicates.ts";
import { defaultPreset, genYrText, generateTitle, chevy, renderedTitles } from "./generate.ts";
import type { GenerateInput } from "./types.ts";
import { parseCsvMatrix, parseProductMatrix } from "../title-data/parse.ts";

const REFERENCE = 'OxGord 17" Snap-On Black Rim Covers for 2025-2026 Nissan Frontier SV 4-Pack';

function wheelInput(overrides: Partial<GenerateInput> = {}): GenerateInput {
  return {
    marketplace: "amazon",
    product: {
      vpn: "WS17",
      brand: "OxGord",
      category: "Wheel Skins",
      attributes: {
        Size: '17"',
        Style: "Snap-On",
        Color: "Black",
        Product: "Rim Covers",
        Pack: "4-Pack",
      },
    },
    fitment: [
      { part: "WS17", make: "Nissan", model: "Frontier", trim: "SV", year: 2025 },
      { part: "WS17", make: "Nissan", model: "Frontier", trim: "SV", year: 2026 },
    ],
    vehicles: [{ year: 2025, make: "Nissan", model: "Frontier", submodel: "SV", bodyType: "Truck", vehicleType: "Truck" }],
    preset: { ...defaultPreset("Wheel Skins"), leadIn: "for" },
    fitmentMode: "specific",
    checkedAttributes: ["Size", "Style", "Color", "Product", "Pack"],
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
  it("shortens only the end year", () => {
    assert.equal(genYrText([2002, 2020], "short"), "2002-20");
    assert.notEqual(genYrText([2002, 2020], "short"), "02-20");
    assert.equal(genYrText([2025, 2026], "full"), "2025-2026");
  });

  it("maps Chevrolet to Chevy", () => {
    assert.equal(chevy("Chevrolet"), "Chevy");
    const result = generateTitle(wheelInput({
      fitment: [{ part: "WS17", make: "Chevrolet", model: "Silverado", trim: "LT", year: 2024 }],
    }));
    assert.match(result.title, /Chevy Silverado/);
  });
});

describe("wheel skins reference title", () => {
  it("builds the Amazon title at exactly 75 characters", () => {
    const result = generateTitle(wheelInput());
    assert.equal(result.title, REFERENCE);
    assert.equal(result.title.length, 75);
    assert.equal(result.highlights, "");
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
    assert.equal(generateTitle(wheelInput({ fitment: [] })).status, "Missing fitment");
    assert.equal(generateTitle(wheelInput({ product: { vpn: "", brand: "", category: "", attributes: {} } })).status, "No data");
  });
});

describe("cross-brand duplicates", () => {
  it("treats brand-stripped and reordered titles as the same", () => {
    assert.equal(normalizeTitle("OxGord Black Rim Covers"), normalizeTitle("Fuel Rider black, rim covers"));
    assert.equal(titlesCollide("OxGord Black Rim Covers", "Covers Rim Black by Fuel Rider"), true);
    assert.equal(titlesCollide("OxGord Red Hubcaps", "Fuel Rider Blue Hubcaps"), false);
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
});
