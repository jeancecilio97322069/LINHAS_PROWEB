#!/usr/bin/env python3
"""Monta o index.html do Linhas Pro (arquivo único) a partir dos fontes.

    python3 src/build.py          -> grava index.html na raiz do repositório

Estrutura:
  src/index_orig.html   núcleo do app (CAD, camadas, importação/exportação, comandos básicos)
  src/patch_gate.py     ajustes por substituição de texto aplicados no núcleo (tela de licença etc.)
  src/modulos/*.js      módulos extras, cada um num <script> "use strict" próprio, NA ORDEM de MODULOS
  src/vendor/           bibliotecas embutidas como texto base64 (decodificador JDL, Leaflet, modelo do mapa HTML)
"""
import base64, os, sys

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(AQUI)
sys.path.insert(0, AQUI)

# ordem importa: um módulo pode embrulhar funções definidas pelos anteriores
MODULOS = [
    'modulo_exe_pxe.js', 'modulo_declive.js', 'modulo_correcoes.js', 'modulo_edicao.js',
    'modulo_satelite.js', 'modulo_mapa_html.js', 'modulo_google.js', 'modulo_manobra.js',
    'modulo_intercalar.js', 'modulo_simulacao.js', 'modulo_suavizar.js', 'modulo_chuva.js', 'modulo_assistente.js',
]

def ler(*p):
    with open(os.path.join(AQUI, *p), encoding='utf-8') as f:
        return f.read()

def e64(s):
    return base64.b64encode(s.encode('utf-8')).decode()

def montar():
    h = ler('vendor', 'jdl.html'); k = h.rfind('\n})();\n</script>')
    jd = h[:k] + '\n/* Linhas Pro: expõe o decodificador ao app hospedeiro (somente leitura) */\ntry{ window.__jd={convert:convert, convertAgData:convertAgData}; }catch(_){}\n' + h[k:]
    tpl = ler('vendor', 'mapa_modelo.html')
    assert '/*__CSS__*/' in tpl and '__DADOS__' in tpl
    blobs = ('<script type="text/plain" id="lpMapaTpl">' + e64(tpl) + '</script>\n'
             '<script type="text/plain" id="lpLeafletCss">' + e64(ler('vendor', 'leaflet.css')) + '</script>\n'
             '<script type="text/plain" id="lpLeafletJs">' + e64(ler('vendor', 'leaflet.js')) + '</script>\n')
    import patch_gate
    src = patch_gate.aplicar(ler('index_orig.html'))
    kk = src.rfind('</script>\n</body>')
    assert kk > 0, 'index_orig.html sem o </script></body> final'
    mods = [ler('modulos', m) for m in MODULOS if os.path.exists(os.path.join(AQUI, 'modulos', m))]
    corpo = '\n</script>\n'.join('<script>\n"use strict";\n' + m for m in mods)
    return src[:kk] + '</script>\n' + blobs + '<script type="text/plain" id="lpJdSrc">' + e64(jd) + '</script>\n' + corpo + '\n' + src[kk:]

if __name__ == '__main__':
    out = os.path.join(RAIZ, 'index.html')
    html = montar()
    with open(out, 'w', encoding='utf-8') as f:
        f.write(html)
    print('index.html gerado: %d bytes, %d módulos' % (len(html.encode('utf-8')), len([m for m in MODULOS if os.path.exists(os.path.join(AQUI, 'modulos', m))])))
