import { store } from "./db.js";
import { isTokenExpired } from "./oauth.js";

function normalizePlaylistLinks({
	playlistUrl = "",
	playlistTitle = "",
	playlists = [],
} = {}) {
	const links = [];
	const push = (id, title, url) => {
		const cleanId = String(id || "").trim();
		const cleanUrl =
			String(url || "").trim() ||
			(cleanId ? `https://www.youtube.com/playlist?list=${cleanId}` : "");
		if (!cleanUrl) return;
		if (links.some((l) => l.url === cleanUrl)) return;
		links.push({
			id: cleanId,
			title: String(title || "Series Playlist").trim() || "Series Playlist",
			url: cleanUrl,
		});
	};
	for (const pl of playlists || []) {
		if (typeof pl === "string") push(extractPlaylistId(pl) || pl, "", "");
		else if (pl) push(pl.id, pl.title, pl.url);
	}
	if (playlistUrl || playlistTitle) push("", playlistTitle, playlistUrl);
	return links;
}

export function buildHashtagCaption(
	caption,
	tags = [],
	{ playlistUrl = "", playlistTitle = "", playlists = [] } = {},
) {
	let body = String(caption || "").trim();
	const links = normalizePlaylistLinks({
		playlistUrl,
		playlistTitle,
		playlists,
	});
	const missing = links.filter((pl) => !body.includes(pl.url));
	if (missing.length) {
		const header =
			links.length > 1
				? "Watch the full playlists:"
				: "Watch the full playlist:";
		const block = `${header}\n${missing.map((pl) => `• ${pl.title}: ${pl.url}`).join("\n")}`;
		body = body ? `${body}\n\n${block}` : block;
	}

	const lowerBody = body.toLowerCase();
	const cleanTags = [
		...new Set(
			(tags || [])
				.map((t) => String(t).trim().replace(/^#+/, "").replace(/\s+/g, ""))
				.filter((t) => t.length >= 2)
				.map((t) => `#${t}`)
				.filter((h) => !lowerBody.includes(h.toLowerCase())),
		),
	].slice(0, 5);

	if (!cleanTags.length) return body;
	if (!body) return cleanTags.join(" ");
	return `${body}\n\n${cleanTags.join(" ")}`;
}

export function collectPostPlaylistIds(post = {}) {
	const ids = [];
	const push = (raw) => {
		const token = String(raw || "").trim();
		if (!token) return;
		const id = extractPlaylistId(token) || token;
		if (id && !ids.includes(id)) ids.push(id);
	};
	for (const id of post.playlistIds || []) push(id);
	for (const pl of post.playlists || [])
		push(typeof pl === "string" ? pl : pl?.id || pl?.url);
	push(post.playlistId);
	push(post.playlistUrl);
	return ids;
}

export function buildYouTubeMetadata(post, useNativePublishAt) {
	const schedMs = new Date(post.scheduledAt).getTime();
	const futureSchedule = useNativePublishAt && schedMs > Date.now() + 60_000;
	const playlistIds = collectPostPlaylistIds(post);
	const playlists =
		Array.isArray(post.playlists) && post.playlists.length
			? post.playlists
			: playlistIds.map((id, idx) => ({
					id,
					title:
						idx === 0
							? post.playlistTitle || "Series Playlist"
							: "Series Playlist",
					url: `https://www.youtube.com/playlist?list=${id}`,
				}));
	const legacyUrl =
		post.playlistUrl ||
		(post.playlistId
			? `https://www.youtube.com/playlist?list=${post.playlistId}`
			: "");

	return {
		snippet: {
			title: post.title,
			description: buildHashtagCaption(post.caption, post.tags, {
				playlistUrl: legacyUrl,
				playlistTitle: post.playlistTitle || "",
				playlists,
			}),
			tags: (post.tags || [])
				.map((t) => String(t).replace(/^#+/, "").trim())
				.filter(Boolean),
			categoryId: String(post.categoryId || "27"),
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

function dataUrlToBlob(dataUrl) {
	const match = String(dataUrl || "").match(/^data:([^;]+);base64,(.+)$/);
	if (!match) return null;
	const mime = match[1];
	const bin = atob(match[2]);
	const bytes = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
	return { blob: new Blob([bytes], { type: mime }), mime };
}

async function waitForVideoProcessing(
	videoId,
	accessToken,
	{ timeoutMs = 120_000, pollIntervalMs = 4_000 } = {},
) {
	const deadline = Date.now() + timeoutMs;
	while (true) {
		try {
			const res = await fetch(
				`https://www.googleapis.com/youtube/v3/videos?part=processingDetails&id=${encodeURIComponent(videoId)}`,
				{ headers: { Authorization: `Bearer ${accessToken}` } },
			);
			if (res.ok) {
				const data = await res.json();
				const status = data.items?.[0]?.processingDetails?.processingStatus;
				if (
					status === "succeeded" ||
					status === "failed" ||
					status === "terminated"
				) {
					return status;
				}
			}
		} catch {}
		if (Date.now() >= deadline) return "timeout";
		await new Promise((r) => setTimeout(r, pollIntervalMs));
	}
}

export function isRetryableThumbnailFailure(status, reason = "", message = "") {
	if (status === 429 || status === 404 || status >= 500) return true;
	if (
		reason === "rateLimitExceeded" ||
		reason === "backendError" ||
		reason === "videoNotFound"
	) {
		return true;
	}
	return (
		status === 400 &&
		/processing|not\s+finished|not\s+ready|try\s+again|precondition/i.test(
			String(message || ""),
		)
	);
}

function formatThumbnailWarning(status, message, reason = "") {
	if (status === 403) {
		if (reason === "quotaExceeded") {
			return "Custom thumbnail skipped: YouTube API quota exceeded";
		}
		if (reason === "rateLimitExceeded") {
			return "Custom thumbnail skipped: YouTube rate limit exceeded — try again later";
		}
		const msg = message || "YouTube forbade thumbnail upload (403)";
		if (/thumbnail|not allowed|verified|verify|phone/i.test(msg)) {
			return `Custom thumbnail skipped: ${msg} (verify channel phone at youtube.com/verify to enable API thumbnails)`;
		}
		return `Custom thumbnail skipped: ${msg}`;
	}
	return `Custom thumbnail upload warning: ${message || `HTTP ${status}`}`;
}

async function uploadThumbnailWithRetry(
	videoId,
	parsed,
	accessToken,
	{ maxAttempts = 4, retryDelayMs = 3_000 } = {},
) {
	let warning = "";
	for (let attempt = 1; attempt <= maxAttempts; attempt++) {
		try {
			const res = await fetch(
				`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}`,
				{
					method: "POST",
					headers: {
						Authorization: `Bearer ${accessToken}`,
						"Content-Type": parsed.mime,
					},
					body: parsed.blob,
				},
			);
			if (res.ok) return { ok: true, warning: "" };
			const errData = await res.json().catch(() => ({}));
			const err = errData?.error;
			const msg = err?.message || `HTTP ${res.status}`;
			const reason = err?.errors?.[0]?.reason || "";
			warning = formatThumbnailWarning(res.status, msg, reason);
			if (
				!isRetryableThumbnailFailure(res.status, reason, msg) ||
				attempt === maxAttempts
			) {
				break;
			}
		} catch (err) {
			warning = `Custom thumbnail skipped: ${err.message}`;
			if (attempt === maxAttempts) break;
		}
		await new Promise((r) => setTimeout(r, retryDelayMs * attempt));
	}
	return { ok: false, warning };
}

async function uploadYouTubeThumbnail(
	videoId,
	thumbnailDataUrl,
	accessToken,
	{
		waitForProcessing = false,
		processingTimeoutMs = 120_000,
		processingPollIntervalMs = 4_000,
		maxAttempts = 4,
	} = {},
) {
	const parsed = dataUrlToBlob(thumbnailDataUrl);
	if (!parsed) return { ok: false, warning: "" };
	if (waitForProcessing) {
		const status = await waitForVideoProcessing(videoId, accessToken, {
			timeoutMs: processingTimeoutMs,
			pollIntervalMs: processingPollIntervalMs,
		});
		if (status === "failed" || status === "terminated") {
			return {
				ok: false,
				warning: `Custom thumbnail skipped: video processing ${status}`,
			};
		}
	}
	return uploadThumbnailWithRetry(videoId, parsed, accessToken, {
		maxAttempts,
	});
}

async function addVideoToYouTubePlaylist(videoId, playlistId, accessToken) {
	const cleanId = String(playlistId || "").trim();
	if (!cleanId) return { ok: false, warning: "" };
	try {
		const res = await fetch(
			"https://www.googleapis.com/youtube/v3/playlistItems?part=snippet",
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${accessToken}`,
					"Content-Type": "application/json; charset=UTF-8",
				},
				body: JSON.stringify({
					snippet: {
						playlistId: cleanId,
						resourceId: { kind: "youtube#video", videoId },
					},
				}),
			},
		);
		if (!res.ok) {
			const errData = await res.json().catch(() => ({}));
			return {
				ok: false,
				warning: errData?.error?.message || `Playlist add HTTP ${res.status}`,
			};
		}
		return { ok: true, warning: "" };
	} catch (err) {
		return { ok: false, warning: err.message };
	}
}

async function uploadYouTubeCaption(
	videoId,
	captionSrt,
	accessToken,
	language = "en",
) {
	const cleanSrt = String(captionSrt || "").trim();
	if (!cleanSrt) return { ok: false, warning: "" };
	const boundary = `cs_cap_${Date.now().toString(36)}`;
	const metadata = {
		snippet: {
			videoId,
			language,
			name: "English Captions",
			isDraft: false,
		},
	};
	const body =
		`--${boundary}\r\n` +
		`Content-Type: application/json; charset=UTF-8\r\n\r\n` +
		`${JSON.stringify(metadata)}\r\n` +
		`--${boundary}\r\n` +
		`Content-Type: application/x-subrip\r\n\r\n` +
		`${cleanSrt}\r\n` +
		`--${boundary}--`;

	try {
		const res = await fetch(
			"https://youtube.googleapis.com/upload/youtube/v3/captions?part=snippet",
			{
				method: "POST",
				headers: {
					Authorization: `Bearer ${accessToken}`,
					"Content-Type": `multipart/related; boundary=${boundary}`,
				},
				body,
			},
		);
		if (!res.ok) {
			const errData = await res.json().catch(() => ({}));
			return {
				ok: false,
				warning: `Caption upload skipped: ${errData?.error?.message || `HTTP ${res.status}`}`,
			};
		}
		return { ok: true, warning: "" };
	} catch (err) {
		return { ok: false, warning: `Caption upload skipped: ${err.message}` };
	}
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
	throw new Error(
		"YouTube upload requires an attached media file or media URL",
	);
}

async function postUploadAssets({
	videoId,
	thumbnailDataUrl = "",
	playlistIds = [],
	captionSrt = "",
	accessToken,
	waitForProcessing = false,
}) {
	const warnings = [];
	for (const pid of [...new Set((playlistIds || []).filter(Boolean))]) {
		const plRes = await addVideoToYouTubePlaylist(videoId, pid, accessToken);
		if (!plRes.ok && plRes.warning) warnings.push(plRes.warning);
	}
	if (captionSrt) {
		const capRes = await uploadYouTubeCaption(videoId, captionSrt, accessToken);
		if (!capRes.ok && capRes.warning) warnings.push(capRes.warning);
	}
	// Upload the thumbnail last: it may wait for video processing, and playlists/captions
	// shouldn't be delayed by that wait.
	if (thumbnailDataUrl) {
		const thumbRes = await uploadYouTubeThumbnail(
			videoId,
			thumbnailDataUrl,
			accessToken,
			{
				waitForProcessing,
			},
		);
		if (!thumbRes.ok && thumbRes.warning) warnings.push(thumbRes.warning);
	}
	return warnings;
}

export async function publishTarget(
	post,
	target,
	{ useNativeYouTubeSchedule = false } = {},
) {
	const account = await store.getAccountWithSecret(target.accountId);
	if (!account) throw new Error("Connected channel no longer exists");
	if (!account.active) throw new Error("Channel is paused");

	if (account.authMode === "oauth" && account.canPublish === false) {
		const missing = (account.missingPermissions || [])
			.map((m) => m.label || m.scope)
			.join(", ");
		throw new Error(
			`Missing required permission(s) for ${account.handle}: ${missing || "publish permission"}. Re-authorize this channel in Accounts.`,
		);
	}
	if (isTokenExpired(account)) {
		throw new Error(
			"Browser OAuth token expired — click Reconnect on this channel first",
		);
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
		},
	);
	if (!initRes.ok) {
		const errText = await initRes.text();
		throw new Error(`YouTube upload init failed: ${errText}`);
	}
	const uploadUrl = initRes.headers.get("Location");
	if (!uploadUrl)
		throw new Error("YouTube did not return a resumable upload Location");

	const putRes = await fetch(uploadUrl, {
		method: "PUT",
		headers: { "Content-Type": mimeType },
		body: blob,
	});
	const uploaded = await putRes.json();
	if (!putRes.ok || !uploaded.id) {
		throw new Error(uploaded?.error?.message || "YouTube video upload failed");
	}

	const warnings = await postUploadAssets({
		videoId: uploaded.id,
		thumbnailDataUrl: post.thumbnailDataUrl || "",
		playlistIds: collectPostPlaylistIds(post),
		captionSrt: post.captionSrt || "",
		accessToken: account.accessToken,
		waitForProcessing: true,
	});

	return {
		remotePostId: uploaded.id,
		remoteUrl: `https://youtube.com/watch?v=${uploaded.id}`,
		warning: warnings.join("; ") || null,
	};
}

export async function updateLiveYouTubeVideo({
	accountId,
	videoId,
	title,
	description,
	tags = [],
	categoryId = "27",
	thumbnailDataUrl = "",
	addPlaylistIds = [],
	captionSrt = "",
}) {
	const account = await store.getAccountWithSecret(accountId);
	if (!account) throw new Error("Connected channel no longer exists");
	if (isTokenExpired(account) || !account.accessToken) {
		throw new Error(
			"Google OAuth token expired — reconnect this channel first",
		);
	}

	const res = await fetch(
		"https://www.googleapis.com/youtube/v3/videos?part=snippet",
		{
			method: "PUT",
			headers: {
				Authorization: `Bearer ${account.accessToken}`,
				"Content-Type": "application/json; charset=UTF-8",
			},
			body: JSON.stringify({
				id: videoId,
				snippet: {
					title: String(title || "").trim(),
					description: String(description || ""),
					tags: (tags || [])
						.map((t) => String(t).replace(/^#+/, "").trim())
						.filter(Boolean),
					categoryId: String(categoryId || "27"),
				},
			}),
		},
	);
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new Error(
			data?.error?.message ||
				`YouTube video update failed (HTTP ${res.status})`,
		);
	}

	const warnings = await postUploadAssets({
		videoId,
		thumbnailDataUrl,
		playlistIds: addPlaylistIds,
		captionSrt,
		accessToken: account.accessToken,
	});

	return { ok: true, video: data, warning: warnings.join("; ") || null };
}

export function extractPlaylistId(raw) {
	const s = String(raw || "").trim();
	if (!s) return "";
	try {
		const url = new URL(s);
		return url.searchParams.get("list") || "";
	} catch {
		return /^[a-zA-Z0-9_-]{8,64}$/.test(s) ? s : "";
	}
}
