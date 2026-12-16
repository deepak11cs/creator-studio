import { store } from "./db.js";
import { isTokenExpired } from "./oauth.js";

export function formatCompactNumber(num) {
  const n = Number(num || 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
}

export function aggregateAudienceMetrics(accounts = [], posts = []) {
  let youtubeSubscribers = 0;
  let youtubeViews = 0;
  let youtubeVideos = 0;
  let instagramFollowers = 0;
  let instagramPosts = 0;

  for (const a of accounts) {
    if (a.platform === "youtube") {
      youtubeSubscribers += Number(a.followerCount || 0);
      youtubeViews += Number(a.totalViews || 0);
      youtubeVideos += Number(a.mediaCount || 0);
    } else if (a.platform === "instagram") {
      instagramFollowers += Number(a.followerCount || 0);
      instagramPosts += Number(a.mediaCount || 0);
    }
  }

  let trackedLikes = 0;
  let trackedComments = 0;
  let trackedPostViews = 0;
  let publishedCount = 0;
  let scheduledCount = 0;

  for (const p of posts) {
    for (const t of p.targets || []) {
      if (t.status === "published") {
        publishedCount++;
        trackedLikes += Number(t.metrics?.likes || 0);
        trackedComments += Number(t.metrics?.comments || 0);
        trackedPostViews += Number(t.metrics?.views || 0);
      } else if (t.status === "scheduled" || t.status === "publishing") {
        scheduledCount++;
      }
    }
  }

  return {
    totalAudience: youtubeSubscribers + instagramFollowers,
    youtubeSubscribers,
    youtubeViews,
    youtubeVideos,
    instagramFollowers,
    instagramPosts,
    publishedCount,
    scheduledCount,
    trackedLikes,
    trackedComments,
    trackedPostViews,
  };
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
      const saved = await store.upsertAccount({
        ...acc,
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
          `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${encodeURIComponent(acc.externalId)}`,
          { headers: { Authorization: `Bearer ${acc.accessToken}` } }
        );
        const data = await res.json();
        const item = data.items?.[0];
        if (res.ok && item) {
          const saved = await store.upsertAccount({
            ...acc,
            displayName: item.snippet?.title || acc.displayName,
            followerCount: Number(item.statistics?.subscriberCount || 0),
            totalViews: Number(item.statistics?.viewCount || 0),
            mediaCount: Number(item.statistics?.videoCount || 0),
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
          const saved = await store.upsertAccount({
            ...acc,
            displayName: data.name || acc.displayName,
            followerCount: Number(data.followers_count || 0),
            mediaCount: Number(data.media_count || 0),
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
