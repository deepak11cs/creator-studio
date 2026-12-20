import { store } from "./db.js";
import { isTokenExpired } from "./oauth.js";

export function paginateList(items = [], page = 1, pageSize = 10) {
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    page: safePage,
    totalPages,
    totalItems,
  };
}

export function formatCompactNumber(num) {
  const n = Number(num || 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
}

export function filterPostsByAccount(posts = [], accountId = "all") {
  if (!accountId || accountId === "all") return posts;
  return posts
    .map((p) => ({
      ...p,
      targets: (p.targets || []).filter((t) => t.accountId === accountId),
    }))
    .filter((p) => p.targets.length > 0);
}

export function aggregateAudienceMetrics(accounts = [], posts = [], accountId = "all") {
  const scopedAccounts = !accountId || accountId === "all" ? accounts : accounts.filter((a) => a.id === accountId);
  const scopedPosts = filterPostsByAccount(posts, accountId);

  let youtubeSubscribers = 0;
  let youtubeViews = 0;
  let youtubeVideos = 0;
  let recentViews = 0;
  let recentLikes = 0;
  let recentComments = 0;
  let recentItemCount = 0;

  for (const a of scopedAccounts) {
    if (a.platform !== "youtube") continue;
    youtubeSubscribers += Number(a.followerCount || 0);
    youtubeViews += Number(a.totalViews || 0);
    youtubeVideos += Number(a.mediaCount || 0);
    for (const item of a.recentItems || []) {
      recentViews += Number(item.views || 0);
      recentLikes += Number(item.likes || 0);
      recentComments += Number(item.comments || 0);
      recentItemCount++;
    }
  }

  let trackedLikes = 0;
  let trackedComments = 0;
  let trackedPostViews = 0;
  let publishedCount = 0;
  let scheduledCount = 0;
  let failedCount = 0;

  for (const p of scopedPosts) {
    for (const t of p.targets || []) {
      if (t.status === "published") {
        publishedCount++;
        trackedLikes += Number(t.metrics?.likes || 0);
        trackedComments += Number(t.metrics?.comments || 0);
        trackedPostViews += Number(t.metrics?.views || 0);
      } else if (t.status === "scheduled" || t.status === "publishing") {
        scheduledCount++;
      } else if (t.status === "failed") {
        failedCount++;
      }
    }
  }

  const totalAudience = youtubeSubscribers;
  const combinedLikes = recentLikes || trackedLikes;
  const combinedComments = recentComments || trackedComments;
  const combinedViews = recentViews || trackedPostViews;
  const denominator = combinedViews > 0 ? combinedViews : totalAudience;
  const engagementRate =
    denominator > 0 ? Number((((combinedLikes + combinedComments) / denominator) * 100).toFixed(2)) : 0;
  const avgViewsPerItem = recentItemCount > 0 ? Math.round(recentViews / recentItemCount) : 0;

  return {
    totalAudience,
    youtubeSubscribers,
    youtubeViews,
    youtubeVideos,
    publishedCount,
    scheduledCount,
    failedCount,
    trackedLikes: combinedLikes,
    trackedComments: combinedComments,
    trackedPostViews: combinedViews,
    engagementRate,
    avgViewsPerItem,
    recentItemCount,
  };
}

function toLocalDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function buildSevenDayCadence(posts = [], accountId = "all", nowDate = new Date()) {
  const scoped = filterPostsByAccount(posts, accountId);
  const start = new Date(nowDate);
  start.setHours(0, 0, 0, 0);

  const buckets = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const key = toLocalDateKey(d);
    const label = d.toLocaleDateString(undefined, { weekday: "short" });
    buckets.push({ key, label, scheduled: 0, published: 0, total: 0 });
  }
  const byKey = new Map(buckets.map((b) => [b.key, b]));

  for (const p of scoped) {
    for (const t of p.targets || []) {
      const iso = t.status === "published" && t.publishedAt ? t.publishedAt : t.scheduledAt;
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) continue;
      const bucket = byKey.get(toLocalDateKey(dt));
      if (!bucket) continue;
      if (t.status === "published") bucket.published++;
      else bucket.scheduled++;
      bucket.total++;
    }
  }
  return buckets;
}

export function buildTopContentSeries(accounts = [], posts = [], accountId = "all") {
  const scopedAccounts = !accountId || accountId === "all" ? accounts : accounts.filter((a) => a.id === accountId);
  const items = [];

  for (const acc of scopedAccounts) {
    for (const item of acc.recentItems || []) {
      items.push({
        label: item.title || "Untitled",
        platform: acc.platform,
        handle: acc.handle,
        views: Number(item.views || 0),
        likes: Number(item.likes || 0),
        comments: Number(item.comments || 0),
        engagement: Number(item.likes || 0) + Number(item.comments || 0),
        url: item.url || "",
      });
    }
  }

  for (const p of filterPostsByAccount(posts, accountId)) {
    for (const t of p.targets || []) {
      if (t.status === "published" && t.metrics) {
        items.push({
          label: p.title,
          platform: t.platform,
          handle: t.accountHandle,
          views: Number(t.metrics.views || 0),
          likes: Number(t.metrics.likes || 0),
          comments: Number(t.metrics.comments || 0),
          engagement: Number(t.metrics.likes || 0) + Number(t.metrics.comments || 0),
          url: t.remoteUrl || "",
        });
      }
    }
  }

  items.sort((a, b) => b.views + b.engagement * 10 - (a.views + a.engagement * 10));
  return items.slice(0, 6);
}

export function mergeVideoItems(existing = [], incoming = []) {
  const byId = new Map();
  for (const item of existing || []) {
    if (item?.id) byId.set(item.id, item);
  }
  for (const item of incoming || []) {
    if (item?.id) {
      const prev = byId.get(item.id) || {};
      byId.set(item.id, { ...prev, ...item });
    }
  }
  return [...byId.values()].sort(
    (a, b) => new Date(b.publishedAt || 0).getTime() - new Date(a.publishedAt || 0).getTime(),
  );
}

export async function fetchYouTubeVideosPage({ accessToken, uploadsPlaylistId, pageToken = "", pageSize = 10 }) {
  if (!uploadsPlaylistId) {
    return { items: [], nextPageToken: "", totalResults: 0, expired: false };
  }
  const params = new URLSearchParams({
    part: "snippet",
    maxResults: String(Math.min(50, Math.max(1, Number(pageSize) || 10))),
    playlistId: uploadsPlaylistId,
  });
  if (pageToken) params.set("pageToken", pageToken);

  const plRes = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (plRes.status === 401) {
    return {
      items: [],
      nextPageToken: pageToken,
      totalResults: 0,
      expired: true,
    };
  }
  if (!plRes.ok) {
    const errBody = await plRes.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || `YouTube playlistItems HTTP ${plRes.status}`);
  }
  const plData = await plRes.json();
  const nextPageToken = plData.nextPageToken || "";
  const totalResults = Number(plData.pageInfo?.totalResults || 0);
  const videoIds = (plData.items || []).map((i) => i.snippet?.resourceId?.videoId).filter(Boolean);
  if (!videoIds.length) {
    return { items: [], nextPageToken: "", totalResults, expired: false };
  }

  const vidRes = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${encodeURIComponent(videoIds.join(","))}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (vidRes.status === 401) {
    return { items: [], nextPageToken: pageToken, totalResults, expired: true };
  }
  if (!vidRes.ok) {
    const errBody = await vidRes.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || `YouTube videos HTTP ${vidRes.status}`);
  }
  const vidData = await vidRes.json();
  const items = (vidData.items || []).map((v) => ({
    id: v.id,
    title: v.snippet?.title || "YouTube Video",
    publishedAt: v.snippet?.publishedAt || "",
    views: Number(v.statistics?.viewCount || 0),
    likes: Number(v.statistics?.likeCount || 0),
    comments: Number(v.statistics?.commentCount || 0),
    url: `https://youtube.com/watch?v=${v.id}`,
  }));
  return { items, nextPageToken, totalResults, expired: false };
}

async function markAccountTokenExpired(acc) {
  try {
    await store.upsertAccount({
      ...acc,
      tokenExpiresAt: new Date(0).toISOString(),
    });
  } catch {}
}

export async function refreshAllAccountMetrics(accountId = "all", pageSize = 10) {
  const allAccounts = await store.listAccounts("youtube");
  const accounts = accountId && accountId !== "all" ? allAccounts.filter((a) => a.id === accountId) : allAccounts;
  const updated = [];
  const errors = [];
  const expiredAccounts = [];

  for (const view of accounts) {
    if (!view.active) continue;
    const acc = await store.getAccountWithSecret(view.id);
    if (!acc) continue;

    if (isTokenExpired(acc) || !acc.accessToken) {
      expiredAccounts.push({ id: acc.id, handle: acc.handle });
      errors.push(`${acc.handle}: token expired`);
      continue;
    }

    try {
      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&id=${encodeURIComponent(acc.externalId)}`,
        { headers: { Authorization: `Bearer ${acc.accessToken}` } },
      );
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        await markAccountTokenExpired(acc);
        expiredAccounts.push({ id: acc.id, handle: acc.handle });
        errors.push(`${acc.handle}: token expired`);
        continue;
      }
      if (!res.ok) {
        errors.push(`${acc.handle}: ${data?.error?.message || `HTTP ${res.status}`}`);
        continue;
      }
      const item = data.items?.[0];
      if (!item) {
        errors.push(`${acc.handle}: channel not found`);
        continue;
      }
      const uploadsId = item.contentDetails?.relatedPlaylists?.uploads || "";
      const page = await fetchYouTubeVideosPage({
        accessToken: acc.accessToken,
        uploadsPlaylistId: uploadsId,
        pageSize,
      });
      if (page.expired) {
        await markAccountTokenExpired(acc);
        expiredAccounts.push({ id: acc.id, handle: acc.handle });
        errors.push(`${acc.handle}: token expired`);
        continue;
      }
      const samePlaylist = Boolean(uploadsId && acc.uploadsPlaylistId === uploadsId);
      const mergedItems = samePlaylist ? mergeVideoItems(acc.recentItems || [], page.items) : page.items;
      const keepCursor = samePlaylist && (acc.recentItems?.length || 0) > pageSize;
      const nextToken = keepCursor ? acc.uploadsNextPageToken || "" : page.nextPageToken;
      const videoCount = Number(item.statistics?.videoCount || page.totalResults || mergedItems.length);

      const saved = await store.upsertAccount({
        ...acc,
        displayName: item.snippet?.title || acc.displayName,
        followerCount: Number(item.statistics?.subscriberCount || 0),
        totalViews: Number(item.statistics?.viewCount || 0),
        mediaCount: videoCount,
        recentItems: mergedItems,
        uploadsPlaylistId: uploadsId,
        uploadsNextPageToken: nextToken,
        uploadsTotalCount: page.totalResults || videoCount,
        lastSyncedAt: new Date().toISOString(),
      });
      updated.push(saved);
    } catch (err) {
      errors.push(`${acc.handle}: ${err.message}`);
    }
  }

  return { updated, errors, expiredAccounts };
}

export async function loadNextYouTubeVideosPage(accountId = "all", pageSize = 10) {
  const allAccounts = await store.listAccounts("youtube");
  const scoped = accountId && accountId !== "all" ? allAccounts.filter((a) => a.id === accountId) : allAccounts;
  let loadedCount = 0;
  let hasMore = false;
  const expiredAccounts = [];
  const errors = [];

  for (const view of scoped) {
    if (!view.active) continue;
    const acc = await store.getAccountWithSecret(view.id);
    if (!acc) continue;
    const needsFirstLookup = !acc.uploadsPlaylistId;
    if (!needsFirstLookup && !acc.uploadsNextPageToken) continue;

    if (isTokenExpired(acc) || !acc.accessToken) {
      expiredAccounts.push({ id: acc.id, handle: acc.handle });
      errors.push(`${acc.handle}: token expired`);
      continue;
    }

    try {
      let uploadsId = acc.uploadsPlaylistId || "";
      let pageToken = acc.uploadsNextPageToken || "";
      if (!uploadsId) {
        const chRes = await fetch(
          `https://www.googleapis.com/youtube/v3/channels?part=contentDetails,statistics&id=${encodeURIComponent(acc.externalId)}`,
          { headers: { Authorization: `Bearer ${acc.accessToken}` } },
        );
        if (chRes.status === 401) {
          await markAccountTokenExpired(acc);
          expiredAccounts.push({ id: acc.id, handle: acc.handle });
          errors.push(`${acc.handle}: token expired`);
          continue;
        }
        const chData = await chRes.json().catch(() => ({}));
        const chItem = chData.items?.[0];
        uploadsId = chItem?.contentDetails?.relatedPlaylists?.uploads || "";
      }

      let page = await fetchYouTubeVideosPage({
        accessToken: acc.accessToken,
        uploadsPlaylistId: uploadsId,
        pageToken,
        pageSize,
      });
      if (page.expired) {
        await markAccountTokenExpired(acc);
        expiredAccounts.push({ id: acc.id, handle: acc.handle });
        errors.push(`${acc.handle}: token expired`);
        continue;
      }

      const beforeLen = (acc.recentItems || []).length;
      let mergedItems = mergeVideoItems(acc.recentItems || [], page.items);
      // If migrating from an older sync without page cursor, advance to the next unseen page
      if (needsFirstLookup && mergedItems.length - beforeLen < pageSize && page.nextPageToken) {
        const page2 = await fetchYouTubeVideosPage({
          accessToken: acc.accessToken,
          uploadsPlaylistId: uploadsId,
          pageToken: page.nextPageToken,
          pageSize,
        });
        if (!page2.expired) {
          mergedItems = mergeVideoItems(mergedItems, page2.items);
          page = {
            ...page2,
            totalResults: page2.totalResults || page.totalResults,
          };
        }
      }
      loadedCount += Math.max(0, mergedItems.length - beforeLen);
      if (page.nextPageToken) hasMore = true;

      await store.upsertAccount({
        ...acc,
        recentItems: mergedItems,
        uploadsPlaylistId: uploadsId,
        uploadsNextPageToken: page.nextPageToken,
        uploadsTotalCount: page.totalResults || acc.uploadsTotalCount || acc.mediaCount || mergedItems.length,
        lastSyncedAt: new Date().toISOString(),
      });
    } catch (err) {
      errors.push(`${acc.handle}: ${err.message}`);
    }
  }

  return { loadedCount, hasMore, expiredAccounts, errors };
}

export async function refreshPublishedPostMetrics(accountId = "all") {
  const posts = await store.listPosts();
  let refreshedTargets = 0;

  for (const post of posts) {
    for (const target of post.targets || []) {
      if (target.status !== "published" || !target.remotePostId || target.platform !== "youtube") {
        continue;
      }
      if (accountId && accountId !== "all" && target.accountId !== accountId) {
        continue;
      }
      const acc = await store.getAccountWithSecret(target.accountId);
      if (!acc) continue;

      if (isTokenExpired(acc) || !acc.accessToken) continue;

      try {
        const res = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(target.remotePostId)}`,
          { headers: { Authorization: `Bearer ${acc.accessToken}` } },
        );
        if (res.status === 401) {
          await markAccountTokenExpired(acc);
          continue;
        }
        const data = await res.json();
        const st = data.items?.[0]?.statistics;
        if (res.ok && st) {
          await store.updateTargetState(post.id, target.id, {
            metrics: {
              views: Number(st.viewCount || 0),
              likes: Number(st.likeCount || 0),
              comments: Number(st.commentCount || 0),
              updatedAt: new Date().toISOString(),
            },
          });
          refreshedTargets++;
        }
      } catch {}
    }
  }

  return refreshedTargets;
}

export async function fetchAllChannelPlaylists(accountId = "all") {
  const allAccounts = await store.listAccounts("youtube");
  const accounts = accountId && accountId !== "all" ? allAccounts.filter((a) => a.id === accountId) : allAccounts;
  const seen = new Set();
  const playlists = [];

  for (const view of accounts) {
    if (!view.active) continue;
    const acc = await store.getAccountWithSecret(view.id);
    if (!acc || isTokenExpired(acc) || !acc.accessToken) continue;

    try {
      const res = await fetch(
        "https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&mine=true&maxResults=25",
        { headers: { Authorization: `Bearer ${acc.accessToken}` } },
      );
      if (res.status === 401) {
        await markAccountTokenExpired(acc);
        continue;
      }
      if (!res.ok) continue;
      const data = await res.json();
      for (const item of data.items || []) {
        if (!item.id || seen.has(item.id)) continue;
        seen.add(item.id);
        playlists.push({
          id: item.id,
          title: item.snippet?.title || "Untitled Playlist",
          url: `https://www.youtube.com/playlist?list=${item.id}`,
          itemCount: Number(item.contentDetails?.itemCount || 0),
          accountId: acc.id,
          accountHandle: acc.handle,
        });
      }
    } catch {}
  }

  return playlists;
}

export function buildPlaylistInsertPayload({ title = "", description = "", privacyStatus = "public" } = {}) {
  const cleanTitle = String(title || "")
    .trim()
    .slice(0, 150);
  if (!cleanTitle) throw new Error("Playlist title is required");
  const status = ["public", "unlisted", "private"].includes(privacyStatus) ? privacyStatus : "public";
  return {
    snippet: {
      title: cleanTitle,
      description: String(description || "")
        .trim()
        .slice(0, 5000),
    },
    status: { privacyStatus: status },
  };
}

export async function createYouTubePlaylist(
  accountId,
  { title = "", description = "", privacyStatus = "public" } = {},
) {
  const payload = buildPlaylistInsertPayload({
    title,
    description,
    privacyStatus,
  });
  const acc = await store.getAccountWithSecret(accountId);
  if (!acc) throw new Error("Connect a YouTube channel first to create a playlist");
  if (isTokenExpired(acc) || !acc.accessToken) {
    await markAccountTokenExpired(acc);
    throw new Error("Google OAuth token expired — reconnect this channel first");
  }
  const res = await fetch("https://www.googleapis.com/youtube/v3/playlists?part=snippet,status", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${acc.accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
    },
    body: JSON.stringify(payload),
  });
  if (res.status === 401) {
    await markAccountTokenExpired(acc);
    throw new Error("Google OAuth token expired — reconnect this channel first");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    throw new Error(data?.error?.message || `YouTube playlist create failed (HTTP ${res.status})`);
  }
  return {
    id: data.id,
    title: data.snippet?.title || payload.snippet.title,
    url: `https://www.youtube.com/playlist?list=${data.id}`,
    itemCount: 0,
    accountId: acc.id,
    accountHandle: acc.handle,
  };
}

export async function fetchYouTubeVideoDetails(accountId, videoId) {
  const acc = await store.getAccountWithSecret(accountId);
  if (!acc) throw new Error("Connected channel not found");
  if (isTokenExpired(acc) || !acc.accessToken) {
    throw new Error("Google OAuth token expired — reconnect this channel first");
  }
  const res = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status,statistics&id=${encodeURIComponent(videoId)}`,
    { headers: { Authorization: `Bearer ${acc.accessToken}` } },
  );
  if (res.status === 401) {
    await markAccountTokenExpired(acc);
    throw new Error("Google OAuth token expired — reconnect this channel first");
  }
  const data = await res.json();
  const item = data.items?.[0];
  if (!res.ok || !item) {
    throw new Error(data?.error?.message || "Failed to load YouTube video details");
  }
  const thumbs = item.snippet?.thumbnails || {};
  return {
    id: item.id,
    accountId: acc.id,
    accountHandle: acc.handle,
    title: item.snippet?.title || "",
    description: item.snippet?.description || "",
    tags: item.snippet?.tags || [],
    categoryId: String(item.snippet?.categoryId || "27"),
    durationIso: item.contentDetails?.duration || "PT0S",
    captionEnabled: item.contentDetails?.caption === "true",
    hasCustomThumbnail: Boolean(item.contentDetails?.hasCustomThumbnail),
    privacyStatus: item.status?.privacyStatus || "public",
    thumbnailUrl: thumbs.maxres?.url || thumbs.high?.url || thumbs.medium?.url || "",
    views: Number(item.statistics?.viewCount || 0),
    likes: Number(item.statistics?.likeCount || 0),
    comments: Number(item.statistics?.commentCount || 0),
  };
}

export async function fetchPlaylistsWithMembership(accountId) {
  const acc = await store.getAccountWithSecret(accountId);
  if (!acc || isTokenExpired(acc) || !acc.accessToken) return { playlists: [], videoPlaylistsMap: {} };

  const res = await fetch(
    "https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&mine=true&maxResults=25",
    { headers: { Authorization: `Bearer ${acc.accessToken}` } },
  );
  if (res.status === 401) {
    await markAccountTokenExpired(acc);
    return { playlists: [], videoPlaylistsMap: {} };
  }
  if (!res.ok) return { playlists: [], videoPlaylistsMap: {} };
  const data = await res.json();

  const playlists = (data.items || []).map((item) => ({
    id: item.id,
    title: item.snippet?.title || "Untitled Playlist",
    url: `https://www.youtube.com/playlist?list=${item.id}`,
    itemCount: Number(item.contentDetails?.itemCount || 0),
    accountId: acc.id,
  }));

  const videoPlaylistsMap = {};
  await Promise.all(
    playlists.map(async (pl) => {
      try {
        const piRes = await fetch(
          `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId=${encodeURIComponent(pl.id)}`,
          { headers: { Authorization: `Bearer ${acc.accessToken}` } },
        );
        if (!piRes.ok) return;
        const piData = await piRes.json();
        for (const it of piData.items || []) {
          const vid = it.contentDetails?.videoId;
          if (!vid) continue;
          if (!videoPlaylistsMap[vid]) videoPlaylistsMap[vid] = [];
          videoPlaylistsMap[vid].push(pl);
        }
      } catch {}
    }),
  );

  return { playlists, videoPlaylistsMap };
}

export function getYouTubeKeyframeCandidates(videoId, durationSec = 60) {
  if (!videoId) return [];
  const dur = Math.max(4, Number(durationSec) || 60);
  return [
    {
      label: "Shot 1 (25%)",
      timeSec: Number((dur * 0.25).toFixed(1)),
      url: `https://i.ytimg.com/vi/${videoId}/mq1.jpg`,
      fallbackUrls: [`https://i.ytimg.com/vi/${videoId}/hq1.jpg`, `https://i.ytimg.com/vi/${videoId}/1.jpg`],
      isPoster: false,
    },
    {
      label: "Shot 2 (50%)",
      timeSec: Number((dur * 0.5).toFixed(1)),
      url: `https://i.ytimg.com/vi/${videoId}/mq2.jpg`,
      fallbackUrls: [`https://i.ytimg.com/vi/${videoId}/hq2.jpg`, `https://i.ytimg.com/vi/${videoId}/2.jpg`],
      isPoster: false,
    },
    {
      label: "Shot 3 (75%)",
      timeSec: Number((dur * 0.75).toFixed(1)),
      url: `https://i.ytimg.com/vi/${videoId}/mq3.jpg`,
      fallbackUrls: [`https://i.ytimg.com/vi/${videoId}/hq3.jpg`, `https://i.ytimg.com/vi/${videoId}/3.jpg`],
      isPoster: false,
    },
    {
      label: "Current Thumb",
      timeSec: 0,
      url: `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`,
      fallbackUrls: [`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`],
      isPoster: true,
    },
  ];
}

export async function fetchYouTubeVideoCaptionSrt(accountId, videoId) {
  const acc = await store.getAccountWithSecret(accountId);
  if (!acc || isTokenExpired(acc) || !acc.accessToken || !videoId) {
    return { srt: "", source: "none", reason: "Token missing or expired" };
  }
  try {
    const listRes = await fetch(
      `https://www.googleapis.com/youtube/v3/captions?part=snippet&videoId=${encodeURIComponent(videoId)}`,
      { headers: { Authorization: `Bearer ${acc.accessToken}` } },
    );
    if (listRes.status === 401) {
      await markAccountTokenExpired(acc);
      return { srt: "", source: "none", reason: "Session expired" };
    }
    if (!listRes.ok) {
      return {
        srt: "",
        source: "none",
        reason: `Captions list HTTP ${listRes.status}`,
      };
    }
    const listData = await listRes.json();
    const items = listData.items || [];
    if (!items.length) {
      return {
        srt: "",
        source: "none",
        reason: "No YouTube caption tracks yet",
      };
    }
    const chosen =
      items.find((t) => String(t.snippet?.language || "").startsWith("en") && t.snippet?.trackKind !== "ASR") ||
      items.find((t) => String(t.snippet?.language || "").startsWith("en")) ||
      items[0];
    const dlRes = await fetch(
      `https://www.googleapis.com/youtube/v3/captions/${encodeURIComponent(chosen.id)}?tfmt=srt`,
      { headers: { Authorization: `Bearer ${acc.accessToken}` } },
    );
    if (!dlRes.ok) {
      return {
        srt: "",
        source: "none",
        reason: `Captions download HTTP ${dlRes.status}`,
      };
    }
    const srt = await dlRes.text();
    return {
      srt: String(srt || "").trim(),
      source: "youtube-captions",
      language: chosen.snippet?.language || "en",
      trackKind: chosen.snippet?.trackKind || "",
    };
  } catch (err) {
    return { srt: "", source: "none", reason: err.message };
  }
}
