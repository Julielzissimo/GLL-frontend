import assert from "node:assert/strict";
import test from "node:test";
import { downloadButtonAttributes, downloadButtonContent, runButtonDownload } from "../web/download-button.js";

function fixture(keys) {
  const buttons = [];
  const document = { querySelectorAll: () => buttons };
  for (const key of keys) {
    const content = { hidden: false };
    const progress = { hidden: true };
    const attributes = new Map();
    buttons.push({
      ownerDocument: document, dataset: { downloadKey: key }, disabled: false,
      querySelector: (selector) => selector.includes("content") ? content : progress,
      setAttribute: (name, value) => attributes.set(name, value),
      removeAttribute: (name) => attributes.delete(name),
      getAttribute: (name) => attributes.get(name), content, progress,
    });
  }
  return buttons;
}

test("downloads independentes mostram progresso e evitam duplicação", async () => {
  const [first, same, second] = fixture(["first", "first", "second"]);
  let finish;
  let calls = 0;
  const pending = runButtonDownload(first, () => { calls++; return new Promise((resolve) => { finish = resolve; }); });
  assert.equal(first.disabled, true);
  assert.equal(first.getAttribute("aria-busy"), "true");
  assert.equal(same.progress.hidden, false);
  assert.equal(second.disabled, false);
  assert.match(downloadButtonAttributes("first"), /aria-busy="true" disabled/);
  assert.match(downloadButtonContent("first", "Baixar"), /data-download-content hidden/);
  await runButtonDownload(same, () => { calls++; });
  await runButtonDownload(second, () => { calls++; });
  assert.equal(calls, 2);
  finish();
  await pending;
  assert.equal(first.disabled, false);
  assert.equal(same.content.hidden, false);
  assert.equal(first.getAttribute("aria-busy"), undefined);
});

test("falhas restauram o botão e permitem nova tentativa", async () => {
  const [button] = fixture(["failure"]);
  await assert.rejects(runButtonDownload(button, async () => { throw new Error("Falha"); }), /Falha/);
  assert.equal(button.disabled, false);
  assert.equal(button.progress.hidden, true);
  let retried = false;
  await runButtonDownload(button, () => { retried = true; });
  assert.equal(retried, true);
});

test("escapa atributos e preserva controles desabilitados", () => {
  assert.match(downloadButtonAttributes('a"<b', { disabled: true }), /a&amp;|a&quot;&lt;b/);
  assert.match(downloadButtonAttributes("key", { disabled: true }), /data-download-disabled="true" disabled/);
});
