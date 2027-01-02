import { readCatalogFile } from "./catalog-import.js";

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]);
const money = value => value == null ? "Não informado" : Number(value).toLocaleString("pt-BR", { style:"currency", currency:"BRL" });
const date = value => value ? new Date(value).toLocaleString("pt-BR") : "—";
const check = result => { if (result.error) throw new Error(result.error.message || "Falha ao acessar o catálogo."); return result.data; };
const safeUrl = value => { try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) ? url.href : ""; } catch { return ""; } };
export function catalogLink(reference, base = location.href) {
  const url = new URL(base);
  url.search = "";
  url.hash = "";
  url.searchParams.set("page", "fornecedores");
  url.searchParams.set("fornecedor", reference.supplier_id);
  url.searchParams.set("produto", reference.id);
  return url.href;
}
export function formatCatalogCost(value) {
  if (value === null || value === undefined || value === "") return "";
  return Number(value).toLocaleString("pt-BR", { minimumFractionDigits:2, maximumFractionDigits:2 });
}
export function parseCatalogCost(value) {
  let raw = String(value ?? "").trim().replace(/^R\$/, "").replace(/\s/g, "");
  if (!raw) return null;
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(raw) || /^\d+(?:,\d{1,2})?$/.test(raw)) {
    raw = raw.replace(/\./g, "").replace(",", ".");
  } else if (!/^\d+\.\d{1,2}$/.test(raw)) {
    throw new Error("Informe um valor de produto válido, com até duas casas decimais.");
  }
  const number = Number(raw);
  if (!Number.isFinite(number) || number >= 1e12) throw new Error("Valor do produto fora do limite.");
  return Math.round(number * 100) / 100;
}
export function displayBrand(brand, manufacturer) {
  const values = [brand, manufacturer].map(v => String(v || "").trim()).filter(Boolean);
  if (values.length === 2 && (values[1] === values[0] || values[1].startsWith(values[0] + " / "))) return values[1];
  return [...new Set(values)].join(" / ");
}
function splitBrand(value, brand = "", manufacturer = "") {
  const text = String(value || "").trim();
  if (text === displayBrand(brand, manufacturer)) return { brand, manufacturer };
  const parts = text.split(" / ");
  return parts.length > 1 ? { brand:parts.shift(), manufacturer:parts.join(" / ") } : { brand:"", manufacturer:text };
}
function confirmBrandReplacement(value, brand, manufacturer) {
  return !brand || !manufacturer || brand === manufacturer || [brand, manufacturer].every(v => String(value).includes(v)) ||
    confirm("O campo possui marca e fabricante distintos. Substituir os valores existentes?");
}
export function productReference(p, s) {
  return { id:p.id, supplier_id:s.id, supplier_name:s.name, title:p.name };
}
export function createSupplierCatalog({ getClient, getOrganization, getUserName, notify }) {
  let suppliers = [], products = [], selected = null, selectedProduct = null, refs = [], snapshot = null;
  let generation = 0, dialog = null, searchDialog = null, quotationBrand = { brand:"", manufacturer:"" };
  const page = document.getElementById("supplierCatalogPage");
  const client = async () => { const c = await getClient(); if (!c || !getOrganization()) throw new Error("Entre em uma organização para acessar o catálogo."); return c; };
  async function all(c, table) {
    const rows = [];
    for (let offset = 0; ; offset += 500) {
      const batch = check(await c.from(table).select("*").eq("organization_id", getOrganization()).order("id").range(offset, offset + 499)) || [];
      rows.push(...batch); if (batch.length < 500) return rows;
    }
  }
  async function refresh() {
    const ticket = ++generation, org = getOrganization(), c = await client();
    const data = await Promise.all([all(c, "suppliers"), all(c, "supplier_products")]);
    if (ticket !== generation || org !== getOrganization()) return;
    [suppliers, products] = data;
  }
  function modal(title, html, setup) {
    const d = document.createElement("dialog");
    d.className = "quotation-item-modal";
    d.innerHTML = '<div class="quotation-item-modal-shell"><div class="quotation-item-modal-header"><h2></h2><button type="button" class="modal-close-button quiet-action" aria-label="Fechar">×</button></div><div class="quotation-item-modal-form">' + html + '</div></div>';
    const titleEl = d.querySelector("h2");
    titleEl.id = "catalog-dialog-" + crypto.randomUUID(); titleEl.textContent = title;
    d.setAttribute("aria-labelledby", titleEl.id);
    document.body.append(d);
    d.querySelector("button").onclick = () => d.close();
    d.addEventListener("close", () => d.remove(), { once:true });
    d.showModal(); setup?.(d); return d;
  }
  function formDialog(title, fields, initial, save, productForm = false) {
    const html = '<form class="form-grid' + (productForm ? " catalog-product-form" : "") + '">' + fields.map(([key,label,type,required]) => {
      if (type === "money") return '<label>' + esc(label) + '<input name="' + key + '" type="text" inputmode="decimal" placeholder="R$ 0,00" value="' + esc(formatCatalogCost(initial[key])) + '" /></label>';
      if (type === "checkbox") return '<label class="checkbox-field"><input name="' + key + '" type="checkbox" ' + (initial[key] === true ? "checked" : "") + ' /><span>' + esc(label) + '</span></label>';
      return '<label' + (productForm && key === "technical_text" ? ' class="catalog-technical-field"' : "") + '>' + esc(label) + (required ? " *" : "") + (type === "textarea"
        ? '<textarea ' + (productForm ? 'class="auto-grow-textarea" ' : "") + 'name="' + key + '" rows="3" ' + (required ? "required" : "") + '>' + esc(initial[key]) + '</textarea>'
        : '<input name="' + key + '" type="' + (type || "text") + '" value="' + esc(initial[key]) + '" ' + (required ? "required" : "") + (type === "number" ? ' min="0" step="0.01"' : "") + ' />') + '</label>';
    }).join("") +
      '<p class="form-error" role="alert"></p><div class="button-row end"><button class="primary-action" type="submit">Salvar</button></div></form>';
    modal(title, html, d => {
      const form = d.querySelector("form");
      const costField = form.elements.namedItem("cost");
      if (costField) {
        costField.addEventListener("input", () => costField.setCustomValidity(""));
        costField.addEventListener("blur", () => {
          try { costField.value = formatCatalogCost(parseCatalogCost(costField.value)); costField.setCustomValidity(""); }
          catch (error) { costField.setCustomValidity(error.message); }
        });
      }
      const textarea = productForm && form.querySelector("textarea");
      if (textarea) {
        const resize = () => { textarea.style.height = "auto"; textarea.style.height = textarea.scrollHeight + "px"; };
        textarea.addEventListener("input", resize);
        resize();
      }
      form.onsubmit = async e => {
        e.preventDefault(); const button = form.querySelector("button"); button.disabled = true;
        const data = Object.fromEntries(new FormData(form));
        for (const [key,,type] of fields) if (type === "checkbox") data[key] = form.elements[key].checked;
        try {
          if (Object.hasOwn(data, "cost")) data.cost = parseCatalogCost(data.cost);
          if (Object.hasOwn(data, "freight_included") && data.cost == null) data.freight_included = null;
          await save(data); d.close();
        } catch (error) { form.querySelector("[role=alert]").textContent = error.message; }
        finally { button.disabled = false; }
      };
    });
  }
  async function mutate(table, id, data) {
    const c = await client();
    if (id) check(await c.from(table).update(data).eq("id", id).eq("organization_id", getOrganization()));
    else check(await c.from(table).insert({ ...data, organization_id:getOrganization() }));
    await refresh(); render(); notify("Catálogo atualizado.");
  }
  function editSupplier(s = {}) {
    formDialog(s.id ? "Editar fornecedor" : "Novo fornecedor",
      [["name","Nome","text",true],["contact","Contato","text"],["website","Site","url"]], s,
      data => { if (data.website && !safeUrl(data.website)) throw new Error("Informe um site HTTP ou HTTPS."); return mutate("suppliers", s.id, data); });
  }
  function editProduct(p = {}) {
    if (!selected) return;
    formDialog(p.id ? "Editar produto" : "Novo produto",
      [["name","Título","text",true],["brand_manufacturer","Marca/Fabricante","text"],["technical_text","Descrição técnica","textarea",true],["model","Modelo","text"],["product_url","Link do produto","url"],["cost","Valor do produto","money"],["freight_included","Frete incluso","checkbox"]],
      { ...p, brand_manufacturer:displayBrand(p.brand, p.manufacturer) }, data => {
        if (data.product_url && !safeUrl(data.product_url)) throw new Error("Informe um link HTTP ou HTTPS.");
        if (!confirmBrandReplacement(data.brand_manufacturer, p.brand, p.manufacturer)) throw new Error("Alteração cancelada.");
        const { brand_manufacturer, ...rest } = data;
        return mutate("supplier_products", p.id, { ...rest, ...splitBrand(brand_manufacturer, p.brand, p.manufacturer), supplier_id:selected });
      }, true);
  }
  async function remove(table, id) {
    if (!confirm("Excluir este registro? As cópias nos orçamentos serão preservadas.")) return;
    const c = await client();
    check(await c.from(table).delete().eq("id", id).eq("organization_id", getOrganization()));
    if (table === "suppliers") selected = null;
    selectedProduct = null; await refresh(); render(); notify("Registro excluído.");
  }
  function run(action) { Promise.resolve().then(action).catch(error => notify(error.message, "error")); }
  function render() {
    if (!page) return;
    const s = suppliers.find(x => String(x.id) === String(selected));
    const list = products.filter(p => String(p.supplier_id) === String(s?.id));
    page.innerHTML = '<div class="page-heading"><div><h1>Fornecedores</h1><p>Cadastro de fornecedores e catálogo de produtos.</p></div><button class="primary-action" data-action="new-supplier">Novo fornecedor</button></div>' +
      '<div class="catalog-columns"><section class="section-band"><h2>Fornecedores</h2>' +
      (suppliers.map(x => '<button type="button" class="quiet-action catalog-list-button" data-supplier="' + x.id + '" aria-pressed="' + (String(x.id) === String(selected)) + '">' + esc(x.name) + '</button>').join("") || '<p>Nenhum fornecedor cadastrado.</p>') +
      '</section><section class="section-band">' + (s ? '<h2>' + esc(s.name) + '</h2><p>' + esc(s.contact) + '</p>' +
      '<div class="button-row"><button class="quiet-action" data-action="edit-supplier">Editar fornecedor</button><button class="danger-action" data-action="delete-supplier">Excluir fornecedor</button></div>' +
      '<h3>Produtos</h3><div class="button-row"><button class="primary-action" data-action="new-product">Novo produto</button><button class="quiet-action" data-action="import">Importar CSV/XLSX</button></div>' +
      (list.map(p => '<article class="catalog-product ' + (String(p.id) === String(selectedProduct) ? "catalog-highlight" : "") + '"><h3>' + esc(p.name) + '</h3><p>' + esc(p.technical_text) + '</p><p>' + esc([displayBrand(p.brand,p.manufacturer),p.model].filter(Boolean).join(" · ")) + '</p><p>' + money(p.cost) + (p.freight_included === true ? " · Frete incluso" : p.freight_included === false ? " · Frete não incluso" : "") + ' · Atualizado ' + date(p.updated_at) + '</p>' +
        '<div class="button-row"><button class="quiet-action" data-edit="' + p.id + '">Editar</button><button class="quiet-action" data-history="' + p.id + '">Histórico de custos</button><button class="danger-action" data-delete="' + p.id + '">Excluir</button></div></article>').join("") || '<p>Nenhum produto cadastrado.</p>') : '<p>Selecione um fornecedor para consultar seus produtos.</p>') + '</section></div>';
  }
  page?.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.supplier) { selected = Number(b.dataset.supplier); selectedProduct = null; render(); return; }
    const s = suppliers.find(x => x.id === selected);
    const p = products.find(x => String(x.id) === (b.dataset.edit || b.dataset.delete || b.dataset.history));
    if (b.dataset.edit && p) return editProduct(p);
    if (b.dataset.delete && p) return run(() => remove("supplier_products", p.id));
    if (b.dataset.history && p) return run(() => history(p));
    switch (b.dataset.action) {
      case "new-supplier": return editSupplier();
      case "edit-supplier": return editSupplier(s);
      case "delete-supplier": return run(() => remove("suppliers", s.id));
      case "new-product": return editProduct();
      case "import": return importDialog();
    }
  });
  async function history(p) {
    const c = await client();
    const rows = check(await c.from("supplier_product_cost_history").select("*").eq("product_id", p.id).order("changed_at", { ascending:false }));
    modal("Histórico de custos — " + p.name, rows?.length ? rows.map(r => '<p>' + date(r.changed_at) + ' · ' + money(r.previous_cost) + ' → ' + money(r.new_cost) + ' · ' + esc(r.changed_by_name || r.changed_by || "Responsável não disponível") + '</p>').join("") : "<p>Nenhuma alteração de custo registrada.</p>");
  }
  function importDialog() {
    modal("Importar produtos", '<p>Importe até 1.000 produtos para este fornecedor. Use valores fixos, sem fórmulas.</p><button type="button" class="quiet-action" data-template>Baixar planilha de exemplo (CSV)</button><label>Arquivo CSV ou XLSX<input type="file" accept=".csv,.xlsx" /></label><div data-preview role="status"></div><p class="form-error" role="alert"></p><button class="primary-action" data-import disabled>Confirmar importação</button>', d => {
      const file = d.querySelector("input"), submit = d.querySelector("[data-import]"), error = d.querySelector("[role=alert]"), preview = d.querySelector("[data-preview]");
      let rows = null, batch = null, sequence = 0;
      d.querySelector("[data-template]").onclick = () => {
        const url = URL.createObjectURL(new Blob(["\uFEFFValor do produto;Descrição técnica;Título;Marca;Modelo\r\n12,50;Descrição de exemplo;Produto de exemplo;Marca exemplo;Modelo exemplo\r\n"], { type:"text/csv;charset=utf-8" }));
        const a = document.createElement("a"); a.href = url; a.download = "exemplo-produtos.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      };
      file.onchange = async () => {
        const current = ++sequence; rows = null; submit.disabled = true; error.textContent = ""; preview.textContent = "";
        if (!file.files[0]) return;
        try {
          const result = await readCatalogFile(file.files[0]); if (current !== sequence) return;
          if (result.errors.length) throw new Error(result.errors.slice(0, 20).join(" "));
          rows = result.products; batch = crypto.randomUUID();
          preview.textContent = rows.length + " produtos válidos. " + rows.slice(0, 5).map(r => r.name).join(", ");
          submit.disabled = false;
        } catch (err) { if (current === sequence) error.textContent = err.message; }
      };
      const supplier = selected;
      submit.onclick = async () => {
        if (!rows || submit.disabled) return;
        submit.disabled = true; file.disabled = true; error.textContent = "";
        try {
          const c = await client();
          const existing = check(await c.from("supplier_products").select("id").eq("organization_id", getOrganization()).eq("import_batch", batch).limit(1));
          if (!existing?.length) check(await c.from("supplier_products").insert(rows.map((r, i) => ({ ...r, supplier_id:supplier, organization_id:getOrganization(), import_batch:batch, import_row:i + 1 }))));
          await refresh(); render(); d.close(); notify("Produtos importados.");
        } catch (err) { error.textContent = err.message + " Você pode tentar novamente."; submit.disabled = false; file.disabled = false; }
      };
    });
  }
  function renderReferences() {
    const box = document.getElementById("catalogReferences");
    box.innerHTML = refs.map((r, i) => '<div class="supplier-link-row"><a target="_blank" rel="noopener noreferrer" href="' + esc(catalogLink(r)) + '">' + esc(r.supplier_name + " — " + r.title) + '</a><button type="button" class="delete-supplier-link" data-remove-ref="' + i + '" aria-label="Remover referência">×</button></div>').join("");
  }
  document.getElementById("catalogReferences")?.addEventListener("click", e => {
    const b = e.target.closest("[data-remove-ref]"); if (!b) return;
    refs.splice(Number(b.dataset.removeRef), 1); renderReferences();
  });
  function setQuotation(item = {}) {
    refs = Array.isArray(item.catalog_references) ? structuredClone(item.catalog_references) : [];
    snapshot = item.catalog_snapshot ? structuredClone(item.catalog_snapshot) : null;
    quotationBrand = { brand:item.product_brand || "", manufacturer:item.manufacturer || "" };
    const field = document.getElementById("quotationItemManufacturer");
    if (field) field.value = displayBrand(quotationBrand.brand, quotationBrand.manufacturer);
    renderReferences();
  }
  function quotationData() {
    const value = document.getElementById("quotationItemManufacturer").value.trim();
    const parts = splitBrand(value, quotationBrand.brand, quotationBrand.manufacturer);
    // The quotation and bid use the original single Marca/Fabricante field.
    return { catalog_references:structuredClone(refs), catalog_snapshot:snapshot,
      product_brand:parts.brand, manufacturer:displayBrand(parts.brand, parts.manufacturer) };
  }
  function choose(p, s, fill) {
    const r = productReference(p, s);
    if (fill) {
      const ids = ["quotationItemModel","quotationItemManufacturer","quotationItemTechnicalText","quotationItemSupplierCost"];
      if (ids.some(id => document.getElementById(id).value.trim()) && !confirm("Substituir os campos de produto e custo já preenchidos? O item do edital será preservado.")) return;
      const values = [p.model, displayBrand(p.brand,p.manufacturer), p.technical_text, p.cost == null ? "" : money(p.cost)];
      quotationBrand = { brand:p.brand || "", manufacturer:p.manufacturer || "" };
      ids.forEach((id, i) => { const el = document.getElementById(id); el.value = values[i] || ""; el.dispatchEvent(new Event("input", { bubbles:true })); });
      snapshot = { ...r, model:p.model, brand:p.brand, manufacturer:p.manufacturer, technical_text:p.technical_text, cost:p.cost, freight_included:p.freight_included, product_url:p.product_url };
    }
    if (!refs.some(x => x.id === r.id)) refs.push(r);
    renderReferences(); searchDialog?.close();
  }
  async function search() {
    await refresh();
    searchDialog = modal("Pesquisar no catálogo", '<label>Buscar produto, descrição, modelo, marca ou fornecedor<input data-query type="search" /></label><label>Fornecedor<select data-filter><option value="">Todos</option>' + suppliers.map(s => '<option value="' + s.id + '">' + esc(s.name) + '</option>').join("") + '</select></label><div data-results aria-live="polite"></div>', d => {
      const query = d.querySelector("[data-query]"), filter = d.querySelector("[data-filter]"), results = d.querySelector("[data-results]");
      const paint = () => {
        const q = query.value.toLocaleLowerCase("pt-BR");
        const matches = products.filter(p => {
          const s = suppliers.find(x => x.id === p.supplier_id);
          return s && (!filter.value || String(s.id) === filter.value) && [p.name,p.technical_text,p.model,p.brand,p.manufacturer,s.name].join(" ").toLocaleLowerCase("pt-BR").includes(q);
        });
        results.innerHTML = matches.map(p => {
          const s = suppliers.find(x => x.id === p.supplier_id);
          return '<article class="catalog-product"><h3>' + esc(p.name) + '</h3><p>' + esc(s.name) + ' · ' + money(p.cost) + ' · ' + date(p.updated_at) + '</p><p>' + esc(p.model) + ' ' + esc(displayBrand(p.brand,p.manufacturer)) + '</p><div class="button-row"><button type="button" class="primary-action" data-fill="' + p.id + '">Adicionar</button><button type="button" class="quiet-action" data-reference="' + p.id + '">Incluir como referência</button></div></article>';
        }).join("") || "<p>Nenhum produto encontrado.</p>";
      };
      query.oninput = paint; filter.onchange = paint;
      results.onclick = e => {
        const b = e.target.closest("button"); if (!b) return;
        const p = products.find(x => String(x.id) === (b.dataset.fill || b.dataset.reference));
        if (p) choose(p, suppliers.find(s => s.id === p.supplier_id), Boolean(b.dataset.fill));
      };
      paint();
    });
  }
  document.getElementById("searchSupplierCatalog")?.addEventListener("click", () => run(search));
  async function showPage() {
    const params = new URLSearchParams(location.search);
    if (params.has("fornecedor")) { selected = Number(params.get("fornecedor")); selectedProduct = Number(params.get("produto")); }
    await refresh(); render();
    if (selected && !suppliers.some(s => s.id === selected)) notify("Fornecedor excluído ou indisponível nesta organização.", "error");
    else if (selectedProduct && !products.some(p => p.id === selectedProduct && p.supplier_id === selected)) notify("Produto excluído ou indisponível nesta organização.", "error");
    else if (selectedProduct) page.querySelector(".catalog-highlight")?.scrollIntoView({ block:"nearest" });
  }
  function reset() { generation++; suppliers = []; products = []; selected = selectedProduct = null; refs = []; snapshot = null; if (page) page.innerHTML = ""; }
  function confirmQuotationBrandChange() {
    return confirmBrandReplacement(document.getElementById("quotationItemManufacturer").value, quotationBrand.brand, quotationBrand.manufacturer);
  }
  return { showPage, setQuotation, quotationData, reset, displayBrand, confirmQuotationBrandChange };
}
