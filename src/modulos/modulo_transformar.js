/* =====================================================================
   MOVE (M) · COPY (CO) · MIRROR (MI) no estilo do Civil 3D / AutoCAD
   - sem nada selecionado: pede pra selecionar (clique/janela/cerca) e Enter
   - prévia ao vivo seguindo o mouse (laranja) + linha elástica
   - MOVE/COPY: clique o 2º ponto OU digite a distância na direção do mouse
     (ou "dx,dy"); Enter no 2º ponto do MOVE usa o último deslocamento.
     COPY continua copiando até Enter / botão direito; [D] desfaz a última cópia.
   - MIRROR: 1º e 2º ponto da linha de espelhamento (o espelho acompanha o
     mouse); depois "Apagar objetos de origem? [Sim/Não] <Não>"
   - ORTHO (F8) trava em 0/90° (o OSNAP manda quando estiver marcando ponto)
   ===================================================================== */
const TRF = { cmd: null, pend: null, ult: null, copias: [] };
const _trNome = { MOVE: 'MOVE', COPY: 'COPY', MIRROR: 'MIRROR' };
function _trOrtho(a, p, clique) {
  if (!S.ortho || !a) return p;
  if (clique) { try { if (typeof getSnap === 'function' && getSnap(S.mouse.x, S.mouse.y)) return p; } catch (_) {} }
  const dx = p[0] - a[0], dy = p[1] - a[1];
  return Math.abs(dx) >= Math.abs(dy) ? [p[0], a[1]] : [a[0], p[1]];
}
function _trPrompt() {
  const n = tool.name, c = TRF.cmd;
  if (n === 'tr_base') setPrompt(`${c} · Ponto base:`);
  else if (n === 'tr_dest' && c === 'MOVE') setPrompt(`MOVE · Segundo ponto (ou distância na direção do mouse)${TRF.ult ? ' <usar último deslocamento>' : ''}:`);
  else if (n === 'tr_dest') setPrompt(`COPY · Segundo ponto (ou distância) ou [Desfazer/Sair] <Sair>:`);
  else if (n === 'mi_p1') setPrompt('MIRROR · Primeiro ponto da linha de espelhamento:');
  else if (n === 'mi_p2') setPrompt('MIRROR · Segundo ponto da linha de espelhamento:');
  else if (n === 'mi_del') setPrompt('MIRROR · Apagar objetos de origem? [Sim/Não] <Não>:');
}
function _trStart(cmd) {
  TRF.cmd = cmd; TRF.copias = [];
  if (selection.size === 0) {
    tool.reset(); TRF.pend = cmd;
    setPrompt(`${cmd} · Selecione os objetos (clique, janela ou cerca F) e dê Enter:`);
    log(`${cmd}: selecione os objetos e dê Enter (ou botão direito).`, 'p'); return;
  }
  _trInicia();
}
function _trInicia() {
  const cmd = TRF.cmd; TRF.pend = null;
  const sel = _selEnts();
  if (!sel.length) { log(`${cmd}: nada selecionado.`, 'e'); tool.reset(); return; }
  tool.reset(); tool.movingEnts = sel; tool.name = cmd === 'MIRROR' ? 'mi_p1' : 'tr_base';
  log(`${cmd}: ${sel.length} objeto(s).`, 'p'); _trPrompt();
}
startMoveTool = function () { _trStart('MOVE'); };
startCopyTool = function () { _trStart('COPY'); };
startMirrorTool = function () { _trStart('MIRROR'); };

function _trClone(e, pts) { const k = _cloneEnt(e, pts); if (e.cft) k.cft = JSON.parse(JSON.stringify(e.cft)); if (e.type) k.type = e.type; return k; }
function _trFim() { if (typeof _bbReset === 'function') _bbReset(); renderLayers(); if (typeof updateProps === 'function') updateProps(); S.dirty = true; }
function _trDesloca(d) {
  const [dx, dy] = d, lista = tool.movingEnts; pushState();
  if (TRF.cmd === 'MOVE') {
    lista.forEach(e => { e.pts = e.pts.map(p => [p[0] + dx, p[1] + dy]); });
    TRF.ult = [dx, dy];
    log(`MOVE: ${lista.length} objeto(s) movido(s) (dx ${dx.toFixed(2)} m, dy ${dy.toFixed(2)} m).`, 'g');
    tool.reset(); TRF.cmd = null; _trFim(); return;
  }
  const ids = lista.map(e => _trClone(e, e.pts.map(p => [p[0] + dx, p[1] + dy])).id);
  TRF.copias.push(ids); TRF.ult = [dx, dy];
  log(`COPY: ${ids.length} cópia(s) (dx ${dx.toFixed(2)} m, dy ${dy.toFixed(2)} m). Próximo ponto ou Enter pra sair.`, 'g');
  _trFim(); _trPrompt();
}
function _trRefl(a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
  if (L2 < 1e-12) return null;
  return p => { const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2, px = a[0] + t * dx, py = a[1] + t * dy; return [2 * px - p[0], 2 * py - p[1]]; };
}
function _trEspelha(apagar) {
  const f = _trRefl(tool.base, TRF.p2); if (!f) { log('MIRROR: linha inválida (pontos iguais).', 'e'); tool.reset(); return; }
  const src = tool.movingEnts.slice(); pushState();
  const ang = Math.atan2(TRF.p2[1] - tool.base[1], TRF.p2[0] - tool.base[0]) * 180 / Math.PI;
  src.forEach(e => { const k = _trClone(e, e.pts.map(f)); if (k.ang != null) k.ang = ((180 - 2 * ang - k.ang) % 720 + 720) % 360; });
  if (apagar) { const ids = new Set(src.map(e => e.id)); ents = ents.filter(e => !ids.has(e.id)); selection.clear(); }
  log(`MIRROR: ${src.length} objeto(s) espelhado(s)${apagar ? ' (origem apagada)' : ''}.`, 'g');
  tool.reset(); TRF.cmd = null; _trFim();
}
function _trDesfazCopia() {
  const ids = TRF.copias.pop(); if (!ids) { log('COPY: nenhuma cópia pra desfazer.', 'p'); return; }
  const s = new Set(ids); ents = ents.filter(e => !s.has(e.id)); log('COPY: última cópia desfeita.', 'p'); _trFim(); _trPrompt();
}
function _trSair() { const n = TRF.cmd; tool.reset(); TRF.cmd = null; TRF.pend = null; if (n) log(`${n} encerrado.`, 'p'); setPrompt('Comando:'); S.dirty = true; }

/* cliques */
{ const _eop = edOnPick; edOnPick = function (p) {
    const n = tool.name || '';
    if (!(n.startsWith('tr_') || n.startsWith('mi_')) || !TRF.cmd) return _eop.apply(this, arguments);
    if (n === 'tr_base') { tool.base = p; tool.name = 'tr_dest'; _trPrompt(); return true; }
    if (n === 'tr_dest') { const q = _trOrtho(tool.base, p, true); _trDesloca([q[0] - tool.base[0], q[1] - tool.base[1]]); return true; }
    if (n === 'mi_p1') { tool.base = p; tool.name = 'mi_p2'; _trPrompt(); return true; }
    if (n === 'mi_p2') { TRF.p2 = _trOrtho(tool.base, p, true); if (!_trRefl(tool.base, TRF.p2)) return true; tool.name = 'mi_del'; _trPrompt(); return true; }
    if (n === 'mi_del') { _trEspelha(false); return true; }
    return true;
  }; }
/* teclado */
function _trTecla(ev) {
  if (ev.key !== 'Enter' && ev.code !== 'Space') return;
  const inp = ev.target, raw = (inp.value || '').trim(), up = raw.toUpperCase();
  if (TRF.pend) {
    if (raw) return;
    ev.preventDefault(); ev.stopImmediatePropagation(); inp.value = '';
    if (selection.size) _trInicia(); else { const c = TRF.pend; TRF.pend = null; tool.reset(); log(`${c} cancelado: nada selecionado.`, 'p'); }
    return;
  }
  const n = tool.name || '';
  if (!(n.startsWith('tr_') || n.startsWith('mi_')) || !TRF.cmd) return;
  if (ev.code === 'Space' && raw && !/^[a-zA-Z]+$/.test(raw)) return;
  ev.preventDefault(); ev.stopImmediatePropagation(); inp.value = '';
  const num = s => { const v = parseFloat(String(s).replace(',', '.')); return isFinite(v) ? v : null; };
  const par = raw.replace(/^@/, '').match(/^(-?[\d.]+)\s*[;,]\s*(-?[\d.]+)$/) || raw.replace(/^@/, '').match(/^(-?[\d.,]+)\s*;\s*(-?[\d.,]+)$/);
  if (par) { par[1] = String(par[1]).replace(',', '.'); par[2] = String(par[2]).replace(',', '.'); }
  if (n === 'tr_base') {
    if (!raw) { _trSair(); return; }
    if (par) edOnPick([+par[1], +par[2]]);
    return;
  }
  if (n === 'tr_dest') {
    if (TRF.cmd === 'COPY' && /^(S|SAIR|E|EXIT)$/.test(up)) { _trSair(); return; }
    if (TRF.cmd === 'COPY' && /^(D|U|DESFAZER|UNDO)$/.test(up)) { _trDesfazCopia(); return; }
    if (!raw) { if (TRF.cmd === 'MOVE' && TRF.ult) _trDesloca(TRF.ult); else _trSair(); return; }
    if (par && (raw.includes(';') || raw.startsWith('@'))) { _trDesloca([+par[1], +par[2]]); return; }
    const d = /^-?[\d]+([.,]\d+)?$/.test(raw) ? num(raw) : null;
    if (d != null) {
      const q = _trOrtho(tool.base, [S.mouse.wx, S.mouse.wy]); const vx = q[0] - tool.base[0], vy = q[1] - tool.base[1], L = Math.hypot(vx, vy);
      if (L < 1e-9) { log(`${TRF.cmd}: mova o mouse pra mostrar a direção e digite a distância.`, 'e'); return; }
      _trDesloca([vx / L * d, vy / L * d]); return;
    }
    log(`${TRF.cmd}: valor não entendido. Digite a distância (ex.: 25) ou dx;dy (ex.: 10;5).`, 'e'); return;
  }
  if (n === 'mi_p1' || n === 'mi_p2') { if (!raw) { _trSair(); return; } if (par) edOnPick([+par[1], +par[2]]); return; }
  if (n === 'mi_del') {
    if (/^(S|SIM|Y|YES)$/.test(up)) _trEspelha(true);
    else if (!raw || /^(N|NAO|NÃO|NO)$/.test(up)) _trEspelha(false);
    else log('MIRROR: responda S (sim) ou N (não).', 'e');
  }
}
(function () { const inp = document.getElementById('cmd'); if (inp) inp.addEventListener('keydown', _trTecla, true); })();
window.addEventListener('keydown', ev => {
  if (ev.key !== 'Escape') return;
  const n = tool.name || '';
  if (TRF.pend || ((n.startsWith('tr_') || n.startsWith('mi_')) && TRF.cmd)) _trSair();
}, true);
/* botão direito = Enter */
{ const _erc = edRightClick; edRightClick = function () {
    if (TRF.pend) { if (selection.size) _trInicia(); else { TRF.pend = null; tool.reset(); } return true; }
    const n = tool.name || '';
    if ((n.startsWith('tr_') || n.startsWith('mi_')) && TRF.cmd) {
      if (n === 'mi_del') _trEspelha(false);
      else if (n === 'tr_dest' && TRF.cmd === 'MOVE' && TRF.ult) _trDesloca(TRF.ult);
      else _trSair();
      return true;
    }
    return _erc.apply(this, arguments);
  }; }
/* prévia */
function _trDesenhaEnts(lista, f) {
  let nv = 0;
  for (const e of lista) {
    const P = e.type === 'spline' && typeof smoothCatmull === 'function' ? smoothCatmull(e.pts) : e.pts; if (!P || !P.length) continue;
    const passo = Math.max(1, Math.floor(P.length / 400)); nv += P.length / passo; if (nv > 60000) break;
    ctx.beginPath();
    for (let i = 0; i < P.length; i += passo) { const q = f(P[i]); if (i) ctx.lineTo(w2sx(q[0]), w2sy(q[1])); else ctx.moveTo(w2sx(q[0]), w2sy(q[1])); }
    const L = f(P[P.length - 1]); ctx.lineTo(w2sx(L[0]), w2sy(L[1]));
    if (e.closed) ctx.closePath();
    if (P.length === 1) ctx.rect(w2sx(L[0]) - 3, w2sy(L[1]) - 3, 6, 6);
    ctx.stroke();
  }
}
{ const _dro = edDrawOverlay; edDrawOverlay = function () {
    try { _dro(); } catch (_) {}
    const t = tool, n = t.name || '';
    if (!TRF.cmd || !(n.startsWith('tr_') || n.startsWith('mi_')) || !t.movingEnts) return;
    try {
      ctx.save();
      const m = [S.mouse.wx, S.mouse.wy];
      if (t.base) { const bx = w2sx(t.base[0]), by = w2sy(t.base[1]); ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(bx - 6, by); ctx.lineTo(bx + 6, by); ctx.moveTo(bx, by - 6); ctx.lineTo(bx, by + 6); ctx.stroke(); }
      let txt = null, p = null;
      if (n === 'tr_dest') {
        p = _trOrtho(t.base, m); const dx = p[0] - t.base[0], dy = p[1] - t.base[1];
        ctx.strokeStyle = 'rgba(255,190,90,.9)'; ctx.lineWidth = 1.3; _trDesenhaEnts(t.movingEnts, q => [q[0] + dx, q[1] + dy]);
        txt = Math.hypot(dx, dy).toFixed(2).replace('.', ',') + ' m' + (TRF.cmd === 'COPY' ? ' (cópia)' : '');
      } else if (n === 'mi_p2' || n === 'mi_del') {
        p = n === 'mi_del' ? TRF.p2 : _trOrtho(t.base, m); const f = _trRefl(t.base, p);
        if (f) {
          // linha de espelhamento estendida
          const dx = p[0] - t.base[0], dy = p[1] - t.base[1], L = Math.hypot(dx, dy), k = 4000 / S.scale / L;
          ctx.setLineDash([10, 4, 2, 4]); ctx.strokeStyle = 'rgba(127,211,255,.85)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(w2sx(t.base[0] - dx * k), w2sy(t.base[1] - dy * k)); ctx.lineTo(w2sx(p[0] + dx * k), w2sy(p[1] + dy * k)); ctx.stroke();
          ctx.setLineDash([]); ctx.strokeStyle = 'rgba(255,190,90,.9)'; ctx.lineWidth = 1.3; _trDesenhaEnts(t.movingEnts, f);
          if (n === 'mi_p2') { let g = Math.atan2(dy, dx) * 180 / Math.PI; g = (g + 360) % 360; txt = g.toFixed(1).replace('.', ',') + '°'; }
        }
      }
      if (p && n !== 'mi_del') { ctx.setLineDash([7, 5]); ctx.strokeStyle = 'rgba(255,170,60,.95)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(w2sx(t.base[0]), w2sy(t.base[1])); ctx.lineTo(w2sx(p[0]), w2sy(p[1])); ctx.stroke(); ctx.setLineDash([]); }
      if (txt) {
        ctx.font = '11px Consolas, monospace'; const tw = ctx.measureText(txt).width, mx = w2sx(m[0]) + 16, my = w2sy(m[1]) - 44;
        ctx.fillStyle = 'rgba(30,30,30,.92)'; ctx.strokeStyle = '#007acc'; ctx.fillRect(mx, my, tw + 10, 17); ctx.strokeRect(mx, my, tw + 10, 17);
        ctx.fillStyle = '#ffd23f'; ctx.textAlign = 'left'; ctx.fillText(txt, mx + 5, my + 12);
      }
      ctx.restore();
    } catch (_) {}
  }; }
