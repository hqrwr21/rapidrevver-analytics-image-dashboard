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
  isMissingTitleObject,
  titleStoreStatus,
} from "./store.ts";

const ENV_KEYS = ["DATA_B2_BUCKET", "DATA_B2_KEY_ID", "DATA_B2_APP_KEY", "DATA_B2_ENDPOINT", "DATA_B2_PREFIX", "B2_DATA_BUCKET", "B2_DATA_KEY_ID", "B2_DATA_APP_KEY", "B2_DATA_ENDPOINT", "B2_IMAGE_ENDPOINT", "B2_IMAGE_KEY_ID", "B2_IMAGE_APP_KEY"] as const;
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

describe("title object errors", () => {
  it("treats a missing object as empty and a bad key as an error", () => {
    assert.equal(isMissingTitleObject({ name: "NoSuchKey" }), true);
    assert.equal(isMissingTitleObject({ name: "NotFound", $metadata: { httpStatusCode: 404 } }), true);
    assert.equal(isMissingTitleObject({ name: "InvalidAccessKeyId", $metadata: { httpStatusCode: 403 } }), false);
    assert.equal(isMissingTitleObject({ name: "AccessDenied", $metadata: { httpStatusCode: 403 } }), false);
    assert.equal(isMissingTitleObject(new Error("network")), false);
  });
});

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
  it("uses the existing B2_DATA bucket and key without DATA_B2_* or the image key", () => {
    clearEnv();
    process.env.B2_DATA_BUCKET = "rapid-revver";
    process.env.B2_DATA_KEY_ID = "csv-key-id";
    process.env.B2_DATA_APP_KEY = "csv-app-key";
    process.env.B2_DATA_ENDPOINT = "https://s3.us-west-004.backblazeb2.com";
    const config = titleStoreConfig();
    assert.equal(config.bucket, "rapid-revver");
    assert.equal(config.keyId, "csv-key-id");
    assert.equal(config.appKey, "csv-app-key");
    assert.equal(config.endpoint, "https://s3.us-west-004.backblazeb2.com");
    assert.equal(titleStoreStatus().configured, true);
  });

  it("prefers a complete DATA_B2 pair, then B2_DATA, then the image pair", () => {
    clearEnv();
    process.env.B2_DATA_BUCKET = "rapid-revver";
    process.env.DATA_B2_KEY_ID = "override-id";
    process.env.DATA_B2_APP_KEY = "override-secret";
    process.env.B2_DATA_KEY_ID = "csv-key-id";
    process.env.B2_DATA_APP_KEY = "csv-app-key";
    process.env.B2_IMAGE_KEY_ID = "image-key-id";
    process.env.B2_IMAGE_APP_KEY = "image-app-key";
    assert.equal(titleStoreConfig().keyId, "override-id");
    assert.equal(titleStoreConfig().appKey, "override-secret");

    delete process.env.DATA_B2_KEY_ID;
    delete process.env.DATA_B2_APP_KEY;
    assert.equal(titleStoreConfig().keyId, "csv-key-id");
    assert.equal(titleStoreConfig().appKey, "csv-app-key");

    delete process.env.B2_DATA_KEY_ID;
    delete process.env.B2_DATA_APP_KEY;
    assert.equal(titleStoreConfig().keyId, "image-key-id");
    assert.equal(titleStoreConfig().appKey, "image-app-key");
    assert.equal(titleStoreConfig().endpoint, DEFAULT_B2_ENDPOINT);
  });

  it("skips a partial pair instead of mixing it with the next secret", () => {
    clearEnv();
    process.env.B2_DATA_BUCKET = "rapid-revver";
    process.env.DATA_B2_KEY_ID = "override-id-only";
    process.env.B2_DATA_KEY_ID = "csv-key-id";
    process.env.B2_DATA_APP_KEY = "csv-app-key";
    process.env.B2_IMAGE_KEY_ID = "image-key-id";
    process.env.B2_IMAGE_APP_KEY = "image-app-key";
    const config = titleStoreConfig();
    assert.equal(config.keyId, "csv-key-id");
    assert.equal(config.appKey, "csv-app-key");

    delete process.env.B2_DATA_APP_KEY;
    const image = titleStoreConfig();
    assert.equal(image.keyId, "image-key-id");
    assert.equal(image.appKey, "image-app-key");
    assert.equal(image.bucket, "rapid-revver");
  });

  it("lets DATA_B2_BUCKET and DATA_B2_ENDPOINT override the data-bucket values", () => {
    clearEnv();
    process.env.DATA_B2_BUCKET = "other-bucket";
    process.env.B2_DATA_BUCKET = "rapid-revver";
    process.env.B2_DATA_KEY_ID = "csv-key-id";
    process.env.B2_DATA_APP_KEY = "csv-app-key";
    process.env.DATA_B2_ENDPOINT = "https://data.example";
    process.env.B2_DATA_ENDPOINT = "https://s3.us-west-004.backblazeb2.com";
    const config = titleStoreConfig();
    assert.equal(config.bucket, "other-bucket");
    assert.equal(config.endpoint, "https://data.example");
  });
});
