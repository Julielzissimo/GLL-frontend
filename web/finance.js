import {
  cashflowExpenseReimbursementDirection,
  calculateCashflowMetrics,
  costForQuantityCents,
  formatBrl,
  moneyToDecimalString,
  parseMoneyToCents,
  parseQuantityToUnits,
  reimbursementPaymentLimitCents,
  splitCentsByParticipantRules,
  validateInvoiceReceipt,
  validateReceiptLine,
} from "./finance-money.js";
import { createCashflowService, eligibleReceiptBids, receiptItemAlreadyFullyRegistered, receiptSourcesForAwardedItem } from "./finance-service.js";

const PAYMENT_METHODS = Object.freeze([
  ["pix", "Pix"],
  ["transfer", "Transferência"],
  ["boleto", "Boleto"],
  ["cash", "Dinheiro"],
  ["credit_card", "Cartão de crédito"],
  ["debit_card", "Cartão de débito"],
  ["other", "Outro"],
]);

const TABS = Object.freeze([
  ["receipts", "Recebimentos"],
  ["expenses", "Despesas"],
  ["reimbursements", "Reembolsos"],
  ["withdrawals", "Saques"],
  ["participants", "Participantes"],
  ["history", "Histórico"],
]);

const CASHFLOW_PAGE_SIZE = 15;

const HISTORY_EVENT_LABELS = Object.freeze({
  settings_updated: "Atualizou as configurações financeiras",
  party_created: "Cadastrou um participante financeiro",
  party_updated: "Editou um participante financeiro",
  receipt_recorded: "Distribuiu o lucro de um recebimento",
  receipt_reversed: "Estornou um recebimento",
  expense_recorded: "Criou uma nova despesa",
  reimbursement_paid: "Pagou um reembolso",
  reimbursement_received: "Registrou o recebimento de um reembolso",
  profit_withdrawn: "Registrou uma retirada de lucro",
});

function historyEventLabel(eventType) {
  return Object.prototype.hasOwnProperty.call(HISTORY_EVENT_LABELS, eventType)
    ? HISTORY_EVENT_LABELS[eventType]
    : "Registrou uma alteração financeira";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function dateInputValue(date = new Date()) {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? escapeHtml(value) : new Intl.DateTimeFormat("pt-BR").format(date);
}

function emptyState(title, detail) {
  return `<div class="cashflow-empty"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(detail)}</span></div>`;
}

function selectOptions(options, selected = "") {
  return options.map(([value, label]) => `<option value="${escapeHtml(value)}" ${String(value) === String(selected) ? "selected" : ""}>${escapeHtml(label)}</option>`).join("");
}

function bidLabel(bid) {
  const number = bid?.edital_number || bid?.edital || bid?.number || bid?.id || "Edital";
  const agency = bid?.buyer_agency || bid?.agency || "Órgão não informado";
  return { title: `Edital ${number}`, subtitle: agency };
}

function normalizeBidSearchLabel(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
}

export function cashflowExpenseBidOptions(bids = []) {
  const baseOptions = (Array.isArray(bids) ? bids : []).map((bid) => {
    const label = bidLabel(bid);
    return { id: String(bid.id), label: `${label.title} · ${label.subtitle}` };
  });
  const counts = new Map();
  for (const option of baseOptions) {
    const key = normalizeBidSearchLabel(option.label);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return baseOptions.map((option) => counts.get(normalizeBidSearchLabel(option.label)) > 1
    ? { ...option, label: `${option.label} · código ${option.id}` }
    : option);
}

export function resolveCashflowExpenseBid(value, bids = []) {
  const normalized = normalizeBidSearchLabel(value);
  if (!normalized) return { valid: true, bidId: null };
  const matches = cashflowExpenseBidOptions(bids)
    .filter((option) => normalizeBidSearchLabel(option.label) === normalized);
  return matches.length === 1
    ? { valid: true, bidId: matches[0].id }
    : { valid: false, bidId: null };
}

function randomId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === "x" ? random : (random & 0x3) | 0x8).toString(16);
  });
}

function amountAsInput(cents) {
  return moneyToDecimalString(cents).replace(".", ",");
}

function parseAmount(value, label = "Valor") {
  try {
    const cents = parseMoneyToCents(value);
    if (!Number.isSafeInteger(cents) || cents < 0) throw new Error();
    return cents;
  } catch {
    throw new Error(`${label}: informe um valor igual ou maior que zero, com até duas casas decimais.`);
  }
}

function parseQuantity(value, label = "Quantidade") {
  try {
    const units = parseQuantityToUnits(value);
    if (!Number.isSafeInteger(units) || units < 0) throw new Error();
    return units / 10000;
  } catch {
    throw new Error(`${label}: informe uma quantidade igual ou maior que zero, com até quatro casas decimais.`);
  }
}

function defaultCostCents(item, quantity) {
  return costForQuantityCents(item.unit_cost_price ?? moneyToDecimalString(item.unit_cost_cents || 0), quantity);
}

function saleAmountForQuantity(invoice, quantity) {
  const quantityUnits = BigInt(parseQuantityToUnits(quantity));
  const unitSaleCents = BigInt(Math.max(0, Number(invoice.unit_sale_cents || 0)));
  return Number((unitSaleCents * quantityUnits + 5000n) / 10000n);
}

function defaultReserveCents(amountCents, costCents, reservePercent) {
  const margin = Math.max(0, Number(amountCents) - Number(costCents));
  return Math.round(margin * Number(reservePercent || 0) / 100);
}

function paymentMethodLabel(value) {
  return PAYMENT_METHODS.find(([key]) => key === value)?.[1] || value || "—";
}

function partyName(data, partyId) {
  return data.parties.find((row) => String(row.id) === String(partyId))?.name || "Pessoa não identificada";
}

function bidInfo(bids, bidId) {
  const bid = bids.find((row) => String(row.id) === String(bidId));
  return bid ? bidLabel(bid) : { title: "Edital não disponível", subtitle: "Órgão não informado" };
}

function bidName(bids, bidId) {
  return bidInfo(bids, bidId).title;
}

function buildExpenseRefunds(data) {
  const amounts = new Map();
  for (const refund of data.reimbursements) {
    if (refund.reversed_at) continue;
    const key = String(refund.expense_id);
    amounts.set(key, (amounts.get(key) || 0) + parseMoneyToCents(refund.amount));
  }
  return amounts;
}

export function reimbursementTableRows(data, filters = {}) {
  const expenses = (data.expenses || []).filter((expense) => !expense.reversed_at
    && ["receivable", "payable"].includes(cashflowExpenseReimbursementDirection(expense)));
  const expensesById = new Map(expenses.map((expense) => [String(expense.id), expense]));
  const inPeriod = (value) => (!filters.from || String(value || "").slice(0, 10) >= filters.from)
    && (!filters.to || String(value || "").slice(0, 10) <= filters.to);
  return {
    expenses: expenses.filter((expense) => inPeriod(expense.occurred_on)),
    payments: (data.reimbursements || []).filter((payment) => !payment.reversed_at
      && expensesById.has(String(payment.expense_id)) && inPeriod(payment.paid_on)),
  };
}

export function cashflowWithdrawalsForAccessibleBids(withdrawals, bids) {
  const accessibleBidIds = new Set((Array.isArray(bids) ? bids : []).map((bid) => String(bid.id)));
  return (Array.isArray(withdrawals) ? withdrawals : [])
    .filter((withdrawal) => accessibleBidIds.has(String(withdrawal.bid_id)));
}

export function cashflowParticipantSummary({ receipts, allocations, withdrawals, participants, bids } = {}) {
  const accessibleBids = Array.isArray(bids) ? bids : [];
  const accessibleBidIds = new Set(accessibleBids.map((bid) => String(bid.id)));
  const activeReceipts = new Map((Array.isArray(receipts) ? receipts : [])
    .filter((receipt) => !receipt.reversed_at && accessibleBidIds.has(String(receipt.bid_id)))
    .map((receipt) => [String(receipt.id), receipt]));
  const totalsByParticipant = new Map();
  const totalsFor = (participantId) => {
    const key = String(participantId);
    if (!totalsByParticipant.has(key)) {
      totalsByParticipant.set(key, { reservedCents: 0, withdrawnCents: 0, bids: new Map() });
    }
    return totalsByParticipant.get(key);
  };
  const bidTotalsFor = (participantTotals, bidId) => {
    const key = String(bidId);
    if (!participantTotals.bids.has(key)) {
      participantTotals.bids.set(key, { reservedCents: 0, withdrawnCents: 0 });
    }
    return participantTotals.bids.get(key);
  };

  for (const allocation of Array.isArray(allocations) ? allocations : []) {
    const receipt = activeReceipts.get(String(allocation.receipt_id));
    if (!receipt) continue;
    const participantTotals = totalsFor(allocation.participant_id);
    const bidTotals = bidTotalsFor(participantTotals, receipt.bid_id);
    const amountCents = parseMoneyToCents(allocation.amount);
    participantTotals.reservedCents += amountCents;
    bidTotals.reservedCents += amountCents;
  }

  for (const withdrawal of cashflowWithdrawalsForAccessibleBids(withdrawals, accessibleBids)) {
    if (withdrawal.reversed_at) continue;
    const participantTotals = totalsFor(withdrawal.participant_id);
    const bidTotals = bidTotalsFor(participantTotals, withdrawal.bid_id);
    const amountCents = parseMoneyToCents(withdrawal.amount);
    participantTotals.withdrawnCents += amountCents;
    bidTotals.withdrawnCents += amountCents;
  }

  const uniqueParticipants = new Map((Array.isArray(participants) ? participants : [])
    .filter((participant) => participant?.id != null && participant.active && participant.party_type === "participant")
    .map((participant) => [String(participant.id), participant]));

  return [...uniqueParticipants.values()].flatMap((participant) => {
    const participantTotals = totalsByParticipant.get(String(participant.id));
    if (!participantTotals || (participantTotals.reservedCents <= 0 && participantTotals.withdrawnCents <= 0)) return [];
    const withdrawalOptions = accessibleBids.flatMap((bid) => {
      const bidId = String(bid.id);
      const bidTotals = participantTotals.bids.get(bidId);
      const availableCents = (bidTotals?.reservedCents || 0) - (bidTotals?.withdrawnCents || 0);
      return availableCents > 0 ? [{ bidId, availableCents }] : [];
    });
    return [{
      participant,
      reservedCents: participantTotals.reservedCents,
      withdrawnCents: participantTotals.withdrawnCents,
      availableCents: participantTotals.reservedCents - participantTotals.withdrawnCents,
      withdrawalOptions,
    }];
  });
}

export function resolveCashflowWithdrawal(rows, participantId, bidId, amountCents) {
  const participantRow = (Array.isArray(rows) ? rows : [])
    .find((row) => String(row.participant.id) === String(participantId));
  const option = participantRow?.withdrawalOptions
    .find((row) => String(row.bidId) === String(bidId));
  const availableCents = option?.availableCents || 0;
  const amount = Number(amountCents);
  return {
    valid: Boolean(option) && Number.isSafeInteger(amount) && amount > 0 && amount <= availableCents,
    bidId: option?.bidId || null,
    availableCents,
  };
}

export async function submitCashflowOperation(runBusy, operation, message) {
  let completed = false;
  let result;
  let failure;
  await runBusy(async () => {
    try {
      result = await operation();
    } catch (error) {
      failure = error;
    } finally {
      completed = true;
    }
  }, message);
  if (failure) throw failure;
  if (!completed) throw new Error("Não foi possível confirmar o lançamento. Tente novamente.");
  return result;
}

export function savedCashflowRecordIsVisible(data, kind, result) {
  const collection = {
    receipt: "receipts",
    expense: "expenses",
    reimbursement: "reimbursements",
  }[kind];
  if (!collection) return true;
  if (!result?.id) return false;
  return (data?.[collection] || []).some((row) => String(row.id) === String(result.id));
}

export function createCashflowFeature(options = {}) {
  const {
    getClient = () => null,
    getBids = () => [],
    getUsers = () => [],
    getUserId = () => null,
    getOrganizationId = () => null,
    isAdmin = () => false,
    toast = () => undefined,
    runBusy = (operation) => operation(),
    onSaved = () => undefined,
  } = options;

  const page = document.getElementById("cashflowPage");
  const status = document.getElementById("cashflowStatus");
  const dashboard = document.getElementById("cashflowDashboard");
  const workspace = document.getElementById("cashflowWorkspace");
  const headerActions = document.getElementById("cashflowHeaderActions");
  const dialog = document.createElement("dialog");
  dialog.id = "cashflowDrawer";
  dialog.className = "cashflow-dialog";
  dialog.setAttribute("aria-labelledby", "cashflowDrawerTitle");
  document.body.append(dialog);

  const state = {
    status: "idle",
    error: "",
    activeTab: "receipts",
    filters: { from: "", to: "" },
    pages: {},
    data: null,
    service: null,
    drawerKind: null,
    loadingPromise: null,
    saving: false,
    openingReceipt: false,
    distributionOpenRequest: 0,
    receiptDirty: false,
    expenseDirty: false,
    confirmingDiscard: false,
    discardReturnFocus: null,
    dialogWide: false,
  };

  const accessibleBids = () => (Array.isArray(getBids()) ? getBids() : []);
  function syncExpenseBidSelection(input) {
    const form = input.form;
    const bidField = form?.elements.namedItem("bid_id");
    if (!bidField) return;
    const result = resolveCashflowExpenseBid(input.value, accessibleBids());
    bidField.value = result.bidId || "";
    input.setCustomValidity(result.valid
      ? ""
      : "Selecione um edital da lista ou deixe o campo vazio para uma despesa geral.");
  }
  const activeParticipants = () => (state.data?.parties || []).filter((party) => party.active && party.party_type === "participant");
  const metrics = () => state.data
    ? calculateCashflowMetrics(state.data, state.filters)
    : null;

  function ensureClient() {
    const client = getClient();
    if (!client) throw new Error("Entre em uma organização conectada ao Supabase para consultar os lançamentos do Fluxo de Caixa.");
    return client;
  }

  function setStatus(message, tone = "info") {
    status.textContent = message;
    status.dataset.tone = tone;
    status.classList.remove("hidden");
  }

  function moneyInput(name, label, cents, attrs = "") {
    return `<label class="cashflow-field">${escapeHtml(label)}<input name="${escapeHtml(name)}" inputmode="decimal" autocomplete="off" value="${escapeHtml(amountAsInput(cents))}" ${attrs} /></label>`;
  }

  function commonConfirmation(text = "Confirmo que revisei o edital, a data e os valores deste lançamento.") {
    return `<label class="cashflow-confirm"><input type="checkbox" name="confirmation" required /><span>${escapeHtml(text)}</span></label>`;
  }

  function openDialog(title, subtitle, body, submitLabel, kind, wide = false) {
    if (!dialog.open && kind === "receipt") state.receiptDirty = false;
    if (!dialog.open && kind === "expense") state.expenseDirty = false;
    state.drawerKind = kind;
    state.dialogWide = wide;
    state.confirmingDiscard = false;
    state.discardReturnFocus = null;
    dialog.classList.toggle("cashflow-dialog-wide", wide);
    dialog.classList.remove("cashflow-dialog-confirmation");
    dialog.setAttribute("aria-labelledby", "cashflowDrawerTitle");
    dialog.removeAttribute("aria-describedby");
    const discardConfig = {
      receipt: {
        id: "cashflowReceiptDiscardDialog",
        titleId: "cashflowReceiptDiscardTitle",
        descriptionId: "cashflowReceiptDiscardDescription",
        description: "Há alterações não salvas na distribuição. Se você sair agora, elas serão perdidas.",
      },
      expense: {
        id: "cashflowExpenseDiscardDialog",
        titleId: "cashflowExpenseDiscardTitle",
        descriptionId: "cashflowExpenseDiscardDescription",
        description: "Há alterações não salvas na despesa. Se você sair agora, elas serão perdidas.",
      },
    }[kind];
    const discardPrompt = discardConfig ? `<section id="${discardConfig.id}" class="cashflow-discard-view quotation-item-discard-content" aria-labelledby="${discardConfig.titleId}" aria-describedby="${discardConfig.descriptionId}" hidden>
      <h2 id="${discardConfig.titleId}">Descartar alterações?</h2>
      <p id="${discardConfig.descriptionId}">${escapeHtml(discardConfig.description)}</p>
      <div class="button-row end">
        <button class="quiet-action" type="button" data-cf-discard-continue>Continuar editando</button>
        <button class="danger-action" type="button" data-cf-discard-confirm>Descartar alterações</button>
      </div>
    </section>` : "";
    dialog.innerHTML = `<form id="cashflowDrawerForm" class="cashflow-drawer-form" novalidate>
      <header class="cashflow-drawer-header"><div><h2 id="cashflowDrawerTitle">${escapeHtml(title)}</h2><p>${escapeHtml(subtitle)}</p></div><button class="icon-button modal-close-button" type="button" data-cf-close aria-label="Fechar">×</button></header>
      <div class="cashflow-drawer-body">${body}<div class="cashflow-form-error" data-cf-error role="alert" aria-live="assertive"></div></div>
      <footer class="cashflow-drawer-footer"><button type="button" class="quiet-action" data-cf-close>Cancelar</button><button type="submit" class="primary-action" ${state.saving ? "disabled" : ""}>${escapeHtml(submitLabel)}</button></footer>
    </form>${discardPrompt}`;
    if (!dialog.open) dialog.showModal();
    const firstField = dialog.querySelector("input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])");
    firstField?.focus();
  }

  function closeDialog() {
    if (dialog.open) dialog.close();
    state.drawerKind = null;
    state.receiptDirty = false;
    state.expenseDirty = false;
    state.confirmingDiscard = false;
    state.discardReturnFocus = null;
    dialog.innerHTML = "";
  }

  function requestCloseDialog() {
    if (state.saving) return;
    if (state.confirmingDiscard) return;
    const hasUnsavedChanges = (state.drawerKind === "receipt" && state.receiptDirty)
      || (state.drawerKind === "expense" && state.expenseDirty);
    if (!hasUnsavedChanges) {
      closeDialog();
      return;
    }
    const form = dialog.querySelector("#cashflowDrawerForm");
    const prompt = dialog.querySelector(`#cashflow${state.drawerKind === "receipt" ? "Receipt" : "Expense"}DiscardDialog`);
    if (!form || !prompt) return;
    state.discardReturnFocus = form.contains(document.activeElement) ? document.activeElement : null;
    state.confirmingDiscard = true;
    form.hidden = true;
    prompt.hidden = false;
    dialog.classList.remove("cashflow-dialog-wide");
    dialog.classList.add("cashflow-dialog-confirmation");
    dialog.setAttribute("aria-labelledby", prompt.querySelector("h2")?.id || "cashflowReceiptDiscardTitle");
    dialog.setAttribute("aria-describedby", prompt.querySelector("p")?.id || "cashflowReceiptDiscardDescription");
    prompt.querySelector("[data-cf-discard-continue]")?.focus();
  }

  function continueDrawerEditing() {
    if (!state.confirmingDiscard) return;
    const form = dialog.querySelector("#cashflowDrawerForm");
    const prompt = dialog.querySelector(`#cashflow${state.drawerKind === "receipt" ? "Receipt" : "Expense"}DiscardDialog`);
    state.confirmingDiscard = false;
    if (form) form.hidden = false;
    if (prompt) prompt.hidden = true;
    dialog.classList.remove("cashflow-dialog-confirmation");
    dialog.classList.toggle("cashflow-dialog-wide", state.dialogWide);
    dialog.setAttribute("aria-labelledby", "cashflowDrawerTitle");
    dialog.removeAttribute("aria-describedby");
    const returnFocus = state.discardReturnFocus;
    state.discardReturnFocus = null;
    if (returnFocus?.isConnected) returnFocus.focus();
    else form?.querySelector("input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])")?.focus();
  }

  function trackDrawerChanges(event) {
    if (!event.target.closest?.("#cashflowDrawerForm")) return;
    if (state.drawerKind === "receipt") state.receiptDirty = true;
    if (state.drawerKind === "expense") state.expenseDirty = true;
  }

  function renderHeaderActions() {
    headerActions.innerHTML = isAdmin()
      ? `<button class="quiet-action" type="button" data-cf-action="new-expense">Nova despesa</button><button class="primary-action" type="button" data-cf-action="new-distribution">Distribuir recebimento</button>`
      : `<span class="cashflow-read-only-note">Consulta dos lançamentos financeiros</span>`;
  }

  function renderDashboard() {
    const values = metrics();
    const receivedLabel = "Recebido no período";
    dashboard.innerHTML = `<article class="cashflow-metric"><span>${receivedLabel}</span><strong>${formatBrl(values.receivedInPeriodCents)}</strong><small>${values.receiptCount} recebimento(s) confirmado(s)</small></article>
      <article class="cashflow-metric"><span>Reserva disponível para despesas</span><strong>${formatBrl(values.expenseReserveBalanceCents)}</strong><small>Total reservado nos recebimentos menos reembolsos pagos com a reserva</small></article>
      <article class="cashflow-metric"><span>Lucro disponível para retirada</span><strong>${formatBrl(values.profitAvailableCents)}</strong><small>Lucro reconhecido somente após crédito confirmado</small></article>
      <article class="cashflow-metric"><span>Reembolsos a receber</span><strong>${formatBrl(values.reimbursementReceivableCents)}</strong><small>Despesas da empresa ainda não reembolsadas</small></article>
      <article class="cashflow-metric"><span>Reembolsos a pagar</span><strong>${formatBrl(values.reimbursementPendingCents)}</strong><small>Valores devidos a quem antecipou despesas</small></article>`;
    dashboard.classList.remove("hidden");
  }

  function filterToolbar() {
    return `<div class="cashflow-filters"><label>Data inicial<input type="date" data-cf-filter="from" value="${escapeHtml(state.filters.from)}" /></label>
      <label>Data final<input type="date" data-cf-filter="to" value="${escapeHtml(state.filters.to)}" /></label>
      <button type="button" class="quiet-action" data-cf-action="clear-filters">Limpar filtros</button>
      <button type="button" class="quiet-action" data-cf-action="refresh">Atualizar</button></div>`;
  }

  function renderTabs() {
    return `<nav class="cashflow-tabs" role="tablist" aria-label="Seções do Fluxo de Caixa">${TABS.map(([id, label]) => `<button type="button" role="tab" aria-selected="${state.activeTab === id}" class="cashflow-tab ${state.activeTab === id ? "active" : ""}" data-cf-tab="${id}">${label}</button>`).join("")}</nav>`;
  }

  function filteredByDate(rows, dateKey) {
    return rows.filter((row) => (!state.filters.from || String(row[dateKey] || "").slice(0, 10) >= state.filters.from)
      && (!state.filters.to || String(row[dateKey] || "").slice(0, 10) <= state.filters.to));
  }

  function newestFirst(left, right, dateKey) {
    return String(right[dateKey] || "").slice(0, 10).localeCompare(String(left[dateKey] || "").slice(0, 10));
  }

  function paginatedRows(tableId, tableLabel, rows) {
    const totalPages = Math.ceil(rows.length / CASHFLOW_PAGE_SIZE);
    const currentPage = Math.min(
      Math.max(Number(state.pages[tableId]) || 1, 1),
      Math.max(totalPages, 1),
    );
    state.pages[tableId] = currentPage;
    const startIndex = (currentPage - 1) * CASHFLOW_PAGE_SIZE;
    const pageRows = rows.slice(startIndex, startIndex + CASHFLOW_PAGE_SIZE);
    const firstRecord = pageRows.length ? startIndex + 1 : 0;
    const lastRecord = startIndex + pageRows.length;
    const pagination = totalPages > 1
      ? `<nav class="cashflow-pagination" data-cf-pagination="${escapeHtml(tableId)}" data-cf-total-pages="${totalPages}" aria-label="Paginação da tabela ${escapeHtml(tableLabel)}">
          <span class="cashflow-pagination-summary" aria-live="polite">Página ${currentPage} de ${totalPages} · Exibindo ${firstRecord}–${lastRecord} de ${rows.length} registros</span>
          <div class="cashflow-pagination-actions">
            <button class="quiet-action compact-action" type="button" data-cf-page="${currentPage - 1}" aria-label="Página anterior"${currentPage <= 1 ? " disabled" : ""}>Anterior</button>
            <button class="quiet-action compact-action" type="button" data-cf-page="${currentPage + 1}" aria-label="Próxima página"${currentPage >= totalPages ? " disabled" : ""}>Próxima</button>
          </div>
        </nav>`
      : "";
    return { rows: pageRows, pagination };
  }

  function rowsForReceipt(receiptId) {
    return (state.data.receiptLines || []).filter((line) => String(line.receipt_id) === String(receiptId));
  }

  function receiptTable() {
    const data = state.data;
    const bids = accessibleBids();
    const rows = filteredByDate(data.receipts.filter((row) => !row.reversed_at), "received_on");
    if (!rows.length) return emptyState("Nenhum recebimento encontrado", "Os recebimentos aparecem depois da confirmação de um crédito vinculado a um item vencido, com ou sem nota fiscal.");
    const page = paginatedRows("receipts", "Recebimentos", rows);
    const body = page.rows.map((receipt) => {
      const bid = bidInfo(bids, receipt.bid_id);
      const lines = rowsForReceipt(receipt.id);
      const itemNumbers = [...new Set(lines.map((line) => {
        const invoice = line.invoice_id == null ? null : data.allInvoices.find((row) => String(row.id) === String(line.invoice_id));
        const item = data.awardedItems.find((row) => String(row.quotation_item_id) === String(line.quotation_item_id));
        const itemNumber = invoice?.item_number ?? item?.item_number;
        return itemNumber == null ? "" : String(itemNumber).trim();
      }).filter(Boolean))];
      const itemText = itemNumbers.join(", ");
      const escapedItemText = escapeHtml(itemText);
      return `<tr><td>${formatDate(receipt.received_on)}</td><td><strong>${escapeHtml(bid.title)}</strong><span class="cashflow-row-sub">Órgão comprador: ${escapeHtml(bid.subtitle)}</span><span class="cashflow-row-sub">${escapeHtml(receipt.payment_reference || paymentMethodLabel(receipt.payment_method))}</span></td>
        <td class="cashflow-receipt-items-cell"><span class="cashflow-receipt-items">${escapedItemText || "—"}</span></td><td class="cashflow-number"><strong>${formatBrl(parseMoneyToCents(receipt.gross_amount))}</strong></td>
        <td class="cashflow-number">${formatBrl(parseMoneyToCents(receipt.cost_total))}</td><td class="cashflow-number">${formatBrl(parseMoneyToCents(receipt.expense_reserve_amount))}</td>
        <td class="cashflow-number"><strong>${formatBrl(parseMoneyToCents(receipt.distributable_profit))}</strong></td><td><button class="text-action" type="button" data-cf-action="receipt-detail" data-id="${escapeHtml(receipt.id)}">Detalhes</button></td></tr>`;
    }).join("");
    return `<div class="cashflow-table-wrap"><table class="cashflow-table"><thead><tr><th>Data do crédito</th><th>Edital</th><th class="cashflow-receipt-items-cell">N° DO ITEM</th><th class="cashflow-number">Recebido</th><th class="cashflow-number">Custos</th><th class="cashflow-number">Reserva</th><th class="cashflow-number">Lucro distribuído</th><th>Ações</th></tr></thead><tbody>${body}</tbody></table></div>${page.pagination}`;
  }

  function expenseTable() {
    const rows = filteredByDate(state.data.expenses.filter((row) => !row.reversed_at), "occurred_on")
      .sort((left, right) => newestFirst(left, right, "occurred_on"));
    if (!rows.length) return emptyState("Nenhuma despesa encontrada", "Registre despesas da empresa para acompanhar valores a receber ou antecipações de participantes para acompanhar valores a devolver.");
    const page = paginatedRows("expenses", "Despesas", rows);
    const refunds = buildExpenseRefunds(state.data);
    return `<div class="cashflow-table-wrap"><table class="cashflow-table"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Pago por</th><th class="cashflow-number">Valor</th><th>Tratamento</th><th>Situação</th><th></th></tr></thead><tbody>${page.rows.map((expense) => {
      const paidBy = expense.payer_type === "company" ? "Empresa" : partyName(state.data, expense.payer_party_id);
      const refunded = refunds.get(String(expense.id)) || 0;
      const direction = cashflowExpenseReimbursementDirection(expense);
      const remaining = direction === "none" ? 0 : Math.max(0, parseMoneyToCents(expense.amount) - refunded);
      const treatment = direction === "receivable" ? "Reembolso da empresa" : expense.profit_treatment === "included_in_item_cost" ? "Custo já considerado no item" : expense.profit_treatment === "outside_reserve" ? "Fora da reserva" : "Usou reserva de despesas";
      const status = remaining > 0 && direction === "receivable"
        ? `<span class="cashflow-badge warning">A receber ${formatBrl(remaining)}</span>`
        : remaining > 0 && direction === "payable"
          ? `<span class="cashflow-badge warning">Pendente</span><span class="cashflow-row-sub">A devolver ${formatBrl(remaining)}</span>`
          : direction === "receivable"
            ? `<span class="cashflow-badge success">Recebido</span>`
            : direction === "payable"
              ? `<span class="cashflow-badge success">Pago</span>`
              : `<span class="cashflow-badge success">Sem pendência</span>`;
      const reimbursementAction = direction === "receivable" ? "Registrar recebimento" : "Reembolsar";
      return `<tr><td>${formatDate(expense.occurred_on)}</td><td><strong>${escapeHtml(expense.description)}</strong>${expense.proof_storage_path ? `<span class="cashflow-row-sub">Comprovante disponível</span>` : ""}</td><td>${escapeHtml(expense.category)}</td><td>${escapeHtml(paidBy)}</td><td class="cashflow-number"><strong>${formatBrl(parseMoneyToCents(expense.amount))}</strong></td><td>${escapeHtml(treatment)}</td><td>${status}</td><td>${expense.proof_storage_path ? `<button type="button" class="text-action" data-cf-action="view-proof" data-path="${escapeHtml(expense.proof_storage_path)}">Comprovante</button>` : ""}${remaining > 0 && isAdmin() ? ` <button type="button" class="text-action" data-cf-action="reimburse" data-id="${escapeHtml(expense.id)}">${reimbursementAction}</button>` : ""}</td></tr>`;
    }).join("")}</tbody></table></div>${page.pagination}`;
  }

  function reimbursementTable() {
    const refunds = buildExpenseRefunds(state.data);
    const { expenses, payments } = reimbursementTableRows(state.data, state.filters);
    if (!expenses.length && !payments.length) return emptyState("Nenhum reembolso encontrado", "Despesas reembolsáveis e pagamentos registrados aparecem aqui conforme as datas selecionadas.");
    const expensePage = paginatedRows("reimbursement-expenses", "Despesas de origem", expenses);
    const paymentPage = paginatedRows("reimbursement-payments", "Lançamentos de reembolso", payments);
    const expenseById = new Map(state.data.expenses.map((expense) => [String(expense.id), expense]));
    const expenseTable = expenses.length ? `<div class="cashflow-table-wrap"><table class="cashflow-table"><thead><tr><th>Despesa de origem</th><th>Pagador</th><th class="cashflow-number">Valor original</th><th class="cashflow-number">Já recebido / devolvido</th><th class="cashflow-number">Saldo pendente</th><th>Situação / ação</th></tr></thead><tbody>${expensePage.rows.map((expense) => {
      const refunded = refunds.get(String(expense.id)) || 0;
      const amount = parseMoneyToCents(expense.amount);
      const remaining = Math.max(0, amount - refunded);
      const isReceivable = cashflowExpenseReimbursementDirection(expense) === "receivable";
      const payer = isReceivable ? "Empresa" : partyName(state.data, expense.payer_party_id);
      const action = isReceivable ? "Registrar recebimento" : "Registrar pagamento";
      const status = remaining > 0 ? "Pendente" : isReceivable ? "Recebido" : "Pago";
      return `<tr><td><strong>${escapeHtml(expense.description)}</strong><span class="cashflow-row-sub">${formatDate(expense.occurred_on)}</span></td><td>${escapeHtml(payer)}</td><td class="cashflow-number">${formatBrl(amount)}</td><td class="cashflow-number">${formatBrl(refunded)}</td><td class="cashflow-number"><strong>${formatBrl(remaining)}</strong></td><td><span class="cashflow-badge ${remaining > 0 ? "warning" : "success"}">${status}</span>${remaining > 0 && isAdmin() ? ` <button type="button" class="primary-action small-action" data-cf-action="reimburse" data-id="${escapeHtml(expense.id)}">${action}</button>` : ""}</td></tr>`;
    }).join("")}</tbody></table></div>${expensePage.pagination}` : "";
    const paymentTable = payments.length ? `<h3 class="cashflow-section-title">Lançamentos de reembolso</h3><div class="cashflow-table-wrap"><table class="cashflow-table"><thead><tr><th>Data</th><th>Despesa de origem</th><th>Tipo</th><th>Forma de pagamento</th><th class="cashflow-number">Valor</th></tr></thead><tbody>${paymentPage.rows.map((payment) => {
      const expense = expenseById.get(String(payment.expense_id));
      const type = cashflowExpenseReimbursementDirection(expense) === "receivable" ? "Recebido da empresa" : "Devolvido ao participante";
      return `<tr><td>${formatDate(payment.paid_on)}</td><td>${escapeHtml(expense.description)}</td><td>${type}</td><td>${escapeHtml(paymentMethodLabel(payment.payment_method))}</td><td class="cashflow-number"><strong>${formatBrl(parseMoneyToCents(payment.amount))}</strong></td></tr>`;
    }).join("")}</tbody></table></div>${paymentPage.pagination}` : "";
    return `${expenseTable}${paymentTable}`;
  }

  function withdrawalTable() {
    const bids = accessibleBids();
    const sortedWithdrawals = cashflowWithdrawalsForAccessibleBids(state.data.withdrawals, bids).sort((left, right) =>
      newestFirst(left, right, "withdrawn_on"));
    const rows = filteredByDate(sortedWithdrawals, "withdrawn_on");
    if (!rows.length) return emptyState("Nenhum saque registrado", "Quando uma retirada for registrada, ela aparecerá nesta lista.");
    const page = paginatedRows("withdrawals", "Saques", rows);
    const users = getUsers() || [];
    return `<div class="cashflow-table-wrap"><table class="cashflow-table"><thead><tr><th>Autor do saque</th><th>Quem recebeu o saque</th><th class="cashflow-number">Valor do saque</th><th>Data do saque</th><th>Nº do edital</th></tr></thead><tbody>${page.rows.map((withdrawal) => {
      const actor = users.find((user) => String(user.auth_user_id) === String(withdrawal.actor_id));
      const actorName = actor?.display_name || actor?.full_name || actor?.name || "Usuário do GLL";
      return `<tr><td>${escapeHtml(actorName)}</td><td>${escapeHtml(partyName(state.data, withdrawal.participant_id))}</td><td class="cashflow-number"><strong>${formatBrl(parseMoneyToCents(withdrawal.amount))}</strong></td><td>${formatDate(withdrawal.withdrawn_on)}</td><td>${escapeHtml(bidName(bids, withdrawal.bid_id))}</td></tr>`;
    }).join("")}</tbody></table></div>${page.pagination}`;
  }

  function participantRows() {
    return cashflowParticipantSummary({
      receipts: state.data.receipts,
      allocations: state.data.allocations,
      withdrawals: state.data.withdrawals,
      participants: activeParticipants(),
      bids: accessibleBids(),
    });
  }

  function participantTable() {
    const rows = participantRows();
    const page = paginatedRows("participants", "Participantes", rows);
    const participantList = activeParticipants();
    const partyTools = isAdmin() ? `<div class="cashflow-toolbar-actions"><button type="button" class="primary-action" data-cf-action="new-participant">Novo participante</button></div>` : "";
    const memberTable = page.rows.length
      ? `<div class="cashflow-table-wrap"><table class="cashflow-table"><thead><tr><th>Participante financeiro</th><th class="cashflow-number">Distribuição padrão</th><th class="cashflow-number">Reservado</th><th class="cashflow-number">Retirado</th><th class="cashflow-number">Disponível</th><th></th></tr></thead><tbody>${page.rows.map((row) => `<tr><td><strong>${escapeHtml(row.participant.name)}</strong></td><td class="cashflow-number">${row.participant.equal_share ? "Divisão igualitária" : `${Number(row.participant.default_share_percent || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`}</td><td class="cashflow-number">${formatBrl(row.reservedCents)}</td><td class="cashflow-number">${formatBrl(row.withdrawnCents)}</td><td class="cashflow-number"><strong>${formatBrl(row.availableCents)}</strong></td><td>${isAdmin() && row.availableCents > 0 ? `<button type="button" class="text-action" data-cf-action="withdraw" data-party="${escapeHtml(row.participant.id)}">Registrar retirada</button>` : ""}</td></tr>`).join("")}</tbody></table></div>${page.pagination}`
      : emptyState("Nenhum saldo para apresentar", "Após recebimentos e distribuições de lucro, os valores consolidados por participante aparecerão aqui.");
    const partiesTable = participantList.length
      ? `<div class="cashflow-party-list"><h3>Participantes financeiros cadastrados</h3>${participantList.map((party) => `<div class="cashflow-party-row"><span><strong>${escapeHtml(party.name)}</strong><small>${party.equal_share ? "Divisão igualitária" : `${Number(party.default_share_percent || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% padrão`}</small></span>${isAdmin() ? `<button type="button" class="text-action" data-cf-action="edit-party" data-id="${escapeHtml(party.id)}">Editar</button>` : ""}</div>`).join("")}</div>`
      : emptyState("Cadastre os participantes financeiros", "As participações são configuráveis por organização. A distribuição de cada recebimento fica registrada por edital e não muda quando o padrão for atualizado.");
    return `<div class="cashflow-section-heading"><div><h2>Distribuição do lucro</h2><p>Reserva, retirada e saldo disponível são consolidados por participante nos editais acessíveis.</p></div>${partyTools}</div>${memberTable}${partiesTable}`;
  }

  function historyTable() {
    const rows = state.data.auditEvents.filter((row) => {
      const date = String(row.created_at || "").slice(0, 10);
      return (!state.filters.from || date >= state.filters.from) && (!state.filters.to || date <= state.filters.to);
    });
    if (!rows.length) return emptyState("Nenhum evento no histórico", "Cada operação financeira e ajuste manual gera um registro de auditoria.");
    const page = paginatedRows("history", "Histórico", rows);
    const users = getUsers() || [];
    return `<div class="cashflow-table-wrap"><table class="cashflow-table"><thead><tr><th>Data e hora</th><th>Alteração</th><th>Edital</th><th>Autor</th><th>Detalhe</th></tr></thead><tbody>${page.rows.map((event) => {
      const actor = users.find((user) => String(user.auth_user_id) === String(event.actor_id));
      const actorName = actor?.display_name || actor?.full_name || actor?.name || "Usuário do GLL";
      const details = event.details && typeof event.details === "object" ? event.details : {};
      const detail = details.description || details.reason || details.reference || (details.amount ? formatBrl(parseMoneyToCents(details.amount)) : "—");
      return `<tr><td>${escapeHtml(new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(event.created_at)))}</td><td><strong>${escapeHtml(historyEventLabel(event.event_type))}</strong></td><td>${event.bid_id ? escapeHtml(bidName(accessibleBids(), event.bid_id)) : "Geral da empresa"}</td><td>${escapeHtml(actorName)}</td><td>${escapeHtml(detail)}</td></tr>`;
    }).join("")}</tbody></table></div>${page.pagination}`;
  }

  function updateCashflowCellTooltips() {
    const cells = workspace.querySelectorAll(".cashflow-table tbody td:not(.cashflow-number)");
    for (const cell of cells) {
      if (cell.querySelector("button, a, input, select, textarea")) continue;

      let content = cell.firstElementChild;
      if (!content?.classList.contains("cashflow-cell-content") || cell.children.length !== 1) {
        content = document.createElement("div");
        content.className = "cashflow-cell-content";
        while (cell.firstChild) content.append(cell.firstChild);
        cell.append(content);
      }

      content.querySelectorAll("[title]").forEach((element) => element.removeAttribute("title"));
      const fullDescription = [...content.childNodes]
        .map((node) => node.textContent.trim())
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/gu, " ")
        .trim();
      content.removeAttribute("title");
      content.removeAttribute("aria-label");
      content.removeAttribute("tabindex");
      if (!fullDescription) continue;

      if (content.scrollHeight > content.clientHeight) {
        content.title = fullDescription;
        content.setAttribute("aria-label", fullDescription);
        content.tabIndex = 0;
      }
    }
  }

  function renderWorkspace() {
    let content = "";
    if (state.activeTab === "receipts") content = receiptTable();
    if (state.activeTab === "expenses") content = expenseTable();
    if (state.activeTab === "reimbursements") content = reimbursementTable();
    if (state.activeTab === "withdrawals") content = withdrawalTable();
    if (state.activeTab === "participants") content = participantTable();
    if (state.activeTab === "history") content = historyTable();
    workspace.innerHTML = `${filterToolbar()}${renderTabs()}<section class="cashflow-panel" role="tabpanel">${content}</section><p class="cashflow-footnote">Os lançamentos são imutáveis. Estornos autorizados e correções preservam a trilha de auditoria.</p>`;
    updateCashflowCellTooltips();
  }

  function render() {
    if (!page || !state.data) return;
    status.classList.add("hidden");
    renderHeaderActions();
    renderDashboard();
    workspace.classList.remove("hidden");
    renderWorkspace();
  }

  async function showPage(force = false) {
    if (state.loadingPromise && !force) return state.loadingPromise;
    if (!isAdmin()) {
      state.data = null;
      state.service = null;
      setStatus("O Fluxo de Caixa contém dados financeiros da organização e está disponível somente para o perfil Administrador.", "danger");
      dashboard.classList.add("hidden");
      workspace.classList.add("hidden");
      return null;
    }
    if (state.data && !force) {
      render();
      return state.data;
    }
    state.status = "loading";
    setStatus("Carregando lançamentos do Fluxo de Caixa…", "info");
    dashboard.classList.add("hidden");
    workspace.classList.add("hidden");
    state.loadingPromise = (async () => {
      try {
        const client = ensureClient();
        state.service = createCashflowService(client);
        state.data = await state.service.load(accessibleBids());
        state.status = "ready";
        state.error = "";
        render();
        return state.data;
      } catch (error) {
        state.status = "error";
        state.error = error.message || "Não foi possível carregar os lançamentos.";
        setStatus(state.error, "danger");
        dashboard.classList.add("hidden");
        workspace.classList.add("hidden");
        return null;
      } finally {
        state.loadingPromise = null;
      }
    })();
    return state.loadingPromise;
  }

  function hide() {
    if (dialog.open) dialog.close();
  }

  function reset() {
    hide();
    state.data = null;
    state.service = null;
    state.status = "idle";
    state.error = "";
    state.distributionOpenRequest += 1;
    state.openingReceipt = false;
    state.activeTab = "receipts";
    state.filters = { from: "", to: "" };
    state.pages = {};
    headerActions.innerHTML = "";
    dashboard.innerHTML = "";
    workspace.innerHTML = "";
    dashboard.classList.add("hidden");
    workspace.classList.add("hidden");
    setStatus("Abra esta página para carregar os lançamentos financeiros.", "info");
  }

  function receiptLineContext(item, invoice = null) {
    const line = invoice
      ? { ...item, unit_sale_cents: invoice.unit_sale_cents }
      : item;
    const alreadyFullyRegistered = receiptItemAlreadyFullyRegistered(item);
    const availableQuantity = Math.max(0, Math.min(item.open_quantity, invoice?.open_quantity ?? item.open_quantity));
    const availableAmount = Math.max(0, Math.min(item.open_amount_cents, invoice?.open_amount_cents ?? item.open_amount_cents));
    const selectable = !alreadyFullyRegistered
      && availableQuantity > 0
      && availableAmount > 0
      && line.unit_sale_cents > 0;
    return { line, availableQuantity, availableAmount, alreadyFullyRegistered, selectable };
  }

  function remainingReceiptLineBalance(form, card, item, invoice = null) {
    const otherLines = [...form.querySelectorAll("[data-cf-line-check]:checked")]
      .filter((checkbox) => {
        const otherCard = checkbox.closest("[data-cf-line-card]");
        return otherCard !== card && String(otherCard?.dataset.cfItemId) === String(item.id);
      });
    const usedQuantity = otherLines.reduce((sum, checkbox) => {
      const otherCard = checkbox.closest("[data-cf-line-card]");
      return sum + (parseFloat(otherCard.querySelector(`[data-cf-quantity="${checkbox.dataset.cfLineCheck}"]`).value || "0") || 0);
    }, 0);
    const usedAmount = otherLines.reduce((sum, checkbox) => {
      const otherCard = checkbox.closest("[data-cf-line-card]");
      try { return sum + parseAmount(otherCard.querySelector(`[data-cf-amount="${checkbox.dataset.cfLineCheck}"]`).value || "0"); } catch { return sum; }
    }, 0);
    const { line } = receiptLineContext(item, invoice);
    const availableQuantity = Math.max(0, Math.min(item.open_quantity - usedQuantity, invoice?.open_quantity ?? item.open_quantity));
    const availableAmount = Math.max(0, Math.min(item.open_amount_cents - usedAmount, invoice?.open_amount_cents ?? item.open_amount_cents));
    return { line, availableQuantity, availableAmount };
  }

  function makeReceiptLineCard(item, invoice = null) {
    const id = String(invoice ? `invoice_${invoice.id}` : `item_${item.id}`).replace(/[^a-zA-Z0-9_-]/g, "_");
    const { line, availableQuantity, availableAmount, alreadyFullyRegistered, selectable } = receiptLineContext(item, invoice);
    const defaultQuantity = selectable ? availableQuantity : 0;
    const defaultAmount = Math.min(availableAmount, saleAmountForQuantity(line, defaultQuantity));
    const cost = defaultCostCents(line, defaultQuantity);
    const reserve = defaultReserveCents(defaultAmount, cost, state.data.settings.default_expense_reserve_percent);
    const profit = Math.max(0, defaultAmount - cost - reserve);
    let shares = [];
    try { shares = splitCentsByParticipantRules(profit, activeParticipants()); } catch { /* An admin can set the distribution manually while defaults are adjusted. */ }
    const allocations = activeParticipants().map((party) => {
      const share = shares.find((row) => String(row.id) === String(party.id));
      return `<label class="cashflow-field cashflow-allocation-field">${escapeHtml(party.name)}<input type="text" inputmode="decimal" name="allocation_${id}_${escapeHtml(party.id)}" value="${escapeHtml(amountAsInput(share?.cents || 0))}" data-cf-allocation="${id}" data-cf-party="${escapeHtml(party.id)}" disabled /></label>`;
    }).join("");
    const source = invoice ? `NF ${escapeHtml(invoice.invoice_number)}` : "Sem nota fiscal";
    return `<article class="cashflow-invoice-card" data-cf-line-card="${id}" data-cf-item-id="${escapeHtml(item.id)}" data-cf-invoice-id="${escapeHtml(invoice?.id || "")}">
      <label class="cashflow-invoice-choice"><input type="checkbox" name="receipt_line_${id}" value="${escapeHtml(invoice?.id || item.id)}" data-cf-line-check="${id}" ${selectable ? "" : "disabled"} /><span class="cashflow-invoice-choice-copy"><strong>${source}</strong><small>Distribuição vinculada a esta nota fiscal</small>${!selectable && !alreadyFullyRegistered ? `<small>Sem saldo disponível para distribuir.</small>` : ""}</span></label>
      <div class="cashflow-line-details" data-cf-line-details="${id}" hidden>
        <div class="cashflow-invoice-fields"><label class="cashflow-field">Quantidade faturada a distribuir<input type="number" min="0" max="${escapeHtml(availableQuantity)}" step="0.0001" name="quantity_${id}" value="0" data-cf-quantity="${id}" disabled /><small data-cf-quantity-limit="${id}">Disponível: ${escapeHtml(availableQuantity)} ${escapeHtml(item.item_unit)}</small></label>
        <label class="cashflow-field">Valor recebido (R$)<input type="text" inputmode="decimal" name="amount_${id}" value="0,00" data-cf-amount="${id}" data-touched="false" disabled /><small data-cf-amount-limit="${id}">Saldo financeiro disponível: ${formatBrl(availableAmount)}.</small></label>
        <label class="cashflow-field">Custo<input type="text" inputmode="decimal" name="cost_${id}" value="${escapeHtml(amountAsInput(cost))}" data-cf-cost="${id}" data-default-cents="${cost}" data-touched="false" disabled /></label>
        <label class="cashflow-field cashflow-field-wide" data-cf-cost-justification-row="${id}" hidden>Justificativa da alteração do custo<textarea name="cost_justification_${id}" rows="2" maxlength="500" data-cf-cost-justification="${id}" disabled></textarea><small>Obrigatória quando o custo for diferente do valor calculado.</small></label>
        <label class="cashflow-field">Reserva de despesas (R$)<input type="text" inputmode="decimal" name="reserve_${id}" value="${escapeHtml(amountAsInput(reserve))}" data-cf-reserve="${id}" data-default-cents="${reserve}" data-touched="false" disabled /></label>
        <label class="cashflow-field">Lucro distribuível (R$)<input type="text" value="${escapeHtml(amountAsInput(profit))}" data-cf-profit="${id}" readonly aria-readonly="true" disabled /></label></div>
        <label class="cashflow-checkbox-field"><input type="checkbox" name="manual_${id}" data-cf-manual="${id}" disabled /><span>Distribuir o lucro deste item manualmente</span></label>
        ${allocations ? `<div class="cashflow-allocation-list" data-cf-allocation-list="${id}"><strong>Distribuição do lucro deste item</strong>${allocations}</div>` : `<p class="cashflow-inline-note">Cadastre participantes financeiros antes de distribuir o lucro.</p>`}
      </div>
    </article>`;
  }

  async function openDistributionDrawer(bidId = "") {
    if (state.openingReceipt) return;
    const requestId = state.distributionOpenRequest + 1;
    state.distributionOpenRequest = requestId;
    state.openingReceipt = true;
    try {
      const refreshedData = await showPage(true);
      if (requestId === state.distributionOpenRequest && refreshedData) distributionDrawer(bidId);
    } finally {
      if (requestId === state.distributionOpenRequest) state.openingReceipt = false;
    }
  }

  function distributionDrawer(bidId) {
    const winningItems = state.data.awardedItems || [];
    const allInvoices = state.data.allInvoices || [];
    const bidsWithItems = eligibleReceiptBids(accessibleBids(), winningItems, allInvoices);
    const invoicedItems = winningItems.filter((item) => receiptSourcesForAwardedItem(item, allInvoices).length > 0);
    const selectedBidId = bidId || "";
    const items = selectedBidId
      ? invoicedItems.filter((item) => String(item.bid_id) === String(selectedBidId))
      : [];
    const bidOptions = [["", "Selecione um edital"], ...bidsWithItems.map((bid) => {
      const label = bidLabel(bid);
      return [String(bid.id), `${label.title} · ${label.subtitle}`];
    })];
    const itemList = !selectedBidId
      ? emptyState("Selecione um edital", "Os itens faturados aparecerão aqui para distribuir o lucro.")
      : items.length
        ? items.map((item) => {
          const itemInvoices = receiptSourcesForAwardedItem(item, allInvoices);
          const billedQuantity = itemInvoices.reduce((sum, invoice) => sum + Number(invoice.invoice_quantity || invoice.quantity || 0), 0);
          const invoiceOpenQuantity = itemInvoices.reduce((sum, invoice) => sum + Number(invoice.open_quantity || 0), 0);
          const availableQuantity = Math.min(item.open_quantity, invoiceOpenQuantity);
          const invoiceCards = itemInvoices
            .map((invoice) => makeReceiptLineCard(item, invoice)).join("");
          const receiptNotice = receiptItemAlreadyFullyRegistered(item)
            ? `<p class="cashflow-inline-note" role="status">Já houve registro de faturamento deste item através da página Fluxo de Caixa.</p>`
            : "";
          return `<section class="cashflow-awarded-item"><header><span><strong>Item ${escapeHtml(item.item_number)} · ${escapeHtml(item.item_description)}</strong><small>${escapeHtml(billedQuantity)} ${escapeHtml(item.item_unit)} faturadas · ${escapeHtml(availableQuantity)} ${escapeHtml(item.item_unit)} disponíveis para distribuir</small></span></header>${receiptNotice}<div class="cashflow-item-lines">${invoiceCards}</div></section>`;
        }).join("")
        : emptyState("Nenhum item faturado", "Registre o faturamento do item no edital antes de distribuir o lucro.");
    const body = `<div class="cashflow-form-grid"><label class="cashflow-field cashflow-field-wide">Edital obrigatório<select name="bid_id" required>${selectOptions(bidOptions, selectedBidId)}</select></label>
      <label class="cashflow-field">Data do crédito<input name="received_on" type="date" value="${dateInputValue()}" required /></label>
      <label class="cashflow-field">Forma de recebimento<select name="payment_method" required>${selectOptions(PAYMENT_METHODS, "transfer")}</select></label>
      <label class="cashflow-field cashflow-field-wide">Referência bancária ou do pagamento<input name="payment_reference" maxlength="120" placeholder="Opcional · ajuda a evitar duplicidade" /></label>
      <label class="cashflow-field cashflow-field-wide">Observações<textarea name="notes" rows="2" maxlength="1000"></textarea></label></div>
      <section class="cashflow-drawer-section"><div><h3>Itens faturados</h3><p>Selecione os itens e quantidades faturadas que deseja distribuir. O saldo restante poderá ser distribuído quando houver novo faturamento.</p></div></section>
      <div class="cashflow-invoice-list">${itemList}</div>
      <div class="cashflow-distribution-panel" data-cf-distribution-panel hidden>
        <p class="cashflow-inline-note" data-cf-receipt-validation role="status" aria-live="polite" hidden></p>
      </div>`;
    openDialog("Distribuir recebimento", "Selecione itens faturados e informe os valores para distribuir o lucro.", body, "Confirmar distribuição", "receipt", true);
    updateReceiptForm();
  }

  function receiptFormLines() {
    const form = dialog.querySelector("form");
    if (!form) return [];
    const lines = [...form.querySelectorAll("[data-cf-line-check]:checked")].map((checkbox) => {
      const id = checkbox.dataset.cfLineCheck;
      const card = checkbox.closest("[data-cf-line-card]");
      const item = state.data.awardedItems.find((row) => String(row.id) === String(card?.dataset.cfItemId));
      const invoiceId = card?.dataset.cfInvoiceId || "";
      const invoice = invoiceId ? state.data.allInvoices.find((row) => String(row.id) === String(invoiceId)) : null;
      if (!item || !invoice) return null;
      const openQuantity = Math.min(item.open_quantity, invoice.open_quantity);
      const openAmountCents = Math.min(item.open_amount_cents, invoice.open_amount_cents);
      const quantityInputValue = parseQuantity(form.querySelector(`[data-cf-quantity="${id}"]`).value, "Quantidade relacionada");
      const amountInputCents = parseAmount(form.querySelector(`[data-cf-amount="${id}"]`).value, "Valor recebido");
      const invoiceReceipt = validateInvoiceReceipt({
        quantity: quantityInputValue,
        openQuantity,
        amountCents: amountInputCents,
        openAmountCents,
      });
      const costCents = parseAmount(form.querySelector(`[data-cf-cost="${id}"]`).value, "Custo");
      const costJustification = String(form.querySelector(`[data-cf-cost-justification="${id}"]`)?.value || "").trim();
      if (costCents !== defaultCostCents(item, invoiceReceipt.quantity) && costJustification.length < 5) {
        throw new Error("Informe uma justificativa de pelo menos 5 caracteres para alterar o custo.");
      }
      const reserveCents = parseAmount(form.querySelector(`[data-cf-reserve="${id}"]`).value, "Reserva de despesas");
      const line = validateReceiptLine({ amountCents: invoiceReceipt.amountCents, costCents, reserveCents });
      return { id, item, invoice, quantity: invoiceReceipt.quantity, amountCents: invoiceReceipt.amountCents, costCents, costJustification, reserveCents, profitCents: line.profitCents, lossCents: line.lossCents };
    }).filter(Boolean);
    const totalsByItem = new Map();
    for (const line of lines) {
      const total = totalsByItem.get(String(line.item.id)) || { quantity: 0, amountCents: 0, item: line.item };
      total.quantity += line.quantity;
      total.amountCents += line.amountCents;
      totalsByItem.set(String(line.item.id), total);
    }
    for (const total of totalsByItem.values()) {
      if (total.quantity > total.item.open_quantity + 0.0000001) throw new Error(`A quantidade total selecionada supera o saldo do item ${total.item.item_number}.`);
      if (total.amountCents > total.item.open_amount_cents) throw new Error(`O valor total selecionado supera o saldo financeiro do item ${total.item.item_number}.`);
    }
    return lines;
  }

  function updateReceiptForm() {
    const form = dialog.querySelector("form");
    if (!form || state.drawerKind !== "receipt") return;
    const reservePercent = Number(state.data.settings.default_expense_reserve_percent || 0);
    const distributionPanel = form.querySelector("[data-cf-distribution-panel]");
    if (distributionPanel) distributionPanel.hidden = !form.querySelector("[data-cf-line-check]:checked");
    for (const card of form.querySelectorAll("[data-cf-line-card]")) {
      const id = card.dataset.cfLineCard;
      const checkbox = card.querySelector(`[data-cf-line-check="${id}"]`);
      const checked = Boolean(checkbox?.checked);
      const details = card.querySelector(`[data-cf-line-details="${id}"]`);
      if (details) details.hidden = !checked;
      card.classList.toggle("is-selected", checked);
      const manual = card.querySelector(`[data-cf-manual="${id}"]`);
      if (manual) manual.disabled = !checked;
      for (const input of card.querySelectorAll("input, select, textarea")) {
        if (input.type !== "checkbox") input.disabled = !checked || (input.dataset.cfAllocation && !manual?.checked);
      }
      if (!checked) continue;
      const item = state.data.awardedItems.find((row) => String(row.id) === String(card.dataset.cfItemId));
      const invoiceId = card.dataset.cfInvoiceId || "";
      const invoice = invoiceId ? state.data.allInvoices.find((row) => String(row.id) === String(invoiceId)) : null;
      if (!item) continue;
      const { line, availableQuantity, availableAmount } = remainingReceiptLineBalance(form, card, item, invoice);
      const quantityInput = card.querySelector(`[data-cf-quantity="${id}"]`);
      quantityInput.max = String(availableQuantity);
      card.querySelector(`[data-cf-quantity-limit="${id}"]`).textContent = `Disponível: ${availableQuantity} ${item.item_unit}`;
      card.querySelector(`[data-cf-amount-limit="${id}"]`).textContent = `Saldo financeiro disponível: ${formatBrl(availableAmount)}.`;
      const quantity = parseFloat(quantityInput.value || "0") || 0;
      const amountInput = card.querySelector(`[data-cf-amount="${id}"]`);
      const defaultAmountCents = Math.min(availableAmount, saleAmountForQuantity(line, quantity));
      let amountCents = defaultAmountCents;
      if (amountInput.dataset.touched !== "true") {
        amountInput.value = amountAsInput(defaultAmountCents);
        amountInput.dataset.touched = "false";
      } else {
        try { amountCents = parseAmount(amountInput.value, "Valor recebido"); } catch { amountCents = 0; }
      }
      const costInput = card.querySelector(`[data-cf-cost="${id}"]`);
      const reserveInput = card.querySelector(`[data-cf-reserve="${id}"]`);
      const nextDefaultCost = defaultCostCents(line, quantity);
      if (costInput.dataset.touched !== "true") costInput.value = amountAsInput(nextDefaultCost);
      costInput.dataset.defaultCents = String(nextDefaultCost);
      let costCents = nextDefaultCost;
      if (costInput.dataset.touched === "true") {
        try { costCents = parseAmount(costInput.value, "Custo"); } catch { costCents = 0; }
      }
      const costChanged = costCents !== nextDefaultCost;
      const costJustificationRow = card.querySelector(`[data-cf-cost-justification-row="${id}"]`);
      const costJustificationInput = card.querySelector(`[data-cf-cost-justification="${id}"]`);
      if (costJustificationRow) costJustificationRow.hidden = !costChanged;
      if (costJustificationInput) {
        costJustificationInput.required = costChanged;
        costJustificationInput.disabled = !checked || !costChanged;
      }
      const nextDefaultReserve = defaultReserveCents(amountCents, costCents, reservePercent);
      const reserveCents = reserveInput.dataset.touched !== "true"
        ? nextDefaultReserve
        : (() => { try { return parseAmount(reserveInput.value); } catch { return 0; } })();
      if (reserveInput.dataset.touched !== "true") reserveInput.value = amountAsInput(nextDefaultReserve);
      const profitCents = Math.max(0, amountCents - costCents - reserveCents);
      card.querySelector(`[data-cf-profit="${id}"]`).value = amountAsInput(profitCents);
      const allocationFields = [...card.querySelectorAll(`[data-cf-allocation="${id}"]`)];
      if (allocationFields.every((field) => field.dataset.touched !== "true")) {
        let split = [];
        try { split = splitCentsByParticipantRules(profitCents, activeParticipants()); } catch { /* Manual distribution remains available. */ }
        for (const field of allocationFields) {
          const amount = split.find((share) => String(share.id) === String(field.dataset.cfParty))?.cents || 0;
          field.value = amountAsInput(amount);
        }
      }
      for (const field of allocationFields) field.disabled = !checked || !manual?.checked;
    }
    const validation = form.querySelector("[data-cf-receipt-validation]");
    try {
      const lines = receiptFormLines();
      let message = lines.length ? "" : "Marque ao menos uma nota fiscal para distribuir o lucro.";
      for (const line of lines) {
        if (!form.querySelector(`[data-cf-manual="${line.id}"]`)?.checked) continue;
        const allocationTotal = activeParticipants().reduce((sum, party) => {
          const field = form.querySelector(`[data-cf-allocation="${line.id}"][data-cf-party="${party.id}"]`);
          return sum + parseAmount(field?.value || "0", "Distribuição do participante");
        }, 0);
        if (allocationTotal !== line.profitCents) message = "A distribuição manual precisa totalizar o lucro do item marcado.";
      }
      validation.textContent = message;
      validation.hidden = !message;
    } catch (error) {
      validation.textContent = error.message;
      validation.hidden = false;
    }
  }

  function expenseDrawer() {
    const options = [["company", "Empresa"], ["participant", "Participante financeiro"]];
    const payerOptions = activeParticipants().map((party) => [String(party.id), party.name]);
    const bidOptions = cashflowExpenseBidOptions(accessibleBids());
    const body = `<div class="cashflow-form-grid"><label class="cashflow-field cashflow-field-wide">Descrição<input name="description" maxlength="180" required /></label>
      <label class="cashflow-field">Categoria<input name="category" maxlength="80" required placeholder="Ex.: tributos, logística, material" /></label>
      <label class="cashflow-field">Valor (R$)<input name="amount" type="text" inputmode="decimal" required /></label>
      <label class="cashflow-field">Data da despesa<input name="occurred_on" type="date" value="${dateInputValue()}" required /></label>
      <label class="cashflow-field">Forma de pagamento<select name="payment_method" required>${selectOptions(PAYMENT_METHODS, "pix")}</select></label>
      <label class="cashflow-field cashflow-field-wide">Edital (opcional)<input name="bid_search" type="search" list="cashflow-expense-bid-options" autocomplete="off" placeholder="Buscar por número ou órgão" aria-describedby="cashflow-expense-bid-hint" /><small id="cashflow-expense-bid-hint">Deixe em branco para registrar uma despesa geral.</small></label>
      <input type="hidden" name="bid_id" value="" />
      <label class="cashflow-field">Quem pagou<select name="payer_type" required>${selectOptions(options, "company")}</select></label>
      <label class="cashflow-field cashflow-payer-field hidden">Pagador cadastrado<select name="payer_party_id">${selectOptions([["", "Selecione quem antecipou"], ...payerOptions])}</select></label>
      <label class="cashflow-field cashflow-field-wide">Observações<textarea name="notes" rows="2" maxlength="1000"></textarea></label>
      <label class="cashflow-field cashflow-field-wide">Comprovante opcional<input type="file" name="proof" accept="application/pdf,image/jpeg,image/png,image/webp" /><small>PDF, JPEG, PNG ou WebP · até 10 MB.</small></label></div>
      <datalist id="cashflow-expense-bid-options">${bidOptions.map((bid) => `<option value="${escapeHtml(bid.label)}"></option>`).join("")}</datalist>
      <p class="cashflow-inline-note">Despesas pagas pela empresa ficam fora do caixa e da reserva até o recebimento do reembolso. Despesas antecipadas por participantes ficam pendentes até o pagamento.</p>`;
    openDialog("Nova despesa", "Registre uma despesa da organização.", body, "Salvar despesa", "expense");
    const payerField = dialog.querySelector(".cashflow-payer-field");
    dialog.querySelector('[name="payer_type"]')?.addEventListener("change", (event) => {
      const isCompany = event.target.value === "company";
      payerField.classList.toggle("hidden", isCompany);
      payerField.querySelector("select").required = !isCompany;
    });
  }

  function reimbursementDrawer(expenseId) {
    const expense = state.data.expenses.find((row) => String(row.id) === String(expenseId));
    if (!expense) return toast("A despesa não está disponível para este perfil.", "error");
    const direction = cashflowExpenseReimbursementDirection(expense);
    if (!["receivable", "payable"].includes(direction)) return toast("Esta despesa não possui saldo de reembolso pendente.", "error");
    const isReceivable = direction === "receivable";
    const already = buildExpenseRefunds(state.data).get(String(expense.id)) || 0;
    const due = parseMoneyToCents(expense.amount) - already;
    const expenseReserveBalance = metrics().expenseReserveBalanceCents;
    const initialReserveLimit = reimbursementPaymentLimitCents({
      pendingCents: due,
      fundingSource: "expense_reserve",
      expenseReserveBalanceCents: expenseReserveBalance,
    });
    const body = `<div class="cashflow-callout"><strong>${isReceivable ? "Empresa" : escapeHtml(partyName(state.data, expense.payer_party_id))}</strong><span>${escapeHtml(expense.description)} · pendente ${formatBrl(due)}</span></div>
      <div class="cashflow-form-grid"><label class="cashflow-field cashflow-field-wide">Reserva disponível para despesas<input type="text" value="${escapeHtml(formatBrl(expenseReserveBalance))}" readonly aria-readonly="true" /></label>
      <label class="cashflow-field">${isReceivable ? "Valor a receber (R$)" : "Valor a devolver (R$)"}<input name="amount" type="text" inputmode="decimal" value="${escapeHtml(amountAsInput(due))}" required /></label>
      <label class="cashflow-field">${isReceivable ? "Data do recebimento" : "Data do pagamento"}<input name="paid_on" type="date" value="${dateInputValue()}" required /></label>
      <label class="cashflow-field">Forma de pagamento<select name="payment_method" required>${selectOptions(PAYMENT_METHODS, "pix")}</select></label>
      ${isReceivable ? "" : `<label class="cashflow-field">Origem dos recursos<select name="funding_source" required><option value="expense_reserve">Reserva de despesas</option><option value="operating_cash">Caixa da empresa</option><option value="other">Outra origem</option></select></label>`}
      <label class="cashflow-field cashflow-field-wide">Observações<textarea name="notes" rows="2" maxlength="500"></textarea></label></div>`;
    openDialog(
      isReceivable ? "Registrar reembolso recebido" : "Registrar pagamento de reembolso",
      isReceivable ? "O recebimento reduz o saldo pendente e aumenta o caixa da empresa." : "O pagamento reduz o saldo devido e o caixa da empresa.",
      body,
      isReceivable ? "Confirmar recebimento" : "Confirmar pagamento",
      "reimbursement",
    );
    const form = dialog.querySelector("form");
    form.dataset.expenseId = String(expense.id);
    form.dataset.pendingCents = String(due);
    form.dataset.expenseReserveBalanceCents = String(expenseReserveBalance);
    if (!isReceivable) {
      const limitNote = document.createElement("p");
      limitNote.className = "cashflow-inline-note cashflow-field-wide";
      limitNote.dataset.cfReimbursementLimitNote = "";
      limitNote.setAttribute("role", "status");
      form.querySelector('[name="amount"]')?.closest("label")?.after(limitNote);
      form.elements.namedItem("amount").value = amountAsInput(initialReserveLimit);
      updateReimbursementPaymentLimit();
    }
  }

  function updateReimbursementPaymentLimit(resetAmount = false) {
    if (state.drawerKind !== "reimbursement") return;
    const form = dialog.querySelector("#cashflowDrawerForm");
    const expense = state.data.expenses.find((row) => String(row.id) === String(form?.dataset.expenseId));
    if (!form || !expense || cashflowExpenseReimbursementDirection(expense) !== "payable") return;

    const amountInput = form.elements.namedItem("amount");
    const fundingSource = form.elements.namedItem("funding_source")?.value || "";
    const pendingCents = Number(form.dataset.pendingCents);
    const expenseReserveBalanceCents = Number(form.dataset.expenseReserveBalanceCents);
    const limitCents = reimbursementPaymentLimitCents({ pendingCents, fundingSource, expenseReserveBalanceCents });
    const usingReserve = fundingSource === "expense_reserve";
    const noReserve = usingReserve && limitCents <= 0;
    const note = form.querySelector("[data-cf-reimbursement-limit-note]");
    const submitButton = form.querySelector('[type="submit"]');

    amountInput.disabled = noReserve;
    amountInput.dataset.limitCents = String(limitCents);
    if (resetAmount || noReserve) amountInput.value = noReserve ? "" : amountAsInput(limitCents);
    amountInput.setCustomValidity("");
    submitButton.disabled = noReserve || state.saving;
    note.hidden = !usingReserve || limitCents >= pendingCents;
    note.textContent = noReserve
      ? "Não há reserva suficiente para efetuar este reembolso."
      : "A reserva disponível permite pagar até " + formatBrl(limitCents) + " deste reembolso.";
  }

  function updateWithdrawalLimit(resetAmount = true) {
    const form = dialog.querySelector("#cashflowDrawerForm");
    if (!form || state.drawerKind !== "withdrawal") return;
    const participantId = String(form.dataset.participantId || "");
    const bidId = String(form.elements.namedItem("bid_id")?.value || "");
    const option = participantRows().find((row) => String(row.participant.id) === participantId)
      ?.withdrawalOptions.find((row) => String(row.bidId) === bidId);
    const summary = form.querySelector("[data-cf-withdrawal-summary]");
    const amountInput = form.elements.namedItem("amount");
    const submitButton = form.querySelector('[type="submit"]');

    if (!option) {
      if (summary) summary.textContent = "Não há saldo disponível neste edital.";
      if (amountInput) {
        amountInput.disabled = true;
        amountInput.dataset.limitCents = "0";
      }
      if (submitButton) submitButton.disabled = true;
      return;
    }

    if (summary) summary.textContent = `${bidName(accessibleBids(), option.bidId)} · disponível ${formatBrl(option.availableCents)}`;
    if (amountInput) {
      amountInput.disabled = false;
      amountInput.dataset.limitCents = String(option.availableCents);
      amountInput.setCustomValidity("");
      if (resetAmount) amountInput.value = amountAsInput(option.availableCents);
    }
    if (submitButton) submitButton.disabled = option.availableCents <= 0 || state.saving;
  }

  function withdrawalDrawer(participantId) {
    if (!isAdmin()) return;
    const row = participantRows().find((item) => String(item.participant.id) === String(participantId));
    const options = row?.withdrawalOptions || [];
    if (!row || !options.length) return toast("Não há lucro disponível para retirada neste edital.", "error");
    const selectedOption = options[0];
    const bidField = options.length > 1
      ? `<label class="cashflow-field cashflow-field-wide">Edital para retirada<select name="bid_id" required>${options.map((option) => `<option value="${escapeHtml(option.bidId)}" ${String(option.bidId) === String(selectedOption.bidId) ? "selected" : ""}>${escapeHtml(bidName(accessibleBids(), option.bidId))} · disponível ${escapeHtml(formatBrl(option.availableCents))}</option>`).join("")}</select></label>`
      : `<input type="hidden" name="bid_id" value="${escapeHtml(selectedOption.bidId)}" />`;
    const body = `<div class="cashflow-callout"><strong>${escapeHtml(row.participant.name)}</strong><span data-cf-withdrawal-summary aria-live="polite"></span></div>
      <div class="cashflow-form-grid">${bidField}<label class="cashflow-field">Valor da retirada (R$)<input name="amount" type="text" inputmode="decimal" value="${escapeHtml(amountAsInput(selectedOption.availableCents))}" required /></label>
      <label class="cashflow-field">Data da retirada<input name="withdrawn_on" type="date" value="${dateInputValue()}" required /></label>
      <label class="cashflow-field">Forma de pagamento<select name="payment_method" required>${selectOptions(PAYMENT_METHODS, "pix")}</select></label>
      <label class="cashflow-field cashflow-field-wide">Observações<textarea name="notes" rows="2" maxlength="500"></textarea></label></div>
      <p class="cashflow-inline-note">A retirada é debitada do lucro disponível no edital selecionado e reduz o caixa. Ela não altera despesas nem reembolsos.</p>`;
    openDialog("Registrar retirada", "Retire somente o saldo de lucro disponível do edital selecionado.", body, "Confirmar retirada", "withdrawal");
    dialog.querySelector("form").dataset.participantId = String(row.participant.id);
    updateWithdrawalLimit(false);
  }

  function partyDrawer(party = null) {
    if (party && party.party_type !== "participant") return;
    const body = `<div class="cashflow-form-grid"><label class="cashflow-field cashflow-field-wide">Nome do participante<input name="name" maxlength="160" value="${escapeHtml(party?.name || "")}" required /></label>
      <label class="cashflow-field">Percentual padrão de lucro<input name="share_percent" type="number" min="0" max="100" step="0.01" value="${escapeHtml(party?.default_share_percent ?? "0.00")}" ${party?.equal_share ? "disabled" : ""} /><small>Ignorado na divisão igualitária.</small></label>
      <label class="cashflow-checkbox-field"><input type="checkbox" name="equal_share" ${party?.equal_share ? "checked" : ""} /><span>Dividir igualmente o lucro restante entre os participantes marcados</span></label>
      <label class="cashflow-checkbox-field"><input type="checkbox" name="active" ${party?.active === false ? "" : "checked"} /><span>Cadastro ativo</span></label></div>
      <p class="cashflow-inline-note">Participantes marcados dividem igualmente o lucro restante após os percentuais fixos. O ajuste manual é feito em cada item do recebimento.</p>`;
    openDialog(party ? "Editar participante" : "Novo participante", "Cadastre quem receberá distribuições de lucro.", body, "Salvar cadastro", "party");
    dialog.querySelector("form").dataset.partyId = party?.id || "";
  }

  function receiptDetail(receiptId) {
    const receipt = state.data.receipts.find((row) => String(row.id) === String(receiptId));
    if (!receipt) return;
    const bid = bidInfo(accessibleBids(), receipt.bid_id);
    const lines = rowsForReceipt(receipt.id);
    const allocationRows = state.data.allocations.filter((row) => String(row.receipt_id) === String(receipt.id));
    const lineHtml = lines.map((line) => {
      const invoice = line.invoice_id == null ? null : state.data.allInvoices.find((row) => String(row.id) === String(line.invoice_id));
      const item = state.data.awardedItems.find((row) => String(row.quotation_item_id) === String(line.quotation_item_id));
      const allocations = allocationRows.filter((row) => String(row.receipt_line_id) === String(line.id));
      const source = invoice?.invoice_number ? `NF ${invoice.invoice_number}` : "Sem nota fiscal";
      return `<div class="cashflow-detail-row"><strong>${escapeHtml(source)} · Item ${escapeHtml(invoice?.item_number ?? item?.item_number ?? "—")}</strong><span>${escapeHtml(line.received_quantity)} un. · Recebido ${formatBrl(parseMoneyToCents(line.received_amount))} · Custo ${formatBrl(parseMoneyToCents(line.cost_amount))} · Reserva ${formatBrl(parseMoneyToCents(line.reserve_amount))}</span><span>Lucro desta linha ${formatBrl(parseMoneyToCents(line.profit_amount))} · ${line.distribution_mode === "manual" ? "Distribuição manual" : "Distribuição padrão"}</span>${allocations.map((row) => `<span>${escapeHtml(partyName(state.data, row.participant_id))}: ${formatBrl(parseMoneyToCents(row.amount))}</span>`).join("")}${line.cost_justification ? `<small>Justificativa do custo: ${escapeHtml(line.cost_justification)}</small>` : ""}${line.reserve_justification ? `<small>Justificativa da reserva: ${escapeHtml(line.reserve_justification)}</small>` : ""}</div>`;
    }).join("");
    const body = `<div class="cashflow-callout"><strong>${escapeHtml(bid.title)}</strong><span>Órgão Comprador: ${escapeHtml(bid.subtitle)}</span><span>${formatDate(receipt.received_on)} · ${escapeHtml(paymentMethodLabel(receipt.payment_method))}${receipt.payment_reference ? ` · ${escapeHtml(receipt.payment_reference)}` : ""}</span></div>${lineHtml}<div class="cashflow-calculation"><div><span>Recebido bruto</span><strong>${formatBrl(parseMoneyToCents(receipt.gross_amount))}</strong></div><div><span>Custos</span><strong>${formatBrl(parseMoneyToCents(receipt.cost_total))}</strong></div><div><span>Prejuízo</span><strong>${formatBrl(parseMoneyToCents(receipt.loss_amount))}</strong></div><div><span>Reserva</span><strong>${formatBrl(parseMoneyToCents(receipt.expense_reserve_amount))}</strong></div><div class="cashflow-total-final"><span>Lucro distribuível</span><strong>${formatBrl(parseMoneyToCents(receipt.distributable_profit))}</strong></div></div>${receipt.notes ? `<p>${escapeHtml(receipt.notes)}</p>` : ""}`;
    openDialog(receipt.reversed_at ? "Recebimento estornado" : "Detalhes do recebimento", `Lançamento ${String(receipt.id).slice(0, 8)} · ${formatDate(receipt.received_on)}`, body, "Fechar", "detail");
    dialog.querySelector("[type=submit]").hidden = true;
  }

  function reverseReceiptDrawer(receiptId) {
    const receipt = state.data.receipts.find((row) => String(row.id) === String(receiptId));
    if (!receipt || receipt.reversed_at) return;
    const body = `<div class="cashflow-callout"><strong>${escapeHtml(bidName(accessibleBids(), receipt.bid_id))}</strong><span>${formatBrl(parseMoneyToCents(receipt.gross_amount))} · ${formatDate(receipt.received_on)}</span></div>
      <p>O estorno reduz o saldo de caixa, as reservas e o lucro reconhecido. O banco bloqueia o estorno quando já houver retiradas, despesas comprometidas ou saldo insuficiente.</p>
      <label class="cashflow-field">Motivo do estorno<textarea name="reason" rows="3" maxlength="500" required></textarea></label>
      ${commonConfirmation("Confirmo que este recebimento foi registrado por engano ou precisa ser integralmente estornado.")}`;
    openDialog("Estornar recebimento", "O evento original será preservado e receberá o motivo do estorno.", body, "Confirmar estorno", "reverse-receipt");
    dialog.querySelector("form").dataset.receiptId = String(receipt.id);
  }

  async function viewProof(path) {
    if (!path) return;
    const popup = window.open("about:blank", "_blank");
    try {
      const url = await state.service.signedProofUrl(path);
      if (popup) popup.location.href = url;
      else toast("O navegador bloqueou a nova guia. Tente novamente permitindo pop-ups para o GLL.", "warning");
    } catch (error) {
      popup?.close();
      toast(error.message, "error");
    }
  }

  async function runSubmission(form) {
    if (!isAdmin()) throw new Error("Somente Administradores podem registrar ou alterar lançamentos financeiros.");
    const formData = new FormData(form);
    const confirmation = formData.get("confirmation") === "on";
    const confirmationRequired = state.drawerKind === "reverse-receipt";
    if (confirmationRequired && !confirmation) throw new Error("Confirme que revisou os dados antes de salvar.");

    if (state.drawerKind === "receipt") {
      const bidId = String(formData.get("bid_id") || "");
      if (!bidId) throw new Error("Selecione um edital.");
      const selected = receiptFormLines();
      if (!selected.length) throw new Error("Selecione pelo menos um item faturado para distribuir o lucro.");
      const distributionMode = selected.some((line) => form.querySelector(`[data-cf-manual="${line.id}"]`)?.checked) ? "manual" : "default";
      const lines = selected.map((line) => {
        const formId = line.id;
        let participantAllocations = [];
        const lineDistributionMode = form.querySelector(`[data-cf-manual="${formId}"]`)?.checked ? "manual" : "default";
        if (lineDistributionMode === "default" && line.profitCents > 0) splitCentsByParticipantRules(line.profitCents, activeParticipants());
        if (lineDistributionMode === "manual") {
          participantAllocations = activeParticipants().map((party) => ({
            participantId: party.id,
            amountCents: parseAmount(form.querySelector(`[data-cf-allocation="${formId}"][data-cf-party="${party.id}"]`)?.value || "0", "Distribuição do participante"),
          }));
          const total = participantAllocations.reduce((sum, row) => sum + row.amountCents, 0);
          if (total !== line.profitCents) throw new Error(`A distribuição manual do item ${line.item.item_number} precisa totalizar ${formatBrl(line.profitCents)}.`);
        }
        return {
          invoiceId: line.invoice.id,
          quotationItemId: line.item.quotation_item_id,
          receivedQuantity: line.quantity,
          amountCents: line.amountCents,
          costCents: line.costCents,
          costJustification: line.costJustification,
          reserveCents: line.reserveCents,
          reserveJustification: "",
          distributionMode: lineDistributionMode,
          participantAllocations,
        };
      });
      return state.service.distributeReceipt({
        bidId,
        receivedOn: String(formData.get("received_on") || ""),
        paymentMethod: String(formData.get("payment_method") || ""),
        paymentReference: String(formData.get("payment_reference") || "").trim(),
        notes: String(formData.get("notes") || "").trim(),
        distributionMode,
        distributionJustification: "",
        idempotencyKey: String(formData.get("idempotency_key") || randomId()),
        lines,
      });
    }

    if (state.drawerKind === "expense") {
      const payerType = String(formData.get("payer_type") || "");
      if (payerType !== "company" && payerType !== "participant") throw new Error("Selecione a empresa ou um participante como pagador.");
      const partyId = payerType === "company" ? null : String(formData.get("payer_party_id") || "");
      if (payerType !== "company" && !partyId) throw new Error("Selecione quem antecipou a despesa.");
      const bidSearch = form.elements.namedItem("bid_search");
      const bidSelection = resolveCashflowExpenseBid(formData.get("bid_search"), accessibleBids());
      if (!bidSelection.valid) {
        bidSearch?.setCustomValidity("Selecione um edital da lista ou deixe o campo vazio para uma despesa geral.");
        throw new Error("Selecione um edital da lista ou deixe o campo vazio para uma despesa geral.");
      }
      bidSearch?.setCustomValidity("");
      const profitTreatment = payerType === "company" ? "outside_reserve" : "expense_reserve";
      const justification = "";
      const proof = formData.get("proof");
      if (proof?.size > 10 * 1024 * 1024) throw new Error("O comprovante deve ter no máximo 10 MB.");
      if (proof?.size && !["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(proof.type)) throw new Error("Use PDF, JPEG, PNG ou WebP no comprovante.");
      let proofPath = "";
      try {
        if (proof?.size) proofPath = await state.service.uploadProof(getOrganizationId(), proof);
        const response = await state.service.recordExpense({
          idempotencyKey: String(formData.get("idempotency_key") || randomId()),
          description: String(formData.get("description") || "").trim(),
          category: String(formData.get("category") || "").trim(),
          amountCents: parseAmount(formData.get("amount"), "Valor da despesa"),
          occurredOn: String(formData.get("occurred_on") || ""),
          paymentMethod: String(formData.get("payment_method") || ""),
          payerType,
          payerPartyId: partyId,
          bidId: bidSelection.bidId,
          profitTreatment,
          justification,
          notes: String(formData.get("notes") || "").trim(),
          proofStoragePath: proofPath,
        });
        return response;
      } catch (error) {
        if (proofPath) await state.service.removeProof(proofPath).catch(() => undefined);
        throw error;
      }
    }

    if (state.drawerKind === "reimbursement") {
      const formId = String(form.dataset.expenseId || "");
      const expense = state.data.expenses.find((row) => String(row.id) === formId);
      const remaining = parseMoneyToCents(expense.amount) - (buildExpenseRefunds(state.data).get(formId) || 0);
      const amountCents = parseAmount(formData.get("amount"), "Valor do reembolso");
      const fundingSource = cashflowExpenseReimbursementDirection(expense) === "receivable"
        ? null
        : String(formData.get("funding_source") || "");
      const expenseReserveBalance = metrics().expenseReserveBalanceCents;
      const paymentLimit = reimbursementPaymentLimitCents({
        pendingCents: remaining,
        fundingSource,
        expenseReserveBalanceCents: expenseReserveBalance,
      });
      if (fundingSource === "expense_reserve" && amountCents > paymentLimit) {
        if (paymentLimit <= 0) throw new Error("Não há reserva suficiente para efetuar este reembolso.");
        throw new Error("O valor supera o limite da reserva disponível. Você pode reembolsar até " + formatBrl(paymentLimit) + " agora.");
      }
      if (amountCents <= 0 || amountCents > remaining) throw new Error(`O reembolso precisa ser maior que zero e não superar ${formatBrl(remaining)}.`);
      return state.service.recordReimbursement({
        expenseId: formId,
        amountCents,
        paidOn: String(formData.get("paid_on") || ""),
        paymentMethod: String(formData.get("payment_method") || ""),
        fundingSource,
        notes: String(formData.get("notes") || "").trim(),
        idempotencyKey: randomId(),
      });
    }

    if (state.drawerKind === "withdrawal") {
      if (!isAdmin()) throw new Error("Somente Administradores podem registrar retiradas.");
      const bidId = String(formData.get("bid_id") || "");
      const participantId = String(form.dataset.participantId || "");
      const amountCents = parseAmount(formData.get("amount"), "Valor da retirada");
      const withdrawal = resolveCashflowWithdrawal(participantRows(), participantId, bidId, amountCents);
      if (!withdrawal.valid) throw new Error(`A retirada não pode superar ${formatBrl(withdrawal.availableCents)} disponíveis neste edital.`);
      return state.service.recordWithdrawal({
        bidId: withdrawal.bidId,
        participantId,
        amountCents,
        withdrawnOn: String(formData.get("withdrawn_on") || ""),
        paymentMethod: String(formData.get("payment_method") || ""),
        notes: String(formData.get("notes") || "").trim(),
        idempotencyKey: randomId(),
      });
    }

    if (state.drawerKind === "party") {
      const sharePercent = Number(form.elements.share_percent.value || 0);
      if (!Number.isFinite(sharePercent) || sharePercent < 0 || sharePercent > 100) throw new Error("O percentual padrão deve ficar entre 0% e 100%.");
      return state.service.saveParty({
        id: String(form.dataset.partyId || "") || null,
        name: String(formData.get("name") || "").trim(),
        sharePercent,
        equalShare: formData.get("equal_share") === "on",
        active: formData.get("active") === "on",
      });
    }

    if (state.drawerKind === "reverse-receipt") {
      const reason = String(formData.get("reason") || "").trim();
      if (reason.length < 5) throw new Error("Informe um motivo claro para o estorno.");
      return state.service.reverseReceipt(String(form.dataset.receiptId || ""), reason);
    }

    return null;
  }

  async function onSubmit(event) {
    if (event.target.id !== "cashflowDrawerForm") return;
    event.preventDefault();
    if (state.drawerKind === "detail") {
      closeDialog();
      return;
    }
    if (!event.target.reportValidity()) return;
    const error = dialog.querySelector("[data-cf-error]");
    error.textContent = "";
    state.saving = true;
    const submitButton = event.target.querySelector('[type="submit"]');
    submitButton.disabled = true;
    submitButton.textContent = "Salvando…";
    try {
      const savedRecord = await submitCashflowOperation(runBusy, () => runSubmission(event.target), "Salvando lançamento financeiro…");
      const savedKind = state.drawerKind;
      if (savedKind === "receipt") {
        state.activeTab = "receipts";
        state.filters = { from: "", to: "" };
      } else if (savedKind === "expense" || savedKind === "reimbursement") {
        state.activeTab = savedKind === "expense" ? "expenses" : "reimbursements";
        state.filters = { from: "", to: "" };
      }
      const label = state.drawerKind === "receipt" ? "Distribuição do recebimento registrada" : state.drawerKind === "expense" ? "Despesa registrada" : state.drawerKind === "reimbursement" ? "Reembolso registrado" : state.drawerKind === "withdrawal" ? "Retirada registrada" : state.drawerKind === "reverse-receipt" ? "Recebimento estornado" : state.drawerKind === "party" ? "Cadastro atualizado" : "Ajustes salvos";
      closeDialog();
      onSaved();
      const refreshedData = await showPage(true);
      const visible = savedCashflowRecordIsVisible(refreshedData, savedKind, savedRecord);
      toast(refreshedData && visible ? label : "O lançamento foi enviado, mas não apareceu na consulta. Use Atualizar e confira o Histórico antes de tentar salvar novamente.", refreshedData && visible ? "success" : "warning");
    } catch (errorValue) {
      error.textContent = errorValue.message || "Não foi possível salvar o lançamento.";
      submitButton.disabled = false;
      submitButton.textContent = state.drawerKind === "receipt" ? "Confirmar distribuição" : state.drawerKind === "expense" ? "Salvar despesa" : "Tentar novamente";
    } finally {
      state.saving = false;
    }
  }

  function onInput(event) {
    const target = event.target;
    if (target.matches("[data-cf-filter]")) {
      state.filters[target.dataset.cfFilter] = target.value;
      state.pages = {};
      renderDashboard();
      renderWorkspace();
      return;
    }
    trackDrawerChanges(event);
    if (state.drawerKind === "expense" && target.name === "bid_search") {
      syncExpenseBidSelection(target);
      return;
    }
    if (state.drawerKind === "reimbursement" && target.name === "amount") {
      const limitCents = Number(target.dataset.limitCents);
      try {
        const amountCents = parseMoneyToCents(target.value);
        target.setCustomValidity(amountCents > limitCents
          ? "O valor supera o limite disponível para esta origem de recursos."
          : "");
      } catch {
        target.setCustomValidity("");
      }
    }
    if (state.drawerKind === "withdrawal" && target.name === "amount") {
      const limitCents = Number(target.dataset.limitCents);
      try {
        const amountCents = parseMoneyToCents(target.value);
        target.setCustomValidity(amountCents > limitCents
          ? "O valor supera o saldo disponível neste edital."
          : "");
      } catch {
        target.setCustomValidity("");
      }
    }
    if (target.matches("[data-cf-cost], [data-cf-amount], [data-cf-reserve], [data-cf-allocation]")) target.dataset.touched = "true";
    if (target.matches("[data-cf-quantity], [data-cf-cost], [data-cf-cost-justification], [data-cf-amount], [data-cf-reserve], [data-cf-allocation]")) updateReceiptForm();
  }

  function onChange(event) {
    const target = event.target;
    if (target.matches("[data-cf-filter]")) {
      state.filters[target.dataset.cfFilter] = target.value;
      state.pages = {};
      renderDashboard();
      renderWorkspace();
      return;
    }
    trackDrawerChanges(event);
    if (state.drawerKind === "expense" && target.name === "bid_search") {
      syncExpenseBidSelection(target);
      return;
    }
    if (state.drawerKind === "reimbursement" && target.name === "funding_source") {
      updateReimbursementPaymentLimit(true);
      return;
    }
    if (state.drawerKind === "withdrawal" && target.name === "bid_id") {
      updateWithdrawalLimit(true);
      return;
    }
    if (target.matches("[data-cf-line-check]")) {
      const id = target.dataset.cfLineCheck;
      const card = target.closest("[data-cf-line-card]");
      if (target.checked) {
        const item = state.data.awardedItems.find((row) => String(row.id) === String(card.dataset.cfItemId));
        const invoiceId = card.dataset.cfInvoiceId || "";
        const invoice = invoiceId ? state.data.allInvoices.find((row) => String(row.id) === String(invoiceId)) : null;
        const { line, availableQuantity, availableAmount } = remainingReceiptLineBalance(card.closest("form"), card, item, invoice);
        const quantity = availableQuantity;
        const amount = Math.min(availableAmount, saleAmountForQuantity(line, quantity));
        card.querySelector(`[data-cf-quantity="${id}"]`).value = String(quantity);
        const amountInput = card.querySelector(`[data-cf-amount="${id}"]`);
        amountInput.value = amountAsInput(amount);
        amountInput.dataset.touched = "false";
        const costInput = card.querySelector(`[data-cf-cost="${id}"]`);
        costInput.value = amountAsInput(defaultCostCents(line, quantity));
        costInput.dataset.touched = "false";
        card.querySelector(`[data-cf-cost-justification="${id}"]`).value = "";
        card.querySelector(`[data-cf-reserve="${id}"]`).dataset.touched = "false";
        for (const field of card.querySelectorAll(`[data-cf-allocation="${id}"]`)) field.dataset.touched = "false";
      }
      updateReceiptForm();
      return;
    }
    if (target.matches("[data-cf-manual]")) {
      updateReceiptForm();
      return;
    }
    if (target.name === "equal_share" && state.drawerKind === "party") {
      dialog.querySelector('[name="share_percent"]').disabled = target.checked;
      return;
    }
    if (target.name === "bid_id" && state.drawerKind === "receipt") {
      distributionDrawer(target.value);
      return;
    }
    if (target.name === "payer_type" && state.drawerKind === "expense") {
      const payerField = dialog.querySelector(".cashflow-payer-field");
      const isCompany = target.value === "company";
      payerField.classList.toggle("hidden", isCompany);
      payerField.querySelector("select").required = !isCompany;
    }
  }

  function onClick(event) {
    const target = event.target.closest("[data-cf-action], [data-cf-tab], [data-cf-page], [data-cf-close]");
    if (!target) return;
    if (target.hasAttribute("data-cf-close")) return requestCloseDialog();
    if (target.hasAttribute("data-cf-page")) {
      const pagination = target.closest("[data-cf-pagination]");
      const tableId = pagination?.dataset.cfPagination;
      const nextPage = Number(target.dataset.cfPage);
      const totalPages = Number(pagination?.dataset.cfTotalPages);
      if (!tableId || !Number.isInteger(nextPage) || nextPage < 1 || nextPage > totalPages) return;
      state.pages[tableId] = nextPage;
      renderWorkspace();
      const updatedPagination = [...workspace.querySelectorAll("[data-cf-pagination]")]
        .find((element) => element.dataset.cfPagination === tableId);
      updatedPagination?.querySelector('[data-cf-page]:not([disabled])')?.focus();
      return;
    }
    if (target.dataset.cfTab) {
      state.activeTab = target.dataset.cfTab;
      renderWorkspace();
      return;
    }
    switch (target.dataset.cfAction) {
      case "new-distribution": return openDistributionDrawer();
      case "new-expense": return expenseDrawer();
      case "new-participant": return partyDrawer();
      case "edit-party": {
        const party = state.data.parties.find((row) => String(row.id) === String(target.dataset.id));
        if (party?.party_type === "participant") return partyDrawer(party);
        return undefined;
      }
      case "reimburse": return reimbursementDrawer(target.dataset.id);
      case "withdraw": return isAdmin() ? withdrawalDrawer(target.dataset.party) : undefined;
      case "receipt-detail": return receiptDetail(target.dataset.id);
      case "reverse-receipt": return reverseReceiptDrawer(target.dataset.id);
      case "view-proof": return viewProof(target.dataset.path);
      case "refresh": return showPage(true);
      case "clear-filters":
        state.filters = { from: "", to: "" };
        state.pages = {};
        return render();
      default: return undefined;
    }
  }

  page?.addEventListener("click", onClick);
  page?.addEventListener("input", onInput);
  page?.addEventListener("change", onChange);
  dialog.addEventListener("input", onInput);
  dialog.addEventListener("change", onChange);
  dialog.addEventListener("submit", onSubmit);
  dialog.addEventListener("click", onClick);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) requestCloseDialog();
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    if (state.confirmingDiscard) continueDrawerEditing();
    else requestCloseDialog();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target.closest("[data-cf-discard-continue]")) {
      continueDrawerEditing();
      return;
    }
    if (event.target.closest("[data-cf-discard-confirm]")) closeDialog();
  });
  window.addEventListener("resize", updateCashflowCellTooltips, { passive: true });

  return {
    showPage,
    refresh: () => showPage(true),
    hide,
    reset,
  };
}

window.GLLFinance = Object.freeze({ createCashflowFeature });
