import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  normalizeAccountInput,
  buildScheduledPostRecord,
  sanitizeAccountView,
  sanitizeAccountsForExport,
  postsToCsv,
} from "../public/db.js";
import {
  buildOAuthPopupUrl,
  evaluatePermissions,
  isTokenExpired,
} from "../public/oauth.js";
import { buildYouTubeMetadata, buildHashtagCaption } from "../public/publishers.js";
import { isValidAdSenseClient, isValidAdSlot } from "../public/ads.js";
import {
  aggregateAudienceMetrics,
  buildSevenDayCadence,
  buildTopContentSeries,
  filterPostsByAccount,
  formatCompactNumber,
  paginateList,
} from "../public/metrics.js";
import {
  renderCadenceBarChart,
  renderDonutStatusChart,
  renderHorizontalBarList,
} from "../public/charts.js";
import {
  evaluateReachScore,
  generateOptimalMetadata,
  optimizeTitleHook,
  splitTitleForThumbnail,
} from "../public/reach.js";

const publicDir = path.resolve(import.meta.dirname, "../public");

test("supports unlimited YouTube channel normalization", () => {
  const channels = [];
  for (let i = 0; i < 30; i++) {
    channels.push(
      normalizeAccountInput({
        platform: "youtube",
        handle: `creator_${i}`,
      })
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
    accounts
  );

  assert.equal(post.targets.length, 3);
  assert.deepEqual(
    post.targets.map((t) => t.accountHandle),
    ["yt_main", "yt_shorts", "yt_clips"]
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
    true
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
  assert.match(
    defaultYtUrl,
    /463401205634-2o8qbkbept8njdhqs4h7ijdttco5bio4\.apps\.googleusercontent\.com/
  );

  const reconnectUrl = buildOAuthPopupUrl(
    "youtube",
    {},
    "https://deepak11cs.github.io/creator-studio",
    { reconnect: true }
  );
  assert.match(reconnectUrl, /prompt=select_account(&|$)/);

  assert.throws(() => buildOAuthPopupUrl("instagram", {}, "https://studio.example.com"));

  assert.equal(
    isTokenExpired({ authMode: "oauth", tokenExpiresAt: new Date(Date.now() - 1000).toISOString() }),
    true
  );
  assert.equal(
    isTokenExpired({ authMode: "oauth", tokenExpiresAt: new Date(Date.now() + 300_000).toISOString() }),
    false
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

  const assetlinks = JSON.parse(
    fs.readFileSync(path.join(publicDir, ".well-known", "assetlinks.json"), "utf8")
  );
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
    accounts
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
  const ytPartial = evaluatePermissions("youtube", [
    "https://www.googleapis.com/auth/youtube.readonly",
  ]);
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
        { accountId: "yt1", platform: "youtube", accountHandle: "yt_one", status: "published", scheduledAt: todayIso, publishedAt: todayIso, metrics: { views: 500, likes: 50, comments: 5 } },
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

  const page2 = paginateList(Array.from({ length: 25 }, (_, i) => i + 1), 2, 10);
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
  assert.equal(ver.version, "0.16.0");

  const oauthSrc = fs.readFileSync(path.join(publicDir, "oauth.js"), "utf8");
  assert.doesNotMatch(oauthSrc, /1516350110436498|4321477984804980|facebook\.com/);
});

test("optimizes reach metadata, defaults category to Education (27), and attaches playlists", () => {
  assert.equal(
    optimizeTitleHook("EP -17 | API Gateway Architecture #systemdesign"),
    "API Gateway Architecture | EP 17"
  );

  const thumbParts = splitTitleForThumbnail("API Gateway Architecture | EP 17", "", "video");
  assert.equal(thumbParts.badge, "EP 17");
  assert.equal(thumbParts.headline, "API Gateway Architecture");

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
    false
  );
  assert.equal(ytMeta.snippet.categoryId, "27");

  const score = evaluateReachScore({
    ...opt,
    thumbnailDataUrl: "data:image/jpeg;base64,test",
    playlistUrl: "https://www.youtube.com/playlist?list=PLWwzr4wyZrVs",
  });
  assert.equal(score.score, 6);
});
