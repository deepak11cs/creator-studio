// Isolated Web Worker for low-memory on-device quantized Whisper Tiny inference
let transcriberPromise = null;
let loadedKey = "";

async function getTranscriber({ dtype = "q8", device = "wasm" }) {
  const key = `${dtype}:${device}`;
  if (transcriberPromise && loadedKey === key) return transcriberPromise;

  const { pipeline, env } = await import(
    "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0/dist/transformers.min.js"
  );
  env.allowLocalModels = false;
  env.useBrowserCache = true;

  loadedKey = key;
  transcriberPromise = pipeline("automatic-speech-recognition", "Xenova/whisper-tiny.en", {
    dtype,
    device,
    progress_callback: (info) => {
      if (info?.status === "progress") {
        self.postMessage({
          type: "progress",
          file: info.file || "",
          progress: Math.round(Number(info.progress || 0)),
        });
      }
    },
  });
  return transcriberPromise;
}

self.addEventListener("message", async (e) => {
  const { id, pcm16k, dtype = "q8", device = "wasm" } = e.data || {};
  if (!pcm16k) return;
  try {
    self.postMessage({ type: "status", id, message: `Loading Whisper Tiny (${dtype}, ${device})...` });
    const transcriber = await getTranscriber({ dtype, device });
    self.postMessage({ type: "status", id, message: "Running local speech recognition..." });
    const output = await transcriber(pcm16k, {
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: true,
    });
    self.postMessage({
      type: "result",
      id,
      text: String(output?.text || "").trim(),
      chunks: Array.isArray(output?.chunks) ? output.chunks : [],
    });
  } catch (err) {
    self.postMessage({
      type: "error",
      id,
      message: err?.message || "On-device Whisper model failed to run",
    });
  }
});
