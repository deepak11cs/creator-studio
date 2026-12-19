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
  const dur = Number(durationSec || parseIsoDurationToSeconds(durationIso) || 0);
  const v = Number(views || 0);
  const l = Number(likes || 0);
  const c = Number(comments || 0);
  const likeRatePct = v > 0 ? Number(((l / v) * 100).toFixed(2)) : 0;
  const commentRatePct = v > 0 ? Number(((c / v) * 100).toFixed(2)) : 0;

  const suggestions = [];
  const cleanTitle = String(title || "").trim();
  if (/^(?:EP|Episode|Part)\s*[-#:]?\s*\d+/i.test(cleanTitle)) {
    suggestions.push("Title starts with an episode number (truncated on mobile) — move the curiosity hook first and EP number to the end.");
  }
  if (cleanTitle.includes("#")) {
    suggestions.push("Remove inline #hashtags from the video title so keywords stay clean; place hashtags at the bottom of the description.");
  }
  if (cleanTitle.length > 75) {
    suggestions.push(`Title is ${cleanTitle.length} chars (>75) — tighten the core hook under 70 chars so mobile viewers read it fully.`);
  }
  if (String(categoryId || "22") === "22") {
    suggestions.push("Category is set to People & Blogs (22) — switch to Education (27) or Science & Tech (28) for targeted Search/Suggested ranking.");
  }

  const missingPlaylists = (memberPlaylists || []).filter(
    (pl) => pl?.url && !String(description || "").includes(pl.url)
  );
  if (missingPlaylists.length) {
    suggestions.push(
      `This video is in ${missingPlaylists.length} playlist(s) (${missingPlaylists.map((p) => p.title).join(", ")}) missing from its description — auto-attach them to boost session watch time.`
    );
  } else if (!/playlist\?list=/i.test(String(description || ""))) {
    suggestions.push("No playlist link found in description — select and attach a Series/Topic playlist so viewers watch multiple episodes.");
  }

  if ((tags || []).length < 5) {
    suggestions.push(`Only ${(tags || []).length} search tags set — generate 8-12 specific multi-word search phrases.`);
  }
  if (!/\?/.test(String(description || ""))) {
    suggestions.push("No discussion question (?) in description — add an A/B question to spark viewer comments and engagement signals.");
  }
  if (!captionEnabled) {
    suggestions.push("No caption track detected — attach the local video file below to run Whisper AI and upload .srt captions.");
  }
  if (!hasCustomThumbnail) {
    suggestions.push("Use Custom Thumbnail Creator below to upload a high-contrast 1280x720 thumbnail tailored to your category.");
  }
  if (dur > 59 && dur <= 105) {
    suggestions.push(`Video length (${dur}s) sits between <=58s Shorts and longer deep-dive VODs — ensure high-contrast packaging & playlist links to pull session watch time.`);
  }
  if (v >= 20 && likeRatePct < 2) {
    suggestions.push(`Like-to-view ratio is ${likeRatePct}% (low passive engagement) — refresh thumbnail contrast + pin a debate question in comments.`);
  }

  const checksTotal = 7;
  let passed = 0;
  if (!/^(?:EP|Episode)\s*[-#:]?\s*\d+/i.test(cleanTitle) && !cleanTitle.includes("#") && cleanTitle.length <= 75) passed++;
  if (String(categoryId || "22") !== "22") passed++;
  if ((missingPlaylists.length === 0 && memberPlaylists.length > 0) || /playlist\?list=/i.test(String(description || ""))) passed++;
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

export function estimateAnalysisDuration({
  fileSizeBytes = 0,
  durationSec = 60,
  hardwareConcurrency = 4,
  deviceMemory = 4,
  hasWebGpu = false,
} = {}) {
  const mb = Math.max(1, Number(fileSizeBytes || 0) / (1024 * 1024));
  const dur = Math.max(5, Math.min(600, Number(durationSec || 60)));
  const cores = Math.max(2, Number(hardwareConcurrency || 4));
  const ramGb = Number(deviceMemory || 4);

  // Fast DSP + Vision runs on capped 160x90 keyframes & 16kHz audio
  const tier1Low = Math.max(1, Math.round(1 + mb / 60 + Math.min(3, dur / 90)));
  const tier1High = Math.max(tier1Low + 1, Math.round(tier1Low * 1.6));

  // Quantized Whisper Tiny inference estimate scaled by audio length (capped 90s for AI scan)
  const aiAudioSec = Math.min(90, dur);
  const speedFactor = hasWebGpu ? 0.16 : Math.max(0.45, 1.35 / Math.sqrt(cores / 2));
  const aiInferSec = Math.max(3, Math.round(aiAudioSec * speedFactor));

  const dtype = ramGb <= 3 ? "q4" : "q8";
  const downloadLabel = dtype === "q4" ? "~40 MB once (cached after)" : "~75 MB once (cached after)";

  return {
    fastEstimateLabel: `${tier1Low}–${tier1High}s (~25 MB RAM, 100% offline)`,
    aiEstimateLabel: `${aiInferSec}–${Math.round(aiInferSec * 1.5)}s (${hasWebGpu ? "WebGPU" : "WASM"}, ${dtype}, ${downloadLabel})`,
    fastSeconds: tier1High,
    aiSeconds: Math.round(aiInferSec * 1.5),
    recommendedDtype: dtype,
    lowMemoryWarning: ramGb <= 2 ? "Low-RAM device detected (<=2 GB): using q4 quantization & 60s cap." : "",
  };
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

export function chunksToSrt(chunks = [], fallbackText = "", durationSec = 30) {
  const valid = (chunks || []).filter((c) => c && String(c.text || "").trim());
  if (!valid.length && String(fallbackText || "").trim()) {
    return `1\n00:00:00,000 --> ${formatSecondsToSrt(Math.max(2, durationSec))}\n${fallbackText.trim()}\n`;
  }
  return valid
    .map((c, idx) => {
      const start = Number(c.timestamp?.[0] ?? idx * 3);
      const endRaw = c.timestamp?.[1];
      const end = Number.isFinite(Number(endRaw)) ? Number(endRaw) : start + 3.5;
      return `${idx + 1}\n${formatSecondsToSrt(start)} --> ${formatSecondsToSrt(Math.max(start + 0.5, end))}\n${String(c.text).trim()}`;
    })
    .join("\n\n") + (valid.length ? "\n" : "");
}

export function srtToPlainText(srt = "") {
  return String(srt || "")
    .replace(/\r/g, "")
    .split("\n")
    .filter((ln) => {
      const t = ln.trim();
      return t && !/^\d+$/.test(t) && !/^\d{2}:\d{2}:\d{2}[.,]\d{3}\s*-->/.test(t);
    })
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildDraftSrtFromText(text = "", durationSec = 60, fallbackTitle = "") {
  const safeDur = Math.max(10, Number(durationSec) || 60);
  const rawLines = String(text || "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !/^https?:\/\//i.test(s) && !/^#/.test(s) && !/^•\s+/.test(s));

  const stamped = [];
  for (const line of rawLines) {
    const m = line.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s*[|\-–—:]?\s*(.+)$/);
    if (m) {
      const secs = (Number(m[1] || 0) * 3600) + Number(m[2]) * 60 + Number(m[3]);
      if (m[4].trim()) stamped.push({ time: secs, text: m[4].trim() });
    }
  }
  if (stamped.length >= 2) {
    stamped.sort((a, b) => a.time - b.time);
    return stamped
      .map((c, idx) => {
        const start = c.time;
        const end = idx < stamped.length - 1 ? Math.max(start + 1.5, stamped[idx + 1].time) : Math.max(start + 3, safeDur);
        return `${idx + 1}\n${formatSecondsToSrt(start)} --> ${formatSecondsToSrt(end)}\n${c.text}`;
      })
      .join("\n\n") + "\n";
  }

  const prose = rawLines.join(" ").trim() || String(fallbackTitle || "Video notes").trim();
  const sentences = prose
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 14);
  if (!sentences.length) return "";
  const sliceDur = Math.max(2, safeDur / sentences.length);
  return sentences
    .map((s, idx) => {
      const start = idx * sliceDur;
      const end = Math.min(safeDur, start + sliceDur);
      return `${idx + 1}\n${formatSecondsToSrt(start)} --> ${formatSecondsToSrt(Math.max(start + 1, end))}\n${s}`;
    })
    .join("\n\n") + "\n";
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
  const voiceCoveragePct = numWins ? Math.round((speechWins / numWins) * 100) : 0;
  const firstVoiceDelaySec = firstVoiceWin >= 0 ? Number(((firstVoiceWin * winSize) / sampleRate).toFixed(2)) : null;
  const maxSilenceGapSec = Number(((maxSilenceWins * winSize) / sampleRate).toFixed(2));

  // Roughly ~1.8 voiced onset clusters correspond to 1 spoken word
  const estimatedWpm =
    speechWins > 4 && analyzedSeconds > 0
      ? Math.min(260, Math.round((syllableOnsets / 1.45 / (analyzedSeconds / 60))))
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
      `Duration (${Math.round(durationSec)}s landscape) sits in the dead zone: trim to <=58s & crop 9:16 for Shorts feed OR expand past 5-8 min for long-form Browse watch time.`
    );
  } else if (contentKind === "short" && durationSec > 60) {
    suggestions.push(
      `Selected YouTube Short, but video is ${Math.round(durationSec)}s (>60s). Trimming to <=58s ensures reliable Shorts detection across all surfaces.`
    );
  }

  if (isVertical && contentKind !== "short") {
    suggestions.push("Video is 9:16 vertical — switch Content Format to YouTube Short.");
  } else if (!isVertical && contentKind === "short") {
    suggestions.push("Video is 16:9 landscape while Format is YouTube Short — export 9:16 vertical for full-screen Shorts swipe retention.");
  }

  if (firstVoiceDelaySec === null || voiceCoveragePct < 15) {
    suggestions.push("Low speech detected (<15%). Spoken voiceover in the opening 2s lifts viewer retention cleanly — add voiceover or on-screen captions.");
  } else {
    if (firstVoiceDelaySec > 1.8) {
      suggestions.push(`Voice starts at ${firstVoiceDelaySec}s — trim leading silence/intro so the spoken hook hits within 1.5s.`);
    }
    if (maxSilenceGapSec > 2.2) {
      suggestions.push(`Detected ${maxSilenceGapSec}s silence gap — jump-cut dead air >1.5s to prevent Shorts/VOD drop-offs.`);
    }
    if (estimatedWpm > 0 && estimatedWpm < 115) {
      suggestions.push(`Speaking pace ~${estimatedWpm} WPM feels relaxed for short clips — aim for 140–175 WPM or tighten pauses.`);
    } else if (estimatedWpm > 185) {
      suggestions.push(`Fast speaking pace (~${estimatedWpm} WPM) — upload auto-captions (.srt) so viewers keep up effortlessly.`);
    }
  }

  if (rmsDb < -24) {
    suggestions.push(`Audio loudness is quiet (${rmsDb} dBFS vs -14 LUFS YouTube target) — normalize vocal volume +6 dB before final export.`);
  } else if (clipping) {
    suggestions.push(`Audio peaks hit ${rmsDb}/${0} dBFS clipping — apply a -1 dB limiter to remove distortion.`);
  }

  if (avgBrightness < 65) {
    suggestions.push("Visual frames are dark (low brightness) — brighten highlights or add glowing diagram contrast for mobile feeds.");
  }
  if (avgContrast < 28) {
    suggestions.push("Low frame visual contrast — use one of the generated high-contrast 1280x720 custom thumbnails rather than an auto video frame.");
  }
  if (hookMotion < 5) {
    suggestions.push("Static opening 2 seconds — add camera zoom, kinetic text, or animation in frames 0-2s to cut swipe-aways.");
  }

  if (!suggestions.length) {
    suggestions.push("Voice pacing, audio levels, and visual hook look strong — apply the auto-optimized metadata & 1280x720 thumbnail.");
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
          xNorm: Number(Math.min(0.88, Math.max(0.12, weightedX / totalWeight)).toFixed(2)),
          yNorm: Number(Math.min(0.82, Math.max(0.18, weightedY / totalWeight)).toFixed(2)),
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

export function selectTopBestShots(candidates = [], limit = 5, durationSec = 30) {
  const sorted = [...(candidates || [])]
    .filter((c) => c && Number.isFinite(Number(c.score)))
    .sort((a, b) => Number(b.score) - Number(a.score));
  const minGap = Math.min(3.5, Math.max(0.6, Number(durationSec || 0) / (limit * 3.2)));
  const picked = [];
  for (const item of sorted) {
    if (picked.length >= limit) break;
    const tooClose = picked.some((p) => Math.abs(Number(p.timeSec) - Number(item.timeSec)) < minGap);
    if (!tooClose) picked.push(item);
  }
  for (const item of sorted) {
    if (picked.length >= limit) break;
    if (!picked.includes(item)) picked.push(item);
  }
  return picked.map((item, idx) => ({ ...item, rank: idx + 1 }));
}

export async function readVideoMetadataAndSample(fileOrBlob, { maxSamples = 12 } = {}) {
  const url = URL.createObjectURL(fileOrBlob);
  try {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.src = url;

    await new Promise((resolve, reject) => {
      video.onloadedmetadata = resolve;
      video.onerror = () => reject(new Error("Could not decode local video metadata"));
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
      sampleTimes.push(Math.min(safeDur - 0.1, (safeDur * (i + 0.25)) / maxSamples));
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

    for (let i = 0; i < sampleTimes.length; i++) {
      const t = sampleTimes[i];
      video.currentTime = t;
      await new Promise((r) => {
        video.onseeked = r;
      });
      ctx.drawImage(video, 0, 0, 160, 90);
      const stats = computeFrameStats(ctx.getImageData(0, 0, 160, 90));
      brightSum += stats.brightness;
      contrastSum += stats.contrast;
      if (i === 1 && prevLuma) {
        let diff = 0;
        for (let p = 0; p < stats.luma.length; p++) diff += Math.abs(stats.luma[p] - prevLuma[p]);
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
        thumbCtx.drawImage(video, (thumbW - tdw) / 2, (thumbH - tdh) / 2, tdw, tdh);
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
    }

    // Capture full best frame cleanly once (preserve vertical 9:16 resolution for vertical videos)
    const targetW = isPortrait ? 1080 : 1280;
    const targetH = isPortrait ? 1920 : 720;
    video.currentTime = bestTime;
    await new Promise((r) => {
      video.onseeked = r;
    });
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
            avgSaturation: bestStats.avgSaturation,
          }
        : null,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function scoreRemoteImageFrames(imageEntries = [], durationSec = 60) {
  if (typeof document === "undefined") {
    return { sampledFrames: [], bestFrameDataUrl: "", frameComposition: null, avgBrightness: 128, avgContrast: 40 };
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
      const isMissingMaxres = candidateUrl.includes("maxresdefault") && img && img.naturalWidth <= 120;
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
      outCanvas.height = isLetterbox43 ? Math.round((loaded.naturalWidth * 9) / 16) : loaded.naturalHeight;
      const oCtx = outCanvas.getContext("2d");
      const sy = isLetterbox43 ? Math.round((loaded.naturalHeight - outCanvas.height) / 2) : 0;
      oCtx.drawImage(
        loaded,
        0,
        sy,
        loaded.naturalWidth,
        outCanvas.height,
        0,
        0,
        outCanvas.width,
        outCanvas.height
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
    avgBrightness: candidates.length ? Math.round(brightSum / candidates.length) : 128,
    avgContrast: candidates.length ? Math.round(contrastSum / candidates.length) : 40,
  };
}

export async function extractMono16kAudio(fileOrBlob, maxSeconds = 120) {
  const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AudioCtx || !globalThis.OfflineAudioContext) return null;

  const arrBuf = await fileOrBlob.arrayBuffer();
  const tempCtx = new AudioCtx();
  let decoded;
  try {
    decoded = await tempCtx.decodeAudioData(arrBuf);
  } catch {
    return null;
  } finally {
    await tempCtx.close().catch(() => {});
  }

  const targetLen = Math.min(decoded.length, Math.round(maxSeconds * decoded.sampleRate));
  const outSamples = Math.max(1, Math.round((targetLen / decoded.sampleRate) * 16000));
  const offline = new globalThis.OfflineAudioContext(1, outSamples, 16000);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start(0);
  const rendered = await offline.startRendering();
  return new Float32Array(rendered.getChannelData(0));
}

export async function analyzeVideoLocally(fileOrBlob, { contentKind = "video", onProgress = () => {} } = {}) {
  const t0 = performance.now();
  onProgress("Sampling video frames & sharpness...");
  const vision = await readVideoMetadataAndSample(fileOrBlob);

  onProgress("Analyzing voice activity, loudness & pacing...");
  const pcm16k = await extractMono16kAudio(fileOrBlob, 90);
  const voice = scoreVoiceAndAudioMetrics(pcm16k, 16000);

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

export function runOnDeviceSpeechAI(pcm16k, { durationSec = 30, onProgress = () => {} } = {}) {
  if (!pcm16k || !pcm16k.length) {
    return Promise.reject(new Error("No audio track found in attached video"));
  }
  const hasWebGpu = Boolean(globalThis.navigator?.gpu);
  const ramGb = Number(globalThis.navigator?.deviceMemory || 4);
  const dtype = ramGb <= 3 ? "q4" : "q8";
  const device = hasWebGpu ? "webgpu" : "wasm";

  // Cap audio sent to Whisper at 90s (~5.7MB Float32Array) so mobile tabs never OOM
  const capped = pcm16k.length > 16000 * 90 ? pcm16k.slice(0, 16000 * 90) : pcm16k;

  return new Promise((resolve, reject) => {
    const worker = new Worker("./ai-worker.js", { type: "module" });
    const reqId = `${Date.now()}`;
    const t0 = performance.now();

    worker.addEventListener("message", (e) => {
      const msg = e.data || {};
      if (msg.type === "progress") {
        onProgress(`Downloading AI speech model (${msg.progress}%)...`);
      } else if (msg.type === "status") {
        onProgress(msg.message);
      } else if (msg.type === "result") {
        worker.terminate();
        const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(2));
        const text = msg.text || "";
        const words = text.split(/\s+/).filter(Boolean).length;
        const analyzedDur = Math.min(90, Math.max(1, durationSec));
        const realWpm = words > 0 ? Math.round((words / analyzedDur) * 60) : 0;
        const srt = chunksToSrt(msg.chunks, text, analyzedDur);
        resolve({
          text,
          chunks: msg.chunks || [],
          srt,
          realWpm,
          wordCount: words,
          elapsedSec,
          engine: `Whisper Tiny (${dtype}, ${device})`,
        });
      } else if (msg.type === "error") {
        worker.terminate();
        reject(new Error(msg.message));
      }
    });

    worker.addEventListener("error", (err) => {
      worker.terminate();
      reject(new Error(err?.message || "AI Worker execution failed"));
    });

    worker.postMessage({ id: reqId, pcm16k: capped, dtype, device });
  });
}
