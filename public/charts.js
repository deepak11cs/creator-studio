import { formatCompactNumber } from "./metrics.js";

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderDonutStatusChart({ scheduled = 0, published = 0, failed = 0 }) {
  const total = scheduled + published + failed;
  if (!total) {
    return `<div class="muted" style="padding:18px 0;text-align:center">Schedule or publish content to see delivery breakdown.</div>`;
  }

  const r = 42;
  const c = 2 * Math.PI * r;
  const segs = [
    { label: "Published", value: published, color: "#22c55e" },
    { label: "Scheduled", value: scheduled, color: "#6366f1" },
    { label: "Failed", value: failed, color: "#f43f5e" },
  ].filter((s) => s.value > 0);

  let offset = 0;
  const circles = segs
    .map((s) => {
      const len = (s.value / total) * c;
      const dash = `${len.toFixed(2)} ${(c - len).toFixed(2)}`;
      const el = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${s.color}" stroke-width="14" stroke-dasharray="${dash}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 60 60)"/>`;
      offset += len;
      return el;
    })
    .join("");

  const legend = [
    { label: "Published", value: published, color: "#22c55e" },
    { label: "Scheduled", value: scheduled, color: "#6366f1" },
    { label: "Failed", value: failed, color: "#f43f5e" },
  ]
    .map(
      (s) => `
      <div class="legend-row">
        <span class="legend-dot" style="background:${s.color}"></span>
        <span>${s.label}</span>
        <strong>${s.value}</strong>
      </div>`
    )
    .join("");

  return `
    <div class="donut-wrap">
      <svg viewBox="0 0 120 120" width="120" height="120" aria-label="Delivery status breakdown">
        <circle cx="60" cy="60" r="${r}" fill="none" stroke="#1b2232" stroke-width="14"/>
        ${circles}
        <text x="60" y="57" text-anchor="middle" fill="#f1f5f9" font-size="18" font-weight="700">${total}</text>
        <text x="60" y="72" text-anchor="middle" fill="#94a3b8" font-size="9">TARGETS</text>
      </svg>
      <div class="legend-list">${legend}</div>
    </div>
  `;
}

export function renderCadenceBarChart(buckets = []) {
  const max = Math.max(1, ...buckets.map((b) => b.total));
  const bars = buckets
    .map((b, i) => {
      const x = 14 + i * 42;
      const maxH = 74;
      const totalH = Math.round((b.total / max) * maxH);
      const pubH = Math.round((b.published / max) * maxH);
      const schedH = Math.max(0, totalH - pubH);
      const ySched = 88 - totalH;
      const yPub = 88 - pubH;
      return `
        <g>
          <rect x="${x}" y="14" width="24" height="${maxH}" rx="5" fill="#1b2232" />
          ${schedH > 0 ? `<rect x="${x}" y="${ySched}" width="24" height="${schedH}" rx="4" fill="#6366f1" />` : ""}
          ${pubH > 0 ? `<rect x="${x}" y="${yPub}" width="24" height="${pubH}" rx="4" fill="#22c55e" />` : ""}
          <text x="${x + 12}" y="104" text-anchor="middle" fill="#94a3b8" font-size="10">${esc(b.label)}</text>
          ${b.total > 0 ? `<text x="${x + 12}" y="${Math.max(11, ySched - 4)}" text-anchor="middle" fill="#f1f5f9" font-size="10" font-weight="700">${b.total}</text>` : ""}
        </g>
      `;
    })
    .join("");

  return `
    <svg viewBox="0 0 310 112" width="100%" height="135" aria-label="7-day publishing cadence">
      ${bars}
    </svg>
  `;
}

export function renderHorizontalBarList(items = [], { emptyText = "No data yet" } = {}) {
  if (!items.length) {
    return `<div class="muted" style="padding:12px 0">${esc(emptyText)}</div>`;
  }
  const maxVal = Math.max(1, ...items.map((i) => i.value));
  return items
    .map((item) => {
      const pct = Math.max(4, Math.round((item.value / maxVal) * 100));
      const color = item.platform === "instagram" ? "#ec4899" : "#ef4444";
      return `
        <div class="hbar-item">
          <div class="hbar-head">
            <span class="hbar-title">${esc(item.label)}</span>
            <span class="muted">${esc(item.valueText || formatCompactNumber(item.value))}</span>
          </div>
          <div class="hbar-track">
            <div class="hbar-fill" style="width:${pct}%;background:${color}"></div>
          </div>
        </div>
      `;
    })
    .join("");
}
