import { store, sanitizeAccountsForExport, postsToCsv } from "./db.js";
import {
  buildOAuthPopupUrl,
  completeBrowserOAuth,
  getEffectiveClientId,
  isTokenExpired,
  MissingClientIdError,
} from "./oauth.js";
import { publishTarget } from "./publishers.js";
import { renderNonInvasiveAd } from "./ads.js";
import {
  aggregateAudienceMetrics,
  buildSevenDayCadence,
  buildTopContentSeries,
  filterPostsByAccount,
  formatCompactNumber,
  paginateList,
  refreshAllAccountMetrics,
  refreshPublishedPostMetrics,
} from "./metrics.js";
import {
  renderCadenceBarChart,
  renderDonutStatusChart,
  renderHorizontalBarList,
} from "./charts.js";

const APP_VERSION = "0.14.0";
const ENABLE_INSTAGRAM = true;
const PAGE_SIZE = 10;

const state = {
  accounts: [],
  posts: [],
  templates: [],
  settings: null,
  activeAccountId: "all",
  postStatusFilter: "",
  queuePage: 1,
  metricsPage: 1,
  accountPlatformFilter: "",
  accountSearch: "",
  targetSearch: "",
  selectedAccountIds: new Set(),
  deferredInstallPrompt: null,
  swRegistration: null,
  waitingWorker: null,
  schedulerBusy: false,
  previewObjectUrl: null,
};

const $ = (id) => document.getElementById(id);

function showToast(msg, isErr = false) {
  const el = $("toast");
  el.textContent = msg;
  el.style.borderColor = isErr ? "var(--err)" : "var(--primary)";
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), 3600);
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toLocalInputValue(iso) {
  const d = iso ? new Date(iso) : new Date(Date.now() + 3600_000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function switchTab(tab) {
  document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  const panel = $(`tab-${tab}`);
  if (panel) panel.classList.add("active");
  if (location.hash !== `#${tab}`) history.replaceState(null, "", `#${tab}`);
}

function updateComposeCounters() {
  const titleLen = $("post-title").value.length;
  const captionLen = $("post-caption").value.length;
  const tags = $("post-tags").value.split(",").map((s) => s.trim()).filter(Boolean);

  $("title-counter").textContent = `${titleLen} / 100 YT`;
  $("title-counter").style.color = titleLen > 100 ? "var(--err)" : "";

  $("caption-counter").textContent = ENABLE_INSTAGRAM
    ? `${captionLen} / 2200 IG · 5000 YT`
    : `${captionLen} / 5000 YT`;
  $("caption-counter").style.color =
    ENABLE_INSTAGRAM && captionLen > 2200 ? "var(--warn)" : captionLen > 5000 ? "var(--err)" : "";

  $("hashtag-counter").textContent = ENABLE_INSTAGRAM ? `${tags.length} / 30 IG tags` : `${tags.length} tags`;
  $("hashtag-counter").style.color = ENABLE_INSTAGRAM && tags.length > 30 ? "var(--err)" : "";
}

function clearMediaPreview() {
  if (state.previewObjectUrl) {
    URL.revokeObjectURL(state.previewObjectUrl);
    state.previewObjectUrl = null;
  }
  const box = $("media-preview");
  box.innerHTML = "";
  box.classList.add("hidden");
}

function showMediaPreview(fileOrBlob, label) {
  clearMediaPreview();
  if (!fileOrBlob) return;
  const url = URL.createObjectURL(fileOrBlob);
  state.previewObjectUrl = url;
  const box = $("media-preview");
  const isVideo = (fileOrBlob.type || "").startsWith("video/");
  const mb = ((fileOrBlob.size || 0) / (1024 * 1024)).toFixed(2);
  box.innerHTML = `
    ${isVideo ? `<video src="${url}" controls muted playsinline></video>` : `<img src="${url}" alt="Media preview" />`}
    <span class="muted">${escapeHtml(label || "Attached media")} (${mb} MB)</span>
  `;
  box.classList.remove("hidden");
}

async function refreshAll() {
  const [rawAccounts, posts, templates] = await Promise.all([
    store.listAccounts(),
    store.listPosts(),
    store.listTemplates(),
  ]);
  const accounts = ENABLE_INSTAGRAM
    ? rawAccounts
    : rawAccounts.filter((a) => a.platform === "youtube");
  state.accounts = accounts;
  state.posts = posts;
  state.templates = templates;

  if (
    state.activeAccountId !== "all" &&
    !accounts.some((a) => a.id === state.activeAccountId)
  ) {
    state.activeAccountId = "all";
  }

  renderActiveAccountSelect();
  renderOverviewStats();
  renderQueue();
  renderCalendar();
  renderMetrics();
  renderAccounts();
  renderTargetPicker();
  renderTemplatesSelect();
  renderGlobalPermissionAlert();
}

function renderActiveAccountSelect() {
  const sel = $("active-account-select");
  if (!sel) return;
  const opts = [
    `<option value="all">All Accounts (${state.accounts.length})</option>`,
    ...state.accounts.map(
      (a) =>
        `<option value="${escapeHtml(a.id)}">${escapeHtml(a.platform.toUpperCase())} · ${escapeHtml(a.displayName)} (${escapeHtml(a.handle)})</option>`
    ),
  ];
  sel.innerHTML = opts.join("");
  sel.value = state.activeAccountId;
}

function renderOverviewStats() {
  const scopedAccounts =
    state.activeAccountId === "all"
      ? state.accounts
      : state.accounts.filter((a) => a.id === state.activeAccountId);
  const scopedPosts = filterPostsByAccount(state.posts, state.activeAccountId);

  const ytCount = scopedAccounts.filter((a) => a.platform === "youtube").length;
  const igCount = scopedAccounts.filter((a) => a.platform === "instagram").length;
  let scheduled = 0;
  let published = 0;
  let failed = 0;
  for (const p of scopedPosts) {
    for (const t of p.targets) {
      if (t.status === "scheduled" || t.status === "publishing") scheduled++;
      else if (t.status === "published") published++;
      else if (t.status === "failed") failed++;
    }
  }

  $("stat-accounts").textContent = scopedAccounts.length;
  $("stat-accounts-split").textContent =
    state.activeAccountId === "all"
      ? ENABLE_INSTAGRAM
        ? `${ytCount} YT · ${igCount} IG (Unlimited)`
        : `${ytCount} YouTube channel${ytCount === 1 ? "" : "s"} (Unlimited)`
      : scopedAccounts[0]?.handle || "Selected account";
  $("stat-scheduled").textContent = scheduled;
  $("stat-published").textContent = published;
  $("stat-failed").textContent = failed;
}

function renderGlobalPermissionAlert() {
  const banner = $("permission-alert");
  const partialAccounts = state.accounts.filter((a) => (a.missingPermissions || []).length > 0);
  if (!partialAccounts.length) {
    banner.innerHTML = "";
    banner.classList.add("hidden");
    return;
  }
  const summary = partialAccounts
    .map((a) => `${a.handle}: ${a.missingPermissions.map((m) => m.label).join(", ")}`)
    .join(" · ");
  banner.classList.remove("hidden");
  banner.innerHTML = `
    <div>
      <strong>⚠️ Missing permissions on ${partialAccounts.length} account(s):</strong>
      <span>${escapeHtml(summary)}</span>
    </div>
    <button class="btn btn-secondary btn-xs" id="goto-fix-perms-btn" type="button">Review in Accounts</button>
  `;
  $("goto-fix-perms-btn")?.addEventListener("click", () => switchTab("accounts"));
}

function renderTemplatesSelect() {
  const sel = $("template-select");
  const current = sel.value;
  sel.innerHTML = `<option value="">Insert saved caption/hashtag template...</option>` +
    state.templates
      .map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`)
      .join("");
  if (state.templates.some((t) => t.id === current)) sel.value = current;
  $("delete-template-btn").classList.toggle("hidden", !sel.value);
}

async function loadSettingsAndReadiness() {
  const settings = await store.getSettings();
  state.settings = settings;

  $("set-yt-id").value = settings.youtubeClientId || "";
  $("set-ig-id").value = settings.instagramAppId || "";
  $("set-cld-name").value = settings.cloudinaryCloudName || "";
  $("set-cld-preset").value = settings.cloudinaryUploadPreset || "";
  $("set-twa-pkg").value = settings.twaPackageName || "app.creatorstudio.twa";
  $("set-twa-fps").value = (settings.twaSha256Fingerprints || []).join(", ");

  const appBase = new URL(".", location.href).href.replace(/\/$/, "");
  document.querySelectorAll(".origin-preview").forEach((el) => {
    el.textContent = location.origin;
  });
  document.querySelectorAll(".callback-preview").forEach((el) => {
    el.textContent = `${appBase}/oauth-callback.html`;
  });

  const isHttps = location.protocol === "https:";
  const hasFps = (settings.twaSha256Fingerprints || []).length > 0;
  const hasCrypto = Boolean(globalThis.crypto?.subtle);
  let assetlinksLive = false;
  try {
    const res = await fetch(`${location.origin}/.well-known/assetlinks.json`, { cache: "no-store" });
    assetlinksLive = res.ok;
  } catch {}
  if (!assetlinksLive) {
    try {
      const res = await fetch("./.well-known/assetlinks.json", { cache: "no-store" });
      assetlinksLive = res.ok;
    } catch {}
  }

  $("pwa-readiness-card").innerHTML = `
    <h3>Play Store &amp; App Readiness <span class="pill">v${APP_VERSION}</span></h3>
    <ul class="checklist">
      <li>${hasCrypto ? "🔒" : "⚠️"} Token Protection: ${hasCrypto ? "AES-GCM 256-bit on-device encryption active (isolated from ads &amp; backups)" : "Web Crypto unavailable"}</li>
      <li>${isHttps ? "✅" : "⚠️"} HTTPS Origin (required for Play Store TWA &amp; OAuth): <code>${escapeHtml(appBase)}</code></li>
      <li>✅ Web App Manifest: <a href="./manifest.webmanifest" target="_blank">manifest.webmanifest</a></li>
      <li>✅ Offline Service Worker: <a href="./sw.js" target="_blank">sw.js</a></li>
      <li>${assetlinksLive && hasFps ? "✅" : "⚠️"} Asset Links: <a href="./.well-known/assetlinks.json" target="_blank">.well-known/assetlinks.json</a> ${hasFps ? "" : "(for Play Store fullscreen, also host at domain root /.well-known/assetlinks.json)"}</li>
      <li>${getEffectiveClientId("youtube", settings) ? "✅" : "ℹ️"} YouTube OAuth: ${getEffectiveClientId("youtube", settings) ? "Configured" : "Add Client ID below or on Connect"}</li>
      ${ENABLE_INSTAGRAM ? `<li>${getEffectiveClientId("instagram", settings) ? "✅" : "ℹ️"} Instagram OAuth: ${getEffectiveClientId("instagram", settings) ? "Configured" : "Add Meta App ID below or on Connect"}</li>` : ""}
    </ul>
  `;

  await renderNonInvasiveAd($("ad-slot-queue"));
}

function renderPaginationHtml(scope, page, totalPages, totalItems) {
  if (totalPages <= 1) return "";
  return `
    <div class="pagination-bar" data-page-scope="${scope}">
      <button class="btn btn-secondary btn-xs" data-page-nav="${scope}:${page - 1}" type="button" ${page <= 1 ? "disabled" : ""}>Previous</button>
      <span class="muted">Page ${page} of ${totalPages} (${totalItems} items)</span>
      <button class="btn btn-secondary btn-xs" data-page-nav="${scope}:${page + 1}" type="button" ${page >= totalPages ? "disabled" : ""}>Next</button>
    </div>
  `;
}

function renderQueue() {
  const root = $("queue-list");
  const filter = state.postStatusFilter;
  const scoped = filterPostsByAccount(state.posts, state.activeAccountId);
  const items = scoped.filter((p) => !filter || p.targets.some((t) => t.status === filter));

  if (!items.length) {
    root.innerHTML = `<div class="panel-card muted">No scheduled posts yet. Open <strong>Create</strong> to schedule on YouTube &amp; Instagram.</div>`;
    return;
  }

  const paged = paginateList(items, state.queuePage, PAGE_SIZE);
  state.queuePage = paged.page;

  root.innerHTML =
    paged.items
      .map((p) => {
        const when = new Date(p.scheduledAt).toLocaleString();
        const targetBadges = p.targets
          .map((t) => {
            const platClass = t.platform === "youtube" ? "pill-yt" : "pill-ig";
            const statClass =
              t.status === "published" ? "pill-ok" : t.status === "failed" ? "pill-err" : "pill-warn";
            const link = t.remoteUrl
              ? ` · <a href="${escapeHtml(t.remoteUrl)}" target="_blank">View</a>`
              : "";
            const err = t.errorMessage ? ` title="${escapeHtml(t.errorMessage)}"` : "";
            return `<span class="pill ${platClass}"${err}>${escapeHtml(t.platform.toUpperCase())} ${escapeHtml(t.accountHandle)} · <strong class="${statClass}">${escapeHtml(t.status)}</strong>${link}</span>`;
          })
          .join("");

        const canPublish = p.targets.some((t) => t.status === "scheduled" || t.status === "failed");
        return `
        <article class="post-card">
          <div class="card-top">
            <div>
              <strong>${escapeHtml(p.title)}</strong>
              <div class="muted">${escapeHtml(p.contentKind)} · ${escapeHtml(p.visibility)} · Scheduled: ${escapeHtml(when)}</div>
            </div>
            <div class="badges">
              ${canPublish ? `<button class="btn btn-primary btn-xs" data-publish-id="${escapeHtml(p.id)}" type="button">Publish Now</button>` : ""}
              <button class="btn btn-secondary btn-xs" data-duplicate-id="${escapeHtml(p.id)}" type="button">Duplicate</button>
              <button class="btn btn-secondary btn-xs" data-edit-id="${escapeHtml(p.id)}" type="button">Edit</button>
              <button class="btn btn-danger btn-xs" data-delete-post-id="${escapeHtml(p.id)}" type="button">Delete</button>
            </div>
          </div>
          ${p.caption ? `<p style="margin:0">${escapeHtml(p.caption)}</p>` : ""}
          <div class="target-pills">${targetBadges}</div>
        </article>
      `;
      })
      .join("") + renderPaginationHtml("queue", paged.page, paged.totalPages, paged.totalItems);
}

function renderCalendar() {
  const root = $("calendar-list");
  const scoped = filterPostsByAccount(state.posts, state.activeAccountId);
  if (!scoped.length) {
    root.innerHTML = `<div class="panel-card muted">Calendar is empty for this selection.</div>`;
    return;
  }
  const byDay = new Map();
  for (const p of scoped) {
    const day = new Date(p.scheduledAt).toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(p);
  }
  root.innerHTML = [...byDay.entries()]
    .map(
      ([day, posts]) => `
    <div class="panel-card">
      <h3 style="margin-top:0">${escapeHtml(day)}</h3>
      <div class="card-stack">
        ${posts
          .map((p) => {
            const time = new Date(p.scheduledAt).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            });
            return `<div style="display:flex;justify-content:space-between;gap:8px;align-items:center">
              <div><strong>${escapeHtml(time)}</strong> · ${escapeHtml(p.title)} <span class="muted">(${p.targets.length} account${p.targets.length === 1 ? "" : "s"})</span></div>
              <span class="pill">${escapeHtml(p.contentKind)}</span>
            </div>`;
          })
          .join("")}
      </div>
    </div>
  `
    )
    .join("");
}

function renderMetrics() {
  const accountId = state.activeAccountId || "all";
  const scopedAccounts =
    accountId === "all" ? state.accounts : state.accounts.filter((a) => a.id === accountId);
  const activeAccount = accountId === "all" ? null : scopedAccounts[0];

  $("metrics-scope-label").textContent = activeAccount
    ? `Viewing: ${activeAccount.displayName} (${activeAccount.handle})`
    : `Showing all ${state.accounts.length} connected account(s)`;

  const agg = aggregateAudienceMetrics(state.accounts, state.posts, accountId);
  $("metrics-summary-cards").innerHTML = `
    <div class="stat-card">
      <span class="stat-label">Audience</span>
      <strong class="stat-value">${escapeHtml(formatCompactNumber(agg.totalAudience))}</strong>
      <span class="stat-sub">${escapeHtml(formatCompactNumber(agg.youtubeSubscribers))} YT · ${escapeHtml(formatCompactNumber(agg.instagramFollowers))} IG</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">Total Channel Views</span>
      <strong class="stat-value">${escapeHtml(formatCompactNumber(agg.youtubeViews))}</strong>
      <span class="stat-sub">${agg.youtubeVideos} YouTube · ${agg.instagramPosts} IG</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">Engagement Rate</span>
      <strong class="stat-value accent-ok">${agg.engagementRate}%</strong>
      <span class="stat-sub">Likes + comments vs reach</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">Avg Views / Video</span>
      <strong class="stat-value">${escapeHtml(formatCompactNumber(agg.avgViewsPerItem))}</strong>
      <span class="stat-sub">Across ${agg.recentItemCount} recent item(s)</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">Tracked Likes</span>
      <strong class="stat-value">${escapeHtml(formatCompactNumber(agg.trackedLikes))}</strong>
      <span class="stat-sub">Recent + published content</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">Tracked Comments</span>
      <strong class="stat-value">${escapeHtml(formatCompactNumber(agg.trackedComments))}</strong>
      <span class="stat-sub">Recent + published content</span>
    </div>
  `;

  // Audience horizontal bar chart
  const audienceItems = scopedAccounts
    .map((a) => ({
      label: `${a.displayName} (${a.handle})`,
      value: Number(a.followerCount || 0),
      platform: a.platform,
      valueText: `${formatCompactNumber(a.followerCount)} ${a.platform === "youtube" ? "subs" : "followers"}`,
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);
  $("chart-audience").innerHTML = renderHorizontalBarList(audienceItems, {
    emptyText: "Connect an account and tap Sync Live Metrics.",
  });

  // Delivery breakdown donut
  $("chart-delivery").innerHTML = renderDonutStatusChart({
    scheduled: agg.scheduledCount,
    published: agg.publishedCount,
    failed: agg.failedCount,
  });

  // 7-day publishing cadence bar chart
  const cadence = buildSevenDayCadence(state.posts, accountId);
  $("chart-cadence").innerHTML = renderCadenceBarChart(cadence);

  // Top performing content bars
  const topContent = buildTopContentSeries(state.accounts, state.posts, accountId).map((item) => ({
    label: item.label,
    value: item.views > 0 ? item.views : item.engagement,
    platform: item.platform,
    valueText: `${formatCompactNumber(item.views)} views · ${formatCompactNumber(item.likes)} likes`,
  }));
  $("chart-top-content").innerHTML = renderHorizontalBarList(topContent, {
    emptyText: "Sync Live Metrics or publish posts to rank content.",
  });

  const accRoot = $("metrics-accounts-list");
  if (!scopedAccounts.length) {
    accRoot.innerHTML = `<div class="panel-card muted">Connect YouTube or Instagram accounts to view free channel &amp; profile metrics.</div>`;
  } else {
    accRoot.innerHTML = scopedAccounts
      .map((a) => {
        const audienceLabel = a.platform === "youtube" ? "subscribers" : "followers";
        const viewsLine =
          a.platform === "youtube" ? ` · ${formatCompactNumber(a.totalViews)} views` : "";
        const synced = a.lastSyncedAt
          ? `Synced ${new Date(a.lastSyncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
          : "Not synced yet";
        return `
          <div class="panel-card" style="margin-bottom:0">
            <div class="card-top">
              <div>
                <strong>${escapeHtml(a.displayName)}</strong> <span class="muted">${escapeHtml(a.handle)}</span>
                <div class="muted" style="margin-top:4px">
                  <strong>${escapeHtml(formatCompactNumber(a.followerCount))}</strong> ${audienceLabel} ·
                  <strong>${escapeHtml(formatCompactNumber(a.mediaCount))}</strong> ${a.platform === "youtube" ? "videos" : "posts"}${escapeHtml(viewsLine)}
                </div>
              </div>
              <div class="badges">
                <span class="pill ${a.platform === "youtube" ? "pill-yt" : "pill-ig"}">${escapeHtml(a.platform.toUpperCase())}</span>
                <span class="muted" style="font-size:0.76rem">${escapeHtml(synced)}</span>
              </div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  const postRoot = $("metrics-posts-list");
  const contentRows = [];
  for (const a of scopedAccounts) {
    for (const item of a.recentItems || []) {
      contentRows.push({
        title: item.title,
        subtitle: `${a.platform.toUpperCase()} ${a.handle}`,
        views: item.views || 0,
        likes: item.likes || 0,
        comments: item.comments || 0,
        url: item.url || "",
      });
    }
  }
  for (const p of filterPostsByAccount(state.posts, accountId)) {
    for (const t of p.targets || []) {
      if (t.status === "published") {
        const m = t.metrics || {};
        contentRows.push({
          title: p.title,
          subtitle: `${t.platform.toUpperCase()} ${t.accountHandle} (Scheduled)`,
          views: m.views || 0,
          likes: m.likes || 0,
          comments: m.comments || 0,
          url: t.remoteUrl || "",
        });
      }
    }
  }

  if (!contentRows.length) {
    postRoot.innerHTML = `<div class="panel-card muted">No recent or published content yet. Tap <strong>Sync Live Metrics</strong> to fetch your latest videos/posts.</div>`;
  } else {
    const pagedRows = paginateList(contentRows, state.metricsPage, PAGE_SIZE);
    state.metricsPage = pagedRows.page;
    postRoot.innerHTML =
      pagedRows.items
        .map(
          (row) => `
          <div class="panel-card content-row" style="margin-bottom:0">
            <div class="content-title" title="${escapeHtml(row.title)}">${escapeHtml(row.title)}</div>
            <div class="content-meta-row">
              <div class="muted">${escapeHtml(row.subtitle)}${row.url ? ` · <a href="${escapeHtml(row.url)}" target="_blank" rel="noopener">Open</a>` : ""}</div>
              <div class="badges">
                <span class="pill">${escapeHtml(formatCompactNumber(row.views))} views</span>
                <span class="pill pill-ok">${escapeHtml(formatCompactNumber(row.likes))} likes</span>
                <span class="pill">${escapeHtml(formatCompactNumber(row.comments))} comments</span>
              </div>
            </div>
          </div>
        `
        )
        .join("") +
      renderPaginationHtml("metrics", pagedRows.page, pagedRows.totalPages, pagedRows.totalItems);
  }
}

function renderAccounts() {
  const root = $("accounts-list");
  const q = state.accountSearch.toLowerCase();
  const list = state.accounts.filter((a) => {
    if (state.accountPlatformFilter && a.platform !== state.accountPlatformFilter) return false;
    if (q && !a.handle.toLowerCase().includes(q) && !a.displayName.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  if (!list.length) {
    root.innerHTML = `<div class="panel-card muted">No matching accounts. Tap Connect YouTube or Connect Instagram above.</div>`;
    return;
  }

  root.innerHTML = list
    .map((a) => {
      const expired = isTokenExpired(a);
      const missing = a.missingPermissions || [];
      const permBadge =
        a.authMode === "oauth"
          ? missing.length
            ? `<span class="pill pill-err">⚠️ Missing ${missing.length} permission(s)</span>`
            : `<span class="pill pill-ok">Permissions OK</span>`
          : "";
      const missingLine = missing.length
        ? `<div class="muted" style="color:#fda4af;margin-top:6px">Missing: ${escapeHtml(missing.map((m) => m.label || m.scope).join(", "))}</div>`
        : "";
      return `
      <article class="account-card">
        <div class="card-top">
          <div>
            <strong>${escapeHtml(a.displayName)}</strong> <span class="muted">${escapeHtml(a.handle)}</span>
            <div class="badges" style="margin-top:6px">
              <span class="pill ${a.platform === "youtube" ? "pill-yt" : "pill-ig"}">${escapeHtml(a.platform.toUpperCase())}</span>
              <span class="pill">${escapeHtml(a.authMode)}</span>
              <span class="pill ${a.active ? "pill-ok" : "pill-warn"}">${a.active ? "Active" : "Paused"}</span>
              ${a.hasToken ? `<span class="pill pill-ok">Encrypted</span>` : ""}
              ${permBadge}
              ${expired ? `<span class="pill pill-err">Token Expired</span>` : ""}
            </div>
            ${missingLine}
          </div>
          <div class="badges">
            ${missing.length ? `<button class="btn btn-primary btn-xs" data-fix-perm-platform="${escapeHtml(a.platform)}" type="button">Fix Permissions</button>` : ""}
            ${expired ? `<button class="btn btn-primary btn-xs" data-reconnect-platform="${escapeHtml(a.platform)}" type="button">Reconnect</button>` : ""}
            <button class="btn btn-secondary btn-xs" data-toggle-acc="${escapeHtml(a.id)}" data-next-active="${!a.active}" type="button">${a.active ? "Pause" : "Resume"}</button>
            <button class="btn btn-danger btn-xs" data-delete-acc="${escapeHtml(a.id)}" type="button">Disconnect</button>
          </div>
        </div>
      </article>
    `;
    })
    .join("");
}

function renderTargetPicker() {
  const root = $("target-picker");
  const q = state.targetSearch.toLowerCase();
  const visible = state.accounts.filter(
    (a) => !q || a.handle.toLowerCase().includes(q) || a.displayName.toLowerCase().includes(q)
  );

  if (!visible.length) {
    root.innerHTML = `<div class="muted">Connect at least one YouTube or Instagram account in the Accounts tab first.</div>`;
    updateComposePermissionWarning();
    return;
  }

  root.innerHTML = visible
    .map((a) => {
      const checked = state.selectedAccountIds.has(a.id);
      const missingCount = (a.missingPermissions || []).length;
      return `
      <label class="target-option ${checked ? "selected" : ""}">
        <input type="checkbox" value="${escapeHtml(a.id)}" ${checked ? "checked" : ""} />
        <div>
          <div style="font-weight:600;font-size:0.88rem">${escapeHtml(a.displayName)}</div>
          <div class="muted" style="font-size:0.76rem">${escapeHtml(a.platform.toUpperCase())} · ${escapeHtml(a.handle)}${missingCount ? ` · <span style="color:#fda4af">⚠️ Missing ${missingCount} permission(s)</span>` : ""}</div>
        </div>
      </label>
    `;
    })
    .join("");
  updateComposePermissionWarning();
}

function updateComposePermissionWarning() {
  const box = $("compose-perm-warning");
  const selectedWithMissing = state.accounts.filter(
    (a) => state.selectedAccountIds.has(a.id) && (a.missingPermissions || []).length > 0
  );
  if (!selectedWithMissing.length) {
    box.innerHTML = "";
    box.classList.add("hidden");
    return;
  }
  const details = selectedWithMissing
    .map((a) => `${a.handle} (${a.missingPermissions.map((m) => m.label).join(", ")})`)
    .join("; ");
  const firstPlat = selectedWithMissing[0].platform;
  box.classList.remove("hidden");
  box.innerHTML = `
    <div>
      <strong>⚠️ Missing permissions on selected target(s):</strong>
      <span>${escapeHtml(details)}</span>
    </div>
    <button class="btn btn-primary btn-xs" id="compose-fix-perm-btn" type="button">Grant Permissions</button>
  `;
  $("compose-fix-perm-btn")?.addEventListener("click", () => startOAuth(firstPlat, { rerequest: true }));
}

async function loadPostIntoCompose(postId, asDuplicate = false) {
  const post = state.posts.find((p) => p.id === postId);
  if (!post) return;
  $("edit-post-id").value = asDuplicate ? "" : post.id;
  $("compose-heading").textContent = asDuplicate ? "Duplicate & Schedule Post" : "Edit Scheduled Post";
  $("compose-reset-btn").classList.remove("hidden");
  $("save-schedule-btn").textContent = asDuplicate ? "Schedule Post" : "Save Changes";
  $("post-title").value = asDuplicate ? `${post.title} (Copy)` : post.title;
  $("post-caption").value = post.caption;
  $("post-kind").value = post.contentKind;
  $("post-visibility").value = post.visibility;
  $("post-tags").value = (post.tags || []).join(", ");
  $("post-media-asset-id").value = post.mediaAssetId || "";
  $("post-media-url").value = post.mediaUrl || "";
  $("post-scheduled-at").value = asDuplicate ? toLocalInputValue() : toLocalInputValue(post.scheduledAt);
  state.selectedAccountIds = new Set(post.targets.map((t) => t.accountId));
  clearMediaPreview();
  if (post.mediaAssetId) {
    const media = await store.getMediaBlob(post.mediaAssetId);
    if (media?.blob) showMediaPreview(media.blob, media.filename);
  }
  updateComposeCounters();
  renderTargetPicker();
  switchTab("compose");
}

function resetComposeForm() {
  $("compose-form").reset();
  $("edit-post-id").value = "";
  $("post-media-asset-id").value = "";
  $("upload-status").textContent = "";
  clearMediaPreview();
  $("compose-heading").textContent = "Schedule New Content";
  $("compose-reset-btn").classList.add("hidden");
  $("save-schedule-btn").textContent = "Schedule Post";
  try {
    const savedActive = localStorage.getItem("cs_active_account");
    if (savedActive) state.activeAccountId = savedActive;
  } catch {}

  $("post-scheduled-at").value = toLocalInputValue();
  state.selectedAccountIds.clear();
  updateComposeCounters();
  renderTargetPicker();
}

async function executeTargets(post, targetFilterFn, { useNativeYouTubeSchedule = false } = {}) {
  for (const target of post.targets) {
    if (!targetFilterFn(target)) continue;
    await store.updateTargetState(post.id, target.id, { status: "publishing", errorMessage: null });
    try {
      const outcome = await publishTarget(post, target, { useNativeYouTubeSchedule });
      await store.updateTargetState(post.id, target.id, {
        status: "published",
        publishedAt: new Date().toISOString(),
        remotePostId: outcome.remotePostId,
        remoteUrl: outcome.remoteUrl,
        errorMessage: null,
      });
    } catch (err) {
      await store.updateTargetState(post.id, target.id, {
        status: "failed",
        errorMessage: err.message,
      });
    }
  }
}

async function runForegroundScheduler() {
  if (state.schedulerBusy) return;
  state.schedulerBusy = true;
  try {
    const nowMs = Date.now();
    const posts = await store.listPosts();
    let touched = false;
    for (const post of posts) {
      const due = post.targets.filter(
        (t) => t.status === "scheduled" && new Date(t.scheduledAt).getTime() <= nowMs
      );
      if (!due.length) continue;
      touched = true;
      const dueIds = new Set(due.map((t) => t.id));
      await executeTargets(post, (t) => dueIds.has(t.id), { useNativeYouTubeSchedule: false });
    }
    if (touched) await refreshAll();
  } finally {
    state.schedulerBusy = false;
  }
}

async function submitPost(publishImmediately) {
  const editId = $("edit-post-id").value;
  const accountIds = [...state.selectedAccountIds];
  if (!accountIds.length) {
    showToast("Select at least one connected account", true);
    return;
  }
  const rawDt = $("post-scheduled-at").value;
  const scheduledAt = rawDt ? new Date(rawDt).toISOString() : new Date().toISOString();
  const tags = $("post-tags").value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const payload = {
    title: $("post-title").value.trim(),
    caption: $("post-caption").value,
    tags,
    contentKind: $("post-kind").value,
    visibility: $("post-visibility").value,
    mediaAssetId: $("post-media-asset-id").value || null,
    mediaUrl: $("post-media-url").value.trim() || null,
    scheduledAt,
    accountIds,
  };

  let post;
  if (editId) {
    post = await store.updatePost(editId, payload);
    showToast("Scheduled post updated");
  } else {
    post = await store.createPost(payload);
    showToast(publishImmediately ? "Publishing to selected accounts..." : "Content scheduled");
  }

  const useNativeYt = $("yt-native-schedule").checked && !publishImmediately;
  if (publishImmediately) {
    await executeTargets(post, () => true, { useNativeYouTubeSchedule: false });
  } else if (useNativeYt) {
    const ytOAuthIds = new Set();
    for (const t of post.targets) {
      const acc = await store.getAccount(t.accountId);
      if (acc?.platform === "youtube" && acc.authMode !== "sandbox") ytOAuthIds.add(t.id);
    }
    if (ytOAuthIds.size) {
      await executeTargets(post, (t) => ytOAuthIds.has(t.id), { useNativeYouTubeSchedule: true });
    }
  }

  resetComposeForm();
  await refreshAll();
  switchTab("queue");
}

let pendingOAuthModalContext = { platform: "youtube", opts: {} };

function openOAuthSetupModal(platform, opts = {}) {
  pendingOAuthModalContext = { platform, opts };
  const dlg = $("oauth-setup-dialog");
  const appBase = new URL(".", location.href).href.replace(/\/$/, "");
  const isYt = platform === "youtube";

  $("oauth-modal-title").textContent = isYt ? "Connect YouTube in Browser" : "Connect Instagram in Browser";
  $("oauth-modal-desc").textContent = isYt
    ? "Google requires a Web OAuth Client ID to open YouTube sign-in. Paste it once below to jump straight to Google authorization:"
    : "Meta requires a Facebook/Instagram App ID to open Instagram sign-in. Paste it once below to jump straight to Meta authorization:";
  $("oauth-modal-origin").textContent = location.origin;
  $("oauth-modal-redirect").textContent = `${appBase}/oauth-callback.html`;
  $("oauth-console-link").href = isYt
    ? "https://console.cloud.google.com/apis/credentials"
    : "https://developers.facebook.com/apps/";
  $("oauth-console-link").textContent = isYt ? "Open Google Cloud Console" : "Open Meta Developers";
  $("oauth-modal-label").textContent = isYt ? "Google OAuth Client ID *" : "Meta / Instagram App ID *";
  $("oauth-modal-client-id").placeholder = isYt ? "xxx.apps.googleusercontent.com" : "Meta App ID";
  $("oauth-modal-client-id").value = getEffectiveClientId(platform, state.settings || {});

  if (typeof dlg.showModal === "function") {
    dlg.showModal();
  } else {
    dlg.setAttribute("open", "open");
  }
  setTimeout(() => $("oauth-modal-client-id")?.focus(), 50);
}

function closeOAuthSetupModal() {
  const dlg = $("oauth-setup-dialog");
  if (typeof dlg.close === "function" && dlg.open) dlg.close();
  else dlg.removeAttribute("open");
}

function startOAuth(platform, opts = {}) {
  if (platform === "instagram" && !ENABLE_INSTAGRAM) {
    showToast("Instagram is currently disabled", true);
    return;
  }
  try {
    const appBase = new URL(".", location.href).href.replace(/\/$/, "");
    const url = buildOAuthPopupUrl(platform, state.settings || {}, appBase, opts);
    window.location.assign(url);
  } catch (err) {
    if (err instanceof MissingClientIdError) {
      openOAuthSetupModal(platform, opts);
      return;
    }
    showToast(err.message, true);
  }
}

async function handleOAuthPayload(payload) {
  if (payload.error) {
    showToast(payload.errorDescription || payload.error, true);
    return;
  }
  if (!payload.accessToken && payload.code) {
    showToast(
      "Meta returned an authorization code instead of a browser token. In Meta > Facebook Login for Business > Configurations, set Access Token to User access token and enable Client & Web OAuth login.",
      true
    );
    return;
  }
  try {
    const { accounts: linked, permissionReport } = await completeBrowserOAuth(payload);
    if (permissionReport?.missing?.length) {
      const missingText = permissionReport.missing.map((m) => m.label).join(", ");
      showToast(
        `Connected ${linked.length} ${payload.platform} account(s), but missing permissions: ${missingText}`,
        true
      );
    } else {
      showToast(`Connected ${linked.length} ${payload.platform} account(s) with all required permissions`);
    }
    await refreshAll();
  } catch (err) {
    showToast(err.message, true);
  }
}

function downloadTextFile(filename, content, mime = "application/json") {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

function wireEvents() {
  $("active-account-select").addEventListener("change", (e) => {
    state.activeAccountId = e.target.value || "all";
    state.queuePage = 1;
    state.metricsPage = 1;
    try {
      localStorage.setItem("cs_active_account", state.activeAccountId);
    } catch {}
    if (state.activeAccountId !== "all" && !$("edit-post-id").value) {
      state.selectedAccountIds = new Set([state.activeAccountId]);
      renderTargetPicker();
    }
    renderOverviewStats();
    renderQueue();
    renderCalendar();
    renderMetrics();
  });

  document.addEventListener("click", (e) => {
    const nav = e.target.dataset?.pageNav;
    if (!nav) return;
    const [scope, pageStr] = nav.split(":");
    const nextPage = Number(pageStr);
    if (scope === "queue") {
      state.queuePage = nextPage;
      renderQueue();
    } else if (scope === "metrics") {
      state.metricsPage = nextPage;
      renderMetrics();
    }
  });

  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll("[data-status]").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll("[data-status]").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.postStatusFilter = chip.dataset.status;
      state.queuePage = 1;
      renderQueue();
    });
  });

  $("export-csv-btn").addEventListener("click", () => {
    if (!state.posts.length) return showToast("No scheduled posts to export", true);
    downloadTextFile("creator-studio-schedule.csv", postsToCsv(state.posts), "text/csv;charset=utf-8");
    showToast("Schedule exported as CSV");
  });

  $("refresh-metrics-btn").addEventListener("click", async () => {
    const btn = $("refresh-metrics-btn");
    btn.disabled = true;
    btn.textContent = "Syncing...";
    try {
      const [accRes, postCount] = await Promise.all([
        refreshAllAccountMetrics(),
        refreshPublishedPostMetrics(),
      ]);
      await refreshAll();
      if (accRes.errors.length) {
        showToast(`Synced ${accRes.updated.length} account(s); ${accRes.errors[0]}`, true);
      } else {
        showToast(`Synced ${accRes.updated.length} account(s) & ${postCount} published post(s)`);
      }
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = "Sync Live Metrics";
    }
  });

  document.querySelectorAll("[data-acc-platform]").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll("[data-acc-platform]").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.accountPlatformFilter = chip.dataset.accPlatform;
      renderAccounts();
    });
  });

  $("accounts-search").addEventListener("input", (e) => {
    state.accountSearch = e.target.value;
    renderAccounts();
  });

  $("target-search").addEventListener("input", (e) => {
    state.targetSearch = e.target.value;
    renderTargetPicker();
  });

  $("target-picker").addEventListener("change", (e) => {
    if (e.target.type !== "checkbox") return;
    if (e.target.checked) state.selectedAccountIds.add(e.target.value);
    else state.selectedAccountIds.delete(e.target.value);
    renderTargetPicker();
  });

  $("sel-all-accounts").addEventListener("click", () => {
    state.accounts.forEach((a) => state.selectedAccountIds.add(a.id));
    renderTargetPicker();
  });
  $("sel-yt-accounts").addEventListener("click", () => {
    state.accounts.filter((a) => a.platform === "youtube").forEach((a) => state.selectedAccountIds.add(a.id));
    renderTargetPicker();
  });
  $("sel-ig-accounts").addEventListener("click", () => {
    state.accounts.filter((a) => a.platform === "instagram").forEach((a) => state.selectedAccountIds.add(a.id));
    renderTargetPicker();
  });
  $("sel-none-accounts").addEventListener("click", () => {
    state.selectedAccountIds.clear();
    renderTargetPicker();
  });

  $("post-title").addEventListener("input", updateComposeCounters);
  $("post-caption").addEventListener("input", updateComposeCounters);
  $("post-tags").addEventListener("input", updateComposeCounters);

  $("template-select").addEventListener("change", (e) => {
    $("delete-template-btn").classList.toggle("hidden", !e.target.value);
  });

  $("apply-template-btn").addEventListener("click", () => {
    const id = $("template-select").value;
    const tpl = state.templates.find((t) => t.id === id);
    if (!tpl) return showToast("Pick a saved template first", true);
    const curCap = $("post-caption").value.trim();
    $("post-caption").value = curCap ? `${curCap}\n\n${tpl.caption}` : tpl.caption;
    if (tpl.tags?.length) {
      const existingTags = $("post-tags").value.split(",").map((s) => s.trim()).filter(Boolean);
      const merged = [...new Set([...existingTags, ...tpl.tags])];
      $("post-tags").value = merged.join(", ");
    }
    updateComposeCounters();
    showToast(`Applied "${tpl.name}"`);
  });

  $("save-template-btn").addEventListener("click", async () => {
    const caption = $("post-caption").value;
    const tags = $("post-tags").value.split(",").map((s) => s.trim()).filter(Boolean);
    if (!caption.trim() && !tags.length) {
      return showToast("Write a caption or tags before saving a template", true);
    }
    const name = prompt("Template name (e.g. YouTube Tech Footer or Reels Tags):");
    if (!name || !name.trim()) return;
    await store.saveTemplate({ name: name.trim(), caption, tags });
    await refreshAll();
    showToast(`Saved template "${name.trim()}"`);
  });

  $("delete-template-btn").addEventListener("click", async () => {
    const id = $("template-select").value;
    if (!id) return;
    await store.deleteTemplate(id);
    await refreshAll();
    showToast("Template deleted");
  });

  document.querySelectorAll(".preset-time").forEach((btn) => {
    btn.addEventListener("click", () => {
      const hrs = Number(btn.dataset.hours || 1);
      $("post-scheduled-at").value = toLocalInputValue(new Date(Date.now() + hrs * 3600_000).toISOString());
    });
  });

  document.querySelectorAll(".preset-clock").forEach((btn) => {
    btn.addEventListener("click", () => {
      const days = Number(btn.dataset.days || 0);
      const hour = Number(btn.dataset.hour || 18);
      const d = new Date();
      d.setDate(d.getDate() + days);
      d.setHours(hour, 0, 0, 0);
      if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
      $("post-scheduled-at").value = toLocalInputValue(d.toISOString());
    });
  });

  $("media-file-input").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    $("upload-status").textContent = "Saving to device...";
    try {
      const saved = await store.saveMedia(file);
      $("post-media-asset-id").value = saved.id;
      $("upload-status").textContent = `Attached: ${saved.filename}`;
      showMediaPreview(file, saved.filename);
      showToast("Media attached locally");
    } catch (err) {
      $("upload-status").textContent = "";
      showToast(err.message, true);
    }
  });

  $("compose-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await submitPost(false);
    } catch (err) {
      showToast(err.message, true);
    }
  });
  $("publish-now-compose-btn").addEventListener("click", async () => {
    try {
      await submitPost(true);
    } catch (err) {
      showToast(err.message, true);
    }
  });
  $("compose-reset-btn").addEventListener("click", resetComposeForm);

  $("queue-list").addEventListener("click", async (e) => {
    const pubId = e.target.dataset.publishId;
    const dupId = e.target.dataset.duplicateId;
    const editId = e.target.dataset.editId;
    const delId = e.target.dataset.deletePostId;
    try {
      if (pubId) {
        const post = await store.getPost(pubId);
        if (post) {
          await executeTargets(post, (t) => t.status === "scheduled" || t.status === "failed");
          await refreshAll();
          showToast("Publish completed");
        }
      } else if (dupId) {
        await loadPostIntoCompose(dupId, true);
      } else if (editId) {
        await loadPostIntoCompose(editId, false);
      } else if (delId) {
        await store.deletePost(delId);
        showToast("Deleted scheduled post");
        await refreshAll();
      }
    } catch (err) {
      showToast(err.message, true);
    }
  });

  $("accounts-list").addEventListener("click", async (e) => {
    const toggleId = e.target.dataset.toggleAcc;
    const delId = e.target.dataset.deleteAcc;
    const reconnectPlat = e.target.dataset.reconnectPlatform;
    const fixPermPlat = e.target.dataset.fixPermPlatform;
    try {
      if (fixPermPlat) {
        startOAuth(fixPermPlat, { rerequest: true });
      } else if (reconnectPlat) {
        startOAuth(reconnectPlat);
      } else if (toggleId) {
        const active = e.target.dataset.nextActive === "true";
        await store.setAccountActive(toggleId, active);
        await refreshAll();
      } else if (delId) {
        await store.deleteAccount(delId);
        state.selectedAccountIds.delete(delId);
        showToast("Account disconnected");
        await refreshAll();
      }
    } catch (err) {
      showToast(err.message, true);
    }
  });

  $("manual-account-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const token = $("acc-token").value.trim();
      await store.upsertAccount({
        platform: $("acc-platform").value,
        handle: $("acc-handle").value.trim(),
        displayName: $("acc-display").value.trim() || null,
        accessToken: token,
        authMode: token ? "token" : "sandbox",
      });
      $("manual-account-form").reset();
      showToast("Account connected");
      await refreshAll();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  $("oauth-yt-btn").addEventListener("click", () => startOAuth("youtube"));
  $("oauth-ig-btn").addEventListener("click", () => startOAuth("instagram"));

  $("oauth-modal-close").addEventListener("click", closeOAuthSetupModal);
  $("oauth-copy-redirect").addEventListener("click", async () => {
    const uri = $("oauth-modal-redirect").textContent;
    try {
      await navigator.clipboard.writeText(uri);
      showToast("Redirect URI copied");
    } catch {
      showToast(uri);
    }
  });
  $("oauth-setup-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const val = $("oauth-modal-client-id").value.trim();
    if (!val) return;
    const { platform, opts } = pendingOAuthModalContext;
    const patch = platform === "youtube" ? { youtubeClientId: val } : { instagramAppId: val };
    state.settings = await store.saveSettings(patch);
    $("set-yt-id").value = state.settings.youtubeClientId || "";
    $("set-ig-id").value = state.settings.instagramAppId || "";
    closeOAuthSetupModal();
    startOAuth(platform, opts);
  });

  $("settings-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const fps = $("set-twa-fps").value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await store.saveSettings({
        youtubeClientId: $("set-yt-id").value.trim(),
        instagramAppId: $("set-ig-id").value.trim(),
        cloudinaryCloudName: $("set-cld-name").value.trim(),
        cloudinaryUploadPreset: $("set-cld-preset").value.trim(),
        twaPackageName: $("set-twa-pkg").value.trim() || "app.creatorstudio.twa",
        twaSha256Fingerprints: fps,
      });
      showToast("Configuration saved on-device");
      await loadSettingsAndReadiness();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  $("download-assetlinks-btn").addEventListener("click", async () => {
    const s = await store.getSettings();
    const fps = s.twaSha256Fingerprints?.length
      ? s.twaSha256Fingerprints
      : ["REPLACE_WITH_PLAY_APP_SIGNING_SHA256_FINGERPRINT"];
    downloadTextFile(
      "assetlinks.json",
      JSON.stringify(
        [
          {
            relation: ["delegate_permission/common.handle_all_urls"],
            target: {
              namespace: "android_app",
              package_name: s.twaPackageName || "app.creatorstudio.twa",
              sha256_cert_fingerprints: fps,
            },
          },
        ],
        null,
        2
      )
    );
    showToast("Downloaded assetlinks.json — place at domain root /.well-known/");
  });

  $("export-backup-btn").addEventListener("click", async () => {
    const [accounts, posts, templates, settings] = await Promise.all([
      store.listAccounts(),
      store.listPosts(),
      store.listTemplates(),
      store.getSettings(),
    ]);
    downloadTextFile(
      "creator-studio-backup.json",
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          accounts: sanitizeAccountsForExport(accounts),
          posts,
          templates,
          settings,
        },
        null,
        2
      )
    );
    showToast("Safe backup exported (tokens excluded)");
  });

  $("import-backup-input").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      for (const acc of data.accounts || []) {
        await store.upsertAccount({ ...acc, accessToken: "" });
      }
      for (const tpl of data.templates || []) {
        await store.saveTemplate(tpl);
      }
      if (data.settings) await store.saveSettings(data.settings);
      for (const p of data.posts || []) {
        try {
          await store.createPost({
            ...p,
            accountIds: (p.targets || []).map((t) => t.accountId),
          });
        } catch {}
      }
      await Promise.all([refreshAll(), loadSettingsAndReadiness()]);
      showToast("Backup imported (reconnect OAuth accounts if needed)");
    } catch (err) {
      showToast(`Invalid backup file: ${err.message}`, true);
    } finally {
      e.target.value = "";
    }
  });

  window.addEventListener("message", (ev) => {
    if (ev.origin !== location.origin) return;
    if (ev.data?.type === "cs-oauth-callback") handleOAuthPayload(ev.data);
  });

  const triggerInstallPrompt = async () => {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    $("install-btn").classList.add("hidden");
    $("install-banner").classList.add("hidden");
  };

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    $("install-btn").classList.remove("hidden");
    if (!localStorage.getItem("cs_install_dismissed")) {
      $("install-banner").classList.remove("hidden");
    }
  });

  $("install-btn").addEventListener("click", triggerInstallPrompt);
  $("banner-install-btn").addEventListener("click", triggerInstallPrompt);
  $("banner-dismiss-btn").addEventListener("click", () => {
    $("install-banner").classList.add("hidden");
    try {
      localStorage.setItem("cs_install_dismissed", "1");
    } catch {}
  });

  $("update-btn").addEventListener("click", () => {
    if (state.waitingWorker) {
      state.waitingWorker.postMessage({ type: "SKIP_WAITING" });
    }
  });

  $("check-update-btn").addEventListener("click", async () => {
    try {
      const updated = await checkRemoteVersionAndUpdate(true);
      if (!updated && state.swRegistration) {
        await state.swRegistration.update();
        if (state.swRegistration.waiting) {
          promptAppUpdate(state.swRegistration.waiting);
        } else if (!state.swRegistration.installing) {
          showToast(`You are on the latest version (v${APP_VERSION})`);
        }
      } else if (!updated && !state.swRegistration) {
        showToast(`You are on v${APP_VERSION}`);
      }
    } catch (err) {
      showToast(err.message, true);
    }
  });

  window.addEventListener("online", () => $("offline-pill").classList.add("hidden"));
  window.addEventListener("offline", () => $("offline-pill").classList.remove("hidden"));
}

function hasUnsavedComposeDraft() {
  return Boolean($("post-title")?.value.trim() || $("post-caption")?.value.trim());
}

function promptAppUpdate(worker) {
  state.waitingWorker = worker;
  if (!state.schedulerBusy && !hasUnsavedComposeDraft()) {
    worker.postMessage({ type: "SKIP_WAITING" });
    return;
  }
  $("update-btn").classList.remove("hidden");
  showToast("New app update ready — tap Update App");
}

async function checkRemoteVersionAndUpdate(manual = false) {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return false;
    const data = await res.json();
    if (!data?.version || data.version === APP_VERSION) return false;

    if (state.swRegistration) {
      await state.swRegistration.update().catch(() => {});
      if (state.swRegistration.waiting) {
        promptAppUpdate(state.swRegistration.waiting);
        return true;
      }
    }
    if (!state.schedulerBusy && !hasUnsavedComposeDraft()) {
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      location.reload();
      return true;
    }
    $("update-btn").classList.remove("hidden");
    showToast(`Update v${data.version} available — tap Update App`);
    return true;
  } catch (err) {
    if (manual) throw err;
    return false;
  }
}

function registerUpdatableServiceWorker() {
  if (!("serviceWorker" in navigator)) return;

  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading) return;
    if (state.schedulerBusy || hasUnsavedComposeDraft()) {
      $("update-btn").classList.remove("hidden");
      showToast("Update ready — tap Update App when finished");
      return;
    }
    reloading = true;
    location.reload();
  });

  navigator.serviceWorker
    .register("./sw.js", { updateViaCache: "none" })
    .then((reg) => {
      state.swRegistration = reg;
      reg.update().catch(() => {});
      checkRemoteVersionAndUpdate(false);
      if (reg.waiting) promptAppUpdate(reg.waiting);

      reg.addEventListener("updatefound", () => {
        const nextWorker = reg.installing;
        if (!nextWorker) return;
        nextWorker.addEventListener("statechange", () => {
          if (nextWorker.state === "installed" && navigator.serviceWorker.controller) {
            promptAppUpdate(nextWorker);
          }
        });
      });

      const triggerUpdateCheck = () => {
        reg.update().catch(() => {});
        checkRemoteVersionAndUpdate(false);
      };
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") triggerUpdateCheck();
      });
      window.addEventListener("focus", triggerUpdateCheck);
      window.addEventListener("online", triggerUpdateCheck);
      setInterval(triggerUpdateCheck, 3 * 60_000);
    })
    .catch(() => {});
}

async function init() {
  registerUpdatableServiceWorker();
  if (!navigator.onLine) $("offline-pill").classList.remove("hidden");

  try {
    const savedActive = localStorage.getItem("cs_active_account");
    if (savedActive) state.activeAccountId = savedActive;
  } catch {}

  $("post-scheduled-at").value = toLocalInputValue();
  wireEvents();
  updateComposeCounters();

  const pendingOAuth = localStorage.getItem("cs_oauth_pending") || sessionStorage.getItem("cs_oauth_pending");
  if (pendingOAuth) {
    localStorage.removeItem("cs_oauth_pending");
    sessionStorage.removeItem("cs_oauth_pending");
    try {
      await handleOAuthPayload(JSON.parse(pendingOAuth));
    } catch {}
  }

  const hashTab = location.hash.replace("#", "");
  if (["queue", "compose", "calendar", "metrics", "accounts", "settings"].includes(hashTab)) {
    switchTab(hashTab);
  }

  await Promise.all([refreshAll(), loadSettingsAndReadiness()]);
  setInterval(runForegroundScheduler, 10_000);
}

init().catch((err) => showToast(err.message, true));
