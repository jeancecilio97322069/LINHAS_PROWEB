/* =====================================================================
   LOGIN COM GOOGLE na tela de licença
   O servidor (Worker v2) diz qual é o ID do Google (/api/config). E-mail
   novo vira pedido pendente pro gerente liberar no Portal do Gerente.
   ===================================================================== */
const LPG = { cid: null, carregando: false };
function _lpgMsg(t) { const m = document.getElementById('lp-g-msg'); if (m) m.textContent = t || ''; }
async function lpGoogleInit() {
  const area = document.getElementById('lp-g-google'), ou = document.getElementById('lp-g-ou');
  if (!area || LPG.carregando) return;
  LPG.carregando = true;
  try {
    if (LPG.cid === null) { const r = await fetch(_cloudURL('/api/config')); const j = await r.json().catch(() => ({})); LPG.cid = j.googleClientId || ''; }
  } catch (_) { LPG.cid = null; }
  LPG.carregando = false;
  if (!LPG.cid) { area.style.display = 'none'; if (ou) ou.style.display = 'none'; return; }
  const desenha = () => {
    try {
      google.accounts.id.initialize({ client_id: LPG.cid, callback: lpGoogleCallback, auto_select: false, cancel_on_tap_outside: true });
      area.innerHTML = '';
      google.accounts.id.renderButton(area, { theme: 'filled_blue', size: 'large', text: 'signin_with', shape: 'rectangular', locale: 'pt-BR', width: Math.min(322, area.clientWidth || 322) });
    } catch (e) { area.style.display = 'none'; if (ou) ou.style.display = 'none'; }
  };
  if (window.google && google.accounts && google.accounts.id) desenha();
  else {
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = desenha;
    s.onerror = () => { area.style.display = 'none'; if (ou) ou.style.display = 'none'; };
    document.head.appendChild(s);
  }
}
async function lpGoogleCallback(resp) {
  _lpgMsg('Entrando…');
  let r, j;
  try { r = await fetch(_cloudURL('/api/google'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential: resp.credential }) }); j = await r.json().catch(() => ({})); }
  catch (_) { _lpgMsg(_lpReason('sem_internet')); return; }
  if (j.ok) {
    CLOUD.key = j.token; CLOUD.name = j.name; CLOUD.exp = j.exp; CLOUD.plan = j.plan; _cloudSave();
    _lpPersist(); lpGateUnlock(); try { log('Bem-vindo, ' + (j.name || j.email) + '!', 'g'); } catch (_) {}
    return;
  }
  if (j.reason === 'pendente') _lpgMsg('Pedido de acesso enviado (' + (j.email || '') + '). Assim que o fornecedor liberar, é só entrar com o Google de novo.');
  else _lpgMsg(_lpReason(j.reason));
}
/* sair da licença também esquece a conta Google escolhida */
{ const _tl = lpTrocarLicenca; lpTrocarLicenca = function () { try { google.accounts.id.disableAutoSelect(); } catch (_) {} LPG.cid = null; return _tl.apply(this, arguments); }; }
