import test from "node:test";
import assert from "node:assert/strict";
import { parseCsv, validateRows, readCatalogFile } from "../web/catalog-import.js";
import { catalogLink, productReference, formatCatalogCost, parseCatalogCost } from "../web/supplier-catalog.js";

test("CSV aceita campos opcionais vazios e valores brasileiros", () => {
  const rows = parseCsv('\uFEFFValor do produto;Descrição técnica;Título;Marca;Modelo\r\n12,50;"Texto; com separador";Produto;;\r\n;;;;\r\n');
  const result = validateRows(rows);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.products[0], { cost:12.5, technical_text:"Texto; com separador", name:"Produto", brand:"", model:"" });
});
test("CSV preserva quebras e aspas e rejeita linhas inválidas", () => {
  assert.deepEqual(parseCsv('Título,Descrição técnica\n"Nome ""A""","linha\nseguinte"')[1], ['Nome "A"', "linha\nseguinte"]);
  assert.throws(() => parseCsv('a;b\n"ab'));
  assert.equal(validateRows([["Título","Descrição técnica","Valor do produto"],["","", "-1"]]).errors.length, 2);
  assert.throws(() => validateRows([["Título"]]));
});
test("arquivo grande ou formato indevido é recusado", async () => {
  await assert.rejects(readCatalogFile({ name:"a.xlsm", size:10 }));
  await assert.rejects(readCatalogFile({ name:"a.csv", size:6*1024*1024 }));
});
test("referência aponta para a rota autenticada e preserva título", () => {
  const ref = productReference({id:2, supplier_id:1, name:"Produto"}, {id:1,name:"Fornecedor"});
  const url = new URL(catalogLink(ref, "https://example.test/homolog/?page=orcamentos"));
  assert.equal(url.searchParams.get("page"), "fornecedores");
  assert.equal(url.searchParams.get("produto"), "2");
  assert.equal(ref.supplier_name, "Fornecedor");
});

test("custo opcional é formatado em pt-BR e convertido sem multiplicar decimais", () => {
  for (const [input, expected] of [["",null],["0",0],["189",189],["189,9",189.9],["189,90",189.9],["1.234,56",1234.56],["189.90",189.9]]) {
    assert.equal(parseCatalogCost(input), expected);
    assert.equal(parseCatalogCost(formatCatalogCost(expected)), expected);
  }
  assert.equal(formatCatalogCost(189.9), "189,90");
  assert.equal(formatCatalogCost(0), "0,00");
  assert.equal(formatCatalogCost(null), "");
  assert.throws(() => parseCatalogCost("12,345"));
  assert.throws(() => parseCatalogCost("abc"));
});
