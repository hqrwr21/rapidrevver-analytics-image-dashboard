import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { CreateBucketCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { clearTitleDataCache, listTitleKeys, loadDataset, saveDataset, titleStoreStatus } from "./store.ts";

const endpoint = "http://127.0.0.1:4568";
const bucket = "title-check";
const saved = ["DATA_B2_ENDPOINT", "DATA_B2_BUCKET", "DATA_B2_KEY_ID", "DATA_B2_APP_KEY", "DATA_B2_PREFIX", "B2_REGION", "B2_DATA_BUCKET", "B2_DATA_KEY_ID", "B2_DATA_APP_KEY", "B2_DATA_ENDPOINT", "B2_IMAGE_ENDPOINT", "B2_IMAGE_KEY_ID", "B2_IMAGE_APP_KEY"] as const;
const previous = Object.fromEntries(saved.map((key) => [key, process.env[key]]));

function rawClient() {
  return new S3Client({
    endpoint,
    region: "us-east-1",
    credentials: { accessKeyId: "S3RVER", secretAccessKey: "S3RVER" },
    forcePathStyle: true,
  });
}

function useStoreEnv() {
  process.env.DATA_B2_ENDPOINT = endpoint;
  process.env.DATA_B2_BUCKET = bucket;
  process.env.DATA_B2_KEY_ID = "S3RVER";
  process.env.DATA_B2_APP_KEY = "S3RVER";
  process.env.DATA_B2_PREFIX = "title-data";
  process.env.B2_REGION = "us-east-1";
  delete process.env.B2_DATA_BUCKET;
  delete process.env.B2_DATA_KEY_ID;
  delete process.env.B2_DATA_APP_KEY;
  delete process.env.B2_DATA_ENDPOINT;
  delete process.env.B2_IMAGE_ENDPOINT;
  delete process.env.B2_IMAGE_KEY_ID;
  delete process.env.B2_IMAGE_APP_KEY;
  clearTitleDataCache();
}

async function storeUp(): Promise<boolean> {
  try {
    await fetch(endpoint);
    return true;
  } catch {
    return false;
  }
}

async function everyKey(): Promise<string[]> {
  const page = await rawClient().send(new ListObjectsV2Command({ Bucket: bucket }));
  return (page.Contents || []).map((item) => item.Key || "").filter(Boolean);
}

describe("s3rver title store", () => {
  after(() => {
    for (const key of saved) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
    clearTitleDataCache();
  });

  it("keeps uploads, append, replace, backups, and a large set inside title-data/", async (t) => {
    if (!(await storeUp())) {
      t.skip("s3rver is not running");
      return;
    }
    useStoreEnv();
    const client = rawClient();
    try {
      await client.send(new CreateBucketCommand({ Bucket: bucket }));
    } catch (error) {
      const message = error instanceof Error ? `${error.name} ${error.message}` : String(error);
      if (!/already exists|BucketAlready/i.test(message)) throw error;
    }
    await client.send(new PutObjectCommand({ Bucket: bucket, Key: "ads/live.csv", Body: "keep", ContentType: "text/csv" }));

    await saveDataset("products", [
      { vpn: "WS17", brand: "OxGord", category: "Wheel Skins", attributes: { Color: "黑色" } },
      { vpn: "WS18", brand: "Fuel Rider", category: "Wheel Skins", attributes: { Color: "Chrome" } },
    ], "replace");
    await saveDataset("products", [{ vpn: "WS19", brand: "MotorUp America", category: "Hubcaps", attributes: {} }], "append");
    clearTitleDataCache();
    const appended = await loadDataset("products") as { vpn: string }[];
    assert.deepEqual(appended.map((row) => row.vpn), ["WS17", "WS18", "WS19"]);

    await saveDataset("products", [{ vpn: "ONLY", brand: "OxGord", category: "Wheel Skins", attributes: {} }], "replace");
    await saveDataset("fitment", [{ part: "WS17", make: "Nissan", model: "Frontier", trim: "SV", year: 2025 }], "replace");
    await saveDataset("vehicles", [{ year: 2025, make: "Nissan", model: "Frontier", vehicleType: "Truck", submodel: "SV", bodyType: "Sport Utility" }], "replace");
    await saveDataset("presets", [{ category: "Wheel Skins", items: [], phrases: ["Snap-On"], leadIn: "for" }], "replace");
    await saveDataset("titles", [{ brand: "Fuel Rider", sku: "FR-1", marketplace: "Amazon", title: "Black Rim Covers" }], "replace");

    const many = Array.from({ length: 5001 }, (_, index) => ({ vpn: `P${index}`, brand: "OxGord", category: "Wheel Skins", attributes: { Color: "Black" } }));
    await saveDataset("products", many, "replace");
    clearTitleDataCache();
    const loaded = await loadDataset("products") as { vpn: string; attributes?: { Color?: string } }[];
    assert.equal(loaded.length, 5001);
    assert.equal(loaded[0].vpn, "P0");

    const guarded = await listTitleKeys();
    assert.ok(guarded.every((key) => key.startsWith("title-data/")));
    assert.equal(guarded.some((key) => key === "title-data/products/current.ndjson"), true);
    assert.equal(guarded.some((key) => key === "title-data/products/current.json"), false);
    assert.equal(guarded.some((key) => key.startsWith("title-data/backups/products/")), true);
    assert.equal(guarded.some((key) => key.startsWith("title-data/fitment/")), true);
    assert.equal(guarded.some((key) => key.startsWith("title-data/vehicles/")), true);
    assert.equal(guarded.some((key) => key.startsWith("title-data/presets/")), true);
    assert.equal(guarded.some((key) => key.startsWith("title-data/titles/")), true);
    assert.equal(guarded.includes("ads/live.csv"), false);

    const all = await everyKey();
    assert.equal(all.includes("ads/live.csv"), true);
    assert.ok(all.filter((key) => key !== "ads/live.csv").every((key) => key.startsWith("title-data/")));
    const decoy = await client.send(new GetObjectCommand({ Bucket: bucket, Key: "ads/live.csv" }));
    assert.equal(await decoy.Body?.transformToString(), "keep");

    await assert.rejects(() => saveDataset("../ads" as "products", [{ vpn: "X" }], "replace"), /outside|inside the bucket/);
    process.env.DATA_B2_PREFIX = "../secret";
    clearTitleDataCache();
    await assert.rejects(() => saveDataset("products", [{ vpn: "X" }], "replace"), /inside the bucket|not configured/);
    const afterEscape = await everyKey();
    assert.deepEqual(afterEscape.filter((key) => !key.startsWith("title-data/") && key !== "ads/live.csv"), []);

    delete process.env.DATA_B2_BUCKET;
    clearTitleDataCache();
    assert.equal(titleStoreStatus().configured, false);
    assert.deepEqual(await loadDataset("titles"), []);
    await assert.rejects(() => saveDataset("titles", [], "replace"), /Data bucket not configured/);
  });
});
