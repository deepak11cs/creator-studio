// App Publisher Google AdSense configuration (owned by app publisher, not end-users)
export const ADSENSE_CONFIG = {
  clientId: "ca-pub-6161296660996591",
  slotId: "", // Add your Display Ad Unit Slot ID (e.g. "1234567890") for the Queue banner
};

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
 * Renders the app publisher's non-invasive AdSense banner below the Queue feed.
 * Reads only ADSENSE_CONFIG — never accesses accounts, tokens, or posts.
 */
export async function renderNonInvasiveAd(container, config = ADSENSE_CONFIG) {
  if (!container) return;

  const clientId = String(config?.clientId || "").trim();
  const slotId = String(config?.slotId || "").trim();

  if (!isValidAdSenseClient(clientId) || !isValidAdSlot(slotId)) {
    container.innerHTML = "";
    container.classList.add("hidden");
    return;
  }

  container.classList.remove("hidden");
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
