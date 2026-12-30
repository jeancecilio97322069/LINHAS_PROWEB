/* =====================================================================
   DATA DA ATUALIZAÇÃO + NOVIDADES
   O build (src/build.py) grava em window.LP_VERSAO a data/hora em que o
   index.html foi gerado e as últimas mudanças (mensagens dos commits).
   Mostra "Atualizado em dd/mm/aaaa" na barra de cima e na tela de licença;
   clicando, abre a lista de novidades.
   ===================================================================== */
const LPV = window.LP_VERSAO || { data: null, novidades: [] };
function lpvData(iso, comHora) {
  if (!iso) return '—'; const d = new Date(iso); if (isNaN(d)) return iso;
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}` + (comHora ? ` ${p(d.getHours())}:${p(d.getMinutes())}` : '');
}
function lpvNovidades() {
  const it = (LPV.novidades || []).map(n => `<div style="border-bottom:1px solid var(--line,#333);padding:6px 0">
      <div style="font-size:10.5px;color:var(--ink-dim,#999)">${lpvData(n.d, true)}</div><div style="font-size:12px;line-height:1.45">${_lpvEsc(n.m)}</div></div>`).join('') || '<div>(sem registro de mudanças)</div>';
  modalHTML(`<h3>Novidades do Linhas Pro</h3>
    <div style="font-size:11px;color:var(--ink-dim);margin-bottom:6px">Versão atualizada em <b>${lpvData(LPV.data, true)}</b>${LPV.commit ? ' · ' + LPV.commit : ''}</div>
    <div style="max-height:60vh;overflow:auto">${it}</div>
    <div class="row"><button class="ok" id="lpv_ok">Fechar</button></div>`);
  document.getElementById('lpv_ok').onclick = closeModal;
}
const _lpvEsc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
(function () { function add() { try {
  const dir = document.querySelector('#ribbon .rb-right'); if (!dir || document.getElementById('lpvBtn')) return;
  const b = document.createElement('div'); b.className = 'qa wide'; b.id = 'lpvBtn';
  b.title = 'Data da última atualização do Linhas Pro — clique pra ver as novidades';
  b.innerHTML = `<span style="font-size:10.5px;opacity:.85">Atualizado em ${lpvData(LPV.data)}</span>`;
  b.onclick = lpvNovidades; dir.insertBefore(b, dir.firstChild);
} catch (_) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(add, 60)); else setTimeout(add, 60); })();
// também na tela de licença
(function () { const ob = new MutationObserver(() => { const g = document.getElementById('lp-gate'); if (!g || g.querySelector('#lpvGate')) return;
  const box = g.querySelector('#lp-g-go'); if (!box) return; const d = document.createElement('div'); d.id = 'lpvGate';
  d.style.cssText = 'text-align:center;font-size:10.5px;color:#6b7178;margin-top:12px;cursor:pointer'; d.textContent = 'Versão atualizada em ' + lpvData(LPV.data, true) + ' · ver novidades';
  d.onclick = () => { const it = (LPV.novidades || []).slice(0, 8).map(n => '• ' + lpvData(n.d) + ' — ' + n.m).join('\n'); alert('Novidades do Linhas Pro\n\n' + (it || '(sem registro)')); };
  box.parentElement.appendChild(d); });
  ob.observe(document.documentElement, { childList: true, subtree: true }); setTimeout(() => ob.disconnect(), 20000); })();
Object.assign(ALIASES, { 'NOVIDADES': 'NOVIDADES', 'VERSAO': 'NOVIDADES', 'SOBRE': 'NOVIDADES' });
if (typeof CMD_DESC !== 'undefined') CMD_DESC.NOVIDADES = 'Data da atualização e novidades do Linhas Pro';
{ const _stV = startTool; startTool = function (c) { if (c === 'NOVIDADES') { lpvNovidades(); return; } return _stV.apply(this, arguments); }; }
