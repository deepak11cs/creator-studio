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

async function ensurePublicMediaUrl(post, settings) {
  if (post.mediaUrl && post.mediaUrl.trim()) return post.mediaUrl.trim();

  if (post.mediaAssetId && settings.cloudinaryCloudName && settings.cloudinaryUploadPreset) {
    const media = await store.getMediaBlob(post.mediaAssetId);
    if (!media?.blob) throw new Error("Local media file missing from IndexedDB");
    const fd = new FormData();
    fd.append("file", media.blob, media.filename);
    fd.append("upload_preset", settings.cloudinaryUploadPreset);
    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(settings.cloudinaryCloudName)}/auto/upload`,
      { method: "POST", body: fd }
    );
    const data = await res.json();
    if (!res.ok || !data.secure_url) {
      throw new Error(data?.error?.message || "Cloudinary unsigned upload failed");
    }
    return data.secure_url;
  }

  throw new Error(
    "Instagram Graph API requires a public HTTPS media URL (or set an unsigned Cloudinary preset in Settings for local files)."
  );
}

export async function publishTarget(post, target, { useNativeYouTubeSchedule = false } = {}) {
  const account = await store.getAccountWithSecret(target.accountId);
  if (!account) throw new Error("Connected account no longer exists");
  if (!account.active) throw new Error("Account is paused");

  if (account.authMode === "sandbox") {
    const simId = `sim_${account.platform}_${uid().slice(0, 8)}`;
    const remoteUrl =
      account.platform === "youtube"
        ? `https://youtube.com/watch?v=${simId}`
        : `https://instagram.com/${account.handle.replace(/^@/, "")}/p/${simId}`;
    return { remotePostId: simId, remoteUrl };
  }

  if (account.authMode === "oauth" && account.canPublish === false) {
    const missing = (account.missingPermissions || [])
      .map((m) => m.label || m.scope)
      .join(", ");
    throw new Error(
      `Missing required permission(s) for ${account.handle}: ${missing || "publish permission"}. Re-authorize this account in Accounts.`
    );
  }
  if (isTokenExpired(account)) {
    throw new Error("Browser OAuth token expired — click Reconnect on this account first");
  }
  if (!account.accessToken) {
    throw new Error(`Account ${account.handle} is missing an access token`);
  }

  if (account.platform === "youtube") {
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

  if (account.platform === "instagram") {
    const settings = await store.getSettings();
    const publicUrl = await ensurePublicMediaUrl(post, settings);
    const caption = buildHashtagCaption(post.caption, post.tags);

    const form = new URLSearchParams({
      caption,
      access_token: account.accessToken,
    });
    if (["reel", "video", "short"].includes(post.contentKind)) {
      form.set("media_type", "REELS");
      form.set("video_url", publicUrl);
    } else if (post.contentKind === "story") {
      form.set("media_type", "STORIES");
      form.set("image_url", publicUrl);
    } else {
      form.set("image_url", publicUrl);
    }

    const createRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(account.externalId)}/media`,
      { method: "POST", body: form }
    );
    const container = await createRes.json();
    if (!createRes.ok || !container.id) {
      throw new Error(container?.error?.message || "Instagram container creation failed");
    }

    if (["reel", "video", "short"].includes(post.contentKind)) {
      for (let i = 0; i < 15; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const chk = await fetch(
          `https://graph.facebook.com/v21.0/${container.id}?fields=status_code&access_token=${encodeURIComponent(account.accessToken)}`
        );
        const st = await chk.json();
        if (st.status_code === "FINISHED") break;
        if (st.status_code === "ERROR") throw new Error("Instagram video processing failed");
      }
    }

    const pubForm = new URLSearchParams({
      creation_id: container.id,
      access_token: account.accessToken,
    });
    const pubRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(account.externalId)}/media_publish`,
      { method: "POST", body: pubForm }
    );
    const published = await pubRes.json();
    if (!pubRes.ok || !published.id) {
      throw new Error(published?.error?.message || "Instagram publish failed");
    }
    return {
      remotePostId: published.id,
      remoteUrl: `https://www.instagram.com/p/${published.id}/`,
    };
  }

  throw new Error(`Unsupported platform: ${account.platform}`);
}
