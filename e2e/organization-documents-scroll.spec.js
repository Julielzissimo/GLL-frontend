import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("seleção conserva rolagem, foco e filtros com documentos fictícios", async ({ page }) => {
  const module = await readFile(new URL("../web/organization-documents.js", import.meta.url), "utf8");
  await page.route("http://kit.test/**", async (route) => {
    if (route.request().url().endsWith("/organization-documents.js")) {
      await route.fulfill({ contentType: "text/javascript", body: module });
      return;
    }
    await route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset=utf-8><style>
      body { margin:0; } #organizationDocumentsRoot { width: 450px; }
      .table-wrap { overflow:auto; } table { width:700px; } tr { height:60px; }
      </style><div id="organizationDocumentsRoot"></div>
      <script type="module">
      import {createOrganizationDocumentsFeature} from '/organization-documents.js';
      const documents = Array.from({length:50}, (_,i)=>({id:String(i),title:'Documento fictício '+String(i).padStart(2,'0'),fileName:'arquivo.pdf',expiresOn:null}));
      const feature = createOrganizationDocumentsFeature({getApi:()=>({listDocuments:async()=>documents,getSettings:async()=>({alertDays:30})})});
      feature.showPage();
      </script>` });
  });
  await page.goto("http://kit.test/");
  const checkbox = page.locator('[data-select-document="25"]');
  await checkbox.scrollIntoViewIfNeeded();
  await page.locator(".table-wrap").evaluate(el => { el.scrollLeft = 100; });
  const position = () => checkbox.evaluate(el => ({ top: el.getBoundingClientRect().top, page: window.scrollY, left: el.closest(".table-wrap").scrollLeft }));
  await checkbox.evaluate(el => el.focus({ preventScroll: true }));
  const before = await position();
  await page.keyboard.press("Space");
  const after = await position();
  expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(2);
  expect(Math.abs(after.page - before.page)).toBeLessThanOrEqual(100);
  expect(after.left).toBe(before.left);
  await expect(checkbox).toBeFocused();
  await page.keyboard.press("Space");
  await expect(checkbox).not.toBeChecked();
  await expect(checkbox).toBeFocused();
  await page.locator('tr[data-document-id="26"] th').click();
  await expect(page.locator('[data-select-document="26"]')).toBeChecked();
  await checkbox.check();
  await expect(page.getByText("2 documentos selecionados")).toBeVisible();
  await page.locator("[data-search]").fill("fictício 25");
  await expect(page.locator("[data-select-document]")).toHaveCount(1);
  await expect(checkbox).toBeChecked();
  await page.locator("[data-select-all]").uncheck();
  await expect(checkbox).not.toBeChecked();
  await page.locator("[data-status-filter]").selectOption("no-expiry");
  await page.locator("[data-sort-direction]").selectOption("desc");
  await expect(page.locator("[data-select-document]")).toHaveCount(1);
});


