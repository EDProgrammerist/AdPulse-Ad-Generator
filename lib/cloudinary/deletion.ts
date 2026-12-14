import "server-only";

import { z } from "zod";
import { basicAuthorization, cloudinaryConfig, CloudinaryError, uploadsFolder } from "./assets";

const cloudAsset = z.object({ asset_id: z.string().min(1), public_id: z.string().min(1) });
const listing = z.object({ resources: z.array(cloudAsset), next_cursor: z.string().min(1).optional() });
const destroyed = z.object({ deleted: z.record(z.string(), z.string()) });
const backupResult = z.looseObject({ error: z.never().optional() });

function adminRequest(path: string, method: "GET" | "DELETE", body?: URLSearchParams) {
  const { cloudName, apiKey, apiSecret } = cloudinaryConfig();
  return fetch(`https://api.cloudinary.com/v1_1/${cloudName}/resources${path}`, {
    method,
    body,
    headers: { Authorization: basicAuthorization(apiKey, apiSecret) },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8_000),
  });
}

export async function lookupDeletionImage(publicId: string) {
  const response = await adminRequest(`/image/authenticated/${encodeURIComponent(publicId)}`, "GET");
  if (response.status === 404) return null;
  if (!response.ok) throw new CloudinaryError(`Cloudinary image lookup returned ${response.status}.`);
  const asset = cloudAsset.parse(await response.json());
  if (asset.public_id !== publicId) throw new CloudinaryError("Cloudinary returned a different image.");
  return asset.asset_id;
}

export async function listPersonalUploads(userId: string, cursor: string | undefined) {
  const prefix = `${uploadsFolder({ userId, organizationId: null })}/`;
  const query = new URLSearchParams({ prefix, max_results: "50" });
  if (cursor) query.set("next_cursor", cursor);
  const response = await adminRequest(`/image/authenticated?${query}`, "GET");
  if (!response.ok) throw new CloudinaryError(`Cloudinary upload listing returned ${response.status}.`);
  const page = listing.parse(await response.json());
  if (page.resources.some(asset => !asset.public_id.startsWith(prefix))) throw new CloudinaryError("Cloudinary returned a different upload prefix.");
  return { images: page.resources.map(asset => ({ publicId: asset.public_id, assetId: asset.asset_id })), cursor: page.next_cursor };
}

export async function destroyImage(assetId: string) {
  const response = await adminRequest("", "DELETE", new URLSearchParams({ "asset_ids[]": assetId, invalidate: "true" }));
  if (!response.ok) throw new CloudinaryError(`Cloudinary image removal returned ${response.status}.`);
  const result = destroyed.parse(await response.json()).deleted[assetId];
  if (result !== "deleted" && result !== "not_found") throw new CloudinaryError("Cloudinary did not confirm removal for the requested image.");

  const backup = await adminRequest(`/backup/${encodeURIComponent(assetId)}`, "DELETE", new URLSearchParams({ all: "true" }));
  if (backup.status === 404) return;
  if (!backup.ok) throw new CloudinaryError(`Cloudinary backup removal returned ${backup.status}.`);
  if (backup.status !== 204) backupResult.parse(await backup.json());
}
