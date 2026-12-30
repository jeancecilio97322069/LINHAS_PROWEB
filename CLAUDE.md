# Linhas Pro — instruções para o Claude

O Linhas Pro é um CAD web de **arquivo único** (`index.html`, publicado no GitHub Pages) para projeto de
linhas de plantio/pulverização e exportação para monitores de piloto automático (John Deere, Trimble,
Topcon, CNH, ISO-XML). Quem usa é o Jean (gerente/dono) e clientes dele, em PC e celular, muitas vezes
offline. Tudo roda no navegador; não existe servidor de aplicação (só um Worker da Cloudflare para
licença, projetos na nuvem e estes pedidos de melhoria).

O usuário fala **português do Brasil**. Toda mensagem na tela, log, diálogo e comentário de issue é em PT-BR simples.

## Estrutura

```
index.html              GERADO — nunca edite à mão; é o que o site publica
src/build.py            monta o index.html (python3 src/build.py)
src/index_orig.html     núcleo do app: canvas/CAD, camadas, comandos básicos (OFFSET, TRIM, EXTEND...),
                        importação/exportação. Pode e deve ser editado quando o bug é do núcleo.
src/patch_gate.py       pequenas substituições de texto aplicadas no núcleo durante o build
src/modulos/*.js        recursos adicionados depois, cada um num <script> "use strict"; a ordem fica em
                        MODULOS dentro de build.py (um módulo pode embrulhar funções dos anteriores)
src/vendor/             bibliotecas embutidas (Leaflet, decodificador JDL, modelo do mapa HTML)
tests/smoke.py          teste de fumaça (obrigatório antes de commitar)
tests/rodar.py          abre o app num Chrome sem tela, carrega um pedido e roda JS/tira print
pedidos/<id>/           anexos dos pedidos (print.png + dados.json) — só leitura, não altere
preview/<n>/            versões de teste geradas pelo GitHub Actions — não altere
```

## Coisas do núcleo que você vai usar

- `ents` (array de entidades `{id, type:'pline'|'line'|'spline'|..., pts:[[x,y],...], layer, closed, meta, cft}`),
  coordenadas em **metros num plano local**. `layers`, `getOrCreateLayer(nome, cor)`, `LB(layerId)`.
- `selection` (Set de ids), `pushState()` antes de alterar (desfazer), `renderLayers()`, `S.dirty = true` para redesenhar.
- `startTool(cmd)` despacha comandos; `ALIASES` mapeia apelidos; `log(texto, 'g'|'e'|'p')` escreve no log;
  `setPrompt(texto)`; `modalHTML(html)` / `closeModal()` para diálogos.
- Exemplos de funções de geometria já prontas: `offsetPolyline(pts, d)`, `limparLacos` (remove laços),
  `suavizarSpline`, `intercalarCalcular`, `manobraCalcular`, `coverageCelulas`, `_itAmostra`.
- Para embrulhar uma função global de outro script: `{ const _velha = nome; nome = function(){ ...; return _velha.apply(this, arguments); }; }`
  (funciona porque as funções do núcleo são declarações globais).

## Como atender um pedido de melhoria (issue com @claude)

1. Leia o pedido e os anexos: `pedidos/<id>/print.png` (área circulada em vermelho) e `pedidos/<id>/dados.json`
   (objetos da área em coordenadas locais; `selecionada` = linha que estava selecionada, `dentro_do_circulo`,
   `comandos` = últimos comandos/perguntas/diálogos com os valores usados, `log` = log do app).
2. **Reproduza** antes de mexer: `python3 tests/rodar.py --dados pedidos/<id>/dados.json --png /tmp/antes.png --js "..."`.
   Use os comandos/parâmetros registrados em `comandos` (ex.: "OFFSET · distância → 3") para refazer o que o usuário fez.
3. Corrija **na causa**, nos fontes em `src/`. Mudança pequena e focada; não reescreva o que funciona.
4. `python3 src/build.py` e depois `python3 tests/smoke.py` (tem que dar `SMOKE: OK`).
5. Prove a correção com os dados do pedido (`tests/rodar.py` de novo, conferindo numericamente: sem laços,
   sem quinas, distâncias certas etc.). Se o pedido envolve um comando, confira também um caso simples sem
   o problema para ver que nada piorou.
6. Faça commit de `src/...` **e** do `index.html` gerado na sua branch. Nunca faça push na `main`.
   A mensagem do commit aparece pro usuário em **Novidades** (data da atualização no app): escreva em
   português simples, dizendo o que mudou pra quem usa (ex.: "OFFSET: remove laços nas paralelas pra dentro da curva").
   Commits técnicos que não interessam ao usuário começam com `interno:`.
7. Responda na issue, em português simples, para alguém que não é programador:
   o que estava errado, o que você mudou, e como testar (ex.: "abra a versão de teste, selecione a linha e
   faça OFFSET 3 m cinco vezes pra dentro da curva"). Avise que o link de teste aparece em
   "Melhorias" no Linhas Pro em 1–2 minutos e que só vai pro site quando ele apertar Publicar.
8. Se o pedido for ambíguo ou grande demais para fazer com segurança, não chute: explique na issue o que
   entendeu e pergunte o que falta.

## Regras

- O app precisa continuar funcionando **offline** e no **iPhone/Safari**: sem dependências novas de CDN,
  sem build com npm, JavaScript puro.
- Não remova nem renomeie comandos, atalhos ou campos de exportação existentes; os arquivos exportados
  vão para monitores de trator e precisam continuar idênticos ao que já funciona.
- Não mexa no login/licença (`patch_gate.py`, `modulo_google.js`) nem nos endpoints do Worker sem pedido explícito.
- Desempenho importa: projetos têm milhares de linhas com milhares de vértices; evite O(n²) sem índice espacial.
