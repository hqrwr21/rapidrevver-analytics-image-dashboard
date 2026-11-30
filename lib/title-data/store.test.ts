import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  assertTitleCommand,
  assertTitleObjectKey,
  datasetKeys,
  DEFAULT_B2_ENDPOINT,
  titleDataPrefix,
  titleObjectKey,
  titleStoreConfig,
  titleStoreStatus,
} from "./store.ts";

const ENV_KEYS = ["DATA_B2_BUCKET", "DATA_B2_KEY_ID", "DATA_B2_APP_KEY", "DATA_B2_ENDPOINT", "DATA_B2_PREFIX", "B2_DATA_ENDPOINT", "B2_IMAGE_ENDPOINT", "B2_IMAGE_KEY_ID", "B2_IMAGE_APP_KEY"] as const;
const saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

function clearEnv() {
  for (const key of ENV_KEYS) delete process.env[key];
}

describe("title data prefix", () => {
  it("keeps every dataset and backup under title-data/", () => {
    clearEnv();
    assert.equal(titleDataPrefix(), "title-data/");
    for (const name of ["products", "fitment", "vehicles", "presets", "titles"] as const) {
      const keys = datasetKeys(name, "json", "2026-11-30T00-00-00Z");
      assert.equal(keys.current, `title-data/${name}/current.json`);
      assert.equal(keys.backup, `title-data/backups/${name}/2026-11-30T00-00-00Z.json`);
      assert.equal(keys.current.includes("http"), false);
    }
  });

  it("honors DATA_B2_PREFIX and still refuses to leave it", () => {
    clearEnv();
    process.env.DATA_B2_PREFIX = "/catalog-titles/";
    assert.equal(titleObjectKey("products", "current.json"), "catalog-titles/products/current.json");
    assert.throws(() => titleObjectKey("..", "masterlist.csv"), /outside/);
    assert.throws(() => titleObjectKey("products", "..", "ads.csv"), /outside/);
    assert.throws(() => assertTitleObjectKey("catalog-titles/../rapid-revver.csv"), /outside/);
    assert.throws(() => assertTitleObjectKey("catalog-titles/%2e%2e/secret.csv"), /outside/);
    assert.throws(() => assertTitleObjectKey("ads-report.csv"), /outside/);
  });

  it("rejects a prefix that climbs out of the bucket", () => {
    clearEnv();
    process.env.DATA_B2_PREFIX = "../";
    assert.throws(() => titleDataPrefix(), /inside the bucket/);
    assert.equal(titleStoreStatus().configured, false);
  });
});

describe("title command guard", () => {
  it("allows reads and lists inside the prefix and blocks the rest of the bucket", () => {
    clearEnv();
    process.env.DATA_B2_BUCKET = "rapid-revver";
    assertTitleCommand({ Bucket: "rapid-revver", Key: "title-data/products/current.json" });
    assertTitleCommand({ Bucket: "rapid-revver", Prefix: "title-data/" });
    assertTitleCommand({ Bucket: "rapid-revver", Prefix: "title-data/backups/products/" });
    assert.throws(() => assertTitleCommand({ Key: "masterlists/live.csv" }), /outside/);
    assert.throws(() => assertTitleCommand({ Prefix: "" }), /outside/);
    assert.throws(() => assertTitleCommand({ Prefix: "ads/" }), /outside/);
    assert.throws(() => assertTitleCommand({
      Delete: { Objects: [{ Key: "title-data/../ads-report.csv" }] },
    }), /outside/);
    assert.throws(() => assertTitleCommand({ CopySource: "rapid-revver/masterlist.csv" }), /outside/);
    assert.throws(() => assertTitleCommand({ Bucket: "oxgord-media", Key: "title-data/products/current.json" }), /another bucket/);
  });
});

describe("credentials", () => {
  it("is configured with only DATA_B2_BUCKET when the image key is already set", () => {
    clearEnv();
    process.env.DATA_B2_BUCKET = "rapid-revver";
    process.env.B2_IMAGE_KEY_ID = "image-key-id";
    process.env.B2_IMAGE_APP_KEY = "image-app-key";
    const config = titleStoreConfig();
    assert.equal(config.keyId, "image-key-id");
    assert.equal(config.appKey, "image-app-key");
    assert.equal(config.endpoint, DEFAULT_B2_ENDPOINT);
    assert.equal(titleStoreStatus().configured, true);
    assert.equal(titleStoreStatus().prefix, "title-data/");
  });

  it("prefers DATA_B2 keys and the existing endpoint chain", () => {
    clearEnv();
    process.env.DATA_B2_BUCKET = "rapid-revver";
    process.env.DATA_B2_KEY_ID = "data-key";
    process.env.DATA_B2_APP_KEY = "data-secret";
    process.env.B2_IMAGE_KEY_ID = "image-key-id";
    process.env.B2_IMAGE_APP_KEY = "image-app-key";
    process.env.B2_IMAGE_ENDPOINT = "https://s3.us-west-004.backblazeb2.com";
    const config = titleStoreConfig();
    assert.equal(config.keyId, "data-key");
    assert.equal(config.appKey, "data-secret");
    assert.equal(config.endpoint, "https://s3.us-west-004.backblazeb2.com");
  });
});
