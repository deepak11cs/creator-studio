const DB_NAME = "creator_studio_v1";
const DB_VERSION = 2;
const KEYSTORE_DB = "creator_studio_keystore";

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("accounts")) {
        const acc = db.createObjectStore("accounts", { keyPath: "id" });
        acc.createIndex("platform_external", ["platform", "externalId"], {
          unique: true,
        });
      }
      if (!db.objectStoreNames.contains("posts")) {
        const posts = db.createObjectStore("posts", { keyPath: "id" });
        posts.createIndex("scheduledAt", "scheduledAt", { unique: false });
      }
      if (!db.objectStoreNames.contains("media")) {
        db.createObjectStore("media", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("settings")) {
        db.createObjectStore("settings", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("templates")) {
        db.createObjectStore("templates", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function openKeystoreDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(KEYSTORE_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("keys")) {
        db.createObjectStore("keys", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txPromise(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
  });
}

function reqPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getOrCreateDeviceKey() {
  if (!globalThis.crypto?.subtle || !globalThis.indexedDB) return null;
  const ks = await openKeystoreDb();
  const tx = ks.transaction("keys", "readonly");
  const existing = await reqPromise(tx.objectStore("keys").get("device_aes_key"));
  if (existing?.key) return existing.key;

  const key = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false, // non-extractable key!
    ["encrypt", "decrypt"],
  );
  const wtx = ks.transaction("keys", "readwrite");
  wtx.objectStore("keys").put({ id: "device_aes_key", key });
  await txPromise(wtx);
  return key;
}

function toBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function encryptToken(plaintext) {
  if (!plaintext) return null;
  const key = await getOrCreateDeviceKey();
  if (!key) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(plaintext);
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data);
  return {
    iv: toBase64(iv),
    ct: toBase64(new Uint8Array(cipher)),
  };
}

async function decryptToken(encObj) {
  if (!encObj?.iv || !encObj?.ct) return "";
  const key = await getOrCreateDeviceKey();
  if (!key) return "";
  const plainBuf = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(encObj.iv) },
    key,
    fromBase64(encObj.ct),
  );
  return new TextDecoder().decode(plainBuf);
}

export function uid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeAccountInput(input) {
  const platform = "youtube";
  const handle = String(input.handle || "").trim();
  if (!handle) throw new Error("Channel handle is required");
  const authMode = input.authMode || "oauth";
  const now = new Date().toISOString();
  return {
    id: input.id || uid(),
    platform,
    externalId: input.externalId || `${authMode}_${uid()}`,
    handle,
    displayName: String(input.displayName || "").trim() || handle,
    avatarUrl: input.avatarUrl || "",
    authMode,
    accessToken: input.accessToken || "",
    tokenExpiresAt: input.tokenExpiresAt || null,
    active: input.active !== undefined ? Boolean(input.active) : true,
    followerCount: Number(input.followerCount || 0),
    totalViews: Number(input.totalViews || 0),
    mediaCount: Number(input.mediaCount || 0),
    recentItems: Array.isArray(input.recentItems) ? input.recentItems : [],
    uploadsPlaylistId: String(input.uploadsPlaylistId || ""),
    uploadsNextPageToken: String(input.uploadsNextPageToken || ""),
    uploadsTotalCount: Number(input.uploadsTotalCount || 0),
    lastSyncedAt: input.lastSyncedAt || null,
    grantedPermissions: Array.isArray(input.grantedPermissions) ? input.grantedPermissions : [],
    missingPermissions: Array.isArray(input.missingPermissions) ? input.missingPermissions : [],
    canPublish: input.canPublish !== undefined ? Boolean(input.canPublish) : true,
    createdAt: input.createdAt || now,
    updatedAt: now,
  };
}

export function sanitizeAccountView(record) {
  const { accessToken, accessTokenEnc, ...safe } = record;
  return {
    ...safe,
    hasToken: Boolean(accessToken || accessTokenEnc),
  };
}

export function sanitizeAccountsForExport(accounts) {
  return (accounts || []).map((a) => sanitizeAccountView(a));
}

function playlistIdFromRaw(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const url = new URL(s);
    const id = url.searchParams.get("list");
    if (id) return id;
  } catch {}
  return /^[a-zA-Z0-9_-]{8,64}$/.test(s) ? s : "";
}

export function normalizePostPlaylistSelection(input = {}) {
  const out = [];
  const push = (rawId, title = "", url = "") => {
    const id = playlistIdFromRaw(rawId) || String(rawId || "").trim();
    if (!id) return;
    const existing = out.find((p) => p.id === id);
    if (existing) {
      if (!existing.title && title && title !== "Series Playlist") existing.title = String(title);
      if (url) existing.url = String(url);
      return;
    }
    out.push({
      id,
      title: String(title || "Series Playlist").trim() || "Series Playlist",
      url: String(url || "").trim() || `https://www.youtube.com/playlist?list=${id}`,
    });
  };
  for (const pl of input.playlists || []) {
    if (typeof pl === "string") push(pl);
    else if (pl) push(pl.id || pl.url, pl.title, pl.url);
  }
  for (const item of input.playlistIds || []) {
    if (item && typeof item === "object") push(item.id || item.url, item.title, item.url);
    else push(item);
  }
  if (input.playlistId || input.playlistUrl) {
    push(input.playlistId || input.playlistUrl, input.playlistTitle, input.playlistUrl);
  }
  return out;
}

export function buildScheduledPostRecord(input, accounts) {
  const title = String(input.title || "").trim();
  if (!title) throw new Error("Post title is required");
  const accountIds = Array.isArray(input.accountIds) ? [...new Set(input.accountIds)] : [];
  if (!accountIds.length) throw new Error("Select at least one connected account");

  const scheduledDate = new Date(input.scheduledAt);
  if (Number.isNaN(scheduledDate.getTime())) throw new Error("Valid schedule date/time is required");
  const scheduledAt = scheduledDate.toISOString();
  const now = new Date().toISOString();
  const playlists = normalizePostPlaylistSelection(input);
  const firstPlaylist = playlists[0] || null;

  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const targets = accountIds.map((accId) => {
    const acc = accMap.get(accId);
    if (!acc) throw new Error(`Unknown account: ${accId}`);
    return {
      id: uid(),
      accountId: acc.id,
      platform: acc.platform,
      accountHandle: acc.handle,
      accountDisplayName: acc.displayName,
      status: "scheduled",
      scheduledAt,
      publishedAt: null,
      remotePostId: null,
      remoteUrl: null,
      errorMessage: null,
    };
  });

  return {
    id: input.id || uid(),
    title,
    caption: String(input.caption || ""),
    tags: Array.isArray(input.tags) ? input.tags.filter(Boolean) : [],
    contentKind: input.contentKind || "video",
    visibility: input.visibility || "public",
    categoryId: String(input.categoryId || "27"),
    playlistId: firstPlaylist?.id || "",
    playlistUrl: firstPlaylist?.url || "",
    playlistTitle: firstPlaylist?.title || "",
    playlistIds: playlists.map((p) => p.id),
    playlists,
    thumbnailDataUrl: String(input.thumbnailDataUrl || ""),
    thumbnailTheme: String(input.thumbnailTheme || "indigo"),
    thumbnailStyle: String(input.thumbnailStyle || "proof-card"),
    thumbnailHook: String(input.thumbnailHook || ""),
    thumbnailBadge: String(input.thumbnailBadge || ""),
    captionSrt: String(input.captionSrt || ""),
    mediaAssetId: input.mediaAssetId || null,
    mediaUrl: input.mediaUrl || null,
    scheduledAt,
    createdAt: input.createdAt || now,
    updatedAt: now,
    targets,
  };
}

export function findOverdueScheduledPosts(posts, nowMs = Date.now(), graceMs = 90_000) {
  const dueNow = [];
  const overdue = [];

  for (const p of posts || []) {
    const dueTargets = [];
    const overdueTargets = [];
    for (const t of p.targets || []) {
      if (t.status !== "scheduled") continue;
      const schedMs = new Date(t.scheduledAt).getTime();
      if (Number.isNaN(schedMs) || schedMs > nowMs) continue;
      if (nowMs - schedMs > graceMs) overdueTargets.push(t);
      else dueTargets.push(t);
    }
    if (dueTargets.length) dueNow.push({ post: p, targets: dueTargets });
    if (overdueTargets.length) overdue.push({ post: p, targets: overdueTargets });
  }

  return { dueNow, overdue };
}

export function postsToCsv(posts) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [
    [
      "Post ID",
      "Title",
      "Format",
      "Visibility",
      "Scheduled At",
      "Platform",
      "Account",
      "Status",
      "Published At",
      "Remote URL",
    ]
      .map(esc)
      .join(","),
  ];
  for (const p of posts || []) {
    for (const t of p.targets || []) {
      rows.push(
        [
          p.id,
          p.title,
          p.contentKind,
          p.visibility,
          p.scheduledAt,
          t.platform,
          t.accountHandle,
          t.status,
          t.publishedAt || "",
          t.remoteUrl || "",
        ]
          .map(esc)
          .join(","),
      );
    }
  }
  return rows.join("\n");
}

export const store = {
  async listAccounts(platformFilter = "") {
    const db = await openDb();
    const tx = db.transaction("accounts", "readonly");
    const all = await reqPromise(tx.objectStore("accounts").getAll());
    all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const filtered = platformFilter ? all.filter((a) => a.platform === platformFilter) : all;
    return filtered.map(sanitizeAccountView);
  },

  async upsertAccount(input) {
    const candidate = normalizeAccountInput(input);
    const enc = await encryptToken(candidate.accessToken);
    const db = await openDb();
    const tx = db.transaction("accounts", "readwrite");
    const os = tx.objectStore("accounts");
    const idx = os.index("platform_external");
    const existing = await reqPromise(idx.get([candidate.platform, candidate.externalId]));

    const record = {
      ...(existing || {}),
      ...candidate,
      id: existing ? existing.id : candidate.id,
      createdAt: existing ? existing.createdAt : candidate.createdAt,
      accessToken: "", // never store plaintext token when WebCrypto succeeds
      accessTokenEnc: enc || existing?.accessTokenEnc || null,
      tokenExpiresAt: candidate.tokenExpiresAt || existing?.tokenExpiresAt || null,
    };
    if (!enc && candidate.accessToken) {
      record.accessToken = candidate.accessToken;
    }

    os.put(record);
    await txPromise(tx);
    return sanitizeAccountView(record);
  },

  async getAccountWithSecret(id) {
    const db = await openDb();
    const tx = db.transaction("accounts", "readonly");
    const record = await reqPromise(tx.objectStore("accounts").get(id));
    if (!record) return null;
    let token = record.accessToken || "";
    if (!token && record.accessTokenEnc) {
      try {
        token = await decryptToken(record.accessTokenEnc);
      } catch {
        token = "";
      }
    }
    return { ...record, accessToken: token };
  },

  async getAccount(id) {
    const db = await openDb();
    const tx = db.transaction("accounts", "readonly");
    const rec = await reqPromise(tx.objectStore("accounts").get(id));
    return rec ? sanitizeAccountView(rec) : null;
  },

  async setAccountActive(id, active) {
    const db = await openDb();
    const tx = db.transaction("accounts", "readwrite");
    const os = tx.objectStore("accounts");
    const acc = await reqPromise(os.get(id));
    if (!acc) return null;
    acc.active = Boolean(active);
    acc.updatedAt = new Date().toISOString();
    os.put(acc);
    await txPromise(tx);
    return sanitizeAccountView(acc);
  },

  async deleteAccount(id) {
    const db = await openDb();
    const tx = db.transaction("accounts", "readwrite");
    tx.objectStore("accounts").delete(id);
    await txPromise(tx);
  },

  async saveMedia(file) {
    const db = await openDb();
    const id = uid();
    const record = {
      id,
      filename: file.name || "media.bin",
      mimeType: file.type || "application/octet-stream",
      sizeBytes: file.size || 0,
      blob: file,
      createdAt: new Date().toISOString(),
    };
    const tx = db.transaction("media", "readwrite");
    tx.objectStore("media").put(record);
    await txPromise(tx);
    return {
      id: record.id,
      filename: record.filename,
      mimeType: record.mimeType,
      sizeBytes: record.sizeBytes,
      createdAt: record.createdAt,
    };
  },

  async getMediaBlob(id) {
    const db = await openDb();
    const tx = db.transaction("media", "readonly");
    return reqPromise(tx.objectStore("media").get(id));
  },

  async listPosts() {
    const db = await openDb();
    const tx = db.transaction("posts", "readonly");
    const all = await reqPromise(tx.objectStore("posts").getAll());
    all.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
    return all;
  },

  async getPost(id) {
    const db = await openDb();
    const tx = db.transaction("posts", "readonly");
    return reqPromise(tx.objectStore("posts").get(id));
  },

  async createPost(input) {
    const accounts = await this.listAccounts();
    const record = buildScheduledPostRecord(input, accounts);
    const db = await openDb();
    const tx = db.transaction("posts", "readwrite");
    tx.objectStore("posts").put(record);
    await txPromise(tx);
    return record;
  },

  async updatePost(id, patch) {
    const db = await openDb();
    const existing = await this.getPost(id);
    if (!existing) throw new Error("Post not found");
    const accounts = await this.listAccounts();
    const nextSched = patch.scheduledAt ? new Date(patch.scheduledAt).toISOString() : existing.scheduledAt;

    let targets = existing.targets;
    if (Array.isArray(patch.accountIds) && patch.accountIds.length) {
      const rebuilt = buildScheduledPostRecord(
        {
          ...existing,
          ...patch,
          scheduledAt: nextSched,
          accountIds: patch.accountIds,
        },
        accounts,
      );
      const publishedMap = new Map(
        existing.targets.filter((t) => t.status === "published").map((t) => [t.accountId, t]),
      );
      targets = rebuilt.targets.map((t) => publishedMap.get(t.accountId) || t);
    } else if (patch.scheduledAt) {
      targets = existing.targets.map((t) =>
        t.status === "scheduled" || t.status === "failed" ? { ...t, scheduledAt: nextSched } : t,
      );
    }

    const nextPlaylists = normalizePostPlaylistSelection({
      playlists: patch.playlists !== undefined ? patch.playlists : existing.playlists,
      playlistIds: patch.playlistIds !== undefined ? patch.playlistIds : existing.playlistIds,
      playlistId:
        patch.playlistId !== undefined
          ? patch.playlistId
          : patch.playlists !== undefined || patch.playlistIds !== undefined
            ? ""
            : existing.playlistId,
      playlistUrl:
        patch.playlistUrl !== undefined
          ? patch.playlistUrl
          : patch.playlists !== undefined || patch.playlistIds !== undefined
            ? ""
            : existing.playlistUrl,
      playlistTitle:
        patch.playlistTitle !== undefined
          ? patch.playlistTitle
          : patch.playlists !== undefined || patch.playlistIds !== undefined
            ? ""
            : existing.playlistTitle,
    });

    const updated = {
      ...existing,
      title: patch.title !== undefined ? String(patch.title).trim() : existing.title,
      caption: patch.caption !== undefined ? String(patch.caption) : existing.caption,
      tags: patch.tags !== undefined ? patch.tags : existing.tags,
      contentKind: patch.contentKind || existing.contentKind,
      visibility: patch.visibility || existing.visibility,
      categoryId: patch.categoryId !== undefined ? String(patch.categoryId || "27") : existing.categoryId || "27",
      playlistId: (nextPlaylists[0] && nextPlaylists[0].id) || "",
      playlistUrl: (nextPlaylists[0] && nextPlaylists[0].url) || "",
      playlistTitle: (nextPlaylists[0] && nextPlaylists[0].title) || "",
      playlistIds: nextPlaylists.map((p) => p.id),
      playlists: nextPlaylists,
      thumbnailDataUrl:
        patch.thumbnailDataUrl !== undefined ? String(patch.thumbnailDataUrl || "") : existing.thumbnailDataUrl || "",
      thumbnailTheme:
        patch.thumbnailTheme !== undefined
          ? String(patch.thumbnailTheme || "indigo")
          : existing.thumbnailTheme || "indigo",
      thumbnailStyle:
        patch.thumbnailStyle !== undefined
          ? String(patch.thumbnailStyle || "proof-card")
          : existing.thumbnailStyle || "proof-card",
      thumbnailHook:
        patch.thumbnailHook !== undefined ? String(patch.thumbnailHook || "") : existing.thumbnailHook || "",
      thumbnailBadge:
        patch.thumbnailBadge !== undefined ? String(patch.thumbnailBadge || "") : existing.thumbnailBadge || "",
      captionSrt: patch.captionSrt !== undefined ? String(patch.captionSrt || "") : existing.captionSrt || "",
      mediaAssetId: patch.mediaAssetId !== undefined ? patch.mediaAssetId : existing.mediaAssetId,
      mediaUrl: patch.mediaUrl !== undefined ? patch.mediaUrl : existing.mediaUrl,
      scheduledAt: nextSched,
      updatedAt: new Date().toISOString(),
      targets,
    };

    const tx = db.transaction("posts", "readwrite");
    tx.objectStore("posts").put(updated);
    await txPromise(tx);
    return updated;
  },

  async updateTargetState(postId, targetId, patch) {
    const db = await openDb();
    const tx = db.transaction("posts", "readwrite");
    const os = tx.objectStore("posts");
    const post = await reqPromise(os.get(postId));
    if (!post) return null;
    post.targets = post.targets.map((t) => (t.id === targetId ? { ...t, ...patch } : t));
    post.updatedAt = new Date().toISOString();
    os.put(post);
    await txPromise(tx);
    return post;
  },

  async deletePost(id) {
    const db = await openDb();
    const tx = db.transaction("posts", "readwrite");
    tx.objectStore("posts").delete(id);
    await txPromise(tx);
  },

  async listTemplates() {
    const db = await openDb();
    const tx = db.transaction("templates", "readonly");
    const all = await reqPromise(tx.objectStore("templates").getAll());
    all.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    return all;
  },

  async saveTemplate(input) {
    const name = String(input.name || "").trim();
    if (!name) throw new Error("Template name is required");
    const record = {
      id: input.id || uid(),
      name,
      caption: String(input.caption || ""),
      tags: Array.isArray(input.tags) ? input.tags.filter(Boolean) : [],
      createdAt: new Date().toISOString(),
    };
    const db = await openDb();
    const tx = db.transaction("templates", "readwrite");
    tx.objectStore("templates").put(record);
    await txPromise(tx);
    return record;
  },

  async deleteTemplate(id) {
    const db = await openDb();
    const tx = db.transaction("templates", "readwrite");
    tx.objectStore("templates").delete(id);
    await txPromise(tx);
  },

  async getSettings() {
    const db = await openDb();
    const tx = db.transaction("settings", "readonly");
    const rows = await reqPromise(tx.objectStore("settings").getAll());
    const out = {
      youtubeClientId: "",
      twaPackageName: "app.creatorstudio.twa",
      twaSha256Fingerprints: [],
    };
    for (const r of rows) out[r.key] = r.value;
    return out;
  },

  async saveSettings(partial) {
    const db = await openDb();
    const tx = db.transaction("settings", "readwrite");
    const os = tx.objectStore("settings");
    for (const [key, value] of Object.entries(partial)) {
      if (value !== undefined) os.put({ key, value });
    }
    await txPromise(tx);
    return this.getSettings();
  },
};
