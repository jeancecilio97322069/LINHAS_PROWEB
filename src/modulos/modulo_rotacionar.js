/* =====================================================================
   ROTATE (RO) no estilo do Civil 3D / AutoCAD
   1) Selecione objetos (se nada estiver selecionado: clique/janela/cerca e Enter)
   2) Ponto base
   3) Ângulo de rotação ou [Cópia/Referência] <último>:
      - o desenho gira junto com o mouse (prévia tracejada + linha elástica)
      - clique = gira até o mouse · número + Enter = gira esse valor
      - Enter vazio = repete o último ângulo · C = gira uma CÓPIA · R = referência
      - ORTHO (F8) trava em múltiplos de 90° · OSNAP vale nos cliques
   Ângulo anti-horário positivo, 0° = leste (igual ao AutoCAD).
   ===================================================================== */
const ROT = { ult: 0, pend: false };
try { ROT.ult = +(localStorage.getItem('linhaspro_rot_ult') || 0) || 0; } catch (_) {}
const _rotNum = s => { const v = parseFloat(String(s).replace(',', '.')); return isFinite(v) ? v : null; };
const _rotFmt = v => (Math.round(v * 1000) / 1000).toString().replace('.', ',');
const _rotAng = (a, b) => { let g = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; if (S.ortho) g = Math.round(g / 90) * 90; return (g + 360) % 360; };
function _rotPrompt() {
  const t = tool, cp = ROT.copia ? ' · CÓPIA' : '';
  if (t.name === 'rot_base') setPrompt(`ROTATE · Ponto base${cp}:`);
  else if (t.name === 'rot_ang') setPrompt(`ROTATE · Ângulo de rotação ou [Cópia/Referência] <${_rotFmt(ROT.ult)}>${cp}:`);
  else if (t.name === 'rot_ref1') setPrompt(`ROTATE · Ângulo de referência <0> (digite ou clique 2 pontos)${cp}:`);
  else if (t.name === 'rot_ref2') setPrompt(`ROTATE · Segundo ponto da referência${cp}:`);
  else if (t.name === 'rot_new') setPrompt(`ROTATE · Novo ângulo (digite ou clique)${cp}:`);
}
startRotateTool = function () {
  ROT.copia = false; ROT.ref = 0;
  if (selection.size === 0) {
    tool.reset(); ROT.pend = true;
    setPrompt('ROTATE · Selecione os objetos (clique, janela ou cerca F) e dê Enter:');
    log('ROTATE: selecione os objetos e dê Enter (ou botão direito).', 'p'); return;
  }
  _rotInicia();
};
function _rotInicia() {
  ROT.pend = false;
  const sel = typeof _selEnts === 'function' ? _selEnts() : ents.filter(e => selection.has(e.id));
  if (!sel.length) { log('ROTATE: nada selecionado.', 'e'); tool.reset(); return; }
  tool.reset(); tool.name = 'rot_base'; tool.movingEnts = sel;
  log(`ROTATE: ${sel.length} objeto(s). Ponto base:`, 'p'); _rotPrompt();
}
function _rotExecuta(deg) {
  const base = tool.base, th = deg * Math.PI / 180, c = Math.cos(th), s = Math.sin(th);
  const rot = p => { const x = p[0] - base[0], y = p[1] - base[1]; return [base[0] + x * c - y * s, base[1] + x * s + y * c]; };
  const lista = tool.movingEnts; pushState();
  lista.forEach(e => {
    const novo = e.pts.map(rot);
    if (ROT.copia) { const k = _cloneEnt(e, novo); if (e.cft) k.cft = JSON.parse(JSON.stringify(e.cft)); if (e.type === 'spline' || e.type === 'arc') k.type = e.type; if (k.ang != null) k.ang = ((k.ang - deg) % 360 + 360) % 360; }
    else { e.pts = novo; if (e.ang != null) e.ang = ((e.ang - deg) % 360 + 360) % 360; }
  });
  ROT.ult = Math.round(deg * 1e6) / 1e6; try { localStorage.setItem('linhaspro_rot_ult', String(ROT.ult)); } catch (_) {}
  if (typeof _bbReset === 'function') _bbReset(); renderLayers(); if (typeof updateProps === 'function') updateProps();
  log(`ROTATE: ${lista.length} objeto(s) ${ROT.copia ? 'copiado(s) e ' : ''}girado(s) ${_rotFmt(deg)}° (anti-horário).`, 'g');
  ROT.copia = false; tool.reset(); S.dirty = true;
}
/* ângulo da prévia conforme a etapa */
function _rotAnguloAtual(p) {
  if (tool.name === 'rot_ang') return _rotAng(tool.base, p);
  if (tool.name === 'rot_new') return _rotAng(tool.base, p) - ROT.ref;
  return null;
}
/* cliques */
{ const _eop = edOnPick; edOnPick = function (p) {
    if (!tool.name || !tool.name.startsWith('rot_')) return _eop.apply(this, arguments);
    if (tool.name === 'rot_base') { tool.base = p; tool.name = 'rot_ang'; _rotPrompt(); return true; }
    if (tool.name === 'rot_ang') { _rotExecuta(_rotAng(tool.base, p)); return true; }
    if (tool.name === 'rot_ref1') { ROT.r1 = p; tool.name = 'rot_ref2'; _rotPrompt(); return true; }
    if (tool.name === 'rot_ref2') { ROT.ref = _rotAng(ROT.r1, p); tool.name = 'rot_new'; log(`ROTATE: referência ${_rotFmt(ROT.ref)}°.`, 'p'); _rotPrompt(); return true; }
    if (tool.name === 'rot_new') { _rotExecuta(_rotAnguloAtual(p)); return true; }
    return true;
  }; }
/* teclado na linha de comando (antes do tratamento padrão) */
function _rotTecla(ev) {
  if (ev.key !== 'Enter' && ev.code !== 'Space') return;
  const inp = ev.target, raw = (inp.value || '').trim(), up = raw.toUpperCase();
  if (ROT.pend) {
    if (raw) return;   // digitou um comando: deixa seguir
    ev.preventDefault(); ev.stopImmediatePropagation(); inp.value = '';
    if (selection.size) _rotInicia(); else { ROT.pend = false; tool.reset(); log('ROTATE cancelado: nada selecionado.', 'p'); }
    return;
  }
  if (!tool.name || !tool.name.startsWith('rot_')) return;
  if (ev.code === 'Space' && raw && !/^[a-zA-Z]+$/.test(raw)) return;   // espaço no meio de número digitado
  ev.preventDefault(); ev.stopImmediatePropagation(); inp.value = '';
  if (/^(C|COPIA|CÓPIA|COPY)$/.test(up) && tool.name !== 'rot_base') { ROT.copia = !ROT.copia; log(ROT.copia ? 'ROTATE: vai girar uma CÓPIA (os originais ficam).' : 'ROTATE: vai girar os próprios objetos.', 'p'); _rotPrompt(); return; }
  if (/^(R|REF|REFERENCIA|REFERÊNCIA|REFERENCE)$/.test(up) && tool.name === 'rot_ang') { tool.name = 'rot_ref1'; _rotPrompt(); return; }
  if (/^(P|PONTOS|POINTS)$/.test(up) && tool.name === 'rot_new') { return; }
  const v = raw === '' ? null : _rotNum(raw);
  if (tool.name === 'rot_base') { if (raw === '') { tool.reset(); log('ROTATE cancelado.', 'p'); } else if (/^-?[\d.]+\s*[,;]\s*-?[\d.]+$/.test(raw)) { const [x, y] = raw.split(/[,;]/).map(Number); edOnPick([x, y]); } return; }
  if (tool.name === 'rot_ang') { _rotExecuta(v == null ? ROT.ult : v); return; }
  if (tool.name === 'rot_ref1') { ROT.ref = v == null ? 0 : v; tool.name = 'rot_new'; _rotPrompt(); return; }
  if (tool.name === 'rot_new') { if (v == null) { log('ROTATE: digite o novo ângulo ou clique.', 'e'); return; } _rotExecuta(v - ROT.ref); return; }
}
(function () { const inp = document.getElementById('cmd'); if (inp) inp.addEventListener('keydown', _rotTecla, true); })();
window.addEventListener('keydown', ev => { if (ev.key === 'Escape' && (ROT.pend || (tool.name || '').startsWith('rot_'))) { ROT.pend = false; ROT.copia = false; if ((tool.name || '').startsWith('rot_')) { tool.reset(); log('ROTATE cancelado.', 'p'); } else setPrompt('Comando:'); } }, true);
/* botão direito = Enter */
{ const _erc = edRightClick; edRightClick = function () {
    if (ROT.pend) { if (selection.size) _rotInicia(); else { ROT.pend = false; tool.reset(); } return true; }
    if ((tool.name || '').startsWith('rot_')) { if (tool.name === 'rot_ang') _rotExecuta(ROT.ult); else if (tool.name === 'rot_base') { tool.reset(); } return true; }
    return _erc.apply(this, arguments);
  }; }
/* prévia: objetos girando com o mouse + linha elástica + ângulo */
{ const _droR = edDrawOverlay; edDrawOverlay = function () {
    try { _droR(); } catch (_) {}
    const t = tool; if (!t.name || !t.name.startsWith('rot_') || !t.movingEnts) return;
    try {
      const p = [S.mouse.wx, S.mouse.wy]; ctx.save();
      if (t.base) { const bx = w2sx(t.base[0]), by = w2sy(t.base[1]);
        ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(bx - 6, by); ctx.lineTo(bx + 6, by); ctx.moveTo(bx, by - 6); ctx.lineTo(bx, by + 6); ctx.stroke(); }
      if (t.name === 'rot_ref2' && ROT.r1) { ctx.setLineDash([5, 4]); ctx.strokeStyle = '#7fd3ff'; ctx.beginPath(); ctx.moveTo(w2sx(ROT.r1[0]), w2sy(ROT.r1[1])); ctx.lineTo(w2sx(p[0]), w2sy(p[1])); ctx.stroke(); }
      const ang = t.base ? _rotAnguloAtual(p) : null;
      if (ang != null) {
        const th = ang * Math.PI / 180, c = Math.cos(th), s = Math.sin(th), b = t.base;
        // linha elástica tracejada do ponto base até o mouse
        ctx.setLineDash([7, 5]); ctx.strokeStyle = 'rgba(255,170,60,.95)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(w2sx(b[0]), w2sy(b[1])); ctx.lineTo(w2sx(p[0]), w2sy(p[1])); ctx.stroke();
        // objetos girados (prévia)
        ctx.setLineDash([]); ctx.strokeStyle = 'rgba(255,190,90,.9)'; ctx.lineWidth = 1.3;
        let nv = 0;
        for (const e of t.movingEnts) {
          const P = e.type === 'spline' && typeof smoothCatmull === 'function' ? smoothCatmull(e.pts) : e.pts; if (!P || !P.length) continue;
          const passo = Math.max(1, Math.floor(P.length / 400)); nv += P.length / passo; if (nv > 60000) break;
          ctx.beginPath();
          for (let i = 0; i < P.length; i += passo) { const x = P[i][0] - b[0], y = P[i][1] - b[1], sx = w2sx(b[0] + x * c - y * s), sy = w2sy(b[1] + x * s + y * c); if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy); }
          const L = P[P.length - 1], x = L[0] - b[0], y = L[1] - b[1]; ctx.lineTo(w2sx(b[0] + x * c - y * s), w2sy(b[1] + x * s + y * c));
          if (e.closed) ctx.closePath();
          if (P.length === 1) { const q = [b[0] + (P[0][0] - b[0]) * c - (P[0][1] - b[1]) * s, b[1] + (P[0][0] - b[0]) * s + (P[0][1] - b[1]) * c]; ctx.rect(w2sx(q[0]) - 3, w2sy(q[1]) - 3, 6, 6); }
          ctx.stroke();
        }
        // arco do ângulo e valor
        const bx = w2sx(b[0]), by = w2sy(b[1]), R = 28, a0 = t.name === 'rot_new' ? -ROT.ref * Math.PI / 180 : 0;
        ctx.strokeStyle = 'rgba(127,211,255,.9)'; ctx.beginPath(); ctx.arc(bx, by, R, a0, a0 - th, th > 0); ctx.stroke();
        const txt = _rotFmt(Math.round(((ang % 360) + 360) % 360 * 100) / 100) + '°' + (ROT.copia ? ' (cópia)' : '');
        ctx.font = '11px Consolas, monospace'; const tw = ctx.measureText(txt).width, mx = w2sx(p[0]) + 16, my = w2sy(p[1]) - 44;
        ctx.fillStyle = 'rgba(30,30,30,.92)'; ctx.strokeStyle = '#007acc'; ctx.fillRect(mx, my, tw + 10, 17); ctx.strokeRect(mx, my, tw + 10, 17);
        ctx.fillStyle = '#ffd23f'; ctx.textAlign = 'left'; ctx.fillText(txt, mx + 5, my + 12);
      }
      ctx.restore();
    } catch (_) {}
  }; }
