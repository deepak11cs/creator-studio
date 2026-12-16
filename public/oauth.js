import { store, uid } from "./db.js";

// App Publisher OAuth Client ID (public Web Client ID so users sign in with Google in 1 tap)
export const DEFAULT_OAUTH_CONFIG = {
  youtubeClientId: "463401205634-2o8qbkbept8njdhqs4h7ijdttco5bio4.apps.googleusercontent.com",
};

export class MissingClientIdError extends Error {
  constructor(platform = "youtube") {
    super("Google OAuth Client ID is required to open YouTube sign-in.");
    this.name = "MissingClientIdError";
    this.platform = platform;
  }
}

export function getEffectiveClientId(platform, settings = {}) {
  if (platform === "youtube") {
    return (settings.youtubeClientId || DEFAULT_OAUTH_CONFIG.youtubeClientId || "").trim();
  }
  return "";
}

export const REQUIRED_PERMISSIONS = {
  youtube: [
    { scope: "https://www.googleapis.com/auth/youtube.upload", label: "Upload & schedule videos", publishCritical: true },
    { scope: "https://www.googleapis.com/auth/youtube.readonly", label: "Read YouTube channel details", publishCritical: false },
    { scope: "https://www.googleapis.com/auth/youtube.force-ssl", label: "Manage video status & metadata", publishCritical: false },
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

export function buildOAuthPopupUrl(platform, settings, origin, { reconnect = false } = {}) {
  if (platform !== "youtube") {
    throw new Error(`Unsupported platform: ${platform}`);
  }
  const clientId = getEffectiveClientId("youtube", settings);
  if (!clientId) {
    throw new MissingClientIdError("youtube");
  }

  const redirectUri = `${origin.replace(/\/$/, "")}/oauth-callback.html`;
  const state = `youtube:${uid()}`;
  getStorage()?.setItem("cs_oauth_state", state);

  const scopes = REQUIRED_PERMISSIONS.youtube.map((p) => p.scope).join(" ");
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "token",
    scope: scopes,
    prompt: reconnect ? "select_account" : "consent select_account",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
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

export async function completeBrowserOAuth({ platform, accessToken, expiresIn, state, scope }) {
  if (platform !== "youtube") {
    throw new Error(`Unsupported platform: ${platform}`);
  }
  const storage = getStorage();
  const expectedState = storage?.getItem("cs_oauth_state");
  if (expectedState && state && expectedState !== state) {
    throw new Error("OAuth state mismatch; please try connecting again.");
  }
  storage?.removeItem("cs_oauth_state");

  if (!accessToken) throw new Error("No access_token returned by Google OAuth");
  const expiresInSec = Number(expiresIn);
  const expiresAt =
    Number.isFinite(expiresInSec) && expiresInSec > 0
      ? new Date(Date.now() + expiresInSec * 1000).toISOString()
      : null;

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

export function isTokenExpired(account) {
  if (!account || account.authMode !== "oauth" || !account.tokenExpiresAt) return false;
  return new Date(account.tokenExpiresAt).getTime() <= Date.now() + 60_000;
}
