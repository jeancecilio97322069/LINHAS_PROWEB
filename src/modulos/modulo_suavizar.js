/* =====================================================================
   SUAVIZAR v2 — igual ao RCU2 do AgroCAD
   1) remove os vértices com ângulo incluso mais fechado que o limite (bicos)
   2) passa uma spline cúbica natural PELOS vértices (parâmetro = comprimento da corda)
   3) discretiza com a distância máxima entre pontos
   Modo antigo (só arredonda cantos) continua disponível no diálogo.
   ===================================================================== */
const SUAV2 = { modo: 'spline', ang: 70, dist: 5, tol: 0, manter: false };
try { Object.assign(SUAV2, JSON.parse(localStorage.getItem('linhaspro_suav2') || '{}')); } catch (_) {}

/* resolve sistema tridiagonal (Thomas) */
function _svTri(a, b, c, d) {
  const n = d.length, cp = new Float64Array(n), dp = new Float64Array(n), x = new Float64Array(n);
  cp[0] = c[0] / b[0]; dp[0] = d[0] / b[0];
  for (let i = 1; i < n; i++) { const m = b[i] - a[i] * cp[i - 1]; cp[i] = c[i] / m; dp[i] = (d[i] - a[i] * dp[i - 1]) / m; }
  x[n - 1] = dp[n - 1]; for (let i = n - 2; i >= 0; i--) x[i] = dp[i] - cp[i] * x[i + 1];
  return x;
}
/* spline cúbica natural 1D: devolve as segundas derivadas */
function _svM(s, y) {
  const n = y.length; if (n < 3) return new Float64Array(n);
  const a = new Float64Array(n), b = new Float64Array(n), c = new Float64Array(n), d = new Float64Array(n);
  b[0] = 1; b[n - 1] = 1;
  for (let i = 1; i < n - 1; i++) {
    const h0 = s[i] - s[i - 1], h1 = s[i + 1] - s[i];
    a[i] = h0; b[i] = 2 * (h0 + h1); c[i] = h1; d[i] = 6 * ((y[i + 1] - y[i]) / h1 - (y[i] - y[i - 1]) / h0);
  }
  return _svTri(a, b, c, d);
}
function _svAval(s, y, M, i, t) {
  const h = s[i + 1] - s[i], A = (s[i + 1] - t) / h, B = (t - s[i]) / h;
  return A * y[i] + B * y[i + 1] + ((A * A * A - A) * M[i] + (B * B * B - B) * M[i + 1]) * h * h / 6;
}
/* Douglas-Peucker (pré-simplificação opcional pra linha ruidosa) */
function _svRdp(P, tol) {
  if (!(tol > 0) || P.length < 3) return P;
  const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const st = [[0, P.length - 1]];
  while (st.length) { const [i0, i1] = st.pop(); const a = P[i0], b = P[i1], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1e-12; let im = -1, dm = tol;
    for (let i = i0 + 1; i < i1; i++) { const d = L > 1e-9 ? Math.abs((P[i][0] - a[0]) * dy - (P[i][1] - a[1]) * dx) / L : Math.hypot(P[i][0] - a[0], P[i][1] - a[1]); if (d > dm) { dm = d; im = i; } }
    if (im > 0) { keep[im] = 1; st.push([i0, im], [im, i1]); } }
  return P.filter((_, i) => keep[i]);
}
/* tira bicos: vértice com ângulo incluso < limite (o mais fechado primeiro, repete) */
function _svTiraBicos(P, angDeg, fechado) {
  const lim = angDeg * Math.PI / 180; let Q = P.slice();
  for (let guard = 0; guard < 10000 && Q.length > (fechado ? 3 : 2); guard++) {
    let pior = -1, menor = lim; const n = Q.length;
    for (let i = fechado ? 0 : 1; i < (fechado ? n : n - 1); i++) {
      const a = Q[(i - 1 + n) % n], b = Q[i], c = Q[(i + 1) % n];
      const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]], l1 = Math.hypot(...v1), l2 = Math.hypot(...v2); if (l1 < 1e-9 || l2 < 1e-9) { pior = i; menor = -1; break; }
      const ang = Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2))));
      if (ang < menor) { menor = ang; pior = i; }
    }
    if (pior < 0) break; Q.splice(pior, 1);
  }
  return Q;
}
function suavizarSpline(pts, angDeg, dist, tol) {
  let P = pts.map(p => [p[0], p[1]]).filter((p, i, A) => i === 0 || Math.hypot(p[0] - A[i - 1][0], p[1] - A[i - 1][1]) > 1e-6);
  const fechado = P.length > 3 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 1e-6;
  if (fechado) P.pop();
  if (tol > 0) P = fechado ? _svRdp(P.concat([P[0]]), tol).slice(0, -1) : _svRdp(P, tol);
  P = _svTiraBicos(P, angDeg, fechado);
  if (P.length < 3) { const r = _suavResample(fechado ? P.concat([P[0]]) : P, dist); return r; }
  // fechada: repete 3 vértices de cada lado e recorta o miolo (spline periódica aproximada)
  const pad = fechado ? Math.min(3, P.length) : 0;
  const V = fechado ? P.slice(-pad).concat(P, P.slice(0, pad)) : P;
  const s = [0]; for (let i = 1; i < V.length; i++) s.push(s[i - 1] + Math.hypot(V[i][0] - V[i - 1][0], V[i][1] - V[i - 1][1]));
  const X = V.map(p => p[0]), Y = V.map(p => p[1]), MX = _svM(s, X), MY = _svM(s, Y);
  const i0 = pad;
  const fim = fechado ? pad + P.length : V.length - 1, out = [];
  for (let i = i0; i < fim; i++) {
    // comprimento aproximado do trecho pra decidir quantos pontos
    let L = 0, ant = V[i]; for (let k = 1; k <= 8; k++) { const t = s[i] + (s[i + 1] - s[i]) * k / 8, q = [_svAval(s, X, MX, i, t), _svAval(s, Y, MY, i, t)]; L += Math.hypot(q[0] - ant[0], q[1] - ant[1]); ant = q; }
    const n = Math.max(1, Math.ceil(L / dist - 1e-9));
    for (let k = 0; k < n; k++) { const t = s[i] + (s[i + 1] - s[i]) * k / n; out.push([_svAval(s, X, MX, i, t), _svAval(s, Y, MY, i, t)]); }
  }
  out.push(fechado ? out[0].slice() : V[V.length - 1].slice());
  return out;
}

/* ---------------------------------------------------------- diálogo novo */
doSmooth = function () {
  const alvo = ents.filter(e => selection.has(e.id) && e.pts && e.pts.length >= 2 && ['pline', 'line', 'spline'].includes(e.type));
  if (!alvo.length) { log('Suavizar: selecione uma ou mais linhas primeiro.', 'e'); return; }
  const p = SUAV2;
  modalHTML(`<h3>Suavizar linha</h3>
    <div style="font-size:10.5px;color:var(--ink-dim);line-height:1.5">${alvo.length} linha(s) selecionada(s).</div>
    <label>Método<select id="sv_modo">
      <option value="spline" ${p.modo === 'spline' ? 'selected' : ''}>Curva pelos vértices (igual ao RCU2 do AgroCAD)</option>
      <option value="cantos" ${p.modo === 'cantos' ? 'selected' : ''}>Só arredondar os cantos fechados (antigo)</option></select></label>
    <label>Ângulo incluso mais fechado permitido (°)<input type="number" id="sv_ang" min="1" max="179" step="1" value="${p.ang}"></label>
    <div id="sv_hint" style="font-size:9.5px;color:var(--ink-dim)"></div>
    <label>Distância máxima entre pontos (m)<input type="number" id="sv_dist" min="0.2" step="0.5" value="${p.dist}"></label>
    <label id="sv_tolL">Pré-simplificar linha ruidosa (m, 0 = não)<input type="number" id="sv_tol" min="0" step="0.1" value="${p.tol}"></label>
    <label style="display:flex;gap:6px;align-items:center;margin-top:8px"><input type="checkbox" id="sv_keep" style="width:auto" ${p.manter ? 'checked' : ''}> Manter a linha original (cria a suavizada como cópia)</label>
    <div class="row"><button class="cancel" id="sv_x">Cancelar</button><button class="ok" id="sv_ok">Suavizar</button></div>`);
  const $ = id => document.getElementById(id), num = id => parseFloat(String($(id).value).replace(',', '.'));
  const dica = () => { const sp = $('sv_modo').value === 'spline';
    $('sv_hint').textContent = sp ? 'Vértices com ângulo mais fechado que isso (bicos/ganchos) são descartados; a curva passa lisa pelos demais vértices.' : 'Cantos mais fechados que isso são arredondados; curvas mais abertas são mantidas.';
    $('sv_tolL').style.display = sp ? '' : 'none'; };
  $('sv_modo').onchange = () => { if ($('sv_modo').value === 'cantos' && +$('sv_ang').value === 70) $('sv_ang').value = 115; if ($('sv_modo').value === 'spline' && +$('sv_ang').value === 115) $('sv_ang').value = 70; dica(); };
  dica();
  $('sv_x').onclick = closeModal;
  $('sv_ok').onclick = () => {
    const modo = $('sv_modo').value, ang = Math.max(1, Math.min(179, num('sv_ang') || 70)), dist = Math.max(0.2, num('sv_dist') || 5), tol = Math.max(0, num('sv_tol') || 0), keep = $('sv_keep').checked;
    Object.assign(SUAV2, { modo, ang, dist, tol, manter: keep }); try { localStorage.setItem('linhaspro_suav2', JSON.stringify(SUAV2)); } catch (_) {}
    closeModal(); pushState(); let n = 0, vin = 0, vout = 0; const t0 = performance.now();
    for (const e of alvo) {
      const src = e.type === 'spline' ? smoothCatmull(e.pts) : e.pts;
      const novo = modo === 'spline' ? suavizarSpline(src, ang, dist, tol) : suavizarLinha(src, ang, dist);
      vin += e.pts.length; vout += novo.length; n++;
      if (keep) { const c = Object.assign({}, e, { id: newId(), type: 'pline', pts: novo }); delete c.sel; ents.push(c); }
      else { e.type = 'pline'; e.pts = novo; }
    }
    if (typeof _bbReset === 'function') _bbReset(); if (typeof updateProps === 'function') updateProps(); renderLayers(); S.dirty = true;
    log(`Suavizar (${modo === 'spline' ? 'curva pelos vértices' : 'cantos'}): ${n} linha(s), ${vin} → ${vout} vértices (ângulo ${ang}°, ${String(dist).replace('.', ',')} m${tol ? ', pré-simplificação ' + tol + ' m' : ''}${keep ? ', originais mantidas' : ''}) · ${((performance.now() - t0) / 1000).toFixed(1)} s.`, 'g');
  };
};
Object.assign(ALIASES, { 'RCU2': 'SMOOTH', 'RCU': 'SMOOTH', 'SUAVIZA': 'SMOOTH', 'SUAVE': 'SMOOTH' });
