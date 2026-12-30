const pendingDownloads = new Set();

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("'", "&#039;");
}

export function downloadButtonAttributes(key, { disabled = false } = {}) {
  const pending = pendingDownloads.has(key);
  return `data-download-key="${escapeHtml(key)}"`
    + (disabled ? ' data-download-disabled="true"' : "")
    + (pending ? ' aria-busy="true"' : "") + (disabled || pending ? " disabled" : "");
}

// The content is supplied by the caller as trusted, already escaped markup.
export function downloadButtonContent(key, content, progressLabel = "Baixando…") {
  const pending = pendingDownloads.has(key);
  return `<span data-download-content${pending ? " hidden" : ""}>${content}</span>`
    + `<span class="download-button-progress" data-download-progress${pending ? "" : " hidden"}>`
    + `<span class="ds-spinner" aria-hidden="true"></span>${escapeHtml(progressLabel)}</span>`;
}

function syncDownloadButtons(document, key) {
  for (const button of document.querySelectorAll("[data-download-key]")) {
    if (button.dataset.downloadKey !== key) continue;
    const pending = pendingDownloads.has(key);
    button.disabled = pending || button.dataset.downloadDisabled === "true";
    if (pending) button.setAttribute("aria-busy", "true");
    else button.removeAttribute("aria-busy");
    button.querySelector("[data-download-content]").hidden = pending;
    button.querySelector("[data-download-progress]").hidden = !pending;
  }
}

export async function runButtonDownload(button, operation) {
  const key = button?.dataset.downloadKey;
  if (!key || button.disabled || pendingDownloads.has(key)) return;
  pendingDownloads.add(key);
  syncDownloadButtons(button.ownerDocument, key);
  try {
    return await operation();
  } finally {
    pendingDownloads.delete(key);
    syncDownloadButtons(button.ownerDocument, key);
  }
}
