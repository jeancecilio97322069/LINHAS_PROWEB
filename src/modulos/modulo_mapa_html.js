/* =====================================================================
   (1) SETAS DE ESCOAMENTO COMO POLÍGONO no Shapefile
   (2) EXPORTAR MAPA HTML (camadas escolhidas) — mesmo visualizador do
       script QGIS "Mapa de projeto (HTML)": painel de camadas, legenda por
       classe, editor de cores, tabelas, medições, GPS, impressão/PDF,
       exportar SHP/KML. Abre offline (Leaflet embutido).
   ===================================================================== */

/* ---------------------------------------------------------- geometria da seta (igual ao desenho na tela) */
function setaPoligono(e) {
  const s = (e.sz || 4.5) * ((e.lw || 1.5) / 1.5) * ((LB(e.layer) || {}).lw || 1), a = (e.ang || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), p = e.pts[0];
  const hw = s * 0.62, sw = s * 0.27, hb = s * 0.05;
  const shp = [[0, -s], [hw, hb], [sw, hb], [sw, s], [-sw, s], [-sw, hb], [-hw, hb], [0, -s]];
  return shp.map(([u, v]) => { const X = u * ca - v * sa, Y = u * sa + v * ca; return [p[0] + X, p[1] - Y]; });
}
function _mhArea(r) { let s = 0; for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return s / 2; }

/* ---------------------------------------------------------- SHP de polígonos das setas */
let SETAS_POLIGONO = true;
try { const v = localStorage.getItem('linhaspro_setas_pol'); if (v != null) SETAS_POLIGONO = v === '1'; } catch (_) {}
function _mhDbf(fields, rows) {
  const enc = new TextEncoder(), recSz = 1 + fields.reduce((s, f) => s + f.len, 0), hdr = 32 + fields.length * 32 + 1;
  const buf = new ArrayBuffer(hdr + rows.length * recSz + 1), dv = new DataView(buf), u8 = new Uint8Array(buf), d = new Date();
  dv.setUint8(0, 3); dv.setUint8(1, d.getFullYear() - 1900); dv.setUint8(2, d.getMonth() + 1); dv.setUint8(3, d.getDate());
  dv.setUint32(4, rows.length, true); dv.setUint16(8, hdr, true); dv.setUint16(10, recSz, true);
  fields.forEach((f, i) => { const o = 32 + i * 32; for (let j = 0; j < f.name.length; j++) u8[o + j] = f.name.charCodeAt(j); u8[o + 11] = f.type.charCodeAt(0); u8[o + 16] = f.len; u8[o + 17] = f.dec || 0; });
  u8[hdr - 1] = 0x0D; let o = hdr;
  rows.forEach(r => { u8[o++] = 0x20;
    fields.forEach((f, i) => { let v = r[i], b;
      if (f.type === 'N') { const s = (v == null || v === '' || isNaN(v)) ? '' : Number(v).toFixed(f.dec || 0); b = enc.encode(s.length > f.len ? s.slice(0, f.len) : s.padStart(f.len)); }
      else { b = enc.encode(String(v == null ? '' : v)).slice(0, f.len); }
      for (let j = 0; j < f.len; j++) u8[o + j] = j < b.length ? b[j] : 0x20; o += f.len; }); });
  u8[o] = 0x1A; return buf;
}
function setasPoligonoShp(layerEnts, crs) {
  const recs = layerEnts.map(e => { let r = setaPoligono(e).map(p => transformPtForExport(p, crs)); if (_mhArea(r) > 0) r = r.slice().reverse(); return r; });   // anel externo horário
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  recs.forEach(r => r.forEach(([x, y]) => { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }));
  const recLen = 44 + 4 + 8 * 16, shpLen = 100 + recs.length * (8 + recLen), shxLen = 100 + recs.length * 8;
  const shp = new ArrayBuffer(shpLen), sd = new DataView(shp), shx = new ArrayBuffer(shxLen), xd = new DataView(shx);
  [sd, xd].forEach(dv => { dv.setInt32(0, 9994, false); dv.setInt32(28, 1000, true); dv.setInt32(32, 5, true); dv.setFloat64(36, minX, true); dv.setFloat64(44, minY, true); dv.setFloat64(52, maxX, true); dv.setFloat64(60, maxY, true); });
  sd.setInt32(24, shpLen / 2, false); xd.setInt32(24, shxLen / 2, false);
  let o = 100;
  recs.forEach((r, i) => {
    xd.setInt32(100 + i * 8, o / 2, false); xd.setInt32(104 + i * 8, recLen / 2, false);
    sd.setInt32(o, i + 1, false); sd.setInt32(o + 4, recLen / 2, false); o += 8;
    let bx = Infinity, by = Infinity, bX = -Infinity, bY = -Infinity; r.forEach(([x, y]) => { bx = Math.min(bx, x); by = Math.min(by, y); bX = Math.max(bX, x); bY = Math.max(bY, y); });
    sd.setInt32(o, 5, true); sd.setFloat64(o + 4, bx, true); sd.setFloat64(o + 12, by, true); sd.setFloat64(o + 20, bX, true); sd.setFloat64(o + 28, bY, true);
    sd.setInt32(o + 36, 1, true); sd.setInt32(o + 40, 8, true); sd.setInt32(o + 44, 0, true);
    r.forEach(([x, y], k) => { sd.setFloat64(o + 48 + k * 16, x, true); sd.setFloat64(o + 56 + k * 16, y, true); });
    o += recLen;
  });
  const fields = [{ name: 'FLUXO', type: 'C', len: 10 }, { name: 'ANGULO', type: 'N', len: 10, dec: 2 }, { name: 'ALTITUDE', type: 'N', len: 10, dec: 2 },
    { name: 'DECL_PCT', type: 'N', len: 10, dec: 2 }, { name: 'CLASSE', type: 'C', len: 20 }, { name: 'COR', type: 'C', len: 9 }];
  const rows = layerEnts.map(e => { const m = e.meta || {}; return [m.fluxo || '', e.ang || 0, m.altitude, m.decl_pct, m.classe || m.fluxo || '', e.color || ''] });
  return { shpBuffer: shp, shxBuffer: shx, dbfBuffer: _mhDbf(fields, rows) };
}
{ const _bp = buildPointShapefileBuffers; buildPointShapefileBuffers = function (layerEnts, crs) {
    if (SETAS_POLIGONO && layerEnts.length && layerEnts.every(e => e.type === 'seta')) { log(`Setas exportadas como polígono (${layerEnts.length}).`, 'p'); return setasPoligonoShp(layerEnts, crs); }
    return _bp.apply(this, arguments); }; }
/* opção no diálogo do Shapefile */
{ const _ac = askExportCRS; askExportCRS = function (title, cb) {
    const r = _ac.apply(this, arguments);
    try { if (/shapefile/i.test(title) && ents.some(e => e.type === 'seta')) {
      const row = document.querySelector('#modalbox .row'), d = document.createElement('label');
      d.style.cssText = 'display:flex;gap:6px;align-items:center;margin-top:8px';
      d.innerHTML = `<input type="checkbox" id="mExpSetaPol" style="width:auto" ${SETAS_POLIGONO ? 'checked' : ''}> Setas de escoamento como polígono (desmarcado = ponto com ângulo)`;
      row.parentNode.insertBefore(d, row);
      d.querySelector('input').onchange = ev => { SETAS_POLIGONO = ev.target.checked; try { localStorage.setItem('linhaspro_setas_pol', SETAS_POLIGONO ? '1' : '0'); } catch (_) {} };
    } } catch (_) {}
    return r; }; }

/* =====================================================================
   EXPORTAR MAPA HTML
   ===================================================================== */
function _mhTexto(id) { const el = document.getElementById(id); if (!el) return ''; const b = atob(el.textContent.trim()), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new TextDecoder().decode(u); }
const _mhLL = p => { const q = toLatLon(p[0], p[1]); return [+q[1].toFixed(7), +q[0].toFixed(7)]; };
function _mhCor(c) { return c || '#00e5ff'; }
function _mhRotuloClasse(e, L) {
  const m = e.meta || {};
  if (e.type === 'seta' && m.fluxo) return m.fluxo === 'DIRETO' ? 'Direto' : m.fluxo === 'INVERSO' ? 'Inverso' : m.fluxo;
  if (m.classe != null && m.classe !== '') return String(m.classe);
  if (m.strahler != null) return 'Ordem ' + m.strahler;
  if (m.CLASSE != null) return String(m.CLASSE);
  if (e.pxe && e.pxe.c) return String(e.pxe.c);
  return null;
}
function _mhProps(e, tipo) {
  const p = {};
  const add = (k, v) => { if (v == null || v === '' || typeof v === 'object') return; p[k] = (typeof v === 'number') ? +v.toFixed(4) : String(v); };
  if (e.meta) for (const k in e.meta) add(k.toUpperCase(), e.meta[k]);
  if (e.cft) for (const k in e.cft) add(k.toUpperCase(), e.cft[k]);
  if (e.type === 'seta') add('ANGULO', +(e.ang || 0).toFixed(1));
  const P = e.type === 'spline' ? smoothCatmull(e.pts) : e.pts;
  if (tipo === 'linha') { let s = 0; for (let i = 1; i < P.length; i++) s += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); add('COMPR_M', +s.toFixed(1)); }
  if (tipo === 'poligono' && e.type !== 'seta') { add('AREA_HA', +(Math.abs(_mhArea(P.concat([P[0]]))) / 10000).toFixed(4)); }
  return p;
}
/* camadas do desenho -> estrutura D.camadas do visualizador */
function _mhCamadas(layIds, opts) {
  const out = [];
  for (const L of layers.filter(l => layIds.has(l.id))) {
    const es = ents.filter(e => e.layer === L.id && e.pts && e.pts.length && !e.hidden && e.type !== 'dim');
    const grupos = { ponto: [], linha: [], poligono: [] };
    es.forEach(e => {
      if (e.type === 'seta') grupos.poligono.push(e);
      else if (e.type === 'point' || e.pts.length === 1) grupos.ponto.push(e);
      else if (e.closed && e.pts.length >= 3) grupos.poligono.push(e);
      else if (e.pts.length >= 2) grupos.linha.push(e);
    });
    const kinds = Object.keys(grupos).filter(k => grupos[k].length);
    const w = Math.max(1, +(((L.lw || 1) * 1.5) * 1.2).toFixed(1));
    for (const tipo of kinds) {
      const lista = grupos[tipo], setas = lista.every(e => e.type === 'seta');
      const base = c => tipo === 'ponto' ? { color: '#ffffff', weight: 1, fill: true, fillColor: c, fillOpacity: 0.95, radius: 4, marcador: 'circulo', dashArray: '' }
        : tipo === 'poligono' ? (setas ? { color: c, weight: 0.5, fill: true, fillColor: c, fillOpacity: 1, dashArray: '' } : { color: c, weight: w, fill: false, fillColor: c, fillOpacity: 0.15, dashArray: '' })
        : { color: c, weight: w, dashArray: '', fill: false, fillColor: c, fillOpacity: 0.3 };
      // classes por cor (declividade, setas, Strahler, PXE, CFT...)
      const corDe = e => _mhCor((S.cftView && typeof cftEntColor === 'function' && e.cft) ? cftEntColor(e) : (e.color || L.color));
      const classes = new Map();
      lista.forEach(e => { const c = corDe(e); let k = classes.get(c); if (!k) classes.set(c, k = { n: 0, rot: {} }); k.n++; const r = _mhRotuloClasse(e, L); if (r) k.rot[r] = (k.rot[r] || 0) + 1; });
      const legenda = [], idxCor = new Map();
      if (classes.size > 1 && classes.size <= 40) {
        [...classes.entries()].forEach(([c, k]) => { const rots = Object.entries(k.rot).sort((a, b) => b[1] - a[1]); idxCor.set(c, legenda.length); legenda.push({ label: rots.length ? rots[0][0] : c, estilo: base(c) }); });
        // ordena a legenda pelo rótulo (numérico quando dá)
        const ord = legenda.map((x, i) => i).sort((a, b) => { const A = legenda[a].label, B = legenda[b].label, na = parseFloat(String(A).replace(/[^\d.,-]/g, '').replace(',', '.')), nb = parseFloat(String(B).replace(/[^\d.,-]/g, '').replace(',', '.'));
          return (!isNaN(na) && !isNaN(nb) && na !== nb) ? na - nb : String(A).localeCompare(String(B), 'pt-BR'); });
        const novo = ord.map(i => legenda[i]), mapa = new Map(); ord.forEach((i, j) => mapa.set(i, j));
        legenda.length = 0; novo.forEach(x => legenda.push(x)); idxCor.forEach((v, k) => idxCor.set(k, mapa.get(v)));
      }
      const corPadrao = classes.size ? [...classes.entries()].sort((a, b) => b[1].n - a[1].n)[0][0] : _mhCor(L.color);
      const estilo = base(legenda.length ? corPadrao : corPadrao);
      const feats = []; let fid = 0;
      for (const e of lista) {
        let geom;
        if (e.type === 'seta') geom = { type: 'Polygon', coordinates: [setaPoligono(e).map(_mhLL)] };
        else if (tipo === 'ponto') geom = { type: 'Point', coordinates: _mhLL(e.pts[0]) };
        else { const P = (e.type === 'spline' ? smoothCatmull(e.pts) : e.pts).map(_mhLL);
          geom = tipo === 'poligono' ? { type: 'Polygon', coordinates: [P.concat([P[0]])] } : { type: 'LineString', coordinates: P }; }
        const props = _mhProps(e, tipo);
        if (legenda.length) props.__cls = idxCor.get(corDe(e));
        else if (corDe(e) !== corPadrao) props.__est = base(corDe(e));
        if (opts.rotulo && opts.rotulo[L.id]) { const v = props[opts.rotulo[L.id]]; if (v != null && v !== '') props.__lbl = String(v); }
        props.__fid = fid++;
        feats.push({ type: 'Feature', geometry: geom, properties: props });
      }
      const campos = []; feats.forEach(f => { for (const k in f.properties) if (k[0] !== '_' && !campos.includes(k)) campos.push(k); });
      const nome = kinds.length > 1 ? `${L.name} (${tipo})` : L.name;
      if (opts.rotulo && opts.rotulo[L.id]) { estilo.rot_pos = tipo === 'linha' ? 'acima' : 'sobre'; estilo.rot_dist = 4; }
      out.push({ nome, tipo, estilo, rotulo: (opts.rotulo && opts.rotulo[L.id]) ? '__lbl' : '', ver: L.on !== false, legenda, campos,
        tabela: !!(opts.tabela && opts.tabela.has(L.id)), grupo: '', dados: { type: 'FeatureCollection', features: feats } });
    }
  }
  return out;
}
/* raster -> imagem em lat/lon (reamostra pelos cantos, como o desenho faz) */
function _mhRaster(r, maxPx) {
  if (!r.bmp || !r.cantos) return null;
  const C = r.cantos, LLs = ['nw', 'ne', 'se', 'sw'].map(k => toLatLon(C[k][0], C[k][1]));
  const s = Math.min(...LLs.map(q => q[0])), n = Math.max(...LLs.map(q => q[0])), w = Math.min(...LLs.map(q => q[1])), e = Math.max(...LLs.map(q => q[1]));
  const iw = r.bmp.width, ih = r.bmp.height, sc = Math.min(1, maxPx / Math.max(iw, ih));
  const W = Math.max(8, Math.round(iw * sc)), H = Math.max(8, Math.round(W * (n - s) / ((e - w) * Math.cos((s + n) / 2 * Math.PI / 180)) ));
  const src = document.createElement('canvas'); src.width = iw; src.height = ih; const sctx = src.getContext('2d'); sctx.drawImage(r.bmp, 0, 0);
  const sd = sctx.getImageData(0, 0, iw, ih).data;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), id = c.createImageData(W, H), D = id.data;
  const ux = [C.ne[0] - C.nw[0], C.ne[1] - C.nw[1]], vy = [C.sw[0] - C.nw[0], C.sw[1] - C.nw[1]], det = ux[0] * vy[1] - ux[1] * vy[0];
  let transp = false;
  for (let j = 0; j < H; j++) { const lat = n - (j + .5) / H * (n - s);
    for (let i = 0; i < W; i++) { const lon = w + (i + .5) / W * (e - w), q = fromLatLon(lat, lon), dx = q[0] - C.nw[0], dy = q[1] - C.nw[1];
      const u = (dx * vy[1] - dy * vy[0]) / det, v = (ux[0] * dy - ux[1] * dx) / det, o = (j * W + i) * 4;
      if (u < 0 || u >= 1 || v < 0 || v >= 1) { transp = true; continue; }
      const k = (Math.floor(v * ih) * iw + Math.floor(u * iw)) * 4; D[o] = sd[k]; D[o + 1] = sd[k + 1]; D[o + 2] = sd[k + 2]; D[o + 3] = sd[k + 3]; if (sd[k + 3] < 250) transp = true; } }
  c.putImageData(id, 0, 0);
  let url = transp ? cv.toDataURL('image/webp', 0.85) : cv.toDataURL('image/jpeg', 0.85);
  if (transp && !/^data:image\/webp/.test(url)) url = cv.toDataURL('image/png');   // Safari antigo sem WebP
  return { nome: r.nome, ver: r.on !== false, url, limites: [[s, w], [n, e]], grupo: '' };
}
function mapaHtmlGerar(cfg) {
  const tpl = _mhTexto('lpMapaTpl'), css = _mhTexto('lpLeafletCss').replace(/url\((?!data:)[^)]*\)/g, 'none'), js = _mhTexto('lpLeafletJs');
  if (!tpl || !js) throw new Error('modelo do mapa não encontrado nesta versão');
  const dados = { titulo: cfg.titulo || 'Mapa de projeto', logo: cfg.logo || '', satelite: !!cfg.satelite, rotulos: !!cfg.rotulos, escala: !!cfg.escala,
    camadas: _mhCamadas(cfg.layIds, cfg), rasters: cfg.rasters.map(r => _mhRaster(r, cfg.rasterPx || 3000)).filter(Boolean) };
  if (!dados.camadas.length && !dados.rasters.length) throw new Error('nada para exportar nas camadas escolhidas');
  const json = JSON.stringify(dados).replace(/<\//g, '<\\/').split(String.fromCharCode(0x2028)).join('\\u2028').split(String.fromCharCode(0x2029)).join('\\u2029');
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const html = tpl.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js.replace(/<\/script/gi, '<\\/script'))
    .replace('__DADOS__', () => json).replace('__TITULO__', () => esc(dados.titulo));
  const nf = dados.camadas.reduce((s, c) => s + c.dados.features.length, 0);
  return { html, nCam: dados.camadas.length, nRas: dados.rasters.length, nf };
}

/* ---------------------------------------------------------- diálogo */
const MH = { p: { satelite: true, escala: true, rotulos: false, rasterPx: 3000 } };
try { Object.assign(MH.p, JSON.parse(localStorage.getItem('linhaspro_mapahtml') || '{}')); } catch (_) {}
function mapaHtmlDialogo() {
  const comEnts = layers.filter(L => ents.some(e => e.layer === L.id && e.pts && e.pts.length && e.type !== 'dim'));
  const ras = rasters.filter(r => r.bmp);
  if (!comEnts.length && !ras.length) { log('Mapa HTML: o desenho está vazio.', 'e'); return; }
  const doc = (typeof docActive === 'function' && docActive()) ? docActive().name : '';
  const box = document.getElementById('modalbox'); box.style.width = '560px';
  const camposDe = L => { const s = new Set(); ents.forEach(e => { if (e.layer !== L.id) return; if (e.meta) Object.keys(e.meta).forEach(k => { if (typeof e.meta[k] !== 'object') s.add(k.toUpperCase()); }); if (e.cft) Object.keys(e.cft).forEach(k => s.add(k.toUpperCase())); }); return [...s].slice(0, 30); };
  modalHTML(`<h3>Exportar mapa HTML</h3>
    <div style="font-size:11px;color:var(--ink-dim);line-height:1.5">Gera um <b>.html único</b> com as camadas escolhidas — o mesmo visualizador do script do QGIS: camadas com legenda por classe, editor de cores, tabelas, medir, GPS, imprimir/PDF e exportar SHP/KML. Abre no PC e no celular, inclusive sem internet (o fundo de satélite precisa de internet).</div>
    <label>Título<input id="mh_tit" value="${_dclEsc(MH.p.titulo || doc || 'Mapa de projeto')}"></label>
    <div style="font-size:11px;font-weight:700;color:var(--ink-dim);margin:8px 0 3px">Camadas <span style="font-weight:400">(marque as que vão no mapa · Tabela = janela de atributos · Rótulo = campo exibido)</span></div>
    <div style="max-height:250px;overflow:auto;border:1px solid var(--line,#394048);border-radius:6px;padding:4px 6px">
      <div style="display:grid;grid-template-columns:1fr 50px 120px;gap:4px 8px;align-items:center;font-size:11.5px">
        <span class="dim" style="font-size:10px;color:var(--ink-dim)"><a href="#" id="mh_all">todas</a> · <a href="#" id="mh_none">nenhuma</a></span><span style="font-size:10px;color:var(--ink-dim)">Tabela</span><span style="font-size:10px;color:var(--ink-dim)">Rótulo</span>
        ${comEnts.map(L => { const n = ents.filter(e => e.layer === L.id && e.pts && e.pts.length).length, cs = camposDe(L);
          return `<label style="display:flex;gap:6px;align-items:center;margin:0"><input type="checkbox" class="mh_l" value="${L.id}" style="width:auto" ${L.on !== false ? 'checked' : ''}><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${L.color}"></span>${_dclEsc(L.name)} <span style="color:var(--ink-dim)">(${n})</span></label>
            <input type="checkbox" class="mh_t" value="${L.id}" style="width:auto;justify-self:center">
            <select class="mh_r" data-l="${L.id}" style="font-size:11px;padding:2px"><option value="">—</option>${cs.map(c => `<option>${_dclEsc(c)}</option>`).join('')}</select>`; }).join('')}
        ${ras.map((r, i) => `<label style="display:flex;gap:6px;align-items:center;margin:0;grid-column:1/-1"><input type="checkbox" class="mh_ras" value="${i}" style="width:auto" ${r.on !== false ? 'checked' : ''}>🖼 ${_dclEsc(r.nome)} <span style="color:var(--ink-dim)">(raster)</span></label>`).join('')}
      </div></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;margin-top:8px">
      <label style="display:flex;gap:6px;align-items:center;margin:0"><input type="checkbox" id="mh_sat" style="width:auto" ${MH.p.satelite ? 'checked' : ''}> Permitir fundo de satélite</label>
      <label style="display:flex;gap:6px;align-items:center;margin:0"><input type="checkbox" id="mh_esc" style="width:auto" ${MH.p.escala ? 'checked' : ''}> Escala e seta norte</label>
      <label style="display:flex;gap:6px;align-items:center;margin:0"><input type="checkbox" id="mh_rot" style="width:auto" ${MH.p.rotulos ? 'checked' : ''}> Rótulos já ligados ao abrir</label>
      <label style="margin:0">Resolução dos rasters (px)<input type="number" id="mh_px" min="256" max="8000" step="256" value="${MH.p.rasterPx}"></label>
    </div>
    <label>Logo (png/jpg, opcional)<input type="file" id="mh_logo" accept="image/png,image/jpeg"></label>
    <div id="mh_msg" style="font-size:11px;margin-top:4px"></div>
    <div class="row"><button class="cancel" id="mh_x">Fechar</button><button class="ok" id="mh_ok">Gerar HTML</button></div>`);
  const $ = id => document.getElementById(id);
  $('mh_x').onclick = () => { box.style.width = ''; closeModal(); };
  $('mh_all').onclick = ev => { ev.preventDefault(); document.querySelectorAll('.mh_l,.mh_ras').forEach(c => c.checked = true); };
  $('mh_none').onclick = ev => { ev.preventDefault(); document.querySelectorAll('.mh_l,.mh_ras').forEach(c => c.checked = false); };
  $('mh_ok').onclick = async () => {
    const layIds = new Set([...document.querySelectorAll('.mh_l:checked')].map(c => +c.value));
    const tabela = new Set([...document.querySelectorAll('.mh_t:checked')].map(c => +c.value));
    const rotulo = {}; document.querySelectorAll('.mh_r').forEach(s => { if (s.value && layIds.has(+s.dataset.l)) rotulo[+s.dataset.l] = s.value; });
    const rs = [...document.querySelectorAll('.mh_ras:checked')].map(c => ras[+c.value]);
    if (!layIds.size && !rs.length) { $('mh_msg').innerHTML = '<span style="color:#f66">Marque pelo menos uma camada.</span>'; return; }
    let logo = ''; const f = $('mh_logo').files[0];
    if (f) logo = await new Promise(res => { const rd = new FileReader(); rd.onload = () => res(rd.result); rd.onerror = () => res(''); rd.readAsDataURL(f); });
    const cfg = { titulo: $('mh_tit').value.trim(), logo, satelite: $('mh_sat').checked, escala: $('mh_esc').checked, rotulos: $('mh_rot').checked,
      rasterPx: Math.max(256, Math.min(8000, +$('mh_px').value || 3000)), layIds, tabela, rotulo, rasters: rs };
    MH.p = { titulo: cfg.titulo, satelite: cfg.satelite, escala: cfg.escala, rotulos: cfg.rotulos, rasterPx: cfg.rasterPx };
    try { localStorage.setItem('linhaspro_mapahtml', JSON.stringify(MH.p)); } catch (_) {}
    $('mh_msg').textContent = 'Gerando…';
    setTimeout(() => { try {
      const r = mapaHtmlGerar(cfg), nome = (cfg.titulo || 'mapa').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_') + '.html';
      const blob = new Blob([r.html], { type: 'text/html' }), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      const mb = (blob.size / 1048576).toFixed(1);
      $('mh_msg').innerHTML = `<span style="color:var(--green)">✔ ${nome} — ${r.nCam} camada(s) vetor, ${r.nRas} raster, ${r.nf} feições, ${mb} MB</span>`;
      log(`Mapa HTML: ${nome} (${r.nCam} camadas, ${r.nRas} raster, ${r.nf} feições, ${mb} MB).`, 'g');
    } catch (err) { console.error(err); $('mh_msg').innerHTML = '<span style="color:#f66">Erro: ' + _dclEsc(err.message || err) + '</span>'; } }, 20);
  };
}

/* ---------------------------------------------------------- comando + menu Exportar */
Object.assign(ALIASES, { 'MAPAHTML': 'MAPAHTML', 'EXPHTML': 'MAPAHTML', 'HTMLMAPA': 'MAPAHTML', 'HTML': 'MAPAHTML' });
if (typeof CMD_DESC !== 'undefined') CMD_DESC.MAPAHTML = 'Exportar mapa HTML (visualizador com camadas, legenda, tabelas, medir, PDF)';
{ const _stM = startTool; startTool = function (c) { if (c === 'MAPAHTML') { try { LAST_CMD = c; } catch (_) {} tool.reset(); mapaHtmlDialogo(); return; } return _stM.apply(this, arguments); }; }
(function () { function add() { try {
  document.querySelectorAll('.rb-menu .rm-it[data-cmd="EXPORTSHP"]').forEach(ref => {
    if (ref.parentNode.querySelector('[data-cmd="MAPAHTML"]')) return;
    ref.insertAdjacentHTML('afterend', `<div class="rm-it" data-cmd="MAPAHTML"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M6 2h9l5 5v15H6z"/><text x="13" y="17.5" class="tx2">HTML</text></svg><div><b>Mapa HTML</b><small>Camadas escolhidas, igual ao do QGIS</small></div></div>`);
  }); } catch (_) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else setTimeout(add, 0); })();
