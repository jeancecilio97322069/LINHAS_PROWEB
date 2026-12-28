/* =====================================================================
   COVERAGE + SIMULAÇÃO DE TRÁFEGO
   COVERAGE  — gera células (polígonos) de largura fixa ao longo das linhas,
               divididas a cada N metros (como as coverages do monitor)
   SIMULAR   — anima um veículo com implemento andando sobre o trajeto
               (linha de manobra ou linhas soltas), deixando o rastro;
               no fim cria os polígonos do rastro e calcula área coberta e
               sobreposição
   ===================================================================== */
const SIM = {
  cov: { larg: 50, dist: 15 },
  p: { veic: '8r', comp: 6.5, largV: 3.1, larg: 14, passo: 10, rastro: true, vel: 1, kmh: 8, seguir: false },
  run: null
};
try { Object.assign(SIM.cov, JSON.parse(localStorage.getItem('linhaspro_cov') || '{}')); } catch (_) {}
try { Object.assign(SIM.p, JSON.parse(localStorage.getItem('linhaspro_sim') || '{}')); } catch (_) {}
const SIM_VEIC = {
  '8r': { nome: 'Trator grande (8R / Magnum / T8)', comp: 6.5, larg: 3.1, tipo: 'trator' },
  'med': { nome: 'Trator médio (6M / Puma / 7000)', comp: 5.0, larg: 2.6, tipo: 'trator' },
  'pulv': { nome: 'Pulverizador autopropelido', comp: 8.5, larg: 3.6, tipo: 'pulv' },
  'colh': { nome: 'Colhedora de cana', comp: 9.5, larg: 3.2, tipo: 'colh' },
  'grao': { nome: 'Colhedora de grãos', comp: 9.0, larg: 3.9, tipo: 'colh' },
  'cam': { nome: 'Caminhão / transbordo', comp: 10.0, larg: 2.6, tipo: 'cam' },
  'cust': { nome: 'Personalizado', comp: 0, larg: 0, tipo: 'trator' }
};

/* ---------------------------------------------------------- geometria */
function _simComp(P) { let c = 0; for (let i = 1; i < P.length; i++) c += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return c; }
/* células de largura w a cada ~d metros ao longo de P (divisão igual do comprimento) */
function coverageCelulas(P, w, d, angMax) {
  const L = _simComp(P); if (!(L > 0)) return [];
  const n = Math.max(1, d > 0 ? Math.round(L / d) : 1), dEff = L / n, h = w / 2, out = [];
  const am = _itAmostra(P, Math.min(0.5, dEff / 4)).am, aMax = (angMax || 15) * Math.PI / 180;
  // pontos de corte: a cada dEff (divisão igual) e também onde a curva vira mais que ~15° (manobra fica em leque)
  const cortes = [0]; let ang = 0;
  for (let i = 1; i < am.length; i++) {
    const a = am[i - 1].t, b = am[i].t; ang += Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]));
    const sAlvo = (Math.floor(am[cortes[cortes.length - 1]].s / dEff + 1e-6) + 1) * dEff;
    if (i === am.length - 1 || am[i].s >= sAlvo - 1e-6 || (ang >= aMax && am[i].s - am[cortes[cortes.length - 1]].s > 0.3)) { cortes.push(i); ang = 0; }
  }
  const E = cortes.map(i => { const a = am[i]; return [[a.p[0] + a.n[0] * h, a.p[1] + a.n[1] * h], [a.p[0] - a.n[0] * h, a.p[1] - a.n[1] * h]]; });
  for (let k = 1; k < cortes.length; k++) {
    const s0 = am[cortes[k - 1]].s, s1 = am[cortes[k]].s; if (s1 - s0 < 1e-6) continue;
    out.push({ pts: [E[k - 1][0], E[k][0], E[k][1], E[k - 1][1]], s0, s1 });
  }
  return out;
}
function _simArea(c) { let a = 0; for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; }
/* ponto/rumo a uma distância s do início */
function _simEm(P, C, s) {
  let k = 0, lo = 0, hi = C.length - 2; while (lo <= hi) { const m = (lo + hi) >> 1; if (C[m] <= s) { k = m; lo = m + 1; } else hi = m - 1; }
  k = Math.min(k, P.length - 2); const seg = C[k + 1] - C[k] || 1e-9, f = Math.max(0, Math.min(1, (s - C[k]) / seg));
  const p = [P[k][0] + (P[k + 1][0] - P[k][0]) * f, P[k][1] + (P[k + 1][1] - P[k][1]) * f];
  const s0 = Math.max(0, s - 2), s1 = Math.min(C[C.length - 1], s + 2);
  const a = _itAt(P, C, s0), b = _itAt(P, C, s1), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
  return { p, t: [dx / l, dy / l] };
}
/* área coberta e sobreposição (rasteriza as células; passadas distantes no trajeto = sobreposição) */
function simEstatistica(cel, w) {
  if (!cel.length) return { area: 0, sobre: 0 };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  cel.forEach(c => c.pts.forEach(p => { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }));
  const r = Math.max(0.25, Math.sqrt((x1 - x0) * (y1 - y0) / 8e6)), nx = Math.ceil((x1 - x0) / r) + 1, ny = Math.ceil((y1 - y0) / r) + 1;
  const ult = new Float64Array(nx * ny).fill(-1), sob = new Uint8Array(nx * ny); let cob = 0, nso = 0;
  const gap = Math.max(w * 2.5, 15);   // mesma passada (inclusive a curva da manobra) não conta como sobreposição
  cel.forEach(c => {
    const P = c.pts, ys = P.map(p => (p[1] - y0) / r), xs = P.map(p => (p[0] - x0) / r);
    const jy0 = Math.max(0, Math.floor(Math.min(...ys))), jy1 = Math.min(ny - 1, Math.ceil(Math.max(...ys)));
    for (let j = jy0; j <= jy1; j++) {
      const yc = j + 0.5, X = [];
      for (let k = 0; k < P.length; k++) { const a = k, b = (k + 1) % P.length, ya = ys[a], yb = ys[b];
        if ((ya <= yc && yb > yc) || (yb <= yc && ya > yc)) X.push(xs[a] + (yc - ya) / (yb - ya) * (xs[b] - xs[a])); }
      X.sort((a, b) => a - b);
      for (let q = 0; q + 1 < X.length; q += 2) {
        const i0 = Math.max(0, Math.ceil(X[q] - 0.5)), i1 = Math.min(nx - 1, Math.floor(X[q + 1] - 0.5));
        for (let i = i0; i <= i1; i++) { const id = j * nx + i, u = ult[id];
          if (u < 0) { cob++; ult[id] = c.s1; }
          else { if (!sob[id] && c.s0 - u > gap) { sob[id] = 1; nso++; } if (c.s1 > u) ult[id] = c.s1; } }
      }
    }
  });
  return { area: cob * r * r, sobre: nso * r * r, res: r };
}

/* ---------------------------------------------------------- seleção */
function _simLinhasSel() { return ents.filter(e => selection.has(e.id) && e.pts && e.pts.length >= 2 && !e.closed && ['pline', 'line', 'spline'].includes(e.type)); }
const _simPts = e => (e.type === 'spline' ? smoothCatmull(e.pts) : e.pts).map(p => [p[0], p[1]]);
function _simPedeSel(nome, fn) {
  const sel = _simLinhasSel(); if (sel.length) { fn(sel); return; }
  SIM.pend = { nome, fn }; selection.clear(); fsStart();
  setPrompt(nome + ' · Risque a cerca sobre as linhas (ou Esc e selecione antes) · Enter confirma:');
  log('> ' + nome + ': risque uma cerca sobre as linhas e dê Enter (ou selecione antes).', 'p');
}
{ const _fe = _fsExec; _fsExec = function () { const r = _fe.apply(this, arguments); if (SIM.pend) { const pd = SIM.pend; SIM.pend = null; const sel = _simLinhasSel(); if (sel.length) setTimeout(() => pd.fn(sel), 0); else log(pd.nome + ': a cerca não pegou nenhuma linha.', 'e'); } return r; }; }

/* ---------------------------------------------------------- COVERAGE */
function covDialogo(sel) {
  const c = SIM.cov, cam = (LB(sel[0].layer).name || 'LINHAS') + '_COVERAGE';
  modalHTML(`<h3>Coverage pelas linhas</h3>
    <div style="font-size:11px;color:var(--ink-dim);line-height:1.5">${sel.length} linha(s). Cria células (polígonos) com a largura informada centradas em cada linha, cortadas a cada N metros ao longo dela.</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
      <label style="margin:0">Largura das coverages (m)<input type="number" id="cv_l" step="0.01" min="0.1" value="${c.larg}"></label>
      <label style="margin:0">Distância entre amostras (m)<input type="number" id="cv_d" step="0.1" min="0" value="${c.dist}" title="0 = uma faixa inteira por linha"></label>
    </div>
    <label>Camada<input id="cv_cam" value="${_dclEsc(cam)}"></label>
    <div id="cv_msg" style="font-size:11px;margin-top:6px"></div>
    <div class="row"><button class="cancel" id="cv_x">Cancelar</button><button class="ok" id="cv_ok">Gerar coverages</button></div>`);
  const $ = id => document.getElementById(id), num = id => parseFloat(String($(id).value).replace(',', '.'));
  $('cv_x').onclick = () => closeModal();
  $('cv_ok').onclick = () => {
    const w = num('cv_l'), d = num('cv_d') || 0; if (!(w > 0)) { $('cv_msg').innerHTML = '<span style="color:#f66">informe a largura</span>'; return; }
    SIM.cov = { larg: w, dist: d }; try { localStorage.setItem('linhaspro_cov', JSON.stringify(SIM.cov)); } catch (_) {}
    const t0 = performance.now(); pushState();
    const lid = getOrCreateLayer(($('cv_cam').value || 'COVERAGE').trim(), '#4f8cff'); let n = 0, area = 0;
    sel.forEach((e, li) => coverageCelulas(_simPts(e), w, d).forEach((cl, j) => {
      const a = _simArea(cl.pts); area += a; n++;
      ents.push({ id: newId(), type: 'pline', layer: lid, pts: cl.pts, closed: true, meta: Object.assign({}, e.meta || {}, { LINHA: li + 1, CELULA: j + 1, LARGURA: w, AREA_M2: +a.toFixed(2) }) });
    }));
    selection.clear(); if (typeof _bbReset === 'function') _bbReset(); renderLayers(); if (typeof updateProps === 'function') updateProps(); S.dirty = true; closeModal();
    log(`Coverage: ${n} célula(s) em ${sel.length} linha(s) · largura ${w} m · a cada ${d || '—'} m · ${(area / 1e4).toFixed(2)} ha (soma das células) · ${((performance.now() - t0) / 1000).toFixed(1)} s.`, 'g');
  };
}

/* ---------------------------------------------------------- SIMULAR */
function simDialogo(sel) {
  const p = SIM.p;
  const opts = Object.entries(SIM_VEIC).map(([k, v]) => `<option value="${k}" ${p.veic === k ? 'selected' : ''}>${v.nome}</option>`).join('');
  modalHTML(`<h3>Simulação de tráfego</h3>
    <div style="font-size:11px;color:var(--ink-dim);line-height:1.5">${sel.length === 1 ? '1 trajeto' : sel.length + ' linhas soltas — vou ligar com a manobra mínima antes'} · o veículo anda sobre o trajeto deixando o rastro do implemento.</div>
    <label>Veículo<select id="sm_v">${opts}</select></label>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px">
      <label style="margin:0">Comprimento (m)<input type="number" id="sm_c" step="0.1" value="${p.comp}"></label>
      <label style="margin:0">Largura veículo (m)<input type="number" id="sm_lv" step="0.1" value="${p.largV}"></label>
      <label style="margin:0">Largura implemento (m)<input type="number" id="sm_li" step="0.01" value="${p.larg}"></label>
      <label style="margin:0">Passo do rastro (m)<input type="number" id="sm_p" step="0.5" min="0.5" value="${p.passo}"></label>
      <label style="margin:0">Velocidade real (km/h)<input type="number" id="sm_k" step="0.5" min="0.5" value="${p.kmh}" title="só para calcular o tempo"></label>
      <label style="margin:0">Velocidade da animação<select id="sm_a">${[0.5, 1, 2, 5, 10, 30].map(v => `<option value="${v}" ${+p.vel === v ? 'selected' : ''}>${v}x</option>`).join('')}</select></label>
    </div>
    <label style="display:flex;gap:6px;align-items:center;margin-top:8px"><input type="checkbox" id="sm_r" style="width:auto" ${p.rastro ? 'checked' : ''}> Gerar rastro (polígonos no fim)</label>
    <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="sm_s" style="width:auto" ${p.seguir ? 'checked' : ''}> Câmera segue o veículo</label>
    <div id="sm_msg" style="font-size:11px;margin-top:6px"></div>
    <div class="row"><button class="cancel" id="sm_x">Cancelar</button><button class="ok" id="sm_ok">Simular</button></div>`);
  const $ = id => document.getElementById(id), num = id => parseFloat(String($(id).value).replace(',', '.'));
  $('sm_v').onchange = () => { const v = SIM_VEIC[$('sm_v').value]; if (v && v.comp) { $('sm_c').value = v.comp; $('sm_lv').value = v.larg; } };
  $('sm_x').onclick = () => closeModal();
  $('sm_ok').onclick = () => {
    const q = { veic: $('sm_v').value, comp: num('sm_c') || 6, largV: num('sm_lv') || 3, larg: num('sm_li'), passo: Math.max(0.5, num('sm_p') || 10), kmh: num('sm_k') || 8, vel: +$('sm_a').value, rastro: $('sm_r').checked, seguir: $('sm_s').checked };
    if (!(q.larg > 0)) { $('sm_msg').innerHTML = '<span style="color:#f66">informe a largura do implemento</span>'; return; }
    SIM.p = q; try { localStorage.setItem('linhaspro_sim', JSON.stringify(q)); } catch (_) {}
    let P;
    try {
      if (sel.length === 1) P = _simPts(sel[0]);
      else P = manobraCalcular(sel.map(_simPts), { passo: 1, passoArco: 0.5 }).pts;
    } catch (err) { $('sm_msg').innerHTML = '<span style="color:#f66">' + _dclEsc(err.message) + '</span>'; return; }
    closeModal(); simIniciar(P, q, sel[0]);
  };
}
function simIniciar(P, q, origem) {
  simParar(false); selection.clear(); if (typeof updateProps === 'function') updateProps(); S.dirty = true;
  const C = [0]; for (let i = 1; i < P.length; i++) C.push(C[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const L = C[C.length - 1];
  const cel = coverageCelulas(P, q.larg, q.passo);
  SIM.run = { P, C, L, q, cel, s: 0, play: true, t: performance.now(), origem, nCel: 0 };
  simPainel();
  if (!SIM._raf) { const tick = () => { SIM._raf = requestAnimationFrame(tick); simTick(); }; SIM._raf = requestAnimationFrame(tick); }
  log(`Simulação: trajeto de ${(L / 1000).toFixed(2)} km · implemento ${q.larg} m · ${cel.length} células de rastro. Espaço = pausa · Esc = parar.`, 'p');
}
function simTick() {
  const R = SIM.run; if (!R) return;
  const now = performance.now(), dt = Math.min(0.1, (now - R.t) / 1000); R.t = now;
  if (R.play && R.s < R.L) {
    // 1x = ~4 células por segundo (como a animação do AgroCAD); a velocidade multiplica
    R.s = Math.min(R.L, R.s + dt * R.q.vel * Math.max(R.q.passo * 4, R.L / 120));
    if (R.s >= R.L) { R.play = false; simFim(true); }
  }
  while (R.nCel < R.cel.length && R.cel[R.nCel].s1 <= R.s + 1e-6) R.nCel++;
  if (R.q.seguir) { const e = _simEm(R.P, R.C, R.s); S.cx = e.p[0]; S.cy = e.p[1]; S.dirty = true; }
  S.ovDirty = true; simAtualizaPainel();
}
function _simDesenhaVeic(e, q) {
  const sc = S.scale, ang = Math.atan2(e.t[1], e.t[0]);
  const x = w2sx(e.p[0]), y = w2sy(e.p[1]), tipo = (SIM_VEIC[q.veic] || {}).tipo || 'trator';
  ctx.save(); ctx.translate(x, y); ctx.rotate(-ang);   // eixo +x = frente
  const Lc = q.comp * sc, Wc = q.largV * sc, Wi = q.larg * sc;
  if (Lc < 10) {   // muito pequeno na tela: marcador
    ctx.fillStyle = '#ffd43b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-7, 7); ctx.lineTo(-3, 0); ctx.lineTo(-7, -7); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,212,59,.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 14, 0, 7); ctx.stroke(); ctx.restore(); return;
  }
  // implemento (barra atrás, no ponto do trajeto)
  ctx.fillStyle = 'rgba(255,140,0,.85)'; ctx.strokeStyle = '#222'; ctx.lineWidth = 1;
  const bi = Math.max(2, 0.8 * sc); ctx.fillRect(-bi, -Wi / 2, bi * 2, Wi); ctx.strokeRect(-bi, -Wi / 2, bi * 2, Wi);
  ctx.beginPath(); ctx.moveTo(bi, 0); ctx.lineTo(1.5 * sc, 0); ctx.stroke();
  // veículo à frente do implemento
  ctx.translate(1.5 * sc, 0);
  const cor = tipo === 'pulv' ? '#2f9e44' : tipo === 'colh' ? '#f59f00' : tipo === 'cam' ? '#adb5bd' : '#2b8a3e';
  ctx.fillStyle = '#111';   // rodas
  ctx.fillRect(0.05 * Lc, -Wc / 2 - 0.05 * Wc, 0.32 * Lc, 0.22 * Wc); ctx.fillRect(0.05 * Lc, Wc / 2 - 0.17 * Wc, 0.32 * Lc, 0.22 * Wc);
  ctx.fillRect(0.66 * Lc, -Wc / 2 + 0.02 * Wc, 0.22 * Lc, 0.18 * Wc); ctx.fillRect(0.66 * Lc, Wc / 2 - 0.2 * Wc, 0.22 * Lc, 0.18 * Wc);
  ctx.fillStyle = cor; ctx.strokeStyle = '#000'; ctx.beginPath();
  ctx.moveTo(0.02 * Lc, -0.32 * Wc); ctx.lineTo(0.62 * Lc, -0.32 * Wc); ctx.lineTo(Lc, -0.18 * Wc); ctx.lineTo(Lc, 0.18 * Wc); ctx.lineTo(0.62 * Lc, 0.32 * Wc); ctx.lineTo(0.02 * Lc, 0.32 * Wc); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(200,230,255,.85)'; ctx.fillRect(0.12 * Lc, -0.26 * Wc, 0.3 * Lc, 0.52 * Wc); ctx.strokeRect(0.12 * Lc, -0.26 * Wc, 0.3 * Lc, 0.52 * Wc);
  if (tipo === 'pulv') { ctx.strokeStyle = '#555'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-0.2 * sc, -Wi / 2); ctx.lineTo(-0.2 * sc, Wi / 2); ctx.stroke(); }
  ctx.restore();
}
{ const _dro2 = edDrawOverlay; edDrawOverlay = function () {
    try { _dro2(); } catch (_) {}
    const R = SIM.run; if (!R) return;
    try {
      ctx.save();
      // trajeto restante
      ctx.strokeStyle = 'rgba(79,140,255,.55)'; ctx.lineWidth = 1.2; ctx.beginPath();
      R.P.forEach((q, i) => { const x = w2sx(q[0]), y = w2sy(q[1]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke();
      if (R.q.rastro) {
        ctx.fillStyle = 'rgba(79,140,255,.28)'; ctx.strokeStyle = 'rgba(120,170,255,.95)'; ctx.lineWidth = 0.8; ctx.beginPath();
        const vis = c => { const p = c.pts[0]; const x = w2sx(p[0]), y = w2sy(p[1]); return x > -200 && y > -200 && x < W + 200 && y < H + 200; };
        for (let i = 0; i < R.nCel; i++) { const c = R.cel[i]; if (!vis(c)) continue; c.pts.forEach((p, k) => { const x = w2sx(p[0]), y = w2sy(p[1]); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath(); }
        // célula parcial até o veículo
        const c = R.cel[R.nCel];
        if (c && R.s > c.s0) { const e0 = _simEm(R.P, R.C, c.s0), e1 = _simEm(R.P, R.C, R.s), h = R.q.larg / 2;
          const n0 = [-e0.t[1], e0.t[0]], n1 = [-e1.t[1], e1.t[0]];
          [[e0.p[0] + n0[0] * h, e0.p[1] + n0[1] * h], [e1.p[0] + n1[0] * h, e1.p[1] + n1[1] * h], [e1.p[0] - n1[0] * h, e1.p[1] - n1[1] * h], [e0.p[0] - n0[0] * h, e0.p[1] - n0[1] * h]]
            .forEach((p, k) => { const x = w2sx(p[0]), y = w2sy(p[1]); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath(); }
        ctx.fill(); ctx.stroke();
      }
      ctx.restore();
      _simDesenhaVeic(_simEm(R.P, R.C, R.s), R.q);
    } catch (_) {}
  }; }
function simPainel() {
  let d = document.getElementById('simPanel');
  if (!d) {
    d = document.createElement('div'); d.id = 'simPanel';
    d.style.cssText = 'position:fixed;left:50%;bottom:64px;transform:translateX(-50%);z-index:60;background:var(--panel,#1f2329);border:1px solid var(--line,#3a3f47);border-radius:8px;padding:8px 10px;color:var(--ink,#ddd);font:12px system-ui;display:flex;gap:8px;align-items:center;box-shadow:0 4px 18px rgba(0,0,0,.45)';
    d.innerHTML = `<b style="font-size:11px">Simulação</b>
      <button id="simPlay" style="width:30px">⏸</button><button id="simStop" title="Parar (Esc)">⏹</button>
      <input id="simBar" type="range" min="0" max="1000" value="0" style="width:220px">
      <select id="simVel">${[0.5, 1, 2, 5, 10, 30, 100].map(v => `<option value="${v}">${v}x</option>`).join('')}</select>
      <span id="simInfo" style="min-width:230px;font-variant-numeric:tabular-nums"></span>`;
    document.body.appendChild(d);
    const $ = id => document.getElementById(id);
    $('simPlay').onclick = () => { const R = SIM.run; if (!R) return; if (R.s >= R.L) { R.s = 0; R.nCel = 0; } R.play = !R.play; R.t = performance.now(); };
    $('simStop').onclick = () => simParar(true);
    $('simBar').oninput = () => { const R = SIM.run; if (!R) return; R.s = R.L * $('simBar').value / 1000; R.nCel = 0; R.t = performance.now(); };
    $('simVel').onchange = () => { if (SIM.run) SIM.run.q.vel = +$('simVel').value; };
  }
  d.style.display = 'flex'; document.getElementById('simVel').value = String(SIM.run.q.vel);
}
function simAtualizaPainel() {
  const R = SIM.run; if (!R) return; const $ = id => document.getElementById(id); if (!$('simInfo')) return;
  $('simPlay').textContent = R.play ? '⏸' : '▶'; if (document.activeElement !== $('simBar')) $('simBar').value = Math.round(1000 * R.s / (R.L || 1));
  const h = R.s / 1000 / R.q.kmh, hh = Math.floor(h), mm = Math.round((h - hh) * 60);
  $('simInfo').textContent = `Percurso: ${R.s.toFixed(0)} / ${R.L.toFixed(0)} m · ${hh}h${String(mm).padStart(2, '0')} a ${R.q.kmh} km/h`;
}
/* fim: cria o rastro e mostra estatística */
function simFim(chegou) {
  const R = SIM.run; if (!R || R.fim) return; R.fim = true;
  const cel = R.cel.slice(0, R.nCel), st = simEstatistica(cel, R.q.larg), perc = R.s;
  if (R.q.rastro && cel.length) {
    pushState(); const lid = getOrCreateLayer('RASTRO_SIMULACAO', '#4f8cff');
    cel.forEach((c, i) => ents.push({ id: newId(), type: 'pline', layer: lid, pts: c.pts, closed: true, meta: { SEQ: i + 1, DIST_M: +c.s0.toFixed(1), LARGURA: R.q.larg } }));
    renderLayers(); S.dirty = true;
  }
  const h = perc / 1000 / R.q.kmh, hh = Math.floor(h), mm = Math.round((h - hh) * 60);
  log(`Simulação ${chegou ? 'concluída' : 'parada'}: percurso ${(perc / 1000).toFixed(2)} km · ${hh}h${String(mm).padStart(2, '0')} a ${R.q.kmh} km/h · área coberta ${(st.area / 1e4).toFixed(2)} ha · sobreposição ${(st.sobre / 1e4).toFixed(2)} ha (${st.area ? (100 * st.sobre / st.area).toFixed(1) : 0}%)`
    + (R.q.rastro && cel.length ? ` · ${cel.length} polígonos em RASTRO_SIMULACAO` : '') + '.', 'g');
  R.stats = st;
}
function simParar(gerar) {
  const R = SIM.run; if (!R) return;
  if (gerar && !R.fim) simFim(false);
  SIM.run = null; S.ovDirty = true; const d = document.getElementById('simPanel'); if (d) d.style.display = 'none'; S.dirty = true;
}
window.addEventListener('keydown', ev => {
  if (!SIM.run) return; const t = ev.target, emCampo = t && /INPUT|TEXTAREA|SELECT/.test(t.tagName) && t.id !== 'cmd';
  if (ev.key === 'Escape') { simParar(true); }
  else if (ev.key === ' ' && !emCampo && !(t && t.id === 'cmd' && t.value)) { ev.preventDefault(); ev.stopImmediatePropagation(); document.getElementById('simPlay').click(); }
}, true);

/* ---------------------------------------------------------- comandos e ribbon */
Object.assign(ALIASES, { 'COVERAGE': 'COVERAGE', 'COVERAGES': 'COVERAGE', 'COBERTURA': 'COVERAGE', 'COV': 'COVERAGE',
  'SIMULAR': 'SIMULAR', 'SIMULACAO': 'SIMULAR', 'TRAFEGO': 'SIMULAR', 'ANIMAR': 'SIMULAR', 'SIM': 'SIMULAR' });
if (typeof CMD_DESC !== 'undefined') { CMD_DESC.COVERAGE = 'Coverage — células de largura fixa ao longo das linhas'; CMD_DESC.SIMULAR = 'Simulação de tráfego — veículo andando sobre o trajeto com rastro'; }
{ const _stS = startTool; startTool = function (c) {
    if (c === 'COVERAGE') { try { LAST_CMD = c; } catch (_) {} tool.reset(); _simPedeSel('COVERAGE', covDialogo); return; }
    if (c === 'SIMULAR') { try { LAST_CMD = c; } catch (_) {} tool.reset(); _simPedeSel('SIMULAR', simDialogo); return; }
    return _stS.apply(this, arguments); }; }
(function () { function add() { try {
  if (document.querySelector('#ribbon .rb[data-cmd="COVERAGE"]')) return;
  const ref = document.querySelector('#ribbon .rb[data-cmd="FENCESEL"]') || document.querySelector('#ribbon .rb[data-cmd="INTERCALAR"]'); if (!ref) return;
  const cls = ref.classList.contains('sm') ? 'rb sm' : 'rb';
  ref.insertAdjacentHTML('afterend', `<div class="${cls}" data-cmd="COVERAGE" title="Coverage (COVERAGE) — células de largura fixa ao longo das linhas"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 3v18M12 3v18M19 3v18"/><path d="M3 8h18M3 13h18M3 18h18" class="a"/></svg><span>Coverage</span></div>
    <div class="${cls}" data-cmd="SIMULAR" title="Simulação de tráfego (SIMULAR) — veículo andando sobre o trajeto com rastro do implemento"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 20V8a4 4 0 018 0v8a4 4 0 008 0V4" class="a"/><path d="M17 7l3-3 3 3"/></svg><span>Simular tráfego</span></div>`);
  ref.parentElement.querySelector('[data-cmd="COVERAGE"]').onclick = () => startTool('COVERAGE');
  ref.parentElement.querySelector('[data-cmd="SIMULAR"]').onclick = () => startTool('SIMULAR');
} catch (_) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(add, 90)); else setTimeout(add, 90); })();
