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
  MissingClientIdError,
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

const publicDir = path.resolve(import.meta.dirname, "../public");

test("supports unlimited YouTube and Instagram account normalization", () => {
  const accounts = [];
  for (let i = 0; i < 30; i++) {
    accounts.push(
      normalizeAccountInput({
        platform: i % 2 === 0 ? "youtube" : "instagram",
        handle: `creator_${i}`,
      })
    );
  }
  assert.equal(accounts.length, 30);
  assert.equal(accounts[1].handle, "@creator_1");
  assert.equal(accounts[0].handle, "creator_0");
  assert.equal(accounts[0].authMode, "sandbox");
});

test("builds multi-account scheduled post targeting all selected accounts", () => {
  const accounts = [
    normalizeAccountInput({ id: "acc-yt", platform: "youtube", handle: "yt_main" }),
    normalizeAccountInput({ id: "acc-ig1", platform: "instagram", handle: "ig_brand" }),
    normalizeAccountInput({ id: "acc-ig2", platform: "instagram", handle: "ig_clips" }),
  ];

  const post = buildScheduledPostRecord(
    {
      title: "Multi-Account Launch",
      caption: "Live now",
      tags: ["launch", "#creators"],
      contentKind: "reel",
      scheduledAt: "2030-05-01T10:00:00.000Z",
      accountIds: ["acc-yt", "acc-ig1", "acc-ig2"],
    },
    accounts
  );

  assert.equal(post.targets.length, 3);
  assert.deepEqual(
    post.targets.map((t) => t.accountHandle),
    ["yt_main", "@ig_brand", "@ig_clips"]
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

test("builds Google and Meta multi-account OAuth URLs without client_secret", () => {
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

  const igUrl = buildOAuthPopupUrl("instagram", { instagramAppId: "meta-app-999" }, "https://studio.example.com");
  assert.match(igUrl, /facebook\.com\/v21\.0\/dialog\/oauth/);
  assert.doesNotMatch(igUrl, /auth_type=reauthenticate/);

  assert.equal(
    isTokenExpired({ authMode: "oauth", tokenExpiresAt: new Date(Date.now() - 1000).toISOString() }),
    true
  );
});

test("validates PWA manifest, service worker, icons, and Play Store assetlinks.json", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(publicDir, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.display, "standalone");
  assert.ok(manifest.icons.some((i) => i.sizes === "192x192"));
  assert.ok(manifest.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable"));

  for (const icon of ["icon-192.png", "icon-512.png", "icon-maskable-512.png"]) {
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

test("never exposes OAuth tokens in UI account views or exported backups", () => {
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

test("exports multi-target schedule CSV and validates Google AdSense IDs", () => {
  const accounts = [
    normalizeAccountInput({ id: "a1", platform: "youtube", handle: "yt_one" }),
    normalizeAccountInput({ id: "a2", platform: "instagram", handle: "ig_two" }),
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

test("evaluates YouTube and Instagram required permissions and flags missing scopes", () => {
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

  const igPartial = evaluatePermissions("instagram", ["instagram_basic", "pages_show_list"]);
  assert.equal(igPartial.ok, false);
  assert.equal(igPartial.canPublish, false);
  assert.ok(igPartial.missing.some((m) => m.scope === "instagram_content_publish"));

  const mem = new Map();
  globalThis.sessionStorage = {
    setItem: (k, v) => mem.set(k, v),
    getItem: (k) => mem.get(k) ?? null,
    removeItem: (k) => mem.delete(k),
  };
  const rereqUrl = buildOAuthPopupUrl(
    "instagram",
    { instagramAppId: "meta-123" },
    "https://studio.example.com",
    { rerequest: true }
  );
  assert.match(rereqUrl, /auth_type=rerequest/);

  const defaultYtUrl = buildOAuthPopupUrl("youtube", {}, "https://deepak11cs.github.io/creator-studio");
  assert.match(
    defaultYtUrl,
    /463401205634-2o8qbkbept8njdhqs4h7ijdttco5bio4\.apps\.googleusercontent\.com/
  );

  const defaultIgUrl = buildOAuthPopupUrl("instagram", {}, "https://deepak11cs.github.io/creator-studio");
  assert.match(defaultIgUrl, /client_id=1516350110436498/);
  assert.match(defaultIgUrl, /config_id=4321477984804980/);
  assert.match(defaultIgUrl, /override_default_response_type=true/);
  assert.match(defaultIgUrl, /response_type=token/);
  assert.doesNotMatch(defaultIgUrl, /&scope=/);

  const emptyCfg = buildOAuthPopupUrl(
    "instagram",
    { instagramAppId: "meta-custom", instagramConfigId: "" },
    "https://studio.example.com"
  );
  assert.match(emptyCfg, /scope=/);
});

test("aggregates free YouTube & Instagram audience and post engagement metrics", () => {
  const accounts = [
    normalizeAccountInput({
      id: "yt1",
      platform: "youtube",
      handle: "yt_main",
      followerCount: 12500,
      totalViews: 450000,
      mediaCount: 42,
    }),
    normalizeAccountInput({
      id: "ig1",
      platform: "instagram",
      handle: "ig_main",
      followerCount: 8400,
      mediaCount: 110,
    }),
  ];
  const posts = [
    {
      id: "p1",
      targets: [
        { status: "published", metrics: { views: 1200, likes: 90, comments: 14 } },
        { status: "scheduled" },
      ],
    },
  ];
  const agg = aggregateAudienceMetrics(accounts, posts);
  assert.equal(agg.totalAudience, 20900);
  assert.equal(agg.youtubeViews, 450000);
  assert.equal(agg.trackedLikes, 90);
  assert.equal(agg.trackedComments, 14);
  assert.equal(formatCompactNumber(12500), "12.5K");
  assert.equal(formatCompactNumber(2000000), "2M");
});

test("includes SEO files, canonical tags, and version.json for installed app updates", () => {
  const html = fs.readFileSync(path.join(publicDir, "index.html"), "utf8");
  assert.match(html, /rel="canonical"/);
  assert.match(html, /application\/ld\+json/);
  assert.match(html, /property="og:title"/);

  const robots = fs.readFileSync(path.join(publicDir, "robots.txt"), "utf8");
  assert.match(robots, /Sitemap:/);
  assert.ok(fs.existsSync(path.join(publicDir, "sitemap.xml")));

  const ver = JSON.parse(fs.readFileSync(path.join(publicDir, "version.json"), "utf8"));
  assert.equal(ver.version, "0.14.0");
  const manifest = JSON.parse(fs.readFileSync(path.join(publicDir, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.prefer_related_applications, false);
  assert.ok(fs.existsSync(path.join(publicDir, "privacy.html")));
  assert.ok(fs.existsSync(path.join(publicDir, "terms.html")));
  assert.ok(fs.existsSync(path.join(publicDir, "icons", "logo-120.png")));
  assert.ok(fs.existsSync(path.join(publicDir, "llms.txt")));
  assert.ok(fs.existsSync(path.join(publicDir, "llms-full.txt")));
  assert.match(robots, /OAI-SearchBot/);
  assert.match(robots, /PerplexityBot/);
});

test("filters metrics by selected account and renders SVG analytics charts", () => {
  const accounts = [
    normalizeAccountInput({
      id: "yt1",
      platform: "youtube",
      handle: "yt_one",
      followerCount: 1000,
      recentItems: [{ id: "v1", title: "Video One", views: 500, likes: 50, comments: 5 }],
    }),
    normalizeAccountInput({
      id: "ig1",
      platform: "instagram",
      handle: "ig_one",
      followerCount: 2000,
      recentItems: [{ id: "m1", title: "Reel One", views: 0, likes: 120, comments: 10 }],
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
        { accountId: "ig1", platform: "instagram", accountHandle: "ig_one", status: "scheduled", scheduledAt: todayIso },
      ],
    },
  ];

  assert.equal(filterPostsByAccount(posts, "yt1")[0].targets.length, 1);
  const ytOnly = aggregateAudienceMetrics(accounts, posts, "yt1");
  assert.equal(ytOnly.totalAudience, 1000);
  assert.equal(ytOnly.engagementRate, 11);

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
