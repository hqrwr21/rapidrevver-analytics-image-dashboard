import {
  brandForImage,
  corePartNumber,
  getBucketForAlbum,
  IMAGE_ALBUM_TAGS,
  IMAGE_BRANDS,
  IMAGE_BUCKETS,
  indexCatalog,
  parseBulkCsv,
  previewBulkRows,
  templateCsv,
  type BulkPreviewRow,
  type CatalogImage,
  type ImageBrand,
  type IndexedImage,
  type ParsedBulkRow,
} from "./image-bulk.ts";
import {
  albumFromVideoPath,
  isAllowedVideoFile,
  VIDEO_ACCEPT,
  VIDEO_PREFIX,
  videoContentType,
  videoFolder,
} from "./video-files.ts";

export {
  albumFromVideoPath,
  brandForImage,
  corePartNumber,
  getBucketForAlbum,
  IMAGE_ALBUM_TAGS,
  IMAGE_BRANDS,
  IMAGE_BUCKETS,
  isAllowedVideoFile,
  parseBulkCsv,
  previewBulkRows,
  templateCsv,
  VIDEO_ACCEPT,
  VIDEO_PREFIX,
  videoContentType,
  videoFolder,
};

export type { BulkPreviewRow, CatalogImage, ImageBrand, IndexedImage, ParsedBulkRow };

export function isVideoCatalogEntry(file: CatalogImage): boolean {
  const raw = file.name || "";
  if (!raw || raw.endsWith("/")) return false;
  const fileName = raw.includes("/") ? raw.slice(raw.lastIndexOf("/") + 1) : raw;
  return isAllowedVideoFile(fileName);
}

export function indexVideoCatalog(files: CatalogImage[]): IndexedImage[] {
  return indexCatalog(files.filter(isVideoCatalogEntry));
}

export function videoDualLinks(
  video: Pick<IndexedImage, "album" | "fileName" | "bucket">,
): { link1: string; link2: string } {
  const safeAlbum = video.album === "Uncategorized" ? "" : `${encodeURIComponent(video.album)}/`;
  const objectPath = `${VIDEO_PREFIX}${safeAlbum}${encodeURIComponent(video.fileName)}`;
  return {
    link1: `https://${video.bucket}.s3.us-west-004.backblazeb2.com/${objectPath}`,
    link2: `https://s3.us-west-004.backblazeb2.com/${video.bucket}/${objectPath}`,
  };
}

export function groupVideosByPartNumber(catalog: IndexedImage[]): Record<string, IndexedImage[]> {
  const groups: Record<string, IndexedImage[]> = {};
  catalog.forEach((video) => {
    const key = video.core || "unknown";
    if (!groups[key]) groups[key] = [];
    groups[key].push(video);
  });
  Object.values(groups).forEach((items) => {
    items.sort((a, b) => a.fileName.localeCompare(b.fileName, undefined, { sensitivity: "base" }));
  });
  return groups;
}

export function previewVideoBulkRows(rows: ParsedBulkRow[], catalog: IndexedImage[]): BulkPreviewRow[] {
  return previewBulkRows(rows, catalog);
}

export function videoTemplateCsv(): string {
  return templateCsv();
}
