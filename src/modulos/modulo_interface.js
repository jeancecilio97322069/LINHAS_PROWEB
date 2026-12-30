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
function rbiAplicaAuto() {
  const R = document.getElementById('ribbon'); if (!R) return;
  R.classList.toggle('lp-auto', RBI.auto);
  if (RBI.auto) { R.classList.add('min'); R.classList.remove('open'); }
  else { R.classList.remove('lp-vis'); try { R.classList.toggle('min', localStorage.getItem('cad_rb_min') === '1'); } catch (_) { R.classList.remove('min'); } }
  const m = document.getElementById('rbMin'); if (m) m.textContent = R.classList.contains('min') ? '▾' : '▴';
  const bt = document.getElementById('rbiAuto'); if (bt) { bt.classList.toggle('on', RBI.auto); bt.title = RBI.auto ? 'Faixa automática LIGADA: aparece quando o mouse passa por ela (clique pra fixar)' : 'Faixa fixa (clique pra deixar automática: some sobre o mapa e aparece ao passar o mouse)'; }
  if (typeof resize === 'function') try { resize(); } catch (_) {}
}
(function () {
  const st = document.createElement('style');
  st.textContent = `
  #ribbon.lp-ico .rb span{display:none}
  #ribbon.lp-ico .rb.sm{min-width:26px}
  #ribbon.lp-auto .rb-body{display:block!important;opacity:.14;pointer-events:none;transition:opacity .18s ease;background:rgba(43,48,55,.97)}
  #ribbon.lp-auto.lp-vis .rb-body{opacity:1;pointer-events:auto}
  #ribbon.lp-auto .rb-top{opacity:.55;transition:opacity .18s ease}
  #ribbon.lp-auto.lp-vis .rb-top{opacity:1}
  #rbiAuto.on{color:#4fc3ff}
  body.mobile #ribbon.lp-auto .rb-body{opacity:1}`;
  document.head.appendChild(st);
  function add() {
    const dir = document.querySelector('#ribbon .rb-right'), min = document.getElementById('rbMin'); if (!dir || document.getElementById('rbiRot')) return;
    const mk = (id, txt) => { const d = document.createElement('div'); d.className = 'qa'; d.id = id; d.textContent = txt; d.style.fontSize = '11px'; dir.insertBefore(d, min); return d; };
    mk('rbiRot', 'Aa').onclick = () => { RBI.rot = { completo: 'curto', curto: 'icones', icones: 'completo' }[RBI.rot] || 'completo'; try { localStorage.setItem('linhaspro_rb_rotulo', RBI.rot); } catch (_) {} rbiAplicaRotulos();
      log('Barra de ferramentas: nomes ' + ({ completo: 'completos', curto: 'curtos', icones: 'escondidos (só ícones)' }[RBI.rot]) + '. O nome completo aparece ao passar o mouse no botão.', 'p'); };
    mk('rbiAuto', '◐').onclick = () => { RBI.auto = !RBI.auto; try { localStorage.setItem('linhaspro_rb_auto', RBI.auto ? '1' : '0'); } catch (_) {} rbiAplicaAuto();
      log(RBI.auto ? 'Faixa automática: ela fica quase transparente por cima do mapa e aparece quando o mouse passa por ela.' : 'Faixa fixa de novo.', 'p'); };
    // botão ▴/▾ desliga o modo automático
    if (min) min.addEventListener('click', () => { if (RBI.auto) { RBI.auto = false; try { localStorage.setItem('linhaspro_rb_auto', '0'); } catch (_) {} setTimeout(rbiAplicaAuto, 0); } }, true);
    rbiAplicaRotulos(); rbiAplicaAuto();
    // novos botões criados depois (módulos) também recebem o rótulo curto
    const R = document.getElementById('ribbon'); let tm = 0;
    new MutationObserver(() => { clearTimeout(tm); tm = setTimeout(() => { if ([...R.querySelectorAll('.rb span')].some(s => s.dataset.full == null)) rbiAplicaRotulos(); }, 50); }).observe(R, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(add, 250)); else setTimeout(add, 250);
  // mostra/esconde a faixa automática conforme o mouse
  let tEsc = 0;
  window.addEventListener('mousemove', ev => {
    if (!RBI.auto) return; const R = document.getElementById('ribbon'); if (!R) return;
    const top = R.querySelector('.rb-top'), body = R.querySelector('.rb-body'), a = top.getBoundingClientRect(), b = body.getBoundingClientRect();
    const dentro = ev.clientY >= a.top && ev.clientY <= Math.max(a.bottom, b.bottom + (R.classList.contains('lp-vis') ? 6 : 0)) && ev.clientX >= a.left && ev.clientX <= a.right;
    const menuAberto = !!document.querySelector('.rb-menu:not([style*="display: none"]):not([hidden])') && R.classList.contains('lp-vis');
    if (dentro || menuAberto) { clearTimeout(tEsc); tEsc = 0; R.classList.add('lp-vis'); }
    else if (R.classList.contains('lp-vis') && !tEsc) tEsc = setTimeout(() => { R.classList.remove('lp-vis'); tEsc = 0; }, 450);
  }, { passive: true });
})();
