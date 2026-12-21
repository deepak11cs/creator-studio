import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  normalizeAccountInput,
  normalizePostPlaylistSelection,
  buildScheduledPostRecord,
  sanitizeAccountView,
  sanitizeAccountsForExport,
  postsToCsv,
  findOverdueScheduledPosts,
} from "../public/db.js";
import { buildOAuthPopupUrl, evaluatePermissions, isTokenExpired } from "../public/oauth.js";
import { buildYouTubeMetadata, buildHashtagCaption } from "../public/publishers.js";
import { isValidAdSenseClient, isValidAdSlot } from "../public/ads.js";
import {
  aggregateAudienceMetrics,
  buildPlaylistInsertPayload,
  buildSevenDayCadence,
  buildTopContentSeries,
  fetchYouTubeVideosPage,
  filterPostsByAccount,
  formatCompactNumber,
  getYouTubeKeyframeCandidates,
  mergeVideoItems,
  paginateList,
} from "../public/metrics.js";
import { renderCadenceBarChart, renderDonutStatusChart, renderHorizontalBarList } from "../public/charts.js";
import {
  THUMBNAIL_FONTS,
  THUMBNAIL_STYLES,
  THUMBNAIL_THEMES,
  THUMBNAIL_VARIANTS,
  YOUTUBE_CATEGORIES,
  NICHE_PRESETS,
  appendPlaylistsToDescription,
  buildPreUploadActionPlan,
  buildTranscriptSummary,
  computeTextSpacing,
  detectNicheCategory,
  evaluateReachScore,
  extractThumbnailPunchline,
  extractTranscriptTakeaways,
  generateAutoMetadata,
  generateOptimalMetadata,
  generateThumbnailVariations,
  getNichePreset,
  getThumbnailDimensions,
  optimizeTitleHook,
  recommendThumbnailConfig,
  splitTitleForThumbnail,
  suggestSelectableTags,
} from "../public/reach.js";
import {
  MAX_SPEECH_AUDIO_SECONDS,
  SPEECH_MODELS,
  analyzeFrameComposition,
  analyzePublishedVideoAudit,
  buildAnalysisSuggestions,
  buildDraftSrtFromText,
  chunksToSrt,
  estimateAnalysisDuration,
  getSpeechModelConfig,
  offsetSpeechChunks,
  parseIsoDurationToSeconds,
  preparePcmForSpeechRecognition,
  scoreVoiceAndAudioMetrics,
  selectTopBestShots,
  srtToPlainText,
} from "../public/analyzer.js";

const publicDir = path.resolve(import.meta.dirname, "../public");

test("supports unlimited YouTube channel normalization", () => {
  const channels = [];
  for (let i = 0; i < 30; i++) {
    channels.push(
      normalizeAccountInput({
        platform: "youtube",
        handle: `creator_${i}`,
      }),
    );
  }
  assert.equal(channels.length, 30);
  assert.equal(channels[0].platform, "youtube");
  assert.equal(channels[0].handle, "creator_0");
  assert.equal(channels[0].authMode, "oauth");
});

test("builds multi-channel scheduled post targeting all selected YouTube channels", () => {
  const accounts = [
    normalizeAccountInput({ id: "acc-yt1", handle: "yt_main" }),
    normalizeAccountInput({ id: "acc-yt2", handle: "yt_shorts" }),
    normalizeAccountInput({ id: "acc-yt3", handle: "yt_clips" }),
  ];

  const post = buildScheduledPostRecord(
    {
      title: "Multi-Channel Launch",
      caption: "Watch now",
      tags: ["launch", "#creators"],
      contentKind: "short",
      scheduledAt: "2030-05-01T10:00:00.000Z",
      accountIds: ["acc-yt1", "acc-yt2", "acc-yt3"],
    },
    accounts,
  );

  assert.equal(post.targets.length, 3);
  assert.deepEqual(
    post.targets.map((t) => t.accountHandle),
    ["yt_main", "yt_shorts", "yt_clips"],
  );
  assert.ok(post.targets.every((t) => t.status === "scheduled"));
});

test("builds YouTube native publishAt metadata for future scheduled uploads", () => {
  const futureIso = new Date(Date.now() + 7200_000).toISOString();
  const meta = buildYouTubeMetadata(
    {
      title: "Scheduled Video",
      caption: "Hello world",
      tags: ["vlog", "studio"],
      visibility: "public",
      scheduledAt: futureIso,
    },
    true,
  );

  assert.equal(meta.status.privacyStatus, "private");
  assert.equal(meta.status.publishAt, futureIso);
  assert.equal(buildHashtagCaption("Hello", ["one", "#two"]), "Hello\n\n#one #two");
});

test("builds Google OAuth URL for YouTube without client_secret", () => {
  const mem = new Map();
  globalThis.sessionStorage = {
    setItem: (k, v) => mem.set(k, v),
    getItem: (k) => mem.get(k) ?? null,
    removeItem: (k) => mem.delete(k),
  };

  const ytUrl = buildOAuthPopupUrl("youtube", { youtubeClientId: "yt-client-123" }, "https://studio.example.com");
  assert.match(ytUrl, /accounts\.google\.com\/o\/oauth2\/v2\/auth/);
  assert.match(ytUrl, /prompt=consent\+select_account/);
  assert.match(ytUrl, /response_type=token/);

  const defaultYtUrl = buildOAuthPopupUrl("youtube", {}, "https://deepak11cs.github.io/creator-studio");
  assert.match(defaultYtUrl, /463401205634-2o8qbkbept8njdhqs4h7ijdttco5bio4\.apps\.googleusercontent\.com/);

  const reconnectUrl = buildOAuthPopupUrl("youtube", {}, "https://deepak11cs.github.io/creator-studio", {
    reconnect: true,
  });
  assert.match(reconnectUrl, /prompt=select_account(&|$)/);

  assert.throws(() => buildOAuthPopupUrl("instagram", {}, "https://studio.example.com"));

  assert.equal(isTokenExpired({ authMode: "oauth", tokenExpiresAt: new Date(Date.now() - 1000).toISOString() }), true);
  assert.equal(
    isTokenExpired({ authMode: "oauth", tokenExpiresAt: new Date(Date.now() + 300_000).toISOString() }),
    false,
  );
});

test("validates PWA manifest, service worker, icons, and Play Store assetlinks.json", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(publicDir, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.prefer_related_applications, false);
  assert.ok(manifest.icons.some((i) => i.sizes === "192x192"));
  assert.ok(manifest.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable"));

  for (const icon of ["icon-192.png", "icon-512.png", "icon-maskable-512.png", "logo-120.png"]) {
    const stat = fs.statSync(path.join(publicDir, "icons", icon));
    assert.ok(stat.size > 1000, `${icon} should be non-empty PNG`);
  }

  const assetlinks = JSON.parse(fs.readFileSync(path.join(publicDir, ".well-known", "assetlinks.json"), "utf8"));
  assert.equal(assetlinks[0].target.namespace, "android_app");
  assert.ok(fs.existsSync(path.join(publicDir, "sw.js")));
  assert.ok(fs.existsSync(path.join(publicDir, "oauth-callback.html")));
});

test("never exposes OAuth tokens in UI channel views or exported backups", () => {
  const raw = {
    id: "acc-1",
    platform: "youtube",
    handle: "@creator",
    displayName: "Creator",
    accessToken: "ya29.super-secret-token",
    accessTokenEnc: { iv: "abc", ct: "def" },
  };
  const view = sanitizeAccountView(raw);
  assert.equal(view.hasToken, true);
  assert.equal("accessToken" in view, false);
  assert.equal("accessTokenEnc" in view, false);

  const exported = sanitizeAccountsForExport([raw]);
  assert.equal("accessToken" in exported[0], false);
  assert.equal("accessTokenEnc" in exported[0], false);
});

test("exports multi-channel schedule CSV and validates Google AdSense IDs", () => {
  const accounts = [
    normalizeAccountInput({ id: "a1", handle: "yt_one" }),
    normalizeAccountInput({ id: "a2", handle: "yt_two" }),
  ];
  const post = buildScheduledPostRecord(
    {
      title: 'Launch "Episode 1"',
      scheduledAt: "2030-05-01T10:00:00.000Z",
      accountIds: ["a1", "a2"],
    },
    accounts,
  );
  const csv = postsToCsv([post]);
  const lines = csv.split("\n");
  assert.equal(lines.length, 3);
  assert.match(lines[1], /Launch ""Episode 1""/);

  assert.equal(isValidAdSenseClient("ca-pub-1234567890123456"), true);
  assert.equal(isValidAdSenseClient("bad-id"), false);
  assert.equal(isValidAdSlot("1234567890"), true);
  assert.equal(isValidAdSlot("abc"), false);
});

test("evaluates YouTube required permissions and flags missing scopes", () => {
  const ytPartial = evaluatePermissions("youtube", ["https://www.googleapis.com/auth/youtube.readonly"]);
  assert.equal(ytPartial.ok, false);
  assert.equal(ytPartial.canPublish, false);
  assert.equal(ytPartial.missing.length, 2);

  const ytFull = evaluatePermissions("youtube", [
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/youtube.readonly",
    "https://www.googleapis.com/auth/youtube.force-ssl",
  ]);
  assert.equal(ytFull.ok, true);
  assert.equal(ytFull.canPublish, true);
});

test("filters YouTube metrics by selected channel, paginates, and renders SVG charts", () => {
  const accounts = [
    normalizeAccountInput({
      id: "yt1",
      handle: "yt_one",
      followerCount: 1000,
      totalViews: 450000,
      mediaCount: 42,
      recentItems: [{ id: "v1", title: "Video One", views: 500, likes: 50, comments: 5 }],
    }),
    normalizeAccountInput({
      id: "yt2",
      handle: "yt_two",
      followerCount: 2000,
      totalViews: 100000,
      mediaCount: 18,
      recentItems: [{ id: "v2", title: "Video Two", views: 1200, likes: 120, comments: 10 }],
    }),
  ];
  const todayIso = new Date().toISOString();
  const posts = [
    {
      id: "p1",
      title: "Post A",
      scheduledAt: todayIso,
      targets: [
        {
          accountId: "yt1",
          platform: "youtube",
          accountHandle: "yt_one",
          status: "published",
          scheduledAt: todayIso,
          publishedAt: todayIso,
          metrics: { views: 500, likes: 50, comments: 5 },
        },
        { accountId: "yt2", platform: "youtube", accountHandle: "yt_two", status: "scheduled", scheduledAt: todayIso },
      ],
    },
  ];

  assert.equal(filterPostsByAccount(posts, "yt1")[0].targets.length, 1);
  const ytOnly = aggregateAudienceMetrics(accounts, posts, "yt1");
  assert.equal(ytOnly.totalAudience, 1000);
  assert.equal(ytOnly.youtubeViews, 450000);
  assert.equal(ytOnly.engagementRate, 11);

  const allAgg = aggregateAudienceMetrics(accounts, posts, "all");
  assert.equal(allAgg.totalAudience, 3000);
  assert.equal(formatCompactNumber(12500), "12.5K");
  assert.equal(formatCompactNumber(2000000), "2M");

  const cadence = buildSevenDayCadence(posts, "all");
  assert.equal(cadence.length, 7);
  assert.equal(cadence[0].total, 2);

  const top = buildTopContentSeries(accounts, posts, "yt1");
  assert.ok(top.length >= 1);

  assert.match(renderDonutStatusChart({ scheduled: 1, published: 2, failed: 0 }), /<svg/);
  assert.match(renderCadenceBarChart(cadence), /<svg/);
  assert.match(renderHorizontalBarList([{ label: "Video", value: 100, platform: "youtube" }]), /hbar-fill/);

  const page2 = paginateList(
    Array.from({ length: 25 }, (_, i) => i + 1),
    2,
    10,
  );
  assert.equal(page2.page, 2);
  assert.equal(page2.totalPages, 3);
  assert.deepEqual(page2.items, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
});

test("includes SEO files, AI discovery files, and zero Meta/Instagram keys", () => {
  const html = fs.readFileSync(path.join(publicDir, "index.html"), "utf8");
  assert.match(html, /rel="canonical"/);
  assert.match(html, /application\/ld\+json/);
  assert.match(html, /FAQPage/);
  assert.match(html, /YouTube Content Manager/);
  assert.match(html, /property="og:title"/);
  assert.doesNotMatch(html, /manual-account-form/);
  assert.doesNotMatch(html, /tab-settings/);

  const robots = fs.readFileSync(path.join(publicDir, "robots.txt"), "utf8");
  assert.match(robots, /Sitemap:/);
  assert.match(robots, /OAI-SearchBot/);
  assert.ok(fs.existsSync(path.join(publicDir, "sitemap.xml")));
  assert.ok(fs.existsSync(path.join(publicDir, "llms.txt")));
  assert.ok(fs.existsSync(path.join(publicDir, "llms-full.txt")));

  const ver = JSON.parse(fs.readFileSync(path.join(publicDir, "version.json"), "utf8"));
  assert.equal(ver.version, "0.30.0");
  assert.match(ver.cache, /v40$/);
  assert.match(html, /video-optimizer-dialog/);
  assert.match(html, /id="auto-meta-status"/);
  assert.match(html, /id="post-playlist-picker"/);
  assert.match(html, /id="new-playlist-form"/);
  assert.match(html, /id="speech-model-select"/);
  assert.match(html, /value="base-en" selected/);
  assert.match(html, /value="small-en"/);
  assert.match(html, /value="tiny-en"/);
  assert.match(html, /value="tiny-multi"/);
  assert.doesNotMatch(html, /id="post-playlist"/);
  assert.doesNotMatch(html, /id="post-title"[^>]*required/);
  assert.ok(
    html.indexOf('id="media-file-input"') < html.indexOf('id="post-title"'),
    "video upload should be at the top of the compose form",
  );

  const oauthSrc = fs.readFileSync(path.join(publicDir, "oauth.js"), "utf8");
  assert.doesNotMatch(oauthSrc, /1516350110436498|4321477984804980|facebook\.com/);
});

test("optimizes reach metadata, defaults category to Education (27), and attaches playlists", () => {
  assert.equal(
    optimizeTitleHook("EP -17 | API Gateway Architecture #systemdesign"),
    "API Gateway Architecture | EP 17",
  );

  const thumbParts = splitTitleForThumbnail("API Gateway Architecture | EP 17", "", "video");
  assert.equal(thumbParts.badge, "EP 17");
  assert.equal(thumbParts.headline, "API GATEWAY ARCHITECTURE");

  const vsPunch = extractThumbnailPunchline("API Gateway vs Load Balancer: Complete Guide", 5);
  assert.equal(vsPunch.leftSide, "API GATEWAY");
  assert.equal(vsPunch.rightSide, "LOAD BALANCER");
  assert.equal(vsPunch.headline, "API GATEWAY VS LOAD BALANCER");

  const opt = generateOptimalMetadata({
    title: "EP - 16 | Virtual Nodes Fix Hotspots",
    caption: "",
    tags: [],
    categoryId: "22",
    contentKind: "video",
    playlistUrl: "https://www.youtube.com/playlist?list=PLWwzr4wyZrVs",
    playlistTitle: "System Design Full Series",
  });

  assert.equal(opt.title, "Virtual Nodes Fix Hotspots | EP 16");
  assert.equal(opt.categoryId, "27");
  assert.match(opt.caption, /PLWwzr4wyZrVs/);
  assert.match(opt.caption, /\?/);
  assert.ok(opt.tags.length >= 5);

  const ytMeta = buildYouTubeMetadata(
    {
      title: opt.title,
      caption: opt.caption,
      tags: opt.tags,
      categoryId: opt.categoryId,
      playlistId: "PLWwzr4wyZrVs",
      scheduledAt: new Date().toISOString(),
    },
    false,
  );
  assert.equal(ytMeta.snippet.categoryId, "27");

  const score = evaluateReachScore({
    ...opt,
    thumbnailDataUrl: "data:image/jpeg;base64,test",
    playlistUrl: "https://www.youtube.com/playlist?list=PLWwzr4wyZrVs",
  });
  assert.equal(score.score, 6);
});

test("covers researched CTR presets for every category and pre-upload execution plans", () => {
  const validStyles = new Set(THUMBNAIL_STYLES.map((s) => s.id));
  for (const cat of YOUTUBE_CATEGORIES) {
    const preset = getNichePreset(cat.id);
    assert.ok(preset, `Missing preset for category ${cat.id}`);
    assert.ok(validStyles.has(preset.recommendedStyle), `Invalid style for ${cat.id}`);
    assert.ok(THUMBNAIL_THEMES[preset.recommendedTheme], `Invalid theme for ${cat.id}`);
    assert.ok(preset.ctrRule.length > 20);
    assert.ok(preset.sampleKeywords.length >= 3);
  }
  assert.equal(Object.keys(NICHE_PRESETS).length, YOUTUBE_CATEGORIES.length);

  const sched = new Date(Date.now() + 7200_000).toISOString();
  const plan = buildPreUploadActionPlan({
    title: "How CDNs Serve 15ms | EP 18",
    categoryId: "27",
    playlistUrl: "https://www.youtube.com/playlist?list=PLWwzr4wyZrVs",
    thumbnailDataUrl: "data:image/jpeg;base64,abc",
    captionSrt: "1\n00:00:00,000 --> 00:00:02,000\nHello world\n",
    scheduledAt: sched,
    existingPosts: [{ title: "Previous Upload", scheduledAt: sched }],
  });
  assert.ok(plan.autoActions.some((a) => /Education/.test(a)));
  assert.ok(plan.autoActions.some((a) => /playlist/i.test(a)));
  assert.ok(plan.autoActions.some((a) => /\.srt captions/i.test(a)));
  assert.ok(plan.recommendations.some((r) => /24h apart/i.test(r)));
});

test("runs local voice DSP metrics, SRT formatting, duration estimates, and reach suggestions", () => {
  const est = estimateAnalysisDuration({
    fileSizeBytes: 24 * 1024 * 1024,
    durationSec: 75,
    hardwareConcurrency: 4,
    deviceMemory: 2,
    hasWebGpu: false,
  });
  assert.match(est.fastEstimateLabel, /offline/);
  assert.equal(est.recommendedDtype, "q8");
  assert.match(est.aiEstimateLabel, /WASM q8/);
  assert.match(est.aiEstimateLabel, /Base/);
  assert.match(est.aiEstimateLabel, /~75 MB/);
  assert.match(est.lowMemoryWarning, /Low-RAM/);

  const tinyEst = estimateAnalysisDuration({
    durationSec: 90,
    hardwareConcurrency: 4,
    deviceMemory: 4,
    hasWebGpu: false,
    speechModel: "tiny-en",
  });
  const baseEst = estimateAnalysisDuration({
    durationSec: 90,
    hardwareConcurrency: 4,
    deviceMemory: 4,
    hasWebGpu: false,
    speechModel: "base-en",
  });
  const multiEst = estimateAnalysisDuration({
    durationSec: 90,
    hardwareConcurrency: 4,
    deviceMemory: 4,
    hasWebGpu: false,
    speechModel: "tiny-multi",
  });
  const gpuEst = estimateAnalysisDuration({
    durationSec: 90,
    hardwareConcurrency: 4,
    deviceMemory: 4,
    hasWebGpu: true,
    speechModel: "tiny-en",
  });
  assert.ok(baseEst.aiInferHighSec > tinyEst.aiInferHighSec * 1.6);
  assert.ok(multiEst.aiInferHighSec > tinyEst.aiInferHighSec);
  assert.ok(gpuEst.aiInferHighSec < tinyEst.aiInferHighSec);
  assert.equal(gpuEst.recommendedDtype, "fp16");
  assert.match(gpuEst.aiEstimateLabel, /WebGPU fp16/);
  assert.match(gpuEst.aiEstimateLabel, /~75 MB/);

  const longEst = estimateAnalysisDuration({
    durationSec: 1500,
    hardwareConcurrency: 4,
    deviceMemory: 4,
    hasWebGpu: false,
    speechModel: "tiny-en",
    userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile",
  });
  assert.equal(MAX_SPEECH_AUDIO_SECONDS, 1200);
  assert.match(longEst.aiEstimateLabel, /first 20 min capped/);
  assert.match(longEst.aiEstimateLabel, /browser-cached after/);
  assert.equal(Object.keys(SPEECH_MODELS).length, 4);
  assert.equal(getSpeechModelConfig("base-en").modelId, "Xenova/whisper-base.en");
  assert.equal(getSpeechModelConfig("small-en").modelId, "Xenova/whisper-small.en");
  assert.equal(getSpeechModelConfig("tiny-multi").modelId, "Xenova/whisper-tiny");
  assert.equal(getSpeechModelConfig("unknown").id, "base-en");
  assert.equal(getSpeechModelConfig().id, "base-en");

  // 4 seconds @ 16kHz: 2s silence, then 2s speech-band sine wave (~350Hz tone modulation)
  const sr = 16000;
  const pcm = new Float32Array(sr * 4);
  for (let i = sr * 2; i < sr * 4; i++) {
    pcm[i] = 0.25 * Math.sin((2 * Math.PI * 300 * i) / sr);
  }
  const metrics = scoreVoiceAndAudioMetrics(pcm, sr);
  assert.ok(metrics.voiceCoveragePct >= 40 && metrics.voiceCoveragePct <= 60);
  assert.ok(metrics.firstVoiceDelaySec >= 1.9 && metrics.firstVoiceDelaySec <= 2.1);
  assert.ok(metrics.maxSilenceGapSec >= 1.9);
  assert.equal(metrics.clipping, false);

  const diag = buildAnalysisSuggestions({
    durationSec: 76,
    width: 1280,
    height: 720,
    contentKind: "video",
    voiceCoveragePct: 50,
    firstVoiceDelaySec: 2.0,
    maxSilenceGapSec: 2.5,
    estimatedWpm: 105,
    rmsDb: -26,
    avgBrightness: 55,
    avgContrast: 20,
    hookMotion: 2,
  });
  assert.ok(diag.suggestions.some((s) => /dead zone/i.test(s)));
  assert.ok(diag.suggestions.some((s) => /leading silence/i.test(s)));
  assert.ok(diag.suggestions.some((s) => /silence gap/i.test(s)));
  assert.ok(diag.suggestions.some((s) => /quiet/i.test(s)));

  const srt = chunksToSrt([{ timestamp: [0, 2.5], text: "Welcome to System Design" }]);
  assert.match(srt, /00:00:00,000 --> 00:00:02,500/);
  assert.match(srt, /Welcome to System Design/);
});

test("preprocesses speech audio: trims silence, peak-normalizes, detects silence, offsets timestamps", () => {
  const sr = 16000;
  const pcm = new Float32Array(sr * 4);
  for (let i = sr * 1.5; i < sr * 3; i++) {
    pcm[i] = 0.08 * Math.sin((2 * Math.PI * 300 * i) / sr);
  }
  const prep = preparePcmForSpeechRecognition(pcm, sr);
  assert.equal(prep.silent, false);
  assert.ok(prep.startSec >= 1.2 && prep.startSec <= 1.6, `startSec=${prep.startSec}`);
  assert.ok(prep.endSec >= 2.9 && prep.endSec <= 3.3, `endSec=${prep.endSec}`);
  assert.ok(prep.trimmedSec > 2, `trimmedSec=${prep.trimmedSec}`);
  assert.ok(prep.speechDurationSec < 2.2, `speechDurationSec=${prep.speechDurationSec}`);
  assert.ok(prep.samples.length < pcm.length);
  let maxAbs = 0;
  for (const v of prep.samples) maxAbs = Math.max(maxAbs, Math.abs(v));
  assert.ok(Math.abs(maxAbs - 0.92) < 0.02, `normalized peak=${maxAbs}`);

  const silent = preparePcmForSpeechRecognition(new Float32Array(sr * 3), sr);
  assert.equal(silent.silent, true);
  assert.equal(silent.samples.length, 0);

  const shifted = offsetSpeechChunks(
    [
      { timestamp: [0, 2.5], text: "Hello" },
      { timestamp: [2.5, null], text: "World" },
    ],
    1.5,
  );
  assert.deepEqual(shifted[0].timestamp, [1.5, 4]);
  assert.deepEqual(shifted[1].timestamp, [4, null]);

  // Full-video audio prep is applied to 45s+ speech and null chunk end falls back to speech end
  const longPcm = new Float32Array(sr * 45);
  for (let i = 0; i < longPcm.length; i++) longPcm[i] = 0.1 * Math.sin((2 * Math.PI * 220 * i) / sr);
  const longPrep = preparePcmForSpeechRecognition(longPcm, sr);
  assert.equal(longPrep.silent, false);
  assert.ok(longPrep.speechDurationSec <= 45.01);

  // Loud leading transient + quiet speech: trim must keep the whole speech span.
  const loudIntroPcm = new Float32Array(sr * 20);
  for (let i = 0; i < sr * 1.5; i++) {
    loudIntroPcm[i] = 0.9 * Math.sin((2 * Math.PI * 440 * i) / sr);
  }
  for (let i = sr * 2; i < sr * 19; i++) {
    loudIntroPcm[i] = 0.02 * Math.sin((2 * Math.PI * 300 * i) / sr);
  }
  const loudPrep = preparePcmForSpeechRecognition(loudIntroPcm, sr);
  assert.equal(loudPrep.silent, false);
  assert.ok(
    loudPrep.endSec >= 18.9,
    `loud intro trimmed speech to endSec=${loudPrep.endSec}`,
  );
  assert.ok(
    loudPrep.speechDurationSec >= 18.5,
    `speechDurationSec=${loudPrep.speechDurationSec}`,
  );

  const srtNull = chunksToSrt([{ timestamp: [10, null], text: "Last line without end" }], "", 24);
  assert.match(srtNull, /00:00:10,000 --> 00:00:24,000/);
  assert.match(srtNull, /Last line without end/);

  const srtNext = chunksToSrt(
    [
      { timestamp: [0, null], text: "First fills to next" },
      { timestamp: [4, 8], text: "Second line" },
    ],
    "",
    30,
  );
  assert.match(srtNext, /00:00:00,000 --> 00:00:04,000/);
  assert.match(srtNext, /00:00:04,000 --> 00:00:08,000/);
});

test("separates on-time due schedules from past-schedule offline overdue posts", () => {
  const nowMs = Date.UTC(2026, 11, 19, 12, 0, 0);
  const posts = [
    {
      id: "on-time",
      title: "Right On Schedule",
      scheduledAt: new Date(nowMs - 20_000).toISOString(),
      targets: [{ id: "t1", status: "scheduled", scheduledAt: new Date(nowMs - 20_000).toISOString() }],
    },
    {
      id: "missed",
      title: "Missed Offline",
      scheduledAt: new Date(nowMs - 600_000).toISOString(),
      targets: [{ id: "t2", status: "scheduled", scheduledAt: new Date(nowMs - 600_000).toISOString() }],
    },
    {
      id: "already-done",
      title: "Already Uploaded",
      scheduledAt: new Date(nowMs - 600_000).toISOString(),
      targets: [{ id: "t3", status: "published", scheduledAt: new Date(nowMs - 600_000).toISOString() }],
    },
  ];
  const { dueNow, overdue } = findOverdueScheduledPosts(posts, nowMs, 90_000);
  assert.equal(dueNow.length, 1);
  assert.equal(dueNow[0].post.id, "on-time");
  assert.equal(overdue.length, 1);
  assert.equal(overdue[0].post.id, "missed");
});

test("audits live uploaded videos, attaches multiple member playlists, and suggests audience fixes", () => {
  assert.equal(parseIsoDurationToSeconds("PT1M22S"), 82);

  const memberPlaylists = [
    { id: "PL_SERIES", title: "Full Series", url: "https://www.youtube.com/playlist?list=PL_SERIES" },
    { id: "PL_MOD2", title: "Module 2", url: "https://www.youtube.com/playlist?list=PL_MOD2" },
  ];
  const audit = analyzePublishedVideoAudit({
    title: "EP -17 | API Gateway #shorts",
    description: "Quick summary.",
    tags: ["api"],
    categoryId: "22",
    durationIso: "PT1M22S",
    captionEnabled: false,
    views: 200,
    likes: 2,
    comments: 0,
    memberPlaylists,
    hasCustomThumbnail: false,
  });

  assert.equal(audit.missingPlaylists.length, 2);
  assert.ok(audit.suggestions.some((s) => /episode number/i.test(s)));
  assert.ok(audit.suggestions.some((s) => /People & Blogs/i.test(s)));
  assert.ok(audit.suggestions.some((s) => /2 playlist\(s\)/i.test(s)));

  const opt = generateOptimalMetadata({
    title: "EP -17 | API Gateway #shorts",
    caption: "Quick summary.",
    tags: ["api"],
    categoryId: "22",
    playlists: memberPlaylists,
  });
  assert.equal(opt.title, "API Gateway | EP 17");
  assert.equal(opt.categoryId, "27");
  assert.match(opt.caption, /list=PL_SERIES/);
  assert.match(opt.caption, /list=PL_MOD2/);

  const multiDesc = appendPlaylistsToDescription("Hello", memberPlaylists);
  assert.match(multiDesc, /PL_SERIES/);
  assert.match(multiDesc, /PL_MOD2/);
});

test("uses 1080x1920 vertical dimensions for Shorts, 1280x720 for Videos, and smart-picks CTR styles", () => {
  const shortDims = getThumbnailDimensions("short");
  assert.equal(shortDims.width, 1080);
  assert.equal(shortDims.height, 1920);

  const videoDims = getThumbnailDimensions("video");
  assert.equal(videoDims.width, 1280);
  assert.equal(videoDims.height, 720);

  const vsRec = recommendThumbnailConfig({
    title: "API Gateway vs Load Balancer",
    categoryId: "27",
    contentKind: "short",
  });
  assert.equal(vsRec.style, "split-vs");
  assert.equal(vsRec.dimensions.width, 1080);

  const statRec = recommendThumbnailConfig({
    title: "Why JSON Burns 99% CPU & Crashes",
    categoryId: "28",
    contentKind: "video",
  });
  assert.equal(statRec.style, "big-stat");
  assert.equal(statRec.theme, "crimson");

  const frameRec = recommendThumbnailConfig({
    title: "Insane Boss Fight Moment",
    categoryId: "20",
    contentKind: "short",
    hasFrame: true,
  });
  assert.equal(frameRec.style, "video-frame");
});

test("suggests interactive selectable search tags and recommends badge & hook from video analysis", () => {
  const tags = suggestSelectableTags({
    title: "API Gateway vs Load Balancer",
    existingTags: ["api gateway"],
    categoryId: "27",
    contentKind: "video",
    transcriptText: "rate limiting jwt auth routing envoy nginx backend",
  });
  assert.ok(tags.length >= 6);
  assert.equal(tags.find((t) => t.tag === "api gateway")?.selected, true);
  assert.equal(
    tags.some((t) => !t.selected && /load balancer|routing|envoy/i.test(t.tag)),
    true,
  );

  const analyzedShortRec = recommendThumbnailConfig({
    title: "Consistent Hashing Explained",
    categoryId: "27",
    contentKind: "short",
    hasFrame: true,
    analysis: { durationSec: 54, firstVoiceDelaySec: 2.3, avgContrast: 44 },
    transcriptText: "Stop cache meltdowns across Redis servers in 15ms",
  });
  assert.equal(analyzedShortRec.recommendedBadge, "54s SHORT");
  assert.match(analyzedShortRec.recommendedHook, /^WHY /);
  assert.equal(analyzedShortRec.style, "big-stat");
  assert.ok(analyzedShortRec.reasons.length >= 2);
});

test("detects local CV frame composition & tailors AI thumbnail styling + color boost", () => {
  const w = 16;
  const h = 8;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (x < w / 2) {
        // High-detail saturated warm subject on the LEFT half
        const stripe = (x + y) % 2 === 0 ? 240 : 90;
        data[idx] = stripe;
        data[idx + 1] = 85;
        data[idx + 2] = 40;
      } else {
        // Quiet negative space on the RIGHT half
        data[idx] = 65;
        data[idx + 1] = 72;
        data[idx + 2] = 82;
      }
      data[idx + 3] = 255;
    }
  }
  const comp = analyzeFrameComposition({ data, width: w, height: h });
  assert.equal(comp.safeTextZone, "right");
  assert.ok(comp.focusPoint.xNorm < 0.45);
  assert.equal(comp.dominantTone, "warm");

  const aiRec = recommendThumbnailConfig({
    title: "Production Incident Breakdown",
    categoryId: "28",
    contentKind: "video",
    hasFrame: true,
    analysis: {
      avgBrightness: 70,
      avgContrast: 30,
      frameComposition: comp,
    },
  });
  assert.equal(aiRec.theme, "indigo");
  assert.equal(aiRec.aiStyling.textSide, "right");
  assert.ok(aiRec.aiStyling.frameBoost.brightness > 1.1);
  assert.ok(aiRec.aiStyling.frameBoost.contrast > 1.2);
});

test("fetches channel videos incrementally by pageToken and merges without duplicates", async () => {
  const acc = normalizeAccountInput({
    handle: "@bigchannel",
    uploadsPlaylistId: "UU_123",
    uploadsNextPageToken: "PAGE_2_TOK",
    uploadsTotalCount: 45,
  });
  assert.equal(acc.uploadsPlaylistId, "UU_123");
  assert.equal(acc.uploadsNextPageToken, "PAGE_2_TOK");
  assert.equal(acc.uploadsTotalCount, 45);

  const merged = mergeVideoItems(
    [{ id: "v2", title: "Video 2", publishedAt: "2026-12-02T00:00:00Z", views: 10 }],
    [
      { id: "v2", title: "Video 2", publishedAt: "2026-12-02T00:00:00Z", views: 25 },
      { id: "v1", title: "Video 1", publishedAt: "2026-12-01T00:00:00Z", views: 90 },
    ],
  );
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, "v2");
  assert.equal(merged[0].views, 25);

  const prevFetch = globalThis.fetch;
  const seenUrls = [];
  globalThis.fetch = async (url) => {
    seenUrls.push(String(url));
    if (String(url).includes("playlistItems")) {
      return new Response(
        JSON.stringify({
          nextPageToken: "PAGE_3_TOK",
          pageInfo: { totalResults: 45 },
          items: [{ snippet: { resourceId: { videoId: "vid_11" } } }],
        }),
        { status: 200 },
      );
    }
    return new Response(
      JSON.stringify({
        items: [
          {
            id: "vid_11",
            snippet: { title: "Deep Dive 11", publishedAt: "2026-11-15T10:00:00Z" },
            statistics: { viewCount: "420", likeCount: "30", commentCount: "4" },
          },
        ],
      }),
      { status: 200 },
    );
  };
  try {
    const page = await fetchYouTubeVideosPage({
      accessToken: "tok",
      uploadsPlaylistId: "UU_123",
      pageToken: "PAGE_2_TOK",
      pageSize: 10,
    });
    assert.equal(page.nextPageToken, "PAGE_3_TOK");
    assert.equal(page.totalResults, 45);
    assert.equal(page.items.length, 1);
    assert.equal(page.items[0].id, "vid_11");
    assert.match(seenUrls[0], /maxResults=10/);
    assert.match(seenUrls[0], /pageToken=PAGE_2_TOK/);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test("handles 3-way comparisons like WebSockets vs SSE vs Polling cleanly without dangling VS truncation", () => {
  const title = "WebSockets vs SSE vs Polling: Which One Should You Choose?";
  const parts = splitTitleForThumbnail(title, "", "video", "27");
  assert.deepEqual(parts.compareItems, ["WEBSOCKETS", "SSE", "POLLING"]);
  assert.equal(parts.leftSide, "WEBSOCKETS");
  assert.equal(parts.middleSide, "SSE");
  assert.equal(parts.rightSide, "POLLING");
  assert.equal(parts.headline, "WEBSOCKETS VS SSE VS POLLING");
  assert.ok(!/\bVS$/i.test(parts.headline));

  const rec = recommendThumbnailConfig({
    title,
    categoryId: "27",
    contentKind: "video",
  });
  assert.equal(rec.style, "split-vs");
  assert.equal(rec.recommendedBadge, "3-WAY COMPARE");
  assert.equal(rec.recommendedHook, "WEBSOCKETS VS SSE VS POLLING");
});

test("selects top 5 best ranked shots from video candidates and defines 5 font/size/style thumbnail variants", async () => {
  const candidates = [
    { timeSec: 1.0, score: 42 },
    { timeSec: 1.2, score: 91 },
    { timeSec: 1.4, score: 89 },
    { timeSec: 6.5, score: 78 },
    { timeSec: 12.0, score: 95 },
    { timeSec: 18.0, score: 84 },
    { timeSec: 24.0, score: 71 },
    { timeSec: 29.0, score: 66 },
  ];
  const top5 = selectTopBestShots(candidates, 5, 30);
  assert.equal(top5.length, 5);
  assert.equal(top5[0].rank, 1);
  assert.equal(top5[0].timeSec, 12.0);
  assert.equal(top5[1].timeSec, 1.2);

  assert.equal(THUMBNAIL_VARIANTS.length, 5);
  const fonts = new Set(THUMBNAIL_VARIANTS.map((v) => v.fontId));
  const styles = new Set(THUMBNAIL_VARIANTS.map((v) => v.textStyle));
  assert.equal(fonts.size, 5);
  assert.equal(styles.size, 5);
  assert.ok(THUMBNAIL_FONTS.montserrat && THUMBNAIL_FONTS.anton && THUMBNAIL_FONTS.bebas);
  assert.equal(typeof generateThumbnailVariations, "function");
});

test("computes proportional text spacing by font size and parses/builds uploaded video SRT & keyframe URLs", () => {
  const sm = computeTextSpacing(48, THUMBNAIL_FONTS.montserrat, "editorial-glow");
  const lg = computeTextSpacing(104, THUMBNAIL_FONTS.anton, "pill-pop");
  assert.ok(lg.wordGap > sm.wordGap);
  assert.ok(lg.lineHeight > sm.lineHeight);
  assert.ok(lg.sectionGap > sm.sectionGap);
  assert.ok(lg.pillPadX > 0);
  assert.ok(lg.letterSpacingPx > sm.letterSpacingPx);

  const srt = buildDraftSrtFromText("0:00 Intro\n0:35 WebSockets Architecture\n1:40 SSE vs Polling", 120);
  assert.match(srt, /00:00:00,000 --> 00:00:35,000/);
  assert.match(srt, /WebSockets Architecture/);
  const plain = srtToPlainText(srt);
  assert.equal(plain, "Intro WebSockets Architecture SSE vs Polling");

  const frames = getYouTubeKeyframeCandidates("abc123", 80);
  assert.equal(frames.length, 4);
  assert.match(frames[0].url, /i\.ytimg\.com\/vi\/abc123\/mq1\.jpg/);
  assert.equal(frames[0].isPoster, false);
  assert.match(frames[1].url, /i\.ytimg\.com\/vi\/abc123\/mq2\.jpg/);
  assert.match(frames[2].url, /i\.ytimg\.com\/vi\/abc123\/mq3\.jpg/);
  assert.equal(frames[3].isPoster, true);
});

test("auto-decides optimal metadata on-device from filename, transcript, and niche", () => {
  const fromFile = generateAutoMetadata({
    fileName: "api-gateway-vs-load-balancer.mp4",
  });
  assert.match(fromFile.title, /API Gateway vs Load Balancer/);
  assert.equal(fromFile.categoryId, "28");
  assert.equal(fromFile.source, "comparison");
  assert.ok(fromFile.tags.length >= 5);
  assert.ok(fromFile.caption.length > 20);
  assert.ok(fromFile.thumbnailHook.length > 0);
  assert.ok(fromFile.thumbnailBadge.length > 0);

  const fromTranscript = generateAutoMetadata({
    fileName: "recording.mp4",
    transcriptText:
      "Today we compare WebSockets vs SSE vs Polling for realtime apps. WebSockets keep a persistent connection while SSE streams events.",
  });
  assert.equal(fromTranscript.title, "WebSockets vs SSE vs Polling");
  assert.equal(fromTranscript.categoryId, "28");
  assert.equal(fromTranscript.source, "comparison");
  assert.ok(fromTranscript.topic.includes("WebSockets"));
  assert.ok(fromTranscript.keywords.length > 0);

  assert.equal(detectNicheCategory("system design api gateway kubernetes"), "28");
  assert.equal(detectNicheCategory("guitar chords and piano melody song"), "10");

  const fallback = generateAutoMetadata({});
  assert.match(fallback.title, /Creator Studio Video/);
  assert.equal(fallback.categoryId, "27");
  assert.ok(fallback.tags.length >= 5);
});

test("persists and publishes multiple selected playlists with legacy first-playlist compatibility", () => {
  const accounts = [normalizeAccountInput({ id: "acc-yt1", handle: "yt_main" })];
  const playlists = [
    { id: "PLaaaaaaaa", title: "System Design Series", url: "https://www.youtube.com/playlist?list=PLaaaaaaaa" },
    { id: "PLbbbbbbbb", title: "Backend Interviews", url: "https://www.youtube.com/playlist?list=PLbbbbbbbb" },
  ];
  const post = buildScheduledPostRecord(
    {
      title: "Multi Playlist Video",
      caption: "Hello",
      tags: ["backend"],
      playlistIds: ["PLaaaaaaaa", "PLbbbbbbbb"],
      playlists,
      scheduledAt: new Date(Date.now() + 3600_000).toISOString(),
      accountIds: ["acc-yt1"],
    },
    accounts,
  );
  assert.deepEqual(post.playlistIds, ["PLaaaaaaaa", "PLbbbbbbbb"]);
  assert.equal(post.playlistId, "PLaaaaaaaa");
  assert.equal(post.playlistUrl, playlists[0].url);
  assert.equal(post.playlists.length, 2);

  const meta = buildYouTubeMetadata(post, false);
  assert.match(meta.snippet.description, /PLaaaaaaaa/);
  assert.match(meta.snippet.description, /PLbbbbbbbb/);
  assert.match(meta.snippet.description, /Watch the full playlists:/);

  const normalized = normalizePostPlaylistSelection({
    playlists: [{ id: "PLbbbbbbbb", title: "Backend Interviews" }],
    playlistIds: ["PLaaaaaaaa"],
    playlistUrl: "https://www.youtube.com/playlist?list=PLaaaaaaaa",
  });
  assert.equal(normalized.length, 2);
  assert.ok(normalized.some((p) => p.id === "PLaaaaaaaa"));
  assert.ok(normalized.some((p) => p.id === "PLbbbbbbbb" && p.title === "Backend Interviews"));

  const multiCaption = buildHashtagCaption("Body", ["one"], { playlists });
  assert.match(multiCaption, /PLaaaaaaaa/);
  assert.match(multiCaption, /PLbbbbbbbb/);
});

test("builds YouTube playlist insert payloads and multi-playlist reach plans", () => {
  const payload = buildPlaylistInsertPayload({
    title: "  New Series  ",
    description: "desc",
    privacyStatus: "private",
  });
  assert.equal(payload.snippet.title, "New Series");
  assert.equal(payload.snippet.description, "desc");
  assert.equal(payload.status.privacyStatus, "private");
  assert.equal(buildPlaylistInsertPayload({ title: "X", privacyStatus: "bogus" }).status.privacyStatus, "public");
  assert.throws(() => buildPlaylistInsertPayload({ title: "   " }), /title is required/i);

  const playlists = [
    { id: "PLaaaaaaaa", title: "Series A", url: "https://www.youtube.com/playlist?list=PLaaaaaaaa" },
    { id: "PLbbbbbbbb", title: "Series B", url: "https://www.youtube.com/playlist?list=PLbbbbbbbb" },
  ];
  const plan = buildPreUploadActionPlan({
    title: "Video",
    categoryId: "28",
    playlists,
  });
  assert.ok(plan.autoActions.some((line) => /2 playlist links/.test(line)));
  assert.ok(!plan.recommendations.some((line) => /Attach a playlist/.test(line)));

  const reach = evaluateReachScore({
    title: "Valid Hook Title Here",
    caption: "Question?",
    categoryId: "28",
    thumbnailDataUrl: "data:image/jpeg;base64,abc",
    tags: ["a", "b", "c", "d", "e"],
    playlists,
  });
  const playlistCheck = reach.checks.find((c) => /Playlist attached/.test(c.label));
  assert.equal(playlistCheck.ok, true);
});
