/* =====================================================================
   ASSISTENTE DE MELHORIAS (só para o gerente)
   PEDIR MELHORIA: circula a área com problema, escreve o pedido → o app
     manda print (sem satélite), geometria da área (coordenadas LOCAIS,
     sem georreferência), últimos comandos/parâmetros e log pro Worker,
     que abre uma issue no GitHub pro Claude corrigir.
   MELHORIAS: lista os pedidos, o link de teste de cada correção e o
     botão Publicar (junta a correção no site).
   ===================================================================== */
const ASS = { admin: null, rastro: [], laco: null, desenhando: false };

/* ---------------------------------------------------------- rastro de comandos e parâmetros */
function _assRastro(tipo, txt) { ASS.rastro.push({ t: new Date().toISOString().slice(11, 19), tipo, txt: String(txt).slice(0, 300) }); if (ASS.rastro.length > 60) ASS.rastro.shift(); }
{ const _st = startTool; startTool = function (c) { if (c && c !== 'MELHORIA' && c !== 'MELHORIAS') _assRastro('comando', c); return _st.apply(this, arguments); }; }
{ const _pr = window.prompt.bind(window); window.prompt = function (q, def) { const r = _pr(q, def); _assRastro('pergunta', String(q).replace(/\s+/g, ' ') + ' → ' + (r === null ? '(cancelou)' : r)); return r; }; }
{ const _cm = closeModal; closeModal = function () {   // guarda os valores do diálogo que estava aberto
    try { const md = document.getElementById('modal'); if (md && md.style.display !== 'none') { const tit = (md.querySelector('h3') || {}).textContent || '';
      const vals = [...md.querySelectorAll('input,select,textarea')].filter(i => i.id && !/^ass_/.test(i.id)).map(i => i.id + '=' + (i.type === 'checkbox' ? i.checked : String(i.value).slice(0, 60)));
      if (tit && vals.length) _assRastro('dialogo', tit + ': ' + vals.join(', ')); } } catch (_) {}
    return _cm.apply(this, arguments); }; }

/* ---------------------------------------------------------- servidor */
async function _assApi(path, opt) {
  const r = await fetch(_cloudURL(path), Object.assign({ headers: { 'Authorization': 'Bearer ' + (CLOUD.key || ''), 'Content-Type': 'application/json' } }, opt || {}));
  const j = await r.json().catch(() => ({ ok: false, error: 'resposta inválida (' + r.status + ')' }));
  if (!r.ok && j.ok !== false) j.ok = false; return j;
}
async function assVerificaAdmin() {
  if (!CLOUD || !CLOUD.key) { ASS.admin = false; return false; }
  try { const j = await _assApi('/api/melhoria/pode'); ASS.admin = !!j.ok; } catch (_) { ASS.admin = false; }
  document.querySelectorAll('#ribbon .rb[data-cmd="MELHORIA"], #ribbon .rb[data-cmd="MELHORIAS"]').forEach(b => b.style.display = ASS.admin ? '' : 'none');
  return ASS.admin;
}

/* ---------------------------------------------------------- laço (circular a área) */
function assIniciar() {
  if (ASS.admin === false) { log('Pedir melhoria: disponível só para o login Google do gerente.', 'e'); return; }
  tool.reset(); ASS.laco = []; ASS.desenhando = false; ASS.ativo = true;
  stage.style.cursor = 'crosshair';
  setPrompt('PEDIR MELHORIA · Segure o botão e circule a área com problema (Esc cancela):');
  log('> Pedir melhoria: circule com o mouse (ou o dedo) a área do problema.', 'p');
}
function _assPt(ev) { const r = cv.getBoundingClientRect(); return [s2wx(ev.clientX - r.left), s2wy(ev.clientY - r.top)]; }
cv.addEventListener('pointerdown', ev => { if (!ASS.ativo || ev.button !== 0) return; ev.preventDefault(); ev.stopImmediatePropagation(); ASS.desenhando = true; ASS.laco = [_assPt(ev)]; try { cv.setPointerCapture(ev.pointerId); } catch (_) {} }, true);
cv.addEventListener('pointermove', ev => { if (!ASS.ativo || !ASS.desenhando) return; ev.stopImmediatePropagation(); const p = _assPt(ev), u = ASS.laco[ASS.laco.length - 1];
  if (Math.hypot(w2sx(p[0]) - w2sx(u[0]), w2sy(p[1]) - w2sy(u[1])) > 3) ASS.laco.push(p); S.ovDirty = true; }, true);
cv.addEventListener('pointerup', ev => { if (!ASS.ativo || !ASS.desenhando) return; ev.stopImmediatePropagation(); ASS.desenhando = false;
  if (ASS.laco.length < 5) { log('Circule uma área maior.', 'e'); ASS.laco = []; return; }
  ASS.ativo = false; stage.style.cursor = ''; setPrompt('Comando:'); setTimeout(assDialogo, 30); }, true);
['mousedown', 'mouseup', 'click'].forEach(t => cv.addEventListener(t, ev => { if (ASS.ativo) { ev.stopImmediatePropagation(); ev.preventDefault(); } }, true));
window.addEventListener('keydown', ev => { if (ASS.ativo && ev.key === 'Escape') { ASS.ativo = false; ASS.laco = null; stage.style.cursor = ''; S.ovDirty = true; setPrompt('Comando:'); log('Pedir melhoria cancelado.', 'p'); } }, true);
function _assDesenhaLaco(c, P, tx, ty, lw) {
  if (!P || P.length < 2) return; c.save(); c.strokeStyle = '#ff2a2a'; c.lineWidth = lw || 4; c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath();
  P.forEach((p, i) => { const x = tx(p[0]), y = ty(p[1]); if (i) c.lineTo(x, y); else c.moveTo(x, y); }); if (!ASS.desenhando) c.closePath(); c.stroke(); c.restore();
}
{ const _dro3 = edDrawOverlay; edDrawOverlay = function () { try { _dro3(); } catch (_) {} if (ASS.laco && !ASS.semLaco && (ASS.ativo || ASS.dialogo)) try { _assDesenhaLaco(ctx, ASS.laco, w2sx, w2sy); } catch (_) {} }; }

/* ---------------------------------------------------------- coleta: geometria, print, rastro */
function _assDentro(p, P) { let d = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) d = !d; } return d; }
function assColetaGeometria(P) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; P.forEach(p => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, mx = (x1 - x0) * 0.5, my = (y1 - y0) * 0.5;
  const naCaixa = p => p[0] >= x0 - mx && p[0] <= x1 + mx && p[1] >= y0 - my && p[1] <= y1 + my;
  const r = v => Math.round(v * 1000) / 1000, out = [], camadas = new Map(); let nv = 0;
  for (const e of ents) {
    if (!e.pts || !e.pts.length) continue;
    const sel = selection.has(e.id), toca = e.pts.some(p => _assDentro(p, P));
    if (!toca && !sel) continue;
    let pts = e.pts;
    if (pts.length > 4000) {   // linha enorme: só o trecho perto da área (marca que foi recortada)
      const idx = pts.map((p, i) => naCaixa(p) ? i : -1).filter(i => i >= 0); if (!idx.length) continue;
      pts = pts.slice(Math.max(0, idx[0] - 5), Math.min(pts.length, idx[idx.length - 1] + 6));
    }
    nv += pts.length; if (nv > 60000) break;
    const L = (typeof LB === 'function' ? LB(e.layer) : null) || {}; camadas.set(L.name || String(e.layer), L.color || '');
    const o = { type: e.type, camada: L.name || String(e.layer), pts: pts.map(p => [r(p[0] - cx), r(p[1] - cy)]) };
    if (e.closed) o.closed = true; if (sel) o.selecionada = true; if (toca) o.dentro_do_circulo = true; if (pts !== e.pts) o.recortada_de = e.pts.length + ' vértices';
    if (e.meta && Object.keys(e.meta).length) o.meta = e.meta;
    out.push(o);
  }
  return { origem: 'coordenadas locais em metros, relativas ao centro do círculo (sem georreferência)', circulo: P.map(p => [r(p[0] - cx), r(p[1] - cy)]),
    camadas: [...camadas].map(([nome, cor]) => ({ nome, cor })), ents: out };
}
async function assPrint(P) {
  const bmAnt = S.basemap, rv = (typeof rasters !== 'undefined' ? rasters : []).map(r => [r, r.on, r.visible]);
  try {
    S.basemap = 'none'; rv.forEach(([r]) => { if ('on' in r) r.on = false; if ('visible' in r) r.visible = false; });
    ASS.semLaco = true; S.dirty = true; await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
    const xs = P.map(p => w2sx(p[0])), ys = P.map(p => w2sy(p[1])), dpr = cv.width / (cv.clientWidth || cv.width);
    const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys), mg = Math.max(60, 0.35 * Math.max(bx1 - bx0, by1 - by0));
    const sx = Math.max(0, bx0 - mg), sy = Math.max(0, by0 - mg), sw = Math.min(cv.clientWidth, bx1 + mg) - sx, sh = Math.min(cv.clientHeight, by1 + mg) - sy;
    const k = Math.min(1, 1600 / (sw * dpr)), c = document.createElement('canvas'); c.width = Math.round(sw * dpr * k); c.height = Math.round(sh * dpr * k);
    const g = c.getContext('2d'); g.fillStyle = '#15171c'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(cv, sx * dpr, sy * dpr, sw * dpr, sh * dpr, 0, 0, c.width, c.height);
    const f = dpr * k; _assDesenhaLaco(g, P, x => (w2sx(x) - sx) * f, y => (w2sy(y) - sy) * f, 4);
    return c.toDataURL('image/png').split(',')[1];
  } finally { S.basemap = bmAnt; rv.forEach(([r, on, vis]) => { if (on !== undefined) r.on = on; if (vis !== undefined) r.visible = vis; }); ASS.semLaco = false; S.dirty = true; }
}
function assLog() { return [...document.querySelectorAll('#cmdlog div')].slice(-40).map(d => d.textContent.trim()).filter(Boolean); }

/* ---------------------------------------------------------- diálogo do pedido */
function assDialogo() {
  ASS.dialogo = true; S.ovDirty = true;
  const geo = assColetaGeometria(ASS.laco), nv = geo.ents.reduce((s, e) => s + e.pts.length, 0);
  const ult = ASS.rastro.slice(-8).map(r => `<div>${r.t} · ${_dclEsc(r.tipo)}: ${_dclEsc(r.txt)}</div>`).join('') || '<div>(nenhum)</div>';
  modalHTML(`<h3>Pedir melhoria</h3>
    <div style="font-size:11px;color:var(--ink-dim);line-height:1.5">O Claude recebe o print da área circulada (sem o satélite), ${geo.ents.length} objeto(s) / ${nv} vértices da área em coordenadas locais (sem localização da fazenda), os últimos comandos e o log. Ele corrige e manda um link de teste; nada vai pro site antes de você apertar Publicar.</div>
    <label>O que está errado / o que você quer<textarea id="ass_txt" rows="5" style="width:100%;resize:vertical" placeholder="ex.: fiz OFFSET de 3 m várias vezes pra dentro da curva e as linhas saíram com quina e laço (zigue-zague)"></textarea></label>
    <details style="font-size:10.5px;color:var(--ink-dim);margin-top:4px"><summary>Últimos comandos que vão junto</summary><div style="max-height:110px;overflow:auto;font-family:monospace">${ult}</div></details>
    <div id="ass_msg" style="font-size:11px;margin-top:6px"></div>
    <div class="row"><button class="cancel" id="ass_x">Cancelar</button><button class="ok" id="ass_ok">Enviar pedido</button></div>`);
  const $ = id => document.getElementById(id); setTimeout(() => $('ass_txt') && $('ass_txt').focus(), 50);
  const fim = () => { ASS.dialogo = false; ASS.laco = null; S.ovDirty = true; };
  $('ass_x').onclick = () => { closeModal(); fim(); };
  $('ass_ok').onclick = async () => {
    const texto = $('ass_txt').value.trim(); if (texto.length < 8) { $('ass_msg').innerHTML = '<span style="color:#f66">descreva o problema</span>'; return; }
    $('ass_ok').disabled = true; $('ass_msg').textContent = 'Preparando print e dados…';
    try {
      const png = await assPrint(ASS.laco);
      $('ass_msg').textContent = 'Enviando…';
      const j = await _assApi('/api/melhoria', { method: 'POST', body: JSON.stringify({ texto, png, dados: Object.assign(geo, { comandos: ASS.rastro.slice(-30), log: assLog(), versao_app: (document.title || '') }), }) });
      if (!j.ok) throw new Error(j.error || j.reason || 'falhou');
      closeModal(); fim();
      log(`Pedido de melhoria #${j.numero} enviado. O Claude começa em instantes; acompanhe em "Melhorias" (o link de teste aparece lá quando a correção ficar pronta).`, 'g');
    } catch (e) { $('ass_ok').disabled = false; $('ass_msg').innerHTML = '<span style="color:#f66">Não deu pra enviar: ' + _dclEsc(e.message) + '</span>'; }
  };
}

/* ---------------------------------------------------------- painel de pedidos */
async function assPainel() {
  modalHTML(`<h3>Melhorias pedidas</h3><div id="ass_lista" style="font-size:11.5px;max-height:60vh;overflow:auto">Carregando…</div>
    <div class="row"><button class="cancel" id="ass_fe">Fechar</button><button class="ok" id="ass_rf">Atualizar</button></div>`);
  const $ = id => document.getElementById(id); $('ass_fe').onclick = closeModal; $('ass_rf').onclick = carrega;
  async function carrega() {
    $('ass_lista').textContent = 'Carregando…';
    const j = await _assApi('/api/melhorias').catch(e => ({ ok: false, error: e.message }));
    if (!j.ok) { $('ass_lista').innerHTML = '<span style="color:#f66">' + _dclEsc(j.error || j.reason || 'erro') + '</span>'; return; }
    if (!j.itens.length) { $('ass_lista').textContent = 'Nenhum pedido ainda.'; return; }
    $('ass_lista').innerHTML = j.itens.map(it => {
      const st = it.publicado ? '<b style="color:#37d67a">publicado</b>' : it.estado === 'closed' ? 'fechado' : it.preview ? '<b style="color:#ffd23f">pronto pra testar</b>' : it.branch ? 'Claude trabalhando / montando o teste…' : 'na fila / Claude analisando…';
      return `<div style="border:1px solid var(--line);border-radius:6px;padding:7px 9px;margin:6px 0">
        <div><b>#${it.numero}</b> ${_dclEsc(it.titulo)} <span style="float:right">${st}</span></div>
        <div style="color:var(--ink-dim);font-size:10.5px">${new Date(it.criado).toLocaleString('pt-BR')}${it.resumo ? ' · ' + _dclEsc(it.resumo) : ''}</div>
        <div style="margin-top:5px;display:flex;gap:6px;flex-wrap:wrap">
          <a href="${it.url}" target="_blank" rel="noopener" style="color:#7fd3ff">ver conversa</a>
          ${it.preview ? `<a href="${it.preview}" target="_blank" rel="noopener" style="color:#ffd23f"><b>abrir versão de teste</b></a>` : ''}
          ${it.preview && !it.publicado && it.estado !== 'closed' ? `<button data-pub="${it.numero}" style="margin-left:auto">Publicar no site</button>` : ''}
        </div></div>`; }).join('');
    $('ass_lista').querySelectorAll('[data-pub]').forEach(b => b.onclick = async () => {
      const n = b.dataset.pub; if (!confirm('Publicar a correção #' + n + ' no site (main)? Todo mundo que usa o Linhas Pro passa a ter essa versão.')) return;
      b.disabled = true; b.textContent = 'Publicando…';
      const r = await _assApi('/api/melhoria/publicar', { method: 'POST', body: JSON.stringify({ numero: +n }) });
      if (r.ok) { log('Correção #' + n + ' publicada. O site atualiza em 1–2 min (Ctrl+F5).', 'g'); carrega(); }
      else { b.disabled = false; b.textContent = 'Publicar no site'; alert('Não publicou: ' + (r.error || r.reason)); }
    });
  }
  carrega();
}

/* ---------------------------------------------------------- comandos e ribbon */
Object.assign(ALIASES, { 'MELHORIA': 'MELHORIA', 'PEDIRMELHORIA': 'MELHORIA', 'CORRIGIR': 'MELHORIA', 'MELHORIAS': 'MELHORIAS' });
if (typeof CMD_DESC !== 'undefined') { CMD_DESC.MELHORIA = 'Pedir melhoria — circula o problema e manda pro Claude corrigir'; CMD_DESC.MELHORIAS = 'Melhorias pedidas — testar e publicar'; }
{ const _stA = startTool; startTool = function (c) {
    if (c === 'MELHORIA') { assIniciar(); return; }
    if (c === 'MELHORIAS') { assPainel(); return; }
    return _stA.apply(this, arguments); }; }
(function () { function add() { try {
  if (document.querySelector('#ribbon .rb[data-cmd="MELHORIA"]')) return;
  const ref = document.querySelector('#ribbon .rb[data-cmd="SIMULAR"]') || document.querySelector('#ribbon .rb[data-cmd="FENCESEL"]'); if (!ref) return;
  const col = document.createElement('div'); col.className = ref.parentElement.className || 'rb-col'; col.id = 'rbColAssist';
  col.innerHTML = `<div class="rb sm" data-cmd="MELHORIA" style="display:none" title="Pedir melhoria (MELHORIA) — circule o problema e o Claude corrige"><svg viewBox="0 0 24 24" width="16" height="16"><ellipse cx="11" cy="11" rx="8" ry="6" class="r"/><path d="M16 15l5 5" class="a"/></svg><span>Pedir melhoria</span></div>
    <div class="rb sm" data-cmd="MELHORIAS" style="display:none" title="Melhorias pedidas (MELHORIAS) — testar e publicar"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 6h16M4 12h10M4 18h7"/><path d="M15 17l2 2 4-5" class="a"/></svg><span>Melhorias</span></div>`;
  ref.parentElement.parentNode.insertBefore(col, ref.parentElement.nextSibling);
  col.querySelectorAll('.rb').forEach(b => b.onclick = () => startTool(b.dataset.cmd));
  assVerificaAdmin();
} catch (_) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(add, 150)); else setTimeout(add, 150); })();
// confere de novo quando entra com o Google
if (typeof lpGateUnlock === 'function') { const _gu = lpGateUnlock; lpGateUnlock = function () { const r = _gu.apply(this, arguments); setTimeout(assVerificaAdmin, 300); return r; }; }
