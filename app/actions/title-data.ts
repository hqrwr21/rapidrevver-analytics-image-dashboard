"use server";

import { cookies } from "next/headers";
import { loadDataset, saveDataset, titleStoreStatus, type DatasetName } from "../../lib/title-data/store";

async function assertSession() {
  const jar = await cookies();
  if (!jar.get("auth_session")) throw new Error("Not signed in");
}

export async function getTitleStoreStatus(): Promise<{ configured: boolean; bucket: string; prefix: string }> {
  await assertSession();
  const status = titleStoreStatus();
  return { configured: status.configured, bucket: status.bucket, prefix: status.prefix };
}

export async function readTitleDataset(name: DatasetName): Promise<unknown> {
  await assertSession();
  return loadDataset(name);
}

export async function writeTitleDataset(name: DatasetName, data: unknown, mode: "replace" | "append"): Promise<{ ok: true } | { ok: false; error: string }> {
  await assertSession();
  try {
    await saveDataset(name, data, mode);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Save failed" };
  }
}
