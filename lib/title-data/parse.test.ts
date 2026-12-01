import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  parseBulkMatrix,
  parseCsvMatrix,
  parseFitmentMatrix,
  parseProductMatrix,
  parseTitleMatrix,
  parseVehicleMatrix,
} from "./parse.ts";

describe("messy csv", () => {
  it("accepts a BOM, CRLF, quoted commas, blank rows, and extra columns", () => {
    const text = "\uFEFFVPN,Brand,Category,Color,Notes\r\nWS17,OxGord,Wheel Skins,\"Black, Gloss\",café\r\n\r\n,Missing,Wheel Skins,Red,skip\r\n";
    const parsed = parseProductMatrix(parseCsvMatrix(text));
    assert.equal(parsed.rows.length, 1);
    assert.equal(parsed.invalid, 1);
    assert.equal(parsed.rows[0].attributes.Color, "Black, Gloss");
    assert.equal(parsed.rows[0].attributes.Notes, "café");
    assert.equal(parsed.rows[0].brand, "OxGord");
  });

  it("expands a two-digit end year into the next century when needed", () => {
    const parsed = parseFitmentMatrix(parseCsvMatrix("Part,Make,Model,Submodel,Years\nWS17,Nissan,Frontier,SV,1998-02\n"));
    assert.deepEqual(parsed.rows.map((row) => row.year), [1998, 1999, 2000, 2001, 2002]);
    assert.equal(parsed.rows[0].trim, "SV");
  });

  it("parses five thousand product rows", () => {
    const lines = ["vpn,brand,category,color"];
    for (let i = 0; i < 5000; i++) lines.push(`P${i},OxGord,Wheel Skins,Black`);
    const parsed = parseProductMatrix(parseCsvMatrix(lines.join("\n")));
    assert.equal(parsed.rows.length, 5000);
    assert.equal(parsed.invalid, 0);
    assert.equal(parsed.rows[4999].vpn, "P4999");
  });

  it("keeps optional vehicle and title columns and flags a missing header", () => {
    const vehicles = parseVehicleMatrix(parseCsvMatrix("Year,Make,Model,VehicleType,BodyType\n2025,Nissan,Frontier,Truck,Sport Utility\nnope,Nissan,Frontier,Truck,Car\n"));
    assert.equal(vehicles.rows.length, 1);
    assert.equal(vehicles.invalid, 1);
    assert.equal(vehicles.rows[0].bodyType, "Sport Utility");
    assert.equal(vehicles.rows[0].vehicleType, "Truck");

    const titles = parseTitleMatrix(parseCsvMatrix("Brand,Marketplace SKU,Channel,Existing Title\nFuel Rider,FR-1,Amazon,Black Rim Covers\n"));
    assert.equal(titles.rows[0].sku, "FR-1");
    assert.equal(titles.rows[0].marketplace, "Amazon");
    assert.equal(titles.rows[0].title, "Black Rim Covers");

    const bulk = parseBulkMatrix(parseCsvMatrix("Marketplace,Brand,Marketplace SKU,VPN,Fitment Specific/Universal\nAmazon,OxGord,OX-1,\nWalmart,MotorUp America,MU-1,WS17,Universal\n"));
    assert.equal(bulk.invalid, 1);
    assert.equal(bulk.rows[0].fitmentMode, "universal");
    assert.equal(bulk.rows[0].marketplace, "Walmart");

    const missing = parseProductMatrix(parseCsvMatrix("Color\nBlack\n"));
    assert.match(missing.notes.join(" "), /VPN/);
  });
});
