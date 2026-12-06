import test from "node:test";
import assert from "node:assert/strict";

globalThis.window = {};
const {
  cashflowExpenseBidOptions,
  cashflowParticipantSummary,
  cashflowWithdrawalsForAccessibleBids,
  reimbursementTableRows,
  resolveCashflowWithdrawal,
  resolveCashflowExpenseBid,
} = await import("../web/finance.js");

test("reimbursement rows retain settled expenses and show each recorded payment", () => {
  const data = {
    expenses: [
      { id: "expense-1", occurred_on: "2026-11-04", reimbursement_direction: "payable", amount: "180.00" },
      { id: "expense-2", occurred_on: "2026-11-05", reimbursement_direction: "receivable", amount: "90.00" },
      { id: "expense-3", occurred_on: "2026-11-05", reimbursement_direction: "none", amount: "20.00" },
    ],
    reimbursements: [
      { id: "payment-1", expense_id: "expense-1", paid_on: "2026-11-06", amount: "100.00" },
      { id: "payment-2", expense_id: "expense-1", paid_on: "2026-11-07", amount: "80.00" },
      { id: "payment-3", expense_id: "expense-2", paid_on: "2026-11-08", amount: "90.00" },
      { id: "unrelated", expense_id: "expense-3", paid_on: "2026-11-08", amount: "20.00" },
    ],
  };

  const all = reimbursementTableRows(data);
  assert.deepEqual(all.expenses.map((row) => row.id), ["expense-1", "expense-2"]);
  assert.deepEqual(all.payments.map((row) => row.id), ["payment-1", "payment-2", "payment-3"]);

  const filtered = reimbursementTableRows(data, { from: "2026-11-07", to: "2026-11-08" });
  assert.deepEqual(filtered.expenses, []);
  assert.deepEqual(filtered.payments.map((row) => row.id), ["payment-2", "payment-3"]);
});

test("expense bid search resolves only an exact accessible option and keeps general expenses", () => {
  const bids = [
    { id: "bid-1", edital_number: "123/2026", buyer_agency: "Secretaria Municipal" },
    { id: "bid-2", edital_number: "456/2026", buyer_agency: "Hospital Regional" },
  ];
  const firstOption = cashflowExpenseBidOptions(bids)[0];
  assert.deepEqual(resolveCashflowExpenseBid(firstOption.label.toLocaleUpperCase("pt-BR"), bids), {
    valid: true, bidId: "bid-1",
  });
  assert.deepEqual(resolveCashflowExpenseBid("", bids), { valid: true, bidId: null });
  assert.deepEqual(resolveCashflowExpenseBid("Edital 123", bids), { valid: false, bidId: null });
});

test("expense bid search disambiguates repeated edital labels", () => {
  const bids = [
    { id: "bid-abcdefgh-one", edital_number: "123/2026", buyer_agency: "Secretaria Municipal" },
    { id: "bid-abcdefgh-two", edital_number: "123/2026", buyer_agency: "Secretaria Municipal" },
  ];
  const options = cashflowExpenseBidOptions(bids);
  assert.notEqual(options[0].label, options[1].label);
  assert.equal(resolveCashflowExpenseBid(options[1].label, bids).bidId, bids[1].id);
});
test('withdrawal rows exclude bids outside the accessible list', () => {
  const withdrawals = [
    { id: 'visible', bid_id: 'bid-1', amount: '10.00' },
    { id: 'hidden', bid_id: 'bid-2', amount: '90.00' },
  ];
  assert.deepEqual(
    cashflowWithdrawalsForAccessibleBids(withdrawals, [{ id: 'bid-1' }]).map((row) => row.id),
    ['visible'],
  );
});

test("participant summary consolidates accessible edital balances by participant ID in cents", () => {
  const participants = [
    { id: "participant-1", name: "Participante de teste", party_type: "participant", active: true },
    { id: "participant-2", name: "Participante de teste", party_type: "participant", active: true },
  ];
  const bids = [{ id: "bid-a" }, { id: "bid-b" }];
  const rows = cashflowParticipantSummary({
    participants,
    bids,
    receipts: [
      { id: "receipt-a", bid_id: "bid-a" },
      { id: "receipt-b", bid_id: "bid-b" },
      { id: "receipt-hidden", bid_id: "bid-hidden" },
      { id: "receipt-reversed", bid_id: "bid-a", reversed_at: "2026-11-10T12:00:00Z" },
    ],
    allocations: [
      { receipt_id: "receipt-a", participant_id: "participant-1", amount: "100.01" },
      { receipt_id: "receipt-b", participant_id: "participant-1", amount: "79.99" },
      { receipt_id: "receipt-hidden", participant_id: "participant-1", amount: "500.00" },
      { receipt_id: "receipt-reversed", participant_id: "participant-1", amount: "900.00" },
      { receipt_id: "receipt-a", participant_id: "participant-2", amount: "20.00" },
    ],
    withdrawals: [
      { id: "withdrawal-a-1", bid_id: "bid-a", participant_id: "participant-1", amount: "25.01" },
      { id: "withdrawal-a-2", bid_id: "bid-a", participant_id: "participant-1", amount: "4.99" },
      { id: "withdrawal-b", bid_id: "bid-b", participant_id: "participant-1", amount: "10.00" },
      { id: "withdrawal-hidden", bid_id: "bid-hidden", participant_id: "participant-1", amount: "90.00" },
      { id: "withdrawal-reversed", bid_id: "bid-a", participant_id: "participant-1", amount: "70.00", reversed_at: "2026-11-10T12:00:00Z" },
      { id: "withdrawal-person-2", bid_id: "bid-a", participant_id: "participant-2", amount: "3.00" },
    ],
  });

  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((row) => row.participant.id), ["participant-1", "participant-2"]);
  assert.deepEqual(rows[0], {
    participant: participants[0],
    reservedCents: 18000,
    withdrawnCents: 4000,
    availableCents: 14000,
    withdrawalOptions: [
      { bidId: "bid-a", availableCents: 7001 },
      { bidId: "bid-b", availableCents: 6999 },
    ],
  });
  assert.equal(rows[1].reservedCents, 2000);
  assert.equal(rows[1].withdrawnCents, 300);
  assert.equal(rows[1].availableCents, 1700);
});

test("withdrawal selection resolves only that participant's accessible edital balance", () => {
  const rows = cashflowParticipantSummary({
    participants: [{ id: "participant-1", name: "Pessoa fictícia", party_type: "participant", active: true }],
    bids: [{ id: "bid-a" }, { id: "bid-b" }],
    receipts: [
      { id: "receipt-a", bid_id: "bid-a" },
      { id: "receipt-b", bid_id: "bid-b" },
      { id: "receipt-hidden", bid_id: "bid-hidden" },
    ],
    allocations: [
      { receipt_id: "receipt-a", participant_id: "participant-1", amount: "80.00" },
      { receipt_id: "receipt-b", participant_id: "participant-1", amount: "40.00" },
      { receipt_id: "receipt-hidden", participant_id: "participant-1", amount: "900.00" },
    ],
    withdrawals: [
      { bid_id: "bid-a", participant_id: "participant-1", amount: "30.00" },
      { bid_id: "bid-b", participant_id: "participant-1", amount: "35.00" },
    ],
  });

  assert.deepEqual(resolveCashflowWithdrawal(rows, "participant-1", "bid-a", 5000), {
    valid: true, bidId: "bid-a", availableCents: 5000,
  });
  assert.deepEqual(resolveCashflowWithdrawal(rows, "participant-1", "bid-a", 5001), {
    valid: false, bidId: "bid-a", availableCents: 5000,
  });
  assert.deepEqual(resolveCashflowWithdrawal(rows, "participant-1", "bid-b", 5001), {
    valid: false, bidId: "bid-b", availableCents: 500,
  });
  assert.deepEqual(resolveCashflowWithdrawal(rows, "participant-1", "bid-hidden", 1), {
    valid: false, bidId: null, availableCents: 0,
  });
});

test("participant summary is empty when active participants have no balances", () => {
  assert.deepEqual(cashflowParticipantSummary({
    participants: [{ id: "participant-empty", name: "Pessoa fictícia", party_type: "participant", active: true }],
    bids: [{ id: "bid-empty" }],
    receipts: [],
    allocations: [],
    withdrawals: [],
  }), []);
});
