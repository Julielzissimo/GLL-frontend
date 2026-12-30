import { chromium } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";

// Run after `npx playwright install chromium`. Render only the canonical local SVG.
const assets = new URL("../web/assets/", import.meta.url);
const source = await readFile(new URL("favicon.svg", assets), "utf8");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ colorScheme: "light", deviceScaleFactor: 1 });
  await page.setContent(source);
  await page.evaluate(() => {
    document.body.style.margin = "0";
    document.querySelector("svg").style.width = "100vw";
    document.querySelector("svg").style.height = "100vh";
  });
  const frames = [];
  for (const size of [16, 32, 48]) {
    await page.setViewportSize({ width: size, height: size });
    const png = await page.screenshot({ omitBackground: true });
    frames.push({ size, png });
    if (size === 32) await writeFile(new URL("favicon-32.png", assets), png);
  }
  // ICO directory with PNG-compressed frames, supported by current browsers/editors.
  const directory = Buffer.alloc(6 + frames.length * 16);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(frames.length, 4);
  let offset = directory.length;
  frames.forEach(({ size, png }, index) => {
    const entry = 6 + index * 16;
    directory[entry] = size;
    directory[entry + 1] = size;
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(png.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  await writeFile(new URL("favicon.ico", assets), Buffer.concat([directory, ...frames.map(({ png }) => png)]));
  console.log("Favicon exportado do SVG canônico: PNG 32 px; ICO 16, 32 e 48 px.");
} finally {
  await browser.close();
}
