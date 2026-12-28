#!/usr/bin/env python3
"""Abre o Linhas Pro (index.html) num Chrome sem tela e roda coisas nele.

Exemplos:
  # carrega a geometria de um pedido, tira print e mostra os objetos
  python3 tests/rodar.py --dados pedidos/20261228-161500-ab12/dados.json --png /tmp/antes.png

  # roda JavaScript dentro do app (o valor de retorno é impresso como JSON)
  python3 tests/rodar.py --dados pedidos/.../dados.json --js "return ents.length"
  python3 tests/rodar.py --js "const L=ents.filter(e=>e.dentro_do_circulo); return offsetPolyline(L[0].pts, 3).length"

  --js pode ser um arquivo .js. O código roda como corpo de uma função async (pode usar await e return).
  Depois de --dados cada objeto do pedido vira uma entidade em `ents` com as mesmas chaves
  (camada, selecionada, dentro_do_circulo, meta) e `PEDIDO` guarda o dados.json inteiro.

Sai com código 1 se a página tiver erro de JavaScript.
"""
import argparse, asyncio, json, os, sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def achar_chrome():
    for c in [os.environ.get('CHROME_PATH'), '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser']:
        if c and os.path.exists(c):
            return c
    return None

CARREGA = r"""
(D) => {
  window.PEDIDO = D;
  ents = []; selection.clear();
  for (const o of (D.ents || [])) {
    const lid = getOrCreateLayer(o.camada || '0', ((D.camadas || []).find(c => c.nome === o.camada) || {}).cor || undefined);
    const e = { id: newId(), type: o.type === 'spline' ? 'spline' : (o.type || 'pline'), layer: lid, pts: o.pts.map(p => [p[0], p[1]]) };
    if (o.closed) e.closed = true;
    if (o.meta) e.meta = o.meta;
    if (o.selecionada) { e.selecionada = true; selection.add(e.id); }
    if (o.dentro_do_circulo) e.dentro_do_circulo = true;
    e.camada = o.camada;
    ents.push(e);
  }
  if (typeof renderLayers === 'function') renderLayers();
  if (typeof zoomExtents === 'function') zoomExtents();
  S.dirty = true;
  return ents.length;
}
"""

async def principal(a):
    from playwright.async_api import async_playwright
    html = os.path.abspath(a.html or os.path.join(RAIZ, 'index.html'))
    erros = []
    async with async_playwright() as p:
        kw = {'args': ['--no-sandbox']}
        ch = achar_chrome()
        if ch: kw['executable_path'] = ch
        b = await p.chromium.launch(**kw)
        pg = await b.new_page(viewport={'width': a.largura, 'height': a.altura})
        pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.on('console', lambda m: (m.type == 'error' and not any(x in m.text for x in ('net::', 'Failed to load resource'))) and erros.append('console: ' + m.text))
        # sem internet: só o arquivo local (mapas, Google etc. ficam bloqueados)
        await pg.route('**/*', lambda r: r.continue_() if r.request.url.startswith('file://') or r.request.url.startswith('data:') else r.abort())
        await pg.goto('file://' + html)
        await pg.wait_for_timeout(1200)
        await pg.evaluate("typeof lpGateUnlock==='function' && lpGateUnlock()")
        await pg.wait_for_timeout(200)
        if a.dados:
            D = json.load(open(a.dados, encoding='utf-8'))
            n = await pg.evaluate(CARREGA, D)
            print('dados carregados: %d objeto(s)' % n)
            await pg.wait_for_timeout(300)
        if a.js:
            code = open(a.js, encoding='utf-8').read() if os.path.exists(a.js) else a.js
            try:
                r = await pg.evaluate('async () => {\n' + code + '\n}')
                print(json.dumps(r, ensure_ascii=False, indent=1)[:20000])
            except Exception as e:
                erros.append('--js: ' + str(e))
            await pg.wait_for_timeout(300)
        if a.png:
            await pg.evaluate("S.dirty=true")
            await pg.wait_for_timeout(300)
            await pg.screenshot(path=a.png)
            print('print salvo em', a.png)
        log = await pg.evaluate("[...document.querySelectorAll('#cmdlog div')].slice(-8).map(d=>d.textContent)")
        if log: print('log do app:\n  ' + '\n  '.join(log))
        await b.close()
    if erros:
        print('ERROS DE JAVASCRIPT:\n  ' + '\n  '.join(erros[:20]))
        return 1
    return 0

if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--html', help='arquivo html (padrão: index.html da raiz)')
    ap.add_argument('--dados', help='dados.json de um pedido (pedidos/<id>/dados.json)')
    ap.add_argument('--js', help='código JavaScript (ou arquivo .js) pra rodar no app')
    ap.add_argument('--png', help='salva um print da tela')
    ap.add_argument('--largura', type=int, default=1400)
    ap.add_argument('--altura', type=int, default=900)
    sys.exit(asyncio.run(principal(ap.parse_args())))
