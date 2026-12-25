export const VIDEO_PREFIX = "videos/";
export const VIDEO_EXTENSIONS = [".mp4", ".mov", ".webm"] as const;
export const VIDEO_ACCEPT = ".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm";

const VIDEO_CONTENT_TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
};

export function videoExtension(fileName: string): string {
  const base = fileName.split("/").pop() || fileName;
  const dot = base.lastIndexOf(".");
  return dot >= 0 ? base.slice(dot).toLowerCase() : "";
}

export function isAllowedVideoFile(fileName: string): boolean {
  return VIDEO_EXTENSIONS.includes(videoExtension(fileName) as (typeof VIDEO_EXTENSIONS)[number]);
}

/** Content-Type used for the presigned PUT. Extension wins so .mov stays video/quicktime. */
export function videoContentType(fileName: string, browserType?: string): string {
  const mapped = VIDEO_CONTENT_TYPES[videoExtension(fileName)];
  if (mapped) return mapped;
  if (browserType && browserType.startsWith("video/")) return browserType;
  return "application/octet-stream";
}

export function videoFolder(album: string): string {
  return album === "Uncategorized" || !album ? VIDEO_PREFIX : `${VIDEO_PREFIX}${album}/`;
}

export function albumFromVideoPath(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash >= 0 ? path.slice(0, slash) : "Uncategorized";
}
