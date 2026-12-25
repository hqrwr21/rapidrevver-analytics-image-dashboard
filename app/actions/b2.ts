"use server";

import { 
  S3Client, ListObjectsV2Command, 
  DeleteObjectCommand, GetObjectCommand, PutObjectCommand,
  PutBucketCorsCommand, CopyObjectCommand
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getBucketForAlbum, IMAGE_BUCKET_LIST } from "../../lib/image-bulk";
import { isAllowedVideoFile, videoContentType } from "../../lib/video-files";

// Connection for CSV Data (rapid-revver)
const s3Data = new S3Client({
  endpoint: process.env.B2_DATA_ENDPOINT,
  region: process.env.B2_REGION || "us-west-004",
  credentials: {
    accessKeyId: process.env.B2_DATA_KEY_ID!,
    secretAccessKey: process.env.B2_DATA_APP_KEY!,
  },
  forcePathStyle: true,
});

// Connection for Images (Master Key to access OX, FR, MUA, CAB)
const s3Images = new S3Client({
  endpoint: process.env.B2_IMAGE_ENDPOINT,
  region: process.env.B2_REGION || "us-west-004",
  credentials: {
    accessKeyId: process.env.B2_IMAGE_KEY_ID!,
    secretAccessKey: process.env.B2_IMAGE_APP_KEY!,
  },
  forcePathStyle: true,
});

function isBrandMediaFolder(folder: string) {
  return folder.startsWith("images/") || folder.startsWith("videos/");
}

function albumFromMediaFolder(folder: string) {
  const prefix = folder.startsWith("videos/") ? "videos/" : "images/";
  return folder.slice(prefix.length).replace(/\/+$/, "");
}

function getS3Target(folder: string, explicitBucket?: string) {
  if (isBrandMediaFolder(folder)) {
    const albumName = albumFromMediaFolder(folder);
    const bucket = explicitBucket || getBucketForAlbum(albumName);
    return { client: s3Images, bucket };
  }
  return { client: s3Data, bucket: process.env.B2_DATA_BUCKET || 'rapid-revver' };
}

async function listBrandMedia(prefix: "images/" | "videos/") {
  const allFiles: {name: string, date: number, bucket: string}[] = [];

  for (const b of IMAGE_BUCKET_LIST) {
    try {
      let isTruncated = true, continuationToken: string | undefined = undefined;
      while (isTruncated) {
        const response: any = await s3Images.send(new ListObjectsV2Command({ Bucket: b, Prefix: prefix, ContinuationToken: continuationToken }));
        if (response.Contents) {
          allFiles.push(...response.Contents.map((obj: any) => ({ name: obj.Key?.replace(prefix, ""), date: obj.LastModified ? new Date(obj.LastModified).getTime() : 0, bucket: b })).filter((obj: any) => {
            if (!obj.name || String(obj.name).endsWith("/")) return false;
            if (prefix === "videos/") {
              const fileName = String(obj.name).includes("/") ? String(obj.name).slice(String(obj.name).lastIndexOf("/") + 1) : String(obj.name);
              return isAllowedVideoFile(fileName);
            }
            return true;
          }));
        }
        isTruncated = response.IsTruncated ?? false; continuationToken = response.NextContinuationToken;
      }
    } catch (e) {
      // A missing or empty brand bucket should never hide videos or images in the others.
      console.error("Error listing", b, e);
    }
  }
  return allFiles;
}

export async function unlockBackblazeCors() {
  const corsConfig = { CORSConfiguration: { CORSRules: [{ AllowedOrigins: ["*"], AllowedMethods: ["GET", "PUT", "POST", "DELETE", "HEAD"], AllowedHeaders: ["*"], ExposeHeaders: ["ETag"], MaxAgeSeconds: 3000 }] } };
  try {
    await s3Data.send(new PutBucketCorsCommand({ Bucket: process.env.B2_DATA_BUCKET || 'rapid-revver', ...corsConfig }));
    const skipped: string[] = [];
    for (const bucket of IMAGE_BUCKET_LIST) {
      try {
        await s3Images.send(new PutBucketCorsCommand({ Bucket: bucket, ...corsConfig }));
      } catch (error) {
        // A brand bucket that has not been created yet should not block the others.
        console.error("CORS setup skipped for", bucket, error);
        skipped.push(bucket);
      }
    }
    if (skipped.length === IMAGE_BUCKET_LIST.length) {
      return { success: false, error: `Could not update CORS for ${skipped.join(", ")}` };
    }
    return { success: true, skipped };
  } catch (error: any) { return { success: false, error: error.message }; }
}

export async function renameImageInB2(oldName: string, newName: string, folder: string) {
  const { client, bucket } = getS3Target(folder);
  try {
    await client.send(new CopyObjectCommand({ Bucket: bucket, CopySource: encodeURI(`${bucket}/${folder}${oldName}`), Key: `${folder}${newName}` }));
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: `${folder}${oldName}` }));
    return { success: true };
  } catch (error: any) { return { success: false, error: error.message }; }
}

export async function renameAlbumInB2(oldAlbum: string, newAlbum: string) {
  const oldBucket = getBucketForAlbum(oldAlbum);
  const newBucket = getBucketForAlbum(newAlbum);
  const oldPrefix = `images/${oldAlbum}/`;
  const newPrefix = `images/${newAlbum}/`;

  try {
    const command = new ListObjectsV2Command({ Bucket: oldBucket, Prefix: oldPrefix });
    const response: any = await s3Images.send(command);
    const files = response.Contents || [];

    for (const file of files) {
      if (!file.Key) continue;
      const fileName = file.Key.replace(oldPrefix, "");
      await s3Images.send(new CopyObjectCommand({ Bucket: newBucket, CopySource: encodeURI(`${oldBucket}/${file.Key}`), Key: `${newPrefix}${fileName}` }));
      await s3Images.send(new DeleteObjectCommand({ Bucket: oldBucket, Key: file.Key }));
    }
    return { success: true };
  } catch (error: any) { return { success: false, error: error.message }; }
}

export async function listFiles(folder: string): Promise<string[]> {
  try {
    const { client, bucket } = getS3Target(folder);
    let isTruncated = true, continuationToken: string | undefined = undefined;
    const allFiles: string[] = [];
    while (isTruncated) {
      const response: any = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: folder, ContinuationToken: continuationToken }));
      if (response.Contents) allFiles.push(...response.Contents.map((obj: any) => obj.Key?.replace(folder, "")).filter(Boolean) as string[]);
      isTruncated = response.IsTruncated ?? false; continuationToken = response.NextContinuationToken;
    }
    return allFiles;
  } catch (error) { return []; }
}

export async function listFilesWithDetails(folder: string): Promise<{name: string, date: number, bucket?: string}[]> {
  if (folder === 'images/' || folder === 'videos/') {
    // Search ALL brand buckets simultaneously so one missing bucket never hides the others.
    return listBrandMedia(folder);
  }

  // Standard CSV data lookup
  try {
    const { client, bucket } = getS3Target(folder);
    let isTruncated = true, continuationToken: string | undefined = undefined;
    const allFiles: {name: string, date: number}[] = [];
    while (isTruncated) {
      const response: any = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: folder, ContinuationToken: continuationToken }));
      if (response.Contents) allFiles.push(...response.Contents.map((obj: any) => ({ name: obj.Key?.replace(folder, ""), date: obj.LastModified ? new Date(obj.LastModified).getTime() : 0 })).filter((obj: any) => Boolean(obj.name)));
      isTruncated = response.IsTruncated ?? false; continuationToken = response.NextContinuationToken;
    }
    return allFiles;
  } catch (error) { return []; }
}

export async function deleteFileFromB2(fileName: string, folder: string, explicitBucket?: string) {
  const { client, bucket } = getS3Target(folder, explicitBucket);
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: `${folder}${fileName}` }));
  return true;
}

export async function getPresignedUploadUrl(fileName: string, folderPrefix: string, contentType: string) {
  let bucketName = process.env.B2_DATA_BUCKET || 'rapid-revver';
  let targetClient = s3Data;
  let signedType = contentType;

  // Route directly to the appropriate brand bucket based on the folder string
  if (isBrandMediaFolder(folderPrefix)) {
    const albumName = albumFromMediaFolder(folderPrefix);
    bucketName = getBucketForAlbum(albumName);
    targetClient = s3Images;
  }

  if (folderPrefix.startsWith("videos/")) {
    if (!isAllowedVideoFile(fileName)) {
      throw new Error("Only .mp4, .mov, and .webm videos can be uploaded.");
    }
    signedType = videoContentType(fileName, contentType);
  }

  const command = new PutObjectCommand({ Bucket: bucketName, Key: `${folderPrefix}${fileName}`, ContentType: signedType });
  return getSignedUrl(targetClient, command, { expiresIn: 3600 });
}

export async function getPresignedDownloadUrl(fileName: string, folder: string) {
  const { client, bucket } = getS3Target(folder);
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: `${folder}${fileName}` }), { expiresIn: 3600 });
}