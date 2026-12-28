/* =====================================================================
   MANOBRA DE CABECEIRA (comando MANOBRA) — igual ao "Criar manobra mínima"
   do AgroCAD: liga as linhas selecionadas num trajeto único, com a manobra
   em cada cabeceira tangente às duas linhas (biarco de tangentes iguais):
   pontas alinhadas = meia-volta de raio = espaçamento·passo/2; pontas
   desencontradas = curva longa + curva curta até a ponta da próxima linha.
   ===================================================================== */
const MNB = { p: { passo: 1, substituir: true, raioMin: 0, passoArco: 0.35 }, pend: false, st: null };
try { Object.assign(MNB.p, JSON.parse(localStorage.getItem('linhaspro_manobra') || '{}')); } catch (_) {}

function _mnU(v) { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; }
const _mnDot = (a, b) => a[0] * b[0] + a[1] * b[1];
/* direção na ponta olhando ~3 m pra trás (não deixa o último vértice torto desviar a manobra) */
function _mnDirPonta(P, fim) {
  const n = P.length, o = fim ? P[n - 1] : P[0]; let acc = 0, q = null;
  for (let k = 1; k < n; k++) { const a = fim ? P[n - k] : P[k - 1], b = fim ? P[n - 1 - k] : P[k]; acc += Math.hypot(b[0] - a[0], b[1] - a[1]); q = b; if (acc >= 3) break; }
  return _mnU([o[0] - q[0], o[1] - q[1]]);   // sentido "saindo" pela ponta
}
/* arco tangente a T em P que passa por Q, discretizado; devolve pontos (sem P) */
function _mnArco(P, T, Q, passo) {
  const w = [Q[0] - P[0], Q[1] - P[1]], n = [-T[1], T[0]], wn = _mnDot(w, n), ww = _mnDot(w, w);
  if (Math.abs(wn) < 1e-9 * Math.max(1, ww)) return { pts: [Q], r: Infinity };          // reto
  const r = ww / (2 * wn), C = [P[0] + n[0] * r, P[1] + n[1] * r];
  const a0 = Math.atan2(P[1] - C[1], P[0] - C[0]), a1 = Math.atan2(Q[1] - C[1], Q[0] - C[0]);
  let da = a1 - a0; if (r > 0) { while (da <= 0) da += 2 * Math.PI; } else { while (da >= 0) da -= 2 * Math.PI; }
  const R = Math.abs(r), nseg = Math.max(2, Math.ceil(Math.abs(da) * R / passo)), out = [];
  for (let i = 1; i <= nseg; i++) { const a = a0 + da * i / nseg; out.push([C[0] + R * Math.cos(a), C[1] + R * Math.sin(a)]); }
  out[out.length - 1] = [Q[0], Q[1]];
  return { pts: out, r: R };
}
/* biarco de tangentes iguais entre P1 (sentido T1) e P2 (sentido T2) */
function manobraBiarco(P1, T1, P2, T2, passo) {
  const v = [P2[0] - P1[0], P2[1] - P1[1]], t = [T1[0] + T2[0], T1[1] + T2[1]], den = 2 * (1 - _mnDot(T1, T2));
  let d;
  if (den < 1e-9) d = Math.hypot(v[0], v[1]) / 2; else { const vt = _mnDot(v, t); d = (-vt + Math.sqrt(vt * vt + den * _mnDot(v, v))) / den; }
  const J = [(P1[0] + d * T1[0] + P2[0] - d * T2[0]) / 2, (P1[1] + d * T1[1] + P2[1] - d * T2[1]) / 2];
  const a1 = _mnArco(P1, T1, J, passo), a2 = _mnArco(P2, [-T2[0], -T2[1]], J, passo);    // 2º arco calculado de trás pra frente
  const volta = a2.pts.slice(0, -1).reverse().concat([[P2[0], P2[1]]]);
  return { pts: a1.pts.concat(volta), r1: a1.r, r2: a2.r, rmin: Math.min(a1.r, a2.r) };
}
/* ordena as linhas lado a lado e monta o trajeto */
function manobraCalcular(linhas, opts) {
  opts = opts || {}; const passo = Math.max(1, Math.round(opts.passo || 1)), pa = opts.passoArco || 0.35;
  let L = linhas.map((pts, i) => ({ i, pts: pts.map(p => [p[0], p[1]]) })).filter(l => l.pts.length >= 2);
  if (L.length < 2) throw new Error('selecione pelo menos 2 linhas');
  const comp = P => { let s = 0; for (let k = 1; k < P.length; k++) s += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); return s; };
  const ref = L.reduce((a, b) => comp(b.pts) > comp(a.pts) ? b : a), D = _mnU([ref.pts[ref.pts.length - 1][0] - ref.pts[0][0], ref.pts[ref.pts.length - 1][1] - ref.pts[0][1]]), N = [-D[1], D[0]];
  L.forEach(l => { const P = l.pts, d = _mnU([P[P.length - 1][0] - P[0][0], P[P.length - 1][1] - P[0][1]]); if (_mnDot(d, D) < 0) l.pts = P.slice().reverse();
    let s = 0; l.pts.forEach(p => s += _mnDot(p, N)); l.off = s / l.pts.length; });
  L.sort((a, b) => a.off - b.off);
  // espaçamento típico (mediana) e linhas no mesmo "trilho"
  const gaps = []; for (let k = 1; k < L.length; k++) gaps.push(L[k].off - L[k - 1].off);
  const gs = gaps.slice().sort((a, b) => a - b), esp = gs[gs.length >> 1] || 0;
  const juntas = gaps.filter(g => g < esp * 0.3).length;
  // linha e ponta de início
  let iniLinha = 0, iniFim = false;   // false = começa pela ponta "inicial" (sentido D)
  if (opts.inicio) {
    const q = opts.inicio, cand = [[0, false], [0, true], [L.length - 1, false], [L.length - 1, true]];
    let best = Infinity; cand.forEach(([li, fim]) => { const P = L[li].pts, e = fim ? P[P.length - 1] : P[0], d = Math.hypot(e[0] - q[0], e[1] - q[1]); if (d < best) { best = d; iniLinha = li; iniFim = fim; } });
  }
  let ordem = []; for (let k = 0; k < L.length; k += passo) ordem.push(L[k]);
  if (iniLinha !== 0) { ordem = []; for (let k = L.length - 1; k >= 0; k -= passo) ordem.push(L[k]); }
  // percorre alternando o sentido
  const out = [], voltas = []; let sentidoFim = iniFim;    // sentidoFim=true: entra pela ponta final e anda contra D
  ordem.forEach((l, j) => {
    const P = sentidoFim ? l.pts.slice().reverse() : l.pts;
    if (j > 0) {
      const ant = out[out.length - 1], prev = ordem[j - 1], Pp = (!sentidoFim) ? prev.pts.slice().reverse() : prev.pts;  // como a anterior foi percorrida
      const T1 = _mnDirPonta(Pp, true), T2 = [-_mnDirPonta(P, false)[0], -_mnDirPonta(P, false)[1]];
      const b = manobraBiarco(ant, T1, P[0], T2, pa);
      voltas.push({ de: j - 1, para: j, rmin: b.rmin, r1: b.r1, r2: b.r2, ini: out.length - 1, n: b.pts.length });
      b.pts.forEach(p => out.push(p));
      for (let k = 1; k < P.length; k++) out.push([P[k][0], P[k][1]]);
    } else P.forEach(p => out.push([p[0], p[1]]));
    sentidoFim = !sentidoFim;
  });
  return { pts: out, voltas, esp, nLinhas: ordem.length, nTotal: L.length, juntas, usadas: ordem.map(l => l.i), comp: comp(out) };
}

/* ---------------------------------------------------------- comando */
function _mnLinhasSel() { return ents.filter(e => selection.has(e.id) && e.pts && e.pts.length >= 2 && !e.closed && ['pline', 'line', 'spline'].includes(e.type)); }
function mnStart() {
  const sel = _mnLinhasSel();
  if (sel.length >= 2) { mnDialogo(sel); return; }
  MNB.pend = true; selection.clear(); fsStart();
  setPrompt('MANOBRA · Risque a cerca sobre as linhas (clique os pontos) · Enter confirma:');
  log('> MANOBRA: risque uma cerca atravessando as linhas e dê Enter (ou selecione antes e rode MANOBRA).', 'p');
}
{ const _fe = _fsExec; _fsExec = function (tirar) { const r = _fe.apply(this, arguments); if (MNB.pend) { MNB.pend = false; const sel = _mnLinhasSel(); if (sel.length >= 2) setTimeout(() => mnDialogo(sel), 0); else log('MANOBRA: a cerca pegou menos de 2 linhas.', 'e'); } return r; }; }
function mnDialogo(sel) {
  const p = MNB.p;
  modalHTML(`<h3>Manobra de cabeceira</h3>
    <div style="font-size:11px;color:var(--ink-dim);line-height:1.5">${sel.length} linha(s) selecionada(s). Liga as linhas num trajeto único com a manobra em cada cabeceira, tangente às duas linhas (igual ao "manobra mínima" do AgroCAD).</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px">
      <label style="margin:0">Passo entre linhas da operação<input type="number" id="mn_passo" min="1" step="1" value="${p.passo}"></label>
      <label style="margin:0">Raio mínimo da máquina (m) <span style="color:var(--ink-dim)">— alerta</span><input type="number" id="mn_rmin" min="0" step="0.5" value="${p.raioMin || ''}" placeholder="opcional"></label>
    </div>
    <div style="font-size:10.5px;color:var(--ink-dim);margin-top:3px">Passo 1 = linha vizinha; 2 = pula uma (usa 1 a cada 2 linhas); e assim por diante.</div>
    <label style="display:flex;gap:6px;align-items:center;margin-top:8px"><input type="checkbox" id="mn_sub" style="width:auto" ${p.substituir ? 'checked' : ''}> Substituir as linhas originais pelo trajeto (desfaz com Ctrl+Z)</label>
    <div class="row"><button class="cancel" id="mn_x">Cancelar</button><button class="ok" id="mn_ok">Continuar</button></div>`);
  const $ = id => document.getElementById(id);
  $('mn_x').onclick = () => { closeModal(); };
  $('mn_ok').onclick = () => {
    MNB.p = Object.assign({}, p, { passo: Math.max(1, parseInt($('mn_passo').value, 10) || 1), raioMin: parseFloat(String($('mn_rmin').value).replace(',', '.')) || 0, substituir: $('mn_sub').checked });
    try { localStorage.setItem('linhaspro_manobra', JSON.stringify(MNB.p)); } catch (_) {}
    closeModal();
    const ids = sel.map(e => e.id);
    setTimeout(() => {   // fora do clique do botão, pra ele não virar o clique de início
      tool.reset(); tool.name = 'manobra'; MNB.st = { ids };
      ids.forEach(id => selection.add(id)); S.dirty = true;
      setPrompt('MANOBRA · Clique perto da ponta onde a máquina ENTRA (numa das linhas das bordas) · Enter = automático:');
    }, 60);
  };
}
function mnExecutar(inicio) {
  const st = MNB.st; MNB.st = null; tool.reset();
  const alvo = st.ids.map(id => ents.find(e => e.id === id)).filter(Boolean);
  const linhas = alvo.map(e => e.type === 'spline' ? smoothCatmull(e.pts) : e.pts);
  let r; try { r = manobraCalcular(linhas, { passo: MNB.p.passo, inicio, passoArco: MNB.p.passoArco }); } catch (err) { log('MANOBRA: ' + err.message, 'e'); return; }
  pushState();
  const base = alvo[0], novo = { id: newId(), type: 'pline', pts: r.pts, closed: false };
  if (MNB.p.substituir) { novo.layer = base.layer; if (base.color) novo.color = base.color; if (base.lw) novo.lw = base.lw; const usadas = new Set(r.usadas.map(i => alvo[i].id)); ents = ents.filter(e => !usadas.has(e.id)); }
  else novo.layer = getOrCreateLayer('MANOBRA_CABECEIRA', '#ff9f43');
  if (base.cft) novo.cft = { ...base.cft };
  novo.meta = { TIPO: 'MANOBRA', PASSO: MNB.p.passo, LINHAS: r.nLinhas, COMPR_M: +r.comp.toFixed(1) };
  ents.push(novo);
  let apert = 0;
  if (MNB.p.raioMin > 0) {
    const lid = getOrCreateLayer('MANOBRA_ALERTA', '#ff2d55'); ents = ents.filter(e => e.layer !== lid);
    r.voltas.forEach(v => { if (v.rmin < MNB.p.raioMin - 1e-6) { apert++; ents.push({ id: newId(), type: 'pline', layer: lid, lw: 4, pts: r.pts.slice(v.ini, v.ini + v.n + 1), meta: { RAIO_MIN: +v.rmin.toFixed(2) } }); } });
  }
  selection.clear(); selection.add(novo.id); if (typeof _bbReset === 'function') _bbReset(); renderLayers(); if (typeof updateProps === 'function') updateProps(); S.dirty = true;
  const rmin = r.voltas.length ? Math.min(...r.voltas.map(v => v.rmin)) : 0;
  log(`Manobra: ${r.nLinhas} linha(s) ligadas em 1 trajeto de ${(r.comp / 1000).toFixed(2)} km · ${r.voltas.length} manobra(s) · espaçamento ${r.esp.toFixed(2)} m · menor raio ${rmin.toFixed(1)} m`
    + (MNB.p.passo > 1 ? ` · passo ${MNB.p.passo} (${r.nTotal - r.nLinhas} linha(s) ficaram de fora)` : '')
    + (MNB.p.raioMin > 0 ? (apert ? ` · ⚠ ${apert} manobra(s) mais fechadas que ${MNB.p.raioMin} m marcadas em MANOBRA_ALERTA` : ` · todas com raio ≥ ${MNB.p.raioMin} m`) : '')
    + (r.juntas ? ` · atenção: ${r.juntas} par(es) de linhas no mesmo trilho` : '') + '.', apert || r.juntas ? 'e' : 'g');
}
/* ganchos: clique / Enter / botão direito / prévia */
{ const _op = edOnPick; edOnPick = function (p) { if (tool.name === 'manobra' && MNB.st) { mnExecutar([p[0], p[1]]); return true; } return _op(p); }; }
{ const _ee = edEnter; edEnter = function (v) { if (tool.name === 'manobra' && MNB.st) { if (!String(v || '').trim()) mnExecutar(null); return true; } return _ee(v); }; }
window.addEventListener('keydown', ev => { if (ev.target && ev.target.id === 'cmd' && ev.key === 'Enter' && tool.name === 'manobra' && MNB.st) { ev.preventDefault(); ev.stopImmediatePropagation(); ev.target.value = ''; mnExecutar(null); } }, true);
{ const _rc = edRightClick; edRightClick = function () { if (tool.name === 'manobra' && MNB.st) { mnExecutar(null); return true; } return _rc(); }; }
{ const _dro = edDrawOverlay; edDrawOverlay = function () {
    try { _dro(); } catch (_) {}
    if (tool.name !== 'manobra' || !MNB.st) return;
    try {
      const alvo = MNB.st.ids.map(id => ents.find(e => e.id === id)).filter(Boolean);
      if (!MNB.st.prev || MNB.st.prevAt !== JSON.stringify(effPoint().map(v => Math.round(v)))) {
        const ep = effPoint(); MNB.st.prevAt = JSON.stringify(ep.map(v => Math.round(v)));
        MNB.st.prev = manobraCalcular(alvo.map(e => e.type === 'spline' ? smoothCatmull(e.pts) : e.pts), { passo: MNB.p.passo, inicio: ep, passoArco: 1 }).pts;
      }
      const P = MNB.st.prev; ctx.save(); ctx.strokeStyle = 'rgba(255,159,67,.9)'; ctx.lineWidth = 1.8; ctx.setLineDash([6, 4]); ctx.beginPath();
      P.forEach((q, i) => { const x = w2sx(q[0]), y = w2sy(q[1]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#37d67a'; ctx.beginPath(); ctx.arc(w2sx(P[0][0]), w2sy(P[0][1]), 6, 0, 7); ctx.fill(); ctx.restore();
    } catch (_) {}
  }; }

Object.assign(ALIASES, { 'MANOBRA': 'MANOBRA', 'MANOBRAS': 'MANOBRA', 'CABECEIRA': 'MANOBRA', 'MANMIN': 'MANOBRA', 'MN': 'MANOBRA' });
if (typeof CMD_DESC !== 'undefined') CMD_DESC.MANOBRA = 'Manobra de cabeceira — liga as linhas num trajeto único (manobra mínima)';
{ const _stN = startTool; startTool = function (c) { if (c === 'MANOBRA') { try { LAST_CMD = c; } catch (_) {} mnStart(); return; } return _stN.apply(this, arguments); }; }
(function () { function add() { try {
  const ref = document.querySelector('#ribbon .rb[data-cmd="LIMPAR"]') || document.querySelector('#ribbon .rb[data-cmd="EXTEND"]');
  if (ref && !document.querySelector('#ribbon .rb[data-cmd="MANOBRA"]')) {
    const cls = ref.classList.contains('sm') ? 'rb sm' : 'rb';
    ref.insertAdjacentHTML('afterend', `<div class="${cls}" data-cmd="MANOBRA" title="Manobra de cabeceira (MANOBRA) — liga as linhas num trajeto único com a manobra mínima em cada cabeceira"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 5h12a3 3 0 010 6H8a3 3 0 000 6h12" class="a"/></svg><span>Manobra cabeceira</span></div>`);
    ref.nextElementSibling.onclick = () => startTool('MANOBRA');
  } } catch (_) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else setTimeout(add, 0); })();
