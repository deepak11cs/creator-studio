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

export const THUMBNAIL_THEMES = {
  indigo: {
    name: "Dark Tech",
    bgStart: "#090d16",
    bgEnd: "#1e1b4b",
    accent: "#6366f1",
    accent2: "#38bdf8",
    pillBg: "#ef4444",
    pillText: "#ffffff",
  },
  crimson: {
    name: "Red Alert",
    bgStart: "#12090d",
    bgEnd: "#450a0a",
    accent: "#ef4444",
    accent2: "#fb923c",
    pillBg: "#f59e0b",
    pillText: "#090d16",
  },
  emerald: {
    name: "Emerald Systems",
    bgStart: "#061311",
    bgEnd: "#064e3b",
    accent: "#10b981",
    accent2: "#22d3ee",
    pillBg: "#10b981",
    pillText: "#042f2e",
  },
  amber: {
    name: "Deep Dive Gold",
    bgStart: "#130f07",
    bgEnd: "#451a03",
    accent: "#f59e0b",
    accent2: "#fde047",
    pillBg: "#fde047",
    pillText: "#130f07",
  },
};

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "do", "does", "for", "from",
  "how", "in", "into", "is", "it", "its", "of", "on", "or", "the", "to", "under",
  "use", "using", "vs", "what", "when", "why", "with", "your", "you", "explained",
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

  // Capitalize first letter while preserving technical casing
  if (text && /^[a-z]/.test(text)) {
    text = text[0].toUpperCase() + text.slice(1);
  }
  return `${text}${epSuffix}`.trim();
}

export function splitTitleForThumbnail(rawTitle, customBadge = "", contentKind = "video") {
  const cleaned = optimizeTitleHook(rawTitle || "Creator Studio Video");
  let badge = String(customBadge || "").trim();
  let headline = cleaned;

  const trailEp = cleaned.match(/^(.+?)\s*\|\s*(EP\s*\d+|Part\s*\d+)$/i);
  if (trailEp) {
    headline = trailEp[1].trim();
    if (!badge) badge = trailEp[2].toUpperCase();
  }
  if (!badge) {
    badge = contentKind === "short" ? "60s SHORT" : "DEEP DIVE";
  }

  // Trim verbose parentheticals so thumbnail text stays large & scannable (<= 8 words ideal)
  headline = headline.replace(/\s*\([^)]{14,}\)\s*/g, " ").replace(/\s+/g, " ").trim();
  const words = headline.split(/\s+/).filter(Boolean);
  if (words.length > 9) {
    headline = words.slice(0, 9).join(" ");
  }
  return { badge, headline };
}

function wrapLines(ctx, text, maxWidth, maxLines = 4) {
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

export function generateCustomThumbnailDataUrl({
  title,
  badge = "",
  theme = "indigo",
  contentKind = "video",
} = {}) {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const palette = THUMBNAIL_THEMES[theme] || THUMBNAIL_THEMES.indigo;
  const { badge: pillText, headline } = splitTitleForThumbnail(title, badge, contentKind);

  // 1. Background gradient
  const grad = ctx.createLinearGradient(0, 0, 1280, 720);
  grad.addColorStop(0, palette.bgStart);
  grad.addColorStop(1, palette.bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 720);

  // 2. Subtle engineering grid
  ctx.strokeStyle = "rgba(255,255,255,0.05)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= 1280; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 720);
    ctx.stroke();
  }
  for (let y = 0; y <= 720; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1280, y);
    ctx.stroke();
  }

  // 3. Glow accents + node diagram on right third
  const glow = ctx.createRadialGradient(1040, 340, 20, 1040, 340, 360);
  glow.addColorStop(0, `${palette.accent}55`);
  glow.addColorStop(1, "transparent");
  ctx.fillStyle = glow;
  ctx.fillRect(580, 0, 700, 720);

  const nodes = [
    [930, 190],
    [1135, 145],
    [1045, 345],
    [920, 505],
    [1155, 535],
  ];
  ctx.strokeStyle = `${palette.accent2}88`;
  ctx.lineWidth = 4;
  for (const [ax, ay] of [[930, 190], [1135, 145], [920, 505], [1155, 535]]) {
    ctx.beginPath();
    ctx.moveTo(1045, 345);
    ctx.lineTo(ax, ay);
    ctx.stroke();
  }
  for (const [nx, ny] of nodes) {
    ctx.fillStyle = "#0b0e14";
    ctx.strokeStyle = nx === 1045 ? palette.accent : palette.accent2;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(nx, ny, nx === 1045 ? 44 : 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // 4. Outer accent frame bar
  ctx.fillStyle = palette.accent;
  ctx.fillRect(0, 0, 14, 720);

  // 5. Top pill badge
  ctx.font = "800 32px system-ui, -apple-system, sans-serif";
  const pillW = Math.min(460, ctx.measureText(pillText).width + 52);
  ctx.fillStyle = palette.pillBg;
  ctx.beginPath();
  ctx.roundRect(72, 76, pillW, 60, 30);
  ctx.fill();
  ctx.fillStyle = palette.pillText;
  ctx.textBaseline = "middle";
  ctx.fillText(pillText, 98, 106);

  // 6. Main headline
  const fontSize = headline.length > 44 ? 68 : 78;
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textBaseline = "top";
  const lines = wrapLines(ctx, headline, 760, 4);
  const lineHeight = fontSize * 1.18;
  let y = Math.max(176, 365 - (lines.length * lineHeight) / 2);

  for (let i = 0; i < lines.length; i++) {
    ctx.fillStyle = "rgba(0,0,0,0.65)";
    ctx.fillText(lines[i], 75, y + 5);
    ctx.fillStyle = i === lines.length - 1 ? palette.accent2 : "#f8fafc";
    ctx.fillText(lines[i], 72, y);
    y += lineHeight;
  }

  // 7. Bottom accent bar
  ctx.fillStyle = palette.accent;
  ctx.fillRect(72, 628, 220, 10);

  return canvas.toDataURL("image/jpeg", 0.9);
}

export function extractSearchTags(title, existingTags = [], contentKind = "video") {
  const cleanExisting = (existingTags || [])
    .map((t) => String(t).replace(/^#+/, "").replace(/\s+/g, " ").trim().toLowerCase())
    .filter(Boolean);

  const coreTitle = optimizeTitleHook(title).replace(/\s*\|\s*(?:EP|Part)\s*\d+$/i, "");
  const tokens = coreTitle
    .toLowerCase()
    .replace(/[^a-z0-9\s+/.-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));

  const suggestions = [];
  if (coreTitle && coreTitle.length <= 45) suggestions.push(coreTitle.toLowerCase());
  for (let i = 0; i < tokens.length - 1; i++) {
    suggestions.push(`${tokens[i]} ${tokens[i + 1]}`);
  }
  for (const t of tokens) {
    if (t.length >= 3) suggestions.push(t);
  }
  if (contentKind === "short") suggestions.push("youtube shorts");
  else suggestions.push("explained");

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

export function generateOptimalMetadata({
  title,
  caption = "",
  tags = [],
  categoryId = "27",
  contentKind = "video",
  playlistUrl = "",
  playlistTitle = "",
} = {}) {
  const optimizedTitle = optimizeTitleHook(title);
  const nextTags = extractSearchTags(optimizedTitle, tags, contentKind);

  // Strip trailing standalone hashtag line if rebuilding cleanly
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
    body = `${coreTopic} — clear visual breakdown in ${contentKind === "short" ? "under 60 seconds" : "plain English"}.\n\nKey takeaways:\n• Why this matters in real production systems\n• Core trade-offs & architecture pattern\n• Common interview or engineering pitfalls`;
  }

  if (playlistUrl && !body.includes(playlistUrl)) {
    const label = playlistTitle ? `${playlistTitle}` : "Series Playlist";
    body += `\n\nWatch the full playlist:\n• ${label}: ${playlistUrl}`;
  }

  if (!/\?\s*$/m.test(body) && !/Question:/i.test(body)) {
    body += `\n\nQuestion: What part of ${coreTopic} would you like unpacked next in a deep dive?`;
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

  const nextCategory = !categoryId || categoryId === "22" ? "27" : String(categoryId);

  return {
    title: optimizedTitle,
    caption: finalCaption,
    tags: nextTags,
    categoryId: nextCategory,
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
      label: "Custom 1280x720 thumbnail ready",
      ok: Boolean(thumbnailDataUrl),
    },
    {
      label: "Specific YouTube category selected (not People & Blogs)",
      ok: Boolean(categoryId) && String(categoryId) !== "22",
    },
    {
      label: "Playlist attached to drive binge watch time",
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
