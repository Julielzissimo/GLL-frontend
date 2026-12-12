import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const [source, styles] = await Promise.all([
  readFile(new URL("web/app.js", root), "utf8"),
  readFile(new URL("web/styles.css", root), "utf8"),
]);

test("itens, documentos e falhas oferecem ação nativa com nome acessível", () => {
  for (const [renderer, action, label] of [
    ["renderItems", "item", "Selecionar item"],
    ["renderDocuments", "document", "Selecionar documento"],
    ["renderFailures", "failure", "Selecionar falha"],
  ]) {
    const start = source.indexOf(`function ${renderer}(`);
    const end = source.indexOf("\nfunction ", start + 1);
    const body = source.slice(start, end === -1 ? source.length : end);
    assert.match(body, new RegExp(`<button class="selectable-row-action" type="button" data-selectable-row-action="${action}"`));
    assert.ok(body.includes(`aria-label="${label}`));
    assert.match(body, /addEventListener\("click", \(\) => load(?:Item|Document|Failure)\(/);
  }
});

test("ações nativas mantêm a tabela clicável e o checkbox de vencido independente", () => {
  const itemRenderer = source.slice(source.indexOf("function renderItems("), source.indexOf("async function setItemWon("));
  assert.match(itemRenderer, /<tr class="selectable[^>]*data-item-id=/);
  assert.match(itemRenderer, /row\.addEventListener\("click", \(\) => loadItem\(/);
  assert.match(itemRenderer, /checkbox\.addEventListener\("click", \(event\) => event\.stopPropagation\(\)\)/);
  assert.match(itemRenderer, /checkbox\.addEventListener\("change", withBlockingLoading\(\(\) => setItemWon\(/);
});

test("a atualização da lista devolve o foco à ação substituta do mesmo registro", () => {
  assert.match(source, /function preserveSelectableRowActionFocus\(tbody, renderRows\)/);
  assert.match(source, /action\.dataset\.selectableRowAction === actionType && action\.dataset\.rowId === rowId/);
  assert.match(source, /replacement\?\.focus\(\{ preventScroll: true \}\)/);
  for (const renderer of ["renderItems", "renderDocuments", "renderFailures"]) {
    const start = source.indexOf(`function ${renderer}(`);
    const end = source.indexOf("\nfunction ", start + 1);
    const body = source.slice(start, end === -1 ? source.length : end);
    assert.match(body, /preserveSelectableRowActionFocus\(/);
  }
});

test("o foco visível da ação usa o token oficial de foco", () => {
  assert.match(styles, /\.selectable-row-action:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--gll-focus\)/);
});
