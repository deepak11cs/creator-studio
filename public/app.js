import {
	store,
	sanitizeAccountsForExport,
	postsToCsv,
	findOverdueScheduledPosts,
} from "./db.js";
import {
	buildOAuthPopupUrl,
	completeBrowserOAuth,
	isTokenExpired,
} from "./oauth.js";
import {
	publishTarget,
	updateLiveYouTubeVideo,
	extractPlaylistId,
} from "./publishers.js";
import { renderNonInvasiveAd } from "./ads.js";
import {
	aggregateAudienceMetrics,
	buildSevenDayCadence,
	buildTopContentSeries,
	createYouTubePlaylist,
	fetchAllChannelPlaylists,
	fetchPlaylistsWithMembership,
	fetchYouTubeVideoCaptionSrt,
	fetchYouTubeVideoDetails,
	filterPostsByAccount,
	formatCompactNumber,
	getYouTubeKeyframeCandidates,
	loadNextYouTubeVideosPage,
	paginateList,
	refreshAllAccountMetrics,
	refreshPublishedPostMetrics,
} from "./metrics.js";
import {
	renderCadenceBarChart,
	renderDonutStatusChart,
	renderHorizontalBarList,
} from "./charts.js";
import {
	YOUTUBE_CATEGORIES,
	buildPreUploadActionPlan,
	evaluateReachScore,
	generateAutoMetadata,
	generateCustomThumbnailDataUrl,
	generateOptimalMetadata,
	generateThumbnailVariations,
	getNichePreset,
	getThumbnailDimensions,
	recommendThumbnailConfig,
	resizeImageFileToCanvasDataUrl,
	suggestSelectableTags,
} from "./reach.js";
import {
	SPEECH_MODELS,
	analyzePublishedVideoAudit,
	analyzeVideoLocally,
	buildDraftSrtFromText,
	estimateAnalysisDuration,
	getSpeechModelConfig,
	parseIsoDurationToSeconds,
	probeWebGpuAdapter,
	runOnDeviceSpeechAI,
	scoreRemoteImageFrames,
	srtToPlainText,
} from "./analyzer.js";

const APP_VERSION = "0.31.0";
const PAGE_SIZE = 10;

let currentComposeTracker = null;
let currentOptTracker = null;
let currentComposeAbort = null;
let currentOptAbort = null;

const state = {
	accounts: [],
	posts: [],
	templates: [],
	playlists: [],
	settings: null,
	currentTab: "queue",
	activeAccountId: "all",
	postStatusFilter: "",
	queuePage: 1,
	metricsPage: 1,
	accountSearch: "",
	targetSearch: "",
	selectedAccountIds: new Set(),
	deferredInstallPrompt: null,
	swRegistration: null,
	waitingWorker: null,
	schedulerBusy: false,
	previewObjectUrl: null,
	attachedVideoBlob: null,
	attachedFileName: "",
	speechModel: "base-en",
	speechCompute: { webgpu: false, reason: "probing" },
	estimateFile: null,
	estimateDurationHint: 60,
	lastAnalysis: null,
	selectedFrameUrl: "",
	selectedFrameComposition: null,
	transcriptText: "",
	composePlaylistIds: new Set(),
	skipTranscriptUpload: false,
	autoMetaSnapshot: {},
	composeKindTouched: false,
	composeCategoryTouched: false,
	lastAutoMetadata: null,
	notifiedOverdueKey: "",
	opt: {
		videoId: "",
		accountId: "",
		videoData: null,
		playlists: [],
		memberPlaylistIds: new Set(),
		selectedPlaylistIds: new Set(),
		localBlob: null,
		localAnalysis: null,
		selectedFrameUrl: "",
		selectedFrameComposition: null,
		transcriptText: "",
	},
};

function syncThumbnailDimensionUi(prefix, contentKind) {
	const isShort = contentKind === "short";
	const dims = getThumbnailDimensions(contentKind);
	if (prefix === "compose") {
		const lbl = $("thumb-studio-label");
		if (lbl) lbl.textContent = `Custom ${dims.label} CTR Thumbnail Studio`;
		const btn = $("gen-thumb-btn");
		if (btn) btn.textContent = `Generate ${dims.width}×${dims.height}`;
		const sqlbl = $("thumb-squint-label");
		if (sqlbl)
			sqlbl.textContent = `Mobile Feed Squint (${isShort ? "90×160" : "160×90"})`;
		$("thumb-preview")?.classList.toggle("is-short", isShort);
		$("thumb-squint-preview")?.classList.toggle("is-short", isShort);
	} else {
		const btn = $("opt-gen-thumb-btn");
		if (btn)
			btn.textContent = `Generate ${dims.width}×${dims.height} Thumbnail`;
		const sqlbl = $("opt-thumb-squint-label");
		if (sqlbl)
			sqlbl.textContent = `Mobile Squint (${isShort ? "90×160" : "160×90"})`;
		$("opt-thumb-preview")?.classList.toggle("is-short", isShort);
		$("opt-thumb-squint")?.classList.toggle("is-short", isShort);
	}
}

const $ = (id) => document.getElementById(id);

const ANALYSIS_STAGE_DEFS = [
	{ id: "frames", label: "Frames & sharpness", total: null },
	{ id: "audio", label: "Audio extraction", total: 3 },
	{ id: "voice", label: "Voice & audio analysis", total: 1 },
	{ id: "gpu", label: "Hardware check", total: 1 },
	{ id: "load", label: "Whisper model load", total: null },
	{ id: "transcribe", label: "Speech transcription", total: null },
	{ id: "finalize", label: "Transcript cleanup & .srt", total: 1 },
	{ id: "metadata", label: "Description & metadata", total: null },
	{ id: "thumbnails", label: "Thumbnail variants", total: 5 },
];

function createProgressTracker({ panel, bar, pct, cancelBtn }) {
	const state = new Map();
	for (const def of ANALYSIS_STAGE_DEFS) {
		state.set(def.id, {
			id: def.id,
			label: def.label,
			state: "pending",
			done: 0,
			total: def.total,
			percent: 0,
			message: def.label,
			detail: "",
		});
	}
	let abortController = null;

	const render = () => {
		if (!panel) return;
		let html = "";
		let sum = 0;
		for (const def of ANALYSIS_STAGE_DEFS) {
			const s = state.get(def.id);
			const total = s.total || 0;
			const done = Math.max(0, s.done || 0);
			const remaining = Math.max(0, total - done);
			let percent = 0;
			if (total > 0) percent = Math.round((done / total) * 100);
			else if (typeof s.percent === "number") percent = s.percent;
			sum += percent;
			const cls = s.state === "done"
				? "done"
				: s.state === "active"
					? "active"
					: s.state;
			const meta = total > 0
				? `${done}/${total} · ${remaining} left`
				: `${percent}%`;
			html += `<div class="progress-step ${cls}"><div class="progress-step-top"><span class="progress-step-label">${escapeHtml(s.label)}</span><span class="progress-step-meta">${escapeHtml(meta)}</span></div><div class="progress-track"><div class="progress-fill" style="width:${percent}%"></div></div><div class="progress-step-detail">${escapeHtml(s.detail || s.message)}</div></div>`;
		}
		const stepsEl = panel.querySelector(".progress-steps");
		if (stepsEl) stepsEl.innerHTML = html;
		else panel.innerHTML = html;
		if (bar && pct) {
			const overall = Math.round(sum / ANALYSIS_STAGE_DEFS.length);
			pct.textContent = `${overall}%`;
			if (bar.style) bar.style.width = `${overall}%`;
		}
	};

	const update = (event) => {
		if (!event) return;
		if (typeof event === "string") {
			for (const s of state.values()) {
				if (s.state === "active") {
					s.message = event;
					s.detail = event;
					break;
				}
			}
			render();
			return;
		}
		const s = state.get(event.stage);
		if (!s) return;
		if (event.state) s.state = event.state;
		if (event.done != null) s.done = event.done;
		if (event.total != null) s.total = event.total;
		if (event.percent != null) s.percent = event.percent;
		if (event.message) s.message = event.message;
		if (event.detail) s.detail = event.detail;
		if (s.total) s.done = Math.min(s.done, s.total);
		render();
	};

	const start = () => {
		for (const def of ANALYSIS_STAGE_DEFS) {
			const s = state.get(def.id);
			s.state = "pending";
			s.done = 0;
			s.total = def.total;
			s.percent = 0;
			s.message = def.label;
			s.detail = "";
		}
		if (panel) panel.classList.remove("hidden");
		if (cancelBtn) cancelBtn.style.display = "inline-flex";
		render();
	};

	const setAbortController = (controller) => {
		abortController = controller;
	};

	const cancel = () => {
		if (abortController) abortController.abort();
	};

	const finish = () => {
		if (panel) panel.classList.add("hidden");
		if (cancelBtn) cancelBtn.style.display = "none";
	};

	return { start, update, cancel, finish, setAbortController };
}

function showToast(msg, isErr = false) {
	const el = $("toast");
	el.textContent = msg;
	el.style.borderColor = isErr ? "var(--err)" : "var(--primary)";
	el.classList.remove("hidden");
	clearTimeout(showToast._t);
	showToast._t = setTimeout(() => el.classList.add("hidden"), 3600);
}

function escapeHtml(s) {
	return String(s ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

function toLocalInputValue(iso) {
	const d = iso ? new Date(iso) : new Date(Date.now() + 3600_000);
	const pad = (n) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function switchTab(tab) {
	state.currentTab = tab;
	document
		.querySelectorAll(".tab-panel")
		.forEach((p) => p.classList.remove("active"));
	document
		.querySelectorAll(".nav-btn")
		.forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
	const panel = $(`tab-${tab}`);
	if (panel) panel.classList.add("active");
	if (location.hash !== `#${tab}`) history.replaceState(null, "", `#${tab}`);
}

function renderFramePickerStrip({
	wrapEl,
	stripEl,
	frames = [],
	selectedUrl = "",
}) {
	if (!stripEl) return;
	wrapEl?.classList.remove("hidden");
	const list = (frames || []).filter((f) => f?.dataUrl);
	const noneSelected = !selectedUrl;
	const tiles = list
		.map((f, idx) => {
			const active = selectedUrl === f.dataUrl;
			const rankBadge = f.rank === 1 ? "#1 Best" : `#${f.rank || idx + 1}`;
			return `
        <button class="frame-chip ${active ? "selected" : ""}" data-frame-idx="${idx}" type="button" title="${rankBadge} shot at ${f.timeSec}s">
          <img src="${f.dataUrl}" alt="Frame at ${f.timeSec}s" />
          <span class="frame-chip-rank">${rankBadge}</span>
          <span class="frame-chip-time">${f.timeSec}s</span>
        </button>
      `;
		})
		.join("");
	stripEl.innerHTML = `
    <button class="frame-chip ${noneSelected ? "selected" : ""}" data-frame-idx="-1" type="button" title="Solid gradient studio background">Solid Studio</button>
    ${tiles}
  `;
}

function captureCurrentVideoShotDataUrl(videoEl, contentKind = "video") {
	if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) return null;
	const dims = getThumbnailDimensions(contentKind);
	const canvas = document.createElement("canvas");
	canvas.width = dims.width;
	canvas.height = dims.height;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;
	const sc = Math.max(
		dims.width / videoEl.videoWidth,
		dims.height / videoEl.videoHeight,
	);
	const w = videoEl.videoWidth * sc;
	const h = videoEl.videoHeight * sc;
	ctx.fillStyle = "#090d16";
	ctx.fillRect(0, 0, dims.width, dims.height);
	ctx.drawImage(videoEl, (dims.width - w) / 2, (dims.height - h) / 2, w, h);
	return {
		timeSec: Number((videoEl.currentTime || 0).toFixed(1)),
		dataUrl: canvas.toDataURL("image/jpeg", 0.9),
		score: 99,
		rank: "Shot",
		composition: null,
	};
}

const SPEECH_MODEL_STORAGE_KEY = "cs_speech_model";

function getSelectedSpeechModelId() {
	const el = $("speech-model-select");
	const raw = el?.value || state.speechModel || "base-en";
	return getSpeechModelConfig(raw).id;
}

function updateSpeechModelHint() {
	const hint = $("speech-model-hint");
	if (!hint) return;
	const model = getSpeechModelConfig(getSelectedSpeechModelId());
	const modelInfo = {
		"tiny-en": {
			label: "Whisper Tiny · English",
			accuracy: "Fastest — best for clear English speech.",
			sizeMb: 40,
			speedFactor: 1,
			recommended: "Clear speech, short videos (< 60s), English only",
		},
		"base-en": {
			label: "Whisper Base · English",
			accuracy: "More accurate on accents, jargon & noisy audio",
			sizeMb: 75,
			speedFactor: 2.1,
			recommended: "Best all-around, videos with accents, longer content",
		},
		"small-en": {
			label: "Whisper Small · English",
			accuracy:
				"Most accurate for accents, technical terms & long videos (~5.5x slower)",
			sizeMb: 238,
			speedFactor: 5.5,
			recommended:
				"Maximum accuracy, technical deep-dives, noisy or accented audio",
		},
		"tiny-multi": {
			label: "Whisper Tiny · Multilingual",
			accuracy: "Auto-detects language (Hindi, Hinglish, Spanish, etc.)",
			sizeMb: 40,
			speedFactor: 1.35,
			recommended: "Multilingual content, mixed language videos",
		},
	};
	const info = modelInfo[model.id] || modelInfo["base-en"];
	const { label, accuracy, sizeMb, speedFactor, recommended } = info;
	hint.textContent = `${label} — ${accuracy} Size: ~${sizeMb} MB · ${speedFactor}x speed · full audio up to 20 min\n${recommended}`;
}

function formatSpeechResultStatus(aiRes) {
	const timing =
		aiRes.loadSec >= 1.5
			? `load ${aiRes.loadSec}s + transcribe ${aiRes.inferSec}s`
			: `transcribe ${aiRes.inferSec ?? aiRes.elapsedSec}s`;
	const bits = [timing];
	if (aiRes.realWpm) bits.push(`${aiRes.realWpm} WPM`);
	if (aiRes.engineShort || aiRes.engine)
		bits.push(aiRes.engineShort || aiRes.engine);
	return `AI done in ${aiRes.elapsedSec}s (${bits.join(" · ")})`;
}

async function runAutoVideoAndSrtPipeline({
	blob,
	contentKind = "video",
	autoSrt = true,
	speechModel = null,
	skipTranscriptUpload = false,
	signal,
	onProgress = () => {},
	onAnalysisDone = async () => {},
	onSrtDone = async (analysis, aiRes, skipTranscriptUpload) => {},
	onSrtFailed = () => {},
}) {
	const analysis = await analyzeVideoLocally(blob, {
		contentKind,
		signal,
		onProgress,
	});
	await onAnalysisDone(analysis);
	if (!autoSrt || !analysis?.pcm16k) return { analysis, aiRes: null };

	onProgress({
		stage: "transcribe",
		state: "active",
		percent: 0,
		message: "Step 2/2: Auto-generating local transcript & .srt...",
		detail: "Starting local Whisper AI transcription",
	});
	try {
		const aiRes = await runOnDeviceSpeechAI(analysis.pcm16k, {
			durationSec: analysis.durationSec || 60,
			modelId: speechModel || getSelectedSpeechModelId(),
			signal,
			onProgress,
		});
		await onSrtDone(analysis, aiRes, skipTranscriptUpload);
		return { analysis, aiRes };
	} catch (err) {
		if (err?.name === "AbortError") throw err;
		onSrtFailed(err);
		return { analysis, aiRes: null };
	}
}

function renderTagSuggestBar({
	tagsInput,
	container,
	addAllBtn,
	title,
	categoryId,
	contentKind,
	transcriptText,
}) {
	if (!tagsInput || !container) return;
	const existing = tagsInput.value
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean);
	const items = suggestSelectableTags({
		title,
		existingTags: existing,
		categoryId,
		contentKind,
		transcriptText,
	});
	if (!items.length || !String(title || "").trim()) {
		container.innerHTML = "";
		container.classList.add("hidden");
		addAllBtn?.classList.add("hidden");
		return;
	}
	container.classList.remove("hidden");
	addAllBtn?.classList.toggle(
		"hidden",
		items.every((i) => i.selected),
	);
	container.innerHTML = items
		.map(
			(i) =>
				`<button class="tag-chip ${i.selected ? "selected" : ""}" data-suggest-tag="${escapeHtml(i.tag)}" type="button">${i.selected ? "✓ " : "+ "}${escapeHtml(i.tag)}</button>`,
		)
		.join("");
}

function toggleSuggestedTag(tagsInput, rawTag) {
	const tag = String(rawTag || "").trim();
	if (!tag || !tagsInput) return;
	const cur = tagsInput.value
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean);
	const lower = tag.toLowerCase();
	const idx = cur.findIndex((t) => t.toLowerCase() === lower);
	if (idx >= 0) cur.splice(idx, 1);
	else cur.push(tag);
	tagsInput.value = cur.join(", ");
	tagsInput.dispatchEvent(new Event("input"));
}

function addAllSuggestedTags({
	tagsInput,
	title,
	categoryId,
	contentKind,
	transcriptText,
}) {
	if (!tagsInput) return;
	const cur = tagsInput.value
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean);
	const seen = new Set(cur.map((t) => t.toLowerCase()));
	const items = suggestSelectableTags({
		title,
		existingTags: cur,
		categoryId,
		contentKind,
		transcriptText,
	});
	for (const it of items) {
		if (!seen.has(it.tag.toLowerCase()) && cur.length < 12) {
			cur.push(it.tag);
			seen.add(it.tag.toLowerCase());
		}
	}
	tagsInput.value = cur.join(", ");
	tagsInput.dispatchEvent(new Event("input"));
}

function renderThumbnailRecommendations({
	barEl,
	hookInput,
	badgeInput,
	styleSelect,
	themeSelect,
	title,
	categoryId,
	contentKind,
	hasFrame,
	analysis,
	transcriptText,
	applyDefaults = false,
}) {
	if (!barEl) return null;
	const rec = recommendThumbnailConfig({
		title,
		categoryId,
		contentKind,
		hasFrame,
		analysis,
		transcriptText,
	});
	if (!String(title || "").trim() && !analysis && !transcriptText) {
		barEl.innerHTML = "";
		barEl.classList.add("hidden");
		return rec;
	}
	if (applyDefaults) {
		if (styleSelect) styleSelect.value = rec.style;
		if (themeSelect) themeSelect.value = rec.theme;
		if (hookInput && (!hookInput.value.trim() || transcriptText))
			hookInput.value = rec.recommendedHook;
		if (badgeInput && !badgeInput.value.trim())
			badgeInput.value = rec.recommendedBadge;
	}
	barEl.classList.remove("hidden");
	const aiSummary = (rec.reasons || []).slice(0, 2).join(" · ");
	const reasonText = aiSummary
		? `<span class="muted" style="font-size:0.74rem">${escapeHtml(aiSummary)}</span>`
		: "";
	barEl.innerHTML = `
    <button class="tag-chip" data-rec-hook="${escapeHtml(rec.recommendedHook)}" type="button">Hook: "${escapeHtml(rec.recommendedHook)}"</button>
    <button class="tag-chip" data-rec-badge="${escapeHtml(rec.recommendedBadge)}" type="button">Badge: "${escapeHtml(rec.recommendedBadge)}"</button>
    ${reasonText}
  `;
	return rec;
}

function refreshComposeRecommendations(applyDefaults = false) {
	const title = $("post-title").value;
	const categoryId = $("post-category").value;
	const contentKind = $("post-kind").value;
	const activeAnalysis = state.lastAnalysis
		? {
				...state.lastAnalysis,
				frameComposition:
					state.selectedFrameComposition || state.lastAnalysis.frameComposition,
			}
		: null;
	renderTagSuggestBar({
		tagsInput: $("post-tags"),
		container: $("post-suggested-tags"),
		addAllBtn: $("add-all-tags-btn"),
		title,
		categoryId,
		contentKind,
		transcriptText: state.transcriptText,
	});
	renderThumbnailRecommendations({
		barEl: $("thumb-rec-bar"),
		hookInput: $("thumb-hook"),
		badgeInput: $("thumb-badge"),
		styleSelect: $("thumb-style"),
		themeSelect: $("thumb-theme"),
		title,
		categoryId,
		contentKind,
		hasFrame: Boolean(
			state.selectedFrameUrl || state.lastAnalysis?.bestFrameDataUrl,
		),
		analysis: activeAnalysis,
		transcriptText: state.transcriptText,
		applyDefaults,
	});
}

function updateComposeCounters() {
	const titleLen = $("post-title").value.length;
	const captionLen = $("post-caption").value.length;
	const tags = $("post-tags")
		.value.split(",")
		.map((s) => s.trim())
		.filter(Boolean);

	$("title-counter").textContent = `${titleLen} / 100 YT`;
	$("title-counter").style.color = titleLen > 100 ? "var(--err)" : "";

	$("caption-counter").textContent = `${captionLen} / 5000 YT`;
	$("caption-counter").style.color = captionLen > 5000 ? "var(--err)" : "";

	$("hashtag-counter").textContent = `${tags.length} tags`;
	$("hashtag-counter").style.color = "";
	syncThumbnailDimensionUi("compose", $("post-kind")?.value || "video");
	refreshComposeRecommendations(false);
	updateReachInspector();
}

function renderAutoMetaStatus(auto, applied = true) {
	const el = $("auto-meta-status");
	if (!el) return;
	if (!auto || !applied) {
		el.className = "auto-meta-banner";
		el.textContent =
			"Local AI auto-decides title, description, tags, category & thumbnail from your video — no metadata typing needed.";
		return;
	}
	el.className = "auto-meta-banner ready";
	el.textContent =
		`✨ Local AI picked “${auto.title}” · ${auto.nicheName} category · ${auto.tags.length} search tags` +
		(state.transcriptText
			? " · transcript analyzed"
			: auto.source === "fallback"
				? ""
				: " · video analyzed");
}

function prepareComposeAutoMetadataForNewFile() {
	const snap = state.autoMetaSnapshot || {};
	for (const [id, key] of [
		["post-title", "title"],
		["post-caption", "caption"],
		["post-tags", "tags"],
		["thumb-hook", "thumbnailHook"],
		["thumb-badge", "thumbnailBadge"],
	]) {
		const el = $(id);
		if (el && snap[key] && el.value === snap[key]) el.value = "";
	}
	state.autoMetaSnapshot = {};
	state.composeKindTouched = false;
	state.composeCategoryTouched = false;
	state.lastAutoMetadata = null;
}

function applyAutoComposeMetadata({ force = false } = {}) {
	if (!$("post-title") || !$("post-category") || !$("post-kind")) return null;
	const auto = generateAutoMetadata({
		fileName: state.attachedFileName || "",
		transcriptText: state.transcriptText || "",
		analysis: state.lastAnalysis,
		contentKind: $("post-kind").value || "video",
	});
	state.lastAutoMetadata = auto;
	const snap = state.autoMetaSnapshot || {};
	const nextSnap = { ...snap };
	const setIfAuto = (id, key, value) => {
		const el = $(id);
		if (!el) return false;
		const cur = el.value;
		const canSet = !cur.trim() || cur === snap[key];
		if (!canSet) return false;
		if (cur !== value) el.value = value;
		nextSnap[key] = value;
		return true;
	};
	let applied = false;
	if (setIfAuto("post-title", "title", auto.title)) applied = true;
	if (setIfAuto("post-caption", "caption", auto.caption)) applied = true;
	if (setIfAuto("post-tags", "tags", auto.tags.join(", "))) applied = true;

	const curCategory = $("post-category").value;
	if (
		!state.composeCategoryTouched &&
		(!curCategory ||
			curCategory === snap.categoryId ||
			curCategory === "27" ||
			curCategory === auto.categoryId)
	) {
		if (curCategory !== auto.categoryId)
			$("post-category").value = auto.categoryId;
		nextSnap.categoryId = auto.categoryId;
		applied = true;
	}
	const curKind = $("post-kind").value;
	if (
		!state.composeKindTouched &&
		(curKind === snap.contentKind || !snap.contentKind || curKind === "video")
	) {
		if (curKind !== auto.contentKind) {
			$("post-kind").value = auto.contentKind;
			syncThumbnailDimensionUi("compose", auto.contentKind);
		}
		nextSnap.contentKind = auto.contentKind;
		applied = true;
	}
	if (setIfAuto("thumb-hook", "thumbnailHook", auto.thumbnailHook))
		applied = true;
	if (setIfAuto("thumb-badge", "thumbnailBadge", auto.thumbnailBadge))
		applied = true;
	state.autoMetaSnapshot = nextSnap;

	renderNicheGuidance(false);
	refreshComposeRecommendations(false);
	updateComposeCounters();
	renderAutoMetaStatus(auto, applied || force);
	return auto;
}

function setThumbnailDataUrl(dataUrl) {
	const clean = String(dataUrl || "").trim();
	$("post-thumbnail-data").value = clean;
	const wrap = $("thumb-previews-wrap");
	const img = $("thumb-preview");
	const squint = $("thumb-squint-preview");
	const dlBtn = $("download-thumb-btn");
	if (clean) {
		img.src = clean;
		if (squint) squint.src = clean;
		wrap?.classList.remove("hidden");
		dlBtn.classList.remove("hidden");
	} else {
		img.removeAttribute("src");
		squint?.removeAttribute("src");
		wrap?.classList.add("hidden");
		dlBtn.classList.add("hidden");
	}
	syncThumbnailDimensionUi("compose", $("post-kind")?.value || "video");
	updateReachInspector();
}

function renderNicheGuidance(applyDefaults = false) {
	const catId = $("post-category")?.value || "27";
	const preset = getNichePreset(catId);
	const tipEl = $("niche-ctr-tip");
	if (tipEl) {
		tipEl.textContent = `${preset.name} CTR Guide: ${preset.ctrRule}`;
	}
	if (applyDefaults) {
		if ($("thumb-style")) $("thumb-style").value = preset.recommendedStyle;
		if ($("thumb-theme")) $("thumb-theme").value = preset.recommendedTheme;
		if ($("thumb-badge") && !$("thumb-badge").value.trim()) {
			$("thumb-badge").placeholder = `e.g. ${preset.defaultBadge} / EP 18`;
		}
	}
}

function renderThumbnailVariantsStrip({
	wrapEl,
	stripEl,
	variants = [],
	selectedUrl = "",
}) {
	if (!wrapEl || !stripEl) return;
	if (!variants.length) {
		wrapEl.classList.add("hidden");
		stripEl.innerHTML = "";
		return;
	}
	wrapEl.classList.remove("hidden");
	stripEl.innerHTML = variants
		.map((v, idx) => {
			const active = selectedUrl === v.dataUrl;
			return `
        <button class="variant-card ${active ? "selected" : ""}" data-variant-idx="${idx}" type="button">
          <img src="${v.dataUrl}" alt="${escapeHtml(v.label)}" />
          <span>${escapeHtml(v.label)}</span>
        </button>
      `;
		})
		.join("");
}

function getComposeThumbnailOptions() {
	const activeAnalysis = state.lastAnalysis
		? {
				...state.lastAnalysis,
				frameComposition:
					state.selectedFrameComposition || state.lastAnalysis.frameComposition,
			}
		: null;
	const blurAmount = Number($("thumb-blur-level")?.value ?? 14);
	return {
		title: $("post-title").value.trim(),
		hookText: $("thumb-hook")?.value.trim() || "",
		badge: $("thumb-badge")?.value.trim() || "",
		style: $("thumb-style")?.value || "proof-card",
		theme: $("thumb-theme")?.value || "indigo",
		categoryId: $("post-category")?.value || "27",
		contentKind: $("post-kind")?.value || "video",
		frameDataUrl: state.selectedFrameUrl || "",
		blurBg: blurAmount > 0,
		blurAmount,
		fontId: $("thumb-font")?.value || "montserrat",
		fontScale: Number($("thumb-font-scale")?.value || 1),
		textStyle: $("thumb-text-style")?.value || "editorial-glow",
		analysis: activeAnalysis,
		transcriptText: state.transcriptText,
	};
}

async function generateComposeThumbnail() {
	const opts = getComposeThumbnailOptions();
	if (!opts.title)
		return showToast("Enter a Video Title first to generate thumbnail", true);
	const dataUrl = await generateCustomThumbnailDataUrl(opts);
	setThumbnailDataUrl(dataUrl);
	return dataUrl;
}

async function generateComposeThumbnailVariations(options = {}) {
	const opts = getComposeThumbnailOptions();
	if (!opts.title)
		return showToast("Enter a Video Title first to generate 5 options", true);
	const variants = await generateThumbnailVariations(opts, options);
	state.composeVariants = variants;
	if (variants[0]) setThumbnailDataUrl(variants[0].dataUrl);
	renderThumbnailVariantsStrip({
		wrapEl: $("thumb-variants-wrap"),
		stripEl: $("thumb-variants-strip"),
		variants,
		selectedUrl: $("post-thumbnail-data")?.value || "",
	});
	return variants;
}

function renderUploadPlanBox() {
	const autoEl = $("upload-auto-list");
	const recEl = $("upload-rec-list");
	if (!autoEl || !recEl) return;
	const playlists = getSelectedPlaylists();
	const plan = buildPreUploadActionPlan({
		title: $("post-title").value,
		categoryId: $("post-category").value,
		contentKind: $("post-kind").value,
		playlistUrl: playlists[0]?.url || "",
		playlistTitle: playlists[0]?.title || "",
		playlists,
		thumbnailDataUrl: $("post-thumbnail-data").value,
		captionSrt: $("post-caption-srt")?.value || "",
		scheduledAt: $("post-scheduled-at")?.value || "",
		existingPosts: state.posts,
		analysis: state.lastAnalysis,
	});
	autoEl.innerHTML = plan.autoActions
		.map((x) => `<li>${escapeHtml(x)}</li>`)
		.join("");
	recEl.innerHTML = plan.recommendations
		.map((x) => `<li>${escapeHtml(x)}</li>`)
		.join("");
}

function refreshVideoEstimate(fileOrBlob, durationHintSec = 60) {
	const box = $("ai-analyzer-box");
	const estEl = $("ai-estimate-line");
	if (!box || !estEl) return;
	if (!fileOrBlob) {
		state.estimateFile = null;
		box.classList.add("hidden");
		return;
	}
	state.estimateFile = fileOrBlob;
	state.estimateDurationHint = Number(durationHintSec || 60);
	box.classList.remove("hidden");
	const hasWebGpu = Boolean(state.speechCompute?.webgpu);
	const est = estimateAnalysisDuration({
		fileSizeBytes: fileOrBlob.size || 0,
		durationSec: state.lastAnalysis?.durationSec || state.estimateDurationHint,
		hardwareConcurrency: navigator.hardwareConcurrency || 4,
		deviceMemory: navigator.deviceMemory || 4,
		hasWebGpu,
		speechModel: getSelectedSpeechModelId(),
		userAgent: navigator.userAgent || "",
	});
	const gpuNote =
		state.speechCompute?.reason &&
		!hasWebGpu &&
		/adapter|probe|failed/i.test(state.speechCompute.reason)
			? " · WebGPU adapter not found → using WASM"
			: "";
	estEl.textContent =
		`Estimated time — Fast Voice + Visual scan: ${est.fastEstimateLabel} · Whisper AI (.srt): ${est.aiEstimateLabel}${gpuNote}` +
		(est.lowMemoryWarning ? ` (${est.lowMemoryWarning})` : "");
}

function renderAnalysisOutput(analysis, aiResult = null) {
	const grid = $("ai-metrics-grid");
	const sugList = $("ai-suggestions-list");
	const applyBtn = $("apply-analysis-btn");
	if (!grid || !sugList) return;

	if (!analysis) {
		grid.classList.add("hidden");
		sugList.classList.add("hidden");
		applyBtn?.classList.add("hidden");
		return;
	}

	const aspect =
		analysis.height > analysis.width ? "9:16 Vertical" : "16:9 Landscape";
	const cards = [
		{ label: "Duration & Frame", val: `${analysis.durationSec}s · ${aspect}` },
		{
			label: "Voice Activity",
			val: `${analysis.voiceCoveragePct}% (Hook: ${analysis.firstVoiceDelaySec ?? "none"}s)`,
		},
		{
			label: "Speaking Pace",
			val: `${aiResult?.realWpm || analysis.estimatedWpm || 0} WPM`,
		},
		{
			label: "Audio Loudness",
			val: `${analysis.rmsDb} dBFS (Gap: ${analysis.maxSilenceGapSec}s)`,
		},
	];
	grid.innerHTML = cards
		.map(
			(c) =>
				`<div class="ai-stat"><span class="muted">${escapeHtml(c.label)}</span><strong>${escapeHtml(c.val)}</strong></div>`,
		)
		.join("");
	grid.classList.remove("hidden");

	sugList.innerHTML = (analysis.suggestions || [])
		.map((s) => `<li>${escapeHtml(s)}</li>`)
		.join("");
	sugList.classList.remove("hidden");
	applyBtn?.classList.remove("hidden");
}

function parsePlaylistTokens(raw) {
	return String(raw || "")
		.split(/[\s,;]+/)
		.map((s) => s.replace(/^[<("']+|[>)"']+$/g, "").trim())
		.filter(Boolean);
}

function getSelectedPlaylists() {
	const out = [];
	const push = (id, title = "", url = "", itemCount = 0) => {
		const cleanId = String(id || "").trim();
		if (!cleanId || out.some((p) => p.id === cleanId)) return;
		out.push({
			id: cleanId,
			title: String(title || "Series Playlist").trim() || "Series Playlist",
			url:
				String(url || "").trim() ||
				`https://www.youtube.com/playlist?list=${cleanId}`,
			itemCount: Number(itemCount || 0),
		});
	};
	for (const id of state.composePlaylistIds || []) {
		const match = state.playlists.find((pl) => pl.id === id);
		if (match) push(match.id, match.title, match.url, match.itemCount);
		else push(id);
	}
	for (const token of parsePlaylistTokens($("post-playlist-url")?.value)) {
		const id = extractPlaylistId(token) || token;
		if (!/^[a-zA-Z0-9_-]{8,64}$/.test(id)) continue;
		const match = state.playlists.find((pl) => pl.id === id);
		push(id, match?.title || "", match?.url || "", match?.itemCount || 0);
	}
	return out;
}

function getSelectedPlaylistInfo() {
	const list = getSelectedPlaylists();
	const first = list[0];
	return {
		playlistId: first?.id || "",
		playlistUrl: first?.url || "",
		playlistTitle: first?.title || "",
		playlists: list,
	};
}

function updateReachInspector() {
	const list = $("reach-checklist");
	const pill = $("reach-score-pill");
	if (!list || !pill) return;
	const tags = $("post-tags")
		.value.split(",")
		.map((s) => s.trim())
		.filter(Boolean);
	const playlists = getSelectedPlaylists();
	const result = evaluateReachScore({
		title: $("post-title").value,
		caption: $("post-caption").value,
		tags,
		categoryId: $("post-category").value,
		thumbnailDataUrl: $("post-thumbnail-data").value,
		playlistUrl: playlists[0]?.url || "",
		playlists,
	});
	pill.textContent = `${result.score} / ${result.maxScore} checks (${result.percent}%)`;
	pill.className = `pill ${result.score >= 5 ? "pill-ok" : result.score >= 3 ? "pill-warn" : "pill-err"}`;
	list.innerHTML = result.checks
		.map((c) => `<li>${c.ok ? "✅" : "○"} ${escapeHtml(c.label)}</li>`)
		.join("");
	renderUploadPlanBox();
}

function renderPlaylistsSelect() {
	const root = $("post-playlist-picker");
	if (!root) return;
	const list = state.playlists || [];
	if (!list.length) {
		root.innerHTML = `<div class="muted playlist-empty">No playlists loaded yet. Tap Load My Playlists or + New Playlist — or paste playlist URLs below.</div>`;
	} else {
		root.innerHTML = list
			.map((pl) => {
				const checked = state.composePlaylistIds.has(pl.id);
				return `
					<label class="target-option ${checked ? "selected" : ""}">
						<input type="checkbox" value="${escapeHtml(pl.id)}" ${checked ? "checked" : ""} />
						<div>
							<div class="playlist-option-title">${escapeHtml(pl.title)}</div>
							<div class="muted playlist-option-sub">${Number(pl.itemCount || 0)} videos${pl.accountHandle ? ` · ${escapeHtml(pl.accountHandle)}` : ""}</div>
						</div>
					</label>
				`;
			})
			.join("");
	}
	const selected = getSelectedPlaylists();
	const summary = $("post-playlist-summary");
	if (summary) {
		summary.textContent = selected.length
			? `${selected.length} playlist${selected.length > 1 ? "s" : ""} selected: ${selected.map((p) => p.title).join(", ")}`
			: "Select one or more playlists (optional) — attached automatically on upload.";
	}
}

function pickPlaylistAccountId() {
	const youtubeAccounts = state.accounts.filter(
		(a) => a.platform === "youtube",
	);
	const preferred = [];
	if (state.activeAccountId && state.activeAccountId !== "all") {
		preferred.push(state.activeAccountId);
	}
	for (const id of state.selectedAccountIds || []) preferred.push(id);
	for (const acc of youtubeAccounts) preferred.push(acc.id);
	return preferred.find((id) => youtubeAccounts.some((a) => a.id === id)) || "";
}

async function handleCreateComposePlaylist() {
	const titleInput = $("new-playlist-title");
	const title = titleInput?.value.trim() || "";
	if (!title) {
		showToast("Enter a name for the new playlist", true);
		titleInput?.focus();
		return;
	}
	const accountId = pickPlaylistAccountId();
	if (!accountId) {
		return showToast(
			"Connect a YouTube channel first to create a playlist",
			true,
		);
	}
	const btn = $("create-playlist-btn");
	const oldText = btn?.textContent || "Create on YouTube";
	if (btn) {
		btn.disabled = true;
		btn.textContent = "Creating...";
	}
	try {
		const created = await createYouTubePlaylist(accountId, {
			title,
			description: "",
			privacyStatus: $("new-playlist-privacy")?.value || "public",
		});
		const existingIdx = state.playlists.findIndex((pl) => pl.id === created.id);
		if (existingIdx >= 0) state.playlists[existingIdx] = created;
		else state.playlists.unshift(created);
		state.composePlaylistIds.add(created.id);
		if (titleInput) titleInput.value = "";
		$("new-playlist-form")?.classList.add("hidden");
		renderPlaylistsSelect();
		updateReachInspector();
		showToast(`Created playlist "${created.title}" and selected it`);
	} catch (err) {
		showToast(err.message, true);
	} finally {
		if (btn) {
			btn.disabled = false;
			btn.textContent = oldText;
		}
	}
}

async function loadChannelPlaylists(announce = false) {
	try {
		const list = await fetchAllChannelPlaylists(state.activeAccountId);
		state.playlists = list;
		const validIds = new Set(list.map((pl) => pl.id));
		state.composePlaylistIds = new Set(
			[...(state.composePlaylistIds || [])].filter((id) => validIds.has(id)),
		);
		renderPlaylistsSelect();
		if (announce) {
			showToast(
				list.length
					? `Loaded ${list.length} playlist(s) from connected channel`
					: "No playlists found on connected active channels",
			);
		}
	} catch (err) {
		if (announce) showToast(err.message, true);
	}
}

function clearMediaPreview() {
	if (state.previewObjectUrl) {
		URL.revokeObjectURL(state.previewObjectUrl);
		state.previewObjectUrl = null;
	}
	const box = $("media-preview");
	box.innerHTML = "";
	box.classList.add("hidden");
	$("capture-video-frame-btn")?.classList.add("hidden");
}

function showMediaPreview(fileOrBlob, label) {
	clearMediaPreview();
	if (!fileOrBlob) return;
	const url = URL.createObjectURL(fileOrBlob);
	state.previewObjectUrl = url;
	const box = $("media-preview");
	const mb = ((fileOrBlob.size || 0) / (1024 * 1024)).toFixed(2);
	box.innerHTML = `
    <video id="compose-video-player" src="${url}" controls muted playsinline></video>
    <div class="media-upload-row">
      <span class="muted">${escapeHtml(label || "Attached video")} (${mb} MB)</span>
      <button id="inline-capture-frame-btn" class="btn btn-secondary btn-xs" type="button">+ Use Paused Frame as Background</button>
    </div>
  `;
	box.classList.remove("hidden");
	$("capture-video-frame-btn")?.classList.remove("hidden");
}

async function refreshAll() {
	const [rawAccounts, posts, templates] = await Promise.all([
		store.listAccounts("youtube"),
		store.listPosts(),
		store.listTemplates(),
	]);
	state.accounts = rawAccounts;
	state.posts = posts;
	state.templates = templates;

	if (
		state.activeAccountId !== "all" &&
		!state.accounts.some((a) => a.id === state.activeAccountId)
	) {
		state.activeAccountId = "all";
	}

	renderActiveAccountSelect();
	renderOverviewStats();
	renderQueue();
	renderCalendar();
	renderMetrics();
	renderAccounts();
	renderTargetPicker();
	renderTemplatesSelect();
	renderPlaylistsSelect();
	renderGlobalPermissionAlert();
	renderOverdueAlert();
}

function renderOverdueAlert() {
	const banner = $("overdue-alert");
	if (!banner) return;
	const { overdue } = findOverdueScheduledPosts(state.posts, Date.now());
	if (!overdue.length) {
		banner.innerHTML = "";
		banner.classList.add("hidden");
		state.notifiedOverdueKey = "";
		return;
	}

	banner.classList.remove("hidden");
	const firstPost = overdue[0].post;
	const count = overdue.length;
	const summary =
		count === 1
			? `"${firstPost.title}" got past its schedule (${new Date(firstPost.scheduledAt).toLocaleString()}).`
			: `${count} scheduled videos got past schedule (including "${firstPost.title}").`;

	if (!navigator.onLine) {
		banner.innerHTML = `
      <div>
        <strong>Offline — waiting for connection:</strong>
        <span>${escapeHtml(summary)} Creator Studio will notify you to Post Now or Reschedule once online.</span>
      </div>
    `;
		return;
	}

	banner.innerHTML = `
    <div>
      <strong>Past Schedule (Back Online):</strong>
      <span>${escapeHtml(summary)}</span>
    </div>
    <div class="badges">
      <button class="btn btn-primary btn-xs" id="overdue-post-now-btn" type="button">Post Now</button>
      <button class="btn btn-secondary btn-xs" id="overdue-reschedule-btn" type="button">Reschedule</button>
    </div>
  `;

	$("overdue-post-now-btn")?.addEventListener("click", async () => {
		await executeTargets(
			firstPost,
			(t) => t.status === "scheduled" || t.status === "failed",
		);
		await refreshAll();
		showToast(`Published "${firstPost.title}"`);
	});
	$("overdue-reschedule-btn")?.addEventListener("click", () => {
		loadPostIntoCompose(firstPost.id, false, { reschedule: true });
	});

	const overdueKey = overdue
		.map((o) => `${o.post.id}:${o.post.scheduledAt}`)
		.join("|");
	if (state.notifiedOverdueKey !== overdueKey) {
		state.notifiedOverdueKey = overdueKey;
		showToast(
			count === 1
				? `Past schedule: "${firstPost.title}" — Reschedule or Post Now`
				: `${count} videos past schedule — Reschedule or Post Now`,
			true,
		);
		if ("Notification" in globalThis && Notification.permission === "granted") {
			try {
				new Notification("Creator Studio: Video Past Schedule", {
					body: `${summary} Open Queue to Reschedule or Post Now.`,
					icon: "./icons/icon-192.png",
				});
			} catch {}
		}
	}
}

function renderActiveAccountSelect() {
	const sel = $("active-account-select");
	if (!sel) return;
	const opts = [
		`<option value="all">All Channels (${state.accounts.length})</option>`,
		...state.accounts.map(
			(a) =>
				`<option value="${escapeHtml(a.id)}">${escapeHtml(a.displayName)} (${escapeHtml(a.handle)})</option>`,
		),
	];
	sel.innerHTML = opts.join("");
	sel.value = state.activeAccountId;
}

function renderOverviewStats() {
	const scopedAccounts =
		state.activeAccountId === "all"
			? state.accounts
			: state.accounts.filter((a) => a.id === state.activeAccountId);
	const scopedPosts = filterPostsByAccount(state.posts, state.activeAccountId);

	let scheduled = 0;
	let published = 0;
	let failed = 0;
	for (const p of scopedPosts) {
		for (const t of p.targets) {
			if (t.status === "scheduled" || t.status === "publishing") scheduled++;
			else if (t.status === "published") published++;
			else if (t.status === "failed") failed++;
		}
	}

	$("stat-accounts").textContent = scopedAccounts.length;
	$("stat-accounts-split").textContent =
		state.activeAccountId === "all"
			? `${scopedAccounts.length} YouTube channel${scopedAccounts.length === 1 ? "" : "s"} (Unlimited)`
			: scopedAccounts[0]?.handle || "Selected channel";
	$("stat-scheduled").textContent = scheduled;
	$("stat-published").textContent = published;
	$("stat-failed").textContent = failed;
}

function renderGlobalPermissionAlert() {
	const banner = $("permission-alert");
	const partialAccounts = state.accounts.filter(
		(a) => (a.missingPermissions || []).length > 0,
	);
	const expiredAccounts = state.accounts.filter(
		(a) => a.active && isTokenExpired(a),
	);

	if (!partialAccounts.length && !expiredAccounts.length) {
		banner.innerHTML = "";
		banner.classList.add("hidden");
		return;
	}

	banner.classList.remove("hidden");
	if (partialAccounts.length) {
		const summary = partialAccounts
			.map(
				(a) =>
					`${a.handle}: ${a.missingPermissions.map((m) => m.label).join(", ")}`,
			)
			.join(" · ");
		banner.innerHTML = `
      <div>
        <strong>⚠️ Missing permissions on ${partialAccounts.length} channel(s):</strong>
        <span>${escapeHtml(summary)}</span>
      </div>
      <button class="btn btn-secondary btn-xs" id="goto-fix-perms-btn" type="button">Review in Accounts</button>
    `;
		$("goto-fix-perms-btn")?.addEventListener("click", () =>
			switchTab("accounts"),
		);
		return;
	}

	const handles = expiredAccounts.map((a) => a.handle).join(", ");
	banner.innerHTML = `
    <div>
      <strong>Session expired on ${expiredAccounts.length} channel(s):</strong>
      <span>${escapeHtml(handles)} (Google tokens refresh every hour)</span>
    </div>
    <button class="btn btn-primary btn-xs" id="banner-reconnect-btn" type="button">Reconnect Now</button>
  `;
	$("banner-reconnect-btn")?.addEventListener("click", () =>
		startYouTubeOAuth({
			reconnect: true,
			returnTab: state.currentTab || "metrics",
			autoSync: state.currentTab === "metrics",
		}),
	);
}

function renderTemplatesSelect() {
	const sel = $("template-select");
	const current = sel.value;
	sel.innerHTML =
		`<option value="">Insert saved description/tag template...</option>` +
		state.templates
			.map(
				(t) =>
					`<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`,
			)
			.join("");
	if (state.templates.some((t) => t.id === current)) sel.value = current;
	$("delete-template-btn").classList.toggle("hidden", !sel.value);
}

async function initAppServices() {
	state.settings = await store.getSettings();
	const verPill = $("app-version-pill");
	if (verPill) verPill.textContent = `v${APP_VERSION}`;
	await renderNonInvasiveAd($("ad-slot-queue"));
}

function renderPaginationHtml(
	scope,
	page,
	totalPages,
	totalItems,
	{ hasMoreRemote = false, totalKnown = 0 } = {},
) {
	if (totalPages <= 1 && !hasMoreRemote) return "";
	const countLabel =
		totalKnown > totalItems
			? `${totalItems} loaded of ${totalKnown}`
			: `${totalItems} items`;
	const nextIsRemote = page >= totalPages && hasMoreRemote;
	const nextNav = nextIsRemote
		? `${scope}:load-more:${page + 1}`
		: `${scope}:${page + 1}`;
	const nextLabel = nextIsRemote ? `Load Next ${PAGE_SIZE} ▸` : "Next";
	return `
    <div class="pagination-bar" data-page-scope="${scope}">
      <button class="btn btn-secondary btn-xs" data-page-nav="${scope}:${page - 1}" type="button" ${page <= 1 ? "disabled" : ""}>Previous</button>
      <span class="muted">Page ${page} of ${totalPages} (${countLabel})</span>
      <button class="btn btn-secondary btn-xs" data-page-nav="${nextNav}" type="button" ${!nextIsRemote && page >= totalPages ? "disabled" : ""}>${nextLabel}</button>
    </div>
  `;
}

function renderQueue() {
	const root = $("queue-list");
	const filter = state.postStatusFilter;
	const scoped = filterPostsByAccount(state.posts, state.activeAccountId);
	const items = scoped.filter(
		(p) => !filter || p.targets.some((t) => t.status === filter),
	);

	if (!items.length) {
		root.innerHTML = `<div class="panel-card muted">No scheduled videos yet. Open <strong>Create</strong> to schedule on YouTube.</div>`;
		return;
	}

	const paged = paginateList(items, state.queuePage, PAGE_SIZE);
	state.queuePage = paged.page;

	root.innerHTML =
		paged.items
			.map((p) => {
				const when = new Date(p.scheduledAt).toLocaleString();
				const targetBadges = p.targets
					.map((t) => {
						const statClass =
							t.status === "published"
								? "pill-ok"
								: t.status === "failed"
									? "pill-err"
									: "pill-warn";
						const link = t.remoteUrl
							? ` · <a href="${escapeHtml(t.remoteUrl)}" target="_blank">View</a>`
							: "";
						const err = t.errorMessage
							? ` title="${escapeHtml(t.errorMessage)}"`
							: "";
						return `<span class="pill pill-yt"${err}>YT ${escapeHtml(t.accountHandle)} · <strong class="${statClass}">${escapeHtml(t.status)}</strong>${link}</span>`;
					})
					.join("");

				const catLabel =
					YOUTUBE_CATEGORIES.find((c) => c.id === String(p.categoryId || "27"))
						?.label || "Education";
				const isOverdue = p.targets.some(
					(t) =>
						t.status === "scheduled" &&
						new Date(t.scheduledAt).getTime() <= Date.now(),
				);
				const canPublish = p.targets.some(
					(t) => t.status === "scheduled" || t.status === "failed",
				);
				const firstRemoteTarget = p.targets.find((t) => t.remotePostId);
				return `
        <article class="post-card">
          <div class="card-top">
            <div>
              <strong>${escapeHtml(p.title)}</strong>
              <div class="muted">${escapeHtml(p.contentKind)} · ${escapeHtml(p.visibility)} · ${escapeHtml(catLabel.replace(" (Recommended)", ""))} · Scheduled: ${escapeHtml(when)}</div>
            </div>
            <div class="badges">
              ${isOverdue ? `<span class="pill pill-err">Past Schedule</span>` : ""}
              ${p.thumbnailDataUrl ? `<span class="pill pill-ok">1280×720 Thumb</span>` : ""}
              ${p.playlistUrl || p.playlistId ? `<span class="pill">Playlist</span>` : ""}
              ${firstRemoteTarget ? `<button class="btn btn-secondary btn-xs" data-opt-vid="${escapeHtml(firstRemoteTarget.remotePostId)}" data-opt-acc="${escapeHtml(firstRemoteTarget.accountId)}" type="button">Analyze &amp; Optimize</button>` : ""}
              ${canPublish ? `<button class="btn btn-primary btn-xs" data-publish-id="${escapeHtml(p.id)}" type="button">${isOverdue ? "Post Now" : "Publish Now"}</button>` : ""}
              ${isOverdue ? `<button class="btn btn-secondary btn-xs" data-reschedule-id="${escapeHtml(p.id)}" type="button">Reschedule</button>` : ""}
              <button class="btn btn-secondary btn-xs" data-duplicate-id="${escapeHtml(p.id)}" type="button">Duplicate</button>
              <button class="btn btn-secondary btn-xs" data-edit-id="${escapeHtml(p.id)}" type="button">Edit</button>
              <button class="btn btn-danger btn-xs" data-delete-post-id="${escapeHtml(p.id)}" type="button">Delete</button>
            </div>
          </div>
          ${p.caption ? `<p style="margin:0">${escapeHtml(p.caption)}</p>` : ""}
          <div class="target-pills">${targetBadges}</div>
        </article>
      `;
			})
			.join("") +
		renderPaginationHtml(
			"queue",
			paged.page,
			paged.totalPages,
			paged.totalItems,
		);
}

function renderCalendar() {
	const root = $("calendar-list");
	const scoped = filterPostsByAccount(state.posts, state.activeAccountId);
	if (!scoped.length) {
		root.innerHTML = `<div class="panel-card muted">Calendar is empty for this selection.</div>`;
		return;
	}
	const byDay = new Map();
	for (const p of scoped) {
		const day = new Date(p.scheduledAt).toLocaleDateString(undefined, {
			weekday: "short",
			month: "short",
			day: "numeric",
			year: "numeric",
		});
		if (!byDay.has(day)) byDay.set(day, []);
		byDay.get(day).push(p);
	}
	root.innerHTML = [...byDay.entries()]
		.map(
			([day, posts]) => `
    <div class="panel-card">
      <h3 style="margin-top:0">${escapeHtml(day)}</h3>
      <div class="card-stack">
        ${posts
					.map((p) => {
						const time = new Date(p.scheduledAt).toLocaleTimeString([], {
							hour: "2-digit",
							minute: "2-digit",
						});
						return `<div style="display:flex;justify-content:space-between;gap:8px;align-items:center">
              <div><strong>${escapeHtml(time)}</strong> · ${escapeHtml(p.title)} <span class="muted">(${p.targets.length} channel${p.targets.length === 1 ? "" : "s"})</span></div>
              <span class="pill">${escapeHtml(p.contentKind)}</span>
            </div>`;
					})
					.join("")}
      </div>
    </div>
  `,
		)
		.join("");
}

function renderMetrics() {
	const accountId = state.activeAccountId || "all";
	const scopedAccounts =
		accountId === "all"
			? state.accounts
			: state.accounts.filter((a) => a.id === accountId);
	const activeAccount = accountId === "all" ? null : scopedAccounts[0];

	$("metrics-scope-label").textContent = activeAccount
		? `Viewing: ${activeAccount.displayName} (${activeAccount.handle})`
		: `Showing all ${state.accounts.length} connected channel(s)`;

	const agg = aggregateAudienceMetrics(state.accounts, state.posts, accountId);
	$("metrics-summary-cards").innerHTML = `
    <div class="stat-card">
      <span class="stat-label">Subscribers</span>
      <strong class="stat-value">${escapeHtml(formatCompactNumber(agg.totalAudience))}</strong>
      <span class="stat-sub">${scopedAccounts.length} YouTube channel(s)</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">Total Channel Views</span>
      <strong class="stat-value">${escapeHtml(formatCompactNumber(agg.youtubeViews))}</strong>
      <span class="stat-sub">${agg.youtubeVideos} total videos</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">Engagement Rate</span>
      <strong class="stat-value accent-ok">${agg.engagementRate}%</strong>
      <span class="stat-sub">Likes + comments vs views</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">Avg Views / Video</span>
      <strong class="stat-value">${escapeHtml(formatCompactNumber(agg.avgViewsPerItem))}</strong>
      <span class="stat-sub">Across ${agg.recentItemCount} recent video(s)</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">Tracked Likes</span>
      <strong class="stat-value">${escapeHtml(formatCompactNumber(agg.trackedLikes))}</strong>
      <span class="stat-sub">Recent + scheduled videos</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">Tracked Comments</span>
      <strong class="stat-value">${escapeHtml(formatCompactNumber(agg.trackedComments))}</strong>
      <span class="stat-sub">Recent + scheduled videos</span>
    </div>
  `;

	const audienceItems = scopedAccounts
		.map((a) => ({
			label: `${a.displayName} (${a.handle})`,
			value: Number(a.followerCount || 0),
			platform: "youtube",
			valueText: `${formatCompactNumber(a.followerCount)} subs`,
		}))
		.sort((a, b) => b.value - a.value)
		.slice(0, 6);
	$("chart-audience").innerHTML = renderHorizontalBarList(audienceItems, {
		emptyText: "Connect a YouTube channel and tap Sync Live Metrics.",
	});

	$("chart-delivery").innerHTML = renderDonutStatusChart({
		scheduled: agg.scheduledCount,
		published: agg.publishedCount,
		failed: agg.failedCount,
	});

	const cadence = buildSevenDayCadence(state.posts, accountId);
	$("chart-cadence").innerHTML = renderCadenceBarChart(cadence);

	const topContent = buildTopContentSeries(
		state.accounts,
		state.posts,
		accountId,
	).map((item) => ({
		label: item.label,
		value: item.views > 0 ? item.views : item.engagement,
		platform: "youtube",
		valueText: `${formatCompactNumber(item.views)} views · ${formatCompactNumber(item.likes)} likes`,
	}));
	$("chart-top-content").innerHTML = renderHorizontalBarList(topContent, {
		emptyText: "Sync Live Metrics or publish videos to rank content.",
	});

	const refreshBtn = $("refresh-metrics-btn");
	const activeScoped = scopedAccounts.filter((a) => a.active);
	if (refreshBtn && !refreshBtn.disabled) {
		const allExpired =
			activeScoped.length > 0 && activeScoped.every((a) => isTokenExpired(a));
		refreshBtn.textContent = allExpired
			? "Reconnect & Sync Metrics"
			: "Sync Live Metrics";
	}

	const accRoot = $("metrics-accounts-list");
	if (!scopedAccounts.length) {
		accRoot.innerHTML = `<div class="panel-card muted">Connect YouTube channels to view free channel &amp; video metrics.</div>`;
	} else {
		accRoot.innerHTML = scopedAccounts
			.map((a) => {
				const expired = isTokenExpired(a);
				const synced = a.lastSyncedAt
					? `Synced ${new Date(a.lastSyncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
					: "Not synced yet";
				return `
          <div class="panel-card" style="margin-bottom:0">
            <div class="card-top">
              <div>
                <strong>${escapeHtml(a.displayName)}</strong> <span class="muted">${escapeHtml(a.handle)}</span>
                <div class="muted" style="margin-top:4px">
                  <strong>${escapeHtml(formatCompactNumber(a.followerCount))}</strong> subscribers ·
                  <strong>${escapeHtml(formatCompactNumber(a.mediaCount))}</strong> videos ·
                  <strong>${escapeHtml(formatCompactNumber(a.totalViews))}</strong> views
                </div>
              </div>
              <div class="badges">
                <span class="pill pill-yt">YOUTUBE</span>
                ${expired ? `<span class="pill pill-err">Token Expired</span>` : ""}
                <span class="muted" style="font-size:0.76rem">${escapeHtml(synced)}</span>
                ${expired ? `<button class="btn btn-primary btn-xs" data-metrics-reconnect="youtube" type="button">Reconnect</button>` : ""}
              </div>
            </div>
          </div>
        `;
			})
			.join("");
	}

	const postRoot = $("metrics-posts-list");
	const contentRows = [];
	const seenVideoIds = new Set();
	for (const a of scopedAccounts) {
		for (const item of a.recentItems || []) {
			if (item.id) seenVideoIds.add(item.id);
			contentRows.push({
				videoId: item.id || "",
				accountId: a.id,
				title: item.title,
				subtitle: `YOUTUBE ${a.handle}`,
				views: item.views || 0,
				likes: item.likes || 0,
				comments: item.comments || 0,
				url: item.url || "",
			});
		}
	}
	for (const p of filterPostsByAccount(state.posts, accountId)) {
		for (const t of p.targets || []) {
			if (t.status === "published") {
				if (t.remotePostId && seenVideoIds.has(t.remotePostId)) continue;
				if (t.remotePostId) seenVideoIds.add(t.remotePostId);
				const m = t.metrics || {};
				contentRows.push({
					videoId: t.remotePostId || "",
					accountId: t.accountId,
					title: p.title,
					subtitle: `YOUTUBE ${t.accountHandle} (Scheduled)`,
					views: m.views || 0,
					likes: m.likes || 0,
					comments: m.comments || 0,
					url: t.remoteUrl || "",
				});
			}
		}
	}

	if (!contentRows.length) {
		postRoot.innerHTML = `<div class="panel-card muted">No recent or published videos yet. Tap <strong>Sync Live Metrics</strong> to fetch your latest uploads.</div>`;
	} else {
		const hasMoreRemote = scopedAccounts.some(
			(a) =>
				a.active &&
				(Boolean(a.uploadsNextPageToken) ||
					(!a.uploadsPlaylistId &&
						Number(a.mediaCount || 0) > (a.recentItems || []).length)),
		);
		const totalKnown = Math.max(
			contentRows.length,
			scopedAccounts.reduce(
				(s, a) => s + Number(a.uploadsTotalCount || a.mediaCount || 0),
				0,
			),
		);
		const pagedRows = paginateList(contentRows, state.metricsPage, PAGE_SIZE);
		state.metricsPage = pagedRows.page;
		postRoot.innerHTML =
			pagedRows.items
				.map(
					(row) => `
          <div class="panel-card content-row" style="margin-bottom:0">
            <div class="content-title" title="${escapeHtml(row.title)}">${escapeHtml(row.title)}</div>
            <div class="content-meta-row">
              <div class="muted">${escapeHtml(row.subtitle)}${row.url ? ` · <a href="${escapeHtml(row.url)}" target="_blank" rel="noopener">Open</a>` : ""}</div>
              <div class="badges">
                <span class="pill">${escapeHtml(formatCompactNumber(row.views))} views</span>
                <span class="pill pill-ok">${escapeHtml(formatCompactNumber(row.likes))} likes</span>
                <span class="pill">${escapeHtml(formatCompactNumber(row.comments))} comments</span>
                ${row.videoId ? `<button class="btn btn-primary btn-xs" data-opt-vid="${escapeHtml(row.videoId)}" data-opt-acc="${escapeHtml(row.accountId)}" type="button">Analyze &amp; Optimize</button>` : ""}
              </div>
            </div>
          </div>
        `,
				)
				.join("") +
			renderPaginationHtml(
				"metrics",
				pagedRows.page,
				pagedRows.totalPages,
				pagedRows.totalItems,
				{
					hasMoreRemote,
					totalKnown,
				},
			);
	}
}

function renderAccounts() {
	const root = $("accounts-list");
	const q = state.accountSearch.toLowerCase();
	const list = state.accounts.filter(
		(a) =>
			!q ||
			a.handle.toLowerCase().includes(q) ||
			a.displayName.toLowerCase().includes(q),
	);

	if (!list.length) {
		root.innerHTML = `<div class="panel-card muted">No matching channels. Tap Sign in with Google (YouTube) above.</div>`;
		return;
	}

	root.innerHTML = list
		.map((a) => {
			const expired = isTokenExpired(a);
			const missing = a.missingPermissions || [];
			const permBadge =
				a.authMode === "oauth"
					? missing.length
						? `<span class="pill pill-err">⚠️ Missing ${missing.length} permission(s)</span>`
						: `<span class="pill pill-ok">Permissions OK</span>`
					: "";
			const missingLine = missing.length
				? `<div class="muted" style="color:#fda4af;margin-top:6px">Missing: ${escapeHtml(missing.map((m) => m.label || m.scope).join(", "))}</div>`
				: "";
			return `
      <article class="account-card">
        <div class="card-top">
          <div>
            <strong>${escapeHtml(a.displayName)}</strong> <span class="muted">${escapeHtml(a.handle)}</span>
            <div class="badges" style="margin-top:6px">
              <span class="pill pill-yt">YOUTUBE</span>
              <span class="pill">${escapeHtml(a.authMode)}</span>
              <span class="pill ${a.active ? "pill-ok" : "pill-warn"}">${a.active ? "Active" : "Paused"}</span>
              ${a.hasToken ? `<span class="pill pill-ok">Encrypted</span>` : ""}
              ${permBadge}
              ${expired ? `<span class="pill pill-err">Token Expired</span>` : ""}
            </div>
            ${missingLine}
          </div>
          <div class="badges">
            ${missing.length ? `<button class="btn btn-primary btn-xs" data-fix-perm="youtube" type="button">Fix Permissions</button>` : ""}
            ${expired ? `<button class="btn btn-primary btn-xs" data-reconnect="youtube" type="button">Reconnect</button>` : ""}
            <button class="btn btn-secondary btn-xs" data-toggle-acc="${escapeHtml(a.id)}" data-next-active="${!a.active}" type="button">${a.active ? "Pause" : "Resume"}</button>
            <button class="btn btn-danger btn-xs" data-delete-acc="${escapeHtml(a.id)}" type="button">Disconnect</button>
          </div>
        </div>
      </article>
    `;
		})
		.join("");
}

function renderTargetPicker() {
	const root = $("target-picker");
	const q = state.targetSearch.toLowerCase();
	const visible = state.accounts.filter(
		(a) =>
			!q ||
			a.handle.toLowerCase().includes(q) ||
			a.displayName.toLowerCase().includes(q),
	);

	if (!visible.length) {
		root.innerHTML = `<div class="muted">Connect at least one YouTube channel in the Accounts tab first.</div>`;
		updateComposePermissionWarning();
		return;
	}

	root.innerHTML = visible
		.map((a) => {
			const checked = state.selectedAccountIds.has(a.id);
			const missingCount = (a.missingPermissions || []).length;
			return `
      <label class="target-option ${checked ? "selected" : ""}">
        <input type="checkbox" value="${escapeHtml(a.id)}" ${checked ? "checked" : ""} />
        <div>
          <div style="font-weight:600;font-size:0.88rem">${escapeHtml(a.displayName)}</div>
          <div class="muted" style="font-size:0.76rem">YOUTUBE · ${escapeHtml(a.handle)}${missingCount ? ` · <span style="color:#fda4af">⚠️ Missing ${missingCount} permission(s)</span>` : ""}</div>
        </div>
      </label>
    `;
		})
		.join("");
	updateComposePermissionWarning();
}

function updateComposePermissionWarning() {
	const box = $("compose-perm-warning");
	const selectedWithMissing = state.accounts.filter(
		(a) =>
			state.selectedAccountIds.has(a.id) &&
			(a.missingPermissions || []).length > 0,
	);
	if (!selectedWithMissing.length) {
		box.innerHTML = "";
		box.classList.add("hidden");
		return;
	}
	const details = selectedWithMissing
		.map(
			(a) =>
				`${a.handle} (${a.missingPermissions.map((m) => m.label).join(", ")})`,
		)
		.join("; ");
	box.classList.remove("hidden");
	box.innerHTML = `
    <div>
      <strong>⚠️ Missing permissions on selected channel(s):</strong>
      <span>${escapeHtml(details)}</span>
    </div>
    <button class="btn btn-primary btn-xs" id="compose-fix-perm-btn" type="button">Grant Permissions</button>
  `;
	$("compose-fix-perm-btn")?.addEventListener("click", startYouTubeOAuth);
}

async function loadPostIntoCompose(
	postId,
	asDuplicate = false,
	{ reschedule = false } = {},
) {
	const post = state.posts.find((p) => p.id === postId);
	if (!post) return;
	$("edit-post-id").value = asDuplicate ? "" : post.id;
	$("compose-heading").textContent = asDuplicate
		? "Duplicate & Schedule Video"
		: reschedule
			? "Reschedule Overdue Video"
			: "Edit Scheduled Video";
	$("compose-reset-btn").classList.remove("hidden");
	$("save-schedule-btn").textContent = asDuplicate
		? "Schedule Video"
		: reschedule
			? "Save New Schedule"
			: "Save Changes";
	$("post-title").value = asDuplicate ? `${post.title} (Copy)` : post.title;
	$("post-caption").value = post.caption;
	$("post-kind").value = post.contentKind === "short" ? "short" : "video";
	$("post-category").value = String(post.categoryId || "27");
	$("post-visibility").value = post.visibility;
	const postPlaylistIds = [
		...(post.playlistIds || []),
		...(post.playlists || []).map((pl) => pl?.id).filter(Boolean),
		post.playlistId || "",
	].filter(Boolean);
	state.composePlaylistIds = new Set(postPlaylistIds);
	$("post-playlist-url").value = postPlaylistIds.length
		? ""
		: post.playlistUrl || "";
	state.autoMetaSnapshot = {};
	state.composeKindTouched = true;
	state.composeCategoryTouched = true;
	renderPlaylistsSelect();
	$("thumb-theme").value = post.thumbnailTheme || "indigo";
	$("thumb-style").value = post.thumbnailStyle || "proof-card";
	$("thumb-hook").value = post.thumbnailHook || "";
	$("thumb-badge").value = post.thumbnailBadge || "";
	if ($("post-caption-srt")) {
		$("post-caption-srt").value = post.captionSrt || "";
		$("ai-captions-details")?.classList.toggle("hidden", !post.captionSrt);
	}
	renderNicheGuidance(false);
	setThumbnailDataUrl(post.thumbnailDataUrl || "");
	$("post-tags").value = (post.tags || []).join(", ");
	$("post-media-asset-id").value = post.mediaAssetId || "";
	$("post-media-url").value = post.mediaUrl || "";
	$("post-scheduled-at").value =
		asDuplicate || reschedule
			? toLocalInputValue()
			: toLocalInputValue(post.scheduledAt);
	state.selectedAccountIds = new Set(post.targets.map((t) => t.accountId));
	state.attachedVideoBlob = null;
	state.lastAnalysis = null;
	clearMediaPreview();
	if (post.mediaAssetId) {
		const media = await store.getMediaBlob(post.mediaAssetId);
		if (media?.blob) {
			state.attachedVideoBlob = media.blob;
			showMediaPreview(media.blob, media.filename);
			refreshVideoEstimate(media.blob);
		}
	} else {
		refreshVideoEstimate(null);
	}
	renderAnalysisOutput(null);
	updateComposeCounters();
	renderTargetPicker();
	switchTab("compose");
}

function resetComposeForm() {
	$("compose-form").reset();
	$("edit-post-id").value = "";
	$("post-media-asset-id").value = "";
	$("upload-status").textContent = "";
	$("post-category").value = "27";
	renderNicheGuidance(true);
	if ($("post-caption-srt")) $("post-caption-srt").value = "";
	$("ai-captions-details")?.classList.add("hidden");
	state.attachedVideoBlob = null;
	state.attachedFileName = "";
	state.composePlaylistIds = new Set();
	state.autoMetaSnapshot = {};
	state.composeKindTouched = false;
	state.composeCategoryTouched = false;
	state.lastAutoMetadata = null;
	state.lastAnalysis = null;
	state.transcriptText = "";
	state.skipTranscriptUpload = false;
	$("new-playlist-form")?.classList.add("hidden");
	if ($("new-playlist-title")) $("new-playlist-title").value = "";
	renderAutoMetaStatus(null, false);
	refreshVideoEstimate(null);
	renderAnalysisOutput(null);
	setThumbnailDataUrl("");
	clearMediaPreview();
	$("compose-heading").textContent = "Schedule YouTube Video";
	$("compose-reset-btn").classList.add("hidden");
	$("save-schedule-btn").textContent = "Schedule Video";
	$("post-scheduled-at").value = toLocalInputValue();
	try {
		const savedPl = localStorage.getItem("cs_last_playlist_url") || "";
		if (savedPl) $("post-playlist-url").value = savedPl;
	} catch {}
	renderPlaylistsSelect();
	state.selectedAccountIds.clear();
	updateComposeCounters();
	renderTargetPicker();
}

async function executeTargets(
	post,
	targetFilterFn,
	{ useNativeYouTubeSchedule = false } = {},
) {
	for (const target of post.targets) {
		if (!targetFilterFn(target)) continue;
		await store.updateTargetState(post.id, target.id, {
			status: "publishing",
			errorMessage: null,
		});
		try {
			const outcome = await publishTarget(post, target, {
				useNativeYouTubeSchedule,
			});
			await store.updateTargetState(post.id, target.id, {
				status: "published",
				publishedAt: new Date().toISOString(),
				remotePostId: outcome.remotePostId,
				remoteUrl: outcome.remoteUrl,
				errorMessage: outcome.warning || null,
			});
			if (outcome.warning) showToast(outcome.warning, true);
		} catch (err) {
			await store.updateTargetState(post.id, target.id, {
				status: "failed",
				errorMessage: err.message,
			});
		}
	}
}

async function runForegroundScheduler() {
	if (state.schedulerBusy || !navigator.onLine) return;
	state.schedulerBusy = true;
	try {
		const nowMs = Date.now();
		const posts = await store.listPosts();
		const { dueNow, overdue } = findOverdueScheduledPosts(posts, nowMs);
		let touched = false;
		for (const { post, targets } of dueNow) {
			touched = true;
			const dueIds = new Set(targets.map((t) => t.id));
			await executeTargets(post, (t) => dueIds.has(t.id), {
				useNativeYouTubeSchedule: false,
			});
		}
		if (touched) {
			await refreshAll();
		} else if (overdue.length) {
			state.posts = posts;
			renderOverdueAlert();
		}
	} finally {
		state.schedulerBusy = false;
	}
}

async function submitPost(publishImmediately) {
	const editId = $("edit-post-id").value;
	const accountIds = [...state.selectedAccountIds];
	if (!accountIds.length) {
		showToast("Select at least one connected channel", true);
		return;
	}
	const rawDt = $("post-scheduled-at").value;
	const scheduledAt = rawDt
		? new Date(rawDt).toISOString()
		: new Date().toISOString();
	if (
		!$("post-title").value.trim() ||
		!$("post-caption").value.trim() ||
		!$("post-tags").value.trim()
	) {
		applyAutoComposeMetadata({ force: true });
	}
	const tags = $("post-tags")
		.value.split(",")
		.map((s) => s.trim())
		.filter(Boolean);

	const title = $("post-title").value.trim();
	const contentKind = $("post-kind").value;
	const theme = $("thumb-theme").value || "indigo";
	const thumbStyle = $("thumb-style")?.value || "proof-card";
	const categoryId = $("post-category").value || "27";
	let thumbnailDataUrl = $("post-thumbnail-data").value;
	// Ensure thumbnail exists for new video uploads
	if (!thumbnailDataUrl) {
		const titleInput = $("post-title").value.trim();
		if (titleInput) {
			thumbnailDataUrl = await generateComposeThumbnail();
		} else {
			showToast("Add a video title first to generate a thumbnail", true);
		}
	}
	const playlists = getSelectedPlaylists();
	const playlistId = playlists[0]?.id || "";
	const playlistUrl = playlists[0]?.url || "";
	const playlistTitle = playlists[0]?.title || "";
	const playlistIds = playlists.map((p) => p.id);
	try {
		if (playlistUrl) localStorage.setItem("cs_last_playlist_url", playlistUrl);
	} catch {}

	const payload = {
		title,
		caption: $("post-caption").value,
		tags,
		contentKind,
		categoryId,
		visibility: $("post-visibility").value,
		playlistId,
		playlistUrl,
		playlistTitle,
		playlistIds,
		playlists,
		thumbnailDataUrl,
		thumbnailTheme: theme,
		thumbnailStyle: thumbStyle,
		thumbnailHook: $("thumb-hook")?.value.trim() || "",
		thumbnailBadge: $("thumb-badge")?.value.trim() || "",
		captionSrt: $("skip-transcript-upload")?.checked
			? ""
			: $("post-caption-srt")?.value.trim() || "",
		mediaAssetId: $("post-media-asset-id").value || null,
		mediaUrl: $("post-media-url").value.trim() || null,
		scheduledAt,
		accountIds,
	};

	let post;
	if (editId) {
		post = await store.updatePost(editId, payload);
		showToast("Scheduled video updated");
	} else {
		post = await store.createPost(payload);
		showToast(
			publishImmediately
				? "Publishing to selected channels..."
				: "Video scheduled",
		);
	}

	const useNativeYt = $("yt-native-schedule").checked && !publishImmediately;
	if (!navigator.onLine) {
		showToast("Saved offline — will wait until back online");
	} else if (publishImmediately) {
		await executeTargets(post, () => true, { useNativeYouTubeSchedule: false });
	} else if (useNativeYt) {
		const ytOAuthIds = new Set();
		for (const t of post.targets) {
			const acc = await store.getAccount(t.accountId);
			if (acc?.platform === "youtube") ytOAuthIds.add(t.id);
		}
		if (ytOAuthIds.size) {
			await executeTargets(post, (t) => ytOAuthIds.has(t.id), {
				useNativeYouTubeSchedule: true,
			});
		}
	}

	resetComposeForm();
	await refreshAll();
	switchTab("queue");
}

function startYouTubeOAuth({
	reconnect = false,
	returnTab = null,
	autoSync = false,
} = {}) {
	try {
		const appBase = new URL(".", location.href).href.replace(/\/$/, "");
		try {
			localStorage.setItem(
				"cs_oauth_return_tab",
				returnTab || state.currentTab || "accounts",
			);
			if (autoSync) localStorage.setItem("cs_oauth_auto_sync", "1");
			else localStorage.removeItem("cs_oauth_auto_sync");
		} catch {}
		const url = buildOAuthPopupUrl("youtube", state.settings || {}, appBase, {
			reconnect,
		});
		window.location.assign(url);
	} catch (err) {
		showToast(err.message, true);
	}
}

async function syncMetricsNow() {
	const btn = $("refresh-metrics-btn");
	btn.disabled = true;
	btn.textContent = "Syncing...";
	try {
		const [accRes, postCount] = await Promise.all([
			refreshAllAccountMetrics(state.activeAccountId),
			refreshPublishedPostMetrics(state.activeAccountId),
		]);
		await refreshAll();
		if (accRes.expiredAccounts?.length && !accRes.updated.length) {
			showToast(
				"Google session expired (1h limit) — tap Reconnect to refresh metrics",
				true,
			);
		} else if (accRes.errors.length) {
			showToast(
				`Synced ${accRes.updated.length} channel(s); ${accRes.errors[0]}`,
				true,
			);
		} else {
			showToast(
				`Synced ${accRes.updated.length} channel(s) & ${postCount} published video(s)`,
			);
		}
	} catch (err) {
		showToast(err.message, true);
	} finally {
		btn.disabled = false;
		renderMetrics();
	}
}

function setOptimizerThumbnail(dataUrl) {
	const clean = String(dataUrl || "").trim();
	$("opt-thumbnail-data").value = clean;
	const wrap = $("opt-thumb-previews");
	const img = $("opt-thumb-preview");
	const squint = $("opt-thumb-squint");
	const clearBtn = $("opt-clear-thumb-btn");
	if (clean) {
		img.src = clean;
		if (squint) squint.src = clean;
		wrap?.classList.remove("hidden");
		clearBtn?.classList.remove("hidden");
	} else {
		img.removeAttribute("src");
		squint?.removeAttribute("src");
		wrap?.classList.add("hidden");
		clearBtn?.classList.add("hidden");
	}
	syncThumbnailDimensionUi("opt", $("opt-kind")?.value || "video");
}

function getOptimizerThumbnailOptions() {
	const title =
		$("opt-title").value.trim() ||
		state.opt.videoData?.title ||
		"YouTube Video";
	const activeAnalysis = state.opt.localAnalysis
		? {
				...state.opt.localAnalysis,
				frameComposition:
					state.opt.selectedFrameComposition ||
					state.opt.localAnalysis.frameComposition,
			}
		: null;
	const optBlurAmount = Number($("opt-thumb-blur-level")?.value ?? 14);
	return {
		title,
		hookText: $("opt-thumb-hook")?.value.trim() || "",
		badge: $("opt-thumb-badge")?.value.trim() || "",
		style: $("opt-thumb-style")?.value || "proof-card",
		theme: $("opt-thumb-theme")?.value || "indigo",
		categoryId: $("opt-category")?.value || "27",
		contentKind: $("opt-kind")?.value || "video",
		frameDataUrl: state.opt.selectedFrameUrl || "",
		blurBg: optBlurAmount > 0,
		blurAmount: optBlurAmount,
		fontId: $("opt-thumb-font")?.value || "montserrat",
		fontScale: Number($("opt-thumb-font-scale")?.value || 1),
		textStyle: $("opt-thumb-text-style")?.value || "editorial-glow",
		analysis: activeAnalysis,
		transcriptText: state.opt.transcriptText,
	};
}

async function generateOptimizerThumbnail() {
	const dataUrl = await generateCustomThumbnailDataUrl(
		getOptimizerThumbnailOptions(),
	);
	setOptimizerThumbnail(dataUrl);
	return dataUrl;
}

async function generateOptimizerThumbnailVariations(options = {}) {
	const variants = await generateThumbnailVariations(
		getOptimizerThumbnailOptions(),
		options,
	);
	state.opt.variants = variants;
	if (variants[0]) setOptimizerThumbnail(variants[0].dataUrl);
	renderThumbnailVariantsStrip({
		wrapEl: $("opt-thumb-variants-wrap"),
		stripEl: $("opt-thumb-variants-strip"),
		variants,
		selectedUrl: $("opt-thumbnail-data")?.value || "",
	});
	return variants;
}

async function applyOptimizerAnalysis(a) {
	state.opt.localAnalysis = a;
	state.opt.selectedFrameUrl = a.bestFrameDataUrl || "";
	state.opt.selectedFrameComposition = a.frameComposition || null;
	renderFramePickerStrip({
		wrapEl: $("opt-thumb-frame-picker-wrap"),
		stripEl: $("opt-thumb-frame-strip"),
		frames: a.sampledFrames || [],
		selectedUrl: state.opt.selectedFrameUrl,
	});
	if (a.voiceCoveragePct !== undefined) {
		$("opt-ai-status").textContent =
			`Voice ${a.voiceCoveragePct}% · ${a.estimatedWpm} WPM · ${a.rmsDb} dBFS (${a.elapsedSec}s)`;
	}
	renderThumbnailRecommendations({
		barEl: $("opt-thumb-rec-bar"),
		hookInput: $("opt-thumb-hook"),
		badgeInput: $("opt-thumb-badge"),
		styleSelect: $("opt-thumb-style"),
		themeSelect: $("opt-thumb-theme"),
		title: $("opt-title").value,
		categoryId: $("opt-category").value,
		contentKind: $("opt-kind")?.value || "video",
		hasFrame: Boolean(state.opt.selectedFrameUrl),
		analysis: a,
		transcriptText: state.opt.transcriptText,
		applyDefaults: true,
	});
	refreshOptimizerAudit();
	const tracker = currentOptTracker;
	if (tracker) {
		tracker.update({
			stage: "metadata",
			state: "active",
			message: "Updating description & metadata...",
			detail: "Applying auto metadata",
		});
	}
	// The optimizer applies its description through renderThumbnailRecommendations
	// and the existing metadata flow; reflect the stage once analysis is applied.
	if (tracker) {
		tracker.update({
			stage: "metadata",
			state: "done",
			done: 1,
			total: 1,
			remaining: 0,
			percent: 100,
			message: "Description & metadata complete",
			detail: "Metadata applied",
		});
	}
	if (tracker) {
		tracker.update({
			stage: "thumbnails",
			state: "active",
			done: 0,
			total: 5,
			remaining: 5,
			message: "Generating thumbnail variants...",
			detail: "Creating 5 design variants",
		});
	}
	await generateOptimizerThumbnailVariations({
		onProgress: (ev) => {
			const t = currentOptTracker;
			if (t) t.update({ stage: "thumbnails", done: ev.done, total: ev.total, state: "active", message: ev.message, detail: ev.detail });
		},
		signal: currentOptAbort?.signal,
	});
	if (tracker) {
		tracker.update({
			stage: "thumbnails",
			state: "done",
			done: 5,
			total: 5,
			remaining: 0,
			percent: 100,
			message: "Thumbnail variants complete",
			detail: "5 variants ready",
		});
	}
}

async function applyOptimizerSrt(a, aiRes) {
	state.opt.transcriptText = aiRes.text;
	$("opt-caption-srt").value = aiRes.srt;
	$("opt-caption-srt").classList.remove("hidden");
	$("opt-download-srt-btn")?.classList.remove("hidden");
	if (aiRes.wordCount) {
		$("opt-ai-status").textContent =
			`AI transcribed ${aiRes.wordCount} words (${aiRes.realWpm} WPM · ${aiRes.engineShort || aiRes.engine}) in ${aiRes.elapsedSec}s`;
	}
	renderThumbnailRecommendations({
		barEl: $("opt-thumb-rec-bar"),
		hookInput: $("opt-thumb-hook"),
		badgeInput: $("opt-thumb-badge"),
		styleSelect: $("opt-thumb-style"),
		themeSelect: $("opt-thumb-theme"),
		title: $("opt-title").value,
		categoryId: $("opt-category").value,
		contentKind: $("opt-kind")?.value || "video",
		hasFrame: Boolean(state.opt.selectedFrameUrl),
		analysis: a,
		transcriptText: aiRes.text,
		applyDefaults: true,
	});
	refreshOptimizerAudit();
	const tracker = currentOptTracker;
	if (tracker) {
		tracker.update({
			stage: "metadata",
			state: "active",
			message: "Updating description & metadata...",
			detail: "Applying auto metadata from transcript",
		});
	}
	if (tracker) {
		tracker.update({
			stage: "metadata",
			state: "done",
			done: 1,
			total: 1,
			remaining: 0,
			percent: 100,
			message: "Description & metadata complete",
			detail: "Metadata updated from transcript",
		});
	}
	if (tracker) {
		tracker.update({
			stage: "thumbnails",
			state: "active",
			done: 0,
			total: 5,
			remaining: 5,
			message: "Generating thumbnail variants...",
			detail: "Creating 5 design variants",
		});
	}
	await generateOptimizerThumbnailVariations({
		onProgress: (ev) => {
			const t = currentOptTracker;
			if (t) t.update({ stage: "thumbnails", done: ev.done, total: ev.total, state: "active", message: ev.message, detail: ev.detail });
		},
		signal: currentOptAbort?.signal,
	});
	if (tracker) {
		tracker.update({
			stage: "thumbnails",
			state: "done",
			done: 5,
			total: 5,
			remaining: 0,
			percent: 100,
			message: "Thumbnail variants complete",
			detail: "5 variants ready",
		});
	}
}

async function runOptimizerScan(file, runSrt) {
	$("opt-ai-status").textContent = "Scanning frames & voice...";
	const tracker = createProgressTracker({
		panel: $("opt-progress"),
		bar: $("opt-progress-bar"),
		pct: $("opt-progress-pct"),
		cancelBtn: $("opt-cancel-btn"),
	});
	currentOptTracker = tracker;
	tracker.start();
	const controller = new AbortController();
	tracker.setAbortController(controller);
	currentOptAbort = controller;
	const setProgress = (msg) => {
		const text = typeof msg === "string" ? msg : msg?.message || "";
		$("opt-ai-status").textContent = text;
		tracker.update(msg);
	};
	try {
		const { analysis, aiRes } = await runAutoVideoAndSrtPipeline({
			blob: file,
			contentKind: $("opt-kind")?.value || "video",
			autoSrt: runSrt,
			speechModel: getSelectedSpeechModelId(),
			signal: controller.signal,
			onProgress: setProgress,
			onAnalysisDone: (a) => applyOptimizerAnalysis(a),
			onSrtDone: (a, res) => applyOptimizerSrt(a, res),
			onSrtFailed: (err) => {
				$("opt-ai-status").textContent =
					`Scan done · .srt skipped (${err.message})`;
			},
		});
		if (aiRes) {
			showToast(
				`Local .srt captions & AI-styled thumbnail ready (${aiRes.elapsedSec}s · ${aiRes.engineShort || aiRes.engine})`,
			);
		} else if (!runSrt) {
			showToast(
				`Voice & ${analysis.sampledFrames?.length || 1} screens scanned (${analysis.elapsedSec}s)`,
			);
		}
	} catch (err) {
		if (err?.name === "AbortError") {
			tracker.finish();
			$("opt-ai-status").textContent = "Cancelled";
			return;
		}
		$("opt-ai-status").textContent = err.message;
		showToast(err.message, true);
	} finally {
		currentOptTracker = null;
		currentOptAbort = null;
		tracker.finish();
	}
}

async function fetchUploadedVideoAssets(accountId, videoId, videoData, durSec) {
	const studioLink = $("opt-studio-dl-link");
	if (studioLink && videoId) {
		studioLink.href = `https://studio.youtube.com/video/${encodeURIComponent(videoId)}/edit`;
		studioLink.classList.remove("hidden");
	}

	// 1. If this video was uploaded via Creator Studio on this device, load its local Blob automatically
	const matchedPost = state.posts.find(
		(p) =>
			p.mediaAssetId &&
			(p.targets || []).some((t) => t.remotePostId === videoId),
	);
	if (matchedPost?.mediaAssetId) {
		try {
			const media = await store.getMedia(matchedPost.mediaAssetId);
			if (media?.blob) {
				state.opt.localBlob = media.blob;
				$("opt-analyze-voice-btn")?.classList.remove("hidden");
				$("opt-transcribe-ai-btn")?.classList.remove("hidden");
				$("opt-ai-status").textContent =
					`Found saved local video (${media.filename}) — running full scan...`;
				await runOptimizerScan(media.blob, true);
				return;
			}
		} catch {}
	}

	// 2. Otherwise fetch public YouTube keyframes (CORS enabled) + YouTube Captions API .srt track in parallel
	$("opt-ai-status").textContent =
		"Fetching YouTube video shots & captions (.srt)...";
	const [frameScan, capRes] = await Promise.all([
		scoreRemoteImageFrames(
			getYouTubeKeyframeCandidates(videoId, durSec),
			durSec,
		),
		fetchYouTubeVideoCaptionSrt(accountId, videoId),
	]);

	let resolvedSrt = capRes?.srt || "";
	let statusNotes = [];
	if (frameScan.sampledFrames?.length) {
		statusNotes.push(`Found ${frameScan.sampledFrames.length} YT video shots`);
	}
	if (resolvedSrt) {
		state.opt.transcriptText = srtToPlainText(resolvedSrt);
		$("opt-caption-srt").value = resolvedSrt;
		$("opt-caption-srt").classList.remove("hidden");
		$("opt-download-srt-btn")?.classList.remove("hidden");
		statusNotes.push(
			`Loaded ${capRes.language || ""} .srt captions from YouTube`,
		);
	} else {
		const draftSrt = buildDraftSrtFromText(
			videoData?.description || "",
			durSec,
			videoData?.title || "",
		);
		if (draftSrt) {
			resolvedSrt = draftSrt;
			state.opt.transcriptText = srtToPlainText(draftSrt);
			$("opt-caption-srt").value = draftSrt;
			$("opt-caption-srt").classList.remove("hidden");
			$("opt-download-srt-btn")?.classList.remove("hidden");
			statusNotes.push(
				"Draft .srt built from chapters/notes (attach MP4 for Whisper voice .srt)",
			);
		} else {
			statusNotes.push(
				"Download MP4 from YT Studio to scan 12 shots & Whisper .srt",
			);
		}
	}

	$("opt-ai-status").textContent = statusNotes.join(" · ");
	await applyOptimizerAnalysis({
		durationSec: durSec,
		avgBrightness: frameScan.avgBrightness,
		avgContrast: frameScan.avgContrast,
		bestFrameDataUrl: frameScan.bestFrameDataUrl,
		sampledFrames: frameScan.sampledFrames,
		frameComposition: frameScan.frameComposition,
	});
}

function renderOptimizerPlaylistsGrid() {
	const grid = $("opt-playlists-grid");
	if (!grid) return;
	if (!state.opt.playlists.length) {
		grid.innerHTML = `<div class="muted" style="font-size:0.78rem">No playlists found on this channel yet.</div>`;
		return;
	}
	grid.innerHTML = state.opt.playlists
		.map((pl) => {
			const checked = state.opt.selectedPlaylistIds.has(pl.id);
			const isMember = state.opt.memberPlaylistIds.has(pl.id);
			return `
        <label class="target-option ${checked ? "selected" : ""}">
          <input type="checkbox" value="${escapeHtml(pl.id)}" ${checked ? "checked" : ""} />
          <div>
            <div style="font-weight:600;font-size:0.82rem">${escapeHtml(pl.title)}</div>
            <div class="muted" style="font-size:0.72rem">${pl.itemCount} videos${isMember ? " · In Playlist ✓" : ""}</div>
          </div>
        </label>
      `;
		})
		.join("");
}

function refreshOptimizerAudit() {
	const v = state.opt.videoData || {};
	const memberPlaylists = state.opt.playlists.filter((p) =>
		state.opt.selectedPlaylistIds.has(p.id),
	);
	const audit = analyzePublishedVideoAudit({
		title: $("opt-title").value,
		description: $("opt-description").value,
		tags: $("opt-tags")
			.value.split(",")
			.map((s) => s.trim())
			.filter(Boolean),
		categoryId: $("opt-category").value,
		durationIso: v.durationIso || "",
		captionEnabled:
			v.captionEnabled || Boolean($("opt-caption-srt")?.value.trim()),
		views: v.views || 0,
		likes: v.likes || 0,
		comments: v.comments || 0,
		memberPlaylists,
		hasCustomThumbnail:
			Boolean($("opt-thumbnail-data")?.value) || Boolean(v.hasCustomThumbnail),
	});

	const pill = $("opt-health-pill");
	if (pill) {
		pill.textContent = `Reach Score: ${audit.healthScore}% (${audit.passedChecks}/${audit.totalChecks})`;
		pill.className = `pill ${audit.healthScore >= 80 ? "pill-ok" : audit.healthScore >= 50 ? "pill-warn" : "pill-err"}`;
	}

	const row = $("opt-metrics-row");
	if (row) {
		const stats = [
			{ label: "Duration", val: `${audit.durationSec}s` },
			{ label: "Like / View", val: `${audit.likeRatePct}%` },
			{
				label: "Captions",
				val:
					v.captionEnabled || $("opt-caption-srt")?.value.trim()
						? "Yes"
						: "Missing",
			},
			{
				label: "Member Playlists",
				val: `${state.opt.memberPlaylistIds.size} detected`,
			},
		];
		row.innerHTML = stats
			.map(
				(s) =>
					`<div class="ai-stat"><span class="muted">${escapeHtml(s.label)}</span><strong>${escapeHtml(s.val)}</strong></div>`,
			)
			.join("");
	}

	const combinedSuggestions = [
		...audit.suggestions,
		...(state.opt.localAnalysis?.suggestions || []),
	];
	$("opt-suggestions-list").innerHTML = combinedSuggestions.length
		? combinedSuggestions.map((s) => `<li>${escapeHtml(s)}</li>`).join("")
		: `<li>All metadata, thumbnail, category, and playlist checks look strong.</li>`;

	renderTagSuggestBar({
		tagsInput: $("opt-tags"),
		container: $("opt-suggested-tags"),
		addAllBtn: $("opt-add-all-tags-btn"),
		title: $("opt-title").value,
		categoryId: $("opt-category").value,
		contentKind: $("opt-kind")?.value || "video",
		transcriptText: state.opt.transcriptText,
	});
	renderThumbnailRecommendations({
		barEl: $("opt-thumb-rec-bar"),
		hookInput: $("opt-thumb-hook"),
		badgeInput: $("opt-thumb-badge"),
		styleSelect: $("opt-thumb-style"),
		themeSelect: $("opt-thumb-theme"),
		title: $("opt-title").value,
		categoryId: $("opt-category").value,
		contentKind: $("opt-kind")?.value || "video",
		hasFrame: Boolean(state.opt.localAnalysis?.bestFrameDataUrl),
		analysis: {
			durationSec: parseIsoDurationToSeconds(v.durationIso),
			...(state.opt.localAnalysis || {}),
		},
		transcriptText: state.opt.transcriptText,
		applyDefaults: false,
	});
}

function closeVideoOptimizer() {
	const dlg = $("video-optimizer-dialog");
	if (typeof dlg?.close === "function" && dlg.open) dlg.close();
	else dlg?.removeAttribute("open");
}

async function openVideoOptimizer(accountId, videoId) {
	const dlg = $("video-optimizer-dialog");
	if (!dlg) return;
	state.opt = {
		videoId,
		accountId,
		videoData: null,
		playlists: [],
		memberPlaylistIds: new Set(),
		selectedPlaylistIds: new Set(),
		localBlob: null,
		localAnalysis: null,
		selectedFrameUrl: "",
		selectedFrameComposition: null,
		transcriptText: "",
	};
	$("opt-modal-sub").textContent =
		"Loading live YouTube metadata & checking playlists...";
	$("opt-thumbnail-data").value = "";
	setOptimizerThumbnail("");
	$("opt-thumb-hook").value = "";
	$("opt-thumb-badge").value = "";
	$("opt-caption-srt").value = "";
	$("opt-caption-srt").classList.add("hidden");
	$("opt-download-srt-btn")?.classList.add("hidden");
	renderFramePickerStrip({
		wrapEl: $("opt-thumb-frame-picker-wrap"),
		stripEl: $("opt-thumb-frame-strip"),
		frames: [],
		selectedUrl: "",
	});
	$("opt-local-video-input").value = "";
	$("opt-analyze-voice-btn").classList.add("hidden");
	$("opt-transcribe-ai-btn").classList.add("hidden");
	$("opt-ai-estimate").textContent = "";
	$("opt-ai-status").textContent = "";

	if (typeof dlg.showModal === "function") dlg.showModal();
	else dlg.setAttribute("open", "open");

	try {
		const [videoData, plRes] = await Promise.all([
			fetchYouTubeVideoDetails(accountId, videoId),
			fetchPlaylistsWithMembership(accountId),
		]);
		state.opt.videoData = videoData;
		state.opt.playlists = plRes.playlists || [];
		const memberList = plRes.videoPlaylistsMap?.[videoId] || [];
		state.opt.memberPlaylistIds = new Set(memberList.map((p) => p.id));
		state.opt.selectedPlaylistIds = new Set(memberList.map((p) => p.id));

		$("opt-modal-sub").textContent =
			`${videoData.accountHandle} · ${formatCompactNumber(videoData.views)} views · ${videoData.privacyStatus}`;
		$("opt-title").value = videoData.title;
		$("opt-category").value = videoData.categoryId || "27";
		$("opt-tags").value = (videoData.tags || []).join(", ");
		$("opt-description").value = videoData.description || "";

		const durSec = parseIsoDurationToSeconds(videoData.durationIso);
		const kind = durSec > 0 && durSec <= 60 ? "short" : "video";
		if ($("opt-kind")) $("opt-kind").value = kind;
		syncThumbnailDimensionUi("opt", kind);

		renderThumbnailRecommendations({
			barEl: $("opt-thumb-rec-bar"),
			hookInput: $("opt-thumb-hook"),
			badgeInput: $("opt-thumb-badge"),
			styleSelect: $("opt-thumb-style"),
			themeSelect: $("opt-thumb-theme"),
			title: videoData.title,
			categoryId: videoData.categoryId || "27",
			contentKind: kind,
			hasFrame: Boolean(state.opt.localAnalysis?.bestFrameDataUrl),
			analysis: { durationSec: durSec },
			transcriptText: "",
			applyDefaults: true,
		});

		renderOptimizerPlaylistsGrid();
		refreshOptimizerAudit();
		await fetchUploadedVideoAssets(accountId, videoId, videoData, durSec);
	} catch (err) {
		$("opt-modal-sub").textContent = err.message;
		showToast(err.message, true);
	}
}

async function handleOAuthPayload(payload) {
	if (payload.error) {
		showToast(payload.errorDescription || payload.error, true);
		return;
	}
	try {
		const { accounts: linked, permissionReport } =
			await completeBrowserOAuth(payload);
		if (permissionReport?.missing?.length) {
			const missingText = permissionReport.missing
				.map((m) => m.label)
				.join(", ");
			showToast(
				`Connected ${linked.length} YouTube channel(s), but missing permissions: ${missingText}`,
				true,
			);
		} else {
			showToast(
				`Connected ${linked.length} YouTube channel(s) with all required permissions`,
			);
		}
		await refreshAll();
	} catch (err) {
		showToast(err.message, true);
	}
}

function downloadTextFile(filename, content, mime = "application/json") {
	const blob = new Blob([content], { type: mime });
	const a = document.createElement("a");
	a.href = URL.createObjectURL(blob);
	a.download = filename;
	a.click();
	URL.revokeObjectURL(a.href);
}

function wireEvents() {
	try {
		const savedModel = localStorage.getItem(SPEECH_MODEL_STORAGE_KEY);
		if (savedModel && SPEECH_MODELS[savedModel] && $("speech-model-select")) {
			$("speech-model-select").value = savedModel;
			state.speechModel = savedModel;
		}
	} catch {}
	updateSpeechModelHint();
	$("speech-model-select")?.addEventListener("change", (e) => {
		const model = getSpeechModelConfig(e.target.value);
		state.speechModel = model.id;
		try {
			localStorage.setItem(SPEECH_MODEL_STORAGE_KEY, model.id);
		} catch {}
		updateSpeechModelHint();
		if (state.estimateFile || state.attachedVideoBlob) {
			refreshVideoEstimate(
				state.estimateFile || state.attachedVideoBlob,
				state.estimateDurationHint || 60,
			);
		}
	});
	probeWebGpuAdapter().then((probe) => {
		state.speechCompute = probe;
		if (state.estimateFile || state.attachedVideoBlob) {
			refreshVideoEstimate(
				state.estimateFile || state.attachedVideoBlob,
				state.estimateDurationHint || 60,
			);
		}
	});

	$("active-account-select").addEventListener("change", (e) => {
		state.activeAccountId = e.target.value || "all";
		state.queuePage = 1;
		state.metricsPage = 1;
		try {
			localStorage.setItem("cs_active_account", state.activeAccountId);
		} catch {}
		if (state.activeAccountId !== "all" && !$("edit-post-id").value) {
			state.selectedAccountIds = new Set([state.activeAccountId]);
			renderTargetPicker();
		}
		renderOverviewStats();
		renderQueue();
		renderCalendar();
		renderMetrics();
	});

	$("skip-transcript-upload")?.addEventListener("change", (e) => {
		state.skipTranscriptUpload = e.target.checked;
	});

	document.addEventListener("click", async (e) => {
		const nav = e.target.dataset?.pageNav;
		if (!nav) return;
		const parts = nav.split(":");
		const scope = parts[0];
		if (scope === "queue") {
			state.queuePage = Number(parts[1]);
			renderQueue();
		} else if (scope === "metrics" && parts[1] === "load-more") {
			const targetPage = Number(parts[2] || state.metricsPage + 1);
			const btn = e.target;
			btn.disabled = true;
			btn.textContent = "Loading...";
			try {
				const res = await loadNextYouTubeVideosPage(
					state.activeAccountId,
					PAGE_SIZE,
				);
				await refreshAll();
				if (res.expiredAccounts?.length && !res.loadedCount) {
					showToast(
						"Google session expired (1h limit) — tap Reconnect to load more videos",
						true,
					);
				} else if (res.errors?.length && !res.loadedCount) {
					showToast(res.errors[0], true);
				} else if (res.loadedCount > 0) {
					state.metricsPage = targetPage;
					renderMetrics();
					showToast(`Loaded ${res.loadedCount} more channel video(s)`);
				} else {
					renderMetrics();
					showToast("All channel videos loaded");
				}
			} catch (err) {
				showToast(err.message, true);
				renderMetrics();
			}
		} else if (scope === "metrics") {
			state.metricsPage = Number(parts[1]);
			renderMetrics();
		}
	});

	document.querySelectorAll(".nav-btn").forEach((btn) => {
		btn.addEventListener("click", () => switchTab(btn.dataset.tab));
	});

	document.querySelectorAll("[data-status]").forEach((chip) => {
		chip.addEventListener("click", () => {
			document
				.querySelectorAll("[data-status]")
				.forEach((c) => c.classList.remove("active"));
			chip.classList.add("active");
			state.postStatusFilter = chip.dataset.status;
			state.queuePage = 1;
			renderQueue();
		});
	});

	$("export-csv-btn").addEventListener("click", () => {
		if (!state.posts.length)
			return showToast("No scheduled videos to export", true);
		downloadTextFile(
			"creator-studio-schedule.csv",
			postsToCsv(state.posts),
			"text/csv;charset=utf-8",
		);
		showToast("Schedule exported as CSV");
	});

	$("refresh-metrics-btn").addEventListener("click", async () => {
		const scoped =
			state.activeAccountId === "all"
				? state.accounts.filter((a) => a.active)
				: state.accounts.filter(
						(a) => a.active && a.id === state.activeAccountId,
					);
		if (scoped.length > 0 && scoped.every((a) => isTokenExpired(a))) {
			showToast("Refreshing expired Google session...");
			startYouTubeOAuth({
				reconnect: true,
				returnTab: "metrics",
				autoSync: true,
			});
			return;
		}
		await syncMetricsNow();
	});

	$("metrics-accounts-list").addEventListener("click", (e) => {
		if (e.target.dataset?.metricsReconnect) {
			startYouTubeOAuth({
				reconnect: true,
				returnTab: "metrics",
				autoSync: true,
			});
		}
	});

	$("accounts-search").addEventListener("input", (e) => {
		state.accountSearch = e.target.value;
		renderAccounts();
	});

	$("target-search").addEventListener("input", (e) => {
		state.targetSearch = e.target.value;
		renderTargetPicker();
	});

	$("target-picker").addEventListener("change", (e) => {
		if (e.target.type !== "checkbox") return;
		if (e.target.checked) state.selectedAccountIds.add(e.target.value);
		else state.selectedAccountIds.delete(e.target.value);
		renderTargetPicker();
	});

	$("sel-all-accounts").addEventListener("click", () => {
		state.accounts.forEach((a) => state.selectedAccountIds.add(a.id));
		renderTargetPicker();
	});
	$("sel-none-accounts").addEventListener("click", () => {
		state.selectedAccountIds.clear();
		renderTargetPicker();
	});

	$("post-title").addEventListener("input", updateComposeCounters);
	$("post-caption").addEventListener("input", updateComposeCounters);
	$("post-tags").addEventListener("input", updateComposeCounters);
	$("post-scheduled-at").addEventListener("change", renderUploadPlanBox);
	$("post-kind").addEventListener("change", () => {
		state.composeKindTouched = true;
		const kind = $("post-kind").value;
		syncThumbnailDimensionUi("compose", kind);
		renderUploadPlanBox();
		if ($("post-thumbnail-data").value && $("post-title").value.trim()) {
			generateComposeThumbnail();
		}
	});
	$("post-caption-srt")?.addEventListener("input", renderUploadPlanBox);
	$("post-category").addEventListener("change", () => {
		state.composeCategoryTouched = true;
		renderNicheGuidance(true);
		updateReachInspector();
		if ($("post-thumbnail-data").value && $("post-title").value.trim()) {
			generateComposeThumbnail();
		}
	});
	$("post-playlist-url").addEventListener("input", () => {
		renderPlaylistsSelect();
		updateReachInspector();
	});
	$("post-playlist-picker")?.addEventListener("change", (e) => {
		if (e.target.type !== "checkbox") return;
		if (e.target.checked) state.composePlaylistIds.add(e.target.value);
		else state.composePlaylistIds.delete(e.target.value);
		renderPlaylistsSelect();
		updateReachInspector();
	});
	$("load-playlists-btn").addEventListener("click", () =>
		loadChannelPlaylists(true),
	);
	$("new-playlist-toggle-btn")?.addEventListener("click", () => {
		const form = $("new-playlist-form");
		if (!form) return;
		const willShow = form.classList.contains("hidden");
		form.classList.toggle("hidden", !willShow);
		if (willShow) {
			const titleInput = $("new-playlist-title");
			if (titleInput && !titleInput.value.trim()) {
				const topic =
					state.lastAutoMetadata?.topic ||
					$("post-title")
						.value.trim()
						.replace(/\s*[|—–-]\s*.*$/, "") ||
					"";
				titleInput.value = topic ? `${topic} Series` : "";
			}
			titleInput?.focus();
		}
	});
	$("create-playlist-btn")?.addEventListener("click", () =>
		handleCreateComposePlaylist(),
	);
	$("cancel-new-playlist-btn")?.addEventListener("click", () => {
		$("new-playlist-form")?.classList.add("hidden");
	});

	for (const id of [
		"thumb-style",
		"thumb-theme",
		"thumb-blur-level",
		"thumb-font",
		"thumb-font-scale",
		"thumb-text-style",
	]) {
		$(id)?.addEventListener("change", () => {
			if ($("post-title").value.trim()) generateComposeThumbnail();
		});
	}

	const addComposeBgFrame = async (shot) => {
		if (!shot?.dataUrl) return;
		if (!state.lastAnalysis) state.lastAnalysis = { sampledFrames: [] };
		const existing = state.lastAnalysis.sampledFrames || [];
		state.lastAnalysis.sampledFrames = [shot, ...existing].slice(0, 8);
		state.selectedFrameUrl = shot.dataUrl;
		state.selectedFrameComposition = shot.composition || null;
		renderFramePickerStrip({
			wrapEl: $("thumb-frame-picker-wrap"),
			stripEl: $("thumb-frame-strip"),
			frames: state.lastAnalysis.sampledFrames,
			selectedUrl: state.selectedFrameUrl,
		});
		refreshComposeRecommendations(false);
		if ($("post-title").value.trim()) {
			await generateComposeThumbnailVariations();
		} else {
			showToast("Background shot added — enter a title to generate thumbnail");
		}
	};

	$("capture-video-frame-btn")?.addEventListener("click", async () => {
		const vid = $("compose-video-player");
		const shot = captureCurrentVideoShotDataUrl(
			vid,
			$("post-kind")?.value || "video",
		);
		if (!shot) return showToast("Play or pause the video player first", true);
		await addComposeBgFrame(shot);
		showToast(`Captured shot at ${shot.timeSec}s as thumbnail background`);
	});

	$("media-preview")?.addEventListener("click", async (e) => {
		if (e.target.id !== "inline-capture-frame-btn") return;
		const vid = $("compose-video-player");
		const shot = captureCurrentVideoShotDataUrl(
			vid,
			$("post-kind")?.value || "video",
		);
		if (!shot) return showToast("Video still loading — wait a second", true);
		await addComposeBgFrame(shot);
		showToast(`Captured shot at ${shot.timeSec}s as thumbnail background`);
	});

	$("thumb-bg-file-input")?.addEventListener("change", async (e) => {
		const file = e.target.files?.[0];
		if (!file) return;
		try {
			const dataUrl = await resizeImageFileToCanvasDataUrl(
				file,
				$("post-kind")?.value || "video",
			);
			await addComposeBgFrame({
				timeSec: 0,
				dataUrl,
				score: 99,
				rank: "Custom",
				composition: null,
			});
			showToast("Added background shot to thumbnail generator");
		} catch (err) {
			showToast(err.message, true);
		} finally {
			e.target.value = "";
		}
	});
	$("thumb-variants-strip")?.addEventListener("click", (e) => {
		const card = e.target.closest?.("[data-variant-idx]");
		if (!card) return;
		const v = state.composeVariants?.[Number(card.dataset.variantIdx)];
		if (!v) return;
		if ($("thumb-font")) $("thumb-font").value = v.fontId;
		if ($("thumb-font-scale"))
			$("thumb-font-scale").value = String(v.fontScale);
		if ($("thumb-text-style")) $("thumb-text-style").value = v.textStyle;
		setThumbnailDataUrl(v.dataUrl);
		renderThumbnailVariantsStrip({
			wrapEl: $("thumb-variants-wrap"),
			stripEl: $("thumb-variants-strip"),
			variants: state.composeVariants || [],
			selectedUrl: v.dataUrl,
		});
	});
	$("thumb-frame-strip")?.addEventListener("click", async (e) => {
		const chip = e.target.closest?.("[data-frame-idx]");
		if (!chip) return;
		const idx = Number(chip.dataset.frameIdx);
		if (idx < 0) {
			state.selectedFrameUrl = "";
			state.selectedFrameComposition = null;
		} else {
			const f = state.lastAnalysis?.sampledFrames?.[idx];
			if (!f) return;
			state.selectedFrameUrl = f.dataUrl;
			state.selectedFrameComposition = f.composition || null;
		}
		renderFramePickerStrip({
			wrapEl: $("thumb-frame-picker-wrap"),
			stripEl: $("thumb-frame-strip"),
			frames: state.lastAnalysis?.sampledFrames || [],
			selectedUrl: state.selectedFrameUrl,
		});
		refreshComposeRecommendations(false);
		if ($("post-title").value.trim()) await generateComposeThumbnail();
	});
	for (const id of ["thumb-hook", "thumb-badge"]) {
		$(id)?.addEventListener("input", () => {
			if ($("post-thumbnail-data").value && $("post-title").value.trim())
				generateComposeThumbnail();
		});
	}

	$("post-suggested-tags")?.addEventListener("click", (e) => {
		const tag = e.target.dataset?.suggestTag;
		if (tag) toggleSuggestedTag($("post-tags"), tag);
	});
	$("add-all-tags-btn")?.addEventListener("click", () =>
		addAllSuggestedTags({
			tagsInput: $("post-tags"),
			title: $("post-title").value,
			categoryId: $("post-category").value,
			contentKind: $("post-kind").value,
			transcriptText: state.transcriptText,
		}),
	);
	$("thumb-rec-bar")?.addEventListener("click", async (e) => {
		const hook = e.target.dataset?.recHook;
		const badge = e.target.dataset?.recBadge;
		if (hook) $("thumb-hook").value = hook;
		if (badge) $("thumb-badge").value = badge;
		if ((hook || badge) && $("post-title").value.trim())
			await generateComposeThumbnail();
	});

	$("smart-thumb-style-btn")?.addEventListener("click", async () => {
		const rec = recommendThumbnailConfig({
			title: $("post-title").value,
			categoryId: $("post-category").value,
			contentKind: $("post-kind").value,
			hasFrame: Boolean(state.lastAnalysis?.bestFrameDataUrl),
			analysis: state.lastAnalysis,
			transcriptText: state.transcriptText,
		});
		$("thumb-style").value = rec.style;
		$("thumb-theme").value = rec.theme;
		$("thumb-hook").value = rec.recommendedHook;
		$("thumb-badge").value = rec.recommendedBadge;
		if ($("post-title").value.trim()) {
			await generateComposeThumbnail();
		}
		showToast(
			`Applied ${rec.style} + "${rec.recommendedBadge}" (${rec.dimensions.label})`,
		);
	});

	$("gen-thumb-btn").addEventListener("click", async () => {
		const dims = getThumbnailDimensions($("post-kind").value);
		const url = await generateComposeThumbnail();
		if (url) showToast(`${dims.label} CTR thumbnail generated`);
	});

	$("gen-5-thumbs-btn")?.addEventListener("click", async () => {
		const variants = await generateComposeThumbnailVariations();
		if (Array.isArray(variants) && variants.length) {
			showToast(
				"Generated 5 thumbnails with different fonts, sizes & text styles",
			);
		}
	});

	$("thumb-file-input").addEventListener("change", async (e) => {
		const file = e.target.files?.[0];
		if (!file) return;
		const kind = $("post-kind").value;
		const dims = getThumbnailDimensions(kind);
		try {
			const dataUrl = await resizeImageFileToCanvasDataUrl(file, kind);
			setThumbnailDataUrl(dataUrl);
			showToast(`Custom thumbnail resized to ${dims.width}×${dims.height}`);
		} catch (err) {
			showToast(err.message, true);
		}
	});

	$("download-thumb-btn").addEventListener("click", () => {
		const dataUrl = $("post-thumbnail-data").value;
		if (!dataUrl) return;
		const isShort = $("post-kind").value === "short";
		const a = document.createElement("a");
		a.href = dataUrl;
		a.download = isShort
			? "youtube-short-thumbnail-1080x1920.jpg"
			: "youtube-thumbnail-1280x720.jpg";
		a.click();
	});

	$("optimize-reach-btn").addEventListener("click", async () => {
		let rawTitle = $("post-title").value.trim();
		if (!rawTitle) {
			const auto = applyAutoComposeMetadata({ force: true });
			rawTitle = $("post-title").value.trim() || auto?.title || "";
		}
		if (!rawTitle)
			return showToast("Attach a video or enter a title to optimize", true);
		const playlists = getSelectedPlaylists();
		const kind = $("post-kind").value;
		const opt = generateOptimalMetadata({
			title: rawTitle,
			caption: $("post-caption").value,
			tags: $("post-tags")
				.value.split(",")
				.map((s) => s.trim())
				.filter(Boolean),
			categoryId: $("post-category").value,
			contentKind: kind,
			playlistUrl: playlists[0]?.url || "",
			playlistTitle: playlists[0]?.title || "",
			playlists,
			transcriptText: state.transcriptText,
		});
		$("post-title").value = opt.title;
		$("post-caption").value = opt.caption;
		$("post-tags").value = opt.tags.join(", ");
		$("post-category").value = opt.categoryId;
		if ($("thumb-hook") && !$("thumb-hook").value.trim()) {
			$("thumb-hook").value = opt.thumbnailHook;
		}
		const rec = recommendThumbnailConfig({
			title: opt.title,
			categoryId: opt.categoryId,
			contentKind: kind,
			hasFrame: Boolean(state.lastAnalysis?.bestFrameDataUrl),
			analysis: state.lastAnalysis,
			transcriptText: state.transcriptText,
		});
		$("thumb-style").value = rec.style;
		$("thumb-theme").value = rec.theme;
		renderNicheGuidance(false);
		await generateComposeThumbnail();
		updateComposeCounters();
		showToast(
			`Title, metadata, category & ${rec.dimensions.label} CTR thumbnail optimized`,
		);
	});

	const applyComposeAnalysis = async (blob, analysis) => {
		state.lastAnalysis = analysis;
		state.selectedFrameUrl = analysis.bestFrameDataUrl || "";
		state.selectedFrameComposition = analysis.frameComposition || null;
		renderFramePickerStrip({
			wrapEl: $("thumb-frame-picker-wrap"),
			stripEl: $("thumb-frame-strip"),
			frames: analysis.sampledFrames || [],
			selectedUrl: state.selectedFrameUrl,
		});
		refreshVideoEstimate(blob, analysis.durationSec);
		renderAnalysisOutput(analysis);
		const tracker = currentComposeTracker;
		if (tracker) {
			tracker.update({
				stage: "metadata",
				state: "active",
				message: "Updating description & metadata...",
				detail: "Applying auto metadata from the scan",
			});
		}
		applyAutoComposeMetadata();
		refreshComposeRecommendations(true);
		if (tracker) {
			tracker.update({
				stage: "metadata",
				state: "done",
				done: 1,
				total: 1,
				remaining: 0,
				percent: 100,
				message: "Description & metadata complete",
				detail: "Metadata applied",
			});
		}
		if ($("post-title").value.trim()) {
			if (tracker) {
				tracker.update({
					stage: "thumbnails",
					state: "active",
					done: 0,
					total: 5,
					remaining: 5,
					message: "Generating thumbnail variants...",
					detail: "Creating 5 design variants",
				});
			}
			await generateComposeThumbnailVariations({
				onProgress: (ev) => {
					const t = currentComposeTracker;
					if (t) t.update({ stage: "thumbnails", done: ev.done, total: ev.total, state: "active", message: ev.message, detail: ev.detail });
				},
				signal: currentComposeAbort?.signal,
			});
			if (tracker) {
				tracker.update({
					stage: "thumbnails",
					state: "done",
					done: 5,
					total: 5,
					remaining: 0,
					percent: 100,
					message: "Thumbnail variants complete",
					detail: "5 variants ready",
				});
			}
		}
		renderUploadPlanBox();
	};

	const applyComposeSrt = async (
		analysis,
		aiRes,
		skipTranscriptUpload = false,
	) => {
		state.transcriptText = aiRes.text;
		if ($("post-transcript-view")) {
			$("post-transcript-view").value = aiRes.text;
			$("post-transcript-view").classList.toggle(
				"hidden",
				skipTranscriptUpload,
			);
		}
		if ($("post-caption-srt")) {
			$("post-caption-srt").value = skipTranscriptUpload ? "" : aiRes.srt;
			$("post-caption-srt").classList.toggle("hidden", skipTranscriptUpload);
			$("ai-captions-details")?.classList.toggle(
				"hidden",
				skipTranscriptUpload,
			);
		}
		$("download-srt-btn")?.classList.toggle("hidden", skipTranscriptUpload);
		renderAnalysisOutput(analysis, aiRes);
		const tracker = currentComposeTracker;
		if (tracker) {
			tracker.update({
				stage: "metadata",
				state: "active",
				message: "Updating description & metadata...",
				detail: "Applying auto metadata from transcript",
			});
		}
		applyAutoComposeMetadata();
		refreshComposeRecommendations(true);
		if (tracker) {
			tracker.update({
				stage: "metadata",
				state: "done",
				done: 1,
				total: 1,
				remaining: 0,
				percent: 100,
				message: "Description & metadata complete",
				detail: "Metadata updated from transcript",
			});
		}
		if ($("post-title").value.trim()) {
			if (tracker) {
				tracker.update({
					stage: "thumbnails",
					state: "active",
					done: 0,
					total: 5,
					remaining: 5,
					message: "Generating thumbnail variants...",
					detail: "Creating 5 design variants",
				});
			}
			await generateComposeThumbnailVariations({
				onProgress: (ev) => {
					const t = currentComposeTracker;
					if (t) t.update({ stage: "thumbnails", done: ev.done, total: ev.total, state: "active", message: ev.message, detail: ev.detail });
				},
				signal: currentComposeAbort?.signal,
			});
			if (tracker) {
				tracker.update({
					stage: "thumbnails",
					state: "done",
					done: 5,
					total: 5,
					remaining: 0,
					percent: 100,
					message: "Thumbnail variants complete",
					detail: "5 variants ready",
				});
			}
		}
		renderUploadPlanBox();
	};

	const runComposeScan = async (blob, runSrt, skipTranscriptUpload) => {
		const pill = $("ai-status-pill");
		const scanBtn = $("analyze-video-btn");
		const srtBtn = $("transcribe-ai-btn");
		if (scanBtn) scanBtn.disabled = true;
		if (srtBtn) srtBtn.disabled = true;
		pill.textContent = "Scanning frames & voice...";
		pill.className = "pill";
		const tracker = createProgressTracker({
			panel: $("compose-progress"),
			bar: $("compose-progress-bar"),
			pct: $("compose-progress-pct"),
			cancelBtn: $("compose-cancel-btn"),
		});
		currentComposeTracker = tracker;
		tracker.start();
		const controller = new AbortController();
		tracker.setAbortController(controller);
		currentComposeAbort = controller;
		const setProgress = (msg) => {
			const text = typeof msg === "string" ? msg : msg?.message || "";
			pill.textContent = text;
			tracker.update(msg);
		};
		try {
			const { analysis, aiRes } = await runAutoVideoAndSrtPipeline({
				blob,
				contentKind: $("post-kind").value,
				autoSrt: runSrt,
				speechModel: getSelectedSpeechModelId(),
				skipTranscriptUpload,
				signal: controller.signal,
				onProgress: setProgress,
				onAnalysisDone: (a) => applyComposeAnalysis(blob, a),
				onSrtDone: (a, res) => applyComposeSrt(a, res, skipTranscriptUpload),
				onSrtFailed: (err) => {
					pill.textContent = `Scan done (${state.lastAnalysis?.elapsedSec || 0}s) · AI unavailable`;
					pill.className = "pill pill-warn";
					showToast(
						`Frame/voice ready, auto-.srt skipped: ${err.message}`,
						true,
					);
				},
			});
			if (aiRes) {
				pill.textContent = formatSpeechResultStatus(aiRes);
				pill.className = "pill pill-ok";
				showToast(
					`Local transcript, .srt & AI thumbnail ready (${aiRes.elapsedSec}s · ${aiRes.engineShort || aiRes.engine})`,
				);
			} else if (!runSrt) {
				pill.textContent = `Done in ${analysis.elapsedSec}s`;
				pill.className = "pill pill-ok";
				showToast(
					`Voice & ${analysis.sampledFrames?.length || 1} video screens scanned (${analysis.elapsedSec}s)`,
				);
			}
		} catch (err) {
			if (err?.name === "AbortError") {
				tracker.finish();
				pill.textContent = "Cancelled";
				pill.className = "pill";
				return;
			}
			pill.textContent = "Failed";
			pill.className = "pill pill-err";
			showToast(err.message, true);
		} finally {
			currentComposeTracker = null;
			currentComposeAbort = null;
			tracker.finish();
			if (scanBtn) scanBtn.disabled = false;
			if (srtBtn) srtBtn.disabled = false;
		}
	};

	$("compose-cancel-btn")?.addEventListener("click", () => {
		if (currentComposeTracker) currentComposeTracker.cancel();
	});
	$("opt-cancel-btn")?.addEventListener("click", () => {
		if (currentOptTracker) currentOptTracker.cancel();
	});
	$("analyze-video-btn")?.addEventListener("click", async () => {
		const blob = state.attachedVideoBlob;
		if (!blob) return showToast("Attach a local video file first", true);
		await runComposeScan(blob, false, state.skipTranscriptUpload);
	});

	$("transcribe-ai-btn")?.addEventListener("click", async () => {
		const blob = state.attachedVideoBlob;
		if (!blob) return showToast("Attach a local video file first", true);
		const pill = $("ai-status-pill");
		const btn = $("transcribe-ai-btn");
		btn.disabled = true;
		try {
			if (!state.lastAnalysis?.pcm16k) {
				await runComposeScan(blob, true, state.skipTranscriptUpload);
				return;
			}
			const aiRes = await runOnDeviceSpeechAI(state.lastAnalysis.pcm16k, {
				durationSec: state.lastAnalysis.durationSec || 60,
				modelId: getSelectedSpeechModelId(),
				onProgress: (msg) => {
					pill.textContent = msg;
				},
			});
			await applyComposeSrt(state.lastAnalysis, aiRes);
			pill.textContent = formatSpeechResultStatus(aiRes);
			pill.className = "pill pill-ok";
			showToast(
				`Whisper AI finished (${aiRes.elapsedSec}s · ${aiRes.engineShort || aiRes.engine}) — transcript, .srt & thumbnail updated`,
			);
		} catch (err) {
			pill.textContent = "AI Unavailable";
			pill.className = "pill pill-warn";
			showToast(err.message, true);
		} finally {
			btn.disabled = false;
		}
	});

	$("download-srt-btn")?.addEventListener("click", () => {
		const srt = $("post-caption-srt")?.value.trim();
		if (!srt) return showToast("No generated .srt captions yet", true);
		downloadTextFile("captions.srt", srt, "application/x-subrip;charset=utf-8");
	});

	$("apply-analysis-btn")?.addEventListener("click", async () => {
		const a = state.lastAnalysis;
		if (!a) return;
		if (a.recommendedFormat && a.recommendedFormat !== $("post-kind").value) {
			$("post-kind").value = a.recommendedFormat;
		}
		if (a.bestFrameDataUrl && $("thumb-style")) {
			$("thumb-style").value = "video-frame";
		}
		applyAutoComposeMetadata({ force: true });
		if ($("post-title").value.trim()) {
			const playlists = getSelectedPlaylists();
			const opt = generateOptimalMetadata({
				title: $("post-title").value,
				caption: $("post-caption").value,
				tags: $("post-tags")
					.value.split(",")
					.map((s) => s.trim())
					.filter(Boolean),
				categoryId: $("post-category").value,
				contentKind: $("post-kind").value,
				playlistUrl: playlists[0]?.url || "",
				playlistTitle: playlists[0]?.title || "",
				playlists,
				transcriptText: state.transcriptText,
			});
			$("post-title").value = opt.title;
			$("post-caption").value = opt.caption;
			$("post-tags").value = opt.tags.join(", ");
			$("post-category").value = opt.categoryId;
			if ($("thumb-hook") && !$("thumb-hook").value.trim())
				$("thumb-hook").value = opt.thumbnailHook;
			await generateComposeThumbnail();
		}
		updateComposeCounters();
		showToast(
			"Applied AI format, frame thumbnail & speech keyword optimizations",
		);
	});

	$("template-select").addEventListener("change", (e) => {
		$("delete-template-btn").classList.toggle("hidden", !e.target.value);
	});

	$("apply-template-btn").addEventListener("click", () => {
		const id = $("template-select").value;
		const tpl = state.templates.find((t) => t.id === id);
		if (!tpl) return showToast("Pick a saved template first", true);
		const curCap = $("post-caption").value.trim();
		$("post-caption").value = curCap
			? `${curCap}\n\n${tpl.caption}`
			: tpl.caption;
		if (tpl.tags?.length) {
			const existingTags = $("post-tags")
				.value.split(",")
				.map((s) => s.trim())
				.filter(Boolean);
			const merged = [...new Set([...existingTags, ...tpl.tags])];
			$("post-tags").value = merged.join(", ");
		}
		updateComposeCounters();
		showToast(`Applied "${tpl.name}"`);
	});

	$("save-template-btn").addEventListener("click", async () => {
		const caption = $("post-caption").value;
		const tags = $("post-tags")
			.value.split(",")
			.map((s) => s.trim())
			.filter(Boolean);
		if (!caption.trim() && !tags.length) {
			return showToast(
				"Write a description or tags before saving a template",
				true,
			);
		}
		const name = prompt(
			"Template name (e.g. YouTube Tech Footer or Shorts Tags):",
		);
		if (!name || !name.trim()) return;
		await store.saveTemplate({ name: name.trim(), caption, tags });
		await refreshAll();
		showToast(`Saved template "${name.trim()}"`);
	});

	$("delete-template-btn").addEventListener("click", async () => {
		const id = $("template-select").value;
		if (!id) return;
		await store.deleteTemplate(id);
		await refreshAll();
		showToast("Template deleted");
	});

	document.querySelectorAll(".preset-time").forEach((btn) => {
		btn.addEventListener("click", () => {
			const hrs = Number(btn.dataset.hours || 1);
			$("post-scheduled-at").value = toLocalInputValue(
				new Date(Date.now() + hrs * 3600_000).toISOString(),
			);
		});
	});

	document.querySelectorAll(".preset-clock").forEach((btn) => {
		btn.addEventListener("click", () => {
			const days = Number(btn.dataset.days || 0);
			const hour = Number(btn.dataset.hour || 18);
			const d = new Date();
			d.setDate(d.getDate() + days);
			d.setHours(hour, 0, 0, 0);
			if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
			$("post-scheduled-at").value = toLocalInputValue(d.toISOString());
		});
	});

	$("media-file-input").addEventListener("change", async (e) => {
		const file = e.target.files?.[0];
		if (!file) return;
		$("upload-status").textContent = "Saving to device...";
		try {
			const saved = await store.saveMedia(file);
			$("post-media-asset-id").value = saved.id;
			$("upload-status").textContent = `Attached: ${saved.filename}`;
			state.attachedVideoBlob = file;
			state.attachedFileName = file.name || saved.filename || "";
			state.lastAnalysis = null;
			state.selectedFrameUrl = "";
			state.selectedFrameComposition = null;
			state.transcriptText = "";
			if ($("post-transcript-view")) $("post-transcript-view").value = "";
			if ($("post-caption-srt")) $("post-caption-srt").value = "";
			$("ai-captions-details")?.classList.add("hidden");
			$("download-srt-btn")?.classList.add("hidden");
			renderFramePickerStrip({
				wrapEl: $("thumb-frame-picker-wrap"),
				stripEl: $("thumb-frame-strip"),
				frames: [],
				selectedUrl: "",
			});
			renderAnalysisOutput(null);
			prepareComposeAutoMetadataForNewFile();
			applyAutoComposeMetadata({ force: true });
			showMediaPreview(file, saved.filename);
			refreshVideoEstimate(file);
			const autoSrt = Boolean($("auto-srt-toggle")?.checked);
			await runComposeScan(file, autoSrt, state.skipTranscriptUpload);
		} catch (err) {
			$("upload-status").textContent = "";
			showToast(err.message, true);
		}
	});

	$("compose-form").addEventListener("submit", async (e) => {
		e.preventDefault();
		try {
			await submitPost(false);
		} catch (err) {
			showToast(err.message, true);
		}
	});
	$("publish-now-compose-btn").addEventListener("click", async () => {
		try {
			await submitPost(true);
		} catch (err) {
			showToast(err.message, true);
		}
	});
	$("compose-reset-btn").addEventListener("click", resetComposeForm);

	$("metrics-posts-list").addEventListener("click", (e) => {
		const vid = e.target.dataset?.optVid;
		const accId = e.target.dataset?.optAcc;
		if (vid && accId) openVideoOptimizer(accId, vid);
	});

	$("queue-list").addEventListener("click", async (e) => {
		const optVid = e.target.dataset?.optVid;
		const optAcc = e.target.dataset?.optAcc;
		if (optVid && optAcc) {
			openVideoOptimizer(optAcc, optVid);
			return;
		}
		const pubId = e.target.dataset.publishId;
		const reschedId = e.target.dataset.rescheduleId;
		const dupId = e.target.dataset.duplicateId;
		const editId = e.target.dataset.editId;
		const delId = e.target.dataset.deletePostId;
		try {
			if (pubId) {
				if (!navigator.onLine) {
					showToast("Device is offline — wait until back online to post", true);
					return;
				}
				const post = await store.getPost(pubId);
				if (post) {
					await executeTargets(
						post,
						(t) => t.status === "scheduled" || t.status === "failed",
					);
					await refreshAll();
					showToast("Publish completed");
				}
			} else if (reschedId) {
				await loadPostIntoCompose(reschedId, false, { reschedule: true });
			} else if (dupId) {
				await loadPostIntoCompose(dupId, true);
			} else if (editId) {
				await loadPostIntoCompose(editId, false);
			} else if (delId) {
				await store.deletePost(delId);
				showToast("Deleted scheduled video");
				await refreshAll();
			}
		} catch (err) {
			showToast(err.message, true);
		}
	});

	$("accounts-list").addEventListener("click", async (e) => {
		const toggleId = e.target.dataset.toggleAcc;
		const delId = e.target.dataset.deleteAcc;
		const reconnect = e.target.dataset.reconnect;
		const fixPerm = e.target.dataset.fixPerm;
		try {
			if (fixPerm) {
				startYouTubeOAuth({ reconnect: false, returnTab: "accounts" });
			} else if (reconnect) {
				startYouTubeOAuth({ reconnect: true, returnTab: "accounts" });
			} else if (toggleId) {
				const active = e.target.dataset.nextActive === "true";
				await store.setAccountActive(toggleId, active);
				await refreshAll();
			} else if (delId) {
				await store.deleteAccount(delId);
				state.selectedAccountIds.delete(delId);
				showToast("Channel disconnected");
				await refreshAll();
			}
		} catch (err) {
			showToast(err.message, true);
		}
	});

	$("oauth-yt-btn").addEventListener("click", () =>
		startYouTubeOAuth({ reconnect: false, returnTab: "accounts" }),
	);

	$("export-backup-btn").addEventListener("click", async () => {
		const [accounts, posts, templates, settings] = await Promise.all([
			store.listAccounts(),
			store.listPosts(),
			store.listTemplates(),
			store.getSettings(),
		]);
		downloadTextFile(
			"creator-studio-backup.json",
			JSON.stringify(
				{
					exportedAt: new Date().toISOString(),
					accounts: sanitizeAccountsForExport(accounts),
					posts,
					templates,
					settings,
				},
				null,
				2,
			),
		);
		showToast("Safe backup exported (tokens excluded)");
	});

	$("import-backup-input").addEventListener("change", async (e) => {
		const file = e.target.files?.[0];
		if (!file) return;
		try {
			const data = JSON.parse(await file.text());
			for (const acc of data.accounts || []) {
				await store.upsertAccount({ ...acc, accessToken: "" });
			}
			for (const tpl of data.templates || []) {
				await store.saveTemplate(tpl);
			}
			if (data.settings) await store.saveSettings(data.settings);
			for (const p of data.posts || []) {
				try {
					await store.createPost({
						...p,
						accountIds: (p.targets || []).map((t) => t.accountId),
					});
				} catch {}
			}
			await Promise.all([refreshAll(), initAppServices()]);
			showToast("Backup imported (reconnect OAuth channels if needed)");
		} catch (err) {
			showToast(`Invalid backup file: ${err.message}`, true);
		} finally {
			e.target.value = "";
		}
	});

	window.addEventListener("message", (ev) => {
		if (ev.origin !== location.origin) return;
		if (ev.data?.type === "cs-oauth-callback") handleOAuthPayload(ev.data);
	});

	const triggerInstallPrompt = async () => {
		if (!state.deferredInstallPrompt) return;
		state.deferredInstallPrompt.prompt();
		await state.deferredInstallPrompt.userChoice;
		state.deferredInstallPrompt = null;
		$("install-btn").classList.add("hidden");
		$("install-banner").classList.add("hidden");
	};

	window.addEventListener("beforeinstallprompt", (e) => {
		e.preventDefault();
		state.deferredInstallPrompt = e;
		$("install-btn").classList.remove("hidden");
		if (!localStorage.getItem("cs_install_dismissed")) {
			$("install-banner").classList.remove("hidden");
		}
	});

	$("install-btn").addEventListener("click", triggerInstallPrompt);
	$("banner-install-btn").addEventListener("click", triggerInstallPrompt);
	$("banner-dismiss-btn").addEventListener("click", () => {
		$("install-banner").classList.add("hidden");
		try {
			localStorage.setItem("cs_install_dismissed", "1");
		} catch {}
	});

	$("update-btn").addEventListener("click", () => {
		if (state.waitingWorker) {
			state.waitingWorker.postMessage({ type: "SKIP_WAITING" });
		}
	});

	$("check-update-btn").addEventListener("click", async () => {
		try {
			const updated = await checkRemoteVersionAndUpdate(true);
			if (!updated && state.swRegistration) {
				await state.swRegistration.update();
				if (state.swRegistration.waiting) {
					promptAppUpdate(state.swRegistration.waiting);
				} else if (!state.swRegistration.installing) {
					showToast(`You are on the latest version (v${APP_VERSION})`);
				}
			} else if (!updated && !state.swRegistration) {
				showToast(`You are on v${APP_VERSION}`);
			}
		} catch (err) {
			showToast(err.message, true);
		}
	});

	$("opt-modal-close")?.addEventListener("click", closeVideoOptimizer);
	$("opt-playlists-grid")?.addEventListener("change", (e) => {
		if (e.target.type !== "checkbox") return;
		if (e.target.checked) state.opt.selectedPlaylistIds.add(e.target.value);
		else state.opt.selectedPlaylistIds.delete(e.target.value);
		renderOptimizerPlaylistsGrid();
	});
	$("opt-category")?.addEventListener("change", () => {
		const preset = getNichePreset($("opt-category").value);
		$("opt-thumb-style").value = preset.recommendedStyle;
		$("opt-thumb-theme").value = preset.recommendedTheme;
		refreshOptimizerAudit();
		if ($("opt-thumbnail-data").value) generateOptimizerThumbnail();
	});
	for (const id of ["opt-title", "opt-tags", "opt-description"]) {
		$(id)?.addEventListener("input", refreshOptimizerAudit);
	}
	for (const id of [
		"opt-thumb-style",
		"opt-thumb-theme",
		"opt-thumb-blur-level",
		"opt-thumb-font",
		"opt-thumb-font-scale",
		"opt-thumb-text-style",
	]) {
		$(id)?.addEventListener("change", () => {
			if ($("opt-thumbnail-data").value || state.opt.selectedFrameUrl)
				generateOptimizerThumbnail();
		});
	}
	$("opt-thumb-bg-file-input")?.addEventListener("change", async (e) => {
		const file = e.target.files?.[0];
		if (!file) return;
		try {
			const dataUrl = await resizeImageFileToCanvasDataUrl(
				file,
				$("opt-kind")?.value || "video",
			);
			const shot = {
				timeSec: 0,
				dataUrl,
				score: 99,
				rank: "Custom",
				composition: null,
			};
			if (!state.opt.localAnalysis)
				state.opt.localAnalysis = { sampledFrames: [] };
			state.opt.localAnalysis.sampledFrames = [
				shot,
				...(state.opt.localAnalysis.sampledFrames || []),
			].slice(0, 8);
			state.opt.selectedFrameUrl = dataUrl;
			state.opt.selectedFrameComposition = null;
			renderFramePickerStrip({
				wrapEl: $("opt-thumb-frame-picker-wrap"),
				stripEl: $("opt-thumb-frame-strip"),
				frames: state.opt.localAnalysis.sampledFrames,
				selectedUrl: dataUrl,
			});
			refreshOptimizerAudit();
			await generateOptimizerThumbnailVariations();
			showToast("Added custom background shot to thumbnail");
		} catch (err) {
			showToast(err.message, true);
		} finally {
			e.target.value = "";
		}
	});
	$("opt-thumb-variants-strip")?.addEventListener("click", (e) => {
		const card = e.target.closest?.("[data-variant-idx]");
		if (!card) return;
		const v = state.opt.variants?.[Number(card.dataset.variantIdx)];
		if (!v) return;
		if ($("opt-thumb-font")) $("opt-thumb-font").value = v.fontId;
		if ($("opt-thumb-font-scale"))
			$("opt-thumb-font-scale").value = String(v.fontScale);
		if ($("opt-thumb-text-style"))
			$("opt-thumb-text-style").value = v.textStyle;
		setOptimizerThumbnail(v.dataUrl);
		renderThumbnailVariantsStrip({
			wrapEl: $("opt-thumb-variants-wrap"),
			stripEl: $("opt-thumb-variants-strip"),
			variants: state.opt.variants || [],
			selectedUrl: v.dataUrl,
		});
	});
	$("opt-thumb-frame-strip")?.addEventListener("click", async (e) => {
		const chip = e.target.closest?.("[data-frame-idx]");
		if (!chip) return;
		const idx = Number(chip.dataset.frameIdx);
		if (idx < 0) {
			state.opt.selectedFrameUrl = "";
			state.opt.selectedFrameComposition = null;
		} else {
			const f = state.opt.localAnalysis?.sampledFrames?.[idx];
			if (!f) return;
			state.opt.selectedFrameUrl = f.dataUrl;
			state.opt.selectedFrameComposition = f.composition || null;
		}
		renderFramePickerStrip({
			wrapEl: $("opt-thumb-frame-picker-wrap"),
			stripEl: $("opt-thumb-frame-strip"),
			frames: state.opt.localAnalysis?.sampledFrames || [],
			selectedUrl: state.opt.selectedFrameUrl,
		});
		refreshOptimizerAudit();
		await generateOptimizerThumbnail();
	});
	$("opt-kind")?.addEventListener("change", () => {
		syncThumbnailDimensionUi("opt", $("opt-kind").value);
		if ($("opt-thumbnail-data").value) generateOptimizerThumbnail();
	});
	for (const id of ["opt-thumb-hook", "opt-thumb-badge"]) {
		$(id)?.addEventListener("input", () => {
			if ($("opt-thumbnail-data").value) generateOptimizerThumbnail();
		});
	}
	$("opt-gen-thumb-btn")?.addEventListener("click", async () => {
		const dims = getThumbnailDimensions($("opt-kind")?.value || "video");
		await generateOptimizerThumbnail();
		showToast(`New ${dims.label} thumbnail generated`);
	});
	$("opt-gen-5-thumbs-btn")?.addEventListener("click", async () => {
		await generateOptimizerThumbnailVariations();
		showToast(
			"Generated 5 thumbnails with different fonts, sizes & text styles",
		);
	});
	$("opt-thumb-file-input")?.addEventListener("change", async (e) => {
		const file = e.target.files?.[0];
		if (!file) return;
		const kind = $("opt-kind")?.value || "video";
		const dims = getThumbnailDimensions(kind);
		try {
			const dataUrl = await resizeImageFileToCanvasDataUrl(file, kind);
			setOptimizerThumbnail(dataUrl);
			showToast(`Custom thumbnail resized to ${dims.width}×${dims.height}`);
		} catch (err) {
			showToast(err.message, true);
		}
	});
	$("opt-clear-thumb-btn")?.addEventListener("click", () => {
		setOptimizerThumbnail("");
		showToast("Keeping current YouTube thumbnail");
	});

	$("opt-fetch-yt-srt-btn")?.addEventListener("click", async () => {
		if (!state.opt.videoData || !state.opt.videoId) return;
		const durSec = parseIsoDurationToSeconds(state.opt.videoData.durationIso);
		await fetchUploadedVideoAssets(
			state.opt.accountId,
			state.opt.videoId,
			state.opt.videoData,
			durSec,
		);
	});

	$("opt-local-video-input")?.addEventListener("change", async (e) => {
		const file = e.target.files?.[0];
		state.opt.localBlob = file || null;
		state.opt.localAnalysis = null;
		state.opt.selectedFrameUrl = "";
		state.opt.selectedFrameComposition = null;
		state.opt.transcriptText = "";
		$("opt-analyze-voice-btn")?.classList.toggle("hidden", !file);
		$("opt-transcribe-ai-btn")?.classList.toggle("hidden", !file);
		$("opt-download-srt-btn")?.classList.add("hidden");
		renderFramePickerStrip({
			wrapEl: $("opt-thumb-frame-picker-wrap"),
			stripEl: $("opt-thumb-frame-strip"),
			frames: [],
			selectedUrl: "",
		});
		if (!file) {
			$("opt-ai-estimate").textContent = "";
			return;
		}
		const est = estimateAnalysisDuration({
			fileSizeBytes: file.size,
			durationSec: 60,
			hardwareConcurrency: navigator.hardwareConcurrency || 4,
			deviceMemory: navigator.deviceMemory || 4,
			hasWebGpu: Boolean(navigator.gpu),
		});
		$("opt-ai-estimate").textContent =
			`Estimated time — Fast Voice+Visual: ${est.fastEstimateLabel} · Whisper AI (.srt): ${est.aiEstimateLabel}`;
		await runOptimizerScan(file, true);
	});

	$("opt-suggested-tags")?.addEventListener("click", (e) => {
		const tag = e.target.dataset?.suggestTag;
		if (tag) toggleSuggestedTag($("opt-tags"), tag);
	});
	$("opt-add-all-tags-btn")?.addEventListener("click", () =>
		addAllSuggestedTags({
			tagsInput: $("opt-tags"),
			title: $("opt-title").value,
			categoryId: $("opt-category").value,
			contentKind: $("opt-kind")?.value || "video",
			transcriptText: state.opt.transcriptText,
		}),
	);
	$("opt-thumb-rec-bar")?.addEventListener("click", async (e) => {
		const hook = e.target.dataset?.recHook;
		const badge = e.target.dataset?.recBadge;
		if (hook) $("opt-thumb-hook").value = hook;
		if (badge) $("opt-thumb-badge").value = badge;
		if (hook || badge) await generateOptimizerThumbnail();
	});

	$("opt-analyze-voice-btn")?.addEventListener("click", async () => {
		if (!state.opt.localBlob) return;
		await runOptimizerScan(state.opt.localBlob, false);
	});

	$("opt-transcribe-ai-btn")?.addEventListener("click", async () => {
		if (!state.opt.localBlob) return;
		$("opt-ai-status").textContent = "Preparing audio for Whisper AI...";
		try {
			if (!state.opt.localAnalysis?.pcm16k) {
				await runOptimizerScan(state.opt.localBlob, true);
				return;
			}
			const aiRes = await runOnDeviceSpeechAI(state.opt.localAnalysis.pcm16k, {
				durationSec: state.opt.localAnalysis.durationSec || 60,
				modelId: getSelectedSpeechModelId(),
				onProgress: (m) => {
					$("opt-ai-status").textContent = m;
				},
			});
			await applyOptimizerSrt(state.opt.localAnalysis, aiRes);
			showToast(
				`Generated .srt captions, spoken hook & AI-styled thumbnail in ${aiRes.elapsedSec}s (${aiRes.engineShort || aiRes.engine})`,
			);
		} catch (err) {
			$("opt-ai-status").textContent = err.message;
			showToast(err.message, true);
		}
	});

	$("opt-download-srt-btn")?.addEventListener("click", () => {
		const srt = $("opt-caption-srt")?.value.trim();
		if (!srt) return showToast("No generated .srt captions yet", true);
		downloadTextFile("captions.srt", srt, "application/x-subrip;charset=utf-8");
	});

	$("opt-auto-meta-btn")?.addEventListener("click", async () => {
		const selectedPls = state.opt.playlists.filter((p) =>
			state.opt.selectedPlaylistIds.has(p.id),
		);
		const opt = generateOptimalMetadata({
			title: $("opt-title").value,
			caption: $("opt-description").value,
			tags: $("opt-tags")
				.value.split(",")
				.map((s) => s.trim())
				.filter(Boolean),
			categoryId: $("opt-category").value,
			contentKind: "video",
			playlists: selectedPls,
			transcriptText: state.opt.transcriptText,
		});
		$("opt-title").value = opt.title;
		$("opt-description").value = opt.caption;
		$("opt-tags").value = opt.tags.join(", ");
		$("opt-category").value = opt.categoryId;
		if (!$("opt-thumb-hook").value.trim())
			$("opt-thumb-hook").value = opt.thumbnailHook;
		refreshOptimizerAudit();
		if (!$("opt-thumbnail-data").value) await generateOptimizerThumbnail();
		showToast(
			`Optimized title, category & attached ${selectedPls.length} playlist(s)`,
		);
	});

	$("opt-video-form")?.addEventListener("submit", async (e) => {
		e.preventDefault();
		const saveBtn = $("opt-save-btn");
		saveBtn.disabled = true;
		saveBtn.textContent = "Updating YouTube...";
		try {
			const addPlaylistIds = [...state.opt.selectedPlaylistIds].filter(
				(pid) => !state.opt.memberPlaylistIds.has(pid),
			);
			const outcome = await updateLiveYouTubeVideo({
				accountId: state.opt.accountId,
				videoId: state.opt.videoId,
				title: $("opt-title").value.trim(),
				description: $("opt-description").value,
				tags: $("opt-tags")
					.value.split(",")
					.map((s) => s.trim())
					.filter(Boolean),
				categoryId: $("opt-category").value,
				thumbnailDataUrl: $("opt-thumbnail-data").value,
				addPlaylistIds,
				captionSrt: $("opt-caption-srt").value.trim(),
			});
			await refreshAllAccountMetrics(state.opt.accountId);
			await refreshAll();
			closeVideoOptimizer();
			showToast(
				outcome.warning
					? `Video updated on YouTube (${outcome.warning})`
					: "Live video, playlists & thumbnail updated on YouTube!",
			);
		} catch (err) {
			showToast(err.message, true);
		} finally {
			saveBtn.disabled = false;
			saveBtn.textContent = "Update Live Video on YouTube";
		}
	});

	window.addEventListener("online", () => {
		$("offline-pill").classList.add("hidden");
		renderOverdueAlert();
		renderQueue();
		runForegroundScheduler();
	});
	window.addEventListener("offline", () => {
		$("offline-pill").classList.remove("hidden");
		renderOverdueAlert();
	});
}

function hasUnsavedComposeDraft() {
	return Boolean(
		$("post-title")?.value.trim() || $("post-caption")?.value.trim(),
	);
}

function promptAppUpdate(worker) {
	state.waitingWorker = worker;
	if (!state.schedulerBusy && !hasUnsavedComposeDraft()) {
		worker.postMessage({ type: "SKIP_WAITING" });
		return;
	}
	$("update-btn").classList.remove("hidden");
	showToast("New app update ready — tap Update");
}

async function checkRemoteVersionAndUpdate(manual = false) {
	try {
		const res = await fetch(`./version.json?t=${Date.now()}`, {
			cache: "no-store",
		});
		if (!res.ok) return false;
		const data = await res.json();
		if (!data?.version || data.version === APP_VERSION) return false;

		if (state.swRegistration) {
			await state.swRegistration.update().catch(() => {});
			if (state.swRegistration.waiting) {
				promptAppUpdate(state.swRegistration.waiting);
				return true;
			}
		}
		if (!state.schedulerBusy && !hasUnsavedComposeDraft()) {
			if ("caches" in window) {
				const keys = await caches.keys();
				await Promise.all(keys.map((k) => caches.delete(k)));
			}
			location.reload();
			return true;
		}
		$("update-btn").classList.remove("hidden");
		showToast(`Update v${data.version} available — tap Update`);
		return true;
	} catch (err) {
		if (manual) throw err;
		return false;
	}
}

function registerUpdatableServiceWorker() {
	if (!("serviceWorker" in navigator)) return;

	let reloading = false;
	navigator.serviceWorker.addEventListener("controllerchange", () => {
		if (reloading) return;
		if (state.schedulerBusy || hasUnsavedComposeDraft()) {
			$("update-btn").classList.remove("hidden");
			showToast("Update ready — tap Update when finished");
			return;
		}
		reloading = true;
		location.reload();
	});

	navigator.serviceWorker
		.register("./sw.js", { updateViaCache: "none" })
		.then((reg) => {
			state.swRegistration = reg;
			reg.update().catch(() => {});
			checkRemoteVersionAndUpdate(false);
			if (reg.waiting) promptAppUpdate(reg.waiting);

			reg.addEventListener("updatefound", () => {
				const nextWorker = reg.installing;
				if (!nextWorker) return;
				nextWorker.addEventListener("statechange", () => {
					if (
						nextWorker.state === "installed" &&
						navigator.serviceWorker.controller
					) {
						promptAppUpdate(nextWorker);
					}
				});
			});

			const triggerUpdateCheck = () => {
				reg.update().catch(() => {});
				checkRemoteVersionAndUpdate(false);
			};
			document.addEventListener("visibilitychange", () => {
				if (document.visibilityState === "visible") triggerUpdateCheck();
			});
			window.addEventListener("focus", triggerUpdateCheck);
			window.addEventListener("online", triggerUpdateCheck);
			setInterval(triggerUpdateCheck, 3 * 60_000);
		})
		.catch(() => {});
}

async function init() {
	registerUpdatableServiceWorker();
	if (!navigator.onLine) $("offline-pill").classList.remove("hidden");

	try {
		const savedActive = localStorage.getItem("cs_active_account");
		if (savedActive) state.activeAccountId = savedActive;
	} catch {}

	$("post-scheduled-at").value = toLocalInputValue();
	wireEvents();
	updateComposeCounters();

	const pendingOAuth =
		localStorage.getItem("cs_oauth_pending") ||
		sessionStorage.getItem("cs_oauth_pending");
	let oauthSucceeded = false;
	let shouldAutoSync = false;
	let savedReturnTab = "";
	try {
		shouldAutoSync = localStorage.getItem("cs_oauth_auto_sync") === "1";
		savedReturnTab = localStorage.getItem("cs_oauth_return_tab") || "";
		localStorage.removeItem("cs_oauth_auto_sync");
		localStorage.removeItem("cs_oauth_return_tab");
	} catch {}

	if (pendingOAuth) {
		localStorage.removeItem("cs_oauth_pending");
		sessionStorage.removeItem("cs_oauth_pending");
		try {
			const parsed = JSON.parse(pendingOAuth);
			await handleOAuthPayload(parsed);
			oauthSucceeded = !parsed?.error;
		} catch {}
	}

	const hashTab = location.hash.replace("#", "") || savedReturnTab;
	if (
		["queue", "compose", "calendar", "metrics", "accounts"].includes(hashTab)
	) {
		switchTab(hashTab);
	}

	try {
		const savedPl = localStorage.getItem("cs_last_playlist_url") || "";
		if (savedPl) $("post-playlist-url").value = savedPl;
	} catch {}
	renderNicheGuidance(true);
	await Promise.all([refreshAll(), initAppServices()]);
	updateReachInspector();
	loadChannelPlaylists(false);
	if (oauthSucceeded && shouldAutoSync) {
		await syncMetricsNow();
	}
	setInterval(runForegroundScheduler, 10_000);
}

init().catch((err) => showToast(err.message, true));
