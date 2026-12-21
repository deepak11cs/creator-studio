// Isolated Web Worker for on-device Whisper inference (WASM q8 + WebGPU fp16 with WASM fallback)
import {
	buildCuesFromChunkText,
	buildFixedChunks,
	buildSpeechChunks,
	cleanTranscriptText,
	mergeAdjacentCues,
	transcriptQuality,
} from "./speech-utils.js";

const TRANSFORMERS_URL =
	"https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0/dist/transformers.min.js";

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

async function getTranscriber({
	modelId,
	dtype = "q8",
	device = "wasm",
	onProgress,
}) {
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

function buildGenerationOptions({ language, task }, durationSec, strict) {
	const options = {
		chunk_length_s: 30,
		stride_length_s: 5,
		return_timestamps: true,
		do_sample: false,
		no_repeat_ngram_size: strict ? 4 : 3,
		repetition_penalty: strict ? 1.35 : 1.15,
		max_new_tokens: Math.max(
			48,
			Math.min(strict ? 160 : 224, Math.round(durationSec * 7) + 32),
		),
	};
	if (language) options.language = language;
	if (task) options.task = task;
	return options;
}

async function transcribeChunk(
	transcriber,
	samples,
	{ language, task },
	durationSec,
) {
	const baseOptions = { language, task };
	let output = await transcriber(
		samples,
		buildGenerationOptions(baseOptions, durationSec, false),
	);
	let text = cleanTranscriptText(output?.text || "");
	let quality = transcriptQuality(text);

	// Whisper can fall into a repetition loop on noisy/quiet chunks. Retry once
	// with stricter anti-repetition decoding and keep whichever output is cleaner.
	if (text && quality.degenerate) {
		try {
			const retry = await transcriber(
				samples,
				buildGenerationOptions(baseOptions, durationSec, true),
			);
			const retryText = cleanTranscriptText(retry?.text || "");
			const retryQuality = transcriptQuality(retryText);
			if (
				retryText &&
				(!retryQuality.degenerate ||
					retryQuality.uniqueRatio > quality.uniqueRatio + 0.05 ||
					retryQuality.maxTrigramCount < quality.maxTrigramCount)
			) {
				output = retry;
				text = retryText;
				quality = retryQuality;
			}
		} catch {}
	}

	return { output, text, quality };
}

self.addEventListener("message", async (e) => {
	const {
		id,
		pcm16k,
		modelId = "Xenova/whisper-base.en",
		modelLabel = "Whisper Base · English",
		dtype = "q8",
		device = "wasm",
		language = null,
		task = null,
	} = e.data || {};
	if (!pcm16k?.length) {
		self.postMessage({
			type: "error",
			id,
			message: "No audio samples were provided for transcription",
		});
		return;
	}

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
			let lastProgressPostAt = 0;
			let lastProgressPct = -1;
			let lastProgressLoadedMb = -1;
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
					const pct =
						totalBytes > 0
							? Math.min(100, Math.round((loadedBytes / totalBytes) * 100))
							: 0;
					const loadedMb = Number((loadedBytes / 1048576).toFixed(2));
					const totalMb = Number((totalBytes / 1048576).toFixed(2));
					// Download progress fires hundreds of times for the heavier
					// models; throttle worker->main messages so the UI stays smooth.
					const now = performance.now();
					const isDone = info.status === "done" || pct >= 100;
					if (
						!isDone &&
						now - lastProgressPostAt < 120 &&
						pct - lastProgressPct < 2
					) {
						return;
					}
					if (
						isDone &&
						pct === lastProgressPct &&
						loadedMb === lastProgressLoadedMb
					) {
						return;
					}
					lastProgressPostAt = now;
					lastProgressPct = pct;
					lastProgressLoadedMb = loadedMb;
					self.postMessage({
						type: "progress",
						id,
						file,
						progress: pct,
						loadedMb,
						totalMb,
					});
				},
			});
			const loadMs = Math.round(performance.now() - loadStart);
			const inferStart = performance.now();
			const builtChunks = buildSpeechChunks(pcm16k, 16000);
			const workChunks = builtChunks.length
				? builtChunks
				: buildFixedChunks(pcm16k, 16000, 28);
			self.postMessage({
				type: "status",
				id,
				phase: "infer",
				device: dev,
				dtype: resolvedDtype,
				loadMs,
				chunkCount: workChunks.length,
				message: `Running local speech recognition (${modelLabel}, ${dev.toUpperCase()}) on ${workChunks.length} audio chunk${workChunks.length === 1 ? "" : "s"}...`,
			});

			const textParts = [];
			const cueChunks = [];
			for (let ci = 0; ci < workChunks.length; ci++) {
				const chunk = workChunks[ci];
				const samples = pcm16k.subarray(chunk.startSample, chunk.endSample);
				self.postMessage({
					type: "status",
					id,
					phase: "infer",
					device: dev,
					dtype: resolvedDtype,
					loadMs,
					chunkIndex: ci + 1,
					chunkCount: workChunks.length,
					chunkDone: false,
					chunkStartSec: chunk.startSec,
					chunkEndSec: chunk.endSec,
					message: `Transcribing ${modelLabel} · chunk ${ci + 1}/${workChunks.length} (${chunk.startSec.toFixed(1)}s–${chunk.endSec.toFixed(1)}s)...`,
				});
				const { output, text } = await transcribeChunk(
					transcriber,
					samples,
					{ language, task },
					chunk.durationSec,
				);
				self.postMessage({
					type: "status",
					id,
					phase: "infer",
					device: dev,
					dtype: resolvedDtype,
					loadMs,
					chunkIndex: ci + 1,
					chunkCount: workChunks.length,
					chunkDone: true,
					chunkStartSec: chunk.startSec,
					chunkEndSec: chunk.endSec,
					message: `Finished chunk ${ci + 1}/${workChunks.length} (${chunk.startSec.toFixed(1)}s–${chunk.endSec.toFixed(1)}s)`,
				});
				if (!text) continue;
				textParts.push(text);
				const rawChunks = Array.isArray(output?.chunks) ? output.chunks : [];
				const cues = buildCuesFromChunkText(
					rawChunks,
					text,
					chunk.startSec,
					chunk.endSec,
				);
				if (cues.length) cueChunks.push(...cues);
			}

			self.postMessage({
				type: "status",
				id,
				phase: "finalize",
				message: "Cleaning transcript & merging caption timestamps...",
			});
			const text = cleanTranscriptText(textParts.join(" "));
			if (!text) {
				throw new Error("Whisper did not recognize any speech in the audio");
			}
			const chunks = mergeAdjacentCues(cueChunks);
			const inferMs = Math.round(performance.now() - inferStart);

			self.postMessage({
				type: "result",
				id,
				text,
				chunks,
				chunkCount: workChunks.length,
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
