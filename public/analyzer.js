import { cleanTranscriptText, transcriptWords } from "./speech-utils.js";

export function createAbortError(message = "Operation cancelled") {
	if (typeof DOMException === "function") {
		return new DOMException(message, "AbortError");
	}
	const err = new Error(message);
	err.name = "AbortError";
	return err;
}

export function isAbortError(err) {
	return Boolean(err && (err.name === "AbortError" || err.code === 20));
}

function throwIfAborted(signal) {
	if (signal?.aborted) throw createAbortError();
}

function yieldToMainThread() {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

function emitProgress(onProgress, event) {
	if (typeof onProgress !== "function") return;
	const payload = { ...event };
	payload.toString = () => payload.message || "";
	try {
		onProgress(payload);
	} catch {}
}

export function parseIsoDurationToSeconds(iso) {
	const m = String(iso || "").match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/i);
	if (!m) return 0;
	return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}

export function analyzePublishedVideoAudit({
	title = "",
	description = "",
	tags = [],
	categoryId = "27",
	durationIso = "",
	durationSec = 0,
	captionEnabled = false,
	views = 0,
	likes = 0,
	comments = 0,
	memberPlaylists = [],
	hasCustomThumbnail = false,
} = {}) {
	const dur = Number(
		durationSec || parseIsoDurationToSeconds(durationIso) || 0,
	);
	const v = Number(views || 0);
	const l = Number(likes || 0);
	const c = Number(comments || 0);
	const likeRatePct = v > 0 ? Number(((l / v) * 100).toFixed(2)) : 0;
	const commentRatePct = v > 0 ? Number(((c / v) * 100).toFixed(2)) : 0;

	const suggestions = [];
	const cleanTitle = String(title || "").trim();
	if (/^(?:EP|Episode|Part)\s*[-#:]?\s*\d+/i.test(cleanTitle)) {
		suggestions.push(
			"Title starts with an episode number (truncated on mobile) — move the curiosity hook first and EP number to the end.",
		);
	}
	if (cleanTitle.includes("#")) {
		suggestions.push(
			"Remove inline #hashtags from the video title so keywords stay clean; place hashtags at the bottom of the description.",
		);
	}
	if (cleanTitle.length > 75) {
		suggestions.push(
			`Title is ${cleanTitle.length} chars (>75) — tighten the core hook under 70 chars so mobile viewers read it fully.`,
		);
	}
	if (String(categoryId || "22") === "22") {
		suggestions.push(
			"Category is set to People & Blogs (22) — switch to Education (27) or Science & Tech (28) for targeted Search/Suggested ranking.",
		);
	}

	const missingPlaylists = (memberPlaylists || []).filter(
		(pl) => pl?.url && !String(description || "").includes(pl.url),
	);
	if (missingPlaylists.length) {
		suggestions.push(
			`This video is in ${missingPlaylists.length} playlist(s) (${missingPlaylists.map((p) => p.title).join(", ")}) missing from its description — auto-attach them to boost session watch time.`,
		);
	} else if (!/playlist\?list=/i.test(String(description || ""))) {
		suggestions.push(
			"No playlist link found in description — select and attach a Series/Topic playlist so viewers watch multiple episodes.",
		);
	}

	if ((tags || []).length < 5) {
		suggestions.push(
			`Only ${(tags || []).length} search tags set — generate 8-12 specific multi-word search phrases.`,
		);
	}
	if (!/\?/.test(String(description || ""))) {
		suggestions.push(
			"No discussion question (?) in description — add an A/B question to spark viewer comments and engagement signals.",
		);
	}
	if (!captionEnabled) {
		suggestions.push(
			"No caption track detected — attach the local video file below to run Whisper AI and upload .srt captions.",
		);
	}
	if (!hasCustomThumbnail) {
		suggestions.push(
			"Use Custom Thumbnail Creator below to upload a high-contrast 1280x720 thumbnail tailored to your category.",
		);
	}
	if (dur > 59 && dur <= 105) {
		suggestions.push(
			`Video length (${dur}s) sits between <=58s Shorts and longer deep-dive VODs — ensure high-contrast packaging & playlist links to pull session watch time.`,
		);
	}
	if (v >= 20 && likeRatePct < 2) {
		suggestions.push(
			`Like-to-view ratio is ${likeRatePct}% (low passive engagement) — refresh thumbnail contrast + pin a debate question in comments.`,
		);
	}

	const checksTotal = 7;
	let passed = 0;
	if (
		!/^(?:EP|Episode)\s*[-#:]?\s*\d+/i.test(cleanTitle) &&
		!cleanTitle.includes("#") &&
		cleanTitle.length <= 75
	)
		passed++;
	if (String(categoryId || "22") !== "22") passed++;
	if (
		(missingPlaylists.length === 0 && memberPlaylists.length > 0) ||
		/playlist\?list=/i.test(String(description || ""))
	)
		passed++;
	if ((tags || []).length >= 5) passed++;
	if (/\?/.test(String(description || ""))) passed++;
	if (captionEnabled) passed++;
	if (hasCustomThumbnail) passed++;

	return {
		durationSec: dur,
		likeRatePct,
		commentRatePct,
		missingPlaylists,
		healthScore: Math.round((passed / checksTotal) * 100),
		passedChecks: passed,
		totalChecks: checksTotal,
		suggestions,
	};
}

export const MAX_SPEECH_AUDIO_SECONDS = 1200;

export const SPEECH_MODELS = Object.freeze({
	"tiny-en": Object.freeze({
		id: "tiny-en",
		modelId: "Xenova/whisper-tiny.en",
		label: "Whisper Tiny · English",
		shortLabel: "Tiny English",
		engineTag: "Tiny EN",
		language: null,
		task: null,
		speedFactor: 1,
		q8DownloadMb: 40,
		fp16DownloadMb: 75,
		accuracy: "Fastest — best for clear English speech.",
	}),
	"base-en": Object.freeze({
		id: "base-en",
		modelId: "Xenova/whisper-base.en",
		label: "Whisper Base · English",
		shortLabel: "Base English",
		engineTag: "Base EN",
		language: null,
		task: null,
		speedFactor: 2.1,
		q8DownloadMb: 75,
		fp16DownloadMb: 140,
		accuracy:
			"More accurate on accents, jargon & noisy audio — about 2x slower.",
	}),
	"small-en": Object.freeze({
		id: "small-en",
		modelId: "Xenova/whisper-small.en",
		label: "Whisper Small · English",
		shortLabel: "Small English",
		engineTag: "Small EN",
		language: null,
		task: null,
		speedFactor: 5.5,
		q8DownloadMb: 238,
		fp16DownloadMb: 462,
		accuracy:
			"Most accurate for accents, technical terms & long videos — about 5.5x slower.",
	}),
	"tiny-multi": Object.freeze({
		id: "tiny-multi",
		modelId: "Xenova/whisper-tiny",
		label: "Whisper Tiny · Multilingual",
		shortLabel: "Tiny Multilingual",
		engineTag: "Tiny Multi",
		language: null,
		task: "transcribe",
		speedFactor: 1.35,
		q8DownloadMb: 40,
		fp16DownloadMb: 75,
		accuracy:
			"Auto-detects language (Hindi, Hinglish, Spanish, etc.) — slightly slower.",
	}),
});

export function getSpeechModelConfig(modelId = "base-en") {
	const key = String(modelId || "").trim();
	if (SPEECH_MODELS[key]) return SPEECH_MODELS[key];
	return (
		Object.values(SPEECH_MODELS).find((m) => m.modelId === key) ||
		SPEECH_MODELS["base-en"]
	);
}

export function estimateAnalysisDuration({
	fileSizeBytes = 0,
	durationSec = 60,
	hardwareConcurrency = 4,
	deviceMemory = 4,
	hasWebGpu = false,
	speechModel = "base-en",
	userAgent = "",
} = {}) {
	const mb = Math.max(1, Number(fileSizeBytes || 0) / (1024 * 1024));
	const dur = Math.max(5, Math.min(14400, Number(durationSec || 60)));
	const cores = Math.max(1, Number(hardwareConcurrency || 4));
	const ramGb = Number(deviceMemory || 4);
	const model = getSpeechModelConfig(speechModel);
	const isMobile = /Android|iPhone|iPad|iPod|Mobi/i.test(
		String(userAgent || ""),
	);

	// Fast DSP + vision runs on capped 160x90 keyframes & 16 kHz audio
	const tier1Low = Math.max(
		1,
		Math.round(1 + mb / 60 + Math.min(3, Math.min(dur, 90) / 90)),
	);
	const tier1High = Math.max(tier1Low + 1, Math.round(tier1Low * 1.6));

	// Whisper runs on silence-aware chunks (no overlapping stride) up to the 20 min cap.
	const aiAudioSec = Math.min(MAX_SPEECH_AUDIO_SECONDS, dur);
	const processedSec = aiAudioSec;
	// Inference seconds per processed audio second on WASM q8 (~0.22 measured on 8-core desktop).
	const wasmRate =
		cores >= 8 ? 0.3 : cores >= 4 ? 0.55 : cores >= 2 ? 1.05 : 1.7;
	const lowPowerMult = (isMobile ? 1.45 : 1) * (ramGb <= 2 ? 1.25 : 1);
	const baseRate = hasWebGpu
		? 0.09 * (isMobile ? 1.25 : 1)
		: wasmRate * lowPowerMult;
	const inferSec = Math.max(2, processedSec * baseRate * model.speedFactor);
	const aiLow = Math.max(2, Math.round(inferSec * 0.8));
	const aiHigh = Math.max(aiLow + 1, Math.round(inferSec * 1.5));

	const downloadMb = hasWebGpu ? model.fp16DownloadMb : model.q8DownloadMb;
	const deviceLabel = hasWebGpu ? "WebGPU fp16" : "WASM q8";
	const capNote =
		dur > MAX_SPEECH_AUDIO_SECONDS
			? "first 20 min capped"
			: "silence auto-trimmed";
	const downloadNote = `first run +~${downloadMb} MB model download, browser-cached after`;

	let lowMemoryWarning = "";
	if (ramGb <= 2) {
		lowMemoryWarning =
			model.id === "tiny-en"
				? "Low-RAM device (<=2 GB): keeping q8 + 20 min audio cap; close other tabs for faster inference."
				: "Low-RAM device (<=2 GB): Base/Small models may be very slow — Tiny English is recommended.";
	}

	return {
		fastEstimateLabel: `${tier1Low}–${tier1High}s (~25 MB RAM, 100% offline)`,
		aiEstimateLabel: `${aiLow}–${aiHigh}s inference for ${aiAudioSec}s audio (${deviceLabel}, ${model.label}, ${capNote}) · ${downloadNote}`,
		aiSummaryLabel: `${aiLow}–${aiHigh}s (${model.engineTag}, ${deviceLabel}) + ~${downloadMb} MB first-run`,
		fastSeconds: tier1High,
		aiSeconds: aiHigh,
		aiInferLowSec: aiLow,
		aiInferHighSec: aiHigh,
		aiDownloadMb: downloadMb,
		speechModel: model.id,
		aiModelLabel: model.label,
		recommendedDevice: hasWebGpu ? "webgpu" : "wasm",
		recommendedDtype: hasWebGpu ? "fp16" : "q8",
		lowMemoryWarning,
	};
}

let webGpuProbePromise = null;

export function probeWebGpuAdapter({ timeoutMs = 2000, force = false } = {}) {
	if (webGpuProbePromise && !force) return webGpuProbePromise;
	webGpuProbePromise = (async () => {
		const gpu = globalThis.navigator?.gpu;
		if (!gpu || typeof gpu.requestAdapter !== "function") {
			return { webgpu: false, reason: "WebGPU unsupported in this browser" };
		}
		let timer = null;
		try {
			const adapter = await Promise.race([
				gpu.requestAdapter({ powerPreference: "high-performance" }),
				new Promise((resolve) => {
					timer = setTimeout(() => resolve(null), timeoutMs);
				}),
			]);
			if (adapter) return { webgpu: true, reason: "WebGPU adapter available" };
			try {
				const fallbackAdapter = await gpu.requestAdapter();
				if (fallbackAdapter)
					return { webgpu: true, reason: "WebGPU adapter available" };
			} catch {}
			return { webgpu: false, reason: "No WebGPU adapter available" };
		} catch (err) {
			return {
				webgpu: false,
				reason: err?.message || "WebGPU adapter probe failed",
			};
		} finally {
			if (timer) clearTimeout(timer);
		}
	})();
	return webGpuProbePromise;
}

export function preparePcmForSpeechRecognition(
	samples,
	sampleRate = 16000,
	{
		trimSilence = true,
		normalize = true,
		targetPeak = 0.92,
		padSec = 0.15,
	} = {},
) {
	const n = samples?.length || 0;
	if (!n) {
		return {
			samples: new Float32Array(0),
			startSec: 0,
			endSec: 0,
			speechDurationSec: 0,
			trimmedSec: 0,
			originalDurationSec: 0,
			peak: 0,
			gain: 1,
			rmsDb: -96,
			silent: true,
		};
	}

	let peak = 0;
	let sumSq = 0;
	for (let i = 0; i < n; i++) {
		const v = Number(samples[i]) || 0;
		const av = v < 0 ? -v : v;
		if (av > peak) peak = av;
		sumSq += v * v;
	}
	const rms = Math.sqrt(sumSq / n);
	const rmsDb = rms > 1e-6 ? Number((20 * Math.log10(rms)).toFixed(1)) : -96;
	const originalDurationSec = Number((n / sampleRate).toFixed(3));

	if (peak < 0.01 || rmsDb < -58) {
		return {
			samples: new Float32Array(0),
			startSec: 0,
			endSec: originalDurationSec,
			speechDurationSec: 0,
			trimmedSec: originalDurationSec,
			originalDurationSec,
			peak: Number(peak.toFixed(4)),
			gain: 1,
			rmsDb,
			silent: true,
		};
	}

	let startSample = 0;
	let endSample = n;
	if (trimSilence) {
		const win = Math.max(1, Math.round(sampleRate * 0.02));
		const winCount = Math.floor(n / win);
		const winRms = new Float32Array(winCount);
		let winPeak = 0;
		for (let w = 0; w < winCount; w++) {
			const base = w * win;
			let sq = 0;
			for (let i = 0; i < win; i++) {
				const v = Number(samples[base + i]) || 0;
				sq += v * v;
			}
			const r = Math.sqrt(sq / win);
			winRms[w] = r;
			if (r > winPeak) winPeak = r;
		}
		if (winPeak > 0 && winCount > 0) {
			// Use robust percentiles instead of the absolute loudest window: a
			// short loud intro/SFX/plosive must not raise the threshold above
			// normal speech and trim the rest of the video away.
			const sortedRms = Array.from(winRms).sort((a, b) => a - b);
			const pct = (p) =>
				sortedRms[
					Math.min(
						sortedRms.length - 1,
						Math.max(0, Math.floor((sortedRms.length - 1) * p)),
					)
				] || 0;
			const noiseFloor = pct(0.1);
			const speechRef = pct(0.6);
			const threshold = Math.max(
				0.0015,
				Math.min(speechRef * 0.5, Math.max(noiseFloor * 2.5, speechRef * 0.04)),
			);
			let first = -1;
			let last = -1;
			for (let w = 0; w < winCount; w++) {
				if (winRms[w] >= threshold) {
					if (first === -1) first = w;
					last = w;
				}
			}
			if (first !== -1) {
				const pad = Math.round(sampleRate * padSec);
				startSample = Math.max(0, first * win - pad);
				endSample = Math.min(n, (last + 1) * win + pad);
			}
		}
	}

	const length = Math.max(1, endSample - startSample);
	const gain = normalize && peak > 1e-4 ? Math.min(targetPeak / peak, 20) : 1;
	const out = new Float32Array(length);
	for (let i = 0; i < length; i++)
		out[i] = (Number(samples[startSample + i]) || 0) * gain;

	const startSec = Number((startSample / sampleRate).toFixed(3));
	const endSec = Number((endSample / sampleRate).toFixed(3));
	const speechDurationSec = Number((length / sampleRate).toFixed(3));
	const trimmedSec = Number(
		Math.max(0, originalDurationSec - speechDurationSec).toFixed(3),
	);

	return {
		samples: out,
		startSec,
		endSec,
		speechDurationSec,
		trimmedSec,
		originalDurationSec,
		peak: Number(peak.toFixed(4)),
		gain: Number(gain.toFixed(2)),
		rmsDb,
		silent: false,
	};
}

export function offsetSpeechChunks(chunks = [], offsetSec = 0) {
	const off = Number(offsetSec) || 0;
	const list = Array.isArray(chunks) ? chunks : [];
	if (!off) return list;
	return list.map((c) => {
		if (!c || !Array.isArray(c.timestamp)) return c;
		const [s, e] = c.timestamp;
		const sNum = s === null || s === undefined || s === "" ? NaN : Number(s);
		const eNum = e === null || e === undefined || e === "" ? NaN : Number(e);
		return {
			...c,
			timestamp: [
				Number.isFinite(sNum)
					? Number((sNum + off).toFixed(2))
					: s === undefined
						? null
						: s,
				Number.isFinite(eNum)
					? Number((eNum + off).toFixed(2))
					: e === undefined
						? null
						: e,
			],
		};
	});
}

export function formatSecondsToSrt(seconds) {
	const totalMs = Math.max(0, Math.round(Number(seconds || 0) * 1000));
	const hrs = Math.floor(totalMs / 3600_000);
	const mins = Math.floor((totalMs % 3600_000) / 60_000);
	const secs = Math.floor((totalMs % 60_000) / 1000);
	const ms = totalMs % 1000;
	const pad = (n, len = 2) => String(n).padStart(len, "0");
	return `${pad(hrs)}:${pad(mins)}:${pad(secs)},${pad(ms, 3)}`;
}

function finiteTimestamp(v) {
	if (v === null || v === undefined || v === "") return null;
	const n = Number(v);
	return Number.isFinite(n) ? n : null;
}

export function chunksToSrt(chunks = [], fallbackText = "", durationSec = 30) {
	const valid = (chunks || []).filter((c) => c && String(c.text || "").trim());
	const maxDur = Math.max(0.5, Number(durationSec) || 30);
	if (!valid.length && String(fallbackText || "").trim()) {
		return `1\n00:00:00,000 --> ${formatSecondsToSrt(Math.max(2, maxDur))}\n${fallbackText.trim()}\n`;
	}
	let cursor = 0;
	return (
		valid
			.map((c, idx) => {
				const rawStart = finiteTimestamp(c.timestamp?.[0]);
				const start = Math.max(0, rawStart ?? cursor);
				const rawEnd = finiteTimestamp(c.timestamp?.[1]);
				const nextStart = finiteTimestamp(valid[idx + 1]?.timestamp?.[0]);
				const fallbackEnd =
					nextStart != null && nextStart > start
						? nextStart
						: maxDur > start + 0.5
							? maxDur
							: start + 3.5;
				const end = rawEnd != null ? rawEnd : fallbackEnd;
				const safeEnd = Math.max(start + 0.5, end);
				cursor = safeEnd;
				return `${idx + 1}\n${formatSecondsToSrt(start)} --> ${formatSecondsToSrt(safeEnd)}\n${String(c.text).trim()}`;
			})
			.join("\n\n") + (valid.length ? "\n" : "")
	);
}

export function srtToPlainText(srt = "") {
	return String(srt || "")
		.replace(/\r/g, "")
		.split("\n")
		.filter((ln) => {
			const t = ln.trim();
			return (
				t && !/^\d+$/.test(t) && !/^\d{2}:\d{2}:\d{2}[.,]\d{3}\s*-->/.test(t)
			);
		})
		.join(" ")
		.replace(/\s+/g, " ")
		.trim();
}

export function buildDraftSrtFromText(
	text = "",
	durationSec = 60,
	fallbackTitle = "",
) {
	const safeDur = Math.max(10, Number(durationSec) || 60);
	const rawLines = String(text || "")
		.split(/\r?\n/)
		.map((s) => s.trim())
		.filter(
			(s) => s && !/^https?:\/\//i.test(s) && !/^#/.test(s) && !/^•\s+/.test(s),
		);

	const stamped = [];
	for (const line of rawLines) {
		const m = line.match(
			/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s*[|\-–—:]?\s*(.+)$/,
		);
		if (m) {
			const secs = Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
			if (m[4].trim()) stamped.push({ time: secs, text: m[4].trim() });
		}
	}
	if (stamped.length >= 2) {
		stamped.sort((a, b) => a.time - b.time);
		return (
			stamped
				.map((c, idx) => {
					const start = c.time;
					const end =
						idx < stamped.length - 1
							? Math.max(start + 1.5, stamped[idx + 1].time)
							: Math.max(start + 3, safeDur);
					return `${idx + 1}\n${formatSecondsToSrt(start)} --> ${formatSecondsToSrt(end)}\n${c.text}`;
				})
				.join("\n\n") + "\n"
		);
	}

	const prose =
		rawLines.join(" ").trim() || String(fallbackTitle || "Video notes").trim();
	const sentences = prose
		.split(/(?<=[.!?])\s+/)
		.map((s) => s.trim())
		.filter(Boolean)
		.slice(0, 14);
	if (!sentences.length) return "";
	const sliceDur = Math.max(2, safeDur / sentences.length);
	return (
		sentences
			.map((s, idx) => {
				const start = idx * sliceDur;
				const end = Math.min(safeDur, start + sliceDur);
				return `${idx + 1}\n${formatSecondsToSrt(start)} --> ${formatSecondsToSrt(Math.max(start + 1, end))}\n${s}`;
			})
			.join("\n\n") + "\n"
	);
}

export function scoreVoiceAndAudioMetrics(samples16k, sampleRate = 16000) {
	if (!samples16k || !samples16k.length) {
		return {
			rmsDb: -96,
			peakDb: -96,
			voiceCoveragePct: 0,
			firstVoiceDelaySec: null,
			maxSilenceGapSec: 0,
			estimatedWpm: 0,
			clipping: false,
			analyzedSeconds: 0,
		};
	}

	const winSize = Math.max(160, Math.round(sampleRate * 0.05)); // 50ms windows
	const numWins = Math.floor(samples16k.length / winSize);
	let sumSqAll = 0;
	let peakAbs = 0;
	const winRms = new Float32Array(numWins);
	const winZcr = new Float32Array(numWins);

	for (let w = 0; w < numWins; w++) {
		const start = w * winSize;
		let sq = 0;
		let zc = 0;
		let prev = samples16k[start];
		for (let i = 0; i < winSize; i++) {
			const v = samples16k[start + i];
			const av = v < 0 ? -v : v;
			if (av > peakAbs) peakAbs = av;
			sq += v * v;
			if ((v >= 0 && prev < 0) || (v < 0 && prev >= 0)) zc++;
			prev = v;
		}
		sumSqAll += sq;
		winRms[w] = Math.sqrt(sq / winSize);
		winZcr[w] = zc / winSize;
	}

	const overallRms = Math.sqrt(sumSqAll / (numWins * winSize || 1));
	const rmsDb = overallRms > 1e-6 ? 20 * Math.log10(overallRms) : -96;
	const peakDb = peakAbs > 1e-6 ? 20 * Math.log10(peakAbs) : -96;

	// Estimate noise floor from lower 20th percentile of windows
	const sortedRms = Array.from(winRms).sort((a, b) => a - b);
	const noiseFloor = sortedRms[Math.floor(sortedRms.length * 0.2)] || 0.002;
	const speechThresh = Math.max(0.012, Math.min(0.08, noiseFloor * 2.4));

	let speechWins = 0;
	let firstVoiceWin = -1;
	let curSilenceWins = 0;
	let maxSilenceWins = 0;
	let syllableOnsets = 0;
	let prevWasSpeech = false;

	for (let w = 0; w < numWins; w++) {
		// Vocal speech sits roughly below extreme sibilant hiss ZCR and above threshold
		const isVoice = winRms[w] >= speechThresh && winZcr[w] <= 0.45;
		if (isVoice) {
			speechWins++;
			if (firstVoiceWin === -1) firstVoiceWin = w;
			if (!prevWasSpeech) syllableOnsets++;
			curSilenceWins = 0;
		} else {
			curSilenceWins++;
			if (curSilenceWins > maxSilenceWins) maxSilenceWins = curSilenceWins;
		}
		prevWasSpeech = isVoice;
	}

	const analyzedSeconds = (numWins * winSize) / sampleRate;
	const voiceCoveragePct = numWins
		? Math.round((speechWins / numWins) * 100)
		: 0;
	const firstVoiceDelaySec =
		firstVoiceWin >= 0
			? Number(((firstVoiceWin * winSize) / sampleRate).toFixed(2))
			: null;
	const maxSilenceGapSec = Number(
		((maxSilenceWins * winSize) / sampleRate).toFixed(2),
	);

	// Roughly ~1.8 voiced onset clusters correspond to 1 spoken word
	const estimatedWpm =
		speechWins > 4 && analyzedSeconds > 0
			? Math.min(
					260,
					Math.round(syllableOnsets / 1.45 / (analyzedSeconds / 60)),
				)
			: 0;

	return {
		rmsDb: Number(rmsDb.toFixed(1)),
		peakDb: Number(peakDb.toFixed(1)),
		voiceCoveragePct,
		firstVoiceDelaySec,
		maxSilenceGapSec,
		estimatedWpm,
		clipping: peakAbs >= 0.96,
		analyzedSeconds: Number(analyzedSeconds.toFixed(1)),
	};
}

export function buildAnalysisSuggestions({
	durationSec = 0,
	width = 1280,
	height = 720,
	contentKind = "video",
	voiceCoveragePct = 0,
	firstVoiceDelaySec = null,
	maxSilenceGapSec = 0,
	estimatedWpm = 0,
	rmsDb = -20,
	clipping = false,
	avgBrightness = 128,
	avgContrast = 40,
	hookMotion = 10,
} = {}) {
	const suggestions = [];
	const isVertical = height > width;
	const format = isVertical ? "short" : contentKind;

	if (durationSec > 59 && durationSec <= 105 && !isVertical) {
		suggestions.push(
			`Duration (${Math.round(durationSec)}s landscape) sits in the dead zone: trim to <=58s & crop 9:16 for Shorts feed OR expand past 5-8 min for long-form Browse watch time.`,
		);
	} else if (contentKind === "short" && durationSec > 60) {
		suggestions.push(
			`Selected YouTube Short, but video is ${Math.round(durationSec)}s (>60s). Trimming to <=58s ensures reliable Shorts detection across all surfaces.`,
		);
	}

	if (isVertical && contentKind !== "short") {
		suggestions.push(
			"Video is 9:16 vertical — switch Content Format to YouTube Short.",
		);
	} else if (!isVertical && contentKind === "short") {
		suggestions.push(
			"Video is 16:9 landscape while Format is YouTube Short — export 9:16 vertical for full-screen Shorts swipe retention.",
		);
	}

	if (firstVoiceDelaySec === null || voiceCoveragePct < 15) {
		suggestions.push(
			"Low speech detected (<15%). Spoken voiceover in the opening 2s lifts viewer retention cleanly — add voiceover or on-screen captions.",
		);
	} else {
		if (firstVoiceDelaySec > 1.8) {
			suggestions.push(
				`Voice starts at ${firstVoiceDelaySec}s — trim leading silence/intro so the spoken hook hits within 1.5s.`,
			);
		}
		if (maxSilenceGapSec > 2.2) {
			suggestions.push(
				`Detected ${maxSilenceGapSec}s silence gap — jump-cut dead air >1.5s to prevent Shorts/VOD drop-offs.`,
			);
		}
		if (estimatedWpm > 0 && estimatedWpm < 115) {
			suggestions.push(
				`Speaking pace ~${estimatedWpm} WPM feels relaxed for short clips — aim for 140–175 WPM or tighten pauses.`,
			);
		} else if (estimatedWpm > 185) {
			suggestions.push(
				`Fast speaking pace (~${estimatedWpm} WPM) — upload auto-captions (.srt) so viewers keep up effortlessly.`,
			);
		}
	}

	if (rmsDb < -24) {
		suggestions.push(
			`Audio loudness is quiet (${rmsDb} dBFS vs -14 LUFS YouTube target) — normalize vocal volume +6 dB before final export.`,
		);
	} else if (clipping) {
		suggestions.push(
			`Audio peaks hit ${rmsDb}/${0} dBFS clipping — apply a -1 dB limiter to remove distortion.`,
		);
	}

	if (avgBrightness < 65) {
		suggestions.push(
			"Visual frames are dark (low brightness) — brighten highlights or add glowing diagram contrast for mobile feeds.",
		);
	}
	if (avgContrast < 28) {
		suggestions.push(
			"Low frame visual contrast — use one of the generated high-contrast 1280x720 custom thumbnails rather than an auto video frame.",
		);
	}
	if (hookMotion < 5) {
		suggestions.push(
			"Static opening 2 seconds — add camera zoom, kinetic text, or animation in frames 0-2s to cut swipe-aways.",
		);
	}

	if (!suggestions.length) {
		suggestions.push(
			"Voice pacing, audio levels, and visual hook look strong — apply the auto-optimized metadata & 1280x720 thumbnail.",
		);
	}

	return { suggestions, recommendedFormat: format };
}

export function analyzeFrameComposition(imageData) {
	const { data: d, width: w, height: h } = imageData;
	const n = (d?.length || 0) / 4;
	if (!n || !w || !h) {
		return {
			brightness: 128,
			contrast: 40,
			sharpness: 8,
			luma: new Float32Array(0),
			safeTextZone: "left",
			safeVerticalZone: "top",
			focusPoint: { xNorm: 0.72, yNorm: 0.48 },
			dominantTone: "balanced",
			avgSaturation: 0.25,
		};
	}

	let sum = 0;
	let sumSq = 0;
	let edgeSum = 0;
	let satSum = 0;
	let rSum = 0;
	let gSum = 0;
	let bSum = 0;

	let leftEnergy = 0;
	let rightEnergy = 0;
	let topEnergy = 0;
	let botEnergy = 0;
	let weightedX = 0;
	let weightedY = 0;
	let totalWeight = 0;

	const luma = new Float32Array(n);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = y * w + x;
			const idx = i * 4;
			const r = d[idx];
			const g = d[idx + 1];
			const b = d[idx + 2];
			const lv = 0.299 * r + 0.587 * g + 0.114 * b;
			luma[i] = lv;
			sum += lv;
			sumSq += lv * lv;
			rSum += r;
			gSum += g;
			bSum += b;

			const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
			const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
			const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
			satSum += sat;

			const hEdge = x > 0 ? Math.abs(lv - luma[i - 1]) : 0;
			const vEdge = y > 0 ? Math.abs(lv - luma[i - w]) : 0;
			const edge = hEdge + vEdge;
			edgeSum += hEdge;

			// Saliency weight favors crisp subjects with color richness away from pitch black
			const weight = edge * 0.7 + sat * 45 + (lv > 75 && lv < 225 ? 8 : 0);
			if (x < w * 0.5) leftEnergy += weight;
			else rightEnergy += weight;
			if (y < h * 0.5) topEnergy += weight;
			else botEnergy += weight;

			weightedX += (x / w) * weight;
			weightedY += (y / h) * weight;
			totalWeight += weight;
		}
	}

	const mean = sum / n;
	const std = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
	const sharpness = edgeSum / n;
	const avgSaturation = Number((satSum / n).toFixed(2));
	const avgR = rSum / n;
	const avgG = gSum / n;
	const avgB = bSum / n;

	let dominantTone = "balanced";
	if (mean < 52) dominantTone = "dark";
	else if (mean > 180) dominantTone = "bright";
	else if (avgR > avgB + 22 && avgR > avgG + 8) dominantTone = "warm";
	else if (avgB > avgR + 20) dominantTone = "cool";
	else if (avgSaturation >= 0.42) dominantTone = "vivid";

	// Place headline scrim on the quieter half opposite the main visual subject
	const safeTextZone = rightEnergy >= leftEnergy ? "left" : "right";
	const safeVerticalZone = botEnergy >= topEnergy ? "top" : "bottom";
	const focusPoint =
		totalWeight > 0
			? {
					xNorm: Number(
						Math.min(0.88, Math.max(0.12, weightedX / totalWeight)).toFixed(2),
					),
					yNorm: Number(
						Math.min(0.82, Math.max(0.18, weightedY / totalWeight)).toFixed(2),
					),
				}
			: { xNorm: safeTextZone === "left" ? 0.74 : 0.26, yNorm: 0.48 };

	return {
		brightness: mean,
		contrast: std,
		sharpness,
		luma,
		safeTextZone,
		safeVerticalZone,
		focusPoint,
		dominantTone,
		avgSaturation,
	};
}

function computeFrameStats(imageData) {
	return analyzeFrameComposition(imageData);
}

export function selectTopBestShots(
	candidates = [],
	limit = 5,
	durationSec = 30,
) {
	const sorted = [...(candidates || [])]
		.filter((c) => c && Number.isFinite(Number(c.score)))
		.sort((a, b) => Number(b.score) - Number(a.score));
	const minGap = Math.min(
		3.5,
		Math.max(0.6, Number(durationSec || 0) / (limit * 3.2)),
	);
	const picked = [];
	for (const item of sorted) {
		if (picked.length >= limit) break;
		const tooClose = picked.some(
			(p) => Math.abs(Number(p.timeSec) - Number(item.timeSec)) < minGap,
		);
		if (!tooClose) picked.push(item);
	}
	for (const item of sorted) {
		if (picked.length >= limit) break;
		if (!picked.includes(item)) picked.push(item);
	}
	return picked.map((item, idx) => ({ ...item, rank: idx + 1 }));
}

export async function readVideoMetadataAndSample(
	fileOrBlob,
	{ maxSamples = 12, onProgress = () => {}, signal } = {},
) {
	throwIfAborted(signal);
	const url = URL.createObjectURL(fileOrBlob);
	let video = null;
	try {
		video = document.createElement("video");
		video.preload = "metadata";
		video.muted = true;
		video.playsInline = true;
		video.src = url;

		await new Promise((resolve, reject) => {
			const cleanup = () => {
				video.removeEventListener("loadedmetadata", onLoaded);
				video.removeEventListener("error", onMediaError);
				signal?.removeEventListener("abort", onAbort);
			};
			const onLoaded = () => {
				cleanup();
				resolve();
			};
			const onMediaError = () => {
				cleanup();
				reject(new Error("Could not decode local video metadata"));
			};
			const onAbort = () => {
				cleanup();
				reject(createAbortError());
			};
			if (signal?.aborted) {
				onAbort();
				return;
			}
			video.addEventListener("loadedmetadata", onLoaded);
			video.addEventListener("error", onMediaError);
			signal?.addEventListener("abort", onAbort, { once: true });
		});

		const durationSec = Number(video.duration || 0);
		const width = Number(video.videoWidth || 1280);
		const height = Number(video.videoHeight || 720);

		const canvas = document.createElement("canvas");
		canvas.width = 160;
		canvas.height = 90;
		const ctx = canvas.getContext("2d", { willReadFrequently: true });

		const sampleTimes = [];
		const safeDur = Math.max(0.5, durationSec);
		for (let i = 0; i < maxSamples; i++) {
			sampleTimes.push(
				Math.min(safeDur - 0.1, (safeDur * (i + 0.25)) / maxSamples),
			);
		}

		let bestScore = -1;
		let bestTime = 0.2;
		let bestStats = null;
		let prevLuma = null;
		let hookMotion = 0;
		let brightSum = 0;
		let contrastSum = 0;
		const isPortrait = height > width;
		const thumbW = isPortrait ? 405 : 720;
		const thumbH = isPortrait ? 720 : 405;
		const thumbCanvas = document.createElement("canvas");
		thumbCanvas.width = thumbW;
		thumbCanvas.height = thumbH;
		const thumbCtx = thumbCanvas.getContext("2d");
		const thumbScale = Math.max(thumbW / width, thumbH / height);
		const tdw = width * thumbScale;
		const tdh = height * thumbScale;
		const sampledFrames = [];

		const totalFrames = Math.max(0, maxSamples);
		emitProgress(onProgress, {
			stage: "frames",
			label: "Frames & sharpness",
			state: "active",
			done: 0,
			total: totalFrames,
			remaining: totalFrames,
			percent: 0,
			message: `Sampling ${totalFrames} video frames...`,
			detail: `0/${totalFrames} frames analyzed · ${totalFrames} remaining`,
		});

		const seekTo = (time) =>
			new Promise((resolve, reject) => {
				const cleanup = () => {
					video.removeEventListener("seeked", onSeeked);
					signal?.removeEventListener("abort", onAbort);
				};
				const onSeeked = () => {
					cleanup();
					resolve();
				};
				const onAbort = () => {
					cleanup();
					reject(createAbortError());
				};
				const safeTime = Math.max(
					0,
					Math.min(
						Number.isFinite(time) ? time : 0,
						Math.max(0, Number(video.duration || 0) - 0.05),
					),
				);
				if (
					Number.isFinite(time) &&
					video.readyState >= 1 &&
					Math.abs(video.currentTime - safeTime) < 0.001
				) {
					cleanup();
					resolve();
					return;
				}
				if (signal?.aborted) {
					onAbort();
					return;
				}
				video.addEventListener("seeked", onSeeked);
				signal?.addEventListener("abort", onAbort, { once: true });
				video.currentTime = safeTime;
			});

		for (let i = 0; i < sampleTimes.length; i++) {
			throwIfAborted(signal);
			const t = sampleTimes[i];
			await seekTo(t);
			ctx.drawImage(video, 0, 0, 160, 90);
			const stats = computeFrameStats(ctx.getImageData(0, 0, 160, 90));
			brightSum += stats.brightness;
			contrastSum += stats.contrast;
			if (i === 1 && prevLuma) {
				let diff = 0;
				for (let p = 0; p < stats.luma.length; p++)
					diff += Math.abs(stats.luma[p] - prevLuma[p]);
				hookMotion = diff / (stats.luma.length || 1);
			}
			prevLuma = stats.luma;
			const frameScore =
				stats.contrast +
				stats.sharpness * 1.4 +
				(stats.avgSaturation || 0) * 28 -
				Math.abs(stats.brightness - 135) * 0.2;

			let frameUrl = "";
			if (thumbCtx) {
				thumbCtx.fillStyle = "#090d16";
				thumbCtx.fillRect(0, 0, thumbW, thumbH);
				thumbCtx.drawImage(
					video,
					(thumbW - tdw) / 2,
					(thumbH - tdh) / 2,
					tdw,
					tdh,
				);
				frameUrl = thumbCanvas.toDataURL("image/jpeg", 0.82);
			}
			const composition = {
				safeTextZone: stats.safeTextZone,
				safeVerticalZone: stats.safeVerticalZone,
				focusPoint: stats.focusPoint,
				dominantTone: stats.dominantTone,
				avgSaturation: stats.avgSaturation,
			};
			sampledFrames.push({
				timeSec: Number(t.toFixed(1)),
				dataUrl: frameUrl,
				score: Math.round(frameScore),
				composition,
			});

			if (frameScore > bestScore) {
				bestScore = frameScore;
				bestTime = t;
				bestStats = stats;
			}

			const done = i + 1;
			const remaining = Math.max(0, sampleTimes.length - done);
			emitProgress(onProgress, {
				stage: "frames",
				label: "Frames & sharpness",
				state: "active",
				done,
				total: totalFrames,
				remaining,
				percent: Math.round((done / totalFrames) * 100),
				message: `Sampled frame ${done}/${totalFrames} (${t.toFixed(1)}s)...`,
				detail: `${done}/${totalFrames} frames analyzed · ${remaining} remaining`,
			});
			await yieldToMainThread();
		}

		// Capture full best frame cleanly once (preserve vertical 9:16 resolution for vertical videos)
		emitProgress(onProgress, {
			stage: "frames",
			label: "Frames & sharpness",
			state: "active",
			done: totalFrames,
			total: totalFrames,
			remaining: 0,
			percent: 100,
			message: "Capturing best frame & preview...",
			detail: `${totalFrames}/${totalFrames} frames analyzed · building preview`,
		});
		throwIfAborted(signal);
		await seekTo(bestTime);
		const targetW = isPortrait ? 1080 : 1280;
		const targetH = isPortrait ? 1920 : 720;
		const fullCanvas = document.createElement("canvas");
		fullCanvas.width = targetW;
		fullCanvas.height = targetH;
		const fCtx = fullCanvas.getContext("2d");
		const scale = Math.max(targetW / width, targetH / height);
		const dw = width * scale;
		const dh = height * scale;
		fCtx.fillStyle = "#090d16";
		fCtx.fillRect(0, 0, targetW, targetH);
		fCtx.drawImage(video, (targetW - dw) / 2, (targetH - dh) / 2, dw, dh);
		const bestFrameDataUrl = fullCanvas.toDataURL("image/jpeg", 0.9);
		const topShots = selectTopBestShots(sampledFrames, 5, durationSec);
		if (topShots[0]) topShots[0].dataUrl = bestFrameDataUrl;

		emitProgress(onProgress, {
			stage: "frames",
			label: "Frames & sharpness",
			state: "done",
			done: totalFrames,
			total: totalFrames,
			remaining: 0,
			percent: 100,
			message: "Frames & sharpness analysis complete",
			detail: `${totalFrames}/${totalFrames} frames analyzed`,
		});

		return {
			durationSec: Number(durationSec.toFixed(1)),
			width,
			height,
			avgBrightness: Math.round(brightSum / sampleTimes.length),
			avgContrast: Math.round(contrastSum / sampleTimes.length),
			hookMotion: Math.round(hookMotion),
			bestFrameTimeSec: Number(bestTime.toFixed(1)),
			bestFrameDataUrl,
			sampledFrames: topShots,
			frameComposition: bestStats
				? {
						safeTextZone: bestStats.safeTextZone,
						safeVerticalZone: bestStats.safeVerticalZone,
						focusPoint: bestStats.focusPoint,
						dominantTone: bestStats.dominantTone,
					}
				: null,
		};
	} finally {
		if (video) {
			try {
				video.pause();
			} catch {}
			try {
				video.removeAttribute("src");
			} catch {}
		}
		URL.revokeObjectURL(url);
	}
}

export async function scoreRemoteImageFrames(
	imageEntries = [],
	durationSec = 60,
) {
	if (typeof document === "undefined") {
		return {
			sampledFrames: [],
			bestFrameDataUrl: "",
			frameComposition: null,
			avgBrightness: 128,
			avgContrast: 40,
		};
	}
	const canvas = document.createElement("canvas");
	canvas.width = 160;
	canvas.height = 90;
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	const candidates = [];
	let brightSum = 0;
	let contrastSum = 0;

	for (const entry of imageEntries || []) {
		const urls = [entry?.url, ...(entry?.fallbackUrls || [])].filter(Boolean);
		if (!urls.length) continue;

		let loaded = null;
		for (const candidateUrl of urls) {
			const img = await new Promise((resolve) => {
				const el = new Image();
				el.crossOrigin = "anonymous";
				el.onload = () => resolve(el);
				el.onerror = () => resolve(null);
				el.src = candidateUrl;
			});
			// Reject missing maxresdefault grey 120x90 placeholder, accept 16:9 / 4:3 shots cleanly
			const isMissingMaxres =
				candidateUrl.includes("maxresdefault") &&
				img &&
				img.naturalWidth <= 120;
			if (img && img.naturalWidth > 0 && !isMissingMaxres) {
				loaded = img;
				break;
			}
		}
		if (!loaded) continue;

		try {
			ctx.clearRect(0, 0, 160, 90);
			ctx.drawImage(loaded, 0, 0, 160, 90);
			const stats = computeFrameStats(ctx.getImageData(0, 0, 160, 90));
			brightSum += stats.brightness;
			contrastSum += stats.contrast;
			const frameScore =
				stats.contrast +
				stats.sharpness * 1.4 +
				(stats.avgSaturation || 0) * 28 -
				Math.abs(stats.brightness - 135) * 0.2 +
				(entry.isPoster ? 0 : 25);

			// Preserve borderless 16:9 aspect (crop top/bottom letterbox bands if 4:3 YouTube shot)
			const outCanvas = document.createElement("canvas");
			const isLetterbox43 = loaded.naturalWidth / loaded.naturalHeight < 1.5;
			outCanvas.width = loaded.naturalWidth;
			outCanvas.height = isLetterbox43
				? Math.round((loaded.naturalWidth * 9) / 16)
				: loaded.naturalHeight;
			const oCtx = outCanvas.getContext("2d");
			const sy = isLetterbox43
				? Math.round((loaded.naturalHeight - outCanvas.height) / 2)
				: 0;
			oCtx.drawImage(
				loaded,
				0,
				sy,
				loaded.naturalWidth,
				outCanvas.height,
				0,
				0,
				outCanvas.width,
				outCanvas.height,
			);
			const dataUrl = outCanvas.toDataURL("image/jpeg", 0.9);
			candidates.push({
				timeSec: Number((entry.timeSec || 0).toFixed(1)),
				label: entry.label || "",
				dataUrl,
				score: Math.round(frameScore),
				composition: {
					safeTextZone: stats.safeTextZone,
					safeVerticalZone: stats.safeVerticalZone,
					focusPoint: stats.focusPoint,
					dominantTone: stats.dominantTone,
					avgSaturation: stats.avgSaturation,
				},
			});
		} catch {}
	}

	const topShots = selectTopBestShots(candidates, 5, durationSec);
	return {
		sampledFrames: topShots,
		bestFrameDataUrl: topShots[0]?.dataUrl || "",
		frameComposition: topShots[0]?.composition || null,
		avgBrightness: candidates.length
			? Math.round(brightSum / candidates.length)
			: 128,
		avgContrast: candidates.length
			? Math.round(contrastSum / candidates.length)
			: 40,
	};
}

export async function extractMono16kAudio(
	fileOrBlob,
	maxSeconds = MAX_SPEECH_AUDIO_SECONDS,
	{ signal, onProgress = () => {} } = {},
) {
	throwIfAborted(signal);
	const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
	if (!AudioCtx || !globalThis.OfflineAudioContext) {
		emitProgress(onProgress, {
			stage: "audio",
			label: "Audio extraction",
			state: "skipped",
			done: 0,
			total: 0,
			remaining: 0,
			percent: 100,
			message: "Audio API unavailable — voice analysis skipped",
			detail: "Skipped",
		});
		return null;
	}
	emitProgress(onProgress, {
		stage: "audio",
		label: "Audio extraction",
		state: "active",
		done: 0,
		total: 3,
		remaining: 3,
		percent: 5,
		message: "Decoding audio track...",
		detail: "0/3 audio steps · 3 remaining",
	});
	const arrBuf = await fileOrBlob.arrayBuffer();
	throwIfAborted(signal);
	const tempCtx = new AudioCtx();
	let decoded;
	try {
		decoded = await tempCtx.decodeAudioData(arrBuf);
	} catch {
		emitProgress(onProgress, {
			stage: "audio",
			label: "Audio extraction",
			state: "skipped",
			done: 0,
			total: 0,
			remaining: 0,
			percent: 100,
			message: "No decodable audio track found",
			detail: "Skipped",
		});
		return null;
	} finally {
		await tempCtx.close().catch(() => {});
	}
	throwIfAborted(signal);
	emitProgress(onProgress, {
		stage: "audio",
		label: "Audio extraction",
		state: "active",
		done: 1,
		total: 3,
		remaining: 2,
		percent: 40,
		message: "Resampling audio to 16 kHz mono...",
		detail: "1/3 audio steps · 2 remaining",
	});
	const targetLen = Math.min(
		decoded.length,
		Math.round(maxSeconds * decoded.sampleRate),
	);
	const outSamples = Math.max(
		1,
		Math.round((targetLen / decoded.sampleRate) * 16000),
	);
	const offline = new globalThis.OfflineAudioContext(1, outSamples, 16000);
	const src = offline.createBufferSource();
	src.buffer = decoded;
	src.connect(offline.destination);
	src.start(0);
	const rendered = await offline.startRendering();
	throwIfAborted(signal);
	emitProgress(onProgress, {
		stage: "audio",
		label: "Audio extraction",
		state: "done",
		done: 3,
		total: 3,
		remaining: 0,
		percent: 100,
		message: "Audio extraction complete",
		detail: `3/3 audio steps · ${(outSamples / 16000).toFixed(1)} s audio`,
	});
	return new Float32Array(rendered.getChannelData(0));
}

export async function analyzeVideoLocally(
	fileOrBlob,
	{ contentKind = "video", onProgress = () => {}, signal } = {},
) {
	const t0 = performance.now();
	throwIfAborted(signal);
	const vision = await readVideoMetadataAndSample(fileOrBlob, {
		onProgress,
		signal,
	});
	throwIfAborted(signal);
	emitProgress(onProgress, {
		stage: "audio",
		label: "Audio extraction",
		state: "active",
		done: 0,
		total: 0,
		remaining: 0,
		percent: 0,
		message: "Extracting 16 kHz mono audio...",
		detail: "Waiting on audio extraction",
	});
	const pcm16k = await extractMono16kAudio(fileOrBlob, MAX_SPEECH_AUDIO_SECONDS, {
		signal,
		onProgress,
	});
	throwIfAborted(signal);
	emitProgress(onProgress, {
		stage: "voice",
		label: "Voice & audio analysis",
		state: "active",
		done: 0,
		total: 1,
		remaining: 1,
		percent: 0,
		message: "Analyzing voice activity, loudness & pacing...",
		detail: "Measuring speech coverage, WPM and loudness...",
	});
	await yieldToMainThread();
	const voice = scoreVoiceAndAudioMetrics(pcm16k, 16000);
	throwIfAborted(signal);
	emitProgress(onProgress, {
		stage: "voice",
		label: "Voice & audio analysis",
		state: "done",
		done: 1,
		total: 1,
		remaining: 0,
		percent: 100,
		message: "Voice & audio analysis complete",
		detail: `Voice ${voice.voiceCoveragePct ?? 0}% · ${voice.estimatedWpm ?? 0} WPM`,
	});
	const rec = buildAnalysisSuggestions({
		...vision,
		...voice,
		contentKind,
	});
	const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(2));
	return {
		...vision,
		...voice,
		...rec,
		pcm16k,
		elapsedSec,
	};
}

let speechWorkerSeq = 0;
let speechWorker = null;
let speechWorkerBusy = false;

function getOrCreateSpeechWorker() {
	if (!speechWorker) {
		speechWorker = new Worker("./ai-worker.js", { type: "module" });
	}
	return speechWorker;
}

function resetSpeechWorker() {
	if (speechWorker) {
		try {
			speechWorker.terminate();
		} catch {}
	}
	speechWorker = null;
	speechWorkerBusy = false;
}

export async function runOnDeviceSpeechAI(
	pcm16k,
	{
		durationSec = 30,
		modelId = "base-en",
		device = "auto",
		onProgress = () => {},
		signal,
	} = {},
) {
	if (!pcm16k || !pcm16k.length) {
		throw new Error("No audio track found in attached video");
	}
	throwIfAborted(signal);
	const model = getSpeechModelConfig(modelId);

	emitProgress(onProgress, {
		stage: "transcribe",
		label: "Speech transcription",
		state: "active",
		done: 0,
		total: 0,
		remaining: 0,
		percent: 0,
		message: "Preparing audio for local speech recognition...",
		detail: "Cleaning audio & trimming silence...",
	});

	// Cap audio sent to Whisper at 20 min (~76.8 MB Float32Array max).
	const maxSamples = 16000 * MAX_SPEECH_AUDIO_SECONDS;
	const capped =
		pcm16k.length > maxSamples ? pcm16k.slice(0, maxSamples) : pcm16k;
	const prep = preparePcmForSpeechRecognition(capped, 16000);
	throwIfAborted(signal);
	if (prep.silent) {
		throw new Error(
			"No speech detected in the audio — local transcript skipped",
		);
	}
	emitProgress(onProgress, {
		stage: "transcribe",
		label: "Speech transcription",
		state: "done",
		done: 1,
		total: 1,
		remaining: 0,
		percent: 100,
		message: "Audio prepared for Whisper",
		detail: `Trimmed ${prep.trimmedSec}s · ${prep.speechDurationSec}s speech`,
	});

	let useWebGpu = false;
	if (device === "webgpu") {
		useWebGpu = true;
	} else if (device === "wasm") {
		useWebGpu = false;
	} else {
		emitProgress(onProgress, {
			stage: "gpu",
			label: "Hardware check",
			state: "active",
			done: 0,
			total: 1,
			remaining: 1,
			percent: 0,
			message: "Checking local GPU acceleration...",
			detail: "Probing WebGPU adapter...",
		});
		const probe = await probeWebGpuAdapter();
		throwIfAborted(signal);
		useWebGpu = Boolean(probe.webgpu);
		emitProgress(onProgress, {
			stage: "gpu",
			label: "Hardware check",
			state: "done",
			done: 1,
			total: 1,
			remaining: 0,
			percent: 100,
			message: useWebGpu
				? "WebGPU acceleration available"
				: "Using WASM CPU (WebGPU unavailable)",
			detail: probe.reason || (useWebGpu ? "webgpu" : "wasm"),
		});
	}
	const initialDevice = useWebGpu ? "webgpu" : "wasm";
	const initialDtype = initialDevice === "webgpu" ? "fp16" : "q8";
	const trimmed = prep.samples;

	if (speechWorkerBusy) {
		throw new Error("Local speech recognition is already running");
	}

	return new Promise((resolve, reject) => {
		const worker = getOrCreateSpeechWorker();
		const reqId = `speech-${Date.now()}-${speechWorkerSeq++}`;
		const t0 = performance.now();
		let settled = false;
		let loadReported = false;
		let chunkTotal = 0;
		let chunkDone = 0;

		const cleanup = () => {
			worker.removeEventListener("message", onMessage);
			worker.removeEventListener("error", onWorkerError);
			signal?.removeEventListener("abort", onAbort);
		};
		const finish = (fn, value) => {
			if (settled) return;
			settled = true;
			cleanup();
			speechWorkerBusy = false;
			fn(value);
		};
		const fail = (err) => {
			if (settled) return;
			resetSpeechWorker();
			finish(reject, err instanceof Error ? err : new Error(String(err)));
		};
		const onAbort = () => {
			fail(createAbortError());
		};
		const onMessage = (e) => {
			if (settled) return;
			const msg = e.data || {};
			if (msg.type === "progress") {
				const pct = Math.max(
					0,
					Math.min(100, Math.round(Number(msg.progress) || 0)),
				);
				const downloadMb =
					initialDtype === "fp16"
						? model.fp16DownloadMb
						: model.q8DownloadMb;
				const loadedMb = Number(msg.loadedMb || 0);
				const totalMb = Number(msg.totalMb) || downloadMb;
				const remainingMb = Math.max(0, totalMb - loadedMb);
				emitProgress(onProgress, {
					stage: "load",
					label: `Loading ${model.shortLabel} model`,
					state: "active",
					done: loadedMb,
					total: totalMb,
					remaining: Math.max(0, remainingMb),
					percent: pct,
					message: `Loading ${model.shortLabel} model (${loadedMb > 0 ? `${loadedMb.toFixed(1)} MB loaded` : `${pct}%`} · ~${downloadMb} MB first run, cached after)...`,
					detail:
						loadedMb > 0
							? `${loadedMb.toFixed(1)}/${totalMb.toFixed(0)} MB loaded · ${remainingMb.toFixed(1)} MB remaining`
							: `${pct}% downloaded · ${totalMb.toFixed(0)} MB total`,
				});
				return;
			}
			if (msg.type === "status") {
				const phase = String(msg.phase || "");
				if (phase === "load" || phase === "fallback") {
					emitProgress(onProgress, {
						stage: "load",
						label: `Loading ${model.shortLabel} model`,
						state: "active",
						done: 0,
						total: Number(msg.totalMb) || (initialDtype === "fp16" ? model.fp16DownloadMb : model.q8DownloadMb),
						remaining: Number(msg.totalMb) || (initialDtype === "fp16" ? model.fp16DownloadMb : model.q8DownloadMb),
						percent: 0,
						message: msg.message || "Loading local model...",
						detail: "Model loading — percent pending",
					});
					return;
				}
				if (phase === "infer") {
					if (!loadReported) {
						loadReported = true;
						emitProgress(onProgress, {
							stage: "load",
							label: `Loading ${model.shortLabel} model`,
							state: "done",
							done: 1,
							total: 1,
							remaining: 0,
							percent: 100,
							message: `Model loaded in ${((Number(msg.loadMs) || 0) / 1000).toFixed(1)}s`,
							detail: "Whisper pipeline ready",
						});
					}
					if (msg.chunkCount) chunkTotal = msg.chunkCount;
					if (msg.chunkIndex) {
						if (msg.chunkDone) {
							chunkDone = Math.max(chunkDone, msg.chunkIndex);
						} else if (msg.chunkIndex > 1) {
							chunkDone = msg.chunkIndex - 1;
						}
					}
					const total = chunkTotal || 0;
					const done = chunkDone;
					const remaining = Math.max(0, total - done);
					emitProgress(onProgress, {
						stage: "transcribe",
						label: "Speech transcription",
						state: "active",
						done,
						total,
						remaining,
						percent: total ? Math.round((done / total) * 100) : 0,
						message:
							msg.message ||
							`Transcribing chunks ${Math.min(done + 1, total || 1)}/${total || 1}...`,
						detail: total
							? `${done}/${total} chunks done · ${remaining} remaining`
							: "Preparing transcription...",
					});
					return;
				}
				if (phase === "finalize") {
					emitProgress(onProgress, {
						stage: "transcribe",
						label: "Speech transcription",
						state: "done",
						done: chunkTotal,
						total: chunkTotal,
						remaining: 0,
						percent: 100,
						message: "Speech transcription complete",
						detail: `${chunkTotal}/${chunkTotal} chunks transcribed`,
					});
					emitProgress(onProgress, {
						stage: "finalize",
						label: "Transcript cleanup & .srt",
						state: "active",
						done: 0,
						total: 1,
						remaining: 1,
						percent: 0,
						message: msg.message || "Finalizing transcript...",
						detail: "Merging caption timestamps...",
					});
					return;
				}
				emitProgress(onProgress, {
					stage: "load",
					label: `Loading ${model.shortLabel} model`,
					state: "active",
					done: 0,
					total: 0,
					remaining: 0,
					percent: 0,
					message: msg.message || "Preparing local speech recognition...",
					detail: msg.message || "Preparing...",
				});
				return;
			}
			if (msg.type === "result") {
				const elapsedSec = Number(
					((performance.now() - t0) / 1000).toFixed(2),
				);
				const loadSec = Number(
					((Number(msg.loadMs) || 0) / 1000).toFixed(2),
				);
				const inferSec = Number(
					((Number(msg.inferMs) || 0) / 1000).toFixed(2),
				);
				const resolvedDevice = String(msg.device || initialDevice);
				const resolvedDtype = String(msg.dtype || initialDtype);
				const text = cleanTranscriptText(msg.text || "");
				if (!text) {
					fail(new Error("Whisper returned an empty transcript"));
					return;
				}
				const adjustedChunks = offsetSpeechChunks(
					msg.chunks || [],
					prep.startSec,
				);
				const words = transcriptWords(text).length;
				const speechDur = Math.max(1, prep.speechDurationSec);
				const origDur = Math.max(1, prep.originalDurationSec || speechDur);
				const realWpm = words > 0 ? Math.round((words / origDur) * 60) : 0;
				const videoDur = Math.max(1, Number(durationSec) || speechDur);
				const fallbackEndSec = Math.min(videoDur, prep.endSec || speechDur);
				const srt = chunksToSrt(adjustedChunks, text, fallbackEndSec);
				const engineTag =
					resolvedDevice === "webgpu" ? "WebGPU fp16" : "WASM q8";
				const result = {
					text,
					chunks: adjustedChunks,
					srt,
					realWpm,
					wordCount: words,
					chunkCount: Number(msg.chunkCount) || 0,
					elapsedSec,
					loadSec,
					inferSec,
					engine: `${model.label} (${engineTag})`,
					engineTag,
					engineShort: `${model.engineTag} · ${resolvedDevice === "webgpu" ? "WebGPU" : "WASM"}`,
					modelId: model.modelId,
					modelKey: model.id,
					modelLabel: model.label,
					device: resolvedDevice,
					dtype: resolvedDtype,
					trimmedSec: prep.trimmedSec,
					speechDurationSec: prep.speechDurationSec,
					audioStartSec: prep.startSec,
					audioSeconds: Number(
						(prep.originalDurationSec || speechDur).toFixed(1),
					),
					fallbackFromWebGpu:
						initialDevice === "webgpu" && resolvedDevice === "wasm",
				};
				emitProgress(onProgress, {
					stage: "finalize",
					label: "Transcript cleanup & .srt",
					state: "done",
					done: 1,
					total: 1,
					remaining: 0,
					percent: 100,
					message: "Transcript cleanup & .srt complete",
					detail: "SRT captions ready",
				});
				finish(resolve, result);
				return;
			}
			if (msg.type === "error") {
				fail(new Error(msg.message || "On-device Whisper failed to run"));
				return;
			}
		};
		const onWorkerError = (err) => {
			fail(new Error(err?.message || "AI Worker execution failed"));
		};

		if (signal?.aborted) {
			onAbort();
			return;
		}
		signal?.addEventListener("abort", onAbort, { once: true });
		worker.addEventListener("message", onMessage);
		worker.addEventListener("error", onWorkerError);
		worker.postMessage(
			{
				id: reqId,
				pcm16k: trimmed,
				modelId: model.modelId,
				modelLabel: model.shortLabel,
				dtype: initialDtype,
				device: initialDevice,
				language: model.language || null,
				task: model.task || null,
			},
			[trimmed.buffer],
		);
		speechWorkerBusy = true;
	});
}
