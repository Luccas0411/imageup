import { useState, useEffect, useCallback, useRef } from "react";

type Model = { id: string; name: string };
type ModelResult = { status: string; progress: string; outputFile?: string; error?: string };
type BatchItem = { originalName: string; jobId: string; status: string; progress: string; outputFile?: string; error?: string };
type AppMode = "single" | "batch";

const MODEL_DESCRIPTIONS: Record<string, string> = {
  "upscayl-standard-4x": "Melhor para uso geral",
  "upscayl-lite-4x": "Rápido, boa qualidade",
  "high-fidelity-4x": "Texturas realísticas",
  "remacri-4x": "Nitidez e detalhes",
  "ultramix-balanced-4x": "Equilíbrio ideal",
  "ultrasharp-4x": "Máxima nitidez",
  "digital-art-4x": "Ilustrações e arte",
};

const MODEL_ICONS: Record<string, string> = {
  "upscayl-standard-4x": "M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09Z",
  "upscayl-lite-4x": "m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z",
  "high-fidelity-4x": "M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  "remacri-4x": "m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z",
  "ultramix-balanced-4x": "M12 3v17.25m0 0c-1.472 0-2.882.265-4.185.75M12 20.25c1.472 0 2.882.265 4.185.75M18.75 4.97A48.416 48.416 0 0 0 12 4.5c-2.291 0-4.545.16-6.75.47m13.5 0c1.01.143 2.01.317 3 .52m-3-.52 2.62 10.726c.122.499-.106 1.028-.589 1.202a5.988 5.988 0 0 1-2.031.352 5.988 5.988 0 0 1-2.031-.352c-.483-.174-.711-.703-.59-1.202L18.75 4.971Zm-16.5.52c.99-.203 1.99-.377 3-.52m0 0 2.62 10.726c.122.499-.106 1.028-.589 1.202a5.989 5.989 0 0 1-2.031.352 5.989 5.989 0 0 1-2.031-.352c-.483-.174-.711-.703-.59-1.202L5.25 4.971Z",
  "ultrasharp-4x": "M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 0 0-2.455 2.456Z",
  "digital-art-4x": "M9.53 16.122a3 3 0 0 0-5.78 1.128 2.25 2.25 0 0 1-2.4 2.245 4.5 4.5 0 0 0 8.4-2.245c0-.399-.078-.78-.22-1.128Zm0 0a15.998 15.998 0 0 0 3.388-1.62m-5.043-.025a15.994 15.994 0 0 1 1.622-3.395m3.42 3.42a15.995 15.995 0 0 0 4.764-4.648l3.876-5.814a1.151 1.151 0 0 0-1.597-1.597L14.146 6.32a15.996 15.996 0 0 0-4.649 4.763m3.42 3.42a6.776 6.776 0 0 0-3.42-3.42",
};

function ComparisonSlider({ before, after, pos, onPosChange, bgClass }: { before: string; after: string; pos: number; onPosChange: (p: number) => void; bgClass?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const dragging = useRef(false);

  const updatePos = useCallback((clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.max(0, Math.min(clientX - rect.left, rect.width));
    onPosChange((x / rect.width) * 100);
  }, [onPosChange]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => setContainerWidth(el.offsetWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onMove = (e: MouseEvent | TouchEvent) => {
      if (!dragging.current) return;
      const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
      updatePos(clientX);
    };
    const onUp = () => { dragging.current = false; };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("touchmove", onMove);
    window.addEventListener("touchend", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onUp);
    };
  }, [updatePos]);

  return (
    <div
      ref={containerRef}
      className={`glow-blue relative w-full select-none overflow-hidden rounded-2xl border border-gray-200 ${bgClass || "checkerboard"}`}
      style={{ cursor: "col-resize" }}
      onMouseDown={(e) => { dragging.current = true; updatePos(e.clientX); }}
      onTouchStart={(e) => { dragging.current = true; updatePos(e.touches[0].clientX); }}
    >

      <img src={after} alt="Aprimorada" className="block w-full" draggable={false} />

      <div className="absolute inset-0 overflow-hidden" style={{ width: `${pos}%` }}>
        <img
          src={before}
          alt="Original"
          className="block h-full object-cover object-left"
          style={{ width: containerWidth > 0 ? `${containerWidth}px` : "100vw" }}
          draggable={false}
        />
      </div>
      <div className="absolute top-0 bottom-0 z-10 w-0.5 bg-white" style={{ left: `${pos}%`, transform: "translateX(-50%)" }}>
        <div className="slider-handle absolute top-1/2 left-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-blue-500 shadow-lg">
          <svg className="h-5 w-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8 9l-3 3 3 3m8-6l3 3-3 3" />
          </svg>
        </div>
      </div>
      <span className="absolute left-3 top-3 rounded-full bg-white/90 px-3 py-1 text-[11px] font-medium text-gray-600 shadow-sm backdrop-blur-sm">Antes</span>
      <span className="absolute right-3 top-3 rounded-full bg-blue-500/90 px-3 py-1 text-[11px] font-medium text-white shadow-sm backdrop-blur-sm">Depois</span>
    </div>
  );
}

function Spinner({ size = 16 }: { size?: number }) {
  return (
    <svg className="animate-spin" width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" opacity="0.25" />
      <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export default function App() {
  const [models, setModels] = useState<Model[]>([]);
  const [selectedModel, setSelectedModel] = useState("");
  const [scale, setScale] = useState("4");
  const [format, setFormat] = useState("png");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [modelResults, setModelResults] = useState<Record<string, ModelResult>>({});
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [sliderPos, setSliderPos] = useState(50);

  const [downloadJobId, setDownloadJobId] = useState("");
  const [downloadStatus, setDownloadStatus] = useState<"" | "processing" | "done" | "error">("");
  const [downloadProgress, setDownloadProgress] = useState("0%");
  const [downloadUrl, setDownloadUrl] = useState("");
  const [processingMode, setProcessingMode] = useState<"natural" | "sharp" | "none">("natural");
  const [reprocessing, setReprocessing] = useState(false);
  const [previewBg, setPreviewBg] = useState<"light" | "dark" | "checker">("checker");
  const [appMode, setAppMode] = useState<AppMode>("single");

  const [batchId, setBatchId] = useState("");
  const [batchFiles, setBatchFiles] = useState<File[]>([]);
  const [batchItems, setBatchItems] = useState<BatchItem[]>([]);
  const [batchStatus, setBatchStatus] = useState<"" | "uploading" | "ready" | "processing" | "done">("");
  const [batchModel, setBatchModel] = useState("remacri-4x");
  const [batchFormat, setBatchFormat] = useState("png");
  const [batchMode, setBatchMode] = useState<"natural" | "sharp" | "none">("natural");
  const [batchError, setBatchError] = useState("");
  const [batchDone, setBatchDone] = useState(0);
  const [batchTotal, setBatchTotal] = useState(0);
  const [batchPreviews, setBatchPreviews] = useState<string[]>([]);
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const batchPollRef = useRef<number>();
  const batchInputRef = useRef<HTMLInputElement>(null);
  const modelDropdownRef = useRef<HTMLDivElement>(null);
  const pollRef = useRef<number>();
  const dlPollRef = useRef<number>();
  const inputRef = useRef<HTMLInputElement>(null);
  const autoSelectedRef = useRef(false);

  useEffect(() => {
    fetch("/api/models").then((r) => r.json()).then(setModels).catch(() => {});
  }, []);

  useEffect(() => {
    const urls = batchFiles.map((f) => URL.createObjectURL(f));
    setBatchPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [batchFiles]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (modelDropdownRef.current && !modelDropdownRef.current.contains(e.target as Node)) {
        setModelDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    if (!sessionId) return;
    pollRef.current = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/session/${sessionId}`);
        const data: Record<string, ModelResult> = await res.json();
        setModelResults(data);

        if (!autoSelectedRef.current) {
          const firstDone = Object.entries(data).find(([, r]) => r.status === "done");
          if (firstDone) {
            setSelectedModel(firstDone[0]);
            autoSelectedRef.current = true;
          }
        }

        const allFinished = Object.values(data).every((r) => r.status === "done" || r.status === "error");
        if (allFinished) clearInterval(pollRef.current);
      } catch {
        clearInterval(pollRef.current);
      }
    }, 800);
    return () => clearInterval(pollRef.current);
  }, [sessionId]);

  useEffect(() => {
    if (!downloadJobId) return;
    dlPollRef.current = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/status/${downloadJobId}`);
        const data = await res.json();
        if (data.status === "processing") {
          setDownloadProgress(data.progress || "0%");
        } else if (data.status === "done") {
          clearInterval(dlPollRef.current);

          const url = data.outputFile;
          if (url) {
            const a = document.createElement("a");
            a.href = url;
            a.download = "imageup-hd." + (url.split(".").pop() || "png");
            a.style.display = "none";
            document.body.appendChild(a);
            a.click();
            setTimeout(() => document.body.removeChild(a), 1000);
          }
          setDownloadStatus("");
          setDownloadProgress("0%");
          setDownloadJobId("");
        } else if (data.status === "error") {
          clearInterval(dlPollRef.current);
          setDownloadStatus("error");
          setError(data.error || "Erro ao processar imagem em alta qualidade");
        }
      } catch {
        clearInterval(dlPollRef.current);
        setDownloadStatus("error");
      }
    }, 500);
    return () => clearInterval(dlPollRef.current);
  }, [downloadJobId]);

  const startBatchUpscale = useCallback(async (uploadFile: File) => {
    setError("");
    setSessionId("");
    setModelResults({});
    setSelectedModel("");
    setDownloadJobId("");
    setDownloadStatus("");
    setDownloadUrl("");
    autoSelectedRef.current = false;

    const formData = new FormData();
    formData.append("image", uploadFile);
    formData.append("scale", scale);

    formData.append("format", format === "dds" ? "png" : format);

    try {
      const res = await fetch("/api/upscale-all", { method: "POST", body: formData });
      const data = await res.json();
      if (data.error) { setError(data.error); return; }
      setSessionId(data.sessionId);
    } catch {
      setError("Falha ao enviar imagem");
    }
  }, [scale, format]);

  const handleFile = useCallback((f: File) => {
    const valid = ["image/png", "image/jpeg", "image/webp"];
    if (!valid.includes(f.type)) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
    startBatchUpscale(f);
  }, [startBatchUpscale]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
  }, [handleFile]);

  const handleModeChange = useCallback(async (newMode: "natural" | "sharp" | "none") => {
    setProcessingMode(newMode);

    const doneJobIds = Object.entries(modelResults)
      .filter(([, r]) => r.status === "done")
      .map(([, r]) => {
        const clean = r.outputFile?.split("?")[0] || "";
        const match = clean.match(/\/([^/]+)\.\w+$/);
        return match ? match[1] : null;
      })
      .filter(Boolean);

    if (doneJobIds.length === 0) return;

    setReprocessing(true);
    try {
      const res = await fetch("/api/reprocess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobIds: doneJobIds, mode: newMode, sessionId }),
      });
      if (res.ok) {

        setModelResults((prev) => {
          const updated = { ...prev };
          for (const [modelId, r] of Object.entries(updated)) {
            if (r.status === "done" && r.outputFile) {
              const base = r.outputFile.split("?")[0];
              updated[modelId] = { ...r, outputFile: `${base}?t=${Date.now()}` };
            }
          }
          return updated;
        });
      }
    } catch (err) {
      console.error("Reprocess error:", err);
    } finally {
      setReprocessing(false);
    }
  }, [modelResults]);

  const handleAprimorar = useCallback(async () => {
    if (!sessionId || !selectedModel) return;
    setDownloadStatus("processing");
    setDownloadProgress("0%");
    setDownloadUrl("");
    setError("");

    try {
      const res = await fetch("/api/upscale-full", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, modelId: selectedModel, format, mode: processingMode }),
      });
      const data = await res.json();
      if (data.error) {
        setDownloadStatus("error");
        setError(data.error);
        return;
      }
      setDownloadJobId(data.jobId);
    } catch {
      setDownloadStatus("error");
      setError("Falha ao iniciar processamento");
    }
  }, [sessionId, selectedModel, format, processingMode]);

  const reset = () => {
    setFile(null);
    setPreview("");
    setSessionId("");
    setModelResults({});
    setSelectedModel("");
    setError("");
    setDownloadJobId("");
    setDownloadStatus("");
    setDownloadUrl("");
    autoSelectedRef.current = false;
    if (pollRef.current) clearInterval(pollRef.current);
    if (dlPollRef.current) clearInterval(dlPollRef.current);
  };

  const selectedResult = modelResults[selectedModel];
  const selectedOutputUrl = selectedResult?.status === "done" ? selectedResult.outputFile : null;
  const totalModels = Object.keys(modelResults).length;
  const doneModels = Object.values(modelResults).filter((r) => r.status === "done").length;
  const isProcessing = sessionId && doneModels < totalModels;

  const bgClass = previewBg === "light" ? "bg-white" : previewBg === "dark" ? "checkerboard-dark" : "checkerboard";

  const handleBatchFiles = useCallback(async (files: File[]) => {
    const valid = ["image/png", "image/jpeg", "image/webp"];
    const filtered = files.filter((f) => valid.includes(f.type)).slice(0, 30);
    if (filtered.length === 0) return;
    setBatchFiles(filtered);
    setBatchError("");
    setBatchStatus("uploading");

    const formData = new FormData();
    filtered.forEach((f) => formData.append("images", f));

    try {
      const res = await fetch("/api/batch", { method: "POST", body: formData });
      const data = await res.json();
      if (data.error) { setBatchError(data.error); setBatchStatus(""); return; }
      setBatchId(data.batchId);
      setBatchTotal(data.count);
      setBatchItems(data.items.map((it: any) => ({ ...it, status: "queued", progress: "0%" })));
      setBatchStatus("ready");
    } catch {
      setBatchError("Falha ao enviar imagens");
      setBatchStatus("");
    }
  }, []);

  const startBatchProcess = useCallback(async () => {
    if (!batchId) return;
    setBatchError("");
    setBatchStatus("processing");
    setBatchDone(0);

    try {
      const res = await fetch(`/api/batch/${batchId}/process`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: batchModel, format: batchFormat, mode: batchMode, scale }),
      });
      const data = await res.json();
      if (data.error) { setBatchError(data.error); setBatchStatus("ready"); return; }

      batchPollRef.current = window.setInterval(async () => {
        try {
          const r = await fetch(`/api/batch/${batchId}`);
          const d = await r.json();
          setBatchItems(d.items);
          setBatchDone(d.done);
          setBatchTotal(d.total);
          if (d.overallStatus === "done") {
            clearInterval(batchPollRef.current);
            setBatchStatus("done");
          }
        } catch {
          clearInterval(batchPollRef.current);
        }
      }, 800);
    } catch {
      setBatchError("Falha ao iniciar processamento");
      setBatchStatus("ready");
    }
  }, [batchId, batchModel, batchFormat, batchMode, scale]);

  const resetBatch = () => {
    setBatchId("");
    setBatchFiles([]);
    setBatchItems([]);
    setBatchStatus("");
    setBatchError("");
    setBatchDone(0);
    setBatchTotal(0);
    if (batchPollRef.current) clearInterval(batchPollRef.current);
  };

  const handleBatchDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) handleBatchFiles(files);
  }, [handleBatchFiles]);

  return (
    <div className="pattern-dots flex min-h-screen flex-col">

      <nav className="border-b border-gray-200 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2">
            <img src="/logo_imageup.png" alt="ImageUp" className="h-8 w-auto" style={{ filter: "brightness(0) saturate(100%) invert(37%) sepia(74%) saturate(1545%) hue-rotate(207deg) brightness(101%) contrast(96%)" }} />
            <span className="text-gradient text-lg font-bold tracking-tight">ImageUp</span>
          </div>
          <span className="text-xs text-gray-400">Aprimoramento de imagens com IA</span>
        </div>
      </nav>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center px-6 py-12">
        {!preview && !batchStatus ? (
          <>
            <h1 className="mb-2 text-center text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">
              Melhorar qualidade de imagem
            </h1>
            <p className="mb-6 text-center text-sm text-gray-500">
              Faça upload da sua imagem e aprimore com inteligência artificial
            </p>

            <div className="mb-8 flex gap-1 rounded-xl bg-gray-100 p-1">
              <button
                onClick={() => setAppMode("single")}
                className={`rounded-lg px-5 py-2 text-sm font-semibold transition-all ${appMode === "single" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}
              >
                Imagem única
              </button>
              <button
                onClick={() => setAppMode("batch")}
                className={`rounded-lg px-5 py-2 text-sm font-semibold transition-all ${appMode === "batch" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}
              >
                <span className="flex items-center gap-1.5">
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6.429 9.75 2.25 12l4.179 2.25m0-4.5 5.571 3 5.571-3m-11.142 0L2.25 7.5 12 2.25l9.75 5.25-4.179 2.25m0 0L12 12.75 6.429 9.75m11.142 0 4.179 2.25-4.179 2.25m0 0L12 17.25l-5.571-3m11.142 0 4.179 2.25L12 21.75l-9.75-5.25 4.179-2.25" />
                  </svg>
                  Lote de Imagens
                </span>
              </button>
            </div>

            {appMode === "single" ? (

              <div className="w-full max-w-xl">
                <div
                  className={`glow card-lift flex h-64 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed bg-white transition-all ${
                    dragOver ? "scale-[1.02] border-blue-400 bg-blue-50/50" : "border-gray-200 hover:border-blue-300 hover:bg-blue-50/30"
                  }`}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                  onClick={() => inputRef.current?.click()}
                >
                  <div className="mb-4 rounded-2xl bg-blue-50 p-4">
                    <svg className="h-8 w-8 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0 0 22.5 18.75V5.25A2.25 2.25 0 0 0 20.25 3H3.75A2.25 2.25 0 0 0 1.5 5.25v13.5A2.25 2.25 0 0 0 3.75 21Z" />
                    </svg>
                  </div>
                  <p className="text-sm font-medium text-gray-600">Arraste para fazer upload da imagem</p>
                  <p className="mt-1 text-[11px] text-gray-400">PNG, JPG, WEBP, até 50MB</p>
                  <input ref={inputRef} type="file" className="hidden" accept=".png,.jpg,.jpeg,.webp" onChange={(e) => { if (e.target.files?.[0]) handleFile(e.target.files[0]); }} />
                </div>
                <button onClick={() => inputRef.current?.click()} className="glow-blue mt-4 w-full rounded-xl bg-blue-500 py-3.5 text-sm font-semibold text-white transition-all hover:bg-blue-600 active:scale-[0.99]">
                  Selecionar Imagem
                </button>
              </div>
            ) : (

              <div className="w-full max-w-xl">
                <div
                  className={`glow card-lift flex h-64 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed bg-white transition-all ${
                    dragOver ? "scale-[1.02] border-blue-400 bg-blue-50/50" : "border-gray-200 hover:border-blue-300 hover:bg-blue-50/30"
                  }`}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleBatchDrop}
                  onClick={() => batchInputRef.current?.click()}
                >
                  <div className="mb-4 rounded-2xl bg-indigo-50 p-4">
                    <svg className="h-8 w-8 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6.429 9.75 2.25 12l4.179 2.25m0-4.5 5.571 3 5.571-3m-11.142 0L2.25 7.5 12 2.25l9.75 5.25-4.179 2.25m0 0L12 12.75 6.429 9.75m11.142 0 4.179 2.25-4.179 2.25m0 0L12 17.25l-5.571-3m11.142 0 4.179 2.25L12 21.75l-9.75-5.25 4.179-2.25" />
                    </svg>
                  </div>
                  <p className="text-sm font-medium text-gray-600">Arraste até 30 imagens para processar em lote</p>
                  <p className="mt-1 text-[11px] text-gray-400">PNG, JPG, WEBP, até 50MB cada</p>
                  <input ref={batchInputRef} type="file" className="hidden" accept=".png,.jpg,.jpeg,.webp" multiple onChange={(e) => { if (e.target.files) handleBatchFiles(Array.from(e.target.files)); }} />
                </div>
                <button onClick={() => batchInputRef.current?.click()} className="glow-blue mt-4 w-full rounded-xl bg-indigo-500 py-3.5 text-sm font-semibold text-white transition-all hover:bg-indigo-600 active:scale-[0.99]">
                  Selecionar Imagens
                </button>
              </div>
            )}
          </>
        ) : batchStatus ? (

          <div className="w-full max-w-4xl">

            <div className="mb-6 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-gray-900">Processamento em Lote</h2>
                <p className="text-sm text-gray-500">{batchTotal} {batchTotal === 1 ? "imagem" : "imagens"}</p>
              </div>
              {batchStatus !== "processing" && (
                <button onClick={resetBatch} className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 hover:text-gray-900">
                  Voltar
                </button>
              )}
            </div>

            <div className="flex flex-col gap-6 lg:flex-row">

              <div className="flex-1">

                {(batchStatus === "processing" || batchStatus === "done") && (
                  <div className="mb-4 space-y-2 rounded-xl border border-gray-100 bg-white p-4">
                    <div className="flex items-center justify-between text-[11px] font-medium text-gray-500">
                      <span>{batchStatus === "done" ? "Concluído" : "Processando..."}</span>
                      <span>{batchDone} de {batchTotal}</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-gray-100">
                      <div className={`progress-bar h-full rounded-full ${batchStatus === "done" ? "bg-gradient-to-r from-green-400 to-green-500" : "bg-gradient-to-r from-blue-400 to-blue-600"}`} style={{ width: batchTotal > 0 ? `${(batchDone / batchTotal) * 100}%` : "0%" }} />
                    </div>
                  </div>
                )}

                <div className="max-h-[500px] space-y-2 overflow-y-auto pr-1">
                  {(batchItems.length > 0 ? batchItems : batchFiles.map((f) => ({ originalName: f.name, jobId: "", status: "queued", progress: "0%" }))).map((item, i) => (
                    <div key={item.jobId || i} className={`flex items-center gap-3 rounded-xl border p-3 transition-all ${
                      item.status === "done" ? "border-green-100 bg-green-50/50" :
                      item.status === "processing" ? "border-blue-100 bg-blue-50/30" :
                      item.status === "error" ? "border-red-100 bg-red-50/30" :
                      "border-gray-100 bg-white"
                    }`}>
                      <div className="relative h-9 w-9 flex-shrink-0 overflow-hidden rounded-lg">
                        {batchPreviews[i] ? (
                          <img src={batchPreviews[i]} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-gray-100">
                            <svg className="h-4 w-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0 0 22.5 18.75V5.25A2.25 2.25 0 0 0 20.25 3H3.75A2.25 2.25 0 0 0 1.5 5.25v13.5A2.25 2.25 0 0 0 3.75 21Z" /></svg>
                          </div>
                        )}
                        {item.status !== "queued" && (
                          <div className={`absolute inset-0 flex items-center justify-center ${
                            item.status === "done" ? "bg-green-500/60" :
                            item.status === "processing" ? "bg-blue-500/50" :
                            "bg-red-500/50"
                          }`}>
                            {item.status === "done" ? (
                              <svg className="h-4 w-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
                            ) : item.status === "processing" ? (
                              <span className="text-white"><Spinner size={14} /></span>
                            ) : (
                              <svg className="h-4 w-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" /></svg>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-gray-700">{item.originalName}</p>
                        {item.status === "processing" && (
                          <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-gray-100">
                            <div className="progress-bar h-full rounded-full bg-blue-400" style={{ width: item.progress }} />
                          </div>
                        )}
                        {item.status === "error" && (
                          <p className="mt-0.5 truncate text-[10px] text-red-500">{(item as any).error || "Erro"}</p>
                        )}
                      </div>
                      <span className={`flex-shrink-0 text-[10px] font-medium ${
                        item.status === "done" ? "text-green-600" :
                        item.status === "processing" ? "text-blue-600" :
                        item.status === "error" ? "text-red-500" :
                        "text-gray-400"
                      }`}>
                        {item.status === "done" ? "Concluído" : item.status === "processing" ? item.progress : item.status === "error" ? "Erro" : "Na fila"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="w-full space-y-4 lg:w-72">
                <div className="rounded-xl border border-gray-100 bg-white p-4">
                  <label className="mb-2.5 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">Modelo</label>
                  <div ref={modelDropdownRef} className="relative">
                    <button
                      type="button"
                      onClick={() => { if (batchStatus !== "processing") setModelDropdownOpen((o) => !o); }}
                      disabled={batchStatus === "processing"}
                      className="flex w-full items-center gap-2.5 rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-left transition-all hover:border-blue-300 focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-400 disabled:opacity-50"
                    >
                      <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md bg-blue-50 text-blue-500">
                        <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d={MODEL_ICONS[batchModel] || MODEL_ICONS["upscayl-standard-4x"]} />
                        </svg>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-gray-700">{models.find((m) => m.id === batchModel)?.name || batchModel}</p>
                        <p className="truncate text-[10px] text-gray-400">{MODEL_DESCRIPTIONS[batchModel]}</p>
                      </div>
                      <svg className={`h-4 w-4 flex-shrink-0 text-gray-400 transition-transform ${modelDropdownOpen ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                      </svg>
                    </button>
                    {modelDropdownOpen && (
                      <div className="absolute left-0 right-0 z-30 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-gray-200 bg-white py-1 shadow-lg">
                        {models.map((m) => (
                          <button
                            key={m.id}
                            onClick={() => { setBatchModel(m.id); setModelDropdownOpen(false); }}
                            className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors ${
                              batchModel === m.id ? "bg-blue-50" : "hover:bg-gray-50"
                            }`}
                          >
                            <div className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md ${
                              batchModel === m.id ? "bg-blue-100 text-blue-600" : "bg-gray-100 text-gray-400"
                            }`}>
                              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d={MODEL_ICONS[m.id] || MODEL_ICONS["upscayl-standard-4x"]} />
                              </svg>
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className={`truncate text-xs font-medium ${batchModel === m.id ? "text-blue-700" : "text-gray-700"}`}>{m.name}</p>
                              <p className="truncate text-[10px] text-gray-400">{MODEL_DESCRIPTIONS[m.id]}</p>
                            </div>
                            {batchModel === m.id && (
                              <svg className="h-4 w-4 flex-shrink-0 text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                              </svg>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <p className="mt-1.5 text-[10px] text-gray-400">Dica: teste primeiro com uma imagem no modo único</p>
                </div>

                <div className="rounded-xl border border-gray-100 bg-white p-4 space-y-3">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                    Escala: 4x
                  </label>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">Formato de saída</label>
                    <div className="flex gap-1.5">
                      {(["png", "jpg", "webp", "dds"] as const).map((f) => (
                        <button key={f} onClick={() => setBatchFormat(f)} disabled={batchStatus === "processing"}
                          className={`flex-1 rounded-lg py-1.5 text-[11px] font-semibold transition-all ${batchFormat === f ? "bg-blue-500 text-white shadow-sm" : "bg-gray-50 text-gray-500 hover:bg-gray-100"} ${batchStatus === "processing" ? "opacity-50" : ""}`}>
                          {f.toUpperCase()}
                        </button>
                      ))}
                    </div>
                    {batchFormat === "dds" && (
                      <p className="mt-1.5 text-[10px] text-gray-400">DDS compatível com MTA:SA / GTA:SA (DXT1/DXT5, header legado).</p>
                    )}
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">Modo de processamento</label>
                    <div className="flex gap-1.5">
                      {(["natural", "sharp", "none"] as const).map((m) => (
                        <button key={m} onClick={() => setBatchMode(m)} disabled={batchStatus === "processing"}
                          className={`flex-1 rounded-lg py-1.5 text-[11px] font-semibold transition-all ${batchMode === m ? "bg-blue-500 text-white shadow-sm" : "bg-gray-50 text-gray-500 hover:bg-gray-100"} ${batchStatus === "processing" ? "opacity-50" : ""}`}>
                          {m === "natural" ? "Natural" : m === "sharp" ? "Nítido" : "Original"}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[10px] text-gray-400">
                      {batchMode === "natural" ? "Suave e realista, remove artefatos de IA" : batchMode === "sharp" ? "Mais detalhes e nitidez na saída" : "Saída crua do modelo, sem pós-processamento"}
                    </p>
                  </div>
                </div>

                {batchStatus === "ready" && (
                  <button onClick={startBatchProcess}
                    className="glow-blue inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-500 py-3 text-sm font-semibold text-white transition-all hover:bg-blue-600 active:scale-[0.98]">
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" /></svg>
                    Processar {batchTotal} {batchTotal === 1 ? "imagem" : "imagens"}
                  </button>
                )}

                {batchStatus === "processing" && (
                  <div className="inline-flex w-full items-center justify-center gap-3 rounded-xl border border-blue-200 bg-blue-50 py-3">
                    <Spinner size={16} />
                    <span className="text-sm font-medium text-blue-600">Processando... {batchDone}/{batchTotal}</span>
                  </div>
                )}

                {batchStatus === "done" && (
                  <div className="flex flex-col gap-2">
                    <a href={`/api/batch/${batchId}/download`}
                      className="glow-blue inline-flex w-full items-center justify-center gap-2 rounded-xl bg-green-500 py-3 text-sm font-semibold text-white transition-all hover:bg-green-600 active:scale-[0.98]">
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" /></svg>
                      Baixar Imagens ({batchDone})
                    </a>
                    <button onClick={resetBatch} className="card-lift inline-flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white py-3 text-sm font-medium text-gray-600 transition-colors hover:text-gray-900">
                      Novo Lote
                    </button>
                  </div>
                )}

                {batchError && (
                  <div className="rounded-xl border border-red-100 bg-red-50 px-4 py-3">
                    <p className="text-xs font-medium text-red-500">{batchError}</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (

          <div className="flex w-full flex-col gap-8 lg:flex-row">

            <div className="flex-1">
              {selectedOutputUrl ? (
                <div className="relative">
                  <ComparisonSlider before={preview} after={selectedOutputUrl} pos={sliderPos} onPosChange={setSliderPos} bgClass={bgClass} />

                  <div className="absolute right-3 bottom-10 z-20 flex gap-1 rounded-full bg-black/40 p-1 backdrop-blur-sm">
                    <button onClick={() => setPreviewBg("light")} title="Fundo claro" className={`flex h-6 w-6 items-center justify-center rounded-full transition-all ${previewBg === "light" ? "bg-white shadow-sm" : "hover:bg-white/20"}`}>
                      <svg className={`h-3.5 w-3.5 ${previewBg === "light" ? "text-gray-700" : "text-white/70"}`} fill="currentColor" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" /></svg>
                    </button>
                    <button onClick={() => setPreviewBg("dark")} title="Fundo escuro" className={`flex h-6 w-6 items-center justify-center rounded-full transition-all ${previewBg === "dark" ? "bg-gray-700 shadow-sm" : "hover:bg-white/20"}`}>
                      <svg className={`h-3.5 w-3.5 ${previewBg === "dark" ? "text-white" : "text-white/70"}`} fill="currentColor" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" /></svg>
                    </button>
                    <button onClick={() => setPreviewBg("checker")} title="Xadrez (transparência)" className={`flex h-6 w-6 items-center justify-center rounded-full transition-all ${previewBg === "checker" ? "bg-white shadow-sm" : "hover:bg-white/20"}`}>
                      <svg className={`h-3.5 w-3.5 ${previewBg === "checker" ? "text-gray-700" : "text-white/70"}`} fill="none" viewBox="0 0 16 16"><rect x="0" y="0" width="8" height="8" fill="currentColor" opacity="0.4" /><rect x="8" y="8" width="8" height="8" fill="currentColor" opacity="0.4" /><rect x="8" y="0" width="8" height="8" fill="currentColor" opacity="0.15" /><rect x="0" y="8" width="8" height="8" fill="currentColor" opacity="0.15" /></svg>
                    </button>
                  </div>
                  <span className="absolute left-1/2 bottom-3 -translate-x-1/2 rounded-full bg-amber-500/90 px-3 py-1 text-[10px] font-medium text-white shadow-sm backdrop-blur-sm">
                    Preview rápido. Clique em "Aprimorar em HD" para qualidade total
                  </span>
                </div>
              ) : (
                <div className={`glow relative overflow-hidden rounded-2xl border border-gray-200 ${bgClass}`}>
                  <img src={preview} alt="Preview" className="w-full object-contain" style={{ maxHeight: 500 }} />
                  {isProcessing && (
                    <div className="absolute inset-0 flex items-center justify-center bg-white/60 backdrop-blur-sm">
                      <div className="flex flex-col items-center gap-3">
                        <Spinner size={32} />
                        <p className="text-sm font-medium text-gray-500">Processando modelos... ({doneModels}/{totalModels})</p>
                      </div>
                    </div>
                  )}
                </div>
              )}

            </div>

            <div className="w-full space-y-5 lg:w-80">

              {isProcessing && (
                <div className="space-y-2 rounded-xl border border-gray-100 bg-white p-4">
                  <div className="flex items-center justify-between text-[11px] font-medium text-gray-500">
                    <span>Processando modelos</span>
                    <span>{doneModels} de {totalModels}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
                    <div className="progress-bar h-full rounded-full bg-gradient-to-r from-blue-400 to-blue-600" style={{ width: totalModels > 0 ? `${(doneModels / totalModels) * 100}%` : "0%" }} />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-2.5 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                  Escolha o efeito
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {models.map((m) => {
                    const icon = MODEL_ICONS[m.id] || MODEL_ICONS["upscayl-standard-4x"];
                    const result = modelResults[m.id];
                    const isDone = result?.status === "done";
                    const isRunning = result?.status === "processing";
                    const isError = result?.status === "error";
                    const isSelected = selectedModel === m.id;
                    const isHdProcessing = downloadStatus === "processing";
                    const canSelect = isDone && !isHdProcessing;

                    return (
                      <button
                        key={m.id}
                        disabled={isHdProcessing}
                        onClick={() => { if (canSelect) { setSelectedModel(m.id); setDownloadJobId(""); setDownloadStatus(""); setDownloadProgress("0%"); setDownloadUrl(""); } }}
                        className={`group relative rounded-xl border p-3 text-left transition-all ${
                          isHdProcessing && !isSelected
                            ? "border-gray-100 bg-gray-50 opacity-50 cursor-not-allowed"
                            : isSelected && isDone
                              ? "glow-sm border-blue-200 bg-blue-50 ring-1 ring-blue-200"
                              : isDone
                                ? "card-lift border-gray-100 bg-white hover:border-blue-100 hover:bg-blue-50/30 cursor-pointer"
                                : isError
                                  ? "border-red-100 bg-red-50/30 cursor-not-allowed opacity-60"
                                  : "border-gray-100 bg-white cursor-wait"
                        }`}
                      >

                        <div className="absolute right-2 top-2">
                          {isDone && (
                            <svg className="h-4 w-4 text-green-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                            </svg>
                          )}
                          {isRunning && <Spinner size={14} />}
                          {isError && (
                            <svg className="h-4 w-4 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
                            </svg>
                          )}
                        </div>

                        <div className="mb-1.5 flex items-center gap-2">
                          <svg
                            className={`h-3.5 w-3.5 ${isSelected && isDone ? "text-blue-500" : isDone ? "text-gray-400 group-hover:text-blue-400" : "text-gray-300"}`}
                            fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" d={icon} />
                          </svg>
                          <p className={`text-xs font-semibold ${isSelected && isDone ? "text-blue-600" : isDone ? "text-gray-700" : "text-gray-400"}`}>
                            {m.name}
                          </p>
                        </div>
                        <p className={`text-[10px] leading-tight ${isSelected && isDone ? "text-blue-500/70" : "text-gray-400"}`}>
                          {MODEL_DESCRIPTIONS[m.id] || ""}
                        </p>
                        {isRunning && result?.progress && (
                          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-gray-100">
                            <div className="progress-bar h-full rounded-full bg-blue-400" style={{ width: result.progress }} />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-gray-100 bg-white p-4 space-y-3">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                  Escala: {scale}x
                </label>
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                    Formato de saída
                  </label>
                  <div className="flex gap-1.5">
                    {(["png", "jpg", "webp", "dds"] as const).map((f) => (
                      <button
                        key={f}
                        onClick={() => setFormat(f)}
                        className={`flex-1 rounded-lg py-1.5 text-[11px] font-semibold transition-all ${
                          format === f
                            ? "bg-blue-500 text-white shadow-sm"
                            : "bg-gray-50 text-gray-500 hover:bg-gray-100"
                        }`}
                      >
                        {f.toUpperCase()}
                      </button>
                    ))}
                  </div>
                  {format === "dds" && (
                    <p className="mt-1.5 text-[10px] text-gray-400">
                      Textura compatível com MTA:SA / GTA:SA, DXT1 (opaco) ou DXT5 (com transparência), header legado. Dimensões ajustadas para múltiplo de 4.
                    </p>
                  )}
                </div>
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                    Modo de processamento
                  </label>
                  <div className="flex gap-1.5">
                    {(["natural", "sharp", "none"] as const).map((m) => (
                      <button
                        key={m}
                        onClick={() => handleModeChange(m)}
                        disabled={reprocessing}
                        className={`flex-1 rounded-lg py-1.5 text-[11px] font-semibold transition-all ${
                          processingMode === m
                            ? "bg-blue-500 text-white shadow-sm"
                            : "bg-gray-50 text-gray-500 hover:bg-gray-100"
                        } ${reprocessing ? "opacity-50 cursor-wait" : ""}`}
                      >
                        {m === "natural" ? "Natural" : m === "sharp" ? "Nítido" : "Original"}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[10px] text-gray-400">
                    {processingMode === "natural"
                      ? "Suave e realista, remove artefatos de IA"
                      : processingMode === "sharp"
                        ? "Mais detalhes, ainda controlado"
                        : "Saída crua do modelo, sem pós-processamento"}
                  </p>
                </div>
              </div>

              {selectedOutputUrl ? (
                <div className="flex flex-col gap-2">
                  {downloadStatus === "processing" ? (
                    <div className="inline-flex w-full items-center justify-center gap-3 rounded-xl border border-blue-200 bg-blue-50 py-3">
                      <Spinner size={16} />
                      <span className="text-sm font-medium text-blue-600">Processando HD... {downloadProgress}</span>
                    </div>
                  ) : (
                    <button
                      onClick={handleAprimorar}
                      className="glow-blue inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-500 py-3 text-sm font-semibold text-white transition-all hover:bg-blue-600 active:scale-[0.98]"
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                      </svg>
                      Aprimorar em HD
                    </button>
                  )}
                  <button onClick={reset} className="card-lift inline-flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white py-3 text-sm font-medium text-gray-600 transition-colors hover:text-gray-900">
                    Nova Imagem
                  </button>
                </div>
              ) : (
                <button onClick={reset} className="card-lift inline-flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white py-3 text-sm font-medium text-gray-600 transition-colors hover:text-gray-900">
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                  </svg>
                  Cancelar
                </button>
              )}

              {error && (
                <div className="rounded-xl border border-red-100 bg-red-50 px-4 py-3">
                  <p className="text-xs font-medium text-red-500">{error}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

    </div>
  );
}
