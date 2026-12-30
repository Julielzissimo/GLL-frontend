import { downloadButtonAttributes, downloadButtonContent, runButtonDownload } from "../../web/download-button.js";

export default {
  title: "Components/Download button",
  tags: ["autodocs"],
};

export const IndependentDownloads = {
  render: () => {
    const container = document.createElement("div");
    container.className = "attachment-list";
    container.innerHTML = ["Anexo A.pdf", "Anexo B.pdf"].map((name, index) => {
      const key = `story:${index}`;
      return `<div class="attachment-panel"><span><strong>${name}</strong><small>Arquivo de exemplo</small></span>`
        + `<button class="quiet-action compact-action" type="button" ${downloadButtonAttributes(key)}>${downloadButtonContent(key, "Baixar")}</button></div>`;
    }).join("");
    container.addEventListener("click", (event) => {
      const button = event.target.closest("[data-download-key]");
      if (button) void runButtonDownload(button, () => new Promise((resolve) => setTimeout(resolve, 2500)));
    });
    return container;
  },
};
