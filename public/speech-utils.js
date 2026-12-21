// Pure helpers shared by the Whisper worker, analyzer and metadata generator.

const WORD_RE = /[a-z0-9']+/g;
const BRACKET_NOISE_RE = /\[[^\]]{1,40}\]/g;
const PAREN_NOISE_RE =
	/\((?:music|applause|laughter|inaudible|silence|background noise|cheering)\)/gi;
const MUSIC_NOTE_RE = /♪[^♪]*♪/g;

export function transcriptWords(text = "") {
	return (
		String(text || "")
			.toLowerCase()
			.match(WORD_RE) || []
	);
}

export function cleanTranscriptText(raw = "") {
	let text = String(raw || "")
		.replace(/\r/g, " ")
		.replace(BRACKET_NOISE_RE, " ")
		.replace(PAREN_NOISE_RE, " ")
		.replace(MUSIC_NOTE_RE, " ")
		.replace(/\s+/g, " ")
		.trim();
	if (!text) return "";

	// Collapse immediate same-word loops ("you you you you" -> "you").
	text = text.replace(/\b([A-Za-z0-9']+)(?:\s+\1\b)+/gi, "$1");

	// Collapse immediate repeated multi-word phrases.
	const phraseRe = /\b((?:[A-Za-z0-9']+\s+){1,5}[A-Za-z0-9']+)(?:\s+\1\b)+/gi;
	for (let i = 0; i < 3; i++) {
		const next = text.replace(phraseRe, "$1");
		if (next === text) break;
		text = next;
	}

	// Remove repeated sentences (a classic Whisper hallucination loop).
	const sentences = text
		.split(/(?<=[.!?])\s+/)
		.map((s) => s.trim())
		.filter(Boolean);
	if (sentences.length > 1) {
		const seen = new Set();
		const out = [];
		let lastNorm = "";
		for (const sentence of sentences) {
			const norm = sentence
				.toLowerCase()
				.replace(/[^a-z0-9\s]/g, " ")
				.replace(/\s+/g, " ")
				.trim();
			if (!norm || norm === lastNorm) continue;
			if (seen.has(norm) && norm.length > 8) continue;
			seen.add(norm);
			lastNorm = norm;
			out.push(sentence);
		}
		text = out.join(" ");
	}

	return text
		.replace(/\s+([,.!?;:])/g, "$1")
		.replace(/\s+/g, " ")
		.trim();
}

export function transcriptQuality(text = "") {
	const tokens = transcriptWords(text);
	const n = tokens.length;
	if (n < 4) {
		return {
			degenerate: false,
			uniqueRatio: 1,
			maxWordRun: n,
			maxTrigramCount: 1,
			tokenCount: n,
		};
	}
	const uniqueRatio = new Set(tokens).size / n;
	let maxWordRun = 1;
	let run = 1;
	for (let i = 1; i < n; i++) {
		if (tokens[i] === tokens[i - 1]) {
			run++;
			if (run > maxWordRun) maxWordRun = run;
		} else {
			run = 1;
		}
	}
	const trigrams = new Map();
	let maxTrigramCount = 1;
	for (let i = 0; i + 2 < n; i++) {
		const key = `${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]}`;
		const count = (trigrams.get(key) || 0) + 1;
		trigrams.set(key, count);
		if (count > maxTrigramCount) maxTrigramCount = count;
	}
	const trigramRatio = n > 3 ? maxTrigramCount / (n - 2) : 1;
	const degenerate =
		uniqueRatio < 0.38 || maxWordRun >= 4 || (n >= 12 && trigramRatio > 0.28);
	return {
		degenerate,
		uniqueRatio,
		maxWordRun,
		maxTrigramCount,
		tokenCount: n,
	};
}

export function buildSpeechChunks(
	samples,
	sampleRate = 16000,
	{
		frameSec = 0.02,
		maxChunkSec = 28,
		minSpeechSec = 0.35,
		mergeGapSec = 0.55,
		padSec = 0.15,
	} = {},
) {
	const n = samples?.length || 0;
	if (!n) return [];
	const frameLen = Math.max(1, Math.round(sampleRate * frameSec));
	const frameCount = Math.ceil(n / frameLen);
	const rms = new Float32Array(frameCount);
	for (let f = 0; f < frameCount; f++) {
		const start = f * frameLen;
		const end = Math.min(n, start + frameLen);
		let sumSq = 0;
		for (let i = start; i < end; i++) {
			const v = Number(samples[i]) || 0;
			sumSq += v * v;
		}
		rms[f] = Math.sqrt(sumSq / Math.max(1, end - start));
	}
	const sorted = Array.from(rms).sort((a, b) => a - b);
	const pct = (p) =>
		sorted[
			Math.min(
				sorted.length - 1,
				Math.max(0, Math.floor((sorted.length - 1) * p)),
			)
		] || 0;
	const noiseFloor = pct(0.15);
	const speechRef = pct(0.6);
	const peak = sorted[sorted.length - 1] || 0;
	if (peak < 0.01) return [];
	// Anchor the speech threshold to a robust speech level rather than the
	// loudest frame, so a loud intro/SFX cannot mask quieter speech later.
	const threshold = Math.max(
		0.003,
		Math.min(speechRef * 0.4, Math.max(noiseFloor * 1.8, speechRef * 0.06)),
	);
	const gapFrames = Math.max(1, Math.round(mergeGapSec / frameSec));
	const padFrames = Math.max(0, Math.round(padSec / frameSec));

	const regions = [];
	let regionStart = -1;
	let lastSpeech = -1;
	for (let f = 0; f < frameCount; f++) {
		if (rms[f] >= threshold) {
			if (regionStart === -1) {
				regionStart = f;
			} else if (f - lastSpeech - 1 > gapFrames) {
				regions.push([regionStart, lastSpeech]);
				regionStart = f;
			}
			lastSpeech = f;
		}
	}
	if (regionStart !== -1) regions.push([regionStart, lastSpeech]);

	// Pad speech regions and merge any that overlap after padding.
	const padded = [];
	for (const [s, e] of regions) {
		const startSample = Math.max(0, (s - padFrames) * frameLen);
		const endSample = Math.min(n, (e + 1 + padFrames) * frameLen);
		const prev = padded[padded.length - 1];
		if (prev && startSample <= prev.endSample + frameLen) {
			prev.endSample = Math.max(prev.endSample, endSample);
		} else {
			padded.push({ startSample, endSample });
		}
	}

	const minSamples = Math.max(1, Math.round(minSpeechSec * sampleRate));
	const maxSamples = Math.max(
		sampleRate * 5,
		Math.round(maxChunkSec * sampleRate),
	);
	const minSplitSamples = Math.round(maxChunkSec * sampleRate * 0.45);
	const splitLongRegion = (startSample, endSample) => {
		const pieces = [];
		let cursor = startSample;
		while (endSample - cursor > maxSamples) {
			const fromFrame = Math.floor((cursor + minSplitSamples) / frameLen);
			const toFrame = Math.min(
				frameCount - 1,
				Math.floor((cursor + maxSamples) / frameLen),
			);
			let bestFrame = toFrame;
			let bestRms = Infinity;
			for (let f = fromFrame; f <= toFrame; f++) {
				if (rms[f] < bestRms) {
					bestRms = rms[f];
					bestFrame = f;
				}
			}
			let cut = (bestFrame + 1) * frameLen;
			if (cut <= cursor + minSamples) cut = cursor + maxSamples;
			cut = Math.min(cut, cursor + maxSamples, endSample);
			pieces.push({ startSample: cursor, endSample: cut });
			cursor = cut;
		}
		pieces.push({ startSample: cursor, endSample });
		return pieces;
	};

	const units = [];
	for (const region of padded) {
		const durationSamples = region.endSample - region.startSample;
		if (durationSamples <= maxSamples) {
			if (durationSamples >= minSamples) {
				units.push({
					startSample: region.startSample,
					endSample: region.endSample,
				});
			}
			continue;
		}
		const pieces = splitLongRegion(region.startSample, region.endSample);
		pieces.forEach((piece, idx) => {
			// Keep the tail of a long continuous speech region even when it is
			// shorter than minSpeechSec; it belongs to real speech, not noise.
			if (
				idx === pieces.length - 1 ||
				piece.endSample - piece.startSample >= minSamples
			) {
				units.push(piece);
			}
		});
	}

	// Whisper processes every call in a padded ~30 s window, so one call per
	// tiny speech blip wastes compute. Pack nearby speech units into chunks up
	// to maxChunkSec (keeping the quiet gaps inside the chunk preserves context
	// and timestamps while cutting the number of Whisper passes sharply).
	const packed = [];
	for (const unit of units) {
		const current = packed[packed.length - 1];
		if (current && unit.endSample - current.startSample <= maxSamples) {
			current.endSample = Math.max(current.endSample, unit.endSample);
			continue;
		}
		packed.push({ ...unit });
	}
	return packed.map((chunk) => ({
		startSample: chunk.startSample,
		endSample: chunk.endSample,
		startSec: Number((chunk.startSample / sampleRate).toFixed(3)),
		endSec: Number((chunk.endSample / sampleRate).toFixed(3)),
		durationSec: Number(
			((chunk.endSample - chunk.startSample) / sampleRate).toFixed(3),
		),
	}));
}

export function buildFixedChunks(
	samples,
	sampleRate = 16000,
	maxChunkSec = 28,
) {
	const n = samples?.length || 0;
	if (!n) return [];
	const maxSamples = Math.max(
		sampleRate * 5,
		Math.round(maxChunkSec * sampleRate),
	);
	const chunks = [];
	for (let start = 0; start < n; start += maxSamples) {
		const end = Math.min(n, start + maxSamples);
		chunks.push({
			startSample: start,
			endSample: end,
			startSec: Number((start / sampleRate).toFixed(3)),
			endSec: Number((end / sampleRate).toFixed(3)),
			durationSec: Number(((end - start) / sampleRate).toFixed(3)),
		});
	}
	return chunks;
}

export function splitTextForCues(text = "", maxWords = 14) {
	const clean = cleanTranscriptText(text);
	if (!clean) return [];
	const sentences = clean
		.split(/(?<=[.!?])\s+/)
		.map((s) => s.trim())
		.filter(Boolean);
	const parts = [];
	for (const sentence of sentences) {
		const words = sentence.split(/\s+/).filter(Boolean);
		if (words.length <= maxWords) {
			parts.push(sentence);
			continue;
		}
		for (let i = 0; i < words.length; i += maxWords) {
			parts.push(words.slice(i, i + maxWords).join(" "));
		}
	}
	return parts;
}

export function buildCuesFromChunkText(
	rawChunks,
	cleanedText,
	startSec,
	endSec,
) {
	const start = Math.max(0, Number(startSec) || 0);
	const end = Math.max(start + 0.2, Number(endSec) || start + 2);
	const duration = end - start;
	const raw = (Array.isArray(rawChunks) ? rawChunks : [])
		.map((c) => {
			const text = cleanTranscriptText(c?.text || "");
			if (!text) return null;
			let s = Number(c?.timestamp?.[0]);
			let e = Number(c?.timestamp?.[1]);
			if (!Number.isFinite(s)) s = 0;
			if (!Number.isFinite(e)) e = null;
			return { text, s: Math.max(0, s), e };
		})
		.filter(Boolean);

	const rawJoined = cleanTranscriptText(raw.map((c) => c.text).join(" "));
	const canUseRaw =
		raw.length > 0 &&
		(!cleanedText ||
			rawJoined.toLowerCase() === cleanedText.toLowerCase() ||
			rawJoined.length >= cleanedText.length * 0.85);
	if (canUseRaw) {
		return raw
			.map((c, i) => {
				const s = Math.min(duration, Math.max(0, c.s));
				const nextS = raw[i + 1]
					? Math.min(duration, Math.max(s, raw[i + 1].s))
					: duration;
				let e =
					c.e != null
						? Math.min(duration, Math.max(s + 0.2, c.e))
						: Math.max(s + 0.2, nextS);
				if (e <= s) e = Math.min(duration, s + 2);
				return {
					timestamp: [
						Number((start + s).toFixed(2)),
						Number((start + e).toFixed(2)),
					],
					text: c.text,
				};
			})
			.filter((c) => c.timestamp[1] > c.timestamp[0]);
	}

	const parts = splitTextForCues(cleanedText);
	if (!parts.length) return [];
	const totalChars = parts.reduce((sum, p) => sum + p.length, 0) || 1;
	let cursor = start;
	return parts.map((part) => {
		const span = Math.max(0.6, duration * (part.length / totalChars));
		const s = cursor;
		const e = Math.min(end, cursor + span);
		cursor = e;
		return {
			timestamp: [Number(s.toFixed(2)), Number(e.toFixed(2))],
			text: part,
		};
	});
}

export function mergeAdjacentCues(cues = []) {
	const sorted = (Array.isArray(cues) ? cues : [])
		.filter((c) => c && String(c.text || "").trim())
		.map((c) => ({
			text: cleanTranscriptText(c.text),
			start: Math.max(0, Number(c.timestamp?.[0]) || 0),
			end: Math.max(0.2, Number(c.timestamp?.[1]) || 0),
		}))
		.filter((c) => c.text)
		.sort((a, b) => a.start - b.start);

	const normOf = (text) =>
		text
			.toLowerCase()
			.replace(/[^a-z0-9\s]/g, " ")
			.replace(/\s+/g, " ")
			.trim();

	const out = [];
	for (const cue of sorted) {
		let start = cue.start;
		let end = Math.max(cue.start + 0.2, cue.end);
		const norm = normOf(cue.text);
		if (!norm) continue;
		if (out.length) {
			const prev = out[out.length - 1];
			const prevNorm = normOf(prev.text);
			if (prevNorm === norm) continue;
			if (start < prev.timestamp[1]) {
				if (prevNorm.endsWith(norm) || norm.endsWith(prevNorm)) {
					prev.timestamp[1] = Number(
						Math.max(prev.timestamp[1], end).toFixed(2),
					);
					continue;
				}
				start = prev.timestamp[1];
				if (end <= start + 0.1) continue;
			}
		}
		out.push({
			timestamp: [Number(start.toFixed(2)), Number(end.toFixed(2))],
			text: cue.text,
		});
	}
	return out;
}
