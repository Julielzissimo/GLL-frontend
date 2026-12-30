export function chooseOrganization(organizations, ...preferences) {
  for (const id of preferences) {
    const match = organizations.find((org) => org.organization_id === id);
    if (match) return match;
  }
  return organizations.length === 1 ? organizations[0] : null;
}

export function organizationPreferenceKey(environment, userId) {
  return `gll-organization-v1:${environment}:${userId}`;
}

export function readTabOrganization(storage, key) {
  try { return storage?.getItem(key) || null; } catch { return null; }
}

export function rememberTabOrganization(storage, key, id) {
  try { storage?.setItem(key, id); } catch { /* Storage may be unavailable. */ }
}

export function organizationFetch(fetcher, organizationId, isCurrent, requests = { pendingWrites: 0 }, contextSignal) {
  return async (input, init = {}) => {
    if (!isCurrent()) return Promise.reject(new Error("O contexto da organização foi substituído."));
    const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
    headers.set("X-Organization-Id", organizationId);
    const method = String(init.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
    const write = !["GET", "HEAD", "OPTIONS"].includes(method);
    if (write) requests.pendingWrites += 1;
    try {
      const signals = [init.signal || (input instanceof Request ? input.signal : null), contextSignal].filter(Boolean);
      const signal = signals.length > 1 ? AbortSignal.any(signals) : signals[0];
      const response = await fetcher(input, { ...init, headers, ...(signal ? { signal } : {}) });
      // Fetch resolves at headers. Consume the body while the context is still valid.
      const body = [204, 205, 304].includes(response.status) ? null : await response.arrayBuffer();
      if (!isCurrent()) throw new Error("O contexto da organização foi substituído.");
      return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
    } finally {
      if (write) requests.pendingWrites -= 1;
    }
  };
}

export function mountOrganizationMenu({ button, menu, getOrganizations, getActiveId, onSelect }) {
  const close = (focus = false) => {
    if (menu.matches(":popover-open")) menu.hidePopover();
    menu.hidden = true;
    button.setAttribute("aria-expanded", "false");
    if (focus) button.focus();
  };
  const open = () => {
    menu.replaceChildren();
    for (const org of getOrganizations()) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "organization-option";
      const active = org.organization_id === getActiveId();
      if (active) item.setAttribute("aria-current", "true");
      item.textContent = `${org.name} · ${org.role}${active ? " (atual)" : ""}`;
      item.addEventListener("click", () => { close(true); if (!active) void onSelect(org.organization_id); });
      menu.append(item);
    }
    menu.hidden = false;
    const rect = button.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 280))}px`;
    menu.style.top = `${Math.min(rect.bottom + 4, Math.max(8, window.innerHeight - Math.min(320, menu.scrollHeight || 320)))}px`;
    menu.showPopover();
    button.setAttribute("aria-expanded", "true");
    menu.querySelector("button")?.focus();
  };
  button.addEventListener("click", () => menu.hidden ? open() : close(true));
  const keydown = (event) => {
    if (event.key === "Escape" && !menu.hidden) { event.preventDefault(); close(true); }
    if (menu.hidden || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = [...menu.querySelectorAll("button")];
    if (!items.length) return;
    event.preventDefault();
    const index = items.indexOf(document.activeElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
      : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  };
  button.addEventListener("keydown", keydown);
  menu.addEventListener("keydown", keydown);
  document.addEventListener("click", (event) => {
    if (!button.contains(event.target) && !menu.contains(event.target)) close();
  });
  return close;
}
