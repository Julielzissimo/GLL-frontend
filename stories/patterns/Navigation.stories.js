import gllBrand from "../../web/assets/gll-brand.svg";
import gllMark from "../../web/assets/gll-mark.svg";

const icon = (name) => window.GLLDesignSystem.ICONS[name];

export default {
  title: "Patterns/Primary Navigation",
  tags: ["autodocs"],
};

const navigation = (active = "bids") => `
  <div class="navigation-story-shell" style="width: min(300px, 100%); height: 680px; overflow: hidden; border: 1px solid var(--color-border); border-radius: var(--radius-md);">
    <aside class="app-sidebar" aria-label="Navegação principal" style="position: relative; width: 100%; height: 100%; min-height: 0; box-sizing: border-box;">
      <div class="app-brand-row">
        <div class="app-logo" role="img" aria-label="LiciGestão">
          <img class="app-logo-image app-logo-image--full" src="${gllBrand}" alt="" aria-hidden="true" />
          <img class="app-logo-image app-logo-image--mark" src="${gllMark}" alt="" aria-hidden="true" />
        </div>
        <button class="mobile-nav-close" type="button" aria-label="Fechar menu"><span data-gll-icon="close" aria-hidden="true">${icon("close")}</span></button>
      </div>
      <div class="workspace-summary" aria-label="Espaço de trabalho">
        <span class="workspace-avatar" aria-hidden="true">LS</span>
        <span class="workspace-copy"><small>ESPAÇO DE TRABALHO</small><strong>LSMS Suprimentos</strong></span>
      </div>
      <nav class="app-nav" aria-label="Áreas do GLL">
        <div class="nav-section">
          <span class="nav-section-label">ÁREA DE TRABALHO</span>
          <button class="nav-link ${active === "home" ? "active" : ""}" type="button"><span class="nav-icon" aria-hidden="true">${icon("layoutDashboard")}</span><span class="nav-link-label">Visão geral</span></button>
          <button class="nav-link ${active === "bids" ? "active" : ""}" type="button"><span class="nav-icon" aria-hidden="true">${icon("briefcaseBusiness")}</span><span class="nav-link-label">Licitações</span></button>
          <button class="nav-link ${active === "quotations" ? "active" : ""}" type="button"><span class="nav-icon" aria-hidden="true">${icon("clipboardList")}</span><span class="nav-link-label">Orçamentos</span></button>
        </div>
        <div class="nav-section">
          <span class="nav-section-label">DOCUMENTOS</span>
          <button class="nav-link ${active === "commercialProposals" ? "active" : ""}" type="button"><span class="nav-icon" aria-hidden="true">${icon("fileText")}</span><span class="nav-link-label">Propostas comerciais</span></button>
          <button class="nav-link ${active === "declarations" ? "active" : ""}" type="button"><span class="nav-icon" aria-hidden="true">${icon("fileCheck2")}</span><span class="nav-link-label">Declarações</span></button>
        </div>
        <div class="nav-section">
          <span class="nav-section-label">ADMINISTRAÇÃO</span>
          <button class="nav-link ${active === "users" ? "active" : ""}" type="button"><span class="nav-icon" aria-hidden="true">${icon("lucideUsers")}</span><span class="nav-link-label">Usuários</span></button>
          <button class="nav-link" type="button" aria-expanded="true"><span class="nav-icon" aria-hidden="true">${icon("settings2")}</span><span class="nav-link-label">Configurações</span><span class="nav-group-chevron" aria-hidden="true">${icon("chevronDown")}</span></button>
          <div class="nav-submenu is-expanded"><div class="nav-submenu-inner">
            <button class="nav-link nav-sublink ${active === "companyData" ? "active" : ""}" type="button"><span class="nav-link-label">Dados da Empresa</span></button>
          </div></div>
        </div>
      </nav>
      <div class="sidebar-footer"><div class="sidebar-environment"><span class="environment-dot" aria-hidden="true"></span><div><strong class="environment-badge">Homologação</strong><small>Ambiente de validação</small></div></div></div>
    </aside>
  </div>`;

const navigationWhileLoading = () => `
  <div class="is-loading">
    ${navigation().replace(' style="position: relative; width: 100%; height: 100%; min-height: 0; box-sizing: border-box;"', "")}
    <div aria-hidden="true" style="position: fixed; inset: 0; z-index: var(--z-overlay); background: var(--color-overlay); backdrop-filter: blur(2px);"></div>
    <div class="blocking-loading-modal" role="dialog" aria-modal="true" aria-labelledby="navigationLoadingTitle" style="position: fixed; inset: 0; z-index: var(--z-modal); margin: auto;">
      <div class="blocking-loading-spinner" aria-hidden="true"></div>
      <h2 id="navigationLoadingTitle">Salvando edital…</h2>
      <p>Aguarde a conclusão da operação. Não feche nem atualize esta página.</p>
    </div>
  </div>`;

export const LicitacoesAtivas = {
  name: "Licitações selecionada",
  render: () => navigation("bids"),
};

export const DocumentosAtivos = {
  name: "Declarações selecionada",
  render: () => navigation("declarations"),
};

export const OperacaoBloqueante = {
  name: "Menu durante operação bloqueante",
  render: navigationWhileLoading,
};

// Uses the application header and styles to review the responsive notification panel.
export const Notificacoes = {
  name: "Notificações no cabeçalho",
  parameters: { layout: "fullscreen" },
  render: async () => {
    const { default: html } = await import("../../web/index.html?raw");
    const shell = document.createElement("div");
    shell.innerHTML = html.match(/<header id="appTopbar"[\s\S]*?<\/header>/)[0];
    const menu = shell.querySelector("#notificationsMenu");
    menu.innerHTML = '<div class="notification-menu-heading">Notificações</div>' + Array.from({length: 8}, () => '<button type="button" class="notification-menu-item"><span class="notification-menu-icon">' + icon("bell") + '</span><span><strong>Documento de abertura e encerramento do livro diário</strong><small>Vencido há 5 dias.</small></span></button>').join('') + '<div class="notification-menu-footer"><button type="button">Limpar notificações</button></div>';
    const button = shell.querySelector("#notificationsButton");
    const toggle = (open) => { menu.classList.toggle("hidden", !open); button.setAttribute("aria-expanded", String(open)); };
    button.onclick = () => toggle(menu.classList.contains("hidden"));
    shell.onkeydown = (event) => { if (event.key === "Escape") { toggle(false); button.focus(); } };
    toggle(true);
    return shell;
  },
};
