import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

export type DatasetName = "products" | "fitment" | "vehicles" | "presets" | "titles";

export type StoreStatus = {
  configured: boolean;
  bucket: string;
  prefix: string;
};

/** Endpoint used when DATA_B2_ENDPOINT, B2_DATA_ENDPOINT, and B2_IMAGE_ENDPOINT are all unset. */
export const DEFAULT_B2_ENDPOINT = "https://s3.us-west-004.backblazeb2.com";

const DEFAULT_PREFIX = "title-data";

type CacheEntry = { at: number; body: string };
const cache = new Map<string, CacheEntry>();
const CACHE_MS = 30_000;

function cacheKey(bucket: string, key: string): string {
  return `${bucket}\n${key}`;
}

export function clearTitleDataCache(): void {
  cache.clear();
}

type TitleCommandInput = {
  Bucket?: string;
  Key?: string;
  Prefix?: string;
  CopySource?: string;
  Delete?: { Objects?: { Key?: string }[] };
};

function decodeKey(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new Error("Refusing a title-data key outside the prefix");
  }
}

/** Folder inside the bucket. Defaults to title-data/. Rejects anything that could climb out. */
export function titleDataPrefix(): string {
  const raw = (process.env.DATA_B2_PREFIX || DEFAULT_PREFIX).trim();
  const cleaned = decodeKey(raw).replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  const parts = cleaned.split("/");
  if (!cleaned || parts.some((part) => !part || part === "." || part === "..")) {
    throw new Error("DATA_B2_PREFIX must stay inside the bucket");
  }
  return `${parts.join("/")}/`;
}

function normalizeKey(key: string): string {
  return decodeKey(key).replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+$/, "");
}

/** Throws unless `key` is the prefix itself or a file strictly inside it. */
export function assertTitleObjectKey(key: string): void {
  const prefix = titleDataPrefix();
  const prefixBare = prefix.slice(0, -1);
  const normalized = normalizeKey(key);
  const inside = normalized === prefixBare || normalized.startsWith(prefix);
  const rest = normalized === prefixBare ? "" : inside ? normalized.slice(prefix.length) : normalized;
  const escaped = rest !== "" && rest.split("/").some((part) => part === "" || part === "." || part === "..");
  if (!inside || escaped) {
    throw new Error(`Refusing a title-data key outside ${prefix}`);
  }
}

/** Join path parts under the prefix. Never returns a URL. */
export function titleObjectKey(...parts: string[]): string {
  const relative = parts.map((part) => part.replace(/^\/+|\/+$/g, "")).join("/");
  const key = `${titleDataPrefix()}${relative}`;
  assertTitleObjectKey(key);
  return key;
}

export function datasetKeys(name: DatasetName, extension: "json" | "ndjson", stamp = ""): { current: string; backup: string } {
  return {
    current: titleObjectKey(name, `current.${extension}`),
    backup: titleObjectKey("backups", name, `${stamp || "pending"}.${extension}`),
  };
}

/** First pair that has both an id and a secret. Never mix an id from one pair with a secret from another. */
export function titleStoreCredentials(): { keyId: string; appKey: string } {
  const pairs: [string | undefined, string | undefined][] = [
    [process.env.DATA_B2_KEY_ID, process.env.DATA_B2_APP_KEY],
    [process.env.B2_DATA_KEY_ID, process.env.B2_DATA_APP_KEY],
    [process.env.B2_IMAGE_KEY_ID, process.env.B2_IMAGE_APP_KEY],
  ];
  for (const [keyId, appKey] of pairs) {
    if (keyId && appKey) return { keyId, appKey };
  }
  return { keyId: "", appKey: "" };
}

export function titleStoreConfig(): { bucket: string; keyId: string; appKey: string; endpoint: string; prefix: string } {
  let prefix = "";
  try {
    prefix = titleDataPrefix();
  } catch {
    prefix = "";
  }
  const credentials = titleStoreCredentials();
  return {
    bucket: process.env.DATA_B2_BUCKET || process.env.B2_DATA_BUCKET || "",
    keyId: credentials.keyId,
    appKey: credentials.appKey,
    endpoint: process.env.DATA_B2_ENDPOINT || process.env.B2_DATA_ENDPOINT || process.env.B2_IMAGE_ENDPOINT || DEFAULT_B2_ENDPOINT,
    prefix,
  };
}

export function titleStoreStatus(): StoreStatus {
  const config = titleStoreConfig();
  return {
    configured: Boolean(config.bucket && config.keyId && config.appKey && config.endpoint && config.prefix),
    bucket: config.bucket,
    prefix: config.prefix,
  };
}

/** Every S3 call goes through this. List, copy, and delete are refused outside the prefix. */
export function assertTitleCommand(input: TitleCommandInput): void {
  const bucket = titleStoreConfig().bucket;
  if (input.Bucket && bucket && input.Bucket !== bucket) {
    throw new Error("Refusing a title-data request for another bucket");
  }
  if (input.Key) assertTitleObjectKey(input.Key);
  if (input.Prefix !== undefined) assertTitleObjectKey(input.Prefix);
  if (input.CopySource) {
    const source = decodeKey(input.CopySource);
    const slash = source.indexOf("/");
    assertTitleObjectKey(slash >= 0 ? source.slice(slash + 1) : source);
  }
  for (const object of input.Delete?.Objects || []) {
    if (!object.Key) throw new Error("Refusing a title-data delete without a key");
    assertTitleObjectKey(object.Key);
  }
}

function client(): S3Client {
  const config = titleStoreConfig();
  return new S3Client({
    endpoint: config.endpoint,
    region: process.env.B2_REGION || "us-west-004",
    credentials: {
      accessKeyId: config.keyId,
      secretAccessKey: config.appKey,
    },
    forcePathStyle: true,
  });
}

async function sendGuarded(command: GetObjectCommand | PutObjectCommand | DeleteObjectCommand | ListObjectsV2Command) {
  assertTitleCommand(command.input);
  return client().send(command as never);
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

export function isMissingTitleObject(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = "name" in error ? String(error.name) : "";
  if (name === "NoSuchKey" || name === "NotFound") return true;
  const status = "$metadata" in error ? (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode : undefined;
  return status === 404;
}

async function readKey(bucket: string, key: string): Promise<string | null> {
  assertTitleObjectKey(key);
  const hit = cache.get(cacheKey(bucket, key));
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.body;
  try {
    const response = await sendGuarded(new GetObjectCommand({ Bucket: bucket, Key: key })) as { Body?: { transformToString: () => Promise<string> } };
    const body = await response.Body?.transformToString();
    if (!body) return null;
    cache.set(cacheKey(bucket, key), { at: Date.now(), body });
    return body;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Refusing")) throw error;
    if (isMissingTitleObject(error)) return null;
    throw error;
  }
}

export async function listTitleKeys(): Promise<string[]> {
  const status = titleStoreStatus();
  if (!status.configured) return [];
  const keys: string[] = [];
  let token: string | undefined;
  do {
    const page = await sendGuarded(new ListObjectsV2Command({
      Bucket: status.bucket,
      Prefix: status.prefix,
      ContinuationToken: token,
    })) as { Contents?: { Key?: string }[]; IsTruncated?: boolean; NextContinuationToken?: string };
    for (const item of page.Contents || []) if (item.Key) keys.push(item.Key);
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return keys;
}

export async function loadDataset(name: DatasetName): Promise<unknown> {
  const status = titleStoreStatus();
  if (!status.configured) return [];
  const jsonKey = datasetKeys(name, "json").current;
  const json = await readKey(status.bucket, jsonKey);
  if (json) return decode(json, "json");
  const ndjsonKey = datasetKeys(name, "ndjson").current;
  const ndjson = await readKey(status.bucket, ndjsonKey);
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
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const keys = datasetKeys(name, encoded.extension, stamp);
  const backup = new PutObjectCommand({ Bucket: status.bucket, Key: keys.backup, Body: encoded.body, ContentType: "application/json" });
  const current = new PutObjectCommand({ Bucket: status.bucket, Key: keys.current, Body: encoded.body, ContentType: "application/json" });
  await sendGuarded(backup);
  await sendGuarded(current);
  const other = datasetKeys(name, encoded.extension === "json" ? "ndjson" : "json").current;
  await sendGuarded(new DeleteObjectCommand({ Bucket: status.bucket, Key: other }));
  cache.set(cacheKey(status.bucket, keys.current), { at: Date.now(), body: encoded.body });
  cache.delete(cacheKey(status.bucket, other));
}
