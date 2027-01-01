import { mountOrganizationMenu } from "../../web/organization-context.js";

export default { title: "Patterns/Organization Switcher", tags: ["autodocs"] };

export const SingleOrganization = {
  render() {
    const root = document.createElement("div");
    root.className = "workspace-summary";
    root.style.maxWidth = "258px";
    root.innerHTML = `<span class="workspace-avatar" aria-hidden="true">OA</span>
      <span class="workspace-copy"><small>ESPAÇO DE TRABALHO</small><strong>Organização A</strong></span>`;
    return root;
  },
};

export const MultipleOrganizations = {
  render() {
    const root = document.createElement("div");
    const organizations = [
      { organization_id: "a", name: "Organização A", role: "Administrador" },
      { organization_id: "b", name: "Organização B de Suprimentos e Serviços", role: "Analista" },
      { organization_id: "c", name: "Organização C", role: "Administrador" },
    ];
    let active = "a";
    root.innerHTML = `<div class="organization-switcher" style="max-width: 258px">
      <button class="workspace-summary" type="button" aria-expanded="false" aria-controls="storyOrganizationMenu">
        <span class="workspace-avatar" aria-hidden="true">OA</span>
        <span class="workspace-copy"><small>ESPAÇO DE TRABALHO</small><strong>Organização A</strong></span>
        <span class="workspace-chevron" aria-hidden="true">⌄</span>
      </button>
      <div id="storyOrganizationMenu" class="organization-menu" popover="manual" hidden></div>
    </div>`;
    const button = root.querySelector("button");
    mountOrganizationMenu({
      button, menu: root.querySelector(".organization-menu"),
      getOrganizations: () => organizations, getActiveId: () => active,
      onSelect(id) {
        active = id;
        button.querySelector("strong").textContent = organizations.find((org) => org.organization_id === id).name;
      },
    });
    return root;
  },
};
