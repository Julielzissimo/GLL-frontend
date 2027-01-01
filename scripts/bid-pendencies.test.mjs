import assert from "node:assert/strict";
import test from "node:test";
import { buildHomePendencies, formatPendencyDate, HOME_PENDENCY_PAGE_SIZE, paginatePendencies } from "../web/bid-pendencies.js";

test("reúne documentos e tarefas em aberto por vencimento, com os sem prazo ao final", () => {
  const result = buildHomePendencies({
    bids: [{ id: "bid-1", edital_number: "01/2027" }],
    documents: [
      { id: 1, bid_id: "bid-1", document_type: "Certidão", has_document: 0 },
      { id: 2, bid_id: "bid-1", document_type: "Contrato", has_document: 1 },
      { id: 3, bid_id: "outro", document_type: "Oculto", has_document: 0 },
    ],
    organizationDocumentPendencies: [{ id: "doc", title: "Alvará", expiresOn: "2027-01-09" }],
    bidPendencies: [
      { id: "task-1", bid_id: "bid-1", title: "Revisar", due_date: "2027-01-05", completed: false },
      { id: "task-2", bid_id: "bid-1", title: "Concluída", due_date: "2027-01-01", completed: true },
      { id: "task-3", bid_id: "sem-acesso", title: "Atribuída", due_date: "2027-01-10", bid_label: "02/2027", completed: false },
    ],
  });
  assert.deepEqual(result.map(({ type, id }) => [type, id]), [
    ["task", "task-1"], ["organization", "doc"], ["task", "task-3"], ["document", 1],
  ]);
  assert.equal(result[2].bid, undefined);
});

test("pagina quatro itens, preserva a última página e corrige páginas após conclusão", () => {
  const entries = Array.from({ length: 9 }, (_, index) => ({ id: index }));
  assert.equal(HOME_PENDENCY_PAGE_SIZE, 4);
  assert.deepEqual(paginatePendencies(entries, 2).entries.map((row) => row.id), [4, 5, 6, 7]);
  assert.deepEqual(paginatePendencies(entries, 3).entries.map((row) => row.id), [8]);
  assert.equal(paginatePendencies(entries.slice(0, 3), 3).page, 1);
  assert.deepEqual(paginatePendencies([], 1), { page: 1, totalPages: 1, entries: [] });
});

test("formata datas sem conversão de fuso horário", () => {
  assert.equal(formatPendencyDate("2027-01-02"), "02/01/2027");
  assert.equal(formatPendencyDate(null), "Sem prazo informado");
});
