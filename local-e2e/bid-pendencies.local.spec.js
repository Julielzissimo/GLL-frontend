import { test, expect } from "@playwright/test";

test("cadastro, conclusão e paginação das pendências", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", (dialog) => { void dialog.accept(); });
  await page.goto("http://127.0.0.1:4179");
  await expect(page.locator(".app-sidebar")).toHaveCSS("position", "fixed");
  await expect(page.locator("#loginSubmitButton")).toBeVisible();

  // Dados fictícios no IndexedDB local, sem conexão com o produto.
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("gll-web-data-v4-local");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction(["bids", "documents"], "readwrite");
      for (let index = 1; index <= 4; index++) {
        tx.objectStore("bids").put({
          id: "test-bid-" + index, edital_number: "TESTE 0" + index + "/2027",
          buyer_agency: "Órgão de teste " + index, bid_type: "Pregao Eletronico",
          status: "Em Analise", session_datetime: new Date(Date.now() + index * 86400000).toISOString(),
        });
      }
      tx.objectStore("documents").put({ bid_id: "test-bid-1", document_type: "Certidão de teste", has_document: 0 });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });

  await page.locator("#loginEmail").fill("demo@gll.local");
  await page.locator("#loginPassword").fill("gll-demo-local");
  await page.locator("#loginSubmitButton").click();
  await expect(page.getByRole("heading", { name: "Pendências em aberto" })).toBeVisible();
  await page.locator("[data-navigation-page=bids]").click();
  await page.locator('[data-bid-id="test-bid-1"]').click();
  await page.getByRole("tab", { name: "Pendências" }).click();

  for (let index = 1; index <= 5; index++) {
    await page.locator("#bidPendencyTitle").fill("Tarefa " + index);
    await page.locator("#bidPendencyDescription").fill("Descrição da tarefa " + index);
    await page.locator("#bidPendencyDueDate").fill("2027-02-0" + index);
    await page.locator("#bidPendencySave").click();
    await expect(page.locator(".bid-pendency-row")).toHaveCount(index);
  }
  await page.locator('[data-pendency-edit]').first().click();
  await page.locator("#bidPendencyDescription").fill("Descrição atualizada");
  await page.locator("#bidPendencySave").click();
  await expect(page.getByText("Descrição atualizada")).toBeVisible();
  await page.locator('[data-pendency-complete]').first().check();
  await expect(page.locator('[data-pendency-complete]:checked')).toHaveCount(1);

  await page.locator("#navHomeButton").click();
  await expect(page.locator(".home-pendency-item")).toHaveCount(4);
  await expect(page.locator("#homePendencyPagination")).toContainText("Página 1 de 2");
  const panelHeights = () => page.evaluate(() => [
    document.querySelector(".upcoming-panel").getBoundingClientRect().height,
    document.querySelector(".pending-panel").getBoundingClientRect().height,
  ]);
  let [upcomingHeight, pendingHeight] = await panelHeights();
  expect(Math.abs(upcomingHeight - pendingHeight)).toBeLessThanOrEqual(1);
  await page.getByRole("button", { name: "Próxima", exact: true }).click();
  await expect(page.locator(".home-pendency-item")).toHaveCount(1);
  await page.getByRole("button", { name: "Anterior", exact: true }).click();
  await page.locator('[data-home-pendency-type="task"]').first().click();
  await expect(page.locator("#homePendencyDialog")).toBeVisible();
  await page.locator("#homePendencyComplete").check();
  await page.locator("#homePendencyClose").click();

  await page.setViewportSize({ width: 390, height: 844 });
  [upcomingHeight, pendingHeight] = await panelHeights();
  expect(Math.abs(upcomingHeight - pendingHeight)).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});
