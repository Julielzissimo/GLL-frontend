export const HOME_PENDENCY_PAGE_SIZE = 4;

export function formatPendencyDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  return match ? match[3] + "/" + match[2] + "/" + match[1] : "Sem prazo informado";
}

export function buildHomePendencies(state) {
  const bids = new Map((state.bids || []).map((bid) => [bid.id, bid]));
  const entries = [];
  for (const document of state.organizationDocumentPendencies || []) {
    if (document.expiresOn) entries.push({
      type: "organization", id: document.id, title: document.title || "Documento",
      date: document.expiresOn, document,
    });
  }
  for (const document of state.documents || []) {
    if (!Number(document.has_document) && bids.has(document.bid_id)) entries.push({
      type: "document", id: document.id, title: document.document_type || "Documento",
      date: null, document, bid: bids.get(document.bid_id),
    });
  }
  for (const task of state.bidPendencies || []) {
    if (!task.completed && (bids.has(task.bid_id) || task.bid_label)) entries.push({
      type: "task", id: task.id, title: task.title, date: task.due_date,
      task, bid: bids.get(task.bid_id),
    });
  }
  return entries.sort((a, b) => {
    const dateOrder = (a.date || "9999-12-31").localeCompare(b.date || "9999-12-31");
    return dateOrder || String(a.title).localeCompare(String(b.title), "pt-BR")
      || (a.type + ":" + a.id).localeCompare(b.type + ":" + b.id);
  });
}

export function paginatePendencies(entries, page, size = HOME_PENDENCY_PAGE_SIZE) {
  const totalPages = Math.max(1, Math.ceil(entries.length / size));
  const currentPage = Math.min(totalPages, Math.max(1, Number(page) || 1));
  return {
    page: currentPage, totalPages,
    entries: entries.slice((currentPage - 1) * size, currentPage * size),
  };
}

export function createBidPendenciesFeature({ getState, getStore, escapeHtml, bidDisplayNumber, userDisplayName,
  navigate, loadBid, focusOrganizationDocument, onChanged, toast }) {
  const element = (id) => document.getElementById(id);
  const form = element("bidPendencyForm");
  const title = element("bidPendencyTitle");
  const description = element("bidPendencyDescription");
  const dueDate = element("bidPendencyDueDate");
  const assignee = element("bidPendencyAssignee");
  const error = element("bidPendencyError");
  const list = element("bidPendencyList");
  const home = element("pendingDocumentsList");
  const pagination = element("homePendencyPagination");
  const dialog = element("homePendencyDialog");
  const dialogComplete = element("homePendencyComplete");
  let editingId = null;
  let formBidId = null;
  let homePage = 1;
  let homeScope = null;
  let dialogTaskId = null;
  let busy = false;

  function memberName(id) {
    const member = getState().users.find((user) => user.auth_user_id === id);
    return member ? userDisplayName(member) : "Sem responsável";
  }

  function resetForm() {
    editingId = null;
    form.reset();
    error.textContent = "";
    element("bidPendencyFormHeading").textContent = "Nova pendência";
    element("bidPendencySave").textContent = "Cadastrar pendência";
    element("bidPendencyCancel").hidden = true;
  }

  function renderBid() {
    const state = getState();
    if (formBidId !== state.currentBidId) {
      formBidId = state.currentBidId;
      resetForm();
    }
    const selected = assignee.value;
    const members = state.users.filter((user) => user.auth_user_id
      && (!user.auth_access_status || user.auth_access_status === "active") && !user.access_revoked_at);
    assignee.innerHTML = '<option value="">Sem responsável</option>' + members.map((user) =>
      '<option value="' + escapeHtml(user.auth_user_id) + '">' + escapeHtml(userDisplayName(user)) + '</option>').join("");
    assignee.value = members.some((user) => user.auth_user_id === selected) ? selected : "";
    const tasks = state.bidPendencies.filter((task) => task.bid_id === state.currentBidId)
      .sort((a, b) => Number(a.completed) - Number(b.completed)
        || a.due_date.localeCompare(b.due_date) || a.title.localeCompare(b.title, "pt-BR"));
    list.innerHTML = tasks.length ? tasks.map((task) =>
      '<article class="bid-pendency-row' + (task.completed ? ' is-complete' : '') + '">' +
      '<label class="check-line"><input type="checkbox" data-pendency-complete="' + escapeHtml(task.id) + '"' +
      (task.completed ? ' checked' : '') + ' /><span>' + (task.completed ? 'Concluída' : 'Concluir') +
      '<span class="sr-only"> ' + escapeHtml(task.title) + '</span></span></label>' +
      '<div class="bid-pendency-copy"><strong>' + escapeHtml(task.title) + '</strong><p>' + escapeHtml(task.description) +
      '</p><small>Prazo: ' + escapeHtml(formatPendencyDate(task.due_date)) + ' · ' + escapeHtml(memberName(task.assigned_to)) +
      '</small></div><div class="bid-pendency-actions">' +
      '<button type="button" class="quiet-action" data-pendency-edit="' + escapeHtml(task.id) + '">Editar</button>' +
      '<button type="button" class="danger-action" data-pendency-delete="' + escapeHtml(task.id) + '">Excluir</button></div></article>'
    ).join("") : '<div class="empty-state compact-empty">Nenhuma pendência cadastrada para esta licitação.</div>';
  }

  function renderHome() {
    const state = getState();
    const scope = String(state.currentOrganizationId) + ":" + String(state.currentUserAuthId);
    if (homeScope !== scope) {
      homeScope = scope;
      homePage = 1;
      if (dialog.open) dialog.close();
    }
    const page = paginatePendencies(buildHomePendencies(state), homePage);
    homePage = page.page;
    home.innerHTML = page.entries.length ? page.entries.map((entry) => {
      let label;
      let detail;
      let tone = "";
      if (entry.type === "organization") {
        const days = Number(entry.document.daysRemaining);
        tone = days <= 0 ? " critical" : " attention";
        detail = (days < 0 ? "Vencido há " + Math.abs(days) + (days === -1 ? " dia" : " dias")
          : days === 0 ? "Vence hoje" : days === 1 ? "Falta 1 dia para vencer" : "Faltam " + days + " dias para vencer")
          + " · " + formatPendencyDate(entry.date);
        label = "Documento da organização";
      } else {
        label = entry.type === "task" ? "Tarefa" : "Documento";
        detail = (entry.date ? formatPendencyDate(entry.date) : "Sem prazo informado")
          + (entry.bid ? " · " + bidDisplayNumber(entry.bid) : entry.task?.bid_label ? " · " + entry.task.bid_label : "");
        if (entry.type === "task" && entry.date < todayDate()) tone = " critical";
      }
      return '<button class="pending-item home-pendency-item" type="button" data-home-pendency-type="' +
        escapeHtml(entry.type) + '" data-home-pendency-id="' + escapeHtml(entry.id) + '">' +
        '<span class="pending-icon' + tone + '" aria-hidden="true">!</span><span class="pending-document-copy">' +
        '<strong>' + escapeHtml(entry.title) + '</strong><small>' + escapeHtml(label + " · " + detail) + '</small></span></button>';
    }).join("") : '<div class="empty-state compact-empty">Nenhuma pendência em aberto.</div>';
    pagination.hidden = page.totalPages <= 1;
    pagination.innerHTML = page.totalPages > 1
      ? '<button type="button" class="quiet-action" data-home-pendency-page="' + (page.page - 1) + '"' +
        (page.page === 1 ? ' disabled' : '') + '>Anterior</button><span aria-live="polite">Página ' +
        page.page + ' de ' + page.totalPages + '</span><button type="button" class="quiet-action" data-home-pendency-page="' +
        (page.page + 1) + '"' + (page.page === page.totalPages ? ' disabled' : '') + '>Próxima</button>' : "";
  }

  function todayInSaoPaulo() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date()).filter((part) => part.type !== "literal")
      .reduce((parts, part) => ({ ...parts, [part.type]: part.value }), {});
  }

  function todayDate() {
    const parts = todayInSaoPaulo();
    return parts.year + "-" + parts.month + "-" + parts.day;
  }

  async function mutate(operation, { formError = false, message = "Pendência atualizada." } = {}) {
    if (busy) return;
    const scope = getState().currentOrganizationId;
    busy = true;
    form.querySelector('button[type="submit"]').disabled = true;
    try {
      const result = await operation();
      if (scope !== getState().currentOrganizationId) return;
      onChanged(result);
      toast(message, "success");
    } catch (failure) {
      if (scope !== getState().currentOrganizationId) return;
      const messageText = failure.message || "Não foi possível salvar a pendência.";
      if (formError) error.textContent = messageText;
      else toast(messageText, "error");
      renderBid();
      renderHome();
    } finally {
      busy = false;
      form.querySelector('button[type="submit"]').disabled = false;
    }
  }

  function complete(id, completed) {
    return mutate(async () => ({ type: "upsert", task: await getStore().setBidPendencyCompleted(id, completed) }),
      { message: completed ? "Pendência concluída." : "Pendência reaberta." });
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const state = getState();
    if (!state.currentBidId) return;
    const fields = { bid_id: state.currentBidId, title: title.value.trim(), description: description.value.trim(),
      due_date: dueDate.value, assigned_to: assignee.value || null };
    if (!fields.title || !fields.description || !fields.due_date) {
      error.textContent = "Informe título, descrição e prazo.";
      return;
    }
    const id = editingId;
    void mutate(async () => {
      const task = await getStore().saveBidPendency(fields, id);
      if (formBidId === fields.bid_id) resetForm();
      return { type: "upsert", task };
    }, { formError: true, message: id ? "Pendência atualizada." : "Pendência cadastrada." });
  });
  element("bidPendencyCancel").addEventListener("click", resetForm);
  list.addEventListener("change", (event) => {
    const input = event.target.closest("[data-pendency-complete]");
    if (input) {
      const value = input.checked;
      input.disabled = true;
      void complete(input.dataset.pendencyComplete, value).finally(() => { input.disabled = false; });
    }
  });
  list.addEventListener("click", (event) => {
    const edit = event.target.closest("[data-pendency-edit]");
    const remove = event.target.closest("[data-pendency-delete]");
    if (edit) {
      const task = getState().bidPendencies.find((item) => item.id === edit.dataset.pendencyEdit);
      if (!task) return;
      editingId = task.id;
      title.value = task.title;
      description.value = task.description;
      dueDate.value = task.due_date;
      assignee.value = task.assigned_to || "";
      error.textContent = "";
      element("bidPendencyFormHeading").textContent = "Editar pendência";
      element("bidPendencySave").textContent = "Salvar alterações";
      element("bidPendencyCancel").hidden = false;
      title.focus();
    }
    if (remove && window.confirm("Excluir esta pendência?")) {
      const id = remove.dataset.pendencyDelete;
      void mutate(async () => {
        await getStore().deleteBidPendency(id);
        if (editingId === id) resetForm();
        return { type: "delete", id };
      }, { message: "Pendência excluída." });
    }
  });
  home.addEventListener("click", (event) => {
    const button = event.target.closest("[data-home-pendency-type]");
    if (!button) return;
    const { homePendencyType: type, homePendencyId: id } = button.dataset;
    const entry = buildHomePendencies(getState()).find((item) => item.type === type && String(item.id) === id);
    if (!entry) return;
    if (type === "organization") {
      navigate("organizationDocuments");
      focusOrganizationDocument(id);
    } else if (type === "document" && entry.bid) {
      loadBid(entry.bid.id);
      navigate("items");
    } else if (type === "task") {
      dialogTaskId = id;
      element("homePendencyDialogTitle").textContent = entry.title;
      element("homePendencyDialogDescription").textContent = entry.task.description;
      element("homePendencyDialogMeta").textContent = "Prazo: " + formatPendencyDate(entry.date) + " · " + memberName(entry.task.assigned_to)
        + " · Licitação " + (entry.bid ? bidDisplayNumber(entry.bid) : entry.task.bid_label);
      element("homePendencyOpenBid").hidden = !entry.bid;
      element("homePendencyOpenBid").dataset.bidId = entry.bid?.id || "";
      dialogComplete.checked = Boolean(entry.task.completed);
      dialog.showModal();
    }
  });
  pagination.addEventListener("click", (event) => {
    const button = event.target.closest("[data-home-pendency-page]");
    if (!button || button.disabled) return;
    homePage = Number(button.dataset.homePendencyPage);
    renderHome();
    pagination.querySelector('button:not(:disabled)')?.focus();
  });
  element("homePendencyClose").addEventListener("click", () => dialog.close());
  element("homePendencyOpenBid").addEventListener("click", (event) => {
    const id = event.currentTarget.dataset.bidId;
    dialog.close();
    if (id) { loadBid(id); navigate("pendencies"); }
  });
  dialogComplete.addEventListener("change", () => {
    if (!dialogTaskId) return;
    const checked = dialogComplete.checked;
    dialogComplete.disabled = true;
    void complete(dialogTaskId, checked).then(() => {
      const task = getState().bidPendencies.find((item) => item.id === dialogTaskId);
      if (task) dialogComplete.checked = Boolean(task.completed);
    }).finally(() => { dialogComplete.disabled = false; });
  });
  return {
    renderBid, renderHome,
    reset() {
      formBidId = null;
      homeScope = null;
      homePage = 1;
      dialogTaskId = null;
      if (dialog.open) dialog.close();
      resetForm();
      list.innerHTML = "";
      home.innerHTML = "";
      pagination.innerHTML = "";
    },
  };
}


