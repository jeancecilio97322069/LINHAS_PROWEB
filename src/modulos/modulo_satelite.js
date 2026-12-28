/* =====================================================================
   IMAGENS DE SATÉLITE (SAT) — Sentinel-2 L2A grátis (Copernicus / AWS Open Data)
   Perímetro = polígonos selecionados no desenho (ou área visível na tela).
   Busca por período, nuvem DENTRO do perímetro (máscara SCL da ESA), carrega
   cor real / NDVI como camada raster do desenho e baixa GeoTIFF / KMZ / PNG.
   ===================================================================== */
const SAT = {
  ES: 'https://earth-search.aws.element84.com/v1',
  COLS: ['sentinel-2-c1-l2a', 'sentinel-2-l2a'],
  items: [], aoi: null, tiff: new Map(), busy: false,
  p: { dias: 90, nuvem: 100, recorte: true, ordem: 'date', soLimpas: false }
};
try { Object.assign(SAT.p, JSON.parse(localStorage.getItem('linhaspro_sat') || '{}')); } catch (_) {}
function _satSalvaP() { try { localStorage.setItem('linhaspro_sat', JSON.stringify(SAT.p)); } catch (_) {} }
const _satEsc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const _satFmt = (v, d = 1) => (v == null || !isFinite(v)) ? '–' : v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const _satISO = d => d.toISOString().slice(0, 10);
const _satData = s => new Date(s).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

/* ---------------------------------------------------------- perímetro (lon,lat) */
function _satPerimetro(modo) {
  const polys = [];
  if (modo === 'tela') {
    const c = [[0, 0], [W, 0], [W, H], [0, H]].map(([sx, sy]) => { const ll = toLatLon(s2wx(sx), s2wy(sy)); return [ll[1], ll[0]]; });
    c.push(c[0]); polys.push([c]);
    return { geom: { type: 'MultiPolygon', coordinates: polys }, src: 'área visível na tela' };
  }
  const sel = ents.filter(e => selection.has(e.id) && e.pts && e.pts.length >= 3 && (e.closed || (e.type === 'pline' && Math.hypot(e.pts[0][0] - e.pts[e.pts.length - 1][0], e.pts[0][1] - e.pts[e.pts.length - 1][1]) < 0.5)));
  sel.forEach(e => { const r = _satAnel(e.pts.map(p => { const ll = toLatLon(p[0], p[1]); return [ll[1], ll[0]]; })); if (r) polys.push([r]); });
  if (!polys.length) return null;
  return { geom: { type: 'MultiPolygon', coordinates: polys }, src: sel.length + ' polígono(s) selecionado(s)' };
}
/* anel limpo p/ o catálogo: sem vértices repetidos em sequência (inclusive o fechamento duplicado) e fechado uma vez só */
function _satAnel(pts) {
  const r = [];
  for (const q of pts) { const u = r[r.length - 1]; if (!u || Math.abs(u[0] - q[0]) > 1e-8 || Math.abs(u[1] - q[1]) > 1e-8) r.push([+q[0].toFixed(8), +q[1].toFixed(8)]); }
  while (r.length > 1 && Math.abs(r[0][0] - r[r.length - 1][0]) <= 1e-8 && Math.abs(r[0][1] - r[r.length - 1][1]) <= 1e-8) r.pop();
  if (r.length < 3) return null;
  r.push(r[0].slice()); return r;
}
function _satBBoxLL(g) { let w = 180, s = 90, e = -180, n = -90; g.coordinates.forEach(p => p.forEach(r => r.forEach(([x, y]) => { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; }))); return [w, s, e, n]; }
function _satUtmDe(epsg) { return epsg >= 32700 ? { zone: epsg - 32700, south: true } : { zone: epsg - 32600, south: false }; }
function _satAneisUTM(g, epsg) { const u = _satUtmDe(epsg), out = []; g.coordinates.forEach(p => p.forEach(r => out.push(r.map(([lo, la]) => latLonToUtm(la, lo, u.zone, u.south))))); return out; }
function _satPip(x, y, rings) { let ins = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1]; if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) ins = !ins; } return ins; }
function _satBB(rings) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; rings.forEach(r => r.forEach(([x, y]) => { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; })); return [a, b, c, d]; }
function _satAreaHa(g) { const [w, s, e, n] = _satBBoxLL(g), z = getDefaultUTMZone((w + e) / 2), ep = (s + n) / 2 < 0 ? 32700 + z : 32600 + z; let a = 0;
  _satAneisUTM(g, ep).forEach(r => { let q = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) q += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); a += Math.abs(q / 2); }); return a / 10000; }

/* ---------------------------------------------------------- catálogo STAC */
function _satTile(f) { const p = f.properties; if (p['s2:mgrs_tile']) return p['s2:mgrs_tile']; if (p['grid:code']) return p['grid:code'].replace('MGRS-', '');
  if (p['mgrs:utm_zone']) return `${p['mgrs:utm_zone']}${p['mgrs:latitude_band']}${p['mgrs:grid_square']}`; return f.id.split('_')[1] || ''; }
function _satEpsg(f, a) { const p = f.properties, c = (a && (a['proj:epsg'] || a['proj:code'])) || p['proj:epsg'] || p['proj:code'];
  if (typeof c === 'number') return c; if (typeof c === 'string') return +c.replace(/\D/g, '');
  const t = _satTile(f), z = parseInt(t, 10), b = t.replace(/^\d+/, '')[0]; return (b && b < 'N' ? 32700 : 32600) + z; }
function _satAsset(f, ns) { for (const n of ns) if (f.assets[n]) return f.assets[n]; return null; }
function _satHref(a) { let h = a.href; if (h.startsWith('s3://')) { const [b, ...k] = h.slice(5).split('/'); h = `https://${b}.s3.us-west-2.amazonaws.com/${k.join('/')}`; } return h; }
function _satEscala(it, a) { const rb = a['raster:bands'] && a['raster:bands'][0];
  if (rb && (rb.scale != null || rb.offset != null)) return [rb.scale ?? 1, rb.offset ?? 0];
  const pb = parseFloat(it.f.properties['s2:processing_baseline'] || '0'); return [0.0001, (it.col === 'sentinel-2-l2a' && pb >= 4) ? -0.1 : 0]; }
async function _satStac(url, body) {
  let out = [], pg = 0, req = { url, body };
  while (req && pg < 8) {
    const r = await fetch(req.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req.body) });
    if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + (await r.text()).slice(0, 160));
    const j = await r.json(); out = out.concat(j.features || []); pg++;
    const nx = (j.links || []).find(l => l.rel === 'next');
    req = nx && nx.body ? { url: nx.href, body: nx.merge ? { ...req.body, ...nx.body } : nx.body } : null;
  }
  return out;
}

/* ---------------------------------------------------------- leitura COG (só a janela do talhão) */
function _satTiff(url) { if (!SAT.tiff.has(url)) SAT.tiff.set(url, GeoTIFF.fromUrl(url, { allowFullFile: false })); return SAT.tiff.get(url); }
async function _satJanela(url, bb, maxPix = 6e6) {
  const tiff = await _satTiff(url), im0 = await tiff.getImage(0), [ox, oy] = im0.getOrigin(), [rx0, ry0] = im0.getResolution(), W0 = im0.getWidth(), n = await tiff.getImageCount();
  let img = im0, rx = rx0, ry = ry0;
  for (let i = 0; i < n; i++) { const im = i ? await tiff.getImage(i) : im0, f = W0 / im.getWidth(), w = (bb[2] - bb[0]) / (rx0 * f), h = (bb[3] - bb[1]) / (Math.abs(ry0) * f);
    img = im; rx = rx0 * f; ry = ry0 * f; if (w * h <= maxPix) break; }
  const Wd = img.getWidth(), Hd = img.getHeight();
  let x0 = Math.max(0, Math.floor((bb[0] - ox) / rx)), x1 = Math.min(Wd, Math.ceil((bb[2] - ox) / rx)), y0 = Math.max(0, Math.floor((bb[3] - oy) / ry)), y1 = Math.min(Hd, Math.ceil((bb[1] - oy) / ry));
  if (x1 <= x0 || y1 <= y0) return null;
  const data = await img.readRasters({ window: [x0, y0, x1, y1] });
  return { data, w: x1 - x0, h: y1 - y0, gx: ox + x0 * rx, gy: oy + y0 * ry, rx, ry };
}
function _satMascara(r, rings) { const m = new Uint8Array(r.w * r.h);
  for (let j = 0; j < r.h; j++) { const y = r.gy + (j + .5) * r.ry; for (let i = 0; i < r.w; i++) if (_satPip(r.gx + (i + .5) * r.rx, y, rings)) m[j * r.w + i] = 1; } return m; }

/* ---------------------------------------------------------- nuvem no perímetro (SCL) */
async function _satAnalisa(it) {
  const a = _satAsset(it.f, ['scl', 'SCL']); if (!a) { it.st = 'err'; it.err = 'sem SCL'; return; }
  try {
    const ep = _satEpsg(it.f, a), rings = _satAneisUTM(SAT.aoi.geom, ep), r = await _satJanela(_satHref(a), _satBB(rings), 2e6);
    if (!r) { it.st = 'done'; it.cover = 0; it.cloud = null; it.cls = 'na'; return; }
    const m = _satMascara(r, rings), s = r.data[0]; let tot = 0, nod = 0, cl = 0, sh = 0, ci = 0;
    for (let k = 0; k < m.length; k++) { if (!m[k]) continue; tot++; const v = s[k];
      if (v === 0 || v === 1) nod++; else if (v === 8 || v === 9) cl++; else if (v === 10) ci++; else if (v === 3) sh++; }
    if (!tot) { tot = 1; const v = s[s.length >> 1]; if (v === 0) nod = 1; else if ((v >= 8 && v <= 10) || v === 3) cl = 1; }
    const val = tot - nod; it.cover = 100 * val / tot; it.cloud = val ? 100 * (cl + ci + sh) / val : null;
    it.detail = val ? { nuvem: 100 * cl / val, cirrus: 100 * ci / val, sombra: 100 * sh / val } : null;
    it.cls = it.cover < 50 || it.cloud == null ? 'na' : it.cloud <= 5 ? 'ok' : it.cloud <= 25 ? 'md' : 'bad'; it.st = 'done';
  } catch (err) { console.warn(err); it.st = 'err'; it.err = err.message; }
}

/* ---------------------------------------------------------- RGB / NDVI */
async function _satRGB(it, bb) { const a = _satAsset(it.f, ['visual', 'TCI']); if (!a) throw new Error('Cena sem imagem cor real.'); const r = await _satJanela(_satHref(a), bb); if (!r) throw new Error('Perímetro fora da cena.'); return r; }
async function _satBandas(it, bb, keys) { const out = []; let ref = null;
  for (const k of keys) { const a = _satAsset(it.f, k); if (!a) throw new Error('Banda ausente: ' + k[0]); const r = await _satJanela(_satHref(a), bb); if (!r) throw new Error('Perímetro fora da cena.');
    const [sc, of] = _satEscala(it, a); out.push({ d: r.data[0], sc, of }); ref = r; }
  return { ref, bands: out }; }
function _satNdvi(red, nir) { const n = red.d.length, o = new Float32Array(n);
  for (let k = 0; k < n; k++) { const rv = red.d[k], nv = nir.d[k]; if (!rv || !nv) { o[k] = NaN; continue; } const R = rv * red.sc + red.of, N = nv * nir.sc + nir.of; o[k] = (N + R) !== 0 ? (N - R) / (N + R) : NaN; } return o; }
const SAT_RAMPA = [[0, [165, 0, 38]], [.15, [244, 109, 67]], [.35, [254, 224, 139]], [.55, [166, 217, 106]], [.75, [26, 152, 80]], [1, [0, 69, 41]]];
function _satRampa(t) { t = Math.max(0, Math.min(1, t)); for (let i = 1; i < SAT_RAMPA.length; i++) if (t <= SAT_RAMPA[i][0]) { const [t0, c0] = SAT_RAMPA[i - 1], [t1, c1] = SAT_RAMPA[i], f = (t - t0) / (t1 - t0); return [0, 1, 2].map(k => Math.round(c0[k] + (c1[k] - c0[k]) * f)); } return SAT_RAMPA[SAT_RAMPA.length - 1][1]; }

/* ---------------------------------------------------------- carregar no desenho (camada raster) */
async function satCarregar(it, modo) {
  const vis = _satAsset(it.f, modo === 'rgb' ? ['visual', 'TCI'] : ['red', 'B04']), ep = _satEpsg(it.f, vis), u = _satUtmDe(ep);
  const rings = _satAneisUTM(SAT.aoi.geom, ep), bb0 = _satBB(rings), pad = Math.max(60, 0.06 * Math.max(bb0[2] - bb0[0], bb0[3] - bb0[1]));
  const recorte = SAT.p.recorte && SAT.aoi.modo !== 'tela', bb = recorte ? bb0 : [bb0[0] - pad, bb0[1] - pad, bb0[2] + pad, bb0[3] + pad];
  let src, cor, ndvi = null;
  if (modo === 'rgb') { src = await _satRGB(it, bb); const [R, G, B] = src.data; cor = k => (R[k] || G[k] || B[k]) ? [R[k], G[k], B[k]] : null; }
  else { const o = await _satBandas(it, bb, [['red', 'B04'], ['nir', 'B08']]); src = o.ref; ndvi = _satNdvi(o.bands[0], o.bands[1]); cor = k => isNaN(ndvi[k]) ? null : _satRampa(ndvi[k] / .9); }
  const m = recorte ? _satMascara(src, rings) : null;
  const cv = document.createElement('canvas'); cv.width = src.w; cv.height = src.h;
  const c = cv.getContext('2d'), id = c.createImageData(src.w, src.h), D = id.data; let soma = 0, nv = 0;
  for (let k = 0; k < src.w * src.h; k++) { if (m && !m[k]) continue; const q = cor(k); if (!q) continue; const o = k * 4; D[o] = q[0]; D[o + 1] = q[1]; D[o + 2] = q[2]; D[o + 3] = 255; if (ndvi) { soma += ndvi[k]; nv++; } }
  c.putImageData(id, 0, 0);
  const x0 = src.gx, x1 = src.gx + src.w * src.rx, yT = src.gy, yB = src.gy + src.h * src.ry;
  const LL = (x, y) => utmToLatLon(x, y, u.zone, u.south);
  const cLL = { nw: LL(x0, yT), ne: LL(x1, yT), se: LL(x1, yB), sw: LL(x0, yB) };
  if (!ents.length && !rasters.length) { const la = (cLL.nw[0] + cLL.se[0]) / 2, lo = (cLL.nw[1] + cLL.se[1]) / 2; S.lat0 = la; S.lon0 = lo; S.cosLat0 = Math.cos(la * Math.PI / 180); }
  const cantos = { nw: fromLatLon(...cLL.nw), ne: fromLatLon(...cLL.ne), se: fromLatLon(...cLL.se), sw: fromLatLon(...cLL.sw) };
  const p = it.f.properties, data = _satData(p.datetime);
  const nome = `S2 ${modo === 'rgb' ? 'Cor real' : 'NDVI'} ${data} (${_satTile(it.f)})`;
  const ant = rasters.findIndex(r => r.nome === nome); if (ant >= 0) rasters.splice(ant, 1);
  const r = { id: ridc++, nome, tipo: 'orto', bmp: cv, cantos,
    bboxLL: { minLat: Math.min(cLL.sw[0], cLL.se[0]), maxLat: Math.max(cLL.nw[0], cLL.ne[0]), minLon: Math.min(cLL.nw[1], cLL.sw[1]), maxLon: Math.max(cLL.ne[1], cLL.se[1]) },
    epsg: ep, utm: u, rasterBbox: [x0, yB, x1, yT], rw: src.w, rh: src.h, nodata: 0, on: true, opacity: 1, sat: { data: p.datetime, tile: _satTile(it.f), modo } };
  rasters.push(r);
  if (typeof renderRasterPanel === 'function') renderRasterPanel();
  S.dirty = true;
  log(`Satélite: ${nome} — ${src.w}×${src.h} px de ${Math.abs(src.rx).toFixed(0)} m` + (nv ? ` · NDVI médio ${(soma / nv).toFixed(2)}` : '') + (recorte ? ' · recortado no perímetro' : '') + '.', 'g');
  return r;
}

/* ---------------------------------------------------------- downloads */
const _SAT_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function _satZip(files) {   // zip sem compressão: [{name, data:Uint8Array}]
  const enc = new TextEncoder(), partes = [], cent = []; let off = 0;
  for (const f of files) { const nm = enc.encode(f.name), d = f.data; let c = 0xFFFFFFFF; for (let i = 0; i < d.length; i++) c = _SAT_CRC[(c ^ d[i]) & 255] ^ (c >>> 8); c = (c ^ 0xFFFFFFFF) >>> 0;
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint32(14, c, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, nm.length, true);
    const ce = new DataView(new ArrayBuffer(46)); ce.setUint32(0, 0x02014b50, true); ce.setUint16(4, 20, true); ce.setUint16(6, 20, true); ce.setUint32(16, c, true); ce.setUint32(20, d.length, true); ce.setUint32(24, d.length, true); ce.setUint16(28, nm.length, true); ce.setUint32(42, off, true);
    partes.push(new Uint8Array(h.buffer), nm, d); cent.push(new Uint8Array(ce.buffer), nm); off += 30 + nm.length + d.length; }
  const tam = cent.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, tam, true); e.setUint32(16, off, true);
  return [...partes, ...cent, new Uint8Array(e.buffer)];
}
function _satBaixar(blob, nome) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
function satGeoTIFF({ width, height, bands, type, originX, originY, resX, resY, epsg, nodata, photometric = 1 }) {
  const nb = bands.length, bps = { uint8: 1, uint16: 2, float32: 4 }[type], sfmt = type === 'float32' ? 3 : 1, nod = nodata != null ? String(nodata) + '\0' : null, extra = nb - (photometric === 2 ? 3 : 1);
  const tags = [[256, 4, [width]], [257, 4, [height]], [258, 3, Array(nb).fill(bps * 8)], [259, 3, [1]], [262, 3, [photometric]], [273, 4, [0]], [277, 3, [nb]], [278, 4, [height]], [279, 4, [width * height * nb * bps]], [284, 3, [1]]];
  if (extra > 0) tags.push([338, 3, Array(extra).fill(0)]);
  tags.push([339, 3, Array(nb).fill(sfmt)], [33550, 12, [resX, resY, 0]], [33922, 12, [0, 0, 0, originX, originY, 0]], [34735, 3, [1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, epsg]]);
  if (nod) tags.push([42113, 2, nod]);
  const tsz = { 2: 1, 3: 2, 4: 4, 12: 8 }, ifd = 8; let ext = ifd + 2 + tags.length * 12 + 4; const fora = [];
  tags.forEach(t => { t.cnt = t[2].length; const sz = t.cnt * tsz[t[1]]; if (sz > 4) { t.off = ext; fora.push(t); ext += sz + (sz % 2); } });
  tags.find(t => t[0] === 273)[2] = [ext];
  const buf = new ArrayBuffer(ext + width * height * nb * bps), dv = new DataView(buf);
  dv.setUint8(0, 0x49); dv.setUint8(1, 0x49); dv.setUint16(2, 42, true); dv.setUint32(4, ifd, true);
  const put = (o, t) => { for (let i = 0; i < t.cnt; i++) { if (t[1] === 2) dv.setUint8(o + i, t[2].charCodeAt(i)); else if (t[1] === 3) dv.setUint16(o + i * 2, t[2][i], true); else if (t[1] === 4) dv.setUint32(o + i * 4, t[2][i], true); else dv.setFloat64(o + i * 8, t[2][i], true); } };
  dv.setUint16(ifd, tags.length, true);
  tags.forEach((t, i) => { const o = ifd + 2 + i * 12; dv.setUint16(o, t[0], true); dv.setUint16(o + 2, t[1], true); dv.setUint32(o + 4, t.cnt, true); if (t.off != null) dv.setUint32(o + 8, t.off, true); else put(o + 8, t); });
  dv.setUint32(ifd + 2 + tags.length * 12, 0, true); fora.forEach(t => put(t.off, t));
  const N = width * height, d0 = ext;
  if (type === 'uint8') { const u8 = new Uint8Array(buf, d0); for (let k = 0; k < N; k++) for (let b = 0; b < nb; b++) u8[k * nb + b] = bands[b][k]; }
  else { let o = d0; for (let k = 0; k < N; k++) for (let b = 0; b < nb; b++) { if (type === 'float32') dv.setFloat32(o, bands[b][k], true); else dv.setUint16(o, bands[b][k], true); o += bps; } }
  return buf;
}
async function satExportar(it, tipo) {
  const p = it.f.properties, base = `S2_${p.datetime.slice(0, 10).replace(/-/g, '')}_${_satTile(it.f)}`, clip = SAT.p.recorte && SAT.aoi.modo !== 'tela';
  if (tipo === 'kmz' || tipo === 'png') return _satExportarImg(it, tipo, base, clip);
  const vis = _satAsset(it.f, tipo === 'tif-rgb' ? ['visual', 'TCI'] : ['red', 'B04']), ep = _satEpsg(it.f, vis), rings = _satAneisUTM(SAT.aoi.geom, ep), bb = _satBB(rings);
  let r, bands, type, nodata, photometric = 1, nome;
  if (tipo === 'tif-rgb') { r = await _satRGB(it, bb); type = 'uint8'; nodata = 0; photometric = 2; bands = r.data.slice(0, 3); nome = base + '_RGB.tif';
    if (clip) { const m = _satMascara(r, rings); for (let k = 0; k < m.length; k++) if (!m[k]) bands.forEach(b => b[k] = 0); } }
  else if (tipo === 'tif-ndvi') { const o = await _satBandas(it, bb, [['red', 'B04'], ['nir', 'B08']]); r = o.ref; const nd = _satNdvi(o.bands[0], o.bands[1]), m = clip ? _satMascara(r, rings) : null;
    for (let k = 0; k < nd.length; k++) if (isNaN(nd[k]) || (m && !m[k])) nd[k] = -9999; type = 'float32'; nodata = -9999; bands = [nd]; nome = base + '_NDVI.tif'; }
  else { const o = await _satBandas(it, bb, [['blue', 'B02'], ['green', 'B03'], ['red', 'B04'], ['nir', 'B08']]); r = o.ref; const m = clip ? _satMascara(r, rings) : null;
    bands = o.bands.map(b => { const f = new Float32Array(b.d.length); for (let k = 0; k < f.length; k++) f[k] = (!b.d[k] || (m && !m[k])) ? -9999 : b.d[k] * b.sc + b.of; return f; });
    type = 'float32'; nodata = -9999; nome = base + '_B2_B3_B4_B8.tif'; }
  _satBaixar(new Blob([satGeoTIFF({ width: r.w, height: r.h, bands, type, originX: r.gx, originY: r.gy, resX: r.rx, resY: Math.abs(r.ry), epsg: ep, nodata, photometric })], { type: 'image/tiff' }), nome);
  log(`Satélite: ${nome} baixado (EPSG:${ep}).`, 'g');
}
async function _satExportarImg(it, tipo, base, clip) {
  const vis = _satAsset(it.f, ['visual', 'TCI']), ep = _satEpsg(it.f, vis), u = _satUtmDe(ep), [w, s, e, n] = _satBBoxLL(SAT.aoi.geom);
  const C = { nw: latLonToUtm(n, w, u.zone, u.south), ne: latLonToUtm(n, e, u.zone, u.south), sw: latLonToUtm(s, w, u.zone, u.south), se: latLonToUtm(s, e, u.zone, u.south) };
  const bb = _satBB([[C.nw, C.ne, C.sw, C.se]]), src = await _satRGB(it, bb), [R, G, B] = src.data;
  const oW = Math.max(16, Math.round((bb[2] - bb[0]) / Math.abs(src.rx))), oH = Math.max(16, Math.round(oW * (bb[3] - bb[1]) / (bb[2] - bb[0])));
  const cv = document.createElement('canvas'); cv.width = oW; cv.height = oH; const c = cv.getContext('2d'), id = c.createImageData(oW, oH), D = id.data;
  const ringsLL = []; SAT.aoi.geom.coordinates.forEach(p => p.forEach(r => ringsLL.push(r)));
  for (let j = 0; j < oH; j++) { const v = (j + .5) / oH, lat = n - v * (n - s);
    for (let i = 0; i < oW; i++) { const uu = (i + .5) / oW; if (clip && !_satPip(w + uu * (e - w), lat, ringsLL)) continue;
      const X = (1 - uu) * (1 - v) * C.nw[0] + uu * (1 - v) * C.ne[0] + (1 - uu) * v * C.sw[0] + uu * v * C.se[0], Y = (1 - uu) * (1 - v) * C.nw[1] + uu * (1 - v) * C.ne[1] + (1 - uu) * v * C.sw[1] + uu * v * C.se[1];
      const sx = Math.floor((X - src.gx) / src.rx), sy = Math.floor((Y - src.gy) / src.ry); if (sx < 0 || sy < 0 || sx >= src.w || sy >= src.h) continue;
      const k = sy * src.w + sx; if (!(R[k] || G[k] || B[k])) continue; const o = (j * oW + i) * 4; D[o] = R[k]; D[o + 1] = G[k]; D[o + 2] = B[k]; D[o + 3] = 255; } }
  c.putImageData(id, 0, 0);
  const png = new Uint8Array(await (await new Promise(res => cv.toBlob(res, 'image/png'))).arrayBuffer()), enc = t => new TextEncoder().encode(t);
  const zipa = fs => new Blob(_satZip(fs.map(([name, d]) => ({ name, data: typeof d === 'string' ? enc(d) : d }))), { type: 'application/zip' });
  if (tipo === 'png') { const pgw = [(e - w) / oW, 0, 0, -(n - s) / oH, w + (e - w) / oW / 2, n - (n - s) / oH / 2].map(x => x.toFixed(12)).join('\n') + '\n';
    _satBaixar(zipa([[base + '_RGB.png', png], [base + '_RGB.pgw', pgw], [base + '_RGB.png.aux.xml', '<PAMDataset><SRS>EPSG:4326</SRS></PAMDataset>']]), base + '_RGB_png.zip'); }
  else { const kml = `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${base}</name>\n<GroundOverlay><name>Sentinel-2 ${_satData(it.f.properties.datetime)}</name><Icon><href>img.png</href></Icon>\n<LatLonBox><north>${n}</north><south>${s}</south><east>${e}</east><west>${w}</west></LatLonBox></GroundOverlay>\n</Document></kml>`;
    _satBaixar(zipa([['doc.kml', kml], ['img.png', png]]), base + '_RGB.kmz'); }
  log(`Satélite: ${base} ${tipo.toUpperCase()} baixado.`, 'g');
}

/* ---------------------------------------------------------- painel flutuante */
function _satCss() {
  if (document.getElementById('satCss')) return;
  const st = document.createElement('style'); st.id = 'satCss';
  st.textContent = `#satPanel{position:fixed;z-index:9000;right:12px;top:150px;width:380px;max-height:calc(100vh - 170px);display:flex;flex-direction:column;background:var(--panel,#262a2e);color:var(--ink,#d7dce1);border:1px solid var(--line,#394048);border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.45);font-size:12px}
#satPanel .sh{display:flex;align-items:center;gap:6px;padding:8px 10px;border-bottom:1px solid var(--line,#394048);cursor:move;user-select:none}
#satPanel .sh b{flex:1;font-size:13px}#satPanel .sb{overflow-y:auto;padding:8px 10px 12px}
#satPanel .sec{background:var(--panel2,#2f343a);border:1px solid var(--line,#394048);border-radius:8px;padding:8px;margin-bottom:8px}
#satPanel .sec h4{margin:0 0 6px;font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-dim,#8b949e)}
#satPanel .rw{display:flex;gap:5px;flex-wrap:wrap;align-items:center}#satPanel .rw+.rw{margin-top:5px}
#satPanel button{background:#1e2124;color:inherit;border:1px solid var(--line,#394048);border-radius:6px;padding:5px 8px;font:inherit;cursor:pointer}
#satPanel button:hover{border-color:var(--accent,#007acc)}#satPanel button.pri{background:var(--accent,#007acc);border-color:var(--accent,#007acc);color:#fff;font-weight:700}
#satPanel button:disabled{opacity:.45;cursor:default}#satPanel input[type=date],#satPanel select{background:#1e2124;color:inherit;border:1px solid var(--line,#394048);border-radius:6px;padding:4px 6px;font:inherit}
#satPanel .dim{color:var(--ink-dim,#8b949e);font-size:11px}#satPanel .card{display:flex;gap:7px;background:var(--panel2,#2f343a);border:1px solid var(--line,#394048);border-radius:8px;padding:6px;margin-bottom:6px}
#satPanel .card img{width:64px;height:64px;object-fit:cover;border-radius:5px;background:#000;flex:none}#satPanel .card .bd{flex:1;min-width:0}
#satPanel .bdg{display:inline-block;padding:1px 6px;border-radius:20px;font-size:10.5px;font-weight:700}
#satPanel .b-ok{background:rgba(55,214,122,.18);color:#37d67a}#satPanel .b-md{background:rgba(255,210,63,.18);color:#ffd23f}#satPanel .b-bad{background:rgba(229,83,75,.2);color:#ff6b62}#satPanel .b-na{background:rgba(139,148,158,.15);color:#8b949e}
#satPanel .bar{height:4px;border-radius:3px;background:#1e2124;overflow:hidden;margin:4px 0}#satPanel .bar i{display:block;height:100%}
#satPanel .acts{display:flex;gap:3px;flex-wrap:wrap;margin-top:4px}#satPanel .acts button{padding:3px 6px;font-size:11px}
#satPanel .mn{display:none;position:absolute;z-index:5;right:0;top:100%;margin-top:2px;background:#1e2124;border:1px solid var(--line,#394048);border-radius:6px;min-width:200px;padding:3px}
#satPanel .mn.on{display:block}#satPanel .mn button{display:block;width:100%;text-align:left;border:0;background:transparent}#satPanel .mn button:hover{background:var(--panel2,#2f343a)}
#satPanel .lg{height:8px;border-radius:3px;background:linear-gradient(90deg,#a50026,#f46d43,#fee08b,#a6d96a,#1a9850,#004529)}
@media (max-width:820px){#satPanel{left:6px;right:6px;width:auto;top:auto;bottom:6px;max-height:55vh}}`;
  document.head.appendChild(st);
}
function satAbrir() {
  _satCss();
  let pn = document.getElementById('satPanel');
  if (pn) { pn.style.display = 'flex'; _satAtualizaAoiInfo(); return; }
  const hoje = new Date(), ini = new Date(hoje - SAT.p.dias * 864e5);
  pn = document.createElement('div'); pn.id = 'satPanel';
  pn.innerHTML = `<div class="sh"><b>🛰️ Imagens de satélite · Sentinel-2</b><button id="sat_x" title="Fechar">✕</button></div>
  <div class="sb">
    <div class="sec"><h4>1 · Perímetro</h4>
      <div class="rw"><button id="sat_sel" class="pri">Usar polígonos selecionados</button><button id="sat_tela">Área da tela</button></div>
      <div class="dim" id="sat_aoi" style="margin-top:5px">Selecione o(s) contorno(s) do talhão no desenho (clique, janela ou cerca F) e toque em "Usar polígonos selecionados".</div></div>
    <div class="sec"><h4>2 · Período</h4>
      <div class="rw"><input type="date" id="sat_d1" value="${_satISO(ini)}"><span class="dim">até</span><input type="date" id="sat_d2" value="${_satISO(hoje)}"></div>
      <div class="rw">${[[30, '30 dias'], [90, '90 dias'], [180, '6 meses'], [365, '1 ano']].map(([d, t]) => `<button data-dias="${d}">${t}</button>`).join('')}</div>
      <div class="rw" style="margin-top:6px"><span class="dim" style="white-space:nowrap">Nuvem máx. da cena</span><input type="range" id="sat_nv" min="0" max="100" step="5" value="${SAT.p.nuvem}" style="flex:1"><b id="sat_nvv" style="width:36px;text-align:right">${SAT.p.nuvem}%</b></div>
      <div class="dim" style="margin-top:3px">Deixe 100% pra não perder imagem boa: às vezes a cena tem nuvem mas o talhão está limpo — a análise é feita só dentro do perímetro.</div>
      <div class="rw" style="margin-top:6px"><button class="pri" id="sat_buscar" style="flex:1" disabled>🔍 Buscar imagens</button></div></div>
    <div class="dim" id="sat_st" style="margin:2px 2px 6px;min-height:14px"></div>
    <div class="rw" id="sat_fl" style="display:none;margin-bottom:6px">
      <select id="sat_ord"><option value="date">Mais recentes</option><option value="cloud">Menos nuvem no talhão</option></select>
      <label class="dim" style="display:flex;gap:4px;align-items:center"><input type="checkbox" id="sat_ok" ${SAT.p.soLimpas ? 'checked' : ''}> só limpas (≤ 5%)</label>
      <label class="dim" style="display:flex;gap:4px;align-items:center"><input type="checkbox" id="sat_rc" ${SAT.p.recorte ? 'checked' : ''}> recortar no perímetro</label></div>
    <div id="sat_res"></div>
    <div id="sat_lg" class="dim" style="display:none;margin:4px 0 8px">NDVI<div class="lg"></div><div style="display:flex;justify-content:space-between"><span>0,0</span><span>0,45</span><span>0,9</span></div></div>
    <div class="dim" style="font-size:10px;margin-top:6px">Fonte: Copernicus Sentinel-2 (ESA) L2A, 10 m, catálogo Earth Search / AWS Open Data. Contains modified Copernicus Sentinel data. Nuvem do talhão pela máscara SCL (nuvem média/alta, cirrus e sombra). Precisa de internet.</div>
  </div>`;
  document.body.appendChild(pn);
  const $ = id => document.getElementById(id);
  $('sat_x').onclick = () => { pn.style.display = 'none'; };
  $('sat_sel').onclick = () => { const a = _satPerimetro('sel'); if (!a) { $('sat_aoi').innerHTML = '<span style="color:#ff6b62">Nenhum polígono fechado selecionado.</span> Selecione o contorno do talhão (pode ser vários) e tente de novo.'; return; } _satDefineAoi(a, 'sel'); };
  $('sat_tela').onclick = () => _satDefineAoi(_satPerimetro('tela'), 'tela');
  pn.querySelectorAll('[data-dias]').forEach(b => b.onclick = () => { const d = +b.dataset.dias, t = new Date(); $('sat_d1').value = _satISO(new Date(t - d * 864e5)); $('sat_d2').value = _satISO(t); SAT.p.dias = d; _satSalvaP(); });
  $('sat_nv').oninput = e => { $('sat_nvv').textContent = e.target.value + '%'; SAT.p.nuvem = +e.target.value; _satSalvaP(); };
  $('sat_buscar').onclick = satBuscar;
  $('sat_ord').value = SAT.p.ordem; $('sat_ord').onchange = e => { SAT.p.ordem = e.target.value; _satSalvaP(); satLista(); };
  $('sat_ok').onchange = e => { SAT.p.soLimpas = e.target.checked; _satSalvaP(); satLista(); };
  $('sat_rc').onchange = e => { SAT.p.recorte = e.target.checked; _satSalvaP(); };
  pn.addEventListener('click', () => pn.querySelectorAll('.mn.on').forEach(m => m.classList.remove('on')));
  // arrastar pela barra
  const hd = pn.querySelector('.sh'); let dr = null;
  hd.addEventListener('pointerdown', ev => { if (ev.target.tagName === 'BUTTON') return; const r = pn.getBoundingClientRect(); dr = [ev.clientX - r.left, ev.clientY - r.top]; hd.setPointerCapture(ev.pointerId); });
  hd.addEventListener('pointermove', ev => { if (!dr) return; pn.style.left = Math.max(0, ev.clientX - dr[0]) + 'px'; pn.style.top = Math.max(0, ev.clientY - dr[1]) + 'px'; pn.style.right = 'auto'; pn.style.bottom = 'auto'; });
  hd.addEventListener('pointerup', () => { dr = null; });
  // já abre com a seleção atual, se houver
  const a = _satPerimetro('sel'); if (a) _satDefineAoi(a, 'sel'); else if (SAT.aoi) _satAtualizaAoiInfo();
  if (SAT.items.length) satLista();
}
function _satDefineAoi(a, modo) { SAT.aoi = Object.assign(a, { modo }); SAT.items = []; satLista(); _satAtualizaAoiInfo(); const st = document.getElementById('sat_st'); if (st) st.textContent = ''; }
function _satAtualizaAoiInfo() {
  const el = document.getElementById('sat_aoi'), b = document.getElementById('sat_buscar'); if (!el) return;
  if (!SAT.aoi) { b.disabled = true; return; }
  el.innerHTML = `<b style="color:var(--ink,#d7dce1)">${_satFmt(_satAreaHa(SAT.aoi.geom), 2)} ha</b> · ${_satEsc(SAT.aoi.src)}`; b.disabled = false;
}
async function satBuscar() {
  if (!SAT.aoi || SAT.busy) return;
  const $ = id => document.getElementById(id), d1 = $('sat_d1').value, d2 = $('sat_d2').value;
  if (!d1 || !d2 || d1 > d2) { $('sat_st').textContent = 'Período inválido.'; return; }
  SAT.busy = true; $('sat_buscar').disabled = true; SAT.items = []; satLista(); $('sat_st').textContent = 'Consultando catálogo…';
  let nv = 0; SAT.aoi.geom.coordinates.forEach(p => p.forEach(r => nv += r.length));
  let geom = SAT.aoi.geom; if (nv > 400) { const [w, s, e, n] = _satBBoxLL(geom); geom = { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] }; }
  let erro = null, achou = null;
  for (const col of SAT.COLS) {
    try { const body = { collections: [col], intersects: geom, datetime: `${d1}T00:00:00Z/${d2}T23:59:59Z`, limit: 100, sortby: [{ field: 'properties.datetime', direction: 'desc' }] };
      if (SAT.p.nuvem < 100) body.query = { 'eo:cloud_cover': { lte: SAT.p.nuvem } };
      const feats = await _satStac(SAT.ES + '/search', body); achou = { col, feats }; if (feats.length) break; }
    catch (err) { console.warn(col, err); erro = err;
      if (/HTTP 400/.test(err.message) && geom.type !== 'Polygon') {   // forma recusada: usa o retângulo (a análise de nuvem continua no contorno exato)
        const [w, s, e, n] = _satBBoxLL(SAT.aoi.geom); geom = { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] };
        try { const body = { collections: [col], intersects: geom, datetime: `${d1}T00:00:00Z/${d2}T23:59:59Z`, limit: 100, sortby: [{ field: 'properties.datetime', direction: 'desc' }] };
          if (SAT.p.nuvem < 100) body.query = { 'eo:cloud_cover': { lte: SAT.p.nuvem } };
          const feats = await _satStac(SAT.ES + '/search', body); achou = { col, feats }; erro = null; if (feats.length) break; } catch (e2) { erro = e2; } } }
  }
  SAT.busy = false; $('sat_buscar').disabled = false;
  if (!achou) { $('sat_st').textContent = '❌ Falha ao consultar o catálogo' + (erro ? ': ' + erro.message : '') + ' — confira a internet.'; return; }
  const visto = new Set();
  SAT.items = achou.feats.filter(f => { const k = _satTile(f) + '|' + f.properties.datetime.slice(0, 16); if (visto.has(k)) return false; visto.add(k); return true; }).map(f => ({ f, id: f.id, col: achou.col, st: 'pend' }));
  $('sat_fl').style.display = SAT.items.length ? 'flex' : 'none';
  if (!SAT.items.length) { $('sat_st').textContent = 'Nenhuma imagem no período.'; return; }
  $('sat_st').textContent = `${SAT.items.length} imagem(ns). Analisando nuvem dentro do perímetro…`; satLista();
  const fila = SAT.items.slice(), aoiRef = SAT.aoi; let feitos = 0;
  const trab = async () => { while (fila.length) { const it = fila.shift(); await _satAnalisa(it); if (SAT.aoi !== aoiRef) return; feitos++;
    $('sat_st').textContent = feitos < SAT.items.length ? `Analisando nuvem no perímetro… ${feitos}/${SAT.items.length}` : `${SAT.items.length} imagem(ns) · ${SAT.items.filter(i => i.cls === 'ok').length} limpa(s) no talhão`; satLista(); } };
  await Promise.all([trab(), trab(), trab(), trab()]);
}
function satLista() {
  const box = document.getElementById('sat_res'); if (!box) return;
  let L = SAT.items.slice(); if (SAT.p.soLimpas) L = L.filter(i => i.cls === 'ok');
  if (SAT.p.ordem === 'cloud') L.sort((a, b) => (a.cloud ?? 999) - (b.cloud ?? 999) || (b.cover ?? 0) - (a.cover ?? 0));
  box.innerHTML = '';
  for (const it of L) {
    const p = it.f.properties, th = _satAsset(it.f, ['thumbnail', 'preview']), sat = (p.platform || '').replace('sentinel-', 'S').toUpperCase();
    let bdg, bar = '';
    if (it.st === 'pend') bdg = '<span class="bdg b-na">analisando…</span>';
    else if (it.st === 'err') bdg = `<span class="bdg b-na" title="${_satEsc(it.err || '')}">sem análise</span>`;
    else if (it.cls === 'na') bdg = `<span class="bdg b-na">fora da cena (${_satFmt(it.cover || 0, 0)}% coberto)</span>`;
    else { const lab = { ok: 'Limpa', md: 'Pouca nuvem', bad: 'Nublada' }[it.cls], col = { ok: '#37d67a', md: '#ffd23f', bad: '#ff6b62' }[it.cls];
      bdg = `<span class="bdg b-${it.cls}">${lab} · ${_satFmt(it.cloud, 1)}% no talhão</span>`; bar = `<div class="bar"><i style="width:${Math.max(2, 100 - it.cloud)}%;background:${col}"></i></div>`; }
    const cov = it.st === 'done' && it.cls !== 'na' && it.cover < 99.5 ? ` · cobre ${_satFmt(it.cover, 0)}%` : '';
    const det = it.detail && it.cloud > 0 ? ` <span title="nuvem ${_satFmt(it.detail.nuvem)}% · cirrus ${_satFmt(it.detail.cirrus)}% · sombra ${_satFmt(it.detail.sombra)}%">ⓘ</span>` : '';
    const el = document.createElement('div'); el.className = 'card';
    el.innerHTML = `<img loading="lazy" src="${th ? _satEsc(_satHref(th)) : ''}" alt="">
      <div class="bd"><div><b>${_satData(p.datetime)}</b> <span class="dim">· ${_satEsc(sat)} · ${_satEsc(_satTile(it.f))}</span></div>
        <div style="margin-top:2px">${bdg}${det}</div>${bar}
        <div class="dim">Nuvem na cena inteira: ${_satFmt(p['eo:cloud_cover'] ?? 0, 0)}%${cov}</div>
        <div class="acts"><button data-a="rgb" title="Carrega como camada raster no desenho">👁 Cor real</button><button data-a="ndvi" title="Carrega o NDVI como camada raster no desenho">🌱 NDVI</button>
          <span style="position:relative"><button data-a="menu">⬇ Baixar ▾</button><div class="mn">
            <button data-a="tif-rgb">GeoTIFF cor real (RGB 10 m)</button><button data-a="tif-ndvi">GeoTIFF NDVI (float32)</button>
            <button data-a="tif-bands">GeoTIFF bandas B2,B3,B4,B8</button><button data-a="kmz">KMZ cor real (Google Earth)</button><button data-a="png">PNG cor real (+ .pgw)</button></div></span></div></div>`;
    el.querySelectorAll('button[data-a]').forEach(b => b.onclick = ev => { ev.stopPropagation(); _satAcao(it, b.dataset.a, b); });
    box.appendChild(el);
  }
}
async function _satAcao(it, a, btn) {
  const pn = document.getElementById('satPanel');
  if (a === 'menu') { const m = btn.nextElementSibling, era = m.classList.contains('on'); pn.querySelectorAll('.mn.on').forEach(x => x.classList.remove('on')); if (!era) m.classList.add('on'); return; }
  pn.querySelectorAll('.mn.on').forEach(x => x.classList.remove('on'));
  const old = btn.textContent; btn.disabled = true; btn.textContent = '⏳ ' + old;
  try { if (a === 'rgb' || a === 'ndvi') { await satCarregar(it, a); document.getElementById('sat_lg').style.display = a === 'ndvi' ? 'block' : 'none'; } else await satExportar(it, a); }
  catch (err) { console.error(err); log('Satélite: ' + err.message + ' (se for rede/CORS, tente de novo em instantes).', 'e'); const st = document.getElementById('sat_st'); if (st) st.textContent = '❌ ' + err.message; }
  finally { btn.disabled = false; btn.textContent = old; }
}

/* ---------------------------------------------------------- comando + ribbon */
Object.assign(ALIASES, { 'SAT': 'SAT', 'SATELITE': 'SAT', 'SENTINEL': 'SAT', 'IMGSAT': 'SAT', 'NDVI': 'SAT' });
if (typeof CMD_DESC !== 'undefined') CMD_DESC.SAT = 'Imagens de satélite Sentinel-2 (cor real / NDVI) por perímetro e período';
{ const _stS = startTool; startTool = function (c) { if (c === 'SAT') { try { LAST_CMD = c; } catch (_) {} satAbrir(); return; } return _stS.apply(this, arguments); }; }
(function () { function add() { try {
  const ref = document.querySelector('#ribbon .rb[data-cmd="IMPTIF"]');
  if (ref && !document.querySelector('#ribbon .rb[data-cmd="SAT"]')) {
    ref.insertAdjacentHTML('afterend', `<div class="rb lg" data-cmd="SAT" title="Imagens de satélite (SAT) — Sentinel-2 grátis: busca por perímetro e período, nuvem no talhão, cor real / NDVI e download" style="--ic:#4aa3df"><svg viewBox="0 0 24 24" width="26" height="26"><rect x="9" y="9" width="6" height="6" rx="1" class="a"/><path d="M3 5l4 4M17 15l4 4M5 3l4 4M15 17l4 4"/><path d="M9 12H3M21 12h-6" /><path d="M17 4a3 3 0 013 3"/></svg><span>Imagens de satélite</span></div>`);
    const b = ref.nextElementSibling; b.onclick = () => startTool('SAT');
  } } catch (_) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else setTimeout(add, 0); })();
