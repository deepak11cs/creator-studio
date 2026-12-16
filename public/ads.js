let loadedClientId = "";

export function isValidAdSenseClient(clientId) {
  return /^ca-pub-\d{10,20}$/.test(String(clientId || "").trim());
}

export function isValidAdSlot(slotId) {
  return /^\d{6,16}$/.test(String(slotId || "").trim());
}

function loadAdSenseScript(clientId) {
  if (loadedClientId === clientId) return Promise.resolve();
  return new Promise((resolve) => {
    const existing = document.querySelector("script[data-cs-adsense]");
    if (existing) existing.remove();

    const script = document.createElement("script");
    script.async = true;
    script.crossOrigin = "anonymous";
    script.dataset.csAdsense = clientId;
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
    script.onload = () => {
      loadedClientId = clientId;
      resolve();
    };
    script.onerror = () => resolve();
    document.head.appendChild(script);
  });
}

/**
 * Renders a single non-invasive, clearly labeled banner slot below the Queue feed.
 * Reads only public publisher/slot IDs — never accesses accounts, tokens, or posts.
 */
export async function renderNonInvasiveAd(container, settings) {
  if (!container) return;
  const enabled = settings?.adsEnabled !== false;
  if (!enabled) {
    container.innerHTML = "";
    container.classList.add("hidden");
    return;
  }

  const clientId = String(settings?.adsenseClientId || "").trim();
  const slotId = String(settings?.adsenseSlotId || "").trim();

  container.classList.remove("hidden");

  if (!isValidAdSenseClient(clientId) || !isValidAdSlot(slotId)) {
    container.innerHTML = `
      <div class="ad-card ad-placeholder">
        <div class="ad-head">
          <span class="ad-label">Sponsored</span>
          <span class="muted">Non-invasive ad space</span>
        </div>
        <div class="muted" style="font-size:0.8rem">
          Add your Google AdSense Publisher ID (<code>ca-pub-...</code>) &amp; Slot ID in <strong>Settings</strong> to activate live Google Ads.
        </div>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="ad-card">
      <div class="ad-head">
        <span class="ad-label">Sponsored</span>
      </div>
      <ins class="adsbygoogle"
           style="display:block;min-height:60px"
           data-ad-client="${clientId}"
           data-ad-slot="${slotId}"
           data-ad-format="horizontal"
           data-full-width-responsive="true"></ins>
    </div>
  `;

  await loadAdSenseScript(clientId);
  try {
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  } catch {}
}
