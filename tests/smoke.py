#!/usr/bin/env python3
"""Teste rápido de fumaça do Linhas Pro: abre o index.html sem internet e confere
que nada quebrou (sem erro de JavaScript e os comandos principais respondendo).

  python3 tests/smoke.py            (usa o index.html da raiz)
  python3 tests/smoke.py outro.html

Sai com código 1 se algo falhar. Rode SEMPRE depois de python3 src/build.py.
"""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rodar import achar_chrome, RAIZ

CHECAGENS = r"""
async () => {
  const r = {}, ok = (n, v) => { r[n] = v ? 'ok' : 'FALHOU'; };
  const fns = ['startTool','offsetPolyline','suavizarSpline','suavizarLinha','intercalarCalcular','manobraCalcular','coverageCelulas','limparLacos','renderLayers','pushState'];
  fns.forEach(f => ok('existe ' + f, typeof window[f] === 'function' || (()=>{ try { return typeof eval(f) === 'function'; } catch(_) { return false; } })()));
  ents = []; selection.clear();
  const id = getOrCreateLayer('TESTE', '#fff');
  for (let i = 0; i < 6; i++) { const P = []; for (let k = 0; k <= 100; k++) { const x = k * 5; P.push([x, i * 20 + 30 * Math.sin(x / 120)]); } ents.push({ id: newId(), type: 'pline', layer: id, pts: P }); }
  const L = ents.map(e => e.pts);
  try { const o = offsetPolyline(L[0], 3); ok('offset', o.length > 10 && o.every(p => isFinite(p[0]) && isFinite(p[1]))); } catch (e) { r.offset = 'ERRO ' + e.message; }
  try { const s = suavizarSpline(L[0], 70, 5, 0); ok('suavizar', s.length > 50); } catch (e) { r.suavizar = 'ERRO ' + e.message; }
  try { const it = intercalarCalcular(L, { modo: 'meio', passo: 2 }); ok('intercalar', it.pecas.length >= 4); } catch (e) { r.intercalar = 'ERRO ' + e.message; }
  try { const m = manobraCalcular(L, { passo: 1, passoArco: 0.5 }); ok('manobra', m.pts.length > 100); } catch (e) { r.manobra = 'ERRO ' + e.message; }
  try { const c = coverageCelulas(L[0], 14, 15); ok('coverage', c.length > 20); } catch (e) { r.coverage = 'ERRO ' + e.message; }
  try { startTool('LINE'); tool.reset && tool.reset(); ok('startTool', true); } catch (e) { r.startTool = 'ERRO ' + e.message; }
  renderLayers(); S.dirty = true; await new Promise(res => setTimeout(res, 300));
  return r;
}
"""

async def principal(html):
    from playwright.async_api import async_playwright
    erros = []
    async with async_playwright() as p:
        kw = {'args': ['--no-sandbox']}
        ch = achar_chrome()
        if ch: kw['executable_path'] = ch
        b = await p.chromium.launch(**kw)
        pg = await b.new_page(viewport={'width': 1400, 'height': 900})
        pg.on('pageerror', lambda e: erros.append(str(e)))
        await pg.route('**/*', lambda r: r.continue_() if r.request.url.startswith('file://') or r.request.url.startswith('data:') else r.abort())
        await pg.goto('file://' + os.path.abspath(html))
        await pg.wait_for_timeout(1500)
        await pg.evaluate("typeof lpGateUnlock==='function' && lpGateUnlock()")
        await pg.wait_for_timeout(300)
        r = await pg.evaluate(CHECAGENS)
        await b.close()
    falhas = [k for k, v in r.items() if v != 'ok']
    for k, v in r.items(): print(('  ok   ' if v == 'ok' else '  XX   ') + k + ('' if v == 'ok' else ' -> ' + v))
    if erros: print('ERROS DE JAVASCRIPT:\n  ' + '\n  '.join(erros[:20]))
    print('SMOKE: ' + ('OK' if not falhas and not erros else 'FALHOU'))
    return 1 if (falhas or erros) else 0

if __name__ == '__main__':
    sys.exit(asyncio.run(principal(sys.argv[1] if len(sys.argv) > 1 else os.path.join(RAIZ, 'index.html'))))
