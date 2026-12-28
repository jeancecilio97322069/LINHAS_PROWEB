def _rep(s,a,b_):
    assert s.count(a)==1, ('patch nao achou: '+a[:70]); return s.replace(a,b_)
def aplicar(src):
    src=_rep(src,'''    <div id="lp-g-msg" style="font-size:11.5px;margin:6px 0 8px;min-height:16px;color:#ffd0c6"></div>''','''    <div id="lp-g-msg" style="font-size:11.5px;margin:6px 0 8px;min-height:16px;color:#ffd0c6"></div>
    <div id="lp-g-google" style="display:flex;justify-content:center;min-height:44px"></div>
    <div id="lp-g-ou" style="text-align:center;font-size:10.5px;color:#6b7178;margin:12px 0 8px">ou entre com uma chave de licença</div>''')
    src=_rep(src,'Não tem uma chave? Fale com o fornecedor para adquirir o acesso.','Primeiro acesso com o Google? O pedido vai pro fornecedor liberar.')
    src=_rep(src,"""  $('lp-g-key').addEventListener('keydown', e => { if (e.key === 'Enter') tentar(); });
  return el;""","""  $('lp-g-key').addEventListener('keydown', e => { if (e.key === 'Enter') tentar(); });
  if (typeof lpGoogleInit === 'function') setTimeout(lpGoogleInit, 0);
  return el;""")
    src=_rep(src,"""  if (r === 'sem_internet') return 'Sem internet — conecte uma vez para validar a chave.';""","""  if (r === 'sem_internet') return 'Sem internet — conecte uma vez para validar a chave.';
  if (r === 'bloqueado') return 'Acesso bloqueado. Fale com o fornecedor.';
  if (r === 'pendente') return 'Seu pedido de acesso está aguardando liberação do fornecedor.';
  if (r === 'nao_autorizado') return 'Esta conta não tem acesso. Entre com o Google para pedir, ou fale com o fornecedor.';
  if (r && String(r).indexOf('google') === 0) return 'Não foi possível entrar com o Google (' + r + ').';""")
    src=_rep(src,"""    if (lic.exp && now > lic.exp * 1000) { lpGateShow(_lpReason('expirada')); return; }""","""    if (lic.exp && now > lic.exp * 1000) {   // venceu aqui: confere online (pode ter sido renovada no portal)
      try { const r = await cloudLogin(lic.key); if (r.ok) { _lpPersist(); lpGateUnlock(); return; } lpGateShow(_lpReason(r.reason)); }
      catch (e) { lpGateShow(_lpReason('expirada') + ' (conecte à internet se já foi renovada)'); }
      return;
    }""")
    src=_rep(src,"""  try { const now = Date.now(); if (lic && lic.validatedAt && now - lic.validatedAt > LPGATE.GRACE_DAYS * 86400000 / 2) { const r = await cloudLogin(lic.key); if (r.ok) _lpPersist(); } } catch (_) {}""","""  // com internet, confere a cada abertura: pega renovação/bloqueio feitos no Portal do Gerente
  try { if (!lic || !lic.key) return; const r = await cloudLogin(lic.key); if (r.ok) _lpPersist();
    else if (['bloqueado', 'expirada', 'nao_autorizado'].includes(r.reason)) { _lpClear(); lpGateShow(_lpReason(r.reason)); } } catch (_) {}""")
    # Delete / Ctrl+Z dentro de campos de texto não mexem no desenho
    src=_rep(src,"""  if(ev.key==='Delete') doErase();""","""  if(ev.key==='Delete' && !(ev.target && ev.target.matches && ev.target.matches('input:not(#cmd),textarea,select,[contenteditable],[contenteditable] *'))) doErase();""")
    src=_rep(src,"""  if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='z'){ ev.preventDefault();""","""  if((ev.ctrlKey||ev.metaKey)&&ev.key.toLowerCase()==='z' && !(ev.target && ev.target.matches && ev.target.matches('input:not(#cmd),textarea,[contenteditable]') && ev.target.value!==undefined && ev.target.value!=='')){ ev.preventDefault();""")
    return src
