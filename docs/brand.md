# Marca LiciGestão

Referência canônica dos arquivos da marca, adotada em homologação pela [issue #789](https://github.com/Julielzissimo/GLL-backend/issues/789), no **Pacote de Melhorias 9**. A adoção em homologação não representa promoção para produção nem implementação de um tema dark completo.

## Origem e construção

A usuária forneceu a prancha `Gemini_Generated_Image.jpeg` e solicitou sua vetorização. A reconstrução aprovada reúne um monograma geométrico L + G e o nome **LiciGestão**, com acento preservado. O símbolo foi reconstruído em formas geométricas e o lettering foi vetorizado a partir da referência. Os SVGs contêm curvas, sem fontes externas, scripts ou imagens raster incorporadas.

Os nomes `gll-brand.svg` e `gll-mark.svg` são mantidos por compatibilidade com o frontend; seu conteúdo agora representa **LiciGestão**, substituindo o antigo selo de integridade. Os arquivos `gll-selo-integridade*.svg` são legado histórico e não devem ser escolhidos para novas aplicações.

## Arquivos canônicos e variantes

Todos os SVGs têm fundo transparente. A coluna “Fundo” indica onde devem ser aplicados, não uma superfície incorporada no arquivo.

| Aplicação | Arquivo | Fundo / cores |
| --- | --- | --- |
| Login desktop e barra lateral expandida | [`gll-brand.svg`](../web/assets/gll-brand.svg) | Escuro: nome e L brancos, G âmbar |
| Barra lateral compacta | [`gll-mark.svg`](../web/assets/gll-mark.svg) | Escuro: L branco, G âmbar |
| Login mobile e horizontal principal | [`licigestao-horizontal.svg`](../web/assets/brand/licigestao-horizontal.svg) | Claro: nome e L verdes, G âmbar |
| Horizontal com assinatura | [`licigestao-horizontal-assinatura.svg`](../web/assets/brand/licigestao-horizontal-assinatura.svg) | Claro: inclui “PLATAFORMA DE GESTÃO EM LICITAÇÕES” |
| Composição vertical | [`licigestao-vertical.svg`](../web/assets/brand/licigestao-vertical.svg) | Claro |
| Horizontal monocromática | [`licigestao-horizontal-monocromatica.svg`](../web/assets/brand/licigestao-horizontal-monocromatica.svg) | Claro: uma cor verde |
| Horizontal negativa | [`licigestao-horizontal-negativa.svg`](../web/assets/brand/licigestao-horizontal-negativa.svg) | Escuro: uma cor branca |
| Símbolo principal | [`licigestao-simbolo.svg`](../web/assets/brand/licigestao-simbolo.svg) | Claro: verde e âmbar |
| Símbolo monocromático | [`licigestao-simbolo-monocromatico.svg`](../web/assets/brand/licigestao-simbolo-monocromatico.svg) | Claro: uma cor verde |
| Símbolo negativo | [`licigestao-simbolo-negativo.svg`](../web/assets/brand/licigestao-simbolo-negativo.svg) | Escuro: uma cor branca |
| Ícone da aba do navegador | [`favicon.svg`](../web/assets/favicon.svg) | L verde no tema claro e branco no escuro; G âmbar |
| Alternativas do favicon | [`favicon-32.png`](../web/assets/favicon-32.png), [`favicon.ico`](../web/assets/favicon.ico) | Símbolo principal; PNG de 32 px e ICO de 16, 32 e 48 px |

As variantes também podem ser consultadas em **Foundations → Marca LiciGestão** no Storybook local. A navegação utiliza os mesmos arquivos em **Patterns → Primary Navigation**. O Storybook continua fora da publicação pública.

## Paleta e correspondência com tokens

| Papel | Token existente | Valor |
| --- | --- | --- |
| Cor principal | `--gll-forest` | `#183D35` |
| Acento | `--gll-accent` | `#B57B43` |
| Cor negativa / papel | `--gll-paper` | `#FFFEFA` |
| Texto da assinatura / fundo escuro de apoio | `--gll-ink` | `#182923` |

Os arquivos SVG externos não herdam as variáveis CSS do documento que os inclui via `<img>`. Por isso, as variantes registram explicitamente as cores equivalentes aos tokens. Uma alteração futura de token não recolore automaticamente os arquivos da marca.

## Temas dark e futuras cores

1. Selecione a variante pela **superfície de aplicação**. Um login em fundo floresta usa a versão escura mesmo que o restante da aplicação esteja no tema claro.
2. Preserve o símbolo, as proporções, os espaços negativos, o lettering e o acento de LiciGestão. Não aplique filtros CSS, inversão, distorção, sombras ou degradês para simular outra variante.
3. Para novas cores aprovadas, reutilize os tokens oficiais ou registre primeiro sua extensão no Design System. Gere uma variante nomeada e acrescente-a à tabela e à story; não crie cópias locais em cada tela.
4. Valide a variante em suas superfícies claras/escuras, em redução, nos três tamanhos de interface e nas versões monocromáticas. A implementação de um tema novo requer escopo próprio.
5. O favicon SVG responde a `prefers-color-scheme` do navegador. Isso não troca o tema da aplicação. Os fallbacks PNG/ICO são estáticos.

## Uso, dimensões e acessibilidade

- Preserve a proporção nativa do `viewBox`; use `height: auto` ao redimensionar.
- Os arquivos principais incluem margem de proteção. Não a recorte ao aplicar a marca junto a outros elementos.
- No login amplo, use a marca branca/âmbar no painel floresta. Até 620 px, o painel lateral é ocultado e a marca verde/âmbar aparece acima do formulário, sobre papel.
- Na barra lateral expandida, use o horizontal escuro. Entre 621 e 820 px, use o símbolo escuro de 40 px já previsto na navegação compacta. No menu mobile, preserve a composição horizontal.
- Use `alt="LiciGestão"` em imagens informativas. Dentro do botão de voltar à visão geral, os SVGs permanecem decorativos (`alt=""`, `aria-hidden="true"`), pois o botão já tem nome acessível.
- O título textual da aba é **LiciGestão**. O ícone junto a ele é o favicon definido por `<link rel="icon">`; não insira emojis ou imagens no elemento `<title>`.

## Atualização e exportação do favicon

O vetor canônico é `web/assets/favicon.svg`. Seus quatro contornos reproduzem o símbolo aprovado; não use a marca completa em 16 ou 32 px. Os fallbacks precisam ser renderizados a partir desse mesmo vetor em tema claro, com transparência preservada.

Para reproduzir a exportação, execute `npx playwright install chromium` e `node scripts/export-brand-favicon.mjs` após instalar as dependências do projeto. O script só lê o SVG local e grava os dois fallbacks; não acessa serviços ou dados do produto.

Ao modificar o favicon, atualize SVG, PNG e ICO na mesma mudança, verifique os tamanhos internos do ICO e altere a versão das URLs em `web/index.html` para invalidar o cache. A versão desta aplicação é `v=20261230`.
