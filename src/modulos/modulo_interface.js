/* =====================================================================
   BARRA DE FERRAMENTAS (ribbon)
   - Nomes: Completos / Curtos / Só ícones  (botão "Aa" à direita)
   - Faixa automática: fica quase transparente por cima do mapa e aparece
     inteira quando o mouse passa por ela (botão "◐" à direita)
   O nome completo continua na dica (passar o mouse) de cada botão.
   ===================================================================== */
const RBI = { rot: 'completo', auto: false };
try { RBI.rot = localStorage.getItem('linhaspro_rb_rotulo') || 'completo'; RBI.auto = localStorage.getItem('linhaspro_rb_auto') === '1'; } catch (_) {}
const RBI_CURTO = {
  'Estilo ponto': 'Est. ponto', 'Cota alinhada': 'Cota', 'Arco (I,F,D)': 'Arco IFD', 'Arco 3 pontos': 'Arco 3P', 'Rotacionar': 'Girar',
  'Limpar linhas': 'Limpar', 'Manobra cabeceira': 'Manobra', 'Intercalar linhas': 'Intercalar', 'Cerca (F)': 'Cerca', 'Simular tráfego': 'Simular',
  'Pedir melhoria': 'Melhoria', 'Melhorias': 'Pedidos', 'Quebrar no ponto': 'Quebrar pt', 'Copiar propriedades': 'Copiar prop.',
  'Reduzir vértices': 'Reduzir', 'Espaçar vértices': 'Espaçar', 'Passadas paralelas': 'Passadas', 'Passadas 1 lado': 'Passadas 1L',
  'Irrigação carretel': 'Carretel', 'Quebra por layer': 'Quebra layer', 'Fechar polígono': 'Fechar', 'Seleção rápida': 'Sel. rápida',
  'Config. OSNAP': 'OSNAP', 'Importar GeoTIFF': 'GeoTIFF', 'Imagens de satélite': 'Satélite', 'MDT do polígono': 'MDT polígono',
  'Camadas raster': 'Rasters', 'Declive raster': 'Declive', 'Setas de escoamento': 'Setas', 'Escoamento animado': 'Esc. animado',
  'Fluxo Strahler': 'Strahler', 'Chuva animada': 'Chuva', 'Suavizar MDT': 'Suav. MDT', 'Curvas de nível': 'Curvas',
  'Novo desenho': 'Novo', 'Mudar datum': 'Datum', 'SHP (camadas)': 'SHP', 'Pelo contorno': 'Contorno', 'Limite externo': 'Limite ext.',
  'Copiar classificação': 'Copiar class.', 'Ver / legenda': 'Legenda', 'Importar monitor': 'Imp. monitor', 'Exportar p/ monitor': 'Exp. monitor',
  'Projetado x Executado': 'Proj. x Exec.', 'Associar à frota': 'Frota', 'Resumo PXE': 'PXE', 'Fundo do mapa': 'Fundo',
  'Legenda da classificação': 'Legenda class.', 'Configurações': 'Config.'
};
function rbiAplicaRotulos() {
  const R = document.getElementById('ribbon'); if (!R) return;
  R.querySelectorAll('.rb span').forEach(sp => {
    if (sp.dataset.full == null) sp.dataset.full = sp.textContent;
    const full = sp.dataset.full, chave = full.replace(/\s*▾\s*$/, '').trim(), seta = /▾\s*$/.test(full) ? ' ▾' : '';
    sp.textContent = RBI.rot === 'curto' && RBI_CURTO[chave] ? RBI_CURTO[chave] + seta : full;
    const b = sp.closest('.rb'); if (b && !b.title) b.title = chave;
  });
  R.classList.toggle('lp-ico', RBI.rot === 'icones');
  const bt = document.getElementById('rbiRot'); if (bt) bt.title = 'Nomes dos botões: ' + ({ completo: 'completos', curto: 'curtos', icones: 'só ícones' }[RBI.rot]) + ' (clique pra trocar)';
  if (typeof resize === 'function') try { resize(); } catch (_) {}
}
/* RECOLHER a faixa inteira (o mapa ganha a altura toda, nada fica por cima de camadas/abas).
   Um botão no centro de cima aparece quando o mouse chega no topo da tela: ▾ mostra, ▴ recolhe. */
function rbiAplicaAuto() {
  const R = document.getElementById('ribbon'); if (!R) return;
  R.classList.remove('lp-auto', 'lp-vis');
  R.classList.toggle('lp-recolhida', RBI.auto);
  const bt = document.getElementById('rbiAuto'); if (bt) { bt.classList.toggle('on', RBI.auto); bt.title = 'Recolher a barra de ferramentas (pra mostrar de novo, leve o mouse ao topo da tela e clique no botão do centro)'; }
  rbiHandle();
  if (typeof resize === 'function') try { resize(); } catch (_) {}
  S.dirty = true;
}
function rbiHandle(mostrar) {
  let h = document.getElementById('rbiHandle');
  if (!h) {
    h = document.createElement('div'); h.id = 'rbiHandle';
    h.onclick = () => { RBI.auto = !RBI.auto; try { localStorage.setItem('linhaspro_rb_auto', RBI.auto ? '1' : '0'); } catch (_) {} rbiAplicaAuto(); rbiHandle(true); };
    document.body.appendChild(h);
  }
  const R = document.getElementById('ribbon'), rb = R ? R.getBoundingClientRect() : { bottom: 0 };
  h.textContent = RBI.auto ? '▾  Ferramentas' : '▴  Recolher';
  h.style.top = (RBI.auto ? 0 : Math.round(rb.bottom)) + 'px';
  h.classList.toggle('vis', !!mostrar);
}
(function () {
  const st = document.createElement('style');
  st.textContent = `
  #ribbon.lp-ico .rb span{display:none}
  #ribbon.lp-ico .rb.sm{min-width:26px}
  #ribbon.lp-recolhida{display:none!important}
  #rbiHandle{position:fixed;left:50%;transform:translate(-50%,-110%);z-index:80;background:#2b3037;color:#dfe6ee;border:1px solid #4a525c;border-top:0;border-radius:0 0 9px 9px;padding:3px 16px 4px;font:12px system-ui;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,.45);transition:transform .15s ease,opacity .15s;opacity:0;user-select:none}
  #rbiHandle.vis{transform:translate(-50%,0);opacity:1}
  #rbiHandle:hover{background:#007acc;color:#fff}
  #rbiAuto.on{color:#4fc3ff}
`;
  document.head.appendChild(st);
  function add() {
    const dir = document.querySelector('#ribbon .rb-right'), min = document.getElementById('rbMin'); if (!dir || document.getElementById('rbiRot')) return;
    const mk = (id, txt) => { const d = document.createElement('div'); d.className = 'qa'; d.id = id; d.textContent = txt; d.style.fontSize = '11px'; dir.insertBefore(d, min); return d; };
    mk('rbiRot', 'Aa').onclick = () => { RBI.rot = { completo: 'curto', curto: 'icones', icones: 'completo' }[RBI.rot] || 'completo'; try { localStorage.setItem('linhaspro_rb_rotulo', RBI.rot); } catch (_) {} rbiAplicaRotulos();
      log('Barra de ferramentas: nomes ' + ({ completo: 'completos', curto: 'curtos', icones: 'escondidos (só ícones)' }[RBI.rot]) + '. O nome completo aparece ao passar o mouse no botão.', 'p'); };
    mk('rbiAuto', '⌃').onclick = () => { RBI.auto = true; try { localStorage.setItem('linhaspro_rb_auto', '1'); } catch (_) {} rbiAplicaAuto();
      log('Barra de ferramentas recolhida. Pra mostrar de novo, leve o mouse ao topo da tela e clique em "▾ Ferramentas".', 'p'); };
    // botão ▴/▾ desliga o modo automático
    if (min) min.addEventListener('click', () => { if (RBI.auto) { RBI.auto = false; try { localStorage.setItem('linhaspro_rb_auto', '0'); } catch (_) {} setTimeout(rbiAplicaAuto, 0); } }, true);
    rbiAplicaRotulos(); rbiAplicaAuto();
    // novos botões criados depois (módulos) também recebem o rótulo curto
    const R = document.getElementById('ribbon'); let tm = 0;
    new MutationObserver(() => { clearTimeout(tm); tm = setTimeout(() => { if ([...R.querySelectorAll('.rb span')].some(s => s.dataset.full == null)) rbiAplicaRotulos(); }, 50); }).observe(R, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(add, 250)); else setTimeout(add, 250);
  // botão do centro: aparece quando o mouse chega no topo da tela (ou na borda de baixo da faixa)
  let tEsc = 0;
  window.addEventListener('mousemove', ev => {
    const R = document.getElementById('ribbon'); if (!R) return;
    const lim = RBI.auto ? 26 : R.getBoundingClientRect().bottom + 22;
    const perto = ev.clientY <= lim && (RBI.auto || ev.clientY >= R.getBoundingClientRect().bottom - 30) && Math.abs(ev.clientX - innerWidth / 2) < (RBI.auto ? innerWidth * 0.35 : 160);
    const h = document.getElementById('rbiHandle'), sobre = h && h.matches(':hover');
    if (perto || sobre) { clearTimeout(tEsc); tEsc = 0; rbiHandle(true); }
    else if (h && h.classList.contains('vis') && !tEsc) tEsc = setTimeout(() => { rbiHandle(false); tEsc = 0; }, 600);
  }, { passive: true });
})();

/* =====================================================================
   CAIXA DE CAMADAS SOLTA: botão ⧉ no título solta a caixa da lateral;
   aí dá pra arrastar pelo título e mudar o tamanho pelo canto de baixo.
   Clicando ⧉ de novo ela volta pro lugar. Lembra posição e tamanho.
   ===================================================================== */
const CAMF = { solta: false, tam: [270, 460] };
try { CAMF.solta = localStorage.getItem('linhaspro_cam_solta') === '1'; const t = JSON.parse(localStorage.getItem('linhaspro_cam_tam') || 'null'); if (t) CAMF.tam = t; } catch (_) {}
(function () {
  const st = document.createElement('style');
  st.textContent = `
  body.lp-camflut #app{grid-template-columns:1fr 0!important}
  body.lp-camflut #qgis-panel{position:fixed!important;z-index:56;resize:both;overflow:hidden;min-width:200px;min-height:160px;max-width:90vw;max-height:90vh;border:1px solid var(--line,#3a3f47);border-radius:8px;box-shadow:0 8px 26px rgba(0,0,0,.55)}
  body.lp-camflut #qgis-panel #laylist{flex:1;overflow:auto}
  body.lp-camflut #qgis-panel .qgis-header{cursor:move}
  #camSolta{float:right;background:none;border:0;color:#9fb0c0;cursor:pointer;font-size:13px;padding:0 2px}
  #camSolta:hover{color:#fff}`;
  document.head.appendChild(st);
  function aplica() {
    const P = document.getElementById('qgis-panel'); if (!P) return;
    document.body.classList.toggle('lp-camflut', CAMF.solta); P.dataset.noDrag = CAMF.solta ? '0' : '1';
    if (CAMF.solta) {
      P.style.width = CAMF.tam[0] + 'px'; P.style.height = CAMF.tam[1] + 'px';
      if (!P.style.left) { P.style.left = (innerWidth - CAMF.tam[0] - 20) + 'px'; P.style.top = '150px'; }
      if (typeof lpArrastavel === 'function') lpArrastavel(P, P.querySelector('.qgis-header'));
    } else { ['width', 'height', 'left', 'top', 'right', 'bottom', 'transform'].forEach(k => P.style[k] = ''); }
    const b = document.getElementById('camSolta'); if (b) b.title = CAMF.solta ? 'Voltar a caixa de camadas pra lateral' : 'Soltar a caixa de camadas (arrastar e mudar o tamanho)';
    if (typeof resize === 'function') try { resize(); } catch (_) {}
    S.dirty = true;
  }
  function add() {
    const P = document.getElementById('qgis-panel'), hd = P && P.querySelector('.qgis-header'); if (!hd || document.getElementById('camSolta')) return;
    const b = document.createElement('button'); b.id = 'camSolta'; b.textContent = '⧉'; hd.appendChild(b);
    b.onclick = ev => { ev.stopPropagation(); CAMF.solta = !CAMF.solta; try { localStorage.setItem('linhaspro_cam_solta', CAMF.solta ? '1' : '0'); } catch (_) {} aplica();
      log(CAMF.solta ? 'Caixa de camadas solta: arraste pelo título e mude o tamanho pelo canto de baixo. ⧉ volta pra lateral.' : 'Caixa de camadas de volta na lateral.', 'p'); };
    new ResizeObserver(() => { if (!CAMF.solta) return; const r = P.getBoundingClientRect(); if (r.width > 50) { CAMF.tam = [Math.round(r.width), Math.round(r.height)]; try { localStorage.setItem('linhaspro_cam_tam', JSON.stringify(CAMF.tam)); } catch (_) {} } }).observe(P);
    aplica();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(add, 300)); else setTimeout(add, 300);
})();

/* Desenhar: Linha / Polyline / Ponto viram botões pequenos embaixo de Spline / Arco
   (a faixa fica mais curta). */
(function () {
  function pequeno(el) { if (!el) return el; el.classList.remove('lg'); el.classList.add('sm'); const sv = el.querySelector('svg'); if (sv) { sv.setAttribute('width', '16'); sv.setAttribute('height', '16'); } return el; }
  function arruma() {
    const li = document.querySelector('.rb-tab[data-tab="home"] .rb[data-cmd="LINE"]'), pl = document.querySelector('.rb-tab[data-tab="home"] .rb[data-cmd="PLINE"]');
    const pt = document.querySelector('.rb-tab[data-tab="home"] .rb[data-cmd="POINT"]'), es = document.querySelector('.rb-tab[data-tab="home"] .rb[data-cmd="PTSTYLE"]');
    const spl = document.querySelector('.rb-tab[data-tab="home"] .rb[data-cmd="SPLINE"]'), arc = document.querySelector('.rb-tab[data-tab="home"] .rb[data-cmd="ARC"]');
    if (!li || !pl || !spl || !arc || li.dataset.lpOrg) return !!(li && li.dataset.lpOrg);
    const items = spl.closest('.rb-items'), cS = spl.closest('.rb-col'), cA = arc.closest('.rb-col');
    cS.appendChild(pequeno(li)); cA.appendChild(pequeno(pl));
    if (pt || es) { const col = document.createElement('div'); col.className = 'rb-col'; if (pt) col.appendChild(pequeno(pt)); if (es) col.appendChild(es); items.appendChild(col); }
    li.dataset.lpOrg = '1'; if (typeof rbiAplicaRotulos === 'function') try { rbiAplicaRotulos(); } catch (_) {}
    return true;
  }
  let n = 0; const tenta = () => { if (!arruma() && ++n < 20) setTimeout(tenta, 250); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(tenta, 50)); else setTimeout(tenta, 50);
})();
