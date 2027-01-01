import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

// Minimal, uncompressed XLSX archive containing only the XML parts used by the reader.
function archive(files) {
  const locals = [], central = []; let offset = 0;
  for (const [name, value] of Object.entries(files)) {
    const n = Buffer.from(name), data = Buffer.from(value), local = Buffer.alloc(30), dir = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50); local.writeUInt32LE(data.length,18); local.writeUInt32LE(data.length,22); local.writeUInt16LE(n.length,26);
    dir.writeUInt32LE(0x02014b50); dir.writeUInt32LE(data.length,20); dir.writeUInt32LE(data.length,24); dir.writeUInt16LE(n.length,28); dir.writeUInt32LE(offset,42);
    locals.push(local,n,data); central.push(dir,n); offset += local.length+n.length+data.length;
  }
  const c=Buffer.concat(central), end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(central.length/2,8); end.writeUInt16LE(central.length/2,10); end.writeUInt32LE(c.length,12); end.writeUInt32LE(offset,16);
  return Buffer.concat([...locals,c,end]);
}
const xlsx = archive({
  "xl/workbook.xml":'<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet r:id="rId1"/></sheets></workbook>',
  "xl/_rels/workbook.xml.rels":'<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
  "xl/worksheets/sheet1.xml":'<worksheet><sheetData><row><c r="A1" t="inlineStr"><is><t>Título</t></is></c><c r="B1" t="inlineStr"><is><t>Descrição técnica</t></is></c></row><row><c r="A2" t="inlineStr"><is><t>Produto</t></is></c><c r="B2" t="inlineStr"><is><t>Descrição</t></is></c></row></sheetData></worksheet>'
});
const server=createServer(async (req,res)=>{
  if (req.url==="/") { res.setHeader("content-type","text/html"); res.end('<section id="supplierCatalogPage"></section><button id="searchSupplierCatalog"></button><div id="catalogReferences"></div><input id="quotationItemModel"><input id="quotationItemManufacturer"><textarea id="quotationItemTechnicalText"></textarea><input id="quotationItemSupplierCost"><input id="quotationItemBrand">'); return; }
  if (!["/catalog-import.js","/supplier-catalog.js"].includes(req.url)) { res.writeHead(404).end(); return; }
  res.setHeader("content-type","text/javascript"); res.end(await readFile(new URL("../web"+req.url,import.meta.url)));
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage();
  await page.goto("http://127.0.0.1:"+server.address().port);
  const rows=await page.evaluate(async bytes=>{
    const {parseXlsx,validateRows}=await import("/catalog-import.js");
    return validateRows(await parseXlsx(Uint8Array.from(bytes).buffer));
  },[...xlsx]);
  assert.equal(rows.products[0].name,"Produto"); assert.deepEqual(rows.errors,[]);
  const result=await page.evaluate(async ()=>{
    const {createSupplierCatalog}=await import("/supplier-catalog.js");
    const tables={suppliers:[{id:1,name:"Fornecedor"}],supplier_products:[{id:2,supplier_id:1,name:"Produto",technical_text:"Descrição",model:"M",brand:"Marca",manufacturer:"Fabricante",cost:12}]};
    const client={from(table){return {select(){return this},eq(){return this},order(){return this},range(){return Promise.resolve({data:tables[table]})}}}};
    window.catalog=createSupplierCatalog({getClient:async()=>client,getOrganization:()=>"org",notify:()=>{}});
    document.getElementById("searchSupplierCatalog").click();
  });
  await page.getByRole("button",{name:"Preencher dados"}).click();
  assert.equal(await page.locator("#quotationItemManufacturer").inputValue(),"Fabricante");
  assert.equal(await page.locator("#quotationItemBrand").inputValue(),"Marca");
  assert.equal(await page.locator("#catalogReferences a").count(),1);
  const saved=await page.evaluate(()=>window.catalog.quotationData());
  assert.equal(saved.catalog_snapshot.cost,12); assert.equal(saved.catalog_references[0].id,2);
  console.log("XLSX e seleção de catálogo validados no Chromium.");
} finally { await browser.close(); server.close(); }
