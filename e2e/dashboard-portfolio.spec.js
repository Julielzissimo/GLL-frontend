import { test, expect } from '@playwright/test';

async function mount(page) {
  await page.route('http://127.0.0.1:4188/fixture', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/design-system/tokens.css"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/design-system/design-system.css"><link rel="stylesheet" href="/design-system/prototype-theme.css"></head><body><main><div id="root"></div></main></body></html>'
  }));
  await page.goto('http://127.0.0.1:4188/fixture');
  await page.evaluate(async () => {
    const { createDashboardFeature } = await import('/dashboard.js');
    const bids = [
      { id: 'a', edital_number: 'Mesmo', buyer_agency: '<Teste>', status: 'Em Fornecimento', quotation_id: 1, session_datetime: '2026-10-01' },
      { id: 'b', edital_number: 'Mesmo', status: 'Aprovada', quotation_id: 2, session_datetime: '2026-10-20' }
    ];
    const quotationItems = [
      { id: 11, quotation_id: 1, item_number: 1, description: '<Item>', quantity: 2, final_bid: 100, supplier_cost: 60 },
      ...Array.from({length: 11}, (_, i) => ({ id: 12+i, quotation_id: 1, item_number: 2+i, description: 'Sem custo', quantity: 1, final_bid: 10, supplier_cost: 0 })),
      { id: 30, quotation_id: 2, item_number: 1, description: 'Outro', quantity: 1, final_bid: 50, supplier_cost: 0 }
    ];
    const items = quotationItems.map(item => ({ bid_id: item.quotation_id === 1 ? 'a' : 'b', quotation_item_id: item.id, is_won: 1 }));
    window.loads = 0;
    window.feature = createDashboardFeature({
      root: document.querySelector('#root'),
      getData: () => ({ bids, quotationItems, items }),
      getTrackingData: () => { window.loads++; return new Promise((resolve, reject) => { window.resolveNotes = resolve; window.rejectNotes = reject; }); },
      openBid: id => { window.opened = id; window.feature.hide(); }
    });
    window.feature.showPage();
  });
}

test('selection, drafts, notes, expansion, navigation and supply pagination', async ({ page }) => {
  await mount(page);
  await expect(page.getByText('Carregando notas fiscais…').first()).toBeVisible();
  await page.locator('[data-portfolio-scope]').selectOption('invoice');
  await expect(page.locator('.finance-portfolio').getByText('Carregando notas fiscais…')).toBeVisible();
  await page.evaluate(() => window.resolveNotes({ invoices: [{ bid_id: 'a', quotation_item_id: 11, quantity: 1 }] }));
  await expect(page.locator('[data-portfolio-bid]')).toHaveCount(1);
  await expect(page.locator('.finance-portfolio-item')).toHaveCount(12);
  await page.locator('[data-portfolio-scope]').selectOption('all');
  await page.locator('input[name="from"]').fill('2026-10-02');
  await page.locator('[data-portfolio-bid="b"]').click();
  await expect(page.locator('[data-portfolio-bid="b"]')).toBeFocused();
  await expect(page.locator('input[name="from"]')).toHaveValue('2026-10-02');
  await expect(page.locator('.finance-portfolio-detail')).toContainText('Margem estimada');
  await expect(page.locator('.finance-portfolio-detail')).toContainText('—');
  expect(await page.evaluate(() => window.loads)).toBe(1);
  await page.locator('[data-portfolio-bid="a"]').click();
  await page.locator('.finance-portfolio-item summary').first().click();
  await page.locator('[data-dashboard-bid="a"]').last().click();
  expect(await page.evaluate(() => window.opened)).toBe('a');
  await page.evaluate(() => window.feature.showPage());
  await expect(page.locator('[data-portfolio-bid="a"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.finance-portfolio-item').first()).toHaveAttribute('open', '');
  await page.evaluate(() => window.resolveNotes({ invoices: [] }));
  await page.locator('[data-dashboard-supply-direction="next"]').click();
  await expect(page.locator('.finance-supply-pagination-summary')).toContainText('Página 2');
  await page.locator('#dashboardFilters button[type="submit"]').click();
  await expect(page.locator('[data-portfolio-bid]')).toHaveCount(1);
  await expect(page.locator('[data-portfolio-bid="b"]')).toHaveAttribute('aria-pressed', 'true');
});

test('failed notes are unavailable and mobile selection remains usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mount(page);
  await page.evaluate(() => window.rejectNotes(new Error('Falha de teste')));
  await expect(page.locator('.finance-portfolio-detail')).toContainText('Notas fiscais indisponíveis');
  await page.locator('[data-portfolio-scope]').selectOption('invoice');
  await expect(page.locator('.finance-portfolio')).toContainText('Notas fiscais indisponíveis');
  await page.locator('[data-portfolio-scope]').selectOption('all');
  await page.locator('[data-portfolio-picker]').focus();
  await page.locator('[data-portfolio-picker]').selectOption('b');
  await expect(page.locator('[data-portfolio-picker]')).toBeFocused();
  await expect(page.locator('.finance-portfolio-detail')).toContainText('Outro');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});


test('empty global filters reset the financial scope, while local reset preserves it', async ({ page }) => {
  await mount(page);
  await page.evaluate(() => window.resolveNotes({ invoices: [] }));
  await page.locator('input[name="from"]').fill('2027-01-01');
  await page.locator('#dashboardFilters button[type="submit"]').click();
  const portfolio = page.locator('.finance-portfolio');
  await expect(portfolio).toContainText('Nenhum edital no recorte financeiro');
  await portfolio.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(page.locator('input[name="from"]')).toHaveValue('');
  await expect(page.locator('[data-portfolio-bid]')).toHaveCount(2);
  await expect(page.locator('.finance-coverage')).toContainText('R$');
  await page.locator('input[name="to"]').fill('2026-10-15');
  await page.locator('#dashboardFilters button[type="submit"]').click();
  await page.locator('[data-portfolio-scope]').selectOption('invoice');
  await expect(portfolio).toContainText('Nenhum edital nesta seleção');
  await portfolio.getByRole('button', { name: 'Ver todos do recorte' }).click();
  await expect(page.locator('input[name="to"]')).toHaveValue('2026-10-15');
  await expect(page.locator('[data-portfolio-bid]')).toHaveCount(1);
});
