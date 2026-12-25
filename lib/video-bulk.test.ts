import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dualLinks } from "./image-bulk.ts";
import {
  corePartNumber,
  groupVideosByPartNumber,
  indexVideoCatalog,
  isAllowedVideoFile,
  parseBulkCsv,
  previewVideoBulkRows,
  videoContentType,
  videoDualLinks,
  videoFolder,
  type CatalogImage,
} from "./video-bulk.ts";

describe("video file rules", () => {
  it("accepts mp4, mov, and webm and maps the signed Content-Type", () => {
    assert.equal(isAllowedVideoFile("CC1234.mp4"), true);
    assert.equal(isAllowedVideoFile("CC1234.MOV"), true);
    assert.equal(isAllowedVideoFile("clip.webm"), true);
    assert.equal(isAllowedVideoFile("CC1234.jpg"), false);
    assert.equal(videoContentType("CC1234.mp4"), "video/mp4");
    assert.equal(videoContentType("CC1234.mov", "video/mp4"), "video/quicktime");
    assert.equal(videoContentType("clip.webm"), "video/webm");
    assert.equal(videoFolder("[FR] Hubcaps"), "videos/[FR] Hubcaps/");
    assert.equal(videoFolder("Uncategorized"), "videos/");
  });
});

describe("videoDualLinks", () => {
  it("builds dual public Backblaze URLs under videos/ for every brand bucket", () => {
    const ox = videoDualLinks({ album: "Wheel Skins", fileName: "CC1234.mp4", bucket: "oxgord-media" });
    assert.equal(ox.link1, "https://oxgord-media.s3.us-west-004.backblazeb2.com/videos/Wheel%20Skins/CC1234.mp4");
    assert.equal(ox.link2, "https://s3.us-west-004.backblazeb2.com/oxgord-media/videos/Wheel%20Skins/CC1234.mp4");

    const fr = videoDualLinks({ album: "[FR] Hubcaps", fileName: "CC1234_2.mp4", bucket: "fuelrider-media" });
    assert.equal(fr.link1, "https://fuelrider-media.s3.us-west-004.backblazeb2.com/videos/%5BFR%5D%20Hubcaps/CC1234_2.mp4");
    assert.equal(fr.link2, "https://s3.us-west-004.backblazeb2.com/fuelrider-media/videos/%5BFR%5D%20Hubcaps/CC1234_2.mp4");

    const mua = videoDualLinks({ album: "[MUA] Impostors", fileName: "IMP369.webm", bucket: "motorup-media" });
    assert.equal(mua.link1, "https://motorup-media.s3.us-west-004.backblazeb2.com/videos/%5BMUA%5D%20Impostors/IMP369.webm");
    assert.equal(mua.link2, "https://s3.us-west-004.backblazeb2.com/motorup-media/videos/%5BMUA%5D%20Impostors/IMP369.webm");

    const cab = videoDualLinks({ album: "[CAB] Hubcaps", fileName: "CAB100X1.mov", bucket: "cabrillo-media" });
    assert.equal(cab.link1, "https://cabrillo-media.s3.us-west-004.backblazeb2.com/videos/%5BCAB%5D%20Hubcaps/CAB100X1.mov");
    assert.equal(cab.link2, "https://s3.us-west-004.backblazeb2.com/cabrillo-media/videos/%5BCAB%5D%20Hubcaps/CAB100X1.mov");
  });

  it("keeps image dual links on the images/ prefix", () => {
    const links = dualLinks({ album: "[CAB] Hubcaps", fileName: "CAB100X1.jpg", bucket: "cabrillo-media" });
    assert.equal(links.link1.includes("/images/"), true);
    assert.equal(links.link1.includes("/videos/"), false);
  });
});

describe("video part-number matching", () => {
  it("groups CC1234 copies and pack variants onto the same core", () => {
    assert.equal(corePartNumber("CC1234.mp4"), "cc1234");
    assert.equal(corePartNumber("CC1234_2.mp4"), "cc1234");
    assert.equal(corePartNumber("CC1234X1.mp4"), "cc1234");
    assert.equal(corePartNumber("CC1234X4.mov"), "cc1234");
    assert.notEqual(corePartNumber("CC12340.mp4"), "cc1234");
  });

  it("indexes only video files and groups them by part number", () => {
    const catalog: CatalogImage[] = [
      { name: "Wheel Skins/CC1234.mp4", bucket: "oxgord-media" },
      { name: "Wheel Skins/CC1234_2.mp4", bucket: "oxgord-media" },
      { name: "[FR] Hubcaps/CC1234X1.mp4", bucket: "fuelrider-media" },
      { name: "[FR] Hubcaps/CC1234.jpg", bucket: "fuelrider-media" },
      { name: "[MUA] Impostors/IMP369-X-1pc.webm", bucket: "motorup-media" },
      { name: "[CAB] Hubcaps/CAB100X1.mov", bucket: "cabrillo-media" },
    ];
    const indexed = indexVideoCatalog(catalog);
    assert.equal(indexed.length, 5);
    assert.equal(indexed.every((item) => item.fileName.endsWith(".jpg") === false), true);

    const groups = groupVideosByPartNumber(indexed);
    assert.equal(groups.cc1234.length, 3);
    assert.deepEqual(groups.cc1234.map((item) => item.fileName).sort(), ["CC1234.mp4", "CC1234X1.mp4", "CC1234_2.mp4"]);
    assert.equal(groups.imp369.length, 1);
    assert.equal(groups.cab100.length, 1);
  });
});

describe("video bulk actions", () => {
  const catalog: CatalogImage[] = [
    { name: "Wheel Skins/CC1234.mp4", bucket: "oxgord-media" },
    { name: "Wheel Skins/CC1234_2.mp4", bucket: "oxgord-media" },
    { name: "[FR] Hubcaps/CC1234X1.mp4", bucket: "fuelrider-media" },
    { name: "[FR] Hubcaps/CC1234X4.mp4", bucket: "fuelrider-media" },
    { name: "[MUA] Impostors/IMP369.webm", bucket: "motorup-media" },
    { name: "[CAB] Hubcaps/CAB100X1.mov", bucket: "cabrillo-media" },
    { name: "[CAB] Hubcaps/CAB100X4.mov", bucket: "cabrillo-media" },
  ];

  it("matches get_links, download, and delete rows against the video catalog", () => {
    const parsed = parseBulkCsv([
      "part_number,brand,action,album_name",
      "CC1234,OxGord,get_links,",
      "CC1234,FuelRider,download,[FR] Hubcaps",
      "CC1234,,delete,",
      "CAB100,cab,get_links,[CAB] Hubcaps",
      "NOPE,OxGord,download,",
    ].join("\n"));
    const preview = previewVideoBulkRows(parsed.rows, indexVideoCatalog(catalog));

    assert.equal(preview[0].status, "found");
    assert.equal(preview[0].action, "get_links");
    assert.equal(preview[0].matches.length, 2);
    assert.equal(preview[0].matches.every((match) => match.brand === "OxGord"), true);
    assert.equal(preview[0].matches.every((match) => videoDualLinks(match).link1.includes("/videos/")), true);

    assert.equal(preview[1].action, "download");
    assert.equal(preview[1].matches.length, 2);
    assert.equal(preview[1].matches.every((match) => match.album === "[FR] Hubcaps"), true);

    assert.equal(preview[2].action, "delete");
    assert.equal(preview[2].deleteAllAlbums, true);
    assert.equal(preview[2].matches.length, 4);

    assert.equal(preview[3].brand, "Cabrillo");
    assert.equal(preview[3].matches.length, 2);
    assert.equal(preview[3].matches.every((match) => match.bucket === "cabrillo-media"), true);

    assert.equal(preview[4].status, "not_found");
  });
});
