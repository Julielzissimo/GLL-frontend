import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import test from "node:test";
import { downloadButtonAttributes, downloadButtonContent, runButtonDownload } from "../web/download-button.js";
import * as organizationContext from "../web/organization-context.js";

const source = await readFile(new URL("../web/app.js", import.meta.url), "utf8");
const html = await readFile(new URL("../web/index.html", import.meta.url), "utf8");
const styles = await readFile(new URL("../web/styles.css", import.meta.url), "utf8");
const classicSource = source
  .replace(/^import \{ catalogLink, createSupplierCatalog \} from "\.\/supplier-catalog\.js";\r?\n/m, "")
  .replace(/^\uFEFF/, "")
  .replace(/^import \{ createBidPendenciesFeature \} from "\.\/bid-pendencies\.js";\r?\n/m, "")
  .replace(/^import \{ chooseOrganization, organizationPreferenceKey, readTabOrganization, rememberTabOrganization, organizationFetch, mountOrganizationMenu \} from "\.\/organization-context\.js";\r?\n/m, "")
  .replace(
    /^import \{ createBidFollowupFeature \} from "\.\/bid-followup\.js";\r?\n/m,
    "",
  )
  .replace(
    /^import \{ formatCnpj, isValidCnpj \} from "\.\/company-data\.js";\r?\n/m,
    "",
  )
  .replace(
    /^import \{ downloadButtonAttributes, downloadButtonContent, runButtonDownload \} from "\.\/download-button\.js";\r?\n/m,
    "",
  );
const application = classicSource.slice(
  0,
  classicSource.lastIndexOf("void main().catch(() => {"),
);
const user = { id: "profile-1", email: "test@example.test", name: "Teste" };

test("notification dismissals remain separate for each organization", async () => {
  const app = client();
  const methods = Object.getPrototypeOf(app.store);
  const records = new Map();
  app.store.client = {
    from(table) {
      assert.equal(table, "user_notification_states");
      const filters = {};
      const query = {
        select() { return query; },
        eq(key, value) { filters[key] = value; return query; },
        async maybeSingle() { return { data: records.get(`${filters.organization_id}:${filters.user_id}`) || null }; },
        async upsert(row, options) {
          assert.equal(options.onConflict, "organization_id,user_id");
          records.set(`${row.organization_id}:${row.user_id}`, row);
          return { error: null };
        },
      };
      return query;
    },
  };
  app.store.organizationId = "a";
  await methods.saveDismissedNotificationIds.call(app.store, ["document:1"], "uid");
  app.store.organizationId = "b";
  assert.equal((await methods.getDismissedNotificationIds.call(app.store, "uid")).length, 0);
  await methods.saveDismissedNotificationIds.call(app.store, ["document:2"], "uid");
  app.store.organizationId = "a";
  assert.equal((await methods.getDismissedNotificationIds.call(app.store, "uid"))[0], "document:1");
});

test("feed descreve alterações específicas do edital e do orçamento", () => {
  const { bidActivityDescription } = client();
  const event = { bid_id: "bid-1", edital_number: "10/2026", buyer_agency: "Prefeitura", detail: "3", previous_value: "Em Analise", next_value: "Aprovada" };
  assert.equal(bidActivityDescription({ ...event, event_type: "bid_updated" }), "atualizou o edital 10/2026 de Prefeitura");
  assert.equal(bidActivityDescription({ ...event, event_type: "quotation_item_updated" }), "alterou o item 3 do orçamento do edital 10/2026 de Prefeitura");
  assert.equal(bidActivityDescription({ ...event, event_type: "file_added" }), "adicionou o arquivo “3” ao edital 10/2026 de Prefeitura");
  assert.equal(bidActivityDescription({ ...event, event_type: "file_removed" }), "excluiu o arquivo “3” do edital 10/2026 de Prefeitura");
  assert.equal(bidActivityDescription({ ...event, event_type: "status_changed" }), "alterou o status do edital 10/2026 de Prefeitura de Em Cadastro para Aprovada");
  assert.equal(bidActivityDescription({ ...event, event_type: "item_won" }), "marcou o item 3 como vencido no edital 10/2026 de Prefeitura");
});

test("feed e histórico descrevem as operações do Fluxo de Caixa sem exibir detalhes financeiros", () => {
  const app = client();
  const cases = [
    ["Recebimento registrado", "registrou um recebimento no Fluxo de Caixa"],
    ["Recebimento estornado", "estornou um recebimento no Fluxo de Caixa"],
    ["Despesa registrada", "registrou uma despesa no Fluxo de Caixa"],
    ["Reembolso pago", "registrou o pagamento de um reembolso no Fluxo de Caixa"],
    ["Reembolso recebido", "registrou o recebimento de um reembolso no Fluxo de Caixa"],
    ["Retirada de lucro registrada", "registrou uma retirada de lucro no Fluxo de Caixa"],
  ];

  for (const [detail, summary] of cases) {
    const event = {
      bid_id: "bid-1",
      edital_number: "10/2026",
      buyer_agency: "Prefeitura",
      entity_type: "cashflow_audit_events",
      event_type: "cashflow_activity",
      detail,
    };
    assert.equal(app.bidActivityDescription(event), `${summary} do edital 10/2026 de Prefeitura`);
    const presentation = app.bidHistoryPresentation(event);
    assert.equal(presentation.summary, `${summary} do edital.`);
    assert.equal(presentation.detail, "");
  }

  const unexpectedEvent = {
    bid_id: "bid-1",
    edital_number: "10/2026",
    buyer_agency: "Prefeitura",
    event_type: "cashflow_activity",
    detail: "Conta bancária 1234 / R$ 9.999,99",
  };
  const unexpectedSummary = "registrou uma operação financeira no Fluxo de Caixa";
  assert.equal(app.bidActivityDescription(unexpectedEvent), `${unexpectedSummary} do edital 10/2026 de Prefeitura`);
  assert.equal(app.bidHistoryPresentation(unexpectedEvent).summary, `${unexpectedSummary} do edital.`);
});

test("avatar do cabeçalho não é remontado quando o link assinado é renovado", () => {
  const app = client();
  const profile = {
    auth_user_id: "auth-user-1",
    display_name: "Fulana",
    avatar_path: "auth-user-1/foto.webp",
    avatar_signed_url: "https://storage.example.test/foto.webp?token=1",
  };
  app.appState.currentUserAuthId = profile.auth_user_id;
  app.appState.users = [profile];
  app.updateCurrentUserProfile();

  const avatar = app.element("currentUserAvatar");
  const originalMarkup = avatar.innerHTML;
  assert.match(originalMarkup, /token=1/);
  assert.equal(avatar.innerHTMLWrites, 1);

  app.appState.users = [{ ...profile, avatar_signed_url: "https://storage.example.test/foto.webp?token=2" }];
  app.updateCurrentUserProfile();
  assert.equal(avatar.innerHTMLWrites, 1);
  assert.equal(avatar.innerHTML, originalMarkup);

  app.appState.users = [{ ...profile, avatar_path: "auth-user-1/foto-nova.webp", avatar_signed_url: "https://storage.example.test/foto-nova.webp?token=3" }];
  app.updateCurrentUserProfile();
  assert.equal(avatar.innerHTMLWrites, 2);
  assert.match(avatar.innerHTML, /foto-nova\.webp\?token=3/);
});

test("feed da home abrevia descrições longas e permite expandir, recolher ou abrir o edital", () => {
  const app = client();
  app.appState.bidActivity = [{
    bid_id: "bid-1",
    created_at: "2026-10-23T12:00:00Z",
    event_type: "bid_updated",
    actor_name: "Ana",
    edital_number: "10/2026",
    buyer_agency: "Prefeitura",
  }];

  const feed = app.element("homeRecentActivitiesList");
  const description = { scrollWidth: 240, clientWidth: 120 };
  const classes = new Set();
  const attributes = { "aria-expanded": "false" };
  let clickHandler;
  const button = {
    dataset: { recentActivityBid: "bid-1" },
    classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) },
    addEventListener: (name, handler) => { if (name === "click") clickHandler = handler; },
    getAttribute: (name) => attributes[name] ?? null,
    setAttribute: (name, value) => { attributes[name] = String(value); },
    querySelector: () => description,
  };
  feed.querySelectorAll = (selector) => selector === "[data-recent-activity-bid]" ? [button] : [];
  app.context.openedBids = [];
  vm.runInContext("loadBid = (bidId) => openedBids.push(bidId)", app.context);
  vm.runInContext("renderHomeRecentActivities()", app.context);

  assert.match(feed.innerHTML, /class="home-activity-description" id="homeActivityDescription-0"/);
  assert.match(feed.innerHTML, /aria-controls="homeActivityDescription-0"/);
  assert.match(styles, /\.home-activity-description\s*\{[^}]*text-overflow:\s*ellipsis;[^}]*white-space:\s*nowrap;/s);
  assert.match(styles, /\.home-activity-entry\.is-expanded \.home-activity-description/);

  const clickDescription = (detail = 1) => clickHandler({ detail, target: { closest: () => description } });
  clickDescription();
  assert.equal(attributes["aria-expanded"], "true");
  assert.equal(classes.has("is-expanded"), true);
  clickDescription();
  assert.equal(attributes["aria-expanded"], "false");
  assert.equal(classes.has("is-expanded"), false);

  clickHandler({ detail: 0, target: { closest: () => null } });
  assert.equal(attributes["aria-expanded"], "true");
  clickHandler({ detail: 0, target: { closest: () => null } });
  assert.deepEqual(JSON.parse(JSON.stringify(app.context.openedBids)), ["bid-1"]);

  attributes["aria-expanded"] = "false";
  clickHandler({ detail: 1, target: { closest: () => null } });
  assert.deepEqual(JSON.parse(JSON.stringify(app.context.openedBids)), ["bid-1", "bid-1"]);
});

test("avatar do feed renova o link assinado uma vez e mantém as iniciais se a nova imagem falhar", async () => {
  const app = client();
  const profile = {
    auth_user_id: "auth-user-1",
    avatar_path: "auth-user-1/foto.webp",
    avatar_signed_url: "https://storage.example.test/foto.webp?token=expired",
  };
  app.appState.users = [profile];
  app.appState.bidActivity = [{
    bid_id: "bid-1",
    actor_id: profile.auth_user_id,
    actor_name: "Juliel Mendonça",
    created_at: "2026-10-23T12:00:00Z",
    event_type: "bid_updated",
  }];

  const feed = app.element("homeRecentActivitiesList");
  vm.runInContext("renderHomeRecentActivities()", app.context);
  assert.match(feed.innerHTML, /data-home-activity-avatar="true"/);
  assert.match(feed.innerHTML, /data-avatar-fallback="JM"/);

  let refreshCalls = 0;
  let refreshPaths = [];
  app.store.addSignedAvatarUrls = async (users, options) => {
    refreshCalls += 1;
    refreshPaths = options.refreshPaths;
    return [{ ...users[0], avatar_signed_url: "https://storage.example.test/foto.webp?token=fresh" }];
  };

  const avatar = { isConnected: true, image: null, _textContent: "" };
  Object.defineProperty(avatar, "textContent", {
    get() { return this._textContent; },
    set(value) { this._textContent = String(value); this.image = null; },
  });
  avatar.replaceChildren = (image) => { avatar._textContent = ""; avatar.image = image; };
  const image = {
    dataset: {
      avatarUserId: profile.auth_user_id,
      avatarPath: profile.avatar_path,
      avatarFallback: "JM",
    },
    src: profile.avatar_signed_url,
    closest: () => avatar,
    addEventListener(type, listener) {
      if (type === "load") this.loadListener = listener;
    },
  };
  app.context.failedHomeActivityAvatar = image;

  await vm.runInContext("handleHomeRecentActivityAvatarError(failedHomeActivityAvatar)", app.context);
  assert.equal(refreshCalls, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(refreshPaths)), [profile.avatar_path]);
  assert.equal(avatar.textContent, "JM");
  assert.equal(avatar.image, null);
  assert.equal(image.src, "https://storage.example.test/foto.webp?token=fresh");
  assert.equal(app.appState.users[0].avatar_signed_url, image.src);
  image.loadListener();
  assert.equal(avatar.image, image);

  await vm.runInContext("handleHomeRecentActivityAvatarError(failedHomeActivityAvatar)", app.context);
  assert.equal(refreshCalls, 1);
  assert.equal(avatar.textContent, "JM");
  assert.equal(avatar.image, null);
});

test("avatar do feed ignora uma URL renovada depois que o perfil já trocou de foto", async () => {
  const app = client();
  const profile = {
    auth_user_id: "auth-user-1",
    avatar_path: "auth-user-1/foto-antiga.webp",
    avatar_signed_url: "https://storage.example.test/foto-antiga.webp?token=expired",
  };
  app.appState.users = [profile];

  let resolveRefresh;
  app.store.addSignedAvatarUrls = () => new Promise((resolve) => { resolveRefresh = resolve; });
  const avatar = { isConnected: true, image: null, _textContent: "" };
  Object.defineProperty(avatar, "textContent", {
    get() { return this._textContent; },
    set(value) { this._textContent = String(value); this.image = null; },
  });
  avatar.replaceChildren = (image) => { avatar._textContent = ""; avatar.image = image; };
  const image = {
    dataset: {
      avatarUserId: profile.auth_user_id,
      avatarPath: profile.avatar_path,
      avatarFallback: "JM",
    },
    src: profile.avatar_signed_url,
    closest: () => avatar,
  };
  app.context.failedHomeActivityAvatar = image;

  const pendingError = vm.runInContext("handleHomeRecentActivityAvatarError(failedHomeActivityAvatar)", app.context);
  await new Promise((resolve) => setImmediate(resolve));
  app.appState.users[0] = {
    ...profile,
    avatar_path: "auth-user-1/foto-nova.webp",
    avatar_signed_url: "https://storage.example.test/foto-nova.webp?token=current",
  };
  resolveRefresh([{ ...profile, avatar_signed_url: "https://storage.example.test/foto-antiga.webp?token=fresh" }]);
  await pendingError;

  assert.equal(avatar.textContent, "JM");
  assert.equal(avatar.image, null);
  assert.equal(app.appState.users[0].avatar_path, "auth-user-1/foto-nova.webp");
  assert.equal(app.appState.users[0].avatar_signed_url, "https://storage.example.test/foto-nova.webp?token=current");
});

test("número do edital é separado do identificador interno e aceita repetição", () => {
  const app = client();
  const first = app.normalizeBidRecord({ id: "internal-1", edital_number: "10/2026" });
  const second = app.normalizeBidRecord({ id: "internal-2", edital_number: "10/2026" });
  assert.notEqual(first.id, second.id);
  assert.equal(app.bidDisplayNumber(first), "10/2026");
  assert.equal(app.bidDisplayNumber(second), "10/2026");
});

test("arquivo legado é preservado como primeiro anexo do edital", () => {
  const app = client();
  const bid = app.normalizeBidRecord({
    id: "internal-1",
    edital_file_path: "legacy/edital.pdf",
    edital_file_name: "edital.pdf",
    edital_file_type: "application/pdf",
    edital_file_size: 2048,
  });
  assert.deepEqual(
    JSON.parse(JSON.stringify(bid.edital_files)),
    [{ path: "legacy/edital.pdf", name: "edital.pdf", type: "application/pdf", size: 2048 }],
  );
});

test("lista moderna vazia não restaura um anexo legado removido", () => {
  const app = client();
  assert.deepEqual(
    JSON.parse(JSON.stringify(app.normalizeBidAttachments({ edital_files: [], edital_file_path: "legacy/removido.pdf" }))),
    [],
  );
});

test("edital aceita quatro arquivos e rejeita o quinto", () => {
  const app = client();
  const files = Array.from({ length: 4 }, (_, index) => ({ name: `arquivo-${index + 1}.pdf`, size: 1024 }));
  assert.doesNotThrow(() => app.validateEditalFiles(files, 0));
  assert.throws(
    () => app.validateEditalFiles([{ name: "quinto.pdf", size: 1024 }], 4),
    /no máximo 4 arquivos/,
  );
});

test("cada arquivo do edital mantém o limite individual de 20 MB", () => {
  const app = client();
  assert.throws(
    () => app.validateEditalFiles([{ name: "grande.pdf", size: 20 * 1024 * 1024 + 1 }], 0),
    /grande\.pdf.*20 MB/,
  );
});

test("selecionar arquivos em edital aberto salva os anexos automaticamente", async () => {
  const app = client();
  const bid = { id: "TEST-1", status: "Em Cadastro", edital_files: [] };
  app.appState.bids = [bid];
  app.appState.currentBidId = bid.id;
  app.appState.originalBidId = bid.id;
  app.element("editalFile").files = [{ name: "edital.pdf", size: 1024, type: "application/pdf" }];
  app.element("editalFile").value = "C:\\fakepath\\edital.pdf";

  let saved;
  let resolveUpload;
  app.store.saveBidAttachments = (bidId, files) => {
    saved = { bidId, files: Array.from(files) };
    return new Promise((resolve) => { resolveUpload = resolve; });
  };

  assert.match(source, /refs\.editalFile\.addEventListener\("change", handleBidAttachmentSelection\)/);
  const upload = vm.runInContext("handleBidAttachmentSelection()", app.context);

  assert.match(app.element("editalAttachmentList").innerHTML, /attachment-upload-spinner/);
  assert.match(app.element("editalAttachmentList").innerHTML, /attachment-upload-progress/);
  assert.match(app.element("editalAttachmentList").innerHTML, /attachment-panel-pending/);
  assert.match(app.element("editalAttachmentList").innerHTML, /edital\.pdf/);
  assert.match(app.element("editalAttachmentList").innerHTML, /Salvamento em andamento/);
  assert.match(app.element("editalAttachmentList").innerHTML, /class="attachment-upload-status" role="status"/);
  assert.match(app.element("editalAttachmentList").innerHTML, /Salvando arquivo\.\.\./);
  assert.doesNotMatch(app.element("editalAttachmentHelp").textContent, /Salvando os arquivos automaticamente/);
  assert.equal(app.element("editalAttachmentList").attributes["aria-busy"], "true");

  resolveUpload([{ path: "TEST-1/edital.pdf", name: "edital.pdf", type: "application/pdf", size: 1024 }]);
  await upload;

  assert.equal(saved.bidId, bid.id);
  assert.equal(saved.files[0].name, "edital.pdf");
  assert.equal(app.appState.bids[0].edital_files[0].path, "TEST-1/edital.pdf");
  assert.equal(app.element("editalFile").value, "");
  assert.match(app.element("editalAttachmentHelp").textContent, /salvos automaticamente/i);
  assert.doesNotMatch(app.element("editalAttachmentList").innerHTML, /attachment-upload-spinner/);
  assert.equal(app.element("editalAttachmentList").attributes["aria-busy"], "false");
});

test("pesquisa dinâmica localiza edital por órgão, modalidade, número e prazo de entrega", () => {
  const app = client();
  const bid = app.normalizeBidRecord({
    id: "internal-1",
    edital_number: "PE 10/2026",
    buyer_agency: "Município de São José",
    bid_type: "Pregao Eletronico",
    quotation_id: 1,
  });
  app.appState.quotations = [{ id: 1, delivery_deadline: "30 dias" }];

  assert.equal(app.bidMatchesSearch(bid, "sao jose"), true);
  assert.equal(app.bidMatchesSearch(bid, "pregao eletronico"), true);
  assert.equal(app.bidMatchesSearch(bid, "10/2026"), true);
  assert.equal(app.bidMatchesSearch(bid, "30 dias"), true);
  assert.equal(app.bidMatchesSearch(bid, "45 dias"), false);
  assert.equal(app.bidMatchesSearch(bid, ""), true);
});

test("modalidades equivalentes de pregão eletrônico são tratadas como um único tipo", () => {
  const app = client();
  const canonical = "Pregao Eletronico";

  for (const value of ["Pregao Eletronico", "Pregão Eletrônico", "Pregão - Eletrônico"]) {
    assert.equal(app.normalizeBidType(value), canonical);
    assert.equal(app.normalizeBidRecord({ id: "bid-1", bid_type: value }).bid_type, canonical);
  }

  assert.equal(app.normalizeBidType("Concorrência"), "Concorrência");
});

test("campo da lista de licitações usa rótulo de pesquisa dinâmica e atualiza enquanto digita", () => {
  assert.match(html, /Pesquisa dinâmica<input id="filterSearch" type="search"/);
  assert.match(source, /refs\.filterSearch\.addEventListener\("input", renderBids\)/);
});

test("troca voluntária de senha atualiza apenas a conta autenticada pelo Auth", async () => {
  const app = client();
  const account = vm.runInContext("new SupabaseStore()", app.context);
  let attributes;
  account.client = { auth: { updateUser: async (value) => { attributes = value; return { error: null }; } } };

  await account.updateOwnPassword("SenhaNova123!");

  assert.equal(JSON.stringify(attributes), JSON.stringify({ password: "SenhaNova123!" }));
  account.client.auth.updateUser = async () => ({ error: new Error("senha recusada") });
  await assert.rejects(account.updateOwnPassword("SenhaNova123!"), /senha recusada/);
});

test("pendências ausentes durante a publicação não impedem o carregamento da sessão", async () => {
  const app = client();
  const store = vm.runInContext("new SupabaseStore()", app.context);
  const query = { select() { return this; }, order() { return this; }, async range() { return { error: { code: "PGRST205" } }; } };
  store.open = async () => ({ from: () => query });
  assert.equal((await store.getAll("bid_pendencies")).length, 0);
  query.range = async () => ({ error: { code: "42501", message: "acesso negado" } });
  await assert.rejects(store.getAll("bid_pendencies"), /acesso negado/);
});

test("modal de orçamento exibe somente orçamentos ainda não vinculados a edital", () => {
  const app = client();
  const quotations = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const bids = [
    { id: "edital-1", quotation_id: 1 },
    { id: "edital-2", quotation_id: null },
    { id: "edital-3", quotation_id: "3" },
  ];
  assert.deepEqual(
    JSON.parse(JSON.stringify(app.availableBidQuotations(quotations, bids))),
    [{ id: 2 }],
  );
});

test("aba do edital usa o fluxo de orçamento com vínculo, criação e cadastro de itens", () => {
  assert.match(html, /id="itemsTabButton"[^>]*>Orçamento<\/button>/);
  assert.match(html, /id="linkExistingBidQuotationButton"/);
  assert.match(html, /Vincular orçamento existente/);
  assert.match(html, /id="createBidQuotationButton"/);
  assert.match(html, /Criar novo orçamento/);
  assert.match(html, /id="quotationCep"/);
  assert.match(html, /id="quotationDeliveryDeadline"/);
  assert.match(html, /id="openQuotationItemModalButton"[^>]*>Cadastrar Item<\/button>/);
  assert.match(source, /await store\.setBidQuotation\(bidContextId, savedId\)/);
  assert.match(source, /async function startBidQuotationCreation\(\)[\s\S]*await store\.saveQuotation\([\s\S]*openQuotationItemModal\(\)/);
});

test("operações remotas de orçamento e edital usam a transação do servidor", () => {
  assert.match(source, /rpc\("save_bid_item_consistently"/);
  assert.doesNotMatch(
    source.slice(source.indexOf("class SupabaseStore"), source.indexOf("const store = createStore()")),
    /await this\.syncBidWithQuotation\(data\.id, data\.quotation_id\)/,
  );
  assert.match(
    source,
    /Ele deixará de aparecer no sistema, mas seus itens e demais dados permanecerão preservados\./,
  );
  assert.doesNotMatch(source, /Excluir o orçamento do edital \$\{quotation\.edital\} e todos os seus itens\?/);
});

test("itens não carregam nem enviam os campos antigos de frete", () => {
  const collectItemSource = source.slice(source.indexOf("function collectItemData"), source.indexOf("async function deleteCurrentItem"));
  const normalizeItemSource = source.slice(source.indexOf("function normalizeItemRecord"), source.indexOf("function parseItemExtraPayload"));

  assert.doesNotMatch(collectItemSource, /freight_included|unit_freight/);
  assert.doesNotMatch(normalizeItemSource, /freight_included|unit_freight/);
});

function backend() {
  return {
    tables: { bids: [{ id: "TEST-1", buyer_agency: "Original" }], items: [], documents: [], failure_history: [], quotations: [{ id: 1, edital: "Original" }], quotation_items: [], suppliers: [] },
    users: [{ ...user, auth_user_id: "profile-1", organization_id: "org-1", role: "Administrador", organization: { name: "Teste" } }],
    channels: new Set(), notificationStates: new Map(),
  };
}

function client(db = backend(), auth = { session: { user } }, config = {}) {
  const elements = new Map();
  const listeners = new Map();
  const timers = new Map();
  const authCallbacks = [];
  const bidFollowupCalls = { incomingMessages: [], notificationRefreshes: [], notificationRows: [], onNotificationsChanged: null };
  const toastCalls = [];
  const intervalDelays = [];
  const body = { append: (child) => { child.parentElement = body; } };
  let activeModal = null;
  let nextTimer = 0;
  const location = { pathname: "/homolog/", search: "", hash: "" };
  const updateLocation = (url) => {
    const parsed = new URL(url, "https://example.test");
    location.pathname = parsed.pathname;
    location.search = parsed.search;
    location.hash = parsed.hash;
  };
  const history = {
    entries: [],
    pushState: (_state, _title, url) => { history.entries.push(url); updateLocation(url); },
    replaceState: (_state, _title, url) => { history.entries.splice(-1, 1, url); updateLocation(url); },
  };
  const storage = auth.storage ||= new Map();
  const localStorage = {
    getItem: (key) => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  };
  const element = (id) => {
    if (!elements.has(id)) {
      const classes = new Set();
      elements.set(id, {
        id, value: "", textContent: "", dataset: {}, attributes: {}, parentElement: body, popoverOpen: false, _innerHTML: "", innerHTMLWrites: 0, classList: {
          add: (...values) => values.forEach((v) => classes.add(v)),
          remove: (...values) => values.forEach((v) => classes.delete(v)),
          contains: (v) => classes.has(v),
          toggle: (v, on = !classes.has(v)) => on ? classes.add(v) : classes.delete(v),
        },
        querySelector: () => null, querySelectorAll: () => [], matches(selector) { return selector === ":popover-open" && this.popoverOpen; },
        showPopover() { this.popoverOpen = true; }, hidePopover() { this.popoverOpen = false; },
        setAttribute(name, value) { this.attributes[name] = String(value); }, addEventListener() {}, removeEventListener() {}, insertAdjacentHTML() {}, prepend() {}, reset() {}, close() {},
      });
      Object.defineProperty(elements.get(id), "innerHTML", {
        get() { return this._innerHTML; },
        set(value) { this.innerHTMLWrites += 1; this._innerHTML = String(value); },
      });
    }
    return elements.get(id);
  };
  const events = {
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: (name) => listeners.delete(name),
  };
  const context = vm.createContext({
    console, URL, URLSearchParams, Intl, Date, Headers, Request, ...organizationContext,
    downloadButtonAttributes, downloadButtonContent, runButtonDownload,
    GLLDesignSystem: { ICONS: { close: "close", success: "success", warning: "warning", error: "error", info: "info" } },
    bidFollowupCalls, toastCalls,
    createSupplierCatalog: () => ({ showPage: async () => {}, setQuotation() {}, quotationData: () => ({}), reset() {}, displayBrand: () => "", confirmQuotationBrandChange: () => true }),
    createBidPendenciesFeature: () => ({ renderHome() {}, renderBid() {}, reset() {} }),
    createBidFollowupFeature: (options = {}) => {
      bidFollowupCalls.onNotificationsChanged = options.onNotificationsChanged;
      return {
        bind() {}, close() {}, handleIncomingMessage: (payload) => bidFollowupCalls.incomingMessages.push(payload), open() {},
        refreshNotifications: async (refreshOptions = {}) => {
          bidFollowupCalls.notificationRefreshes.push(refreshOptions);
          const notificationRows = bidFollowupCalls.notificationRows;
          const notifyMessageIds = refreshOptions.notifyMessageId ? [refreshOptions.notifyMessageId] : [];
          bidFollowupCalls.onNotificationsChanged?.(notificationRows, { notifyMessageIds });
          return notificationRows;
        },
        reset() {}, updateAvailability() {},
      };
    },
    window: { GLL_CONFIG: { supabaseUrl: "https://test.invalid", supabaseAnonKey: "test", sessionIdleTimeoutMinutes: 30, sessionMaxLifetimeHours: 8, ...config }, location, history, localStorage, sessionStorage: localStorage, ...events },
    document: { hidden: false, body, getElementById: element, querySelector: (selector) => selector === "dialog:modal" ? activeModal : null, querySelectorAll: () => [], createElement: () => element("syncNotice"), ...events },
    setTimeout: (fn) => { timers.set(++nextTimer, fn); return nextTimer; },
    clearTimeout: (id) => timers.delete(id),
    setInterval: (fn, delay) => { intervalDelays.push(delay); timers.set(++nextTimer, fn); return nextTimer; },
    clearInterval: (id) => timers.delete(id),
  });
  vm.runInContext(application, context);
  element("notificationsMenu").classList.add("hidden");
  const api = vm.runInContext(`({ store, appState, authState, AUTH_STATUS, bidFollowupCalls, body: document.body, toast: refs.toast, showToast, main, initializeAuthStateListener, showAuthBootstrap, showAuthBootstrapError, showLoginView, showAppDataBootstrap, showAppDataBootstrapError, retryAppDataBootstrap, restoreSession, logout, reloadData, refreshInBackground, startLiveUpdates, stopLiveUpdates, resetAuthenticatedView, scheduleLiveRefresh, handleOrganizationDataChanged, verifyCurrentUserAccess, calculateBidSummary, calculateLineTotal, calculateItemProfit, calculateProfitMargin, calculateValueWithMargin, parseDecimal, parseProfitMargin, money, formatDateTime, toDateTimeInputValue, fromDateTimeInputValue, readNavigationRoute, writeNavigationRoute, resolveAuthorizedPage, normalizeBidType, normalizeBidRecord, normalizeBidAttachments, validateEditalFiles, bidDisplayNumber, bidMatchesSearch, bidActivityDescription, bidHistoryPresentation, creatorName, creatorInitials, creatorTagMarkup, normalizeQuotationRecord, normalizeQuotationItemRecord, quotationItemToBidItem, bidItemToQuotationItem, normalizeTechnicalSpecifications, quotationSaveError, sessionPolicyStorageKey, enforceSessionPolicy, availableBidQuotations, navigationNotifications, clearAllNotifications, updateCurrentUserProfile, waitForAppData: () => pendingAppDataBootstrap, waitForSessionRestore: () => pendingSessionRestore?.promise || Promise.resolve() })`, context);
  api.setActiveModal = (modal) => { activeModal = modal; };
  api.runTimers = () => {
    const callbacks = [...timers.values()];
    timers.clear();
    callbacks.forEach((callback) => callback());
  };
  vm.runInContext(`
    renderBids = renderDetails = renderQuotations = renderUsers = () => {};
    clearBidForm = clearQuotationForm = setPage = updateMainNavigationState = () => {};
    showToast = (...args) => toastCalls.push(args);
  `, context);
  api.store.getAll = async (table) => structuredClone(db.tables[table]);
  api.store.getBidActivity = async () => structuredClone(db.tables.bid_activity || []);
  api.store.getUsers = async () => structuredClone(db.users);
  api.store.getUser = async () => db.users[0] || null;
  api.store.resolveOrganizationUser = async (authUser) => api.store.getUser(authUser.email);
  api.store.getDismissedNotificationIds = async (userId) => structuredClone(db.notificationStates.get(userId) || []);
  api.store.saveDismissedNotificationIds = async (ids, userId) => db.notificationStates.set(userId, structuredClone(ids));
  api.store.client = {
    realtime: { setAuth: async () => {} },
    functions: {
      invoke: async (name) => ({
        data: name === "password-reset-status" ? { mustChangePassword: auth.mustChangePassword === true } : { ok: true },
        error: null,
      }),
    },
    auth: {
      onAuthStateChange: (callback) => {
        authCallbacks.push(callback);
        return { data: { subscription: { unsubscribe() {} } } };
      },
      getSession: async () => ({ data: { session: auth.session }, error: null }),
      signOut: async ({ scope }) => { assert.equal(scope, "local"); auth.session = null; return { error: null }; },
    },
    channel: (topic, options) => {
      const handlers = new Map();
      const channel = {
        topic,
        options,
        on: (type, filter, handler) => {
          if (type === "broadcast") handlers.set(filter.event, handler);
          else if (type === "postgres_changes") channel.receivePostgresChange = handler;
          return channel;
        },
        subscribe: (callback) => { db.channels.add(channel); callback("SUBSCRIBED"); return channel; },
        broadcast: (event, payload) => handlers.get(event)?.({ event, payload }),
        send: async (message) => {
          for (const other of db.channels) {
            if (other !== channel && other.topic === topic) other.broadcast(message.event, message.payload);
          }
        },
      };
      db.broadcast ||= (targetTopic, event, payload) => {
        for (const subscriber of db.channels) {
          if (subscriber.topic === targetTopic) subscriber.broadcast(event, payload);
        }
      };
      return channel;
    },
    removeChannel: async (channel) => db.channels.delete(channel),
  };
  api.rawRestoreSession = api.restoreSession;
  api.restoreSession = async (...args) => {
    await api.rawRestoreSession(...args);
    await api.waitForAppData();
  };
  return { ...api, db, auth, authCallbacks, context, elements, element, timers, listeners, location, history, toastCalls,
    intervalDelays,
    flush: async () => {
      const pending = [...timers.values()]; timers.clear();
      for (const fn of pending) await fn();
      await new Promise((resolve) => setImmediate(resolve));
    },
  };
}

test("sets the Realtime JWT before subscribing to the private organization channel", async () => {
  const app = client();
  app.appState.authenticated = true;
  app.appState.currentOrganizationId = "org-1";
  const calls = [];
  app.store.client.realtime = { setAuth: async () => { calls.push("set-auth"); } };
  const channel = app.store.client.channel.bind(app.store.client);
  app.store.client.channel = (topic, options) => {
    calls.push({ topic, options });
    return channel(topic, options);
  };

  await app.startLiveUpdates();

  assert.equal(calls[0], "set-auth");
  const privateChannel = calls.find((call) => typeof call === "object" && call.topic === "organization:org-1");
  assert.deepEqual(JSON.parse(JSON.stringify(privateChannel.options)), { config: { private: true, broadcast: { self: false } } });
  assert.deepEqual(app.intervalDelays, [5 * 60 * 1000, 30_000]);
  app.stopLiveUpdates();
});

test("refreshes document alerts every five minutes without restoring full-data polling", async () => {
  const app = client();
  await app.restoreSession();
  assert.deepEqual(app.intervalDelays, [60_000, 5 * 60 * 1000, 30_000]);
  await app.logout();
});

test("limpar notificações persiste os avisos dispensados somente para o perfil atual", async () => {
  const app = client();
  app.appState.currentUserAuthId = "profile-1";
  app.appState.bids = [{ id: "bid-1", edital_number: "8/2026" }];
  app.appState.documents = [{ id: 11, bid_id: "bid-1", document_type: "Certidão", has_document: false }];

  assert.equal(app.navigationNotifications().length, 1);
  await app.clearAllNotifications();

  assert.equal(app.navigationNotifications().length, 0);
  assert.deepEqual(await app.store.getDismissedNotificationIds("profile-1"), ["document:11"]);
  app.appState.dismissedNotificationIds = await app.store.getDismissedNotificationIds("profile-2");
  assert.equal(app.navigationNotifications().length, 1);
  assert.match(source, /data-clear-notifications[\s\S]*Limpar notificações/);
});

test("notificações do Kit informam urgência, prazo e versão atual do documento", () => {
  const app = client();
  app.appState.organizationDocumentNotifications = [
    {
      documentId: "document-near", notificationDate: "2026-10-20", documentVersion: 1,
      expiresOn: "2026-10-30", updatedAt: "2026-10-20T12:00:00Z", title: "Certidão estadual", daysRemaining: 10,
    },
    {
      documentId: "document-today", notificationDate: "2026-10-20", documentVersion: 1,
      expiresOn: "2026-10-20", updatedAt: "2026-10-20T12:00:00Z", title: "Certificado FGTS", daysRemaining: 0,
    },
    {
      documentId: "document-expired", notificationDate: "2026-10-20", documentVersion: 2,
      expiresOn: "2026-10-18", updatedAt: "2026-10-20T12:00:00Z", title: "Certidão municipal", daysRemaining: -2,
    },
  ];

  const notifications = app.navigationNotifications();
  assert.deepEqual(JSON.parse(JSON.stringify(notifications.map(({ title, description }) => [title, description]))), [
    ["Certidão estadual", "Vence em 10 dias."],
    ["Certificado FGTS", "Vence hoje."],
    ["Certidão municipal", "Está vencida há 2 dias."],
  ]);
  assert.equal(notifications.every((notification) => notification.page === "organizationDocuments"), true);
  assert.match(notifications[0].id, /document-near:2026-10-20:1:2026-10-30:2026-10-20T12:00:00Z/);
});

test("navigation writes readable URLs without discarding unrelated parameters", () => {
  const app = client();
  app.appState.authenticated = true;
  app.location.search = "?origem=email";
  app.appState.currentBidId = "PE 12/2026";
  app.writeNavigationRoute("items");
  assert.equal(app.location.search, "?origem=email&page=itens&licitacao=PE+12%2F2026");
  const route = app.readNavigationRoute();
  assert.equal(route.page, "items");
  assert.equal(route.bidId, "PE 12/2026");
  assert.equal(route.quotationId, null);
  app.location.search = "?page=configuracoes";
  const removedSettingsRoute = app.readNavigationRoute();
  assert.equal(removedSettingsRoute.page, "home");
  assert.equal(removedSettingsRoute.isKnownPage, false);
  app.location.search = "?page=dashboard";
  const removedDashboardRoute = app.readNavigationRoute();
  assert.equal(removedDashboardRoute.page, "home");
  assert.equal(removedDashboardRoute.isKnownPage, false);
});

test("links antigos de Documentações abrem o orçamento do edital e atualizam a URL", () => {
  const app = client();
  app.appState.authenticated = true;
  app.appState.bids = [{ id: "PE 12/2026" }];
  app.location.search = "?origem=email&page=documentos&licitacao=PE+12%2F2026";
  vm.runInContext(`
    loadBid = (id) => { appState.currentBidId = id; };
    setPage = (page) => { appState.activePage = page; };
    applyNavigationRoute();
  `, app.context);
  assert.equal(app.appState.activePage, "items");
  assert.equal(app.location.search, "?origem=email&page=itens&licitacao=PE+12%2F2026");
});

test("notificações antigas de documentos abrem a licitação sem apontar para a aba removida", () => {
  const app = client();
  app.appState.bids = [{ id: "bid-1", edital_number: "8/2026" }];
  app.appState.documents = [{ id: 11, bid_id: "bid-1", document_type: "Certidão", has_document: false }];
  const notification = app.navigationNotifications()[0];
  assert.equal(notification.id, "document:11");
  assert.equal(notification.page, "items");
  assert.equal(notification.bidId, "bid-1");
});

test("the removed Design System route returns every profile to the home page", () => {
  const app = client();
  for (const role of ["Administrador", "Analista"]) {
    app.appState.currentUserRole = role;
    assert.equal(app.resolveAuthorizedPage("designSystem"), "home");
    app.location.search = "?page=configuracoes%2Fdesign-system";
    const route = app.readNavigationRoute();
    assert.equal(route.page, "home");
    assert.equal(route.isKnownPage, false);
  }
});

test("quotation normalization preserves the delivery deadline", () => {
  const app = client();
  const quotation = app.normalizeQuotationRecord({ edital: "PE 12/2026", delivery_deadline: "30 dias" });
  assert.equal(quotation.delivery_deadline, "30 dias");
});

test("valores monetários, quantidades e margens seguem uma precisão única", () => {
  const app = client();
  assert.equal(app.parseDecimal("1.234,567", "Valor"), 1234.57);
  assert.equal(app.parseDecimal("1,23456", "Quantidade", true, 4), 1.2346);
  assert.equal(app.parseProfitMargin("-12,34567%"), -12.3457);
  assert.equal(app.calculateLineTotal(10.005, 3), 30.02);
  assert.equal(app.calculateItemProfit(9.99, 10, 2.5), -0.03);
  assert.equal(app.calculateProfitMargin(8, 10), -25);
  assert.equal(app.calculateProfitMargin(10, 8), 20);
  assert.equal(app.calculateProfitMargin(10, 0), 100);
  assert.equal(app.calculateProfitMargin(0, 10), null);
  assert.equal(app.calculateValueWithMargin(10, 20), 12.5);
  assert.equal(app.calculateValueWithMargin(10, -25), 8);
  assert.equal(app.calculateValueWithMargin(10, 100), null);
  assert.equal(app.money(1.005), "R$ 1,01");
});

test("datas são persistidas em UTC e exibidas no fuso de São Paulo", () => {
  const app = client();
  const stored = app.fromDateTimeInputValue("2026-09-23T14:30");
  assert.equal(stored, "2026-09-23T17:30:00.000Z");
  assert.equal(app.toDateTimeInputValue(stored), "2026-09-23T14:30");
  assert.equal(app.formatDateTime(stored), "23/09/2026, 14:30");
  assert.equal(app.toDateTimeInputValue("2026-09-23 14:30:00"), "2026-09-23T14:30");
});

test("quotation RLS errors are translated into an actionable message", () => {
  const app = client();
  assert.match(
    app.quotationSaveError({ code: "42501", message: 'new row violates row-level security policy for table "quotations"' }).message,
    /confirmar seu acesso à organização/,
  );
});

test("exclusão lógica preserva o edital e oculta seus dados da interface", async () => {
  const db = backend();
  db.tables.items.push({ id: 1, bid_id: "TEST-1", item_number: 1 });
  db.tables.documents.push({ id: 1, bid_id: "TEST-1", document_type: "Certidão" });
  db.tables.failure_history.push({ id: 1, bid_id: "TEST-1", failure_type: "Preço" });
  const app = client(db);
  app.store.client.from = (table) => {
    assert.equal(table, "bids");
    return {
      update: (changes) => ({
        eq: async (_column, bidId) => {
          const bid = db.tables.bids.find((row) => row.id === bidId);
          Object.assign(bid, changes);
          return { error: null };
        },
      }),
    };
  };

  await app.store.deleteBid("TEST-1");
  assert.equal(db.tables.bids.length, 1);
  assert.ok(db.tables.bids[0].deleted_at);
  assert.equal(db.tables.items.length, 1);
  assert.equal(db.tables.documents.length, 1);
  assert.equal(db.tables.failure_history.length, 1);

  await app.restoreSession();
  assert.equal(app.appState.bids.length, 0);
  assert.equal(app.appState.items.length, 0);
  assert.equal(app.appState.documents.length, 0);
  assert.equal(app.appState.failureHistory.length, 0);
});

test("quotation normalization preserves creator and analyst assignment", () => {
  const app = client();
  const quotation = app.normalizeQuotationRecord({ edital: "PE 12/2026", created_by: "creator-id", assigned_to: "analyst-id" });
  assert.equal(quotation.created_by, "creator-id");
  assert.equal(quotation.assigned_to, "analyst-id");
});

test("creator tag uses the current profile name before the stored creator snapshot", () => {
  const app = client();
  app.appState.users = [{ auth_user_id: "creator-id", name: "Maria Silva", display_name: "Nome atualizado" }];
  assert.equal(app.creatorName({ created_by: "creator-id", created_by_name: "Nome anterior" }), "Nome atualizado");
  assert.equal(app.creatorInitials({ created_by: "creator-id", created_by_name: "Nome anterior" }), "NA");
  assert.equal(app.creatorName({ created_by: "creator-id" }), "Nome atualizado");
  assert.equal(app.creatorInitials({ created_by: "creator-id" }), "NA");
  assert.match(app.creatorTagMarkup({ created_by: "creator-id", created_by_name: "Nome anterior" }), /creator-avatar[^>]*>NA<.*Criado por.*Nome atualizado/s);
  assert.equal(app.creatorName({ created_by: "unknown-creator-id", created_by_name: "Nome salvo" }), "Nome salvo");
  assert.equal(app.creatorName({ created_by: "removed-user-id" }), "Usuário Removido");
  assert.equal(app.creatorInitials({ created_by: "removed-user-id" }), "UR");
  assert.match(app.creatorTagMarkup({ created_by: "removed-user-id" }), /creator-avatar[^>]*>UR<.*Criado por.*Usuário Removido/s);
});

test("creator cards show the edited display name after profile data reloads", async () => {
  const db = backend();
  db.users = [
    { ...user, auth_user_id: "profile-1", organization_id: "org-1", role: "Administrador", organization: { name: "Teste" } },
    { auth_user_id: "creator-id", name: "Nome antigo", display_name: "Nome antigo", role: "Analista", organization_id: "org-1" },
  ];
  db.tables.bids[0].created_by = "creator-id";
  db.tables.bids[0].created_by_name = "Nome antigo";
  const app = client(db);
  await app.restoreSession();

  db.users[1].display_name = "Nome atualizado";
  await app.reloadData();

  assert.match(app.creatorTagMarkup(app.appState.bids[0]), /Criado por.*Nome atualizado/s);
});

test("quotation item normalization and bid synchronization preserve the minimum bid", () => {
  const app = client();
  const quotationItem = app.normalizeQuotationItemRecord({ quotation_id: 1, item_number: 2, minimum_bid: "125.50" });
  assert.equal(quotationItem.minimum_bid, 125.5);
  const bidItem = app.quotationItemToBidItem(quotationItem);
  assert.equal(bidItem.minimum_bid, 125.5);
  assert.equal(app.bidItemToQuotationItem(bidItem).minimum_bid, 125.5);
});

test("navigation replaces the current URL when requested", () => {
  const app = client();
  app.appState.authenticated = true;
  app.writeNavigationRoute("bids");
  app.writeNavigationRoute("quotations", "replace");
  assert.equal(app.history.entries.length, 1);
  assert.equal(app.location.search, "?page=orcamentos");
});

test("reload restores a persisted session without entering a password", async () => {
  const auth = { session: { user } };
  const first = client(backend(), auth);
  await first.restoreSession();
  first.stopLiveUpdates();
  const reloaded = client(first.db, auth);
  await reloaded.restoreSession();
  assert.equal(reloaded.appState.authenticated, true);
  assert.equal(reloaded.appState.currentUserEmail, user.email);
  assert.equal(reloaded.element("loginView").classList.contains("hidden"), true);
  assert.equal(reloaded.appState.bids.length, 1);
});

test("empty remote database stays empty after authentication", async () => {
  const db = backend();
  for (const table of Object.keys(db.tables)) db.tables[table] = [];
  const app = client(db);
  await app.restoreSession();
  app.stopLiveUpdates();
  assert.equal(app.appState.authenticated, true);
  assert.deepEqual(structuredClone(app.appState.bids), []);
  assert.deepEqual(structuredClone(app.appState.quotations), []);
  assert.deepEqual(structuredClone(db.tables.bids), []);
});

test("missing session stays at login without reading protected tables", async () => {
  const app = client(backend(), { session: null });
  app.store.getAll = () => { throw new Error("must not read"); };
  await app.restoreSession();
  assert.equal(app.appState.authenticated, false);
  assert.equal(app.element("authBootstrapView").classList.contains("hidden"), true);
  assert.equal(app.element("loginView").classList.contains("hidden"), false);
});

test("startup shows login promptly when no persisted session exists and has no global loading modal", async () => {
  const app = client(backend(), { session: null });
  app.store.initialize = async () => {};
  app.store.getAll = () => { throw new Error("must not read protected data"); };
  vm.runInContext("applyEnvironmentConfig = populateOptions = bindEvents = () => {}", app.context);

  await app.main();

  assert.equal(app.element("authBootstrapView").classList.contains("hidden"), true);
  assert.equal(app.element("loginView").classList.contains("hidden"), false);
  assert.equal(app.element("appView").classList.contains("hidden"), true);
  assert.match(html, /id="authBootstrapView"[^>]*aria-busy="true"/);
  assert.match(html, /<progress id="authBootstrapProgress"/);
  assert.match(html, /id="authBootstrapFailure" class="auth-bootstrap-failure hidden"/);
  assert.doesNotMatch(html, /auth-bootstrap-card|auth-bootstrap-skeleton/);
  assert.match(html, /id="loginView" class="login-view hidden"/);
  assert.doesNotMatch(source, /withBlockingLoading\(main/);
});

test("login shows inline loading, prevents duplicate submits and restores controls after failure", async () => {
  const app = client();
  const button = app.element("loginSubmitButton");
  const spinner = app.element("loginSubmitSpinner");
  const label = app.element("loginSubmitLabel");
  const email = app.element("loginEmail");
  app.element("loginForm").elements = [button, email];
  button.removeAttribute = (name) => delete button.attributes[name];
  spinner.classList.add("hidden");
  let rejectLogin;
  let calls = 0;
  app.store.authenticate = () => {
    calls += 1;
    return new Promise((_, reject) => { rejectLogin = reject; });
  };
  const submit = vm.runInContext("handleLogin", app.context);
  const event = { preventDefault() {} };
  const pending = submit(event);
  assert.equal(button.disabled, true);
  assert.equal(button.attributes["aria-busy"], "true");
  assert.equal(spinner.classList.contains("hidden"), false);
  assert.equal(label.textContent, "Entrando…");
  await submit(event);
  assert.equal(calls, 1);
  rejectLogin(new Error("Falha de autenticação"));
  await pending;
  assert.equal(button.disabled, false);
  assert.equal(email.disabled, false);
  assert.equal(button.attributes["aria-busy"], undefined);
  assert.equal(spinner.classList.contains("hidden"), true);
  assert.equal(label.textContent, "Entrar");
  assert.equal(app.element("loginError").textContent, "Falha de autenticação");
});

test("active profile skips password reset lookup; the authorized shell appears before hydration", async () => {
  const app = client();
  app.showAuthBootstrap();
  assert.equal(app.element("authBootstrapProgress").classList.contains("hidden"), false);
  assert.equal(app.element("authBootstrapFailure").classList.contains("hidden"), true);
  const calls = [];
  let resolveInvitation;
  let resolveProfile;
  let releaseData;
  const invitation = new Promise((resolve) => { resolveInvitation = resolve; });
  const profile = new Promise((resolve) => { resolveProfile = resolve; });
  const dataGate = new Promise((resolve) => { releaseData = resolve; });
  const getUser = app.store.getUser;
  const getAll = app.store.getAll;
  app.store.getFirstAccessStatus = () => { calls.push("invitation"); return invitation; };
  app.store.isPasswordResetRequired = () => { calls.push("password"); return Promise.resolve(false); };
  app.store.getUser = () => { calls.push("profile"); return profile; };
  app.store.getAll = async (table) => { await dataGate; return getAll(table); };

  const restoring = app.rawRestoreSession();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls.sort(), ["invitation", "profile"]);
  assert.equal(app.appState.authenticated, false);
  assert.equal(app.element("appView").classList.contains("hidden"), true);
  assert.equal(app.element("loginView").classList.contains("hidden"), true);

  resolveInvitation({ firstAccessRequired: false });
  resolveProfile(await getUser(user.email));
  await restoring;

  assert.equal(app.appState.authenticated, true);
  assert.equal(app.authState.accessVerified, true);
  assert.equal(app.element("appView").classList.contains("hidden"), false);
  assert.equal(app.element("appBootstrapPlaceholder").classList.contains("hidden"), false);
  assert.equal(app.element("appSidebar").inert, true);
  assert.equal(app.element("appTopbar").inert, true);
  assert.deepEqual(structuredClone(app.appState.bids), []);

  releaseData();
  await app.waitForAppData();
  assert.equal(app.element("appBootstrapPlaceholder").classList.contains("hidden"), true);
  assert.equal(app.element("appSidebar").inert, false);
  assert.equal(app.appState.bids.length, 1);
});

test("timeout leaves protected views closed and late session responses cannot authenticate", async () => {
  const app = client();
  app.showAuthBootstrap();
  let resolveSession;
  let protectedReads = 0;
  app.store.client.auth.getSession = () => new Promise((resolve) => { resolveSession = resolve; });
  app.store.getAll = () => { protectedReads += 1; throw new Error("must not read protected data"); };

  const restoring = app.rawRestoreSession().catch((error) => error);
  await app.flush();
  const error = await restoring;
  assert.match(error.message, /tempo esperado/);
  assert.equal(app.authState.status, app.AUTH_STATUS.ERROR);
  assert.equal(app.appState.authenticated, false);
  assert.equal(app.element("authBootstrapView").classList.contains("hidden"), false);
  assert.equal(app.element("authBootstrapError").classList.contains("hidden"), false);
  assert.equal(app.element("authBootstrapProgress").classList.contains("hidden"), true);
  assert.equal(app.element("authBootstrapFailure").classList.contains("hidden"), false);
  assert.equal(app.element("retryAuthBootstrapButton").classList.contains("hidden"), false);

  resolveSession({ data: { session: app.auth.session }, error: null });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(app.appState.authenticated, false);
  assert.equal(protectedReads, 0);
  assert.equal(app.element("appView").classList.contains("hidden"), true);
});

test("data hydration timeout keeps the verified shell recoverable and a retry loads data", async () => {
  const app = client();
  const getAll = app.store.getAll;
  let blockData = true;
  app.store.getAll = (table) => blockData ? new Promise(() => {}) : getAll(table);

  await app.rawRestoreSession();
  assert.equal(app.appState.authenticated, true);
  assert.equal(app.element("appView").classList.contains("hidden"), false);
  assert.equal(app.element("appBootstrapSkeleton").classList.contains("hidden"), false);

  await app.flush();
  assert.equal(app.appState.authenticated, true);
  assert.equal(app.element("appBootstrapError").classList.contains("hidden"), false);
  assert.equal(app.element("retryAppBootstrapButton").classList.contains("hidden"), false);
  assert.equal(app.element("appSidebar").inert, true);

  blockData = false;
  app.retryAppDataBootstrap();
  await app.waitForAppData();
  assert.equal(app.element("appBootstrapPlaceholder").classList.contains("hidden"), true);
  assert.equal(app.element("appSidebar").inert, false);
  assert.equal(app.appState.bids.length, 1);
});

test("profile ID must match the Supabase session before protected data loads", async () => {
  const app = client(backend(), { session: { user: { ...user, id: "different-auth-user" } } });
  let protectedReads = 0;
  app.store.getAll = () => { protectedReads += 1; throw new Error("must not read protected data"); };

  await app.restoreSession();

  assert.equal(app.appState.authenticated, false);
  assert.equal(app.auth.session, null);
  assert.equal(protectedReads, 0);
  assert.match(app.element("loginError").textContent, /acesso não está mais disponível/);
});

test("cross-tab logout defers Supabase-independent cleanup and clears cached user data", async () => {
  const app = client();
  app.store.initialize = async () => {};
  vm.runInContext("applyEnvironmentConfig = populateOptions = bindEvents = () => {}", app.context);
  await app.main();
  await app.waitForAppData();
  let sessionReads = 0;
  app.store.client.auth.getSession = async () => {
    sessionReads += 1;
    return { data: { session: app.auth.session }, error: null };
  };
  const authCallback = app.authCallbacks[0];
  authCallback("SIGNED_OUT", null);
  assert.equal(app.appState.authenticated, true);
  assert.equal(sessionReads, 0);
  await app.flush();

  assert.equal(app.appState.authenticated, false);
  assert.equal(app.appState.bids.length, 0);
  assert.equal(app.element("appView").classList.contains("hidden"), true);
  assert.equal(app.element("loginView").classList.contains("hidden"), false);
  assert.equal(sessionReads, 0);
});

test("cross-tab identity changes clear the previous user's data before the new profile loads", async () => {
  const db = backend();
  const nextUser = { id: "profile-2", email: "other@example.test", name: "Outra pessoa" };
  db.users.push({ ...nextUser, auth_user_id: nextUser.id, role: "Analista", organization_id: "org-1" });
  const app = client(db);
  app.store.initialize = async () => {};
  vm.runInContext("applyEnvironmentConfig = populateOptions = bindEvents = () => {}", app.context);
  await app.main();
  await app.waitForAppData();
  const getUser = app.store.getUser;
  app.store.getUser = async (email) => email === nextUser.email
    ? db.users.find((profileRow) => profileRow.email === nextUser.email)
    : getUser(email);
  let releaseData;
  const dataGate = new Promise((resolve) => { releaseData = resolve; });
  const getAll = app.store.getAll;
  app.store.getAll = async (table) => { await dataGate; return getAll(table); };
  const nextSession = { user: { ...nextUser } };
  app.auth.session = nextSession;

  app.authCallbacks[0]("SIGNED_IN", nextSession);
  await app.flush();
  await app.waitForSessionRestore();

  assert.equal(app.appState.currentUserEmail, nextUser.email);
  assert.equal(app.appState.currentUserAuthId, nextUser.id);
  assert.equal(app.appState.authenticated, true);
  assert.deepEqual(structuredClone(app.appState.bids), []);
  assert.equal(app.element("appBootstrapPlaceholder").classList.contains("hidden"), false);

  releaseData();
  await app.waitForAppData();
  assert.equal(app.element("appBootstrapPlaceholder").classList.contains("hidden"), true);
  assert.equal(app.appState.bids.length, 1);
});

test("persisted session expires after the inactivity limit before protected data is read", async () => {
  const auth = { session: { user } };
  const app = client(backend(), auth);
  auth.storage.set(app.sessionPolicyStorageKey, JSON.stringify({
    email: user.email,
    startedAt: Date.now() - 60 * 60 * 1000,
    lastActivityAt: Date.now() - 31 * 60 * 1000,
  }));
  app.store.getAll = () => { throw new Error("must not read"); };
  await app.restoreSession();
  assert.equal(app.appState.authenticated, false);
  assert.equal(auth.session, null);
  assert.match(app.element("loginError").textContent, /inatividade/);
});

test("persisted session expires after the absolute lifetime even with recent activity", async () => {
  const auth = { session: { user } };
  const app = client(backend(), auth);
  auth.storage.set(app.sessionPolicyStorageKey, JSON.stringify({
    email: user.email,
    startedAt: Date.now() - 9 * 60 * 60 * 1000,
    lastActivityAt: Date.now(),
  }));
  await app.restoreSession();
  assert.equal(app.appState.authenticated, false);
  assert.equal(auth.session, null);
  assert.match(app.element("loginError").textContent, /limite de duração/);
});

test("logout ends session, clears cached data/listeners and prevents restoration", async () => {
  const app = client();
  await app.restoreSession();
  await app.logout();
  assert.equal(app.auth.session, null);
  assert.equal(app.appState.authenticated, false);
  assert.equal(app.appState.bids.length, 0);
  assert.equal(app.db.channels.size, 0);
  assert.equal(app.timers.size, 0);
  assert.equal(app.listeners.size, 0);
  await app.restoreSession();
  assert.equal(app.appState.authenticated, false);
});

test("two independent sessions apply only resources announced by the organization channel", async () => {
  const db = backend();
  const a = client(db), b = client(db);
  await a.restoreSession(); await b.restoreSession();
  await a.flush(); await b.flush();
  db.tables.bids[0].buyer_agency = "Atualizado";
  db.tables.quotations[0].edital = "Atualizado";
  db.tables.quotation_items.push({ id: 1, quotation_id: 1, item_number: 1, quantity: 2, final_bid: 15 });
  db.broadcast("organization:org-1", "organization-data-changed", { resource: "bids" });
  db.broadcast("organization:org-1", "organization-data-changed", { resource: "quotations" });
  db.broadcast("organization:org-1", "organization-data-changed", { resource: "quotation_items" });
  await b.flush();
  assert.equal(b.appState.bids[0].buyer_agency, "Atualizado");
  assert.equal(b.appState.quotations[0].edital, "Atualizado");
  assert.equal(b.appState.quotationItems.length, 1);
  db.tables.bids = [];
  db.broadcast("organization:org-1", "organization-data-changed", { resource: "bids" });
  await b.flush();
  assert.equal(b.appState.bids.length, 0);
});

test("a realtime edital chat event refreshes unread state and shows the mention toast", async () => {
  const app = client();
  await app.restoreSession();
  app.appState.bids = [{ id: "TEST-1", edital_number: "10/2026" }];
  app.bidFollowupCalls.notificationRows = [{
    message_id: "message-229",
    bid_id: "TEST-1",
    message: { author_id: "another-user" },
  }];
  const incomingBefore = app.bidFollowupCalls.incomingMessages.length;
  const notificationsBefore = app.bidFollowupCalls.notificationRefreshes.length;

  app.db.broadcast("organization:org-1", "organization-data-changed", {
    resource: "bid_process_messages",
    bidId: "TEST-1",
    messageId: "message-229",
  });

  assert.equal(app.bidFollowupCalls.incomingMessages.length, incomingBefore + 1);
  assert.equal(app.bidFollowupCalls.incomingMessages.at(-1).bidId, "TEST-1");
  assert.equal(app.bidFollowupCalls.notificationRefreshes.length, notificationsBefore + 1);
  assert.equal(app.bidFollowupCalls.notificationRefreshes.at(-1).notifyMessageId, "message-229");
  assert.deepEqual(
    JSON.parse(JSON.stringify(app.toastCalls)),
    [["Você foi mencionado no chat do edital 10/2026", "info", "top-right"]],
  );
});

test("toast de menção fica acima do modal do chat e retorna ao fechar o modal", () => {
  const app = client();
  const modalListeners = new Map();
  const modal = {
    append(element) { element.parentElement = this; },
    addEventListener(name, callback) { modalListeners.set(name, callback); },
  };
  app.setActiveModal(modal);
  app.showToast("Você foi mencionado no chat do edital 10/2026", "info", "top-right");

  assert.equal(app.toast.parentElement, modal);
  assert.equal(app.toast.popoverOpen, true);
  assert.equal(app.toast.classList.contains("show"), true);
  assert.equal(app.toast.dataset.placement, "top-right");
  assert.match(html, /id="toast"[^>]*popover="manual"/);
  assert.match(styles, /\.toast\[popover\]:not\(:popover-open\)\s*\{\s*display:\s*none;/);

  app.setActiveModal(null);
  modalListeners.get("close")();
  assert.equal(app.toast.parentElement, app.body);
  app.runTimers();
  assert.equal(app.toast.popoverOpen, false);
  assert.equal(app.toast.classList.contains("show"), false);
});

test("technical specifications are normalized and incomplete values are preserved", () => {
  const app = client();
  assert.deepEqual(
    structuredClone(app.normalizeTechnicalSpecifications([
      { name: "  Memória RAM  ", required: " Mínimo 12 GB ", offered: " 16 GB " },
      { name: "Armazenamento", required: "", offered: "512 GB" },
      { name: "", required: "", offered: "" },
      null,
    ])),
    [
      { name: "Memória RAM", required: "Mínimo 12 GB", offered: "16 GB" },
      { name: "Armazenamento", required: "", offered: "512 GB" },
    ]
  );
});

test("remote edits and deletes preserve drafts and show a persistent warning", async () => {
  const app = client(); await app.restoreSession();
  app.appState.currentBidId = "TEST-1";
  app.appState.currentQuotationId = 1;
  app.element("buyerAgency").value = "Meu rascunho";
  app.element("quotationEdital").value = "Outro rascunho";
  app.db.tables.bids = [];
  app.db.tables.quotations[0].edital = "Remoto";
  await app.refreshInBackground();
  assert.equal(app.element("buyerAgency").value, "Meu rascunho");
  assert.equal(app.element("quotationEdital").value, "Outro rascunho");
  assert.match(app.element("syncNotice").textContent, /alterado ou excluído/);
});

test("Realtime fetches only the changed edital resource with its bid filter", async () => {
  const app = client(); await app.restoreSession(); await app.flush();
  app.appState.activePage = "items";
  app.appState.currentBidId = "TEST-1";
  app.db.tables.items.push({ id: 7, bid_id: "TEST-1", item_number: 1, name: "Item novo" });
  const calls = [];
  app.store.getAll = async (table) => { calls.push(["all", table]); return structuredClone(app.db.tables[table] || []); };
  app.store.getMatching = async (table, field, value) => {
    calls.push(["matching", table, field, value]);
    return structuredClone((app.db.tables[table] || []).filter((row) => String(row[field]) === String(value)));
  };

  app.scheduleLiveRefresh({ resource: "items" });
  await app.flush();

  assert.deepEqual(calls, [["matching", "items", "bid_id", "TEST-1"]]);
  assert.equal(app.appState.items[0].name, "Item novo");
});

test("a revoked user is signed out after the organization access event", async () => {
  const app = client(); await app.restoreSession(); await app.flush();
  app.db.users[0].access_revoked_at = new Date().toISOString();
  app.db.users[0].auth_access_status = "revoked";

  app.scheduleLiveRefresh({ resource: "app_users" });
  await app.flush();

  assert.equal(app.appState.authenticated, false);
  assert.match(app.element("loginError").textContent, /acesso não está mais disponível/);
});

test("network failure keeps session and data; retry applies the current view", async () => {
  const app = client(); await app.restoreSession();
  const getAll = app.store.getAll;
  app.db.tables.bids[0].buyer_agency = "Novo";
  app.store.getAll = async (name) => { if (name === "items") throw new Error("offline"); return getAll(name); };
  await app.refreshInBackground();
  assert.equal(app.appState.authenticated, true);
  assert.equal(app.appState.bids[0].buyer_agency, "Original");
  app.store.getAll = getAll;
  await app.refreshInBackground();
  assert.equal(app.appState.bids[0].buyer_agency, "Novo");
});

test("late responses after logout cannot repopulate private data", async () => {
  const app = client(); await app.restoreSession();
  let release;
  app.store.getAll = () => new Promise((resolve) => { release ??= []; release.push(resolve); });
  const pending = app.reloadData({ background: true });
  await app.logout();
  release.forEach((resolve) => resolve([{ id: 99 }]));
  await pending;
  assert.equal(app.appState.authenticated, false);
  assert.equal(app.appState.bids.length, 0);
});

test("a newer refresh wins over a slow earlier request", async () => {
  const app = client(); await app.restoreSession();
  const getAll = app.store.getAll;
  const releases = [];
  app.store.getAll = (table) => new Promise((resolve) => releases.push(async () => resolve(await getAll(table))));
  const old = app.reloadData({ background: true });
  app.store.getAll = getAll;
  app.db.tables.bids[0].buyer_agency = "Mais novo";
  await app.reloadData();
  app.db.tables.bids[0].buyer_agency = "Antigo";
  await Promise.all(releases.map((fn) => fn())); await old;
  assert.equal(app.appState.bids[0].buyer_agency, "Mais novo");
});

test("background refresh pauses in hidden tabs and during a save", async () => {
  const app = client(); await app.restoreSession();
  app.store.getAll = () => { throw new Error("must not query"); };
  app.context.document.hidden = true;
  await app.refreshInBackground();
  app.context.document.hidden = false;
  vm.runInContext("blockingOperationActive = true", app.context);
  await app.refreshInBackground();
  assert.equal(app.appState.bids[0].buyer_agency, "Original");
});

test("returning to the billing page does not trigger a focus reconciliation", async () => {
  const app = client(); await app.restoreSession(); await app.flush();
  app.appState.activePage = "billing";
  app.context.document.hidden = false;

  vm.runInContext("handleLiveFocus()", app.context);
  assert.equal(vm.runInContext("liveReconciliationPending", app.context), false);
  vm.runInContext("handleLiveVisibility()", app.context);
  assert.equal(vm.runInContext("liveReconciliationPending", app.context), false);

  app.scheduleLiveRefresh({ resource: "bid_item_invoices" });
  assert.deepEqual(Array.from(vm.runInContext("[...pendingLiveResources]", app.context)), ["bid_item_invoices"]);

  app.appState.activePage = "items";
  vm.runInContext("handleLiveFocus()", app.context);
  assert.equal(vm.runInContext("liveReconciliationPending", app.context), true);
});

test("access removal closes the authenticated view", async () => {
  const app = client(); await app.restoreSession();
  app.db.users = [];
  app.scheduleLiveRefresh({ resource: "app_users" });
  await app.flush();
  assert.equal(app.appState.authenticated, false);
  assert.equal(app.appState.bids.length, 0);
});

test("a rota de fornecedores exige sessão e não carrega catálogo no bootstrap", async () => {
  const app = client();
  app.location.search = "?page=fornecedores";
  assert.equal(app.readNavigationRoute().isKnownPage, true);
  assert.equal(app.readNavigationRoute().page, "suppliers");
  assert.equal(app.resolveAuthorizedPage("suppliers"), "suppliers");
  const requested = [];
  const getAll = app.store.getAll;
  app.store.getAll = async (table) => { requested.push(table); return getAll(table); };
  await app.restoreSession();
  assert.ok(!requested.includes("suppliers"));
  assert.ok(!requested.includes("supplier_products"));
});

test("bid revenue uses only won items for approved, billed, disputed, and discarded bids", () => {
  const app = client();
  app.appState.bids = [
    { id: "APPROVED", status: "Aprovada" },
    { id: "DISPUTED", status: "Disputada" },
    { id: "ANALYSIS", status: "Em Analise" },
    { id: "DISCARDED", status: "Descartada" },
    { id: "DISQUALIFIED", status: "Desclassificado" },
    { id: "BILLED", status: "Faturado" },
  ];
  app.appState.items = app.appState.bids.flatMap((bid) => [
    { bid_id: bid.id, max_acceptable_value: 100, required_quantity: 2, is_won: 1 },
    { bid_id: bid.id, max_acceptable_value: 50, required_quantity: 3, is_won: 0 },
  ]);

  assert.equal(app.calculateBidSummary("APPROVED").totalFinal, 200);
  assert.equal(app.calculateBidSummary("DISPUTED").totalFinal, 200);
  assert.equal(app.calculateBidSummary("ANALYSIS").totalFinal, 350);
  assert.equal(app.calculateBidSummary("DISCARDED").totalFinal, 200);
  assert.equal(app.calculateBidSummary("DISQUALIFIED").totalFinal, 350);
  assert.equal(app.calculateBidSummary("BILLED").totalFinal, 200);
  assert.equal(app.calculateBidSummary("APPROVED").itemCount, 2);
});


test("toast queue preserves successive messages and clears private notices on logout", () => {
  const app = client();
  app.context.realShowToast = app.showToast;
  vm.runInContext("showToast = realShowToast", app.context);
  app.showToast("Primeira menção", "info", "top-right");
  app.showToast("Segunda menção", "info", "top-right");
  assert.equal(app.element("toastMessage").textContent, "Primeira menção");
  vm.runInContext("hideToast()", app.context);
  assert.equal(app.element("toastMessage").textContent, "Segunda menção");
  app.resetAuthenticatedView();
  assert.equal(app.toast.classList.contains("show"), false);
});

test("hidden mentions are grouped on return and never repeated by duplicate refreshes", async () => {
  const app = client();
  await app.restoreSession();
  app.appState.bids = [{ id: "TEST-1", edital_number: "10/2026" }];
  app.context.document.hidden = true;
  const rows = ["a", "b"].map((id) => ({ message_id: id, bid_id: "TEST-1", message: {author_id: "other"} }));
  app.bidFollowupCalls.onNotificationsChanged(rows, { notifyMessageIds: ["a", "b"] });
  assert.equal(app.context.toastCalls.length, 0);
  app.context.document.hidden = false;
  vm.runInContext("flushMentionToasts()", app.context);
  assert.equal(app.context.toastCalls.length, 1);
  assert.match(app.context.toastCalls[0][0], /2 novas menções/);
  app.bidFollowupCalls.onNotificationsChanged(rows, { notifyMessageIds: ["a", "b"] });
  assert.equal(app.context.toastCalls.length, 1);
});
test("invited session uses first access even when a password change is required", async () => {
  const app = client(backend(), { session: { user }, mustChangePassword: true });
  app.store.getUser = async () => null;
  app.store.getFirstAccessStatus = async () => ({ firstAccessRequired: true, email: "invite@example.test" });
  const views = [];
  app.context.testViews = views;
  vm.runInContext('showFirstAccessView = () => testViews.push("first-access"); showPasswordResetView = () => testViews.push("password-reset")', app.context);
  await app.rawRestoreSession();
  assert.deepEqual(views, ["first-access"]);
});

test("temporary first-access failure cannot fall back to the legacy password form", async () => {
  const app = client(backend(), { session: { user }, mustChangePassword: true });
  app.store.getUser = async () => null;
  app.store.getFirstAccessStatus = async () => { throw new Error("network failure"); };
  await assert.rejects(app.rawRestoreSession(), /verificar seu primeiro acesso/);
  assert.equal(app.appState.authenticated, false);
  assert.equal(app.authState.status, app.AUTH_STATUS.ERROR);
});

test("legacy password form requires an explicit negative first-access status", async () => {
  const app = client(backend(), { session: { user }, mustChangePassword: true });
  app.store.getUser = async () => null;
  app.store.getFirstAccessStatus = async () => ({ firstAccessRequired: false });
  const views = [];
  app.context.testViews = views;
  vm.runInContext('showPasswordResetView = () => testViews.push("password-reset")', app.context);
  await app.rawRestoreSession();
  assert.deepEqual(views, ["password-reset"]);
});
