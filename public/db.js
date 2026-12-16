const DB_NAME = "creator_studio_v1";
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("accounts")) {
        const acc = db.createObjectStore("accounts", { keyPath: "id" });
        acc.createIndex("platform_external", ["platform", "externalId"], { unique: true });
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

export function uid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeAccountInput(input) {
  const platform = input.platform === "instagram" ? "instagram" : "youtube";
  const rawHandle = String(input.handle || "").trim();
  if (!rawHandle) throw new Error("Account handle is required");
  const handle = platform === "instagram" && !rawHandle.startsWith("@") ? `@${rawHandle}` : rawHandle;
  const authMode = input.authMode || (input.accessToken ? "token" : "sandbox");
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
    mediaCount: Number(input.mediaCount || 0),
    createdAt: input.createdAt || now,
    updatedAt: now,
  };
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
    mediaAssetId: input.mediaAssetId || null,
    mediaUrl: input.mediaUrl || null,
    scheduledAt,
    createdAt: input.createdAt || now,
    updatedAt: now,
    targets,
  };
}

export const store = {
  async listAccounts(platformFilter = "") {
    const db = await openDb();
    const tx = db.transaction("accounts", "readonly");
    const all = await reqPromise(tx.objectStore("accounts").getAll());
    all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return platformFilter ? all.filter((a) => a.platform === platformFilter) : all;
  },

  async upsertAccount(input) {
    const db = await openDb();
    const tx = db.transaction("accounts", "readwrite");
    const os = tx.objectStore("accounts");
    const idx = os.index("platform_external");
    const candidate = normalizeAccountInput(input);
    const existing = await reqPromise(idx.get([candidate.platform, candidate.externalId]));
    const record = existing
      ? {
          ...existing,
          ...candidate,
          id: existing.id,
          createdAt: existing.createdAt,
          accessToken: candidate.accessToken || existing.accessToken,
          tokenExpiresAt: candidate.tokenExpiresAt || existing.tokenExpiresAt,
        }
      : candidate;
    os.put(record);
    await txPromise(tx);
    return record;
  },

  async getAccount(id) {
    const db = await openDb();
    const tx = db.transaction("accounts", "readonly");
    return reqPromise(tx.objectStore("accounts").get(id));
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
    return acc;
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
        { ...existing, ...patch, scheduledAt: nextSched, accountIds: patch.accountIds },
        accounts
      );
      const publishedMap = new Map(
        existing.targets.filter((t) => t.status === "published").map((t) => [t.accountId, t])
      );
      targets = rebuilt.targets.map((t) => publishedMap.get(t.accountId) || t);
    } else if (patch.scheduledAt) {
      targets = existing.targets.map((t) =>
        t.status === "scheduled" || t.status === "failed" ? { ...t, scheduledAt: nextSched } : t
      );
    }

    const updated = {
      ...existing,
      title: patch.title !== undefined ? String(patch.title).trim() : existing.title,
      caption: patch.caption !== undefined ? String(patch.caption) : existing.caption,
      tags: patch.tags !== undefined ? patch.tags : existing.tags,
      contentKind: patch.contentKind || existing.contentKind,
      visibility: patch.visibility || existing.visibility,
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

  async getSettings() {
    const db = await openDb();
    const tx = db.transaction("settings", "readonly");
    const rows = await reqPromise(tx.objectStore("settings").getAll());
    const out = {
      youtubeClientId: "",
      instagramAppId: "",
      cloudinaryCloudName: "",
      cloudinaryUploadPreset: "",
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
