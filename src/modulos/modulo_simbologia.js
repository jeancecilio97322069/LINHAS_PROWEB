/* =====================================================================
   SIMBOLOGIA E RÓTULOS POR CAMADA (igual ao QGIS)
   Duplo clique no nome da camada (ou botão direito → Simbologia / Rótulos)
   - Símbolo único · Categorizado (valores únicos) · Graduado (faixas)
   - campos: Comprimento (m), Área (ha), Nº de vértices, Cliente/Fazenda/Talhão
     e todos os atributos importados (SHP/KML/DXF)
   - graduado: intervalos iguais, quantis, quebras naturais (Jenks), nº de
     classes, rampa de cores; faixas e cores editáveis; liga/desliga classe
   - importar estilo do QGIS (.qml graduado / categorizado) e exportar .qml
   - legenda com quantidade e metros por classe embaixo da camada
   - rótulos: campo, tamanho, cor, contorno, casas decimais, sufixo;
     nas linhas o texto acompanha a linha, nos polígonos vai no centro
   O estilo fica salvo no projeto (L.estilo / L.rotulo). Não muda nada nos
   arquivos exportados para os monitores.
   ===================================================================== */
const EST = { ver: 1, cache: new WeakMap() };
const EST_CAMPOS_VIRT = [
  { k: '$comprimento', n: 'Comprimento (m)', num: true },
  { k: '$area', n: 'Área (ha) — só fechadas', num: true },
  { k: '$vertices', n: 'Nº de vértices', num: true },
  { k: '$cliente', n: 'Cliente (classificação)' },
  { k: '$fazenda', n: 'Fazenda (classificação)' },
  { k: '$talhao', n: 'Talhão (classificação)' },
  { k: '$tipo', n: 'Tipo de objeto' },
];
const EST_RAMPAS = {
  'Verde → Vermelho': ['#1a9641', '#a6d96a', '#ffffbf', '#fdae61', '#d7191c'],
  'Azul → Vermelho': ['#2c7bb6', '#abd9e9', '#ffffbf', '#fdae61', '#d7191c'],
  'Espectral': ['#9e0142', '#f46d43', '#fee08b', '#e6f598', '#66c2a5', '#5e4fa2'],
  'Viridis': ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'],
  'Magma': ['#000004', '#51127c', '#b73779', '#fc8961', '#fcfdbf'],
  'Azuis': ['#deebf7', '#9ecae1', '#4292c6', '#08519c', '#08306b'],
  'Verdes': ['#e5f5e0', '#a1d99b', '#41ab5d', '#006d2c', '#00441b'],
  'Vermelhos': ['#fee0d2', '#fc9272', '#ef3b2c', '#a50f15', '#67000d'],
  'Cinzas': ['#f0f0f0', '#bdbdbd', '#737373', '#3a3a3a', '#111111'],
};
const _estHex = h => { h = String(h).replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const _estToHex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
function estRampa(nome, n, inv) {
  let r = (EST_RAMPAS[nome] || EST_RAMPAS['Verde → Vermelho']).map(_estHex); if (inv) r = r.slice().reverse();
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1), f = t * (r.length - 1), k = Math.min(r.length - 2, Math.floor(f)), u = f - k;
    out.push(_estToHex([0, 1, 2].map(j => r[k][j] + (r[k + 1][j] - r[k][j]) * u)));
  }
  return out;
}
function _estCoresAleat(n) { const out = []; for (let i = 0; i < n; i++) { const h = (i * 137.508) % 360, s = 70, l = 55; const a = s * Math.min(l, 100 - l) / 10000, f = k => { const kk = (k + h / 30) % 12; return 255 * (l / 100 - a * Math.max(-1, Math.min(kk - 3, 9 - kk, 1))); }; out.push(_estToHex([f(0), f(8), f(4)])); } return out; }

/* ---------------- valores dos campos ---------------- */
const _estCompC = new WeakMap();
function _estComp(e) { const c = _estCompC.get(e); if (c && c.p === e.pts && c.n === (e.pts ? e.pts.length : 0)) return c.v; const v = _estCompCalc(e); _estCompC.set(e, { p: e.pts, n: e.pts ? e.pts.length : 0, v }); return v; }
function _estCompCalc(e) {
  const P = e.pts; if (!P || P.length < 2) return 0; let s = 0;
  for (let i = 1; i < P.length; i++) s += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  if (e.closed) s += Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]);
  return s;
}
function _estArea(e) {
  const P = e.pts; if (!P || P.length < 3) return null;
  const fech = e.closed || Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 1e-6; if (!fech) return null;
  let a = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) a += (P[j][0] + P[i][0]) * (P[j][1] - P[i][1]);
  return Math.abs(a / 2) / 10000;
}
function estValor(e, campo) {
  switch (campo) {
    case '$comprimento': return _estComp(e);
    case '$area': return _estArea(e);
    case '$vertices': return e.pts ? e.pts.length : 0;
    case '$cliente': return e.cft ? e.cft.c : null;
    case '$fazenda': return e.cft ? e.cft.f : null;
    case '$talhao': return e.cft ? e.cft.t : null;
    case '$tipo': return e.type;
  }
  if (!e.meta) return null;
  let v = e.meta[campo];
  if (v === undefined) { const k = Object.keys(e.meta).find(x => x.toLowerCase() === String(campo).toLowerCase()); if (k) v = e.meta[k]; }
  return v === undefined || v === '' ? null : v;
}
const _estNum = v => { if (v == null || v === '') return null; if (typeof v === 'number') return isFinite(v) ? v : null; const n = parseFloat(String(v).trim().replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : null; };
function estCamposDaCamada(L) {
  const set = new Map(), es = ents.filter(e => e.layer === L.id);
  for (const e of es) if (e.meta) for (const k of Object.keys(e.meta)) if (!set.has(k)) set.set(k, true);
  const meta = [...set.keys()].map(k => {
    let num = 0, tot = 0; for (const e of es) { const v = e.meta && e.meta[k]; if (v == null || v === '') continue; tot++; if (_estNum(v) != null) num++; if (tot > 300) break; }
    return { k, n: k, num: tot > 0 && num / tot > 0.9 };
  });
  const temCft = es.some(e => e.cft);
  return EST_CAMPOS_VIRT.filter(c => temCft || !/cliente|fazenda|talhao/.test(c.k)).concat(meta);
}
const estNomeCampo = (k, L) => { const v = EST_CAMPOS_VIRT.find(c => c.k === k); return v ? v.n : k; };

/* ---------------- cor de um objeto (chamado no desenho) ---------------- */
function estCor(e, L) {
  const st = L.estilo; if (!st || !st.classes || !st.classes.length) return e.color || L.color;
  let c = EST.cache.get(e);
  if (!c || c.pts !== e.pts || c.ver !== EST.ver || c.st !== st) {
    const v = estValor(e, st.campo); let k = -1;
    if (st.tipo === 'grad') { const n = _estNum(v); if (n != null) { const cl = st.classes; for (let i = 0; i < cl.length; i++) { if (n >= cl[i].min - 1e-9 && (n <= cl[i].max + 1e-9)) { k = i; break; } } } }
    else { const s = v == null ? '' : String(v); k = st.classes.findIndex(x => String(x.valor) === s); }
    c = { pts: e.pts, ver: EST.ver, st, k }; EST.cache.set(e, c);
  }
  if (c.k < 0) return st.outros === false ? null : (st.corOutros || '#7d838a');
  const cl = st.classes[c.k]; return cl.on === false ? null : cl.cor;
}
function estClasseDe(e, L) { estCor(e, L); const c = EST.cache.get(e); return c ? c.k : -1; }
{ const _ps = pushState; pushState = function () { EST.ver++; return _ps.apply(this, arguments); }; }
{ const _u = undo; undo = function () { const r = _u.apply(this, arguments); EST.ver++; return r; }; }
if (typeof redo === 'function') { const _r = redo; redo = function () { const r = _r.apply(this, arguments); EST.ver++; return r; }; }
/* pontos também pegam a cor da classe */
if (typeof drawPointEnt === 'function') { const _dp = drawPointEnt; drawPointEnt = function (e, sel, L) {
    if (!L || !L.estilo) return _dp.apply(this, arguments);
    const c = estCor(e, L); if (c === null && !sel) return;
    const old = e.color; e.color = c; try { return _dp.apply(this, arguments); } finally { if (old === undefined) delete e.color; else e.color = old; }
  }; }

/* ---------------- quebras ---------------- */
function _estJenks(data, n) {
  const d = data.slice().sort((a, b) => a - b), m = d.length; if (m <= n) return [...new Set(d)];
  const lower = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0)), vari = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(Infinity));
  for (let i = 1; i <= n; i++) { lower[1][i] = 1; vari[1][i] = 0; }
  for (let l = 2; l <= m; l++) {
    let s1 = 0, s2 = 0, w = 0, v = 0;
    for (let mm = 1; mm <= l; mm++) {
      const i3 = l - mm + 1, val = d[i3 - 1]; s2 += val * val; s1 += val; w++; v = s2 - (s1 * s1) / w; const i4 = i3 - 1;
      if (i4 !== 0) for (let j = 2; j <= n; j++) if (vari[l][j] >= v + vari[i4][j - 1]) { lower[l][j] = i3; vari[l][j] = v + vari[i4][j - 1]; }
    }
    lower[l][1] = 1; vari[l][1] = v;
  }
  const br = new Array(n + 1); br[n] = d[m - 1]; br[0] = d[0]; let k = m;
  for (let j = n; j >= 2; j--) { const id = lower[k][j] - 2; br[j - 1] = d[id]; k = lower[k][j] - 1; }
  return br;
}
function estQuebras(vals, n, metodo) {
  const v = vals.slice().sort((a, b) => a - b); if (!v.length) return [];
  const mn = v[0], mx = v[v.length - 1];
  if (mx - mn < 1e-12) return [mn, mx];
  let br;
  if (metodo === 'quantil') { br = [mn]; for (let i = 1; i < n; i++) br.push(v[Math.min(v.length - 1, Math.floor(i * v.length / n))]); br.push(mx); }
  else if (metodo === 'jenks') { let amostra = v; if (v.length > 1000) { amostra = []; for (let i = 0; i < 1000; i++) amostra.push(v[Math.floor(i * (v.length - 1) / 999)]); } br = _estJenks(amostra, n); br[0] = mn; br[br.length - 1] = mx; }
  else if (metodo === 'pretty') { const passo0 = (mx - mn) / n, p10 = Math.pow(10, Math.floor(Math.log10(passo0))), passo = [1, 2, 2.5, 5, 10].map(f => f * p10).find(s => s >= passo0) || passo0; const a = Math.floor(mn / passo) * passo; br = []; for (let x = a; x < mx + passo * 0.999; x += passo) br.push(+x.toFixed(10)); if (br.length < 2) br.push(a + passo); }
  else { br = []; for (let i = 0; i <= n; i++) br.push(mn + (mx - mn) * i / n); }
  return br.filter((x, i) => i === 0 || x > br[i - 1] + 1e-12);
}
const _estFmt = (x, cd) => (cd == null ? (Math.abs(x) >= 100 ? 0 : 2) : cd);
function estRotuloFaixa(a, b, cd) { const c = _estFmt(Math.max(Math.abs(a), Math.abs(b)), cd); return `${a.toFixed(c).replace('.', ',')} – ${b.toFixed(c).replace('.', ',')}`; }

/* ---------------- montar classes ---------------- */
function estMontaGraduado(L, campo, n, metodo, rampa, inv) {
  const vals = []; for (const e of ents) if (e.layer === L.id) { const v = _estNum(estValor(e, campo)); if (v != null) vals.push(v); }
  if (!vals.length) return null;
  const br = estQuebras(vals, n, metodo), cores = estRampa(rampa, br.length - 1, inv), cls = [];
  for (let i = 0; i < br.length - 1; i++) cls.push({ min: br[i], max: br[i + 1], cor: cores[i], rot: estRotuloFaixa(br[i], br[i + 1]), on: true });
  return { tipo: 'grad', campo, metodo, n, rampa, inv: !!inv, classes: cls, corOutros: '#7d838a' };
}
function estMontaCategorias(L, campo, rampa) {
  const cont = new Map(); for (const e of ents) if (e.layer === L.id) { const v = estValor(e, campo); const s = v == null ? '' : String(v); cont.set(s, (cont.get(s) || 0) + 1); }
  let vs = [...cont.keys()];
  const nums = vs.every(x => x === '' || _estNum(x) != null);
  vs.sort((a, b) => nums ? (_estNum(a) ?? -1e99) - (_estNum(b) ?? -1e99) : a.localeCompare(b, 'pt-BR', { numeric: true }));
  if (vs.length > 300) { log(`Campo com ${vs.length} valores diferentes — fiquei com os 300 primeiros; o resto aparece em cinza.`, 'p'); vs = vs.slice(0, 300); }
  const cores = rampa === 'Aleatório' ? _estCoresAleat(vs.length) : estRampa(rampa, vs.length);
  return { tipo: 'cat', campo, rampa, classes: vs.map((v, i) => ({ valor: v, cor: cores[i], rot: v === '' ? '(vazio)' : v, on: true })), corOutros: '#7d838a' };
}
function estEstatistica(L) {
  const st = L.estilo; if (!st) return null;
  const n = st.classes.map(() => ({ q: 0, m: 0 })), out = { q: 0, m: 0 };
  for (const e of ents) if (e.layer === L.id) { const k = estClasseDe(e, L), c = k >= 0 ? n[k] : out; c.q++; c.m += _estComp(e); }
  return { classes: n, outros: out };
}

/* ---------------- QML do QGIS ---------------- */
function _estQmlCor(sym) {
  if (!sym) return null;
  const pega = nome => { const o = sym.querySelector(`Option[name="${nome}"]`); if (o) return o.getAttribute('value'); const p = sym.querySelector(`prop[k="${nome}"]`); return p ? p.getAttribute('v') : null; };
  const v = pega('line_color') || pega('color') || pega('outline_color') || pega('fill_color'); if (!v) return null;
  return _estCorTxt(v);
}
/* cores do QGIS: "r,g,b,a" · "r,g,b,a,rgb:0.8,0.1,0.1,1" · "rgb:…" · "hsv:…" · "hsl:…" · "cmyk:…" · "#rrggbb" */
function _estCorTxt(v) {
  v = String(v).trim();
  if (/^#[0-9a-f]{6}/i.test(v)) return v.slice(0, 7).toLowerCase();
  const ini = v.split(/[,;]/).map(Number);
  if (ini.length >= 3 && ini.slice(0, 3).every(x => isFinite(x)) && !/^[a-z]/i.test(v)) return _estToHex(ini.slice(0, 3));
  const m = v.match(/(rgb|hsv|hsl|cmyk)\s*:\s*([\d.,\s]+)/i); if (!m) return null;
  const f = m[2].split(',').map(Number), t = m[1].toLowerCase();
  if (t === 'rgb') return _estToHex(f.slice(0, 3).map(x => x * 255));
  if (t === 'cmyk') return _estToHex([0, 1, 2].map(i => 255 * (1 - f[i]) * (1 - f[3])));
  const [h, s, l] = f, hh = (h * 360) % 360;
  if (t === 'hsv') { const c = l * s, x = c * (1 - Math.abs((hh / 60) % 2 - 1)), mm = l - c, k = Math.floor(hh / 60); const r = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][k % 6]; return _estToHex(r.map(y => (y + mm) * 255)); }
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((hh / 60) % 2 - 1)), mm = l - c / 2, k = Math.floor(hh / 60); const r = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][k % 6]; return _estToHex(r.map(y => (y + mm) * 255));
}
function _estCampoQml(attr, L) {
  let a = String(attr || '').trim().replace(/^"|"$/g, '');
  if (/^\$length$|length\(\s*\$geometry\s*\)/i.test(a)) return '$comprimento';
  if (/^\$area$|area\(\s*\$geometry\s*\)/i.test(a)) return '$area';
  const campos = estCamposDaCamada(L), achou = campos.find(c => c.k.toLowerCase() === a.toLowerCase());
  if (achou) return achou.k;
  if (/^(comp|comprim|comprimento|length|len|metros|shape_len|shape_leng)/i.test(a)) return '$comprimento';
  if (/^(area|area_ha|ha|shape_area)/i.test(a)) return '$area';
  return a;
}
function estImportarQML(txt, L) {
  const doc = new DOMParser().parseFromString(txt, 'text/xml');
  const r = doc.querySelector('renderer-v2'); if (!r) throw new Error('arquivo sem simbologia (renderer-v2)');
  const tipo = r.getAttribute('type'), sym = {};
  doc.querySelectorAll('renderer-v2 > symbols > symbol').forEach(s => sym[s.getAttribute('name')] = s);
  const campo = _estCampoQml(r.getAttribute('attr'), L);
  if (tipo === 'graduatedSymbol') {
    const cls = [...r.querySelectorAll('ranges > range')].map(g => ({ min: +g.getAttribute('lower'), max: +g.getAttribute('upper'), cor: _estQmlCor(sym[g.getAttribute('symbol')]) || '#888888', _semCor: !_estQmlCor(sym[g.getAttribute('symbol')]), rot: g.getAttribute('label') || '', on: g.getAttribute('render') !== 'false' }));
    cls.forEach(c => { if (!c.rot) c.rot = estRotuloFaixa(c.min, c.max); });
    if (cls.length && cls.every(c => c._semCor)) { const cs = estRampa('Verde → Vermelho', cls.length); cls.forEach((c, i) => c.cor = cs[i]); log('O .qml não trouxe as cores num formato que eu reconheça — apliquei a rampa Verde → Vermelho (dá pra trocar em Cores). Se puder, me mande esse .qml pra eu ajustar.', 'p'); }
    cls.forEach(c => delete c._semCor);
    return { tipo: 'grad', campo, metodo: 'manual', n: cls.length, rampa: 'Verde → Vermelho', classes: cls, corOutros: '#7d838a', qml: r.getAttribute('attr') };
  }
  if (tipo === 'categorizedSymbol') {
    const cls = [...r.querySelectorAll('categories > category')].map(g => ({ valor: g.getAttribute('value') || '', cor: _estQmlCor(sym[g.getAttribute('symbol')]) || '#888888', rot: g.getAttribute('label') || g.getAttribute('value') || '(vazio)', on: g.getAttribute('render') !== 'false' }));
    return { tipo: 'cat', campo, rampa: 'Aleatório', classes: cls, corOutros: '#7d838a', qml: r.getAttribute('attr') };
  }
  if (tipo === 'singleSymbol') { const c = _estQmlCor(sym['0']); return { tipo: 'unico', cor: c }; }
  throw new Error(`tipo "${tipo}" ainda não suportado (use Graduado ou Categorizado no QGIS)`);
}
function estExportarQML(L) {
  const st = L.estilo; if (!st || !st.classes) { log('Esta camada não tem classificação pra exportar.', 'e'); return; }
  const attr = st.campo === '$comprimento' ? '$length' : st.campo === '$area' ? '$area / 10000' : st.campo.replace(/^\$/, '');
  const rgb = h => _estHex(h).join(',') + ',255';
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const sim = st.classes.map((c, i) => `      <symbol name="${i}" type="line" alpha="1" force_rhr="0" clip_to_extent="1"><layer class="SimpleLine" enabled="1" locked="0" pass="0"><Option type="Map"><Option name="line_color" value="${rgb(c.cor)}" type="QString"/><Option name="line_width" value="${(0.26 * (L.lw || 1)).toFixed(2)}" type="QString"/><Option name="line_width_unit" value="MM" type="QString"/></Option><prop k="line_color" v="${rgb(c.cor)}"/><prop k="line_width" v="${(0.26 * (L.lw || 1)).toFixed(2)}"/></layer></symbol>`).join('\n');
  const itens = st.tipo === 'grad'
    ? `    <ranges>\n${st.classes.map((c, i) => `      <range lower="${c.min}" upper="${c.max}" symbol="${i}" label="${esc(c.rot)}" render="${c.on === false ? 'false' : 'true'}"/>`).join('\n')}\n    </ranges>`
    : `    <categories>\n${st.classes.map((c, i) => `      <category value="${esc(c.valor)}" symbol="${i}" label="${esc(c.rot)}" render="${c.on === false ? 'false' : 'true'}"/>`).join('\n')}\n    </categories>`;
  const xml = `<!DOCTYPE qgis PUBLIC 'http://mrcc.com/qgis.dtd' 'SYSTEM'>\n<qgis version="3.28" styleCategories="Symbology">\n  <renderer-v2 type="${st.tipo === 'grad' ? 'graduatedSymbol' : 'categorizedSymbol'}" attr="${esc(attr)}" symbollevels="0" enableorderby="0" forceraster="0"${st.tipo === 'grad' ? ' graduatedMethod="GraduatedColor"' : ''}>\n${itens}\n    <symbols>\n${sim}\n    </symbols>\n  </renderer-v2>\n</qgis>\n`;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([xml], { type: 'text/xml' })); a.download = (L.name || 'camada') + '_estilo.qml'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  log(`Estilo da camada ${L.name} exportado (.qml) — no QGIS: Propriedades → Simbologia → Estilo → Carregar estilo.`, 'g');
}

/* ---------------- legenda embaixo da camada ---------------- */
{ const _rl = renderLayers; renderLayers = function () {
    const r = _rl.apply(this, arguments);
    try {
      const box = document.getElementById('laylist'), itens = box ? box.querySelectorAll(':scope > .qlay') : [];
      layers.forEach((L, i) => {
        const d = itens[i]; if (!d) return;
        const nm = d.querySelector('.qlay-name'); if (nm) nm.title = 'Clique p/ ativar · duplo clique = simbologia e rótulos';
        if (!L.estilo || !L.estilo.classes || !L.estilo.classes.length || L.collapsed) return;
        const est = estEstatistica(L), st = L.estilo, cd = st.campo === '$comprimento' ? 0 : null;
        const fm = m => m >= 1000 ? (m / 1000).toFixed(2).replace('.', ',') + ' km' : Math.round(m) + ' m';
        let h = `<div class="est-leg"><div class="est-leg-t">${estNomeCampo(st.campo)}${st.tipo === 'grad' ? '' : ' (categorias)'} <span class="est-leg-ed" title="Editar simbologia">⚙</span></div>`;
        st.classes.forEach((c, k) => { const s = est.classes[k]; h += `<label class="est-leg-i"><input type="checkbox" data-k="${k}" ${c.on === false ? '' : 'checked'}><i style="background:${c.cor}"></i><span>${c.rot}</span><em>${s.q} · ${fm(s.m)}</em></label>`; });
        if (est.outros.q) h += `<label class="est-leg-i"><input type="checkbox" data-k="-1" ${st.outros === false ? '' : 'checked'}><i style="background:${st.corOutros || '#7d838a'}"></i><span>(outros / sem valor)</span><em>${est.outros.q} · ${fm(est.outros.m)}</em></label>`;
        h += '</div>';
        d.insertAdjacentHTML('beforeend', h);
        const leg = d.lastElementChild;
        leg.querySelectorAll('input').forEach(inp => inp.onchange = () => { const k = +inp.dataset.k; if (k < 0) st.outros = inp.checked; else st.classes[k].on = inp.checked; EST.ver++; S.dirty = true; });
        leg.querySelector('.est-leg-ed').onclick = ev => { ev.stopPropagation(); estAbrir(L); };
        void cd;
      });
    } catch (err) { console.error(err); }
    return r;
  }; }

/* ---------------- menu da camada ---------------- */
function estMenuItens(items, L) {
  items.push('sep',
    { label: '🎨 Simbologia / classificação…' + (L.estilo ? ' (' + (L.estilo.tipo === 'grad' ? 'graduado' : 'categorizado') + ')' : ''), fn: () => estAbrir(L, 'sim') },
    { label: '🏷 Rótulos…' + (L.rotulo && L.rotulo.campo ? ' (' + estNomeCampo(L.rotulo.campo) + ')' : ''), fn: () => estAbrir(L, 'rot') });
}

/* ---------------- diálogo ---------------- */
function estAbrir(L, aba) {
  aba = aba || 'sim';
  const campos = estCamposDaCamada(L);
  let st = L.estilo ? JSON.parse(JSON.stringify(L.estilo)) : null;
  const ro = Object.assign({ campo: '', tam: 11, cor: '#ffffff', halo: true, casas: 2, sufixo: '', pos: 'meio', seguir: true }, L.rotulo ? JSON.parse(JSON.stringify(L.rotulo)) : {});
  const opCampos = (sel, soNum) => campos.filter(c => !soNum || c.num).map(c => `<option value="${c.k}" ${c.k === sel ? 'selected' : ''}>${c.n}${c.num && !c.k.startsWith('$') ? ' #' : ''}</option>`).join('');
  const opRampa = (sel, alea) => (alea ? ['Aleatório'] : []).concat(Object.keys(EST_RAMPAS)).map(r => `<option ${r === sel ? 'selected' : ''}>${r}</option>`).join('');
  { const bx = document.getElementById('modalbox'); if (bx) { bx.style.width = 'min(660px,94vw)'; bx.dataset.est = '1'; } }
  modalHTML(`<div class="est-dlg">
    <h3 style="margin:0 0 6px">Camada <b>${L.name}</b> <span class="est-x" id="estX">✕</span></h3>
    <div class="est-tabs"><button data-a="sim">🎨 Simbologia</button><button data-a="rot">🏷 Rótulos</button><button data-a="ger">✎ Geral</button></div>
    <div class="est-pg" data-a="sim">
      <div class="est-row"><label>Tipo</label><select id="estTipo"><option value="unico">Símbolo único (cor da camada)</option><option value="grad">Graduado (faixas de valores)</option><option value="cat">Categorizado (valores únicos)</option></select></div>
      <div class="est-row est-c"><label>Campo</label><select id="estCampo"></select></div>
      <div class="est-row est-g"><label>Modo</label><select id="estMet"><option value="jenks">Quebras naturais (Jenks)</option><option value="igual">Intervalos iguais</option><option value="quantil">Quantis (mesma quantidade)</option><option value="pretty">Números redondos</option></select>
        <label style="width:auto;margin-left:8px">Classes</label><input id="estN" type="number" min="2" max="20" value="${st && st.n || 5}" style="width:52px"></div>
      <div class="est-row est-c"><label>Cores</label><select id="estRampa"></select><label style="width:auto;margin-left:8px"><input type="checkbox" id="estInv"> inverter</label>
        <button class="est-b" id="estClass">Classificar</button></div>
      <div id="estLista" class="est-lista"></div>
      <div class="est-row est-c" style="justify-content:space-between"><span><button class="est-b" id="estAdd">＋ classe</button> <button class="est-b" id="estDelCls">− remover marcadas</button></span>
        <span style="font-size:11px;opacity:.8">Fora das classes: <input type="color" id="estOut"> </span></div>
      <div class="est-row" style="gap:6px;flex-wrap:wrap;border-top:1px solid #3a3f47;padding-top:8px">
        <button class="est-b" id="estQml">📂 Importar estilo do QGIS (.qml)</button><button class="est-b" id="estQmlOut">💾 Exportar .qml</button>
        <input type="file" id="estQmlF" accept=".qml,.xml" style="display:none"></div>
    </div>
    <div class="est-pg" data-a="rot">
      <div class="est-row"><label>Rótulo</label><select id="roCampo"><option value="">— sem rótulo —</option>${opCampos(ro.campo)}</select></div>
      <div class="est-row"><label>Tamanho</label><input type="number" id="roTam" min="6" max="40" value="${ro.tam}" style="width:60px"> px
        <label style="width:auto;margin-left:12px">Cor</label><input type="color" id="roCor" value="${ro.cor}">
        <label style="width:auto;margin-left:12px"><input type="checkbox" id="roHalo" ${ro.halo ? 'checked' : ''}> contorno</label></div>
      <div class="est-row"><label>Casas dec.</label><input type="number" id="roCasas" min="0" max="6" value="${ro.casas}" style="width:60px">
        <label style="width:auto;margin-left:12px">Sufixo</label><input id="roSuf" value="${ro.sufixo}" placeholder="ex.: m" style="width:70px"></div>
      <div class="est-row"><label>Posição</label><select id="roPos"><option value="meio">No meio da linha</option><option value="inicio">No início</option><option value="fim">No fim</option><option value="pontas">Início e fim</option></select>
        <label style="width:auto;margin-left:12px"><input type="checkbox" id="roSeg" ${ro.seguir ? 'checked' : ''}> acompanhar a linha</label></div>
      <p style="font-size:11px;opacity:.75;margin:6px 0 0">Polígonos fechados: o rótulo vai no centro. Rótulos que não cabem ou ficariam por cima de outro não aparecem — dê zoom pra ver mais.</p>
    </div>
    <div class="est-pg" data-a="ger">
      <div class="est-row"><label>Nome</label><input id="geNome" value="${L.name}" style="flex:1"></div>
      <p style="font-size:11px;opacity:.75">Objetos: ${ents.filter(e => e.layer === L.id).length}. Campos disponíveis: ${campos.map(c => c.n).join(', ')}.</p>
    </div>
    <div class="est-row" style="justify-content:flex-end;gap:8px;margin-top:10px"><button class="est-b" id="estApl">Aplicar</button><button class="est-b est-ok" id="estOk">OK</button><button class="est-b" id="estCan">Cancelar</button></div>
  </div>`);
  const $ = id => document.getElementById(id);
  const mostraAba = a => { document.querySelectorAll('.est-tabs button').forEach(b => b.classList.toggle('on', b.dataset.a === a)); document.querySelectorAll('.est-pg').forEach(p => p.style.display = p.dataset.a === a ? '' : 'none'); };
  document.querySelectorAll('.est-tabs button').forEach(b => b.onclick = () => mostraAba(b.dataset.a));
  mostraAba(aba);
  $('roPos').value = ro.pos;
  $('estTipo').value = st ? st.tipo : 'unico';
  $('estOut').value = (st && st.corOutros) || '#7d838a';
  if (st && st.metodo && st.metodo !== 'manual') $('estMet').value = st.metodo;
  if (st && st.inv) $('estInv').checked = true;
  function atualizaCampos() {
    const t = $('estTipo').value, cur = st && st.campo || (t === 'grad' ? '$comprimento' : (campos.find(c => !c.k.startsWith('$')) || campos[0]).k);
    $('estCampo').innerHTML = opCampos(cur, t === 'grad');
    if (t === 'grad' && !$('estCampo').value) $('estCampo').value = '$comprimento';
    $('estRampa').innerHTML = opRampa(st && st.rampa || (t === 'cat' ? 'Aleatório' : 'Verde → Vermelho'), t === 'cat');
    document.querySelectorAll('.est-c').forEach(x => x.style.display = t === 'unico' ? 'none' : '');
    document.querySelectorAll('.est-g').forEach(x => x.style.display = t === 'grad' ? '' : 'none');
    $('estQmlOut').style.display = t === 'unico' ? 'none' : '';
    lista();
  }
  function lista() {
    const box = $('estLista'), t = $('estTipo').value;
    if (t === 'unico' || !st || st.tipo !== t) { box.innerHTML = t === 'unico' ? '<p style="opacity:.75;font-size:12px">A camada usa a cor dela (ou a cor de cada objeto).</p>' : '<p style="opacity:.75;font-size:12px">Escolha o campo e clique em <b>Classificar</b>.</p>'; return; }
    const cd = st.campo === '$comprimento' ? 2 : 3;
    box.innerHTML = '<table><tr><th></th><th>Cor</th>' + (t === 'grad' ? '<th>De</th><th>Até</th>' : '<th>Valor</th>') + '<th>Legenda</th><th title="marcar pra remover">×</th></tr>' +
      st.classes.map((c, k) => `<tr data-k="${k}"><td><input type="checkbox" class="cOn" ${c.on === false ? '' : 'checked'} title="mostrar"></td><td><input type="color" class="cCor" value="${c.cor}"></td>` +
        (t === 'grad' ? `<td><input class="cMin" value="${+c.min.toFixed(cd)}"></td><td><input class="cMax" value="${+c.max.toFixed(cd)}"></td>` : `<td><input class="cVal" value="${String(c.valor).replace(/"/g, '&quot;')}"></td>`) +
        `<td><input class="cRot" value="${String(c.rot).replace(/"/g, '&quot;')}"></td><td><input type="checkbox" class="cDel"></td></tr>`).join('') + '</table>';
    box.querySelectorAll('tr[data-k]').forEach(tr => {
      const c = st.classes[+tr.dataset.k], q = s => tr.querySelector(s);
      q('.cOn').onchange = e => c.on = e.target.checked;
      q('.cCor').oninput = e => c.cor = e.target.value;
      q('.cRot').oninput = e => c.rot = e.target.value;
      if (t === 'grad') {
        const upd = () => { const a = _estNum(q('.cMin').value), b = _estNum(q('.cMax').value); if (a != null) c.min = a; if (b != null) c.max = b; const auto = estRotuloFaixa(c.min, c.max); if (!c._rotMan) { c.rot = auto; q('.cRot').value = auto; } };
        q('.cMin').onchange = upd; q('.cMax').onchange = upd; q('.cRot').addEventListener('input', () => c._rotMan = true);
      } else q('.cVal').oninput = e => c.valor = e.target.value;
    });
  }
  $('estTipo').onchange = () => { if (st && st.tipo !== $('estTipo').value) st = null; atualizaCampos(); };
  $('estCampo').onchange = () => { if (st) st.campo = $('estCampo').value; };
  $('estClass').onclick = () => {
    const t = $('estTipo').value, campo = $('estCampo').value;
    const novo = t === 'grad' ? estMontaGraduado(L, campo, Math.max(2, Math.min(20, +$('estN').value || 5)), $('estMet').value, $('estRampa').value, $('estInv').checked) : estMontaCategorias(L, campo, $('estRampa').value);
    if (!novo || !novo.classes.length) { log(`O campo "${estNomeCampo(campo)}" não tem valores ${t === 'grad' ? 'numéricos ' : ''}nesta camada.`, 'e'); return; }
    st = novo; st.corOutros = $('estOut').value; lista();
  };
  $('estRampa').onchange = () => { if (!st) return; const n = st.classes.length, cs = $('estRampa').value === 'Aleatório' ? _estCoresAleat(n) : estRampa($('estRampa').value, n, $('estInv').checked); st.classes.forEach((c, i) => c.cor = cs[i]); st.rampa = $('estRampa').value; lista(); };
  $('estInv').onchange = () => { if (!st || st.tipo !== 'grad') return; st.inv = $('estInv').checked; $('estRampa').onchange(); };
  $('estAdd').onclick = () => {
    const t = $('estTipo').value; if (t === 'unico') return;
    if (!st || st.tipo !== t) st = { tipo: t, campo: $('estCampo').value, classes: [], corOutros: $('estOut').value, rampa: $('estRampa').value, metodo: 'manual' };
    if (t === 'grad') { const u = st.classes[st.classes.length - 1], a = u ? u.max : 0, b = u ? u.max + (u.max - u.min || 1) : 100; st.classes.push({ min: a, max: b, cor: '#888888', rot: estRotuloFaixa(a, b), on: true }); }
    else st.classes.push({ valor: '', cor: _estCoresAleat(st.classes.length + 1).pop(), rot: 'novo valor', on: true });
    lista();
  };
  $('estDelCls').onclick = () => { if (!st) return; const del = new Set([...document.querySelectorAll('#estLista tr[data-k]')].filter(tr => tr.querySelector('.cDel').checked).map(tr => +tr.dataset.k)); st.classes = st.classes.filter((c, i) => !del.has(i)); lista(); };
  $('estOut').oninput = e => { if (st) st.corOutros = e.target.value; };
  $('estQml').onclick = () => $('estQmlF').click();
  $('estQmlF').onchange = async ev => {
    const f = ev.target.files[0]; if (!f) return;
    try {
      const s = estImportarQML(await f.text(), L);
      if (s.tipo === 'unico') { st = null; $('estTipo').value = 'unico'; if (s.cor) L.color = s.cor; atualizaCampos(); log('QML de símbolo único: usei a cor dele na camada.', 'g'); return; }
      st = s; $('estTipo').value = s.tipo; atualizaCampos();
      const existe = campos.some(c => c.k === s.campo);
      if (!existe) { log(`O estilo usa o campo "${s.qml}", que esta camada não tem. Escolha o campo equivalente na lista "Campo".`, 'e'); }
      else log(`Estilo do QGIS carregado: ${s.classes.length} classes pelo campo ${estNomeCampo(s.campo)}.`, 'g');
      if (existe) $('estCampo').value = s.campo;
    } catch (err) { log('Não consegui ler o .qml: ' + (err.message || err), 'e'); }
    ev.target.value = '';
  };
  $('estQmlOut').onclick = () => { aplicar(false); estExportarQML(L); };
  function aplicar(fechar) {
    pushState();
    const t = $('estTipo').value;
    if (t === 'unico' || !st || !st.classes || !st.classes.length) delete L.estilo;
    else { st.campo = $('estCampo').value || st.campo; st.corOutros = $('estOut').value; st.classes.forEach(c => delete c._rotMan); if (st.tipo === 'grad') st.classes.sort((a, b) => a.min - b.min); L.estilo = JSON.parse(JSON.stringify(st)); }
    const rc = $('roCampo').value;
    if (rc) L.rotulo = { campo: rc, tam: Math.max(6, Math.min(40, +$('roTam').value || 11)), cor: $('roCor').value, halo: $('roHalo').checked, casas: Math.max(0, Math.min(6, +$('roCasas').value || 0)), sufixo: $('roSuf').value, pos: $('roPos').value, seguir: $('roSeg').checked };
    else delete L.rotulo;
    const nn = $('geNome').value.trim().toUpperCase(); if (nn && nn !== L.name) L.name = nn;
    EST.ver++; renderLayers(); S.dirty = true;
    if (fechar) closeModal();
    log(`Camada ${L.name}: ${L.estilo ? (L.estilo.tipo === 'grad' ? 'graduado' : 'categorizado') + ' por ' + estNomeCampo(L.estilo.campo) + ' (' + L.estilo.classes.length + ' classes)' : 'símbolo único'}${L.rotulo ? ' · rótulo ' + estNomeCampo(L.rotulo.campo) : ''}.`, 'g');
  }
  $('estApl').onclick = () => aplicar(false);
  $('estOk').onclick = () => aplicar(true);
  $('estCan').onclick = closeModal; $('estX').onclick = closeModal;
  atualizaCampos();
}

/* ---------------- rótulos no desenho ---------------- */
function _estTexto(e, r) {
  let v = estValor(e, r.campo); if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : (/^\$/.test(r.campo) ? null : _estNum(v));
  if (typeof v === 'number' || (n != null && /^-?[\d.,\s]+$/.test(String(v)))) v = (+n).toFixed(r.casas).replace('.', ',');
  return String(v) + (r.sufixo ? ' ' + r.sufixo : '');
}
function _estPontoAo(P, d) {   // ponto e direção a uma distância d ao longo da linha
  for (let i = 1; i < P.length; i++) { const sx = P[i][0] - P[i - 1][0], sy = P[i][1] - P[i - 1][1], l = Math.hypot(sx, sy); if (d <= l || i === P.length - 1) { const t = l ? Math.min(1, d / l) : 0; return { x: P[i - 1][0] + sx * t, y: P[i - 1][1] + sy * t, a: Math.atan2(sy, sx) }; } d -= l; }
  return { x: P[0][0], y: P[0][1], a: 0 };
}
function estDesenhaRotulos() {
  const lista = layers.filter(L => L.on && L.rotulo && L.rotulo.campo); if (!lista.length) return;
  const m = 20 / S.scale, vx0 = s2wx(0) - m, vx1 = s2wx(W) + m, vy0 = s2wy(H) - m, vy1 = s2wy(0) + m;
  const ocup = new Map(), CEL = 24;
  const livre = (x0, y0, x1, y1) => { for (let i = Math.floor(x0 / CEL); i <= Math.floor(x1 / CEL); i++) for (let j = Math.floor(y0 / CEL); j <= Math.floor(y1 / CEL); j++) { const a = ocup.get(i * 100003 + j); if (a) for (const b of a) if (!(x1 < b[0] || x0 > b[2] || y1 < b[1] || y0 > b[3])) return false; } return true; };
  const marca = (x0, y0, x1, y1) => { const bx = [x0, y0, x1, y1]; for (let i = Math.floor(x0 / CEL); i <= Math.floor(x1 / CEL); i++) for (let j = Math.floor(y0 / CEL); j <= Math.floor(y1 / CEL); j++) { const k = i * 100003 + j; let a = ocup.get(k); if (!a) { a = []; ocup.set(k, a); } a.push(bx); } };
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  let total = 0;
  for (const L of lista) {
    const r = L.rotulo; ctx.font = `600 ${r.tam}px "Segoe UI",sans-serif`; ctx.globalAlpha = L.opacity != null ? Math.max(.35, L.opacity) : 1;
    for (const e of ents) {
      if (e.layer !== L.id || e.hidden || !e.pts || !e.pts.length) continue;
      if (total > 4000) break;
      const bb = typeof entBB === 'function' ? entBB(e) : null;
      if (bb && (bb[2] < vx0 || bb[0] > vx1 || bb[3] < vy0 || bb[1] > vy1)) continue;
      if (L.estilo && estCor(e, L) === null) continue;
      const txt = _estTexto(e, r); if (txt == null) continue;
      const tw = ctx.measureText(txt).width, th = r.tam;
      const P = e.type === 'spline' && typeof smoothCatmull === 'function' ? smoothCatmull(e.pts) : e.pts;
      const locais = [];
      const area = e.type !== 'point' && P.length > 2 && _estArea(e) != null;
      if (e.type === 'point' || P.length === 1) { if (L.labelField) continue; locais.push({ x: P[0][0], y: P[0][1], a: 0, dx: tw / 2 + 8 }); }
      else if (area) { let cx = 0, cy = 0; for (const p of P) { cx += p[0]; cy += p[1]; } locais.push({ x: cx / P.length, y: cy / P.length, a: 0 }); }
      else {
        const comp = _estComp(e); if (comp * S.scale < tw * 0.8) continue;   // linha curta demais na tela
        const pos = r.pos || 'meio', mg = (tw / 2 + 6) / S.scale;
        if (pos === 'meio') locais.push(_estPontoAo(P, comp / 2));
        if (pos === 'inicio' || pos === 'pontas') locais.push(_estPontoAo(P, Math.min(comp / 2, mg)));
        if (pos === 'fim' || pos === 'pontas') locais.push(_estPontoAo(P, Math.max(comp / 2, comp - mg)));
      }
      for (const q of locais) {
        const sx = w2sx(q.x) + (q.dx || 0), sy = w2sy(q.y); if (sx < -50 || sy < -50 || sx > W + 50 || sy > H + 50) continue;
        let ang = r.seguir === false ? 0 : -q.a; if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
        const c = Math.abs(Math.cos(ang)), s = Math.abs(Math.sin(ang)), hw = (tw * c + th * s) / 2 + 2, hh = (tw * s + th * c) / 2 + 1;
        if (!livre(sx - hw, sy - hh, sx + hw, sy + hh)) continue;
        marca(sx - hw, sy - hh, sx + hw, sy + hh); total++;
        ctx.save(); ctx.translate(sx, sy); if (ang) ctx.rotate(ang);
        const oy = (e.type === 'point' || area || !r.seguir) ? 0 : -(th / 2 + 2);
        if (r.halo) { ctx.lineWidth = Math.max(2.5, r.tam / 4); ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(txt, 0, oy); }
        ctx.fillStyle = r.cor || '#fff'; ctx.fillText(txt, 0, oy); ctx.restore();
      }
    }
  }
  ctx.restore();
}
{ const _def = drawEntsFast; drawEntsFast = function () { const r = _def.apply(this, arguments); try { estDesenhaRotulos(); } catch (err) { console.error(err); } return r; }; }

/* ---------------- estilos ---------------- */
(function () {
  const st = document.createElement('style');
  st.textContent = `
  .est-dlg{max-height:86vh;overflow:auto;font-size:12.5px}
  #modal .est-dlg label{display:inline-flex;align-items:center;gap:4px;margin:0;font-size:12px;color:inherit}
  #modal .est-dlg input,#modal .est-dlg select{width:auto;padding:3px 5px;font-size:12px}
  #modal .est-dlg select{flex:1;min-width:0}
  #modal .est-dlg input[type=checkbox]{width:auto;margin:0}
  #modal .est-dlg input[type=color]{width:36px;height:22px;padding:0;border:1px solid #3a3f47;background:none;flex:none}
  #modal .est-dlg button{flex:none;width:auto}
  #modal .est-dlg h3{font-size:14px}
  .est-x{float:right;cursor:pointer;opacity:.7} .est-x:hover{opacity:1}
  .est-tabs{display:flex;gap:4px;border-bottom:1px solid #3a3f47;margin-bottom:8px}
  .est-tabs button{background:none;border:0;border-bottom:2px solid transparent;color:#cfd6de;padding:6px 10px;cursor:pointer;font-size:12.5px}
  .est-tabs button.on{border-bottom-color:#00a8ff;color:#fff}
  .est-row{display:flex;align-items:center;gap:4px;margin:5px 0}
  .est-row>label:first-child{width:78px;opacity:.85}
  .est-row select,.est-row input:not([type=checkbox]):not([type=color]){background:#1e2227;color:#e8edf2;border:1px solid #3a3f47;border-radius:4px;padding:3px 5px}
  .est-b{background:#2b3037;color:#e8edf2;border:1px solid #4a525c;border-radius:4px;padding:4px 10px;cursor:pointer;font-size:12px}
  .est-b:hover{background:#353b43} .est-ok{background:#007acc;border-color:#007acc}
  .est-lista{max-height:300px;overflow:auto;margin:6px 0;border:1px solid #2f343b;border-radius:4px}
  .est-lista table{width:100%;border-collapse:collapse} .est-lista th{font-weight:500;opacity:.7;text-align:left;padding:3px;font-size:11px;position:sticky;top:0;background:#23272d}
  .est-lista td{padding:2px 3px} .est-lista input:not([type=checkbox]):not([type=color]){width:100%;box-sizing:border-box;background:#1e2227;color:#e8edf2;border:1px solid #333a42;border-radius:3px;padding:2px 4px}
  .est-lista input[type=color]{width:34px;height:20px;border:0;padding:0;background:none}
  .est-leg{margin:4px 0 2px 22px;font-size:10px}
  .est-leg-t{opacity:.75;margin-bottom:2px} .est-leg-ed{cursor:pointer;margin-left:4px} .est-leg-ed:hover{color:#00e0ff}
  .est-leg-i{display:flex;align-items:center;gap:4px;padding:1px 0;cursor:pointer}
  .est-leg-i input{margin:0;width:11px;height:11px} .est-leg-i i{width:16px;height:4px;border-radius:1px;flex:none}
  .est-leg-i span{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .est-leg-i em{font-style:normal;opacity:.6;font-family:var(--mono,monospace);font-size:9.5px}`;
  document.head.appendChild(st);
})();

{ const _cm = closeModal; closeModal = function () { const bx = document.getElementById('modalbox'); if (bx && bx.dataset.est) { bx.style.width = ''; delete bx.dataset.est; } return _cm.apply(this, arguments); }; }
