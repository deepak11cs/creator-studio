import { store, uid } from "./db.js";
import { isTokenExpired } from "./oauth.js";

export function buildHashtagCaption(caption, tags = []) {
  const cleanTags = (tags || [])
    .map((t) => String(t).trim())
    .filter(Boolean)
    .map((t) => (t.startsWith("#") ? t : `#${t}`));
  if (!cleanTags.length) return caption || "";
  if (!caption || !caption.trim()) return cleanTags.join(" ");
  return `${caption.trim()}\n\n${cleanTags.join(" ")}`;
}

export function buildYouTubeMetadata(post, useNativePublishAt) {
  const schedMs = new Date(post.scheduledAt).getTime();
  const futureSchedule = useNativePublishAt && schedMs > Date.now() + 60_000;

  return {
    snippet: {
      title: post.title,
      description: buildHashtagCaption(post.caption, post.tags),
      tags: post.tags || [],
      categoryId: "22",
    },
    status: futureSchedule
      ? {
          privacyStatus: "private",
          publishAt: new Date(schedMs).toISOString(),
          selfDeclaredMadeForKids: false,
        }
      : {
          privacyStatus: post.visibility || "public",
          selfDeclaredMadeForKids: false,
        },
  };
}

async function resolveUploadBlob(post) {
  if (post.mediaAssetId) {
    const media = await store.getMediaBlob(post.mediaAssetId);
    if (media?.blob) return { blob: media.blob, mimeType: media.mimeType };
  }
  if (post.mediaUrl) {
    const res = await fetch(post.mediaUrl);
    if (!res.ok) throw new Error(`Could not fetch media URL (${res.status})`);
    const blob = await res.blob();
    return { blob, mimeType: blob.type || "video/mp4" };
  }
  throw new Error("YouTube upload requires an attached media file or media URL");
}

export async function publishTarget(post, target, { useNativeYouTubeSchedule = false } = {}) {
  const account = await store.getAccountWithSecret(target.accountId);
  if (!account) throw new Error("Connected channel no longer exists");
  if (!account.active) throw new Error("Channel is paused");

  if (account.authMode === "sandbox") {
    const simId = `sim_youtube_${uid().slice(0, 8)}`;
    return {
      remotePostId: simId,
      remoteUrl: `https://youtube.com/watch?v=${simId}`,
    };
  }

  if (account.authMode === "oauth" && account.canPublish === false) {
    const missing = (account.missingPermissions || [])
      .map((m) => m.label || m.scope)
      .join(", ");
    throw new Error(
      `Missing required permission(s) for ${account.handle}: ${missing || "publish permission"}. Re-authorize this channel in Accounts.`
    );
  }
  if (isTokenExpired(account)) {
    throw new Error("Browser OAuth token expired — click Reconnect on this channel first");
  }
  if (!account.accessToken) {
    throw new Error(`Channel ${account.handle} is missing an access token`);
  }

  const { blob, mimeType } = await resolveUploadBlob(post);
  const metadata = buildYouTubeMetadata(post, useNativeYouTubeSchedule);
  const initRes = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${account.accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Length": String(blob.size),
        "X-Upload-Content-Type": mimeType,
      },
      body: JSON.stringify(metadata),
    }
  );
  if (!initRes.ok) {
    const errText = await initRes.text();
    throw new Error(`YouTube upload init failed: ${errText}`);
  }
  const uploadUrl = initRes.headers.get("Location");
  if (!uploadUrl) throw new Error("YouTube did not return a resumable upload Location");

  const putRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": mimeType },
    body: blob,
  });
  const uploaded = await putRes.json();
  if (!putRes.ok || !uploaded.id) {
    throw new Error(uploaded?.error?.message || "YouTube video upload failed");
  }
  return {
    remotePostId: uploaded.id,
    remoteUrl: `https://youtube.com/watch?v=${uploaded.id}`,
  };
}
