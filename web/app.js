import { createBidFollowupFeature } from "./bid-followup.js";
import { formatCnpj, isValidCnpj } from "./company-data.js";

const STATUS_OPTIONS = ["Em Analise", "Aguard. Disputa", "Descartada", "Aprovada", "Em Fornecimento", "Faturado", "Desclassificado", "Disputada"];
const storageBucket = globalThis.window?.GLLFileStorage?.storageBucket || ((client, bucket) => client.storage.from(bucket));
const WON_ITEM_STATUSES = ["Aprovada", "Em Fornecimento", "Faturado", "Desclassificado", "Disputada"];
const WON_ITEM_TOTAL_STATUSES = ["Descartada", "Aprovada", "Em Fornecimento", "Faturado", "Disputada"];
const FINAL_BID_STATUS = "Faturado";
const BID_STATUS_LABELS = Object.freeze({ "Em Analise": "Em Cadastro", "Aguard. Disputa": "Aguard. Disputa" });
const BID_STATUS_TRANSITIONS = Object.freeze({
  "Em Analise": ["Aguard. Disputa", "Descartada", "Aprovada", "Desclassificado", "Disputada"],
  "Aguard. Disputa": ["Em Analise", "Descartada", "Aprovada", "Desclassificado", "Disputada"],
  Descartada: ["Em Analise", "Disputada"],
  Aprovada: ["Em Analise", "Em Fornecimento", "Faturado", "Desclassificado", "Disputada"],
  "Em Fornecimento": ["Aprovada", "Faturado"],
  Faturado: ["Aprovada"],
  Desclassificado: ["Em Analise", "Disputada"],
  Disputada: ["Em Analise", "Descartada", "Aprovada", "Desclassificado"],
});
const BID_TYPE_OPTIONS = [
  "Pregao Eletronico",
  "Dispensa",
];
const BID_TYPE_LABELS = Object.freeze({
  "Pregao Eletronico": "Pregão Eletrônico",
  Dispensa: "Dispensa",
});
const SALES_UNIT_OPTIONS = ["Unidade", "Pacote", "Caixa", "Kilo", "Metro", "Litro", "Par", "Servico", "Outro"];
const BID_EDITAL_BUCKET = "bid-edital-files";
const MAX_EDITAL_FILE_SIZE = 20 * 1024 * 1024;
const MAX_EDITAL_FILES = 4;
const HOME_RECENT_ACTIVITY_PAGE_SIZE = 15;
const BID_HISTORY_PAGE_SIZE = 30;
const SUPABASE_CLIENT_VERSION = "2.118.0";
const BUSINESS_TIME_ZONE = "America/Sao_Paulo";
const MONEY_FRACTION_DIGITS = 2;
const QUANTITY_FRACTION_DIGITS = 4;
const MARGIN_FRACTION_DIGITS = 4;
const USER_ROLES = { ADMIN: "Administrador", ANALYST: "Analista" };
const USER_INVITATION_RESEND_COOLDOWN_MS = 15_000;
let userInvitationResendCooldownTimer = null;
let homeRecentActivityPage = 1;
let bidHistoryState = { page: 1, totalCount: 0, events: [], status: "idle", error: "" };
let bidHistoryRequest = 0;
const DEFAULT_ADMIN = {
  email: "demo@gll.local",
  name: "Usuário local",
  password: "gll-demo-local",
  role: USER_ROLES.ADMIN,
  auth_user_id: "local-admin",
  organization_id: "local-lsms",
  organization: { name: "LSMS Suprimentos", cnpj: "66.693.364/0001-02" },
};
const DEFAULT_GLL_CONFIG = {
  environment: "local",
  label: "Local",
  description: "Ambiente web de validação local",
  storageLabel: "IndexedDB local",
  storageSuffix: "local",
  storageProvider: "supabase",
  appName: "LiciGestão",
  supabaseUrl: "",
  supabaseAnonKey: "",
  authRedirectUrl: "",
  sessionIdleTimeoutMinutes: 30,
  sessionMaxLifetimeHours: 8,
  suppliersEnabled: true,
  commercialProposalsEnabled: true,
  designSystemEnabled: true,
  radarDetailsFallbackEnabled: false,
  radarDocumentsFallbackEnabled: false,
  organizationDocumentsEnabled: false,
};
const GLL_CONFIG = {
  ...DEFAULT_GLL_CONFIG,
  ...(window.GLL_CONFIG || {}),
};
const createDeclarationsFeature = window.GLLDeclarations?.createDeclarationsFeature || (() => ({
  showPage: async () => undefined,
  reset: () => undefined,
  refresh: async () => undefined,
}));
const createCompanyDataFeature = window.GLLCompanyData?.createCompanyDataFeature || (() => ({
  showPage: async () => undefined,
  reset: () => undefined,
  refresh: async () => undefined,
}));
const createOrganizationDocumentsFeature = window.GLLOrganizationDocuments?.createOrganizationDocumentsFeature || (() => ({
  showPage: async () => undefined,
  focusDocument: () => undefined,
  reset: () => undefined,
  refresh: async () => undefined,
}));
const createCommercialProposalsFeature = window.GLLCommercialProposals?.createCommercialProposalsFeature || (() => ({
  showPage: async () => undefined,
  reset: () => undefined,
  requestDiscardChanges: (action) => { action(); return true; },
}));
const createRadarSearchFeature = window.GLLRadarSearch?.createRadarSearchFeature || (() => ({
  showPage: async () => undefined,
  reset: () => undefined,
}));
const createRadarDetailsFeature = window.GLLRadarDetails?.createRadarDetailsFeature || (() => ({
  open: () => undefined,
  loadFavoriteIds: async () => [],
  loadFavoritesPage: async () => ({ results: [], favoriteIds: [], totalCount: 0, hasMore: false }),
  setFavorite: async () => false,
  isFavorite: () => false,
  reset: () => undefined,
}));
const createBillingFeature = window.GLLBilling?.createBillingFeature || (() => ({
  showPage: async () => undefined,
  refresh: async () => undefined,
  hide: () => undefined,
  reset: () => undefined,
}));
const createCashflowFeature = window.GLLFinance?.createCashflowFeature || (() => ({
  showPage: async () => undefined,
  refresh: async () => undefined,
  hide: () => undefined,
  reset: () => undefined,
}));
const createDashboardFeature = window.GLLDashboard?.createDashboardFeature || (() => ({
  showPage: () => undefined, refresh: () => undefined, hide: () => undefined, reset: () => undefined,
}));

const PAGE_ROUTE_NAMES = {
  home: "visao-geral",
  dashboard: "dashboard",
  bids: "licitacoes",
  radarSearch: "radar-de-licitacoes",
  edit: "nova-licitacao",
  items: "itens",
  documents: "documentos",
  history: "historico",
  billing: "faturamento",
  cashflow: "fluxo-de-caixa",
  failures: "falhas",
  quotations: "orcamentos",
  commercialProposals: "propostas-comerciais",
  suppliers: "fornecedores",
  declarations: "declaracoes",
  organizationDocuments: "kit-de-documentos",
  declarationLibrary: "declaracoes/biblioteca",
  declarationSettings: "declaracoes/configuracoes",
  declarationHistory: "declaracoes/historico",
  users: "usuarios",
  userProfile: "perfil",
  companyData: "configuracoes/dados-da-empresa",
  designSystem: "configuracoes/design-system",
};
const ROUTE_PAGE_NAMES = Object.fromEntries(Object.entries(PAGE_ROUTE_NAMES).map(([page, route]) => [route, page]));

const AUTH_STATUS = Object.freeze({
  INITIALIZING: "initializing",
  AUTHENTICATED: "authenticated",
  UNAUTHENTICATED: "unauthenticated",
  REFRESHING: "refreshing",
  ERROR: "error",
});
const AUTH_BOOTSTRAP_TIMEOUT_MS = 20_000;
const APP_DATA_BOOTSTRAP_TIMEOUT_MS = 30_000;
const authState = { status: AUTH_STATUS.INITIALIZING, accessVerified: false };

const appState = {
  authenticated: false,
  activePage: "home",
  currentUserEmail: null,
  currentUserAuthId: null,
  currentUserCreatedAt: null,
  currentUserRole: null,
  currentUserName: null,
  currentOrganizationId: null,
  currentOrganizationName: null,
  currentOrganizationCnpj: null,
  currentBidId: null,
  originalBidId: null,
  selectedBidQuotationId: null,
  currentItemId: null,
  currentDocumentId: null,
  currentFailureId: null,
  currentQuotationId: null,
  bidQuotationCreating: false,
  quotationListCollapsed: false,
  quotationSortKey: "opening_date",
  quotationSortDirection: "descending",
  bidSortKey: "session_datetime",
  bidSortDirection: "descending",
  currentQuotationItemId: null,
  quotationItemFormBaseline: "",
  supplierLinksDraft: [],
  quotationSupplierLinksDraft: [],
  quotationTechnicalSpecificationsDraft: [],
  supplierProductSpecificationsDraft: [],
  currentSupplierId: null,
  currentSupplierProductId: null,
  sidebarCollapsed: false,
  appNavigationCollapsed: false,
  settingsNavigationExpanded: false,
  bids: [],
  items: [],
  documents: [],
  failureHistory: [],
  statusHistory: [],
  bidActivity: [],
  quotations: [],
  quotationItems: [],
  users: [],
  userInvitations: [],
  suppliers: [],
  supplierProducts: [],
  dismissedNotificationIds: [],
  organizationDocumentNotifications: [],
  organizationDocumentPendencies: [],
  bidMessageNotifications: [],
};
let bidAttachmentUploadPromise = null;

const $ = (id) => document.getElementById(id);

const refs = {
  authBootstrapView: $("authBootstrapView"),
  authBootstrapProgress: $("authBootstrapProgress"),
  authBootstrapFailure: $("authBootstrapFailure"),
  authBootstrapError: $("authBootstrapError"),
  retryAuthBootstrapButton: $("retryAuthBootstrapButton"),
  loginView: $("loginView"),
  signupConfirmationView: $("signupConfirmationView"),
  signupConfirmationEmail: $("signupConfirmationEmail"),
  signupConfirmationMessage: $("signupConfirmationMessage"),
  confirmSignupEmailButton: $("confirmSignupEmailButton"),
  resendSignupConfirmationButton: $("resendSignupConfirmationButton"),
  cancelSignupConfirmationButton: $("cancelSignupConfirmationButton"),
  resendSignupFromLoginButton: $("resendSignupFromLoginButton"),
  organizationSignupView: $("organizationSignupView"),
  showOrganizationSignupButton: $("showOrganizationSignupButton"),
  publicSignupDisabledDialog: $("publicSignupDisabledDialog"),
  publicSignupDisabledMessage: $("publicSignupDisabledMessage"),
  closePublicSignupDisabledDialogButton: $("closePublicSignupDisabledDialogButton"),
  organizationSignupForm: $("organizationSignupForm"),
  organizationSignupName: $("organizationSignupName"),
  organizationSignupCnpj: $("organizationSignupCnpj"),
  organizationSignupFullName: $("organizationSignupFullName"),
  organizationSignupDisplayName: $("organizationSignupDisplayName"),
  organizationSignupEmail: $("organizationSignupEmail"),
  organizationSignupPassword: $("organizationSignupPassword"),
  organizationSignupPasswordConfirm: $("organizationSignupPasswordConfirm"),
  organizationSignupError: $("organizationSignupError"),
  cancelOrganizationSignupButton: $("cancelOrganizationSignupButton"),
  invitationAcceptView: $("invitationAcceptView"),
  invitationAcceptError: $("invitationAcceptError"),
  acceptInvitationButton: $("acceptInvitationButton"),
  cancelInvitationButton: $("cancelInvitationButton"),
  passwordResetView: $("passwordResetView"),
  firstAccessView: $("firstAccessView"),
  firstAccessForm: $("firstAccessForm"),
  firstAccessEmail: $("firstAccessEmail"),
  firstAccessRole: $("firstAccessRole"),
  firstAccessFields: $("firstAccessFields"),
  firstAccessFullName: $("firstAccessFullName"),
  firstAccessDisplayName: $("firstAccessDisplayName"),
  firstAccessPassword: $("firstAccessPassword"),
  firstAccessPasswordConfirm: $("firstAccessPasswordConfirm"),
  firstAccessError: $("firstAccessError"),
  firstAccessExpiredNotice: $("firstAccessExpiredNotice"),
  firstAccessSubmitButton: $("firstAccessSubmitButton"),
  firstAccessSignOutButton: $("firstAccessSignOutButton"),
  firstAccessPhotoMount: $("firstAccessPhotoMount"),
  passwordResetForm: $("passwordResetForm"),
  passwordResetEmail: $("passwordResetEmail"),
  newPassword: $("newPassword"),
  confirmNewPassword: $("confirmNewPassword"),
  passwordResetError: $("passwordResetError"),
  passwordResetSignOutButton: $("passwordResetSignOutButton"),
  appView: $("appView"),
  appSidebar: $("appSidebar"),
  appTopbar: $("appTopbar"),
  appBootstrapPlaceholder: $("appBootstrapPlaceholder"),
  appBootstrapSkeleton: $("appBootstrapSkeleton"),
  appBootstrapError: $("appBootstrapError"),
  retryAppBootstrapButton: $("retryAppBootstrapButton"),
  loginForm: $("loginForm"),
  loginEmail: $("loginEmail"),
  loginPassword: $("loginPassword"),
  loginError: $("loginError"),
  loginHint: $("loginHint"),
  environmentLabel: $("environmentLabel"),
  environmentBadge: $("environmentBadge"),
  storageStatus: $("storageStatus"),
  appSidebar: $("appSidebar"),
  homeIconButton: $("homeIconButton"),
  workspaceSummary: $("workspaceSummary"),
  workspaceInitial: $("workspaceInitial"),
  workspaceName: $("workspaceName"),
  navHomeButton: $("navHomeButton"),
  navBidsButton: $("navBidsButton"),
  navQuotationsButton: $("navQuotationsButton"),
  navCommercialProposalsButton: $("navCommercialProposalsButton"),
  navSuppliersButton: $("navSuppliersButton"),
  navDeclarationsButton: $("navDeclarationsButton"),
  navOrganizationDocumentsButton: $("navOrganizationDocumentsButton"),
  navUsersButton: $("navUsersButton"),
  navSettingsButton: $("navSettingsButton"),
  settingsNavigationItems: $("settingsNavigationItems"),
  navDesignSystemButton: $("navDesignSystemButton"),
  menuToggleButton: $("menuToggleButton"),
  closeMobileSidebarButton: $("closeMobileSidebarButton"),
  mobileNavigationScrim: $("mobileNavigationScrim"),
  searchNavigationButton: $("searchNavigationButton"),
  notificationsContainer: $("notificationsContainer"),
  notificationsButton: $("notificationsButton"),
  notificationsMenu: $("notificationsMenu"),
  notificationIndicator: $("notificationIndicator"),
  breadcrumbList: $("breadcrumbList"),
  profileMenuContainer: $("profileMenuContainer"),
  profileMenuButton: $("profileMenuButton"),
  profileDropdown: $("profileDropdown"),
  editOwnProfileButton: $("editOwnProfileButton"),
  currentUserAvatar: $("currentUserAvatar"),
  currentUserName: $("currentUserName"),
  currentUserRole: $("currentUserRole"),
  toggleSidebarButton: $("toggleSidebarButton"),
  sidebarPanel: $("sidebarPanel"),
  bidsPage: $("bidsPage"),
  radarSearchPage: $("radarSearchPage"),
  homePage: $("homePage"),
  dashboardPage: $("dashboardPage"),
  bidCatalogPage: $("bidCatalogPage"),
  upcomingBidsList: $("upcomingBidsList"),
  pendingDocumentsList: $("pendingDocumentsList"),
  homeRecentActivitiesList: $("homeRecentActivitiesList"),
  homeRecentActivitiesPagination: $("homeRecentActivitiesPagination"),
  viewAllBidsButton: $("viewAllBidsButton"),
  viewRecentBidsButton: $("viewRecentBidsButton"),
  homeTotalBids: $("homeTotalBids"),
  homeRegistrationBids: $("homeRegistrationBids"),
  homeReadyToDisputeBids: $("homeReadyToDisputeBids"),
  homeDiscardedBids: $("homeDiscardedBids"),
  homeApprovedBids: $("homeApprovedBids"),
  homeSupplyingBids: $("homeSupplyingBids"),
  homeBilledBids: $("homeBilledBids"),
  homeDisqualifiedBids: $("homeDisqualifiedBids"),
  homeDisputedBids: $("homeDisputedBids"),
  bidWorkspaceHeader: $("bidWorkspaceHeader"),
  currentBidTitle: $("currentBidTitle"),
  currentBidCreatorTag: $("currentBidCreatorTag"),
  currentBidAgency: $("currentBidAgency"),
  usersPage: $("usersPage"),
  userProfilePage: $("userProfilePage"),
  ownPasswordSection: $("ownPasswordSection"),
  toggleOwnPasswordButton: $("toggleOwnPasswordButton"),
  ownPasswordForm: $("ownPasswordForm"),
  ownPasswordNew: $("ownPasswordNew"),
  ownPasswordConfirm: $("ownPasswordConfirm"),
  ownPasswordError: $("ownPasswordError"),
  cancelOwnPasswordButton: $("cancelOwnPasswordButton"),
  userProfileAccessActions: $("userProfileAccessActions"),
  configureUserAccessButton: $("configureUserAccessButton"),
  changeUserAccessButton: $("changeUserAccessButton"),
  userCreateOpenButton: $("userCreateOpenButton"),
  userProfilePageTitle: $("userProfilePageTitle"),
  userCreateDescription: $("userCreateDescription"),
  userCreateSubmitButton: $("userCreateSubmitButton"),
  backFromUserProfileButton: $("backFromUserProfileButton"),
  cancelUserCreateButton: $("cancelUserCreateButton"),
  userCreateForm: $("userCreateForm"),
  userCreateFullName: $("userCreateFullName"),
  userCreateDisplayName: $("userCreateDisplayName"),
  userCreateEmail: $("userCreateEmail"),
  userCreateRole: $("userCreateRole"),
  userCreateError: $("userCreateError"),
  userProfilePhotoMount: $("userProfilePhotoMount"),
  profilePhotoEditor: $("profilePhotoEditor"),
  userProfilePhotoInput: $("userProfilePhotoInput"),
  chooseUserProfilePhotoButton: $("chooseUserProfilePhotoButton"),
  clearUserProfilePhotoButton: $("clearUserProfilePhotoButton"),
  userProfilePhotoCurrent: $("userProfilePhotoCurrent"),
  userProfilePhotoCanvas: $("userProfilePhotoCanvas"),
  userProfilePhotoFallback: $("userProfilePhotoFallback"),
  userProfilePhotoZoom: $("userProfilePhotoZoom"),
  userProfilePhotoZoomValue: $("userProfilePhotoZoomValue"),
  userProfilePhotoCropControls: $("userProfilePhotoCropControls"),
  userAccessDialog: $("userAccessDialog"),
  userAccessForm: $("userAccessForm"),
  userAccessTitle: $("userAccessTitle"),
  userAccessDescription: $("userAccessDescription"),
  userAccessReasonField: $("userAccessReasonField"),
  userAccessReason: $("userAccessReason"),
  userAccessPasswordField: $("userAccessPasswordField"),
  userAccessPassword: $("userAccessPassword"),
  userAccessPasswordConfirm: $("userAccessPasswordConfirm"),
  userAccessError: $("userAccessError"),
  userAccessSubmitButton: $("submitUserAccessButton"),
  closeUserAccessDialogButton: $("closeUserAccessDialogButton"),
  cancelUserAccessButton: $("cancelUserAccessButton"),
  companyDataPage: $("companyDataPage"),
  organizationDocumentsPage: $("organizationDocumentsPage"),
  designSystemPage: $("designSystemPage"),
  designSystemCatalog: $("designSystemCatalog"),
  suppliersPage: $("suppliersPage"),
  declarationsPage: $("declarationsPage"),
  commercialProposalsPage: $("commercialProposalsPage"),
  cashflowPage: $("cashflowPage"),
  suppliersList: $("suppliersList"),
  supplierTagFilter: $("supplierTagFilter"),
  supplierSort: $("supplierSort"),
  supplierDetailContent: $("supplierDetailContent"),
  supplierEmptyDetail: $("supplierEmptyDetail"),
  supplierDetailAvatar: $("supplierDetailAvatar"),
  supplierDetailName: $("supplierDetailName"),
  supplierDetailSubtitle: $("supplierDetailSubtitle"),
  supplierContactLinks: $("supplierContactLinks"),
  supplierDetailTags: $("supplierDetailTags"),
  supplierProductTotal: $("supplierProductTotal"),
  supplierProductSearch: $("supplierProductSearch"),
  supplierProductTagFilter: $("supplierProductTagFilter"),
  supplierProductsTableBody: $("supplierProductsTableBody"),
  supplierProductsStatus: $("supplierProductsStatus"),
  supplierModal: $("supplierModal"),
  supplierProductModal: $("supplierProductModal"),
  supplierProductForm: $("supplierProductForm"),
  supplierProductModalTitle: $("supplierProductModalTitle"),
  supplierProductName: $("supplierProductName"),
  supplierProductSku: $("supplierProductSku"),
  supplierProductModel: $("supplierProductModel"),
  supplierProductManufacturer: $("supplierProductManufacturer"),
  supplierProductTags: $("supplierProductTags"),
  supplierProductAveragePrice: $("supplierProductAveragePrice"),
  supplierProductTechnicalText: $("supplierProductTechnicalText"),
  supplierProductSpecificationsSection: $("supplierProductSpecificationsSection"),
  supplierProductSpecificationsList: $("supplierProductSpecificationsList"),
  supplierProductFormError: $("supplierProductFormError"),
  deleteSupplierProductButton: $("deleteSupplierProductButton"),
  logoutButton: $("logoutButton"),
  logoutConfirmModal: $("logoutConfirmModal"),
  filterForm: $("filterForm"),
  filterSearch: $("filterSearch"),
  filterDate: $("filterDate"),
  filterStatus: $("filterStatus"),
  filterStatusSummaryValue: $("filterStatusSummaryValue"),
  filterStatusOptions: $("filterStatusOptions"),
  selectAllFilterStatusesButton: $("selectAllFilterStatusesButton"),
  clearFilterStatusesButton: $("clearFilterStatusesButton"),
  filterGuaranteeDeposit: $("filterGuaranteeDeposit"),
  clearFiltersButton: $("clearFiltersButton"),
  bidList: $("bidList"),
  bidForm: $("bidForm"),
  bidId: $("bidId"),
  buyerAgency: $("buyerAgency"),
  sessionDatetime: $("sessionDatetime"),
  sessionDatetimeLabel: $("sessionDatetimeLabel"),
  sessionDatetimeHelp: $("sessionDatetimeHelp"),
  proposalDeadline: $("proposalDeadline"),
  deliveryPlace: $("deliveryPlace"),
  publicSessionLink: $("publicSessionLink"),
  publicSessionLinkInputGroup: $("publicSessionLinkInputGroup"),
  publicSessionLinkPanel: $("publicSessionLinkPanel"),
  openPublicSessionButton: $("openPublicSessionButton"),
  removePublicSessionLinkButton: $("removePublicSessionLinkButton"),
  editalFile: $("editalFile"),
  editalAttachmentHelp: $("editalAttachmentHelp"),
  editalAttachmentList: $("editalAttachmentList"),
  bidTypeGroup: $("bidTypeGroup"),
  bidTypeHelp: $("bidTypeHelp"),
  bidStatus: $("bidStatus"),
  hasGuaranteeDeposit: $("hasGuaranteeDeposit"),
  bidStatusReasonField: $("bidStatusReasonField"),
  bidStatusReason: $("bidStatusReason"),
  bidStatusHistory: $("bidStatusHistory"),
  bidQuotation: $("bidQuotation"),
  clearBidQuotationButton: $("clearBidQuotationButton"),
  bidQuotationModal: $("bidQuotationModal"),
  closeBidQuotationModalButton: $("closeBidQuotationModalButton"),
  bidQuotationFilterId: $("bidQuotationFilterId"),
  bidQuotationFilterAgency: $("bidQuotationFilterAgency"),
  bidQuotationResultsBody: $("bidQuotationResultsBody"),
  bidFormError: $("bidFormError"),
  deleteBidButton: $("deleteBidButton"),
  clearBidButton: $("clearBidButton"),
  metricsSection: $("metricsSection"),
  detailsArea: $("detailsArea"),
  metricItemCount: $("metricItemCount"),
  metricMargin: $("metricMargin"),
  metricTotalProfit: $("metricTotalProfit"),
  metricTotalProfitMargin: $("metricTotalProfitMargin"),
  itemsTabButton: $("itemsTabButton"),
  documentsTabButton: $("documentsTabButton"),
  bidHistoryTabButton: $("bidHistoryTabButton"),
  billingTabButton: $("billingTabButton"),
  failuresTabButton: $("failuresTabButton"),
  itemsPanel: $("itemsPanel"),
  bidQuotationEmptyState: $("bidQuotationEmptyState"),
  linkExistingBidQuotationButton: $("linkExistingBidQuotationButton"),
  createBidQuotationButton: $("createBidQuotationButton"),
  bidQuotationSummary: $("bidQuotationSummary"),
  bidQuotationSummaryTitle: $("bidQuotationSummaryTitle"),
  bidQuotationSummaryDescription: $("bidQuotationSummaryDescription"),
  changeBidQuotationButton: $("changeBidQuotationButton"),
  bidQuotationEditorHost: $("bidQuotationEditorHost"),
  documentsPanel: $("documentsPanel"),
  bidHistoryPanel: $("bidHistoryPanel"),
  bidHistoryExportButton: $("bidHistoryExportButton"),
  bidHistoryExportIcon: $("bidHistoryExportIcon"),
  bidHistoryList: $("bidHistoryList"),
  bidHistoryFooter: $("bidHistoryFooter"),
  bidHistorySummary: $("bidHistorySummary"),
  bidHistoryPagination: $("bidHistoryPagination"),
  billingPanel: $("billingPanel"),
  failuresPanel: $("failuresPanel"),
  itemForm: $("itemForm"),
  itemNumber: $("itemNumber"),
  itemName: $("itemName"),
  salesUnit: $("salesUnit"),
  estimatedValue: $("estimatedValue"),
  supplierCost: $("supplierCost"),
  profitMargin: $("profitMargin"),
  valueWithMargin: $("valueWithMargin"),
  maxValue: $("maxValue"),
  minimumBid: $("minimumBid"),
  requiredQuantity: $("requiredQuantity"),
  itemProfit: $("itemProfit"),
  brandModel: $("brandModel"),
  technicalRegistrationText: $("technicalRegistrationText"),
  supplierLinkInput: $("supplierLinkInput"),
  addSupplierLinkButton: $("addSupplierLinkButton"),
  supplierLinksList: $("supplierLinksList"),
  selectedItemLabel: $("selectedItemLabel"),
  itemFormError: $("itemFormError"),
  deleteItemButton: $("deleteItemButton"),
  clearItemButton: $("clearItemButton"),
  itemsTableBody: $("itemsTableBody"),
  itemWonHeader: $("itemWonHeader"),
  downloadBidItemsButton: $("downloadBidItemsButton"),
  documentForm: $("documentForm"),
  documentType: $("documentType"),
  hasDocument: $("hasDocument"),
  documentDescription: $("documentDescription"),
  selectedDocumentLabel: $("selectedDocumentLabel"),
  documentFormError: $("documentFormError"),
  deleteDocumentButton: $("deleteDocumentButton"),
  clearDocumentButton: $("clearDocumentButton"),
  documentsTableBody: $("documentsTableBody"),
  failureForm: $("failureForm"),
  failureType: $("failureType"),
  failureDescription: $("failureDescription"),
  failureActionPlan: $("failureActionPlan"),
  selectedFailureLabel: $("selectedFailureLabel"),
  failureFormError: $("failureFormError"),
  deleteFailureButton: $("deleteFailureButton"),
  clearFailureButton: $("clearFailureButton"),
  failuresTableBody: $("failuresTableBody"),
  quotationsPage: $("quotationsPage"),
  newQuotationButton: $("newQuotationButton"),
  quotationsListPanel: $("quotationsListPanel"),
  quotationsListToggle: $("quotationsListToggle"),
  quotationsListContent: $("quotationsListContent"),
  quotationsListToggleLabel: $("quotationsListToggleLabel"),
  selectedQuotationSummary: $("selectedQuotationSummary"),
  quotationCountLabel: $("quotationCountLabel"),
  quotationsTableBody: $("quotationsTableBody"),
  quotationEditorHome: $("quotationEditorHome"),
  quotationEditor: $("quotationEditor"),
  quotationForm: $("quotationForm"),
  selectedQuotationLabel: $("selectedQuotationLabel"),
  quotationId: $("quotationId"),
  quotationOpeningDate: $("quotationOpeningDate"),
  quotationEdital: $("quotationEdital"),
  quotationAgency: $("quotationAgency"),
  quotationCity: $("quotationCity"),
  quotationCep: $("quotationCep"),
  quotationDeliveryDeadline: $("quotationDeliveryDeadline"),
  quotationFormError: $("quotationFormError"),
  deleteQuotationButton: $("deleteQuotationButton"),
  deleteQuotationModal: $("deleteQuotationModal"),
  deleteQuotationModalDescription: $("deleteQuotationModalDescription"),
  cancelDeleteQuotationButton: $("cancelDeleteQuotationButton"),
  confirmDeleteQuotationButton: $("confirmDeleteQuotationButton"),
  clearQuotationButton: $("clearQuotationButton"),
  quotationItemsSection: $("quotationItemsSection"),
  quotationItemsStatus: $("quotationItemsStatus"),
  downloadQuotationItemsButton: $("downloadQuotationItemsButton"),
  openQuotationItemModalButton: $("openQuotationItemModalButton"),
  quotationItemModal: $("quotationItemModal"),
  quotationItemModalTitle: $("quotationItemModalTitle"),
  closeQuotationItemModalButton: $("closeQuotationItemModalButton"),
  quotationItemDiscardModal: $("quotationItemDiscardModal"),
  continueEditingQuotationItemButton: $("continueEditingQuotationItemButton"),
  discardQuotationItemChangesButton: $("discardQuotationItemChangesButton"),
  quotationItemForm: $("quotationItemForm"),
  quotationItemNumber: $("quotationItemNumber"),
  quotationItemDescription: $("quotationItemDescription"),
  quotationItemModel: $("quotationItemModel"),
  quotationItemManufacturer: $("quotationItemManufacturer"),
  quotationItemTechnicalText: $("quotationItemTechnicalText"),
  quotationItemSupplierInput: $("quotationItemSupplierInput"),
  addQuotationItemSupplierButton: $("addQuotationItemSupplierButton"),
  quotationItemSuppliersList: $("quotationItemSuppliersList"),
  quotationTechnicalSpecificationsSection: $("quotationTechnicalSpecificationsSection"),
  quotationTechnicalSpecificationsList: $("quotationTechnicalSpecificationsList"),
  addQuotationTechnicalSpecificationButton: $("addQuotationTechnicalSpecificationButton"),
  quotationItemEstimatedValue: $("quotationItemEstimatedValue"),
  quotationItemSupplierCost: $("quotationItemSupplierCost"),
  quotationItemProfitMargin: $("quotationItemProfitMargin"),
  quotationItemValueWithMargin: $("quotationItemValueWithMargin"),
  quotationItemFinalBid: $("quotationItemFinalBid"),
  quotationItemMinimumBid: $("quotationItemMinimumBid"),
  quotationFinalBidMarginIndicator: $("quotationFinalBidMarginIndicator"),
  quotationItemQuantity: $("quotationItemQuantity"),
  quotationItemTotal: $("quotationItemTotal"),
  quotationItemTotalProfit: $("quotationItemTotalProfit"),
  quotationItemFormError: $("quotationItemFormError"),
  deleteQuotationItemButton: $("deleteQuotationItemButton"),
  clearQuotationItemButton: $("clearQuotationItemButton"),
  quotationItemsTableBody: $("quotationItemsTableBody"),
  quotationItemWonHeader: $("quotationItemWonHeader"),
  userCountLabel: $("userCountLabel"),
  userSearchInput: $("userSearchInput"),
  userRoleFilter: $("userRoleFilter"),
  usersTableBody: $("usersTableBody"),
  userInvitationsPanel: $("userInvitationsPanel"),
  userInvitationsTableBody: $("userInvitationsTableBody"),
  userAssignmentsModal: $("userAssignmentsModal"),
  userAssignmentsForm: $("userAssignmentsForm"),
  userAssignmentsTitle: $("userAssignmentsTitle"),
  userAssignmentsDescription: $("userAssignmentsDescription"),
  userAssignmentsList: $("userAssignmentsList"),
  userAssignmentsError: $("userAssignmentsError"),
  closeUserAssignmentsButton: $("closeUserAssignmentsButton"),
  cancelUserAssignmentsButton: $("cancelUserAssignmentsButton"),
  toast: $("toast"),
  toastIcon: $("toastIcon"),
  toastMessage: $("toastMessage"),
  toastDismissButton: $("toastDismissButton"),
};

const userAvatarUrlCache = new Map();
const currentUserAvatarRefreshAttempts = new Set();
const homeActivityAvatarRefreshPromises = new Map();
let userProfileReturnPage = "home";
let userProfileReturnFocusTarget = null;
let pendingSessionRestore = null;
let pendingInvitationAcceptance = null;
let authSubscription = null;
let authEventSequence = 0;
let authBootstrapAttempt = 0;
let appBootstrapAttempt = 0;
let authFlowInProgress = false;
let authPerformanceMeasurementSequence = 0;
let applicationShellConfigured = false;
let pendingAppDataBootstrap = Promise.resolve();
let profilePhotoState = {
  image: null,
  objectUrl: "",
  existingPath: "",
  existingUrl: "",
  selected: false,
  removeExisting: false,
  centerX: 0,
  centerY: 0,
  zoom: 1,
  drag: null,
};

function createStore() {
  if (hasSupabaseConfig()) return new SupabaseStore();
  return new IndexedDbStore();
}

function hasSupabaseConfig() {
  return Boolean(GLL_CONFIG.supabaseUrl && GLL_CONFIG.supabaseAnonKey);
}

async function loadSupabaseClientFactory() {
  const module = await import(`https://cdn.jsdelivr.net/npm/@supabase/supabase-js@${SUPABASE_CLIENT_VERSION}/+esm`);
  return module;
}

function assertSupabase(error) {
  if (!error) return;
  throw new Error(error.message || "Erro ao acessar o Supabase.");
}

async function invokeSupabaseFunction(client, functionName, body = {}) {
  const { data, error } = await client.functions.invoke(functionName, { body });
  if (!error && !data?.error) return data;
  if (functionName === "password-reset-status" && error?.context instanceof Response && error.context.status === 404) {
    return { mustChangePassword: false };
  }
  let responseBody = null;
  try {
    if (error?.context instanceof Response) responseBody = await error.context.clone().json();
  } catch {
    responseBody = null;
  }
  throw new Error(responseBody?.error || data?.error || error?.message || "Não foi possível concluir a solicitação.");
}

function quotationSaveError(error) {
  const message = String(error?.message || "");
  if (error?.code === "42501" || /row-level security|organiza[cç][aã]o v[aá]lida/i.test(message)) {
    return new Error(
      "Não foi possível confirmar seu acesso à organização para salvar o orçamento. Atualize a página e, se o problema persistir, contate o administrador.",
    );
  }
  return new Error(message || "Não foi possível salvar o orçamento.");
}

async function deleteAllSupabaseRows(client, tableName, columnName) {
  const { error } = await client.from(tableName).delete().not(columnName, "is", null);
  assertSupabase(error);
}

async function deleteOptionalSupabaseRows(client, tableName, columnName) {
  const { error } = await client.from(tableName).delete().not(columnName, "is", null);
  if (isMissingFailureHistoryTableError(error)) return;
  assertSupabase(error);
}

async function insertSupabaseRows(client, tableName, rows) {
  if (!rows.length) return;
  const { error } = await client.from(tableName).insert(rows);
  if (tableName === "failure_history" && isMissingFailureHistoryTableError(error)) return;
  if (tableName === "items" && isMissingSupabaseColumnError(error)) {
    const { error: legacyError } = await client.from(tableName).insert(rows.map(legacySupabaseItemRecord));
    assertSupabase(legacyError);
    return;
  }
  assertSupabase(error);
}

function removeEmptyId(record) {
  const nextRecord = { ...record };
  if (!nextRecord.id) delete nextRecord.id;
  return nextRecord;
}

function notificationDismissalStorageKey(userId) {
  const profileId = String(userId || "").trim();
  return profileId ? `gll-notification-dismissals:${encodeURIComponent(profileId)}` : null;
}

function normalizeNotificationDismissalIds(ids) {
  return [...new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === "string" && id) : [])];
}

class IndexedDbStore {
  constructor() {
    this.requiresAuthenticationBeforeData = false;
    const storageSuffix = sanitizeStorageSuffix(GLL_CONFIG.storageSuffix || GLL_CONFIG.environment);
    this.dbName = `gll-web-data-v4-${storageSuffix}`;
    this.version = 7;
    this.authDbName = `gll-web-auth-v2-${storageSuffix}`;
    this.authVersion = 1;
    this.db = null;
    this.authDb = null;
  }

  async initialize() {
    await this.openAuth();
    await this.ensureDefaultUser();
    await this.open();
  }

  async open() {
    if (this.db) return this.db;
    this.db = await new Promise((resolve, reject) => {
      const request = this.version ? indexedDB.open(this.dbName, this.version) : indexedDB.open(this.dbName);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("bids")) db.createObjectStore("bids", { keyPath: "id" });
        if (!db.objectStoreNames.contains("items")) {
          const store = db.createObjectStore("items", { keyPath: "id", autoIncrement: true });
          store.createIndex("bid_id", "bid_id", { unique: false });
        }
        if (!db.objectStoreNames.contains("documents")) {
          const store = db.createObjectStore("documents", { keyPath: "id", autoIncrement: true });
          store.createIndex("bid_id", "bid_id", { unique: false });
        }
        if (!db.objectStoreNames.contains("failure_history")) {
          const store = db.createObjectStore("failure_history", { keyPath: "id", autoIncrement: true });
          store.createIndex("bid_id", "bid_id", { unique: false });
        }
        if (!db.objectStoreNames.contains("bid_status_history")) {
          const store = db.createObjectStore("bid_status_history", { keyPath: "id", autoIncrement: true });
          store.createIndex("bid_id", "bid_id", { unique: false });
        }
        if (!db.objectStoreNames.contains("suppliers")) db.createObjectStore("suppliers", { keyPath: "id", autoIncrement: true });
        if (!db.objectStoreNames.contains("supplier_products")) {
          const store = db.createObjectStore("supplier_products", { keyPath: "id", autoIncrement: true });
          store.createIndex("supplier_id", "supplier_id", { unique: false });
        }
        if (!db.objectStoreNames.contains("quotations")) db.createObjectStore("quotations", { keyPath: "id", autoIncrement: true });
        if (!db.objectStoreNames.contains("quotation_items")) {
          const store = db.createObjectStore("quotation_items", { keyPath: "id", autoIncrement: true });
          store.createIndex("quotation_id", "quotation_id", { unique: false });
        }
        if (!db.objectStoreNames.contains("bid_item_fulfillments")) db.createObjectStore("bid_item_fulfillments", { keyPath: "id", autoIncrement: true });
        for (const tableName of ["bid_item_commitments", "bid_item_deliveries", "bid_item_invoices"]) {
          if (!db.objectStoreNames.contains(tableName)) db.createObjectStore(tableName, { keyPath: "id", autoIncrement: true });
        }
        if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "key" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return this.db;
  }

  async openAuth() {
    if (this.authDb) return this.authDb;
    this.authDb = await new Promise((resolve, reject) => {
      const request = indexedDB.open(this.authDbName, this.authVersion);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("users")) db.createObjectStore("users", { keyPath: "email" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("Feche outras abas antigas do GLL e recarregue esta página."));
    });
    return this.authDb;
  }

  async tx(storeNames, mode, callback) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeNames, mode);
      const stores = Array.isArray(storeNames)
        ? storeNames.map((name) => transaction.objectStore(name))
        : transaction.objectStore(storeNames);
      let result;
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
      result = callback(stores);
    });
  }

  request(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async getAll(storeName) {
    const db = await this.open();
    return this.request(db.transaction(storeName).objectStore(storeName).getAll());
  }

  async getMatching(storeName, columnName, value) {
    return (await this.getAll(storeName)).filter((row) => String(row?.[columnName]) === String(value));
  }

  async getBidActivity() { return []; }
  async getBidActivityForBid() { return []; }
  async getBidHistoryPage(_bidId, page = 1) {
    return { page, page_size: BID_HISTORY_PAGE_SIZE, total_count: 0, events: [] };
  }

  async getDismissedNotificationIds(userId) {
    const key = notificationDismissalStorageKey(userId);
    if (!key) return [];
    try {
      const saved = JSON.parse(window.localStorage.getItem(key) || "[]");
      return normalizeNotificationDismissalIds(saved);
    } catch {
      return [];
    }
  }

  async saveDismissedNotificationIds(ids, userId) {
    const key = notificationDismissalStorageKey(userId);
    if (!key) throw new Error("O perfil atual não está disponível.");
    window.localStorage.setItem(key, JSON.stringify(normalizeNotificationDismissalIds(ids)));
  }

  async getDismissedNotificationIds(userId) {
    const key = notificationDismissalStorageKey(userId);
    if (!key) return [];
    try {
      const saved = JSON.parse(window.localStorage.getItem(key) || "[]");
      return normalizeNotificationDismissalIds(saved);
    } catch {
      return [];
    }
  }

  async saveDismissedNotificationIds(ids, userId) {
    const key = notificationDismissalStorageKey(userId);
    if (!key) throw new Error("O perfil atual não está disponível.");
    window.localStorage.setItem(key, JSON.stringify(normalizeNotificationDismissalIds(ids)));
  }

  async authTx(storeName, mode, callback) {
    const db = await this.openAuth();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, mode);
      const storeRef = transaction.objectStore(storeName);
      let result;
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
      result = callback(storeRef);
    });
  }

  async getUsers() {
    const db = await this.openAuth();
    return this.request(db.transaction("users").objectStore("users").getAll());
  }

  async clearAll() {
    await this.tx(
      ["bids", "items", "documents", "failure_history", "bid_status_history", "quotations", "quotation_items", "suppliers", "supplier_products", "bid_item_fulfillments", "bid_item_commitments", "bid_item_deliveries", "bid_item_invoices", "meta"],
      "readwrite",
      ([bids, items, documents, failures, statusHistory, quotations, quotationItems, suppliers, supplierProducts, fulfillments, commitments, deliveries, invoices, meta]) => {
      bids.clear();
      items.clear();
      documents.clear();
      failures.clear();
      statusHistory.clear();
      quotations.clear();
      quotationItems.clear();
      suppliers.clear();
      supplierProducts.clear();
      fulfillments.clear();
      commitments.clear();
      deliveries.clear();
      invoices.clear();
      meta.clear();
    });
  }

  async seedIfEmpty(seedData) {
    const db = await this.open();
    const meta = await this.request(db.transaction("meta").objectStore("meta").get("seeded"));
    if (meta?.value) return;
    await this.applySeed(seedData);
  }

  async applySeed(seedData) {
    await this.clearAll();
    await this.tx(["bids", "items", "documents", "failure_history", "meta"], "readwrite", ([bids, items, documents, failures, meta]) => {
      for (const bid of seedData.bids || []) bids.put(normalizeBidRecord(bid));
      for (const item of seedData.bid_items || []) items.put(normalizeItemRecord(item));
      for (const documentRow of seedData.bid_documents || []) documents.put(normalizeDocumentRecord(documentRow));
      for (const failure of seedData.failure_history || []) failures.put(normalizeFailureRecord(failure));
      meta.put({ key: "seeded", value: true, seededAt: new Date().toISOString() });
    });
  }

  async ensureDefaultUser() {
    const existing = await this.getUser(DEFAULT_ADMIN.email);
    const validPassword = existing ? await verifyPassword(DEFAULT_ADMIN.password, existing.salt, existing.password_hash) : false;
    if (validPassword) return;
    const record = await createLocalUserRecord(DEFAULT_ADMIN);
    await this.authTx("users", "readwrite", (users) => {
      users.put(record);
    });
  }

  async getUser(email) {
    const db = await this.openAuth();
    return this.request(db.transaction("users").objectStore("users").get(normalizeEmail(email)));
  }

  async authenticate(email, password) {
    const user = await this.getUser(email);
    const validPassword = user ? await verifyPassword(password, user.salt, user.password_hash) : false;
    return validPassword ? user : null;
  }

  async saveUser(userData) {
    const email = normalizeEmail(userData.email);
    const existing = await this.getUser(email);
    if (existing) throw new Error("Já existe um usuário cadastrado com este e-mail.");
    const record = await createLocalUserRecord(userData);
    await this.authTx("users", "readwrite", (users) => users.put(record));
  }

  async deleteUser(email) {
    await this.authTx("users", "readwrite", (users) => users.delete(normalizeEmail(email)));
  }

  async assignAccessToAnalyst(analystId, selectedBidIds, selectedQuotationIds) {
    const selected = new Set(selectedBidIds);
    await this.tx("bids", "readwrite", (bids) => {
      const request = bids.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        const bid = cursor.value;
        if (bid.created_by !== analystId) {
          const assignedTo = selected.has(bid.id)
            ? analystId
            : bid.assigned_to === analystId ? null : bid.assigned_to;
          if (assignedTo !== bid.assigned_to) cursor.update({ ...bid, assigned_to: assignedTo, updated_at: timestampNow() });
        }
        cursor.continue();
      };
    });
    const selectedQuotations = new Set(selectedQuotationIds.map(Number));
    await this.tx("quotations", "readwrite", (quotations) => {
      const request = quotations.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        const quotation = cursor.value;
        if (quotation.created_by !== analystId) {
          const assignedTo = selectedQuotations.has(Number(quotation.id))
            ? analystId
            : quotation.assigned_to === analystId ? null : quotation.assigned_to;
          if (assignedTo !== quotation.assigned_to) cursor.update({ ...quotation, assigned_to: assignedTo, updated_at: timestampNow() });
        }
        cursor.continue();
      };
    });
  }

  async saveBid(data, originalId, statusReason = "") {
    const now = timestampNow();
    let wasBilled = false;
    await this.tx(["bids", "items", "documents", "failure_history", "bid_status_history"], "readwrite", ([bids, items, documents, failures, statusHistory]) => {
      const request = bids.get(originalId || data.id);
      request.onsuccess = () => {
        const existing = request.result;
        wasBilled = existing?.status === FINAL_BID_STATUS;
        if (existing && existing.status !== data.status) {
          validateBidStatusTransition(existing.status, data.status, statusReason);
          const historyRecord = normalizeStatusHistoryRecord({
            bid_id: existing.id,
            from_status: existing.status,
            to_status: data.status,
            reason: statusReason,
            changed_by: appState.currentUserAuthId,
            changed_by_name: currentUserProfile()?.name || appState.currentUserEmail,
            changed_by_email: appState.currentUserEmail,
            changed_at: new Date().toISOString(),
          });
          delete historyRecord.id;
          statusHistory.add(historyRecord);
        }
        bids.put(wasBilled
          ? { ...existing, status: data.status, updated_at: now }
          : {
              ...existing,
              ...data,
              organization_id: existing?.organization_id || appState.currentOrganizationId,
              created_by: existing?.created_by || appState.currentUserAuthId,
              assigned_to: existing?.assigned_to || null,
              created_at: existing?.created_at || now,
              updated_at: now,
            });
      };
    });
    if (!wasBilled) await this.syncBidWithQuotation(data.id, data.quotation_id);
  }

  async setBidQuotation(bidId, quotationId) {
    const existing = (await this.getAll("bids")).find((bid) => bid.id === bidId);
    if (!existing) throw new Error("Edital não encontrado.");
    await this.tx("bids", "readwrite", (bids) => bids.put({
      ...existing,
      quotation_id: quotationId ? Number(quotationId) : null,
      updated_at: timestampNow(),
    }));
    await this.syncBidWithQuotation(bidId, quotationId);
  }

  async syncBidWithQuotation(bidId, quotationId) {
    const existingItems = (await this.getAll("items")).map(normalizeItemRecord).filter((item) => item.bid_id === bidId);
    const quotationItems = (await this.getAll("quotation_items")).map(normalizeQuotationItemRecord);
    if (!quotationId) {
      await this.tx("items", "readwrite", (items) => {
        for (const item of existingItems.filter((row) => row.quotation_item_id)) items.put({ ...item, quotation_item_id: null });
      });
      return;
    }
    const targetItems = quotationItems.filter((item) => Number(item.quotation_id) === Number(quotationId));
    const targetIds = new Set(targetItems.map((item) => Number(item.id)));
    await this.tx("items", "readwrite", (items) => {
      for (const item of existingItems) {
        if (item.quotation_item_id && !targetIds.has(Number(item.quotation_item_id))) items.delete(Number(item.id));
      }
      for (const quotationItem of targetItems) {
        const existing = existingItems.find(
          (item) =>
            Number(item.quotation_item_id) === Number(quotationItem.id) ||
            (Number(item.item_number) === Number(quotationItem.item_number) &&
              (!item.quotation_item_id || targetIds.has(Number(item.quotation_item_id))))
        );
        const record = quotationItemToBidItem(quotationItem, { ...existing, bid_id: bidId });
        if (!record.id) delete record.id;
        items.put(record);
      }
    });
  }

  async saveBidAttachments(bidId, files) {
    const db = await this.open();
    const existing = await this.request(db.transaction("bids").objectStore("bids").get(bidId));
    if (!existing) throw new Error("Salve o edital antes de anexar o arquivo.");
    const currentAttachments = normalizeBidAttachments(existing);
    if (currentAttachments.length + files.length > MAX_EDITAL_FILES) {
      throw new Error(`Cada edital pode ter no máximo ${MAX_EDITAL_FILES} arquivos anexados.`);
    }
    const newAttachments = files.map((file) => ({
      path: `indexeddb:${bidId}:${crypto.randomUUID()}`,
      name: file.name,
      type: file.type || "application/octet-stream",
      size: file.size,
      blob: file,
    }));
    const editalFiles = [...currentAttachments, ...newAttachments];
    await this.tx("bids", "readwrite", (bids) => bids.put({
      ...existing,
      edital_files: editalFiles,
      updated_at: timestampNow(),
    }));
    return editalFiles;
  }

  async downloadBidAttachment(attachment) {
    if (!attachment?.blob) throw new Error("O arquivo anexado não está disponível neste navegador.");
    return attachment.blob;
  }

  async deleteBidAttachment(bidId, attachmentPath) {
    const db = await this.open();
    const existing = await this.request(db.transaction("bids").objectStore("bids").get(bidId));
    if (!existing) throw new Error("Edital não encontrado.");
    const editalFiles = normalizeBidAttachments(existing).filter((attachment) => attachment.path !== attachmentPath);
    await this.tx("bids", "readwrite", (bids) => bids.put({
      ...existing,
      edital_files: editalFiles,
      updated_at: timestampNow(),
    }));
  }

  async deleteBid(bidId) {
    const db = await this.open();
    const existing = await this.request(db.transaction("bids").objectStore("bids").get(bidId));
    if (!existing) throw new Error("Edital não encontrado.");
    await this.tx("bids", "readwrite", (bids) => {
      bids.put({ ...existing, deleted_at: timestampNow(), updated_at: timestampNow() });
    });
  }

  async saveItem(bidId, itemData, itemId) {
    const existingItems = (await this.getAll("items")).map(normalizeItemRecord);
    const duplicate = existingItems.find(
      (item) => item.bid_id === bidId && Number(item.item_number) === Number(itemData.item_number) && Number(item.id) !== Number(itemId)
    );
    if (duplicate) throw new Error("Já existe um item com este número neste edital.");
    const bid = (await this.getAll("bids")).map(normalizeBidRecord).find((row) => row.id === bidId);
    const existingItem = existingItems.find((item) => Number(item.id) === Number(itemId));
    let quotationItemId = existingItem?.quotation_item_id || null;
    if (bid?.quotation_id) {
      const quotationItems = (await this.getAll("quotation_items")).map(normalizeQuotationItemRecord);
      const existingQuotationItem = quotationItems.find(
        (item) =>
          Number(item.id) === Number(quotationItemId) ||
          (Number(item.quotation_id) === Number(bid.quotation_id) && Number(item.item_number) === Number(itemData.item_number))
      );
      const quotationRecord = bidItemToQuotationItem(
        normalizeItemRecord({ ...existingItem, ...itemData, bid_id: bidId, quotation_item_id: quotationItemId }),
        { ...existingQuotationItem, quotation_id: Number(bid.quotation_id) }
      );
      quotationItemId = await this.putQuotationItem(quotationRecord);
    }
    const record = normalizeItemRecord({ ...itemData, id: itemId || undefined, bid_id: bidId, quotation_item_id: quotationItemId });
    await this.tx("items", "readwrite", (items) => {
      if (!record.id) delete record.id;
      items.put(record);
    });
    if (quotationItemId) await this.syncQuotationItemToBids(quotationItemId);
  }

  async setItemWon(itemId, isWon) {
    const existingItems = await this.getAll("items");
    const item = existingItems.find((record) => Number(record.id) === Number(itemId));
    if (!item) throw new Error("Item não encontrado.");
    await this.tx("items", "readwrite", (items) => items.put({ ...item, is_won: isWon ? 1 : 0 }));
  }

  async deleteItem(itemId) {
    const item = (await this.getAll("items")).map(normalizeItemRecord).find((row) => Number(row.id) === Number(itemId));
    if (item?.quotation_item_id) {
      await this.deleteQuotationItem(item.quotation_item_id);
      return;
    }
    await this.tx("items", "readwrite", (items) => items.delete(Number(itemId)));
  }

  async getBillingData(bidId) {
    const [fulfillment, commitment, delivery, invoice] = await Promise.all([
      this.getMatching("bid_item_fulfillments", "bid_id", bidId),
      this.getMatching("bid_item_commitments", "bid_id", bidId),
      this.getMatching("bid_item_deliveries", "bid_id", bidId),
      this.getMatching("bid_item_invoices", "bid_id", bidId),
    ]);
    return { fulfillment, commitment, delivery, invoice };
  }

  async saveBillingFulfillment(bidId, quotationItemId, values = {}) {
    const bid = (await this.getAll("bids")).map(normalizeBidRecord).find((row) => row.id === bidId);
    const item = (await this.getAll("quotation_items")).map(normalizeQuotationItemRecord).find((row) => Number(row.id) === Number(quotationItemId));
    if (!bid || !["Em Fornecimento", "Faturado"].includes(bid.status)) throw new Error("A aba Faturamento está disponível somente em licitações Em Fornecimento ou Faturado.");
    if (!item || Number(item.quotation_id) !== Number(bid.quotation_id)) throw new Error("O item não pertence ao orçamento vinculado a esta licitação.");
    const existing = (await this.getAll("bid_item_fulfillments")).find((row) => row.bid_id === bidId && Number(row.quotation_item_id) === Number(quotationItemId));
    const record = {
      ...existing,
      ...values,
      bid_id: bidId,
      quotation_item_id: Number(quotationItemId),
      supplier_name: Object.hasOwn(values, "supplier_name") ? String(values.supplier_name || "").trim() : existing?.supplier_name || "",
      purchase_link: Object.hasOwn(values, "purchase_link") ? String(values.purchase_link || "").trim() : existing?.purchase_link || "",
      purchase_order_number: Object.hasOwn(values, "purchase_order_number") ? String(values.purchase_order_number || "").trim() : existing?.purchase_order_number || "",
      purchase_date: Object.hasOwn(values, "purchase_date") ? values.purchase_date || null : existing?.purchase_date || null,
      created_at: existing?.created_at || timestampNow(),
      updated_at: timestampNow(),
    };
    delete record.supplier_id;
    let savedId = existing?.id;
    await this.tx("bid_item_fulfillments", "readwrite", (fulfillments) => {
      if (savedId) record.id = Number(savedId);
      else delete record.id;
      const request = fulfillments.put(record);
      request.onsuccess = () => { savedId = request.result; };
    });
    return Number(savedId);
  }

  async saveBillingRecord(kind, bidId, quotationItemId, values, entryId = null) {
    const tables = { commitment: "bid_item_commitments", delivery: "bid_item_deliveries", invoice: "bid_item_invoices" };
    const tableName = tables[kind];
    if (!tableName) throw new Error("Tipo de registro de faturamento inválido.");
    const currentFulfillment = (await this.getAll("bid_item_fulfillments"))
      .find((row) => row.bid_id === bidId && Number(row.quotation_item_id) === Number(quotationItemId));
    const item = (await this.getAll("quotation_items")).map(normalizeQuotationItemRecord).find((row) => Number(row.id) === Number(quotationItemId));
    if (!item) throw new Error("O item não pertence ao orçamento vinculado a esta licitação.");
    const existingRows = currentFulfillment
      ? await this.getMatching(tableName, "fulfillment_id", currentFulfillment.id)
      : [];
    if (entryId && !existingRows.some((row) => Number(row.id) === Number(entryId))) throw new Error("O registro não pertence ao item selecionado.");
    const used = existingRows.filter((row) => Number(row.id) !== Number(entryId)).reduce((sum, row) => sum + Number(row.quantity || 0), 0);
    const quantity = Number(values.quantity || 0);
    if (!(quantity > 0) || used + quantity > Number(item?.quantity || 0) + 0.000001) throw new Error("A quantidade acumulada não pode ultrapassar a quantidade prevista no orçamento.");
    const fulfillmentId = await this.saveBillingFulfillment(bidId, quotationItemId);
    const existing = entryId ? existingRows.find((row) => Number(row.id) === Number(entryId)) : null;
    const record = { ...existing, ...values, bid_id: bidId, fulfillment_id: fulfillmentId, quantity, updated_at: timestampNow() };
    if (!record.created_at) record.created_at = timestampNow();
    let savedId = existing?.id;
    await this.tx(tableName, "readwrite", (entries) => {
      if (savedId) record.id = Number(savedId);
      else delete record.id;
      const request = entries.put(record);
      request.onsuccess = () => { savedId = request.result; };
    });
    return Number(savedId);
  }

  async deleteBillingRecord(kind, entryId, bidId, quotationItemId) {
    const tables = { commitment: "bid_item_commitments", delivery: "bid_item_deliveries", invoice: "bid_item_invoices" };
    const tableName = tables[kind];
    if (!tableName) throw new Error("Tipo de registro de faturamento inválido.");
    const entry = (await this.getAll(tableName)).find((row) => Number(row.id) === Number(entryId));
    const fulfillment = entry
      ? (await this.getAll("bid_item_fulfillments")).find((row) => Number(row.id) === Number(entry.fulfillment_id))
      : null;
    const bid = (await this.getAll("bids")).map(normalizeBidRecord).find((row) => row.id === bidId);
    if (!entry || !fulfillment || entry.bid_id !== bidId || Number(fulfillment.quotation_item_id) !== Number(quotationItemId)) {
      throw new Error("O registro não pertence ao item selecionado.");
    }
    if (!bid || !["Em Fornecimento", "Faturado"].includes(bid.status)) throw new Error("A aba Faturamento está disponível somente em licitações Em Fornecimento ou Faturado.");
    await this.tx(tableName, "readwrite", (entries) => entries.delete(Number(entryId)));
  }

  async saveDocument(bidId, documentData, documentId) {
    const record = normalizeDocumentRecord({ ...documentData, id: documentId || undefined, bid_id: bidId });
    await this.tx("documents", "readwrite", (documents) => {
      if (!record.id) delete record.id;
      documents.put(record);
    });
  }

  async deleteDocument(documentId) {
    await this.tx("documents", "readwrite", (documents) => documents.delete(Number(documentId)));
  }

  async saveFailure(bidId, failureData, failureId) {
    const record = normalizeFailureRecord({ ...failureData, id: failureId || undefined, bid_id: bidId });
    await this.tx("failure_history", "readwrite", (failures) => {
      if (!record.id) delete record.id;
      failures.put(record);
    });
  }

  async deleteFailure(failureId) {
    await this.tx("failure_history", "readwrite", (failures) => failures.delete(Number(failureId)));
  }

  async saveSupplier(record, id) {
    const existing = id ? (await this.getAll("suppliers")).find((supplier) => Number(supplier.id) === Number(id)) : null;
    const data = {
      ...existing,
      ...record,
      organization_id: existing?.organization_id || appState.currentOrganizationId,
      created_at: existing?.created_at || timestampNow(),
      updated_at: timestampNow(),
    };
    if (id) data.id = Number(id);
    let savedId;
    await this.tx("suppliers", "readwrite", (suppliers) => {
      const request = suppliers.put(data);
      request.onsuccess = () => { savedId = request.result; };
    });
    return Number(savedId);
  }

  async saveSupplierProduct(supplierId, productData, productId) {
    const existing = productId
      ? (await this.getAll("supplier_products")).find((product) => Number(product.id) === Number(productId))
      : null;
    const record = normalizeSupplierProductRecord({
      ...existing,
      ...productData,
      id: productId || undefined,
      supplier_id: Number(supplierId),
      organization_id: existing?.organization_id || appState.currentOrganizationId,
      created_at: existing?.created_at || timestampNow(),
      updated_at: timestampNow(),
    });
    let savedId;
    await this.tx("supplier_products", "readwrite", (products) => {
      if (!record.id) delete record.id;
      const request = products.put(record);
      request.onsuccess = () => { savedId = request.result; };
    });
    return Number(savedId);
  }

  async deleteSupplierProduct(productId) {
    await this.tx("supplier_products", "readwrite", (products) => products.delete(Number(productId)));
  }

  async saveQuotation(quotationData, quotationId) {
    const existing = quotationId
      ? (await this.getAll("quotations")).find((quotation) => Number(quotation.id) === Number(quotationId))
      : null;
    const now = timestampNow();
    const record = normalizeQuotationRecord({
      ...existing,
      ...quotationData,
      id: quotationId || undefined,
      organization_id: existing?.organization_id || appState.currentOrganizationId,
      created_by: existing?.created_by || appState.currentUserAuthId,
      assigned_to: existing?.assigned_to || null,
      created_at: existing?.created_at || now,
      updated_at: now,
    });
    let savedId;
    await this.tx("quotations", "readwrite", (quotations) => {
      if (!record.id) delete record.id;
      const request = quotations.put(record);
      request.onsuccess = () => {
        savedId = request.result;
      };
    });
    return Number(savedId);
  }

  async deleteQuotation(quotationId) {
    const existing = (await this.getAll("quotations")).find((row) => Number(row.id) === Number(quotationId));
    if (!existing) throw new Error("Orçamento não encontrado.");
    await this.tx("quotations", "readwrite", (quotations) => {
      quotations.put({ ...existing, deleted_at: timestampNow(), updated_at: timestampNow() });
    });
  }

  async saveQuotationItem(quotationId, itemData, itemId) {
    const existingItems = await this.getAll("quotation_items");
    const duplicate = existingItems.find(
      (item) =>
        Number(item.quotation_id) === Number(quotationId) &&
        Number(item.item_number) === Number(itemData.item_number) &&
        Number(item.id) !== Number(itemId)
    );
    if (duplicate) throw new Error("Já existe um item com este número neste orçamento.");
    const record = normalizeQuotationItemRecord({ ...itemData, id: itemId || undefined, quotation_id: quotationId });
    const savedId = await this.putQuotationItem(record);
    await this.syncQuotationItemToBids(savedId);
    return savedId;
  }

  async deleteQuotationItem(itemId) {
    const linkedItems = (await this.getAll("items")).filter((item) => Number(item.quotation_item_id) === Number(itemId));
    await this.tx(["items", "quotation_items"], "readwrite", ([items, quotationItems]) => {
      quotationItems.delete(Number(itemId));
      for (const item of linkedItems) items.delete(Number(item.id));
    });
  }

  async putQuotationItem(itemData) {
    const record = normalizeQuotationItemRecord(itemData);
    let savedId;
    await this.tx("quotation_items", "readwrite", (quotationItems) => {
      if (!record.id) delete record.id;
      const request = quotationItems.put(record);
      request.onsuccess = () => {
        savedId = Number(request.result);
      };
    });
    return savedId;
  }

  async syncQuotationItemToBids(quotationItemId) {
    const quotationItem = (await this.getAll("quotation_items"))
      .map(normalizeQuotationItemRecord)
      .find((item) => Number(item.id) === Number(quotationItemId));
    if (!quotationItem) return;
    const linkedBids = (await this.getAll("bids"))
      .map(normalizeBidRecord)
      .filter((bid) => !bid.deleted_at)
      .filter((bid) => Number(bid.quotation_id) === Number(quotationItem.quotation_id));
    const allItems = (await this.getAll("items")).map(normalizeItemRecord);
    await this.tx("items", "readwrite", (items) => {
      for (const bid of linkedBids) {
        const existing = allItems.find(
          (item) =>
            item.bid_id === bid.id &&
            (Number(item.quotation_item_id) === Number(quotationItem.id) || Number(item.item_number) === Number(quotationItem.item_number))
        );
        const record = quotationItemToBidItem(quotationItem, { ...existing, bid_id: bid.id });
        if (!record.id) delete record.id;
        items.put(record);
      }
    });
  }
}

class SupabaseStore {
  constructor() {
    this.requiresAuthenticationBeforeData = true;
    this.client = null;
    this.clientPromise = null;
    this.clientInitializationSequence = 0;
  }

  async initialize() {
    await this.open();
  }

  async open() {
    if (this.client) return this.client;
    if (!this.clientPromise) {
      const sequence = ++this.clientInitializationSequence;
      let pending;
      pending = loadSupabaseClientFactory().then(({ createClient }) => {
        if (sequence !== this.clientInitializationSequence) {
          throw new Error("A inicialização do cliente Supabase foi substituída.");
        }
        this.client = createClient(GLL_CONFIG.supabaseUrl, GLL_CONFIG.supabaseAnonKey, {
          auth: {
            autoRefreshToken: true,
            detectSessionInUrl: false,
            persistSession: true,
          },
        });
        return this.client;
      }).catch((error) => {
        if (this.clientPromise === pending) this.clientPromise = null;
        throw error;
      });
      this.clientPromise = pending;
    }
    return this.clientPromise;
  }

  cancelPendingInitialization() {
    if (this.client) return;
    this.clientInitializationSequence += 1;
    this.clientPromise = null;
  }

  async openAuth() {
    return this.open();
  }

  async ensureDefaultUser() {
    return undefined;
  }

  async authenticate(email, password) {
    const client = await this.open();
    const { data, error } = await client.auth.signInWithPassword({
      email: normalizeEmail(email),
      password,
    });
    if (error?.code === "email_not_confirmed") {
      throw Object.assign(new Error("Confirme seu endereço de e-mail antes de entrar."), { code: "email_not_confirmed" });
    }
    if (error || !data.user) return null;
    const profile = await this.getUser(data.user.email);
    if (
      profile?.auth_user_id === data.user.id
      && !profile.access_revoked_at
      && (!profile.auth_access_status || profile.auth_access_status === "active")
    ) {
      if (profile.must_change_password) {
        return {
          ...profile,
          mustChangePassword: true,
          authUserCreatedAt: data.user.created_at,
          verifiedAuthUserId: data.user.id,
        };
      }
      return { ...profile, authUserCreatedAt: data.user.created_at, verifiedAuthUserId: data.user.id };
    }
    if (await this.isPasswordResetRequired()) {
      return { email: data.user.email, mustChangePassword: true };
    }
    await client.auth.signOut({ scope: "local" });
    return null;
  }

  async createOrganizationAccount({ email, password, fullName, displayName, organizationName, cnpj }) {
    const client = await this.open();
    const { data, error } = await client.auth.signUp({
      email: normalizeEmail(email),
      password,
      options: {
        emailRedirectTo: GLL_CONFIG.authRedirectUrl,
        data: {
          gll_signup: {
            version: "1",
            organization_name: organizationName.trim(),
            cnpj: formatCnpj(cnpj),
            full_name: fullName.trim(),
            display_name: displayName.trim(),
          },
        },
      },
    });
    assertSupabase(error);
    return data;
  }

  async isPublicSignupEnabled() {
    const client = await this.open();
    const { data, error } = await client
      .from("app_feature_flags")
      .select("enabled")
      .eq("key", "public_signup_enabled")
      .maybeSingle();
    assertSupabase(error);
    return data?.enabled === true;
  }

  async resendSignupConfirmation(email) {
    const client = await this.open();
    const { error } = await client.auth.resend({
      type: "signup",
      email: normalizeEmail(email),
      options: { emailRedirectTo: GLL_CONFIG.authRedirectUrl },
    });
    assertSupabase(error);
  }

  async isPasswordResetRequired() {
    const client = await this.open();
    const data = await invokeSupabaseFunction(client, "password-reset-status");
    return data?.mustChangePassword === true;
  }

  async changePassword(newPassword) {
    const client = await this.open();
    await invokeSupabaseFunction(client, "change-password", { newPassword });
  }

  async updateOwnPassword(newPassword) {
    const client = await this.open();
    const { error } = await client.auth.updateUser({ password: newPassword });
    assertSupabase(error);
  }

  async getAll(tableName) {
    const client = await this.open();
    const query = client.from(tableName).select("*");
    const { data, error } = ["bids", "quotations"].includes(tableName) ? await query.is("deleted_at", null) : await query;
    if (tableName === "failure_history" && isMissingFailureHistoryTableError(error)) return [];
    assertSupabase(error);
    return data || [];
  }

  async getMatching(tableName, columnName, value) {
    const client = await this.open();
    let query = client.from(tableName).select("*").eq(columnName, value);
    if (["bids", "quotations"].includes(tableName)) query = query.is("deleted_at", null);
    const { data, error } = await query;
    if (tableName === "failure_history" && isMissingFailureHistoryTableError(error)) return [];
    assertSupabase(error);
    return data || [];
  }

  async getBidActivity() {
    const client = await this.open();
    const { data, error } = await client.from("bid_activity").select("*")
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(30);
    assertSupabase(error);
    return data || [];
  }

  async getBidActivityForBid(bidId) {
    const client = await this.open();
    const { data, error } = await client.from("bid_activity").select("*")
      .eq("bid_id", bidId).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(30);
    assertSupabase(error);
    return data || [];
  }

  async getBidHistoryPage(bidId, page = 1) {
    const client = await this.open();
    const { data, error } = await client.rpc("get_bid_history_page", {
      target_bid_id: bidId,
      page_number: page,
    });
    assertSupabase(error);
    return data || { page, page_size: BID_HISTORY_PAGE_SIZE, total_count: 0, events: [] };
  }

  async getBillingData(bidId) {
    const client = await this.open();
    const tables = ["bid_item_fulfillments", "bid_item_commitments", "bid_item_deliveries", "bid_item_invoices"];
    const results = await Promise.all(tables.map((tableName) => client.from(tableName).select("*").eq("bid_id", bidId)));
    results.forEach((result) => assertSupabase(result.error));
    const invoiceSummaryResult = await client.rpc("get_cashflow_invoice_receipt_summary", { target_bid_id: bidId });
    const invoiceSummaryError = invoiceSummaryResult.error;
    const optionalCashflowRpcMissing = invoiceSummaryError
      && (invoiceSummaryError.code === "42883" || invoiceSummaryError.code === "PGRST202");
    if (invoiceSummaryError && !optionalCashflowRpcMissing) assertSupabase(invoiceSummaryError);
    return {
      fulfillment: results[0].data || [],
      commitment: results[1].data || [],
      delivery: results[2].data || [],
      invoice: results[3].data || [],
      cashflowInvoiceSummary: optionalCashflowRpcMissing ? [] : (invoiceSummaryResult.data || []),
    };
  }

  async saveBillingFulfillment(bidId, quotationItemId, values = {}) {
    const client = await this.open();
    const { data: existing, error: existingError } = await client.from("bid_item_fulfillments").select("*")
      .eq("bid_id", bidId).eq("quotation_item_id", Number(quotationItemId)).maybeSingle();
    assertSupabase(existingError);
    const record = {
      ...existing,
      ...values,
      bid_id: bidId,
      quotation_item_id: Number(quotationItemId),
      supplier_name: Object.hasOwn(values, "supplier_name") ? String(values.supplier_name || "").trim() : existing?.supplier_name || "",
      purchase_link: Object.hasOwn(values, "purchase_link") ? String(values.purchase_link || "").trim() : existing?.purchase_link || "",
      purchase_order_number: Object.hasOwn(values, "purchase_order_number") ? String(values.purchase_order_number || "").trim() : existing?.purchase_order_number || "",
      purchase_date: Object.hasOwn(values, "purchase_date") ? values.purchase_date || null : existing?.purchase_date || null,
      updated_at: new Date().toISOString(),
    };
    delete record.supplier_id;
    const { data, error } = await client.from("bid_item_fulfillments")
      .upsert(record, { onConflict: "bid_id,quotation_item_id" }).select("id").single();
    assertSupabase(error);
    if (!data?.id) throw new Error("Não foi possível confirmar os dados do item.");
    return Number(data.id);
  }

  async saveBillingRecord(kind, bidId, quotationItemId, values, entryId = null) {
    const tables = { commitment: "bid_item_commitments", delivery: "bid_item_deliveries", invoice: "bid_item_invoices" };
    const tableName = tables[kind];
    if (!tableName) throw new Error("Tipo de registro de faturamento inválido.");
    const fulfillmentId = await this.saveBillingFulfillment(bidId, quotationItemId);
    const client = await this.open();
    const record = { ...values, bid_id: bidId, fulfillment_id: fulfillmentId, updated_at: new Date().toISOString() };
    const result = entryId
      ? await client.from(tableName).update(record).eq("id", Number(entryId)).eq("bid_id", bidId).eq("fulfillment_id", fulfillmentId).select("id").maybeSingle()
      : await client.from(tableName).insert(record).select("id").single();
    assertSupabase(result.error);
    if (!result.data?.id) throw new Error("O registro não foi salvo. Atualize a tela e tente novamente.");
    return Number(result.data.id);
  }

  async deleteBillingRecord(kind, entryId, bidId, quotationItemId) {
    const tables = { commitment: "bid_item_commitments", delivery: "bid_item_deliveries", invoice: "bid_item_invoices" };
    const tableName = tables[kind];
    if (!tableName) throw new Error("Tipo de registro de faturamento inválido.");
    const client = await this.open();
    const { data: fulfillment, error: fulfillmentError } = await client.from("bid_item_fulfillments").select("id")
      .eq("bid_id", bidId).eq("quotation_item_id", Number(quotationItemId)).maybeSingle();
    assertSupabase(fulfillmentError);
    if (!fulfillment?.id) throw new Error("O registro não pertence ao item selecionado.");
    const { data, error } = await client.from(tableName).delete().eq("id", Number(entryId)).eq("bid_id", bidId)
      .eq("fulfillment_id", Number(fulfillment.id)).select("id");
    assertSupabase(error);
    if (!data?.length) throw new Error("O registro não foi encontrado. Atualize a tela e tente novamente.");
  }

  async getDismissedNotificationIds(userId) {
    if (!userId) return [];
    const client = await this.open();
    const { data, error } = await client.from("user_notification_states")
      .select("dismissed_notification_ids")
      .eq("user_id", userId)
      .maybeSingle();
    assertSupabase(error);
    return normalizeNotificationDismissalIds(data?.dismissed_notification_ids);
  }

  async saveDismissedNotificationIds(ids, userId) {
    if (!userId) throw new Error("O perfil atual não está disponível.");
    const client = await this.open();
    const { error } = await client.from("user_notification_states").upsert({
      user_id: userId,
      dismissed_notification_ids: normalizeNotificationDismissalIds(ids),
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    assertSupabase(error);
  }

  async getUsers() {
    const client = await this.open();
    const { data, error } = await client.from("app_users").select("*, organization:organizations(name, cnpj)");
    assertSupabase(error);
    return data || [];
  }

  async getUser(email) {
    const client = await this.open();
    const { data, error } = await client.from("app_users").select("*, organization:organizations(name, cnpj)").eq("email", normalizeEmail(email)).maybeSingle();
    assertSupabase(error);
    return data;
  }

  async addSignedAvatarUrls(users, { refreshPaths = [] } = {}) {
    const now = Date.now();
    const paths = [...new Set(users.map((user) => user.avatar_path).filter(Boolean))];
    const pathsToRefresh = new Set(refreshPaths);
    pathsToRefresh.forEach((path) => userAvatarUrlCache.delete(path));
    const pathsToSign = paths.filter((path) => {
      const cached = userAvatarUrlCache.get(path);
      return pathsToRefresh.has(path) || !cached || cached.expiresAt <= now + 60_000;
    });

    if (pathsToSign.length) {
      const client = await this.open();
      const r2Enabled = window.GLL_CONFIG?.storageProvider === "r2";
      const signPaths = async (pendingPaths) => {
        const failedPaths = new Set(pendingPaths);
        try {
          const { data } = await storageBucket(client, "profile-avatars").createSignedUrls(pendingPaths, r2Enabled ? 120 : 3600);
          (data || []).forEach((entry, index) => {
            if (!entry.signedUrl || entry.error) return;
            const path = entry.path || pendingPaths[index];
            userAvatarUrlCache.set(path, { url: entry.signedUrl, expiresAt: Date.now() + (r2Enabled ? 90_000 : 3_000_000) });
            failedPaths.delete(path);
          });
        } catch {
          // Keep the app usable when Storage is temporarily unavailable; retry below.
        }
        return [...failedPaths];
      };
      let failedPaths = await signPaths(pathsToSign);
      if (failedPaths.length) {
        await new Promise((resolve) => setTimeout(resolve, 300));
        failedPaths = await signPaths(failedPaths);
      }
      if (failedPaths.length) console.warn("Não foi possível carregar algumas fotos de perfil.");
    }

    return users.map((user) => {
      const cached = user.avatar_path ? userAvatarUrlCache.get(user.avatar_path) : null;
      return {
        ...user,
        avatar_signed_url: cached && cached.expiresAt > Date.now() ? cached.url : "",
      };
    });
  }

  async updateUserProfile({ targetAuthUserId, fullName, displayName, avatarBlob, removeAvatar = false }) {
    const client = await this.open();
    const { data: currentProfile, error: currentError } = await client
      .from("app_users")
      .select("avatar_path")
      .eq("auth_user_id", targetAuthUserId)
      .maybeSingle();
    assertSupabase(currentError);
    if (!currentProfile) throw new Error("Perfil não encontrado nesta organização.");

    const bucket = storageBucket(client, "profile-avatars");
    let newAvatarPath = "";
    const update = {
      name: displayName.trim(),
      full_name: fullName.trim(),
      display_name: displayName.trim(),
    };

    if (avatarBlob) {
      newAvatarPath = `${targetAuthUserId}/${crypto.randomUUID()}.webp`;
      const { data: uploadResult, error: uploadError } = await bucket.upload(newAvatarPath, avatarBlob, {
        cacheControl: "3600",
        contentType: "image/webp",
        upsert: false,
      });
      assertSupabase(uploadError);
      newAvatarPath = uploadResult?.path || newAvatarPath;
      update.avatar_path = newAvatarPath;
    } else if (removeAvatar) {
      update.avatar_path = null;
    }

    try {
      const { data, error } = await client
        .from("app_users")
        .update(update)
        .eq("auth_user_id", targetAuthUserId)
        .select("auth_user_id, name, full_name, display_name, avatar_path")
        .maybeSingle();
      assertSupabase(error);
      if (!data) throw new Error("Não foi possível salvar este perfil. Confira seu nível de acesso.");

      const oldAvatarPath = currentProfile.avatar_path;
      if (oldAvatarPath && oldAvatarPath !== data.avatar_path) {
        const { error: removeError } = await bucket.remove([oldAvatarPath]);
        if (removeError) console.warn("A foto anterior permaneceu armazenada após a atualização do perfil.");
        userAvatarUrlCache.delete(oldAvatarPath);
      }
      return data;
    } catch (error) {
      if (newAvatarPath) {
        const { error: cleanupError } = await bucket.remove([newAvatarPath]);
        if (cleanupError) console.warn("Não foi possível remover uma foto enviada durante uma atualização incompleta.");
      }
      throw error;
    }
  }

  async seedIfEmpty(seedData) {
    const client = await this.open();
    const { data, error } = await client.from("bids").select("id").limit(1);
    assertSupabase(error);
    if (data?.length) return;
    await this.applySeed(seedData);
  }

  async applySeed(seedData) {
    const client = await this.open();
    await deleteAllSupabaseRows(client, "quotation_items", "id");
    await deleteAllSupabaseRows(client, "quotations", "id");
    await deleteOptionalSupabaseRows(client, "failure_history", "id");
    await deleteAllSupabaseRows(client, "documents", "id");
    await deleteAllSupabaseRows(client, "items", "id");
    await deleteAllSupabaseRows(client, "bids", "id");

    const bids = (seedData.bids || []).map(normalizeBidRecord);
    const items = (seedData.bid_items || []).map((item) => {
      const record = normalizeItemRecord(item);
      delete record.id;
      return record;
    });
    const documents = (seedData.bid_documents || []).map((documentRow) => {
      const record = normalizeDocumentRecord(documentRow);
      delete record.id;
      return record;
    });
    const failures = (seedData.failure_history || []).map((failure) => {
      const record = normalizeFailureRecord(failure);
      delete record.id;
      return record;
    });

    await insertSupabaseRows(client, "bids", bids);
    await insertSupabaseRows(client, "items", items);
    await insertSupabaseRows(client, "documents", documents);
    await insertSupabaseRows(client, "failure_history", failures);
  }

  async sendUserInvitation({ email, role }) {
    const client = await this.open();
    return invokeSupabaseFunction(client, "user-invitations", {
      action: "send",
      email: normalizeEmail(email),
      role,
    });
  }

  async getUserInvitations() {
    const client = await this.open();
    const data = await invokeSupabaseFunction(client, "user-invitations", { action: "list" });
    return Array.isArray(data?.invitations) ? data.invitations : [];
  }

  async resendUserInvitation(invitationId) {
    const client = await this.open();
    return invokeSupabaseFunction(client, "user-invitations", { action: "resend", invitationId });
  }

  async revokeUserInvitation(invitationId) {
    const client = await this.open();
    return invokeSupabaseFunction(client, "user-invitations", { action: "revoke", invitationId });
  }

  async getFirstAccessStatus() {
    const client = await this.open();
    return invokeSupabaseFunction(client, "complete-first-access", { action: "status" });
  }

  async completeFirstAccess({ fullName, displayName, password, avatarBlob }) {
    const client = await this.open();
    const body = new FormData();
    body.set("action", "complete");
    body.set("fullName", fullName);
    body.set("displayName", displayName);
    body.set("password", password);
    if (avatarBlob) body.set("avatar", avatarBlob, "profile.webp");
    return invokeSupabaseFunction(client, "complete-first-access", body);
  }

  async setUserAccess({ targetUserId, action, reason, temporaryPassword }) {
    const client = await this.open();
    return invokeSupabaseFunction(client, "user-access", {
      targetUserId,
      action,
      reason,
      temporaryPassword,
    });
  }

  async assignAccessToAnalyst(analystId, selectedBidIds, selectedQuotationIds) {
    const client = await this.open();
    const selected = new Set(selectedBidIds);
    const changes = appState.bids
      .filter((bid) => bid.created_by !== analystId)
      .map((bid) => ({
        bid,
        assignedTo: selected.has(bid.id)
          ? analystId
          : bid.assigned_to === analystId ? null : bid.assigned_to,
      }))
      .filter(({ bid, assignedTo }) => assignedTo !== bid.assigned_to);

    for (const { bid, assignedTo } of changes) {
      const { error } = await client
        .from("bids")
        .update({ assigned_to: assignedTo, updated_at: timestampNow() })
        .eq("id", bid.id);
      assertSupabase(error);
    }
    const selectedQuotations = new Set(selectedQuotationIds.map(Number));
    const quotationChanges = appState.quotations
      .filter((quotation) => quotation.created_by !== analystId)
      .map((quotation) => ({
        quotation,
        assignedTo: selectedQuotations.has(Number(quotation.id))
          ? analystId
          : quotation.assigned_to === analystId ? null : quotation.assigned_to,
      }))
      .filter(({ quotation, assignedTo }) => assignedTo !== quotation.assigned_to);

    for (const { quotation, assignedTo } of quotationChanges) {
      const { error } = await client
        .from("quotations")
        .update({ assigned_to: assignedTo, updated_at: timestampNow() })
        .eq("id", Number(quotation.id));
      assertSupabase(error);
    }
  }

  async saveBid(data, originalId, statusReason = "") {
    const client = await this.open();
    const now = timestampNow();
    if (originalId) {
      const { data: existing, error: readError } = await client.from("bids").select("created_at, status").eq("id", originalId).maybeSingle();
      assertSupabase(readError);
      const statusChanged = existing?.status !== data.status;
      if (statusChanged) validateBidStatusTransition(existing.status, data.status, statusReason);
      const changes = existing?.status === FINAL_BID_STATUS
        ? { updated_at: now }
        : { ...data, status: existing?.status || data.status, created_at: existing?.created_at || now, updated_at: now };
      if (existing?.status !== FINAL_BID_STATUS) {
        const { error } = await client
          .from("bids")
          .update(changes)
          .eq("id", originalId);
        assertSupabase(error);
      }
      if (statusChanged) {
        const { error: statusError } = await client.rpc("change_bid_status", {
          target_bid_id: originalId,
          target_status: data.status,
          change_reason: statusReason.trim(),
        });
        assertSupabase(statusError);
      }
      return;
    }
    const { error } = await client.from("bids").insert({
      ...data,
      created_at: now,
      updated_at: now,
    });
    assertSupabase(error);
  }

  async setBidQuotation(bidId, quotationId) {
    const client = await this.open();
    const { error } = await client
      .from("bids")
      .update({ quotation_id: quotationId ? Number(quotationId) : null, updated_at: timestampNow() })
      .eq("id", bidId);
    assertSupabase(error);
  }

  async syncBidWithQuotation(bidId, quotationId) {
    const client = await this.open();
    const { data: currentRows, error: currentError } = await client.from("items").select("*").eq("bid_id", bidId);
    assertSupabase(currentError);
    const currentItems = (currentRows || []).map(normalizeItemRecord);
    if (!quotationId) {
      const linkedIds = currentItems.filter((item) => item.quotation_item_id).map((item) => item.id);
      if (linkedIds.length) {
        const { error } = await client.from("items").update({ quotation_item_id: null }).in("id", linkedIds);
        assertSupabase(error);
      }
      return;
    }
    const { data: quotationRows, error: quotationError } = await client
      .from("quotation_items")
      .select("*")
      .eq("quotation_id", Number(quotationId));
    assertSupabase(quotationError);
    const quotationItems = (quotationRows || []).map(normalizeQuotationItemRecord);
    const targetIds = new Set(quotationItems.map((item) => Number(item.id)));
    const staleIds = currentItems
      .filter((item) => item.quotation_item_id && !targetIds.has(Number(item.quotation_item_id)))
      .map((item) => item.id);
    if (staleIds.length) {
      const { error } = await client.from("items").delete().in("id", staleIds);
      assertSupabase(error);
    }
    for (const quotationItem of quotationItems) {
      const existing = currentItems.find(
        (item) =>
          Number(item.quotation_item_id) === Number(quotationItem.id) ||
          (Number(item.item_number) === Number(quotationItem.item_number) &&
            (!item.quotation_item_id || targetIds.has(Number(item.quotation_item_id))))
      );
      const record = quotationItemToBidItem(quotationItem, { ...existing, bid_id: bidId });
      const operation = record.id ? client.from("items").upsert(record) : client.from("items").insert(removeEmptyId(record));
      const { error } = await operation;
      assertSupabase(error);
    }
  }

  async saveBidAttachments(bidId, files) {
    const client = await this.open();
    const { data: bid, error: readError } = await client
      .from("bids")
      .select("edital_files, edital_file_path, edital_file_name, edital_file_type, edital_file_size")
      .eq("id", bidId)
      .maybeSingle();
    assertSupabase(readError);
    if (!bid) throw new Error("Salve o edital antes de anexar o arquivo.");
    const currentAttachments = normalizeBidAttachments(bid);
    if (currentAttachments.length + files.length > MAX_EDITAL_FILES) {
      throw new Error(`Cada edital pode ter no máximo ${MAX_EDITAL_FILES} arquivos anexados.`);
    }

    const uploadedAttachments = [];
    try {
      for (const file of files) {
        const fileName = sanitizeStorageFileName(file.name);
        if (!appState.currentOrganizationId) throw new Error("Não foi possível identificar a organização do usuário.");
        const filePath = `${appState.currentOrganizationId}/${bidId}/${crypto.randomUUID()}/${fileName}`;
        const { data: uploadResult, error: uploadError } = await storageBucket(client, BID_EDITAL_BUCKET).upload(filePath, file, {
          contentType: file.type || "application/octet-stream",
          upsert: false,
        });
        assertSupabase(uploadError);
        uploadedAttachments.push({
          path: uploadResult?.path || filePath,
          name: file.name,
          type: file.type || "application/octet-stream",
          size: file.size,
        });
      }
    } catch (error) {
      if (uploadedAttachments.length) {
        await storageBucket(client, BID_EDITAL_BUCKET).remove(uploadedAttachments.map((attachment) => attachment.path));
      }
      throw error;
    }

    const editalFiles = [...currentAttachments, ...uploadedAttachments].map(attachmentMetadata);
    const { error: updateError } = await client.from("bids").update({ edital_files: editalFiles }).eq("id", bidId);
    if (updateError) {
      await storageBucket(client, BID_EDITAL_BUCKET).remove(uploadedAttachments.map((attachment) => attachment.path));
      assertSupabase(updateError);
    }
    return editalFiles;
  }

  async downloadBidAttachment(attachment) {
    if (!attachment?.path) throw new Error("Este arquivo não está disponível.");
    const client = await this.open();
    const { data, error } = await storageBucket(client, BID_EDITAL_BUCKET).download(attachment.path);
    assertSupabase(error);
    return data;
  }

  async deleteBidAttachment(bidId, attachmentPath) {
    const client = await this.open();
    const { data: bid, error: readError } = await client
      .from("bids")
      .select("edital_files, edital_file_path, edital_file_name, edital_file_type, edital_file_size")
      .eq("id", bidId)
      .maybeSingle();
    assertSupabase(readError);
    if (!bid) throw new Error("Edital não encontrado.");
    const currentAttachments = normalizeBidAttachments(bid);
    if (!currentAttachments.some((attachment) => attachment.path === attachmentPath)) {
      throw new Error("Arquivo do edital não encontrado.");
    }
    const editalFiles = currentAttachments
      .filter((attachment) => attachment.path !== attachmentPath)
      .map(attachmentMetadata);
    const { error: updateError } = await client.from("bids").update({ edital_files: editalFiles }).eq("id", bidId);
    assertSupabase(updateError);
    const { error: removeError } = await storageBucket(client, BID_EDITAL_BUCKET).remove([attachmentPath]);
    if (removeError) console.warn("Não foi possível remover o arquivo do armazenamento.", removeError);
  }

  async deleteBid(bidId) {
    const client = await this.open();
    const now = timestampNow();
    const { error } = await client
      .from("bids")
      .update({ deleted_at: now, updated_at: now })
      .eq("id", bidId);
    assertSupabase(error);
  }

  async saveItem(bidId, itemData, itemId) {
    const client = await this.open();
    const record = normalizeItemRecord({ ...itemData, id: itemId || undefined, bid_id: bidId });
    const { error } = await client.rpc("save_bid_item_consistently", {
      p_bid_id: bidId,
      p_item: removeEmptyId(record),
      p_item_id: itemId ? Number(itemId) : null,
    });
    assertSupabase(error);
  }

  async setItemWon(itemId, isWon) {
    const client = await this.open();
    const { error } = await client.from("items").update({ is_won: isWon ? 1 : 0 }).eq("id", Number(itemId));
    assertSupabase(error);
  }

  async deleteItem(itemId) {
    const client = await this.open();
    const { data: item, error: readError } = await client.from("items").select("quotation_item_id").eq("id", Number(itemId)).maybeSingle();
    assertSupabase(readError);
    if (item?.quotation_item_id) {
      const { error } = await client.from("quotation_items").delete().eq("id", Number(item.quotation_item_id));
      assertSupabase(error);
      return;
    }
    const { error } = await client.from("items").delete().eq("id", Number(itemId));
    assertSupabase(error);
  }

  async saveDocument(bidId, documentData, documentId) {
    const client = await this.open();
    const record = normalizeDocumentRecord({ ...documentData, id: documentId || undefined, bid_id: bidId });
    const operation = record.id ? client.from("documents").upsert(record) : client.from("documents").insert(removeEmptyId(record));
    const { error } = await operation;
    assertSupabase(error);
  }

  async deleteDocument(documentId) {
    const client = await this.open();
    const { error } = await client.from("documents").delete().eq("id", Number(documentId));
    assertSupabase(error);
  }

  async saveFailure(bidId, failureData, failureId) {
    const client = await this.open();
    const record = normalizeFailureRecord({ ...failureData, id: failureId || undefined, bid_id: bidId });
    const operation = record.id ? client.from("failure_history").upsert(record) : client.from("failure_history").insert(removeEmptyId(record));
    const { error } = await operation;
    if (isMissingFailureHistoryTableError(error)) {
      throw new Error("A tabela Histórico de Falhas ainda não foi criada no Supabase deste ambiente. Execute supabase/schema.sql antes de salvar falhas.");
    }
    assertSupabase(error);
  }

  async deleteFailure(failureId) {
    const client = await this.open();
    const { error } = await client.from("failure_history").delete().eq("id", Number(failureId));
    if (isMissingFailureHistoryTableError(error)) {
      throw new Error("A tabela Histórico de Falhas ainda não foi criada no Supabase deste ambiente. Execute supabase/schema.sql antes de salvar falhas.");
    }
    assertSupabase(error);
  }

  async saveSupplier(record, id) {
    const client = await this.open();
    const data = { ...record, updated_at: new Date().toISOString() };
    const query = id ? client.from("suppliers").update(data).eq("id", Number(id)) : client.from("suppliers").insert(data);
    const { data: saved, error } = await query.select("id").single();
    assertSupabase(error);
    return Number(saved.id);
  }

  async saveSupplierProduct(supplierId, productData, productId) {
    const client = await this.open();
    const record = normalizeSupplierProductRecord({
      ...productData,
      id: productId || undefined,
      supplier_id: Number(supplierId),
      organization_id: appState.currentOrganizationId,
      updated_at: timestampNow(),
    });
    const { id, ...payload } = record;
    const operation = id
      ? client.from("supplier_products").update(payload).eq("id", Number(id)).select("id").single()
      : client.from("supplier_products").insert(payload).select("id").single();
    const { data, error } = await operation;
    assertSupabase(error);
    return Number(data.id);
  }

  async deleteSupplierProduct(productId) {
    const client = await this.open();
    const { error } = await client.from("supplier_products").delete().eq("id", Number(productId));
    assertSupabase(error);
  }

  async saveQuotation(quotationData, quotationId) {
    const client = await this.open();
    const now = timestampNow();
    if (quotationId) {
      const { data, error } = await client
        .from("quotations")
        .update({ ...quotationData, updated_at: now })
        .eq("id", Number(quotationId))
        .select("id")
        .single();
      assertSupabase(error);
      return Number(data.id);
    }
    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError || !authData.user?.id || !appState.currentOrganizationId) {
      throw quotationSaveError(authError || { code: "42501" });
    }
    const { data, error } = await client
      .from("quotations")
      .insert({
        ...quotationData,
        organization_id: appState.currentOrganizationId,
        created_by: authData.user.id,
        created_at: now,
        updated_at: now,
      })
      .select("id")
      .single();
    if (error) throw quotationSaveError(error);
    return Number(data.id);
  }

  async deleteQuotation(quotationId) {
    const client = await this.open();
    const now = timestampNow();
    const { data, error } = await client.from("quotations")
      .update({ deleted_at: now, updated_at: now })
      .eq("id", Number(quotationId))
      .is("deleted_at", null)
      .select("id");
    assertSupabase(error);
    if (!data?.length) throw new Error("Orçamento não encontrado.");
  }

  async saveQuotationItem(quotationId, itemData, itemId) {
    const record = normalizeQuotationItemRecord({ ...itemData, id: itemId || undefined, quotation_id: quotationId });
    return this.putQuotationItem(record);
  }

  async deleteQuotationItem(itemId) {
    const client = await this.open();
    const { error } = await client.from("quotation_items").delete().eq("id", Number(itemId));
    assertSupabase(error);
  }

  async putQuotationItem(itemData) {
    const client = await this.open();
    const record = normalizeQuotationItemRecord(itemData);
    const { id, total, ...payload } = record;
    const operation = id
      ? client.from("quotation_items").update(payload).eq("id", Number(id)).select("id").single()
      : client.from("quotation_items").insert(payload).select("id").single();
    const { data, error } = await operation;
    assertSupabase(error);
    return Number(data.id);
  }

  async syncQuotationItemToBids(quotationItemId) {
    const client = await this.open();
    const { data: quotationRow, error: quotationError } = await client
      .from("quotation_items")
      .select("*")
      .eq("id", Number(quotationItemId))
      .maybeSingle();
    assertSupabase(quotationError);
    if (!quotationRow) return;
    const quotationItem = normalizeQuotationItemRecord(quotationRow);
    const { data: bids, error: bidsError } = await client
      .from("bids")
      .select("id")
      .eq("quotation_id", Number(quotationItem.quotation_id))
      .is("deleted_at", null);
    assertSupabase(bidsError);
    for (const bid of bids || []) {
      const { data: itemRows, error: itemsError } = await client
        .from("items")
        .select("*")
        .eq("bid_id", bid.id);
      assertSupabase(itemsError);
      const existing = (itemRows || [])
        .map(normalizeItemRecord)
        .find(
          (item) =>
            Number(item.quotation_item_id) === Number(quotationItem.id) || Number(item.item_number) === Number(quotationItem.item_number)
        );
      const record = quotationItemToBidItem(quotationItem, { ...existing, bid_id: bid.id });
      const operation = record.id ? client.from("items").upsert(record) : client.from("items").insert(removeEmptyId(record));
      const { error } = await operation;
      assertSupabase(error);
    }
  }
}

const store = createStore();
const dashboardFeature = createDashboardFeature({
  root: $("dashboardRoot"),
  getData: () => ({
    bids: appState.bids.map((bid) => ({ ...bid, session_datetime: toDateInputValue(bid.session_datetime) })),
    items: appState.items, quotationItems: appState.quotationItems,
  }),
  getTrackingData: async () => {
    const visibleBidIds = new Set(appState.bids.map((bid) => String(bid.id)));
    const [fulfillments, commitments, deliveries, invoices] = await Promise.all([
      store.getAll("bid_item_fulfillments"),
      store.getAll("bid_item_commitments"),
      store.getAll("bid_item_deliveries"),
      store.getAll("bid_item_invoices"),
    ]);
    const itemIdByFulfillment = new Map(fulfillments
      .filter((row) => visibleBidIds.has(String(row.bid_id)))
      .map((row) => [String(row.id), row.quotation_item_id]));
    const linkItems = (rows) => rows
      .filter((row) => visibleBidIds.has(String(row.bid_id)))
      .map((row) => ({ ...row, quotation_item_id: itemIdByFulfillment.get(String(row.fulfillment_id)) }))
      .filter((row) => row.quotation_item_id !== undefined && row.quotation_item_id !== null);
    return {
      fulfillments: fulfillments.filter((row) => visibleBidIds.has(String(row.bid_id))),
      commitments: linkItems(commitments),
      deliveries: linkItems(deliveries),
      invoices: linkItems(invoices),
    };
  },
  openBid: (bidId) => {
    if (!bidId) { setPage("bids"); return; }
    loadBid(bidId);
    setPage("items");
  },
});
const billingFeature = createBillingFeature({
  getBid: currentBid,
  getQuotation: () => appState.quotations.find((row) => Number(row.id) === Number(currentBid()?.quotation_id)) || null,
  getBudgetItems: () => {
    const bid = currentBid();
    if (!bid?.quotation_id) return [];
    return appState.quotationItems.filter((item) => Number(item.quotation_id) === Number(bid.quotation_id)
      && Boolean(Number(bidItemForQuotationItem(item, bid.id)?.is_won)));
  },
  store,
  toast: (message, tone) => showToast(message, tone),
  runBusy: (operation, message) => withBlockingLoading(operation, message)(),
  onSaved: broadcastBillingDataChanged,
});
const cashflowFeature = createCashflowFeature({
  getClient: () => (store.requiresAuthenticationBeforeData ? store.client : null),
  getBids: () => appState.bids,
  getQuotationItems: () => appState.quotationItems,
  getBidItems: () => appState.items,
  getUsers: () => appState.users,
  getUserId: () => appState.currentUserAuthId,
  getOrganizationId: () => appState.currentOrganizationId,
  isAdmin: () => isCurrentUserAdmin(),
  toast: (message, tone) => showToast(message, tone),
  runBusy: (operation, message) => withBlockingLoading(operation, message)(),
  onSaved: broadcastBillingDataChanged,
});
const organizationChat = (window.GLLOrganizationChat?.createOrganizationChat || (() => ({
  bind() {}, close() {}, handleIncomingMessage() {}, refreshUnreadCount() {}, startUnreadTracking() {}, stopUnreadTracking() {},
})))({
  getClient: () => (store.requiresAuthenticationBeforeData ? store.client : null),
  getOrganizationId: () => appState.currentOrganizationId,
  getOrganizationName: () => appState.currentOrganizationName,
  getUserId: () => appState.currentUserAuthId,
  getUserCreatedAt: () => appState.currentUserCreatedAt,
});
const pendingMentionToasts = new Map();
const presentedMentionIds = new Set();
function flushMentionToasts() {
  if (document.hidden || !appState.authenticated) return;
  const ready = [...pendingMentionToasts.values()].filter((row) => appState.bids.some((bid) => bid.id === row.bid_id));
  if (!ready.length) return;
  for (const row of ready) {
    pendingMentionToasts.delete(String(row.message_id));
    presentedMentionIds.add(String(row.message_id));
  }
  const bid = appState.bids.find((row) => row.id === ready[0].bid_id);
  showToast(ready.length > 1
    ? `Você recebeu ${ready.length} novas menções nos chats dos editais`
    : `Você foi mencionado no chat do edital ${bidDisplayNumber(bid)}`, "info", "top-right");
}
const bidFollowupFeature = createBidFollowupFeature({
  getClient: () => (store.requiresAuthenticationBeforeData ? store.client : null),
  getBid: currentBid,
  getUsers: () => appState.users,
  getBids: () => appState.bids,
  getUserId: () => appState.currentUserAuthId,
  formatBidLabel: bidDisplayNumber,
  onNotificationsChanged: (notifications, { notifyMessageIds = [] } = {}) => {
    appState.bidMessageNotifications = Array.isArray(notifications) ? notifications : [];
    updateNotificationsIndicator();
    if (!refs.notificationsMenu.classList.contains("hidden")) setNotificationsMenuOpen(true);
    const requestedMessageIds = new Set(notifyMessageIds.map(String));
    for (const notification of appState.bidMessageNotifications) {
      if (!requestedMessageIds.has(String(notification.message_id))
        || presentedMentionIds.has(String(notification.message_id))
        || appState.dismissedNotificationIds.includes(`bid-message:${notification.message_id}`)
        || notification.message?.author_id === appState.currentUserAuthId) continue;
      pendingMentionToasts.set(String(notification.message_id), notification);
    }
    const available = new Set(appState.bidMessageNotifications.map((row) => String(row.message_id)));
    for (const id of pendingMentionToasts.keys()) {
      if (!available.has(id) || appState.dismissedNotificationIds.includes(`bid-message:${id}`)) pendingMentionToasts.delete(id);
    }
    flushMentionToasts();
  },
});
const declarationsFeature = createDeclarationsFeature({
  getClient: () => (store.requiresAuthenticationBeforeData ? store.client : null),
  getContext: () => ({
    organizationId: appState.currentOrganizationId || DEFAULT_ADMIN.organization_id,
    organizationName: appState.currentOrganizationName || DEFAULT_ADMIN.organization.name,
    organizationCnpj: appState.currentOrganizationCnpj || DEFAULT_ADMIN.organization.cnpj,
    userAuthId: appState.currentUserAuthId || DEFAULT_ADMIN.auth_user_id,
    userEmail: appState.currentUserEmail || DEFAULT_ADMIN.email,
    userName: appState.currentUserName || DEFAULT_ADMIN.name,
  }),
  getBids: () => appState.bids,
  navigate: (page) => setPage(page),
  toast: (message, tone) => showToast(message, tone),
  runBusy: (operation, message) => withBlockingLoading(operation, message)(),
});
const companyDataFeature = createCompanyDataFeature({
  getClient: () => (store.requiresAuthenticationBeforeData ? store.client : null),
  getContext: () => ({
    organizationId: appState.currentOrganizationId || DEFAULT_ADMIN.organization_id,
    organizationName: appState.currentOrganizationName || DEFAULT_ADMIN.organization.name,
    organizationCnpj: appState.currentOrganizationCnpj || DEFAULT_ADMIN.organization.cnpj,
  }),
  isAdmin: () => isCurrentUserAdmin(),
  onOrganizationUpdate: (organization) => {
    appState.currentOrganizationName = organization.name;
    appState.currentOrganizationCnpj = organization.cnpj;
    updateWorkspaceSummary();
    void declarationsFeature.refresh().catch((error) => showToast(error.message, "error"));
  },
  toast: (message, tone) => showToast(message, tone),
  runBusy: (operation, message) => withBlockingLoading(operation, message)(),
});
const organizationDocumentsFeature = createOrganizationDocumentsFeature({
  getApi: () => window.GLLOrganizationDocumentsApi?.createOrganizationDocumentsApi?.({
    getClient: () => (store.requiresAuthenticationBeforeData ? store.client : null),
    getUserRole: () => appState.currentUserRole,
    getSupabaseUrl: () => GLL_CONFIG.supabaseUrl,
    getSupabaseAnonKey: () => GLL_CONFIG.supabaseAnonKey,
  }) || null,
  isAdmin: () => isCurrentUserAdmin(),
  canManageDocuments: () => appState.authenticated
    && [USER_ROLES.ADMIN, USER_ROLES.ANALYST].includes(appState.currentUserRole),
  onAlertsChanged: () => refreshOrganizationDocumentAlerts(),
  toast: (message, tone) => showToast(message, tone),
});

let organizationDocumentAlertsRequest = 0;
let organizationDocumentAlertsTimer = null;

async function refreshOrganizationDocumentAlerts() {
  const request = ++organizationDocumentAlertsRequest;
  if (!appState.authenticated || !store.requiresAuthenticationBeforeData) {
    appState.organizationDocumentNotifications = [];
    appState.organizationDocumentPendencies = [];
    appState.bidMessageNotifications = [];
    updateNotificationsIndicator();
    return;
  }

  const epoch = sessionEpoch;
  const organizationId = appState.currentOrganizationId;
  if (GLL_CONFIG.organizationDocumentsEnabled !== true) {
    appState.organizationDocumentNotifications = [];
    appState.organizationDocumentPendencies = [];
    if (request === organizationDocumentAlertsRequest && epoch === sessionEpoch) updateNotificationsIndicator();
    return;
  }

  const api = window.GLLOrganizationDocumentsApi?.createOrganizationDocumentsApi?.({
    getClient: () => store.client,
  });
  if (!api) {
    if (request === organizationDocumentAlertsRequest && epoch === sessionEpoch) updateNotificationsIndicator();
    return;
  }
  try {
    const [notifications, pendencies] = await Promise.all([
      api.listNotifications(),
      api.listExpiringDocuments(),
    ]);
    if (
      request !== organizationDocumentAlertsRequest
      || epoch !== sessionEpoch
      || !appState.authenticated
      || organizationId !== appState.currentOrganizationId
    ) return;
    appState.organizationDocumentNotifications = Array.isArray(notifications) ? notifications : [];
    appState.organizationDocumentPendencies = Array.isArray(pendencies) ? pendencies : [];
    updateNotificationsIndicator();
    if (appState.activePage === "home") renderHomeSummary();
    if (!refs.notificationsMenu.classList.contains("hidden")) setNotificationsMenuOpen(true);
  } catch {
    if (request === organizationDocumentAlertsRequest && epoch === sessionEpoch) {
      console.warn("Não foi possível atualizar as notificações e pendências de vencimento do Kit de Documentos.");
    }
  }
  if (request === organizationDocumentAlertsRequest && epoch === sessionEpoch) updateNotificationsIndicator();
}
const commercialProposalsFeature = createCommercialProposalsFeature({
  getClient: () => (store.requiresAuthenticationBeforeData ? store.client : null),
  getContext: () => ({
    organizationId: appState.currentOrganizationId || DEFAULT_ADMIN.organization_id,
    organizationName: appState.currentOrganizationName || DEFAULT_ADMIN.organization.name,
    organizationCnpj: appState.currentOrganizationCnpj || DEFAULT_ADMIN.organization.cnpj,
    userAuthId: appState.currentUserAuthId || DEFAULT_ADMIN.auth_user_id,
    userName: appState.currentUserName || DEFAULT_ADMIN.name,
  }),
  toast: (message, tone) => showToast(message, tone),
  runBusy: (operation, message) => withBlockingLoading(operation, message)(),
});
let radarSearchFeature = null;
const radarDetailsFeature = createRadarDetailsFeature({
  getClient: () => (store.requiresAuthenticationBeforeData ? store.client : null),
  getUserRole: () => appState.currentUserRole,
  toast: (message, tone) => showToast(message, tone),
  onFavoriteChanged: (identifier, isFavorite) => radarSearchFeature?.syncFavorite(identifier, isFavorite),
  onClassificationChanged: () => radarSearchFeature?.refreshCurrentView(),
  onOpenBid: async (bidId) => {
    await reloadData();
    loadBid(bidId, { history: "none" });
    setPage("items");
  },
});
radarSearchFeature = createRadarSearchFeature({
  getClient: () => (store.requiresAuthenticationBeforeData ? store.client : null),
  getUserRole: () => appState.currentUserRole,
  toast: (message, tone) => showToast(message, tone),
  actions: {
    detailsEnabled: true,
    loadFavoriteIds: (identifiers) => radarDetailsFeature.loadFavoriteIds(identifiers),
    loadFavoritesPage: (options) => radarDetailsFeature.loadFavoritesPage(options),
    setFavorite: (result, shouldFavorite) => radarDetailsFeature.setFavorite(result.numberControlPncp, shouldFavorite),
    isFavorite: (identifier) => radarDetailsFeature.isFavorite(identifier),
    syncDetailRoute: () => radarDetailsFeature.syncRoute(),
    resetDetails: () => radarDetailsFeature.reset(),
    openCard: (result, view, card) => radarDetailsFeature.openCard(result, view, card),
    beforeResultsRender: () => radarDetailsFeature.detachCard(),
  },
});

const SESSION_ACTIVITY_EVENTS = ["pointerdown", "keydown", "input"];
const SESSION_POLICY_CHECK_INTERVAL_MS = 60 * 1000;
const SESSION_ACTIVITY_WRITE_INTERVAL_MS = 30 * 1000;
const sessionPolicyStorageKey = `gll-session-policy-v1-${sanitizeStorageSuffix(GLL_CONFIG.storageSuffix || GLL_CONFIG.environment)}`;
let sessionPolicyTimer = null;
let lastSessionActivityWrite = 0;

function sessionPolicyLimits() {
  return {
    idleMs: Math.max(1, Number(GLL_CONFIG.sessionIdleTimeoutMinutes) || 30) * 60 * 1000,
    lifetimeMs: Math.max(1, Number(GLL_CONFIG.sessionMaxLifetimeHours) || 8) * 60 * 60 * 1000,
  };
}

function readSessionPolicy() {
  try {
    const value = JSON.parse(window.localStorage.getItem(sessionPolicyStorageKey));
    if (!value || !Number.isFinite(value.startedAt) || !Number.isFinite(value.lastActivityAt)) return null;
    return value;
  } catch {
    return null;
  }
}

function writeSessionPolicy(value) {
  window.localStorage.setItem(sessionPolicyStorageKey, JSON.stringify(value));
}

function beginSessionPolicy(email, { forceNew = false } = {}) {
  if (!store.requiresAuthenticationBeforeData) return;
  const now = Date.now();
  const current = readSessionPolicy();
  if (forceNew || !current || normalizeEmail(current.email) !== normalizeEmail(email)) {
    writeSessionPolicy({ email: normalizeEmail(email), startedAt: now, lastActivityAt: now });
    lastSessionActivityWrite = now;
  }
}

function sessionPolicyExpiration(now = Date.now()) {
  const policy = readSessionPolicy();
  if (!policy) return null;
  const { idleMs, lifetimeMs } = sessionPolicyLimits();
  if (now - policy.startedAt >= lifetimeMs) return "Sua sessão atingiu o limite de duração. Entre novamente.";
  if (now - policy.lastActivityAt >= idleMs) return "Sua sessão expirou por inatividade. Entre novamente.";
  return null;
}

function recordSessionActivity() {
  if (!appState.authenticated) return;
  const now = Date.now();
  if (now - lastSessionActivityWrite < SESSION_ACTIVITY_WRITE_INTERVAL_MS) return;
  const policy = readSessionPolicy();
  if (!policy) return;
  policy.lastActivityAt = now;
  writeSessionPolicy(policy);
  lastSessionActivityWrite = now;
}

async function enforceSessionPolicy() {
  if (!appState.authenticated) return false;
  const message = sessionPolicyExpiration();
  if (!message) return true;
  await expireSession(message);
  return false;
}

async function verifyCurrentUserAccess() {
  if (!appState.authenticated || !store.requiresAuthenticationBeforeData) return true;
  const profile = await store.getUser(appState.currentUserEmail);
  if (
    !profile
    || profile.access_revoked_at
    || (profile.auth_access_status && profile.auth_access_status !== "active")
  ) {
    resetAuthenticatedView();
    setLoginMessage("Seu acesso não está mais disponível. Entre novamente ou contate o administrador.");
    return false;
  }
  if (appState.currentOrganizationId && profile.organization_id !== appState.currentOrganizationId) {
    resetAuthenticatedView();
    setLoginMessage("A organização vinculada à sua conta foi alterada. Entre novamente para continuar.");
    return false;
  }
  return true;
}

async function verifyVisibleSession() {
  if (!await enforceSessionPolicy()) return false;
  try {
    return await verifyCurrentUserAccess();
  } catch (error) {
    // A temporary network failure should not discard the active session.
    console.warn("Não foi possível confirmar o acesso à conta. A sessão será mantida enquanto a conexão se recupera.");
    return true;
  }
}

function handleSessionVisibility() {
  if (!document.hidden) void verifyVisibleSession();
}

function handleLiveFocus() {
  void reconcileMessages();
  void verifyVisibleSession();
  if (appState.activePage !== "billing" && appState.activePage !== "dashboard") scheduleLiveRefresh();
}

function handleLiveVisibility() {
  if (document.hidden || appState.activePage === "billing" || appState.activePage === "dashboard") return;
  scheduleLiveRefresh();
}

function startSessionPolicyMonitoring() {
  stopSessionPolicyMonitoring();
  for (const eventName of SESSION_ACTIVITY_EVENTS) window.addEventListener(eventName, recordSessionActivity);
  document.addEventListener("visibilitychange", handleSessionVisibility);
  sessionPolicyTimer = setInterval(() => verifyVisibleSession(), SESSION_POLICY_CHECK_INTERVAL_MS);
}

function stopSessionPolicyMonitoring() {
  if (sessionPolicyTimer) clearInterval(sessionPolicyTimer);
  sessionPolicyTimer = null;
  for (const eventName of SESSION_ACTIVITY_EVENTS) window.removeEventListener(eventName, recordSessionActivity);
  document.removeEventListener("visibilitychange", handleSessionVisibility);
}

async function expireSession(message) {
  const previousAuthFlow = authFlowInProgress;
  authFlowInProgress = true;
  try {
    if (store.requiresAuthenticationBeforeData) await store.client.auth.signOut({ scope: "local" });
  } finally {
    authFlowInProgress = previousAuthFlow;
    resetAuthenticatedView();
    setLoginMessage(message);
  }
}

function setLoginMessage(message, tone = "error") {
  refs.loginError.textContent = message;
  refs.loginError.classList.toggle("is-success", tone === "success");
}

let pendingSignupConfirmation = null;

function showSignupConfirmationView(email, message = "") {
  pendingSignupConfirmation = email ? { email: normalizeEmail(email) } : pendingSignupConfirmation;
  setAuthStatus(AUTH_STATUS.UNAUTHENTICATED);
  hideAuthBootstrap();
  refs.authBootstrapView.classList.add("hidden");
  refs.loginView.classList.add("hidden");
  refs.organizationSignupView.classList.add("hidden");
  refs.invitationAcceptView.classList.add("hidden");
  refs.passwordResetView.classList.add("hidden");
  refs.firstAccessView.classList.add("hidden");
  refs.appView.classList.add("hidden");
  refs.signupConfirmationView.classList.remove("hidden");
  refs.signupConfirmationEmail.textContent = pendingSignupConfirmation?.email || "seu e-mail";
  refs.signupConfirmationMessage.textContent = message;
  refs.confirmSignupEmailButton.disabled = !pendingSignupConfirmation?.tokenHash;
  refs.confirmSignupEmailButton.classList.toggle("hidden", !pendingSignupConfirmation?.tokenHash);
  refs.signupConfirmationView.querySelector("h2").textContent = pendingSignupConfirmation?.tokenHash
    ? "Confirme para ativar sua conta"
    : "Verifique sua caixa de entrada";
  (pendingSignupConfirmation?.tokenHash
    ? refs.confirmSignupEmailButton
    : refs.resendSignupConfirmationButton).focus();
}

function showSignupCheckEmail(email) {
  pendingSignupConfirmation = { email: normalizeEmail(email) };
  showSignupConfirmationView(email, "Confira também a pasta de spam ou lixo eletrônico.");
}

function organizationSignupErrorMessage(error) {
  const details = [error?.message, error?.details, error?.hint].filter(Boolean).join(" ");
  if (/organization_signup_cnpj_exists|organizations_cnpj_key/i.test(details)) {
    return "Este CNPJ já está vinculado a uma organização no GLL.";
  }
  if (/organization_signup_invalid_cnpj/i.test(details)) {
    return "Informe um CNPJ válido.";
  }
  if (/signups_not_allowed|signup.*disabled|signups.*disabled/i.test(details)) {
    return "A funcionalidade de criar uma nova conta está temporariamente inativa. Os convites para novos usuários continuam ativos.";
  }
  if (/already registered|user exists|email exists/i.test(details)) {
    return "Não foi possível criar a conta com este e-mail. Se você já tem acesso, entre pelo login.";
  }
  return "Não foi possível criar sua conta. Verifique os dados informados e tente novamente.";
}

async function handleOrganizationSignupSubmit(event) {
  event.preventDefault();
  refs.organizationSignupError.textContent = "";

  const cnpj = formatCnpj(refs.organizationSignupCnpj.value);
  refs.organizationSignupCnpj.setCustomValidity(isValidCnpj(cnpj) ? "" : "Informe um CNPJ válido.");
  refs.organizationSignupPasswordConfirm.setCustomValidity(
    refs.organizationSignupPassword.value === refs.organizationSignupPasswordConfirm.value
      ? ""
      : "As senhas não coincidem."
  );
  if (!refs.organizationSignupForm.reportValidity()) return;

  if (!(store instanceof SupabaseStore)) {
    refs.organizationSignupError.textContent = "O cadastro de contas está disponível somente nos ambientes conectados ao GLL.";
    return;
  }

  const previousAuthFlow = authFlowInProgress;
  let sessionStarted = false;
  authFlowInProgress = true;
  try {
    const email = normalizeEmail(refs.organizationSignupEmail.value);
    const data = await store.createOrganizationAccount({
      email,
      password: refs.organizationSignupPassword.value,
      fullName: refs.organizationSignupFullName.value,
      displayName: refs.organizationSignupDisplayName.value,
      organizationName: refs.organizationSignupName.value,
      cnpj,
    });

    if (data?.session && data.user?.id) {
      sessionStarted = true;
      const profile = await store.getUser(email);
      if (!profile || profile.auth_user_id !== data.user.id || profile.role !== USER_ROLES.ADMIN || !profile.organization_id) {
        throw new Error("A conta foi criada, mas não foi possível confirmar o vínculo com a organização. Tente entrar novamente.");
      }
      refs.organizationSignupForm.reset();
      refs.loginEmail.value = email;
      beginSessionPolicy(email, { forceNew: true });
      await enterAuthenticatedView({
        ...profile,
        authUserCreatedAt: data.user.created_at,
        verifiedAuthUserId: data.user.id,
      }, data.user.created_at, data.user.id);
      showToast("Conta criada. Você é Administrador da organização.");
      return;
    }

    refs.organizationSignupForm.reset();
    refs.loginEmail.value = email;
    showSignupCheckEmail(email);
  } catch (error) {
    if (sessionStarted) {
      try {
        await store.client.auth.signOut({ scope: "local" });
      } catch {
        // A mensagem do cadastro continua disponível caso o encerramento local falhe.
      }
      resetAuthenticatedView();
      refs.loginView.classList.add("hidden");
      refs.organizationSignupView.classList.remove("hidden");
    }
    refs.organizationSignupError.textContent = organizationSignupErrorMessage(error);
  } finally {
    authFlowInProgress = previousAuthFlow;
  }
}

function setAuthStatus(status) {
  authState.status = status;
  if (status === AUTH_STATUS.AUTHENTICATED) authState.accessVerified = true;
  else if (status !== AUTH_STATUS.REFRESHING) authState.accessVerified = false;
  refs.authBootstrapView.dataset.authStatus = status;
}

function authPerformanceNow() {
  return window.performance?.now?.() ?? null;
}

function recordAuthPerformance(name, startedAt) {
  if (!Number.isFinite(startedAt) || !window.performance?.measure || !window.performance?.now) return;
  try {
    const measurement = `gll.auth.${name}.${++authPerformanceMeasurementSequence}`;
    window.performance.measure(measurement, { start: startedAt, end: window.performance.now() });
  } catch {
    // Métricas locais não podem alterar o fluxo de autenticação.
  }
}

function withAuthBootstrapTimeout(operation) {
  let timeoutId;
  return Promise.race([
    Promise.resolve(operation),
    new Promise((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error("A verificação de acesso excedeu o tempo esperado.")), AUTH_BOOTSTRAP_TIMEOUT_MS);
    }),
  ]).finally(() => clearTimeout(timeoutId));
}

function showAuthBootstrap() {
  setAuthStatus(AUTH_STATUS.INITIALIZING);
  refs.authBootstrapView.classList.remove("hidden");
  refs.authBootstrapView.setAttribute("aria-busy", "true");
  refs.authBootstrapProgress.classList.remove("hidden");
  refs.authBootstrapFailure.classList.add("hidden");
  refs.authBootstrapError.classList.add("hidden");
  refs.retryAuthBootstrapButton.classList.add("hidden");
  refs.loginView.classList.add("hidden");
  refs.signupConfirmationView.classList.add("hidden");
  refs.appView.classList.add("hidden");
  refs.invitationAcceptView.classList.add("hidden");
  refs.passwordResetView.classList.add("hidden");
  refs.firstAccessView.classList.add("hidden");
}

function hideAuthBootstrap() {
  refs.authBootstrapView.classList.add("hidden");
  refs.authBootstrapView.setAttribute("aria-busy", "false");
}

function showAuthBootstrapError() {
  authBootstrapAttempt += 1;
  pendingSessionRestore = null;
  if (store instanceof SupabaseStore && !store.client) store.cancelPendingInitialization();
  setAuthStatus(AUTH_STATUS.ERROR);
  refs.authBootstrapView.classList.remove("hidden");
  refs.authBootstrapView.setAttribute("aria-busy", "false");
  refs.authBootstrapProgress.classList.add("hidden");
  refs.authBootstrapFailure.classList.remove("hidden");
  refs.authBootstrapError.textContent = "Não foi possível confirmar seu acesso. Verifique a conexão e tente novamente. Os dados do sistema permanecem protegidos.";
  refs.authBootstrapError.classList.remove("hidden");
  refs.retryAuthBootstrapButton.classList.remove("hidden");
  refs.loginView.classList.add("hidden");
  refs.signupConfirmationView.classList.add("hidden");
  refs.appView.classList.add("hidden");
}

function showAppDataBootstrap() {
  refs.appView.classList.add("is-bootstrapping");
  refs.appView.setAttribute("aria-busy", "true");
  refs.appBootstrapPlaceholder.classList.remove("hidden");
  refs.appBootstrapPlaceholder.setAttribute("aria-busy", "true");
  refs.appBootstrapError.textContent = "";
  refs.appBootstrapSkeleton.classList.remove("hidden");
  refs.appBootstrapError.classList.add("hidden");
  refs.retryAppBootstrapButton.classList.add("hidden");
  refs.appSidebar.inert = true;
  refs.appTopbar.inert = true;
}

function hideAppDataBootstrap() {
  refs.appView.classList.remove("is-bootstrapping");
  refs.appView.setAttribute("aria-busy", "false");
  refs.appBootstrapPlaceholder.classList.add("hidden");
  refs.appBootstrapPlaceholder.setAttribute("aria-busy", "false");
  refs.appSidebar.inert = false;
  refs.appTopbar.inert = false;
}

function showAppDataBootstrapError() {
  refs.appView.setAttribute("aria-busy", "false");
  refs.appBootstrapSkeleton.classList.add("hidden");
  refs.appBootstrapPlaceholder.setAttribute("aria-busy", "false");
  refs.appBootstrapError.classList.remove("hidden");
  refs.retryAppBootstrapButton.classList.remove("hidden");
}

function showLoginView() {
  setAuthStatus(AUTH_STATUS.UNAUTHENTICATED);
  hideAppDataBootstrap();
  hideAuthBootstrap();
  refs.appView.classList.add("hidden");
  refs.loginView.classList.remove("hidden");
  refs.signupConfirmationView.classList.add("hidden");
  pendingSignupConfirmation = null;
  refs.resendSignupFromLoginButton.classList.add("hidden");
  refs.organizationSignupView.classList.add("hidden");
  refs.invitationAcceptView.classList.add("hidden");
  refs.passwordResetView.classList.add("hidden");
  refs.firstAccessView.classList.add("hidden");
}

function showOrganizationSignupView() {
  showLoginView();
  refs.loginView.classList.add("hidden");
  refs.organizationSignupError.textContent = "";
  refs.organizationSignupView.classList.remove("hidden");
  refs.organizationSignupFullName.focus();
}

function showPublicSignupDisabledDialog(message) {
  refs.publicSignupDisabledMessage.textContent = message;
  if (!refs.publicSignupDisabledDialog.open) refs.publicSignupDisabledDialog.showModal();
}

async function handleShowOrganizationSignupClick() {
  if (refs.showOrganizationSignupButton.disabled) return;
  refs.showOrganizationSignupButton.disabled = true;
  try {
    if (!(store instanceof SupabaseStore) || !(await store.isPublicSignupEnabled())) {
      showPublicSignupDisabledDialog(
        "A funcionalidade de criar uma nova conta está temporariamente inativa. Os convites para novos usuários continuam ativos."
      );
      return;
    }
    showOrganizationSignupView();
  } catch {
    showPublicSignupDisabledDialog(
      "Não foi possível verificar se a criação de contas está liberada. Tente novamente em instantes."
    );
  } finally {
    refs.showOrganizationSignupButton.disabled = false;
  }
}

function returnToLoginFromOrganizationSignup() {
  refs.organizationSignupForm.reset();
  refs.organizationSignupError.textContent = "";
  showLoginView();
}

function initializeAuthStateListener() {
  if (authSubscription || !store.requiresAuthenticationBeforeData) return;
  const result = store.client.auth.onAuthStateChange((event, session) => {
    if (event !== "SIGNED_OUT" && event !== "SIGNED_IN") return;
    const eventSequence = ++authEventSequence;
    const startedLocally = authFlowInProgress;
    // Auth callbacks run under the client's lock; defer cleanup and all network work.
    setTimeout(() => {
      if (eventSequence !== authEventSequence || startedLocally) return;
      if (event === "SIGNED_OUT") {
        resetAuthenticatedView();
        setLoginMessage("");
        return;
      }
      const eventUserId = session?.user?.id;
      if (!eventUserId) return;
      if (authState.accessVerified && eventUserId === appState.currentUserAuthId) return;
      if (authState.accessVerified || appState.authenticated) resetAuthenticatedView({ showLogin: false });
      showAuthBootstrap();
      restoreSession(session).catch(() => showAuthBootstrapError());
    }, 0);
  });
  authSubscription = result?.data?.subscription || result?.subscription || null;
}

async function main() {
  const bootstrapStartedAt = authPerformanceNow();
  if (!applicationShellConfigured) {
    applyEnvironmentConfig();
    populateOptions();
    bindEvents();
    applicationShellConfigured = true;
  }
  if (!hasSupabaseConfig()) refs.loginEmail.value = DEFAULT_ADMIN.email;
  if (store.requiresAuthenticationBeforeData) {
    showAuthBootstrap();
    try {
      const clientInitializationStartedAt = authPerformanceNow();
      try {
        await withAuthBootstrapTimeout(store.initialize());
      } finally {
        recordAuthPerformance("client-init", clientInitializationStartedAt);
      }
      initializeAuthStateListener();
      const sessionRestoreStartedAt = authPerformanceNow();
      try {
        const hasPendingSignupConfirmation = await consumeSignupConfirmationCallback();
        const hasPendingInvitation = hasPendingSignupConfirmation ? false : await consumeInvitationCallback();
        if (!hasPendingSignupConfirmation && !hasPendingInvitation) await restoreSession();
      } finally {
        recordAuthPerformance("session-restore", sessionRestoreStartedAt);
      }
    } catch {
      showAuthBootstrapError();
    } finally {
      recordAuthPerformance("bootstrap", bootstrapStartedAt);
    }
    return;
  }

  try {
    await store.initialize();
    const seedData = await loadSeedData();
    await store.seedIfEmpty(seedData);
    showLoginView();
  } catch {
    showLoginView();
    setLoginMessage("Não foi possível iniciar o sistema. Tente novamente.");
  }
}

function retryAuthBootstrap() {
  showAuthBootstrap();
  void main();
}

async function consumeSignupConfirmationCallback() {
  const hash = window.location.hash.replace(/^#/, "");
  if (!hash) return false;
  const params = new URLSearchParams(hash);
  if (params.get("type") !== "signup" || !params.has("gll_signup_confirm")) return false;

  const tokenHash = params.get("gll_signup_confirm") || "";
  window.history.replaceState({}, document.title, `${window.location.pathname}${window.location.search}`);
  pendingSignupConfirmation = tokenHash ? { tokenHash } : null;
  showSignupConfirmationView("", tokenHash
    ? "Este link só será validado quando você confirmar abaixo."
    : "Este link está incompleto ou expirou. Volte ao login para solicitar outra confirmação.");
  return true;
}

async function handleSignupConfirmation(event) {
  refs.signupConfirmationMessage.textContent = "";
  if (!event?.isTrusted) {
    refs.signupConfirmationMessage.textContent = "Clique em Confirmar e-mail para validar o link.";
    return;
  }
  if (!(store instanceof SupabaseStore) || !pendingSignupConfirmation?.tokenHash) {
    refs.signupConfirmationMessage.textContent = "Este link está incompleto ou expirou. Volte ao login e solicite outra confirmação.";
    refs.confirmSignupEmailButton.disabled = true;
    return;
  }

  const previousAuthFlow = authFlowInProgress;
  authFlowInProgress = true;
  try {
    const { data, error } = await store.client.auth.verifyOtp({
      token_hash: pendingSignupConfirmation.tokenHash,
      type: "signup",
    });
    if (error) {
      pendingSignupConfirmation = null;
      refs.signupConfirmationMessage.textContent = "Este link expirou ou já foi usado. Volte ao login para solicitar outra confirmação.";
      refs.confirmSignupEmailButton.classList.add("hidden");
      return;
    }

    const email = normalizeEmail(data?.user?.email || "");
    pendingSignupConfirmation = null;
    refs.signupConfirmationView.classList.add("hidden");
    if (email) refs.loginEmail.value = email;
    await restoreSession();
    if (!appState.authenticated) {
      showLoginView();
      setLoginMessage("E-mail confirmado. Entre com a senha criada no cadastro.", "success");
    } else {
      showToast("E-mail confirmado. Sua organização está pronta.");
    }
  } finally {
    authFlowInProgress = previousAuthFlow;
  }
}

async function consumeInvitationCallback() {
  const hash = window.location.hash.replace(/^#/, "");
  if (!hash) return false;
  const params = new URLSearchParams(hash);
  if (params.get("type") !== "invite") return false;

  const tokenHash = params.get("gll_invite") || "";
  const accessToken = params.get("access_token") || "";
  const refreshToken = params.get("refresh_token") || "";
  window.history.replaceState({}, document.title, `${window.location.pathname}${window.location.search}`);
  pendingInvitationAcceptance = tokenHash
    ? { kind: "token_hash", tokenHash }
    : accessToken && refreshToken
      ? { kind: "session", accessToken, refreshToken }
      : null;
  showInvitationAcceptView(pendingInvitationAcceptance
    ? ""
    : "Este link está incompleto ou expirou. Solicite um novo convite ao administrador.");
  return true;
}

function showInvitationAcceptView(message = "") {
  setAuthStatus(AUTH_STATUS.UNAUTHENTICATED);
  hideAuthBootstrap();
  refs.loginView.classList.add("hidden");
  refs.signupConfirmationView.classList.add("hidden");
  refs.passwordResetView.classList.add("hidden");
  refs.firstAccessView.classList.add("hidden");
  refs.appView.classList.add("hidden");
  refs.invitationAcceptView.classList.remove("hidden");
  refs.invitationAcceptError.textContent = message;
  refs.acceptInvitationButton.disabled = !pendingInvitationAcceptance;
  refs.acceptInvitationButton.focus();
}

async function handleInvitationAcceptance(event) {
  refs.invitationAcceptError.textContent = "";
  if (!event?.isTrusted) {
    refs.invitationAcceptError.textContent = "Clique em Confirmar convite e continuar para validar o link.";
    return;
  }
  if (!(store instanceof SupabaseStore) || !pendingInvitationAcceptance) {
    refs.invitationAcceptError.textContent = "Este link está incompleto ou expirou. Solicite um novo convite ao administrador.";
    refs.acceptInvitationButton.disabled = true;
    return;
  }

  const previousAuthFlow = authFlowInProgress;
  authFlowInProgress = true;
  try {
    let error = null;
    if (pendingInvitationAcceptance.kind === "token_hash") {
      ({ error } = await store.client.auth.verifyOtp({
        token_hash: pendingInvitationAcceptance.tokenHash,
        type: "invite",
      }));
    } else {
      ({ error } = await store.client.auth.setSession({
        access_token: pendingInvitationAcceptance.accessToken,
        refresh_token: pendingInvitationAcceptance.refreshToken,
      }));
    }
    if (error) {
      refs.invitationAcceptError.textContent = "Este convite expirou ou já foi usado. Solicite um novo convite ao administrador.";
      return;
    }

    pendingInvitationAcceptance = null;
    refs.invitationAcceptView.classList.add("hidden");
    await restoreSession();
    if (refs.firstAccessView.classList.contains("hidden") && !appState.authenticated) {
      refs.invitationAcceptError.textContent = "Não foi possível confirmar os dados deste convite. Contate o administrador.";
      refs.invitationAcceptView.classList.remove("hidden");
    }
  } finally {
    authFlowInProgress = previousAuthFlow;
  }
}

async function handleCancelInvitationAcceptance() {
  pendingInvitationAcceptance = null;
  refs.invitationAcceptView.classList.add("hidden");
  resetAuthenticatedView();
  if (store instanceof SupabaseStore) {
    try {
      await restoreSession();
    } catch {
      setLoginMessage("Não foi possível recuperar sua sessão. Verifique a conexão e tente novamente.");
    }
  }
}

function applyEnvironmentConfig() {
  document.title = GLL_CONFIG.environment === "production"
    ? GLL_CONFIG.appName
    : `${GLL_CONFIG.appName} - ${GLL_CONFIG.label}`;
  refs.environmentLabel.textContent = GLL_CONFIG.description;
  refs.environmentBadge.textContent = GLL_CONFIG.label;
  refs.environmentBadge.dataset.environment = GLL_CONFIG.environment;
  refs.environmentBadge.closest(".sidebar-environment").classList.toggle("hidden", GLL_CONFIG.environment === "production");
  refs.storageStatus.textContent = GLL_CONFIG.storageLabel;
  refs.loginHint.classList.toggle("hidden", hasSupabaseConfig());
  refs.userCreateOpenButton.classList.toggle("hidden", !hasSupabaseConfig());
  refs.showOrganizationSignupButton.classList.toggle("hidden", !hasSupabaseConfig());
  const suppliersEnabled = GLL_CONFIG.suppliersEnabled !== false;
  refs.navSuppliersButton.disabled = !suppliersEnabled;
  refs.navSuppliersButton.classList.toggle("nav-link-disabled", !suppliersEnabled);
  refs.navSuppliersButton.setAttribute("aria-disabled", String(!suppliersEnabled));
  refs.navSuppliersButton.title = suppliersEnabled ? "" : "Fornecedores temporariamente indisponível";
  const commercialProposalsEnabled = GLL_CONFIG.commercialProposalsEnabled !== false;
  refs.navCommercialProposalsButton.disabled = !commercialProposalsEnabled;
  refs.navCommercialProposalsButton.classList.toggle("nav-link-disabled", !commercialProposalsEnabled);
  refs.navCommercialProposalsButton.setAttribute("aria-disabled", String(!commercialProposalsEnabled));
  refs.navCommercialProposalsButton.title = commercialProposalsEnabled ? "" : "Proposta Comercial temporariamente indisponível";
  const organizationDocumentsEnabled = GLL_CONFIG.organizationDocumentsEnabled === true;
  refs.navOrganizationDocumentsButton.classList.toggle("hidden", !organizationDocumentsEnabled);
  refs.navOrganizationDocumentsButton.disabled = !organizationDocumentsEnabled;
  refs.navOrganizationDocumentsButton.setAttribute("aria-disabled", String(!organizationDocumentsEnabled));
}

function populateOptions() {
  refs.filterStatusOptions.innerHTML = STATUS_OPTIONS.map((status) => `
    <label class="filter-status-option">
      <input type="checkbox" name="filterStatus" value="${escapeHtml(status)}" />
      <span>${escapeHtml(statusLabel(status))}</span>
    </label>
  `).join("");
  refs.bidStatus.innerHTML = statusOptionList(STATUS_OPTIONS);
  refs.salesUnit.innerHTML = optionList(SALES_UNIT_OPTIONS);
  updateFilterStatusSummary();
}

function selectedFilterStatuses() {
  return [...refs.filterStatusOptions.querySelectorAll("input[type='checkbox']:checked")].map((input) => input.value);
}

function setFilterStatuses(statuses = []) {
  const selected = new Set(statuses);
  refs.filterStatusOptions.querySelectorAll("input[type='checkbox']").forEach((input) => {
    input.checked = selected.has(input.value);
  });
  updateFilterStatusSummary();
}

function updateFilterStatusSummary() {
  const selected = selectedFilterStatuses();
  const summary = selected.length === 0 || selected.length === STATUS_OPTIONS.length
    ? "Todos"
    : selected.length === 1
      ? statusLabel(selected[0])
      : `${selected.length} selecionados`;
  refs.filterStatusSummaryValue.textContent = summary;
}

function setBidType(value) {
  const normalizedValue = normalizeBidType(value);
  const options = refs.bidTypeGroup.querySelector(".bid-type-options");
  options?.querySelector("[data-dynamic-bid-type]")?.remove();
  const isSupportedType = BID_TYPE_OPTIONS.includes(normalizedValue);
  if (normalizedValue && !isSupportedType && options) {
    const label = document.createElement("label");
    label.className = "bid-type-option";
    label.setAttribute("for", "bidTypeDynamic");
    label.dataset.dynamicBidType = "true";
    const input = document.createElement("input");
    input.id = "bidTypeDynamic";
    input.name = "bidType";
    input.type = "radio";
    input.value = normalizedValue;
    input.required = true;
    const text = document.createElement("span");
    text.textContent = normalizedValue;
    label.append(input, text);
    options.append(label);
  }
  refs.bidTypeGroup.querySelectorAll('input[name="bidType"]').forEach((input) => {
    input.checked = input.value === normalizedValue;
    input.removeAttribute("aria-invalid");
  });
  refs.bidTypeHelp.textContent = normalizedValue && !isSupportedType
    ? "Modalidade importada do PNCP. Ela será mantida ao salvar este edital."
    : "Selecione o tipo do edital.";
}

function selectedBidType() {
  return refs.bidTypeGroup.querySelector('input[name="bidType"]:checked')?.value || "";
}

function bidTypeLabel(value) {
  const normalizedValue = normalizeBidType(value);
  return BID_TYPE_LABELS[normalizedValue] || normalizedValue;
}

function normalizeBidType(value) {
  const text = String(value || "").trim();
  const comparable = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLocaleLowerCase("pt-BR");
  return comparable === "pregao eletronico" ? BID_TYPE_OPTIONS[0] : text;
}

function optionList(values) {
  return values.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
}

function statusOptionList(values) {
  return values.map((value) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value === "Todos" ? value : statusLabel(value);
    return option.outerHTML;
  }).join("");
}

function setSalesUnit(value) {
  const normalizedValue = String(value || SALES_UNIT_OPTIONS[0]);
  if (![...refs.salesUnit.options].some((option) => option.value === normalizedValue)) {
    refs.salesUnit.add(new Option(normalizedValue, normalizedValue));
  }
  refs.salesUnit.value = normalizedValue;
}

// Wrap complete UI operations, including their data refresh, rather than individual requests.
let blockingOperationActive = false;

function withBlockingLoading(operation, message) {
  return async function (event) {
    event?.preventDefault();
    if (blockingOperationActive) return;
    blockingOperationActive = true;
    const modal = document.getElementById("blockingLoadingModal");
    const previousFocus = document.activeElement;
    try {
      document.getElementById("blockingLoadingMessage").textContent = message;
      document.documentElement.classList.add("is-loading");
      modal.showModal();
      await operation.call(this, event);
    } catch (error) {
      showToast(error.message || "Não foi possível concluir a operação. Tente novamente.", "error");
    } finally {
      modal.close();
      document.documentElement.classList.remove("is-loading");
      blockingOperationActive = false;
      if (pendingLiveResources.size || liveReconciliationPending) queueLiveRefresh();
      if (previousFocus?.isConnected && !previousFocus.disabled && previousFocus.getClientRects().length) {
        previousFocus.focus({ preventScroll: true });
      }
    }
  };
}

function bindEvents() {
  organizationChat.bind();
  bidFollowupFeature.bind();
  bindPasswordVisibility();
  refs.retryAuthBootstrapButton.addEventListener("click", retryAuthBootstrap);
  refs.retryAppBootstrapButton.addEventListener("click", retryAppDataBootstrap);
  refs.toastDismissButton.innerHTML = GLLDesignSystem.ICONS.close;
  refs.toastDismissButton.addEventListener("click", () => {
    clearTimeout(toastTimer);
    hideToast();
  });
  $("supplierForm").addEventListener("submit", withBlockingLoading(saveSupplier, "Salvando fornecedor…"));
  $("newSupplierButton").addEventListener("click", () => openSupplierModal());
  $("editSupplierButton").addEventListener("click", () => openSupplierModal(currentSupplier()));
  $("cancelSupplierButton").addEventListener("click", closeSupplierModal);
  $("closeSupplierModalButton").addEventListener("click", closeSupplierModal);
  refs.supplierModal.addEventListener("cancel", (event) => { event.preventDefault(); closeSupplierModal(); });
  $("supplierSearch").addEventListener("input", renderSuppliers);
  refs.supplierTagFilter.addEventListener("change", renderSuppliers);
  refs.supplierSort.addEventListener("change", renderSuppliers);
  refs.suppliersList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-supplier-id]");
    if (!button) return;
    appState.currentSupplierId = Number(button.dataset.supplierId);
    refs.supplierProductSearch.value = "";
    refs.supplierProductTagFilter.value = "";
    renderSuppliers();
  });
  $("newSupplierProductButton").addEventListener("click", () => openSupplierProductModal());
  $("closeSupplierProductModalButton").addEventListener("click", closeSupplierProductModal);
  $("clearSupplierProductButton").addEventListener("click", () => clearSupplierProductForm({ focus: true }));
  refs.supplierProductModal.addEventListener("cancel", (event) => { event.preventDefault(); closeSupplierProductModal(); });
  refs.supplierProductForm.addEventListener("submit", withBlockingLoading(saveSupplierProduct, "Salvando produto do fornecedor…"));
  refs.supplierProductSearch.addEventListener("input", renderSupplierProducts);
  refs.supplierProductTagFilter.addEventListener("change", renderSupplierProducts);
  refs.supplierProductsTableBody.addEventListener("click", handleSupplierProductTableClick);
  $("addSupplierProductSpecificationButton").addEventListener("click", addSupplierProductSpecification);
  refs.supplierProductSpecificationsList.addEventListener("input", updateSupplierProductSpecificationDraft);
  refs.supplierProductSpecificationsList.addEventListener("click", handleSupplierProductSpecificationAction);
  refs.deleteSupplierProductButton.addEventListener("click", deleteCurrentSupplierProduct);
  bindAutoGrowTextareas(refs.supplierProductForm);
  document.getElementById("blockingLoadingModal").addEventListener("cancel", (event) => event.preventDefault());
  refs.loginForm.addEventListener("submit", handleLogin);
  refs.resendSignupFromLoginButton.addEventListener("click", withBlockingLoading(handleResendSignupFromLogin, "Enviando confirmação…"));
  refs.confirmSignupEmailButton.addEventListener("click", withBlockingLoading(handleSignupConfirmation, "Confirmando e-mail…"));
  refs.resendSignupConfirmationButton.addEventListener("click", withBlockingLoading(handleResendSignupConfirmation, "Enviando confirmação…"));
  refs.cancelSignupConfirmationButton.addEventListener("click", () => {
    pendingSignupConfirmation = null;
    showLoginView();
  });
  refs.showOrganizationSignupButton.addEventListener("click", handleShowOrganizationSignupClick);
  refs.closePublicSignupDisabledDialogButton.addEventListener("click", () => refs.publicSignupDisabledDialog.close());
  refs.cancelOrganizationSignupButton.addEventListener("click", returnToLoginFromOrganizationSignup);
  refs.organizationSignupForm.addEventListener("submit", withBlockingLoading(handleOrganizationSignupSubmit, "Criando sua conta…"));
  refs.organizationSignupCnpj.addEventListener("input", () => refs.organizationSignupCnpj.setCustomValidity(""));
  refs.organizationSignupCnpj.addEventListener("blur", () => {
    refs.organizationSignupCnpj.value = formatCnpj(refs.organizationSignupCnpj.value);
  });
  refs.organizationSignupPasswordConfirm.addEventListener("input", () => refs.organizationSignupPasswordConfirm.setCustomValidity(""));
  refs.acceptInvitationButton.addEventListener("click", withBlockingLoading(handleInvitationAcceptance, "Validando convite…"));
  refs.cancelInvitationButton.addEventListener("click", handleCancelInvitationAcceptance);
  refs.passwordResetForm.addEventListener("submit", withBlockingLoading(handlePasswordReset, "Atualizando sua senha…"));
  refs.passwordResetSignOutButton.addEventListener("click", logout);
  refs.firstAccessForm.addEventListener("submit", withBlockingLoading(handleFirstAccessCompletion, "Configurando seu acesso…"));
  refs.firstAccessSignOutButton.addEventListener("click", logout);
  refs.userCreateOpenButton.addEventListener("click", openUserCreatePage);
  refs.profileMenuButton.addEventListener("click", () => setProfileMenuOpen(refs.profileDropdown.classList.contains("hidden")));
  refs.profileMenuContainer.addEventListener("keydown", handleProfileMenuKeydown);
  document.addEventListener("pointerdown", (event) => {
    if (!refs.profileMenuContainer.contains(event.target)) setProfileMenuOpen(false);
  });
  document.addEventListener("focusin", (event) => {
    if (!refs.profileMenuContainer.contains(event.target)) setProfileMenuOpen(false);
  });
  refs.editOwnProfileButton.addEventListener("click", () => {
    setProfileMenuOpen(false);
    openUserProfilePage(appState.currentUserAuthId, refs.profileMenuButton);
  });
  refs.backFromUserProfileButton.addEventListener("click", closeUserProfilePage);
  refs.cancelUserCreateButton.addEventListener("click", closeUserProfilePage);
  refs.userCreateForm.addEventListener("submit", withBlockingLoading(handleUserCreate, "Salvando perfil…"));
  refs.firstAccessFullName.addEventListener("input", updateProfilePhotoFallback);
  refs.firstAccessDisplayName.addEventListener("input", updateProfilePhotoFallback);
  refs.firstAccessFullName.addEventListener("input", () => refs.firstAccessFullName.removeAttribute("aria-invalid"));
  refs.firstAccessDisplayName.addEventListener("input", () => refs.firstAccessDisplayName.removeAttribute("aria-invalid"));
  refs.firstAccessPassword.addEventListener("input", () => refs.firstAccessPassword.removeAttribute("aria-invalid"));
  refs.firstAccessPasswordConfirm.addEventListener("input", () => refs.firstAccessPasswordConfirm.removeAttribute("aria-invalid"));
  refs.toggleOwnPasswordButton.addEventListener("click", () => setOwnPasswordEditorOpen(refs.ownPasswordForm.classList.contains("hidden")));
  refs.cancelOwnPasswordButton.addEventListener("click", () => {
    setOwnPasswordEditorOpen(false);
    refs.toggleOwnPasswordButton.focus();
  });
  refs.ownPasswordConfirm.addEventListener("input", () => refs.ownPasswordConfirm.removeAttribute?.("aria-invalid"));
  refs.ownPasswordForm.addEventListener("submit", withBlockingLoading(handleOwnPasswordChange, "Atualizando senha…"));
  refs.chooseUserProfilePhotoButton.addEventListener("click", () => refs.userProfilePhotoInput.click());
  refs.userProfilePhotoInput.addEventListener("change", handleProfilePhotoSelection);
  refs.clearUserProfilePhotoButton.addEventListener("click", clearProfilePhotoSelection);
  refs.userProfilePhotoZoom.addEventListener("input", () => {
    profilePhotoState.zoom = Number(refs.userProfilePhotoZoom.value);
    clampProfilePhotoCenter();
    updateProfilePhotoEditor();
  });
  refs.userProfilePhotoCanvas.addEventListener("pointerdown", startProfilePhotoDrag);
  refs.userProfilePhotoCanvas.addEventListener("pointermove", moveProfilePhotoDrag);
  refs.userProfilePhotoCanvas.addEventListener("pointerup", endProfilePhotoDrag);
  refs.userProfilePhotoCanvas.addEventListener("pointercancel", endProfilePhotoDrag);
  document.querySelectorAll("[data-profile-photo-pan]").forEach((button) => {
    button.addEventListener("click", () => moveProfilePhoto(button.dataset.profilePhotoPan));
  });
  refs.userCreateFullName.addEventListener("input", updateProfilePhotoFallback);
  refs.userCreateDisplayName.addEventListener("input", updateProfilePhotoFallback);
  refs.configureUserAccessButton.addEventListener("click", () => {
    const user = editedUserProfile();
    if (user && isCurrentUserAdmin() && normalizeUserRole(user.role) === USER_ROLES.ANALYST) openUserAssignments(user.auth_user_id);
  });
  refs.changeUserAccessButton.addEventListener("click", () => {
    const user = editedUserProfile();
    if (user && isCurrentUserAdmin() && user.auth_user_id !== appState.currentUserAuthId) openUserAccessDialog(user.auth_user_id);
  });
  refs.closeUserAccessDialogButton.addEventListener("click", closeUserAccessDialog);
  refs.cancelUserAccessButton.addEventListener("click", closeUserAccessDialog);
  refs.userAccessDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeUserAccessDialog();
  });
  refs.userAccessDialog.addEventListener("click", (event) => {
    if (event.target === refs.userAccessDialog) closeUserAccessDialog();
  });
  refs.userAccessForm.addEventListener("submit", withBlockingLoading(handleUserAccessChange, "Atualizando acesso…"));
  refs.usersTableBody.addEventListener("click", handleUserManagementAction);
  refs.userInvitationsTableBody.addEventListener("click", handleInvitationManagementAction);
  window.addEventListener("popstate", () => {
    if (appState.authenticated) applyNavigationRoute();
  });
  refs.homeIconButton.addEventListener("click", () => setPage("home"));
  document.querySelectorAll("[data-navigation-page]").forEach((button) => {
    button.addEventListener("click", () => setPage(button.dataset.navigationPage));
  });
  refs.navSettingsButton.addEventListener("click", toggleSettingsNavigation);
  $("backToHomeFromDesignSystemButton").addEventListener("click", () => setPage("home"));
  $("backToHomeFromCompanyDataButton").addEventListener("click", () => setPage("home"));
  document.querySelectorAll("[data-open-new]").forEach((button) => {
    button.addEventListener("click", () => clearBidForm({ openEditor: true }));
  });
  refs.viewAllBidsButton.addEventListener("click", () => setPage("bids"));
  refs.viewRecentBidsButton.addEventListener("click", () => setPage("bids"));
  refs.menuToggleButton.addEventListener("click", toggleMainNavigation);
  refs.closeMobileSidebarButton.addEventListener("click", closeMobileNavigation);
  refs.mobileNavigationScrim.addEventListener("click", closeMobileNavigation);
  refs.searchNavigationButton.addEventListener("click", () => {
    setPage("bids");
    requestAnimationFrame(() => refs.filterSearch.focus());
  });
  refs.notificationsButton.addEventListener("click", () => {
    const open = refs.notificationsMenu.classList.contains("hidden");
    setNotificationsMenuOpen(open);
    if (open) void refreshOrganizationDocumentAlerts();
  });
  refs.notificationsContainer.addEventListener("keydown", handleNotificationsKeydown);
  refs.notificationsMenu.addEventListener("click", handleNotificationClick);
  document.addEventListener("pointerdown", (event) => {
    if (!refs.notificationsContainer.contains(event.target)) setNotificationsMenuOpen(false);
  });
  document.addEventListener("focusin", (event) => {
    if (!refs.notificationsContainer.contains(event.target)) setNotificationsMenuOpen(false);
  });
  window.addEventListener("resize", updateMainNavigationState);
  window.addEventListener("resize", () => renderBreadcrumb(appState.activePage));
  refs.toggleSidebarButton.addEventListener("click", toggleSidebar);
  refs.toggleSidebarButton.addEventListener("mouseenter", previewSidebar);
  refs.toggleSidebarButton.addEventListener("mouseleave", clearSidebarPreview);
  refs.toggleSidebarButton.addEventListener("focus", previewSidebar);
  refs.toggleSidebarButton.addEventListener("blur", clearSidebarPreview);
  refs.sidebarPanel.addEventListener("click", collapseSidebarFromEmptyArea);
  refs.logoutButton.addEventListener("click", () => {
    setProfileMenuOpen(false);
    refs.logoutConfirmModal.showModal();
  });
  refs.logoutConfirmModal.addEventListener("close", () => {
    if (appState.authenticated) refs.profileMenuButton.focus({ preventScroll: true });
  });
  $("cancelLogoutButton").addEventListener("click", () => refs.logoutConfirmModal.close());
  $("confirmLogoutButton").addEventListener("click", () => {
    if (!refs.logoutConfirmModal.open) return;
    refs.logoutConfirmModal.close();
    withBlockingLoading(logout, "Saindo do sistema…")();
  });
  refs.bidList.closest("table").querySelector("thead").addEventListener("click", handleBidSort);
  refs.filterForm.addEventListener("submit", (event) => {
    event.preventDefault();
    renderBids();
  });
  refs.filterSearch.addEventListener("input", renderBids);
  refs.filterStatusOptions.addEventListener("change", updateFilterStatusSummary);
  refs.selectAllFilterStatusesButton.addEventListener("click", () => setFilterStatuses(STATUS_OPTIONS));
  refs.clearFilterStatusesButton.addEventListener("click", () => setFilterStatuses());
  refs.filterStatus.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !refs.filterStatus.open) return;
    event.preventDefault();
    refs.filterStatus.open = false;
    refs.filterStatusSummaryValue.closest("summary").focus();
  });
  document.addEventListener("pointerdown", (event) => {
    if (!refs.filterStatus.contains(event.target)) refs.filterStatus.open = false;
  });
  refs.clearFiltersButton.addEventListener("click", clearFilters);
  document.querySelectorAll("[data-home-status]").forEach((button) => {
    button.addEventListener("click", () => applyHomeStatusFilter(button.dataset.homeStatus));
  });
  refs.bidForm.addEventListener("submit", withBlockingLoading(saveBid, "Salvando edital…"));
  refs.editalFile.addEventListener("change", handleBidAttachmentSelection);
  refs.bidTypeGroup.addEventListener("change", () => {
    refs.bidTypeHelp.textContent = "Selecione o tipo do edital.";
    refs.bidTypeGroup.querySelectorAll('input[name="bidType"]').forEach((input) => input.removeAttribute("aria-invalid"));
  });
  refs.bidQuotation.addEventListener("click", openBidQuotationModal);
  refs.bidQuotation.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openBidQuotationModal();
    }
  });
  refs.clearBidQuotationButton.addEventListener("click", clearBidQuotationSelection);
  refs.openPublicSessionButton.addEventListener("click", openPublicSession);
  refs.removePublicSessionLinkButton.addEventListener("click", removePublicSessionLink);
  refs.closeBidQuotationModalButton.addEventListener("click", closeBidQuotationModal);
  refs.bidQuotationModal.addEventListener("cancel", closeBidQuotationModal);
  refs.bidQuotationModal.addEventListener("click", (event) => {
    if (event.target === refs.bidQuotationModal) closeBidQuotationModal();
  });
  refs.bidQuotationFilterId.addEventListener("input", renderBidQuotationResults);
  refs.bidQuotationFilterAgency.addEventListener("input", renderBidQuotationResults);
  refs.linkExistingBidQuotationButton.addEventListener("click", openBidQuotationModal);
  refs.createBidQuotationButton.addEventListener("click", withBlockingLoading(startBidQuotationCreation, "Criando orçamento…"));
  refs.changeBidQuotationButton.addEventListener("click", openBidQuotationModal);
  refs.editalAttachmentList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-attachment-action]");
    if (!button) return;
    if (button.dataset.attachmentAction === "delete") {
      requestDeleteBidAttachment(button);
      return;
    }
    withBlockingLoading(handleBidAttachmentAction, "Processando arquivo…")(event);
  });
  refs.clearBidButton.addEventListener("click", () => clearBidForm({ openEditor: true }));
  refs.deleteBidButton.addEventListener("click", requestDeleteCurrentBid);
  $("cancelDeleteBidButton").addEventListener("click", () => $("deleteBidModal").close());
  $("confirmDeleteBidButton").addEventListener("click", () => {
    const modal = $("deleteBidModal");
    if (!modal.open) return;
    const bidId = modal.dataset.bidId;
    modal.close();
    withBlockingLoading(() => deleteCurrentBid(bidId), "Excluindo edital…")();
  });
  $("cancelDeleteBidAttachmentButton").addEventListener("click", () => $("deleteBidAttachmentModal").close());
  $("confirmDeleteBidAttachmentButton").addEventListener("click", () => {
    const modal = $("deleteBidAttachmentModal");
    if (!modal.open) return;
    const { bidId, attachmentPath } = modal.dataset;
    modal.close();
    withBlockingLoading(() => deleteBidAttachment(bidId, attachmentPath), "Removendo arquivo…")();
  });
  refs.itemForm.addEventListener("submit", withBlockingLoading(saveItem, "Salvando item…"));
  refs.addSupplierLinkButton.addEventListener("click", addSupplierLink);
  refs.supplierLinkInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addSupplierLink();
    }
  });
  refs.clearItemButton.addEventListener("click", clearItemForm);
  refs.deleteItemButton.addEventListener("click", withBlockingLoading(deleteCurrentItem, "Excluindo item…"));
  refs.downloadBidItemsButton.addEventListener("click", downloadCurrentBidItemsCsv);
  refs.documentForm.addEventListener("submit", withBlockingLoading(saveDocument, "Salvando documento…"));
  refs.clearDocumentButton.addEventListener("click", clearDocumentForm);
  refs.deleteDocumentButton.addEventListener("click", withBlockingLoading(deleteCurrentDocument, "Excluindo documento…"));
  refs.failureForm.addEventListener("submit", withBlockingLoading(saveFailure, "Salvando registro de falha…"));
  refs.clearFailureButton.addEventListener("click", clearFailureForm);
  refs.deleteFailureButton.addEventListener("click", withBlockingLoading(deleteCurrentFailure, "Excluindo registro de falha…"));
  refs.bidStatus.addEventListener("change", handleBidStatusChange);
  refs.newQuotationButton.addEventListener("click", clearQuotationForm);
  refs.quotationsListToggle.addEventListener("click", () => setQuotationListCollapsed(!appState.quotationListCollapsed));
  refs.quotationsListContent.querySelector("thead").addEventListener("click", handleQuotationSort);
  refs.quotationForm.addEventListener("submit", withBlockingLoading(saveQuotation, "Salvando orçamento…"));
  refs.clearQuotationButton.addEventListener("click", clearQuotationForm);
  refs.deleteQuotationButton.addEventListener("click", requestDeleteCurrentQuotation);
  refs.cancelDeleteQuotationButton.addEventListener("click", () => refs.deleteQuotationModal.close());
  refs.confirmDeleteQuotationButton.addEventListener("click", () => {
    const modal = refs.deleteQuotationModal;
    if (!modal.open) return;
    const quotationId = modal.dataset.quotationId;
    modal.close();
    withBlockingLoading(() => deleteCurrentQuotation(quotationId), "Excluindo orçamento…")();
  });
  refs.quotationCep.addEventListener("input", formatQuotationCepInput);
  refs.downloadQuotationItemsButton.addEventListener("click", downloadCurrentQuotationItemsCsv);
  refs.openQuotationItemModalButton.addEventListener("click", openQuotationItemModal);
  refs.closeQuotationItemModalButton.addEventListener("click", requestCloseQuotationItemModal);
  refs.quotationItemModal.addEventListener("close", () => clearQuotationItemForm());
  refs.quotationItemModal.addEventListener("cancel", (event) => {
    event.preventDefault();
    setTimeout(requestCloseQuotationItemModal, 0);
  });
  refs.quotationItemModal.addEventListener("click", (event) => {
    if (event.target === refs.quotationItemModal) requestCloseQuotationItemModal();
  });
  refs.continueEditingQuotationItemButton.addEventListener("click", () => refs.quotationItemDiscardModal.close());
  refs.discardQuotationItemChangesButton.addEventListener("click", discardQuotationItemChanges);
  bindAutoGrowTextareas(refs.quotationItemForm);
  refs.quotationItemForm.addEventListener("submit", withBlockingLoading(saveQuotationItem, "Salvando item do orçamento…"));
  refs.addQuotationItemSupplierButton.addEventListener("click", addQuotationItemSupplier);
  refs.addQuotationTechnicalSpecificationButton.addEventListener("click", addQuotationTechnicalSpecification);
  refs.quotationTechnicalSpecificationsList.addEventListener("input", updateQuotationTechnicalSpecificationDraft);
  refs.quotationTechnicalSpecificationsList.addEventListener("click", handleQuotationTechnicalSpecificationAction);
  refs.quotationItemSupplierInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addQuotationItemSupplier();
    }
  });
  refs.clearQuotationItemButton.addEventListener("click", () => clearQuotationItemForm({ focus: true }));
  refs.deleteQuotationItemButton.addEventListener("click", withBlockingLoading(deleteCurrentQuotationItem, "Excluindo item do orçamento…"));
  refs.quotationItemProfitMargin.addEventListener("input", updateQuotationValueWithMarginFromMargin);
  refs.quotationItemProfitMargin.addEventListener("focus", () => {
    refs.quotationItemProfitMargin.value = refs.quotationItemProfitMargin.value.replace("%", "");
  });
  refs.quotationItemProfitMargin.addEventListener("blur", formatQuotationProfitMarginInput);
  refs.quotationItemFinalBid.addEventListener("input", () => {
    updateQuotationFinalBidMarginIndicator();
    updateQuotationItemTotals();
  });
  refs.quotationItemSupplierCost.addEventListener("input", () => {
    updateQuotationValueWithMargin();
    updateQuotationFinalBidMarginIndicator();
    updateQuotationItemTotals();
  });
  refs.quotationItemQuantity.addEventListener("input", updateQuotationItemTotals);
  for (const input of [refs.quotationItemEstimatedValue, refs.quotationItemSupplierCost, refs.quotationItemFinalBid, refs.quotationItemMinimumBid]) {
    input.addEventListener("blur", () => {
      if (input.value.trim()) input.value = money(parseDecimal(input.value, "valor", false));
      if (input === refs.quotationItemSupplierCost) updateQuotationValueWithMargin();
      if (input === refs.quotationItemSupplierCost || input === refs.quotationItemFinalBid) updateQuotationFinalBidMarginIndicator();
      updateQuotationItemTotals();
    });
  }
  refs.userAssignmentsForm.addEventListener("submit", withBlockingLoading(saveUserAssignments, "Salvando atribuições…"));
  refs.closeUserAssignmentsButton.addEventListener("click", closeUserAssignments);
  refs.cancelUserAssignmentsButton.addEventListener("click", closeUserAssignments);
  refs.userAssignmentsModal.addEventListener("cancel", closeUserAssignments);
  refs.userSearchInput.addEventListener("input", renderUsers);
  refs.userRoleFilter.addEventListener("change", renderUsers);
  refs.itemsTabButton.addEventListener("click", () => setPage("items"));
  refs.documentsTabButton.addEventListener("click", () => setPage("documents"));
  refs.bidHistoryTabButton.addEventListener("click", () => setPage("history"));
  refs.billingTabButton.addEventListener("click", () => setPage("billing"));
  refs.failuresTabButton.addEventListener("click", () => setPage("failures"));
  refs.bidHistoryExportIcon.innerHTML = GLLDesignSystem.iconMarkup("download");
  refs.bidHistoryExportButton.addEventListener("click", exportBidHistoryCsv);
  refs.bidHistoryPagination.addEventListener("click", (event) => {
    const button = event.target.closest("[data-bid-history-page]");
    if (!button || button.disabled) return;
    const page = Number(button.dataset.bidHistoryPage);
    if (Number.isInteger(page)) void loadBidHistoryPage(page);
  });
  refs.bidHistoryList.addEventListener("click", (event) => {
    if (event.target.closest("[data-bid-history-retry]")) void loadBidHistoryPage(bidHistoryState.page);
  });
  for (const input of [refs.estimatedValue, refs.supplierCost, refs.maxValue, refs.minimumBid]) {
    input.addEventListener("blur", () => {
      if (input.value.trim()) input.value = money(parseDecimal(input.value, "valor", false));
      updateItemProfit();
    });
  }
  refs.profitMargin.addEventListener("input", updateValueWithMarginFromMargin);
  refs.profitMargin.addEventListener("focus", () => {
    refs.profitMargin.value = refs.profitMargin.value.replace("%", "");
  });
  refs.profitMargin.addEventListener("blur", formatProfitMarginInput);
  refs.maxValue.addEventListener("input", updateItemProfit);
  refs.supplierCost.addEventListener("input", updateItemPricingFromCost);
  refs.requiredQuantity.addEventListener("input", updateItemProfit);
}

function bindPasswordVisibility() {
  document.querySelectorAll("[data-password-toggle]").forEach((button) => {
    const input = $(button.dataset.passwordToggle);
    if (!input) return;
    button.addEventListener("click", () => {
      const showPassword = input.type === "password";
      input.type = showPassword ? "text" : "password";
      button.setAttribute("aria-pressed", String(showPassword));
      button.setAttribute("aria-label", showPassword ? "Ocultar senha" : "Mostrar senha");
    });
  });

  document.querySelectorAll("form").forEach((form) => {
    form.addEventListener("reset", () => {
      form.querySelectorAll("[data-password-toggle]").forEach((button) => {
        const input = $(button.dataset.passwordToggle);
        if (input) input.type = "password";
        button.setAttribute("aria-pressed", "false");
        button.setAttribute("aria-label", "Mostrar senha");
      });
    });
  });
}

async function handleLogin(event) {
  event.preventDefault();
  const button = $("loginSubmitButton");
  if (button.disabled || blockingOperationActive) return;
  const controls = [...refs.loginForm.elements].filter((control) => !control.disabled);
  controls.forEach((control) => { control.disabled = true; });
  button.setAttribute("aria-busy", "true");
  $("loginSubmitSpinner").classList.remove("hidden");
  $("loginSubmitLabel").textContent = "Entrando…";
  setLoginMessage("");
  refs.resendSignupFromLoginButton.classList.add("hidden");
  const email = refs.loginEmail.value.trim();
  const password = refs.loginPassword.value;
  const previousAuthFlow = authFlowInProgress;
  authFlowInProgress = true;
  try {
    const user = await store.authenticate(email, password);
    if (!user) {
      setLoginMessage("E-mail ou senha inválidos.");
      return;
    }
    if (user.mustChangePassword) {
      await restoreSession();
      return;
    }
    beginSessionPolicy(user.email, { forceNew: true });
    await enterAuthenticatedView(user, user.authUserCreatedAt, user.verifiedAuthUserId);
    showToast("Login realizado.");
  } catch (error) {
    setLoginMessage(error.message);
    if (error?.code === "email_not_confirmed") refs.resendSignupFromLoginButton.classList.remove("hidden");
  } finally {
    authFlowInProgress = previousAuthFlow;
    controls.forEach((control) => { control.disabled = false; });
    button.removeAttribute("aria-busy");
    $("loginSubmitSpinner").classList.add("hidden");
    $("loginSubmitLabel").textContent = "Entrar";
  }
}

async function handleResendSignupFromLogin() {
  const email = normalizeEmail(refs.loginEmail.value);
  if (!email) {
    setLoginMessage("Informe o e-mail cadastrado para reenviar a confirmação.");
    refs.loginEmail.focus();
    return;
  }
  try {
    await store.resendSignupConfirmation(email);
    showSignupCheckEmail(email);
  } catch {
    setLoginMessage("Não foi possível reenviar a confirmação. Aguarde um momento e tente novamente.");
  }
}

async function handleResendSignupConfirmation() {
  const email = pendingSignupConfirmation?.email || normalizeEmail(refs.loginEmail.value);
  if (!email) {
    refs.signupConfirmationMessage.textContent = "Volte ao login, informe o e-mail cadastrado e tente novamente.";
    return;
  }
  try {
    await store.resendSignupConfirmation(email);
    pendingSignupConfirmation = { email };
    refs.signupConfirmationEmail.textContent = email;
    refs.signupConfirmationMessage.textContent = "Se o cadastro puder receber uma confirmação, enviaremos uma nova mensagem para este endereço.";
  } catch {
    refs.signupConfirmationMessage.textContent = "Não foi possível reenviar a confirmação. Aguarde um momento e tente novamente.";
  }
}

async function handlePasswordReset(event) {
  event.preventDefault();
  refs.passwordResetError.textContent = "";
  const newPassword = refs.newPassword.value;
  if (newPassword !== refs.confirmNewPassword.value) {
    refs.passwordResetError.textContent = "As senhas não coincidem.";
    return;
  }
  try {
    await store.changePassword(newPassword);
    const { data, error } = await store.client.auth.refreshSession();
    if (error || !data.session) {
      await returnToLoginAfterPasswordReset();
      return;
    }
    refs.passwordResetForm.reset();
    try {
      await restoreSession();
    } catch {
      // A senha já foi salva; se a sessão não puder ser retomada, peça um novo login.
    }
    if (appState.authenticated) {
      showToast("Senha atualizada. Acesso liberado.");
      return;
    }
    await returnToLoginAfterPasswordReset();
  } catch (error) {
    refs.passwordResetError.textContent = error.message;
  }
}

async function returnToLoginAfterPasswordReset() {
  try {
    await store.client.auth.signOut({ scope: "local" });
  } finally {
    resetAuthenticatedView();
    setLoginMessage("Senha atualizada. Entre novamente com a nova senha.", "success");
  }
}

function setProfileMenuOpen(open) {
  refs.profileDropdown.classList.toggle("hidden", !open);
  refs.profileMenuButton.setAttribute("aria-expanded", String(open));
  const name = refs.currentUserName.textContent.trim() || "usuário";
  refs.profileMenuButton.setAttribute("aria-label", `${open ? "Fechar" : "Abrir"} menu do perfil de ${name}`);
}

function handleProfileMenuKeydown(event) {
  if (event.key === "Escape" && !refs.profileDropdown.classList.contains("hidden")) {
    event.preventDefault();
    setProfileMenuOpen(false);
    refs.profileMenuButton.focus();
    return;
  }
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  setProfileMenuOpen(true);
  const options = [refs.editOwnProfileButton, refs.logoutButton];
  const currentIndex = options.indexOf(document.activeElement);
  const nextIndex = event.key === "Home" ? 0
    : event.key === "End" ? options.length - 1
      : event.key === "ArrowDown" ? (currentIndex + 1) % options.length
        : currentIndex < 0 ? options.length - 1 : (currentIndex + options.length - 1) % options.length;
  options[nextIndex].focus();
}

function openUserCreatePage() {
  if (!isCurrentUserAdmin()) return;
  userProfileReturnPage = "users";
  userProfileReturnFocusTarget = refs.userCreateOpenButton;
  setUserFormMode("create");
  refs.userCreateError.textContent = "";
  setPage("userProfile");
  refs.userCreateEmail.focus();
}

function canEditUserProfile(user) {
  if (!(store instanceof SupabaseStore) || !user?.auth_user_id) return false;
  if (user.auth_user_id === appState.currentUserAuthId) return true;
  return isCurrentUserAdmin() && user.organization_id === appState.currentOrganizationId;
}

function openUserProfilePage(targetAuthUserId = appState.currentUserAuthId, returnFocusTarget = refs.profileMenuButton) {
  const user = appState.users.find((candidate) => candidate.auth_user_id === targetAuthUserId);
  if (!canEditUserProfile(user)) {
    showToast("Você só pode editar seu próprio perfil.", "error");
    if (returnFocusTarget?.isConnected) returnFocusTarget.focus({ preventScroll: true });
    return;
  }
  userProfileReturnPage = appState.activePage === "userProfile" ? userProfileReturnPage : appState.activePage;
  userProfileReturnFocusTarget = returnFocusTarget;
  setUserFormMode("edit", user);
  refs.userCreateError.textContent = "";
  setPage("userProfile");
  refs.userCreateFullName.focus();
}

function setUserFormMode(mode, user = null) {
  const editing = mode === "edit";
  refs.userCreateForm.dataset.mode = editing ? "edit" : "create";
  refs.userCreateForm.dataset.targetAuthUserId = editing ? user.auth_user_id : "";
  refs.userProfilePage.classList.toggle("is-profile-edit", editing);
  refs.userProfilePageTitle.textContent = editing ? "Editar perfil" : "Convidar usuário";
  refs.userCreateDescription.textContent = editing
    ? "Atualize o nome e a foto usados nas páginas do GLL."
    : "A pessoa receberá um e-mail com um link para confirmar o endereço e configurar seus dados no primeiro acesso.";
  refs.userCreateSubmitButton.textContent = editing ? "Salvar perfil" : "Enviar convite";
  refs.userCreateSubmitButton.disabled = false;
  refs.userCreateForm.querySelectorAll(".user-create-only").forEach((field) => field.classList.toggle("hidden", editing));
  refs.userCreateForm.querySelectorAll(".user-profile-edit-only").forEach((field) => field.classList.toggle("hidden", !editing));
  refs.userCreateFullName.required = editing;
  refs.userCreateDisplayName.required = editing;
  refs.userCreateFullName.disabled = !editing;
  refs.userCreateDisplayName.disabled = !editing;
  refs.userCreateEmail.required = !editing;
  refs.userCreateRole.required = !editing;
  refs.userCreateEmail.disabled = editing;
  refs.userCreateRole.disabled = editing;
  refs.userCreateFullName.value = editing ? user.full_name || user.name || "" : "";
  refs.userCreateDisplayName.value = editing ? userDisplayName(user) : "";
  refs.userCreateEmail.value = editing ? user.email || "" : "";
  if (!editing) refs.userCreateRole.value = USER_ROLES.ANALYST;
  moveProfilePhotoEditor("profile");
  refs.profilePhotoEditor.classList.toggle("hidden", !editing);
  resetProfilePhotoEditor(editing ? user : null);
  const editingOwnProfile = editing && user.auth_user_id === appState.currentUserAuthId && store instanceof SupabaseStore;
  refs.ownPasswordSection.classList.toggle("hidden", !editingOwnProfile);
  setOwnPasswordEditorOpen(false);
  updateUserProfileAccessActions();
}

function setOwnPasswordEditorOpen(open) {
  if (open && refs.ownPasswordSection.classList.contains("hidden")) return;
  refs.ownPasswordForm.classList.toggle("hidden", !open);
  refs.toggleOwnPasswordButton.setAttribute("aria-expanded", String(open));
  refs.toggleOwnPasswordButton.textContent = open ? "Ocultar alteração de senha" : "Alterar senha";
  for (const field of [refs.ownPasswordNew, refs.ownPasswordConfirm]) {
    field.disabled = !open;
    field.required = open;
  }
  if (open) refs.ownPasswordNew.focus();
  else {
    refs.ownPasswordForm.reset();
    refs.ownPasswordError.textContent = "";
    refs.ownPasswordConfirm.removeAttribute?.("aria-invalid");
  }
}

function editedUserProfile() {
  if (refs.userCreateForm.dataset.mode !== "edit") return null;
  const user = appState.users.find((candidate) => candidate.auth_user_id === refs.userCreateForm.dataset.targetAuthUserId);
  return canEditUserProfile(user) ? user : null;
}

function updateUserProfileAccessActions() {
  const user = editedUserProfile();
  const isOtherUser = Boolean(user?.auth_user_id)
    && user.auth_user_id !== appState.currentUserAuthId
    && normalizeEmail(user.email) !== normalizeEmail(appState.currentUserEmail);
  const canConfigure = isCurrentUserAdmin() && isOtherUser && normalizeUserRole(user?.role) === USER_ROLES.ANALYST;
  const canManageAccess = isCurrentUserAdmin() && isOtherUser && store instanceof SupabaseStore;
  refs.userProfileAccessActions.classList.toggle("hidden", !canConfigure && !canManageAccess);
  refs.configureUserAccessButton.classList.toggle("hidden", !canConfigure);
  refs.changeUserAccessButton.classList.toggle("hidden", !canManageAccess);
  if (canManageAccess) {
    const action = user.pending_access_action || (user.access_revoked_at ? "reactivate" : "revoke");
    refs.changeUserAccessButton.textContent = accessActionLabel(user);
    refs.changeUserAccessButton.classList.toggle("danger-action", action === "revoke");
    refs.changeUserAccessButton.classList.toggle("quiet-action", action !== "revoke");
  }
}

function closeUserProfilePage() {
  const wasEditing = refs.userCreateForm.dataset.mode === "edit";
  const returnFocusTarget = userProfileReturnFocusTarget;
  const returnPage = userProfileReturnPage;
  refs.userCreateForm.reset();
  refs.userCreateError.textContent = "";
  moveProfilePhotoEditor("profile");
  refs.profilePhotoEditor.classList.add("hidden");
  resetProfilePhotoEditor();
  setOwnPasswordEditorOpen(false);
  userProfileReturnFocusTarget = null;
  userProfileReturnPage = "home";
  setPage(returnPage === "userProfile" ? "home" : returnPage);
  const fallbackTarget = wasEditing ? refs.profileMenuButton : refs.userCreateOpenButton;
  const focusTarget = returnFocusTarget?.isConnected ? returnFocusTarget : fallbackTarget;
  if (focusTarget?.getClientRects().length) focusTarget.focus({ preventScroll: true });
}

async function handleUserCreate(event) {
  event.preventDefault();
  refs.userCreateError.textContent = "";
  if (refs.userCreateForm.dataset.mode === "edit") {
    const targetAuthUserId = refs.userCreateForm.dataset.targetAuthUserId;
    const user = appState.users.find((candidate) => candidate.auth_user_id === targetAuthUserId);
    if (!canEditUserProfile(user)) {
      refs.userCreateError.textContent = "Você não tem permissão para editar este perfil.";
      return;
    }
    try {
      const avatarBlob = await prepareProfilePhotoBlob();
      await store.updateUserProfile({
        targetAuthUserId,
        fullName: refs.userCreateFullName.value,
        displayName: refs.userCreateDisplayName.value,
        avatarBlob,
        removeAvatar: profilePhotoState.removeExisting,
      });
      closeUserProfilePage();
      try {
        await reloadData();
        showToast("Perfil atualizado.");
      } catch (error) {
        showToast(`Perfil salvo, mas não foi possível atualizar os dados na tela: ${error.message}`, "error");
      }
    } catch (error) {
      refs.userCreateError.textContent = error.message;
    }
    return;
  }

  if (!isCurrentUserAdmin()) {
    refs.userCreateError.textContent = "Você não tem permissão para enviar convites.";
    return;
  }
  if (!(store instanceof SupabaseStore)) {
    refs.userCreateError.textContent = "O envio de convites está disponível somente no ambiente autenticado.";
    return;
  }
  try {
    const result = await store.sendUserInvitation({
      email: refs.userCreateEmail.value,
      role: refs.userCreateRole.value,
    });
    if (result?.acceptedByProvider !== true) throw new Error("O provedor não confirmou a aceitação do convite.");
    try { await reloadData(); } catch { /* O envio aceito continua válido; a lista será atualizada na próxima consulta. */ }
    closeUserProfilePage();
    showToast(result.resent
      ? "Convite reenviado. O usuário receberá um novo e-mail para configurar seu acesso."
      : "Convite enviado. O usuário receberá um e-mail com as instruções para configurar seu acesso.");
  } catch (error) {
    refs.userCreateError.textContent = error.message;
  }
}

async function handleOwnPasswordChange(event) {
  event.preventDefault();
  refs.ownPasswordError.textContent = "";
  const user = editedUserProfile();
  if (!(store instanceof SupabaseStore) || user?.auth_user_id !== appState.currentUserAuthId) {
    refs.ownPasswordError.textContent = "Você só pode alterar a senha da sua própria conta.";
    return;
  }
  const password = refs.ownPasswordNew.value;
  if (password !== refs.ownPasswordConfirm.value) {
    refs.ownPasswordError.textContent = "As senhas não coincidem.";
    refs.ownPasswordConfirm.setAttribute("aria-invalid", "true");
    return;
  }
  try {
    await store.updateOwnPassword(password);
    setOwnPasswordEditorOpen(false);
    refs.toggleOwnPasswordButton.focus();
    showToast("Senha atualizada.");
  } catch (error) {
    refs.ownPasswordError.textContent = error.message;
  }
}

function profilePhotoCropSize() {
  if (!profilePhotoState.image) return 0;
  return Math.min(profilePhotoState.image.naturalWidth, profilePhotoState.image.naturalHeight) / profilePhotoState.zoom;
}

function clampProfilePhotoCenter() {
  if (!profilePhotoState.image) return;
  const cropSize = profilePhotoCropSize();
  const image = profilePhotoState.image;
  profilePhotoState.centerX = Math.max(cropSize / 2, Math.min(image.naturalWidth - cropSize / 2, profilePhotoState.centerX));
  profilePhotoState.centerY = Math.max(cropSize / 2, Math.min(image.naturalHeight - cropSize / 2, profilePhotoState.centerY));
}

function drawProfilePhoto(canvas, size = 256) {
  if (!profilePhotoState.image) return;
  clampProfilePhotoCenter();
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  const cropSize = profilePhotoCropSize();
  context.clearRect(0, 0, size, size);
  context.drawImage(
    profilePhotoState.image,
    profilePhotoState.centerX - cropSize / 2,
    profilePhotoState.centerY - cropSize / 2,
    cropSize,
    cropSize,
    0,
    0,
    size,
    size,
  );
}

function updateProfilePhotoEditor() {
  const hasSelectedPhoto = Boolean(profilePhotoState.image && profilePhotoState.selected);
  const hasExistingPhoto = Boolean(profilePhotoState.existingPath && !profilePhotoState.removeExisting);
  refs.userProfilePhotoCanvas.classList.toggle("hidden", !hasSelectedPhoto);
  refs.userProfilePhotoCurrent.classList.toggle("hidden", hasSelectedPhoto || !hasExistingPhoto || !profilePhotoState.existingUrl);
  refs.userProfilePhotoFallback.classList.toggle("hidden", hasSelectedPhoto || (hasExistingPhoto && Boolean(profilePhotoState.existingUrl)));
  refs.userProfilePhotoCropControls.classList.toggle("hidden", !hasSelectedPhoto);
  refs.clearUserProfilePhotoButton.classList.toggle("hidden", !hasSelectedPhoto && (!profilePhotoState.existingPath || profilePhotoState.removeExisting));
  refs.chooseUserProfilePhotoButton.textContent = hasSelectedPhoto || hasExistingPhoto ? "Alterar foto" : "Escolher foto";
  refs.userProfilePhotoZoom.value = String(profilePhotoState.zoom);
  refs.userProfilePhotoZoomValue.value = `${Number(profilePhotoState.zoom).toFixed(1)}×`;
  refs.userProfilePhotoZoomValue.textContent = `${Number(profilePhotoState.zoom).toFixed(1)}×`;
  updateProfilePhotoFallback();
  if (hasSelectedPhoto) drawProfilePhoto(refs.userProfilePhotoCanvas);
}

function updateProfilePhotoFallback() {
  const firstAccessActive = !refs.firstAccessView.classList.contains("hidden");
  const name = firstAccessActive
    ? refs.firstAccessDisplayName.value.trim() || refs.firstAccessFullName.value.trim() || "Usuário"
    : refs.userCreateDisplayName.value.trim() || refs.userCreateFullName.value.trim() || "Usuário";
  refs.userProfilePhotoFallback.textContent = userInitials(name);
}

function resetProfilePhotoEditor(user = null) {
  if (profilePhotoState.objectUrl) URL.revokeObjectURL(profilePhotoState.objectUrl);
  profilePhotoState = {
    image: null,
    objectUrl: "",
    existingPath: user?.avatar_path || "",
    existingUrl: user?.avatar_signed_url || "",
    selected: false,
    removeExisting: false,
    centerX: 0,
    centerY: 0,
    zoom: 1,
    drag: null,
  };
  refs.userProfilePhotoInput.value = "";
  refs.userProfilePhotoCurrent.onerror = () => {
    refs.userProfilePhotoCurrent.classList.add("hidden");
    refs.userProfilePhotoFallback.classList.remove("hidden");
  };
  if (profilePhotoState.existingUrl) refs.userProfilePhotoCurrent.src = profilePhotoState.existingUrl;
  else refs.userProfilePhotoCurrent.removeAttribute?.("src");
  updateProfilePhotoEditor();
}

function handleProfilePhotoSelection() {
  const errorTarget = refs.firstAccessView.classList.contains("hidden") ? refs.userCreateError : refs.firstAccessError;
  errorTarget.textContent = "";
  const file = refs.userProfilePhotoInput.files?.[0];
  if (!file) return;
  if (!(["image/jpeg", "image/png", "image/webp"].includes(file.type)) || file.size > 10 * 1024 * 1024) {
    errorTarget.textContent = "Escolha uma foto JPG, PNG ou WebP de até 10 MB.";
    refs.userProfilePhotoInput.value = "";
    return;
  }

  if (profilePhotoState.objectUrl) URL.revokeObjectURL(profilePhotoState.objectUrl);
  const objectUrl = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => {
    profilePhotoState.image = image;
    profilePhotoState.objectUrl = objectUrl;
    profilePhotoState.selected = true;
    profilePhotoState.removeExisting = false;
    profilePhotoState.centerX = image.naturalWidth / 2;
    profilePhotoState.centerY = image.naturalHeight / 2;
    profilePhotoState.zoom = 1;
    updateProfilePhotoEditor();
  };
  image.onerror = () => {
    URL.revokeObjectURL(objectUrl);
    errorTarget.textContent = "Não foi possível abrir essa imagem. Escolha outro arquivo JPG, PNG ou WebP.";
  };
  image.src = objectUrl;
}

function clearProfilePhotoSelection() {
  if (profilePhotoState.objectUrl) URL.revokeObjectURL(profilePhotoState.objectUrl);
  profilePhotoState.image = null;
  profilePhotoState.objectUrl = "";
  profilePhotoState.selected = false;
  profilePhotoState.removeExisting = Boolean(profilePhotoState.existingPath);
  refs.userProfilePhotoInput.value = "";
  updateProfilePhotoEditor();
}

function moveProfilePhoto(direction) {
  if (!profilePhotoState.image) return;
  const distance = profilePhotoCropSize() * 0.12;
  if (direction === "left") profilePhotoState.centerX -= distance;
  if (direction === "right") profilePhotoState.centerX += distance;
  if (direction === "up") profilePhotoState.centerY -= distance;
  if (direction === "down") profilePhotoState.centerY += distance;
  drawProfilePhoto(refs.userProfilePhotoCanvas);
}

function startProfilePhotoDrag(event) {
  if (!profilePhotoState.image) return;
  event.preventDefault();
  profilePhotoState.drag = { x: event.clientX, y: event.clientY };
  refs.userProfilePhotoCanvas.setPointerCapture(event.pointerId);
}

function moveProfilePhotoDrag(event) {
  if (!profilePhotoState.drag || !profilePhotoState.image) return;
  const bounds = refs.userProfilePhotoCanvas.getBoundingClientRect();
  const cropSize = profilePhotoCropSize();
  profilePhotoState.centerX -= ((event.clientX - profilePhotoState.drag.x) / bounds.width) * cropSize;
  profilePhotoState.centerY -= ((event.clientY - profilePhotoState.drag.y) / bounds.height) * cropSize;
  profilePhotoState.drag = { x: event.clientX, y: event.clientY };
  drawProfilePhoto(refs.userProfilePhotoCanvas);
}

function endProfilePhotoDrag() {
  profilePhotoState.drag = null;
}

function prepareProfilePhotoBlob() {
  if (!profilePhotoState.selected || !profilePhotoState.image) return Promise.resolve(null);
  const output = document.createElement("canvas");
  drawProfilePhoto(output, 512);
  return new Promise((resolve, reject) => {
    output.toBlob((blob) => {
      if (!blob || blob.type !== "image/webp") {
        reject(new Error("Este navegador não conseguiu otimizar a foto. Atualize o navegador e tente novamente."));
      } else if (blob.size > 3 * 1024 * 1024) {
        reject(new Error("A foto otimizada excede 3 MB. Escolha uma imagem menor ou reduza o zoom."));
      } else {
        resolve(blob);
      }
    }, "image/webp", 0.86);
  });
}

function handleUserManagementAction(event) {
  const profileButton = event.target.closest("[data-edit-user]");
  if (profileButton) {
    openUserProfilePage(profileButton.dataset.editUser, profileButton);
  }
}

function accessActionLabel(user) {
  if (user.pending_access_action === "revoke") return "Concluir bloqueio";
  if (user.pending_access_action === "reactivate") return "Concluir reativação";
  return user.access_revoked_at ? "Reativar acesso" : "Revogar acesso";
}

function openUserAccessDialog(targetUserId) {
  if (!isCurrentUserAdmin() || !(store instanceof SupabaseStore)) return;
  const user = appState.users.find((candidate) => candidate.auth_user_id === targetUserId);
  if (!canEditUserProfile(user) || targetUserId === appState.currentUserAuthId
    || normalizeEmail(user.email) === normalizeEmail(appState.currentUserEmail)) return;

  const mode = user.pending_access_action || (user.access_revoked_at ? "reactivate" : "revoke");
  const isRetry = Boolean(user.pending_access_action);
  const isReactivation = mode === "reactivate";
  refs.userAccessForm.dataset.targetUserId = targetUserId;
  refs.userAccessForm.dataset.action = mode;
  refs.userAccessTitle.textContent = isReactivation
    ? (isRetry ? "Concluir reativação" : "Reativar acesso")
    : (isRetry ? "Concluir bloqueio" : "Revogar acesso");
  refs.userAccessSubmitButton.textContent = isRetry
    ? (isReactivation ? "Concluir reativação" : "Concluir bloqueio")
    : (isReactivation ? "Reativar acesso" : "Revogar acesso");
  refs.userAccessDescription.textContent = isRetry
    ? (isReactivation
      ? "A conta Auth foi atualizada, mas a confirmação final ainda está pendente. Informe uma nova senha provisória para concluir."
      : "O acesso aos dados já está bloqueado. Tente novamente o bloqueio da conta Auth e o encerramento das sessões.")
    : isReactivation
      ? "A conta será reativada com uma nova senha provisória. A pessoa precisará trocá-la no próximo acesso."
      : "O acesso aos dados será bloqueado imediatamente, a conta Auth será suspensa e as sessões serão encerradas.";
  refs.userAccessReasonField.classList.toggle("hidden", isRetry);
  refs.userAccessReason.disabled = isRetry;
  refs.userAccessReason.required = !isRetry;
  refs.userAccessPasswordField.classList.toggle("hidden", !isReactivation);
  refs.userAccessPassword.disabled = !isReactivation;
  refs.userAccessPasswordConfirm.disabled = !isReactivation;
  refs.userAccessPassword.required = isReactivation;
  refs.userAccessPasswordConfirm.required = isReactivation;
  refs.userAccessError.textContent = "";
  refs.userAccessDialog.showModal();
  if (isReactivation) refs.userAccessPassword.focus();
  else if (!isRetry) refs.userAccessReason.focus();
  else refs.cancelUserAccessButton.focus();
}

function closeUserAccessDialog() {
  refs.userAccessForm.reset();
  refs.userAccessError.textContent = "";
  if (refs.userAccessDialog.open) refs.userAccessDialog.close();
  if (!refs.changeUserAccessButton.classList.contains("hidden")) refs.changeUserAccessButton.focus({ preventScroll: true });
}

async function handleUserAccessChange(event) {
  event.preventDefault();
  const targetUserId = refs.userAccessForm.dataset.targetUserId;
  const action = refs.userAccessForm.dataset.action;
  const isRetry = action === "revoke" && refs.userAccessReason.disabled
    || action === "reactivate" && refs.userAccessReason.disabled;
  const reason = refs.userAccessReason.value.trim();
  if (!isRetry && !reason) {
    refs.userAccessError.textContent = "Informe o motivo da alteração de acesso.";
    return;
  }
  if (action === "reactivate" && refs.userAccessPassword.value !== refs.userAccessPasswordConfirm.value) {
    refs.userAccessError.textContent = "As senhas provisórias não coincidem.";
    return;
  }

  refs.userAccessError.textContent = "";
  try {
    const result = await store.setUserAccess({
      targetUserId,
      action,
      reason,
      temporaryPassword: refs.userAccessPassword.value,
    });
    closeUserAccessDialog();
    await reloadData();
    const message = result.changed
      ? action === "revoke" ? "Acesso revogado e sessões encerradas." : "Acesso reativado. A senha provisória deverá ser trocada no primeiro acesso."
      : action === "revoke" ? "O acesso já estava revogado." : "O acesso já estava ativo.";
    showToast(message);
  } catch (error) {
    try {
      await reloadData();
    } catch {
      // Mantém a mensagem da operação de revogação/reativação.
    }
    refs.userAccessError.textContent = error.message;
  }
}

function showPasswordResetView(email) {
  resetAuthenticatedView();
  refs.invitationAcceptView.classList.add("hidden");
  refs.signupConfirmationView.classList.add("hidden");
  refs.loginView.classList.add("hidden");
  refs.firstAccessView.classList.add("hidden");
  refs.passwordResetView.classList.remove("hidden");
  refs.passwordResetEmail.value = email || "";
  refs.passwordResetError.textContent = "";
  refs.passwordResetForm.reset();
  refs.passwordResetEmail.value = email || "";
  refs.newPassword.focus();
}

function moveProfilePhotoEditor(target) {
  const mount = target === "first-access" ? refs.firstAccessPhotoMount : refs.userProfilePhotoMount;
  if (mount && refs.profilePhotoEditor.parentElement !== mount) mount.append(refs.profilePhotoEditor);
}

function showFirstAccessView(status) {
  setAuthStatus(AUTH_STATUS.UNAUTHENTICATED);
  hideAuthBootstrap();
  refs.loginView.classList.add("hidden");
  refs.signupConfirmationView.classList.add("hidden");
  refs.invitationAcceptView.classList.add("hidden");
  refs.passwordResetView.classList.add("hidden");
  refs.appView.classList.add("hidden");
  refs.firstAccessView.classList.remove("hidden");
  refs.firstAccessForm.reset();
  refs.firstAccessEmail.value = status.email || "";
  refs.firstAccessRole.value = status.role || "";
  refs.firstAccessError.textContent = "";
  const expired = status.expired === true;
  refs.firstAccessFields.classList.toggle("hidden", expired);
  refs.firstAccessExpiredNotice.classList.toggle("hidden", !expired);
  refs.firstAccessSubmitButton.classList.toggle("hidden", expired);
  refs.firstAccessSubmitButton.disabled = expired;
  moveProfilePhotoEditor("first-access");
  refs.profilePhotoEditor.classList.toggle("hidden", expired);
  resetProfilePhotoEditor();
  if (!expired) refs.firstAccessFullName.focus();
}

async function handleFirstAccessCompletion(event) {
  event.preventDefault();
  refs.firstAccessError.textContent = "";
  if (!(store instanceof SupabaseStore)) {
    refs.firstAccessError.textContent = "Não foi possível validar a sessão do convite.";
    return;
  }
  const fullName = refs.firstAccessFullName.value.trim().replace(/\s+/gu, " ");
  const displayName = refs.firstAccessDisplayName.value.trim().replace(/\s+/gu, " ");
  const password = refs.firstAccessPassword.value;
  const fullNamePattern = /^[\p{L}\p{M}][\p{L}\p{M} .’'-]*[\p{L}\p{M}.]$/u;
  const failField = (field, message) => {
    refs.firstAccessError.textContent = message;
    field.setAttribute("aria-invalid", "true");
    field.focus();
  };

  if (fullName.length < 2 || fullName.length > 160 || !fullNamePattern.test(fullName)) {
    failField(refs.firstAccessFullName, "Informe seu nome completo usando letras, espaços, hífen, apóstrofo ou ponto.");
    return;
  }
  if (displayName.length < 2 || displayName.length > 100 || /\p{Cc}/u.test(displayName)) {
    failField(refs.firstAccessDisplayName, "Informe um nome de exibição entre 2 e 100 caracteres.");
    return;
  }
  if (new TextEncoder().encode(password).length < 8 || new TextEncoder().encode(password).length > 72) {
    failField(refs.firstAccessPassword, "A senha deve ter entre 8 e 72 bytes.");
    return;
  }
  if (password !== refs.firstAccessPasswordConfirm.value) {
    failField(refs.firstAccessPasswordConfirm, "As senhas não coincidem.");
    return;
  }

  let avatarBlob = null;
  try {
    avatarBlob = await prepareProfilePhotoBlob();
    await store.completeFirstAccess({
      fullName,
      displayName,
      password,
      avatarBlob,
    });
  } catch (error) {
    refs.firstAccessError.textContent = error.message;
    return;
  }

  refs.firstAccessForm.reset();
  moveProfilePhotoEditor("profile");
  refs.profilePhotoEditor.classList.add("hidden");
  try {
    await restoreSession();
  } catch {
    // A configuração foi salva; se a sessão não retomar, o usuário pode entrar com a nova senha.
  }
  if (appState.authenticated) {
    showToast("Seu acesso foi configurado com sucesso. Bem-vindo ao GLL!");
  } else {
    await returnToLoginAfterPasswordReset();
  }
}

async function restoreSessionInternal(attempt, sessionOverride = null) {
  const epoch = sessionEpoch;
  const isCurrentAttempt = () => attempt === authBootstrapAttempt && epoch === sessionEpoch;
  const sessionReadStartedAt = authPerformanceNow();
  let sessionResult;
  try {
    sessionResult = sessionOverride
      ? { data: { session: sessionOverride }, error: null }
      : await store.client.auth.getSession();
    assertSupabase(sessionResult.error);
  } finally {
    recordAuthPerformance("session-read", sessionReadStartedAt);
  }
  if (!isCurrentAttempt()) return;
  const session = sessionResult.data.session;
  if (!session) {
    if (appState.authenticated) resetAuthenticatedView();
    else showLoginView();
    return;
  }

  const email = session.user?.email;
  if (!email || !session.user?.id) {
    await expireSession("Não foi possível confirmar sua sessão. Entre novamente para continuar.");
    return;
  }

  beginSessionPolicy(email);
  const expirationMessage = sessionPolicyExpiration();
  if (expirationMessage) {
    await expireSession(expirationMessage);
    return;
  }

  const accessValidationStartedAt = authPerformanceNow();
  let invitationStatus;
  let mustChangePassword;
  let user;
  try {
    const firstAccessPromise = store instanceof SupabaseStore
      ? store.getFirstAccessStatus().catch(() => null)
      : Promise.resolve(null);
    const currentProfilePromise = store.getUser(email);
    [invitationStatus, user] = await Promise.all([
      firstAccessPromise,
      currentProfilePromise,
    ]);
    const profileIsActiveForSession = user?.auth_user_id === session.user.id
      && !user.access_revoked_at
      && (!user.auth_access_status || user.auth_access_status === "active");
    mustChangePassword = profileIsActiveForSession
      ? user.must_change_password === true
      : await store.isPasswordResetRequired();
  } finally {
    recordAuthPerformance("access-validation", accessValidationStartedAt);
  }
  if (!isCurrentAttempt()) return;
  if (invitationStatus?.firstAccessRequired) {
    showFirstAccessView(invitationStatus);
    return;
  }
  if (mustChangePassword) {
    if (invitationStatus?.firstAccessRequired !== false) {
      throw new Error("Não foi possível verificar seu primeiro acesso. Tente novamente.");
    }
    showPasswordResetView(email);
    return;
  }
  if (
    !user
    || user.auth_user_id !== session.user.id
    || user.access_revoked_at
    || (user.auth_access_status && user.auth_access_status !== "active")
  ) {
    await expireSession("Seu acesso não está mais disponível. Entre novamente ou contate o administrador.");
    return;
  }
  await enterAuthenticatedView(user, session.user.created_at, session.user.id);
}

function restoreSession(sessionOverride = null) {
  const nextUserId = sessionOverride?.user?.id || null;
  if (pendingSessionRestore) {
    if (!sessionOverride || pendingSessionRestore.userId === nextUserId) return pendingSessionRestore.promise;
    authBootstrapAttempt += 1;
    pendingSessionRestore = null;
  }
  const attempt = ++authBootstrapAttempt;
  const promise = withAuthBootstrapTimeout(restoreSessionInternal(attempt, sessionOverride))
    .catch((error) => {
      if (attempt === authBootstrapAttempt) showAuthBootstrapError();
      throw error;
    })
    .finally(() => {
      if (pendingSessionRestore?.promise === promise) pendingSessionRestore = null;
    });
  pendingSessionRestore = { attempt, userId: nextUserId, promise };
  return promise;
}

async function enterAuthenticatedView(user, authUserCreatedAt = user.authUserCreatedAt, authUserId = user.auth_user_id) {
  if (
    store.requiresAuthenticationBeforeData
    && (
      !user?.auth_user_id
      || user.auth_user_id !== authUserId
      || user.access_revoked_at
      || (user.auth_access_status && user.auth_access_status !== "active")
    )
  ) {
    await expireSession("Seu acesso não está mais disponível. Entre novamente ou contate o administrador.");
    return;
  }
  const epoch = ++sessionEpoch;
  authBootstrapAttempt += 1;
  pendingSessionRestore = null;
  appState.authenticated = true;
  appState.currentUserEmail = user.email;
  appState.currentUserAuthId = user.auth_user_id || user.email;
  appState.currentUserCreatedAt = authUserCreatedAt || null;
  appState.dismissedNotificationIds = [];
  appState.currentUserRole = normalizeUserRole(user.role);
  appState.currentUserName = userDisplayName(user);
  appState.currentOrganizationId = user.organization_id || user.organization?.id || null;
  appState.currentOrganizationName = user.organization?.name || "LSMS Suprimentos";
  appState.currentOrganizationCnpj = user.organization?.cnpj || "";
  setAuthStatus(AUTH_STATUS.AUTHENTICATED);
  updateAccessInterface();
  hideAuthBootstrap();
  refs.loginView.classList.add("hidden");
  refs.signupConfirmationView.classList.add("hidden");
  refs.invitationAcceptView.classList.add("hidden");
  refs.passwordResetView.classList.add("hidden");
  refs.firstAccessView.classList.add("hidden");
  refs.appView.classList.remove("hidden");
  showAppDataBootstrap();
  truncateWorkspaceName();
  refs.loginPassword.value = "";
  clearBidForm({ history: "none" });
  clearQuotationForm();
  startSessionPolicyMonitoring();
  pendingAppDataBootstrap = loadAuthenticatedAppData(epoch);
  void pendingAppDataBootstrap;
}

async function loadAuthenticatedAppData(epoch = sessionEpoch) {
  const attempt = ++appBootstrapAttempt;
  const startedAt = authPerformanceNow();
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error("A carga inicial excedeu o tempo esperado.")), APP_DATA_BOOTSTRAP_TIMEOUT_MS);
  });
  try {
    await Promise.race([reloadData({ initialAccessVerified: true }), timeout]);
    if (epoch !== sessionEpoch || attempt !== appBootstrapAttempt || !appState.authenticated) return;
    updateCurrentUserProfile();
    refs.currentUserRole.textContent = appState.currentUserRole;
    hideAppDataBootstrap();
    applyNavigationRoute({ replaceInvalid: true });
    startLiveUpdates();
  } catch {
    if (epoch !== sessionEpoch || attempt !== appBootstrapAttempt || !appState.authenticated) return;
    dataRequest += 1;
    showAppDataBootstrapError();
  } finally {
    clearTimeout(timeoutId);
    recordAuthPerformance("app-data", startedAt);
  }
}

function retryAppDataBootstrap() {
  if (!appState.authenticated) return;
  showAppDataBootstrap();
  pendingAppDataBootstrap = loadAuthenticatedAppData(sessionEpoch);
  void pendingAppDataBootstrap;
}

async function logout() {
  setLoginMessage("");
  const previousAuthFlow = authFlowInProgress;
  authFlowInProgress = true;
  try {
    if (store.requiresAuthenticationBeforeData) {
      const { error } = await store.client.auth.signOut({ scope: "local" });
      assertSupabase(error);
    }
  } finally {
    authFlowInProgress = previousAuthFlow;
    resetAuthenticatedView();
  }
}

function resetAuthenticatedView({ showLogin = true } = {}) {
  pendingInvitationAcceptance = null;
  pendingSignupConfirmation = null;
  authBootstrapAttempt += 1;
  appBootstrapAttempt += 1;
  pendingSessionRestore = null;
  pendingAppDataBootstrap = Promise.resolve();
  organizationChat.close();
  bidFollowupFeature.reset();
  cashflowFeature.reset();
  pendingMentionToasts.clear();
  presentedMentionIds.clear();
  toastQueue.length = 0;
  hideToast();
  sessionEpoch += 1;
  dataRequest += 1;
  stopSessionPolicyMonitoring();
  window.localStorage.removeItem(sessionPolicyStorageKey);
  stopLiveUpdates();
  appState.authenticated = false;
  appState.currentUserEmail = null;
  appState.currentUserAuthId = null;
  appState.currentUserCreatedAt = null;
  appState.dismissedNotificationIds = [];
  appState.organizationDocumentNotifications = [];
  appState.organizationDocumentPendencies = [];
  appState.bidMessageNotifications = [];
  organizationDocumentAlertsRequest += 1;
  appState.currentUserRole = null;
  appState.currentUserName = null;
  appState.currentOrganizationId = null;
  appState.currentOrganizationName = null;
  appState.currentOrganizationCnpj = null;
  hideAppDataBootstrap();
  refs.appView.classList.add("hidden");
  refs.invitationAcceptView.classList.add("hidden");
  refs.signupConfirmationView.classList.add("hidden");
  refs.passwordResetView.classList.add("hidden");
  refs.firstAccessView.classList.add("hidden");
  refs.loginView.classList.add("hidden");
  refs.loginPassword.value = "";
  refs.passwordResetForm.reset();
  refs.passwordResetError.textContent = "";
  refs.firstAccessForm.reset();
  refs.firstAccessError.textContent = "";
  refs.firstAccessExpiredNotice.classList.add("hidden");
  refs.firstAccessSubmitButton.classList.remove("hidden");
  refs.firstAccessSubmitButton.disabled = false;
  declarationsFeature.reset();
  commercialProposalsFeature.reset();
  companyDataFeature.reset();
  organizationDocumentsFeature.reset();
  billingFeature.reset();
  dashboardFeature.reset();
  radarSearchFeature.reset();
  refs.appView.classList.remove("mobile-nav-open");
  updateMainNavigationState();
  for (const key of DATA_KEYS) appState[key] = [];
  updateNotificationsIndicator();
  userAvatarUrlCache.clear();
  resetProfilePhotoEditor();
  setOwnPasswordEditorOpen(false);
  refs.ownPasswordSection.classList.add("hidden");
  setProfileMenuOpen(false);
  document.querySelectorAll("dialog[open]").forEach((dialog) => {
    if (dialog.id !== "blockingLoadingModal") dialog.close();
  });
  document.querySelectorAll("#appView form").forEach((form) => form.reset());
  refs.currentUserName.textContent = "";
  refs.currentUserRole.textContent = "";
  refs.currentUserAvatar.textContent = "";
  delete refs.currentUserAvatar.dataset.avatarPath;
  delete refs.currentUserAvatar.dataset.avatarUrl;
  delete refs.currentUserAvatar.dataset.avatarHasImage;
  delete refs.currentUserAvatar.dataset.fallbackInitials;
  currentUserAvatarRefreshAttempts.clear();
  updateWorkspaceSummary();
  setNotificationsMenuOpen(false);
  updateNotificationsIndicator();
  userProfileReturnPage = "home";
  userProfileReturnFocusTarget = null;
  setSyncNotice("");
  appState.activePage = "home";
  if (showLogin) showLoginView();
  else showAuthBootstrap();
}

function isMobileNavigation() {
  return window.matchMedia("(max-width: 620px)").matches;
}

function toggleMainNavigation() {
  if (isMobileNavigation()) {
    refs.appView.classList.toggle("mobile-nav-open");
  } else {
    appState.appNavigationCollapsed = !appState.appNavigationCollapsed;
  }
  updateMainNavigationState();
}

function updateMainNavigationState() {
  const isMobile = isMobileNavigation();
  refs.appView.classList.toggle("desktop-nav-collapsed", !isMobile && appState.appNavigationCollapsed);
  if (!isMobile) refs.appView.classList.remove("mobile-nav-open");

  const isExpanded = isMobile
    ? refs.appView.classList.contains("mobile-nav-open")
    : !appState.appNavigationCollapsed;
  const actionLabel = isMobile
    ? isExpanded ? "Fechar menu" : "Abrir menu"
    : isExpanded ? "Recolher menu" : "Expandir menu";
  refs.menuToggleButton.setAttribute("aria-expanded", String(isExpanded));
  refs.menuToggleButton.setAttribute("aria-label", actionLabel);
  refs.menuToggleButton.title = actionLabel;
  refs.appSidebar.setAttribute("aria-hidden", String(!isExpanded));
  refs.appSidebar.inert = !isExpanded;
  refs.mobileNavigationScrim.hidden = !isMobile || !isExpanded;
}

function closeMobileNavigation() {
  if (!isMobileNavigation()) return;
  refs.appView.classList.remove("mobile-nav-open");
  updateMainNavigationState();
  refs.menuToggleButton.focus({ preventScroll: true });
}

function toggleSettingsNavigation() {
  if (window.matchMedia("(min-width: 621px) and (max-width: 820px)").matches) {
    setPage("companyData");
    return;
  }
  appState.settingsNavigationExpanded = !appState.settingsNavigationExpanded;
  updateSettingsNavigation();
}

function updateSettingsNavigation() {
  const isExpanded = appState.settingsNavigationExpanded;
  refs.navSettingsButton.setAttribute("aria-expanded", String(isExpanded));
  refs.navSettingsButton.classList.remove("active");
  refs.settingsNavigationItems.classList.toggle("is-expanded", isExpanded);
  refs.settingsNavigationItems.setAttribute("aria-hidden", String(!isExpanded));
  refs.settingsNavigationItems.inert = !isExpanded;
}

function organizationInitials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "G";
  return (parts.length === 1 ? parts[0][0] : `${parts[0][0]}${parts.at(-1)[0]}`).toLocaleUpperCase("pt-BR");
}

function navigationNotifications() {
  const now = Date.now();
  const endOfWeek = new Date();
  endOfWeek.setDate(endOfWeek.getDate() + ((7 - endOfWeek.getDay()) % 7));
  endOfWeek.setHours(23, 59, 59, 999);

  const pendingDocuments = appState.documents
    .filter((document) => !document.has_document)
    .map((document) => ({ document, bid: appState.bids.find((row) => row.id === document.bid_id) }))
    .filter(({ bid }) => bid)
    .slice(0, 3);
  const upcomingBids = appState.bids
    .filter((bid) => {
      const sessionTime = parseStoredDateTime(bid.session_datetime).getTime();
      return sessionTime >= now && sessionTime <= endOfWeek.getTime();
    })
    .sort((a, b) => parseStoredDateTime(a.session_datetime) - parseStoredDateTime(b.session_datetime))
    .slice(0, 3);
  const organizationDocumentNotifications = appState.organizationDocumentNotifications.map((notification) => {
    const daysRemaining = Number(notification.daysRemaining);
    const daysLate = Math.abs(daysRemaining);
    const description = daysRemaining < 0
      ? `Está vencida há ${daysLate} ${daysLate === 1 ? "dia" : "dias"}.`
      : daysRemaining === 0
        ? "Vence hoje."
        : daysRemaining === 1
          ? "Vence amanhã."
          : `Vence em ${daysRemaining} dias.`;
    return {
      id: `organization-document:${notification.documentId}:${notification.notificationDate}:${notification.documentVersion}:${notification.expiresOn}:${notification.updatedAt}`,
      page: "organizationDocuments",
      documentId: notification.documentId,
      icon: "fileText",
      title: notification.title,
      description,
    };
  });
  const bidMessageNotifications = appState.bidMessageNotifications.map((notification) => {
    const bid = appState.bids.find((row) => row.id === notification.bid_id);
    if (!bid || !notification.message) return null;
    const author = appState.users.find((user) => user.auth_user_id === notification.message.author_id);
    const authorName = author?.display_name || author?.full_name || author?.name || notification.message.author_name || "Um membro da equipe";
    const excerpt = String(notification.message.body || "").replace(/\s+/g, " ").slice(0, 90);
    return {
      id: `bid-message:${notification.message_id}`,
      page: "items",
      bidId: bid.id,
      messageId: notification.message_id,
      icon: "messageCircle",
      title: `Você foi mencionado no chat do edital ${bidDisplayNumber(bid)}`,
      description: `${authorName}: ${excerpt}`,
    };
  }).filter(Boolean);

  return [
    ...bidMessageNotifications,
    ...organizationDocumentNotifications,
    ...pendingDocuments.map(({ document, bid }) => ({
      id: `document:${document.id}`,
      bidId: bid.id,
      page: "documents",
      icon: "fileText",
      title: `Documento pendente · ${document.document_type || "Documento"}`,
      description: bidDisplayNumber(bid),
    })),
    ...upcomingBids.map((bid) => ({
      id: `session:${bid.id}:${bid.session_datetime || ""}`,
      bidId: bid.id,
      page: "items",
      icon: "briefcaseBusiness",
      title: `Sessão prevista · ${bidDisplayNumber(bid)}`,
      description: formatDateTime(bid.session_datetime),
    })),
  ].filter((notification) => !appState.dismissedNotificationIds.includes(notification.id));
}

function updateNotificationsIndicator() {
  const count = navigationNotifications().length;
  refs.notificationIndicator.hidden = count === 0;
  refs.notificationsButton.setAttribute("aria-label", count ? `Notificações, ${count} itens pendentes` : "Notificações");
}

function setNotificationsMenuOpen(open) {
  if (open) {
    const notifications = navigationNotifications();
    refs.notificationsMenu.innerHTML = notifications.length
      ? `<div class="notification-menu-heading">Notificações</div>${notifications.map((notification) => `
          <button class="notification-menu-item" type="button" ${notification.documentId
            ? `data-notification-document="${escapeHtml(notification.documentId)}"`
            : `data-notification-bid="${escapeHtml(notification.bidId)}"`} data-notification-page="${escapeHtml(notification.page)}"${notification.messageId ? ` data-notification-message="${escapeHtml(notification.messageId)}"` : ""}>
            <span class="notification-menu-icon" aria-hidden="true">${GLLDesignSystem.iconMarkup(notification.icon)}</span>
            <span><strong>${escapeHtml(notification.title)}</strong><small>${escapeHtml(notification.description)}</small></span>
          </button>`).join("")}`
      : `<div class="notification-menu-heading">Notificações</div><p class="notification-menu-empty" role="status">Nenhuma notificação nova.</p>`;
    refs.notificationsMenu.insertAdjacentHTML("beforeend", `<div class="notification-menu-footer"><button type="button" data-clear-notifications${notifications.length ? "" : " disabled"}>Limpar notificações</button></div>`);
  }
  refs.notificationsMenu.classList.toggle("hidden", !open);
  refs.notificationsButton.setAttribute("aria-expanded", String(open));
}

function handleNotificationClick(event) {
  if (event.target.closest("[data-clear-notifications]")) {
    void clearAllNotifications();
    return;
  }
  const button = event.target.closest("[data-notification-bid], [data-notification-document]");
  if (!button) return;
  const documentId = button.dataset.notificationDocument;
  if (documentId) {
    setNotificationsMenuOpen(false);
    setPage("organizationDocuments");
    organizationDocumentsFeature.focusDocument(documentId);
    return;
  }
  const bidId = button.dataset.notificationBid;
  const page = button.dataset.notificationPage;
  const messageId = button.dataset.notificationMessage;
  setNotificationsMenuOpen(false);
  loadBid(bidId);
  if (messageId) {
    setPage("items");
    bidFollowupFeature.open(messageId);
  } else if (page === "documents") setPage("documents");
}

async function clearAllNotifications() {
  const userId = appState.currentUserAuthId;
  const epoch = sessionEpoch;
  const notifications = navigationNotifications();
  if (!userId || !notifications.length) return;

  const button = refs.notificationsMenu.querySelector("[data-clear-notifications]");
  if (button) button.disabled = true;
  const dismissedIds = [...new Set([
    ...appState.dismissedNotificationIds,
    ...notifications.map((notification) => notification.id),
  ])];

  try {
    await store.saveDismissedNotificationIds(dismissedIds, userId);
    if (epoch !== sessionEpoch || userId !== appState.currentUserAuthId) return;
    dataRequest += 1;
    appState.dismissedNotificationIds = dismissedIds;
    updateNotificationsIndicator();
    setNotificationsMenuOpen(true);
    if (liveChannel) void liveChannel.send({ type: "broadcast", event: "data-changed", payload: {} }).catch(() => {});
    showToast("Notificações limpas para este perfil.");
  } catch {
    if (button?.isConnected) button.disabled = false;
    showToast("Não foi possível limpar as notificações. Tente novamente.");
  }
}

function handleNotificationsKeydown(event) {
  if (event.key !== "Escape" || refs.notificationsMenu.classList.contains("hidden")) return;
  event.preventDefault();
  setNotificationsMenuOpen(false);
  refs.notificationsButton.focus();
}

function normalizeUserRole(role) {
  return role === USER_ROLES.ADMIN ? USER_ROLES.ADMIN : USER_ROLES.ANALYST;
}

function isCurrentUserAdmin() {
  return appState.currentUserRole === USER_ROLES.ADMIN;
}

function resolveAuthorizedPage(page) {
  if (page === "organizationDocuments" && GLL_CONFIG.organizationDocumentsEnabled !== true) return "home";
  if (page === "suppliers" && GLL_CONFIG.suppliersEnabled === false) return "home";
  if (page === "commercialProposals" && GLL_CONFIG.commercialProposalsEnabled === false) return "home";
  if (page === "designSystem" && GLL_CONFIG.designSystemEnabled === false) return "home";
  if (page === "cashflow" && !isCurrentUserAdmin()) return "home";
  if (page === "users" && !isCurrentUserAdmin()) return "home";
  if (page === "userProfile" && refs.userCreateForm.dataset.mode === "create" && !isCurrentUserAdmin()) return "home";
  if (page === "designSystem" && !isCurrentUserAdmin()) return "home";
  return page;
}

function breadcrumbItems(page) {
  const compact = window.matchMedia("(max-width: 850px)").matches;
  const home = { label: "Visão geral", page: "home" };
  const pageLabels = {
    items: "Itens",
    documents: "Documentos",
    billing: "Faturamento",
    cashflow: "Fluxo de Caixa",
    failures: "Falhas",
    declarationLibrary: "Biblioteca",
    declarationSettings: "Configurações",
    declarationHistory: "Histórico",
    companyData: "Dados da Empresa",
    organizationDocuments: "Kit de Documentos",
    designSystem: "Design System",
  };

  if (["items", "documents", "billing", "failures"].includes(page)) {
    if (compact) return [{ label: "Licitações", page: "bids" }, { label: pageLabels[page] }];
    const number = bidDisplayNumber(currentBid());
    return [
      home,
      { label: "Licitações", page: "bids" },
      { label: number ? `Licitação ${number}` : "Licitação", page: page === "items" ? undefined : "items" },
      { label: pageLabels[page] },
    ];
  }
  if (page === "edit") {
    return compact
      ? [{ label: "Licitações", page: "bids" }, { label: "Nova licitação" }]
      : [home, { label: "Licitações", page: "bids" }, { label: "Nova licitação" }];
  }
  if (page === "userProfile") {
    const label = refs.userCreateForm.dataset.mode === "create" ? "Convidar usuário" : "Editar perfil";
    if (isCurrentUserAdmin()) return compact ? [{ label: "Usuários", page: "users" }, { label }] : [home, { label: "Usuários", page: "users" }, { label }];
    return compact ? [{ label }] : [home, { label }];
  }
  if (page === "commercialProposals") {
    return compact
      ? [{ label: "Propostas comerciais" }]
      : [home, { label: "Propostas comerciais" }];
  }
  if (page === "radarSearch") {
    return compact
      ? [{ label: "Radar de Licitações" }]
      : [home, { label: "Radar de Licitações" }];
  }
  if (page === "declarations") {
    return compact
      ? [{ label: "Declarações" }]
      : [home, { label: "Declarações" }];
  }
  if (["declarationLibrary", "declarationSettings", "declarationHistory"].includes(page)) {
    if (compact) return [{ label: "Declarações", page: "declarations" }, { label: pageLabels[page] }];
    return [
      home,
      { label: "Declarações", page: "declarations" },
      { label: pageLabels[page] },
    ];
  }
  if (page === "companyData") {
    if (compact) return [{ label: "Configurações" }, { label: pageLabels[page] }];
    return [home, { label: "Configurações" }, { label: pageLabels[page] }];
  }
  const topLevelLabels = {
    home: "Visão geral",
    dashboard: "Dashboard",
    bids: "Licitações",
    radarSearch: "Radar de Licitações",
    quotations: "Orçamentos",
    commercialProposals: "Propostas comerciais",
    suppliers: "Fornecedores",
    cashflow: "Fluxo de Caixa",
    users: "Usuários",
    designSystem: "Design System",
    organizationDocuments: "Kit de Documentos",
  };
  if (compact || page === "home") return [{ label: topLevelLabels[page] || topLevelLabels.home }];
  return [home, { label: topLevelLabels[page] || topLevelLabels.home }];
}

function renderBreadcrumb(page) {
  const items = breadcrumbItems(page);
  const nodes = items.map((item, index) => {
    const listItem = document.createElement("li");
    if (index > 0) {
      const separator = document.createElement("span");
      separator.className = "breadcrumb-separator";
      separator.setAttribute("aria-hidden", "true");
      separator.innerHTML = GLLDesignSystem.iconMarkup("chevronRight");
      listItem.append(separator);
    }
    if (index === items.length - 1) {
      listItem.setAttribute("aria-current", "page");
      const current = document.createElement("span");
      current.className = "breadcrumb-current";
      current.textContent = item.label;
      listItem.append(current);
    } else if (item.page) {
      const link = document.createElement("button");
      link.className = "breadcrumb-link";
      link.type = "button";
      link.textContent = item.label;
      link.addEventListener("click", () => setPage(item.page));
      listItem.append(link);
    } else {
      const parent = document.createElement("span");
      parent.className = "breadcrumb-parent";
      parent.textContent = item.label;
      listItem.append(parent);
    }
    return listItem;
  });
  refs.breadcrumbList.replaceChildren(...nodes);
  scrollBreadcrumbToCurrent();
}

function scrollBreadcrumbToCurrent() {
  refs.breadcrumbList.scrollLeft = refs.breadcrumbList.scrollWidth;
}

function creatorName(record) {
  const storedName = String(record?.created_by_name || "").trim();
  const creator = appState.users.find((user) => user.auth_user_id === record?.created_by);
  return (creator ? userDisplayName(creator) : "") || storedName || "Usuário Removido";
}

function creatorInitials(record) {
  const parts = creatorName(record).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const initials = parts.length === 1 ? parts[0][0] : `${parts[0][0]}${parts.at(-1)[0]}`;
  return initials.toLocaleUpperCase("pt-BR");
}

function creatorTagMarkup(record) {
  const name = creatorName(record);
  const creator = appState.users.find((user) => user.auth_user_id === record?.created_by);
  const avatar = creator?.avatar_signed_url
    ? `<img src="${escapeHtml(creator.avatar_signed_url)}" alt="" width="42" height="42" loading="lazy" decoding="async" />`
    : escapeHtml(creatorInitials(record));
  return `<span class="creator-avatar" aria-hidden="true">${avatar}</span><span class="creator-tag-copy"><span>Criado por</span><strong>${escapeHtml(name)}</strong></span>`;
}

function updateAccessInterface() {
  const showUserManagement = isCurrentUserAdmin();
  const showDesignSystemAccess = showUserManagement && GLL_CONFIG.designSystemEnabled !== false;
  refs.navUsersButton.classList.toggle("hidden", !showUserManagement);
  refs.navUsersButton.disabled = !showUserManagement;
  refs.navUsersButton.setAttribute("aria-hidden", String(!showUserManagement));
  refs.navDesignSystemButton.classList.toggle("hidden", !showDesignSystemAccess);
  refs.navDesignSystemButton.disabled = !showDesignSystemAccess;
  refs.navDesignSystemButton.setAttribute("aria-hidden", String(!showDesignSystemAccess));
  refs.navDesignSystemButton.setAttribute("aria-disabled", String(!showDesignSystemAccess));
  updateWorkspaceSummary();
}

function updateWorkspaceSummary() {
  const organizationName = appState.currentOrganizationName || "Organização";
  refs.workspaceName.textContent = organizationName;
  refs.workspaceSummary.title = organizationName;
  refs.workspaceSummary.setAttribute("aria-label", `Espaço de trabalho: ${organizationName}`);
  refs.workspaceInitial.textContent = organizationInitials(appState.currentOrganizationName);
  truncateWorkspaceName();
}

function truncateWorkspaceName() {
  const nameElement = refs.workspaceName;
  const fullName = appState.currentOrganizationName || "Organização";
  const suffix = "...";
  nameElement.textContent = fullName;
  if (!Number.isFinite(nameElement.clientWidth) || nameElement.clientWidth <= 0 || nameElement.scrollWidth <= nameElement.clientWidth) return;

  const characters = Array.from(fullName);
  let low = 0;
  let high = characters.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    nameElement.textContent = `${characters.slice(0, middle).join("").trimEnd()}${suffix}`;
    if (nameElement.scrollWidth <= nameElement.clientWidth) low = middle;
    else high = middle - 1;
  }
  nameElement.textContent = `${characters.slice(0, low).join("").trimEnd()}${suffix}`;
}

if (typeof ResizeObserver === "function") {
  const workspaceNameResizeObserver = new ResizeObserver(truncateWorkspaceName);
  workspaceNameResizeObserver.observe(refs.workspaceName);
}

const DATA_KEYS = ["bids", "items", "documents", "failureHistory", "statusHistory", "bidActivity", "quotations", "quotationItems", "users", "userInvitations", "suppliers", "supplierProducts"];
const LIVE_RESOURCE_TABLES = new Set([
  "bids", "items", "documents", "failure_history", "bid_status_history", "bid_activity",
  "quotations", "quotation_items", "app_users", "app_user_invitations", "suppliers",
  "supplier_products", "user_notification_states", "bid_item_fulfillments", "bid_item_commitments",
  "bid_item_deliveries", "bid_item_invoices",
]);
const BID_DETAIL_PAGES = new Set(["items", "documents", "billing", "failures", "edit"]);
const BID_LIST_PAGES = new Set(["home", "bids", "dashboard"]);
let sessionEpoch = 0;
let dataRequest = 0;
let liveSubscriptionRequest = 0;
let liveChannel = null;
let chatBroadcastChannel = null;
let mentionBroadcastChannel = null;
let messageReconcileTimer = null;
let messageReconcileFlight = null;
let messageReconcilePending = false;

function reconcileMessages() {
  if (!appState.authenticated || document.hidden) return Promise.resolve();
  messageReconcilePending = true;
  if (messageReconcileFlight) return messageReconcileFlight;
  const epoch = sessionEpoch;
  const request = liveSubscriptionRequest;
  const work = async () => {
    while (messageReconcilePending && epoch === sessionEpoch && request === liveSubscriptionRequest) {
      messageReconcilePending = false;
      await Promise.all([bidFollowupFeature.reconcile?.(), organizationChat.refreshUnreadCount()]);
      if (epoch === sessionEpoch && request === liveSubscriptionRequest) flushMentionToasts();
    }
  };
  const flight = work().catch(() => {
    console.warn("Não foi possível reconciliar mensagens; nova tentativa na próxima atualização.");
  }).finally(() => { if (messageReconcileFlight === flight) messageReconcileFlight = null; });
  messageReconcileFlight = flight;
  return flight;
}

function handleMessageVisibility() {
  if (!document.hidden) void reconcileMessages();
}
let liveDebounce = null;
let liveRetryTimer = null;
const pendingLiveResources = new Set();
let liveReconciliationPending = false;
let backgroundRefreshActive = false;

function setSyncNotice(message) {
  let notice = $("syncNotice");
  if (!notice) {
    notice = document.createElement("div");
    notice.id = "syncNotice";
    notice.className = "sync-notice hidden";
    notice.setAttribute("role", "status");
    refs.appView.prepend(notice);
  }
  notice.textContent = message;
  notice.classList.toggle("hidden", !message);
  if (message && refs.quotationItemModal.open) refs.quotationItemFormError.textContent = message;
}

function dataSignature(rows) {
  return JSON.stringify([...rows].sort((a, b) => String(a.id ?? a.email).localeCompare(String(b.id ?? b.email))));
}

function selectedDataSignature(data) {
  return JSON.stringify([
    data.bids.find((row) => row.id === appState.currentBidId),
    data.items.find((row) => Number(row.id) === Number(appState.currentItemId)),
    data.documents.find((row) => Number(row.id) === Number(appState.currentDocumentId)),
    data.failureHistory.find((row) => Number(row.id) === Number(appState.currentFailureId)),
    data.quotations.find((row) => Number(row.id) === Number(appState.currentQuotationId)),
    data.quotationItems.find((row) => Number(row.id) === Number(appState.currentQuotationItemId)),
    data.suppliers.find((row) => Number(row.id) === Number(appState.currentSupplierId)),
    data.supplierProducts.find((row) => Number(row.id) === Number(appState.currentSupplierProductId)),
  ]);
}

function visibleRealtimeResources() {
  const resources = new Set(["user_notification_states"]);
  if (BID_DETAIL_PAGES.has(appState.activePage)) {
    ["bids", "items", "documents", "failure_history", "bid_status_history", "bid_activity", "quotations", "quotation_items"]
      .forEach((resource) => resources.add(resource));
    if (appState.activePage === "billing") {
      ["bid_item_fulfillments", "bid_item_commitments", "bid_item_deliveries", "bid_item_invoices"]
        .forEach((resource) => resources.add(resource));
    }
  } else if (BID_LIST_PAGES.has(appState.activePage)) {
    ["bids", "items", "documents", "quotations", "quotation_items"]
      .forEach((resource) => resources.add(resource));
    if (appState.activePage === "dashboard") {
      ["bid_item_fulfillments", "bid_item_commitments", "bid_item_deliveries", "bid_item_invoices"]
        .forEach((resource) => resources.add(resource));
    }
  } else if (appState.activePage === "quotations") {
    ["quotations", "quotation_items"].forEach((resource) => resources.add(resource));
  } else if (appState.activePage === "suppliers") {
    ["suppliers", "supplier_products"].forEach((resource) => resources.add(resource));
  } else if (appState.activePage === "users") {
    ["app_users", "app_user_invitations"].forEach((resource) => resources.add(resource));
  }
  return resources;
}

function queueLiveRefresh() {
  if (!appState.authenticated || document.hidden || liveDebounce) return;
  liveDebounce = setTimeout(() => {
    liveDebounce = null;
    if (backgroundRefreshActive || blockingOperationActive) return;
    const resources = [...pendingLiveResources];
    const reconcile = liveReconciliationPending;
    pendingLiveResources.clear();
    liveReconciliationPending = false;
    void refreshInBackground({ resources, reconcile });
  }, 300);
}

function scheduleLiveRefresh(event = null) {
  if (!appState.authenticated) return;
  const resource = event?.payload?.resource || event?.resource;
  if (liveRetryTimer) {
    clearTimeout(liveRetryTimer);
    liveRetryTimer = null;
  }
  if (LIVE_RESOURCE_TABLES.has(resource)) pendingLiveResources.add(resource);
  else liveReconciliationPending = true;
  queueLiveRefresh();
}

function handleOrganizationDataChanged(event = null) {
  const payload = event?.payload || {};
  const resource = payload.resource || event?.resource;
  const bidId = payload.bidId || event?.bidId;
  const messageId = payload.messageId || event?.messageId;
  if (resource !== "bid_process_messages") {
    scheduleLiveRefresh(event);
    return;
  }
  if (bidId) bidFollowupFeature.handleIncomingMessage({ bidId });
  if (messageId) {
    void bidFollowupFeature.refreshNotifications({ notifyMessageId: messageId }).catch(() => {
      console.warn("Não foi possível atualizar as notificações de menção no chat do edital.");
    });
  }
}

function broadcastBillingDataChanged() {
  if (!chatBroadcastChannel) return;
  void chatBroadcastChannel.send({
    type: "broadcast",
    event: "organization-data-changed",
    payload: { resource: "billing" },
  }).catch(() => {});
}

function mergeLiveRows(existing, incoming, scopeField = null, scopeValue = null) {
  if (!scopeField) return incoming;
  const retained = existing.filter((row) => String(row?.[scopeField]) !== String(scopeValue));
  return [...retained, ...incoming];
}

async function liveRows(table, scopeField = null, scopeValue = null) {
  if (scopeField && (scopeValue === null || scopeValue === undefined)) return [];
  const rows = scopeField
    ? await store.getMatching(table, scopeField, scopeValue)
    : await store.getAll(table);
  return rows || [];
}

function normalizeLiveRows(resource, rows) {
  switch (resource) {
    case "bids":
      return rows.map(normalizeBidRecord).filter((bid) => !bid.deleted_at)
        .sort((a, b) => parseStoredDateTime(a.session_datetime) - parseStoredDateTime(b.session_datetime));
    case "items":
      return rows.map(normalizeItemRecord).sort((a, b) => Number(a.item_number) - Number(b.item_number));
    case "documents":
      return rows.sort((a, b) => String(a.document_type).localeCompare(String(b.document_type)));
    case "failure_history":
      return rows.map(normalizeFailureRecord).sort((a, b) => Number(a.id || 0) - Number(b.id || 0));
    case "bid_status_history":
      return rows.map(normalizeStatusHistoryRecord).sort((a, b) => String(b.changed_at).localeCompare(String(a.changed_at)));
    case "quotations":
      return rows.map(normalizeQuotationRecord).filter((quotation) => !quotation.deleted_at)
        .sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    case "quotation_items":
      return rows.map(normalizeQuotationItemRecord).sort((a, b) => Number(a.item_number || 0) - Number(b.item_number || 0));
    case "suppliers":
      return rows.map(normalizeSupplierRecord).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    case "supplier_products":
      return rows.map(normalizeSupplierProductRecord).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    default:
      return rows;
  }
}

async function fetchLiveResource(resource) {
  const page = appState.activePage;
  const bidContext = BID_DETAIL_PAGES.has(page) && appState.currentBidId;
  const quotationId = appState.currentQuotationId || currentBid()?.quotation_id || null;
  const result = (key, rows, scopeField = null, scopeValue = null) => ({ key, rows, scopeField, scopeValue });

  switch (resource) {
    case "bids": {
      if (BID_LIST_PAGES.has(page)) return result("bids", normalizeLiveRows(resource, await liveRows("bids")));
      if (bidContext) return result("bids", normalizeLiveRows(resource, await liveRows("bids", "id", appState.currentBidId)), "id", appState.currentBidId);
      return null;
    }
    case "items": {
      if (bidContext) return result("items", normalizeLiveRows(resource, await liveRows("items", "bid_id", appState.currentBidId)), "bid_id", appState.currentBidId);
      if (BID_LIST_PAGES.has(page)) return result("items", normalizeLiveRows(resource, await liveRows("items")));
      return null;
    }
    case "documents": {
      if (bidContext) return result("documents", normalizeLiveRows(resource, await liveRows("documents", "bid_id", appState.currentBidId)), "bid_id", appState.currentBidId);
      if (BID_LIST_PAGES.has(page)) return result("documents", normalizeLiveRows(resource, await liveRows("documents")));
      return null;
    }
    case "failure_history": {
      if (bidContext) return result("failureHistory", normalizeLiveRows(resource, await liveRows("failure_history", "bid_id", appState.currentBidId)), "bid_id", appState.currentBidId);
      return null;
    }
    case "bid_status_history": {
      if (bidContext) return result("statusHistory", normalizeLiveRows(resource, await liveRows("bid_status_history", "bid_id", appState.currentBidId)), "bid_id", appState.currentBidId);
      return null;
    }
    case "bid_activity": {
      if (bidContext) {
        const rows = await store.getBidActivityForBid(appState.currentBidId);
        return result("bidActivity", rows, "bid_id", appState.currentBidId);
      }
      return null;
    }
    case "quotations": {
      if (page === "quotations") return result("quotations", normalizeLiveRows(resource, await liveRows("quotations")));
      if (BID_LIST_PAGES.has(page)) return result("quotations", normalizeLiveRows(resource, await liveRows("quotations")));
      if (quotationId) return result("quotations", normalizeLiveRows(resource, await liveRows("quotations", "id", quotationId)), "id", quotationId);
      return null;
    }
    case "quotation_items": {
      if (page === "quotations" || BID_LIST_PAGES.has(page)) {
        return result("quotationItems", normalizeLiveRows(resource, await liveRows("quotation_items")));
      }
      if (quotationId) {
        return result("quotationItems", normalizeLiveRows(resource, await liveRows("quotation_items", "quotation_id", quotationId)), "quotation_id", quotationId);
      }
      return null;
    }
    case "app_users": {
      const profile = await store.getUser(appState.currentUserEmail);
      if (!profile || profile.access_revoked_at || (profile.auth_access_status && profile.auth_access_status !== "active")) {
        resetAuthenticatedView();
        setLoginMessage("Seu acesso não está mais disponível. Entre novamente ou contate o administrador.");
        return { accessRevoked: true };
      }
      if (appState.currentOrganizationId && profile.organization_id !== appState.currentOrganizationId) {
        resetAuthenticatedView();
        setLoginMessage("A organização vinculada à sua conta foi alterada. Entre novamente para continuar.");
        return { accessRevoked: true };
      }
      const signedProfile = store instanceof SupabaseStore ? (await store.addSignedAvatarUrls([profile]))[0] : profile;
      const updates = [{ profile: signedProfile }];
      if (page === "users") {
        const users = await store.getUsers();
        const signedUsers = store instanceof SupabaseStore ? await store.addSignedAvatarUrls(users) : users;
        updates.push(result("users", signedUsers));
      }
      return updates;
    }
    case "app_user_invitations": {
      if (page !== "users" || !isCurrentUserAdmin() || !(store instanceof SupabaseStore)) return null;
      const [invitations, users] = await Promise.all([store.getUserInvitations(), store.getUsers()]);
      const unfinishedEmails = new Set(invitations.filter((invitation) => invitation.status !== "completed").map((invitation) => normalizeEmail(invitation.email)));
      const usersWithAvatars = await store.addSignedAvatarUrls(users);
      const visibleUsers = usersWithAvatars.filter((user) => !unfinishedEmails.has(normalizeEmail(user.email)))
        .sort((a, b) => userDisplayName(a).localeCompare(userDisplayName(b), "pt-BR"));
      return [result("userInvitations", invitations), result("users", visibleUsers)];
    }
    case "suppliers":
      if (page === "suppliers") return result("suppliers", normalizeLiveRows(resource, await liveRows("suppliers")));
      return null;
    case "supplier_products":
      if (page === "suppliers") return result("supplierProducts", normalizeLiveRows(resource, await liveRows("supplier_products")));
      return null;
    case "user_notification_states":
      return { notificationIds: normalizeNotificationDismissalIds(await store.getDismissedNotificationIds(appState.currentUserAuthId)) };
    case "bid_item_fulfillments":
    case "bid_item_commitments":
    case "bid_item_deliveries":
    case "bid_item_invoices":
      if (page === "dashboard") return { dashboardRefresh: true };
      return page === "billing" && appState.currentBidId ? { billingRefresh: true } : null;
    default:
      return null;
  }
}

function renderLiveUpdates(resources) {
  const keys = new Set(resources);
  if (["bids", "items", "documents", "failureHistory", "statusHistory", "bidActivity", "quotations", "quotationItems"].some((key) => keys.has(key))) {
    renderBids();
    renderDetails();
    renderQuotations();
  }
  if ((keys.has("suppliers") || keys.has("supplierProducts")) && appState.activePage === "suppliers") renderSuppliers();
  if (appState.activePage === "billing" && ["bids", "items", "quotations", "quotationItems"].some((key) => keys.has(key))) {
    void billingFeature.refresh().catch((error) => showToast(error.message, "error"));
  }
  if (appState.activePage === "dashboard" && ["bids", "items", "quotations", "quotationItems", "bid_item_invoices"].some((key) => keys.has(key))) dashboardFeature.refresh();
  if (keys.has("users") || keys.has("userInvitations")) {
    updateCurrentUserProfile();
    if (appState.activePage === "userProfile") updateUserProfileAccessActions();
    renderUsers();
  }
  updateNotificationsIndicator();
  if (!refs.notificationsMenu.classList.contains("hidden")) setNotificationsMenuOpen(true);
}

async function refreshInBackground({ resources = null, reconcile = false } = {}) {
  if (!appState.authenticated || document.hidden || blockingOperationActive || backgroundRefreshActive) return;
  const epoch = sessionEpoch;
  const currentDataRequest = dataRequest;
  const requested = new Set(resources || []);
  if (reconcile || resources === null) visibleRealtimeResources().forEach((resource) => requested.add(resource));
  for (const resource of requested) {
    if (!LIVE_RESOURCE_TABLES.has(resource)) requested.delete(resource);
  }
  if (!requested.size) return;
  backgroundRefreshActive = true;
  try {
    const updates = [];
    if (requested.has("bids")) {
      const bidUpdate = await fetchLiveResource("bids");
      if (bidUpdate?.accessRevoked) return;
      if (bidUpdate) updates.push(...(Array.isArray(bidUpdate) ? bidUpdate : [bidUpdate]));
    }
    const remaining = [...requested].filter((resource) => resource !== "bids");
    const fetched = await Promise.all(remaining.map((resource) => fetchLiveResource(resource)));
    for (const update of fetched.flatMap((entry) => entry ? (Array.isArray(entry) ? entry : [entry]) : [])) updates.push(update);
    if (epoch !== sessionEpoch || currentDataRequest !== dataRequest || !appState.authenticated) return;

    const previousSelection = selectedDataSignature(appState);
    const changedKeys = new Set();
    let billingRefreshRequested = false;
    let dashboardRefreshRequested = false;
    for (const update of updates) {
      if (update.profile) {
        const profile = update.profile;
        const profileIndex = appState.users.findIndex((user) => normalizeEmail(user.email) === normalizeEmail(profile.email));
        const previousProfile = profileIndex >= 0 ? JSON.stringify(appState.users[profileIndex]) : null;
        if (profileIndex >= 0) appState.users[profileIndex] = { ...appState.users[profileIndex], ...profile };
        else appState.users.push(profile);
        if (previousProfile !== JSON.stringify(profile)) changedKeys.add("users");
        appState.currentUserRole = normalizeUserRole(profile.role);
        appState.currentOrganizationId = profile.organization_id || appState.currentOrganizationId;
        appState.currentOrganizationName = profile.organization?.name || appState.currentOrganizationName;
        appState.currentOrganizationCnpj = profile.organization?.cnpj || appState.currentOrganizationCnpj;
        updateCurrentUserProfile();
      } else if (update.notificationIds) {
        if (dataSignature(appState.dismissedNotificationIds.map((id) => ({ id })))
          !== dataSignature(update.notificationIds.map((id) => ({ id })))) changedKeys.add("dismissedNotificationIds");
        appState.dismissedNotificationIds = update.notificationIds;
      } else if (update.billingRefresh) {
        billingRefreshRequested = true;
      } else if (update.dashboardRefresh) {
        dashboardRefreshRequested = true;
      } else {
        const previousRows = appState[update.key] || [];
        const nextRows = mergeLiveRows(previousRows, update.rows, update.scopeField, update.scopeValue);
        if (dataSignature(previousRows) !== dataSignature(nextRows)) changedKeys.add(update.key);
        appState[update.key] = nextRows;
      }
    }
    const unfinishedInvitationEmails = new Set(appState.userInvitations
      .filter((invitation) => invitation.status !== "completed")
      .map((invitation) => normalizeEmail(invitation.email)));
    appState.users = appState.users.filter((user) => !unfinishedInvitationEmails.has(normalizeEmail(user.email)));
    if (previousSelection !== selectedDataSignature(appState)) {
      setSyncNotice("O registro aberto foi alterado ou excluído em outra sessão. Seu formulário foi preservado. Reabra o registro pela lista para conferir a versão atual antes de salvar.");
    }
    if (epoch === sessionEpoch && appState.authenticated && changedKeys.size) {
      renderLiveUpdates([...changedKeys].filter((key) => key !== "dismissedNotificationIds"));
      if (changedKeys.has("users")) {
        const authorizedPage = resolveAuthorizedPage(appState.activePage);
        if (authorizedPage !== appState.activePage) setPage(authorizedPage, { history: "none" });
      }
    }
    if (billingRefreshRequested && epoch === sessionEpoch && appState.authenticated && appState.activePage === "billing") {
      await billingFeature.refresh();
    }
    if (dashboardRefreshRequested && epoch === sessionEpoch && appState.authenticated && appState.activePage === "dashboard") dashboardFeature.refresh();
  } catch (error) {
    // A temporary connectivity failure keeps the current data and form drafts in place.
    console.warn("Não foi possível atualizar os dados em tempo real. A conexão tentará novamente.");
    requested.forEach((resource) => pendingLiveResources.add(resource));
    if (!liveRetryTimer) {
      liveRetryTimer = setTimeout(() => {
        liveRetryTimer = null;
        queueLiveRefresh();
      }, 10_000);
    }
  } finally {
    if (epoch === sessionEpoch) backgroundRefreshActive = false;
    if ((pendingLiveResources.size || liveReconciliationPending) && !liveRetryTimer) queueLiveRefresh();
  }
}

async function startLiveUpdates() {
  stopLiveUpdates();
  if (!store.requiresAuthenticationBeforeData) return;
  const request = ++liveSubscriptionRequest;
  const client = store.client;
  const organizationId = appState.currentOrganizationId;
  const epoch = sessionEpoch;
  const userId = appState.currentUserAuthId;
  const current = () => request === liveSubscriptionRequest && epoch === sessionEpoch
    && organizationId === appState.currentOrganizationId && userId === appState.currentUserAuthId;
  void organizationChat.startUnreadTracking();
  try {
    await client.realtime.setAuth();
  } catch (error) {
    console.warn("Não foi possível atualizar a autorização dos canais Realtime.", error);
  }
  if (
    request !== liveSubscriptionRequest
    || client !== store.client
    || epoch !== sessionEpoch
    || !appState.authenticated
    || organizationId !== appState.currentOrganizationId
  ) return;
  organizationDocumentAlertsTimer = setInterval(() => {
    if (!document.hidden) void refreshOrganizationDocumentAlerts();
  }, 5 * 60 * 1000);
  // Postgres Changes remains dedicated to chat; application data uses the private org Broadcast below.
  liveChannel = client.channel("gll-data-updates", { config: { broadcast: { self: false } } })
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "organization_messages",
      filter: `organization_id=eq.${appState.currentOrganizationId}`,
    }, (event) => { if (current()) organizationChat.handleIncomingMessage(event); })
    .subscribe((status, error) => {
      if (!current()) return;
      if (status === "SUBSCRIBED") {
        scheduleLiveRefresh();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn("A conexão Realtime do GLL falhou.", status, error);
      }
    });
  if (organizationId) {
    chatBroadcastChannel = client.channel(`organization:${organizationId}`, {
      config: { private: true, broadcast: { self: false } },
    })
      .on("broadcast", { event: "organization-data-changed" }, (event) => { if (current()) handleOrganizationDataChanged(event); })
      .on("broadcast", { event: "organization-message-inserted" }, (event) => { if (current()) organizationChat.handleIncomingMessage(event); })
      .subscribe((status, error) => {
        if (!current()) return;
        if (status === "SUBSCRIBED") {
          void reconcileMessages();
          void verifyCurrentUserAccess().catch(() => {});
          scheduleLiveRefresh();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.warn("A conexão Realtime das mensagens da organização falhou.", status, error);
        }
      });
  }
  if (organizationId && userId) {
    mentionBroadcastChannel = client.channel(`organization:${organizationId}:user:${userId}`, {
      config: { private: true },
    }).on("broadcast", { event: "bid-message-mentioned" }, (event) => {
      if (!current()) return;
      void bidFollowupFeature.refreshNotifications({ notifyMessageId: event?.payload?.messageId })
        .catch(() => console.warn("Falha ao recuperar menção; a reconciliação tentará novamente."));
    }).subscribe((status) => {
      if (!current()) return;
      if (status === "SUBSCRIBED") void reconcileMessages();
      else if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)) {
        console.warn("Canal de menções indisponível; recuperação periódica ativa.");
        void reconcileMessages();
      }
    });
  }
  messageReconcileTimer = setInterval(() => { void reconcileMessages(); }, 30_000);
  void reconcileMessages();
  window.addEventListener("online", handleMessageVisibility);
  document.addEventListener("visibilitychange", handleMessageVisibility);
  window.addEventListener("online", scheduleLiveRefresh);
  window.addEventListener("focus", handleLiveFocus);
  document.addEventListener("visibilitychange", handleLiveVisibility);
}

function stopLiveUpdates() {
  liveSubscriptionRequest += 1;
  clearTimeout(liveDebounce);
  clearTimeout(liveRetryTimer);
  liveDebounce = null;
  liveRetryTimer = null;
  pendingLiveResources.clear();
  liveReconciliationPending = false;
  backgroundRefreshActive = false;
  if (liveChannel) void store.client.removeChannel(liveChannel);
  liveChannel = null;
  if (organizationDocumentAlertsTimer) clearInterval(organizationDocumentAlertsTimer);
  organizationDocumentAlertsTimer = null;
  if (chatBroadcastChannel) void store.client.removeChannel(chatBroadcastChannel);
  chatBroadcastChannel = null;
  organizationChat.stopUnreadTracking();
  if (mentionBroadcastChannel) void store.client.removeChannel(mentionBroadcastChannel);
  mentionBroadcastChannel = null;
  clearInterval(messageReconcileTimer);
  messageReconcileTimer = null;
  messageReconcileFlight = null;
  messageReconcilePending = false;
  window.removeEventListener("online", handleMessageVisibility);
  document.removeEventListener("visibilitychange", handleMessageVisibility);
  window.removeEventListener("online", scheduleLiveRefresh);
  window.removeEventListener("focus", handleLiveFocus);
  document.removeEventListener("visibilitychange", handleLiveVisibility);
}

async function reloadData({ background = false, initialAccessVerified = false } = {}) {
  const epoch = sessionEpoch;
  const request = ++dataRequest;
  void refreshOrganizationDocumentAlerts();
  const rows = await Promise.all([
    store.getAll("bids"), store.getAll("items"), store.getAll("documents"),
    store.getAll("failure_history"), store.getAll("quotations"), store.getAll("quotation_items"),
    store.getUsers(), store.getAll("suppliers"), store.getAll("supplier_products"), store.getAll("bid_status_history"), store.getBidActivity(),
    store.getDismissedNotificationIds(appState.currentUserAuthId),
    store instanceof SupabaseStore && isCurrentUserAdmin()
      ? store.getUserInvitations().catch(() => {
        console.warn("Não foi possível atualizar a lista de convites; a tentativa poderá ser repetida.");
        return appState.userInvitations;
      })
      : Promise.resolve([]),
  ]);
  // Discard stale responses after logout, another login, or a newer refresh.
  if (epoch !== sessionEpoch || request !== dataRequest || !appState.authenticated) return;
  if (background && blockingOperationActive) return;
  const next = {};
  next.bids = rows[0]
    .map(normalizeBidRecord)
    .filter((bid) => !bid.deleted_at)
    .sort((a, b) => parseStoredDateTime(a.session_datetime) - parseStoredDateTime(b.session_datetime));
  const visibleBidIds = new Set(next.bids.map((bid) => bid.id));
  next.items = rows[1]
    .map(normalizeItemRecord)
    .filter((item) => visibleBidIds.has(item.bid_id))
    .sort((a, b) => Number(a.item_number) - Number(b.item_number));
  next.documents = rows[2]
    .filter((documentRow) => visibleBidIds.has(documentRow.bid_id))
    .sort((a, b) => String(a.document_type).localeCompare(String(b.document_type)));
  next.failureHistory = rows[3]
    .map(normalizeFailureRecord)
    .filter((failure) => visibleBidIds.has(failure.bid_id))
    .sort((a, b) => Number(a.id || 0) - Number(b.id || 0));
  next.statusHistory = (rows[9] || [])
    .map(normalizeStatusHistoryRecord)
    .filter((entry) => visibleBidIds.has(entry.bid_id))
    .sort((a, b) => String(b.changed_at).localeCompare(String(a.changed_at)));
  next.bidActivity = (rows[10] || []).filter((entry) => visibleBidIds.has(entry.bid_id));
  next.quotations = rows[4]
    .map(normalizeQuotationRecord)
    .filter((quotation) => !quotation.deleted_at)
    .sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
  next.quotationItems = rows[5]
    .map(normalizeQuotationItemRecord)
    .sort((a, b) => Number(a.item_number || 0) - Number(b.item_number || 0));
  next.suppliers = rows[7].map(normalizeSupplierRecord).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  next.supplierProducts = (rows[8] || []).map(normalizeSupplierProductRecord).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  next.userInvitations = rows[12] || [];
  const unfinishedInvitationEmails = new Set(next.userInvitations
    .filter((invitation) => invitation.status !== "completed")
    .map((invitation) => normalizeEmail(invitation.email)));
  next.users = rows[6]
    .filter((user) => !unfinishedInvitationEmails.has(normalizeEmail(user.email)))
    .sort((a, b) => userDisplayName(a).localeCompare(userDisplayName(b), "pt-BR"));
  next.dismissedNotificationIds = normalizeNotificationDismissalIds(rows[11]);
  if (
    store.requiresAuthenticationBeforeData
    && !initialAccessVerified
    && !next.users.some((user) => normalizeEmail(user.email) === normalizeEmail(appState.currentUserEmail))
  ) {
    resetAuthenticatedView();
    setLoginMessage("Seu acesso não está mais disponível. Entre novamente ou contate o administrador.");
    return;
  }
  if (store instanceof SupabaseStore) next.users = await store.addSignedAvatarUrls(next.users);
  if (epoch !== sessionEpoch || request !== dataRequest || !appState.authenticated) return;
  const changed = DATA_KEYS.some((key) => dataSignature(appState[key]) !== dataSignature(next[key]));
  const notificationStateChanged = dataSignature(appState.dismissedNotificationIds) !== dataSignature(next.dismissedNotificationIds);
  if (background && !changed) {
    if (!notificationStateChanged) return;
    appState.dismissedNotificationIds = next.dismissedNotificationIds;
    updateNotificationsIndicator();
    if (!refs.notificationsMenu.classList.contains("hidden")) setNotificationsMenuOpen(true);
    return;
  }
  if (background && selectedDataSignature(appState) !== selectedDataSignature(next)) {
    setSyncNotice("O registro aberto foi alterado ou excluído em outra sessão. Seu formulário foi preservado. Reabra o registro pela lista para conferir a versão atual antes de salvar.");
  }
  Object.assign(appState, next);
  void bidFollowupFeature.refreshNotifications().catch(() => {
    console.warn("Não foi possível atualizar as notificações de menção no chat dos editais.");
  });
  updateNotificationsIndicator();
  if (!refs.notificationsMenu.classList.contains("hidden")) setNotificationsMenuOpen(true);
  updateCurrentUserProfile();
  if (appState.activePage === "userProfile") updateUserProfileAccessActions();
  renderBids();
  renderDetails();
  renderQuotations();
  renderSuppliers();
  renderUsers();
  if (appState.activePage === "billing") {
    void billingFeature.refresh().catch((error) => showToast(error.message, "error"));
  }
  if (appState.activePage === "dashboard") dashboardFeature.refresh();
  if (!background && changed && liveChannel) {
    void liveChannel.send({ type: "broadcast", event: "data-changed", payload: {} }).catch(() => {});
  }
}

function readNavigationRoute() {
  const params = new URLSearchParams(window.location.search);
  const pageName = params.get("page");
  const isKnownPage = pageName === null || Object.prototype.hasOwnProperty.call(ROUTE_PAGE_NAMES, pageName);
  const page = ROUTE_PAGE_NAMES[pageName] || "home";
  return {
    page,
    isKnownPage,
    bidId: params.get("licitacao"),
    quotationId: params.get("orcamento"),
    profileUserId: params.get("usuario"),
    createProfile: params.get("novo") === "1",
  };
}

function writeNavigationRoute(page, mode = "push") {
  if (mode === "none" || !appState.authenticated) return;
  const params = new URLSearchParams(window.location.search);
  params.set("page", PAGE_ROUTE_NAMES[page] || PAGE_ROUTE_NAMES.home);
  if (["items", "documents", "history", "billing", "failures"].includes(page) && appState.currentBidId) {
    params.set("licitacao", appState.currentBidId);
  } else {
    params.delete("licitacao");
  }
  if (page === "quotations" && appState.currentQuotationId) {
    params.set("orcamento", String(appState.currentQuotationId));
  } else {
    params.delete("orcamento");
  }
  if (page === "userProfile") {
    if (refs.userCreateForm.dataset.mode === "create") {
      params.set("novo", "1");
      params.delete("usuario");
    } else {
      params.delete("novo");
      const targetId = refs.userCreateForm.dataset.targetAuthUserId;
      if (targetId && targetId !== appState.currentUserAuthId) params.set("usuario", targetId);
      else params.delete("usuario");
    }
  } else {
    params.delete("novo");
    params.delete("usuario");
  }
  const nextUrl = `${window.location.pathname}?${params.toString()}${window.location.hash}`;
  const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (nextUrl === currentUrl) return;
  window.history[mode === "replace" ? "replaceState" : "pushState"]({}, "", nextUrl);
}

function applyNavigationRoute(options = {}) {
  const route = readNavigationRoute();
  let routePage = route.page;
  let routeIsValid = route.isKnownPage;
  if (["items", "documents", "history", "billing", "failures"].includes(route.page)) {
    const bid = appState.bids.find((row) => row.id === route.bidId);
    if (!bid) routeIsValid = false;
    else {
      loadBid(bid.id, { history: "none" });
      if (route.page === "billing" && !shouldShowBilling(bid)) routePage = "items";
    }
  } else if (route.page === "quotations" && route.quotationId) {
    const quotation = appState.quotations.find((row) => Number(row.id) === Number(route.quotationId));
    if (quotation) loadQuotation(quotation.id, { history: "none", scroll: false });
    else routeIsValid = false;
  } else if (route.page === "userProfile") {
    userProfileReturnPage = isCurrentUserAdmin() ? "users" : "home";
    userProfileReturnFocusTarget = null;
    if (route.createProfile && isCurrentUserAdmin()) {
      setUserFormMode("create");
    } else if (!route.createProfile) {
      const targetId = route.profileUserId || appState.currentUserAuthId;
      const user = appState.users.find((candidate) => candidate.auth_user_id === targetId);
      if (canEditUserProfile(user)) setUserFormMode("edit", user);
      else routeIsValid = false;
    } else routeIsValid = false;
  }
  setPage(routeIsValid ? routePage : "home", { history: "none" });
  if (options.replaceInvalid || !routeIsValid || routePage !== route.page) writeNavigationRoute(appState.activePage, "replace");
}

function setPage(page, options = {}) {
  const detailPages = ["items", "documents", "history", "billing", "failures"];
  const declarationPages = ["declarations", "declarationLibrary", "declarationSettings", "declarationHistory"];
  page = resolveAuthorizedPage(page);
  if (detailPages.includes(page) && !appState.currentBidId) {
    page = "home";
  }
  if (page === "failures" && !shouldShowFailureHistory()) {
    page = appState.currentBidId ? "items" : "home";
  }
  if (page === "billing" && !shouldShowBilling()) {
    page = appState.currentBidId ? "items" : "home";
  }
  if (appState.activePage === "commercialProposals" && page !== "commercialProposals" && !options.skipCommercialProposalDiscardCheck) {
    const targetPage = page;
    commercialProposalsFeature.requestDiscardChanges(
      () => setPage(targetPage, {
        ...options,
        skipCommercialProposalDiscardCheck: true,
      }),
      options.history === "none" ? () => writeNavigationRoute(appState.activePage, "replace") : undefined,
    );
    return;
  }
  appState.activePage = page;
  if (page === "companyData") {
    appState.settingsNavigationExpanded = true;
  }
  placeQuotationEditor(page);
  const showUsers = page === "users";
  const showUserProfile = page === "userProfile";
  const showCompanyData = page === "companyData";
  const showOrganizationDocuments = page === "organizationDocuments";
  const showDesignSystem = page === "designSystem";
  const showSuppliers = page === "suppliers";
  const showDeclarations = declarationPages.includes(page);
  const showCommercialProposals = page === "commercialProposals";
  const showCashflow = page === "cashflow";
  const showRadarSearch = page === "radarSearch";
  $("suppliersPage").classList.toggle("hidden", !showSuppliers);
  refs.declarationsPage.classList.toggle("hidden", !showDeclarations);
  refs.commercialProposalsPage.classList.toggle("hidden", !showCommercialProposals);
  const showQuotations = page === "quotations";
  const showHome = page === "home";
  const showDashboard = page === "dashboard";
  const showCatalog = page === "bids";
  const showEditor = page === "edit";
  const showDetail = detailPages.includes(page);
  refs.bidsPage.classList.toggle("hidden", showUsers || showUserProfile || showCompanyData || showOrganizationDocuments || showDesignSystem || showQuotations || showSuppliers || showDeclarations || showCommercialProposals || showRadarSearch || showCashflow);
  refs.cashflowPage.classList.toggle("hidden", !showCashflow);
  refs.radarSearchPage.classList.toggle("hidden", !showRadarSearch);
  refs.usersPage.classList.toggle("hidden", !showUsers);
  refs.userProfilePage.classList.toggle("hidden", !showUserProfile);
  refs.companyDataPage.classList.toggle("hidden", !showCompanyData);
  refs.organizationDocumentsPage.classList.toggle("hidden", !showOrganizationDocuments);
  refs.designSystemPage.classList.toggle("hidden", !showDesignSystem);
  refs.quotationsPage.classList.toggle("hidden", !showQuotations);
  refs.homePage.classList.toggle("hidden", !showHome);
  refs.dashboardPage.classList.toggle("hidden", !showDashboard);
  refs.bidCatalogPage.classList.toggle("hidden", !showCatalog);
  refs.bidForm.classList.toggle("hidden", !showEditor && !showDetail);
  refs.bidWorkspaceHeader.classList.toggle("hidden", !showEditor && !showDetail);
  refs.metricsSection.classList.toggle("hidden", page !== "items");
  refs.detailsArea.classList.toggle("hidden", !showDetail);
  refs.itemsPanel.classList.toggle("hidden", page !== "items");
  refs.documentsPanel.classList.toggle("hidden", page !== "documents");
  refs.bidHistoryPanel.classList.toggle("hidden", page !== "history");
  refs.billingPanel.classList.toggle("hidden", page !== "billing");
  refs.failuresPanel.classList.toggle("hidden", page !== "failures");
  refs.appView.classList.toggle("users-active", showUsers || showUserProfile || showCompanyData || showOrganizationDocuments || showDesignSystem || showQuotations || showSuppliers || showDeclarations || showCommercialProposals || showRadarSearch || showCashflow);
  refs.itemsTabButton.classList.toggle("active", page === "items");
  refs.documentsTabButton.classList.toggle("active", page === "documents");
  refs.bidHistoryTabButton.classList.toggle("active", page === "history");
  refs.itemsTabButton.setAttribute("aria-selected", String(page === "items"));
  refs.documentsTabButton.setAttribute("aria-selected", String(page === "documents"));
  refs.bidHistoryTabButton.setAttribute("aria-selected", String(page === "history"));
  refs.billingTabButton.classList.toggle("active", page === "billing");
  refs.billingTabButton.setAttribute("aria-selected", String(page === "billing"));
  refs.billingTabButton.classList.toggle("hidden", !shouldShowBilling());
  refs.failuresTabButton.classList.toggle("active", page === "failures");
  refs.failuresTabButton.setAttribute("aria-selected", String(page === "failures"));
  refs.failuresTabButton.classList.toggle("hidden", !shouldShowFailureHistory());
  const primaryPage = showOrganizationDocuments ? "organizationDocuments" : showRadarSearch ? "radarSearch" : showCashflow ? "cashflow" : showCommercialProposals ? "commercialProposals" : showDeclarations ? "declarations" : showSuppliers ? "suppliers" : showUsers || (showUserProfile && isCurrentUserAdmin()) ? "users" : showCompanyData || showDesignSystem ? "settings" : showQuotations ? "quotations" : showDashboard ? "dashboard" : showHome || showUserProfile ? "home" : "bids";
  const activeNavigationPage = ["companyData", "designSystem"].includes(page) ? page : primaryPage;
  renderBreadcrumb(page);
  document.querySelectorAll("[data-navigation-page]").forEach((button) => {
    button.classList.toggle("active", button.dataset.navigationPage === activeNavigationPage);
  });
  updateSettingsNavigation();
  refs.appView.classList.remove("mobile-nav-open");
  updateMainNavigationState();
  updateBidWorkspaceHeader();
  updateSidebarVisibility();
  if (showUsers) renderUsers();
  if (showQuotations) renderQuotations();
  if (page === "items") renderBidQuotationWorkspace();
  if (page !== "billing") billingFeature.hide();
  if (!showCashflow) cashflowFeature.hide();
  if (page === "billing") void billingFeature.showPage().catch((error) => showToast(error.message, "error"));
  if (showCashflow) void cashflowFeature.showPage().catch((error) => showToast(error.message, "error"));
  if (page !== "dashboard") dashboardFeature.hide();
  if (page === "dashboard") dashboardFeature.showPage();
  if (showSuppliers) renderSuppliers();
  if (showDeclarations) void declarationsFeature.showPage(page).catch((error) => showToast(error.message, "error"));
  if (showCommercialProposals) void commercialProposalsFeature.showPage().catch((error) => showToast(error.message, "error"));
  if (showCompanyData) void companyDataFeature.showPage().catch((error) => showToast(error.message, "error"));
  if (showOrganizationDocuments) void organizationDocumentsFeature.showPage();
  if (showRadarSearch) void radarSearchFeature.showPage().catch((error) => showToast(error.message, "error"));
  if (showDesignSystem) window.GLLDesignSystem?.mountCatalog(refs.designSystemCatalog);
  writeNavigationRoute(page, options.history || "push");
  if (page === "history") void loadBidHistoryPage(bidHistoryState.page);
  if (liveChannel || chatBroadcastChannel) scheduleLiveRefresh();
}

const BID_HISTORY_FIELD_LABELS = Object.freeze({
  bid_object: "Objeto",
  session_datetime: "Data e hora da sessão",
  proposal_deadline: "Prazo para envio de propostas",
  delivery_place: "Local de entrega",
  public_session_link: "Link da sessão pública",
  bid_type: "Modalidade",
  has_guarantee_deposit: "Garantia de proposta",
  quotation_id: "Orçamento vinculado",
});

const CASHFLOW_ACTIVITY_SUMMARIES = Object.freeze({
  "Recebimento registrado": "registrou um recebimento no Fluxo de Caixa",
  "Recebimento estornado": "estornou um recebimento no Fluxo de Caixa",
  "Despesa registrada": "registrou uma despesa no Fluxo de Caixa",
  "Reembolso pago": "registrou o pagamento de um reembolso no Fluxo de Caixa",
  "Reembolso recebido": "registrou o recebimento de um reembolso no Fluxo de Caixa",
  "Retirada de lucro registrada": "registrou uma retirada de lucro no Fluxo de Caixa",
  "Configurações financeiras atualizadas": "atualizou as configurações financeiras no Fluxo de Caixa",
  "Participante financeiro cadastrado": "cadastrou um participante financeiro no Fluxo de Caixa",
  "Participante financeiro atualizado": "atualizou um participante financeiro no Fluxo de Caixa",
  "Operação financeira registrada": "registrou uma operação financeira no Fluxo de Caixa",
});

function cashflowActivitySummary(detail) {
  return CASHFLOW_ACTIVITY_SUMMARIES[String(detail || "")]
    || CASHFLOW_ACTIVITY_SUMMARIES["Operação financeira registrada"];
}

const BID_HISTORY_ENTITY_ACTIONS = Object.freeze({
  failure_history: {
    created: "registrou uma ocorrência de falha.",
    updated: "atualizou o registro de falha.",
    deleted: "removeu um registro de falha.",
  },
  budget_models: {
    created: "criou um modelo de orçamento.",
    updated: "editou o modelo de orçamento.",
    deleted: "removeu o modelo de orçamento.",
  },
  budget_rows: {
    created: "adicionou uma linha ao modelo de orçamento.",
    updated: "editou uma linha do modelo de orçamento.",
    deleted: "removeu uma linha do modelo de orçamento.",
  },
  quotations: {
    created: "criou um orçamento vinculado ao edital.",
    updated: "editou o orçamento vinculado ao edital.",
    deleted: "removeu o orçamento vinculado ao edital.",
  },
  commercial_proposals: {
    created: "criou uma proposta comercial para o edital.",
    updated: "editou a proposta comercial do edital.",
    deleted: "removeu a proposta comercial do edital.",
  },
  commercial_proposal_items: {
    created: "adicionou um item à proposta comercial.",
    updated: "editou um item da proposta comercial.",
    deleted: "removeu um item da proposta comercial.",
  },
  commercial_proposal_columns: {
    created: "adicionou uma coluna à proposta comercial.",
    updated: "editou uma coluna da proposta comercial.",
    deleted: "removeu uma coluna da proposta comercial.",
  },
  commercial_proposal_custom_values: {
    created: "preencheu um campo personalizado da proposta comercial.",
    updated: "alterou um campo personalizado da proposta comercial.",
    deleted: "removeu um campo personalizado da proposta comercial.",
  },
  commercial_proposal_sections: {
    created: "adicionou uma seção à proposta comercial.",
    updated: "editou uma seção da proposta comercial.",
    deleted: "removeu uma seção da proposta comercial.",
  },
  commercial_proposal_generations: {
    created: "gerou um documento da proposta comercial.",
    updated: "atualizou o registro de geração da proposta comercial.",
    deleted: "removeu um registro de geração da proposta comercial.",
  },
  commercial_proposal_price_history: {
    created: "registrou uma alteração de preço na proposta comercial.",
    updated: "atualizou um registro do histórico de preços da proposta comercial.",
    deleted: "removeu um registro do histórico de preços da proposta comercial.",
  },
  commercial_proposal_custom_columns: {
    created: "criou uma coluna personalizada da proposta comercial.",
    updated: "editou uma coluna personalizada da proposta comercial.",
    deleted: "removeu uma coluna personalizada da proposta comercial.",
  },
  bid_item_fulfillments: {
    created: "registrou o acompanhamento de fornecimento de um item do edital.",
    updated: "atualizou o acompanhamento de fornecimento de um item do edital.",
    deleted: "removeu o acompanhamento de fornecimento de um item do edital.",
  },
  bid_item_commitments: {
    created: "registrou um compromisso de fornecimento de um item do edital.",
    updated: "atualizou um compromisso de fornecimento de um item do edital.",
    deleted: "removeu um compromisso de fornecimento de um item do edital.",
  },
  bid_item_deliveries: {
    created: "registrou uma entrega de item vinculada ao edital.",
    updated: "atualizou uma entrega de item vinculada ao edital.",
    deleted: "removeu uma entrega de item vinculada ao edital.",
  },
  bid_item_invoices: {
    created: "registrou uma nota fiscal vinculada a um item do edital.",
    updated: "atualizou uma nota fiscal vinculada a um item do edital.",
    deleted: "removeu uma nota fiscal vinculada a um item do edital.",
  },
  declaration_documents: {
    created: "gerou uma declaração vinculada ao edital.",
    updated: "atualizou uma declaração vinculada ao edital.",
    deleted: "removeu uma declaração vinculada ao edital.",
  },
  declaration_templates: {
    created: "adicionou um modelo de declaração à biblioteca.",
    updated: "editou um modelo de declaração da biblioteca.",
    deleted: "removeu um modelo de declaração da biblioteca.",
  },
  radar_importacoes: {
    created: "vinculou uma importação do Radar ao edital.",
    updated: "atualizou o vínculo de importação do Radar com o edital.",
    deleted: "removeu o vínculo de importação do Radar com o edital.",
  },
});

function bidHistoryEntityPresentation(event) {
  const operation = event.operation || ({
    entity_created: "created",
    entity_updated: "updated",
    entity_deleted: "deleted",
  }[event.event_type]);
  const summary = BID_HISTORY_ENTITY_ACTIONS[String(event.entity_type || "")]?.[operation];
  if (!summary) return null;

  if (operation === "created") return { kind: "create", icon: "document", summary, detail: "" };
  if (operation === "updated") return { kind: "edit", icon: "pencil", summary, detail: "" };
  return { kind: "neutral", icon: "document", summary, detail: "" };
}

function bidHistoryFieldValue(change) {
  if (!change || typeof change !== "object" || change.redacted) return "";
  return change.new ?? change.old ?? "";
}

function bidHistoryItemNumber(event) {
  const fields = event.changed_fields && typeof event.changed_fields === "object" ? event.changed_fields : {};
  return String(bidHistoryFieldValue(fields.item_number) || event.detail || "").trim();
}

function bidHistoryItemDetail(event) {
  const fields = event.changed_fields && typeof event.changed_fields === "object" ? event.changed_fields : {};
  const number = bidHistoryItemNumber(event);
  let name = String(bidHistoryFieldValue(fields.name) || "").trim();
  if (!name && number) {
    const numericNumber = Number(number);
    const item = appState.items.find((candidate) => candidate.bid_id === appState.currentBidId
      && (String(candidate.item_number) === number || (Number.isFinite(numericNumber) && Number(candidate.item_number) === numericNumber)));
    name = String(item?.name || "").trim();
  }
  const label = number ? `Item: ${number}` : "";
  return [label, name].filter(Boolean).join(" — ");
}

function bidHistoryChangedFields(event) {
  const fields = event.changed_fields && typeof event.changed_fields === "object" ? event.changed_fields : {};
  const labels = Object.keys(fields)
    .filter((field) => field !== "status")
    .map((field) => BID_HISTORY_FIELD_LABELS[field])
    .filter(Boolean);
  return labels.length ? `Campos alterados: ${[...new Set(labels)].join(", ")}` : "";
}

function bidHistoryPresentation(event) {
  const entity = String(event.entity_type || "");
  const itemDetail = ["items", "quotation_items"].includes(entity) ? bidHistoryItemDetail(event) : "";
  switch (event.event_type) {
    case "bid_created":
      return { kind: "create", icon: "document", summary: "criou o edital.", detail: "" };
    case "bid_updated":
      return { kind: "edit", icon: "pencil", summary: "editou as informações do edital.", detail: bidHistoryChangedFields(event) };
    case "bid_deleted":
      return { kind: "neutral", icon: "document", summary: "removeu o edital.", detail: "" };
    case "cashflow_activity":
      return { kind: "create", icon: "document", summary: `${cashflowActivitySummary(event.detail)} do edital.`, detail: "" };
    case "status_changed":
      return {
        kind: "status",
        icon: "arrowsLeftRight",
        summary: `alterou o status do edital de ${BID_STATUS_LABELS[event.previous_value] || event.previous_value || "—"} para ${BID_STATUS_LABELS[event.next_value] || event.next_value || "—"}.`,
        detail: "",
      };
    case "item_won":
      return { kind: "item", icon: "package", summary: `marcou ${bidHistoryItemNumber(event) ? `o item ${bidHistoryItemNumber(event)}` : "um item"} como vencido.`, detail: itemDetail };
    case "item_unwon":
      return { kind: "item", icon: "package", summary: `removeu a marcação de vencido ${bidHistoryItemNumber(event) ? `do item ${bidHistoryItemNumber(event)}` : "de um item"}.`, detail: itemDetail };
    case "file_added":
      return { kind: "document", icon: "fileText", summary: "anexou um novo documento.", detail: "" };
    case "file_removed":
      return { kind: "document", icon: "fileText", summary: "removeu um documento.", detail: "" };
    case "file_updated":
      return { kind: "document", icon: "fileText", summary: "atualizou um documento.", detail: "" };
    case "quotation_item_added":
      return { kind: "new-item", icon: "add", summary: "cadastrou um novo item do orçamento.", detail: itemDetail };
    case "quotation_item_updated":
      return { kind: "edit", icon: "pencil", summary: "editou as informações de um item do orçamento.", detail: itemDetail };
    case "quotation_item_removed":
      return { kind: "item", icon: "package", summary: "removeu um item do orçamento.", detail: itemDetail };
    case "entity_created":
      if (entity === "items") return { kind: "new-item", icon: "add", summary: "cadastrou um novo item.", detail: itemDetail };
      if (entity === "documents") return { kind: "document", icon: "fileText", summary: "cadastrou uma documentação.", detail: "" };
      return bidHistoryEntityPresentation(event) || { kind: "create", icon: "document", summary: "registrou uma nova informação relacionada ao edital.", detail: "" };
    case "entity_updated":
      if (entity === "items") return { kind: "edit", icon: "pencil", summary: "editou as informações de um item.", detail: itemDetail };
      if (entity === "bids") return { kind: "edit", icon: "pencil", summary: "editou as informações do edital.", detail: bidHistoryChangedFields(event) };
      if (entity === "documents") return { kind: "document", icon: "fileText", summary: "editou uma documentação.", detail: "" };
      return bidHistoryEntityPresentation(event) || { kind: "edit", icon: "pencil", summary: "editou informações relacionadas ao edital.", detail: "" };
    case "entity_deleted":
      if (entity === "items") return { kind: "item", icon: "package", summary: "removeu um item.", detail: itemDetail };
      if (entity === "documents") return { kind: "document", icon: "fileText", summary: "removeu uma documentação.", detail: "" };
      return bidHistoryEntityPresentation(event) || { kind: "neutral", icon: "document", summary: "removeu informações relacionadas ao edital.", detail: "" };
    default:
      return { kind: "neutral", icon: "document", summary: "registrou uma atividade relacionada ao edital.", detail: "" };
  }
}

function bidHistoryActor(event) {
  const actorName = String(event.actor_name || (event.actor_kind === "system" ? "Sistema" : "Usuário")).trim();
  const user = event.actor_id ? appState.users.find((profile) => profile.auth_user_id === event.actor_id) : null;
  const initials = actorName.split(/\s+/).filter(Boolean).map((part) => part[0]).filter(Boolean);
  return {
    name: actorName || "Usuário",
    avatarUrl: user?.avatar_signed_url || "",
    initials: (initials.length > 1 ? `${initials[0]}${initials.at(-1)}` : initials[0] || "?").toLocaleUpperCase("pt-BR"),
  };
}

function bidHistoryTimestamp(value) {
  const label = formatDateTime(value);
  return label.includes(" ") ? label.replace(" ", ", ") : label;
}

function renderBidHistoryRow(event) {
  const actor = bidHistoryActor(event);
  const presentation = bidHistoryPresentation(event);
  const avatar = actor.avatarUrl
    ? `<img src="${escapeHtml(actor.avatarUrl)}" alt="" width="42" height="42" loading="lazy" decoding="async" />`
    : `<span class="lg-history__avatar-fallback">${escapeHtml(actor.initials)}</span>`;
  const detail = presentation.detail
    ? `<p class="lg-history__detail">${escapeHtml(presentation.detail)}</p>`
    : "";
  const timestamp = bidHistoryTimestamp(event.created_at);
  return `<li class="lg-history__row">
    <span class="lg-history__event-icon" data-kind="${escapeHtml(presentation.kind)}" aria-hidden="true">${GLLDesignSystem.iconMarkup(presentation.icon)}</span>
    <span class="lg-history__avatar" aria-hidden="true">${avatar}</span>
    <span class="lg-history__copy"><span class="lg-history__event-summary"><strong class="lg-history__actor">${escapeHtml(actor.name)}</strong> ${escapeHtml(presentation.summary)}</span>${detail}</span>
    <time class="lg-history__timestamp" datetime="${escapeHtml(event.created_at || "")}">${escapeHtml(timestamp || "")}</time>
  </li>`;
}

function bidHistoryPageItems(totalPages, currentPage) {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, index) => index + 1);
  const pages = [...new Set([1, currentPage - 1, currentPage, currentPage + 1, totalPages])]
    .filter((page) => page >= 1 && page <= totalPages)
    .sort((left, right) => left - right);
  return pages.flatMap((page, index) => index && page - pages[index - 1] > 1 ? ["…", page] : [page]);
}

function renderBidHistoryFooter() {
  const count = bidHistoryState.totalCount;
  const page = bidHistoryState.page;
  const totalPages = Math.ceil(count / BID_HISTORY_PAGE_SIZE);
  const first = count ? (page - 1) * BID_HISTORY_PAGE_SIZE + 1 : 0;
  const last = Math.min(page * BID_HISTORY_PAGE_SIZE, count);
  refs.bidHistorySummary.textContent = `Exibindo ${first}–${last} de ${count} registros`;
  const previous = Math.max(1, page - 1);
  const next = Math.min(totalPages || 1, page + 1);
  const pageItems = bidHistoryPageItems(totalPages, page).map((item) => item === "…"
    ? `<span class="lg-history__ellipsis" aria-hidden="true">…</span>`
    : `<button class="lg-history__page" type="button" data-bid-history-page="${item}" aria-label="Página ${item}"${item === page ? ' aria-current="page"' : ""}>${item}</button>`).join("");
  refs.bidHistoryPagination.innerHTML = `<button class="lg-history__page" type="button" data-bid-history-page="${previous}" aria-label="Página anterior"${page <= 1 || !totalPages ? " disabled" : ""}>${GLLDesignSystem.iconMarkup("back")}</button>${pageItems}<button class="lg-history__page" type="button" data-bid-history-page="${next}" aria-label="Próxima página"${page >= totalPages || !totalPages ? " disabled" : ""}>${GLLDesignSystem.iconMarkup("forward")}</button>`;
  refs.bidHistoryFooter.classList.remove("hidden");
}

function renderBidHistory() {
  refs.bidHistoryList.setAttribute("aria-busy", String(bidHistoryState.status === "loading"));
  if (bidHistoryState.status === "loading") {
    refs.bidHistoryList.innerHTML = `<div class="lg-history__message" role="status">Carregando histórico…</div>`;
    refs.bidHistoryFooter.classList.add("hidden");
    return;
  }
  if (bidHistoryState.status === "error") {
    refs.bidHistoryList.innerHTML = `<div class="lg-history__message lg-history__message--error" role="alert"><span>Não foi possível carregar o histórico.</span><button class="quiet-action" type="button" data-bid-history-retry>Tentar novamente</button></div>`;
    refs.bidHistoryFooter.classList.add("hidden");
    return;
  }
  if (!bidHistoryState.events.length) {
    refs.bidHistoryList.innerHTML = `<div class="lg-history__message">Nenhuma atividade registrada para este edital.</div>`;
  } else {
    refs.bidHistoryList.innerHTML = `<ol class="lg-history__rows">${bidHistoryState.events.map(renderBidHistoryRow).join("")}</ol>`;
    refs.bidHistoryList.querySelectorAll(".lg-history__avatar img").forEach((image) => {
      image.addEventListener("error", () => {
        const fallback = document.createElement("span");
        fallback.className = "lg-history__avatar-fallback";
        const actorName = image.closest(".lg-history__row")?.querySelector(".lg-history__actor")?.textContent || "Usuário";
        const initials = actorName.split(/\s+/).filter(Boolean).map((part) => part[0]).filter(Boolean);
        fallback.textContent = (initials.length > 1 ? `${initials[0]}${initials.at(-1)}` : initials[0] || "?").toLocaleUpperCase("pt-BR");
        image.replaceWith(fallback);
      }, { once: true });
    });
  }
  renderBidHistoryFooter();
}

async function loadBidHistoryPage(page) {
  const bidId = appState.currentBidId;
  if (!bidId || !Number.isInteger(page) || page < 1) return;
  const request = ++bidHistoryRequest;
  bidHistoryState = { ...bidHistoryState, page, status: "loading", error: "" };
  renderBidHistory();
  try {
    const response = await store.getBidHistoryPage(bidId, page);
    if (request !== bidHistoryRequest || appState.currentBidId !== bidId || appState.activePage !== "history") return;
    if (Number(response?.page_size) !== BID_HISTORY_PAGE_SIZE) throw new Error("O servidor retornou um tamanho de página inválido.");
    const totalCount = Math.max(0, Number(response?.total_count) || 0);
    const totalPages = Math.ceil(totalCount / BID_HISTORY_PAGE_SIZE);
    const resolvedPage = totalPages ? Math.min(page, totalPages) : 1;
    if (resolvedPage !== page) {
      void loadBidHistoryPage(resolvedPage);
      return;
    }
    bidHistoryState = {
      page: resolvedPage,
      totalCount,
      events: Array.isArray(response?.events) ? response.events : [],
      status: "ready",
      error: "",
    };
    renderBidHistory();
  } catch (error) {
    if (request !== bidHistoryRequest || appState.currentBidId !== bidId || appState.activePage !== "history") return;
    console.error("Falha ao consultar histórico paginado do edital.", error);
    bidHistoryState = { ...bidHistoryState, status: "error", error: "Não foi possível carregar o histórico." };
    renderBidHistory();
  }
}

function csvField(value) {
  let text = String(value ?? "");
  if (/^[\t\r\n ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

async function exportBidHistoryCsv() {
  const bidId = appState.currentBidId;
  if (!bidId || !(store instanceof SupabaseStore)) {
    showToast("A exportação do histórico está disponível quando o edital está conectado ao servidor.", "error");
    return;
  }
  refs.bidHistoryExportButton.disabled = true;
  refs.bidHistoryExportButton.setAttribute("aria-busy", "true");
  try {
    let events = [];
    let stableSnapshot = false;
    for (let attempt = 0; attempt < 3 && !stableSnapshot; attempt += 1) {
      const firstPage = await store.getBidHistoryPage(bidId, 1);
      if (appState.currentBidId !== bidId) return;
      if (Number(firstPage?.page_size) !== BID_HISTORY_PAGE_SIZE) throw new Error("O servidor retornou um tamanho de página inválido.");
      const totalCount = Math.max(0, Number(firstPage?.total_count) || 0);
      const totalPages = Math.ceil(totalCount / BID_HISTORY_PAGE_SIZE);
      const collected = Array.isArray(firstPage?.events) ? [...firstPage.events] : [];
      let changedDuringExport = false;
      for (let page = 2; page <= totalPages; page += 1) {
        const response = await store.getBidHistoryPage(bidId, page);
        if (appState.currentBidId !== bidId) return;
        if (Number(response?.page_size) !== BID_HISTORY_PAGE_SIZE) throw new Error("O servidor retornou um tamanho de página inválido.");
        if (Number(response?.total_count) !== totalCount) {
          changedDuringExport = true;
          break;
        }
        if (Array.isArray(response?.events)) collected.push(...response.events);
      }
      if (!changedDuringExport) {
        const lastCountCheck = await store.getBidHistoryPage(bidId, 1);
        if (appState.currentBidId !== bidId) return;
        stableSnapshot = Number(lastCountCheck?.total_count) === totalCount;
        if (stableSnapshot) events = collected;
      }
    }
    if (!stableSnapshot) throw new Error("O histórico mudou durante a exportação. Tente novamente.");
    const rows = [
      ["Data e hora", "Responsável", "Ação", "Informações adicionais"],
      ...events.map((event) => {
        const presentation = bidHistoryPresentation(event);
        const actor = bidHistoryActor(event);
        return [bidHistoryTimestamp(event.created_at), actor.name, presentation.summary, presentation.detail];
      }),
    ];
    const csv = `\uFEFF${rows.map((row) => row.map(csvField).join(",")).join("\r\n")}`;
    const objectUrl = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = "historico-edital.csv";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    showToast("Exportação do histórico iniciada.");
  } catch (error) {
    console.error("Falha ao exportar histórico do edital.", error);
    showToast(error.message || "Não foi possível exportar o histórico.", "error");
  } finally {
    refs.bidHistoryExportButton.disabled = false;
    refs.bidHistoryExportButton.removeAttribute("aria-busy");
  }
}

function updateBidWorkspaceHeader() {
  const bid = currentBid();
  refs.currentBidTitle.textContent = bidDisplayNumber(bid) || "Novo edital";
  refs.currentBidCreatorTag.innerHTML = bid ? creatorTagMarkup(bid) : "";
  refs.currentBidCreatorTag.classList.toggle("hidden", !bid);
  refs.currentBidAgency.textContent = bid?.buyer_agency || "Preencha os dados para cadastrar um novo edital.";
  bidFollowupFeature.updateAvailability(Boolean(
    bid && appState.authenticated && store.requiresAuthenticationBeforeData
      && ["items", "documents", "history", "billing", "failures"].includes(appState.activePage),
  ));
}

function handleBidStatusChange() {
  updateBidStatusControls();
  refs.failuresTabButton.classList.toggle("hidden", !shouldShowFailureHistory());
  renderMetrics(currentItems());
  renderItems(currentItems());
  if (appState.activePage === "failures" && !shouldShowFailureHistory()) setPage("items");
}

function allowedBidStatusTargets(status) {
  return BID_STATUS_TRANSITIONS[status] || [];
}

function validateBidStatusTransition(fromStatus, toStatus, reason) {
  if (fromStatus === toStatus) return;
  if (!allowedBidStatusTargets(fromStatus).includes(toStatus)) {
    throw new Error(`Não é permitido alterar o status de ${statusDisplay(fromStatus)} para ${statusDisplay(toStatus)}.`);
  }
  if (!String(reason || "").trim()) throw new Error("Informe o motivo da alteração de status.");
}

function updateBidStatusControls() {
  const bid = currentBid();
  const statusChanged = Boolean(bid && refs.bidStatus.value !== bid.status);
  for (const option of refs.bidStatus.options) {
    option.disabled = Boolean(bid) && option.value !== bid.status && !allowedBidStatusTargets(bid.status).includes(option.value);
  }
  refs.bidStatusReasonField.classList.toggle("hidden", !statusChanged);
  refs.bidStatusReason.required = statusChanged;
  if (!statusChanged) refs.bidStatusReason.value = "";
}

function shouldShowFailureHistory() {
  return Boolean(appState.currentBidId) && refs.bidStatus.value === "Desclassificado";
}

function shouldShowBilling(bid = currentBid()) {
  return Boolean(bid) && ["Em Fornecimento", "Faturado"].includes(bid.status);
}

function shouldUseWonItems() {
  return Boolean(appState.currentBidId) && canMarkWonItems(refs.bidStatus.value);
}

function canMarkWonItems(status) {
  return WON_ITEM_STATUSES.includes(status);
}

function isCurrentBidReadOnly() {
  return currentBid()?.status === FINAL_BID_STATUS;
}

function guardCurrentBidReadOnly(errorElement = refs.bidFormError) {
  if (!isCurrentBidReadOnly()) return false;
  const message = "Este edital está faturado e disponível apenas para visualização.";
  if (errorElement) errorElement.textContent = message;
  showToast(message);
  return true;
}

function shouldCalculateWonItemsTotal(status) {
  return WON_ITEM_TOTAL_STATUSES.includes(status);
}

function applyHomeStatusFilter(status) {
  refs.filterSearch.value = "";
  refs.filterDate.value = "";
  setFilterStatuses(status && status !== "Todos" ? [normalizeBidStatus(status)] : []);
  refs.filterStatus.open = false;
  refs.filterGuaranteeDeposit.checked = false;
  setPage("bids");
  renderBids();
}

function toggleSidebar() {
  appState.sidebarCollapsed = !appState.sidebarCollapsed;
  clearSidebarPreview();
  updateSidebarVisibility();
}

function previewSidebar() {
  if (!appState.sidebarCollapsed || appState.activePage === "users") return;
  refs.bidsPage.classList.add("sidebar-previewing");
}

function clearSidebarPreview() {
  refs.bidsPage.classList.remove("sidebar-previewing");
}

function collapseSidebarFromEmptyArea(event) {
  if (event.target !== refs.sidebarPanel || appState.activePage === "users" || appState.sidebarCollapsed) return;
  appState.sidebarCollapsed = true;
  updateSidebarVisibility();
}

function updateSidebarVisibility() {
  const cashflowNavigationButton = $("navCashflowButton");
  if (cashflowNavigationButton) cashflowNavigationButton.classList.toggle("hidden", !isCurrentUserAdmin());
  refs.bidsPage.classList.remove("sidebar-hidden", "sidebar-previewing");
  refs.appView.classList.remove("sidebar-collapsed");
  refs.toggleSidebarButton.classList.add("hidden");
}

function bidMatchesSearch(bid, query) {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return true;

  const quotation = bid.quotation_id
    ? appState.quotations.find((row) => Number(row.id) === Number(bid.quotation_id))
    : null;
  return [
    bid.buyer_agency,
    bidTypeLabel(bid.bid_type),
    bidDisplayNumber(bid),
    quotation?.delivery_deadline,
  ].some((value) => normalizeSearchText(value).includes(normalizedQuery));
}

function handleBidSort(event) {
  const button = event.target.closest("[data-bid-sort]");
  if (!button) return;

  const sortKey = button.dataset.bidSort;
  if (appState.bidSortKey === sortKey) {
    appState.bidSortDirection = appState.bidSortDirection === "ascending" ? "descending" : "ascending";
  } else {
    appState.bidSortKey = sortKey;
    appState.bidSortDirection = sortKey === "session_datetime" ? "descending" : "ascending";
  }

  renderBids();
}

function updateBidSortHeaders() {
  refs.bidList.closest("table").querySelectorAll("[data-bid-sort]").forEach((button) => {
    const sortKey = button.dataset.bidSort;
    const active = sortKey === appState.bidSortKey;
    const currentDirection = active ? appState.bidSortDirection : sortKey === "session_datetime" ? "descending" : "ascending";
    const nextDirection = active ? (currentDirection === "ascending" ? "descending" : "ascending") : currentDirection;
    const header = button.closest("th");
    if (active) header.setAttribute("aria-sort", currentDirection);
    else header.removeAttribute("aria-sort");
    button.setAttribute("aria-label", "Ordenar " + button.dataset.sortLabel + " em ordem " + (nextDirection === "descending" ? "decrescente" : "crescente"));
    button.querySelector(".bid-sort-indicator").textContent = active ? (currentDirection === "descending" ? "↓" : "↑") : "↕";
  });
}

function renderBids() {
  updateBidSortHeaders();
  renderHomeSummary();
  const searchFilter = refs.filterSearch.value;
  const dateFilter = refs.filterDate.value;
  const statusFilters = new Set(selectedFilterStatuses());
  const guaranteeDepositFilter = refs.filterGuaranteeDeposit.checked;
  const filteredRows = appState.bids.filter((bid) => {
    const matchesSearch = bidMatchesSearch(bid, searchFilter);
    const matchesDate = !dateFilter || toDateInputValue(bid.session_datetime) === dateFilter;
    const matchesStatus = statusFilters.size === 0
      || statusFilters.size === STATUS_OPTIONS.length
      || statusFilters.has(bid.status);
    const matchesGuaranteeDeposit = !guaranteeDepositFilter || bid.has_guarantee_deposit;
    return matchesSearch && matchesDate && matchesStatus && matchesGuaranteeDeposit;
  });
  const sortKey = appState.bidSortKey;
  const direction = appState.bidSortDirection === "ascending" ? 1 : -1;
  const rows = filteredRows
    .map((bid, index) => {
      const summary = calculateBidSummary(bid.id);
      const totalProfit = calculateLinkedQuotationProfit(bid);
      const sortValues = {
        bid_number: bidDisplayNumber(bid),
        buyer_agency: bid.buyer_agency,
        session_datetime: parseStoredDateTime(bid.session_datetime).getTime(),
        status: statusDisplay(bid.status),
        item_count: summary.itemCount,
        total: summary.totalFinal,
        total_profit: totalProfit,
      };
      return { bid, index, summary, totalProfit, sortValue: sortValues[sortKey] };
    })
    .sort((left, right) => {
      const leftValue = left.sortValue;
      const rightValue = right.sortValue;
      const leftEmpty = leftValue == null || (typeof leftValue === "string" && !leftValue.trim()) || (typeof leftValue === "number" && !Number.isFinite(leftValue));
      const rightEmpty = rightValue == null || (typeof rightValue === "string" && !rightValue.trim()) || (typeof rightValue === "number" && !Number.isFinite(rightValue));
      if (leftEmpty !== rightEmpty) return leftEmpty ? 1 : -1;

      let comparison = 0;
      if (!leftEmpty && typeof leftValue === "number" && typeof rightValue === "number") {
        comparison = leftValue - rightValue;
      } else if (!leftEmpty) {
        comparison = String(leftValue).localeCompare(String(rightValue), "pt-BR", { numeric: true, sensitivity: "base" });
      }
      return comparison ? comparison * direction : left.index - right.index;
    });

  if (!rows.length) {
    refs.bidList.innerHTML = `<tr><td colspan="8" class="empty-state">Nenhuma licitação encontrada.</td></tr>`;
    return;
  }

  refs.bidList.innerHTML = rows
    .map(({ bid, summary, totalProfit }) => {
      const active = bid.id === appState.currentBidId ? " active" : "";
      return `
        <tr class="selectable bid-row${active}" data-bid-id="${escapeHtml(bid.id)}" tabindex="0">
          <td><div class="bid-number-cell"><strong class="table-link">${escapeHtml(bidDisplayNumber(bid))}</strong><span class="creator-tag compact">${creatorTagMarkup(bid)}</span></div></td>
          <td>${escapeHtml(bid.buyer_agency || "")}</td>
          <td class="bid-session-cell">${bidSessionDateTimeMarkup(bid.session_datetime)}</td>
          <td>${GLLDesignSystem.COMPONENTS.statusBadge({ status: normalizeBidStatus(bid.status), label: statusDisplay(bid.status) })}</td>
          <td class="numeric">${summary.itemCount}</td>
          <td class="numeric"><strong>${money(summary.totalFinal)}</strong></td>
          <td class="numeric">${totalProfit === null ? "—" : `<strong>${money(totalProfit)}</strong>`}</td>
          <td class="bid-row-action-cell"><button class="icon-button row-action" type="button" aria-label="Abrir ${escapeHtml(bidDisplayNumber(bid))}">→</button></td>
        </tr>
      `;
    })
    .join("");

  refs.bidList.querySelectorAll("[data-bid-id]").forEach((row) => {
    row.addEventListener("click", () => loadBid(row.dataset.bidId));
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") loadBid(row.dataset.bidId);
    });
  });
}

function bidSessionDateTimeMarkup(value) {
  const formatted = formatDateTime(value);
  if (!formatted) return "";
  const [date, time] = formatted.split(", ", 2);
  return `<span class="bid-session-date">${escapeHtml(date)}</span>${time ? `<span class="bid-session-time">${escapeHtml(time)}</span>` : ""}`;
}

function clearFilters() {
  refs.filterSearch.value = "";
  refs.filterDate.value = "";
  setFilterStatuses();
  refs.filterStatus.open = false;
  refs.filterGuaranteeDeposit.checked = false;
  renderBids();
}

function openBidQuotationModal() {
  refs.bidQuotationFilterId.value = "";
  refs.bidQuotationFilterAgency.value = "";
  renderBidQuotationResults();
  refs.bidQuotationModal.showModal();
  requestAnimationFrame(() => refs.bidQuotationFilterId.focus());
}

function closeBidQuotationModal(event) {
  event?.preventDefault();
  if (refs.bidQuotationModal.open) refs.bidQuotationModal.close();
}

function availableBidQuotations(quotations, bids) {
  const linkedQuotationIds = new Set(
    bids
      .map((bid) => Number(bid.quotation_id))
      .filter((quotationId) => Number.isFinite(quotationId) && quotationId > 0),
  );
  return quotations.filter((quotation) => !linkedQuotationIds.has(Number(quotation.id)));
}

function renderBidQuotationResults() {
  const idFilter = refs.bidQuotationFilterId.value.trim().toLowerCase();
  const agencyFilter = refs.bidQuotationFilterAgency.value.trim().toLowerCase();
  const quotations = availableBidQuotations(appState.quotations, appState.bids).filter((quotation) => {
    const matchesId = !idFilter || String(quotation.id).toLowerCase().includes(idFilter);
    const matchesAgency = !agencyFilter || String(quotation.agency || "").toLowerCase().includes(agencyFilter);
    return matchesId && matchesAgency;
  });
  if (!quotations.length) {
    refs.bidQuotationResultsBody.innerHTML = `<tr><td colspan="4"><div class="empty-state compact-empty">Nenhum orçamento encontrado.</div></td></tr>`;
    return;
  }
  refs.bidQuotationResultsBody.innerHTML = quotations
    .map((quotation) => {
      const selected = Number(quotation.id) === Number(appState.selectedBidQuotationId) ? " selected" : "";
      return `<tr class="selectable${selected}" data-select-bid-quotation="${quotation.id}" tabindex="0">
        <td><strong>${escapeHtml(quotation.id)}</strong></td>
        <td>${escapeHtml(quotation.agency || "—")}</td>
        <td>${escapeHtml(quotation.edital || "—")}</td>
        <td><button class="text-action" type="button">Selecionar</button></td>
      </tr>`;
    })
    .join("");
  refs.bidQuotationResultsBody.querySelectorAll("[data-select-bid-quotation]").forEach((row) => {
    const select = () => selectBidQuotation(Number(row.dataset.selectBidQuotation));
    row.addEventListener("click", select);
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        select();
      }
    });
  });
}

function selectBidQuotation(quotationId) {
  appState.selectedBidQuotationId = Number(quotationId);
  renderBidQuotationSelection();
  closeBidQuotationModal();
  if (appState.activePage === "items" && appState.currentBidId) {
    withBlockingLoading(() => linkQuotationToCurrentBid(quotationId), "Vinculando orçamento…")();
  }
}

function clearBidQuotationSelection() {
  appState.selectedBidQuotationId = null;
  renderBidQuotationSelection();
}

function renderBidQuotationSelection() {
  const quotation = appState.quotations.find((row) => Number(row.id) === Number(appState.selectedBidQuotationId));
  refs.bidQuotation.value = quotation ? `#${quotation.id} · ${quotation.agency || quotation.edital}` : "";
  refs.bidQuotation.title = quotation ? `Orçamento #${quotation.id} — ${quotation.agency || quotation.edital}` : "Selecionar orçamento";
  refs.clearBidQuotationButton.classList.toggle("hidden", !quotation);
}

async function linkQuotationToCurrentBid(quotationId) {
  const bidId = appState.currentBidId;
  if (!bidId) return;
  try {
    await store.setBidQuotation(bidId, quotationId);
    appState.selectedBidQuotationId = Number(quotationId);
    appState.bidQuotationCreating = false;
    await reloadData();
    loadBid(bidId, { history: "none" });
    showToast("Orçamento vinculado ao edital.");
  } catch (error) {
    refs.bidFormError.textContent = error.message;
    throw error;
  }
}

function loadBid(bidId, options = {}) {
  const bid = appState.bids.find((row) => row.id === bidId);
  if (!bid) return;
  if (appState.currentBidId && appState.currentBidId !== bid.id) bidFollowupFeature.close();
  setSyncNotice("");
  appState.currentBidId = bid.id;
  appState.originalBidId = bid.id;
  appState.selectedBidQuotationId = bid.quotation_id;
  appState.bidQuotationCreating = false;
  refs.bidId.value = bidDisplayNumber(bid);
  refs.buyerAgency.value = bid.buyer_agency || "";
  refs.sessionDatetime.value = toDateTimeInputValue(bid.session_datetime);
  refs.sessionDatetime.required = Boolean(bid.session_datetime);
  refs.proposalDeadline.value = toDateTimeInputValue(bid.proposal_deadline);
  refs.deliveryPlace.value = bid.delivery_place || "";
  refs.publicSessionLink.value = bid.public_session_link || "";
  setBidType(bid.bid_type);
  refs.sessionDatetimeLabel.textContent = bid.session_datetime ? "Data e Hora da Sessão *" : "Data e Hora da Sessão";
  refs.sessionDatetimeHelp.hidden = Boolean(bid.session_datetime);
  refs.bidStatus.value = bid.status || STATUS_OPTIONS[0];
  refs.hasGuaranteeDeposit.checked = Boolean(bid.has_guarantee_deposit);
  refs.bidStatusReason.value = "";
  updateBidStatusControls();
  renderBidQuotationSelection();
  prepareBidQuotationEditor(bid);
  refs.editalFile.value = "";
  renderBidAttachment(bid);
  renderPublicSessionLink();
  refs.bidFormError.textContent = "";
  clearItemForm();
  clearDocumentForm();
  clearFailureForm();
  renderBids();
  renderDetails();
  if (["home", "bids", "edit"].includes(appState.activePage)) setPage("items", { history: options.history });
}

function bidActivityDescription(entry) {
  const edital = `edital ${entry.edital_number || entry.bid_id} de ${entry.buyer_agency || "órgão comprador não informado"}`;
  return {
    bid_created: `cadastrou o ${edital}`,
    bid_updated: `atualizou o ${edital}`,
    bid_deleted: `excluiu o ${edital}`,
    file_added: `adicionou o arquivo “${entry.detail || "sem nome"}” ao ${edital}`,
    file_removed: `excluiu o arquivo “${entry.detail || "sem nome"}” do ${edital}`,
    status_changed: `alterou o status do ${edital} de ${entry.previous_value ? statusLabel(entry.previous_value) : "—"} para ${entry.next_value ? statusLabel(entry.next_value) : "—"}`,
    quotation_item_added: `adicionou o item ${entry.detail || "—"} ao orçamento do ${edital}`,
    quotation_item_updated: `alterou o item ${entry.detail || "—"} do orçamento do ${edital}`,
    quotation_item_removed: `excluiu o item ${entry.detail || "—"} do orçamento do ${edital}`,
    item_won: `marcou o item ${entry.detail || "—"} como vencido no ${edital}`,
    item_unwon: `removeu a marcação de vencido do item ${entry.detail || "—"} no ${edital}`,
    cashflow_activity: `${cashflowActivitySummary(entry.detail)} do ${edital}`,
  }[entry.event_type] || `atualizou o ${edital}`;
}

function renderHomeSummary() {
  const counts = appState.bids.reduce(
    (acc, bid) => {
      acc.total += 1;
      if (bid.status === "Em Analise") acc.registration += 1;
      if (bid.status === "Aguard. Disputa") acc.readyToDispute += 1;
      if (bid.status === "Descartada") acc.discarded += 1;
      if (bid.status === "Aprovada") acc.approved += 1;
      if (bid.status === "Em Fornecimento") acc.supplying += 1;
      if (bid.status === "Faturado") acc.billed += 1;
      if (bid.status === "Desclassificado") acc.disqualified += 1;
      if (bid.status === "Disputada") acc.disputed += 1;
      return acc;
    },
    { total: 0, registration: 0, readyToDispute: 0, discarded: 0, approved: 0, supplying: 0, billed: 0, disqualified: 0, disputed: 0 }
  );
  refs.homeTotalBids.textContent = String(counts.total);
  refs.homeRegistrationBids.textContent = String(counts.registration);
  refs.homeReadyToDisputeBids.textContent = String(counts.readyToDispute);
  refs.homeDiscardedBids.textContent = String(counts.discarded);
  refs.homeApprovedBids.textContent = String(counts.approved);
  refs.homeSupplyingBids.textContent = String(counts.supplying);
  refs.homeBilledBids.textContent = String(counts.billed);
  refs.homeDisqualifiedBids.textContent = String(counts.disqualified);
  refs.homeDisputedBids.textContent = String(counts.disputed);
  const upcoming = appState.bids
    .filter((bid) => parseStoredDateTime(bid.session_datetime).getTime() >= Date.now() - 86400000)
    .sort((a, b) => parseStoredDateTime(a.session_datetime) - parseStoredDateTime(b.session_datetime))
    .slice(0, 4);
  refs.upcomingBidsList.innerHTML = upcoming.length
    ? upcoming.map((bid) => {
        const date = parseStoredDateTime(bid.session_datetime);
        const dateParts = zonedDateTimeParts(date);
        return `<button class="timeline-item" type="button" data-upcoming-bid="${escapeHtml(bid.id)}">
          <span class="date-box"><strong>${dateParts.day}</strong><small>${dateParts.monthShort.toUpperCase()}</small></span>
          <span class="timeline-copy"><span class="bid-title-line"><strong>${escapeHtml(bidDisplayNumber(bid))}</strong><span class="creator-tag compact">${creatorTagMarkup(bid)}</span></span><span>${escapeHtml(bid.buyer_agency || "")}</span><small>${dateParts.time} • ${escapeHtml(bidTypeLabel(bid.bid_type))}</small></span>
          ${GLLDesignSystem.COMPONENTS.statusBadge({ status: normalizeBidStatus(bid.status), label: statusDisplay(bid.status) })}
        </button>`;
      }).join("")
    : `<div class="empty-state compact-empty">Nenhuma sessão futura cadastrada.</div>`;
  refs.upcomingBidsList.querySelectorAll("[data-upcoming-bid]").forEach((button) => {
    button.addEventListener("click", () => loadBid(button.dataset.upcomingBid));
  });

  const organizationDocumentPendencies = [...appState.organizationDocumentPendencies]
    .filter((document) => document.expiresOn && Number.isFinite(Number(document.daysRemaining)))
    .sort((left, right) => Number(left.daysRemaining) - Number(right.daysRemaining));
  const pendingBidDocuments = appState.documents
    .filter((document) => !document.has_document)
    .slice(0, 5);
  const pending = [
    ...organizationDocumentPendencies.map((document) => ({ type: "organization", document })),
    ...pendingBidDocuments.map((document) => ({ type: "bid", document })),
  ];
  refs.pendingDocumentsList.innerHTML = pending.length
    ? pending.map(({ type, document }) => {
        if (type === "organization") {
          const daysRemaining = Number(document.daysRemaining);
          const daysLate = Math.abs(daysRemaining);
          const tone = daysRemaining <= 0 ? "critical" : "attention";
          const status = daysRemaining < 0
            ? `Vencido há ${daysLate} ${daysLate === 1 ? "dia" : "dias"}`
            : daysRemaining === 0
              ? "Vence hoje"
              : daysRemaining === 1
                ? "Falta 1 dia para vencer"
                : `Faltam ${daysRemaining} dias para vencer`;
          return `<button class="pending-item pending-organization-document" type="button" data-pending-organization-document="${escapeHtml(document.id)}">
            <span class="pending-icon ${tone}" aria-hidden="true">!</span>
            <span class="pending-document-copy"><strong>${escapeHtml(document.title || "Documento")}</strong><small class="pending-expiry-message ${tone}">${escapeHtml(status)}</small></span>
          </button>`;
        }
        const bid = appState.bids.find((row) => row.id === document.bid_id);
        return `<button class="pending-item" type="button" data-pending-bid="${escapeHtml(document.bid_id)}"><span class="pending-icon">!</span><span><strong>${escapeHtml(document.document_type || "Documento")}</strong><small>${escapeHtml(bidDisplayNumber(bid) || document.bid_id || "")}</small></span></button>`;
      }).join("")
    : `<div class="empty-state compact-empty">Nenhuma pendência documental.</div>`;
  refs.pendingDocumentsList.querySelectorAll("[data-pending-bid]").forEach((button) => {
    button.addEventListener("click", () => {
      loadBid(button.dataset.pendingBid);
      setPage("documents");
    });
  });
  refs.pendingDocumentsList.querySelectorAll("[data-pending-organization-document]").forEach((button) => {
    button.addEventListener("click", () => {
      setPage("organizationDocuments");
      organizationDocumentsFeature.focusDocument(button.dataset.pendingOrganizationDocument);
    });
  });

  renderHomeRecentActivities();
}

function renderHomeRecentActivities() {
  const totalEntries = appState.bidActivity.length;
  const totalPages = Math.ceil(totalEntries / HOME_RECENT_ACTIVITY_PAGE_SIZE);
  homeRecentActivityPage = Math.min(Math.max(homeRecentActivityPage, 1), totalPages || 1);
  const firstEntryIndex = (homeRecentActivityPage - 1) * HOME_RECENT_ACTIVITY_PAGE_SIZE;
  const visibleEntries = appState.bidActivity.slice(firstEntryIndex, firstEntryIndex + HOME_RECENT_ACTIVITY_PAGE_SIZE);

  refs.homeRecentActivitiesList.innerHTML = visibleEntries.length
    ? visibleEntries.map((entry, index) => {
        const actor = entry.actor_name || "Usuário";
        const initials = actor.trim().split(/\s+/).filter(Boolean).map((part) => part[0]).filter(Boolean);
        const fallbackInitials = (initials.length > 1 ? `${initials[0]}${initials.at(-1)}` : initials[0] || "?").toLocaleUpperCase("pt-BR");
        const user = appState.users.find((profile) => profile.auth_user_id === entry.actor_id);
        const avatar = user?.avatar_path && user.avatar_signed_url
          ? `<img data-home-activity-avatar="true" data-avatar-user-id="${escapeHtml(user.auth_user_id || "")}" data-avatar-path="${escapeHtml(user.avatar_path)}" data-avatar-fallback="${escapeHtml(fallbackInitials)}" src="${escapeHtml(user.avatar_signed_url)}" alt="" loading="lazy" decoding="async" />`
          : escapeHtml(fallbackInitials);
        const action = bidActivityDescription(entry);
        const descriptionId = `homeActivityDescription-${firstEntryIndex + index}`;
        return `<button class="home-activity-entry" type="button" aria-expanded="false" aria-controls="${descriptionId}" data-recent-activity-bid="${escapeHtml(entry.bid_id)}">
          <span class="home-activity-avatar" aria-hidden="true">${avatar}</span>
          <span class="home-activity-copy"><span class="home-activity-description" id="${descriptionId}"><strong>${escapeHtml(actor)}</strong> ${escapeHtml(action)}</span><time datetime="${escapeHtml(entry.created_at)}">${escapeHtml(formatDateTime(entry.created_at))}</time></span>
        </button>`;
      }).join("")
    : `<div class="empty-state compact-empty">Ainda não há atualizações de editais disponíveis.</div>`;

  refs.homeRecentActivitiesList.querySelectorAll("[data-home-activity-avatar]").forEach((image) => {
    image.addEventListener("error", () => {
      void handleHomeRecentActivityAvatarError(image);
    });
  });

  const pagination = refs.homeRecentActivitiesPagination;
  pagination.hidden = totalPages <= 1;
  pagination.innerHTML = totalPages > 1
    ? `<span class="home-activity-pagination-summary">Exibindo ${firstEntryIndex + 1}–${Math.min(firstEntryIndex + HOME_RECENT_ACTIVITY_PAGE_SIZE, totalEntries)} de ${totalEntries} alterações</span>
      <div class="home-activity-pagination-actions">
        <button class="quiet-action" type="button" data-home-activity-page="${homeRecentActivityPage - 1}" aria-label="Página anterior"${homeRecentActivityPage === 1 ? " disabled" : ""}>Anterior</button>
        <div class="home-activity-page-numbers" role="group" aria-label="Número da página">
          ${Array.from({ length: totalPages }, (_, index) => {
            const pageNumber = index + 1;
            return `<button class="quiet-action home-activity-page-number" type="button" data-home-activity-page="${pageNumber}" aria-label="Página ${pageNumber}"${pageNumber === homeRecentActivityPage ? ' aria-current="page"' : ""}>${pageNumber}</button>`;
          }).join("")}
        </div>
        <button class="quiet-action" type="button" data-home-activity-page="${homeRecentActivityPage + 1}" aria-label="Próxima página"${homeRecentActivityPage === totalPages ? " disabled" : ""}>Próxima</button>
      </div>`
    : "";

  pagination.querySelectorAll("[data-home-activity-page]").forEach((button) => {
    button.addEventListener("click", () => {
      const nextPage = Number(button.dataset.homeActivityPage);
      if (!Number.isInteger(nextPage) || nextPage < 1 || nextPage > totalPages || nextPage === homeRecentActivityPage) return;
      homeRecentActivityPage = nextPage;
      renderHomeRecentActivities();
      refs.homeRecentActivitiesPagination.querySelector('[aria-current="page"]')?.focus();
    });
  });

  refs.homeRecentActivitiesList.querySelectorAll("[data-recent-activity-bid]").forEach((button) => {
    button.addEventListener("click", (event) => {
      const description = button.querySelector(".home-activity-description");
      const isExpanded = button.getAttribute("aria-expanded") === "true";
      const clickedDescription = event.target.closest(".home-activity-description") === description;
      const activatedByKeyboard = event.detail === 0;
      const descriptionOverflows = description.scrollWidth > description.clientWidth;

      if ((clickedDescription || activatedByKeyboard) && (isExpanded || descriptionOverflows)) {
        if (isExpanded && activatedByKeyboard) {
          loadBid(button.dataset.recentActivityBid);
          return;
        }

        const nextExpandedState = !isExpanded;
        button.classList.toggle("is-expanded", nextExpandedState);
        button.setAttribute("aria-expanded", String(nextExpandedState));
        return;
      }

      loadBid(button.dataset.recentActivityBid);
    });
  });
}

async function handleHomeRecentActivityAvatarError(image) {
  const avatar = image.closest(".home-activity-avatar");
  if (!avatar?.isConnected) return;

  const fallbackInitials = image.dataset.avatarFallback || "?";
  if (image.dataset.avatarRefreshAttempted === "true") {
    avatar.textContent = fallbackInitials;
    return;
  }

  image.dataset.avatarRefreshAttempted = "true";
  avatar.textContent = fallbackInitials;

  const userId = image.dataset.avatarUserId || "";
  const avatarPath = image.dataset.avatarPath || "";
  if (!(store instanceof SupabaseStore) || !userId || !avatarPath) return;

  try {
    const failedUrl = image.src || "";
    const refreshedUrl = await refreshHomeActivityAvatarUrl(userId, avatarPath, failedUrl);
    const currentProfile = appState.users.find((profile) => profile.auth_user_id === userId);
    if (
      !refreshedUrl ||
      refreshedUrl === failedUrl ||
      !avatar.isConnected ||
      image.dataset.avatarPath !== avatarPath ||
      currentProfile?.avatar_path !== avatarPath
    ) return;

    image.addEventListener("load", () => {
      const latestProfile = appState.users.find((profile) => profile.auth_user_id === userId);
      if (
        !avatar.isConnected ||
        image.dataset.avatarPath !== avatarPath ||
        latestProfile?.avatar_path !== avatarPath
      ) return;
      avatar.replaceChildren(image);
    }, { once: true });
    image.src = refreshedUrl;
  } catch {
    // Keep the initials visible when the signed URL cannot be refreshed.
  }
}

function refreshHomeActivityAvatarUrl(userId, avatarPath, failedUrl) {
  const profileIndex = appState.users.findIndex((profile) => (
    profile.auth_user_id === userId && profile.avatar_path === avatarPath
  ));
  if (profileIndex < 0) return Promise.resolve("");

  const profile = appState.users[profileIndex];
  if (profile.avatar_signed_url && profile.avatar_signed_url !== failedUrl) {
    return Promise.resolve(profile.avatar_signed_url);
  }

  const refreshKey = JSON.stringify([userId, avatarPath]);
  const pendingRefresh = homeActivityAvatarRefreshPromises.get(refreshKey);
  if (pendingRefresh) return pendingRefresh;

  const refreshPromise = Promise.resolve()
    .then(async () => {
      const [refreshedProfile] = await store.addSignedAvatarUrls([profile], { refreshPaths: [avatarPath] });
      const refreshedUrl = refreshedProfile?.avatar_signed_url || "";
      const currentIndex = appState.users.findIndex((current) => (
        current.auth_user_id === userId && current.avatar_path === avatarPath
      ));
      if (!refreshedUrl || refreshedUrl === failedUrl || currentIndex < 0) return "";

      appState.users[currentIndex] = {
        ...appState.users[currentIndex],
        avatar_signed_url: refreshedUrl,
      };
      return refreshedUrl;
    })
    .finally(() => {
      if (homeActivityAvatarRefreshPromises.get(refreshKey) === refreshPromise) {
        homeActivityAvatarRefreshPromises.delete(refreshKey);
      }
    });

  homeActivityAvatarRefreshPromises.set(refreshKey, refreshPromise);
  return refreshPromise;
}

function clearBidForm(options = {}) {
  appState.currentBidId = null;
  appState.originalBidId = null;
  appState.selectedBidQuotationId = null;
  appState.bidQuotationCreating = false;
  appState.currentFailureId = null;
  refs.bidForm.reset();
  renderBidQuotationSelection();
  renderBidAttachment(null);
  renderPublicSessionLink();
  setBidType(BID_TYPE_OPTIONS[0]);
  refs.sessionDatetime.required = true;
  refs.sessionDatetimeLabel.textContent = "Data e Hora da Sessão *";
  refs.sessionDatetimeHelp.hidden = true;
  refs.bidStatus.value = STATUS_OPTIONS[0];
  refs.bidStatusReason.value = "";
  updateBidStatusControls();
  refs.bidFormError.textContent = "";
  clearItemForm();
  clearDocumentForm();
  clearFailureForm();
  renderBids();
  renderDetails();
  setPage(options.openEditor ? "edit" : "home", { history: options.history });
}

async function saveBid(event) {
  event.preventDefault();
  refs.bidFormError.textContent = "";
  try {
    if (bidAttachmentUploadPromise) await bidAttachmentUploadPromise;
    const data = collectBidData();
    const previousBid = appState.bids.find((bid) => bid.id === appState.originalBidId);
    const files = Array.from(refs.editalFile.files || []);
    validateEditalFiles(files, normalizeBidAttachments(previousBid).length);
    const statusReason = refs.bidStatusReason.value.trim();
    if (previousBid) validateBidStatusTransition(previousBid.status, data.status, statusReason);
    await store.saveBid(data, appState.originalBidId, statusReason);
    if (files.length) await store.saveBidAttachments(data.id, files);
    appState.currentBidId = data.id;
    appState.originalBidId = data.id;
    await reloadData();
    loadBid(data.id);
    showToast("Edital salvo.");
  } catch (error) {
    refs.bidFormError.textContent = error.message;
  }
}

function validateEditalFiles(files, existingCount = 0) {
  if (existingCount + files.length > MAX_EDITAL_FILES) {
    throw new Error(`Cada edital pode ter no máximo ${MAX_EDITAL_FILES} arquivos anexados.`);
  }
  for (const file of files) {
    if (file.size > MAX_EDITAL_FILE_SIZE) throw new Error(`O arquivo ${file.name || "selecionado"} deve ter no máximo 20 MB.`);
    if (!file.name.trim()) throw new Error("Selecione arquivos válidos para o edital.");
  }
}

function renderBidAttachment(bid) {
  const attachments = normalizeBidAttachments(bid);
  const remaining = Math.max(0, MAX_EDITAL_FILES - attachments.length);
  const remainingMessage = remaining === 1
    ? "Você ainda pode anexar mais 1 arquivo."
    : `Você ainda pode anexar mais ${remaining} arquivos.`;
  const attachmentSummary = attachments.length
    ? `${attachments.length} de ${MAX_EDITAL_FILES} arquivos anexados. ${remaining ? remainingMessage : "Limite atingido."}`
    : `Envie até ${MAX_EDITAL_FILES} arquivos, com no máximo 20 MB cada.`;
  const saveInstruction = appState.originalBidId
    ? "Novos arquivos são salvos automaticamente."
    : "Salve o edital para anexar os arquivos selecionados.";
  const isUploading = Boolean(bidAttachmentUploadPromise);
  const uploadingFiles = Array.from(refs.editalFile.files || []);
  const uploadingFileCount = uploadingFiles.length;
  const uploadingSummary = uploadingFileCount
    ? `${attachments.length} ${attachments.length === 1 ? "arquivo anexado" : "arquivos anexados"} • ${uploadingFileCount} em salvamento • limite de ${MAX_EDITAL_FILES} arquivos.`
    : attachmentSummary;
  refs.editalAttachmentHelp.textContent = `${uploadingSummary} ${saveInstruction}`;
  refs.editalFile.disabled = isUploading || attachments.length >= MAX_EDITAL_FILES;
  const actionDisabled = isUploading ? " disabled" : "";
  const attachmentMarkup = attachments.length
    ? attachments.map((attachment, index) => `
      <div class="attachment-panel">
        <span><strong>${escapeHtml(attachment.name)}</strong><small>${formatFileSize(attachment.size)}</small></span>
        <span class="attachment-actions">
          <button class="quiet-action compact-action" type="button" data-attachment-action="download" data-attachment-index="${index}"${actionDisabled}>Baixar</button>
          <button class="danger-action compact-action" type="button" data-attachment-action="delete" data-attachment-index="${index}"${actionDisabled}>Remover</button>
        </span>
      </div>`).join("")
    : isUploading ? "" : `<div class="empty-state compact-empty">Nenhum arquivo anexado.</div>`;
  const uploadMarkup = isUploading
    ? `<div class="attachment-upload-status" role="status">
        <div class="attachment-upload-status-main">
          <span class="attachment-upload-spinner" aria-hidden="true"></span>
          <span class="attachment-upload-copy">
            <strong>${uploadingFileCount === 1 ? "Salvando arquivo..." : "Salvando arquivos..."}</strong>
            <small>${uploadingFileCount === 1 ? "Aguarde a confirmação do envio." : `Aguarde a confirmação do envio de ${uploadingFileCount} arquivos.`}</small>
          </span>
        </div>
        <div class="attachment-upload-progress" aria-hidden="true"><span></span></div>
      </div>
      ${uploadingFiles.map((file) => `
        <div class="attachment-panel attachment-panel-pending" role="group" aria-label="${escapeHtml(file.name)}, em salvamento">
          <span class="attachment-panel-details"><strong>${escapeHtml(file.name)}</strong><small>${formatFileSize(file.size)} • Salvamento em andamento</small></span>
          <span class="attachment-pending-status"><span class="attachment-upload-spinner attachment-upload-spinner-small" aria-hidden="true"></span>Salvando...</span>
        </div>`).join("")}`
    : "";
  refs.editalAttachmentList.innerHTML = `${uploadMarkup}${attachmentMarkup}`;
}

async function handleBidAttachmentSelection() {
  const files = Array.from(refs.editalFile.files || []);
  if (!files.length) return;
  refs.bidFormError.textContent = "";

  const bid = appState.bids.find((row) => row.id === appState.originalBidId);
  try {
    validateEditalFiles(files, normalizeBidAttachments(bid).length);
  } catch (error) {
    refs.bidFormError.textContent = error.message;
    refs.editalFile.value = "";
    return;
  }

  if (!bid) {
    refs.editalAttachmentHelp.textContent = "Salve o edital para que os arquivos selecionados sejam anexados.";
    return;
  }
  if (guardCurrentBidReadOnly()) {
    refs.editalFile.value = "";
    return;
  }
  if (bidAttachmentUploadPromise) return;

  const bidId = bid.id;
  const uploadPromise = (async () => {
    const attachments = await store.saveBidAttachments(bidId, files);
    appState.bids = appState.bids.map((row) => row.id === bidId ? { ...row, edital_files: attachments } : row);
    refs.editalFile.value = "";
    if (appState.currentBidId === bidId) {
      renderBidAttachment(appState.bids.find((row) => row.id === bidId));
    }
    showToast(files.length === 1 ? "Arquivo do edital salvo automaticamente." : "Arquivos do edital salvos automaticamente.");
  })();
  bidAttachmentUploadPromise = uploadPromise;
  refs.editalAttachmentList.setAttribute("aria-busy", "true");
  renderBidAttachment(currentBid());

  try {
    await uploadPromise;
  } catch (error) {
    refs.bidFormError.textContent = error.message || "Não foi possível salvar os arquivos do edital.";
    refs.editalFile.value = "";
  } finally {
    if (bidAttachmentUploadPromise === uploadPromise) bidAttachmentUploadPromise = null;
    refs.editalAttachmentList.setAttribute("aria-busy", "false");
    renderBidAttachment(currentBid());
  }
}

function renderPublicSessionLink() {
  const hasLink = Boolean(normalizeUrlValue(refs.publicSessionLink.value));
  refs.publicSessionLinkInputGroup.classList.toggle("hidden", hasLink);
  refs.publicSessionLinkPanel.classList.toggle("hidden", !hasLink);
}

function openPublicSession() {
  const link = normalizeUrlValue(refs.publicSessionLink.value);
  if (!link) {
    refs.bidFormError.textContent = "Cadastre um link válido para a sessão pública.";
    renderPublicSessionLink();
    return;
  }
  window.open(link, "_blank", "noopener,noreferrer");
}

function removePublicSessionLink() {
  refs.publicSessionLink.value = "";
  renderPublicSessionLink();
  refs.publicSessionLink.focus();
  showToast("Link removido. Salve o edital para confirmar.");
}

async function handleBidAttachmentAction(event) {
  refs.bidFormError.textContent = "";
  if (bidAttachmentUploadPromise) return;
  const button = event.target.closest("[data-attachment-action]");
  if (!button) return;
  const bid = appState.bids.find((row) => row.id === appState.currentBidId);
  const attachment = normalizeBidAttachments(bid)[Number(button.dataset.attachmentIndex)];
  if (!attachment) {
    refs.bidFormError.textContent = "Arquivo do edital não encontrado.";
    return;
  }
  button.disabled = true;
  try {
    const blob = await store.downloadBidAttachment(attachment);
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = attachment.name || "edital";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    showToast("Download do edital iniciado.");
  } catch (error) {
    refs.bidFormError.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

function requestDeleteBidAttachment(button) {
  refs.bidFormError.textContent = "";
  if (guardCurrentBidReadOnly()) return;
  const bid = appState.bids.find((row) => row.id === appState.currentBidId);
  const attachment = normalizeBidAttachments(bid)[Number(button.dataset.attachmentIndex)];
  if (!attachment) {
    refs.bidFormError.textContent = "Arquivo do edital não encontrado.";
    return;
  }
  const modal = $("deleteBidAttachmentModal");
  modal.dataset.bidId = bid.id;
  modal.dataset.attachmentPath = attachment.path;
  $("deleteBidAttachmentModalDescription").textContent = `Deseja remover o arquivo “${attachment.name}” do edital? Esta ação não poderá ser desfeita.`;
  modal.showModal();
}

async function deleteBidAttachment(bidId, attachmentPath) {
  if (!bidId || !attachmentPath) return;
  await store.deleteBidAttachment(bidId, attachmentPath);
  await reloadData();
  loadBid(bidId);
  showToast("Arquivo removido.");
}

function downloadCurrentBidItemsCsv() {
  const bid = currentBid();
  if (!bid) {
    showToast("Selecione um edital para baixar os itens.");
    return;
  }
  const rows = sortItemsForCsv(currentItems()).map((item) => {
    const { manufacturer, model } = splitBrandModel(item.brand_model);
    return [
      item.item_number,
      item.name,
      model,
      manufacturer,
      item.technical_registration_text || item.description,
      money(item.max_acceptable_value),
      formatSupplierLinksForCsv(item.supplier_links),
    ];
  });
  downloadItemsCsv(rows, `itens-edital-${sanitizeStorageFileName(bidDisplayNumber(bid))}.csv`);
}

function downloadCurrentQuotationItemsCsv() {
  const quotation = currentQuotation();
  if (!quotation) {
    showToast("Selecione um orçamento para baixar os itens.");
    return;
  }
  const rows = sortItemsForCsv(currentQuotationItems()).map((item) => [
    item.item_number,
    item.description,
    item.model,
    item.manufacturer,
    item.technical_text,
    money(item.final_bid),
    formatSupplierLinksForCsv(item.supplier_links),
  ]);
  const identifier = sanitizeStorageFileName(quotation.edital || quotation.id);
  downloadItemsCsv(rows, `itens-orcamento-${identifier}.csv`);
}

function sortItemsForCsv(items) {
  return [...items].sort((first, second) => {
    const numberDifference = Number(first.item_number || 0) - Number(second.item_number || 0);
    return numberDifference || Number(first.id || 0) - Number(second.id || 0);
  });
}

function formatSupplierLinksForCsv(value) {
  return normalizeSupplierLinks(value).join(" | ");
}

function downloadItemsCsv(rows, fileName) {
  const headers = ["ITEM", "DESCRIÇÃO", "MODELO", "MARCA/FABRICANTE", "TEXTO TÉCNICO", "VALOR FINAL", "LINK'S DO FORNECEDOR"];
  const csv = `\uFEFF${[headers, ...rows].map((row) => row.map(escapeCsvCell).join(";")).join("\r\n")}\r\n`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  showToast(`Download iniciado: ${rows.length} ${rows.length === 1 ? "item" : "itens"}.`);
}

function escapeCsvCell(value) {
  const normalized = String(value ?? "").replace(/\r\n?/g, "\n");
  const safeValue = /^[=+\-@]/.test(normalized.trimStart()) ? `'${normalized}` : normalized;
  return `"${safeValue.replaceAll('"', '""')}"`;
}

function collectBidData() {
  if (!refs.bidId.value.trim()) throw new Error("Preencha o N° do Edital.");
  if (!refs.buyerAgency.value.trim()) throw new Error("Preencha o Órgão Comprador.");
  if (refs.sessionDatetime.required && !refs.sessionDatetime.value) throw new Error("Preencha a Data e Hora da Sessão.");
  const bidType = selectedBidType();
  if (!bidType) throw new Error("Selecione o tipo do edital.");
  const publicSessionLink = refs.publicSessionLink.value.trim();
  const normalizedPublicSessionLink = normalizeUrlValue(publicSessionLink);
  if (publicSessionLink && !normalizedPublicSessionLink) throw new Error("Informe um Link da Sessão Pública válido.");
  return {
    id: appState.originalBidId || crypto.randomUUID(),
    edital_number: refs.bidId.value.trim(),
    buyer_agency: refs.buyerAgency.value.trim(),
    session_datetime: fromDateTimeInputValue(refs.sessionDatetime.value),
    delivery_place: refs.deliveryPlace.value.trim(),
    bid_type: bidType,
    public_session_link: normalizedPublicSessionLink,
    proposal_deadline: fromDateTimeInputValue(refs.proposalDeadline.value),
    has_guarantee_deposit: refs.hasGuaranteeDeposit.checked,
    status: refs.bidStatus.value,
    quotation_id: appState.selectedBidQuotationId || null,
  };
}

function requestDeleteCurrentBid() {
  if (!appState.currentBidId) {
    showToast("Selecione um edital.");
    return;
  }
  if (guardCurrentBidReadOnly()) return;
  const modal = $("deleteBidModal");
  modal.dataset.bidId = appState.currentBidId;
  $("deleteBidModalDescription").textContent = `Deseja excluir o edital ${bidDisplayNumber(currentBid())}? Ele deixará de aparecer no sistema, mas seus dados permanecerão preservados.`;
  modal.showModal();
}

async function deleteCurrentBid(bidId) {
  if (!bidId) return;
  await store.deleteBid(bidId);
  await reloadData();
  clearBidForm();
  showToast("Edital excluído da visualização. Os dados foram preservados.");
}

function renderDetails() {
  const items = currentItems();
  const documents = currentDocuments();
  const failures = currentFailures();
  renderMetrics(items);
  renderItems(items);
  renderDocuments(documents);
  renderFailures(failures);
  renderBidStatusHistory();
  updateBidStatusControls();
  refs.billingTabButton.classList.toggle("hidden", !shouldShowBilling());
  if (appState.activePage === "billing" && !shouldShowBilling()) setPage("items", { history: "replace" });
  const hasBid = Boolean(appState.currentBidId);
  const readOnly = isCurrentBidReadOnly();
  refs.bidForm.querySelectorAll("input, select, textarea, button").forEach((el) => {
    const remainsAvailable = el.id === "clearBidButton" || el.dataset.attachmentAction === "download" || el.id === "bidStatus" || el.type === "submit";
    if (el === refs.editalFile) {
      el.disabled = Boolean(bidAttachmentUploadPromise) || readOnly || normalizeBidAttachments(currentBid()).length >= MAX_EDITAL_FILES;
    } else if (!remainsAvailable) {
      el.disabled = readOnly;
    }
  });
  refs.downloadBidItemsButton.disabled = !hasBid;
  refs.failuresTabButton.classList.toggle("hidden", !shouldShowFailureHistory());
  refs.deleteBidButton.disabled = !hasBid || readOnly;
  refs.itemForm.querySelectorAll("input, select, textarea, button").forEach((el) => {
    if (!["clearItemButton", "downloadBidItemsButton"].includes(el.id)) el.disabled = !hasBid || readOnly;
  });
  refs.documentForm.querySelectorAll("input, textarea, button").forEach((el) => {
    if (el.id !== "clearDocumentButton") el.disabled = !hasBid || readOnly;
  });
  refs.failureForm.querySelectorAll("input, textarea, button").forEach((el) => {
    if (el.id !== "clearFailureButton") el.disabled = !hasBid || readOnly;
  });
  if (appState.activePage === "items") renderBidQuotationWorkspace();
}

function renderBidStatusHistory() {
  const entries = appState.statusHistory.filter((entry) => entry.bid_id === appState.currentBidId);
  refs.bidStatusHistory.classList.toggle("hidden", !appState.currentBidId);
  if (!appState.currentBidId) {
    refs.bidStatusHistory.innerHTML = "";
    return;
  }
  refs.bidStatusHistory.innerHTML = `
    <h3>Histórico de status</h3>
    <div class="status-history-list">
      ${entries.length ? entries.map((entry) => `
        <article class="status-history-item">
          <div class="status-history-transition">
            ${GLLDesignSystem.COMPONENTS.statusBadge({ status: normalizeBidStatus(entry.from_status), label: statusDisplay(entry.from_status) })}
            <span aria-hidden="true">→</span>
            ${GLLDesignSystem.COMPONENTS.statusBadge({ status: normalizeBidStatus(entry.to_status), label: statusDisplay(entry.to_status) })}
          </div>
          <p>${escapeHtml(entry.reason)}</p>
          <small>${escapeHtml(entry.changed_by_name || entry.changed_by_email || "Usuário")} · ${escapeHtml(formatDateTime(entry.changed_at))}</small>
        </article>`).join("") : '<div class="empty-state compact-empty">Nenhuma alteração de status registrada.</div>'}
    </div>`;
}

function renderMetrics(items) {
  const itemsForTotals = shouldCalculateWonItemsTotal(refs.bidStatus.value)
    ? items.filter((item) => Boolean(Number(item.is_won)))
    : items;
  const missingProfitMarginMessage = "Cadastre o valor de custo e o valor final de todos os itens deste edital para calcular a margem de lucro.";
  const hasCompleteProfitValues = itemsForTotals.length > 0 && itemsForTotals.every(
    (item) => Number(item.max_acceptable_value) && Number(item.supplier_cost)
  );
  const totals = itemsForTotals.reduce(
    (acc, item) => {
      const quantity = Number(item.required_quantity || 0);
      acc.final = roundMoney(acc.final + calculateLineTotal(item.max_acceptable_value, quantity));
      acc.cost = roundMoney(acc.cost + calculateLineTotal(item.supplier_cost, quantity));
      if (Number(item.max_acceptable_value) && Number(item.supplier_cost)) {
        acc.profit = roundMoney(acc.profit + calculateItemProfit(item.max_acceptable_value, item.supplier_cost, item.required_quantity));
      }
      return acc;
    },
    { final: 0, cost: 0, profit: 0 }
  );
  refs.metricItemCount.textContent = String(items.length);
  refs.metricMargin.textContent = money(totals.final);
  refs.metricTotalProfit.textContent = money(totals.profit);
  if (hasCompleteProfitValues && totals.final) {
    refs.metricTotalProfitMargin.textContent = formatProfitMargin(calculateProfitMargin(totals.final, totals.cost));
    refs.metricTotalProfitMargin.removeAttribute("title");
  } else {
    refs.metricTotalProfitMargin.textContent = "-";
    refs.metricTotalProfitMargin.title = missingProfitMarginMessage;
  }
  refs.metricMargin.className = "";
  refs.metricTotalProfit.className = "";
  refs.metricTotalProfitMargin.className = "";
}

function preserveSelectableRowActionFocus(tbody, renderRows) {
  const activeElement = document.activeElement;
  const activeAction = activeElement?.closest?.("[data-selectable-row-action]");
  const shouldRestoreFocus = activeAction && tbody.contains(activeAction);
  const actionType = shouldRestoreFocus ? activeAction.dataset.selectableRowAction : null;
  const rowId = shouldRestoreFocus ? activeAction.dataset.rowId : null;
  const previousIndex = shouldRestoreFocus
    ? Array.from(tbody.querySelectorAll("[data-selectable-row-action]")).indexOf(activeAction)
    : -1;

  renderRows();

  if (!shouldRestoreFocus) return;
  const actions = Array.from(tbody.querySelectorAll("[data-selectable-row-action]"));
  const replacement = actions.find((action) => action.dataset.selectableRowAction === actionType && action.dataset.rowId === rowId)
    || actions[Math.min(previousIndex, actions.length - 1)];
  replacement?.focus({ preventScroll: true });
}

function renderItems(items) {
  const showWonItems = shouldUseWonItems();
  refs.itemWonHeader.classList.toggle("hidden", !showWonItems);
  refs.itemWonHeader.closest(".items-table")?.classList.toggle("shows-item-won", showWonItems);
  if (!items.length) {
    refs.itemsTableBody.innerHTML = `<tr><td colspan="${showWonItems ? 12 : 11}">Nenhum item cadastrado.</td></tr>`;
    return;
  }
  preserveSelectableRowActionFocus(refs.itemsTableBody, () => {
    refs.itemsTableBody.innerHTML = items
      .map((item) => {
        const selected = Number(item.id) === Number(appState.currentItemId) ? " selected" : "";
        const won = Boolean(Number(item.is_won));
        const description = item.name || "";
        const descriptionTooltip = description ? ` title="${escapeHtml(description)}"` : "";
        const { manufacturer, model } = splitBrandModel(item.brand_model);
        const wonClass = showWonItems && won ? " item-won" : "";
        const wonCell = showWonItems
          ? `<td class="item-won-cell"><input class="item-won-checkbox" type="checkbox" data-item-won="${item.id}" aria-label="Marcar item ${item.item_number} como vencido" ${won ? "checked" : ""} ${isCurrentBidReadOnly() ? "disabled" : ""} /></td>`
          : "";
        return `
          <tr class="selectable${selected}${wonClass}" data-item-id="${item.id}">
            <td><button class="selectable-row-action" type="button" data-selectable-row-action="item" data-row-id="${item.id}" aria-label="Selecionar item ${escapeHtml(item.item_number)}">${escapeHtml(item.item_number)}</button></td>
            <td><strong class="table-item-description"${descriptionTooltip}>${escapeHtml(description || "—")}</strong>${model ? `<small class="table-secondary">Modelo: ${escapeHtml(model)}</small>` : ""}</td>
            <td>${escapeHtml(manufacturer || "—")}</td>
            <td>${escapeHtml(item.sales_unit || "")}</td>
            <td class="numeric">${item.required_quantity}</td>
            <td class="numeric">${money(item.estimated_value)}</td>
            <td class="numeric">${money(item.supplier_cost)}</td>
            <td class="numeric">${money(item.max_acceptable_value)}</td>
            <td class="numeric">${formatStoredProfitMargin(item)}</td>
            <td class="numeric">${money(item.minimum_bid)}</td>
            <td class="numeric">${formatStoredItemProfit(item)}</td>
            ${wonCell}
          </tr>
        `;
      })
      .join("");
  });

  refs.itemsTableBody.querySelectorAll("[data-item-id]").forEach((row) => {
    row.addEventListener("click", () => loadItem(Number(row.dataset.itemId)));
  });
  refs.itemsTableBody.querySelectorAll("[data-item-won]").forEach((checkbox) => {
    checkbox.addEventListener("click", (event) => event.stopPropagation());
    checkbox.addEventListener("change", withBlockingLoading(() => setItemWon(Number(checkbox.dataset.itemWon), checkbox.checked, checkbox), "Atualizando item…"));
  });
}

async function setItemWon(itemId, isWon, checkbox, errorElement = refs.itemFormError) {
  if (guardCurrentBidReadOnly(errorElement)) return;
  checkbox.disabled = true;
  errorElement.textContent = "";
  try {
    await store.setItemWon(itemId, isWon);
    await reloadData();
    showToast(isWon ? "Item marcado como vencido." : "Marcação de item vencido removida.");
  } catch (error) {
    checkbox.checked = !isWon;
    checkbox.disabled = false;
    errorElement.textContent = error.message;
  }
}

function formatStoredItemProfit(item) {
  if (!Number(item.max_acceptable_value) || !Number(item.supplier_cost)) return "";
  return money(calculateItemProfit(item.max_acceptable_value, item.supplier_cost, item.required_quantity));
}

function formatStoredProfitMargin(item) {
  if (item.profit_margin === null || item.profit_margin === undefined || item.profit_margin === "") return "";
  return formatProfitMargin(item.profit_margin);
}

function calculateItemProfit(finalValue, costValue, quantity) {
  return roundMoney((Number(finalValue) - Number(costValue)) * Number(quantity || 0));
}

function calculateProfitMargin(finalValue, costValue) {
  const final = Number(finalValue);
  const cost = Number(costValue);
  if (!final) return null;
  return roundMargin(((final - cost) / final) * 100);
}

function calculateValueWithMargin(costValue, marginValue) {
  const marginFactor = 1 - Number(marginValue) / 100;
  if (!Number.isFinite(marginFactor) || marginFactor <= 0) return null;
  return roundMoney(Number(costValue) / marginFactor);
}

function loadItem(itemId) {
  const item = currentItems().find((row) => Number(row.id) === Number(itemId));
  if (!item) return;
  appState.currentItemId = item.id;
  refs.itemNumber.value = item.item_number;
  refs.itemName.value = item.name || "";
  setSalesUnit(item.sales_unit || SALES_UNIT_OPTIONS[0]);
  refs.estimatedValue.value = item.estimated_value ? money(item.estimated_value) : "";
  refs.supplierCost.value = item.supplier_cost ? money(item.supplier_cost) : "";
  refs.maxValue.value = item.max_acceptable_value ? money(item.max_acceptable_value) : "";
  refs.minimumBid.value = item.minimum_bid ? money(item.minimum_bid) : "";
  refs.requiredQuantity.value = item.required_quantity ? item.required_quantity : "";
  refs.profitMargin.value = item.profit_margin === null ? "" : formatProfitMargin(item.profit_margin);
  updateValueWithMargin();
  updateItemProfit();
  refs.brandModel.value = item.brand_model || "";
  refs.technicalRegistrationText.value = item.technical_registration_text || item.description || "";
  appState.supplierLinksDraft = [...item.supplier_links];
  renderSupplierLinks();
  refs.selectedItemLabel.textContent = `Item ${item.item_number}`;
  refs.itemFormError.textContent = "";
  renderItems(currentItems());
}

function clearItemForm() {
  appState.currentItemId = null;
  refs.itemForm.reset();
  setSalesUnit(SALES_UNIT_OPTIONS[0]);
  appState.supplierLinksDraft = [];
  renderSupplierLinks();
  updateValueWithMargin();
  updateItemProfit();
  refs.selectedItemLabel.textContent = "Novo item";
  refs.itemFormError.textContent = "";
  renderItems(currentItems());
}

function addSupplierLink() {
  if (guardCurrentBidReadOnly(refs.itemFormError)) return;
  refs.itemFormError.textContent = "";
  const link = normalizeSupplierEntry(refs.supplierLinkInput.value);
  if (!link) {
    refs.itemFormError.textContent = "Informe um link ou nome de fornecedor.";
    return;
  }
  if (appState.supplierLinksDraft.some((currentLink) => currentLink.toLowerCase() === link.toLowerCase())) {
    refs.itemFormError.textContent = "Este fornecedor já foi cadastrado.";
    return;
  }
  appState.supplierLinksDraft.push(link);
  refs.supplierLinkInput.value = "";
  renderSupplierLinks();
  refs.supplierLinkInput.focus();
}

function removeSupplierLink(index) {
  if (guardCurrentBidReadOnly(refs.itemFormError)) return;
  appState.supplierLinksDraft.splice(index, 1);
  renderSupplierLinks();
}

function renderSupplierLinks() {
  if (!appState.supplierLinksDraft.length) {
    refs.supplierLinksList.innerHTML = `<span class="supplier-links-empty">Nenhum fornecedor cadastrado.</span>`;
    return;
  }
  refs.supplierLinksList.innerHTML = appState.supplierLinksDraft
    .map(
      (link, index) => `
        <div class="supplier-link-row">
          ${renderSupplierEntry(link)}
          <button class="delete-supplier-link" type="button" data-delete-supplier-link="${index}" aria-label="Excluir fornecedor ${index + 1}" title="Excluir fornecedor" ${isCurrentBidReadOnly() ? "disabled" : ""}>×</button>
        </div>
      `
    )
    .join("");
  refs.supplierLinksList.querySelectorAll("[data-delete-supplier-link]").forEach((button) => {
    button.addEventListener("click", () => removeSupplierLink(Number(button.dataset.deleteSupplierLink)));
  });
}

async function saveItem(event) {
  event.preventDefault();
  refs.itemFormError.textContent = "";
  if (guardCurrentBidReadOnly(refs.itemFormError)) return;
  if (!appState.currentBidId) {
    refs.itemFormError.textContent = "Salve ou selecione um edital antes de cadastrar itens.";
    return;
  }
  try {
    const data = collectItemData();
    const savedBidId = appState.currentBidId;
    const savedItemNumber = Number(data.item_number);
    await store.saveItem(savedBidId, data, appState.currentItemId);
    await reloadData();
    loadBid(savedBidId);
    const savedItem = currentItems().find((item) => Number(item.item_number) === savedItemNumber);
    if (savedItem) loadItem(savedItem.id);
    showToast("Item salvo.");
  } catch (error) {
    refs.itemFormError.textContent = error.message;
  }
}

function collectItemData() {
  const itemNumber = parseIntRequired(refs.itemNumber.value, "Número do Item");
  const name = refs.itemName.value.trim();
  if (!name) throw new Error("Preencha a Descrição.");
  const quantity = refs.requiredQuantity.value.trim()
    ? parseDecimal(refs.requiredQuantity.value, "Quantidade Exigida", false, QUANTITY_FRACTION_DIGITS)
    : 0;
  const technicalText = refs.technicalRegistrationText.value.trim();
  const supplierCost = parseDecimal(refs.supplierCost.value, "Valor de Custo", false);
  const finalValue = parseDecimal(refs.maxValue.value, "Valor Final", false);
  const profitMargin = refs.profitMargin.value.trim()
    ? parseProfitMargin(refs.profitMargin.value)
    : null;
  const currentItem = currentItems().find((item) => Number(item.id) === Number(appState.currentItemId));
  return {
    item_number: itemNumber,
    name,
    description: technicalText,
    technical_registration_text: technicalText,
    estimated_value: parseDecimal(refs.estimatedValue.value, "Estimado no Edital", false),
    max_acceptable_value: finalValue,
    minimum_bid: parseDecimal(refs.minimumBid.value, "Lance Mínimo", false),
    brand_model: refs.brandModel.value.trim(),
    is_won: Number(currentItem?.is_won || 0),
    supplier_cost: supplierCost,
    profit_margin: profitMargin,
    supplier_link: appState.supplierLinksDraft[0] || "",
    supplier_links: [...appState.supplierLinksDraft],
    sales_unit: refs.salesUnit.value || SALES_UNIT_OPTIONS[0],
    required_quantity: quantity,
  };
}

async function deleteCurrentItem() {
  if (guardCurrentBidReadOnly(refs.itemFormError)) return;
  if (!appState.currentItemId) {
    showToast("Selecione um item.");
    return;
  }
  if (!confirm("Excluir o item selecionado?")) return;
  await store.deleteItem(appState.currentItemId);
  await reloadData();
  clearItemForm();
  loadBid(appState.currentBidId);
  showToast("Item excluído.");
}

function renderDocuments(documents) {
  if (!documents.length) {
    refs.documentsTableBody.innerHTML = `<tr><td colspan="3">Nenhum documento cadastrado.</td></tr>`;
    return;
  }
  preserveSelectableRowActionFocus(refs.documentsTableBody, () => {
    refs.documentsTableBody.innerHTML = documents
      .map((documentRow) => {
        const selected = Number(documentRow.id) === Number(appState.currentDocumentId) ? " selected" : "";
        const warning = documentRow.has_document ? "" : " warning-row";
        return `
          <tr class="selectable${selected}${warning}" data-document-id="${documentRow.id}">
            <td><button class="selectable-row-action" type="button" data-selectable-row-action="document" data-row-id="${documentRow.id}" aria-label="Selecionar documento ${escapeHtml(documentRow.document_type || "sem tipo")}">${escapeHtml(documentRow.document_type || "")}</button></td>
            <td>${escapeHtml(documentRow.description || "")}</td>
            <td>${documentRow.has_document ? "Sim" : "Não"}</td>
          </tr>
        `;
      })
      .join("");
  });

  refs.documentsTableBody.querySelectorAll("[data-document-id]").forEach((row) => {
    row.addEventListener("click", () => loadDocument(Number(row.dataset.documentId)));
  });
}

function loadDocument(documentId) {
  const documentRow = currentDocuments().find((row) => Number(row.id) === Number(documentId));
  if (!documentRow) return;
  appState.currentDocumentId = documentRow.id;
  refs.documentType.value = documentRow.document_type || "";
  refs.hasDocument.checked = Boolean(documentRow.has_document);
  refs.documentDescription.value = documentRow.description || "";
  refs.selectedDocumentLabel.textContent = documentRow.document_type || "Documento";
  refs.documentFormError.textContent = "";
  renderDocuments(currentDocuments());
}

function clearDocumentForm() {
  appState.currentDocumentId = null;
  refs.documentForm.reset();
  refs.hasDocument.checked = false;
  refs.selectedDocumentLabel.textContent = "Novo documento";
  refs.documentFormError.textContent = "";
  renderDocuments(currentDocuments());
}

async function saveDocument(event) {
  event.preventDefault();
  refs.documentFormError.textContent = "";
  if (guardCurrentBidReadOnly(refs.documentFormError)) return;
  if (!appState.currentBidId) {
    refs.documentFormError.textContent = "Salve ou selecione um edital antes de cadastrar documentos.";
    return;
  }
  try {
    const data = collectDocumentData();
    await store.saveDocument(appState.currentBidId, data, appState.currentDocumentId);
    await reloadData();
    clearDocumentForm();
    loadBid(appState.currentBidId);
    showToast("Documento salvo.");
  } catch (error) {
    refs.documentFormError.textContent = error.message;
  }
}

function collectDocumentData() {
  const documentType = refs.documentType.value.trim();
  if (!documentType) throw new Error("Preencha o Tipo de Documento.");
  return {
    document_type: documentType,
    description: refs.documentDescription.value.trim(),
    has_document: refs.hasDocument.checked ? 1 : 0,
  };
}

async function deleteCurrentDocument() {
  if (guardCurrentBidReadOnly(refs.documentFormError)) return;
  if (!appState.currentDocumentId) {
    showToast("Selecione um documento.");
    return;
  }
  if (!confirm("Excluir o documento selecionado?")) return;
  await store.deleteDocument(appState.currentDocumentId);
  await reloadData();
  clearDocumentForm();
  loadBid(appState.currentBidId);
  showToast("Documento excluído.");
}

function renderFailures(failures) {
  if (!failures.length) {
    refs.failuresTableBody.innerHTML = `<tr><td colspan="3">Nenhuma falha cadastrada.</td></tr>`;
    return;
  }
  preserveSelectableRowActionFocus(refs.failuresTableBody, () => {
    refs.failuresTableBody.innerHTML = failures
      .map((failure) => {
        const selected = Number(failure.id) === Number(appState.currentFailureId) ? " selected" : "";
        return `
          <tr class="selectable${selected}" data-failure-id="${failure.id}">
            <td><button class="selectable-row-action" type="button" data-selectable-row-action="failure" data-row-id="${failure.id}" aria-label="Selecionar falha ${escapeHtml(failure.failure_type || "sem tipo")}">${escapeHtml(failure.failure_type || "")}</button></td>
            <td>${escapeHtml(failure.description || "")}</td>
            <td>${escapeHtml(failure.action_plan || "")}</td>
          </tr>
        `;
      })
      .join("");
  });

  refs.failuresTableBody.querySelectorAll("[data-failure-id]").forEach((row) => {
    row.addEventListener("click", () => loadFailure(Number(row.dataset.failureId)));
  });
}

function loadFailure(failureId) {
  const failure = currentFailures().find((row) => Number(row.id) === Number(failureId));
  if (!failure) return;
  appState.currentFailureId = failure.id;
  refs.failureType.value = failure.failure_type || "";
  refs.failureDescription.value = failure.description || "";
  refs.failureActionPlan.value = failure.action_plan || "";
  refs.selectedFailureLabel.textContent = failure.failure_type || "Falha";
  refs.failureFormError.textContent = "";
  renderFailures(currentFailures());
}

function clearFailureForm() {
  appState.currentFailureId = null;
  refs.failureForm.reset();
  refs.selectedFailureLabel.textContent = "Nova falha";
  refs.failureFormError.textContent = "";
  renderFailures(currentFailures());
}

async function saveFailure(event) {
  event.preventDefault();
  refs.failureFormError.textContent = "";
  if (guardCurrentBidReadOnly(refs.failureFormError)) return;
  if (!appState.currentBidId) {
    refs.failureFormError.textContent = "Salve ou selecione um edital antes de cadastrar falhas.";
    return;
  }
  if (!shouldShowFailureHistory()) {
    refs.failureFormError.textContent = "Altere o status do edital para Desclassificado antes de cadastrar falhas.";
    return;
  }
  try {
    const data = collectFailureData();
    await store.saveFailure(appState.currentBidId, data, appState.currentFailureId);
    await reloadData();
    clearFailureForm();
    loadBid(appState.currentBidId);
    setPage("failures");
    showToast("Falha salva.");
  } catch (error) {
    refs.failureFormError.textContent = error.message;
  }
}

function collectFailureData() {
  const failureType = refs.failureType.value.trim();
  const description = refs.failureDescription.value.trim();
  if (!failureType) throw new Error("Preencha o Tipo de Falha.");
  if (!description) throw new Error("Preencha a Descrição.");
  return {
    failure_type: failureType,
    description,
    action_plan: refs.failureActionPlan.value.trim(),
  };
}

async function deleteCurrentFailure() {
  if (guardCurrentBidReadOnly(refs.failureFormError)) return;
  if (!appState.currentFailureId) {
    showToast("Selecione uma falha.");
    return;
  }
  if (!confirm("Excluir a falha selecionada?")) return;
  await store.deleteFailure(appState.currentFailureId);
  await reloadData();
  clearFailureForm();
  loadBid(appState.currentBidId);
  setPage("failures");
  showToast("Falha excluída.");
}

function currentQuotation() {
  return appState.quotations.find((quotation) => Number(quotation.id) === Number(appState.currentQuotationId)) || null;
}


function supplierSearchText(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
}

function parseSupplierTags(value) {
  const seen = new Set();
  return String(value).split(/[,;\n]/).map((tag) => tag.trim()).filter((tag) => {
    const key = supplierSearchText(tag);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function clearSupplierForm() {
  $("supplierForm").reset();
  $("supplierId").value = "";
  $("supplierFormTitle").textContent = "Novo fornecedor";
  $("supplierMessage").textContent = "";
}

function openSupplierModal(record = null) {
  clearSupplierForm();
  if (record) {
    $("supplierId").value = record.id;
    $("supplierName").value = record.name;
    $("supplierWebsite").value = record.website;
    $("supplierContact").value = record.contact;
    $("supplierTags").value = record.tags.join(", ");
    $("supplierFormTitle").textContent = "Editar fornecedor";
  }
  if (!refs.supplierModal.open) refs.supplierModal.showModal();
  requestAnimationFrame(() => $("supplierName").focus());
}

function closeSupplierModal() {
  if (refs.supplierModal.open) refs.supplierModal.close();
  clearSupplierForm();
}

async function saveSupplier(event) {
  event.preventDefault();
  $("supplierMessage").textContent = "";
  const record = {
    name: $("supplierName").value.trim(),
    website: $("supplierWebsite").value.trim(),
    contact: $("supplierContact").value.trim(),
    tags: parseSupplierTags($("supplierTags").value),
  };
  try {
    if (!record.name) throw new Error("Informe o nome do fornecedor.");
    if (record.website && !/^https?:\/\//i.test(record.website)) throw new Error("Informe um site iniciado por https:// ou http://.");
    const savedId = await store.saveSupplier(record, $("supplierId").value);
    appState.currentSupplierId = savedId;
    await reloadData();
    closeSupplierModal();
    showToast("Fornecedor salvo com sucesso.");
  } catch (error) {
    $("supplierMessage").textContent = error.message || "Não foi possível salvar o fornecedor. Tente novamente.";
  }
}

function currentSupplier() {
  return appState.suppliers.find((supplier) => Number(supplier.id) === Number(appState.currentSupplierId)) || null;
}

function currentSupplierProducts() {
  if (!appState.currentSupplierId) return [];
  return appState.supplierProducts.filter((product) => Number(product.supplier_id) === Number(appState.currentSupplierId));
}

function supplierInitials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts.length === 1 ? parts[0].slice(0, 2) : `${parts[0][0]}${parts.at(-1)[0]}`).toLocaleUpperCase("pt-BR");
}

function supplierTagsMarkup(tags, maximum = Infinity) {
  const visible = tags.slice(0, maximum);
  const hidden = tags.length - visible.length;
  return visible.map((tag) => `<span class="supplier-tag">${escapeHtml(tag)}</span>`).join("")
    + (hidden > 0 ? `<span class="supplier-tag">+${hidden}</span>` : "");
}

function populateSupplierTagFilters() {
  const selectedSupplierTag = refs.supplierTagFilter.value;
  const allTags = [...new Set([
    ...appState.suppliers.flatMap((supplier) => supplier.tags),
    ...appState.supplierProducts.flatMap((product) => product.tags),
  ])].sort((a, b) => a.localeCompare(b, "pt-BR"));
  refs.supplierTagFilter.innerHTML = `<option value="">Todas as tags</option>${allTags.map((tag) => `<option value="${escapeHtml(tag)}">${escapeHtml(tag)}</option>`).join("")}`;
  if (allTags.includes(selectedSupplierTag)) refs.supplierTagFilter.value = selectedSupplierTag;
}

function renderSupplierContact(supplier) {
  const parts = String(supplier.contact || "").split(/[,;\n]/).map((part) => part.trim()).filter(Boolean);
  const website = /^https?:\/\//i.test(supplier.website)
    ? `<a href="${escapeHtml(supplier.website)}" target="_blank" rel="noopener noreferrer">◎ ${escapeHtml(supplier.website)}</a>`
    : "";
  const contacts = parts.map((part) => {
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(part)) return `<a href="mailto:${escapeHtml(part)}">✉ ${escapeHtml(part)}</a>`;
    if (/^[+()\d\s-]{8,}$/.test(part)) return `<a href="tel:${escapeHtml(part.replace(/[^+\d]/g, ""))}">⌕ ${escapeHtml(part)}</a>`;
    return `<span>● ${escapeHtml(part)}</span>`;
  }).join("");
  refs.supplierContactLinks.innerHTML = website + contacts || `<span>Contato não informado</span>`;
}

function renderSuppliers() {
  populateSupplierTagFilters();
  const terms = supplierSearchText($("supplierSearch").value).trim().split(/\s+/).filter(Boolean);
  const selectedTag = supplierSearchText(refs.supplierTagFilter.value);
  const productCounts = new Map(appState.suppliers.map((supplier) => [Number(supplier.id), appState.supplierProducts.filter((product) => Number(product.supplier_id) === Number(supplier.id)).length]));
  const rows = appState.suppliers.filter((supplier) => {
    const products = appState.supplierProducts.filter((product) => Number(product.supplier_id) === Number(supplier.id));
    const searchable = supplierSearchText([
      supplier.name,
      supplier.website,
      supplier.contact,
      ...supplier.tags,
      ...products.flatMap((product) => [product.name, product.sku, product.model, product.manufacturer, ...product.tags]),
    ].join(" "));
    const tags = [...supplier.tags, ...products.flatMap((product) => product.tags)].map(supplierSearchText);
    return terms.every((term) => searchable.includes(term)) && (!selectedTag || tags.includes(selectedTag));
  });
  const sortMode = refs.supplierSort.value;
  rows.sort((a, b) => sortMode === "products-desc"
    ? productCounts.get(Number(b.id)) - productCounts.get(Number(a.id)) || a.name.localeCompare(b.name, "pt-BR")
    : sortMode === "products-asc"
      ? productCounts.get(Number(a.id)) - productCounts.get(Number(b.id)) || a.name.localeCompare(b.name, "pt-BR")
      : a.name.localeCompare(b.name, "pt-BR"));
  $("supplierCount").textContent = `${rows.length} ${rows.length === 1 ? "fornecedor" : "fornecedores"}`;
  refs.suppliersList.innerHTML = rows.length
    ? rows.map((supplier) => `<button class="supplier-list-card ${Number(supplier.id) === Number(appState.currentSupplierId) ? "active" : ""}" type="button" data-supplier-id="${supplier.id}">
        <span class="supplier-avatar" aria-hidden="true">${escapeHtml(supplierInitials(supplier.name))}</span>
        <span class="supplier-card-copy"><strong>${escapeHtml(supplier.name)}</strong><small>${productCounts.get(Number(supplier.id))} ${productCounts.get(Number(supplier.id)) === 1 ? "produto" : "produtos"}</small><span class="supplier-tags">${supplierTagsMarkup(supplier.tags, 3)}</span></span>
        <span class="supplier-card-chevron" aria-hidden="true">›</span>
      </button>`).join("")
    : `<div class="empty-state compact-empty">${appState.suppliers.length ? "Nenhum fornecedor encontrado." : "Nenhum fornecedor cadastrado."}</div>`;
  if (!currentSupplier() && rows.length) appState.currentSupplierId = Number(rows[0].id);
  renderSupplierDetail();
}

function renderSupplierDetail() {
  const supplier = currentSupplier();
  refs.supplierEmptyDetail.classList.toggle("hidden", Boolean(supplier));
  refs.supplierDetailContent.classList.toggle("hidden", !supplier);
  if (!supplier) return;
  refs.supplierDetailAvatar.textContent = supplierInitials(supplier.name);
  refs.supplierDetailName.textContent = supplier.name;
  refs.supplierDetailSubtitle.textContent = supplier.tags[0] ? `Fornecedor de ${supplier.tags[0].toLocaleLowerCase("pt-BR")}` : "Fornecedor cadastrado";
  refs.supplierDetailTags.innerHTML = supplierTagsMarkup(supplier.tags, 10) || `<span class="supplier-tag">Sem tags</span>`;
  renderSupplierContact(supplier);
  renderSupplierProducts();
}

function populateSupplierProductTagFilter(products) {
  const selected = refs.supplierProductTagFilter.value;
  const tags = [...new Set(products.flatMap((product) => product.tags))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  refs.supplierProductTagFilter.innerHTML = `<option value="">Todas as tags</option>${tags.map((tag) => `<option value="${escapeHtml(tag)}">${escapeHtml(tag)}</option>`).join("")}`;
  if (tags.includes(selected)) refs.supplierProductTagFilter.value = selected;
}

function renderSupplierProducts() {
  const products = currentSupplierProducts();
  populateSupplierProductTagFilter(products);
  const terms = supplierSearchText(refs.supplierProductSearch.value).trim().split(/\s+/).filter(Boolean);
  const selectedTag = supplierSearchText(refs.supplierProductTagFilter.value);
  const visible = products.filter((product) => {
    const searchable = supplierSearchText([product.name, product.sku, product.model, product.manufacturer, product.technical_text, ...product.tags].join(" "));
    return terms.every((term) => searchable.includes(term)) && (!selectedTag || product.tags.map(supplierSearchText).includes(selectedTag));
  });
  refs.supplierProductTotal.textContent = String(products.length);
  refs.supplierProductsStatus.textContent = `Mostrando ${visible.length} de ${products.length} ${products.length === 1 ? "produto" : "produtos"}`;
  refs.supplierProductsTableBody.innerHTML = visible.length
    ? visible.map((product) => `<tr class="supplier-product-row" data-supplier-product-id="${product.id}" tabindex="0">
        <td><span class="supplier-product-name"><strong>${escapeHtml(product.name)}</strong><small>${product.sku ? `SKU: ${escapeHtml(product.sku)}` : "SKU não informado"}</small></span></td>
        <td><div class="supplier-product-tags">${supplierTagsMarkup(product.tags, 3)}</div></td>
        <td><strong>${money(product.average_price)}</strong></td>
        <td><div class="supplier-product-actions"><button class="supplier-product-icon-action" type="button" data-edit-supplier-product="${product.id}" aria-label="Editar ${escapeHtml(product.name)}">✎</button><button class="supplier-product-icon-action danger" type="button" data-delete-supplier-product="${product.id}" aria-label="Excluir ${escapeHtml(product.name)}">♲</button></div></td>
      </tr>`).join("")
    : `<tr><td colspan="4"><div class="empty-state compact-empty">${products.length ? "Nenhum produto encontrado." : "Nenhum produto cadastrado para este fornecedor."}</div></td></tr>`;
}

function handleSupplierProductTableClick(event) {
  const deleteButton = event.target.closest("[data-delete-supplier-product]");
  if (deleteButton) {
    event.stopPropagation();
    void deleteSupplierProduct(Number(deleteButton.dataset.deleteSupplierProduct));
    return;
  }
  const target = event.target.closest("[data-edit-supplier-product], [data-supplier-product-id]");
  if (!target) return;
  const id = Number(target.dataset.editSupplierProduct || target.dataset.supplierProductId);
  const product = appState.supplierProducts.find((row) => Number(row.id) === id);
  if (product) openSupplierProductModal(product);
}

function openSupplierProductModal(product = null) {
  if (!currentSupplier()) return;
  clearSupplierProductForm();
  if (product) {
    appState.currentSupplierProductId = product.id;
    $("supplierProductId").value = product.id;
    refs.supplierProductName.value = product.name;
    refs.supplierProductSku.value = product.sku;
    refs.supplierProductModel.value = product.model;
    refs.supplierProductManufacturer.value = product.manufacturer;
    refs.supplierProductTags.value = product.tags.join(", ");
    refs.supplierProductAveragePrice.value = product.average_price ? money(product.average_price) : "";
    refs.supplierProductTechnicalText.value = product.technical_text;
    appState.supplierProductSpecificationsDraft = product.technical_specifications.map((item) => ({ ...item }));
    refs.supplierProductModalTitle.textContent = "Editar produto";
    refs.deleteSupplierProductButton.classList.remove("hidden");
    renderSupplierProductSpecifications();
  }
  if (!refs.supplierProductModal.open) refs.supplierProductModal.showModal();
  resizeTextarea(refs.supplierProductTechnicalText);
  requestAnimationFrame(() => refs.supplierProductName.focus());
}

function closeSupplierProductModal() {
  if (refs.supplierProductModal.open) refs.supplierProductModal.close();
  clearSupplierProductForm();
}

function clearSupplierProductForm(options = {}) {
  refs.supplierProductForm.reset();
  appState.currentSupplierProductId = null;
  appState.supplierProductSpecificationsDraft = [];
  $("supplierProductId").value = "";
  refs.supplierProductModalTitle.textContent = "Cadastrar produto";
  refs.supplierProductFormError.textContent = "";
  refs.deleteSupplierProductButton.classList.add("hidden");
  renderSupplierProductSpecifications();
  resizeTextarea(refs.supplierProductTechnicalText);
  if (options.focus && refs.supplierProductModal.open) refs.supplierProductName.focus();
}

async function saveSupplierProduct(event) {
  event.preventDefault();
  refs.supplierProductFormError.textContent = "";
  try {
    const supplier = currentSupplier();
    if (!supplier) throw new Error("Selecione um fornecedor.");
    const name = refs.supplierProductName.value.trim();
    if (!name) throw new Error("Informe o nome do produto.");
    const averagePrice = parseDecimal(refs.supplierProductAveragePrice.value, "Preço médio", false);
    await store.saveSupplierProduct(supplier.id, {
      name,
      sku: refs.supplierProductSku.value.trim(),
      model: refs.supplierProductModel.value.trim(),
      manufacturer: refs.supplierProductManufacturer.value.trim(),
      technical_text: refs.supplierProductTechnicalText.value.trim(),
      technical_specifications: normalizeTechnicalSpecifications(appState.supplierProductSpecificationsDraft),
      tags: parseSupplierTags(refs.supplierProductTags.value),
      average_price: averagePrice,
    }, appState.currentSupplierProductId);
    await reloadData();
    closeSupplierProductModal();
    showToast("Produto do fornecedor salvo.");
  } catch (error) {
    refs.supplierProductFormError.textContent = error.message || "Não foi possível salvar o produto.";
  }
}

async function deleteSupplierProduct(productId) {
  const product = appState.supplierProducts.find((row) => Number(row.id) === Number(productId));
  if (!product || !confirm(`Excluir o produto ${product.name}?`)) return;
  await store.deleteSupplierProduct(product.id);
  if (Number(appState.currentSupplierProductId) === Number(product.id)) closeSupplierProductModal();
  await reloadData();
  showToast("Produto excluído.");
}

async function deleteCurrentSupplierProduct() {
  if (appState.currentSupplierProductId) await deleteSupplierProduct(appState.currentSupplierProductId);
}

function addSupplierProductSpecification() {
  appState.supplierProductSpecificationsDraft.push({ name: "", required: "", offered: "" });
  refs.supplierProductSpecificationsSection.open = true;
  renderSupplierProductSpecifications();
  refs.supplierProductSpecificationsList.querySelector(`[data-supplier-specification-index="${appState.supplierProductSpecificationsDraft.length - 1}"][data-supplier-specification-field="name"]`)?.focus();
}

function updateSupplierProductSpecificationDraft(event) {
  const input = event.target.closest("[data-supplier-specification-index][data-supplier-specification-field]");
  if (!input) return;
  const specification = appState.supplierProductSpecificationsDraft[Number(input.dataset.supplierSpecificationIndex)];
  if (specification) specification[input.dataset.supplierSpecificationField] = input.value;
}

function handleSupplierProductSpecificationAction(event) {
  const button = event.target.closest("[data-delete-supplier-specification]");
  if (!button) return;
  appState.supplierProductSpecificationsDraft.splice(Number(button.dataset.deleteSupplierSpecification), 1);
  renderSupplierProductSpecifications();
}

function renderSupplierProductSpecifications() {
  refs.supplierProductSpecificationsList.innerHTML = appState.supplierProductSpecificationsDraft.length
    ? appState.supplierProductSpecificationsDraft.map((specification, index) => `<div class="quotation-specification-card">
        <div class="quotation-specification-name-row"><label>Nome da especificação<input value="${escapeHtml(specification.name)}" data-supplier-specification-index="${index}" data-supplier-specification-field="name" placeholder="Ex.: Memória RAM" /></label><button class="quotation-delete-specification" type="button" data-delete-supplier-specification="${index}" aria-label="Excluir especificação ${index + 1}">🗑</button></div>
        <div class="quotation-specification-values"><label>Requisito<input value="${escapeHtml(specification.required)}" data-supplier-specification-index="${index}" data-supplier-specification-field="required" placeholder="Ex.: Mínimo 12 GB" /></label><label>Produto ofertado<input value="${escapeHtml(specification.offered)}" data-supplier-specification-index="${index}" data-supplier-specification-field="offered" placeholder="Ex.: 16 GB" /></label></div>
      </div>`).join("")
    : `<p class="quotation-specifications-empty">Nenhuma especificação cadastrada.</p>`;
}

function currentQuotationItems() {
  if (!appState.currentQuotationId) return [];
  return appState.quotationItems.filter((item) => Number(item.quotation_id) === Number(appState.currentQuotationId));
}

function placeQuotationEditor(page) {
  const target = page === "items" ? refs.bidQuotationEditorHost : refs.quotationEditorHome;
  if (refs.quotationEditor.parentElement !== target) target.append(refs.quotationEditor);
  if (page !== "items") {
    refs.quotationEditor.classList.remove("hidden");
    refs.clearQuotationButton.textContent = "Limpar";
    refs.deleteQuotationButton.classList.toggle("hidden", !currentQuotation());
  }
}

function fillQuotationForm(quotation) {
  appState.currentQuotationId = quotation.id;
  appState.currentQuotationItemId = null;
  refs.quotationId.value = String(quotation.id);
  refs.quotationOpeningDate.value = toDateInputValue(quotation.opening_date);
  refs.quotationEdital.value = quotation.edital;
  refs.quotationAgency.value = quotation.agency;
  refs.quotationCity.value = quotation.city;
  refs.quotationCep.value = formatCep(quotation.cep);
  refs.quotationDeliveryDeadline.value = quotation.delivery_deadline;
  refs.selectedQuotationLabel.textContent = `Edital ${quotation.edital}`;
  refs.quotationFormError.textContent = "";
  refs.deleteQuotationButton.classList.remove("hidden");
  clearQuotationItemForm();
}

function resetQuotationFormValues() {
  closeQuotationItemModal();
  appState.currentQuotationId = null;
  appState.currentQuotationItemId = null;
  refs.quotationForm.reset();
  refs.quotationId.value = "";
  refs.selectedQuotationLabel.textContent = "Novo orçamento";
  refs.quotationFormError.textContent = "";
  refs.deleteQuotationButton.classList.add("hidden");
  clearQuotationItemForm();
}

function prepareBidQuotationEditor(bid = currentBid()) {
  const quotation = bid?.quotation_id
    ? appState.quotations.find((row) => Number(row.id) === Number(bid.quotation_id))
    : null;
  if (quotation) fillQuotationForm(quotation);
  else resetQuotationFormValues();
}

function renderBidQuotationWorkspace() {
  const bid = currentBid();
  const quotation = bid?.quotation_id
    ? appState.quotations.find((row) => Number(row.id) === Number(bid.quotation_id))
    : null;
  const creating = Boolean(bid && appState.bidQuotationCreating && !quotation);
  if (quotation && Number(appState.currentQuotationId) !== Number(quotation.id)) fillQuotationForm(quotation);

  refs.bidQuotationEmptyState.classList.toggle("hidden", !bid || Boolean(quotation) || creating);
  refs.bidQuotationSummary.classList.toggle("hidden", !quotation);
  refs.bidQuotationEditorHost.classList.toggle("hidden", !quotation && !creating);
  refs.quotationEditor.classList.toggle("hidden", !quotation && !creating);
  refs.linkExistingBidQuotationButton.disabled = !bid || isCurrentBidReadOnly();
  refs.createBidQuotationButton.disabled = !bid || isCurrentBidReadOnly();
  refs.changeBidQuotationButton.disabled = !bid || isCurrentBidReadOnly();

  if (quotation) {
    refs.bidQuotationSummaryTitle.textContent = `#${quotation.id} · ${quotation.edital}`;
    refs.bidQuotationSummaryDescription.textContent = [
      quotation.agency,
      quotation.cep ? `CEP ${quotation.cep}` : "",
      quotation.delivery_deadline ? `Prazo: ${quotation.delivery_deadline}` : "",
    ].filter(Boolean).join(" · ");
  }

  refs.deleteQuotationButton.classList.add("hidden");
  refs.clearQuotationButton.textContent = creating ? "Cancelar" : "Descartar alterações";
  const readOnly = isCurrentBidReadOnly();
  refs.quotationForm.querySelectorAll("input, button").forEach((element) => {
    if (element === refs.clearQuotationButton) element.disabled = false;
    else element.disabled = readOnly;
  });
  refs.openQuotationItemModalButton.disabled = !quotation || readOnly;
  renderQuotationItems();
}

async function startBidQuotationCreation() {
  const bid = currentBid();
  if (!bid || guardCurrentBidReadOnly()) return;
  const savedId = await store.saveQuotation({
    opening_date: null,
    edital: bidDisplayNumber(bid),
    agency: bid.buyer_agency || "",
    city: "",
    cep: "",
    delivery_deadline: "",
  });
  await store.setBidQuotation(bid.id, savedId);
  appState.currentQuotationId = savedId;
  appState.selectedBidQuotationId = savedId;
  appState.bidQuotationCreating = false;
  await reloadData();
  loadBid(bid.id, { history: "none" });
  loadQuotation(savedId, { scroll: false, stayOnPage: true });
  openQuotationItemModal();
  showToast("Orçamento criado. Cadastre o primeiro item.");
}

function setQuotationListCollapsed(collapsed) {
  appState.quotationListCollapsed = Boolean(collapsed);
  refs.quotationsListPanel.classList.toggle("is-collapsed", appState.quotationListCollapsed);
  refs.quotationsListContent.hidden = appState.quotationListCollapsed;
  refs.selectedQuotationSummary.classList.toggle("hidden", !currentQuotation() || !appState.quotationListCollapsed);
  refs.quotationsListToggle.setAttribute("aria-expanded", String(!appState.quotationListCollapsed));
  refs.quotationsListToggleLabel.textContent = appState.quotationListCollapsed ? "Mostrar lista" : "Recolher lista";
}

function renderQuotations() {
  const count = appState.quotations.length;
  const quotation = currentQuotation();
  refs.quotationCountLabel.textContent = `${count} ${count === 1 ? "orçamento" : "orçamentos"}`;
  refs.selectedQuotationSummary.textContent = quotation ? `Edital ${quotation.edital} selecionado` : "";
  setQuotationListCollapsed(appState.quotationListCollapsed);
  renderQuotationList();
  renderQuotationItems();
}

function handleQuotationSort(event) {
  const button = event.target.closest("[data-quotation-sort]");
  if (!button) return;

  const sortKey = button.dataset.quotationSort;
  if (appState.quotationSortKey === sortKey) {
    appState.quotationSortDirection = appState.quotationSortDirection === "ascending" ? "descending" : "ascending";
  } else {
    appState.quotationSortKey = sortKey;
    appState.quotationSortDirection = sortKey === "opening_date" ? "descending" : "ascending";
  }

  renderQuotationList();
}

function renderQuotationList() {
  updateQuotationSortHeaders();
  const count = appState.quotations.length;
  const itemsByQuotation = new Map();
  appState.quotationItems.forEach((item) => {
    const quotationId = Number(item.quotation_id);
    if (!itemsByQuotation.has(quotationId)) itemsByQuotation.set(quotationId, []);
    itemsByQuotation.get(quotationId).push(item);
  });
  const quotations = appState.quotations.map((quotation, index) => {
    const items = itemsByQuotation.get(Number(quotation.id)) || [];
    const total = items.reduce((sum, item) => roundMoney(sum + Number(item.total || 0)), 0);
    return {
      quotation,
      index,
      openingDate: sortableQuotationDate(quotation.opening_date),
      edital: quotation.edital,
      location: [quotation.city, quotation.cep].filter(Boolean).join(" · "),
      itemCount: items.length,
      total,
    };
  });
  const sortKey = appState.quotationSortKey;
  const direction = appState.quotationSortDirection === "ascending" ? 1 : -1;
  const sortValues = {
    opening_date: "openingDate",
    edital: "edital",
    location: "location",
    items_count: "itemCount",
    total: "total",
  };
  quotations.sort((left, right) => {
    const property = sortValues[sortKey] || sortValues.opening_date;
    const leftValue = left[property];
    const rightValue = right[property];
    const leftEmpty = leftValue == null || (typeof leftValue === "string" && !leftValue.trim());
    const rightEmpty = rightValue == null || (typeof rightValue === "string" && !rightValue.trim());
    if (leftEmpty !== rightEmpty) return leftEmpty ? 1 : -1;

    let comparison = 0;
    if (!leftEmpty && typeof leftValue === "number" && typeof rightValue === "number") {
      comparison = leftValue - rightValue;
    } else if (!leftEmpty) {
      comparison = String(leftValue).localeCompare(String(rightValue), "pt-BR", { numeric: true, sensitivity: "base" });
    }
    return comparison ? comparison * direction : left.index - right.index;
  });

  if (!count) {
    refs.quotationsTableBody.innerHTML = `<tr><td colspan="5"><div class="empty-state compact-empty">Nenhum orçamento cadastrado.</div></td></tr>`;
  } else {
    refs.quotationsTableBody.innerHTML = quotations
      .map(({ quotation, itemCount, total, location }) => {
        const selected = Number(quotation.id) === Number(appState.currentQuotationId) ? " selected" : "";
        return `
          <tr class="selectable${selected}" tabindex="0" data-quotation-id="${quotation.id}">
            <td>${escapeHtml(formatDateOnly(quotation.opening_date) || "—")}</td>
            <td><strong>${escapeHtml(quotation.edital)}</strong></td>
            <td>${escapeHtml(location || "—")}</td>
            <td class="numeric">${itemCount}</td>
            <td class="numeric"><strong>${money(total)}</strong></td>
          </tr>`;
      })
      .join("");
  }

  refs.quotationsTableBody.querySelectorAll("[data-quotation-id]").forEach((row) => {
    const open = () => loadQuotation(Number(row.dataset.quotationId));
    row.addEventListener("click", open);
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        open();
      }
    });
  });
}

function updateQuotationSortHeaders() {
  refs.quotationsListContent.querySelectorAll("[data-quotation-sort]").forEach((button) => {
    const sortKey = button.dataset.quotationSort;
    const active = sortKey === appState.quotationSortKey;
    const direction = active ? appState.quotationSortDirection : sortKey === "opening_date" ? "descending" : "ascending";
    const label = button.dataset.sortLabel;
    const header = button.closest("th");
    if (active) header.setAttribute("aria-sort", direction);
    else header.removeAttribute("aria-sort");
    button.setAttribute("aria-label", `Ordenar ${label} em ordem ${direction === "descending" ? "decrescente" : "crescente"}`);
    button.querySelector(".quotation-sort-indicator").textContent = active ? (direction === "descending" ? "↓" : "↑") : "↕";
  });
}

function sortableQuotationDate(value) {
  const match = String(value || "").match(/^(\d{4}-\d{2}-\d{2})(?:$|T)/);
  return match ? match[1] : "";
}

function loadQuotation(quotationId, options = {}) {
  const quotation = appState.quotations.find((row) => Number(row.id) === Number(quotationId));
  if (!quotation) return;
  setSyncNotice("");
  closeQuotationItemModal();
  appState.quotationListCollapsed = true;
  fillQuotationForm(quotation);
  renderQuotations();
  if (!options.stayOnPage) setPage("quotations", { history: options.history });
  else renderBidQuotationWorkspace();
  if (options.scroll !== false) refs.quotationForm.scrollIntoView({ behavior: "smooth", block: "start" });
}

function clearQuotationForm() {
  if (appState.activePage === "items" && appState.currentBidId) {
    const quotation = currentBid()?.quotation_id
      ? appState.quotations.find((row) => Number(row.id) === Number(currentBid().quotation_id))
      : null;
    appState.bidQuotationCreating = false;
    if (quotation) fillQuotationForm(quotation);
    else resetQuotationFormValues();
    renderBidQuotationWorkspace();
    return;
  }
  closeQuotationItemModal();
  appState.quotationListCollapsed = false;
  resetQuotationFormValues();
  renderQuotations();
  refs.quotationEdital.focus();
}

async function saveQuotation(event) {
  event.preventDefault();
  refs.quotationFormError.textContent = "";
  const edital = refs.quotationEdital.value.trim();
  if (!edital) {
    refs.quotationFormError.textContent = "Preencha o campo Edital.";
    refs.quotationEdital.focus();
    return;
  }
  const cepDigits = refs.quotationCep.value.replace(/\D/g, "");
  if (cepDigits && cepDigits.length !== 8) {
    refs.quotationFormError.textContent = "Informe um CEP com 8 dígitos.";
    refs.quotationCep.focus();
    return;
  }
  try {
    const bidContextId = appState.activePage === "items" ? appState.currentBidId : null;
    const savedId = await store.saveQuotation(
      {
        opening_date: refs.quotationOpeningDate.value || null,
        edital,
        agency: refs.quotationAgency.value.trim(),
        city: refs.quotationCity.value.trim(),
        cep: formatCep(cepDigits),
        delivery_deadline: refs.quotationDeliveryDeadline.value.trim(),
      },
      appState.currentQuotationId
    );
    if (bidContextId) await store.setBidQuotation(bidContextId, savedId);
    appState.currentQuotationId = savedId;
    appState.bidQuotationCreating = false;
    await reloadData();
    if (bidContextId) {
      loadBid(bidContextId, { history: "none" });
      loadQuotation(savedId, { scroll: false, stayOnPage: true });
      showToast("Orçamento salvo e vinculado ao edital.");
    } else {
      loadQuotation(savedId, { scroll: false });
      showToast("Orçamento salvo.");
    }
  } catch (error) {
    refs.quotationFormError.textContent = error.message;
  }
}

function requestDeleteCurrentQuotation() {
  const quotation = currentQuotation();
  if (!quotation) return;
  refs.deleteQuotationModal.dataset.quotationId = String(quotation.id);
  refs.deleteQuotationModalDescription.textContent = `Deseja excluir o orçamento do edital ${quotation.edital}? Ele deixará de aparecer no sistema, mas seus itens e demais dados permanecerão preservados.`;
  refs.deleteQuotationModal.showModal();
}

async function deleteCurrentQuotation(quotationId = appState.currentQuotationId) {
  const quotation = appState.quotations.find((row) => Number(row.id) === Number(quotationId));
  if (!quotation) return;
  try {
    await store.deleteQuotation(quotation.id);
    appState.currentQuotationId = null;
    appState.currentQuotationItemId = null;
    refs.quotationForm.reset();
    await reloadData();
    clearQuotationForm();
    showToast("Orçamento excluído da visualização. Os dados foram preservados.");
  } catch (error) {
    refs.quotationFormError.textContent = error.message;
  }
}

function renderQuotationItems() {
  const quotation = currentQuotation();
  const showWonItems = appState.activePage === "items" && shouldUseWonItems();
  refs.quotationItemWonHeader.classList.toggle("hidden", !showWonItems);
  refs.quotationItemWonHeader.closest(".quotation-items-table")?.classList.toggle("shows-item-won", showWonItems);
  refs.quotationItemsSection.classList.toggle("hidden", !quotation);
  refs.downloadQuotationItemsButton.disabled = !quotation;
  if (!quotation) {
    refs.quotationItemsTableBody.innerHTML = "";
    return;
  }
  const items = currentQuotationItems();
  refs.quotationItemsStatus.textContent = `${items.length} ${items.length === 1 ? "item cadastrado" : "itens cadastrados"}`;
  if (!items.length) {
    refs.quotationItemsTableBody.innerHTML = `<tr><td colspan="${showWonItems ? 11 : 10}"><div class="empty-state compact-empty">Nenhum item cadastrado neste orçamento.</div></td></tr>`;
    return;
  }
  refs.quotationItemsTableBody.innerHTML = items
    .map((item) => {
      const selected = Number(item.id) === Number(appState.currentQuotationItemId) ? " selected" : "";
      const description = item.description || "";
      const descriptionTooltip = description ? ` title="${escapeHtml(description)}"` : "";
      const bidItem = bidItemForQuotationItem(item, appState.currentBidId);
      const won = Boolean(Number(bidItem?.is_won));
      const wonClass = showWonItems && won ? " item-won" : "";
      const wonCell = showWonItems
        ? `<td class="item-won-cell"><input class="item-won-checkbox" type="checkbox" data-quotation-item-won="${bidItem?.id || ""}" aria-label="Marcar item ${item.item_number} como vencido" ${won ? "checked" : ""} ${!bidItem || isCurrentBidReadOnly() ? "disabled" : ""} /></td>`
        : "";
      return `
        <tr class="selectable${selected}${wonClass}" tabindex="0" data-quotation-item-id="${item.id}">
          <td><strong>${escapeHtml(formatNumber(item.item_number))}</strong></td>
          <td class="numeric">${money(item.minimum_bid)}</td>
          <td><strong class="table-item-description"${descriptionTooltip}>${escapeHtml(description || "—")}</strong>${item.model ? `<small class="table-secondary">Modelo: ${escapeHtml(item.model)}</small>` : ""}</td>
          <td>${escapeHtml(item.manufacturer || "—")}</td>
          <td class="numeric">${money(item.estimated_value)}</td>
          <td class="numeric">${money(item.supplier_cost)}</td>
          <td class="numeric">${formatQuotationFinalBidMargin(item)}</td>
          <td class="numeric">${escapeHtml(formatNumber(item.quantity))}</td>
          <td class="numeric"><strong>${money(item.total)}</strong></td>
          <td class="numeric"><strong>${money(calculateItemProfit(item.final_bid, item.supplier_cost, item.quantity))}</strong></td>
          ${wonCell}
        </tr>`;
    })
    .join("");

  refs.quotationItemsTableBody.querySelectorAll("[data-quotation-item-id]").forEach((row) => {
    const open = () => loadQuotationItem(Number(row.dataset.quotationItemId));
    row.addEventListener("click", open);
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        open();
      }
    });
  });
  refs.quotationItemsTableBody.querySelectorAll("[data-quotation-item-won]").forEach((checkbox) => {
    checkbox.addEventListener("click", (event) => event.stopPropagation());
    checkbox.addEventListener("keydown", (event) => event.stopPropagation());
    checkbox.addEventListener("change", withBlockingLoading(
      () => setItemWon(Number(checkbox.dataset.quotationItemWon), checkbox.checked, checkbox, refs.quotationFormError),
      "Atualizando item…"
    ));
  });
}

function bidItemForQuotationItem(quotationItem, bidId) {
  return appState.items.find(
    (item) => String(item.bid_id) === String(bidId) && (
      Number(item.quotation_item_id) === Number(quotationItem.id) ||
      (!item.quotation_item_id && Number(item.item_number) === Number(quotationItem.item_number))
    )
  );
}

function openQuotationItemModal() {
  if (!currentQuotation()) return;
  clearQuotationItemForm();
  refs.quotationItemModal.showModal();
  resizeTextarea(refs.quotationItemTechnicalText);
  requestAnimationFrame(() => refs.quotationItemNumber.focus());
}

function closeQuotationItemModal() {
  if (refs.quotationItemDiscardModal.open) refs.quotationItemDiscardModal.close();
  if (refs.quotationItemModal.open) {
    refs.quotationItemModal.close();
  }
}

function requestCloseQuotationItemModal() {
  if (!refs.quotationItemModal.open) return;
  if (!quotationItemFormHasUnsavedChanges()) {
    closeQuotationItemModal();
    return;
  }
  if (!refs.quotationItemDiscardModal.open) refs.quotationItemDiscardModal.showModal();
}

function discardQuotationItemChanges() {
  refs.quotationItemDiscardModal.close();
  closeQuotationItemModal();
}

function quotationItemFormSnapshot() {
  return JSON.stringify([
    refs.quotationItemNumber.value,
    refs.quotationItemDescription.value,
    refs.quotationItemModel.value,
    refs.quotationItemManufacturer.value,
    refs.quotationItemTechnicalText.value,
    appState.quotationSupplierLinksDraft,
    appState.quotationTechnicalSpecificationsDraft,
    refs.quotationItemEstimatedValue.value,
    refs.quotationItemSupplierCost.value,
    refs.quotationItemProfitMargin.value,
    refs.quotationItemFinalBid.value,
    refs.quotationItemMinimumBid.value,
    refs.quotationItemQuantity.value,
  ]);
}

function markQuotationItemFormPristine() {
  appState.quotationItemFormBaseline = quotationItemFormSnapshot();
}

function quotationItemFormHasUnsavedChanges() {
  return quotationItemFormSnapshot() !== appState.quotationItemFormBaseline;
}

function loadQuotationItem(itemId) {
  const item = currentQuotationItems().find((row) => Number(row.id) === Number(itemId));
  if (!item) return;
  appState.currentQuotationItemId = item.id;
  refs.quotationItemNumber.value = formatNumber(item.item_number);
  refs.quotationItemDescription.value = item.description;
  refs.quotationItemModel.value = item.model;
  refs.quotationItemManufacturer.value = item.manufacturer;
  refs.quotationItemTechnicalText.value = item.technical_text;
  appState.quotationSupplierLinksDraft = [...item.supplier_links];
  appState.quotationTechnicalSpecificationsDraft = item.technical_specifications.map((specification) => ({ ...specification }));
  renderQuotationItemSuppliers();
  renderQuotationTechnicalSpecifications();
  refs.quotationItemEstimatedValue.value = money(item.estimated_value);
  refs.quotationItemSupplierCost.value = item.supplier_cost ? money(item.supplier_cost) : "";
  refs.quotationItemProfitMargin.value = item.profit_margin === null ? "" : formatProfitMargin(item.profit_margin);
  refs.quotationItemFinalBid.value = money(item.final_bid);
  refs.quotationItemMinimumBid.value = item.minimum_bid ? money(item.minimum_bid) : "";
  refs.quotationItemQuantity.value = formatNumber(item.quantity);
  refs.quotationItemFormError.textContent = "";
  refs.deleteQuotationItemButton.classList.remove("hidden");
  refs.quotationItemModalTitle.textContent = "Editar item";
  updateQuotationValueWithMargin();
  updateQuotationFinalBidMarginIndicator();
  updateQuotationItemTotals();
  renderQuotationItems();
  markQuotationItemFormPristine();
  if (!refs.quotationItemModal.open) refs.quotationItemModal.showModal();
  resizeTextarea(refs.quotationItemTechnicalText);
  requestAnimationFrame(() => refs.quotationItemNumber.focus());
}

function clearQuotationItemForm(options = {}) {
  appState.currentQuotationItemId = null;
  refs.quotationItemForm.reset();
  appState.quotationSupplierLinksDraft = [];
  appState.quotationTechnicalSpecificationsDraft = [];
  renderQuotationItemSuppliers();
  renderQuotationTechnicalSpecifications();
  refs.quotationTechnicalSpecificationsSection.open = true;
  refs.quotationItemQuantity.value = "1";
  refs.quotationItemTotal.value = money(0);
  refs.quotationItemTotalProfit.value = money(0);
  updateQuotationValueWithMargin();
  updateQuotationFinalBidMarginIndicator();
  refs.quotationItemFormError.textContent = "";
  refs.deleteQuotationItemButton.classList.add("hidden");
  refs.quotationItemModalTitle.textContent = "Cadastrar item";
  resizeTextarea(refs.quotationItemTechnicalText);
  renderQuotationItems();
  markQuotationItemFormPristine();
  if (options.focus && refs.quotationItemModal.open) refs.quotationItemNumber.focus();
}

async function saveQuotationItem(event) {
  event.preventDefault();
  refs.quotationItemFormError.textContent = "";
  if (!appState.currentQuotationId) {
    refs.quotationItemFormError.textContent = "Salve o orçamento antes de cadastrar itens.";
    return;
  }
  try {
    const isEditing = Boolean(appState.currentQuotationItemId);
    const itemNumber = parseIntRequired(refs.quotationItemNumber.value, "ITEM");
    const duplicate = currentQuotationItems().find(
      (item) => Number(item.item_number) === Number(itemNumber) && Number(item.id) !== Number(appState.currentQuotationItemId)
    );
    if (duplicate) throw new Error("Já existe um item com este número neste orçamento.");
    const linkedBidIds = new Set(
      appState.bids
        .filter((bid) => Number(bid.quotation_id) === Number(appState.currentQuotationId))
        .map((bid) => bid.id)
    );
    const linkedBidConflict = appState.items.find(
      (item) =>
        linkedBidIds.has(item.bid_id) &&
        Number(item.item_number) === Number(itemNumber) &&
        Number(item.quotation_item_id) !== Number(appState.currentQuotationItemId)
    );
    if (linkedBidConflict) throw new Error(`O item ${itemNumber} já existe em um edital vinculado a este orçamento.`);
    const quantity = refs.quotationItemQuantity.value.trim()
      ? parseDecimal(refs.quotationItemQuantity.value, "Quantidade", false, QUANTITY_FRACTION_DIGITS)
      : 1;
    const supplierCost = parseDecimal(refs.quotationItemSupplierCost.value, "Valor de Custo", false);
    const finalBid = parseDecimal(refs.quotationItemFinalBid.value, "Lance Final", false);
    const minimumBid = parseDecimal(refs.quotationItemMinimumBid.value, "Lance Mínimo", false);
    const profitMargin = refs.quotationItemProfitMargin.value.trim()
      ? parseProfitMargin(refs.quotationItemProfitMargin.value)
      : null;
    await store.saveQuotationItem(
      appState.currentQuotationId,
      {
        item_number: itemNumber,
        description: refs.quotationItemDescription.value.trim(),
        model: refs.quotationItemModel.value.trim(),
        manufacturer: refs.quotationItemManufacturer.value.trim(),
        technical_text: refs.quotationItemTechnicalText.value.trim(),
        supplier_links: [...appState.quotationSupplierLinksDraft],
        technical_specifications: normalizeTechnicalSpecifications(appState.quotationTechnicalSpecificationsDraft),
        estimated_value: parseDecimal(refs.quotationItemEstimatedValue.value, "Valor Estimado", false),
        supplier_cost: supplierCost,
        profit_margin: profitMargin,
        final_bid: finalBid,
        minimum_bid: minimumBid,
        quantity,
      },
      appState.currentQuotationItemId
    );
    await reloadData();
    clearQuotationItemForm({ focus: true });
    showToast(isEditing ? "Item do orçamento atualizado." : "Item do orçamento cadastrado.");
  } catch (error) {
    refs.quotationItemFormError.textContent = error.message;
  }
}

async function deleteCurrentQuotationItem() {
  if (!appState.currentQuotationItemId) return;
  if (!confirm("Excluir o item selecionado deste orçamento?")) return;
  try {
    await store.deleteQuotationItem(appState.currentQuotationItemId);
    appState.currentQuotationItemId = null;
    await reloadData();
    clearQuotationItemForm();
    showToast("Item excluído.");
  } catch (error) {
    refs.quotationItemFormError.textContent = error.message;
  }
}

function updateQuotationItemTotals() {
  try {
    const finalBid = parseDecimal(refs.quotationItemFinalBid.value, "Lance Final", false);
    const supplierCost = parseDecimal(refs.quotationItemSupplierCost.value, "Valor de Custo", false);
    const quantity = refs.quotationItemQuantity.value.trim()
      ? parseDecimal(refs.quotationItemQuantity.value, "Quantidade", false, QUANTITY_FRACTION_DIGITS)
      : 1;
    refs.quotationItemTotal.value = money(calculateLineTotal(finalBid, quantity));
    refs.quotationItemTotalProfit.value = money(calculateItemProfit(finalBid, supplierCost, quantity));
  } catch {
    refs.quotationItemTotal.value = money(0);
    refs.quotationItemTotalProfit.value = money(0);
  }
}

function formatQuotationFinalBidMargin(item) {
  const margin = calculateProfitMargin(item.final_bid, item.supplier_cost);
  return margin === null ? "—" : percent(margin);
}

function formatQuotationValueWithMargin(item) {
  if (!Number(item.supplier_cost) || item.profit_margin === null || item.profit_margin === undefined || item.profit_margin === "") return "—";
  const valueWithMargin = calculateValueWithMargin(item.supplier_cost, item.profit_margin);
  return valueWithMargin === null ? "—" : money(valueWithMargin);
}

function updateQuotationValueWithMarginFromMargin() {
  updateQuotationValueWithMargin();
}

function updateQuotationFinalBidMarginIndicator() {
  const hasFinalBid = Boolean(refs.quotationItemFinalBid.value.trim());
  refs.quotationFinalBidMarginIndicator.classList.toggle("hidden", !hasFinalBid);
  refs.quotationFinalBidMarginIndicator.textContent = "Margem: -%";
  if (!hasFinalBid || !refs.quotationItemSupplierCost.value.trim()) return;
  try {
    const finalBid = parseDecimal(refs.quotationItemFinalBid.value, "Lance Final", false);
    const costValue = parseDecimal(refs.quotationItemSupplierCost.value, "Valor de Custo", false);
    const margin = calculateProfitMargin(finalBid, costValue);
    if (margin !== null) refs.quotationFinalBidMarginIndicator.textContent = `Margem: ${percent(margin)}`;
  } catch {}
}

function updateQuotationValueWithMargin() {
  if (!refs.quotationItemSupplierCost.value.trim() || !refs.quotationItemProfitMargin.value.trim()) {
    refs.quotationItemValueWithMargin.value = "";
    return;
  }
  try {
    const costValue = parseDecimal(refs.quotationItemSupplierCost.value, "Valor de Custo", false);
    const margin = parseProfitMargin(refs.quotationItemProfitMargin.value);
    const valueWithMargin = calculateValueWithMargin(costValue, margin);
    refs.quotationItemValueWithMargin.value = valueWithMargin === null ? "" : money(valueWithMargin);
  } catch {
    refs.quotationItemValueWithMargin.value = "";
  }
}

function formatQuotationProfitMarginInput() {
  if (!refs.quotationItemProfitMargin.value.trim()) {
    refs.quotationItemValueWithMargin.value = "";
    return;
  }
  try {
    refs.quotationItemProfitMargin.value = formatProfitMargin(parseProfitMargin(refs.quotationItemProfitMargin.value));
    updateQuotationValueWithMargin();
  } catch {
    refs.quotationItemValueWithMargin.value = "";
  }
}

function formatQuotationCepInput() {
  refs.quotationCep.value = formatCep(refs.quotationCep.value);
}

function formatCep(value) {
  const digits = String(value || "").replace(/\D/g, "").slice(0, 8);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
}

function formatDateOnly(value) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString("pt-BR", { maximumFractionDigits: 4 });
}

function renderUsers() {
  if (!isCurrentUserAdmin()) {
    refs.userInvitationsPanel.classList.add("hidden");
    return;
  }
  const totalLabel = `${appState.users.length} ${appState.users.length === 1 ? "usuário" : "usuários"}`;
  const query = normalizeSearchText(refs.userSearchInput.value);
  const roleFilter = refs.userRoleFilter.value;
  const visibleUsers = appState.users.filter((user) => {
    const role = normalizeUserRole(user.role);
    const matchesRole = roleFilter === "all" || role === roleFilter;
    const displayName = userDisplayName(user);
    const searchableText = normalizeSearchText(`${displayName} ${user.full_name || ""} ${user.email || ""}`);
    return matchesRole && (!query || searchableText.includes(query));
  });
  refs.userCountLabel.textContent = query || roleFilter !== "all"
    ? `${visibleUsers.length} de ${totalLabel}`
    : totalLabel;
  renderUserInvitations();
  if (!visibleUsers.length) {
    const message = appState.users.length
      ? "Nenhum usuário corresponde à busca ou ao filtro selecionado."
      : "Nenhum usuário cadastrado na organização.";
    refs.usersTableBody.innerHTML = `<tr><td colspan="5" class="users-empty-row">${message}</td></tr>`;
    return;
  }

  refs.usersTableBody.innerHTML = visibleUsers
    .map((user) => {
      const isCurrent = normalizeEmail(user.email) === normalizeEmail(appState.currentUserEmail);
      const role = normalizeUserRole(user.role);
      const assignedBidCount = user.auth_user_id
        ? appState.bids.filter((bid) => bid.assigned_to === user.auth_user_id).length
        : 0;
      const displayName = userDisplayName(user);
      const initials = userInitials(displayName);
      const action = canEditUserProfile(user)
        ? `<div class="user-management-actions"><button class="quiet-action compact-action" type="button" data-edit-user="${escapeHtml(user.auth_user_id)}" aria-label="Editar perfil de ${escapeHtml(displayName)}">Editar perfil</button></div>`
        : isCurrent
          ? `<span class="current-user-pill"><span aria-hidden="true">♙</span> Usuário atual</span>`
          : `<span class="muted-text">—</span>`;
      const assignedBids = role === USER_ROLES.ADMIN
        ? `<span class="all-bids-label"><span aria-hidden="true">∞</span> Todos os editais</span>`
        : `<span class="assigned-bids-pill" title="Editais atribuídos diretamente pelo administrador"><span aria-hidden="true">▱</span> ${assignedBidCount} ${assignedBidCount === 1 ? "edital" : "editais"}</span>`;
      const accessStatus = user.pending_access_action === "revoke"
        ? "Bloqueio de autenticação pendente"
        : user.pending_access_action === "reactivate"
          ? "Reativação pendente"
          : user.access_revoked_at
            ? "Acesso revogado"
            : "Acesso ativo";
      const revokedBy = user.access_revoked_by
        ? appState.users.find((candidate) => candidate.auth_user_id === user.access_revoked_by)
        : null;
      const accessDetails = user.access_revoked_at
        ? [
            `Data: ${formatDateTime(user.access_revoked_at)}`,
            revokedBy ? `Responsável: ${userDisplayName(revokedBy)}` : "",
            user.access_revocation_reason ? `Motivo: ${user.access_revocation_reason}` : "",
          ].filter(Boolean).join(" · ")
        : "";
      const accessStatusClass = user.pending_access_action
        ? "pending"
        : user.access_revoked_at ? "revoked" : "active";
      return `
        <tr>
          <td><div class="user-identity"><span class="user-avatar" aria-hidden="true" data-fallback-initials="${escapeHtml(initials)}">${user.avatar_signed_url ? `<img src="${escapeHtml(user.avatar_signed_url)}" alt="" width="48" height="48" loading="lazy" decoding="async" />` : escapeHtml(initials)}</span><span><strong>${escapeHtml(displayName)}</strong><small>${escapeHtml(role === USER_ROLES.ADMIN ? "Conta principal" : role)}</small></span></div></td>
          <td>${escapeHtml(user.email || "")}</td>
          <td><span class="user-role-pill ${role === USER_ROLES.ADMIN ? "admin" : "analyst"}"><span aria-hidden="true">${role === USER_ROLES.ADMIN ? "♢" : "♙"}</span> ${escapeHtml(role)}</span><small class="user-access-status ${accessStatusClass}" title="${escapeHtml(accessDetails)}">${escapeHtml(accessStatus)}</small></td>
          <td>${assignedBids}</td>
          <td>${action}</td>
        </tr>
      `;
    })
    .join("");
  refs.usersTableBody.querySelectorAll(".user-avatar img").forEach((image) => {
    image.addEventListener("error", () => {
      const avatar = image.closest(".user-avatar");
      if (!avatar || !image.isConnected) return;
      avatar.textContent = avatar.dataset.fallbackInitials || "";
    });
  });
}

function invitationStatusLabel(status) {
  return ({
    pending: "Preparando",
    sent: "Pendente",
    accepted: "Aceito",
    completed: "Concluído",
    expired: "Expirado",
    revoked: "Revogado",
    failed: "Falha no envio",
  })[status] || "Status indisponível";
}

function renderUserInvitations() {
  if (userInvitationResendCooldownTimer) clearTimeout(userInvitationResendCooldownTimer);
  userInvitationResendCooldownTimer = null;
  const visible = store instanceof SupabaseStore && isCurrentUserAdmin();
  refs.userInvitationsPanel.classList.toggle("hidden", !visible);
  if (!visible) return;
  if (!appState.userInvitations.length) {
    refs.userInvitationsTableBody.innerHTML = '<tr><td colspan="6" class="users-empty-row">Nenhum convite enviado nesta organização.</td></tr>';
    return;
  }

  const now = Date.now();
  let nextCooldownMs = Infinity;
  refs.userInvitationsTableBody.innerHTML = appState.userInvitations.map((invitation) => {
    const adminName = invitation.responsibleAdmin?.name || invitation.responsibleAdmin?.email || "Administrador removido";
    const adminEmail = invitation.responsibleAdmin?.email || "";
    const lastSentAt = Date.parse(invitation.lastSentAt || "");
    const resendCooldownMs = invitation.canResend && Number.isFinite(lastSentAt)
      ? Math.max(0, lastSentAt + USER_INVITATION_RESEND_COOLDOWN_MS - now)
      : 0;
    if (resendCooldownMs > 0) nextCooldownMs = Math.min(nextCooldownMs, resendCooldownMs);
    const resendAction = !invitation.canResend
      ? ""
      : resendCooldownMs > 0
        ? `<button class="quiet-action compact-action" type="button" disabled title="Você poderá reenviar este convite em ${Math.ceil(resendCooldownMs / 1000)} segundos.">Reenviar (${Math.ceil(resendCooldownMs / 1000)}s)</button>`
        : `<button class="quiet-action compact-action" type="button" data-invitation-action="resend" data-invitation-id="${escapeHtml(invitation.id)}">Reenviar</button>`;
    const actionButtons = [
      resendAction,
      invitation.canRevoke
        ? `<button class="danger-action compact-action" type="button" data-invitation-action="revoke" data-invitation-id="${escapeHtml(invitation.id)}">Revogar</button>`
        : "",
    ].filter(Boolean).join("");
    const statusDetail = invitation.recoveryRequired
      ? "A operação parou antes de registrar o envio. Você pode reenviar ou revogar com segurança."
      : invitation.failureCode ? `Falha registrada: ${invitation.failureCode}` : "";
    const statusLabel = invitation.recoveryRequired
      ? "Preparação interrompida"
      : invitationStatusLabel(invitation.status);
    return `<tr>
      <td>${escapeHtml(invitation.email || "")}</td>
      <td>${escapeHtml(invitation.role || "")}</td>
      <td><span class="user-access-status ${invitation.status === "completed" ? "active" : ["expired", "failed", "revoked"].includes(invitation.status) ? "revoked" : "pending"}" title="${escapeHtml(statusDetail)}">${escapeHtml(statusLabel)}</span></td>
      <td>${escapeHtml(invitation.createdAt ? formatDateTime(invitation.createdAt) : "—")}</td>
      <td class="user-invitation-admin">
        <span class="user-invitation-admin-name">${escapeHtml(adminName)}</span>${adminEmail && adminEmail !== adminName ? `<small class="user-invitation-admin-email">${escapeHtml(adminEmail)}</small>` : ""}
      </td>
      <td><div class="user-management-actions">${actionButtons || '<span class="muted-text">—</span>'}</div></td>
    </tr>`;
  }).join("");
  if (Number.isFinite(nextCooldownMs)) {
    userInvitationResendCooldownTimer = setTimeout(() => {
      userInvitationResendCooldownTimer = null;
      renderUserInvitations();
    }, Math.min(1000, nextCooldownMs));
  }
}

async function handleInvitationManagementAction(event) {
  const button = event.target.closest("[data-invitation-action]");
  if (!button || !isCurrentUserAdmin() || !(store instanceof SupabaseStore)) return;
  const invitationId = button.dataset.invitationId;
  const action = button.dataset.invitationAction;
  if (action === "revoke" && !confirm("Revogar este convite pendente? O link deixará de dar acesso ao GLL.")) return;
  await withBlockingLoading(async () => {
    if (action === "resend") {
      await store.resendUserInvitation(invitationId);
      await reloadData();
      showToast("O provedor aceitou o reenvio do convite.");
      return;
    }
    if (action === "revoke") {
      await store.revokeUserInvitation(invitationId);
      await reloadData();
      showToast("Convite revogado.");
    }
  }, action === "resend" ? "Reenviando convite…" : "Revogando convite…")();
}

function normalizeSearchText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

function userDisplayName(user) {
  return String(user?.display_name || user?.name || user?.email || "").trim();
}

function updateCurrentUserProfile() {
  const user = appState.users.find((profile) => profile.auth_user_id === appState.currentUserAuthId);
  const name = user ? userDisplayName(user) : appState.currentUserName || appState.currentUserEmail || "Usuário";
  appState.currentUserName = name;
  refs.currentUserName.textContent = name;
  const avatar = refs.currentUserAvatar;
  const avatarPath = user?.avatar_path || "";
  const avatarPathChanged = avatar.dataset.avatarPath !== avatarPath;
  const signedAvatarAvailable = Boolean(avatarPath && user?.avatar_signed_url);
  const initials = userInitials(name);

  if (avatarPathChanged || (signedAvatarAvailable && avatar.dataset.avatarHasImage !== "true" && avatar.dataset.avatarUrl !== user.avatar_signed_url)) {
    avatar.dataset.avatarPath = avatarPath;
    avatar.dataset.avatarHasImage = String(signedAvatarAvailable);
    if (signedAvatarAvailable) {
      const signedAvatarUrl = user.avatar_signed_url;
      avatar.dataset.avatarUrl = signedAvatarUrl;
      avatar.innerHTML = `<img src="${escapeHtml(signedAvatarUrl)}" alt="" width="38" height="38" decoding="async" />`;
      delete avatar.dataset.fallbackInitials;
      const image = avatar.querySelector("img");
      if (image) {
        image.addEventListener("load", () => {
          if (avatar.dataset.avatarPath !== avatarPath || avatar.dataset.avatarUrl !== signedAvatarUrl) return;
          currentUserAvatarRefreshAttempts.delete(`${user.auth_user_id}:${avatarPath}`);
        }, { once: true });
        image.addEventListener("error", () => {
          if (avatar.dataset.avatarPath !== avatarPath || avatar.dataset.avatarUrl !== signedAvatarUrl) return;
          avatar.dataset.avatarHasImage = "false";
          avatar.textContent = initials;
          avatar.dataset.fallbackInitials = initials;
          void refreshCurrentUserAvatarUrl(user, avatarPath, signedAvatarUrl);
        }, { once: true });
      }
    } else {
      avatar.dataset.avatarUrl = "";
      avatar.textContent = initials;
      avatar.dataset.fallbackInitials = initials;
    }
  } else if (!avatarPath && avatar.dataset.fallbackInitials !== initials) {
    avatar.textContent = initials;
    avatar.dataset.fallbackInitials = initials;
  }
  setProfileMenuOpen(!refs.profileDropdown.classList.contains("hidden"));
}

async function refreshCurrentUserAvatarUrl(user, avatarPath, failedUrl) {
  if (!(store instanceof SupabaseStore) || !avatarPath) return;
  const userId = user?.auth_user_id || "";
  const attemptKey = `${userId}:${avatarPath}`;
  if (currentUserAvatarRefreshAttempts.has(attemptKey)) return;
  currentUserAvatarRefreshAttempts.add(attemptKey);

  try {
    const [refreshedUser] = await store.addSignedAvatarUrls([user], { refreshPaths: [avatarPath] });
    const refreshedUrl = refreshedUser?.avatar_signed_url;
    if (!refreshedUrl || refreshedUrl === failedUrl) return;
    const userIndex = appState.users.findIndex((profile) => profile.auth_user_id === userId);
    if (userIndex < 0 || appState.users[userIndex].avatar_path !== avatarPath) return;
    appState.users[userIndex] = { ...appState.users[userIndex], avatar_signed_url: refreshedUrl };
    updateCurrentUserProfile();
    if (appState.activePage === "users") renderUsers();
  } catch {
    console.warn("Não foi possível renovar a foto de perfil.");
  }
}

function userInitials(value) {
  const parts = String(value || "?").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const initials = parts.length === 1 ? parts[0].slice(0, 2) : `${parts[0][0]}${parts.at(-1)[0]}`;
  return initials.toLocaleUpperCase("pt-BR");
}

function openUserAssignments(analystId) {
  if (!isCurrentUserAdmin()) return;
  const analyst = appState.users.find((user) => user.auth_user_id === analystId && normalizeUserRole(user.role) === USER_ROLES.ANALYST);
  if (!canEditUserProfile(analyst)) {
    showToast("Analista não encontrado na organização.");
    return;
  }
  refs.userAssignmentsModal.dataset.analystId = analystId;
  refs.userAssignmentsTitle.textContent = `Acessos de ${analyst.name || analyst.email}`;
  refs.userAssignmentsDescription.textContent = "Marque os editais e orçamentos que este analista também poderá visualizar e editar. Registros criados por ele já ficam disponíveis.";
  refs.userAssignmentsError.textContent = "";
  const bidOptions = appState.bids.length
    ? appState.bids.map((bid) => {
        const createdByAnalyst = bid.created_by === analystId;
        const assignedToAnalyst = bid.assigned_to === analystId;
        const assignedUser = appState.users.find((user) => user.auth_user_id === bid.assigned_to);
        const note = createdByAnalyst
          ? "Criado pelo analista"
          : assignedUser && !assignedToAnalyst
            ? `Atualmente atribuído a ${assignedUser.name || assignedUser.email}`
            : assignedToAnalyst ? "Atribuído ao analista" : "Sem atribuição";
        return `<label class="user-assignment-option">
          <input type="checkbox" value="${escapeHtml(bid.id)}" ${createdByAnalyst || assignedToAnalyst ? "checked" : ""} ${createdByAnalyst ? "disabled" : ""} />
          <span><strong>${escapeHtml(bidDisplayNumber(bid))}</strong><small>${escapeHtml(bid.buyer_agency || "Órgão não informado")} · ${escapeHtml(note)}</small></span>
        </label>`;
      }).join("")
    : `<div class="empty-state compact-empty">Nenhum edital cadastrado na organização.</div>`;
  const quotationOptions = appState.quotations.length
    ? appState.quotations.map((quotation) => {
        const createdByAnalyst = quotation.created_by === analystId;
        const assignedToAnalyst = quotation.assigned_to === analystId;
        const assignedUser = appState.users.find((user) => user.auth_user_id === quotation.assigned_to);
        const note = createdByAnalyst
          ? "Criado pelo analista"
          : assignedUser && !assignedToAnalyst
            ? `Atualmente atribuído a ${assignedUser.name || assignedUser.email}`
            : assignedToAnalyst ? "Atribuído ao analista" : "Sem atribuição";
        return `<label class="user-assignment-option">
          <input type="checkbox" data-access-type="quotation" value="${quotation.id}" ${createdByAnalyst || assignedToAnalyst ? "checked" : ""} ${createdByAnalyst ? "disabled" : ""} />
          <span><strong>Orçamento #${quotation.id} · ${escapeHtml(quotation.edital)}</strong><small>${escapeHtml(quotation.agency || "Órgão não informado")} · ${escapeHtml(note)}</small></span>
        </label>`;
      }).join("")
    : `<div class="empty-state compact-empty">Nenhum orçamento cadastrado na organização.</div>`;
  refs.userAssignmentsList.innerHTML = `
    <section class="user-assignment-group"><h3>Editais</h3>${bidOptions}</section>
    <section class="user-assignment-group"><h3>Orçamentos</h3>${quotationOptions}</section>`;
  refs.userAssignmentsModal.showModal();
}

function closeUserAssignments(event) {
  event?.preventDefault();
  if (refs.userAssignmentsModal.open) refs.userAssignmentsModal.close();
  delete refs.userAssignmentsModal.dataset.analystId;
  if (!refs.configureUserAccessButton.classList.contains("hidden")) refs.configureUserAccessButton.focus({ preventScroll: true });
}

async function saveUserAssignments(event) {
  event.preventDefault();
  const analystId = refs.userAssignmentsModal.dataset.analystId;
  if (!analystId || !isCurrentUserAdmin()) return;
  const selectedBidIds = Array.from(refs.userAssignmentsList.querySelectorAll("input[type='checkbox']:checked:not([data-access-type])"), (input) => input.value);
  const selectedQuotationIds = Array.from(refs.userAssignmentsList.querySelectorAll("input[data-access-type='quotation']:checked"), (input) => Number(input.value));
  await store.assignAccessToAnalyst(analystId, selectedBidIds, selectedQuotationIds);
  await reloadData();
  closeUserAssignments();
  showToast("Atribuições do analista atualizadas.");
}

function currentItems() {
  if (!appState.currentBidId) return [];
  return appState.items.filter((item) => item.bid_id === appState.currentBidId);
}

function currentDocuments() {
  if (!appState.currentBidId) return [];
  return appState.documents.filter((documentRow) => documentRow.bid_id === appState.currentBidId);
}

function currentFailures() {
  if (!appState.currentBidId) return [];
  return appState.failureHistory.filter((failure) => failure.bid_id === appState.currentBidId);
}

function currentBid() {
  return appState.bids.find((row) => row.id === appState.currentBidId) || null;
}

function calculateBidSummary(bidId) {
  const bid = appState.bids.find((row) => row.id === bidId);
  const onlyWonItems = shouldCalculateWonItemsTotal(bid?.status);
  return appState.items
    .filter((item) => item.bid_id === bidId)
    .reduce(
      (acc, item) => {
        const quantity = Number(item.required_quantity || 0);
        if (!onlyWonItems || Boolean(Number(item.is_won))) {
          acc.totalFinal = roundMoney(acc.totalFinal + calculateLineTotal(item.max_acceptable_value, quantity));
        }
        acc.totalEstimated = roundMoney(acc.totalEstimated + calculateLineTotal(item.estimated_value, quantity));
        acc.itemCount += 1;
        return acc;
      },
      { totalFinal: 0, totalEstimated: 0, itemCount: 0 }
    );
}

function calculateLinkedQuotationProfit(bid) {
  if (!bid?.quotation_id) return null;
  const onlyWonItems = canMarkWonItems(bid.status);
  return appState.quotationItems
    .filter((item) => Number(item.quotation_id) === Number(bid.quotation_id))
    .reduce((total, item) => {
      if (onlyWonItems && !Boolean(Number(bidItemForQuotationItem(item, bid.id)?.is_won))) return total;
      return roundMoney(total + calculateItemProfit(item.final_bid, item.supplier_cost, item.quantity));
    }, 0);
}

function roundDecimal(value, fractionDigits) {
  const number = Number(value || 0);
  if (!Number.isFinite(number)) return 0;
  const factor = 10 ** fractionDigits;
  return Math.sign(number) * Math.round(Math.abs(number) * factor + 1e-10) / factor;
}

function roundMoney(value) {
  return roundDecimal(value, MONEY_FRACTION_DIGITS);
}

function roundQuantity(value) {
  return roundDecimal(value, QUANTITY_FRACTION_DIGITS);
}

function roundMargin(value) {
  return roundDecimal(value, MARGIN_FRACTION_DIGITS);
}

function calculateLineTotal(unitValue, quantity) {
  return roundMoney(Number(unitValue || 0) * Number(quantity || 0));
}

function parseDecimal(value, fieldName, required = true, fractionDigits = MONEY_FRACTION_DIGITS) {
  let raw = String(value || "").trim();
  if (!raw) {
    if (required) throw new Error(`Preencha o campo ${fieldName}.`);
    return 0;
  }
  raw = raw.replace("R$", "").replace(/\s/g, "");
  if (raw.includes(",")) raw = raw.replace(/\./g, "").replace(",", ".");
  const number = Number(raw);
  if (Number.isNaN(number)) throw new Error(`Informe um valor numérico válido para ${fieldName}.`);
  if (number < 0) throw new Error(`O campo ${fieldName} não pode ser negativo.`);
  return roundDecimal(number, fractionDigits);
}

function parseProfitMargin(value) {
  let raw = String(value || "").trim().replace("%", "").replace(/\s/g, "");
  if (!raw) return null;
  if (raw.includes(",")) raw = raw.replace(/\./g, "").replace(",", ".");
  const number = Number(raw);
  if (!Number.isFinite(number)) throw new Error("Informe uma porcentagem válida para Margem.");
  return roundMargin(number);
}

function parseIntRequired(value, fieldName) {
  const raw = String(value || "").trim();
  if (!raw) throw new Error(`Preencha o campo ${fieldName}.`);
  const number = Number.parseInt(raw, 10);
  if (Number.isNaN(number)) throw new Error(`Informe um número inteiro válido para ${fieldName}.`);
  if (number < 0) throw new Error(`O campo ${fieldName} não pode ser negativo.`);
  return number;
}

function parseIntOptional(value, fieldName) {
  const raw = String(value || "").trim();
  if (!raw) return 0;
  const number = Number.parseInt(raw, 10);
  if (Number.isNaN(number)) throw new Error(`Informe um número inteiro válido para ${fieldName}.`);
  if (number < 0) throw new Error(`O campo ${fieldName} não pode ser negativo.`);
  return number;
}

function bindAutoGrowTextareas(scope) {
  scope.querySelectorAll(".auto-grow-textarea").forEach((textarea) => {
    textarea.addEventListener("input", () => resizeTextarea(textarea));
    resizeTextarea(textarea);
  });
}

function resizeTextarea(textarea) {
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
}

function normalizeUrlValue(value) {
  const raw = String(value || "").trim();
  if (!raw || /\s/.test(raw)) return "";
  const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw.replace(/^www\./i, "www.")}`;
  try {
    const url = new URL(candidate);
    if (!["http:", "https:"].includes(url.protocol)) return "";
    if (!url.hostname.includes(".")) return "";
    return url.href;
  } catch {
    return "";
  }
}

function money(value) {
  return roundMoney(value).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: MONEY_FRACTION_DIGITS,
    maximumFractionDigits: MONEY_FRACTION_DIGITS,
  });
}

function percent(value) {
  return `${Number(value || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

function formatProfitMargin(value) {
  return `${roundMargin(value).toLocaleString("pt-BR", { minimumFractionDigits: MARGIN_FRACTION_DIGITS, maximumFractionDigits: MARGIN_FRACTION_DIGITS })}%`;
}

function formatDateTime(value) {
  if (!value) return "";
  const date = parseStoredDateTime(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: BUSINESS_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

function toDateTimeInputValue(value) {
  if (!value) return "";
  const date = parseStoredDateTime(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = dateTimeParts(date);
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function toDateInputValue(value) {
  if (!value) return "";
  const date = parseStoredDateTime(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = dateTimeParts(date);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function fromDateTimeInputValue(value) {
  if (!value) return null;
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) return null;
  const desiredUtc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]));
  let instant = desiredUtc;
  for (let iteration = 0; iteration < 2; iteration += 1) {
    const parts = dateTimeParts(new Date(instant));
    const representedUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
    instant += desiredUtc - representedUtc;
  }
  return new Date(instant).toISOString();
}

function parseStoredDateTime(value) {
  const text = String(value || "").trim();
  if (!text) return new Date(NaN);
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(text)) {
    return new Date(fromDateTimeInputValue(text.replace(" ", "T").slice(0, 16)));
  }
  return new Date(text);
}

function dateTimeParts(date) {
  return Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date).filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
}

function zonedDateTimeParts(date) {
  const numeric = dateTimeParts(date);
  const monthShort = new Intl.DateTimeFormat("pt-BR", { timeZone: BUSINESS_TIME_ZONE, month: "short" })
    .format(date)
    .replace(".", "");
  return { ...numeric, monthShort, time: `${numeric.hour}:${numeric.minute}` };
}

function statusDisplay(status) {
  return statusLabel(status).toUpperCase();
}

function statusLabel(status) {
  const normalizedStatus = normalizeBidStatus(status);
  return BID_STATUS_LABELS[normalizedStatus] || String(normalizedStatus || "");
}

function normalizeBidStatus(status) {
  return status === "Reprovada" ? "Desclassificado" : status || STATUS_OPTIONS[0];
}

function normalizeBidRecord(record) {
  const editalFiles = normalizeBidAttachments(record);
  return {
    id: String(record.id || "").trim(),
    edital_number: String(record.edital_number || record.id || "").trim(),
    buyer_agency: record.buyer_agency || "",
    bid_object: record.bid_object || "",
    session_datetime: record.session_datetime || "",
    delivery_place: record.delivery_place || "",
    edital_link: record.edital_link || "",
    public_session_link: record.public_session_link || "",
    bid_type: normalizeBidType(record.bid_type || ""),
    proposal_deadline: record.proposal_deadline || "",
    has_guarantee_deposit: Boolean(record.has_guarantee_deposit),
    status: normalizeBidStatus(record.status),
    edital_file_path: record.edital_file_path || "",
    edital_file_name: record.edital_file_name || "",
    edital_file_type: record.edital_file_type || "",
    edital_file_size: Number(record.edital_file_size || 0),
    edital_files: editalFiles,
    quotation_id: record.quotation_id === undefined || record.quotation_id === null || record.quotation_id === "" ? null : Number(record.quotation_id),
    organization_id: record.organization_id || null,
    created_by: record.created_by || null,
    created_by_name: record.created_by_name || "",
    assigned_to: record.assigned_to || null,
    deleted_at: record.deleted_at || null,
    ...(record.edital_file_blob ? { edital_file_blob: record.edital_file_blob } : {}),
    created_at: record.created_at || timestampNow(),
    updated_at: record.updated_at || timestampNow(),
  };
}

function normalizeBidAttachments(record) {
  if (!record) return [];
  const hasModernFiles = record.edital_files !== undefined && record.edital_files !== null;
  let files = record.edital_files;
  if (typeof files === "string") {
    try {
      files = JSON.parse(files);
    } catch {
      files = [];
    }
  }
  if (!Array.isArray(files)) files = [];
  if (!hasModernFiles && !files.length && record.edital_file_path) {
    files = [{
      path: record.edital_file_path,
      name: record.edital_file_name || "edital",
      type: record.edital_file_type || "application/octet-stream",
      size: Number(record.edital_file_size || 0),
      ...(record.edital_file_blob ? { blob: record.edital_file_blob } : {}),
    }];
  }
  const paths = new Set();
  return files.flatMap((file) => {
    const path = String(file?.path || file?.edital_file_path || "").trim();
    if (!path || paths.has(path)) return [];
    paths.add(path);
    const radarDocumentId = Number(file.radar_document_id);
    return [{
      path,
      name: String(file.name || file.edital_file_name || "edital"),
      type: String(file.type || file.edital_file_type || "application/octet-stream"),
      size: Number(file.size || file.edital_file_size || 0),
      ...(file.blob ? { blob: file.blob } : {}),
      ...(Number.isSafeInteger(radarDocumentId) && radarDocumentId > 0 ? { radar_document_id: radarDocumentId } : {}),
    }];
  });
}

function attachmentMetadata(attachment) {
  const metadata = {
    path: attachment.path,
    name: attachment.name,
    type: attachment.type,
    size: Number(attachment.size || 0),
  };
  const radarDocumentId = Number(attachment.radar_document_id);
  if (Number.isSafeInteger(radarDocumentId) && radarDocumentId > 0) metadata.radar_document_id = radarDocumentId;
  return metadata;
}

function bidDisplayNumber(bid) {
  return String(bid?.edital_number || bid?.id || "").trim();
}

function bidActivityTimestamp(bid) {
  return Date.parse(bid?.updated_at || bid?.created_at || "") || 0;
}

function normalizeItemRecord(record) {
  const legacyExtra = parseItemExtraPayload(record.description);
  const technicalText = record.technical_registration_text ?? legacyExtra.technical_registration_text ?? record.description ?? "";
  const supplierCost = Number(record.supplier_cost || 0);
  const finalValue = Number(record.max_acceptable_value || 0);
  const storedMargin = record.profit_margin ?? legacyExtra.profit_margin;
  const profitMargin = storedMargin === undefined || storedMargin === null || storedMargin === ""
    ? supplierCost && finalValue
      ? calculateProfitMargin(finalValue, supplierCost)
      : null
    : Number(storedMargin);
  const supplierLinks = normalizeSupplierLinks(record.supplier_links ?? legacyExtra.supplier_links, record.supplier_link);
  return {
    id: record.id ? Number(record.id) : undefined,
    bid_id: record.bid_id,
    quotation_item_id:
      record.quotation_item_id === undefined || record.quotation_item_id === null || record.quotation_item_id === ""
        ? null
        : Number(record.quotation_item_id),
    item_number: Number(record.item_number || 0),
    name: record.name || "",
    description: technicalText,
    technical_registration_text: technicalText,
    estimated_value: Number(record.estimated_value ?? legacyExtra.estimated_value ?? record.max_acceptable_value ?? 0),
    max_acceptable_value: Number(record.max_acceptable_value || 0),
    minimum_bid: Number(record.minimum_bid ?? legacyExtra.minimum_bid ?? 0),
    brand_model: record.brand_model ?? legacyExtra.brand_model ?? "",
    is_won: Number(record.is_won ?? legacyExtra.is_won ?? 0),
    supplier_cost: supplierCost,
    profit_margin: profitMargin,
    supplier_link: supplierLinks[0] || "",
    supplier_links: supplierLinks,
    sales_unit: record.sales_unit || SALES_UNIT_OPTIONS[0],
    required_quantity:
      record.required_quantity === undefined || record.required_quantity === null || record.required_quantity === "" ? 0 : Number(record.required_quantity),
  };
}

function parseItemExtraPayload(value) {
  try {
    const payload = JSON.parse(String(value || ""));
    return payload?.__gll_item_v2 ? payload : {};
  } catch {
    return {};
  }
}

function normalizeSupplierLinks(value, fallbackLink = "") {
  let links = value;
  if (typeof links === "string") {
    try {
      const parsed = JSON.parse(links);
      links = Array.isArray(parsed) ? parsed : [links];
    } catch {
      links = links ? [links] : [];
    }
  }
  if (!Array.isArray(links)) links = [];
  if (fallbackLink) links = [...links, fallbackLink];
  const uniqueLinks = [];
  for (const link of links) {
    const normalizedLink = String(link || "").trim();
    if (!normalizedLink || uniqueLinks.some((currentLink) => currentLink.toLowerCase() === normalizedLink.toLowerCase())) continue;
    uniqueLinks.push(normalizedLink);
  }
  return uniqueLinks;
}

function legacySupabaseItemRecord(record) {
  const {
    technical_registration_text,
    estimated_value,
    minimum_bid,
    brand_model,
    is_won,
    profit_margin,
    supplier_links,
    quotation_item_id,
    ...legacyRecord
  } = record;
  return {
    ...legacyRecord,
    description: JSON.stringify({
      __gll_item_v2: true,
      technical_registration_text: technical_registration_text || record.description || "",
      estimated_value: Number(estimated_value || 0),
      minimum_bid: Number(minimum_bid || 0),
      brand_model: brand_model || "",
      is_won: Number(is_won || 0),
      profit_margin: profit_margin === undefined || profit_margin === null ? null : Number(profit_margin),
      supplier_links: normalizeSupplierLinks(supplier_links, legacyRecord.supplier_link),
    }),
  };
}

function isMissingSupabaseColumnError(error) {
  const message = String(error?.message || error?.details || "");
  return /schema cache|column/i.test(message) && /technical_registration_text|estimated_value|minimum_bid|brand_model|is_won|profit_margin|supplier_links/i.test(message);
}

function isMissingFailureHistoryTableError(error) {
  const message = String(error?.message || error?.details || "");
  return Boolean(error) && /failure_history|relation/i.test(message) && /does not exist|schema cache|not find|could not find/i.test(message);
}

function normalizeDocumentRecord(record) {
  return {
    id: record.id ? Number(record.id) : undefined,
    bid_id: record.bid_id,
    document_type: record.document_type || "",
    description: record.description || "",
    has_document: Number(record.has_document || 0),
  };
}

function normalizeFailureRecord(record) {
  return {
    id: record.id ? Number(record.id) : undefined,
    bid_id: record.bid_id,
    failure_type: record.failure_type || record.failure_type_text || "",
    description: record.description || "",
    action_plan: record.action_plan || "",
    created_at: record.created_at || timestampNow(),
  };
}

function normalizeStatusHistoryRecord(record) {
  return {
    id: record.id ? Number(record.id) : undefined,
    bid_id: record.bid_id,
    from_status: normalizeBidStatus(record.from_status),
    to_status: normalizeBidStatus(record.to_status),
    reason: String(record.reason || "").trim(),
    changed_by: record.changed_by || null,
    changed_by_name: record.changed_by_name || "",
    changed_by_email: record.changed_by_email || "",
    changed_at: record.changed_at || new Date().toISOString(),
  };
}

function currentUserProfile() {
  return appState.users.find((user) => normalizeEmail(user.email) === normalizeEmail(appState.currentUserEmail));
}

function normalizeQuotationRecord(record) {
  return {
    id: record.id ? Number(record.id) : undefined,
    opening_date: record.opening_date || "",
    edital: String(record.edital || "").trim(),
    agency: record.agency || "",
    city: record.city || "",
    cep: formatCep(record.cep),
    delivery_deadline: record.delivery_deadline || "",
    organization_id: record.organization_id || null,
    created_by: record.created_by || null,
    created_by_name: record.created_by_name || "",
    assigned_to: record.assigned_to || null,
    deleted_at: record.deleted_at || null,
    created_at: record.created_at || timestampNow(),
    updated_at: record.updated_at || timestampNow(),
  };
}

function normalizeQuotationItemRecord(record) {
  const finalBid = Number(record.final_bid || 0);
  const supplierCost = Number(record.supplier_cost || 0);
  const storedMargin = record.profit_margin;
  const profitMargin = storedMargin === undefined || storedMargin === null || storedMargin === "" ? null : Number(storedMargin);
  const quantity = record.quantity === undefined || record.quantity === null || record.quantity === "" ? 1 : Number(record.quantity);
  return {
    id: record.id ? Number(record.id) : undefined,
    quotation_id: Number(record.quotation_id),
    item_number: Number(record.item_number || 0),
    description: record.description || "",
    model: record.model || "",
    manufacturer: record.manufacturer || "",
    technical_text: record.technical_text || "",
    estimated_value: Number(record.estimated_value || 0),
    supplier_cost: supplierCost,
    profit_margin: profitMargin,
    supplier_links: normalizeSupplierLinks(record.supplier_links),
    technical_specifications: normalizeTechnicalSpecifications(record.technical_specifications),
    final_bid: finalBid,
    minimum_bid: Number(record.minimum_bid || 0),
    quantity,
    total: record.total === undefined || record.total === null
      ? calculateLineTotal(finalBid, quantity)
      : roundMoney(record.total),
  };
}

function normalizeSupplierRecord(record) {
  return {
    id: record.id ? Number(record.id) : undefined,
    name: String(record.name || "").trim(),
    website: String(record.website || "").trim(),
    contact: String(record.contact || "").trim(),
    tags: parseSupplierTags(Array.isArray(record.tags) ? record.tags.join(",") : record.tags),
    organization_id: record.organization_id || null,
    created_at: record.created_at || timestampNow(),
    updated_at: record.updated_at || timestampNow(),
  };
}

function normalizeSupplierProductRecord(record) {
  return {
    id: record.id ? Number(record.id) : undefined,
    supplier_id: Number(record.supplier_id),
    organization_id: record.organization_id || null,
    name: String(record.name || "").trim(),
    sku: String(record.sku || "").trim(),
    model: String(record.model || "").trim(),
    manufacturer: String(record.manufacturer || "").trim(),
    technical_text: String(record.technical_text || "").trim(),
    technical_specifications: normalizeTechnicalSpecifications(record.technical_specifications),
    tags: parseSupplierTags(Array.isArray(record.tags) ? record.tags.join(",") : record.tags),
    average_price: Number(record.average_price || 0),
    created_at: record.created_at || timestampNow(),
    updated_at: record.updated_at || timestampNow(),
  };
}

function normalizeSupplierEntry(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const normalizedUrl = !/\s/.test(raw) ? normalizeUrlValue(raw) : "";
  if (/^(?:https?:\/\/|www\.)/i.test(raw)) return normalizedUrl;
  return normalizedUrl || raw;
}

function supplierEntryUrl(value) {
  const raw = String(value || "").trim();
  return !/\s/.test(raw) ? normalizeUrlValue(raw) : "";
}

function addQuotationItemSupplier() {
  refs.quotationItemFormError.textContent = "";
  const supplier = normalizeSupplierEntry(refs.quotationItemSupplierInput.value);
  if (!supplier) {
    refs.quotationItemFormError.textContent = "Informe um link ou nome de fornecedor.";
    return;
  }
  if (appState.quotationSupplierLinksDraft.some((current) => current.toLowerCase() === supplier.toLowerCase())) {
    refs.quotationItemFormError.textContent = "Este fornecedor já foi cadastrado.";
    return;
  }
  appState.quotationSupplierLinksDraft.push(supplier);
  refs.quotationItemSupplierInput.value = "";
  renderQuotationItemSuppliers();
  refs.quotationItemSupplierInput.focus();
}

function removeQuotationItemSupplier(index) {
  appState.quotationSupplierLinksDraft.splice(index, 1);
  renderQuotationItemSuppliers();
}

function renderQuotationItemSuppliers() {
  if (!appState.quotationSupplierLinksDraft.length) {
    refs.quotationItemSuppliersList.innerHTML = `<span class="supplier-links-empty">Nenhum fornecedor cadastrado.</span>`;
    return;
  }
  refs.quotationItemSuppliersList.innerHTML = appState.quotationSupplierLinksDraft
    .map(
      (supplier, index) => `<div class="supplier-link-row">
        ${renderSupplierEntry(supplier)}
        <button class="delete-supplier-link" type="button" data-delete-quotation-supplier="${index}" aria-label="Excluir fornecedor ${index + 1}" title="Excluir fornecedor">×</button>
      </div>`
    )
    .join("");
  refs.quotationItemSuppliersList.querySelectorAll("[data-delete-quotation-supplier]").forEach((button) => {
    button.addEventListener("click", () => removeQuotationItemSupplier(Number(button.dataset.deleteQuotationSupplier)));
  });
}

function normalizeTechnicalSpecifications(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((specification) => specification && typeof specification === "object" && !Array.isArray(specification))
    .map((specification) => ({
      name: String(specification.name || "").trim(),
      required: String(specification.required || "").trim(),
      offered: String(specification.offered || "").trim(),
    }))
    .filter((specification) => specification.name || specification.required || specification.offered);
}

function addQuotationTechnicalSpecification() {
  appState.quotationTechnicalSpecificationsDraft.push({ name: "", required: "", offered: "" });
  refs.quotationTechnicalSpecificationsSection.open = true;
  renderQuotationTechnicalSpecifications();
  const input = refs.quotationTechnicalSpecificationsList.querySelector(`[data-specification-index="${appState.quotationTechnicalSpecificationsDraft.length - 1}"][data-specification-field="name"]`);
  input?.focus();
}

function updateQuotationTechnicalSpecificationDraft(event) {
  const input = event.target.closest("[data-specification-index][data-specification-field]");
  if (!input) return;
  const specification = appState.quotationTechnicalSpecificationsDraft[Number(input.dataset.specificationIndex)];
  if (!specification) return;
  specification[input.dataset.specificationField] = input.value;
}

function handleQuotationTechnicalSpecificationAction(event) {
  const button = event.target.closest("[data-delete-specification]");
  if (!button) return;
  appState.quotationTechnicalSpecificationsDraft.splice(Number(button.dataset.deleteSpecification), 1);
  renderQuotationTechnicalSpecifications();
}

function renderQuotationTechnicalSpecifications() {
  if (!appState.quotationTechnicalSpecificationsDraft.length) {
    refs.quotationTechnicalSpecificationsList.innerHTML = `<p class="quotation-specifications-empty">Nenhuma especificação cadastrada.</p>`;
    return;
  }
  refs.quotationTechnicalSpecificationsList.innerHTML = appState.quotationTechnicalSpecificationsDraft
    .map((specification, index) => `<div class="quotation-specification-card">
      <div class="quotation-specification-name-row">
        <label>
          Nome da especificação
          <input value="${escapeHtml(specification.name)}" data-specification-index="${index}" data-specification-field="name" placeholder="Ex.: Memória RAM" />
        </label>
        <button class="quotation-delete-specification" type="button" data-delete-specification="${index}" aria-label="Excluir especificação ${index + 1}" title="Excluir especificação">🗑</button>
      </div>
      <div class="quotation-specification-values">
        <label>
          Exigido no edital
          <input value="${escapeHtml(specification.required)}" data-specification-index="${index}" data-specification-field="required" placeholder="Ex.: Mínimo 12 GB" />
        </label>
        <label>
          Item ofertado
          <input value="${escapeHtml(specification.offered)}" data-specification-index="${index}" data-specification-field="offered" placeholder="Ex.: 16 GB" />
        </label>
      </div>
    </div>`)
    .join("");
}

function renderSupplierEntry(value) {
  const url = supplierEntryUrl(value);
  return url
    ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(url)}">${escapeHtml(value)}</a>`
    : `<span class="supplier-name" title="${escapeHtml(value)}">${escapeHtml(value)}</span>`;
}

function quotationItemToBidItem(quotationItem, existingItem = {}) {
  const supplierLinks = normalizeSupplierLinks(quotationItem.supplier_links);
  return normalizeItemRecord({
    ...existingItem,
    quotation_item_id: quotationItem.id,
    item_number: quotationItem.item_number,
    name: quotationItem.description,
    description: quotationItem.technical_text,
    technical_registration_text: quotationItem.technical_text,
    estimated_value: quotationItem.estimated_value,
    max_acceptable_value: quotationItem.final_bid,
    minimum_bid: quotationItem.minimum_bid,
    brand_model: formatQuotationBrandModel(quotationItem),
    supplier_cost: quotationItem.supplier_cost,
    profit_margin: quotationItem.profit_margin,
    supplier_link: supplierLinks[0] || "",
    supplier_links: supplierLinks,
    required_quantity: quotationItem.quantity,
  });
}

function bidItemToQuotationItem(bidItem, existingQuotationItem = {}) {
  const { manufacturer, model } = splitBrandModel(bidItem.brand_model);
  return normalizeQuotationItemRecord({
    ...existingQuotationItem,
    id: existingQuotationItem.id || bidItem.quotation_item_id || undefined,
    item_number: bidItem.item_number,
    description: bidItem.name,
    model,
    manufacturer,
    technical_text: bidItem.technical_registration_text || bidItem.description,
    estimated_value: bidItem.estimated_value,
    supplier_cost: bidItem.supplier_cost,
    profit_margin: bidItem.profit_margin,
    supplier_links: bidItem.supplier_links,
    final_bid: bidItem.max_acceptable_value,
    minimum_bid: bidItem.minimum_bid,
    quantity: bidItem.required_quantity,
  });
}

function formatQuotationBrandModel(item) {
  return [item.manufacturer, item.model].map((value) => String(value || "").trim()).filter(Boolean).join(" / ");
}

function splitBrandModel(value) {
  const parts = String(value || "").split(" / ").map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) return { manufacturer: "", model: parts[0] || "" };
  return { manufacturer: parts.shift(), model: parts.join(" / ") };
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function sanitizeStorageSuffix(value) {
  const suffix = String(value || "local")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return suffix || "local";
}

function updateItemProfit() {
  const missingMessage = "Preencha Valor Final e Valor de Custo para exibir o lucro do item.";
  const hasFinalValue = Boolean(refs.maxValue.value.trim());
  const hasCostValue = Boolean(refs.supplierCost.value.trim());
  if (!hasFinalValue || !hasCostValue) {
    refs.itemProfit.value = "";
    refs.itemProfit.title = missingMessage;
    return;
  }

  try {
    const finalValue = parseDecimal(refs.maxValue.value, "Valor Final", false);
    const costValue = parseDecimal(refs.supplierCost.value, "Valor de Custo", false);
    const quantity = parseIntOptional(refs.requiredQuantity.value, "Quantidade");
    refs.itemProfit.value = money(calculateItemProfit(finalValue, costValue, quantity));
    refs.itemProfit.title = "Calculado por (Valor Final - Valor de Custo) × Quantidade.";
  } catch {
    refs.itemProfit.value = "";
    refs.itemProfit.title = missingMessage;
  }
}

function updateValueWithMarginFromMargin() {
  updateValueWithMargin();
}

function updateItemPricingFromCost() {
  updateValueWithMargin();
  updateItemProfit();
}

function updateValueWithMargin() {
  if (!refs.supplierCost.value.trim() || !refs.profitMargin.value.trim()) {
    refs.valueWithMargin.value = "";
    return;
  }
  try {
    const costValue = parseDecimal(refs.supplierCost.value, "Valor de Custo", false);
    const margin = parseProfitMargin(refs.profitMargin.value);
    const valueWithMargin = calculateValueWithMargin(costValue, margin);
    refs.valueWithMargin.value = valueWithMargin === null ? "" : money(valueWithMargin);
  } catch {
    refs.valueWithMargin.value = "";
  }
}

function formatProfitMarginInput() {
  if (!refs.profitMargin.value.trim()) {
    refs.valueWithMargin.value = "";
    return;
  }
  try {
    refs.profitMargin.value = formatProfitMargin(parseProfitMargin(refs.profitMargin.value));
    updateValueWithMargin();
  } catch {
    refs.valueWithMargin.value = "";
  }
}

function sanitizeStorageFileName(value) {
  const fileName = String(value || "edital")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return fileName || "edital";
}

function formatFileSize(value) {
  const bytes = Number(value || 0);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function randomSalt() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function createLocalUserRecord(userData) {
  const email = normalizeEmail(userData.email);
  const salt = randomSalt();
  const password_hash = await hashPassword(userData.password, salt);
  return {
    email,
    name: userData.name?.trim() || email,
    role: userData.role || USER_ROLES.ANALYST,
    salt,
    password_hash,
    created_at: timestampNow(),
  };
}

async function hashPassword(password, salt) {
  const encoded = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function verifyPassword(password, salt, expectedHash) {
  const receivedHash = await hashPassword(password, salt);
  return receivedHash === expectedHash;
}

function updateChildrenBidId(storeRef, oldBidId, newBidId) {
  const request = storeRef.index("bid_id").getAll(oldBidId);
  request.onsuccess = () => {
    for (const row of request.result || []) {
      storeRef.put({ ...row, bid_id: newBidId });
    }
  };
}

function deleteChildrenByBid(storeRef, bidId) {
  const request = storeRef.index("bid_id").getAll(bidId);
  request.onsuccess = () => {
    for (const row of request.result || []) storeRef.delete(row.id);
  };
}

function deleteChildrenByIndex(storeRef, indexName, parentId) {
  const request = storeRef.index(indexName).getAll(parentId);
  request.onsuccess = () => {
    for (const row of request.result || []) storeRef.delete(row.id);
  };
}

async function loadSeedData() {
  const response = await fetch("./seed-data.json", { cache: "no-store" });
  if (!response.ok) throw new Error("Não foi possível carregar a base inicial.");
  return response.json();
}

function timestampNow() {
  return new Date().toISOString().slice(0, 19).replace("T", " ");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

let toastTimer;
const toastQueue = [];
function inferredToastTone(message) {
  if (/^(Falha salva|Falha excluída)/i.test(String(message))) return "success";
  if (/não foi possível|não encontrado|\berro\b|\bfalha\b/i.test(String(message))) return "error";
  if (/^(Selecione |Este edital está faturado|Link removido|No modo local)/i.test(String(message))) return "warning";
  return "success";
}

function showToast(message, tone = inferredToastTone(message), placement = "bottom-right") {
  if (refs.toast.classList.contains("show")) {
    toastQueue.push({ message, tone, placement });
    return;
  }
  const safeTone = ["success", "warning", "error", "info"].includes(tone) ? tone : "info";
  const safePlacement = ["bottom-right", "top-right"].includes(placement) ? placement : "bottom-right";
  const iconName = safeTone === "error" ? "error" : safeTone;
  moveToastIntoActiveModal();
  refs.toastIcon.innerHTML = GLLDesignSystem.ICONS[iconName];
  refs.toastMessage.textContent = String(message ?? "");
  refs.toast.dataset.tone = safeTone;
  refs.toast.dataset.placement = safePlacement;
  refs.toast.setAttribute("role", safeTone === "error" ? "alert" : "status");
  refs.toast.setAttribute("aria-live", safeTone === "error" ? "assertive" : "polite");
  if (typeof refs.toast.showPopover === "function" && !refs.toast.matches(":popover-open")) refs.toast.showPopover();
  refs.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 3600);
}

function moveToastIntoActiveModal() {
  let modal = null;
  try {
    modal = document.querySelector("dialog:modal");
  } catch {
    return;
  }
  if (!modal || refs.toast.parentElement === modal) return;
  modal.append(refs.toast);
  modal.addEventListener("close", () => {
    if (refs.toast.parentElement === modal) document.body.append(refs.toast);
  }, { once: true });
}

function hideToast() {
  clearTimeout(toastTimer);
  refs.toast.classList.remove("show");
  if (typeof refs.toast.hidePopover === "function" && refs.toast.matches(":popover-open")) refs.toast.hidePopover();
  if (refs.toast.parentElement !== document.body) document.body.append(refs.toast);
  const next = toastQueue.shift();
  if (next) showToast(next.message, next.tone, next.placement);
}

void main().catch(() => {
  if (store.requiresAuthenticationBeforeData) showAuthBootstrapError();
  else {
    showLoginView();
    setLoginMessage("Não foi possível iniciar o sistema. Tente novamente.");
  }
});
