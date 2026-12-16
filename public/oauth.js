import { store, uid } from "./db.js";

// App Publisher OAuth Client IDs (optional defaults so end-users connect in 1 tap without setup)
export const DEFAULT_OAUTH_CONFIG = {
  youtubeClientId: "463401205634-2o8qbkbept8njdhqs4h7ijdttco5bio4.apps.googleusercontent.com",
  instagramAppId: "1516350110436498",
  instagramConfigId: "4321477984804980",
};

export class MissingClientIdError extends Error {
  constructor(platform) {
    super(
      platform === "youtube"
        ? "Google OAuth Client ID is required to open YouTube sign-in."
        : "Meta App ID is required to open Instagram sign-in."
    );
    this.name = "MissingClientIdError";
    this.platform = platform;
  }
}

export function getEffectiveClientId(platform, settings = {}) {
  if (platform === "youtube") {
    return (settings.youtubeClientId || DEFAULT_OAUTH_CONFIG.youtubeClientId || "").trim();
  }
  if (platform === "instagram") {
    return (settings.instagramAppId || DEFAULT_OAUTH_CONFIG.instagramAppId || "").trim();
  }
  return "";
}

export function getEffectiveInstagramConfigId(settings = {}) {
  if (settings.instagramConfigId !== undefined) {
    return String(settings.instagramConfigId || "").trim();
  }
  const customApp = String(settings.instagramAppId || "").trim();
  if (customApp && customApp !== DEFAULT_OAUTH_CONFIG.instagramAppId) {
    return "";
  }
  return DEFAULT_OAUTH_CONFIG.instagramConfigId;
}

export const REQUIRED_PERMISSIONS = {
  youtube: [
    { scope: "https://www.googleapis.com/auth/youtube.upload", label: "Upload & schedule videos", publishCritical: true },
    { scope: "https://www.googleapis.com/auth/youtube.readonly", label: "Read YouTube channel details", publishCritical: false },
    { scope: "https://www.googleapis.com/auth/youtube.force-ssl", label: "Manage video status & metadata", publishCritical: false },
  ],
  instagram: [
    { scope: "instagram_basic", label: "Read Instagram profile", publishCritical: false },
    { scope: "instagram_content_publish", label: "Publish Reels, images & stories", publishCritical: true },
    { scope: "pages_show_list", label: "List linked Facebook Pages", publishCritical: false },
    { scope: "pages_read_engagement", label: "Read page insights", publishCritical: false },
    { scope: "business_management", label: "Access Business Manager accounts", publishCritical: false },
  ],
};

export function evaluatePermissions(platform, grantedList = []) {
  const required = REQUIRED_PERMISSIONS[platform] || [];
  const grantedSet = new Set((grantedList || []).map((s) => String(s).trim()).filter(Boolean));
  const missing = required.filter((r) => !grantedSet.has(r.scope));
  const canPublish = !missing.some((m) => m.publishCritical);
  return {
    ok: missing.length === 0,
    canPublish,
    granted: [...grantedSet],
    missing: missing.map(({ scope, label, publishCritical }) => ({ scope, label, publishCritical })),
  };
}

function getStorage() {
  return globalThis.localStorage || globalThis.sessionStorage;
}

export function buildOAuthPopupUrl(platform, settings, origin, { rerequest = false } = {}) {
  const redirectUri = `${origin.replace(/\/$/, "")}/oauth-callback.html`;
  const state = `${platform}:${uid()}`;
  getStorage()?.setItem("cs_oauth_state", state);

  if (platform === "youtube") {
    const clientId = getEffectiveClientId("youtube", settings);
    if (!clientId) {
      throw new MissingClientIdError("youtube");
    }
    const scopes = REQUIRED_PERMISSIONS.youtube.map((p) => p.scope).join(" ");
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "token",
      scope: scopes,
      prompt: "consent select_account",
      include_granted_scopes: "true",
      state,
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  if (platform === "instagram") {
    const appId = getEffectiveClientId("instagram", settings);
    if (!appId) {
      throw new MissingClientIdError("instagram");
    }
    const configId = getEffectiveInstagramConfigId(settings);
    const params = new URLSearchParams({
      client_id: appId,
      redirect_uri: redirectUri,
      response_type: "token",
      state,
    });
    if (configId) {
      params.set("config_id", configId);
      params.set("override_default_response_type", "true");
    } else {
      params.set("scope", REQUIRED_PERMISSIONS.instagram.map((p) => p.scope).join(","));
    }
    if (rerequest) params.set("auth_type", "rerequest");
    return `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
  }

  throw new Error(`Unsupported platform: ${platform}`);
}

async function fetchYouTubeGrantedScopes(accessToken, callbackScope = "") {
  const fromCallback = String(callbackScope || "")
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  try {
    const res = await fetch(
      `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
    );
    if (res.ok) {
      const info = await res.json();
      const fromTokenInfo = String(info.scope || "")
        .split(/\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      return [...new Set([...fromCallback, ...fromTokenInfo])];
    }
  } catch {}
  return fromCallback;
}

async function fetchInstagramGrantedPermissions(accessToken) {
  const res = await fetch(
    `https://graph.facebook.com/v21.0/me/permissions?access_token=${encodeURIComponent(accessToken)}`
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || "Failed to verify Instagram permissions");
  }
  return (data.data || [])
    .filter((row) => row.status === "granted")
    .map((row) => row.permission);
}

export async function completeBrowserOAuth({ platform, accessToken, expiresIn, state, scope }) {
  const storage = getStorage();
  const expectedState = storage?.getItem("cs_oauth_state");
  if (expectedState && state && expectedState !== state) {
    throw new Error("OAuth state mismatch; please try connecting again.");
  }
  storage?.removeItem("cs_oauth_state");

  if (!accessToken) throw new Error("No access_token returned by OAuth provider");
  const expiresAt = expiresIn
    ? new Date(Date.now() + Number(expiresIn) * 1000).toISOString()
    : null;

  if (platform === "youtube") {
    const granted = await fetchYouTubeGrantedScopes(accessToken, scope);
    const permissionReport = evaluatePermissions("youtube", granted);

    if (!permissionReport.granted.some((s) => s.includes("youtube"))) {
      const missingLabels = permissionReport.missing.map((m) => m.label).join(", ");
      throw new Error(`Required YouTube permissions were not granted: ${missingLabels}`);
    }

    const res = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true",
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const data = await res.json();
    if (!res.ok) {
      const missingLabels = permissionReport.missing.map((m) => m.label).join(", ");
      const hint = missingLabels ? ` (Missing permissions: ${missingLabels})` : "";
      throw new Error((data?.error?.message || "YouTube channel lookup failed") + hint);
    }
    const items = data.items || [];
    if (!items.length) throw new Error("No YouTube channels found on this Google account");

    const linked = [];
    for (const item of items) {
      const acc = await store.upsertAccount({
        platform: "youtube",
        externalId: item.id,
        handle: item.snippet?.customUrl || item.id,
        displayName: item.snippet?.title || "YouTube Channel",
        avatarUrl: item.snippet?.thumbnails?.default?.url || "",
        authMode: "oauth",
        accessToken,
        tokenExpiresAt: expiresAt,
        followerCount: Number(item.statistics?.subscriberCount || 0),
        totalViews: Number(item.statistics?.viewCount || 0),
        mediaCount: Number(item.statistics?.videoCount || 0),
        lastSyncedAt: new Date().toISOString(),
        grantedPermissions: permissionReport.granted,
        missingPermissions: permissionReport.missing,
        canPublish: permissionReport.canPublish,
      });
      linked.push(acc);
    }
    return { accounts: linked, permissionReport };
  }

  if (platform === "instagram") {
    const granted = await fetchInstagramGrantedPermissions(accessToken);
    const permissionReport = evaluatePermissions("instagram", granted);

    const url = new URL("https://graph.facebook.com/v21.0/me/accounts");
    url.searchParams.set(
      "fields",
      "id,name,access_token,instagram_business_account{id,username,name,profile_picture_url,followers_count,media_count}"
    );
    url.searchParams.set("limit", "100");
    url.searchParams.set("access_token", accessToken);

    const res = await fetch(url.toString());
    const data = await res.json();
    if (!res.ok) {
      const missingLabels = permissionReport.missing.map((m) => m.label).join(", ");
      const hint = missingLabels ? ` (Missing permissions: ${missingLabels})` : "";
      throw new Error((data?.error?.message || "Instagram account lookup failed") + hint);
    }

    const linked = [];
    for (const page of data.data || []) {
      const ig = page.instagram_business_account;
      if (!ig?.id) continue;
      const acc = await store.upsertAccount({
        platform: "instagram",
        externalId: ig.id,
        handle: ig.username || ig.id,
        displayName: ig.name || ig.username || "Instagram Account",
        avatarUrl: ig.profile_picture_url || "",
        authMode: "oauth",
        accessToken: page.access_token || accessToken,
        tokenExpiresAt: expiresAt,
        followerCount: Number(ig.followers_count || 0),
        mediaCount: Number(ig.media_count || 0),
        lastSyncedAt: new Date().toISOString(),
        grantedPermissions: permissionReport.granted,
        missingPermissions: permissionReport.missing,
        canPublish: permissionReport.canPublish,
      });
      linked.push(acc);
    }
    if (!linked.length) {
      const missingLabels = permissionReport.missing.map((m) => m.label).join(", ");
      const hint = missingLabels
        ? `Missing permissions: ${missingLabels}. Re-authorize and grant all requested permissions.`
        : "No Instagram Business/Creator accounts linked to your Facebook Pages.";
      throw new Error(hint);
    }
    return { accounts: linked, permissionReport };
  }

  throw new Error(`Unsupported platform: ${platform}`);
}

export function isTokenExpired(account) {
  if (!account || account.authMode !== "oauth" || !account.tokenExpiresAt) return false;
  return new Date(account.tokenExpiresAt).getTime() <= Date.now() + 60_000;
}
