import sharp from "sharp";
import fs from "fs";

const dxt = require("dxt-js");

const DDSD_CAPS = 0x1;
const DDSD_HEIGHT = 0x2;
const DDSD_WIDTH = 0x4;
const DDSD_PIXELFORMAT = 0x1000;
const DDSD_LINEARSIZE = 0x80000;

const DDPF_FOURCC = 0x4;
const DDSCAPS_TEXTURE = 0x1000;

function buildLegacyHeader(width: number, height: number, fourCC: string, dataLength: number): Buffer {
  const header = Buffer.alloc(128);

  header.write("DDS ", 0, "ascii");
  header.writeUInt32LE(124, 4);
  header.writeUInt32LE(DDSD_CAPS | DDSD_HEIGHT | DDSD_WIDTH | DDSD_PIXELFORMAT | DDSD_LINEARSIZE, 8);
  header.writeUInt32LE(height, 12);
  header.writeUInt32LE(width, 16);
  header.writeUInt32LE(dataLength, 20);
  header.writeUInt32LE(0, 24);
  header.writeUInt32LE(0, 28);

  header.writeUInt32LE(32, 76);
  header.writeUInt32LE(DDPF_FOURCC, 80);
  header.write(fourCC, 84, "ascii");

  header.writeUInt32LE(DDSCAPS_TEXTURE, 108);

  return header;
}

function toMultipleOf4(n: number): number {
  return Math.max(4, Math.round(n / 4) * 4);
}

export interface DdsResult {
  width: number;
  height: number;
  fourCC: "DXT1" | "DXT5";
  bytes: number;
}

export async function convertToDds(inputPath: string, outputPath: string): Promise<DdsResult> {
  const meta = await sharp(inputPath).metadata();
  const targetW = toMultipleOf4(meta.width ?? 4);
  const targetH = toMultipleOf4(meta.height ?? 4);

  const { data, info } = await sharp(inputPath)
    .resize(targetW, targetH, { fit: "fill" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;

  let opaque = true;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 255) {
      opaque = false;
      break;
    }
  }

  const fourCC: "DXT1" | "DXT5" = opaque ? "DXT1" : "DXT5";
  const flags = (opaque ? dxt.flags.DXT1 : dxt.flags.DXT5) | dxt.flags.ColourClusterFit;

  const compressed: Uint8Array = dxt.compress(data, width, height, flags);
  const body = Buffer.from(compressed.buffer, compressed.byteOffset, compressed.byteLength);

  const header = buildLegacyHeader(width, height, fourCC, body.length);
  await fs.promises.writeFile(outputPath, Buffer.concat([header, body]));

  return { width, height, fourCC, bytes: header.length + body.length };
}
