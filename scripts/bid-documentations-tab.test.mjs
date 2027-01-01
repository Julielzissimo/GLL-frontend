import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("detalhes do edital mantêm as abas disponíveis sem Documentações", async () => {
  const html = await readFile(new URL("../web/index.html", import.meta.url), "utf8");
  const tabs = html.slice(html.indexOf('id="detailsArea"'), html.indexOf('id="itemsPanel"'));

  assert.match(tabs, /id="itemsTabButton"[^>]*>Orçamento<\/button>/);
  assert.match(tabs, /id="bidHistoryTabButton"[^>]*>Histórico<\/button>/);
  assert.match(tabs, /id="billingTabButton"/);
  assert.doesNotMatch(tabs, /Documentações|documentsTabButton/);
  assert.doesNotMatch(html, /id="documentsPanel"|id="documentForm"/);
});
