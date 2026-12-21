import { cleanTranscriptText } from "./speech-utils.js";

export const YOUTUBE_CATEGORIES = [
	{ id: "27", label: "Education (Recommended)" },
	{ id: "28", label: "Science & Technology" },
	{ id: "26", label: "Howto & Style" },
	{ id: "24", label: "Entertainment" },
	{ id: "22", label: "People & Blogs" },
	{ id: "20", label: "Gaming" },
	{ id: "1", label: "Film & Animation" },
	{ id: "10", label: "Music" },
];

export const THUMBNAIL_STYLES = [
	{
		id: "proof-card",
		label: "Niche Concept + Focal Diagram",
		hint: "High-contrast dark background, niche diagram/icon & bold 3-5 word hook",
	},
	{
		id: "split-vs",
		label: "Split Comparison (VS / Before-After)",
		hint: "Dual-tone split screen with glowing VS badge — top CTR for comparisons",
	},
	{
		id: "big-stat",
		label: "Giant Stat / Curiosity Number",
		hint: "Massive metric/number callout paired with a 3-word curiosity hook",
	},
	{
		id: "video-frame",
		label: "Video Frame Pop + Dark Scrim",
		hint: "Uses sharpest analyzed frame from your video + crisp left-side text scrim",
	},
	{
		id: "minimal-pro",
		label: "Minimalist Clean Creator",
		hint: "Editorial bold sans-serif typography, corner pill & clean glass panel",
	},
];

export const THUMBNAIL_THEMES = {
	indigo: {
		name: "Electric Tech Blue",
		bgStart: "#090d16",
		bgEnd: "#1e1b4b",
		leftBg: "#0f172a",
		rightBg: "#312e81",
		accent: "#38bdf8",
		accent2: "#fde047",
		pillBg: "#ef4444",
		pillText: "#ffffff",
	},
	crimson: {
		name: "Urgent Red & Amber",
		bgStart: "#12090d",
		bgEnd: "#450a0a",
		leftBg: "#18181b",
		rightBg: "#7f1d1d",
		accent: "#ef4444",
		accent2: "#fde047",
		pillBg: "#f59e0b",
		pillText: "#090d16",
	},
	emerald: {
		name: "Proof Green & Cyan",
		bgStart: "#061311",
		bgEnd: "#064e3b",
		leftBg: "#042f2e",
		rightBg: "#065f46",
		accent: "#10b981",
		accent2: "#22d3ee",
		pillBg: "#fde047",
		pillText: "#090d16",
	},
	neon: {
		name: "Arcade Neon (Gaming)",
		bgStart: "#0b0716",
		bgEnd: "#3b0764",
		leftBg: "#090d16",
		rightBg: "#581c87",
		accent: "#22c55e",
		accent2: "#f43f5e",
		pillBg: "#22c55e",
		pillText: "#052e16",
	},
	cinema: {
		name: "Cinema Noir & Gold",
		bgStart: "#09090b",
		bgEnd: "#27272a",
		leftBg: "#09090b",
		rightBg: "#451a03",
		accent: "#f59e0b",
		accent2: "#38bdf8",
		pillBg: "#fde047",
		pillText: "#18181b",
	},
	violet: {
		name: "Stage Violet (Music)",
		bgStart: "#0e0718",
		bgEnd: "#4c1d95",
		leftBg: "#1e1b4b",
		rightBg: "#701a75",
		accent: "#c084fc",
		accent2: "#f472b6",
		pillBg: "#f472b6",
		pillText: "#090d16",
	},
};

export const THUMBNAIL_FONTS = {
	montserrat: {
		id: "montserrat",
		label: "Montserrat Black",
		weight: "900",
		family: "'Montserrat', 'Arial Black', system-ui, sans-serif",
		lineHeight: 1.06,
	},
	anton: {
		id: "anton",
		label: "Anton Display",
		weight: "400",
		family: "'Anton', 'Oswald', sans-serif",
		lineHeight: 1.02,
	},
	bebas: {
		id: "bebas",
		label: "Bebas Neue Tall",
		weight: "400",
		family: "'Bebas Neue', 'Anton', sans-serif",
		lineHeight: 0.98,
	},
	oswald: {
		id: "oswald",
		label: "Oswald Studio",
		weight: "700",
		family: "'Oswald', 'Montserrat', sans-serif",
		lineHeight: 1.04,
	},
	space: {
		id: "space",
		label: "Space Grotesk Tech",
		weight: "700",
		family: "'Space Grotesk', 'Montserrat', sans-serif",
		lineHeight: 1.08,
	},
};

export const THUMBNAIL_TEXT_STYLES = [
	{ id: "editorial-glow", label: "Pro Gradient + Accent Underline" },
	{ id: "pill-pop", label: "Key Word Pill Highlight" },
	{ id: "crisp-outline", label: "Crisp Studio Shadow Outline" },
	{ id: "glass-plate", label: "Frosted Glass Card Text" },
	{ id: "accent-stripe", label: "Accent Bar Headline" },
];

export const THUMBNAIL_VARIANTS = [
	{
		id: "var-montserrat-editorial",
		label: "Editorial Black (L)",
		fontId: "montserrat",
		fontScale: 1.0,
		textStyle: "editorial-glow",
	},
	{
		id: "var-anton-impact",
		label: "Cinema Condensed (XL)",
		fontId: "anton",
		fontScale: 1.14,
		textStyle: "crisp-outline",
	},
	{
		id: "var-bebas-glass",
		label: "Tall Glass Card (XXL)",
		fontId: "bebas",
		fontScale: 1.24,
		textStyle: "glass-plate",
	},
	{
		id: "var-space-modern",
		label: "Tech Studio (Medium)",
		fontId: "space",
		fontScale: 0.92,
		textStyle: "pill-pop",
	},
	{
		id: "var-oswald-bar",
		label: "Pro Accent Bar (L+)",
		fontId: "oswald",
		fontScale: 1.06,
		textStyle: "accent-stripe",
	},
];

function resolveFontSpec(fontId = "montserrat") {
	return THUMBNAIL_FONTS[fontId] || THUMBNAIL_FONTS.montserrat;
}

function makeCanvasFont(px, fontSpec, overrideWeight = "") {
	const f =
		typeof fontSpec === "string"
			? resolveFontSpec(fontSpec)
			: fontSpec || THUMBNAIL_FONTS.montserrat;
	return `${overrideWeight || f.weight} ${Math.round(px)}px ${f.family}`;
}

async function ensureThumbnailFontsLoaded() {
	if (typeof document === "undefined" || !document.fonts?.load) return;
	try {
		await Promise.race([
			Promise.all([
				document.fonts.ready,
				document.fonts.load('900 64px "Montserrat"'),
				document.fonts.load('400 64px "Anton"'),
				document.fonts.load('400 64px "Bebas Neue"'),
				document.fonts.load('700 64px "Oswald"'),
				document.fonts.load('700 64px "Space Grotesk"'),
			]),
			new Promise((r) => setTimeout(r, 900)),
		]);
	} catch {}
}

export const NICHE_PRESETS = {
	27: {
		name: "Education",
		recommendedStyle: "split-vs",
		recommendedTheme: "indigo",
		defaultBadge: "LEARN",
		visualMotif: "nodes",
		ctrRule:
			"Metaphor or X-vs-Y split + simplified concept diagram + 3-5 word curiosity gap (never repeat full title).",
		durationRule:
			"<=58s vertical for Shorts discovery OR 6-12 min deep-dive VOD for Search/Browse watch time.",
		sampleKeywords: ["explained", "system design", "tutorial", "architecture"],
	},
	28: {
		name: "Science & Technology",
		recommendedStyle: "big-stat",
		recommendedTheme: "indigo",
		defaultBadge: "BENCHMARK",
		visualMotif: "circuit",
		ctrRule:
			"High-contrast dark studio card + concrete performance metric (ms / % / x) + cyan/orange focal word.",
		durationRule: "<=58s fast demo Short OR 8-14 min hands-on breakdown.",
		sampleKeywords: [
			"tech explained",
			"performance",
			"benchmarks",
			"engineering",
		],
	},
	26: {
		name: "Howto & Style",
		recommendedStyle: "proof-card",
		recommendedTheme: "emerald",
		defaultBadge: "STEP-BY-STEP",
		visualMotif: "check",
		ctrRule:
			"Show the finished end-result + green checkmark or 0-to-100 transformation proof.",
		durationRule:
			"Tight step-by-step flow with timestamps & zero dead-air pauses.",
		sampleKeywords: ["how to", "step by step", "workflow", "guide"],
	},
	24: {
		name: "Entertainment",
		recommendedStyle: "video-frame",
		recommendedTheme: "crimson",
		defaultBadge: "STORY",
		visualMotif: "spark",
		ctrRule:
			"Brightest expressive keyframe + bold 2-4 word emotional punchline (crimson/yellow contrast).",
		durationRule: "Strong visual/vocal hook inside the first 2 seconds.",
		sampleKeywords: ["reaction", "breakdown", "highlights", "story"],
	},
	20: {
		name: "Gaming",
		recommendedStyle: "video-frame",
		recommendedTheme: "neon",
		defaultBadge: "CLUTCH",
		visualMotif: "reticle",
		ctrRule:
			"Peak action gameplay frame + neon RGB border + high-stakes 3-word hook.",
		durationRule: "Zero slow intros — start directly on peak action or stakes.",
		sampleKeywords: ["gameplay", "pro tips", "clutch", "guide"],
	},
	22: {
		name: "People & Blogs",
		recommendedStyle: "video-frame",
		recommendedTheme: "crimson",
		defaultBadge: "REAL TALK",
		visualMotif: "spark",
		ctrRule:
			"Personal high-contrast frame + honest 3-word tension/takeaway hook. (Note: Education/Tech often ranks better in Search.)",
		durationRule:
			"Cut rambling filler; start directly with tension or outcome.",
		sampleKeywords: ["creator journey", "behind the scenes", "insights"],
	},
	1: {
		name: "Film & Animation",
		recommendedStyle: "video-frame",
		recommendedTheme: "cinema",
		defaultBadge: "VISUAL ESSAY",
		visualMotif: "frame",
		ctrRule:
			"Atmospheric widescreen keyframe + minimal amber/gold title card with clean negative space.",
		durationRule: "Keep opening shot visually arresting within first 1.5s.",
		sampleKeywords: [
			"animation",
			"filmmaking",
			"visual storytelling",
			"breakdown",
		],
	},
	10: {
		name: "Music",
		recommendedStyle: "minimal-pro",
		recommendedTheme: "violet",
		defaultBadge: "NEW TRACK",
		visualMotif: "waves",
		ctrRule:
			"Vibrant stage/violet glow + clean track mood text & frequency art (avoid clutter).",
		durationRule: "Lead directly with the strongest chorus/hook for Shorts.",
		sampleKeywords: [
			"music production",
			"official audio",
			"session",
			"sound design",
		],
	},
};

export function getNichePreset(categoryId = "27") {
	return NICHE_PRESETS[String(categoryId || "27")] || NICHE_PRESETS["27"];
}

const STOP_WORDS = new Set([
	"a",
	"an",
	"and",
	"are",
	"as",
	"at",
	"be",
	"by",
	"do",
	"does",
	"for",
	"from",
	"how",
	"in",
	"into",
	"is",
	"it",
	"its",
	"of",
	"on",
	"or",
	"the",
	"to",
	"under",
	"use",
	"using",
	"what",
	"when",
	"why",
	"with",
	"your",
	"you",
	"explained",
	"minute",
	"seconds",
	"ep",
	"part",
	"series",
	"today",
	"compare",
	"comparing",
	"comparison",
	"difference",
	"differences",
	"video",
	"channel",
]);

export function optimizeTitleHook(rawTitle) {
	let text = String(rawTitle || "")
		.replace(/#\S+/g, "")
		.replace(/\s+/g, " ")
		.trim();
	if (!text) return "";

	let epSuffix = "";
	const leadEp = text.match(
		/^(?:EP|Episode|Part)\s*[-#:]?\s*(\d+)\s*[|:\-–—]\s*(.+)$/i,
	);
	if (leadEp) {
		epSuffix = ` | EP ${leadEp[1].padStart(2, "0")}`;
		text = leadEp[2].trim();
	} else {
		const trailEp = text.match(
			/^(.+?)\s*[|:\-–—]\s*(?:EP|Episode)\s*[-#:]?\s*(\d+)$/i,
		);
		if (trailEp) {
			text = trailEp[1].trim();
			epSuffix = ` | EP ${trailEp[2].padStart(2, "0")}`;
		}
	}

	if (text && /^[a-z]/.test(text)) {
		text = text[0].toUpperCase() + text.slice(1);
	}
	return `${text}${epSuffix}`.trim();
}

function cleanCompareTerm(raw, maxWords = 3) {
	const words = String(raw || "")
		.replace(/^[:|\-–—\s]+|[:|\-–—\s]+$/g, "")
		.split(/\s+/)
		.filter(Boolean);
	return words.slice(0, maxWords).join(" ").toUpperCase();
}

export function extractThumbnailPunchline(rawTitle, maxWords = 5) {
	const cleaned = optimizeTitleHook(rawTitle || "Creator Studio")
		.replace(/\s*\|\s*(?:EP|Part)\s*\d+$/i, "")
		.replace(/\s*\([^)]*\)\s*/g, " ")
		.replace(/\s+/g, " ")
		.trim();

	// Support 2-way ("A vs B") AND 3+-way ("WebSockets vs SSE vs Polling") comparisons cleanly without cutting off after a dangling "vs"
	const headPart = cleaned.split(":")[0].trim() || cleaned;
	const vsTermsRaw = headPart
		.split(/\s+(?:vs\.?|versus|·)\s+/i)
		.map((t) => cleanCompareTerm(t, 2))
		.filter(Boolean);

	if (vsTermsRaw.length >= 3) {
		const trio = vsTermsRaw.slice(0, 3);
		return {
			headline: trio.join(" VS "),
			leftSide: trio[0],
			middleSide: trio[1],
			rightSide: trio[2],
			compareItems: trio,
		};
	}
	if (vsTermsRaw.length === 2) {
		const [left, right] = vsTermsRaw;
		return {
			headline: `${left} VS ${right}`,
			leftSide: left,
			rightSide: right,
			compareItems: [left, right],
		};
	}

	const words = headPart.split(/\s+/).filter(Boolean).slice(0, maxWords);
	return {
		headline: words.join(" ").toUpperCase(),
		leftSide: "BEFORE",
		rightSide: "AFTER",
		compareItems: [],
	};
}

export function splitTitleForThumbnail(
	rawTitle,
	customBadge = "",
	contentKind = "video",
	categoryId = "27",
) {
	const cleaned = optimizeTitleHook(rawTitle || "Creator Studio Video");
	let badge = String(customBadge || "").trim();
	let headline = cleaned;

	const trailEp = cleaned.match(/^(.+?)\s*\|\s*(EP\s*\d+|Part\s*\d+)$/i);
	if (trailEp) {
		headline = trailEp[1].trim();
		if (!badge) badge = trailEp[2].toUpperCase();
	}
	const preset = getNichePreset(categoryId);
	if (!badge) {
		badge = contentKind === "short" ? "60s SHORT" : preset.defaultBadge;
	}

	const statMatch = cleaned.match(/\b(\d+(?:\.\d+)?(?:%|ms|x|k|m|s))\b/i);
	const bigStat = statMatch ? statMatch[1].toUpperCase() : "10X";

	const punch = extractThumbnailPunchline(headline, 5);
	return {
		badge,
		headline: punch.headline,
		leftSide: punch.leftSide,
		middleSide: punch.middleSide || "",
		rightSide: punch.rightSide,
		compareItems: punch.compareItems || [],
		bigStat,
	};
}

export function computeTextSpacing(
	fontSize,
	fontSpec = {},
	textStyle = "editorial-glow",
) {
	const fs = Math.max(16, Number(fontSize) || 64);
	const condensed =
		fontSpec?.id === "anton" ||
		fontSpec?.id === "bebas" ||
		fontSpec?.id === "oswald";
	const letterSpacingPx = condensed
		? Math.max(1.5, Number((fs * 0.025).toFixed(1)))
		: Math.max(0.5, Number((fs * 0.01).toFixed(1)));
	const wordGap = Math.round(fs * (condensed ? 0.3 : 0.25));
	const pillPadX = textStyle === "pill-pop" ? Math.round(fs * 0.16) : 0;
	const lineFactor = Math.max(1.16, (fontSpec?.lineHeight || 1.08) + 0.11);
	const lineHeight = Math.round(
		fs *
			(textStyle === "pill-pop" || textStyle === "glass-plate"
				? lineFactor + 0.06
				: lineFactor),
	);
	const sectionGap = Math.round(fs * 0.36);
	const badgeHeight = 46;
	return {
		letterSpacingPx,
		wordGap,
		pillPadX,
		lineHeight,
		sectionGap,
		badgeHeight,
	};
}

function measureSpacedLineWidth(
	ctx,
	line,
	spacing,
	highlightAllFn = () => false,
) {
	const words = String(line || "")
		.split(/\s+/)
		.filter(Boolean);
	let width = 0;
	for (let i = 0; i < words.length; i++) {
		const w = words[i];
		const wW = ctx.measureText(w).width;
		const isHl = highlightAllFn(w);
		width += wW + (isHl ? spacing.pillPadX * 2 : 0);
		if (i < words.length - 1) width += spacing.wordGap;
	}
	return width;
}

function wrapLines(ctx, text, maxWidth, maxLines = 3, spacing = null) {
	const words = String(text || "")
		.split(/\s+/)
		.filter(Boolean);
	const lines = [];
	let line = "";
	for (const w of words) {
		const candidate = line ? `${line} ${w}` : w;
		const width = spacing
			? measureSpacedLineWidth(ctx, candidate, spacing, (wd) =>
					POWER_WORD_RE.test(wd.replace(/[^a-z0-9%]/gi, "")),
				)
			: ctx.measureText(candidate).width;
		if (width <= maxWidth) {
			line = candidate;
		} else {
			if (line) lines.push(line);
			line = w;
			if (lines.length === maxLines) break;
		}
	}
	if (line && lines.length < maxLines) lines.push(line);
	return lines;
}

export function getThumbnailDimensions(contentKind = "video") {
	if (contentKind === "short") {
		return {
			width: 1080,
			height: 1920,
			aspect: "9 / 16",
			label: "1080×1920 (9:16 Short)",
		};
	}
	return {
		width: 1280,
		height: 720,
		aspect: "16 / 9",
		label: "1280×720 (16:9 Video)",
	};
}

const POWER_WORD_RE =
	/^(?:\d+(?:\.\d+)?(?:%|ms|x|k|m|s)?|vs|fail|fails|broken|crash|never|stop|secret|why|fast|10x|zero|top|best|free|new|pro|truth|fix|fixed|alert|wins|winner)$/i;

export function recommendThumbnailConfig({
	title = "",
	categoryId = "27",
	contentKind = "video",
	hasFrame = false,
	analysis = null,
	transcriptText = "",
} = {}) {
	const preset = getNichePreset(categoryId);
	const clean = String(title || "").trim();
	const transcriptSnippet = String(transcriptText || "").slice(0, 260);
	const combinedText = `${clean} ${transcriptSnippet}`.trim();
	const dur = Number(analysis?.durationSec || 0);
	const wpm = Number(analysis?.realWpm || analysis?.estimatedWpm || 0);
	const firstVoiceDelay = analysis?.firstVoiceDelaySec;
	const comp = analysis?.frameComposition || null;
	const avgBrightness = Number(analysis?.avgBrightness ?? 128);
	const avgContrast = Number(analysis?.avgContrast ?? 42);
	const avgSaturation = Number(comp?.avgSaturation ?? 0.3);
	const dominantTone = comp?.dominantTone || "balanced";
	const reasons = [];

	let style = preset.recommendedStyle;
	let theme = preset.recommendedTheme;

	if (/\b(?:vs\.?|versus)\b/i.test(clean)) {
		style = "split-vs";
		reasons.push(
			"Title compares two concepts -> Split VS layout drives highest curiosity",
		);
	} else if (
		/\b\d+(?:\.\d+)?(?:%|ms|x|k|m|s)\b/i.test(combinedText) &&
		!/\b(?:EP|Part)\s*\d+\b/i.test(
			clean.replace(/\d+(?:\.\d+)?(?:%|ms|x|k|m|s)/gi, ""),
		)
	) {
		style = "big-stat";
		reasons.push(
			"Detected concrete number/metric -> Giant Stat hook pulls focus immediately",
		);
	} else if (
		hasFrame &&
		(["20", "24", "22", "1"].includes(String(categoryId)) || avgContrast >= 38)
	) {
		style = "video-frame";
		reasons.push(
			"High-contrast frame sampled from your video -> Video Frame + Scrim recommended",
		);
	} else {
		reasons.push(`${preset.name} niche defaults to ${style} layout`);
	}

	// AI Theme selection combining semantic sentiment + analyzed frame color tone
	if (
		/\b(?:fail(?:s|ed|ing)?|crash(?:es|ed|ing)?|burns|dead|mistake(?:s)?|stop|broken|danger|warning)\b/i.test(
			combinedText,
		)
	) {
		theme = "crimson";
		reasons.push(
			"Urgent/mistake keywords detected -> Crimson & Amber palette for high alert CTR",
		);
	} else if (
		/\b(?:fix|fixed|fast|speed|scale|wins|best|steps|proven|profit|growth)\b/i.test(
			combinedText,
		) &&
		["26", "27", "28"].includes(String(categoryId))
	) {
		theme = "emerald";
	} else if (hasFrame && dominantTone === "warm") {
		theme = "indigo";
		reasons.push(
			"Warm video footage analyzed -> Electric Blue & Yellow palette creates color separation",
		);
	} else if (hasFrame && dominantTone === "cool") {
		theme = "crimson";
		reasons.push(
			"Cool video footage analyzed -> Warm Amber & Red palette adds visual pop",
		);
	} else if (hasFrame && dominantTone === "dark") {
		theme = "neon";
	}

	// Analysis-driven Badge recommendation
	const epMatch = optimizeTitleHook(clean).match(
		/\|\s*(EP\s*\d+|Part\s*\d+)$/i,
	);
	const punchPreview = extractThumbnailPunchline(clean || "Creator Studio", 5);
	let recommendedBadge = "";
	if (epMatch) {
		recommendedBadge = epMatch[1].toUpperCase();
	} else if (dur > 0 && dur <= 60) {
		recommendedBadge = `${Math.round(dur)}s SHORT`;
		reasons.push(
			`Detected ${Math.round(dur)}s runtime -> "${recommendedBadge}" sets instant expectations`,
		);
	} else if (punchPreview.compareItems?.length >= 3) {
		recommendedBadge = "3-WAY COMPARE";
		reasons.push(
			"Detected 3-way comparison -> Multi-panel VS showdown displays every option",
		);
	} else if (dur >= 300) {
		recommendedBadge = "DEEP DIVE";
		reasons.push(
			`Long-form ${Math.round(dur / 60)}m video -> "DEEP DIVE" signals complete value`,
		);
	} else if (wpm >= 165) {
		recommendedBadge = "FAST GUIDE";
		reasons.push(
			`Fast speech (${wpm} WPM) -> "FAST GUIDE" highlights dense pacing`,
		);
	} else {
		recommendedBadge =
			contentKind === "short" ? "60s SHORT" : preset.defaultBadge;
	}

	// Analysis-driven Thumbnail Hook (complete punchy phrase, never dangling "VS")
	let recommendedHook = punchPreview.headline;
	if (transcriptText && (!clean || clean.length < 14)) {
		const firstSentence = String(transcriptText).split(/[.!?]/)[0].trim();
		const spokenPunch = extractThumbnailPunchline(firstSentence, 4).headline;
		if (spokenPunch && spokenPunch.length >= 6) {
			recommendedHook = spokenPunch;
			reasons.push("Extracted opening spoken hook from Whisper AI transcript");
		}
	} else if (
		firstVoiceDelay !== null &&
		firstVoiceDelay !== undefined &&
		firstVoiceDelay > 1.8 &&
		!/\b(?:WHY|HOW|STOP)\b/i.test(recommendedHook)
	) {
		const words = recommendedHook.split(/\s+/).slice(0, 3).join(" ");
		recommendedHook = `WHY ${words}`;
		reasons.push(
			`Voice starts at ${firstVoiceDelay}s -> strengthened visual hook with "WHY" curiosity opener`,
		);
	}

	const textSide =
		contentKind === "short"
			? comp?.safeVerticalZone || "top"
			: comp?.safeTextZone || "left";
	const focusPoint = comp?.focusPoint || {
		xNorm: textSide === "left" ? 0.75 : 0.25,
		yNorm: 0.48,
	};
	const frameBoost = {
		brightness: avgBrightness < 85 ? 1.18 : avgBrightness > 185 ? 0.93 : 1.04,
		contrast: avgContrast < 36 ? 1.24 : 1.1,
		saturate: avgSaturation < 0.25 ? 1.26 : 1.14,
	};
	const scrimStrength = avgBrightness > 165 ? 0.95 : 0.9;

	if (comp && hasFrame) {
		reasons.push(
			`Local CV placed headline on ${textSide.toUpperCase()} opposite subject focus (${Math.round(focusPoint.xNorm * 100)}%, ${Math.round(focusPoint.yNorm * 100)}%)`,
		);
	}

	return {
		style,
		theme,
		recommendedHook,
		recommendedBadge,
		reasons,
		dimensions: getThumbnailDimensions(contentKind),
		aiStyling: {
			textSide,
			focusPoint,
			scrimStrength,
			frameBoost,
			dominantTone,
		},
	};
}

function drawSunburstRays(
	ctx,
	cx,
	cy,
	radius,
	color = "rgba(255,255,255,0.06)",
	rays = 16,
) {
	ctx.save();
	ctx.translate(cx, cy);
	const step = (Math.PI * 2) / rays;
	ctx.fillStyle = color;
	for (let i = 0; i < rays; i += 2) {
		ctx.beginPath();
		ctx.moveTo(0, 0);
		ctx.arc(0, 0, radius, i * step, (i + 0.8) * step);
		ctx.closePath();
		ctx.fill();
	}
	ctx.restore();
}

function drawCuriosityArrow(
	ctx,
	x1,
	y1,
	cx,
	cy,
	x2,
	y2,
	color = "#ef4444",
	scale = 1,
) {
	ctx.save();
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	ctx.strokeStyle = "rgba(0,0,0,0.8)";
	ctx.lineWidth = 18 * scale;
	ctx.beginPath();
	ctx.moveTo(x1, y1);
	ctx.quadraticCurveTo(cx, cy, x2, y2);
	ctx.stroke();

	ctx.strokeStyle = color;
	ctx.lineWidth = 10 * scale;
	ctx.beginPath();
	ctx.moveTo(x1, y1);
	ctx.quadraticCurveTo(cx, cy, x2, y2);
	ctx.stroke();

	const angle = Math.atan2(y2 - cy, x2 - cx);
	const headLen = 30 * scale;
	ctx.fillStyle = color;
	ctx.strokeStyle = "rgba(0,0,0,0.85)";
	ctx.lineWidth = 5 * scale;
	ctx.beginPath();
	ctx.moveTo(x2, y2);
	ctx.lineTo(
		x2 - headLen * Math.cos(angle - Math.PI / 6),
		y2 - headLen * Math.sin(angle - Math.PI / 6),
	);
	ctx.lineTo(
		x2 - headLen * Math.cos(angle + Math.PI / 6),
		y2 - headLen * Math.sin(angle + Math.PI / 6),
	);
	ctx.closePath();
	ctx.stroke();
	ctx.fill();
	ctx.restore();
}

function drawVignetteAndRim(ctx, w, h, palette) {
	ctx.save();
	const edge = ctx.createRadialGradient(
		w * 0.5,
		h * 0.48,
		Math.min(w, h) * 0.3,
		w * 0.5,
		h * 0.5,
		Math.max(w, h) * 0.78,
	);
	edge.addColorStop(0, "transparent");
	edge.addColorStop(1, "rgba(2, 4, 12, 0.58)");
	ctx.fillStyle = edge;
	ctx.fillRect(0, 0, w, h);

	// Subtle studio hairline inner border + top accent beam
	ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
	ctx.lineWidth = 2;
	ctx.strokeRect(1, 1, w - 2, h - 2);

	const topBar = ctx.createLinearGradient(0, 0, w, 0);
	topBar.addColorStop(0, "transparent");
	topBar.addColorStop(0.5, palette.accent2);
	topBar.addColorStop(1, "transparent");
	ctx.fillStyle = topBar;
	ctx.fillRect(0, 0, w, 5);
	ctx.restore();
}

function drawNicheArt(ctx, motif, palette, cx, cy, scale = 1) {
	ctx.save();
	ctx.translate(cx, cy);
	ctx.scale(scale, scale);

	// Tilted dark-glass focal card backdrop (-4 deg for dynamic creator polish)
	ctx.save();
	ctx.rotate(-0.06);
	ctx.shadowColor = "rgba(0,0,0,0.75)";
	ctx.shadowBlur = 32;
	ctx.fillStyle = "rgba(9, 13, 24, 0.92)";
	ctx.strokeStyle = palette.accent;
	ctx.lineWidth = 5;
	ctx.beginPath();
	ctx.roundRect(-185, -175, 370, 350, 26);
	ctx.fill();
	ctx.stroke();
	ctx.shadowBlur = 0;

	if (motif === "nodes" || motif === "circuit") {
		// High-CTR red fail spike vs smooth glowing scale curve inside dark glass monitor
		ctx.fillStyle = "rgba(255,255,255,0.08)";
		ctx.fillRect(-150, -135, 300, 36);
		ctx.fillStyle = "#ef4444";
		ctx.beginPath();
		ctx.arc(-125, -117, 7, 0, Math.PI * 2);
		ctx.fill();
		ctx.fillStyle = "#f59e0b";
		ctx.beginPath();
		ctx.arc(-103, -117, 7, 0, Math.PI * 2);
		ctx.fill();
		ctx.fillStyle = "#22c55e";
		ctx.beginPath();
		ctx.arc(-81, -117, 7, 0, Math.PI * 2);
		ctx.fill();

		// Red failure spike curve
		ctx.strokeStyle = "#ef4444";
		ctx.lineWidth = 6;
		ctx.beginPath();
		ctx.moveTo(-140, 85);
		ctx.lineTo(-75, 70);
		ctx.lineTo(-10, -45);
		ctx.lineTo(40, 95);
		ctx.lineTo(145, 95);
		ctx.stroke();

		// Glowing cyan/green smooth winning curve
		ctx.strokeStyle = palette.accent2;
		ctx.lineWidth = 8;
		ctx.beginPath();
		ctx.moveTo(-140, 75);
		ctx.quadraticCurveTo(-20, 40, 145, -60);
		ctx.stroke();

		// Glowing node endpoints
		for (const [nx, ny, c] of [
			[-140, 75, palette.accent],
			[145, -60, palette.accent2],
		]) {
			ctx.fillStyle = c;
			ctx.beginPath();
			ctx.arc(nx, ny, 14, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.fillStyle = "#22c55e";
		ctx.font = "900 28px Impact, 'Arial Black', system-ui, sans-serif";
		ctx.fillText("10X FASTER", -140, 138);
	} else if (motif === "check") {
		ctx.fillStyle = `${palette.accent}25`;
		ctx.strokeStyle = palette.accent2;
		ctx.lineWidth = 8;
		ctx.beginPath();
		ctx.arc(0, -15, 95, 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
		ctx.strokeStyle = "#22c55e";
		ctx.lineWidth = 20;
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		ctx.beginPath();
		ctx.moveTo(-48, -10);
		ctx.lineTo(-10, 28);
		ctx.lineTo(54, -48);
		ctx.stroke();
		ctx.fillStyle = "#fde047";
		ctx.font = "900 32px Impact, 'Arial Black', system-ui, sans-serif";
		ctx.textAlign = "center";
		ctx.fillText("PROVEN FIX", 0, 128);
	} else if (motif === "waves") {
		for (let i = 0; i < 8; i++) {
			const h = [80, 165, 220, 130, 240, 185, 110, 150][i];
			const bx = -148 + i * 39;
			const by = -10 - h / 2;
			ctx.fillStyle = i % 2 === 0 ? palette.accent : palette.accent2;
			ctx.beginPath();
			ctx.roundRect(bx, by, 22, h, 11);
			ctx.fill();
		}
	} else if (motif === "reticle") {
		ctx.strokeStyle = palette.accent2;
		ctx.lineWidth = 7;
		ctx.beginPath();
		ctx.arc(0, -10, 96, 0, Math.PI * 2);
		ctx.stroke();
		ctx.strokeStyle = "#ef4444";
		ctx.beginPath();
		ctx.arc(0, -10, 48, 0, Math.PI * 2);
		ctx.stroke();
		ctx.beginPath();
		ctx.moveTo(-125, -10);
		ctx.lineTo(125, -10);
		ctx.moveTo(0, -135);
		ctx.lineTo(0, 115);
		ctx.stroke();
		ctx.fillStyle = palette.accent2;
		ctx.font = "900 28px Impact, 'Arial Black', system-ui, sans-serif";
		ctx.textAlign = "center";
		ctx.fillText("INSANE PRO", 0, 132);
	} else {
		drawSunburstRays(ctx, 0, 0, 165, `${palette.accent2}33`, 12);
		ctx.fillStyle = palette.accent2;
		ctx.font = "900 84px Impact, 'Arial Black', system-ui, sans-serif";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText("WOW", 0, 0);
	}
	ctx.restore();
	ctx.restore();
}

function drawPillBadge(
	ctx,
	text,
	x,
	y,
	palette,
	scale = 1,
	align = "left",
	fontSpec = THUMBNAIL_FONTS.montserrat,
) {
	ctx.save();
	const fs = Math.round(24 * scale);
	ctx.font = makeCanvasFont(
		fs,
		fontSpec === THUMBNAIL_FONTS.anton || fontSpec === THUMBNAIL_FONTS.bebas
			? THUMBNAIL_FONTS.montserrat
			: fontSpec,
		"800",
	);
	const padX = Math.round(20 * scale);
	const dotR = Math.round(5 * scale);
	const h = Math.round(46 * scale);
	const labelW = ctx.measureText(text).width;
	const pillW = Math.min(Math.round(540 * scale), labelW + padX * 2 + dotR * 3);
	let rx = x;
	if (align === "center" || align === true) rx = x - pillW / 2;
	else if (align === "right") rx = x - pillW;

	ctx.shadowColor = "rgba(0,0,0,0.55)";
	ctx.shadowBlur = 16;
	ctx.shadowOffsetY = 4;

	ctx.fillStyle = palette.pillBg;
	ctx.beginPath();
	ctx.roundRect(rx, y, pillW, h, Math.round(10 * scale));
	ctx.fill();

	ctx.shadowBlur = 0;
	ctx.shadowOffsetY = 0;
	ctx.strokeStyle = "rgba(255,255,255,0.28)";
	ctx.lineWidth = Math.max(1.5, Math.round(1.5 * scale));
	ctx.beginPath();
	ctx.roundRect(rx, y, pillW, h, Math.round(10 * scale));
	ctx.stroke();

	const dotX = rx + padX * 0.72 + dotR;
	const dotY = y + h / 2;
	ctx.fillStyle = palette.pillText;
	ctx.beginPath();
	ctx.arc(dotX, dotY, dotR, 0, Math.PI * 2);
	ctx.fill();

	ctx.fillStyle = palette.pillText;
	ctx.textBaseline = "middle";
	ctx.fillText(text, dotX + dotR * 2.1, y + h / 2 + 1);
	ctx.restore();
}

function drawOutlinedHeadline(
	ctx,
	lines,
	x,
	startY,
	fontSize,
	accentColor,
	{
		centered = false,
		align = "",
		fontSpec = THUMBNAIL_FONTS.montserrat,
		textStyle = "editorial-glow",
	} = {},
) {
	ctx.save();
	const f =
		typeof fontSpec === "string"
			? resolveFontSpec(fontSpec)
			: fontSpec || THUMBNAIL_FONTS.montserrat;
	const sp = computeTextSpacing(fontSize, f, textStyle);
	ctx.font = makeCanvasFont(fontSize, f);
	if ("letterSpacing" in ctx) ctx.letterSpacing = `${sp.letterSpacingPx}px`;
	ctx.textBaseline = "top";
	const resolvedAlign = align || (centered ? "center" : "left");
	const lh = sp.lineHeight;
	let y = startY;
	const anyPowerWord = lines.some((ln) =>
		ln
			.split(/\s+/)
			.some((w) => POWER_WORD_RE.test(w.replace(/[^a-z0-9%]/gi, ""))),
	);

	// Measure actual spaced width per line for crisp alignment & frosted box padding
	const lineWidths = lines.map((ln, idx) =>
		measureSpacedLineWidth(ctx, ln, sp, (w) => {
			const bare = w.replace(/[^a-z0-9%]/gi, "");
			return anyPowerWord ? POWER_WORD_RE.test(bare) : idx === lines.length - 1;
		}),
	);
	const maxBlockW = Math.max(0, ...lineWidths);
	const totalBlockH = lines.length > 0 ? (lines.length - 1) * lh + fontSize : 0;
	const blockLeft =
		resolvedAlign === "center"
			? x - maxBlockW / 2
			: resolvedAlign === "right"
				? x - maxBlockW
				: x;

	if (textStyle === "glass-plate" && lines.length) {
		const padX = Math.round(fontSize * 0.34);
		const padY = Math.round(fontSize * 0.24);
		ctx.save();
		ctx.shadowColor = "rgba(0,0,0,0.65)";
		ctx.shadowBlur = 28;
		ctx.fillStyle = "rgba(8, 12, 24, 0.62)";
		ctx.beginPath();
		ctx.roundRect(
			blockLeft - padX,
			startY - padY,
			maxBlockW + padX * 2,
			totalBlockH + padY * 2,
			20,
		);
		ctx.fill();
		ctx.shadowBlur = 0;
		ctx.strokeStyle = "rgba(255,255,255,0.18)";
		ctx.lineWidth = 2;
		ctx.stroke();
		ctx.restore();
	} else if (
		textStyle === "accent-stripe" &&
		lines.length &&
		resolvedAlign !== "center"
	) {
		const barGap = Math.round(fontSize * 0.28);
		const stripeX =
			resolvedAlign === "right"
				? blockLeft + maxBlockW + barGap
				: blockLeft - barGap - 8;
		ctx.save();
		const sGrad = ctx.createLinearGradient(0, startY, 0, startY + totalBlockH);
		sGrad.addColorStop(0, accentColor);
		sGrad.addColorStop(1, "rgba(255,255,255,0.45)");
		ctx.fillStyle = sGrad;
		ctx.shadowColor = accentColor;
		ctx.shadowBlur = 14;
		ctx.beginPath();
		ctx.roundRect(stripeX, startY + 4, 8, Math.max(24, totalBlockH - 8), 4);
		ctx.fill();
		ctx.restore();
	}

	for (let i = 0; i < lines.length; i++) {
		const words = lines[i].split(/\s+/).filter(Boolean);
		const totalW = lineWidths[i];
		let curX = x;
		if (resolvedAlign === "center") curX = x - totalW / 2;
		else if (resolvedAlign === "right") curX = x - totalW;

		for (let wi = 0; wi < words.length; wi++) {
			const w = words[wi];
			const bare = w.replace(/[^a-z0-9%]/gi, "");
			const highlight = anyPowerWord
				? POWER_WORD_RE.test(bare)
				: i === lines.length - 1;
			const wWidth = ctx.measureText(w).width;

			if (highlight && textStyle === "pill-pop") {
				const px = sp.pillPadX;
				const py = Math.round(fontSize * 0.08);
				ctx.save();
				ctx.shadowColor = accentColor;
				ctx.shadowBlur = 18;
				ctx.fillStyle = accentColor;
				ctx.beginPath();
				ctx.roundRect(curX, y - py * 0.3, wWidth + px * 2, fontSize + py, 12);
				ctx.fill();
				ctx.restore();

				ctx.fillStyle = "#090d16";
				ctx.fillText(w, curX + px, y);
				curX += wWidth + px * 2 + sp.wordGap;
			} else {
				ctx.save();
				ctx.shadowColor = highlight ? "rgba(0,0,0,0.85)" : "rgba(0,0,0,0.88)";
				ctx.shadowBlur = textStyle === "crisp-outline" ? 12 : 22;
				ctx.shadowOffsetY = Math.max(4, Math.round(fontSize * 0.06));

				if (textStyle === "crisp-outline") {
					ctx.lineWidth = Math.max(6, Math.round(fontSize * 0.085));
					ctx.lineJoin = "round";
					ctx.strokeStyle = "rgba(5, 8, 16, 0.92)";
					ctx.strokeText(w, curX, y);
				} else {
					ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.04));
					ctx.lineJoin = "round";
					ctx.strokeStyle = "rgba(4, 7, 15, 0.65)";
					ctx.strokeText(w, curX, y);
				}

				if (highlight) {
					ctx.fillStyle = accentColor;
					ctx.fillText(w, curX, y);
					if (textStyle === "editorial-glow") {
						ctx.shadowBlur = 12;
						ctx.shadowOffsetY = 0;
						ctx.fillRect(
							curX,
							y + fontSize * 0.98,
							wWidth,
							Math.max(5, Math.round(fontSize * 0.075)),
						);
					}
				} else {
					const textGrad = ctx.createLinearGradient(0, y, 0, y + fontSize);
					textGrad.addColorStop(0, "#ffffff");
					textGrad.addColorStop(0.8, "#f8fafc");
					textGrad.addColorStop(1, "#e2e8f0");
					ctx.fillStyle = textGrad;
					ctx.fillText(w, curX, y);
				}
				ctx.restore();
				curX += wWidth + sp.wordGap;
			}
		}
		y += lh;
	}
	ctx.restore();
}

function drawGridBackground(ctx, w, h, step = 64) {
	ctx.save();
	ctx.strokeStyle = "rgba(255,255,255,0.055)";
	ctx.lineWidth = 1;
	for (let x = 0; x <= w; x += step) {
		ctx.beginPath();
		ctx.moveTo(x, 0);
		ctx.lineTo(x, h);
		ctx.stroke();
	}
	for (let y = 0; y <= h; y += step) {
		ctx.beginPath();
		ctx.moveTo(0, y);
		ctx.lineTo(w, y);
		ctx.stroke();
	}
	// Subtle tech intersection dots
	ctx.fillStyle = "rgba(255,255,255,0.09)";
	for (let x = step; x < w; x += step * 2) {
		for (let y = step; y < h; y += step * 2) {
			ctx.beginPath();
			ctx.arc(x, y, 2.2, 0, Math.PI * 2);
			ctx.fill();
		}
	}
	ctx.restore();
}

function drawAmbientGlows(ctx, w, h, palette, focalX = 0.78, focalY = 0.45) {
	ctx.save();
	const g1 = ctx.createRadialGradient(
		w * focalX,
		h * focalY,
		20,
		w * focalX,
		h * focalY,
		Math.max(w, h) * 0.55,
	);
	g1.addColorStop(0, `${palette.accent}52`);
	g1.addColorStop(0.55, `${palette.accent}1A`);
	g1.addColorStop(1, "transparent");
	ctx.fillStyle = g1;
	ctx.fillRect(0, 0, w, h);

	const oppX = focalX > 0.5 ? 0.14 : 0.86;
	const g2 = ctx.createRadialGradient(
		w * oppX,
		h * 0.18,
		10,
		w * oppX,
		h * 0.18,
		Math.max(w, h) * 0.42,
	);
	g2.addColorStop(0, `${palette.accent2}2E`);
	g2.addColorStop(1, "transparent");
	ctx.fillStyle = g2;
	ctx.fillRect(0, 0, w, h);
	ctx.restore();
}

function drawSpotlightRing(ctx, cx, cy, radius, color) {
	ctx.save();
	const glow = ctx.createRadialGradient(
		cx,
		cy,
		radius * 0.15,
		cx,
		cy,
		radius * 1.35,
	);
	glow.addColorStop(0, "transparent");
	glow.addColorStop(0.55, `${color}40`);
	glow.addColorStop(1, "transparent");
	ctx.fillStyle = glow;
	ctx.beginPath();
	ctx.arc(cx, cy, radius * 1.35, 0, Math.PI * 2);
	ctx.fill();

	ctx.strokeStyle = color;
	ctx.lineWidth = 4;
	ctx.setLineDash([16, 12]);
	ctx.beginPath();
	ctx.arc(cx, cy, radius, 0, Math.PI * 2);
	ctx.stroke();
	ctx.restore();
}

async function drawEnhancedFrame(ctx, imgSrc, drawFn) {
	if (!imgSrc) return;
	await new Promise((resolve) => {
		const img = new Image();
		img.onload = () => {
			try {
				drawFn(img);
			} finally {
				resolve();
			}
		};
		img.onerror = resolve;
		img.src = imgSrc;
	});
}

function applyCanvasColorBoost(
	ctx,
	boost = { brightness: 1.04, contrast: 1.1, saturate: 1.14 },
	blurPx = 0,
) {
	if ("filter" in ctx) {
		const blurPart = blurPx > 0 ? `blur(${blurPx}px) ` : "";
		ctx.filter = `${blurPart}brightness(${boost.brightness}) contrast(${boost.contrast}) saturate(${boost.saturate})`;
	}
}

function fitFontSizeToLines(
	ctx,
	text,
	maxWidth,
	startFs,
	minFs = 36,
	maxLines = 3,
	fontSpec = THUMBNAIL_FONTS.montserrat,
	textStyle = "editorial-glow",
) {
	for (let fs = startFs; fs >= minFs; fs -= 4) {
		ctx.font = makeCanvasFont(fs, fontSpec);
		const sp = computeTextSpacing(fs, fontSpec, textStyle);
		if ("letterSpacing" in ctx) ctx.letterSpacing = `${sp.letterSpacingPx}px`;
		const words = String(text || "")
			.split(/\s+/)
			.filter(Boolean);
		const anyTooWide = words.some(
			(w) => ctx.measureText(w).width + sp.pillPadX * 2 > maxWidth * 0.94,
		);
		if (
			!anyTooWide &&
			wrapLines(ctx, text, maxWidth * 0.96, maxLines, sp).length <= maxLines
		) {
			if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
			return fs;
		}
	}
	if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
	return minFs;
}

async function drawBlurredFrameBackdrop(
	ctx,
	frameDataUrl,
	dims,
	ai,
	palette,
	blurAmount = 16,
) {
	if (!frameDataUrl) return false;
	let rendered = false;
	await drawEnhancedFrame(ctx, frameDataUrl, (img) => {
		const scale = Math.max(dims.width / img.width, dims.height / img.height);
		const w = img.width * scale * 1.08;
		const h = img.height * scale * 1.08;
		ctx.save();
		if ("filter" in ctx) {
			applyCanvasColorBoost(
				ctx,
				{
					brightness: Math.max(0.76, (ai?.frameBoost?.brightness || 1) * 0.88),
					contrast: Math.max(1.08, ai?.frameBoost?.contrast || 1.12),
					saturate: Math.min(1.5, (ai?.frameBoost?.saturate || 1.12) * 1.15),
				},
				blurAmount,
			);
			ctx.drawImage(img, (dims.width - w) / 2, (dims.height - h) / 2, w, h);
		} else if (blurAmount > 0) {
			const off = document.createElement("canvas");
			off.width = 64;
			off.height = 36;
			const octx = off.getContext("2d");
			octx?.drawImage(img, 0, 0, 64, 36);
			ctx.imageSmoothingEnabled = true;
			ctx.drawImage(off, 0, 0, dims.width, dims.height);
		} else {
			ctx.drawImage(img, (dims.width - w) / 2, (dims.height - h) / 2, w, h);
		}
		ctx.restore();
		// Balanced dark gradient scrim so video background radiates clearly while text keeps crisp contrast
		const veil = ctx.createLinearGradient(0, 0, dims.width, dims.height);
		veil.addColorStop(0, "rgba(6, 9, 18, 0.36)");
		veil.addColorStop(1, "rgba(9, 13, 28, 0.54)");
		ctx.fillStyle = veil;
		ctx.fillRect(0, 0, dims.width, dims.height);
		rendered = true;
	});
	return rendered;
}

function drawVsEmblem(ctx, x, y, radius, fontSize) {
	ctx.save();
	ctx.shadowColor = "rgba(253,224,71,0.55)";
	ctx.shadowBlur = 20;
	ctx.fillStyle = "#090d16";
	ctx.strokeStyle = "#fde047";
	ctx.lineWidth = Math.max(5, Math.round(radius * 0.12));
	ctx.beginPath();
	ctx.arc(x, y, radius, 0, Math.PI * 2);
	ctx.fill();
	ctx.stroke();
	ctx.restore();

	ctx.save();
	ctx.fillStyle = "#fde047";
	ctx.font = makeCanvasFont(fontSize, THUMBNAIL_FONTS.montserrat, "900");
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.fillText("VS", x, y + 2);
	ctx.restore();
}

export async function generateCustomThumbnailDataUrl({
	title,
	hookText = "",
	badge = "",
	style = "proof-card",
	theme = "indigo",
	categoryId = "27",
	contentKind = "video",
	frameDataUrl = "",
	blurBg = false,
	blurAmount = 16,
	fontId = "montserrat",
	fontScale = 1.0,
	textStyle = "editorial-glow",
	analysis = null,
	transcriptText = "",
} = {}) {
	if (typeof document === "undefined") return "";
	await ensureThumbnailFontsLoaded();
	const dims = getThumbnailDimensions(contentKind);
	const isShort = contentKind === "short";
	const canvas = document.createElement("canvas");
	canvas.width = dims.width;
	canvas.height = dims.height;
	const ctx = canvas.getContext("2d");
	if (!ctx) return "";

	const fontSpec = resolveFontSpec(fontId);
	const fScale = Math.min(1.38, Math.max(0.78, Number(fontScale) || 1.0));
	const scaleFs = (base) => Math.round(base * fScale);
	const preset = getNichePreset(categoryId);
	const palette =
		THUMBNAIL_THEMES[theme || preset.recommendedTheme] ||
		THUMBNAIL_THEMES.indigo;
	const parts = splitTitleForThumbnail(
		hookText || title,
		badge,
		contentKind,
		categoryId,
	);
	const displayHeadline =
		(hookText ? String(hookText).toUpperCase().trim() : parts.headline) ||
		parts.headline;
	const aiRec = recommendThumbnailConfig({
		title,
		categoryId,
		contentKind,
		hasFrame: Boolean(frameDataUrl),
		analysis,
		transcriptText,
	});
	const ai = aiRec.aiStyling;

	// Base gradient fill
	const grad = ctx.createLinearGradient(0, 0, dims.width, dims.height);
	grad.addColorStop(0, palette.bgStart);
	grad.addColorStop(0.55, palette.leftBg);
	grad.addColorStop(1, palette.bgEnd);
	ctx.fillStyle = grad;
	ctx.fillRect(0, 0, dims.width, dims.height);

	// Render selected video frame behind ANY style (blurred when blurBg=true, crisp ambient when blurBg=false)
	const hasBlurredBg = Boolean(frameDataUrl && style !== "video-frame");
	if (hasBlurredBg) {
		await drawBlurredFrameBackdrop(
			ctx,
			frameDataUrl,
			dims,
			ai,
			palette,
			blurBg ? Math.max(4, Number(blurAmount) || 14) : 0,
		);
	}

	if (style === "video-frame" && frameDataUrl) {
		await drawEnhancedFrame(ctx, frameDataUrl, (img) => {
			const scale = Math.max(dims.width / img.width, dims.height / img.height);
			const w = img.width * scale;
			const h = img.height * scale;
			ctx.save();
			applyCanvasColorBoost(
				ctx,
				ai.frameBoost,
				blurBg ? Math.max(8, Math.round(blurAmount * 0.65)) : 0,
			);
			ctx.drawImage(img, (dims.width - w) / 2, (dims.height - h) / 2, w, h);
			ctx.restore();
		});
		const fx = Math.round(ai.focusPoint.xNorm * dims.width);
		const fy = Math.round(ai.focusPoint.yNorm * dims.height);

		if (isShort) {
			const textOnBottom = ai.textSide === "bottom";
			const scrim = textOnBottom
				? ctx.createLinearGradient(0, 560, 0, dims.height - 160)
				: ctx.createLinearGradient(0, 140, 0, 1340);
			if (textOnBottom) {
				scrim.addColorStop(0, "rgba(9, 13, 22, 0.10)");
				scrim.addColorStop(0.42, "rgba(9, 13, 22, 0.68)");
				scrim.addColorStop(1, `rgba(9, 13, 22, ${ai.scrimStrength})`);
			} else {
				scrim.addColorStop(0, `rgba(9, 13, 22, ${ai.scrimStrength})`);
				scrim.addColorStop(0.55, "rgba(9, 13, 22, 0.56)");
				scrim.addColorStop(1, "rgba(9, 13, 22, 0.14)");
			}
			ctx.fillStyle = scrim;
			ctx.fillRect(0, 0, dims.width, dims.height);

			drawSpotlightRing(
				ctx,
				fx,
				textOnBottom ? Math.min(820, Math.max(360, fy)) : Math.max(980, fy),
				135,
				palette.accent2,
			);

			const badgeY = textOnBottom ? 930 : 240;
			drawPillBadge(
				ctx,
				parts.badge,
				dims.width / 2,
				badgeY,
				palette,
				1.28,
				"center",
				fontSpec,
			);
			const fs = fitFontSizeToLines(
				ctx,
				displayHeadline,
				880,
				scaleFs(displayHeadline.length > 24 ? 92 : 108),
				48,
				3,
				fontSpec,
				textStyle,
			);
			const sp = computeTextSpacing(fs, fontSpec, textStyle);
			const headY = badgeY + Math.round(sp.badgeHeight * 1.28) + sp.sectionGap;
			ctx.font = makeCanvasFont(fs, fontSpec);
			const lines = wrapLines(ctx, displayHeadline, 880, 3, sp);
			drawOutlinedHeadline(
				ctx,
				lines,
				dims.width / 2,
				headY,
				fs,
				palette.accent2,
				{
					centered: true,
					fontSpec,
					textStyle,
				},
			);
		} else {
			const textOnRight = ai.textSide === "right";
			const scrim = textOnRight
				? ctx.createLinearGradient(dims.width, 0, 220, 0)
				: ctx.createLinearGradient(0, 0, 1060, 0);
			scrim.addColorStop(0, `rgba(9, 13, 22, ${ai.scrimStrength})`);
			scrim.addColorStop(0.58, "rgba(9, 13, 22, 0.70)");
			scrim.addColorStop(1, "rgba(9, 13, 22, 0.08)");
			ctx.fillStyle = scrim;
			ctx.fillRect(0, 0, dims.width, dims.height);

			drawSpotlightRing(ctx, fx, fy, 110, palette.accent2);

			const edgeX = textOnRight ? dims.width - 72 : 72;
			const align = textOnRight ? "right" : "left";
			drawPillBadge(ctx, parts.badge, edgeX, 68, palette, 1.0, align, fontSpec);
			const fs = fitFontSizeToLines(
				ctx,
				displayHeadline,
				700,
				scaleFs(displayHeadline.length > 26 ? 78 : 92),
				44,
				3,
				fontSpec,
				textStyle,
			);
			const sp = computeTextSpacing(fs, fontSpec, textStyle);
			const headY = 68 + sp.badgeHeight + sp.sectionGap;
			ctx.font = makeCanvasFont(fs, fontSpec);
			const lines = wrapLines(ctx, displayHeadline, 700, 3, sp);
			drawOutlinedHeadline(ctx, lines, edgeX, headY, fs, palette.accent2, {
				align,
				fontSpec,
				textStyle,
			});
		}
	} else if (style === "split-vs") {
		const compareList =
			parts.compareItems && parts.compareItems.length >= 3
				? parts.compareItems.slice(0, 3)
				: null;
		const panelAlpha = hasBlurredBg ? 0.52 : 0.94;

		if (compareList && isShort) {
			const bandColors = [
				["#3b0a12", "#7f1d1d", "#fca5a5"],
				["#1e1b4b", "#3730a3", "#fde047"],
				["#064e3b", "#047857", "#86efac"],
			];
			const bandH = dims.height / 3;
			ctx.save();
			ctx.globalAlpha = panelAlpha;
			compareList.forEach((_, idx) => {
				const g = ctx.createLinearGradient(
					0,
					idx * bandH,
					0,
					(idx + 1) * bandH,
				);
				g.addColorStop(0, bandColors[idx][0]);
				g.addColorStop(1, bandColors[idx][1]);
				ctx.fillStyle = g;
				ctx.fillRect(0, idx * bandH, dims.width, bandH);
			});
			ctx.restore();

			for (const divY of [bandH, bandH * 2]) {
				ctx.strokeStyle = "rgba(253,224,71,0.75)";
				ctx.lineWidth = 4;
				ctx.beginPath();
				ctx.moveTo(0, divY);
				ctx.lineTo(dims.width, divY);
				ctx.stroke();
			}
			drawPillBadge(
				ctx,
				parts.badge,
				dims.width / 2,
				165,
				palette,
				1.2,
				"center",
				fontSpec,
			);
			compareList.forEach((term, idx) => {
				const fs = fitFontSizeToLines(
					ctx,
					term,
					900,
					scaleFs(96),
					44,
					2,
					fontSpec,
					textStyle,
				);
				const sp = computeTextSpacing(fs, fontSpec, textStyle);
				ctx.font = makeCanvasFont(fs, fontSpec);
				const lines = wrapLines(ctx, term, 900, 2, sp);
				const blockH =
					lines.length > 0 ? (lines.length - 1) * sp.lineHeight + fs : fs;
				const bandMid = idx === 0 ? 395 : idx * bandH + bandH / 2;
				const yPos = Math.round(bandMid - blockH / 2);
				drawOutlinedHeadline(
					ctx,
					lines,
					dims.width / 2,
					yPos,
					fs,
					bandColors[idx][2],
					{
						centered: true,
						fontSpec,
						textStyle,
					},
				);
			});
			drawVsEmblem(ctx, dims.width / 2, bandH, 58, 40);
			drawVsEmblem(ctx, dims.width / 2, bandH * 2, 58, 40);
		} else if (compareList && !isShort) {
			const colColors = [
				["#2d0912", "#691420", "#fca5a5"],
				["#172554", "#1e3a8a", "#38bdf8"],
				["#053328", "#065f46", "#fde047"],
			];
			const colW = dims.width / 3;
			ctx.save();
			ctx.globalAlpha = panelAlpha;
			compareList.forEach((_, idx) => {
				const g = ctx.createLinearGradient(
					idx * colW,
					0,
					(idx + 1) * colW,
					dims.height,
				);
				g.addColorStop(0, colColors[idx][0]);
				g.addColorStop(1, colColors[idx][1]);
				ctx.fillStyle = g;
				ctx.fillRect(idx * colW, 0, colW + 2, dims.height);
			});
			ctx.restore();

			for (const xDiv of [colW, colW * 2]) {
				ctx.save();
				ctx.strokeStyle = "rgba(255,255,255,0.28)";
				ctx.lineWidth = 3;
				ctx.beginPath();
				ctx.moveTo(xDiv + 12, 0);
				ctx.lineTo(xDiv - 12, dims.height);
				ctx.stroke();
				ctx.restore();
			}

			drawPillBadge(
				ctx,
				parts.badge,
				dims.width / 2,
				42,
				palette,
				0.96,
				"center",
				fontSpec,
			);
			compareList.forEach((term, idx) => {
				const centerX = colW * idx + colW / 2;
				drawPillBadge(
					ctx,
					`#${idx + 1}`,
					centerX,
					152,
					{ pillBg: "#0f172a", pillText: colColors[idx][2] },
					0.72,
					"center",
					fontSpec,
				);
				const fs = fitFontSizeToLines(
					ctx,
					term,
					colW - 72,
					scaleFs(64),
					32,
					3,
					fontSpec,
					textStyle,
				);
				const sp = computeTextSpacing(fs, fontSpec, textStyle);
				const headY =
					152 + Math.round(sp.badgeHeight * 0.72) + sp.sectionGap + 12;
				ctx.font = makeCanvasFont(fs, fontSpec);
				const lines = wrapLines(ctx, term, colW - 72, 3, sp);
				drawOutlinedHeadline(
					ctx,
					lines,
					centerX,
					headY,
					fs,
					colColors[idx][2],
					{
						centered: true,
						fontSpec,
						textStyle,
					},
				);
			});
			drawVsEmblem(ctx, colW, 560, 48, 32);
			drawVsEmblem(ctx, colW * 2, 560, 48, 32);
		} else if (isShort) {
			ctx.save();
			ctx.globalAlpha = panelAlpha;
			const topG = ctx.createLinearGradient(0, 0, 0, 960);
			topG.addColorStop(0, "#3b0a12");
			topG.addColorStop(1, "#7f1d1d");
			ctx.fillStyle = topG;
			ctx.fillRect(0, 0, dims.width, 980);

			const botG = ctx.createLinearGradient(0, 860, 0, dims.height);
			botG.addColorStop(0, "#065f46");
			botG.addColorStop(1, "#022c22");
			ctx.fillStyle = botG;
			ctx.beginPath();
			ctx.moveTo(0, 1020);
			ctx.lineTo(dims.width, 860);
			ctx.lineTo(dims.width, dims.height);
			ctx.lineTo(0, dims.height);
			ctx.closePath();
			ctx.fill();
			ctx.restore();

			ctx.strokeStyle = "rgba(255,255,255,0.45)";
			ctx.lineWidth = 4;
			ctx.beginPath();
			ctx.moveTo(0, 1020);
			ctx.lineTo(dims.width, 860);
			ctx.stroke();

			drawPillBadge(
				ctx,
				parts.badge,
				dims.width / 2,
				235,
				palette,
				1.25,
				"center",
				fontSpec,
			);
			const topFs = fitFontSizeToLines(
				ctx,
				parts.leftSide,
				860,
				scaleFs(94),
				46,
				2,
				fontSpec,
				textStyle,
			);
			const topSp = computeTextSpacing(topFs, fontSpec, textStyle);
			const topY =
				235 + Math.round(topSp.badgeHeight * 1.25) + topSp.sectionGap + 18;
			ctx.font = makeCanvasFont(topFs, fontSpec);
			const topLines = wrapLines(ctx, parts.leftSide, 860, 2, topSp);
			drawOutlinedHeadline(
				ctx,
				topLines,
				dims.width / 2,
				topY,
				topFs,
				"#fca5a5",
				{
					centered: true,
					fontSpec,
					textStyle,
				},
			);

			drawVsEmblem(ctx, dims.width / 2, 940, 82, 58);

			const botFs = fitFontSizeToLines(
				ctx,
				parts.rightSide,
				860,
				scaleFs(94),
				46,
				2,
				fontSpec,
				textStyle,
			);
			const botSp = computeTextSpacing(botFs, fontSpec, textStyle);
			ctx.font = makeCanvasFont(botFs, fontSpec);
			const botLines = wrapLines(ctx, parts.rightSide, 860, 2, botSp);
			drawOutlinedHeadline(
				ctx,
				botLines,
				dims.width / 2,
				1110,
				botFs,
				"#86efac",
				{
					centered: true,
					fontSpec,
					textStyle,
				},
			);
		} else {
			ctx.save();
			ctx.globalAlpha = panelAlpha;
			const leftG = ctx.createLinearGradient(0, 0, 660, 720);
			leftG.addColorStop(0, "#240a10");
			leftG.addColorStop(1, "#691420");
			ctx.fillStyle = leftG;
			ctx.fillRect(0, 0, 680, 720);

			const rightG = ctx.createLinearGradient(600, 0, 1280, 720);
			rightG.addColorStop(0, "#065f46");
			rightG.addColorStop(1, "#022c22");
			ctx.fillStyle = rightG;
			ctx.beginPath();
			ctx.moveTo(680, 0);
			ctx.lineTo(1280, 0);
			ctx.lineTo(1280, 720);
			ctx.lineTo(590, 720);
			ctx.closePath();
			ctx.fill();
			ctx.restore();

			ctx.strokeStyle = "rgba(255,255,255,0.45)";
			ctx.lineWidth = 4;
			ctx.beginPath();
			ctx.moveTo(680, 0);
			ctx.lineTo(590, 720);
			ctx.stroke();

			drawVsEmblem(ctx, 635, 360, 60, 42);

			drawPillBadge(ctx, parts.badge, 56, 54, palette, 1.0, "left", fontSpec);
			drawPillBadge(
				ctx,
				"OPTION A",
				56,
				138,
				{ pillBg: "#dc2626", pillText: "#fff" },
				0.72,
				"left",
				fontSpec,
			);
			const lFs = fitFontSizeToLines(
				ctx,
				parts.leftSide,
				480,
				scaleFs(70),
				36,
				3,
				fontSpec,
				textStyle,
			);
			const lSp = computeTextSpacing(lFs, fontSpec, textStyle);
			const leftHeadY =
				138 + Math.round(lSp.badgeHeight * 0.72) + lSp.sectionGap;
			ctx.font = makeCanvasFont(lFs, fontSpec);
			const leftLines = wrapLines(ctx, parts.leftSide, 480, 3, lSp);
			drawOutlinedHeadline(ctx, leftLines, 56, leftHeadY, lFs, "#fca5a5", {
				fontSpec,
				textStyle,
			});

			drawPillBadge(
				ctx,
				"OPTION B",
				745,
				138,
				{ pillBg: "#16a34a", pillText: "#fff" },
				0.72,
				"left",
				fontSpec,
			);
			const rFs = fitFontSizeToLines(
				ctx,
				parts.rightSide,
				480,
				scaleFs(70),
				36,
				3,
				fontSpec,
				textStyle,
			);
			const rSp = computeTextSpacing(rFs, fontSpec, textStyle);
			const rightHeadY =
				138 + Math.round(rSp.badgeHeight * 0.72) + rSp.sectionGap;
			ctx.font = makeCanvasFont(rFs, fontSpec);
			const rightLines = wrapLines(ctx, parts.rightSide, 480, 3, rSp);
			drawOutlinedHeadline(ctx, rightLines, 745, rightHeadY, rFs, "#fde047", {
				fontSpec,
				textStyle,
			});
		}
	} else if (style === "big-stat") {
		drawGridBackground(ctx, dims.width, dims.height, isShort ? 72 : 64);
		drawAmbientGlows(ctx, dims.width, dims.height, palette, 0.3, 0.36);
		if (isShort) {
			drawPillBadge(
				ctx,
				parts.badge,
				dims.width / 2,
				240,
				palette,
				1.3,
				"center",
				fontSpec,
			);

			const statFs = scaleFs(210);
			const statY = 340;
			ctx.save();
			ctx.font = makeCanvasFont(statFs, fontSpec);
			ctx.textAlign = "center";
			ctx.textBaseline = "top";
			ctx.shadowColor = "rgba(0,0,0,0.72)";
			ctx.shadowBlur = 24;
			const statGrad = ctx.createLinearGradient(0, statY, 0, statY + statFs);
			statGrad.addColorStop(0, "#ffffff");
			statGrad.addColorStop(0.45, palette.accent2);
			statGrad.addColorStop(1, palette.accent);
			ctx.fillStyle = statGrad;
			ctx.fillText(parts.bigStat, dims.width / 2, statY);
			ctx.restore();

			const fs = fitFontSizeToLines(
				ctx,
				displayHeadline,
				880,
				scaleFs(90),
				46,
				3,
				fontSpec,
				textStyle,
			);
			const sp = computeTextSpacing(fs, fontSpec, textStyle);
			const headY = statY + Math.round(statFs * 0.96) + sp.sectionGap;
			ctx.font = makeCanvasFont(fs, fontSpec);
			const lines = wrapLines(ctx, displayHeadline, 880, 3, sp);
			drawOutlinedHeadline(
				ctx,
				lines,
				dims.width / 2,
				headY,
				fs,
				palette.accent2,
				{
					centered: true,
					fontSpec,
					textStyle,
				},
			);
			drawNicheArt(
				ctx,
				preset.visualMotif,
				palette,
				dims.width / 2,
				Math.max(1280, headY + lines.length * sp.lineHeight + 210),
				1.05,
			);
		} else {
			drawPillBadge(ctx, parts.badge, 72, 62, palette, 1.0, "left", fontSpec);

			const statFs = scaleFs(168);
			const statY = 136;
			ctx.save();
			ctx.font = makeCanvasFont(statFs, fontSpec);
			ctx.textBaseline = "top";
			ctx.shadowColor = "rgba(0,0,0,0.72)";
			ctx.shadowBlur = 24;
			const statGrad = ctx.createLinearGradient(0, statY, 0, statY + statFs);
			statGrad.addColorStop(0, "#ffffff");
			statGrad.addColorStop(0.42, palette.accent2);
			statGrad.addColorStop(1, palette.accent);
			ctx.fillStyle = statGrad;
			ctx.fillText(parts.bigStat, 72, statY);
			ctx.restore();

			const fs = fitFontSizeToLines(
				ctx,
				displayHeadline,
				720,
				scaleFs(72),
				42,
				2,
				fontSpec,
				textStyle,
			);
			const sp = computeTextSpacing(fs, fontSpec, textStyle);
			const headY = Math.min(
				410,
				statY + Math.round(statFs * 0.96) + sp.sectionGap,
			);
			ctx.font = makeCanvasFont(fs, fontSpec);
			const lines = wrapLines(ctx, displayHeadline, 720, 2, sp);
			drawOutlinedHeadline(ctx, lines, 72, headY, fs, palette.accent2, {
				fontSpec,
				textStyle,
			});
			drawNicheArt(ctx, preset.visualMotif, palette, 1015, 325, 0.94);
		}
	} else if (style === "minimal-pro") {
		drawAmbientGlows(ctx, dims.width, dims.height, palette, 0.78, 0.28);
		if (isShort) {
			ctx.save();
			ctx.shadowColor = "rgba(0,0,0,0.58)";
			ctx.shadowBlur = 32;
			ctx.fillStyle = hasBlurredBg
				? "rgba(9, 13, 24, 0.56)"
				: "rgba(9, 13, 24, 0.76)";
			ctx.strokeStyle = "rgba(255,255,255,0.16)";
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.roundRect(72, 260, 936, 1140, 32);
			ctx.fill();
			ctx.stroke();
			ctx.restore();

			ctx.fillStyle = palette.accent2;
			ctx.beginPath();
			ctx.roundRect(120, 286, 840, 7, 4);
			ctx.fill();

			drawPillBadge(
				ctx,
				parts.badge,
				dims.width / 2,
				340,
				palette,
				1.3,
				"center",
				fontSpec,
			);
			const fs = fitFontSizeToLines(
				ctx,
				displayHeadline,
				820,
				scaleFs(displayHeadline.length > 26 ? 90 : 104),
				48,
				4,
				fontSpec,
				textStyle,
			);
			const sp = computeTextSpacing(fs, fontSpec, textStyle);
			const headY = 340 + Math.round(sp.badgeHeight * 1.3) + sp.sectionGap;
			ctx.font = makeCanvasFont(fs, fontSpec);
			const lines = wrapLines(ctx, displayHeadline, 820, 4, sp);
			drawOutlinedHeadline(
				ctx,
				lines,
				dims.width / 2,
				headY,
				fs,
				palette.accent2,
				{
					centered: true,
					fontSpec,
					textStyle,
				},
			);
		} else {
			ctx.save();
			ctx.shadowColor = "rgba(0,0,0,0.58)";
			ctx.shadowBlur = 30;
			ctx.fillStyle = hasBlurredBg
				? "rgba(9, 13, 24, 0.56)"
				: "rgba(9, 13, 24, 0.76)";
			ctx.strokeStyle = "rgba(255,255,255,0.16)";
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.roundRect(56, 56, 1168, 560, 28);
			ctx.fill();
			ctx.stroke();
			ctx.restore();

			const barG = ctx.createLinearGradient(0, 88, 0, 580);
			barG.addColorStop(0, palette.accent2);
			barG.addColorStop(1, palette.accent);
			ctx.fillStyle = barG;
			ctx.beginPath();
			ctx.roundRect(80, 92, 8, 488, 4);
			ctx.fill();

			drawPillBadge(ctx, parts.badge, 120, 100, palette, 1.0, "left", fontSpec);
			const fs = fitFontSizeToLines(
				ctx,
				displayHeadline,
				980,
				scaleFs(displayHeadline.length > 26 ? 74 : 88),
				44,
				3,
				fontSpec,
				textStyle,
			);
			const sp = computeTextSpacing(fs, fontSpec, textStyle);
			const headY = 100 + sp.badgeHeight + sp.sectionGap;
			ctx.font = makeCanvasFont(fs, fontSpec);
			const lines = wrapLines(ctx, displayHeadline, 980, 3, sp);
			drawOutlinedHeadline(ctx, lines, 120, headY, fs, palette.accent2, {
				fontSpec,
				textStyle,
			});
		}
	} else {
		// proof-card (clean studio backdrop + glossy glass card with live shot or niche visual)
		drawGridBackground(ctx, dims.width, dims.height, isShort ? 72 : 64);
		drawAmbientGlows(
			ctx,
			dims.width,
			dims.height,
			palette,
			isShort ? 0.5 : 0.78,
			isShort ? 0.65 : 0.45,
		);
		if (isShort) {
			drawPillBadge(
				ctx,
				parts.badge,
				dims.width / 2,
				245,
				palette,
				1.3,
				"center",
				fontSpec,
			);
			const fs = fitFontSizeToLines(
				ctx,
				displayHeadline,
				880,
				scaleFs(displayHeadline.length > 24 ? 90 : 106),
				48,
				3,
				fontSpec,
				textStyle,
			);
			const sp = computeTextSpacing(fs, fontSpec, textStyle);
			const headY = 245 + Math.round(sp.badgeHeight * 1.3) + sp.sectionGap;
			ctx.font = makeCanvasFont(fs, fontSpec);
			const lines = wrapLines(ctx, displayHeadline, 880, 3, sp);
			drawOutlinedHeadline(
				ctx,
				lines,
				dims.width / 2,
				headY,
				fs,
				palette.accent2,
				{
					centered: true,
					fontSpec,
					textStyle,
				},
			);

			if (frameDataUrl) {
				await drawEnhancedFrame(ctx, frameDataUrl, (img) => {
					ctx.save();
					ctx.translate(dims.width / 2, 1210);
					ctx.rotate(-0.025);
					ctx.shadowColor = "rgba(0,0,0,0.75)";
					ctx.shadowBlur = 32;
					ctx.beginPath();
					ctx.roundRect(-290, -185, 580, 370, 24);
					ctx.clip();
					applyCanvasColorBoost(ctx, ai.frameBoost);
					const sc = Math.max(580 / img.width, 370 / img.height);
					ctx.drawImage(
						img,
						-(img.width * sc) / 2,
						-(img.height * sc) / 2,
						img.width * sc,
						img.height * sc,
					);
					ctx.restore();
					ctx.save();
					ctx.translate(dims.width / 2, 1210);
					ctx.rotate(-0.025);
					ctx.strokeStyle = "rgba(255,255,255,0.4)";
					ctx.lineWidth = 3;
					ctx.beginPath();
					ctx.roundRect(-290, -185, 580, 370, 24);
					ctx.stroke();
					ctx.restore();
				});
			} else {
				drawNicheArt(
					ctx,
					preset.visualMotif,
					palette,
					dims.width / 2,
					1210,
					1.2,
				);
			}
		} else {
			drawPillBadge(ctx, parts.badge, 72, 64, palette, 1.0, "left", fontSpec);
			const fs = fitFontSizeToLines(
				ctx,
				displayHeadline,
				690,
				scaleFs(displayHeadline.length > 26 ? 72 : 84),
				42,
				3,
				fontSpec,
				textStyle,
			);
			const sp = computeTextSpacing(fs, fontSpec, textStyle);
			const headY = 64 + sp.badgeHeight + sp.sectionGap;
			ctx.font = makeCanvasFont(fs, fontSpec);
			const lines = wrapLines(ctx, displayHeadline, 690, 3, sp);
			drawOutlinedHeadline(ctx, lines, 72, headY, fs, palette.accent2, {
				fontSpec,
				textStyle,
			});

			if (frameDataUrl) {
				await drawEnhancedFrame(ctx, frameDataUrl, (img) => {
					ctx.save();
					ctx.translate(1010, 345);
					ctx.rotate(-0.03);
					ctx.shadowColor = "rgba(0,0,0,0.75)";
					ctx.shadowBlur = 32;
					ctx.beginPath();
					ctx.roundRect(-215, -185, 430, 370, 24);
					ctx.clip();
					applyCanvasColorBoost(ctx, ai.frameBoost);
					const sc = Math.max(430 / img.width, 370 / img.height);
					ctx.drawImage(
						img,
						-(img.width * sc) / 2,
						-(img.height * sc) / 2,
						img.width * sc,
						img.height * sc,
					);
					ctx.restore();
					ctx.save();
					ctx.translate(1010, 345);
					ctx.rotate(-0.03);
					ctx.strokeStyle = "rgba(255,255,255,0.4)";
					ctx.lineWidth = 3;
					ctx.beginPath();
					ctx.roundRect(-215, -185, 430, 370, 24);
					ctx.stroke();
					ctx.restore();
				});
			} else {
				drawNicheArt(ctx, preset.visualMotif, palette, 1015, 325, 0.94);
			}
		}
	}

	drawVignetteAndRim(ctx, dims.width, dims.height, palette);
	return canvas.toDataURL("image/jpeg", 0.92);
}

function createAbortErrorLocal(message = "Operation cancelled") {
	const err = new Error(message);
	err.name = "AbortError";
	return err;
}

export async function generateThumbnailVariations(
	baseOptions = {},
	{ onProgress = null, signal = null } = {},
) {
	const results = [];
	for (let i = 0; i < THUMBNAIL_VARIANTS.length; i++) {
		if (signal?.aborted) throw createAbortErrorLocal();
		const variant = THUMBNAIL_VARIANTS[i];
		const dataUrl = await generateCustomThumbnailDataUrl({
			...baseOptions,
			fontId: variant.fontId,
			fontScale: variant.fontScale,
			textStyle: variant.textStyle,
		});
		results.push({
			...variant,
			dataUrl,
		});
		if (onProgress) {
			onProgress({
				stage: "thumbnails",
				done: results.length,
				total: THUMBNAIL_VARIANTS.length,
				remaining: Math.max(0, THUMBNAIL_VARIANTS.length - results.length),
				state: "active",
				message: `Generating thumbnail ${results.length}/${THUMBNAIL_VARIANTS.length}`,
				detail: `Thumbnail variant ${results.length} of ${THUMBNAIL_VARIANTS.length}`,
			});
		}
		if (i < THUMBNAIL_VARIANTS.length - 1) {
			await new Promise((r) => setTimeout(r, 0));
		}
	}
	return results;
}

export function resizeImageFileToCanvasDataUrl(file, contentKind = "video") {
	const { width: targetW, height: targetH } =
		getThumbnailDimensions(contentKind);
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			const img = new Image();
			img.onload = () => {
				const canvas = document.createElement("canvas");
				canvas.width = targetW;
				canvas.height = targetH;
				const ctx = canvas.getContext("2d");
				const scale = Math.max(targetW / img.width, targetH / img.height);
				const w = img.width * scale;
				const h = img.height * scale;
				ctx.drawImage(img, (targetW - w) / 2, (targetH - h) / 2, w, h);
				resolve(canvas.toDataURL("image/jpeg", 0.9));
			};
			img.onerror = () => reject(new Error("Could not decode selected image"));
			img.src = reader.result;
		};
		reader.onerror = () => reject(new Error("Failed to read image file"));
		reader.readAsDataURL(file);
	});
}

export function extractSearchTags(
	title,
	existingTags = [],
	contentKind = "video",
	categoryId = "27",
	transcriptText = "",
) {
	const cleanExisting = (existingTags || [])
		.map((t) =>
			String(t).replace(/^#+/, "").replace(/\s+/g, " ").trim().toLowerCase(),
		)
		.filter(Boolean);

	const preset = getNichePreset(categoryId);
	const coreTitle = optimizeTitleHook(title).replace(
		/\s*\|\s*(?:EP|Part)\s*\d+$/i,
		"",
	);
	const sourceWords =
		`${coreTitle} ${String(transcriptText || "").slice(0, 400)}`
			.toLowerCase()
			.replace(/[^a-z0-9\s+/.-]/g, " ")
			.split(/\s+/)
			.filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

	const titleTokens = coreTitle
		.toLowerCase()
		.replace(/[^a-z0-9\s+/.-]/g, " ")
		.split(/\s+/)
		.filter((w) => w.length >= 2 && !STOP_WORDS.has(w));

	const freq = new Map();
	for (const w of sourceWords) freq.set(w, (freq.get(w) || 0) + 1);
	const topSpoken = [...freq.entries()]
		.sort((a, b) => b[1] - a[1])
		.map(([w]) => w)
		.slice(0, 6);

	const suggestions = [];
	if (coreTitle && coreTitle.length <= 45)
		suggestions.push(coreTitle.toLowerCase());
	for (let i = 0; i < titleTokens.length - 1; i++) {
		suggestions.push(`${titleTokens[i]} ${titleTokens[i + 1]}`);
	}
	if (titleTokens.length >= 2) {
		const primaryPhrase = `${titleTokens[0]} ${titleTokens[1]}`;
		suggestions.push(
			`${primaryPhrase} explained`,
			`${primaryPhrase} ${String(categoryId) === "26" ? "tutorial" : "guide"}`,
		);
	}
	for (const w of [...titleTokens, ...topSpoken, ...preset.sampleKeywords]) {
		if (w.length >= 3) suggestions.push(w);
	}
	if (contentKind === "short") suggestions.push("youtube shorts");

	const seen = new Set();
	const out = [];
	let charBudget = 0;
	for (const raw of [...cleanExisting, ...suggestions]) {
		const tag = raw.trim();
		if (!tag || seen.has(tag)) continue;
		if (charBudget + tag.length + 2 > 420 || out.length >= 12) break;
		seen.add(tag);
		out.push(tag);
		charBudget += tag.length + 2;
	}
	return out;
}

export function suggestSelectableTags({
	title = "",
	existingTags = [],
	categoryId = "27",
	contentKind = "video",
	transcriptText = "",
} = {}) {
	const cleanExisting = new Set(
		(existingTags || [])
			.map((t) =>
				String(t).replace(/^#+/, "").replace(/\s+/g, " ").trim().toLowerCase(),
			)
			.filter(Boolean),
	);
	const candidates = extractSearchTags(
		title,
		[],
		contentKind,
		categoryId,
		transcriptText,
	);
	return candidates.map((tag) => ({
		tag,
		selected: cleanExisting.has(tag),
	}));
}

const AUTO_STOP_WORDS = new Set([
	...STOP_WORDS,
	"about",
	"after",
	"again",
	"against",
	"all",
	"also",
	"am",
	"any",
	"because",
	"been",
	"before",
	"being",
	"between",
	"both",
	"but",
	"can",
	"could",
	"did",
	"doing",
	"during",
	"each",
	"few",
	"further",
	"had",
	"has",
	"have",
	"having",
	"he",
	"her",
	"here",
	"hers",
	"herself",
	"him",
	"himself",
	"his",
	"i",
	"if",
	"just",
	"know",
	"let",
	"lets",
	"like",
	"me",
	"more",
	"most",
	"much",
	"must",
	"my",
	"myself",
	"need",
	"no",
	"nor",
	"not",
	"now",
	"off",
	"once",
	"only",
	"other",
	"our",
	"ours",
	"ourselves",
	"out",
	"over",
	"own",
	"really",
	"right",
	"same",
	"she",
	"should",
	"so",
	"some",
	"such",
	"than",
	"that",
	"theirs",
	"them",
	"themselves",
	"then",
	"there",
	"these",
	"they",
	"thing",
	"things",
	"think",
	"this",
	"those",
	"through",
	"too",
	"under",
	"until",
	"up",
	"very",
	"want",
	"was",
	"we",
	"well",
	"were",
	"what",
	"whatever",
	"which",
	"while",
	"who",
	"whom",
	"why",
	"will",
	"would",
	"you",
	"your",
	"yours",
	"yourself",
	"actually",
	"basically",
	"going",
	"gonna",
	"okay",
	"ok",
	"yeah",
	"yes",
	"hey",
	"everyone",
	"welcome",
	"today",
	"video",
	"channel",
	"like",
	"subscribe",
	"comment",
	"watch",
	"look",
	"make",
	"makes",
	"making",
	"made",
	"get",
	"gets",
	"getting",
	"got",
	"take",
	"takes",
	"see",
	"sees",
	"one",
	"two",
	"three",
	"four",
	"five",
	"first",
	"second",
	"next",
	"last",
	"new",
]);

const AUTO_KNOWN_ACRONYMS = new Set([
	"api",
	"http",
	"https",
	"sql",
	"css",
	"html",
	"js",
	"ts",
	"ai",
	"ml",
	"llm",
	"gpu",
	"cpu",
	"ram",
	"sdk",
	"cli",
	"url",
	"dns",
	"tcp",
	"udp",
	"rest",
	"graphql",
	"jwt",
	"oauth",
	"aws",
	"gcp",
	"ui",
	"ux",
	"ios",
	"os",
	"sse",
	"websocket",
	"json",
	"xml",
	"git",
	"docker",
	"kubernetes",
	"k8s",
	"node",
	"react",
	"python",
	"java",
	"saas",
	"devops",
	"srt",
	"mp4",
	"fps",
	"rpg",
	"fps",
	"sms",
	"cdn",
	"vpc",
	"iam",
	"rag",
	"mcp",
]);

const AUTO_NICHE_KEYWORDS = {
	28: [
		"api",
		"backend",
		"frontend",
		"code",
		"coding",
		"programming",
		"program",
		"developer",
		"software",
		"server",
		"database",
		"javascript",
		"typescript",
		"python",
		"java",
		"react",
		"node",
		"docker",
		"kubernetes",
		"cloud",
		"ai",
		"model",
		"llm",
		"gpu",
		"benchmark",
		"performance",
		"linux",
		"git",
		"http",
		"websocket",
		"sse",
		"server-sent",
		"polling",
		"realtime",
		"real-time",
		"socket",
		"streaming",
		"network",
		"devops",
		"system design",
		"architecture",
		"microservice",
		"tech",
		"technology",
		"computer",
		"laptop",
		"phone",
		"hardware",
		"security",
		"encryption",
		"data",
		"sql",
		"cache",
		"proxy",
		"load balancer",
		"gateway",
		"latency",
		"scaling",
		"deploy",
		"algorithm",
		"framework",
		"library",
		"runtime",
		"browser",
		"memory",
		"storage",
		"queue",
	],
	27: [
		"learn",
		"lesson",
		"course",
		"tutorial",
		"explain",
		"explained",
		"concept",
		"principle",
		"theory",
		"basics",
		"guide",
		"education",
		"study",
		"exam",
		"math",
		"physics",
		"science",
		"history",
		"research",
		"case study",
		"understand",
		"understanding",
		"fundamentals",
	],
	26: [
		"how to",
		"diy",
		"recipe",
		"cook",
		"cooking",
		"workout",
		"fitness",
		"makeup",
		"fashion",
		"style",
		"repair",
		"install",
		"setup",
		"clean",
		"cleaning",
		"garden",
		"budget",
		"finance",
		"productivity",
		"workflow",
		"morning routine",
		"home",
	],
	20: [
		"game",
		"gaming",
		"gameplay",
		"player",
		"boss",
		"level",
		"fps",
		"rpg",
		"minecraft",
		"fortnite",
		"valorant",
		"steam",
		"console",
		"xbox",
		"playstation",
		"nintendo",
		"speedrun",
		"quest",
		"loadout",
		"esports",
		"clutch",
		"multiplayer",
		"campaign",
	],
	24: [
		"movie",
		"film review",
		"trailer",
		"reaction",
		"comedy",
		"funny",
		"challenge",
		"celebrity",
		"episode",
		"show",
		"drama",
		"entertainment",
		"sketch",
		"prank",
	],
	22: [
		"vlog",
		"day in the life",
		"routine",
		"journey",
		"personal",
		"my story",
		"travel",
		"family",
		"friends",
		"experience",
		"behind the scenes",
		"lifestyle",
	],
	1: [
		"animation",
		"short film",
		"cinematic",
		"filmmaking",
		"vfx",
		"motion graphics",
		"blender",
		"after effects",
		"animated",
	],
	10: [
		"song",
		"music",
		"beat",
		"melody",
		"guitar",
		"piano",
		"vocal",
		"remix",
		"album",
		"track",
		"chorus",
		"producer",
		"sound design",
		"lyrics",
		"singing",
	],
};

function autoTokenize(text) {
	return String(text || "")
		.toLowerCase()
		.replace(/[^a-z0-9\s+#.-]/g, " ")
		.split(/\s+/)
		.map((w) => w.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ""))
		.filter(
			(w) => w.length >= 3 && !AUTO_STOP_WORDS.has(w) && !/^\d+$/.test(w),
		);
}

export function detectNicheCategory(text = "") {
	const lower = ` ${String(text || "")
		.toLowerCase()
		.replace(/[^a-z0-9\s]/g, " ")
		.replace(/\s+/g, " ")} `;
	let bestId = "27";
	let bestScore = 0;
	for (const [catId, keywords] of Object.entries(AUTO_NICHE_KEYWORDS)) {
		let score = 0;
		for (const kw of keywords) {
			if (kw.includes(" ")) {
				const matches = lower.split(` ${kw} `).length - 1;
				score += matches * 2;
			} else {
				const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
				const matches = lower.match(new RegExp(` ${escaped}(?:s|es)? `, "g"));
				if (matches) score += matches.length;
			}
		}
		if (score > bestScore) {
			bestScore = score;
			bestId = catId;
		}
	}
	return bestScore > 0 ? bestId : "27";
}

function cleanAutoPhrase(raw, maxWords = 4) {
	const words = String(raw || "")
		.toLowerCase()
		.replace(/[^a-z0-9\s+.#-]/g, " ")
		.split(/\s+/)
		.map((w) => w.trim())
		.filter((w) => w && !AUTO_STOP_WORDS.has(w) && w.length >= 2)
		.slice(0, maxWords);
	return words.join(" ");
}

function extractComparisonTopic(text = "", maxWords = 3) {
	const tokens = String(text || "")
		.toLowerCase()
		.replace(/[.!?:;]+/g, " __stop__ ")
		.replace(/[^a-z0-9\s+.#_-]/g, " ")
		.split(/\s+/)
		.filter(Boolean);
	if (!tokens.length) return "";
	const filler = new Set([
		"compare",
		"compares",
		"comparing",
		"comparison",
		"difference",
		"differences",
		"and",
		"or",
		"with",
		"without",
		"to",
		"of",
		"for",
		"in",
		"on",
		"at",
		"by",
		"from",
		"between",
		"the",
		"a",
		"an",
		"is",
		"are",
		"was",
		"were",
		"be",
		"this",
		"that",
		"it",
		"its",
		"we",
		"i",
		"you",
		"they",
	]);
	const isSep = (t) => t === "vs" || t === "vs." || t === "versus";
	const isBoundary = (t) =>
		t === "__stop__" || AUTO_STOP_WORDS.has(t) || filler.has(t);
	for (let i = 0; i < tokens.length; i++) {
		if (!isSep(tokens[i])) continue;
		const left = [];
		for (let k = i - 1; k >= 0 && left.length < maxWords; k--) {
			if (isBoundary(tokens[k]) || isSep(tokens[k])) break;
			left.unshift(tokens[k]);
		}
		if (!left.length) continue;
		const items = [left.join(" ")];
		let j = i + 1;
		while (j < tokens.length && items.length < 3) {
			const item = [];
			while (
				j < tokens.length &&
				item.length < maxWords &&
				!isSep(tokens[j]) &&
				!isBoundary(tokens[j])
			) {
				item.push(tokens[j]);
				j++;
			}
			if (!item.length) break;
			items.push(item.join(" "));
			if (j < tokens.length && isSep(tokens[j])) {
				j++;
				continue;
			}
			break;
		}
		if (items.length >= 2) return items.join(" vs ");
	}
	const skipBefore = new Set(["between", "of", "the", "a", "an"]);
	for (let i = 0; i < tokens.length; i++) {
		const isCompareVerb =
			/^compar/.test(tokens[i]) || tokens[i] === "difference";
		if (!isCompareVerb) continue;
		let j = i + 1;
		while (j < tokens.length && skipBefore.has(tokens[j])) j++;
		const left = [];
		while (
			j < tokens.length &&
			left.length < maxWords &&
			!isBoundary(tokens[j])
		) {
			left.push(tokens[j]);
			j++;
		}
		if (tokens[j] === "and" || tokens[j] === "with" || tokens[j] === "to") j++;
		const right = [];
		while (
			j < tokens.length &&
			right.length < maxWords &&
			!isBoundary(tokens[j]) &&
			!isSep(tokens[j])
		) {
			right.push(tokens[j]);
			j++;
		}
		if (left.length && right.length)
			return `${left.join(" ")} vs ${right.join(" ")}`;
	}
	return "";
}

function extractAutoKeyphrases(text = "") {
	const tokens = autoTokenize(text);
	if (!tokens.length) return [];
	const uni = new Map();
	const bi = new Map();
	const tri = new Map();
	const bump = (map, key, idx, weight) => {
		const cur = map.get(key) || { count: 0, first: idx };
		cur.count++;
		cur.first = Math.min(cur.first, idx);
		map.set(key, cur);
	};
	tokens.forEach((tok, idx) => {
		bump(uni, tok, idx, 1);
		if (idx + 1 < tokens.length) bump(bi, `${tok} ${tokens[idx + 1]}`, idx, 1);
		if (idx + 2 < tokens.length)
			bump(tri, `${tok} ${tokens[idx + 1]} ${tokens[idx + 2]}`, idx, 1);
	});
	const candidates = [];
	for (const [phrase, s] of tri) {
		candidates.push({
			phrase,
			type: 3,
			score: s.count * 4 + 2 / (1 + s.first / 24),
		});
	}
	for (const [phrase, s] of bi) {
		candidates.push({
			phrase,
			type: 2,
			score: s.count * 3 + 1.6 / (1 + s.first / 20),
		});
	}
	for (const [phrase, s] of uni) {
		candidates.push({
			phrase,
			type: 1,
			score: s.count * 1.4 + 0.8 / (1 + s.first / 16),
		});
	}
	candidates.sort(
		(a, b) => b.score - a.score || a.phrase.length - b.phrase.length,
	);
	const seen = new Set();
	const out = [];
	for (const c of candidates) {
		if (seen.has(c.phrase)) continue;
		seen.add(c.phrase);
		out.push(c);
		if (out.length >= 12) break;
	}
	return out;
}

function titleCaseTopic(raw = "") {
	const minor = new Set([
		"a",
		"an",
		"and",
		"as",
		"at",
		"but",
		"by",
		"for",
		"in",
		"of",
		"on",
		"or",
		"the",
		"to",
		"with",
		"vs",
		"via",
		"from",
	]);
	const words = String(raw || "")
		.trim()
		.split(/\s+/)
		.filter(Boolean);
	return words
		.map((word, idx) => {
			const lower = word.toLowerCase();
			if (lower === "websocket") return "WebSocket";
			if (lower === "websockets") return "WebSockets";
			if (lower === "webrtc") return "WebRTC";
			if (lower === "devops") return "DevOps";
			if (lower === "javascript") return "JavaScript";
			if (lower === "typescript") return "TypeScript";
			if (lower === "graphql") return "GraphQL";
			if (AUTO_KNOWN_ACRONYMS.has(lower)) return lower.toUpperCase();
			if (idx > 0 && minor.has(lower)) return lower;
			if (/\d/.test(lower)) return lower;
			return lower.charAt(0).toUpperCase() + lower.slice(1);
		})
		.join(" ");
}

function topicFromFileName(fileName = "") {
	let base = String(fileName || "").replace(/\.[a-z0-9]{2,5}$/i, "");
	try {
		base = decodeURIComponent(base);
	} catch {}
	base = base
		.replace(/[_+]+/g, " ")
		.replace(/[-.]+/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	const noise =
		/^(?:final|final\d*|copy|copy\d*|edit(?:ed)?|export|render|video|vid|clip|new|untitled|shorts?|reel|reels|v\d+|version\d+|\d{3,4}p|hdr|4k|hd|full|sample|temp|tmp|output|download|screen ?recording|mov|mp4|master|draft|compressed|\d{1,2})$/i;
	const words = base
		.split(" ")
		.map((w) => w.replace(/^\(|\)$/g, "").trim())
		.filter((w) => w && !noise.test(w));
	if (!words.length) return "";
	if (words.length === 1 && words[0].length < 4) return "";
	// Normalize common "vs" token to lowercase so extraction & capitalization stay consistent
	return words.map((w) => (/^vs\.?$/i.test(w) ? "vs" : w)).join(" ");
}

function truncateTitleToLimit(title, limit = 74) {
	const clean = String(title || "")
		.replace(/\s+/g, " ")
		.trim();
	if (clean.length <= limit) return clean;
	const cut = clean.slice(0, limit);
	const lastSpace = cut.lastIndexOf(" ");
	return (lastSpace > 28 ? cut.slice(0, lastSpace) : cut)
		.replace(/[\s:;,.!?-]+$/g, "")
		.trim();
}

function splitSummarySentences(clean = "") {
	const bySentence = clean
		.split(/(?<=[.!?])\s+|(?<=[.!?])(?=[A-Z0-9"'])/)
		.map((s) => s.trim())
		.filter(Boolean);
	if (bySentence.length > 1) return bySentence;
	const words = clean.split(/\s+/).filter(Boolean);
	if (words.length <= 32) return [clean];
	const clauses = clean
		.split(/(?<=[,;:])\s+/)
		.map((s) => s.trim())
		.filter((s) => s.split(/\s+/).length >= 5);
	if (clauses.length > 1) return clauses;
	const out = [];
	for (let i = 0; i < words.length; i += 24) {
		out.push(words.slice(i, i + 24).join(" "));
	}
	return out;
}

const META_SENTENCE_PATTERNS = [
	/\b(?:in|on) this (?:video|episode)\b/i,
	/^(?:in|on|for) (?:this|today'?s|the) (?:video|episode|guide|tutorial)\b/i,
	/^(?:today|here|now)\s*,?\s*(?:we|i)(?:'re| are|'ll| will)?\s+(?:compare|comparing|cover|covering|talk|talking|discuss|discussing|look|looking|explore|exploring|go over|break down)\b/i,
	/^(?:welcome|hello|hi|hey|greetings)\b/i,
	/^(?:thanks?|thank you)\b/i,
	/^(?:if you (?:liked|enjoyed|want|like|found)|don'?t forget|make sure to|please (?:like|subscribe|share))\b/i,
	/^(?:let me know|let us know|comment (?:below|down)|drop a comment|tell me in the comments)\b/i,
	/^(?:see you|catch you|goodbye|bye)\b/i,
	/^(?:before we (?:start|begin|dive|get into))\b/i,
	/\b(?:like and subscribe|subscribe|smash that|hit the bell|use code|affiliate link|link in the description|link in the bio)\b/i,
];

function isMetaTranscriptSentence(sentence) {
	const s = String(sentence || "").trim();
	if (!s) return true;
	return META_SENTENCE_PATTERNS.some((re) => re.test(s));
}

function extractComparisonItems(text = "") {
	return String(text || "")
		.split(/\s+(?:vs\.?|versus)\s+/i)
		.map((s) => s.trim().replace(/[.]+$/, ""))
		.filter(Boolean)
		.slice(0, 4);
}

function sentenceNorm(sentence) {
	return String(sentence || "")
		.toLowerCase()
		.replace(/[^a-z0-9\s]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function sentenceHasTokens(sentence, tokens) {
	if (!tokens || !tokens.length) return true;
	const available = new Set(autoTokenize(sentence));
	return tokens.every((t) => available.has(t));
}

export function buildTranscriptSummary(
	transcriptText = "",
	{ maxSentences = 3, maxChars = 340, focusText = "" } = {},
) {
	const clean = cleanTranscriptText(transcriptText);
	if (!clean) return "";
	const rawSentences = splitSummarySentences(clean);
	const sentences = rawSentences.filter((s) => !isMetaTranscriptSentence(s));
	if (!sentences.length) return "";
	if (sentences.length === 1 && sentences[0].length <= maxChars) {
		const single = sentences[0];
		return /[.!?…]$/.test(single) ? single : `${single}.`;
	}

	const allTokens = autoTokenize(clean);
	const freq = new Map();
	for (const token of allTokens) freq.set(token, (freq.get(token) || 0) + 1);
	const focusSet = new Set(autoTokenize(focusText));
	const maxFreq = Math.max(1, ...freq.values());
	const total = sentences.length;

	const scored = sentences.map((sentence, idx) => {
		const tokens = autoTokenize(sentence);
		if (!tokens.length) return { idx, sentence, score: -Infinity };
		const seen = new Set();
		let score = 0;
		for (const token of tokens) {
			if (seen.has(token)) continue;
			seen.add(token);
			const weight = (freq.get(token) || 0) / maxFreq;
			score += weight * (focusSet.has(token) ? 1.8 : 1);
		}
		score /= Math.sqrt(Math.max(4, tokens.length));
		if (idx === 0) score *= 1.2;
		else if (idx === 1) score *= 1.1;
		if (tokens.length < 5) score *= 0.55;
		if (tokens.length > 45) score *= 0.8;
		return { idx, sentence, score };
	});

	const ranked = [...scored].sort((a, b) => b.score - a.score);

	const picked = [];
	const pickedNorms = new Set();
	const normOf = (s) => sentenceNorm(s);
	const pickNorm = (sentence) => {
		const norm = normOf(sentence);
		if (!norm || pickedNorms.has(norm)) return false;
		pickedNorms.add(norm);
		return true;
	};
	// Guarantee coverage of each "A vs B" focus item.
	for (const item of extractComparisonItems(focusText)) {
		if (picked.length >= maxSentences) break;
		const tokens = autoTokenize(item);
		if (!tokens.length) continue;
		const candidate = sentences.find((s) => sentenceHasTokens(s, tokens));
		if (candidate && pickNorm(candidate)) {
			picked.push({ idx: sentences.indexOf(candidate), sentence: candidate });
		}
	}
	for (const item of ranked) {
		if (picked.length >= maxSentences) break;
		if (!Number.isFinite(item.score)) continue;
		if (pickedNorms.has(normOf(item.sentence))) continue;
		const currentChars = picked.reduce((sum, p) => sum + p.sentence.length + 1, 0);
		if (currentChars + item.sentence.length > maxChars) {
			if (picked.length > 0) continue;
			// First sentence may be truncated to fit maxChars.
			const cut = item.sentence.slice(0, Math.max(80, maxChars));
			const lastSpace = cut.lastIndexOf(" ");
			const sentence =
				(lastSpace > 48 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.!?]+$/, "");
			if (sentence && pickNorm(sentence)) {
				picked.push({ idx: item.idx, sentence });
			}
			continue;
		}
		if (pickNorm(item.sentence)) {
			picked.push({ idx: item.idx, sentence: item.sentence });
		}
	}
	picked.sort((a, b) => a.idx - b.idx);
	let summary = picked
		.map((p) => p.sentence)
		.join(" ")
		.replace(/\s+/g, " ")
		.trim();
	if (summary && !/[.!?…]$/.test(summary)) summary += ".";
	return summary;
}

export function extractTranscriptTakeaways(
	transcriptText = "",
	{ limit = 3, focusText = "" } = {},
) {
	const clean = cleanTranscriptText(transcriptText);
	if (!clean) return [];
	const weakWords = new Set([
		"break",
		"breaks",
		"breaking",
		"down",
		"walk",
		"walks",
		"walking",
		"through",
		"cover",
		"covers",
		"covering",
		"explain",
		"explains",
		"explaining",
		"compare",
		"compares",
		"comparing",
		"look",
		"looks",
		"looking",
		"talk",
		"talks",
		"talking",
		"show",
		"shows",
		"showing",
		"watch",
		"watching",
		"today",
		"video",
		"finally",
		"basically",
		"actually",
		"really",
		"just",
		"need",
		"needs",
		"make",
		"makes",
		"using",
		"use",
		"uses",
		"get",
		"gets",
		"going",
		"see",
		"like",
		"hello",
		"welcome",
		"thanks",
		"thank",
	]);
	const trailingVerbs = new Set([
		"sits",
		"handles",
		"uses",
		"works",
		"keeps",
		"prevents",
		"causes",
		"fixes",
		"helps",
		"allows",
		"provides",
		"means",
		"happens",
		"becomes",
		"requires",
		"creates",
		"gives",
		"takes",
		"comes",
		"goes",
		"starts",
		"ends",
		"adds",
		"removes",
		"reduces",
		"increases",
		"improves",
		"avoids",
		"distributes",
		"explains",
		"compares",
		"covers",
		"walks",
		"shows",
		"watches",
		"needs",
		"makes",
		"gets",
		"looks",
		"talks",
		"breaks",
	]);
	const sentenceTokens = splitSummarySentences(clean)
		.map((sentence) => autoTokenize(sentence))
		.filter((tokens) => tokens.length);
	const appearsInSentence = (phrase) => {
		const phraseTokens = autoTokenize(phrase);
		if (!phraseTokens.length) return false;
		return sentenceTokens.some((tokens) => {
			for (let i = 0; i + phraseTokens.length <= tokens.length; i++) {
				let matches = true;
				for (let j = 0; j < phraseTokens.length; j++) {
					if (tokens[i + j] !== phraseTokens[j]) {
						matches = false;
						break;
					}
				}
				if (matches) return true;
			}
			return false;
		});
	};
	const focusWords = new Set(autoTokenize(focusText));
	const candidates = extractAutoKeyphrases(clean)
		.map((k) => ({ ...k, phrase: String(k.phrase || "").trim() }))
		.filter((k) => {
			const count = k.phrase.split(/\s+/).filter(Boolean).length;
			return count >= 2 || k.phrase.length >= 6;
		})
		.map((k) => {
			const words = autoTokenize(k.phrase);
			const overlap = words.filter((w) => focusWords.has(w)).length;
			return { ...k, words, rank: k.score + overlap * 2.5 };
		})
		.filter((candidate) => {
			if (!candidate.words.length) return false;
			if (
				candidate.words.some(
					(word) => weakWords.has(word) || trailingVerbs.has(word),
				)
			) {
				return false;
			}
			return appearsInSentence(candidate.phrase);
		})
		.sort((a, b) => b.rank - a.rank || b.phrase.length - a.phrase.length);

	const picked = [];
	const usedWords = new Set();
	for (const candidate of candidates) {
		if (picked.length >= limit) break;
		if (!candidate.words.length) continue;
		const overlap = candidate.words.filter((w) => usedWords.has(w)).length;
		if (overlap >= Math.max(1, Math.ceil(candidate.words.length * 0.5))) {
			continue;
		}
		picked.push(titleCaseTopic(candidate.phrase));
		for (const word of candidate.words) usedWords.add(word);
	}
	return picked;
}

export function extractConceptBullets(
	transcriptText = "",
	{ limit = 4, focusText = "" } = {},
) {
	const clean = cleanTranscriptText(transcriptText);
	if (!clean) return [];
	const rawSentences = splitSummarySentences(clean);
	const sentences = rawSentences.filter((s) => !isMetaTranscriptSentence(s));
	const bullets = [];
	const used = new Set();
	const addBullet = (bullet) => {
		if (!bullet || bullets.length >= limit) return false;
		const key = String(bullet).toLowerCase();
		if (used.has(key)) return false;
		used.add(key);
		bullets.push(bullet);
		return true;
	};
	const addItemBullet = (item) => {
		const tokens = autoTokenize(item);
		if (!tokens.length) return;
		if (bullets.length >= limit) return;
		if (bullets.some((b) => b.toLowerCase().includes(item.toLowerCase()))) return;
		const candidates = sentences.filter((s) => sentenceHasTokens(s, tokens));
		if (!candidates.length) {
			addBullet(titleCaseTopic(item));
			return;
		}
		const best = candidates[0];
		const escapedItem = String(item).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const rest = best
			.replace(new RegExp(`^${escapedItem}(?=[\\s,;:.]|$)`, "i"), "")
			.trim()
			.replace(/^(?:is|are|was|were|means|refers to)\s+/i, "")
			.trim();
		const bullet = rest && rest.length >= 6 ? `${titleCaseTopic(item)}: ${rest}` : best;
		addBullet(bullet);
	};
	// Comparison "A vs B" focus items first.
	for (const item of extractComparisonItems(focusText)) {
		addItemBullet(item);
	}
	// Subtopics mentioned in meta sentences (e.g. "In this video we also cover polling").
	for (const s of rawSentences) {
		if (isMetaTranscriptSentence(s)) {
			const m = s.match(
				/(?:also cover|will cover|covers?|cover|discuss(?:es)?|talk about|look at|explores?)\s+(.+)$/i,
			);
			if (!m) continue;
			for (const part of m[1]
				.split(/[,;]/)
				.map((x) => x.trim().replace(/[.]+$/, ""))
				.filter(Boolean)) {
				addItemBullet(part);
				if (bullets.length >= limit) break;
			}
		}
	}
	// Fall back to keyphrase takeaways only when no concept bullets were found.
	if (bullets.length < limit && !extractComparisonItems(focusText).length) {
		const takeaways = extractTranscriptTakeaways(clean, {
			limit: Math.max(1, limit - bullets.length),
			focusText,
		});
		for (const t of takeaways) {
			addBullet(String(t));
			if (bullets.length >= limit) break;
		}
	}
	return bullets;
}

export function generateAutoMetadata({
	fileName = "",
	transcriptText = "",
	analysis = null,
	contentKind = "video",
} = {}) {
	const transcript = cleanTranscriptText(transcriptText);
	const fileRawTopic = topicFromFileName(fileName);
	const fileTopic = titleCaseTopic(fileRawTopic);
	const comparison =
		extractComparisonTopic(transcript, 3) ||
		extractComparisonTopic(fileRawTopic, 3);
	const keyphrases = extractAutoKeyphrases(transcript);
	const transcriptTopicRaw = keyphrases[0]?.phrase || "";
	const transcriptTopic = titleCaseTopic(transcriptTopicRaw);
	const combinedText = `${fileRawTopic} ${transcript}`;
	const categoryId = detectNicheCategory(combinedText);
	const preset = getNichePreset(categoryId);

	let baseTopic = "";
	let source = "fallback";
	if (comparison) {
		baseTopic = titleCaseTopic(comparison);
		source = "comparison";
	} else if (fileTopic && transcriptTopic) {
		const fileWords = new Set(autoTokenize(fileRawTopic));
		const overlap = autoTokenize(transcriptTopicRaw).some((w) =>
			fileWords.has(w),
		);
		if (overlap) {
			baseTopic = fileTopic;
			source = "filename+transcript";
		} else {
			baseTopic = transcriptTopic;
			source = "transcript";
		}
	} else if (fileTopic) {
		baseTopic = fileTopic;
		source = "filename";
	} else if (transcriptTopic) {
		baseTopic = transcriptTopic;
		source = "transcript";
	} else {
		baseTopic = "Creator Studio Video";
	}

	const hasHookWord =
		/(?:explained|guide|tutorial|breakdown|step by step|pro tips|\bvs\b|review)/i.test(
			baseTopic,
		);
	const suffixByCategory = {
		28: "Explained",
		27: "Explained",
		26: "Step by Step",
		20: "Pro Guide",
		24: "Breakdown",
		22: "Explained",
		1: "Visual Breakdown",
		10: "Session",
	};
	let titleCore = baseTopic;
	if (!hasHookWord)
		titleCore = `${baseTopic} ${suffixByCategory[categoryId] || "Explained"}`;
	let title = optimizeTitleHook(titleCore);
	title = truncateTitleToLimit(title, 74);
	if (title.length < 12) title = truncateTitleToLimit(`${title} Explained`, 74);

	const resolvedKind =
		analysis?.recommendedFormat === "short" || contentKind === "short"
			? "short"
			: "video";
	const opt = generateOptimalMetadata({
		title,
		caption: "",
		tags: [],
		categoryId,
		contentKind: resolvedKind,
		transcriptText: transcript,
	});

	const badgeMatch = `${fileRawTopic} ${opt.title}`.match(
		/(?:ep|episode|part)[\s_-]*(\d+)/i,
	);
	const thumbnailBadge = badgeMatch
		? `EP ${badgeMatch[1].padStart(2, "0")}`
		: preset.defaultBadge;

	return {
		title: opt.title,
		caption: opt.caption,
		tags: opt.tags,
		categoryId: opt.categoryId,
		contentKind: resolvedKind,
		thumbnailHook: opt.thumbnailHook,
		thumbnailBadge,
		topic: baseTopic,
		keywords: keyphrases.slice(0, 6).map((k) => k.phrase),
		source,
		nicheName: preset.name,
	};
}

export function appendPlaylistsToDescription(caption = "", playlists = []) {
	const clean = (playlists || [])
		.map((p) => ({
			title: String(p?.title || "Series Playlist").trim(),
			url: String(
				p?.url ||
					(p?.id ? `https://www.youtube.com/playlist?list=${p.id}` : ""),
			).trim(),
		}))
		.filter((p) => p.url);
	let body = String(caption || "").trim();
	if (!clean.length) return body;

	const missing = clean.filter((p) => !body.includes(p.url));
	if (!missing.length) return body;

	const lines = missing.map((p) => `• ${p.title}: ${p.url}`).join("\n");
	const header =
		clean.length > 1 || /playlist/i.test(body)
			? "Watch the full playlists:"
			: "Watch the full playlist:";
	const block = `${header}\n${lines}`;
	return body ? `${body}\n\n${block}` : block;
}

export function generateOptimalMetadata({
	title,
	caption = "",
	tags = [],
	categoryId = "27",
	contentKind = "video",
	playlistUrl = "",
	playlistTitle = "",
	playlists = [],
	transcriptText = "",
} = {}) {
	const optimizedTitle = optimizeTitleHook(title);
	const nextCategory =
		!categoryId || categoryId === "22" ? "27" : String(categoryId);
	const cleanTranscript = cleanTranscriptText(transcriptText);
	const nextTags = extractSearchTags(
		optimizedTitle,
		tags,
		contentKind,
		nextCategory,
		cleanTranscript,
	);

	const rawBody = String(caption || "").trim();
	const bodyLines = rawBody.split(/\r?\n/);
	const existingHashtags = [];
	const keptLines = [];
	for (const line of bodyLines) {
		const trimmed = line.trim();
		if (trimmed && /^(#[a-zA-Z0-9_]+\s*)+$/.test(trimmed)) {
			for (const h of trimmed.match(/#[a-zA-Z0-9_]+/g) || []) {
				existingHashtags.push(h.toLowerCase());
			}
		} else {
			keptLines.push(line);
		}
	}

	let body = keptLines.join("\n").trim();
	const coreTopic = optimizedTitle
		.replace(/\s*\|\s*(?:EP|Part)\s*\d+$/i, "")
		.trim();

	if (!body) {
		const summary = buildTranscriptSummary(cleanTranscript, {
			maxSentences: 3,
			maxChars: 340,
			focusText: coreTopic,
		});
		if (summary) {
			const conceptBullets = extractConceptBullets(cleanTranscript, {
				limit: 4,
				focusText: coreTopic,
			});
			const bullets = conceptBullets.length
				? conceptBullets
				: [
						"Core problem & real-world trade-offs",
						"Practical implementation patterns",
					];
			const intro =
				!coreTopic || summary.toLowerCase().includes(coreTopic.toLowerCase())
					? summary
					: `${coreTopic} — ${summary}`;
			body = `${intro}\n\nKey takeaways:\n${bullets.map((b) => `• ${b}`).join("\n")}`;
		} else {
			body = `${coreTopic} — clear breakdown in ${contentKind === "short" ? "under 60 seconds" : "plain English"}.\n\nKey takeaways:\n• Core problem & real-world trade-offs\n• Practical implementation patterns`;
		}
	}

	const normalizedPlaylists = [...(playlists || [])];
	if (playlistUrl && !normalizedPlaylists.some((p) => p?.url === playlistUrl)) {
		normalizedPlaylists.push({
			title: playlistTitle || "Series Playlist",
			url: playlistUrl,
		});
	}
	body = appendPlaylistsToDescription(body, normalizedPlaylists);

	if (!/\?\s*$/m.test(body) && !/Question:/i.test(body)) {
		body += `\n\nQuestion: Which detail of ${coreTopic} would you like unpacked next in a deeper breakdown?`;
	}

	const hashTokens = [
		...existingHashtags,
		...nextTags
			.filter((t) => !t.includes(" "))
			.map((t) => `#${t.replace(/[^a-z0-9]/gi, "")}`),
	];
	if (contentKind === "short") hashTokens.unshift("#shorts");
	const uniqueHashes = [
		...new Set(hashTokens.filter((h) => h.length > 2)),
	].slice(0, 5);
	const finalCaption = uniqueHashes.length
		? `${body}\n\n${uniqueHashes.join(" ")}`
		: body;

	return {
		title: optimizedTitle,
		caption: finalCaption,
		tags: nextTags,
		categoryId: nextCategory,
		thumbnailHook: extractThumbnailPunchline(optimizedTitle, 4).headline,
	};
}

export function evaluateReachScore({
	title = "",
	caption = "",
	tags = [],
	categoryId = "27",
	thumbnailDataUrl = "",
	playlistUrl = "",
	playlists = [],
} = {}) {
	const cleanTitle = String(title || "").trim();
	const playlistList = Array.isArray(playlists) ? playlists : [];
	const hasPlaylist =
		Boolean(playlistUrl) ||
		playlistList.length > 0 ||
		/youtube\.com\/playlist\?list=/i.test(String(caption || ""));
	const checks = [
		{
			label: "Hook-first title (<=75 chars, no #tags or leading EP)",
			ok:
				cleanTitle.length >= 12 &&
				cleanTitle.length <= 75 &&
				!cleanTitle.includes("#") &&
				!/^(?:EP|Episode)\s*[-#:]?\s*\d+/i.test(cleanTitle),
		},
		{
			label: "Custom high-CTR thumbnail ready (1280x720 or 1080x1920 Short)",
			ok: Boolean(thumbnailDataUrl),
		},
		{
			label: "Specific niche category set (not People & Blogs)",
			ok: Boolean(categoryId) && String(categoryId) !== "22",
		},
		{
			label: "Playlist attached in description & upload queue",
			ok: hasPlaylist,
		},
		{
			label: "5+ targeted search tags added",
			ok: Array.isArray(tags) && tags.filter(Boolean).length >= 5,
		},
		{
			label: "Comment-prompt question (?) in description",
			ok: /\?/.test(String(caption || "")),
		},
	];
	const score = checks.filter((c) => c.ok).length;
	return {
		score,
		maxScore: checks.length,
		percent: Math.round((score / checks.length) * 100),
		checks,
	};
}

export function buildPreUploadActionPlan({
	title = "",
	categoryId = "27",
	contentKind = "video",
	playlistUrl = "",
	playlistTitle = "",
	playlists = [],
	thumbnailDataUrl = "",
	captionSrt = "",
	scheduledAt = "",
	existingPosts = [],
	analysis = null,
} = {}) {
	const preset = getNichePreset(categoryId);
	const playlistList = Array.isArray(playlists)
		? playlists.filter(Boolean)
		: [];
	const playlistCount = playlistList.length || (playlistUrl ? 1 : 0);
	const autoActions = [
		`Set YouTube category to ${categoryId} (${preset.name}) instead of People & Blogs.`,
		"Publish with optimized hook-first title & search tags (<=420 chars).",
		thumbnailDataUrl
			? `Upload custom ${contentKind === "short" ? "1080x1920 Short" : "1280x720"} CTR thumbnail after processing finishes.`
			: `Auto-generate a niche ${contentKind === "short" ? "1080x1920 Short" : "1280x720"} thumbnail before upload if none selected.`,
	];

	if (playlistCount > 1) {
		const names = playlistList
			.map((p) => p.title || "Series Playlist")
			.join(", ");
		autoActions.push(
			`Append ${playlistCount} playlist links (${names}) to description & insert video into all selected playlists automatically.`,
		);
	} else if (playlistCount === 1) {
		autoActions.push(
			`Append ${playlistList[0]?.title || playlistTitle || "Series Playlist"} URL to description & insert video into playlist automatically.`,
		);
	}
	if (captionSrt) {
		autoActions.push(
			"Upload English .srt captions track via YouTube API for Search & silent mobile viewers.",
		);
	}

	const recommendations = [];
	if (!playlistCount) {
		recommendations.push(
			"Attach a playlist so viewers binge-watch adjacent episodes.",
		);
	}

	// Check posting spacing (<12h from existing post)
	const schedMs = scheduledAt ? new Date(scheduledAt).getTime() : NaN;
	if (!Number.isNaN(schedMs)) {
		const clash = (existingPosts || []).find((p) => {
			const pMs = new Date(p.scheduledAt).getTime();
			return !Number.isNaN(pMs) && Math.abs(pMs - schedMs) < 12 * 3600_000;
		});
		if (clash) {
			recommendations.push(
				`Space uploads >=24h apart (overlaps within 12h of "${clash.title}") so early impressions do not split.`,
			);
		}
	}

	if (analysis) {
		recommendations.push(...(analysis.suggestions || []));
	} else {
		recommendations.push(`Niche CTR Rule (${preset.name}): ${preset.ctrRule}`);
		recommendations.push(`Pacing Rule: ${preset.durationRule}`);
	}

	return { autoActions, recommendations: [...new Set(recommendations)] };
}
