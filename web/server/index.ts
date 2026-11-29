import express from "express";
import cors from "cors";
import multer from "multer";
import { spawn } from "child_process";
import path from "path";
import fs from "fs";
import { v4 as uuidv4 } from "uuid";
import sharp from "sharp";
import archiver from "archiver";
import { postProcess, getPreset, recommendModel, type ProcessingMode } from "./post-process";
import { convertToDds } from "./dds";

type BinFormat = "png" | "jpg" | "webp";

const DOWNLOAD_FORMATS = ["png", "jpg", "webp", "dds"] as const;
type DownloadFormat = (typeof DOWNLOAD_FORMATS)[number];

function binFormatFor(fmt: DownloadFormat): BinFormat {
  return fmt === "dds" ? "png" : fmt;
}

async function finalizeBatchDds(jobId: string, workingFile: string, toDds: boolean): Promise<string> {
  if (!toDds) return path.extname(workingFile).slice(1);
  const ddsPath = path.join(outputsDir, `${jobId}.dds`);
  const info = await convertToDds(workingFile, ddsPath);
  fs.unlink(workingFile, () => {});
  console.log(`[Batch item ${jobId}] DDS ${info.fourCC} ${info.width}x${info.height} (${info.bytes} bytes)`);
  return "dds";
}

const app = express();
const PORT = 4000;

app.use(cors());
app.use(express.json());

const rootDir = path.resolve(__dirname, "..", "..");
const binPath = path.join(rootDir, "resources", "win", "bin", "upscayl-bin.exe");
const modelsPath = path.join(rootDir, "resources", "models");
const uploadsDir = path.join(__dirname, "uploads");
const outputsDir = path.join(__dirname, "outputs");

fs.mkdirSync(uploadsDir, { recursive: true });
fs.mkdirSync(outputsDir, { recursive: true });

app.use("/api/outputs", express.static(outputsDir));

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    const allowed = [".png", ".jpg", ".jpeg", ".webp"];
    if (!allowed.includes(ext.toLowerCase())) {
      return cb(new Error("Formato não suportado"), "");
    }
    cb(null, `${uuidv4()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["image/png", "image/jpeg", "image/webp"];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error("Tipo de arquivo não permitido"));
  },
});

const MODELS = [
  { id: "upscayl-standard-4x", name: "ImageUp Padrão" },
  { id: "upscayl-lite-4x", name: "ImageUp Lite" },
  { id: "high-fidelity-4x", name: "Alta Fidelidade" },
  { id: "remacri-4x", name: "Remacri" },
  { id: "ultramix-balanced-4x", name: "Ultramix" },
  { id: "ultrasharp-4x", name: "Ultrasharp" },
  { id: "digital-art-4x", name: "Arte Digital" },
];

app.get("/api/models", (_req, res) => res.json(MODELS));

app.get("/api/modes", (_req, res) => {
  res.json([
    { id: "natural", name: "Natural", description: "Suave e realista, sem artefatos" },
    { id: "sharp", name: "Nítido", description: "Mais detalhes, ainda controlado" },
    { id: "none", name: "Original", description: "Saída crua do modelo IA" },
  ]);
});

app.get("/api/recommend/:sessionId", async (req, res) => {
  const session = sessions.get(req.params.sessionId);
  if (!session) return res.status(404).json({ error: "Sessão não encontrada" });
  try {
    const modelId = await recommendModel(session.originalFile);
    res.json({ modelId });
  } catch {
    res.json({ modelId: "remacri-4x" });
  }
});

const jobs = new Map<string, { status: string; progress: string; outputFile?: string; error?: string }>();

app.get("/api/status/:jobId", (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: "Job não encontrado" });
  res.json(job);
});

type SessionData = {
  originalFile: string;
  thumbnailFile: string;
  alphaThumbFile?: string;
  alphaDominant?: boolean;
  scale: string;
  format: string;
  modelJobs: Record<string, string>;
};
const sessions = new Map<string, SessionData>();

app.get("/api/session/:sessionId", (req, res) => {
  const session = sessions.get(req.params.sessionId);
  if (!session) return res.status(404).json({ error: "Sessão não encontrada" });
  const result: Record<string, any> = {};
  for (const [model, jobId] of Object.entries(session.modelJobs)) {
    const job = jobs.get(jobId);
    if (job) result[model] = job;
  }
  res.json(result);
});

function parseProgress(str: string): number | null {

  const matchPct = str.match(/(\d+)[,.](\d+)%/);
  if (matchPct) return parseFloat(`${matchPct[1]}.${matchPct[2]}`);
  const matchInt = str.match(/(\d+)%/);
  if (matchInt) return parseInt(matchInt[1]);

  const matchFinal = str.match(/\b(100)[,.]00\b/);
  if (matchFinal) return 100;
  return null;
}

function runUpscale(
  inputFile: string,
  jobId: string,
  model: string,
  scale: string,
  format: string,
  onDone: () => void,
  ppMode: ProcessingMode = "none",
  alphaFile?: string,
  alphaDomColor?: { r: number; g: number; b: number },
  toDds: boolean = false,
) {
  const outputFile = path.join(outputsDir, `${jobId}.${format}`);
  const args = ["-i", inputFile, "-o", outputFile, "-s", scale, "-m", modelsPath, "-n", model, "-f", format];

  jobs.set(jobId, { status: "processing", progress: "0%" });
  console.log(`[Job ${jobId}] START modelo=${model} input=${path.basename(inputFile)}`);

  const proc = spawn(binPath, args, { detached: false });

  proc.stderr.on("data", (data: Buffer) => {
    const str = data.toString();
    const job = jobs.get(jobId);
    if (!job) return;
    const pct = parseProgress(str);
    if (pct !== null) job.progress = `${Math.round(pct)}%`;
  });

  proc.on("error", (err) => {
    console.error(`[Job ${jobId}] ERROR: ${err.message}`);
    const job = jobs.get(jobId);
    if (job) { job.status = "error"; job.error = err.message; }
    onDone();
  });

  proc.on("close", async (code) => {
    console.log(`[Job ${jobId}] CLOSE code=${code} output=${fs.existsSync(outputFile)}`);
    const job = jobs.get(jobId);
    if (job && job.status !== "error") {

      if (fs.existsSync(outputFile) && fs.statSync(outputFile).size > 0) {

        if (alphaDomColor && (format === "png" || format === "webp")) {
          try {
            const upMeta = await sharp(outputFile).metadata();
            const upW = upMeta.width!, upH = upMeta.height!;

            const newAlpha = outputFile + ".alpha.png";
            await sharp(outputFile).extractChannel(0).png().toFile(newAlpha);

            const solidRgb = outputFile + ".solid.png";
            await sharp({
              create: { width: upW, height: upH, channels: 3, background: alphaDomColor },
            }).png().toFile(solidRgb);

            const tempRgba = outputFile + ".rgba.tmp";
            let pipeline = sharp(solidRgb).joinChannel(newAlpha);
            if (format === "webp") pipeline = pipeline.webp({ quality: 95 });
            else pipeline = pipeline.png({ compressionLevel: 6 });
            await pipeline.toFile(tempRgba);

            fs.renameSync(tempRgba, outputFile);
            fs.unlinkSync(newAlpha);
            fs.unlinkSync(solidRgb);
            console.log(`[Job ${jobId}] Alpha-dominant: reconstructed ${upW}x${upH} RGBA`);
          } catch (err: any) {
            console.error(`[Job ${jobId}] Alpha-dominant reconstruction error: ${err.message}`);
          }
        }

        const outMeta = await sharp(outputFile).metadata();
        const outputHasAlpha = (outMeta.channels ?? 0) > 3;

        const rawFile = path.join(outputsDir, `${jobId}_raw.${format}`);
        try { fs.copyFileSync(outputFile, rawFile); } catch {}

        if (ppMode && ppMode !== "none") {
          try {
            job.progress = "Pós-processando...";
            const preset = getPreset(ppMode);

            if (outputHasAlpha) {

              const alphaFromBinary = outputFile + ".bin_alpha.png";
              await sharp(outputFile).extractChannel(3).png().toFile(alphaFromBinary);
              const rgbOnlyFile = outputFile + ".rgb.png";
              await sharp(outputFile).removeAlpha().png().toFile(rgbOnlyFile);

              await postProcess(rgbOnlyFile, outputFile, preset);

              const tempOut = outputFile + ".rgba.tmp";
              let pp = sharp(outputFile).joinChannel(alphaFromBinary);
              if (format === "webp") pp = pp.webp({ quality: 95 });
              else pp = pp.png({ compressionLevel: 6 });
              await pp.toFile(tempOut);
              fs.renameSync(tempOut, outputFile);
              fs.unlinkSync(alphaFromBinary);
              fs.unlinkSync(rgbOnlyFile);
              console.log(`[Job ${jobId}] Post-process complete (mode=${ppMode}, RGBA preserved)`);
            } else {
              await postProcess(rawFile, outputFile, preset);
              console.log(`[Job ${jobId}] Post-process complete (mode=${ppMode})`);
            }
          } catch (err: any) {
            console.error(`[Job ${jobId}] Post-process error: ${err.message}`);
          }
        }

        if (!outputHasAlpha && alphaFile && fs.existsSync(alphaFile) && (format === "png" || format === "webp")) {
          try {
            await recomposeAlpha(outputFile, alphaFile, format);
            console.log(`[Job ${jobId}] Alpha channel recomposed`);
          } catch (err: any) {
            console.error(`[Job ${jobId}] Alpha recompose error: ${err.message}`);
          }
        }

        let finalExt = format;
        if (toDds) {
          try {
            job.progress = "Convertendo para DDS...";
            const ddsPath = path.join(outputsDir, `${jobId}.dds`);
            const info = await convertToDds(outputFile, ddsPath);
            fs.unlink(outputFile, () => {});
            finalExt = "dds";
            console.log(`[Job ${jobId}] DDS ${info.fourCC} ${info.width}x${info.height} (${info.bytes} bytes)`);
          } catch (err: any) {
            console.error(`[Job ${jobId}] DDS conversion error: ${err.message}`);
            job.status = "error";
            job.error = "Falha ao converter para DDS";
            onDone();
            return;
          }
        }

        job.status = "done";
        job.progress = "100%";
        job.outputFile = `/api/outputs/${jobId}.${finalExt}`;
      } else {
        job.status = "error";
        job.error = `Processo finalizou com código ${code}`;
      }
    }
    onDone();
  });

  setTimeout(() => {
    jobs.delete(jobId);
    fs.unlink(outputFile, () => {});
    fs.unlink(path.join(outputsDir, `${jobId}.dds`), () => {});
    fs.unlink(path.join(outputsDir, `${jobId}_raw.${format}`), () => {});
  }, 15 * 60 * 1000);
}

async function recomposeAlpha(outputFile: string, alphaFile: string, format: string): Promise<void> {
  const outMeta = await sharp(outputFile).metadata();

  const resizedAlphaPath = outputFile + ".alpha_resized.png";
  await sharp(alphaFile)
    .resize(outMeta.width!, outMeta.height!, { fit: "fill" })
    .grayscale()
    .png()
    .toFile(resizedAlphaPath);

  const tempOut = outputFile + ".alpha.tmp";
  let pipeline = sharp(outputFile).joinChannel(resizedAlphaPath);
  if (format === "webp") {
    pipeline = pipeline.webp({ quality: 95 });
  } else {
    pipeline = pipeline.png({ compressionLevel: 6 });
  }
  await pipeline.toFile(tempOut);
  fs.renameSync(tempOut, outputFile);
  fs.unlinkSync(resizedAlphaPath);
}

const THUMB_MAX = 512;

async function createThumbnail(inputFile: string): Promise<{ thumbPath: string; alphaThumbPath?: string; hasAlpha: boolean; alphaDominant: boolean }> {
  const baseName = path.basename(inputFile, path.extname(inputFile));
  const meta = await sharp(inputFile).metadata();
  const hasAlpha = (meta.channels ?? 0) > 3;
  const alphaDom = hasAlpha ? await isAlphaDominant(inputFile) : false;

  const thumbPath = path.join(uploadsDir, `thumb_${baseName}.png`);

  if (alphaDom) {

    const alphaGray = path.join(uploadsDir, `thumb_${baseName}_agray.png`);
    await sharp(inputFile)
      .resize(THUMB_MAX, THUMB_MAX, { fit: "inside", withoutEnlargement: true })
      .extractChannel(3)
      .png()
      .toFile(alphaGray);
    await alphaToRgb(alphaGray, thumbPath);
    fs.unlinkSync(alphaGray);
    console.log(`[Thumbnail] Alpha-dominant: alpha channel as grayscale image -> ${thumbPath}`);
  } else if (hasAlpha) {

    await sharp(inputFile)
      .resize(THUMB_MAX, THUMB_MAX, { fit: "inside", withoutEnlargement: true })
      .png()
      .toFile(thumbPath);
  } else {

    await sharp(inputFile)
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .resize(THUMB_MAX, THUMB_MAX, { fit: "inside", withoutEnlargement: true })
      .removeAlpha()
      .png()
      .toFile(thumbPath);
  }

  const thumbMeta = await sharp(thumbPath).metadata();
  console.log(`[Thumbnail] ${thumbMeta.width}x${thumbMeta.height} channels=${thumbMeta.channels} hasAlpha=${hasAlpha} alphaDom=${alphaDom} -> ${thumbPath}`);
  return { thumbPath, alphaThumbPath: undefined, hasAlpha, alphaDominant: alphaDom };
}

app.post("/api/upscale-all", upload.single("image"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Nenhuma imagem enviada" });

  const scale = req.body.scale || "4";

  const requestedFormat = req.body.format === "dds" ? "png" : (req.body.format || "jpg");
  const format = requestedFormat;

  const scaleNum = parseInt(scale);
  if (isNaN(scaleNum) || scaleNum < 1 || scaleNum > 16) return res.status(400).json({ error: "Escala inválida" });
  if (!["png", "jpg", "webp"].includes(format)) return res.status(400).json({ error: "Formato inválido" });

  const sessionId = uuidv4();
  const originalFile = req.file.path;

  let thumbnailFile: string;
  let alphaThumbFile: string | undefined;
  let hasAlpha = false;
  let alphaDominant = false;
  try {
    const thumb = await createThumbnail(originalFile);
    thumbnailFile = thumb.thumbPath;
    alphaThumbFile = thumb.alphaThumbPath;
    hasAlpha = thumb.hasAlpha;
    alphaDominant = thumb.alphaDominant;
  } catch (err: any) {
    console.error("Thumbnail error:", err.message);
    return res.status(500).json({ error: "Falha ao processar imagem" });
  }

  const previewFormat = hasAlpha ? "png" : "jpg";

  const modelJobs: Record<string, string> = {};
  for (const model of MODELS) {
    const jobId = uuidv4();
    modelJobs[model.id] = jobId;
    jobs.set(jobId, { status: "queued", progress: "0%" });
  }

  sessions.set(sessionId, { originalFile, thumbnailFile, alphaThumbFile, alphaDominant, scale, format, modelJobs });

  let alphaDomColor: { r: number; g: number; b: number } | undefined;
  if (alphaDominant) {
    const stats = await sharp(originalFile).stats();
    alphaDomColor = {
      r: Math.round(stats.channels[0].mean),
      g: Math.round(stats.channels[1].mean),
      b: Math.round(stats.channels[2].mean),
    };
  }

  const queue = [...MODELS];
  let running = 0;

  function processNext() {
    if (queue.length === 0 && running === 0) {

      fs.unlink(thumbnailFile, () => {});
      return;
    }
    while (running < 1 && queue.length > 0) {
      const model = queue.shift()!;
      const jobId = modelJobs[model.id];
      running++;
      runUpscale(thumbnailFile, jobId, model.id, scale, previewFormat, () => {
        running--;
        processNext();
      }, "natural", undefined, alphaDomColor);
    }
  }
  processNext();

  setTimeout(() => {
    const s = sessions.get(sessionId);
    if (s?.alphaThumbFile) fs.unlink(s.alphaThumbFile, () => {});
    sessions.delete(sessionId);
    fs.unlink(originalFile, () => {});
  }, 15 * 60 * 1000);

  res.json({ sessionId, models: modelJobs });
});

app.post("/api/reprocess", express.json(), async (req, res) => {
  const { jobIds, mode: modeParam, sessionId } = req.body;
  const mode: ProcessingMode = (["natural", "sharp", "none"] as const).includes(modeParam) ? modeParam : "natural";

  if (!Array.isArray(jobIds) || jobIds.length === 0) {
    return res.status(400).json({ error: "jobIds obrigatório" });
  }

  const session = sessionId ? sessions.get(sessionId) : undefined;
  const alphaFile = session?.alphaThumbFile;

  const results: Record<string, string> = {};

  for (const jobId of jobIds) {
    const job = jobs.get(jobId);
    if (!job || job.status !== "done") continue;

    const cleanUrl = job.outputFile?.split("?")[0] || "";
    const match = cleanUrl.match(/\.(\w+)$/);
    const format = match ? match[1] : "jpg";
    const rawFile = path.join(outputsDir, `${jobId}_raw.${format}`);
    const outputFile = path.join(outputsDir, `${jobId}.${format}`);

    if (!fs.existsSync(rawFile)) continue;

    try {

      const rawMeta = await sharp(rawFile).metadata();
      const rawHasAlpha = (rawMeta.channels ?? 0) > 3;

      if (mode === "none") {

        fs.copyFileSync(rawFile, outputFile);
      } else if (rawHasAlpha) {

        const alphaFromRaw = outputFile + ".reprocess_alpha.png";
        await sharp(rawFile).extractChannel(3).png().toFile(alphaFromRaw);
        const rgbOnly = outputFile + ".reprocess_rgb.png";
        await sharp(rawFile).removeAlpha().png().toFile(rgbOnly);

        const preset = getPreset(mode);
        await postProcess(rgbOnly, outputFile, preset);

        const tempOut = outputFile + ".rgba.tmp";
        let pp = sharp(outputFile).joinChannel(alphaFromRaw);
        if (format === "webp") pp = pp.webp({ quality: 95 });
        else pp = pp.png({ compressionLevel: 6 });
        await pp.toFile(tempOut);
        fs.renameSync(tempOut, outputFile);
        fs.unlinkSync(alphaFromRaw);
        fs.unlinkSync(rgbOnly);
      } else {
        const preset = getPreset(mode);
        await postProcess(rawFile, outputFile, preset);

        if (alphaFile && fs.existsSync(alphaFile) && (format === "png" || format === "webp")) {
          await recomposeAlpha(outputFile, alphaFile, format);
        }
      }

      results[jobId] = "ok";
    } catch (err: any) {
      console.error(`[Reprocess ${jobId}] Error: ${err.message}`);
      results[jobId] = "error";
    }
  }

  console.log(`[Reprocess] mode=${mode} processed=${Object.keys(results).length}/${jobIds.length}`);
  res.json({ results });
});

async function prepareForBinary(inputFile: string): Promise<{ prepared: string; alphaFile?: string }> {
  const meta = await sharp(inputFile).metadata();
  if (meta.channels && meta.channels > 3) {

    const alphaFile = inputFile.replace(/(\.[^.]+)$/, "_alpha.png");
    await sharp(inputFile)
      .extractChannel(3)
      .toFile(alphaFile);

    const prepared = inputFile.replace(/(\.[^.]+)$/, "_rgb$1");
    await sharp(inputFile)
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .removeAlpha()
      .toFile(prepared);
    console.log(`[Prepare] Extracted alpha + flattened: ${path.basename(inputFile)}`);
    return { prepared, alphaFile };
  }
  return { prepared: inputFile };
}

async function isAlphaDominant(filePath: string): Promise<boolean> {
  const meta = await sharp(filePath).metadata();
  if ((meta.channels ?? 0) <= 3) return false;
  const stats = await sharp(filePath).stats();
  return stats.channels.slice(0, 3).every(c => (c.max - c.min) <= 15);
}

function runBinaryAsync(
  inputFile: string, outputFile: string, model: string, scale: string, format: string,
  onProgress?: (pct: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const args = ["-i", inputFile, "-o", outputFile, "-s", scale, "-m", modelsPath, "-n", model, "-f", format];
    const proc = spawn(binPath, args, { detached: false });
    proc.stderr.on("data", (data: Buffer) => {
      const pct = parseProgress(data.toString());
      if (pct !== null && onProgress) onProgress(pct);
    });
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (fs.existsSync(outputFile) && fs.statSync(outputFile).size > 0) resolve();
      else reject(new Error(`Binary exited with code ${code}`));
    });
  });
}

async function alphaToRgb(filePath: string, outPath: string): Promise<void> {
  const { data, info } = await sharp(filePath).extractChannel(0).raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;
  const rgb = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = data[i];
  }
  await sharp(rgb, { raw: { width: w, height: h, channels: 3 } }).png().toFile(outPath);
}

app.post("/api/upscale-full", express.json(), async (req, res) => {
  const { sessionId, modelId, format: fmt, mode: modeParam } = req.body;
  const format = fmt || "png";
  const mode: ProcessingMode = (["natural", "sharp", "none"] as const).includes(modeParam) ? modeParam : "natural";

  if (!sessionId || !modelId) return res.status(400).json({ error: "Parâmetros faltando" });
  if (!DOWNLOAD_FORMATS.includes(format)) return res.status(400).json({ error: "Formato inválido" });

  const session = sessions.get(sessionId);
  if (!session) return res.status(404).json({ error: "Sessão não encontrada" });
  if (!fs.existsSync(session.originalFile)) return res.status(410).json({ error: "Imagem original expirou" });

  const model = MODELS.find((m) => m.id === modelId);
  if (!model) return res.status(400).json({ error: "Modelo inválido" });

  const toDds = format === "dds";
  const workFormat = binFormatFor(format as DownloadFormat);

  const jobId = uuidv4();
  jobs.set(jobId, { status: "processing", progress: "0%" });

  try {
    const meta = await sharp(session.originalFile).metadata();
    const hasAlpha = (meta.channels ?? 0) > 3;

    const alphaSupported = workFormat === "png" || workFormat === "webp";
    const alphaDom = session.alphaDominant && alphaSupported;

    let safeInput: string;
    let alphaFile: string | undefined;
    let alphaDomColor: { r: number; g: number; b: number } | undefined;

    if (alphaDom) {

      const alphaGray = session.originalFile.replace(/(\.[^.]+)$/, "_hd_agray.png");
      await sharp(session.originalFile).extractChannel(3).png().toFile(alphaGray);
      const alphaRgb = session.originalFile.replace(/(\.[^.]+)$/, "_hd_argb.png");
      await alphaToRgb(alphaGray, alphaRgb);
      fs.unlinkSync(alphaGray);
      safeInput = alphaRgb;

      const stats = await sharp(session.originalFile).stats();
      alphaDomColor = {
        r: Math.round(stats.channels[0].mean),
        g: Math.round(stats.channels[1].mean),
        b: Math.round(stats.channels[2].mean),
      };
    } else if (hasAlpha && alphaSupported) {
      safeInput = session.originalFile;
    } else {
      const prep = await prepareForBinary(session.originalFile);
      safeInput = prep.prepared;
      alphaFile = prep.alphaFile;
    }

    console.log(`[HD] sessionId=${sessionId} model=${modelId} format=${format} mode=${mode} alphaDom=${!!alphaDom} dds=${toDds}`);
    runUpscale(safeInput, jobId, modelId, session.scale, workFormat, () => {
      if (safeInput !== session.originalFile) fs.unlink(safeInput, () => {});
      if (alphaFile) fs.unlink(alphaFile, () => {});
    }, mode, alphaFile, alphaDomColor, toDds);
  } catch (err: any) {
    jobs.set(jobId, { status: "error", progress: "0%", error: err.message });
  }

  res.json({ jobId });
});

type BatchItem = {
  originalName: string;
  filePath: string;
  jobId: string;
  status: "queued" | "processing" | "done" | "error";
  progress: string;
  outputFile?: string;
  error?: string;
};

type BatchData = {
  items: BatchItem[];
  model: string;
  scale: string;
  format: string;
  mode: ProcessingMode;
  overallStatus: "pending" | "processing" | "done";
};

const batches = new Map<string, BatchData>();

const batchUpload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["image/png", "image/jpeg", "image/webp"];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error("Tipo de arquivo não permitido"));
  },
});

app.post("/api/batch", batchUpload.array("images", 30), async (req, res) => {
  const files = req.files as Express.Multer.File[];
  if (!files || files.length === 0) return res.status(400).json({ error: "Nenhuma imagem enviada" });
  if (files.length > 30) return res.status(400).json({ error: "Máximo de 30 imagens por lote" });

  const batchId = uuidv4();
  const items: BatchItem[] = files.map((f) => ({
    originalName: f.originalname,
    filePath: f.path,
    jobId: uuidv4(),
    status: "queued",
    progress: "0%",
  }));

  batches.set(batchId, {
    items,
    model: "",
    scale: "4",
    format: "png",
    mode: "natural",
    overallStatus: "pending",
  });

  setTimeout(() => {
    const batch = batches.get(batchId);
    if (batch) {
      for (const item of batch.items) {
        fs.unlink(item.filePath, () => {});
        if (item.outputFile) {
          const outPath = path.join(outputsDir, path.basename(item.outputFile));
          fs.unlink(outPath, () => {});
        }
      }
      batches.delete(batchId);
    }
  }, 30 * 60 * 1000);

  res.json({
    batchId,
    count: items.length,
    items: items.map((it) => ({ originalName: it.originalName, jobId: it.jobId })),
  });
});

app.get("/api/batch/:batchId", (req, res) => {
  const batch = batches.get(req.params.batchId);
  if (!batch) return res.status(404).json({ error: "Lote não encontrado" });
  const done = batch.items.filter((it) => it.status === "done").length;
  const errors = batch.items.filter((it) => it.status === "error").length;
  res.json({
    overallStatus: batch.overallStatus,
    total: batch.items.length,
    done,
    errors,
    model: batch.model,
    format: batch.format,
    mode: batch.mode,
    items: batch.items.map((it) => ({
      originalName: it.originalName,
      jobId: it.jobId,
      status: it.status,
      progress: it.progress,
      outputFile: it.outputFile,
      error: it.error,
    })),
  });
});

app.post("/api/batch/:batchId/process", express.json(), async (req, res) => {
  const batch = batches.get(req.params.batchId);
  if (!batch) return res.status(404).json({ error: "Lote não encontrado" });
  if (batch.overallStatus === "processing") return res.status(409).json({ error: "Lote já está sendo processado" });

  const { model, format, mode, scale } = req.body;
  if (!model) return res.status(400).json({ error: "Modelo obrigatório" });
  if (!MODELS.find((m) => m.id === model)) return res.status(400).json({ error: "Modelo inválido" });
  if (format && !DOWNLOAD_FORMATS.includes(format)) return res.status(400).json({ error: "Formato inválido" });

  batch.model = model;
  batch.format = format || "png";
  batch.mode = (["natural", "sharp", "none"] as const).includes(mode) ? mode : "natural";
  batch.scale = scale || "4";
  batch.overallStatus = "processing";

  for (const item of batch.items) {
    item.status = "queued";
    item.progress = "0%";
    item.outputFile = undefined;
    item.error = undefined;
  }

  const queue = [...batch.items];

  async function processNextBatch() {
    if (!batch) return;
    if (queue.length === 0) {
      batch.overallStatus = "done";
      console.log(`[Batch ${req.params.batchId}] All done`);
      return;
    }

    const item = queue.shift()!;
    item.status = "processing";
    item.progress = "0%";

    try {
      const meta = await sharp(item.filePath).metadata();
      const hasAlpha = (meta.channels ?? 0) > 3;
      const targetFormat = batch.format as DownloadFormat;
      const toDds = targetFormat === "dds";
      const outFormat = binFormatFor(targetFormat);
      const alphaSupported = outFormat === "png" || outFormat === "webp";
      const outputFile = path.join(outputsDir, `${item.jobId}.${outFormat}`);

      if (hasAlpha && alphaSupported && await isAlphaDominant(item.filePath)) {
        console.log(`[Batch item ${item.jobId}] ALPHA-DOMINANT: processing alpha channel through AI`);

        const stats = await sharp(item.filePath).stats();
        const bgR = Math.round(stats.channels[0].mean);
        const bgG = Math.round(stats.channels[1].mean);
        const bgB = Math.round(stats.channels[2].mean);

        const alphaGrayFile = path.join(outputsDir, `${item.jobId}_alpha_gray.png`);
        await sharp(item.filePath).extractChannel(3).png().toFile(alphaGrayFile);

        const alphaRgbFile = path.join(outputsDir, `${item.jobId}_alpha_rgb.png`);
        await alphaToRgb(alphaGrayFile, alphaRgbFile);

        const alphaUpscaled = path.join(outputsDir, `${item.jobId}_alpha_up.png`);
        await runBinaryAsync(alphaRgbFile, alphaUpscaled, batch.model, batch.scale, "png", (pct) => {
          item.progress = `${Math.round(pct)}%`;
        });

        const upMeta = await sharp(alphaUpscaled).metadata();
        const upW = upMeta.width!, upH = upMeta.height!;

        const newAlphaFile = path.join(outputsDir, `${item.jobId}_new_alpha.png`);
        await sharp(alphaUpscaled).extractChannel(0).png().toFile(newAlphaFile);

        const solidFile = path.join(outputsDir, `${item.jobId}_solid.png`);
        await sharp({
          create: { width: upW, height: upH, channels: 3, background: { r: bgR, g: bgG, b: bgB } },
        }).png().toFile(solidFile);

        let pipeline = sharp(solidFile).joinChannel(newAlphaFile);
        if (outFormat === "webp") pipeline = pipeline.webp({ quality: 95 });
        else pipeline = pipeline.png({ compressionLevel: 6 });
        await pipeline.toFile(outputFile);

        for (const f of [alphaGrayFile, alphaRgbFile, alphaUpscaled, newAlphaFile, solidFile]) {
          fs.unlink(f, () => {});
        }

        const finalExt = await finalizeBatchDds(item.jobId, outputFile, toDds);
        item.status = "done";
        item.progress = "100%";
        item.outputFile = `/api/outputs/${item.jobId}.${finalExt}`;
        console.log(`[Batch item ${item.jobId}] DONE (alpha-dominant) ${item.originalName}`);
        processNextBatch();
        return;
      }

      let inputForBinary = item.filePath;
      let alphaFile: string | undefined;
      let needsCleanInput = false;

      if (hasAlpha && !alphaSupported) {

        const { prepared, alphaFile: af } = await prepareForBinary(item.filePath);
        inputForBinary = prepared;
        alphaFile = af;
        needsCleanInput = prepared !== item.filePath;
      }

      console.log(`[Batch item ${item.jobId}] START ${item.originalName} hasAlpha=${hasAlpha}`);

      const proc = spawn(binPath, ["-i", inputForBinary, "-o", outputFile, "-s", batch.scale, "-m", modelsPath, "-n", batch.model, "-f", outFormat], { detached: false });

      proc.stderr.on("data", (data: Buffer) => {
        const pct = parseProgress(data.toString());
        if (pct !== null) item.progress = `${Math.round(pct)}%`;
      });

      proc.on("error", (err) => {
        item.status = "error";
        item.error = err.message;
        if (needsCleanInput) fs.unlink(inputForBinary, () => {});
        if (alphaFile) fs.unlink(alphaFile, () => {});
        processNextBatch();
      });

      proc.on("close", async (code) => {
        if (needsCleanInput) fs.unlink(inputForBinary, () => {});

        if (fs.existsSync(outputFile) && fs.statSync(outputFile).size > 0) {

          if (batch.mode !== "none") {
            try {
              const preset = getPreset(batch.mode);
              const rawFile = outputFile.replace(/(\.[^.]+)$/, "_raw$1");
              fs.copyFileSync(outputFile, rawFile);

              if (hasAlpha && alphaSupported) {

                const alphaFromBinary = outputFile + ".bin_alpha.png";
                await sharp(outputFile).extractChannel(3).png().toFile(alphaFromBinary);
                const rgbOnly = outputFile + ".rgb.png";
                await sharp(outputFile).removeAlpha().png().toFile(rgbOnly);
                await postProcess(rgbOnly, outputFile, preset);
                const tempOut = outputFile + ".rgba.tmp";
                let pp = sharp(outputFile).joinChannel(alphaFromBinary);
                if (outFormat === "webp") pp = pp.webp({ quality: 95 });
                else pp = pp.png({ compressionLevel: 6 });
                await pp.toFile(tempOut);
                fs.renameSync(tempOut, outputFile);
                fs.unlinkSync(alphaFromBinary);
                fs.unlinkSync(rgbOnly);
              } else {
                await postProcess(rawFile, outputFile, preset);
              }
              fs.unlink(rawFile, () => {});
            } catch (err: any) {
              console.error(`[Batch item ${item.jobId}] Post-process error: ${err.message}`);
            }
          }

          if (alphaFile) fs.unlink(alphaFile, () => {});
          try {
            const finalExt = await finalizeBatchDds(item.jobId, outputFile, toDds);
            item.status = "done";
            item.progress = "100%";
            item.outputFile = `/api/outputs/${item.jobId}.${finalExt}`;
            console.log(`[Batch item ${item.jobId}] DONE ${item.originalName}`);
          } catch (err: any) {
            item.status = "error";
            item.error = "Falha ao converter para DDS";
            console.error(`[Batch item ${item.jobId}] DDS error: ${err.message}`);
          }
        } else {
          item.status = "error";
          item.error = `Processo finalizou com código ${code}`;
          if (alphaFile) fs.unlink(alphaFile, () => {});
        }
        processNextBatch();
      });
    } catch (err: any) {
      item.status = "error";
      item.error = err.message;
      processNextBatch();
    }
  }

  processNextBatch();
  res.json({ ok: true });
});

app.get("/api/batch/:batchId/download", (req, res) => {
  const batch = batches.get(req.params.batchId);
  if (!batch) return res.status(404).json({ error: "Lote não encontrado" });

  const doneItems = batch.items.filter((it) => it.status === "done" && it.outputFile);
  if (doneItems.length === 0) return res.status(400).json({ error: "Nenhuma imagem processada" });

  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", "attachment; filename=imageup-lote.zip");

  const archive = archiver("zip", { zlib: { level: 1 } });
  archive.on("error", (err) => { res.status(500).end(); });
  archive.pipe(res);

  for (const item of doneItems) {
    const ext = batch.format || "png";
    const baseName = path.basename(item.originalName, path.extname(item.originalName));
    const safeName = baseName.replace(/[^a-zA-Z0-9_\-. ]/g, "_");
    const outputPath = path.join(outputsDir, `${item.jobId}.${ext}`);
    if (fs.existsSync(outputPath)) {
      archive.file(outputPath, { name: `${safeName}_imageup.${ext}` });
    }
  }

  archive.finalize();
});

app.listen(PORT, () => {
  console.log(`ImageUp API rodando em http://localhost:${PORT}`);
});
