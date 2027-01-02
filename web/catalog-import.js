export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, "");
  const first = text.split(/\r?\n/, 1)[0];
  const delimiter = first.includes(";") ? ";" : ",";
  const rows = [];
  let row = [], value = "", quoted = false, closed = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else value += c;
    } else if (c === '"' && !value && !closed) quoted = true;
    else if (c === delimiter) { row.push(value); value = ""; closed = false; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(value); rows.push(row); row = []; value = ""; closed = false;
    } else {
      if (closed && !/\s/.test(c)) throw new Error("CSV com aspas inválidas.");
      if (!closed) value += c;
    }
  }
  if (quoted) throw new Error("CSV com campo entre aspas incompleto.");
  if (row.length || value || closed) { row.push(value); rows.push(row); }
  return rows;
}

export function validateRows(rows) {
  const normalize = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const headers = (rows[0] || []).map(normalize);
  const names = ["valor do produto", "descricao tecnica", "titulo", "marca", "modelo"];
  if (!headers.includes("titulo") || !headers.includes("descricao tecnica"))
    throw new Error("Inclua as colunas Título e Descrição técnica.");
  if (new Set(headers.filter(Boolean)).size !== headers.filter(Boolean).length) throw new Error("Há colunas duplicadas.");
  const result = [], errors = [];
  rows.slice(1).forEach((row, index) => {
    if (row.every(v => !String(v ?? "").trim())) return;
    const get = name => String(row[headers.indexOf(name)] ?? "").trim();
    const [rawCost, technical_text, name, brand, model] = names.map(get);
    const manufacturer = get("fabricante") || get("marca/fabricante");
    let cost = null;
    if (rawCost) {
      const cleaned = rawCost.replace(/^R\$\s*/, "").replace(/\s/g, "");
      const numeric = cleaned.includes(",") ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned;
      if (!/^\d+(\.\d{1,2})?$/.test(numeric) || Number(numeric) >= 1e12) errors.push("Linha " + (index + 2) + ": valor inválido.");
      else cost = Number(numeric);
    }
    if (!name || !technical_text) errors.push("Linha " + (index + 2) + ": informe título e descrição técnica.");
    result.push({ name, technical_text, brand, model, cost, ...(manufacturer ? { manufacturer } : {}) });
  });
  if (!result.length) errors.push("O arquivo não contém produtos.");
  if (result.length > 1000) errors.push("Importe até 1.000 produtos por arquivo.");
  return { products: result, errors };
}

async function unzipEntries(buffer) {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer), entries = new Map();
  const u16 = p => view.getUint16(p, true), u32 = p => view.getUint32(p, true);
  let end = -1;
  for (let p = bytes.length - 22; p >= Math.max(0, bytes.length - 65557); p--)
    if (u32(p) === 0x06054b50 && p + 22 + u16(p + 20) === bytes.length) { end = p; break; }
  if (end < 0) throw new Error("XLSX inválido.");
  let pos = u32(end + 16), total = 0;
  const count = u16(end + 10);
  if (count > 3000) throw new Error("Planilha muito complexa.");
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50) throw new Error("Arquivo XLSX inválido.");
    const method = u16(pos + 10), size = u32(pos + 20), expanded = u32(pos + 24);
    const nameLen = u16(pos + 28), extra = u16(pos + 30), comment = u16(pos + 32), offset = u32(pos + 42);
    const name = new TextDecoder().decode(bytes.slice(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extra + comment;
    total += expanded;
    if (total > 32 * 1024 * 1024 || offset + 30 > bytes.length) throw new Error("Planilha excede o limite de leitura.");
    if (!/^xl\/(sharedStrings\.xml|workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(name)) continue;
    if (u32(offset) !== 0x04034b50 || (u16(offset + 6) & 1)) throw new Error("Entrada XLSX inválida.");
    const start = offset + 30 + u16(offset + 26) + u16(offset + 28);
    if (start + size > bytes.length || ![0, 8].includes(method)) throw new Error("Compressão XLSX não suportada.");
    let data = bytes.slice(start, start + size);
    if (method === 8) {
      const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
      const chunks = []; let length = 0;
      while (true) {
        const part = await reader.read(); if (part.done) break;
        length += part.value.length;
        if (length > expanded || length > 32 * 1024 * 1024) { await reader.cancel(); throw new Error("Planilha excede o limite."); }
        chunks.push(part.value);
      }
      data = new Uint8Array(length); let at = 0;
      for (const chunk of chunks) { data.set(chunk, at); at += chunk.length; }
    }
    if (data.length !== expanded) throw new Error("Entrada XLSX incompleta.");
    entries.set(name, new TextDecoder().decode(data));
  }
  return entries;
}

export async function parseXlsx(buffer) {
  const entries = await unzipEntries(buffer);
  const xml = name => {
    const source = entries.get(name);
    if (!source || /<!DOCTYPE/i.test(source)) throw new Error("Estrutura XLSX inválida.");
    const doc = new DOMParser().parseFromString(source, "application/xml");
    if (doc.querySelector("parsererror")) throw new Error("XML da planilha inválido.");
    return doc;
  };
  const workbook = xml("xl/workbook.xml"), sheet = workbook.getElementsByTagName("sheet")[0];
  const id = sheet?.getAttribute("r:id");
  const rel = [...xml("xl/_rels/workbook.xml.rels").getElementsByTagName("Relationship")]
    .find(r => r.getAttribute("Id") === id && r.getAttribute("TargetMode") !== "External");
  const target = rel?.getAttribute("Target") || "";
  const path = target.startsWith("/xl/") ? target.slice(1) : "xl/" + target;
  if (!/^xl\/worksheets\/[A-Za-z0-9_.-]+\.xml$/.test(path)) throw new Error("A primeira aba não é suportada.");
  const strings = entries.has("xl/sharedStrings.xml")
    ? [...xml("xl/sharedStrings.xml").getElementsByTagName("si")].map(si => [...si.getElementsByTagName("t")].map(t => t.textContent).join("")) : [];
  const rows = [];
  for (const row of xml(path).getElementsByTagName("row")) {
    const cells = [];
    for (const cell of row.getElementsByTagName("c")) {
      if (cell.getElementsByTagName("f").length) throw new Error("Remova fórmulas da planilha antes de importar.");
      const address = /^([A-Z]+)\d+$/.exec(cell.getAttribute("r") || "");
      if (!address) throw new Error("Célula inválida.");
      let col = 0; for (const letter of address[1]) col = col * 26 + letter.charCodeAt(0) - 64;
      if (col > 100) throw new Error("Coluna fora do limite.");
      const value = cell.getElementsByTagName("v")[0]?.textContent || "";
      cells[col - 1] = cell.getAttribute("t") === "s" ? (strings[Number(value)] || "")
        : cell.getAttribute("t") === "inlineStr" ? [...cell.getElementsByTagName("t")].map(t => t.textContent).join("") : value;
    }
    rows.push(cells);
    if (rows.length > 1001) throw new Error("Importe até 1.000 produtos.");
  }
  return rows;
}

export async function readCatalogFile(file) {
  if (file.size > 5 * 1024 * 1024) throw new Error("O arquivo deve ter até 5 MB.");
  const ext = file.name.split(".").pop().toLowerCase();
  if (!["csv", "xlsx"].includes(ext)) throw new Error("Selecione um arquivo CSV ou XLSX.");
  const rows = ext === "csv" ? parseCsv(await file.text()) : await parseXlsx(await file.arrayBuffer());
  return validateRows(rows);
}
