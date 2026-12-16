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
  const scopedAccounts =
    !accountId || accountId === "all" ? accounts : accounts.filter((a) => a.id === accountId);
  const scopedPosts = filterPostsByAccount(posts, accountId);

  let youtubeSubscribers = 0;
  let youtubeViews = 0;
  let youtubeVideos = 0;
  let instagramFollowers = 0;
  let instagramPosts = 0;
  let recentViews = 0;
  let recentLikes = 0;
  let recentComments = 0;
  let recentItemCount = 0;

  for (const a of scopedAccounts) {
    if (a.platform === "youtube") {
      youtubeSubscribers += Number(a.followerCount || 0);
      youtubeViews += Number(a.totalViews || 0);
      youtubeVideos += Number(a.mediaCount || 0);
    } else if (a.platform === "instagram") {
      instagramFollowers += Number(a.followerCount || 0);
      instagramPosts += Number(a.mediaCount || 0);
    }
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

  const totalAudience = youtubeSubscribers + instagramFollowers;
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
    instagramFollowers,
    instagramPosts,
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
  const scopedAccounts =
    !accountId || accountId === "all" ? accounts : accounts.filter((a) => a.id === accountId);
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

  items.sort((a, b) => (b.views + b.engagement * 10) - (a.views + a.engagement * 10));
  return items.slice(0, 6);
}

async function fetchYouTubeRecentItems(accessToken, uploadsPlaylistId) {
  if (!uploadsPlaylistId) return [];
  const plRes = await fetch(
    `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=8&playlistId=${encodeURIComponent(uploadsPlaylistId)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!plRes.ok) return [];
  const plData = await plRes.json();
  const videoIds = (plData.items || [])
    .map((i) => i.snippet?.resourceId?.videoId)
    .filter(Boolean);
  if (!videoIds.length) return [];

  const vidRes = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${encodeURIComponent(videoIds.join(","))}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!vidRes.ok) return [];
  const vidData = await vidRes.json();
  return (vidData.items || []).map((v) => ({
    id: v.id,
    title: v.snippet?.title || "YouTube Video",
    publishedAt: v.snippet?.publishedAt || "",
    views: Number(v.statistics?.viewCount || 0),
    likes: Number(v.statistics?.likeCount || 0),
    comments: Number(v.statistics?.commentCount || 0),
    url: `https://youtube.com/watch?v=${v.id}`,
  }));
}

async function fetchInstagramRecentItems(igUserId, accessToken) {
  const res = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(igUserId)}/media?fields=id,caption,media_type,like_count,comments_count,timestamp,permalink&limit=8&access_token=${encodeURIComponent(accessToken)}`
  );
  if (!res.ok) return [];
  const data = await res.json();
  return (data.data || []).map((m) => ({
    id: m.id,
    title: (m.caption || m.media_type || "Instagram Post").split("\n")[0].slice(0, 50),
    publishedAt: m.timestamp || "",
    views: 0,
    likes: Number(m.like_count || 0),
    comments: Number(m.comments_count || 0),
    url: m.permalink || "",
  }));
}

export async function refreshAllAccountMetrics() {
  const accounts = await store.listAccounts();
  const updated = [];
  const errors = [];

  for (const view of accounts) {
    if (!view.active) continue;
    const acc = await store.getAccountWithSecret(view.id);
    if (!acc) continue;

    if (acc.authMode === "sandbox") {
      const sampleItems =
        acc.platform === "youtube"
          ? [
              { id: "s1", title: "Channel Intro Short", views: 4200, likes: 310, comments: 28, url: "" },
              { id: "s2", title: "Studio Workflow Tutorial", views: 2850, likes: 195, comments: 19, url: "" },
            ]
          : [
              { id: "s3", title: "Behind the Scenes Reel", views: 3100, likes: 260, comments: 24, url: "" },
            ];
      const saved = await store.upsertAccount({
        ...acc,
        followerCount: acc.followerCount || (acc.platform === "youtube" ? 12400 : 8600),
        totalViews: acc.totalViews || (acc.platform === "youtube" ? 185000 : 0),
        mediaCount: acc.mediaCount || 24,
        recentItems: sampleItems,
        lastSyncedAt: new Date().toISOString(),
      });
      updated.push(saved);
      continue;
    }

    if (isTokenExpired(acc) || !acc.accessToken) {
      errors.push(`${acc.handle}: token expired`);
      continue;
    }

    try {
      if (acc.platform === "youtube") {
        const res = await fetch(
          `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&id=${encodeURIComponent(acc.externalId)}`,
          { headers: { Authorization: `Bearer ${acc.accessToken}` } }
        );
        const data = await res.json();
        const item = data.items?.[0];
        if (res.ok && item) {
          const uploadsId = item.contentDetails?.relatedPlaylists?.uploads;
          const recentItems = await fetchYouTubeRecentItems(acc.accessToken, uploadsId);
          const saved = await store.upsertAccount({
            ...acc,
            displayName: item.snippet?.title || acc.displayName,
            followerCount: Number(item.statistics?.subscriberCount || 0),
            totalViews: Number(item.statistics?.viewCount || 0),
            mediaCount: Number(item.statistics?.videoCount || 0),
            recentItems,
            lastSyncedAt: new Date().toISOString(),
          });
          updated.push(saved);
        }
      } else if (acc.platform === "instagram") {
        const fields = "id,username,name,followers_count,media_count";
        const res = await fetch(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(acc.externalId)}?fields=${fields}&access_token=${encodeURIComponent(acc.accessToken)}`
        );
        const data = await res.json();
        if (res.ok && data.id) {
          const recentItems = await fetchInstagramRecentItems(acc.externalId, acc.accessToken);
          const saved = await store.upsertAccount({
            ...acc,
            displayName: data.name || acc.displayName,
            followerCount: Number(data.followers_count || 0),
            mediaCount: Number(data.media_count || 0),
            recentItems,
            lastSyncedAt: new Date().toISOString(),
          });
          updated.push(saved);
        }
      }
    } catch (err) {
      errors.push(`${acc.handle}: ${err.message}`);
    }
  }

  return { updated, errors };
}

export async function refreshPublishedPostMetrics() {
  const posts = await store.listPosts();
  let refreshedTargets = 0;

  for (const post of posts) {
    for (const target of post.targets || []) {
      if (target.status !== "published" || !target.remotePostId) continue;
      const acc = await store.getAccountWithSecret(target.accountId);
      if (!acc) continue;

      if (acc.authMode === "sandbox") {
        await store.updateTargetState(post.id, target.id, {
          metrics: {
            views: target.platform === "youtube" ? 1240 : 860,
            likes: 94,
            comments: 12,
            updatedAt: new Date().toISOString(),
          },
        });
        refreshedTargets++;
        continue;
      }

      if (isTokenExpired(acc) || !acc.accessToken) continue;

      try {
        if (acc.platform === "youtube") {
          const res = await fetch(
            `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(target.remotePostId)}`,
            { headers: { Authorization: `Bearer ${acc.accessToken}` } }
          );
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
        } else if (acc.platform === "instagram") {
          const res = await fetch(
            `https://graph.facebook.com/v21.0/${encodeURIComponent(target.remotePostId)}?fields=like_count,comments_count&access_token=${encodeURIComponent(acc.accessToken)}`
          );
          const data = await res.json();
          if (res.ok && data.id) {
            await store.updateTargetState(post.id, target.id, {
              metrics: {
                views: Number(target.metrics?.views || 0),
                likes: Number(data.like_count || 0),
                comments: Number(data.comments_count || 0),
                updatedAt: new Date().toISOString(),
              },
            });
            refreshedTargets++;
          }
        }
      } catch {}
    }
  }

  return refreshedTargets;
}
