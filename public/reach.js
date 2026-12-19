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
  { id: "proof-card", label: "Niche Concept + Focal Diagram", hint: "High-contrast dark background, niche diagram/icon & bold 3-5 word hook" },
  { id: "split-vs", label: "Split Comparison (VS / Before-After)", hint: "Dual-tone split screen with glowing VS badge — top CTR for comparisons" },
  { id: "big-stat", label: "Giant Stat / Curiosity Number", hint: "Massive metric/number callout paired with a 3-word curiosity hook" },
  { id: "video-frame", label: "Video Frame Pop + Dark Scrim", hint: "Uses sharpest analyzed frame from your video + crisp left-side text scrim" },
  { id: "minimal-pro", label: "Minimalist Clean Creator", hint: "Editorial bold sans-serif typography, corner pill & clean glass panel" },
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

export const NICHE_PRESETS = {
  "27": {
    name: "Education",
    recommendedStyle: "split-vs",
    recommendedTheme: "indigo",
    defaultBadge: "LEARN",
    visualMotif: "nodes",
    ctrRule: "Metaphor or X-vs-Y split + simplified concept diagram + 3-5 word curiosity gap (never repeat full title).",
    durationRule: "<=58s vertical for Shorts discovery OR 6-12 min deep-dive VOD for Search/Browse watch time.",
    sampleKeywords: ["explained", "system design", "tutorial", "architecture"],
  },
  "28": {
    name: "Science & Technology",
    recommendedStyle: "big-stat",
    recommendedTheme: "indigo",
    defaultBadge: "BENCHMARK",
    visualMotif: "circuit",
    ctrRule: "High-contrast dark studio card + concrete performance metric (ms / % / x) + cyan/orange focal word.",
    durationRule: "<=58s fast demo Short OR 8-14 min hands-on breakdown.",
    sampleKeywords: ["tech explained", "performance", "benchmarks", "engineering"],
  },
  "26": {
    name: "Howto & Style",
    recommendedStyle: "proof-card",
    recommendedTheme: "emerald",
    defaultBadge: "STEP-BY-STEP",
    visualMotif: "check",
    ctrRule: "Show the finished end-result + green checkmark or 0-to-100 transformation proof.",
    durationRule: "Tight step-by-step flow with timestamps & zero dead-air pauses.",
    sampleKeywords: ["how to", "step by step", "workflow", "guide"],
  },
  "24": {
    name: "Entertainment",
    recommendedStyle: "video-frame",
    recommendedTheme: "crimson",
    defaultBadge: "STORY",
    visualMotif: "spark",
    ctrRule: "Brightest expressive keyframe + bold 2-4 word emotional punchline (crimson/yellow contrast).",
    durationRule: "Strong visual/vocal hook inside the first 2 seconds.",
    sampleKeywords: ["reaction", "breakdown", "highlights", "story"],
  },
  "20": {
    name: "Gaming",
    recommendedStyle: "video-frame",
    recommendedTheme: "neon",
    defaultBadge: "CLUTCH",
    visualMotif: "reticle",
    ctrRule: "Peak action gameplay frame + neon RGB border + high-stakes 3-word hook.",
    durationRule: "Zero slow intros — start directly on peak action or stakes.",
    sampleKeywords: ["gameplay", "pro tips", "clutch", "guide"],
  },
  "22": {
    name: "People & Blogs",
    recommendedStyle: "video-frame",
    recommendedTheme: "crimson",
    defaultBadge: "REAL TALK",
    visualMotif: "spark",
    ctrRule: "Personal high-contrast frame + honest 3-word tension/takeaway hook. (Note: Education/Tech often ranks better in Search.)",
    durationRule: "Cut rambling filler; start directly with tension or outcome.",
    sampleKeywords: ["creator journey", "behind the scenes", "insights"],
  },
  "1": {
    name: "Film & Animation",
    recommendedStyle: "video-frame",
    recommendedTheme: "cinema",
    defaultBadge: "VISUAL ESSAY",
    visualMotif: "frame",
    ctrRule: "Atmospheric widescreen keyframe + minimal amber/gold title card with clean negative space.",
    durationRule: "Keep opening shot visually arresting within first 1.5s.",
    sampleKeywords: ["animation", "filmmaking", "visual storytelling", "breakdown"],
  },
  "10": {
    name: "Music",
    recommendedStyle: "minimal-pro",
    recommendedTheme: "violet",
    defaultBadge: "NEW TRACK",
    visualMotif: "waves",
    ctrRule: "Vibrant stage/violet glow + clean track mood text & frequency art (avoid clutter).",
    durationRule: "Lead directly with the strongest chorus/hook for Shorts.",
    sampleKeywords: ["music production", "official audio", "session", "sound design"],
  },
};

export function getNichePreset(categoryId = "27") {
  return NICHE_PRESETS[String(categoryId || "27")] || NICHE_PRESETS["27"];
}

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "do", "does", "for", "from",
  "how", "in", "into", "is", "it", "its", "of", "on", "or", "the", "to", "under",
  "use", "using", "what", "when", "why", "with", "your", "you", "explained",
  "minute", "seconds", "ep", "part", "series",
]);

export function optimizeTitleHook(rawTitle) {
  let text = String(rawTitle || "")
    .replace(/#\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return "";

  let epSuffix = "";
  const leadEp = text.match(/^(?:EP|Episode|Part)\s*[-#:]?\s*(\d+)\s*[|:\-–—]\s*(.+)$/i);
  if (leadEp) {
    epSuffix = ` | EP ${leadEp[1].padStart(2, "0")}`;
    text = leadEp[2].trim();
  } else {
    const trailEp = text.match(/^(.+?)\s*[|:\-–—]\s*(?:EP|Episode)\s*[-#:]?\s*(\d+)$/i);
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

export function extractThumbnailPunchline(rawTitle, maxWords = 5) {
  const cleaned = optimizeTitleHook(rawTitle || "Creator Studio")
    .replace(/\s*\|\s*(?:EP|Part)\s*\d+$/i, "")
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const vsMatch = cleaned.match(/^(.+?)\s+vs\.?\s+(.+?)(?::.*)?$/i);
  if (vsMatch) {
    const left = vsMatch[1].trim().split(/\s+/).slice(0, 2).join(" ");
    const right = vsMatch[2].trim().split(/\s+/).slice(0, 2).join(" ");
    return { headline: `${left} VS ${right}`.toUpperCase(), leftSide: left.toUpperCase(), rightSide: right.toUpperCase() };
  }
  const colonSplit = cleaned.split(":")[0].trim();
  const words = (colonSplit || cleaned).split(/\s+/).filter(Boolean).slice(0, maxWords);
  return { headline: words.join(" ").toUpperCase(), leftSide: "BEFORE", rightSide: "AFTER" };
}

export function splitTitleForThumbnail(rawTitle, customBadge = "", contentKind = "video", categoryId = "27") {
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
    rightSide: punch.rightSide,
    bigStat,
  };
}

function wrapLines(ctx, text, maxWidth, maxLines = 3) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxWidth) {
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
    return { width: 1080, height: 1920, aspect: "9 / 16", label: "1080×1920 (9:16 Short)" };
  }
  return { width: 1280, height: 720, aspect: "16 / 9", label: "1280×720 (16:9 Video)" };
}

const POWER_WORD_RE = /^(?:\d+(?:\.\d+)?(?:%|ms|x|k|m|s)?|vs|fail|fails|broken|crash|never|stop|secret|why|fast|10x|zero|top|best|free|new|pro|truth|fix|fixed|alert)$/i;

export function recommendThumbnailConfig({
  title = "",
  categoryId = "27",
  contentKind = "video",
  hasFrame = false,
} = {}) {
  const preset = getNichePreset(categoryId);
  const clean = String(title || "").trim();
  let style = preset.recommendedStyle;
  let theme = preset.recommendedTheme;

  if (/\b(?:vs\.?|versus)\b/i.test(clean)) {
    style = "split-vs";
  } else if (/\b\d+(?:\.\d+)?(?:%|ms|x|k|m|s)\b/i.test(clean) && !/\b(?:EP|Part)\s*\d+\b/i.test(clean.replace(/\d+(?:\.\d+)?(?:%|ms|x|k|m|s)/gi, ""))) {
    style = "big-stat";
  } else if (hasFrame && ["20", "24", "22", "1"].includes(String(categoryId))) {
    style = "video-frame";
  }

  if (/\b(?:fail(?:s|ed|ing)?|crash(?:es|ed|ing)?|burns|dead|mistake(?:s)?|stop|broken|danger|warning)\b/i.test(clean)) {
    theme = "crimson";
  } else if (/\b(?:fix|fixed|fast|speed|scale|wins|best|steps)\b/i.test(clean) && String(categoryId) === "26") {
    theme = "emerald";
  }

  return {
    style,
    theme,
    dimensions: getThumbnailDimensions(contentKind),
  };
}

function drawNicheArt(ctx, motif, palette, cx, cy, scale = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  if (motif === "nodes" || motif === "circuit") {
    const nodes = [
      [-115, -145],
      [95, -185],
      [0, 0],
      [-135, 140],
      [110, 130],
    ];
    ctx.strokeStyle = `${palette.accent}99`;
    ctx.lineWidth = 5;
    for (const [ax, ay] of [[-115, -145], [95, -185], [-135, 140], [110, 130]]) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(ax, ay);
      ctx.stroke();
    }
    for (const [nx, ny] of nodes) {
      ctx.fillStyle = "#0b0e14";
      ctx.strokeStyle = nx === 0 ? palette.accent2 : palette.accent;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(nx, ny, nx === 0 ? 48 : 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (motif === "check") {
    ctx.fillStyle = `${palette.accent}22`;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, 130, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = palette.accent2;
    ctx.lineWidth = 18;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(-60, 5);
    ctx.lineTo(-15, 50);
    ctx.lineTo(65, -50);
    ctx.stroke();
  } else if (motif === "waves") {
    for (let i = 0; i < 8; i++) {
      const h = [90, 180, 260, 150, 290, 210, 130, 170][i];
      const bx = -165 + i * 44;
      const by = -h / 2;
      ctx.fillStyle = i % 2 === 0 ? palette.accent : palette.accent2;
      ctx.beginPath();
      ctx.roundRect(bx, by, 24, h, 12);
      ctx.fill();
    }
  } else if (motif === "reticle") {
    ctx.strokeStyle = palette.accent2;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, 120, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(0, 0, 70, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-140, 0);
    ctx.lineTo(140, 0);
    ctx.moveTo(0, -140);
    ctx.lineTo(0, 140);
    ctx.stroke();
  } else {
    ctx.strokeStyle = `${palette.accent2}88`;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(-150, -160, 300, 320, 24);
    ctx.stroke();
    ctx.fillStyle = `${palette.accent}33`;
    ctx.fill();
  }
  ctx.restore();
}

function drawPillBadge(ctx, text, x, y, palette, scale = 1, centered = false) {
  ctx.save();
  const fs = Math.round(32 * scale);
  ctx.font = `900 ${fs}px Impact, 'Arial Black', system-ui, sans-serif`;
  const padX = Math.round(26 * scale);
  const h = Math.round(58 * scale);
  const pillW = Math.min(Math.round(520 * scale), ctx.measureText(text).width + padX * 2);
  const rx = centered ? x - pillW / 2 : x;
  ctx.fillStyle = palette.pillBg;
  ctx.beginPath();
  ctx.roundRect(rx, y, pillW, h, Math.round(12 * scale));
  ctx.fill();
  ctx.fillStyle = palette.pillText;
  ctx.textBaseline = "middle";
  ctx.fillText(text, rx + padX, y + h / 2 + 1);
  ctx.restore();
}

function drawOutlinedHeadline(ctx, lines, x, startY, fontSize, accentColor, { centered = false } = {}) {
  ctx.save();
  ctx.font = `900 ${fontSize}px Impact, 'Arial Black', system-ui, sans-serif`;
  ctx.textBaseline = "top";
  const lh = fontSize * 1.14;
  let y = startY;
  const anyPowerWord = lines.some((ln) =>
    ln.split(/\s+/).some((w) => POWER_WORD_RE.test(w.replace(/[^a-z0-9%]/gi, "")))
  );

  for (let i = 0; i < lines.length; i++) {
    const words = lines[i].split(/\s+/).filter(Boolean);
    const totalW = ctx.measureText(lines[i]).width;
    let curX = centered ? x - totalW / 2 : x;
    const spaceW = ctx.measureText(" ").width;

    for (const w of words) {
      const bare = w.replace(/[^a-z0-9%]/gi, "");
      const highlight = anyPowerWord
        ? POWER_WORD_RE.test(bare)
        : i === lines.length - 1;
      ctx.lineWidth = Math.max(8, Math.round(fontSize * 0.13));
      ctx.strokeStyle = "rgba(0,0,0,0.92)";
      ctx.shadowColor = "rgba(0,0,0,0.75)";
      ctx.shadowBlur = 12;
      ctx.strokeText(w, curX, y);
      ctx.shadowBlur = 0;
      ctx.fillStyle = highlight ? accentColor : "#ffffff";
      ctx.fillText(w, curX, y);
      curX += ctx.measureText(w).width + spaceW;
    }
    y += lh;
  }
  ctx.restore();
}

function drawGridBackground(ctx, w, h, step = 64) {
  ctx.strokeStyle = "rgba(255,255,255,0.05)";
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
} = {}) {
  if (typeof document === "undefined") return "";
  const dims = getThumbnailDimensions(contentKind);
  const isShort = contentKind === "short";
  const canvas = document.createElement("canvas");
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const preset = getNichePreset(categoryId);
  const palette = THUMBNAIL_THEMES[theme || preset.recommendedTheme] || THUMBNAIL_THEMES.indigo;
  const parts = splitTitleForThumbnail(hookText || title, badge, contentKind, categoryId);
  const displayHeadline = (hookText ? String(hookText).toUpperCase().trim() : parts.headline) || parts.headline;

  // Base gradient fill
  const grad = ctx.createLinearGradient(0, 0, dims.width, dims.height);
  grad.addColorStop(0, palette.bgStart);
  grad.addColorStop(1, palette.bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, dims.width, dims.height);

  if (style === "video-frame" && frameDataUrl) {
    await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.max(dims.width / img.width, dims.height / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (dims.width - w) / 2, (dims.height - h) / 2, w, h);
        resolve();
      };
      img.onerror = resolve;
      img.src = frameDataUrl;
    });
    if (isShort) {
      const scrim = ctx.createLinearGradient(0, 180, 0, 1520);
      scrim.addColorStop(0, "rgba(9, 13, 22, 0.85)");
      scrim.addColorStop(0.55, "rgba(9, 13, 22, 0.45)");
      scrim.addColorStop(1, "rgba(9, 13, 22, 0.92)");
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, dims.width, dims.height);
      ctx.fillStyle = palette.accent;
      ctx.fillRect(0, 0, dims.width, 18);
      drawPillBadge(ctx, parts.badge, dims.width / 2, 270, palette, 1.35, true);
      const fs = displayHeadline.length > 26 ? 98 : 114;
      ctx.font = `900 ${fs}px Impact, 'Arial Black', system-ui, sans-serif`;
      const lines = wrapLines(ctx, displayHeadline, 880, 3);
      drawOutlinedHeadline(ctx, lines, dims.width / 2, 410, fs, palette.accent2, { centered: true });
    } else {
      const scrim = ctx.createLinearGradient(0, 0, 1020, 0);
      scrim.addColorStop(0, "rgba(9, 13, 22, 0.92)");
      scrim.addColorStop(0.6, "rgba(9, 13, 22, 0.72)");
      scrim.addColorStop(1, "rgba(9, 13, 22, 0.12)");
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, dims.width, dims.height);
      ctx.fillStyle = palette.accent;
      ctx.fillRect(0, 0, 16, dims.height);
      drawPillBadge(ctx, parts.badge, 68, 74, palette);
      const fs = displayHeadline.length > 28 ? 82 : 94;
      ctx.font = `900 ${fs}px Impact, 'Arial Black', system-ui, sans-serif`;
      const lines = wrapLines(ctx, displayHeadline, 760, 3);
      drawOutlinedHeadline(ctx, lines, 68, 175, fs, palette.accent2);
    }
  } else if (style === "split-vs") {
    if (isShort) {
      // Top vs Bottom diagonal split (clean for 9:16 mobile vertical)
      ctx.fillStyle = palette.leftBg;
      ctx.fillRect(0, 0, dims.width, 980);
      ctx.fillStyle = palette.rightBg;
      ctx.beginPath();
      ctx.moveTo(0, 1020);
      ctx.lineTo(dims.width, 860);
      ctx.lineTo(dims.width, dims.height);
      ctx.lineTo(0, dims.height);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = palette.accent2;
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(0, 1020);
      ctx.lineTo(dims.width, 860);
      ctx.stroke();

      drawPillBadge(ctx, parts.badge, dims.width / 2, 260, palette, 1.3, true);
      ctx.font = "900 104px Impact, 'Arial Black', system-ui, sans-serif";
      const topLines = wrapLines(ctx, parts.leftSide, 860, 2);
      drawOutlinedHeadline(ctx, topLines, dims.width / 2, 420, 104, "#ffffff", { centered: true });

      ctx.fillStyle = "#090d16";
      ctx.strokeStyle = palette.accent2;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(dims.width / 2, 940, 86, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = palette.accent2;
      ctx.font = "900 66px Impact, 'Arial Black', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("VS", dims.width / 2, 944);
      ctx.textAlign = "left";

      ctx.font = "900 104px Impact, 'Arial Black', system-ui, sans-serif";
      const botLines = wrapLines(ctx, parts.rightSide, 860, 2);
      drawOutlinedHeadline(ctx, botLines, dims.width / 2, 1090, 104, palette.accent2, { centered: true });
    } else {
      ctx.fillStyle = palette.leftBg;
      ctx.fillRect(0, 0, 640, 720);
      ctx.fillStyle = palette.rightBg;
      ctx.beginPath();
      ctx.moveTo(680, 0);
      ctx.lineTo(1280, 0);
      ctx.lineTo(1280, 720);
      ctx.lineTo(590, 720);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = palette.accent2;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(680, 0);
      ctx.lineTo(590, 720);
      ctx.stroke();

      ctx.fillStyle = "#090d16";
      ctx.strokeStyle = palette.accent2;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(635, 360, 64, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = palette.accent2;
      ctx.font = "900 48px Impact, 'Arial Black', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("VS", 635, 362);
      ctx.textAlign = "left";

      drawPillBadge(ctx, parts.badge, 56, 62, palette);
      ctx.font = "900 72px Impact, 'Arial Black', system-ui, sans-serif";
      const leftLines = wrapLines(ctx, parts.leftSide, 500, 3);
      drawOutlinedHeadline(ctx, leftLines, 56, 210, 72, "#ffffff");

      ctx.font = "900 72px Impact, 'Arial Black', system-ui, sans-serif";
      const rightLines = wrapLines(ctx, parts.rightSide, 480, 3);
      drawOutlinedHeadline(ctx, rightLines, 745, 210, 72, palette.accent2);
    }
  } else if (style === "big-stat") {
    if (isShort) {
      drawGridBackground(ctx, dims.width, dims.height, 72);
      const glow = ctx.createRadialGradient(540, 560, 40, 540, 560, 480);
      glow.addColorStop(0, `${palette.accent}66`);
      glow.addColorStop(1, "transparent");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, dims.width, dims.height);

      drawPillBadge(ctx, parts.badge, dims.width / 2, 260, palette, 1.35, true);
      ctx.font = "900 230px Impact, 'Arial Black', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.lineWidth = 18;
      ctx.strokeStyle = "#000000";
      ctx.strokeText(parts.bigStat, dims.width / 2, 390);
      ctx.fillStyle = palette.accent2;
      ctx.fillText(parts.bigStat, dims.width / 2, 390);
      ctx.textAlign = "left";

      ctx.font = "900 96px Impact, 'Arial Black', system-ui, sans-serif";
      const lines = wrapLines(ctx, displayHeadline, 880, 3);
      drawOutlinedHeadline(ctx, lines, dims.width / 2, 690, 96, palette.accent2, { centered: true });
      drawNicheArt(ctx, preset.visualMotif, palette, dims.width / 2, 1260, 1.25);
    } else {
      const glow = ctx.createRadialGradient(340, 360, 40, 340, 360, 460);
      glow.addColorStop(0, `${palette.accent}55`);
      glow.addColorStop(1, "transparent");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 1280, 720);
      drawPillBadge(ctx, parts.badge, 72, 68, palette);

      ctx.font = "900 170px Impact, 'Arial Black', system-ui, sans-serif";
      ctx.textBaseline = "top";
      ctx.lineWidth = 14;
      ctx.strokeStyle = "#000000";
      ctx.strokeText(parts.bigStat, 72, 150);
      ctx.fillStyle = palette.accent2;
      ctx.fillText(parts.bigStat, 72, 150);

      ctx.font = "900 78px Impact, 'Arial Black', system-ui, sans-serif";
      const lines = wrapLines(ctx, displayHeadline, 800, 2);
      drawOutlinedHeadline(ctx, lines, 72, 360, 78, palette.accent2);
      drawNicheArt(ctx, preset.visualMotif, palette, 1035, 310, 1);
    }
  } else if (style === "minimal-pro") {
    if (isShort) {
      ctx.fillStyle = "rgba(255,255,255,0.04)";
      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(72, 260, 936, 1140, 36);
      ctx.fill();
      ctx.stroke();

      drawPillBadge(ctx, parts.badge, dims.width / 2, 340, palette, 1.35, true);
      const fs = displayHeadline.length > 26 ? 98 : 114;
      ctx.font = `900 ${fs}px system-ui, -apple-system, sans-serif`;
      const lines = wrapLines(ctx, displayHeadline, 820, 4);
      drawOutlinedHeadline(ctx, lines, dims.width / 2, 510, fs, palette.accent2, { centered: true });
      ctx.fillStyle = palette.accent;
      ctx.fillRect(dims.width / 2 - 160, 1260, 320, 14);
    } else {
      ctx.fillStyle = "rgba(255,255,255,0.04)";
      ctx.strokeStyle = "rgba(255,255,255,0.14)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(56, 56, 1168, 520, 28);
      ctx.fill();
      ctx.stroke();

      drawPillBadge(ctx, parts.badge, 102, 102, palette);
      const fs = displayHeadline.length > 26 ? 78 : 92;
      ctx.font = `900 ${fs}px system-ui, -apple-system, sans-serif`;
      const lines = wrapLines(ctx, displayHeadline, 980, 3);
      drawOutlinedHeadline(ctx, lines, 102, 200, fs, palette.accent2);

      ctx.fillStyle = palette.accent;
      ctx.fillRect(102, 520, 240, 10);
    }
  } else {
    // proof-card (niche-tailored diagram + focal-word highlighted typography)
    drawGridBackground(ctx, dims.width, dims.height, isShort ? 72 : 64);
    if (isShort) {
      const glow = ctx.createRadialGradient(540, 1160, 30, 540, 1160, 420);
      glow.addColorStop(0, `${palette.accent}55`);
      glow.addColorStop(1, "transparent");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 740, dims.width, 820);

      ctx.fillStyle = palette.accent;
      ctx.fillRect(0, 0, dims.width, 18);
      drawPillBadge(ctx, parts.badge, dims.width / 2, 270, palette, 1.35, true);

      const fs = displayHeadline.length > 26 ? 98 : 114;
      ctx.font = `900 ${fs}px Impact, 'Arial Black', system-ui, sans-serif`;
      const lines = wrapLines(ctx, displayHeadline, 880, 3);
      drawOutlinedHeadline(ctx, lines, dims.width / 2, 405, fs, palette.accent2, { centered: true });

      ctx.fillStyle = palette.accent;
      ctx.fillRect(dims.width / 2 - 140, 860, 280, 12);
      drawNicheArt(ctx, preset.visualMotif, palette, dims.width / 2, 1180, 1.35);
    } else {
      const glow = ctx.createRadialGradient(1040, 310, 20, 1040, 310, 360);
      glow.addColorStop(0, `${palette.accent}55`);
      glow.addColorStop(1, "transparent");
      ctx.fillStyle = glow;
      ctx.fillRect(580, 0, 700, 720);

      drawNicheArt(ctx, preset.visualMotif, palette, 1035, 310, 1);
      ctx.fillStyle = palette.accent;
      ctx.fillRect(0, 0, 16, 720);
      drawPillBadge(ctx, parts.badge, 72, 72, palette);

      const fs = displayHeadline.length > 28 ? 80 : 92;
      ctx.font = `900 ${fs}px Impact, 'Arial Black', system-ui, sans-serif`;
      const lines = wrapLines(ctx, displayHeadline, 740, 3);
      drawOutlinedHeadline(ctx, lines, 72, 178, fs, palette.accent2);

      ctx.fillStyle = palette.accent;
      ctx.fillRect(72, 580, 210, 10);
    }
  }

  return canvas.toDataURL("image/jpeg", 0.9);
}

export function resizeImageFileToCanvasDataUrl(file, contentKind = "video") {
  const { width: targetW, height: targetH } = getThumbnailDimensions(contentKind);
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

export function extractSearchTags(title, existingTags = [], contentKind = "video", categoryId = "27", transcriptText = "") {
  const cleanExisting = (existingTags || [])
    .map((t) => String(t).replace(/^#+/, "").replace(/\s+/g, " ").trim().toLowerCase())
    .filter(Boolean);

  const preset = getNichePreset(categoryId);
  const coreTitle = optimizeTitleHook(title).replace(/\s*\|\s*(?:EP|Part)\s*\d+$/i, "");
  const sourceWords = `${coreTitle} ${String(transcriptText || "").slice(0, 400)}`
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
  if (coreTitle && coreTitle.length <= 45) suggestions.push(coreTitle.toLowerCase());
  for (let i = 0; i < titleTokens.length - 1; i++) {
    suggestions.push(`${titleTokens[i]} ${titleTokens[i + 1]}`);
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

export function appendPlaylistsToDescription(caption = "", playlists = []) {
  const clean = (playlists || [])
    .map((p) => ({
      title: String(p?.title || "Series Playlist").trim(),
      url: String(p?.url || (p?.id ? `https://www.youtube.com/playlist?list=${p.id}` : "")).trim(),
    }))
    .filter((p) => p.url);
  let body = String(caption || "").trim();
  if (!clean.length) return body;

  const missing = clean.filter((p) => !body.includes(p.url));
  if (!missing.length) return body;

  const lines = missing.map((p) => `• ${p.title}: ${p.url}`).join("\n");
  const header = clean.length > 1 || /playlist/i.test(body) ? "Watch the full playlists:" : "Watch the full playlist:";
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
  const nextCategory = !categoryId || categoryId === "22" ? "27" : String(categoryId);
  const nextTags = extractSearchTags(optimizedTitle, tags, contentKind, nextCategory, transcriptText);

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
  const coreTopic = optimizedTitle.replace(/\s*\|\s*(?:EP|Part)\s*\d+$/i, "").trim();

  if (!body) {
    const spokenSnippet = String(transcriptText || "").trim().slice(0, 180);
    body = spokenSnippet
      ? `${coreTopic} — ${spokenSnippet}${transcriptText.length > 180 ? "..." : ""}\n\nKey takeaways:\n• Real-world architecture & practical trade-offs\n• Fast visual walkthrough with zero fluff`
      : `${coreTopic} — clear breakdown in ${contentKind === "short" ? "under 60 seconds" : "plain English"}.\n\nKey takeaways:\n• Core problem & real-world trade-offs\n• Practical implementation patterns`;
  }

  const normalizedPlaylists = [...(playlists || [])];
  if (playlistUrl && !normalizedPlaylists.some((p) => p?.url === playlistUrl)) {
    normalizedPlaylists.push({ title: playlistTitle || "Series Playlist", url: playlistUrl });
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
  const uniqueHashes = [...new Set(hashTokens.filter((h) => h.length > 2))].slice(0, 5);
  const finalCaption = uniqueHashes.length ? `${body}\n\n${uniqueHashes.join(" ")}` : body;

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
} = {}) {
  const cleanTitle = String(title || "").trim();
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
      ok: Boolean(playlistUrl) || /youtube\.com\/playlist\?list=/i.test(String(caption || "")),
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
  thumbnailDataUrl = "",
  captionSrt = "",
  scheduledAt = "",
  existingPosts = [],
  analysis = null,
} = {}) {
  const preset = getNichePreset(categoryId);
  const autoActions = [
    `Set YouTube category to ${categoryId} (${preset.name}) instead of People & Blogs.`,
    "Publish with optimized hook-first title & search tags (<=420 chars).",
    thumbnailDataUrl
      ? `Upload custom ${contentKind === "short" ? "1080x1920 Short" : "1280x720"} CTR thumbnail after processing finishes.`
      : `Auto-generate a niche ${contentKind === "short" ? "1080x1920 Short" : "1280x720"} thumbnail before upload if none selected.`,
  ];

  if (playlistUrl) {
    autoActions.push(
      `Append ${playlistTitle || "Series Playlist"} URL to description & insert video into playlist automatically.`
    );
  }
  if (captionSrt) {
    autoActions.push("Upload English .srt captions track via YouTube API for Search & silent mobile viewers.");
  }

  const recommendations = [];
  if (!playlistUrl) {
    recommendations.push("Attach a playlist so viewers binge-watch adjacent episodes.");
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
        `Space uploads >=24h apart (overlaps within 12h of "${clash.title}") so early impressions do not split.`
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
