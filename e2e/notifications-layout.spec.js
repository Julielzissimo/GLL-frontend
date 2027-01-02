import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const header = read('web/index.html').match(/<header id="appTopbar"[\s\S]*?<\/header>/)[0];
const css = ['web/design-system/tokens.css', 'web/styles.css', 'web/design-system/prototype-theme.css'].map(read).join('\n');
for (const [width, height] of [[320,568],[360,800],[390,844],[620,800],[768,1024],[1440,900]]) {
  test(`notification panel stays inside viewport ${width}`, async ({ page }) => {
    await page.setViewportSize({width,height});
    await page.setContent(`<style>${css}</style>${header}`);
    await page.evaluate(() => {
      const menu = document.querySelector('#notificationsMenu');
      menu.innerHTML = '<div class="notification-menu-heading">Notificações</div>' + Array.from({length:12}, () => '<button class="notification-menu-item"><span class="notification-menu-icon">!</span><span><strong>Documento de abertura ' + 'documento'.repeat(30) + '</strong><small>Vencido há 5 dias.</small></span></button>').join('') + '<div class="notification-menu-footer"><button>Limpar notificações</button></div>';
      menu.classList.remove('hidden');
    });
    const menu = page.locator('#notificationsMenu');
    const box = await menu.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    expect(await menu.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await menu.locator('button').last().scrollIntoViewIfNeeded();
    await expect(menu.locator('button').last()).toBeInViewport();
  });
}
