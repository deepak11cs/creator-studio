import { store, uid } from "./db.js";

function getStorage() {
  return globalThis.localStorage || globalThis.sessionStorage;
}

export function buildOAuthPopupUrl(platform, settings, origin) {
  const redirectUri = `${origin.replace(/\/$/, "")}/oauth-callback.html`;
  const state = `${platform}:${uid()}`;
  getStorage()?.setItem("cs_oauth_state", state);

  if (platform === "youtube") {
    const clientId = (settings.youtubeClientId || "").trim();
    if (!clientId) {
      throw new Error("Add your Google OAuth Client ID in Play Store & API Settings first.");
    }
    const scopes = [
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/youtube.readonly",
      "https://www.googleapis.com/auth/youtube.force-ssl",
    ].join(" ");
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
    const appId = (settings.instagramAppId || "").trim();
    if (!appId) {
      throw new Error("Add your Meta / Instagram App ID in Play Store & API Settings first.");
    }
    const scopes = [
      "instagram_basic",
      "instagram_content_publish",
      "pages_show_list",
      "pages_read_engagement",
      "business_management",
    ].join(",");
    const params = new URLSearchParams({
      client_id: appId,
      redirect_uri: redirectUri,
      response_type: "token",
      scope: scopes,
      auth_type: "reauthenticate",
      state,
    });
    return `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
  }

  throw new Error(`Unsupported platform: ${platform}`);
}

export async function completeBrowserOAuth({ platform, accessToken, expiresIn, state }) {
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
    const res = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true",
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message || "YouTube channel lookup failed");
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
        mediaCount: Number(item.statistics?.videoCount || 0),
      });
      linked.push(acc);
    }
    return linked;
  }

  if (platform === "instagram") {
    const url = new URL("https://graph.facebook.com/v21.0/me/accounts");
    url.searchParams.set(
      "fields",
      "id,name,access_token,instagram_business_account{id,username,name,profile_picture_url,followers_count,media_count}"
    );
    url.searchParams.set("limit", "100");
    url.searchParams.set("access_token", accessToken);

    const res = await fetch(url.toString());
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error?.message || "Instagram account lookup failed");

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
      });
      linked.push(acc);
    }
    if (!linked.length) {
      throw new Error("No Instagram Business/Creator accounts linked to your Facebook Pages");
    }
    return linked;
  }

  throw new Error(`Unsupported platform: ${platform}`);
}

export function isTokenExpired(account) {
  if (!account || account.authMode !== "oauth" || !account.tokenExpiresAt) return false;
  return new Date(account.tokenExpiresAt).getTime() <= Date.now() + 60_000;
}
