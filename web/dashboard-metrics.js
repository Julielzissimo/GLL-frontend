export const DASHBOARD_STATUSES = ["Disputada", "Aprovada", "Em Fornecimento", "Faturado"];

const number = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const cents = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

export function calculateDashboard({ bids = [], items = [], quotationItems = [], invoices = [], from = "", to = "", status = "Todos" }) {
  const visibleBids = bids.filter((bid) => {
    const sessionDate = String(bid.session_datetime || "").slice(0, 10);
    return DASHBOARD_STATUSES.includes(bid.status)
      && (status === "Todos" || bid.status === status)
      && (!from || (sessionDate && sessionDate >= from))
      && (!to || (sessionDate && sessionDate <= to));
  });
  const bidIds = new Set(visibleBids.map((bid) => String(bid.id)));
  const bidById = new Map(visibleBids.map((bid) => [String(bid.id), bid]));
  const itemByBidAndQuotation = new Map(items.filter((item) => bidIds.has(String(item.bid_id)))
    .map((item) => [`${item.bid_id}:${item.quotation_item_id}`, item]));
  const itemByBidAndNumber = new Map(items.filter((item) => bidIds.has(String(item.bid_id)))
    .map((item) => [`${item.bid_id}:${item.item_number}`, item]));
  const quotationItemsByQuotation = new Map();
  for (const item of quotationItems) {
    const key = String(item.quotation_id);
    if (!quotationItemsByQuotation.has(key)) quotationItemsByQuotation.set(key, []);
    quotationItemsByQuotation.get(key).push(item);
  }
  const rows = [];
  for (const bid of visibleBids) {
    for (const item of quotationItemsByQuotation.get(String(bid.quotation_id)) || []) {
      const bidItem = itemByBidAndQuotation.get(`${bid.id}:${item.id}`)
        || itemByBidAndNumber.get(`${bid.id}:${item.item_number}`);
      if (!Number(bidItem?.is_won)) continue;
      const quantity = Math.max(0, number(item.quantity));
      const unitPrice = Math.max(0, number(item.final_bid));
      const unitCost = number(item.supplier_cost);
      const costKnown = unitCost > 0;
      rows.push({
        bidId: bid.id, bidNumber: bid.edital_number || String(bid.id),
        agency: bid.buyer_agency || "", sessionDate: String(bid.session_datetime || "").slice(0, 10),
        status: bid.status, quotationItemId: item.id, itemNumber: item.item_number,
        description: item.description || "", quantity, unitPrice, unitCost, costKnown,
        potential: cents(quantity * unitPrice), cost: costKnown ? cents(quantity * unitCost) : 0,
        invoicedQuantity: 0, invoicedValue: 0,
      });
    }
  }
  const rowByBidAndItem = new Map(rows.map((row) => [`${row.bidId}:${row.quotationItemId}`, row]));
  const invoiceSeries = new Map();
  for (const invoice of invoices) {
    if (!bidById.has(String(invoice.bid_id))) continue;
    const row = rowByBidAndItem.get(`${invoice.bid_id}:${invoice.quotation_item_id}`);
    if (!row) continue;
    const quantity = Math.max(0, number(invoice.quantity));
    const effectiveQuantity = Math.min(quantity, Math.max(0, row.quantity - row.invoicedQuantity));
    const value = cents(effectiveQuantity * row.unitPrice);
    row.invoicedQuantity += effectiveQuantity;
    row.invoicedValue = cents(row.invoicedValue + value);
    const month = String(invoice.invoice_date || "").slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(month)) {
      const previous = invoiceSeries.get(month) || { month, quantity: 0, value: 0 };
      previous.quantity += effectiveQuantity;
      previous.value = cents(previous.value + value);
      invoiceSeries.set(month, previous);
    }
  }
  const totals = dashboardTotals(rows);
  const byStatus = DASHBOARD_STATUSES.map((name) => ({
    status: name,
    value: cents(rows.filter((row) => row.status === name).reduce((sum, row) => sum + row.potential, 0)),
    count: rows.filter((row) => row.status === name).length,
  }));
  return { rows, totals, byStatus, invoiceSeries: [...invoiceSeries.values()].sort((a, b) => a.month.localeCompare(b.month)) };
}

export function dashboardTotals(rows) {
  const totals = rows.reduce((result, row) => {
    result.potential = cents(result.potential + row.potential);
    result.invoicedQuantity += row.invoicedQuantity;
    result.invoicedValue = cents(result.invoicedValue + row.invoicedValue);
    if (row.costKnown) {
      result.coveredPotential = cents(result.coveredPotential + row.potential);
      result.cost = cents(result.cost + row.cost);
      result.coveredItems += 1;
    }
    return result;
  }, { potential: 0, coveredPotential: 0, cost: 0, coveredItems: 0, invoicedQuantity: 0, invoicedValue: 0 });
  totals.profit = cents(totals.coveredPotential - totals.cost);
  totals.margin = totals.coveredPotential > 0 ? totals.profit / totals.coveredPotential * 100 : null;
  totals.coverage = totals.potential > 0 ? totals.coveredPotential / totals.potential * 100 : null;
  return totals;
}

export function groupDashboardPortfolio(report, scope = "all") {
  const groups = new Map();
  for (const row of report.rows) {
    const key = String(row.bidId);
    if (!groups.has(key)) groups.set(key, { bidId: row.bidId, bidNumber: row.bidNumber, agency: row.agency, sessionDate: row.sessionDate, status: row.status, rows: [] });
    groups.get(key).rows.push(row);
  }
  return [...groups.values()].map(group => ({ ...group, totals: dashboardTotals(group.rows) }))
    .filter(group => scope === "missing" ? group.rows.some(row => !row.costKnown)
      : scope === "invoice" ? group.totals.invoicedQuantity > 0 : true);
}

export function calculateSupplyTracking({ bids = [], items = [], quotationItems = [], fulfillments = [], commitments = [], deliveries = [], invoices = [] }) {
  const supplyingBids = bids.filter((bid) => bid.status === "Em Fornecimento");
  const supplyingBidIds = new Set(supplyingBids.map((bid) => String(bid.id)));
  const itemByBidAndQuotation = new Map(items.filter((item) => supplyingBidIds.has(String(item.bid_id)))
    .map((item) => [`${item.bid_id}:${item.quotation_item_id}`, item]));
  const itemByBidAndNumber = new Map(items.filter((item) => supplyingBidIds.has(String(item.bid_id)))
    .map((item) => [`${item.bid_id}:${item.item_number}`, item]));
  const quotationItemsByQuotation = new Map();
  for (const item of quotationItems) {
    const key = String(item.quotation_id);
    if (!quotationItemsByQuotation.has(key)) quotationItemsByQuotation.set(key, []);
    quotationItemsByQuotation.get(key).push(item);
  }

  const sumByBidAndItem = (records) => {
    const totals = new Map();
    for (const record of records) {
      if (!supplyingBidIds.has(String(record.bid_id))) continue;
      const key = `${record.bid_id}:${record.quotation_item_id}`;
      totals.set(key, (totals.get(key) || 0) + Math.max(0, number(record.quantity)));
    }
    return totals;
  };
  const requestedByItem = sumByBidAndItem(commitments);
  const deliveredByItem = sumByBidAndItem(deliveries);
  const invoicedByItem = sumByBidAndItem(invoices);
  const latestTrackingUpdateByItem = new Map();
  const recordTimestamp = (record) => {
    const updatedAt = Date.parse(record?.updated_at || "");
    if (Number.isFinite(updatedAt)) return updatedAt;
    const createdAt = Date.parse(record?.created_at || "");
    return Number.isFinite(createdAt) ? createdAt : 0;
  };
  for (const record of [...fulfillments, ...commitments, ...deliveries, ...invoices]) {
    if (!supplyingBidIds.has(String(record.bid_id))) continue;
    const key = `${record.bid_id}:${record.quotation_item_id}`;
    const timestamp = recordTimestamp(record);
    if (timestamp > (latestTrackingUpdateByItem.get(key) || 0)) latestTrackingUpdateByItem.set(key, timestamp);
  }

  return supplyingBids.map((bid) => {
    const bidId = String(bid.id);
    const rows = (quotationItemsByQuotation.get(String(bid.quotation_id)) || [])
      .flatMap((item) => {
        const bidItem = itemByBidAndQuotation.get(`${bid.id}:${item.id}`)
          || itemByBidAndNumber.get(`${bid.id}:${item.item_number}`);
        if (!Number(bidItem?.is_won)) return [];
        const key = `${bidId}:${item.id}`;
        return [{
          itemId: item.id,
          itemNumber: item.item_number,
          description: item.description || "",
          requestedQuantity: requestedByItem.get(key) || 0,
          deliveredQuantity: deliveredByItem.get(key) || 0,
          invoicedQuantity: invoicedByItem.get(key) || 0,
          lastUpdatedAt: Math.max(recordTimestamp(bidItem), recordTimestamp(item), latestTrackingUpdateByItem.get(key) || 0),
        }];
      })
      .sort((a, b) => b.lastUpdatedAt - a.lastUpdatedAt || number(a.itemNumber) - number(b.itemNumber) || number(a.itemId) - number(b.itemId));
    const totals = rows.reduce((result, row) => {
      result.requestedQuantity += row.requestedQuantity;
      result.deliveredQuantity += row.deliveredQuantity;
      result.invoicedQuantity += row.invoicedQuantity;
      return result;
    }, { requestedQuantity: 0, deliveredQuantity: 0, invoicedQuantity: 0 });
    return {
      bidId: bid.id,
      bidNumber: bid.edital_number || String(bid.id),
      agency: bid.buyer_agency || "",
      items: rows,
      totals,
    };
  });
}
