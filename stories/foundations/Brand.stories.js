import darkLogo from "../../web/assets/gll-brand.svg";
import darkMark from "../../web/assets/gll-mark.svg";
import lightLogo from "../../web/assets/brand/licigestao-horizontal.svg";
import signature from "../../web/assets/brand/licigestao-horizontal-assinatura.svg";
import vertical from "../../web/assets/brand/licigestao-vertical.svg";
import monochrome from "../../web/assets/brand/licigestao-horizontal-monocromatica.svg";
import negative from "../../web/assets/brand/licigestao-horizontal-negativa.svg";
import mark from "../../web/assets/brand/licigestao-simbolo.svg";
import monochromeMark from "../../web/assets/brand/licigestao-simbolo-monocromatico.svg";
import negativeMark from "../../web/assets/brand/licigestao-simbolo-negativo.svg";
import favicon from "../../web/assets/favicon.svg";

export default {
  title: "Foundations/Marca LiciGestão",
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component: "Vetores canônicos da marca. Consulte docs/brand.md para variantes, paleta, temas, acessibilidade e exportação do favicon. Os SVGs usam curvas, sem fontes ou imagens incorporadas.",
      },
    },
  },
};

const sample = (src, title, dark = false, symbol = false) => `
  <figure style="margin:0;padding:var(--gll-space-6);background:var(${dark ? '--gll-forest' : '--gll-paper'});border:1px solid var(--gll-line);border-radius:var(--gll-radius-md);color:var(${dark ? '--gll-paper' : '--gll-ink'});">
    <figcaption style="margin-bottom:var(--gll-space-4);">${title}</figcaption>
    <img src="${src}" alt="LiciGestão — ${title}" style="display:block;width:${symbol ? '96px' : '100%'};max-width:526px;height:160px;object-fit:contain;" />
  </figure>`;

export const Variantes = {
  render: () => `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:var(--gll-space-4);">
    ${sample(lightLogo, 'Horizontal — fundo claro')}
    ${sample(darkLogo, 'Horizontal — fundo escuro', true)}
    ${sample(signature, 'Horizontal com assinatura')}
    ${sample(vertical, 'Vertical')}
    ${sample(monochrome, 'Monocromática')}
    ${sample(negative, 'Negativa', true)}
    ${sample(mark, 'Símbolo — fundo claro', false, true)}
    ${sample(darkMark, 'Símbolo — fundo escuro', true, true)}
    ${sample(monochromeMark, 'Símbolo monocromático', false, true)}
    ${sample(negativeMark, 'Símbolo negativo', true, true)}
    ${sample(favicon, 'Favicon — adaptação ao tema do navegador', false, true)}
  </div>`,
};

export const Login = {
  render: () => `<section class="login-brand" style="max-width:650px;">
    <img class="login-logo" src="${darkLogo}" width="526" height="138" alt="LiciGestão" />
    <h1>Gerenciador de Licitações Locais</h1>
    <p>Cadastre, acompanhe e prepare suas propostas comerciais em um só lugar.</p>
  </section>`,
};
