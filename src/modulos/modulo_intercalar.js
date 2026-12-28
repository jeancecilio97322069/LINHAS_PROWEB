/* =====================================================================
   INTERCALAR LINHAS (comando INTERCALAR) — cria uma linha no meio de cada
   par de linhas vizinhas (ex.: MEIOSI deslocada meio espaçamento), seguindo
   a curva e o sentido de cada linha. Modos:
     meio  = ponto a ponto no meio das duas vizinhas (fica centralizada mesmo
             onde as linhas abrem/fecham)
     fixo  = offset de meio espaçamento a partir de uma das linhas
   ===================================================================== */
const ITC = { p: { modo: 'meio', bordas: false, esp: '', passo: 2 }, pend: false };
try { Object.assign(ITC.p, JSON.parse(localStorage.getItem('linhaspro_intercalar') || '{}')); } catch (_) {}

function _itAmostra(P, passo) {   // pontos a cada "passo" m + tangente/normal
  const C = [0]; for (let i = 1; i < P.length; i++) C.push(C[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const L = C[C.length - 1], n = Math.max(1, Math.round(L / passo)), out = []; let k = 0;
  for (let j = 0; j <= n; j++) {
    const s = L * j / n; while (k < P.length - 2 && C[k + 1] < s) k++;
    const seg = C[k + 1] - C[k] || 1e-9, f = (s - C[k]) / seg, a = P[k], b = P[k + 1];
    const p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    const w = Math.min(3, L / 4), s0 = Math.max(0, s - w), s1 = Math.min(L, s + w);
    const q0 = _itAt(P, C, s0), q1 = _itAt(P, C, s1), dx = q1[0] - q0[0], dy = q1[1] - q0[1], l = Math.hypot(dx, dy) || 1;
    out.push({ p, s, t: [dx / l, dy / l], n: [-dy / l, dx / l] });
  }
  return { am: out, L };
}
function _itAt(P, C, s) { let k = 0; while (k < P.length - 2 && C[k + 1] < s) k++; const seg = C[k + 1] - C[k] || 1e-9, f = Math.max(0, Math.min(1, (s - C[k]) / seg)); return [P[k][0] + (P[k + 1][0] - P[k][0]) * f, P[k][1] + (P[k + 1][1] - P[k][1]) * f]; }
function _itGrade(L, cel) {
  const g = new Map(), K = (i, j) => i + ',' + j;
  L.forEach((P, li) => { for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k];
    const i0 = Math.floor(Math.min(a[0], b[0]) / cel), i1 = Math.floor(Math.max(a[0], b[0]) / cel), j0 = Math.floor(Math.min(a[1], b[1]) / cel), j1 = Math.floor(Math.max(a[1], b[1]) / cel);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { let c = g.get(K(i, j)); if (!c) g.set(K(i, j), c = []); c.push([li, k]); } } });
  return { cel, perto(a, b) { const out = new Set(), i0 = Math.floor(Math.min(a[0], b[0]) / cel), i1 = Math.floor(Math.max(a[0], b[0]) / cel), j0 = Math.floor(Math.min(a[1], b[1]) / cel), j1 = Math.floor(Math.max(a[1], b[1]) / cel);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const c = g.get(K(i, j)); if (c) c.forEach(x => out.add(x[0] * 1e6 + x[1])); } return out; } };
}
/* distância mínima de q até as linhas (grade G) */
function _itDist(L, G, q, r) {
  let best = Infinity;
  for (const code of G.perto([q[0] - r, q[1] - r], [q[0] + r, q[1] + r])) {
    const lj = Math.floor(code / 1e6), k = code % 1e6, a = L[lj][k - 1], b = L[lj][k];
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2));
    const d = Math.hypot(a[0] + dx * t - q[0], a[1] + dy * t - q[1]); if (d < best) best = d;
  }
  return best;
}
/* o segmento p-q atravessa alguma barreira (limite de talhão / carreador)? */
function _itCruza(B, GB, p, q) {
  if (!B || !B.length) return false;
  for (const code of GB.perto(p, q)) {
    const lj = Math.floor(code / 1e6), k = code % 1e6, a = B[lj][k - 1], b = B[lj][k];
    const r1 = q[0] - p[0], r2 = q[1] - p[1], s1 = b[0] - a[0], s2 = b[1] - a[1], den = r1 * s2 - r2 * s1; if (Math.abs(den) < 1e-12) continue;
    const t = ((a[0] - p[0]) * s2 - (a[1] - p[1]) * s1) / den, u = ((a[0] - p[0]) * r2 - (a[1] - p[1]) * r1) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
  }
  return false;
}
/* raio perpendicular: linha vizinha mais próxima de cada lado */
function _itRaio(L, G, li, p, dir, maxD) {
  const q = [p[0] + dir[0] * maxD, p[1] + dir[1] * maxD]; let best = null;
  for (const code of G.perto(p, q)) {
    const lj = Math.floor(code / 1e6), k = code % 1e6; if (lj === li) continue;
    const a = L[lj][k - 1], b = L[lj][k];
    const r1 = q[0] - p[0], r2 = q[1] - p[1], s1 = b[0] - a[0], s2 = b[1] - a[1], den = r1 * s2 - r2 * s1; if (Math.abs(den) < 1e-12) continue;
    const t = ((a[0] - p[0]) * s2 - (a[1] - p[1]) * s1) / den, u = ((a[0] - p[0]) * r2 - (a[1] - p[1]) * r1) / den;
    if (t > 1e-6 && t <= 1 && u >= 0 && u <= 1 && (!best || t < best.t)) { const sl = Math.hypot(s1, s2) || 1; best = { t, d: t * maxD, lj, pt: [p[0] + r1 * t, p[1] + r2 * t], cos: Math.abs((s1 * dir[1] - s2 * dir[0]) / sl) }; }
  }
  return best;
}
function intercalarCalcular(linhas, opts) {
  opts = opts || {}; const passo = opts.passo || 2;
  const L = linhas.map(P => P.map(p => [p[0], p[1]])).filter(P => P.length >= 2);
  if (L.length < 2) throw new Error('selecione pelo menos 2 linhas');
  // espaçamento típico: distância ao vizinho mais próximo no meio das linhas
  let esp = +opts.esp || 0;
  const Gq = _itGrade(L, 25);
  if (!esp) { const ds = [];
    L.forEach((P, li) => { const { am } = _itAmostra(P, Math.max(10, passo)); am.filter((_, i) => i % 5 === 2).forEach(a => { [1, -1].forEach(sd => { const h = _itRaio(L, Gq, li, a.p, [a.n[0] * sd, a.n[1] * sd], 80); if (h) ds.push(h.d); }); }); });
    ds.sort((a, b) => a - b); esp = ds.length ? ds[Math.floor(ds.length * 0.3)] : 0; }
  if (!(esp > 0)) throw new Error('não consegui medir o espaçamento — informe no campo');
  const maxD = esp * 1.6, G = _itGrade(L, Math.max(5, esp));
  const BR = (opts.barreiras || []).map(P => P.map(p => [p[0], p[1]])).filter(P => P.length >= 2), GB = BR.length ? _itGrade(BR, Math.max(5, esp)) : null;
  // amostra cada linha e acha o vizinho de cada lado
  const ok = (h, p) => (h && h.cos > 0.94 && h.d > esp * 0.55 && h.d < esp * 1.45 && !_itCruza(BR, GB, p, h.pt)) ? h : null;   // vizinha paralela e no espaçamento (ignora estrada/talhão vizinho)
  const A = L.map((P, li) => { const r = _itAmostra(P, passo); r.am.forEach(a => { a.esq = ok(_itRaio(L, G, li, a.p, a.n, maxD), a.p); a.dir = ok(_itRaio(L, G, li, a.p, [-a.n[0], -a.n[1]], maxD), a.p); }); return r; });
  const pecas = [], feito = new Set();
  const addPeca = (pts, dono, par) => { if (pts.length < 2) return; let c = 0; for (let k = 1; k < pts.length; k++) c += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); if (c >= (opts.minLen || 5)) pecas.push({ pts, dono, par, comp: c }); };
  L.forEach((P, li) => {
    ['esq', 'dir'].forEach(lado => {
      const sd = lado === 'esq' ? 1 : -1, am = A[li].am;
      // trechos contínuos com o mesmo vizinho
      let ini = 0;
      while (ini < am.length) {
        const h0 = am[ini][lado]; if (!h0) { ini++; continue; }
        let fim = ini; while (fim + 1 < am.length && am[fim + 1][lado] && am[fim + 1][lado].lj === h0.lj) fim++;
        // tolera 1-2 amostras falhando no meio
        const lj = h0.lj, chave = Math.min(li, lj) + '_' + Math.max(li, lj) + '_' + ini;
        const dono = li < lj;   // cada par é desenhado uma vez, pela linha de menor índice
        if (dono) {
          const pts = [];
          for (let k = ini; k <= fim; k++) { const a = am[k], h = a[lado];
            if (opts.modo === 'fixo') pts.push([a.p[0] + a.n[0] * sd * esp / 2, a.p[1] + a.n[1] * sd * esp / 2]);
            else pts.push([(a.p[0] + h.pt[0]) / 2, (a.p[1] + h.pt[1]) / 2]); }
          // estica até a cabeceira: segue pela vizinha que continua além do fim da linha dona
          const estica = (noInicio) => {
            const k = noInicio ? ini : fim, a = am[k], h = a[lado], pontaDona = noInicio ? (ini === 0) : (fim === am.length - 1);
            if (!pontaDona) return;
            const B = L[lj], Bam = A[lj].am, meia = (opts.modo === 'fixo' ? esp / 2 : h.d / 2);
            let bi = 0, bd = Infinity; Bam.forEach((b, i) => { const d = Math.hypot(b.p[0] - h.pt[0], b.p[1] - h.pt[1]); if (d < bd) { bd = d; bi = i; } });
            const fimDono = noInicio ? P[0] : P[P.length - 1], t = noInicio ? [-a.t[0], -a.t[1]] : a.t;
            const passoB = (Bam[1] && Bam[0]) ? 1 : 0; if (!passoB) return;
            const sentidoB = (_mnDot(Bam[Math.min(bi + 1, Bam.length - 1)].t, t) >= 0) ? 1 : -1;
            const extra = [], ref = noInicio ? pts[0] : pts[pts.length - 1];
            const lado0 = _mnDot([ref[0] - Bam[bi].p[0], ref[1] - Bam[bi].p[1]], Bam[bi].n) >= 0 ? 1 : -1;   // lado da vizinha onde está a linha nova (fixo — não troca no meio)
            let ant = ref;
            for (let i = bi + sentidoB; i >= 0 && i < Bam.length; i += sentidoB) {
              const b = Bam[i], nb = [b.n[0] * lado0, b.n[1] * lado0];
              const m = [b.p[0] + nb[0] * meia, b.p[1] + nb[1] * meia];
              if (_mnDot([m[0] - fimDono[0], m[1] - fimDono[1]], t) <= 0) continue;           // ainda antes da ponta da dona
              const fimB = sentidoB > 0 ? B[B.length - 1] : B[0];
              // para quando passar da reta ponta-da-dona -> ponta-da-vizinha (a cabeceira)
              const e = [fimB[0] - fimDono[0], fimB[1] - fimDono[1]], cr = (m[0] - fimDono[0]) * e[1] - (m[1] - fimDono[1]) * e[0], cr0 = (b.p[0] - fimDono[0]) * e[1] - (b.p[1] - fimDono[1]) * e[0];
              if (_itCruza(BR, GB, ant, m) || _itDist(L, G, m, esp) < meia * 0.6) break;   // não passa carreador/limite nem encosta noutra linha
              extra.push(m); ant = m; if (extra.length > 2 && Math.sign(cr) !== Math.sign(cr0)) break;
              if (Math.hypot(m[0] - fimDono[0], m[1] - fimDono[1]) > esp * 20) break;
            }
            if (extra.length) { if (noInicio) pts.unshift(...extra.reverse()); else pts.push(...extra); }
          };
          if (opts.estica !== false) { estica(true); estica(false); }
          addPeca(pts, li, lj);
        }
        ini = fim + 1;
      }
      // bordas: lado sem vizinha nenhuma -> meio espaçamento pra fora
      if (opts.bordas) {
        const sem = am.filter(a => !a[lado]).length;
        if (sem > am.length * 0.8) addPeca(am.map(a => [a.p[0] + a.n[0] * sd * esp / 2, a.p[1] + a.n[1] * sd * esp / 2]), li, -1);
      }
    });
  });
  // junta pedaços da mesma "faixa" separados por falha curta e tira laços
  let out = pecas.map(pc => ({ ...pc, pts: limparLacos(pc.pts, esp * 3).pts }));
  // sobreposição (linha quebrada em 2 pedaços, vizinhas trocando no meio): mantém o pedaço mais longo e corta o repetido do menor
  out.sort((a, b) => b.comp - a.comp);
  const tol = Math.max(1, esp * 0.12), aceitos = [], Gd = new Map(), K = (i, j) => i + ',' + j, cel = Math.max(5, esp);
  const perto = q => { const i0 = Math.floor(q[0] / cel), j0 = Math.floor(q[1] / cel);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) { const c = Gd.get(K(i, j)); if (!c) continue;
      for (const [a, b] of c) { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2));
        if (Math.hypot(a[0] + dx * t - q[0], a[1] + dy * t - q[1]) < tol) return true; } } return false; };
  const registra = P => { for (let k = 1; k < P.length; k++) { const a = P[k - 1], b = P[k], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / cel));
    for (let q = 0; q <= n; q++) { const x = a[0] + (b[0] - a[0]) * q / n, y = a[1] + (b[1] - a[1]) * q / n, key = K(Math.floor(x / cel), Math.floor(y / cel)); let c = Gd.get(key); if (!c) Gd.set(key, c = []); c.push([a, b]); } } };
  for (const pc of out) {
    let run = [];
    const fecha = () => { if (run.length >= 2) { let c = 0; for (let k = 1; k < run.length; k++) c += Math.hypot(run[k][0] - run[k - 1][0], run[k][1] - run[k - 1][1]); if (c >= (opts.minLen || 5)) aceitos.push({ ...pc, pts: run, comp: c }); } run = []; };
    pc.pts.forEach(q => { if (perto(q)) fecha(); else run.push(q); }); fecha();
    aceitos.filter(a => a.dono === pc.dono && a.par === pc.par).forEach(a => { if (!a._reg) { registra(a.pts); a._reg = true; } });
  }
  aceitos.forEach(a => delete a._reg);
  // tira "toquinhos" onde uma linha só encosta na outra (ponta de linha chegando numa linha que cruza o talhão)
  const compL = L.map(P => { let c = 0; for (let k = 1; k < P.length; k++) c += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); return c; });
  const fin0 = aceitos.filter(a => a.par < 0 || !(a.comp < 2.5 * esp && a.comp < 0.25 * Math.min(compL[a.dono], compL[a.par])));
  // limpeza final: corta onde a linha nova encosta numa linha existente, faz degrau/quina ou atravessa carreador/limite
  const comp = P => { let c = 0; for (let k = 1; k < P.length; k++) c += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); return c; };
  const dmin = esp * 0.2, final = []; let cortes = 0;
  fin0.forEach(pc => {
    const P = pc.pts, ruim = P.map(q => _itDist(L, G, q, esp) < dmin), quebra = new Array(P.length).fill(false);
    for (let k = 1; k < P.length - 1; k++) {   // quina > 35° (degrau)
      const a = P[k - 1], b = P[k], c = P[k + 1], v1 = [b[0] - a[0], b[1] - a[1]], v2 = [c[0] - b[0], c[1] - b[1]], n1 = Math.hypot(...v1), n2 = Math.hypot(...v2);
      if (n1 > 0.05 && n2 > 0.05 && (v1[0] * v2[0] + v1[1] * v2[1]) / n1 / n2 < Math.cos(35 * Math.PI / 180)) quebra[k] = true; }
    const runs = []; let run = [];
    for (let k = 0; k < P.length; k++) {
      if (ruim[k]) { if (run.length) runs.push(run); run = []; continue; }
      if (run.length && _itCruza(BR, GB, run[run.length - 1], P[k])) { runs.push(run); run = []; }
      run.push(P[k]); if (quebra[k]) { runs.push(run); run = [P[k]]; }
    }
    if (run.length) runs.push(run);
    const inteira = runs.length === 1 && runs[0].length === P.length;
    if (inteira) { final.push(pc); return; }
    cortes++;
    // do lado do carreador onde está a linha dona; pedaços curtos que sobraram do corte saem
    const dono = L[pc.dono];
    runs.forEach(R => { if (R.length < 2) return; const c = comp(R); if (c < Math.max(2 * esp, 15)) return;
      if (BR.length) { const m = R[Math.floor(R.length / 2)]; let bd = Infinity, bq = null; dono.forEach(q => { const d = Math.hypot(q[0] - m[0], q[1] - m[1]); if (d < bd) { bd = d; bq = q; } }); if (bq && _itCruza(BR, GB, m, bq)) return; }
      final.push({ ...pc, pts: R, comp: c }); });
  });
  return { pecas: final, esp, n: L.length, toquinhos: aceitos.length - fin0.length, cortes };
}

/* ---------------------------------------------------------- comando */
function _itOpcoesLimite(camsSel, outrasSel) {
  const usadas = new Set(ents.filter(e => e.pts && e.pts.length >= 2).map(e => e.layer)), salvo = ITC.p.lim;
  const ls = (typeof layers !== 'undefined' ? layers : []).filter(l => usadas.has(l.id) && !camsSel.includes(l.id));
  let auto = ls.find(l => String(l.id) === String(salvo)) || ls.find(l => /TALH|CONTORN|LIMITE|CARREAD|PERIM|BORDA|ESTRADA|GLEBA|AREA/i.test(l.name || '')) || ls.find(l => (outrasSel || []).some(o => String(o) === String(l.id)) && ents.filter(e => e.layer === l.id).length <= 30);
  return '<option value="">(nenhum)</option>' + ls.map(l => `<option value="${_dclEsc(String(l.id))}" ${auto && auto.id === l.id ? 'selected' : ''}>${_dclEsc(l.name || String(l.id))}</option>`).join('');
}
function _itBarreiras(limId, sel) {
  if (!limId) return [];
  const ids = new Set(sel.map(e => e.id));
  return ents.filter(e => String(e.layer) === String(limId) && !ids.has(e.id) && e.pts && e.pts.length >= 2)
    .map(e => { const P = e.type === 'spline' ? smoothCatmull(e.pts) : e.pts.map(p => [p[0], p[1]]); if (e.closed) P.push(P[0]); return P; });
}
function _itSel() { return ents.filter(e => selection.has(e.id) && e.pts && e.pts.length >= 2 && !e.closed && ['pline', 'line', 'spline'].includes(e.type)); }
function itStart() {
  const sel = _itSel();
  if (sel.length >= 2) { itDialogo(sel); return; }
  ITC.pend = true; selection.clear(); fsStart();
  setPrompt('INTERCALAR · Risque a cerca sobre as linhas (ou Esc e selecione por janela) · Enter confirma:');
  log('> INTERCALAR: risque uma cerca atravessando as linhas e dê Enter (ou selecione antes / escolha a camada no diálogo).', 'p');
}
{ const _fe = _fsExec; _fsExec = function (tirar) { const r = _fe.apply(this, arguments); if (ITC.pend) { ITC.pend = false; const sel = _itSel(); if (sel.length >= 2) setTimeout(() => itDialogo(sel), 0); else log('INTERCALAR: a cerca pegou menos de 2 linhas.', 'e'); } return r; }; }
function itDialogo(sel) {
  const p = ITC.p, cont = new Map(); sel.forEach(e => cont.set(e.layer, (cont.get(e.layer) || 0) + 1));
  const cams = [...cont.keys()].sort((a, b) => cont.get(b) - cont.get(a));   // camada com mais linhas primeiro
  modalHTML(`<h3>Intercalar linhas (linha no meio)</h3>
    <div style="font-size:11px;color:var(--ink-dim);line-height:1.5">${sel.length} linha(s). Cria uma linha nova no meio de cada par de linhas vizinhas, seguindo a curva e o sentido delas — como uma MEIOSI deslocada meio espaçamento.</div>
    ${cams.length > 1 ? `<label>Linhas de origem (a cerca pegou ${cams.length} camadas)<select id="it_org">${cams.map(c => `<option value="${_dclEsc(String(c))}">${_dclEsc(LB(c).name || String(c))} (${cont.get(c)})</option>`).join('')}<option value="*">todas as selecionadas</option></select></label>` : ''}
    <label>Camada das linhas novas<input id="it_cam" value="${_dclEsc((LB(cams[0]).name || 'LINHAS') + '_INTERCALADA')}"></label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
      <label style="margin:0">Espaçamento entre as linhas (m)<input type="number" id="it_esp" step="0.01" min="0" value="${p.esp}" placeholder="automático"></label>
      <label style="margin:0">Posição<select id="it_modo"><option value="meio" ${p.modo === 'meio' ? 'selected' : ''}>No meio das vizinhas (ponto a ponto)</option><option value="fixo" ${p.modo === 'fixo' ? 'selected' : ''}>Meio espaçamento fixo</option></select></label>
    </div>
    <label>Limite que as linhas não podem atravessar (talhão / carreador)<select id="it_lim">${_itOpcoesLimite([cams[0]], cams.slice(1))}</select></label>
    <label style="display:flex;gap:6px;align-items:center;margin-top:8px"><input type="checkbox" id="it_bord" style="width:auto" ${p.bordas ? 'checked' : ''}> Também do lado de fora das linhas das bordas (meio espaçamento)</label>
    <div id="it_msg" style="font-size:11px;margin-top:6px"></div>
    <div class="row"><button class="cancel" id="it_x">Cancelar</button><button class="ok" id="it_ok">Criar linhas</button></div>`);
  const $ = id => document.getElementById(id);
  $('it_x').onclick = () => closeModal();
  if ($('it_org')) $('it_org').onchange = () => { const v = $('it_org').value; if (v !== '*') { $('it_cam').value = (LB(cams.find(c => String(c) === v)).name || 'LINHAS') + '_INTERCALADA'; $('it_lim').innerHTML = _itOpcoesLimite([cams.find(c => String(c) === v)], cams.filter(c => String(c) !== v)); } };
  $('it_ok').onclick = () => {
    const org = $('it_org') ? $('it_org').value : '*', limId = $('it_lim').value;
    sel = sel.filter(e => org === '*' || String(e.layer) === org);
    if (sel.length < 2) { $('it_msg').innerHTML = '<span style="color:#f66">menos de 2 linhas nessa camada</span>'; return; } const q = { lim: limId, modo: $('it_modo').value, bordas: $('it_bord').checked, esp: parseFloat(String($('it_esp').value).replace(',', '.')) || '', passo: 2 };
    ITC.p = q; try { localStorage.setItem('linhaspro_intercalar', JSON.stringify(q)); } catch (_) {}
    $('it_msg').textContent = 'Calculando…';
    setTimeout(() => {
      let r; const t0 = performance.now();
      try { r = intercalarCalcular(sel.map(e => e.type === 'spline' ? smoothCatmull(e.pts) : e.pts), { modo: q.modo, bordas: q.bordas, esp: q.esp, passo: 2, barreiras: _itBarreiras(limId, sel) }); }
      catch (err) { $('it_msg').innerHTML = '<span style="color:#f66">' + _dclEsc(err.message) + '</span>'; return; }
      pushState();
      const lid = getOrCreateLayer(($('it_cam').value || 'LINHAS_INTERCALADA').trim(), '#ff9f43');
      let km = 0;
      r.pecas.forEach(pc => { const o = sel[pc.dono], e = { id: newId(), type: 'pline', layer: lid, pts: pc.pts, closed: false };
        if (o.cft) e.cft = { ...o.cft }; if (o.meta) e.meta = JSON.parse(JSON.stringify(o.meta)); ents.push(e); km += pc.comp; });
      selection.clear(); if (typeof _bbReset === 'function') _bbReset(); renderLayers(); if (typeof updateProps === 'function') updateProps(); S.dirty = true; closeModal();
      log(`Intercalar: ${r.pecas.length} linha(s) nova(s) entre ${r.n} linhas · espaçamento ${r.esp.toFixed(2)} m (novas a ${(r.esp / 2).toFixed(2)} m) · ${(km / 1000).toFixed(2)} km · ${((performance.now() - t0) / 1000).toFixed(1)} s.`, 'g');
    }, 20);
  };
}
Object.assign(ALIASES, { 'INTERCALAR': 'INTERCALAR', 'MEIOLINHA': 'INTERCALAR', 'LINHAMEIO': 'INTERCALAR', 'ENTRELINHAS': 'INTERCALAR', 'ITC': 'INTERCALAR' });
if (typeof CMD_DESC !== 'undefined') CMD_DESC.INTERCALAR = 'Intercalar linhas — cria uma linha no meio de cada par de vizinhas';
{ const _stI = startTool; startTool = function (c) { if (c === 'INTERCALAR') { try { LAST_CMD = c; } catch (_) {} tool.reset(); itStart(); return; } return _stI.apply(this, arguments); }; }
(function () { function add() { try {
  const ref = document.querySelector('#ribbon .rb[data-cmd="MANOBRA"]') || document.querySelector('#ribbon .rb[data-cmd="LIMPAR"]');
  if (ref && !document.querySelector('#ribbon .rb[data-cmd="INTERCALAR"]')) {
    const cls = ref.classList.contains('sm') ? 'rb sm' : 'rb';
    ref.insertAdjacentHTML('afterend', `<div class="${cls}" data-cmd="INTERCALAR" title="Intercalar linhas (INTERCALAR) — linha nova no meio de cada par de linhas vizinhas"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 6c5 0 9 4 16 4M4 18c5 0 9-4 16-4"/><path d="M4 12c5 0 9 0 16 0" class="a" stroke-dasharray="3 2"/></svg><span>Intercalar linhas</span></div>`);
    ref.nextElementSibling.onclick = () => startTool('INTERCALAR');
  } } catch (_) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else setTimeout(add, 0); })();
/* ribbon: a coluna do Aparar só cabe 3 botões -> Limpar/Manobra/Intercalar numa coluna nova e Cerca noutra */
(function () { function arruma() { try {
  if (document.getElementById('rbColAgro2')) return;
  const pega = c => document.querySelector('#ribbon .rb[data-cmd="' + c + '"]');
  const g1 = ['LIMPAR', 'MANOBRA', 'INTERCALAR'].map(pega).filter(Boolean), g2 = ['FENCESEL'].map(pega).filter(Boolean);
  if (!g1.length) return;
  const col0 = pega('TRIM') ? pega('TRIM').parentElement : g1[0].parentElement;
  const nc = id => { const d = document.createElement('div'); d.className = col0.className || 'rb-col'; d.id = id; return d; };
  const c1 = nc('rbColAgro2'), c2 = nc('rbColAgro3');
  col0.parentNode.insertBefore(c1, col0.nextSibling); c1.parentNode.insertBefore(c2, c1.nextSibling);
  g1.forEach(b => c1.appendChild(b)); g2.forEach(b => c2.appendChild(b));
} catch (_) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(arruma, 30)); else setTimeout(arruma, 30); })();
