import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseCsvMatrix, parseFitmentMatrix, parseProductMatrix, parseVehicleMatrix } from "../title-data/parse.ts";
import {
  canonicalBrand,
  createCollisionIndex,
  crossBrandDuplicatePairs,
  findCollision,
  titlesCollide,
} from "./duplicates.ts";
import type { ExistingTitle } from "./types.ts";

function naivePairs(titles: ExistingTitle[]) {
  const found: { left: ExistingTitle; right: ExistingTitle }[] = [];
  for (let i = 0; i < titles.length; i++) {
    for (let j = i + 1; j < titles.length; j++) {
      if (canonicalBrand(titles[i].brand) === canonicalBrand(titles[j].brand)) continue;
      if (titlesCollide(titles[i].title, titles[j].title)) found.push({ left: titles[i], right: titles[j] });
    }
  }
  return found;
}

function rows(count: number, copies: number): ExistingTitle[] {
  const brands = ["OxGord", "Fuel Rider", "MotorUp America"];
  const out: ExistingTitle[] = [];
  for (let i = 0; i < count; i++) {
    const id = i < 30 ? "planted" : String(i);
    const words = ["luxe", "carpet", "floor", "mats", "rubber", "lined", "weather", "protection"].map((word) => `${word}${id}`);
    const title = `${brands[i % 3]} ${words.join(" ")}`;
    for (let copy = 0; copy < copies; copy++) {
      out.push({ brand: brands[i % 3], sku: `${brands[i % 3]}-${i}-${copy}`, marketplace: "Amazon", title });
    }
  }
  return out;
}

describe("duplicate index", () => {
  it("matches a full scan, including reordered words and near copies", () => {
    const sample: ExistingTitle[] = [
      { brand: "OxGord", sku: "A1", marketplace: "Amazon", title: "OxGord black rim covers for the truck" },
      { brand: "OxGord", sku: "A2", marketplace: "Amazon", title: "OxGord black rim covers for the truck" },
      { brand: "Fuel Rider", sku: "B1", marketplace: "Amazon", title: "Fuel Rider truck covers rim black" },
      { brand: "MotorUp America", sku: "C1", marketplace: "Amazon", title: "MotorUp America blue hubcap set only" },
      { brand: "Fuel Rider", sku: "B2", marketplace: "Amazon", title: "carpet floor mats rubber lined weather protection piece sharedtone" },
      { brand: "OxGord", sku: "A3", marketplace: "Amazon", title: "carpet floor mats rubber lined weather protection piece sharedtone extra" },
    ];
    const fast = crossBrandDuplicatePairs(sample);
    const slow = naivePairs(sample);
    assert.deepEqual(fast.map((pair) => [pair.left.sku, pair.right.sku]), slow.map((pair) => [pair.left.sku, pair.right.sku]));
    const index = createCollisionIndex(sample);
    assert.deepEqual(index.find(sample[2].title, "MotorUp America"), { brand: "OxGord", sku: "A1" });
    assert.deepEqual(findCollision(sample[2].title, "MotorUp America", sample, [], index), { brand: "OxGord", sku: "A1" });
    assert.equal(index.find("totally unrelated green grille insert", "Fuel Rider"), null);
  });

  it("indexes a 4,384-row catalog and a 20,000-row catalog without a full pair scan", () => {
    const catalog = rows(1462, 3).slice(0, 4384);
    const started = performance.now();
    const pairs = crossBrandDuplicatePairs(catalog);
    const elapsed = performance.now() - started;
    assert.ok(pairs.length > 0);
    assert.ok(elapsed < 1000, `4,384 titles took ${elapsed.toFixed(0)}ms`);
    const larger = rows(5000, 4);
    const again = performance.now();
    const more = crossBrandDuplicatePairs(larger);
    const againElapsed = performance.now() - again;
    assert.ok(more.length > pairs.length);
    assert.ok(againElapsed < 3000, `20,000 titles took ${againElapsed.toFixed(0)}ms`);
    const indexStarted = performance.now();
    const index = createCollisionIndex(catalog);
    for (let i = 0; i < 200; i++) index.find(larger[i].title, i % 2 === 0 ? "OxGord" : "Fuel Rider");
    const indexElapsed = performance.now() - indexStarted;
    assert.ok(indexElapsed < 1000, `index plus 200 lookups took ${indexElapsed.toFixed(0)}ms`);
    console.log(`duplicate timings ms: 4384=${elapsed.toFixed(0)} 20000=${againElapsed.toFixed(0)} lookups=${indexElapsed.toFixed(0)}`);
  });

  it("parses product, fitment, and vehicle files of Harry's sizes on the main thread", () => {
    const productLines = ["VPN,Brand,Category,Color"];
    for (let i = 0; i < 1021; i++) productLines.push(`P${i},OxGord,Wheel Skins,Black`);
    const fitmentLines = ["Part,Make,Model,Submodel,Years"];
    for (let i = 0; i < 3953; i++) fitmentLines.push(`P${i % 1021},Nissan,Frontier,SV,${2010 + (i % 15)}`);
    const vehicleLines = ["Year,Make,Model,VehicleType,Submodel,BodyType"];
    for (let i = 0; i < 70188; i++) vehicleLines.push(`${2000 + (i % 26)},Make${i % 40},Model${i % 300},Truck,SV,Sport Utility`);
    const started = performance.now();
    const products = parseProductMatrix(parseCsvMatrix(productLines.join("\n")));
    const fitment = parseFitmentMatrix(parseCsvMatrix(fitmentLines.join("\n")));
    const vehicles = parseVehicleMatrix(parseCsvMatrix(vehicleLines.join("\n")));
    const elapsed = performance.now() - started;
    assert.equal(products.rows.length, 1021);
    assert.equal(fitment.rows.length, 3953);
    assert.equal(vehicles.rows.length, 70188);
    const payload = Buffer.byteLength(JSON.stringify(vehicles.rows));
    assert.ok(payload < 20_000_000, `vehicle payload ${payload} bytes`);
    assert.ok(elapsed < 3000, `parse took ${elapsed.toFixed(0)}ms`);
    console.log(`parse timings ms=${elapsed.toFixed(0)} vehicle-json-bytes=${payload}`);
  });
});
