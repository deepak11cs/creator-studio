// Isolated Web Worker for on-device Whisper inference (WASM q8 + WebGPU fp16 with WASM fallback)
const TRANSFORMERS_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0/dist/transformers.min.js";

let pipelinePromise = null;
let pipelineKey = "";
let pipelineInstance = null;

async function disposeCurrentPipeline() {
  pipelinePromise = null;
  pipelineKey = "";
  if (pipelineInstance) {
    const old = pipelineInstance;
    pipelineInstance = null;
    try {
      await old.dispose?.();
    } catch {}
  }
}

async function getTranscriber({ modelId, dtype = "q8", device = "wasm", onProgress }) {
  const key = `${modelId}|${dtype}|${device}`;
  if (pipelinePromise && pipelineKey === key) return pipelinePromise;
  if (pipelineInstance && pipelineKey !== key) await disposeCurrentPipeline();

  pipelineKey = key;
  const promise = (async () => {
    const { pipeline, env } = await import(TRANSFORMERS_URL);
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    const pipe = await pipeline("automatic-speech-recognition", modelId, {
      dtype,
      device,
      progress_callback: onProgress,
    });
    pipelineInstance = pipe;
    return pipe;
  })();

  pipelinePromise = promise;
  try {
    return await promise;
  } catch (err) {
    if (pipelinePromise === promise) {
      pipelinePromise = null;
      pipelineKey = "";
    }
    throw err;
  }
}

self.addEventListener("message", async (e) => {
  const {
    id,
    pcm16k,
    modelId = "Xenova/whisper-tiny.en",
    modelLabel = "Whisper Tiny · English",
    dtype = "q8",
    device = "wasm",
    language = null,
    task = null,
  } = e.data || {};
  if (!pcm16k) return;

  const devices = device === "webgpu" ? ["webgpu", "wasm"] : ["wasm"];
  let lastErr = null;

  for (let i = 0; i < devices.length; i++) {
    const dev = devices[i];
    // WebGPU runs fp16 weights; WASM always uses the compact quantized q8 weights.
    const resolvedDtype = dev === "wasm" ? "q8" : dtype || "fp16";
    if (i > 0) {
      self.postMessage({
        type: "status",
        id,
        phase: "fallback",
        message: `WebGPU could not run ${modelLabel} — retrying on WASM (${lastErr?.message || "GPU error"})...`,
      });
    }
    try {
      self.postMessage({
        type: "status",
        id,
        phase: "load",
        message: `Loading local ${modelLabel} (${dev.toUpperCase()} ${resolvedDtype.toUpperCase()})...`,
      });
      const loadStart = performance.now();
      const loadedByFile = new Map();
      const totalByFile = new Map();
      const transcriber = await getTranscriber({
        modelId,
        dtype: resolvedDtype,
        device: dev,
        onProgress: (info) => {
          const file = info?.file || info?.name || "";
          if (!file) return;
          if (info.status === "progress") {
            const loaded = Number(info.loaded) || 0;
            const total = Number(info.total) || loaded;
            loadedByFile.set(file, loaded);
            if (total > 0) totalByFile.set(file, total);
          } else if (info.status === "done") {
            const total = Number(info.total) || loadedByFile.get(file) || 0;
            loadedByFile.set(file, total);
            if (total > 0) totalByFile.set(file, total);
          } else {
            return;
          }
          let loadedBytes = 0;
          let totalBytes = 0;
          for (const [f, loaded] of loadedByFile) {
            loadedBytes += loaded;
            totalBytes += Math.max(totalByFile.get(f) || 0, loaded);
          }
          const pct = totalBytes > 0 ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100)) : 0;
          self.postMessage({
            type: "progress",
            id,
            file,
            progress: pct,
            loadedMb: Number((loadedBytes / 1048576).toFixed(2)),
          });
        },
      });
      const loadMs = Math.round(performance.now() - loadStart);
      self.postMessage({
        type: "status",
        id,
        phase: "infer",
        device: dev,
        dtype: resolvedDtype,
        loadMs,
        message: `Running local speech recognition (${modelLabel}, ${dev.toUpperCase()})...`,
      });

      const inferStart = performance.now();
      const options = {
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: true,
      };
      if (language) options.language = language;
      if (task) options.task = task;
      const output = await transcriber(pcm16k, options);
      const inferMs = Math.round(performance.now() - inferStart);

      self.postMessage({
        type: "result",
        id,
        text: String(output?.text || "").trim(),
        chunks: Array.isArray(output?.chunks) ? output.chunks : [],
        device: dev,
        dtype: resolvedDtype,
        modelId,
        loadMs,
        inferMs,
      });
      return;
    } catch (err) {
      lastErr = err;
    }
  }

  self.postMessage({
    type: "error",
    id,
    message: lastErr?.message || "On-device Whisper model failed to run",
  });
});
