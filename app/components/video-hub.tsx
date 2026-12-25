"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Film,
  Folder,
  Plus,
  Search,
  Trash2,
  Unlock,
  UploadCloud,
  X,
} from "lucide-react";
import {
  deleteFileFromB2,
  getPresignedUploadUrl,
  listFilesWithDetails,
  unlockBackblazeCors,
} from "../actions/b2";
import ImageBulkActions from "./image-bulk-actions";
import { Button, Card, EmptyState, LoadingState, PageHeader, Tabs } from "./ui";
import {
  brandForImage,
  getBucketForAlbum,
  groupVideosByPartNumber,
  IMAGE_ALBUM_TAGS,
  IMAGE_BRANDS,
  IMAGE_BUCKETS,
  indexVideoCatalog,
  isAllowedVideoFile,
  VIDEO_ACCEPT,
  videoContentType,
  videoDualLinks,
  videoFolder,
  type CatalogImage,
  type ImageBrand,
  type IndexedImage,
} from "../../lib/video-bulk";

type VideoFile = { name: string; date: number; bucket?: string };

function brandBadgeClass(brand: string) {
  if (brand === "MotorUp") return "bg-emerald-100 text-emerald-800";
  if (brand === "FuelRider") return "bg-amber-100 text-amber-800";
  if (brand === "Cabrillo") return "bg-violet-100 text-violet-800";
  return "bg-blue-100 text-blue-800";
}

function brandCountColor(brand: ImageBrand) {
  if (brand === "MotorUp") return "text-emerald-600";
  if (brand === "FuelRider") return "text-amber-600";
  if (brand === "Cabrillo") return "text-violet-600";
  return "text-blue-600";
}

function putWithProgress(
  url: string,
  file: File,
  contentType: string,
  onProgress: (ratio: number) => void,
): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => reject(new Error("Upload blocked by cloud storage."));
    xhr.send(file);
  });
}

function VideoPlayer({ src, title }: { src: string; title: string }) {
  return (
    <video
      className="h-full w-full bg-slate-950 object-contain"
      controls
      preload="metadata"
      playsInline
      src={src}
      title={title}
    >
      Your browser cannot play this video.
    </video>
  );
}

function DualLinkButtons({
  video,
  copiedKey,
  onCopied,
}: {
  video: IndexedImage;
  copiedKey: string;
  onCopied: (key: string) => void;
}) {
  const { link1, link2 } = videoDualLinks(video);
  const key1 = `${video.bucket}-${video.album}-${video.fileName}-1`;
  const key2 = `${video.bucket}-${video.album}-${video.fileName}-2`;
  const copy = async (text: string, key: string) => {
    await navigator.clipboard.writeText(text);
    onCopied(key);
  };
  return (
    <div className="grid grid-cols-2 gap-1.5">
      <button
        type="button"
        onClick={() => copy(link1, key1)}
        className={`rounded-md border px-2 py-1.5 text-[10px] font-bold ${copiedKey === key1 ? "border-emerald-200 bg-emerald-500 text-white" : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-blue-50 hover:text-blue-700"}`}
      >
        {copiedKey === key1 ? "Copied" : "Link 1"}
      </button>
      <button
        type="button"
        onClick={() => copy(link2, key2)}
        className={`rounded-md border px-2 py-1.5 text-[10px] font-bold ${copiedKey === key2 ? "border-emerald-200 bg-emerald-500 text-white" : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-amber-50 hover:text-amber-700"}`}
      >
        {copiedKey === key2 ? "Copied" : "Link 2"}
      </button>
    </div>
  );
}

function VideoLibrary({
  videos,
  loading,
  onChanged,
}: {
  videos: VideoFile[];
  loading: boolean;
  onChanged: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeAlbum, setActiveAlbum] = useState<string | null>(null);
  const [localAlbums, setLocalAlbums] = useState<string[]>([]);
  const [newAlbumName, setNewAlbumName] = useState("");
  const [newAlbumCategory, setNewAlbumCategory] = useState("");
  const [brandFilter, setBrandFilter] = useState<"All" | ImageBrand>("All");
  const [albumSearch, setAlbumSearch] = useState("");
  const [videoSearch, setVideoSearch] = useState("");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatusText, setUploadStatusText] = useState("");
  const [copiedKey, setCopiedKey] = useState("");
  const [uploadedBatchLinks, setUploadedBatchLinks] = useState<{ name: string; link1: string; link2: string }[] | null>(null);
  const [deletingKey, setDeletingKey] = useState("");

  const catalog = useMemo(() => indexVideoCatalog(videos), [videos]);

  const albumData = useMemo(() => {
    const data: Record<string, IndexedImage[]> = {};
    catalog.forEach((video) => {
      if (!data[video.album]) data[video.album] = [];
      data[video.album].push(video);
    });
    localAlbums.forEach((album) => {
      if (!data[album]) data[album] = [];
    });
    return data;
  }, [catalog, localAlbums]);

  const albums = Object.keys(albumData).sort();

  const brandCounts = useMemo(() => {
    const counts: Record<ImageBrand, number> = { OxGord: 0, MotorUp: 0, FuelRider: 0, Cabrillo: 0 };
    catalog.forEach((video) => {
      counts[video.brand] += 1;
    });
    return counts;
  }, [catalog]);

  const filteredAlbums = useMemo(() => {
    let filtered = albums;
    if (brandFilter !== "All") {
      filtered = filtered.filter((album) => brandForImage(album) === brandFilter);
    }
    if (albumSearch.trim()) {
      const terms = albumSearch.toLowerCase().split(/\s+/).filter(Boolean);
      filtered = filtered.filter((album) => {
        const searchable = album.toLowerCase().replace(/[-_\[\]]/g, " ");
        const albumHit = terms.every((term) => searchable.includes(term));
        const videoHit = (albumData[album] || []).some((video) =>
          terms.every((term) => video.fileName.toLowerCase().includes(term)),
        );
        return albumHit || videoHit;
      });
    }
    return filtered;
  }, [albums, albumData, albumSearch, brandFilter]);

  const globalMatches = useMemo(() => {
    if (!albumSearch.trim() && brandFilter === "All") return [];
    const terms = albumSearch.toLowerCase().split(/\s+/).filter(Boolean);
    return catalog.filter((video) => {
      if (brandFilter !== "All" && video.brand !== brandFilter) return false;
      if (terms.length === 0) return true;
      const haystack = `${video.album} ${video.fileName}`.toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }, [albumSearch, brandFilter, catalog]);

  const markCopied = (key: string) => {
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(""), 2000);
  };

  const handleCreateAlbum = () => {
    if (!newAlbumName.trim() || !newAlbumCategory) return;
    const cleanName = newAlbumName.trim();
    const finalName = newAlbumCategory === "None" ? cleanName : `[${newAlbumCategory}] ${cleanName}`;
    if (!localAlbums.includes(finalName) && !albums.includes(finalName)) {
      setLocalAlbums((current) => [...current, finalName]);
    }
    setNewAlbumName("");
    setNewAlbumCategory("");
  };

  const handleQueueFiles = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []).filter((file) => isAllowedVideoFile(file.name));
    const rejected = Array.from(event.target.files || []).length - files.length;
    if (rejected > 0) {
      window.alert("Only .mp4, .mov, and .webm videos can be uploaded.");
    }
    if (files.length > 0) setPendingFiles((current) => [...current, ...files]);
    event.target.value = "";
  };

  const handleBatchUpload = async () => {
    if (pendingFiles.length === 0 || !activeAlbum) return;
    setUploading(true);
    setUploadProgress(0);
    const folderPrefix = videoFolder(activeAlbum);
    const successfulUploads: { name: string; link1: string; link2: string }[] = [];
    const totalFiles = pendingFiles.length;

    for (let i = 0; i < totalFiles; i++) {
      const file = pendingFiles[i];
      setUploadStatusText(`Uploading ${i + 1} of ${totalFiles} - ${file.name}`);
      try {
        const contentType = videoContentType(file.name, file.type);
        const url = await getPresignedUploadUrl(file.name, folderPrefix, contentType);
        const ok = await putWithProgress(url, file, contentType, (ratio) => {
          setUploadProgress(((i + ratio) / totalFiles) * 100);
        });
        if (ok) {
          const bucket = getBucketForAlbum(activeAlbum);
          successfulUploads.push({
            name: file.name,
            ...videoDualLinks({ album: activeAlbum, fileName: file.name, bucket }),
          });
        }
      } catch (error) {
        console.error("Video upload error", file.name, error);
      }
    }

    setUploadProgress(100);
    setUploadStatusText("Finalizing batch...");
    window.setTimeout(() => {
      setPendingFiles([]);
      setUploading(false);
      setUploadProgress(0);
      onChanged();
      if (successfulUploads.length > 0) setUploadedBatchLinks(successfulUploads);
      else window.alert("Upload failed. Please check your network connection and try again.");
    }, 400);
  };

  const handleDeleteVideo = async (video: IndexedImage) => {
    if (!window.confirm(`Delete ${video.fileName} from ${video.album}? This cannot be undone.`)) return;
    const key = `${video.album}/${video.fileName}`;
    setDeletingKey(key);
    try {
      await deleteFileFromB2(video.fileName, videoFolder(video.album), video.bucket);
      onChanged();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Delete failed.");
    } finally {
      setDeletingKey("");
    }
  };

  const handleDeleteAlbum = async (albumName: string) => {
    const items = albumData[albumName] || [];
    if (items.length > 0) {
      if (!window.confirm(`Delete the album "${albumName}" and all ${items.length} videos inside it? This cannot be undone.`)) return;
      for (const video of items) {
        try {
          await deleteFileFromB2(video.fileName, videoFolder(albumName), video.bucket);
        } catch (error) {
          console.error("Album video delete skipped", video.fileName, error);
        }
      }
    } else if (!window.confirm(`Remove empty album "${albumName}"?`)) {
      return;
    }
    setLocalAlbums((current) => current.filter((album) => album !== albumName));
    if (activeAlbum === albumName) setActiveAlbum(null);
    onChanged();
  };

  if (loading) return <LoadingState label="Loading videos from the brand buckets..." />;

  const albumVideos = activeAlbum ? albumData[activeAlbum] || [] : [];
  const visibleAlbumVideos = albumVideos.filter((video) => {
    if (!videoSearch.trim()) return true;
    const terms = videoSearch.toLowerCase().split(/\s+/).filter(Boolean);
    return terms.every((term) => video.fileName.toLowerCase().includes(term));
  });

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <Card className="bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Videos</p>
          <p className="mt-1 text-2xl font-bold">{catalog.length.toLocaleString()}</p>
        </Card>
        {IMAGE_BRANDS.map((brand) => (
          <Card key={brand} className="bg-white p-4">
            <p className="text-xs font-medium text-slate-500">{brand} Media</p>
            <p className={`mt-1 text-2xl font-bold ${brandCountColor(brand)}`}>{brandCounts[brand].toLocaleString()}</p>
          </Card>
        ))}
      </div>

      {uploadedBatchLinks
        ? createPortal(
            <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 pt-6 backdrop-blur-sm">
              <div className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 p-5">
                  <div className="flex items-center space-x-2 text-emerald-600">
                    <CheckCircle2 className="h-6 w-6" />
                    <h3 className="text-lg font-bold text-slate-800">Batch Upload Complete ({uploadedBatchLinks.length} Videos)</h3>
                  </div>
                  <button type="button" aria-label="Close upload links" onClick={() => setUploadedBatchLinks(null)} className="rounded-full p-1 text-slate-400 hover:bg-slate-200">
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <div className="flex-1 space-y-3 overflow-y-auto p-6">
                  {uploadedBatchLinks.map((item) => (
                    <div key={item.name} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                      <span className="block truncate font-bold text-slate-800">{item.name}</span>
                      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                        <div className="flex items-center justify-between rounded border bg-white p-2">
                          <span className="truncate pr-2 text-[10px] font-semibold text-blue-600">{item.link1}</span>
                          <button type="button" className="whitespace-nowrap text-[10px] font-bold text-slate-600 hover:text-blue-600" onClick={() => navigator.clipboard.writeText(item.link1)}>Copy</button>
                        </div>
                        <div className="flex items-center justify-between rounded border bg-white p-2">
                          <span className="truncate pr-2 text-[10px] font-semibold text-amber-600">{item.link2}</span>
                          <button type="button" className="whitespace-nowrap text-[10px] font-bold text-slate-600 hover:text-amber-600" onClick={() => navigator.clipboard.writeText(item.link2)}>Copy</button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex justify-end border-t border-slate-100 bg-slate-50 p-4">
                  <Button variant="outline" onClick={() => setUploadedBatchLinks(null)}>Close</Button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      {!activeAlbum ? (
        <>
          <Card className="p-6">
            <div className="mb-6 flex flex-col items-start justify-between gap-4 lg:flex-row lg:items-center">
              <div className="flex w-full flex-col items-center gap-3 sm:flex-row lg:w-auto">
                <h3 className="mr-2 text-lg font-semibold text-slate-800">Your Albums</h3>
                <select
                  aria-label="Filter albums by brand"
                  value={brandFilter}
                  onChange={(event) => setBrandFilter(event.target.value as "All" | ImageBrand)}
                  className="w-full rounded-md border border-slate-300 bg-slate-50 p-2 text-sm font-medium text-slate-700 outline-none focus:ring-2 focus:ring-blue-500 sm:w-auto"
                >
                  <option value="All">All Brands</option>
                  {IMAGE_BRANDS.map((brand) => (
                    <option key={brand} value={brand}>{brand}</option>
                  ))}
                </select>
                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search albums or videos..."
                    value={albumSearch}
                    onChange={(event) => setAlbumSearch(event.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white p-2 pl-9 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
              <div className="grid w-full grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-1.5 sm:flex sm:w-auto sm:items-center">
                <select
                  aria-label="New album brand tag"
                  value={newAlbumCategory}
                  onChange={(event) => setNewAlbumCategory(event.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white p-1.5 text-sm outline-none focus:ring-2 focus:ring-blue-500 sm:w-28"
                >
                  <option value="" disabled>Brand...</option>
                  <option value="None">OxGord</option>
                  <option value={IMAGE_ALBUM_TAGS.FuelRider}>{IMAGE_ALBUM_TAGS.FuelRider}</option>
                  <option value={IMAGE_ALBUM_TAGS.MotorUp}>{IMAGE_ALBUM_TAGS.MotorUp}</option>
                  <option value={IMAGE_ALBUM_TAGS.Cabrillo}>{IMAGE_ALBUM_TAGS.Cabrillo}</option>
                </select>
                <input
                  type="text"
                  placeholder="New Album Name"
                  value={newAlbumName}
                  onChange={(event) => setNewAlbumName(event.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white p-1.5 text-sm outline-none focus:ring-2 focus:ring-blue-500 sm:w-36"
                />
                <Button className="w-full sm:w-auto" onClick={handleCreateAlbum} disabled={!newAlbumCategory || !newAlbumName.trim()}>
                  <Plus className="mr-1 h-4 w-4" /> Create
                </Button>
              </div>
            </div>

            {albums.length > 0 ? (
              filteredAlbums.length > 0 ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {filteredAlbums.map((album) => {
                    const brand = brandForImage(album);
                    const preview = albumData[album]?.[0];
                    return (
                      <Card
                        key={album}
                        onClick={() => {
                          setActiveAlbum(album);
                          setVideoSearch("");
                        }}
                        className="group relative flex cursor-pointer flex-col overflow-hidden transition-all hover:border-blue-400 hover:shadow-md"
                      >
                        {album !== "Uncategorized" ? (
                          <div className="absolute right-2 top-2 z-10 opacity-0 transition-opacity group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                handleDeleteAlbum(album);
                              }}
                              className="rounded-full bg-white/90 p-1.5 text-slate-500 shadow-sm hover:bg-red-50 hover:text-red-600"
                              aria-label={`Delete ${album}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ) : null}
                        <div className="relative flex h-36 items-center justify-center overflow-hidden border-b border-slate-100 bg-slate-950">
                          {preview ? (
                            <video className="h-full w-full object-cover" preload="metadata" muted playsInline src={videoDualLinks(preview).link1} />
                          ) : (
                            <Folder className="h-12 w-12 text-blue-300" />
                          )}
                        </div>
                        <div className="bg-white p-4 text-center">
                          <span className={`mb-2 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${brandBadgeClass(brand)}`}>{brand}</span>
                          <h4 className="truncate font-semibold text-slate-800" title={album}>{album}</h4>
                          <p className="mt-1 text-xs text-slate-500">{albumData[album].length} videos</p>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed bg-slate-50 p-8 text-center text-slate-500">{`No albums match "${albumSearch}".`}</div>
              )
            ) : (
              <EmptyState icon={Folder} title="No video albums yet" className="py-12">
                Create an album, then upload .mp4, .mov, or .webm files. Untagged albums go to OxGord; [FR], [MUA], and [CAB] route to the matching brand bucket.
              </EmptyState>
            )}
          </Card>

          {(albumSearch.trim() || brandFilter !== "All") && globalMatches.length > 0 ? (
            <Card className="p-6">
              <div className="mb-4 flex items-center gap-3">
                <h3 className="text-lg font-semibold text-slate-800">Matching videos</h3>
                <span className="text-sm font-medium text-slate-500">{globalMatches.length} found</span>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {globalMatches.map((video) => (
                  <VideoCard
                    key={`${video.bucket}-${video.album}-${video.fileName}`}
                    video={video}
                    copiedKey={copiedKey}
                    onCopied={markCopied}
                    deleting={deletingKey === `${video.album}/${video.fileName}`}
                    onDelete={() => handleDeleteVideo(video)}
                  />
                ))}
              </div>
            </Card>
          ) : null}
        </>
      ) : (
        <>
          <PageHeader
            title={activeAlbum}
            description={`${brandForImage(activeAlbum)} · ${IMAGE_BUCKETS[brandForImage(activeAlbum)]} · ${videoFolder(activeAlbum)}`}
            leading={
              <button
                type="button"
                aria-label="Back to albums"
                onClick={() => {
                  setActiveAlbum(null);
                  setPendingFiles([]);
                  setVideoSearch("");
                }}
                className="rounded-full p-2 text-slate-600 hover:bg-slate-200"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            }
            actions={
              activeAlbum !== "Uncategorized" ? (
                <Button variant="danger" onClick={() => handleDeleteAlbum(activeAlbum)}>
                  <Trash2 className="mr-2 h-4 w-4" /> Delete Album
                </Button>
              ) : null
            }
          />

          <Card className="p-6">
            <h3 className="mb-4 font-semibold text-slate-800">Stage Videos for Upload</h3>
            <div className={`rounded-2xl border-2 border-dashed border-slate-300 ${uploading ? "bg-slate-50" : "hover:border-blue-400 hover:bg-blue-50/40"}`}>
              {uploading ? (
                <div className="flex min-h-[160px] flex-col items-center justify-center p-8">
                  <UploadCloud className="mb-4 h-10 w-10 animate-bounce text-blue-600" />
                  <p className="mb-1 text-sm font-semibold text-slate-700">{uploadStatusText}</p>
                  <div className="mt-4 w-full max-w-md">
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div className="h-full rounded-full bg-blue-600 transition-all duration-300" style={{ width: `${Math.min(uploadProgress, 100)}%` }} />
                    </div>
                    <div className="mt-2 flex justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      <span>{uploadProgress >= 100 ? "Complete" : "Uploading..."}</span>
                      <span>{Math.round(Math.min(uploadProgress, 100))}%</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className="flex cursor-pointer flex-col items-center justify-center p-8 text-center"
                >
                  <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                    <UploadCloud className="h-6 w-6" />
                  </span>
                  <p className="font-medium text-slate-800">Click to select videos</p>
                  <p className="mt-1 text-xs text-slate-500">MP4, MOV, and WEBM upload straight to Backblaze with progress</p>
                  <input ref={fileInputRef} type="file" className="hidden" accept={VIDEO_ACCEPT} multiple onChange={handleQueueFiles} />
                </div>
              )}
            </div>
            {!uploading && pendingFiles.length > 0 ? (
              <div className="mt-6 space-y-4">
                <div className="flex items-center justify-between border-b pb-2">
                  <h4 className="text-sm font-semibold text-slate-700">{pendingFiles.length} videos queued</h4>
                  <Button onClick={handleBatchUpload}>Upload Batch</Button>
                </div>
                <div className="max-h-48 space-y-2 overflow-y-auto pr-2">
                  {pendingFiles.map((file, index) => (
                    <div key={`${file.name}-${index}`} className="flex items-center justify-between rounded border border-slate-200 bg-slate-50 p-2 text-sm">
                      <div className="flex items-center space-x-2 truncate">
                        <Film className="h-4 w-4 shrink-0 text-slate-400" />
                        <span className="truncate">{file.name}</span>
                        <span className="text-xs text-slate-400">({(file.size / (1024 * 1024)).toFixed(1)} MB)</span>
                      </div>
                      <button type="button" onClick={() => setPendingFiles((current) => current.filter((_, idx) => idx !== index))} className="rounded p-1 text-red-500 hover:bg-red-100">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </Card>

          <Card className="p-6">
            <div className="mb-6 flex flex-col items-start justify-between gap-4 lg:flex-row lg:items-center">
              <div className="flex items-center space-x-3">
                <h3 className="text-lg font-semibold text-slate-800">Uploaded Videos</h3>
                <span className="text-sm font-medium text-slate-500">{visibleAlbumVideos.length} items</span>
              </div>
              {albumVideos.length > 0 ? (
                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Find video..."
                    value={videoSearch}
                    onChange={(event) => setVideoSearch(event.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white p-1.5 pl-9 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              ) : null}
            </div>
            {albumVideos.length > 0 ? (
              visibleAlbumVideos.length > 0 ? (
                <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 ${uploading ? "pointer-events-none opacity-50" : ""}`}>
                  {visibleAlbumVideos.map((video) => (
                    <VideoCard
                      key={`${video.bucket}-${video.album}-${video.fileName}`}
                      video={video}
                      copiedKey={copiedKey}
                      onCopied={markCopied}
                      deleting={deletingKey === `${video.album}/${video.fileName}`}
                      onDelete={() => handleDeleteVideo(video)}
                    />
                  ))}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed bg-slate-50 p-8 text-center text-slate-500">{`No videos match "${videoSearch}".`}</div>
              )
            ) : (
              <div className="rounded-lg border border-dashed bg-slate-50 p-12 text-center text-slate-500">Album is empty. Queue and upload videos above.</div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function VideoCard({
  video,
  copiedKey,
  onCopied,
  deleting,
  onDelete,
  showDelete = true,
}: {
  video: IndexedImage;
  copiedKey: string;
  onCopied: (key: string) => void;
  deleting: boolean;
  onDelete: () => void;
  showDelete?: boolean;
}) {
  const { link1 } = videoDualLinks(video);
  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
      <div className="relative h-48 bg-slate-950">
        <VideoPlayer src={link1} title={video.fileName} />
        <span className={`absolute left-2 top-2 rounded px-1.5 py-0.5 text-[9px] font-bold shadow-sm ${brandBadgeClass(video.brand)}`}>
          {video.brand}
        </span>
      </div>
      <div className="flex flex-1 flex-col justify-between space-y-2 border-t border-slate-100 p-3">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-wider text-blue-500">{video.album}</p>
          <p className="truncate text-xs font-medium text-slate-800" title={video.fileName}>{video.fileName}</p>
        </div>
        <DualLinkButtons video={video} copiedKey={copiedKey} onCopied={onCopied} />
        {showDelete ? (
          <Button variant="danger" className="w-full py-1.5 text-xs" disabled={deleting} onClick={onDelete}>
            <Trash2 className="mr-1.5 h-3 w-3" /> {deleting ? "Deleting..." : "Delete"}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function VideoPartNumberTab({ videos }: { videos: VideoFile[] }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedParts, setExpandedParts] = useState<string[]>([]);
  const [copiedKey, setCopiedKey] = useState("");
  const catalog = useMemo(() => indexVideoCatalog(videos), [videos]);
  const grouped = useMemo(() => groupVideosByPartNumber(catalog), [catalog]);

  const filteredParts = useMemo(() => {
    const keys = Object.keys(grouped).sort();
    if (!searchQuery.trim()) return keys;
    const query = searchQuery.toLowerCase().replace(/[\s.\-_]+/g, "");
    return keys.filter((part) => part.includes(query) || part.includes(searchQuery.toLowerCase()));
  }, [grouped, searchQuery]);

  const markCopied = (key: string) => {
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(""), 2000);
  };

  return (
    <Card className="space-y-4 bg-slate-50/50 p-6">
      <div className="flex flex-col items-start justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
        <div>
          <h3 className="text-lg font-semibold text-slate-800">SKU / Part Number Matcher</h3>
          <p className="mt-1 text-xs font-medium text-slate-500">Videos grouped by the same part-number rules as images, including CC1234, CC1234_2, and CC1234X1.</p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search Part Number..."
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value);
              setExpandedParts(event.target.value.length > 0 ? Object.keys(grouped) : []);
            }}
            className="w-full rounded-md border border-slate-300 bg-white p-2 pl-9 text-sm shadow-sm outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>
      <div className="max-h-[650px] space-y-3 overflow-y-auto pr-2">
        {filteredParts.map((part) => {
          const items = grouped[part];
          const isExpanded = expandedParts.includes(part);
          return (
            <div key={part} className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
              <button
                type="button"
                onClick={() => setExpandedParts((current) => (current.includes(part) ? current.filter((value) => value !== part) : [...current, part]))}
                className="flex w-full items-center justify-between p-4 hover:bg-slate-50"
              >
                <div className="flex items-center space-x-3">
                  <span className="text-lg font-bold uppercase text-slate-800">{part}</span>
                  <span className="rounded-full bg-blue-100 px-2.5 py-1 text-xs font-bold text-blue-800">{items.length} videos</span>
                </div>
                <span className="text-xs font-semibold text-slate-400">{isExpanded ? "Hide" : "Show"}</span>
              </button>
              {isExpanded ? (
                <div className="grid grid-cols-1 gap-4 border-t border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((video) => (
                    <VideoCard
                      key={`${video.bucket}-${video.album}-${video.fileName}`}
                      video={video}
                      copiedKey={copiedKey}
                      onCopied={markCopied}
                      deleting={false}
                      onDelete={() => undefined}
                      showDelete={false}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
        {filteredParts.length === 0 ? (
          <div className="rounded-lg border border-dashed bg-white p-12 text-center text-slate-500">
            {catalog.length === 0 ? "No videos are stored yet." : `No part numbers match "${searchQuery}".`}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function VideoLinksDirectory({ videos }: { videos: VideoFile[] }) {
  const [copiedKey, setCopiedKey] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const catalog = useMemo(() => indexVideoCatalog(videos), [videos]);
  const filtered = catalog.filter((video) => {
    if (!searchQuery.trim()) return true;
    const query = searchQuery.toLowerCase();
    return video.fileName.toLowerCase().includes(query) || video.album.toLowerCase().includes(query);
  });

  return (
    <Card className="space-y-4 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="font-semibold text-slate-800">Link Directory</h3>
          <p className="text-xs text-slate-500">Each video has the same dual public Backblaze URLs used for images, under videos/.</p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search videos or albums..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            className="w-full rounded-md border border-slate-300 p-2 pl-9 text-sm outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
            <tr>
              <th className="p-3">Video</th>
              <th className="p-3">Brand</th>
              <th className="p-3">Link 1</th>
              <th className="p-3">Link 2</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((video) => {
              const { link1, link2 } = videoDualLinks(video);
              const key = `${video.bucket}-${video.album}-${video.fileName}`;
              return (
                <tr key={key} className="hover:bg-slate-50">
                  <td className="p-3">
                    <p className="font-medium text-slate-800">{video.fileName}</p>
                    <p className="text-xs text-slate-500">{video.album}</p>
                  </td>
                  <td className="p-3">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${brandBadgeClass(video.brand)}`}>{video.brand}</span>
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <p className="max-w-[220px] truncate text-xs text-blue-600" title={link1}>{link1}</p>
                      <button type="button" className="rounded bg-slate-100 p-1.5 text-slate-500 hover:bg-blue-100 hover:text-blue-700" onClick={() => { navigator.clipboard.writeText(link1); setCopiedKey(`${key}-1`); }} aria-label={`Copy link 1 for ${video.fileName}`}>
                        {copiedKey === `${key}-1` ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      </button>
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <p className="max-w-[220px] truncate text-xs text-amber-600" title={link2}>{link2}</p>
                      <button type="button" className="rounded bg-slate-100 p-1.5 text-slate-500 hover:bg-amber-100 hover:text-amber-700" onClick={() => { navigator.clipboard.writeText(link2); setCopiedKey(`${key}-2`); }} aria-label={`Copy link 2 for ${video.fileName}`}>
                        {copiedKey === `${key}-2` ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {filtered.length === 0 ? <div className="p-8 text-center text-sm text-slate-500">No videos match your search.</div> : null}
      </div>
    </Card>
  );
}

export default function VideoHub() {
  const [activeTab, setActiveTab] = useState("library");
  const [refresh, setRefresh] = useState(0);
  const [videos, setVideos] = useState<VideoFile[]>([]);
  const [loading, setLoading] = useState(true);

  const reloadVideos = () => {
    setLoading(true);
    setRefresh((value) => value + 1);
  };

  useEffect(() => {
    let cancelled = false;
    listFilesWithDetails("videos/")
      .then((result) => {
        if (!cancelled) setVideos(result);
      })
      .catch(() => {
        if (!cancelled) setVideos([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  const catalogImages: CatalogImage[] = videos.map((file) => ({ name: file.name, bucket: file.bucket }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Video Hub"
        description="Store, preview, and export product videos in the same four brand buckets as images, under videos/<Album>/."
        actions={
          <Button
            variant="outline"
            className="w-full border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 sm:w-auto"
            onClick={async () => {
              const res = await unlockBackblazeCors();
              window.alert(res.success ? (res.skipped?.length ? `CORS unlocked. Skipped missing buckets: ${res.skipped.join(", ")}` : "CORS unlocked for all buckets.") : "Error: " + res.error);
            }}
          >
            <Unlock className="mr-2 h-4 w-4" /> Unlock Bucket Security
          </Button>
        }
      />

      <Tabs
        label="Video management"
        active={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: "library", label: "Visual Vault" },
          { id: "directory", label: "Link Directory" },
          { id: "sku", label: "Part Number Matcher" },
          { id: "bulk", label: "Bulk Actions" },
        ]}
      />

      <div className={activeTab === "library" ? "block" : "hidden"}>
        <VideoLibrary videos={videos} loading={loading} onChanged={reloadVideos} />
      </div>
      <div className={activeTab === "directory" ? "block" : "hidden"}>
        {loading ? <LoadingState label="Loading video links..." /> : <VideoLinksDirectory videos={videos} />}
      </div>
      <div className={activeTab === "sku" ? "block" : "hidden"}>
        {loading ? <LoadingState label="Grouping videos by part number..." /> : <VideoPartNumberTab videos={videos} />}
      </div>
      <div className={activeTab === "bulk" ? "block" : "hidden"}>
        <ImageBulkActions imagesWithDetails={catalogImages} mediaKind="video" libraryReady={!loading} onChanged={reloadVideos} />
      </div>
    </div>
  );
}
