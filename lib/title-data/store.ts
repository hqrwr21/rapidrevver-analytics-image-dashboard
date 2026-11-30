import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

export type DatasetName = "products" | "fitment" | "vehicles" | "presets" | "titles";

export type StoreStatus = {
  configured: boolean;
  bucket: string;
};

type CacheEntry = { at: number; body: string };
const cache = new Map<string, CacheEntry>();
const CACHE_MS = 30_000;

export function titleStoreStatus(): StoreStatus {
  const bucket = process.env.DATA_B2_BUCKET || "";
  const keyId = process.env.DATA_B2_KEY_ID || "";
  const appKey = process.env.DATA_B2_APP_KEY || "";
  const endpoint = process.env.DATA_B2_ENDPOINT || process.env.B2_DATA_ENDPOINT || process.env.B2_IMAGE_ENDPOINT || "";
  return { configured: Boolean(bucket && keyId && appKey && endpoint), bucket };
}

function client(): S3Client {
  const endpoint = process.env.DATA_B2_ENDPOINT || process.env.B2_DATA_ENDPOINT || process.env.B2_IMAGE_ENDPOINT || "";
  return new S3Client({
    endpoint,
    region: process.env.B2_REGION || "us-west-004",
    credentials: {
      accessKeyId: process.env.DATA_B2_KEY_ID || "",
      secretAccessKey: process.env.DATA_B2_APP_KEY || "",
    },
    forcePathStyle: true,
  });
}

function encode(data: unknown): { body: string; extension: "json" | "ndjson" } {
  if (Array.isArray(data) && data.length > 2000) {
    return { body: data.map((row) => JSON.stringify(row)).join("\n"), extension: "ndjson" };
  }
  return { body: JSON.stringify(data), extension: "json" };
}

function decode(body: string, extension: string): unknown {
  if (extension === "ndjson") {
    return body.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => JSON.parse(line));
  }
  return JSON.parse(body);
}

async function readKey(bucket: string, key: string): Promise<string | null> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.body;
  try {
    const response = await client().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    const body = await response.Body?.transformToString();
    if (!body) return null;
    cache.set(key, { at: Date.now(), body });
    return body;
  } catch {
    return null;
  }
}

export async function loadDataset(name: DatasetName): Promise<unknown> {
  const status = titleStoreStatus();
  if (!status.configured) return name === "presets" ? [] : [];
  const json = await readKey(status.bucket, `${name}/current.json`);
  if (json) return decode(json, "json");
  const ndjson = await readKey(status.bucket, `${name}/current.ndjson`);
  if (ndjson) return decode(ndjson, "ndjson");
  return [];
}

export async function saveDataset(name: DatasetName, data: unknown, mode: "replace" | "append"): Promise<void> {
  const status = titleStoreStatus();
  if (!status.configured) throw new Error("Data bucket not configured");
  let next = data;
  if (mode === "append" && Array.isArray(data)) {
    const current = await loadDataset(name);
    next = [...(Array.isArray(current) ? current : []), ...data];
  }
  const encoded = encode(next);
  const key = `${name}/current.${encoded.extension}`;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backup = `backups/${name}/${stamp}.${encoded.extension}`;
  const s3 = client();
  await s3.send(new PutObjectCommand({ Bucket: status.bucket, Key: backup, Body: encoded.body, ContentType: "application/json" }));
  await s3.send(new PutObjectCommand({ Bucket: status.bucket, Key: key, Body: encoded.body, ContentType: "application/json" }));
  cache.set(key, { at: Date.now(), body: encoded.body });
  cache.delete(`${name}/current.${encoded.extension === "json" ? "ndjson" : "json"}`);
}
