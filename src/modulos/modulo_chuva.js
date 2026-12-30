/* =====================================================================
   CHUVA ANIMADA (CHUVA) — enxurrada simulada sobre o MDT
   Partículas de "água" caem sobre o MDT ativo e escorrem morro abaixo
   (direção de maior declive), deixando rastro. Mostra por onde a água
   corre, onde concentra (talvegues) e onde empoça (depressões).
   Só usa o MDT: serve pra planejar terraços, canais e sentido das linhas.
   É visualização de direção/concentração — não calcula vazão nem volume.
   ===================================================================== */
const _chvHex = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); const v = m ? parseInt(m[1], 16) : 0x2a7bff; return [v >> 16, (v >> 8) & 255, v & 255]; };
const chvVisivel = i => !(CHV.p.ocultas || [])[i];
const _chvRgbHex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
const CHV = {
  p: { dens: 1, vel: 1, rastro: 0.6, suav: 0, poca: true, cor: 'decl', soPoligono: true, cores: null, corPoca: '#2a7bff', ocultas: [] },
  run: null
};
try { Object.assign(CHV.p, JSON.parse(localStorage.getItem('linhaspro_chuva2') || '{}')); } catch (_) {}
// classes de relevo (Embrapa) em % de declividade
const CHV_CLASSES = [
  { ate: 3, cor: [120, 200, 255], nome: '0–3% plano' },
  { ate: 8, cor: [60, 230, 200], nome: '3–8% suave ondulado' },
  { ate: 13, cor: [255, 230, 70], nome: '8–13% moderadamente ondulado' },
  { ate: 20, cor: [255, 150, 40], nome: '13–20% ondulado' },
  { ate: 1e9, cor: [255, 60, 60], nome: '> 20% forte ondulado' }
];
if (Array.isArray(CHV.p.cores)) CHV.p.cores.forEach((h, i) => { if (CHV_CLASSES[i] && h) CHV_CLASSES[i].cor = _chvHex(h); });

/* ---------------------------------------------------------- campo de escoamento */
function _chvSuaviza(E, w, h, ok, passes) {
  let A = E;
  for (let p = 0; p < passes; p++) {
    const B = new Float32Array(w * h);
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const i = r * w + c; if (!ok[i]) { B[i] = A[i]; continue; }
      let s = 0, n = 0;
      for (let dr = -1; dr <= 1; dr++) { const rr = r + dr; if (rr < 0 || rr >= h) continue;
        for (let dc = -1; dc <= 1; dc++) { const cc = c + dc; if (cc < 0 || cc >= w) continue; const j = rr * w + cc; if (ok[j]) { s += A[j]; n++; } } }
      B[i] = s / n;
    }
    A = B;
  }
  return A;
}
/* Campo de escoamento igual ao do Fluxo Strahler: o MDT é preenchido (Priority-Flood) pra água sempre ter
   saída, e cada célula aponta pra onde a água vai de fato — inclusive correndo ao longo de terraços e canais
   quase planos. Devolve, por pixel, a direção (em pixels por metro andado), a declividade (m/m) e a
   profundidade de preenchimento (onde a água empoça). MDT grande é reduzido pra no máx. ~4 milhões de células. */
function chvCampo(r, suav) {
  let w = r.rw, h = r.rh, E0 = r.elev; const nd = r.nodata;
  const fator = Math.max(1, Math.ceil(Math.sqrt(w * h / 4e6)));
  if (fator > 1) {   // média dos pixels válidos em blocos fator×fator
    const w2 = Math.ceil(w / fator), h2 = Math.ceil(h / fator), Z = new Float32Array(w2 * h2).fill(nd);
    for (let r2 = 0; r2 < h2; r2++) for (let c2 = 0; c2 < w2; c2++) { let sm = 0, k = 0;
      for (let rr = r2 * fator; rr < Math.min(h, (r2 + 1) * fator); rr++) for (let cc = c2 * fator; cc < Math.min(w, (c2 + 1) * fator); cc++) { const v = E0[rr * w + cc]; if (v !== nd && isFinite(v) && v > -1e30) { sm += v; k++; } }
      if (k) Z[r2 * w2 + c2] = sm / k; }
    E0 = Z; w = w2; h = h2;
  }
  const n = w * h, ok = new Uint8Array(n); for (let i = 0; i < n; i++) { const v = E0[i]; ok[i] = (v !== nd && isFinite(v) && v > -1e30) ? 1 : 0; }
  const E = _chvSuaviza(E0, w, h, ok, suav);
  const C = r.cantos, uc = [(C.ne[0] - C.nw[0]) / w, (C.ne[1] - C.nw[1]) / w], ur = [(C.sw[0] - C.nw[0]) / h, (C.sw[1] - C.nw[1]) / h];
  const pc = Math.hypot(...uc), pr = Math.hypot(...ur);
  // --- Priority-Flood com epsilon (Barnes 2014): Ez = MDT preenchido que sempre escoa até a borda
  const DR = [-1, -1, 0, 1, 1, 1, 0, -1], DC = [0, 1, 1, 1, 0, -1, -1, -1], eps = 1e-4;
  const Ez = new Float32Array(E), fechado = new Uint8Array(n), rcv = new Uint8Array(n).fill(8);
  let heap = new Int32Array(1 << 16), hs = 0;
  const hPush = x => { if (hs === heap.length) { const nh = new Int32Array(heap.length * 2); nh.set(heap); heap = nh; } let j = hs++; const zx = Ez[x]; while (j > 0) { const pj = (j - 1) >> 1; if (Ez[heap[pj]] <= zx) break; heap[j] = heap[pj]; j = pj; } heap[j] = x; };
  const hPop = () => { const top = heap[0], last = heap[--hs]; if (hs > 0) { let j = 0; const zl = Ez[last]; for (;;) { const a = 2 * j + 1; if (a >= hs) break; const b = a + 1, m = (b < hs && Ez[heap[b]] < Ez[heap[a]]) ? b : a; if (Ez[heap[m]] >= zl) break; heap[j] = heap[m]; j = m; } heap[j] = last; } return top; };
  let fila = new Int32Array(1 << 16), fi = 0, ff = 0;
  const fPush = x => { if (ff - fi === fila.length) { const nf = new Int32Array(fila.length * 2), L = fila.length; for (let q = 0; q < L; q++) nf[q] = fila[(fi + q) % L]; fila = nf; fi = 0; ff = L; } fila[ff % fila.length] = x; ff++; };
  for (let rr = 0; rr < h; rr++) for (let cc = 0; cc < w; cc++) { const id = rr * w + cc; if (!ok[id]) continue;
    let borda = rr === 0 || cc === 0 || rr === h - 1 || cc === w - 1;
    if (!borda) for (let d = 0; d < 8; d++) if (!ok[(rr + DR[d]) * w + cc + DC[d]]) { borda = true; break; }
    if (borda) { fechado[id] = 1; hPush(id); } }
  while (hs > 0 || ff > fi) {
    let cx; if (ff > fi) { cx = fila[fi % fila.length]; fi++; } else cx = hPop();
    const zc = Ez[cx], rr = (cx / w) | 0, co = cx - rr * w;
    for (let d = 0; d < 8; d++) { const r2 = rr + DR[d], c2 = co + DC[d]; if (r2 < 0 || c2 < 0 || r2 >= h || c2 >= w) continue;
      const nb = r2 * w + c2; if (fechado[nb] || !ok[nb]) continue; fechado[nb] = 1; rcv[nb] = (d + 4) & 7;
      if (Ez[nb] <= zc + eps) { Ez[nb] = zc + eps; fPush(nb); } else hPush(nb); }
  }
  heap = null; fila = null;
  // --- direção: maior declive no MDT preenchido (Horn); onde é plano, segue a direção da inundação (rumo à saída)
  const gc = new Float32Array(n), gr = new Float32Array(n), sl = new Float32Array(n), prof = new Float32Array(n);
  const Z = (rr, cc, z0) => { if (rr < 0 || rr >= h || cc < 0 || cc >= w) return z0; const j = rr * w + cc; return ok[j] ? Ez[j] : z0; };
  for (let rr = 0; rr < h; rr++) for (let cc = 0; cc < w; cc++) {
    const i = rr * w + cc; if (!ok[i]) continue; const z = Ez[i]; prof[i] = Ez[i] - E[i];
    const a = Z(rr - 1, cc - 1, z), b = Z(rr - 1, cc, z), c = Z(rr - 1, cc + 1, z), d = Z(rr, cc - 1, z), f = Z(rr, cc + 1, z), g = Z(rr + 1, cc - 1, z), hh = Z(rr + 1, cc, z), k = Z(rr + 1, cc + 1, z);
    const dzc = ((c + 2 * f + k) - (a + 2 * d + g)) / (8 * pc), dzr = ((g + 2 * hh + k) - (a + 2 * b + c)) / (8 * pr), sv = Math.hypot(dzc, dzr);
    // receptor D8 de maior queda (garante que a direção aponta pra uma célula mais baixa)
    let md = -1, mel = 0; for (let q = 0; q < 8; q++) { const r3 = rr + DR[q], c3 = cc + DC[q]; if (r3 < 0 || c3 < 0 || r3 >= h || c3 >= w) continue; const j = r3 * w + c3; if (!ok[j]) continue;
      const dd = (z - Ez[j]) / Math.hypot(DR[q] * pr, DC[q] * pc); if (dd > mel) { mel = dd; md = q; } }
    if (md < 0 && rcv[i] < 8) md = rcv[i];
    sl[i] = sv > 0.0015 ? sv : Math.max(mel, 0.001);
    let vx, vy;   // direção em metros (colunas, linhas)
    if (sv > 0.0015) { vx = -dzc; vy = -dzr; }
    else if (md >= 0) { vx = DC[md] * pc; vy = DR[md] * pr; }
    else continue;   // saída (borda sem vizinho mais baixo)
    // não deixa o gradiente apontar pra cima do receptor (bordas de terraço): mistura com a direção D8
    if (md >= 0 && sv > 0.0015) { const ux = DC[md] * pc, uy = DR[md] * pr, lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy); if ((vx * ux + vy * uy) / (lu * lv) < 0.3) { vx = ux / lu * lv; vy = uy / lu * lv; } }
    const L = Math.hypot(vx, vy); gc[i] = vx / L / pc; gr[i] = vy / L / pr;
  }
  const amostra = []; for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 20000))) if (ok[i]) amostra.push(sl[i]);
  amostra.sort((a, b) => a - b); const sMed = amostra[Math.floor(amostra.length / 2)] || 0.03;
  return { w, h, ok, gc, gr, sl, prof, pc, pr, uc, ur, nw: C.nw, sMed, fator };
}
function _chvAmostra(F, x, y) {   // bilinear do campo em (coluna, linha) contínuos
  const c0 = Math.floor(x - 0.5), r0 = Math.floor(y - 0.5), tx = x - 0.5 - c0, ty = y - 0.5 - r0, w = F.w, h = F.h;
  let gc = 0, gr = 0, s = 0, peso = 0;
  for (let k = 0; k < 4; k++) {
    const cc = c0 + (k & 1), rr = r0 + (k >> 1); if (cc < 0 || rr < 0 || cc >= w || rr >= h) continue; const i = rr * w + cc; if (!F.ok[i]) continue;
    const p = ((k & 1) ? tx : 1 - tx) * ((k >> 1) ? ty : 1 - ty); gc += F.gc[i] * p; gr += F.gr[i] * p; s += F.sl[i] * p; peso += p;
  }
  if (peso < 0.5) return null;
  return [gc / peso, gr / peso, s / peso];
}
const _chvW = (F, x, y) => [F.nw[0] + x * F.uc[0] + y * F.ur[0], F.nw[1] + x * F.uc[1] + y * F.ur[1]];

/* ---------------------------------------------------------- área onde chove */
function _chvDentro(p, P) { let d = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) d = !d; } return d; }
function _chvMascara(F, poligonos) {
  const n = F.w * F.h, m = new Uint8Array(n); let tot = 0;
  // inversa do afim pixel→mundo
  const det = F.uc[0] * F.ur[1] - F.uc[1] * F.ur[0];
  const bboxPix = P => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; P.forEach(q => { const dx = q[0] - F.nw[0], dy = q[1] - F.nw[1]; const x = (dx * F.ur[1] - dy * F.ur[0]) / det, y = (F.uc[0] * dy - F.uc[1] * dx) / det; a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); }); return [Math.max(0, Math.floor(a)), Math.max(0, Math.floor(b)), Math.min(F.w - 1, Math.ceil(c)), Math.min(F.h - 1, Math.ceil(d))]; };
  if (!poligonos.length) { for (let i = 0; i < n; i++) if (F.ok[i]) { m[i] = 1; tot++; } return { m, tot }; }
  poligonos.forEach(P => { const [x0, y0, x1, y1] = bboxPix(P);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * F.w + x; if (!F.ok[i] || m[i]) continue; if (_chvDentro(_chvW(F, x + 0.5, y + 0.5), P)) { m[i] = 1; tot++; } } });
  return { m, tot };
}

/* ---------------------------------------------------------- animação */
function chvIniciar() {
  const r = typeof mdtAtivo === 'function' ? mdtAtivo() : null;
  if (!r || !r.elev) { log('Chuva animada: carregue um MDT primeiro (Altimetria → Importar GeoTIFF ou MDT do polígono).', 'e'); return; }
  chvParar();
  const t0 = performance.now(), p = CHV.p;
  const F = chvCampo(r, p.suav);
  const polis = p.soPoligono ? ents.filter(e => selection.has(e.id) && e.closed && e.pts && e.pts.length >= 3).map(e => e.pts) : [];
  const M = _chvMascara(F, polis);
  if (!M.tot) { log('Chuva animada: o polígono selecionado não cobre o MDT.', 'e'); return; }
  const cand = new Uint32Array(M.tot); let k = 0; for (let i = 0; i < M.m.length; i++) if (M.m[i]) cand[k++] = i;
  const tela = document.createElement('canvas'), poca = new Float32Array(F.w * F.h);
  CHV.run = { r, F, M, cand, polis, tela, g: tela.getContext('2d'), poca, pocaImg: null, pocaMax: 0, parts: [], play: true, quadro: 0, vista: '', t: performance.now(), chuvaMM: 0 };
  _chvPocaImagem(CHV.run);
  chvAjustaParticulas();
  chvPainel();
  if (!CHV._raf) { const tick = () => { CHV._raf = requestAnimationFrame(tick); try { chvTick(); } catch (e) { console.error(e); } }; CHV._raf = requestAnimationFrame(tick); }
  log(`Chuva animada sobre ${r.nome}: ${polis.length ? 'dentro de ' + polis.length + ' polígono(s) selecionado(s)' : 'MDT inteiro'} · declividade mediana ${(F.sMed * 100).toFixed(1)}% · direção de fluxo igual à do Fluxo Strahler (MDT preenchido)${F.fator > 1 ? ' · MDT reduzido ' + F.fator + 'x' : ''}${CHV.run.pocaInfo && CHV.run.pocaInfo.cels ? ' · depressões: até ' + CHV.run.pocaInfo.max.toFixed(2) + ' m' : ''} · ${((performance.now() - t0) / 1000).toFixed(1)} s pra preparar. Espaço = pausa · Esc = fechar.`, 'p');
}
function chvAjustaParticulas() {
  const R = CHV.run; if (!R) return;
  const alvo = Math.round(Math.min(12000, Math.max(800, R.M.tot / 40)) * CHV.p.dens * (/Mobi|Android|iPhone/i.test(navigator.userAgent) ? 0.5 : 1));
  while (R.parts.length < alvo) R.parts.push(_chvNova(R, true));
  if (R.parts.length > alvo) R.parts.length = alvo;
}
function _chvNova(R, idadeAleatoria) {
  const i = R.cand[(Math.random() * R.cand.length) | 0], x = (i % R.F.w) + Math.random(), y = Math.floor(i / R.F.w) + Math.random();
  const vida = 150 + Math.random() * 250;
  return { x, y, idade: idadeAleatoria ? Math.random() * vida : 0, vida, parado: 0 };
}
function chvTick() {
  const R = CHV.run; if (!R) return;
  const W = cv.clientWidth, H = cv.clientHeight, dpr = cv.width / (W || 1);
  if (R.tela.width !== cv.width || R.tela.height !== cv.height) { R.tela.width = cv.width; R.tela.height = cv.height; R.vista = ''; }
  const vista = S.cx.toFixed(3) + '|' + S.cy.toFixed(3) + '|' + S.scale.toFixed(6) + '|' + W + 'x' + H;
  const g = R.g;
  if (vista !== R.vista) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, R.tela.width, R.tela.height); R.vista = vista; }
  if (R.play) {
    R.quadro++;
    // apaga um pouco o rastro antigo (quanto maior "rastro", mais devagar some)
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-out';
    g.fillStyle = `rgba(0,0,0,${(0.012 + (1 - CHV.p.rastro) * 0.09).toFixed(3)})`; g.fillRect(0, 0, R.tela.width, R.tela.height);
    g.globalCompositeOperation = 'source-over'; g.lineCap = 'round';
    const F = R.F, passoTela = 2.4 * CHV.p.vel / Math.max(1e-9, S.scale), sMed = Math.max(0.005, F.sMed), lw = Math.max(1, 1.3 * dpr);
    const lotes = CHV_CLASSES.map(() => []);
    for (let n = 0; n < R.parts.length; n++) {
      const q = R.parts[n]; q.idade++;
      const a = _chvAmostra(F, q.x, q.y);
      if (!a || q.idade > q.vida) { R.parts[n] = _chvNova(R, false); continue; }
      const s = a[2], fat = Math.min(3, Math.max(0.2, Math.sqrt(s / sMed)));   // velocidade ~ raiz da declividade (Manning)
      // passo em metros pensado na TELA (~2,4 px por quadro na velocidade 1), dividido em subpassos de no máx. 0,7 pixel do MDT
      const passoM = passoTela * fat, nSub = Math.max(1, Math.ceil(passoM / (0.7 * Math.min(F.pc, F.pr)))), dm = passoM / nSub;
      const x0 = q.x, y0 = q.y; let morreu = false;
      for (let k = 0; k < nSub; k++) {
        const b = k ? _chvAmostra(F, q.x, q.y) : a; if (!b) { morreu = true; break; }
        const L = Math.hypot(b[0] * F.pc, b[1] * F.pr); if (L < 1e-6) { morreu = true; break; }
        q.x += b[0] / L * dm; q.y += b[1] / L * dm;
      }
      if (morreu) { R.parts[n] = _chvNova(R, false); continue; }
      const p0 = _chvW(F, x0, y0), p1 = _chvW(F, q.x, q.y);
      let ci = 0; const pct = s * 100; while (CHV_CLASSES[ci].ate < pct) ci++;
      lotes[ci].push(w2sx(p0[0]) * dpr, w2sy(p0[1]) * dpr, w2sx(p1[0]) * dpr, w2sy(p1[1]) * dpr);
    }
    g.lineWidth = lw;
    lotes.forEach((L, ci) => { if (!L.length || !chvVisivel(ci)) return; const c = CHV_CLASSES[ci].cor; g.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},0.9)`; g.beginPath();
      for (let k = 0; k < L.length; k += 4) { g.moveTo(L[k], L[k + 1]); g.lineTo(L[k + 2], L[k + 3]); } g.stroke(); });
    R.chuvaMM += 1;
  }
  S.ovDirty = true; chvAtualizaPainel();
}
/* poças: onde o MDT precisou ser preenchido (depressão sem saída) a água acumula — cor pela profundidade */
function _chvPocaImagem(R) {
  const F = R.F; let mx = 0; for (let i = 0; i < F.w * F.h; i++) if (F.prof[i] > mx) mx = F.prof[i];
  R.pocaInfo = { max: mx, cels: 0 };
  if (mx < 0.03) { R.pocaImg = null; return; }
  const c = document.createElement('canvas'); c.width = F.w; c.height = F.h;
  const g = c.getContext('2d'), im = g.createImageData(F.w, F.h), d = im.data, cor = _chvHex(CHV.p.corPoca || '#2a7bff');
  for (let i = 0; i < F.w * F.h; i++) { const v = F.prof[i]; if (v < 0.03) continue; R.pocaInfo.cels++; const t = Math.min(1, v / Math.max(0.3, mx));
    d[i * 4] = cor[0]; d[i * 4 + 1] = cor[1]; d[i * 4 + 2] = cor[2]; d[i * 4 + 3] = 70 + 160 * t; }
  g.putImageData(im, 0, 0); R.pocaImg = c;
}
{ const _droC = edDrawOverlay; edDrawOverlay = function () {
    try { _droC(); } catch (_) {}
    const R = CHV.run; if (!R) return;
    try {
      const dpr = cv.width / (cv.clientWidth || 1);
      if (R.pocaImg && CHV.p.poca) {   // poças com o mesmo afim do raster
        const F = R.F, o = [w2sx(F.nw[0]), w2sy(F.nw[1])], a = [w2sx(F.nw[0] + F.uc[0]) - o[0], w2sy(F.nw[1] + F.uc[1]) - o[1]], b = [w2sx(F.nw[0] + F.ur[0]) - o[0], w2sy(F.nw[1] + F.ur[1]) - o[1]];
        ctx.save(); ctx.imageSmoothingEnabled = false; ctx.transform(a[0], a[1], b[0], b[1], o[0], o[1]); ctx.drawImage(R.pocaImg, 0, 0); ctx.restore();
      }
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(R.tela, 0, 0); ctx.restore();
      ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (R.polis.length) { ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.setLineDash([6, 4]); ctx.lineWidth = 1.2; R.polis.forEach(P => { ctx.beginPath(); P.forEach((q, i) => { const x = w2sx(q[0]), y = w2sy(q[1]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath(); ctx.stroke(); }); }
      ctx.restore();
    } catch (_) {}
  }; }

/* ---------------------------------------------------------- painel */
function chvPainel() {
  let d = document.getElementById('chvPanel');
  if (!d) {
    d = document.createElement('div'); d.id = 'chvPanel';
    d.style.cssText = 'position:fixed;right:14px;top:140px;z-index:60;background:var(--panel,#1f2329);border:1px solid var(--line,#3a3f47);border-radius:8px;padding:9px 11px;color:var(--ink,#ddd);font:12px system-ui;width:250px;box-shadow:0 4px 18px rgba(0,0,0,.45)';
    const lin = (id, nome, min, max, step) => `<label style="display:block;margin:5px 0 0">${nome}<input type="range" id="${id}" min="${min}" max="${max}" step="${step}" style="width:100%"></label>`;
    d.innerHTML = `<div style="display:flex;align-items:center;gap:6px"><b style="flex:1">🌧 Chuva animada</b><button id="chvPlay" style="width:30px">⏸</button><button id="chvRec" title="Gravar vídeo da tela">⏺</button><button id="chvX" title="Fechar (Esc)">✕</button></div>
      ${lin('chvDens', 'Intensidade da chuva', 0.2, 3, 0.1)}${lin('chvVel', 'Velocidade', 0.2, 4, 0.1)}${lin('chvRas', 'Comprimento do rastro', 0, 1, 0.05)}
      <label style="display:block;margin:5px 0 0">Suavizar o MDT<select id="chvSuav" style="width:100%"><option value="0">não (MDT bruto)</option><option value="1">leve</option><option value="2">médio</option><option value="4">forte</option></select></label>
      <label style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="chvPoca" style="width:auto"> Marcar onde a água empoça</label>
      <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="chvPol" style="width:auto"> Só dentro do polígono selecionado</label>
      <div style="margin-top:7px;font-size:10.5px;line-height:1.7" title="Clique na cor pra mudar">${CHV_CLASSES.map((c, i) => `<div style="display:flex;align-items:center;gap:6px"><input type="checkbox" data-vis="${i}" style="width:auto;margin:0" title="Mostrar/ocultar este fluxo"><input type="color" data-cls="${i}" value="${_chvRgbHex(c.cor)}" style="width:26px;height:16px;padding:0;border:0;background:none;cursor:pointer"> ${c.nome}</div>`).join('')}
        <div style="display:flex;align-items:center;gap:6px"><span style="width:13px"></span><input type="color" id="chvCorPoca" value="${CHV.p.corPoca || '#2a7bff'}" style="width:26px;height:16px;padding:0;border:0;background:none;cursor:pointer"> água parada (depressão)</div>
        <div style="text-align:right"><a href="#" id="chvCorRst" style="color:#7fd3ff;font-size:10px">cores padrão</a></div></div>
      <div id="chvInfo" style="margin-top:6px;font-size:10.5px;color:var(--ink-dim,#999)"></div>`;
    document.body.appendChild(d);
    const $ = id => document.getElementById(id), salva = () => { try { localStorage.setItem('linhaspro_chuva2', JSON.stringify(CHV.p)); } catch (_) {} };
    $('chvPlay').onclick = () => { if (CHV.run) CHV.run.play = !CHV.run.play; };
    $('chvX').onclick = () => chvParar();
    $('chvDens').oninput = () => { CHV.p.dens = +$('chvDens').value; chvAjustaParticulas(); salva(); };
    $('chvVel').oninput = () => { CHV.p.vel = +$('chvVel').value; salva(); };
    $('chvRas').oninput = () => { CHV.p.rastro = +$('chvRas').value; salva(); };
    $('chvSuav').onchange = () => { CHV.p.suav = +$('chvSuav').value; salva(); chvIniciar(); };
    $('chvPoca').onchange = () => { CHV.p.poca = $('chvPoca').checked; salva(); S.ovDirty = true; };
    $('chvPol').onchange = () => { CHV.p.soPoligono = $('chvPol').checked; salva(); chvIniciar(); };
    $('chvRec').onclick = chvGravar;
    d.querySelectorAll('input[data-cls]').forEach(inp => inp.oninput = () => { const i = +inp.dataset.cls; CHV_CLASSES[i].cor = _chvHex(inp.value); CHV.p.cores = CHV_CLASSES.map(c => _chvRgbHex(c.cor)); salva(); });
    d.querySelectorAll('input[data-vis]').forEach(inp => inp.onchange = () => { const o = CHV.p.ocultas = (CHV.p.ocultas || []).slice(); o[+inp.dataset.vis] = !inp.checked; salva(); _escSincVis(); });
    $('chvCorPoca').oninput = () => { CHV.p.corPoca = $('chvCorPoca').value; salva(); if (CHV.run) _chvPocaImagem(CHV.run); S.ovDirty = true; };
    $('chvCorRst').onclick = ev => { ev.preventDefault(); const pad = [[120, 200, 255], [60, 230, 200], [255, 230, 70], [255, 150, 40], [255, 60, 60]];
      pad.forEach((c, i) => { CHV_CLASSES[i].cor = c; const inp = d.querySelector(`input[data-cls="${i}"]`); if (inp) inp.value = _chvRgbHex(c); });
      CHV.p.cores = null; CHV.p.corPoca = '#2a7bff'; $('chvCorPoca').value = '#2a7bff'; salva(); if (CHV.run) _chvPocaImagem(CHV.run); S.ovDirty = true; };
  }
  const $ = id => document.getElementById(id);
  d.querySelectorAll('input[data-vis]').forEach(inp => inp.checked = chvVisivel(+inp.dataset.vis));
  $('chvDens').value = CHV.p.dens; $('chvVel').value = CHV.p.vel; $('chvRas').value = CHV.p.rastro; $('chvSuav').value = String(CHV.p.suav); $('chvPoca').checked = CHV.p.poca; $('chvPol').checked = CHV.p.soPoligono;
  d.style.display = 'block';
}
function chvAtualizaPainel() {
  const R = CHV.run, el = document.getElementById('chvInfo'); if (!R || !el) return;
  document.getElementById('chvPlay').textContent = R.play ? '⏸' : '▶';
  if (R.quadro % 15) return;
  el.textContent = `${R.parts.length.toLocaleString('pt-BR')} gotas · ${R.polis.length ? R.polis.length + ' polígono(s)' : 'MDT inteiro'}${CHV.rec ? ' · ● gravando' : ''}`;
}
/* grava a tela (canvas) em vídeo .webm */
function chvGravar() {
  const b = document.getElementById('chvRec');
  if (CHV.rec) { CHV.rec.stop(); return; }
  if (!cv.captureStream || typeof MediaRecorder === 'undefined') { log('Este navegador não grava vídeo da tela (use Chrome/Edge no PC).', 'e'); return; }
  const tipos = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'], tipo = tipos.find(t => MediaRecorder.isTypeSupported(t)) || '';
  const rec = new MediaRecorder(cv.captureStream(30), tipo ? { mimeType: tipo, videoBitsPerSecond: 6e6 } : {}), partes = [];
  rec.ondataavailable = e => e.data && e.data.size && partes.push(e.data);
  rec.onstop = () => { CHV.rec = null; b.textContent = '⏺'; b.style.color = '';
    const blob = new Blob(partes, { type: rec.mimeType || 'video/webm' }), a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'chuva_animada_' + new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '') + (/mp4/.test(rec.mimeType) ? '.mp4' : '.webm'); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000); log('Vídeo da chuva animada salvo (' + (blob.size / 1048576).toFixed(1) + ' MB).', 'g'); };
  rec.start(500); CHV.rec = rec; b.textContent = '⏹'; b.style.color = '#ff5a4e'; log('Gravando a tela… aperte ⏹ no painel pra parar e baixar o vídeo.', 'p');
}
function chvParar() {
  if (CHV.rec) try { CHV.rec.stop(); } catch (_) {}
  CHV.run = null; const d = document.getElementById('chvPanel'); if (d) d.style.display = 'none'; S.ovDirty = true;
}
window.addEventListener('keydown', ev => {
  if (!CHV.run) return; const t = ev.target, campo = t && /INPUT|TEXTAREA|SELECT/.test(t.tagName) && t.id !== 'cmd';
  if (ev.key === 'Escape' && !campo) chvParar();
  else if (ev.key === ' ' && !campo && !(t && t.id === 'cmd' && t.value)) { ev.preventDefault(); ev.stopImmediatePropagation(); CHV.run.play = !CHV.run.play; }
}, true);

/* ---------------------------------------------------------- comando e ribbon */
Object.assign(ALIASES, { 'CHUVA': 'CHUVA', 'CHUVAANIMADA': 'CHUVA', 'ESCORRER': 'CHUVA', 'ANIMAFLUXO': 'CHUVA', 'ENXURRADAANIMADA': 'CHUVA' });
if (typeof CMD_DESC !== 'undefined') CMD_DESC.CHUVA = 'Chuva animada — água escorrendo sobre o MDT';
{ const _stC = startTool; startTool = function (c) { if (c === 'CHUVA') { try { LAST_CMD = c; } catch (_) {} tool.reset(); chvIniciar(); return; } return _stC.apply(this, arguments); }; }
(function () { function add() { try {
  if (document.querySelector('#ribbon .rb[data-cmd="CHUVA"]')) return;
  const ref = document.querySelector('#ribbon .rb[data-cmd="FLUXO"]'); if (!ref) return;
  ref.insertAdjacentHTML('afterend', `<div class="rb lg" data-cmd="CHUVA" title="Chuva animada (CHUVA) — água escorrendo sobre o MDT: por onde corre, onde concentra e onde empoça" style="--ic:#5ab0ff"><svg viewBox="0 0 24 24" width="26" height="26"><path d="M7 3l-1.5 3M12 2l-1.5 3M17 3l-1.5 3" class="a"/><path d="M3 21c3-1 5-4 7-7s4-5 11-6"/><path d="M4 16c2-1 4-3 5-5" class="a"/></svg><span>Chuva animada</span></div>`);
  ref.parentElement.querySelector('[data-cmd="CHUVA"]').onclick = () => startTool('CHUVA');
} catch (_) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(add, 120)); else setTimeout(add, 120); })();

/* =====================================================================
   PAINEL ARRASTÁVEL — segura no título e solta onde quiser (lembra a posição)
   ===================================================================== */
function lpArrastavel(el, alca) {
  if (!el || el._arrasta) return; el._arrasta = true; alca = alca || el;
  const chave = 'linhaspro_pos_' + el.id;
  const aplica = (x, y) => { const w = el.offsetWidth, h = el.offsetHeight;
    x = Math.max(0, Math.min(innerWidth - Math.min(w, 80), x)); y = Math.max(0, Math.min(innerHeight - 40, y));
    el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.right = 'auto'; el.style.bottom = 'auto'; el.style.transform = 'none'; };
  try { const p = JSON.parse(localStorage.getItem(chave) || 'null'); if (p) requestAnimationFrame(() => aplica(p[0], p[1])); } catch (_) {}
  alca.style.cursor = 'move'; alca.style.userSelect = 'none'; alca.title = alca.title || 'Arraste pra mudar de lugar';
  alca.addEventListener('pointerdown', ev => {
    if (ev.button !== 0 || el.dataset.noDrag === '1' || /BUTTON|INPUT|SELECT|TEXTAREA|A/.test(ev.target.tagName)) return;
    ev.preventDefault(); const r = el.getBoundingClientRect(), dx = ev.clientX - r.left, dy = ev.clientY - r.top;
    const mv = e => aplica(e.clientX - dx, e.clientY - dy);
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
      try { localStorage.setItem(chave, JSON.stringify([parseFloat(el.style.left), parseFloat(el.style.top)])); } catch (_) {} };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
  addEventListener('resize', () => { if (el.style.left) aplica(parseFloat(el.style.left), parseFloat(el.style.top)); });
}
{ const _cp = chvPainel; chvPainel = function () { _cp.apply(this, arguments); const d = document.getElementById('chvPanel'); lpArrastavel(d, d.firstElementChild); }; }
if (typeof simPainel === 'function') { const _sp = simPainel; simPainel = function () { _sp.apply(this, arguments); const d = document.getElementById('simPanel'); lpArrastavel(d, d && d.querySelector('b')); }; }

/* =====================================================================
   ESCOAMENTO ANIMADO NAS LINHAS (ESCANIM)
   A água escorre DENTRO de cada linha de plantio (sulco), no sentido do
   declive ao longo dela — mesma leitura das Setas de escoamento.
   Onde a linha tem um ponto baixo, a água das duas partes se junta:
   bolinha azul crescendo + comprimento de linha que drena pra ali
   (risco de transbordar/romper). Onde a água sai pela ponta da linha,
   marca a saída (cabeceira).
   ===================================================================== */
const ESC = { p: { vel: 1, dens: 1, rotulo: 150, minSetas: 6, bolas: true, rotulos: true, soDest: false }, run: null };
const escForte = p => (ESC.run && ESC.run.D.porSetas) ? p.nset >= ESC.p.minSetas : p.contrib >= ESC.p.rotulo;
/* peso do ponto: nº de setas × declividade média (pelas setas) ou metros drenando (pelo MDT) */
const escPeso = p => (ESC.run && ESC.run.D.porSetas) ? p.somaDec * 12 : p.contrib;
try { Object.assign(ESC.p, JSON.parse(localStorage.getItem('linhaspro_escanim') || '{}')); } catch (_) {}

const _escLen = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
function escPrepara(linhas, mdt, W) {
  const pxm = mdtPixelM(mdt), ds = Math.max(1, Math.min(pxm, 5)), L = [], pocos = [], saidas = [];
  for (const pts0 of linhas) {
    let tot = 0; for (let k = 1; k < pts0.length; k++) tot += _escLen(pts0[k - 1], pts0[k]); if (tot < 3 * ds) continue;
    const n = Math.max(3, Math.round(tot / ds) + 1), passo = tot / (n - 1);
    // amostra posição e cota ao longo da linha
    const P = new Float64Array(n * 2), Z = new Float64Array(n); let seg = 1, acc = 0, ok = 0;
    for (let i = 0; i < n; i++) {
      const s = i * passo; while (seg < pts0.length - 1 && acc + _escLen(pts0[seg - 1], pts0[seg]) < s) { acc += _escLen(pts0[seg - 1], pts0[seg]); seg++; }
      const a = pts0[seg - 1], b = pts0[seg], l = _escLen(a, b) || 1e-9, t = Math.max(0, Math.min(1, (s - acc) / l));
      const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; P[2 * i] = x; P[2 * i + 1] = y;
      const z = elevWorld(x, y, mdt); Z[i] = z == null ? NaN : z; if (z != null) ok++;
    }
    if (ok < n * 0.5) continue;
    for (let i = 0; i < n; i++) if (isNaN(Z[i])) { let j = i; while (j < n && isNaN(Z[j])) j++; const za = i ? Z[i - 1] : Z[j], zb = j < n ? Z[j] : za; for (let k = i; k < j; k++) Z[k] = za + (zb - za) * (k - i + 1) / (j - i + 1); i = j; }
    // suaviza o perfil na janela W (média móvel)
    const h = Math.max(1, Math.round(W / passo / 2)), cs = new Float64Array(n + 1); for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + Z[i];
    const Zs = new Float64Array(n); for (let i = 0; i < n; i++) { const a = Math.max(0, i - h), b = Math.min(n - 1, i + h); Zs[i] = (cs[b + 1] - cs[a]) / (b - a + 1); }
    // sentido local (+1 = água anda no sentido da linha, -1 = contra, 0 = plano) e declividade
    const D = new Int8Array(n), Sl = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), sl = (Zs[b] - Zs[a]) / ((b - a) * passo); Sl[i] = Math.abs(sl); D[i] = Math.abs(sl) < 0.002 ? 0 : (sl < 0 ? 1 : -1); }
    // destino da água de cada amostra: ponto baixo (poço) ou ponta da linha (saída)
    const dest = new Int32Array(n).fill(-1), novoPoco = (i) => { pocos.push({ x: P[2 * i], y: P[2 * i + 1], contrib: 0, agua: 0, li: L.length }); return pocos.length - 1; };
    const saida = (i) => { saidas.push({ x: P[2 * i], y: P[2 * i + 1], contrib: 0, agua: 0, li: L.length, fim: i === 0 ? 0 : 1 }); return -(saidas.length); };
    for (let i = 0; i < n; i++) if (D[i] === 0) dest[i] = (i && D[i - 1] === 0 && dest[i - 1] >= 0) ? dest[i - 1] : novoPoco(i);
    for (let i = n - 1; i >= 0; i--) if (D[i] === 1) dest[i] = i === n - 1 ? saida(i) : D[i + 1] === 1 ? dest[i + 1] : D[i + 1] === 0 ? dest[i + 1] : novoPoco(i + 1 < n ? i + 1 : i);
    for (let i = 0; i < n; i++) if (D[i] === -1) { if (i === 0) dest[i] = saida(0); else if (D[i - 1] === -1) dest[i] = dest[i - 1]; else if (D[i - 1] === 0) dest[i] = dest[i - 1];
      else { // vale: D[i-1]==+1 já apontou um poço em i — reaproveita
        dest[i] = dest[i - 1]; } }
    for (let i = 0; i < n; i++) { const d = dest[i]; if (d >= 0) pocos[d].contrib += passo; else saidas[-d - 1].contrib += passo; }
    L.push({ P, D, Sl, n, passo, tot, dest });
  }
  return { L, pocos: pocos.filter(p => p.contrib > 0), pocosAll: pocos, saidas, ds };
}

/* versão a partir das SETAS DE ESCOAMENTO já geradas: o sentido e a declividade de cada trecho
   vêm da seta mais próxima na própria linha (mesmo resultado que o usuário vê nas setas) */
function escPreparaSetas(linhas, setas) {
  const cel = 20, grade = new Map(), chave = (x, y) => Math.floor(x / cel) + ',' + Math.floor(y / cel);
  setas.forEach(e => { const p = e.pts[0]; const k = chave(p[0], p[1]); (grade.get(k) || grade.set(k, []).get(k)).push(e); });
  const L = [], pocos = [], saidas = [];
  for (const pts0 of linhas) {
    // setas que estão em cima desta linha (até 1,5 m), com a posição s ao longo dela
    const achadas = []; let acc = 0; const usadas = new Set();
    for (let k = 1; k < pts0.length; k++) {
      const a = pts0[k - 1], b = pts0[k], l = _escLen(a, b) || 1e-9, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
      const x0 = Math.min(a[0], b[0]) - 2, x1 = Math.max(a[0], b[0]) + 2, y0 = Math.min(a[1], b[1]) - 2, y1 = Math.max(a[1], b[1]) + 2;
      for (let gx = Math.floor(x0 / cel); gx <= Math.floor(x1 / cel); gx++) for (let gy = Math.floor(y0 / cel); gy <= Math.floor(y1 / cel); gy++) {
        const lst = grade.get(gx + ',' + gy); if (!lst) continue;
        for (const e of lst) { if (usadas.has(e.id)) continue; const p = e.pts[0], t = (p[0] - a[0]) * ux + (p[1] - a[1]) * uy; if (t < -0.01 || t > l + 0.01) continue;
          const d = Math.abs((p[0] - a[0]) * uy - (p[1] - a[1]) * ux); if (d > 1.5) continue;
          const ang = (e.ang || 0) * Math.PI / 180, vx = Math.sin(ang), vy = Math.cos(ang), dir = vx * ux + vy * uy >= 0 ? 1 : -1;
          const dec = Math.abs(+((e.meta || {}).decl_pct ?? (e.meta || {}).DECL_PCT ?? 1)) || 0;
          usadas.add(e.id); achadas.push({ s: acc + Math.max(0, Math.min(l, t)), dir: dec < 0.2 ? 0 : dir, dec, sz: (e.sz || 4.5) * ((e.lw || 1.5) / 1.5) * (((LB(e.layer) || {}).lw) || 1) }); }
      }
      acc += l;
    }
    const tot = acc; if (achadas.length < 2 || tot < 3) continue;
    achadas.sort((a, b) => a.s - b.s);
    const ds = Math.max(0.5, Math.min(2, tot / 4000)), n = Math.max(3, Math.round(tot / ds) + 1), passo = tot / (n - 1);
    const P = new Float64Array(n * 2), D = new Int8Array(n), Sl = new Float32Array(n), qual = new Int32Array(n);
    let seg = 1, acc2 = 0, j = 0;
    for (let i = 0; i < n; i++) {
      const sv = i * passo; while (seg < pts0.length - 1 && acc2 + _escLen(pts0[seg - 1], pts0[seg]) < sv) { acc2 += _escLen(pts0[seg - 1], pts0[seg]); seg++; }
      const a = pts0[seg - 1], b = pts0[seg], l = _escLen(a, b) || 1e-9, t = Math.max(0, Math.min(1, (sv - acc2) / l));
      P[2 * i] = a[0] + (b[0] - a[0]) * t; P[2 * i + 1] = a[1] + (b[1] - a[1]) * t;
      while (j < achadas.length - 1 && Math.abs(achadas[j + 1].s - sv) <= Math.abs(achadas[j].s - sv)) j++;   // seta mais próxima
      D[i] = achadas[j].dir; Sl[i] = achadas[j].dec / 100; qual[i] = j;
    }
    const dest = new Int32Array(n).fill(-1), novoPoco = (i) => { pocos.push({ x: P[2 * i], y: P[2 * i + 1], contrib: 0, agua: 0, nset: 0, somaDec: 0, li: L.length }); return pocos.length - 1; };
    const saida = (i) => { saidas.push({ x: P[2 * i], y: P[2 * i + 1], contrib: 0, agua: 0, nset: 0, somaDec: 0, li: L.length }); return -(saidas.length); };
    for (let i = 0; i < n; i++) if (D[i] === 0) dest[i] = (i && D[i - 1] === 0 && dest[i - 1] >= 0) ? dest[i - 1] : novoPoco(i);
    for (let i = n - 1; i >= 0; i--) if (D[i] === 1) dest[i] = i === n - 1 ? saida(i) : D[i + 1] !== -1 ? dest[i + 1] : novoPoco(i);
    for (let i = 0; i < n; i++) if (D[i] === -1) dest[i] = i === 0 ? saida(0) : dest[i - 1];
    for (let i = 0; i < n; i++) { const d = dest[i]; if (d >= 0) pocos[d].contrib += passo; else saidas[-d - 1].contrib += passo; }
    // quantas setas (e quanta declividade) chegam em cada ponto
    achadas.forEach(a => { const i = Math.max(0, Math.min(n - 1, Math.round(a.s / passo))), d = dest[i], o = d >= 0 ? pocos[d] : saidas[-d - 1]; o.nset++; o.somaDec += a.dec; });
    // trechos contínuos com o mesmo sentido (a "esteira" de cada trecho)
    const runs = []; for (let i = 0; i < n;) { let k = i; while (k + 1 < n && D[k + 1] === D[i]) k++; if (D[i]) { let sd = 0, c = 0; for (let q = i; q <= k; q++) { sd += Sl[q]; c++; } runs.push({ a: i, b: k, dir: D[i], dec: sd / c * 100 }); } i = k + 1; }
    const gaps = []; for (let q = 1; q < achadas.length; q++) gaps.push(achadas[q].s - achadas[q - 1].s); gaps.sort((x, y) => x - y);
    const szs = achadas.map(a => a.sz).sort((x, y) => x - y);
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity; for (let i = 0; i < n; i++) { const x = P[2 * i], y = P[2 * i + 1]; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
    L.push({ P, D, Sl, n, passo, tot, dest, runs, esp: gaps[gaps.length >> 1] || 15, sz: szs[szs.length >> 1] || 4.5, bb: [bx0, by0, bx1, by1] });
  }
  return { L, pocos: pocos.filter(p => p.contrib > 0), pocosAll: pocos, saidas, porSetas: true };
}
function escIniciar() {
  const mdt = typeof mdtAtivo === 'function' ? mdtAtivo() : null;
  const setas = ents.filter(e => e.type === 'seta' && e.pts && e.pts.length && /SETAS_ESCOAMENTO/i.test((LB(e.layer) || {}).name || '') && !e.hidden);
  if (!setas.length && (!mdt || !mdt.elev)) { log('Escoamento animado: gere antes as Setas de escoamento (ou carregue um MDT).', 'e'); return; }
  const tipos = e => (e.type === 'line' || e.type === 'pline' || e.type === 'spline' || e.type === 'arc') && !e.closed;
  let alvo = ents.filter(e => selection.has(e.id) && tipos(e));
  if (!alvo.length) alvo = ents.filter(e => tipos(e) && !/^(DECLIVIDADE|FLUXO_STRAHLER|CURVAS_NIVEL|SETAS_ESCOAMENTO|RASTRO|COVERAGE)/.test((LB(e.layer) || {}).name || '') && !e.hidden && (LB(e.layer) || {}).visible !== false);
  if (!alvo.length) { log('Escoamento animado: nenhuma linha (selecione as linhas de plantio).', 'e'); return; }
  escParar(); chvParar();
  const t0 = performance.now(), W = mdt ? (S._setaWin || 2 * mdtPixelM(mdt)) : 0;
  const pts = alvo.map(e => e.type === 'spline' ? smoothCatmull(e.pts) : (e.type === 'arc' && typeof arcToPts === 'function' ? arcToPts(e) : e.pts));
  const D = setas.length ? escPreparaSetas(pts, setas) : escPrepara(pts, mdt, W);
  if (!D.L.length) { log('Escoamento animado: as linhas estão fora do MDT.', 'e'); return; }
  const tela = document.createElement('canvas');
  if (D.porSetas) { const ls = new Set(setas.map(e => e.layer)); ESC._camadas = layers.filter(l => ls.has(l.id) && l.on !== false); ESC._camadas.forEach(l => l.on = false); renderLayers(); S.dirty = true; }
  ESC.run = { D, mdt, W, tela, tempo: 0, tAnt: performance.now(), g: tela.getContext('2d'), parts: [], play: true, quadro: 0, vista: '', compTot: D.L.reduce((s, l) => s + l.tot, 0) };
  escAjusta(); escPainel();
  if (!ESC._raf) { const tick = () => { ESC._raf = requestAnimationFrame(tick); try { escTick(); } catch (e) { console.error(e); } }; ESC._raf = requestAnimationFrame(tick); }
  const big = D.pocos.filter(p => escForte(p)).length;
  log(`Escoamento animado ${D.porSetas ? 'pelas setas (' + setas.length + ' setas)' : 'pelo MDT'}: ${D.L.length} linha(s), ${(ESC.run.compTot / 1000).toFixed(1)} km · ${D.pocos.length} ${D.porSetas ? 'encontro(s) de setas' : 'ponto(s) baixo(s)'} onde a água junta (${big} ${D.porSetas ? 'com ' + ESC.p.minSetas + ' setas ou mais chegando' : 'com mais de ' + ESC.p.rotulo + ' m de linha drenando'}) · ${D.saidas.length} saída(s) pelas pontas ${D.porSetas ? '' : '· janela ' + W.toFixed(1) + ' m '}· ${((performance.now() - t0) / 1000).toFixed(1)} s.`, 'p');
}
function escAjusta() {
  const R = ESC.run; if (!R) return;
  const alvo = Math.round(Math.min(15000, Math.max(500, R.compTot / 12)) * ESC.p.dens * (/Mobi|Android|iPhone/i.test(navigator.userAgent) ? 0.5 : 1));
  while (R.parts.length < alvo) R.parts.push(_escNova(R, true)); if (R.parts.length > alvo) R.parts.length = alvo;
}
function _escNova(R, idadeAleat) {   // nasce num ponto aleatório (proporcional ao comprimento)
  let r = Math.random() * R.compTot, li = 0; const L = R.D.L; while (li < L.length - 1 && r > L[li].tot) { r -= L[li].tot; li++; }
  const vida = 120 + Math.random() * 220; return { li, s: Math.min(L[li].n - 1, r / L[li].passo), idade: idadeAleat ? Math.random() * vida : 0, vida };
}
function escTick() {
  const R = ESC.run; if (!R) return;
  const Wc = cv.clientWidth, Hc = cv.clientHeight, dpr = cv.width / (Wc || 1);
  if (R.tela.width !== cv.width || R.tela.height !== cv.height) { R.tela.width = cv.width; R.tela.height = cv.height; R.vista = ''; }
  const vista = S.cx.toFixed(3) + '|' + S.cy.toFixed(3) + '|' + S.scale.toFixed(6) + '|' + Wc + 'x' + Hc, g = R.g;
  if (vista !== R.vista) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, R.tela.width, R.tela.height); R.vista = vista; }
  const agora = performance.now(), dt = Math.min(0.1, (agora - R.tAnt) / 1000); R.tAnt = agora;
  if (R.play && R.D.porSetas) {
    R.quadro++; R.tempo += dt * ESC.p.vel;
    for (const p of R.D.pocos) if (p.nset >= 2) p.agua += dt * 60 * Math.min(3, 0.4 + p.somaDec / p.nset / 3) * ESC.p.dens;
    for (const p of R.D.saidas) p.agua += dt * 60;
  } else if (R.play) {
    R.quadro++;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(0, 0, R.tela.width, R.tela.height);
    g.globalCompositeOperation = 'source-over'; g.lineCap = 'round'; g.lineWidth = Math.max(1.2, 1.8 * dpr);
    const passoTela = 2.2 * ESC.p.vel / Math.max(1e-9, S.scale), lotes = CHV_CLASSES.map(() => []);
    for (let k = 0; k < R.parts.length; k++) {
      const q = R.parts[k], l = R.D.L[q.li]; q.idade++;
      const i = Math.max(0, Math.min(l.n - 1, Math.round(q.s))), d = l.D[i];
      if (q.idade > q.vida) { R.parts[k] = _escNova(R, false); continue; }
      if (d === 0) { const pd = l.dest[i]; if (pd >= 0) R.D.pocosAll[pd].agua++; R.parts[k] = _escNova(R, false); continue; }
      const fat = Math.min(3, Math.max(0.25, Math.sqrt(l.Sl[i] / 0.03))), ds = d * passoTela * fat / l.passo;
      const s0 = q.s; let s1 = s0 + ds;
      // chegou no ponto baixo ou na ponta: entrega a água e renasce
      const i1 = Math.max(0, Math.min(l.n - 1, Math.round(s1)));
      if (s1 <= 0 || s1 >= l.n - 1 || l.D[i1] === -d || l.D[i1] === 0) { const pd = l.dest[i]; if (pd >= 0) R.D.pocosAll[pd].agua++; else R.D.saidas[-pd - 1].agua++; R.parts[k] = _escNova(R, false); continue; }
      q.s = s1;
      const a = Math.floor(s0), b = Math.floor(s1), ta = s0 - a, tb = s1 - b;
      const xa = l.P[2 * a] + (l.P[2 * Math.min(a + 1, l.n - 1)] - l.P[2 * a]) * ta, ya = l.P[2 * a + 1] + (l.P[2 * Math.min(a + 1, l.n - 1) + 1] - l.P[2 * a + 1]) * ta;
      const xb = l.P[2 * b] + (l.P[2 * Math.min(b + 1, l.n - 1)] - l.P[2 * b]) * tb, yb = l.P[2 * b + 1] + (l.P[2 * Math.min(b + 1, l.n - 1) + 1] - l.P[2 * b + 1]) * tb;
      let ci = 0; const pct = l.Sl[i] * 100; while (CHV_CLASSES[ci].ate < pct) ci++;
      lotes[ci].push(w2sx(xa) * dpr, w2sy(ya) * dpr, w2sx(xb) * dpr, w2sy(yb) * dpr);
    }
    lotes.forEach((L, ci) => { if (!L.length || !chvVisivel(ci)) return; const c = CHV_CLASSES[ci].cor; g.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},0.95)`; g.beginPath(); for (let k = 0; k < L.length; k += 4) { g.moveTo(L[k], L[k + 1]); g.lineTo(L[k + 2], L[k + 3]); } g.stroke(); });
  }
  S.ovDirty = true; escAtualizaPainel();
}
{ const _droE = edDrawOverlay; edDrawOverlay = function () {
    try { _droE(); } catch (_) {}
    const R = ESC.run; if (!R) return;
    try {
      if (R.D.porSetas) _escDesenhaSetas(R); else { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(R.tela, 0, 0); ctx.restore(); }
      // pontos baixos: bolinha cresce com a água que chegou, até o tamanho do comprimento que drena pra ali
      const pr = S.scale, Wc = cv.clientWidth, Hc = cv.clientHeight;
      ctx.save();
      if (ESC.p.bolas) for (const p of R.D.pocos) {
        if (ESC.p.soDest && !escForte(p)) continue;
        const x = w2sx(p.x), y = w2sy(p.y); if (x < -40 || y < -40 || x > Wc + 40 || y > Hc + 40) continue;
        const alvo = Math.sqrt(escPeso(p)) * 0.9, cheio = Math.min(1, p.agua / (R.D.porSetas ? 240 : Math.max(4, p.contrib / 6))), rr = Math.max(1.5, Math.min(16, 0.6 * alvo * cheio * Math.max(0.35, Math.min(2, pr * 2))));
        ctx.fillStyle = `rgba(40,130,255,${0.35 + 0.4 * cheio})`; ctx.strokeStyle = 'rgba(200,230,255,.9)'; ctx.lineWidth = 1;
        if (R.D.porSetas && p.nset < 2) continue;
        ctx.beginPath(); ctx.arc(x, y, rr, 0, 7); ctx.fill(); if (escForte(p)) ctx.stroke();
        if (ESC.p.rotulos && escForte(p) && cheio > 0.6 && pr > (R.D.porSetas ? 0.6 : 1.2)) { ctx.font = 'bold 11px system-ui'; ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 3; const t = R.D.porSetas ? p.nset + ' setas · ' + (p.somaDec / p.nset).toFixed(1).replace('.', ',') + '%' : Math.round(p.contrib) + ' m'; ctx.strokeText(t, x + rr + 3, y + 4); ctx.fillText(t, x + rr + 3, y + 4); }
      }
      if (ESC.p.bolas && !ESC.p.soDest) for (const p of R.D.saidas) {   // saída da água pela ponta da linha
        const x = w2sx(p.x), y = w2sy(p.y); if (x < -40 || y < -40 || x > Wc + 40 || y > Hc + 40 || !p.agua) continue;
        ctx.fillStyle = 'rgba(55,214,122,.85)'; ctx.beginPath(); ctx.arc(x, y, Math.max(1.5, Math.min(7, Math.sqrt(p.contrib) * 0.25 * Math.max(0.4, Math.min(2, pr * 2)))), 0, 7); ctx.fill();
      }
      ctx.restore();
    } catch (_) {}
  }; }

/* setas andando como esteira: em cada trecho com o mesmo sentido, setas espaçadas igual às originais
   deslizam no sentido da água (mais rápido onde a declividade é maior) e somem no fim do trecho */
function _escDesenhaSetas(R) {
  const Wc = cv.clientWidth, Hc = cv.clientHeight, sc = S.scale;
  const v0x = s2wx(-60), v1x = s2wx(Wc + 60), v0y = s2wy(Hc + 60), v1y = s2wy(-60);
  const cores = { 1: '#1e3fe0', '-1': '#d62828' };
  ctx.save();
  for (const l of R.D.L) {
    const b = l.bb; if (b[2] < v0x || b[0] > v1x || b[3] < v0y || b[1] > v1y) continue;
    const s = l.sz * sc; if (s < 0.8) continue;
    const hw = s * 0.62, sw = s * 0.27, hb = s * 0.05, esp = l.esp;
    for (const r of l.runs) {
      if ((r.dir > 0 && ESC.p.ocD) || (r.dir < 0 && ESC.p.ocI)) continue;
      const len = (r.b - r.a) * l.passo; if (len < esp * 0.3) continue;
      const vel = esp * 0.9 * Math.min(3, Math.max(0.35, Math.sqrt(r.dec / 3)));   // m/s
      const off = (R.tempo * vel) % esp;
      ctx.fillStyle = cores[r.dir];
      for (let pos = off; pos < len; pos += esp) {
        const sv = r.dir > 0 ? r.a * l.passo + pos : r.b * l.passo - pos, fi = sv / l.passo, i = Math.max(0, Math.min(l.n - 2, Math.floor(fi))), t = fi - i;
        const x = l.P[2 * i] + (l.P[2 * i + 2] - l.P[2 * i]) * t, y = l.P[2 * i + 1] + (l.P[2 * i + 3] - l.P[2 * i + 1]) * t;
        const sx = w2sx(x), sy = w2sy(y); if (sx < -20 || sy < -20 || sx > Wc + 20 || sy > Hc + 20) continue;
        const ia = Math.max(0, i - 2), ib = Math.min(l.n - 1, i + 3), tx = (l.P[2 * ib] - l.P[2 * ia]) * r.dir, ty = (l.P[2 * ib + 1] - l.P[2 * ia + 1]) * r.dir;
        const ang = Math.atan2(tx, ty);   // horário a partir do norte (igual às setas)
        const borda = Math.min(pos, len - pos) / (esp * 0.6); ctx.globalAlpha = Math.max(0, Math.min(1, borda));
        ctx.setTransform(1, 0, 0, 1, 0, 0); const dpr = cv.width / (Wc || 1); ctx.translate(sx * dpr, sy * dpr); ctx.scale(dpr, dpr); ctx.rotate(ang);
        ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(hw, hb); ctx.lineTo(sw, hb); ctx.lineTo(sw, s); ctx.lineTo(-sw, s); ctx.lineTo(-sw, hb); ctx.lineTo(-hw, hb); ctx.closePath(); ctx.fill();
      }
    }
  }
  ctx.restore();
}
function _escSincVis() {
  document.querySelectorAll('input[data-vis]').forEach(inp => inp.checked = chvVisivel(+inp.dataset.vis));
  document.querySelectorAll('input[data-evis]').forEach(inp => inp.checked = chvVisivel(+inp.dataset.evis));
  document.querySelectorAll('#escPanel .escSw').forEach(sw => sw.style.background = 'rgb(' + CHV_CLASSES[+sw.dataset.i].cor + ')');
}
function escPainel() {
  let d = document.getElementById('escPanel');
  if (!d) {
    d = document.createElement('div'); d.id = 'escPanel';
    d.style.cssText = 'position:fixed;right:14px;top:140px;z-index:60;background:var(--panel,#1f2329);border:1px solid var(--line,#3a3f47);border-radius:8px;padding:9px 11px;color:var(--ink,#ddd);font:12px system-ui;width:260px;box-shadow:0 4px 18px rgba(0,0,0,.45)';
    d.innerHTML = `<div style="display:flex;align-items:center;gap:6px"><b style="flex:1">💧 Escoamento nas linhas</b><button id="escPlay" style="width:30px">⏸</button><button id="escRec" title="Gravar vídeo da tela">⏺</button><button id="escX" title="Fechar (Esc)">✕</button></div>
      <label style="display:block;margin:5px 0 0" id="escDensL">Quantidade de água<input type="range" id="escDens" min="0.2" max="3" step="0.1" style="width:100%"></label>
      <label style="display:block;margin:5px 0 0">Velocidade<input type="range" id="escVel" min="0.2" max="4" step="0.1" style="width:100%"></label>
      <label style="display:block;margin:5px 0 0"><span id="escRotL">Destacar a partir de</span><input type="number" id="escRot" min="0" step="1" style="width:100%"></label>
      <div id="escLegBox" style="margin-top:7px;font-size:10.5px;line-height:1.55"><div id="escLegCls">${CHV_CLASSES.map((c, i) => `<div style="display:flex;align-items:center;gap:6px"><input type="checkbox" data-evis="${i}" style="width:auto;margin:0" title="Mostrar/ocultar este fluxo"><span class="escSw" data-i="${i}" style="display:inline-block;width:18px;height:3px;background:rgb(${c.cor})"></span> ${c.nome}</div>`).join('')}</div>
        <div id="escLegSet"><div><span style="color:#1e3fe0">▲</span> direto (no sentido da linha) · <span style="color:#d62828">▲</span> inverso — mais rápida = mais declive</div></div>
        <div><span style="display:inline-block;width:10px;height:10px;vertical-align:middle;background:#2882ff;border-radius:50%"></span> <span id="escLegBola"></span></div>
        <div><span style="display:inline-block;width:8px;height:8px;vertical-align:middle;background:#37d67a;border-radius:50%"></span> água saindo pela ponta da linha</div></div>
      <label style="display:flex;gap:6px;align-items:center;margin-top:7px"><input type="checkbox" id="escBol" style="width:auto"> Mostrar bolinhas de acúmulo</label>
      <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="escDst" style="width:auto"> Só os pontos destacados</label>
      <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="escRtl" style="width:auto"> Mostrar os números (rótulos)</label>
      <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="escLeg" style="width:auto"> Mostrar a legenda</label>
      <button id="escPts" style="width:100%;margin-top:7px">Criar pontos de acúmulo (camada)</button>
      <div id="escInfo" style="margin-top:6px;font-size:10.5px;color:var(--ink-dim,#999)"></div>`;
    document.body.appendChild(d);
    const $ = id => document.getElementById(id), salva = () => { try { localStorage.setItem('linhaspro_escanim', JSON.stringify(ESC.p)); } catch (_) {} };
    $('escPlay').onclick = () => { if (ESC.run) ESC.run.play = !ESC.run.play; };
    $('escX').onclick = () => escParar();
    $('escDens').oninput = () => { ESC.p.dens = +$('escDens').value; escAjusta(); salva(); };
    $('escVel').oninput = () => { ESC.p.vel = +$('escVel').value; salva(); };
    $('escRot').onchange = () => { const v = Math.max(0, +$('escRot').value || 0); if (ESC.run && ESC.run.D.porSetas) ESC.p.minSetas = v; else ESC.p.rotulo = v; salva(); };
    $('escRec').onclick = () => { const b = $('escRec'); if (CHV.rec) { CHV.rec.stop(); return; } chvGravar(); if (CHV.rec) { const st = CHV.rec.onstop; b.textContent = '⏹'; CHV.rec.onstop = function () { st.apply(this, arguments); b.textContent = '⏺'; }; } };
    $('escPts').onclick = escCriaPontos;
    d.querySelectorAll('input[data-evis]').forEach(inp => inp.onchange = () => { const o = CHV.p.ocultas = (CHV.p.ocultas || []).slice(); o[+inp.dataset.evis] = !inp.checked; try { localStorage.setItem('linhaspro_chuva2', JSON.stringify(CHV.p)); } catch (_) {} _escSincVis(); });
    // setas: ocultar direto / inverso
    d.querySelector('#escLegSet').innerHTML = `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="escVisD" style="width:auto;margin:0"><span style="color:#1e3fe0">▲</span> direto (no sentido da linha)</label><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="escVisI" style="width:auto;margin:0"><span style="color:#d62828">▲</span> inverso</label><div>mais rápida = mais declive</div>`;
    $('escVisD').onchange = () => { ESC.p.ocD = !$('escVisD').checked; salva(); };
    $('escVisI').onchange = () => { ESC.p.ocI = !$('escVisI').checked; salva(); };
    $('escBol').onchange = () => { ESC.p.bolas = $('escBol').checked; salva(); S.ovDirty = true; };
    $('escDst').onchange = () => { ESC.p.soDest = $('escDst').checked; salva(); S.ovDirty = true; };
    $('escRtl').onchange = () => { ESC.p.rotulos = $('escRtl').checked; salva(); S.ovDirty = true; };
    $('escLeg').onchange = () => { ESC.p.legenda = $('escLeg').checked; salva(); $('escLegBox').style.display = ESC.p.legenda === false ? 'none' : ''; };
    lpArrastavel(d, d.firstElementChild);
  }
  const $ = id => document.getElementById(id), ps = ESC.run && ESC.run.D.porSetas; $('escDens').value = ESC.p.dens; $('escVel').value = ESC.p.vel; $('escRot').value = ps ? ESC.p.minSetas : ESC.p.rotulo;
  $('escRotL').textContent = ps ? 'Destacar pontos com quantas setas chegando (ou mais)' : 'Destacar pontos com quantos metros de linha drenando (ou mais)';
  _escSincVis(); $('escVisD').checked = !ESC.p.ocD; $('escVisI').checked = !ESC.p.ocI;
  $('escBol').checked = ESC.p.bolas !== false; $('escDst').checked = !!ESC.p.soDest; $('escRtl').checked = ESC.p.rotulos !== false; $('escLeg').checked = ESC.p.legenda !== false; $('escLegBox').style.display = ESC.p.legenda === false ? 'none' : '';
  d.querySelector('#escLegCls').style.display = ps ? 'none' : ''; d.querySelector('#escLegSet').style.display = ps ? '' : 'none';
  d.querySelector('#escLegBola').textContent = ps ? 'encontro de setas: a água das duas partes junta ali (tamanho = nº de setas × declividade)' : 'ponto baixo da linha: a água junta ali (número = metros de linha drenando)'; d.style.display = 'block';
}
function escAtualizaPainel() {
  const R = ESC.run, el = document.getElementById('escInfo'); if (!R || !el) return;
  document.getElementById('escPlay').textContent = R.play ? '⏸' : '▶'; if (R.quadro % 15) return;
  const big = R.D.pocos.filter(escForte).length, ps = R.D.porSetas, mx = R.D.pocos.reduce((m, p) => Math.max(m, ps ? p.nset : p.contrib), 0);
  el.textContent = `${R.D.L.length} linhas · ${R.D.pocos.length} encontros (${big} destacados; maior ${Math.round(mx)}${ps ? ' setas' : ' m'}) · ${R.D.saidas.length} saídas`;
}
function escCriaPontos() {
  const R = ESC.run; if (!R) return; pushState();
  const lid = getOrCreateLayer('ACUMULO_LINHAS', '#2882ff'), lid2 = getOrCreateLayer('SAIDA_AGUA_LINHAS', '#37d67a'); let n = 0, m = 0;
  R.D.pocos.forEach(p => { if (!escForte(p)) return; const z = R.mdt ? elevWorld(p.x, p.y, R.mdt) : null; ents.push({ id: newId(), type: 'point', pts: [[p.x, p.y]], layer: lid, meta: { TIPO: 'ENCONTRO', CONTRIB_M: Math.round(p.contrib), N_SETAS: p.nset || 0, DECL_MED: p.nset ? +(p.somaDec / p.nset).toFixed(2) : 0, Z: z == null ? 0 : +z.toFixed(2) } }); n++; });
  R.D.saidas.forEach(p => { if (!escForte(p)) return; ents.push({ id: newId(), type: 'point', pts: [[p.x, p.y]], layer: lid2, meta: { TIPO: 'SAIDA_PONTA', CONTRIB_M: Math.round(p.contrib) } }); m++; });
  renderLayers(); S.dirty = true;
  log(`Criados ${n} ponto(s) de acúmulo em ACUMULO_LINHAS e ${m} saída(s) em SAIDA_AGUA_LINHAS (só os destacados; atributos N_SETAS, DECL_MED e CONTRIB_M).`, 'g');
}
function escParar() { if (ESC._camadas) { ESC._camadas.forEach(l => l.on = true); ESC._camadas = null; renderLayers(); S.dirty = true; } ESC.run = null; const d = document.getElementById('escPanel'); if (d) d.style.display = 'none'; S.ovDirty = true; }
{ const _ci = chvIniciar; chvIniciar = function () { escParar(); return _ci.apply(this, arguments); }; }
window.addEventListener('keydown', ev => {
  if (!ESC.run) return; const t = ev.target, campo = t && /INPUT|TEXTAREA|SELECT/.test(t.tagName) && t.id !== 'cmd';
  if (ev.key === 'Escape' && !campo) escParar();
  else if (ev.key === ' ' && !campo && !(t && t.id === 'cmd' && t.value)) { ev.preventDefault(); ev.stopImmediatePropagation(); ESC.run.play = !ESC.run.play; }
}, true);
Object.assign(ALIASES, { 'ESCANIM': 'ESCANIM', 'SETASANIM': 'ESCANIM', 'ANIMSETAS': 'ESCANIM', 'ESCOAMENTOANIMADO': 'ESCANIM', 'ESCLINHAS': 'ESCANIM' });
if (typeof CMD_DESC !== 'undefined') CMD_DESC.ESCANIM = 'Escoamento animado nas linhas — água correndo nos sulcos e pontos baixos';
{ const _stE = startTool; startTool = function (c) { if (c === 'ESCANIM') { try { LAST_CMD = c; } catch (_) {} tool.reset(); escIniciar(); return; } return _stE.apply(this, arguments); }; }
(function () { function add() { try {
  if (document.querySelector('#ribbon .rb[data-cmd="ESCANIM"]')) return;
  const ref = document.querySelector('#ribbon .rb[data-cmd="SETASESC"]'); if (!ref) return;
  ref.insertAdjacentHTML('afterend', `<div class="rb lg" data-cmd="ESCANIM" title="Escoamento animado nas linhas (ESCANIM) — água correndo dentro das linhas de plantio, pontos baixos onde ela junta e saídas pelas pontas" style="--ic:#4a9cff"><svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 8c5-3 13-3 18 0M3 15c5-3 13-3 18 0"/><path d="M6 6.5l2 .3M11 5.6l2 0M16 6.1l2 .5M6 13.5l2 .3M11 12.6l2 0M16 13.1l2 .5" class="a"/><circle cx="12" cy="19" r="2" class="f a2"/></svg><span>Escoamento animado</span></div>`);
  ref.parentElement.querySelector('[data-cmd="ESCANIM"]').onclick = () => startTool('ESCANIM');
} catch (_) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(add, 130)); else setTimeout(add, 130); })();
