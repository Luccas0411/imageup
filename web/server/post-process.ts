import sharp from "sharp";

export type ProcessingMode = "natural" | "sharp" | "none";

export interface PostProcessOptions {
  mode: ProcessingMode;

  denoise: number;

  blurSigma: number;

  sharpenAmount: number;

  sharpenSigma: number;

  saturation: number;

  contrastNormalize: boolean;
}

const NATURAL_PRESET: PostProcessOptions = {
  mode: "natural",
  denoise: 3,
  blurSigma: 0.6,
  sharpenAmount: 0.8,
  sharpenSigma: 1.0,
  saturation: 1.08,
  contrastNormalize: false,
};

const SHARP_PRESET: PostProcessOptions = {
  mode: "sharp",
  denoise: 0,
  blurSigma: 0,
  sharpenAmount: 1.5,
  sharpenSigma: 0.8,
  saturation: 1.12,
  contrastNormalize: false,
};

const NONE_PRESET: PostProcessOptions = {
  mode: "none",
  denoise: 0,
  blurSigma: 0,
  sharpenAmount: 0,
  sharpenSigma: 0,
  saturation: 1.0,
  contrastNormalize: false,
};

export function getPreset(mode: ProcessingMode): PostProcessOptions {
  switch (mode) {
    case "natural": return { ...NATURAL_PRESET };
    case "sharp": return { ...SHARP_PRESET };
    case "none": return { ...NONE_PRESET };
  }
}

export async function postProcess(
  inputPath: string,
  outputPath: string,
  opts: PostProcessOptions,
): Promise<void> {
  if (opts.mode === "none") {

    if (inputPath !== outputPath) {
      const { copyFileSync } = await import("fs");
      copyFileSync(inputPath, outputPath);
    }
    return;
  }

  let pipeline = sharp(inputPath);

  if (opts.denoise > 0) {
    const kernel = Math.max(3, opts.denoise % 2 === 0 ? opts.denoise + 1 : opts.denoise);
    pipeline = pipeline.median(kernel);
  }

  if (opts.blurSigma > 0) {
    pipeline = pipeline.blur(opts.blurSigma);
  }

  if (opts.sharpenAmount > 0) {
    pipeline = pipeline.sharpen({
      sigma: opts.sharpenSigma,
      m1: opts.sharpenAmount,
      m2: opts.sharpenAmount * 1.5,
    });
  }

  if (opts.contrastNormalize) {
    pipeline = pipeline.normalize();
  }
  if (opts.saturation !== 1.0) {
    pipeline = pipeline.modulate({ saturation: opts.saturation });
  }

  const ext = outputPath.split(".").pop()?.toLowerCase();
  if (ext === "jpg" || ext === "jpeg") {
    pipeline = pipeline.jpeg({ quality: 95, mozjpeg: true });
  } else if (ext === "webp") {
    pipeline = pipeline.webp({ quality: 95 });
  } else {
    pipeline = pipeline.png({ compressionLevel: 6 });
  }

  await pipeline.toFile(outputPath === inputPath ? outputPath + ".tmp" : outputPath);

  if (outputPath === inputPath) {
    const fs = await import("fs");
    fs.renameSync(outputPath + ".tmp", outputPath);
  }
}

export async function recommendModel(imagePath: string): Promise<string> {
  const meta = await sharp(imagePath).metadata();
  const w = meta.width || 0;
  const h = meta.height || 0;
  const pixels = w * h;

  const isSmall = pixels < 500 * 500;
  const isMedium = pixels < 1500 * 1500;

  if (isSmall) {
    return "remacri-4x";
  }
  if (isMedium) {
    return "remacri-4x";
  }

  return "ultramix-balanced-4x";
}
