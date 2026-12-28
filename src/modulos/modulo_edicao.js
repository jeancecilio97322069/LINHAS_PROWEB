/* =====================================================================
   EDIÇÃO — desempenho (Passadas / Declividade), EXTEND com limite + cerca,
   cerca (fence) no TRIM e na seleção, LIMPAR linhas (sujeiras, cotovelos,
   laços, sobreposições, fora do paralelismo).
   ===================================================================== */
const _E2 = {};
function _e2Len(p){ let s=0; for(let i=1;i<p.length;i++) s+=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]); return s; }
function _e2Lazy(f){ return (typeof requestAnimationFrame==='function')?new Promise(r=>setTimeout(r,0)):Promise.resolve(); }

/* ---------------------------------------------------------- laços (auto-interseções locais)
   offset de curva fechada/cotovelo cria "rabo de andorinha"; corta o laço no cruzamento */
function _e2SegX(a,b,c,d){ const r1=b[0]-a[0], r2=b[1]-a[1], s1=d[0]-c[0], s2=d[1]-c[1], den=r1*s2-r2*s1; if(Math.abs(den)<1e-12) return null;
  const t=((c[0]-a[0])*s2-(c[1]-a[1])*s1)/den, u=((c[0]-a[0])*r2-(c[1]-a[1])*r1)/den; if(t<=1e-9||t>=1-1e-9||u<=1e-9||u>=1-1e-9) return null; return {t,u,pt:[a[0]+t*r1,a[1]+t*r2]}; }
function limparLacos(pts, janelaM){
  if(!pts||pts.length<4) return {pts, n:0};
  let P=pts.slice(), n=0; const W=janelaM||Infinity;
  for(let i=0;i<P.length-3;i++){
    const a=P[i], b=P[i+1]; let acc=0, achou=-1, x=null;
    const bx0=Math.min(a[0],b[0]), bx1=Math.max(a[0],b[0]), by0=Math.min(a[1],b[1]), by1=Math.max(a[1],b[1]);
    for(let j=i+2;j<P.length-1;j++){
      acc+=Math.hypot(P[j][0]-P[j-1][0],P[j][1]-P[j-1][1]); if(acc>W) break;
      const c=P[j], d=P[j+1];
      if(Math.max(c[0],d[0])<bx0||Math.min(c[0],d[0])>bx1||Math.max(c[1],d[1])<by0||Math.min(c[1],d[1])>by1) continue;
      const h=_e2SegX(a,b,c,d); if(h){ achou=j; x=h.pt; }       // o mais distante fecha o laço maior
    }
    if(achou>0){ P.splice(i+1,achou-i,x); n++; i=Math.max(-1,i-2); }
  }
  return {pts:P, n};
}

/* ---------------------------------------------------------- recorte rápido pelo polígono */
function _e2PolyIdx(poly){
  const n=poly.length, E=[]; let y0=Infinity,y1=-Infinity;
  for(let i=0;i<n;i++){ const a=poly[i], b=poly[(i+1)%n]; E.push([a,b]); y0=Math.min(y0,a[1]); y1=Math.max(y1,a[1]); }
  const NB=Math.max(16,Math.min(2048,n)), h=(y1-y0)/NB||1, bands=Array.from({length:NB},()=>[]);
  E.forEach((e,k)=>{ const lo=Math.max(0,Math.floor((Math.min(e[0][1],e[1][1])-y0)/h)), hi=Math.min(NB-1,Math.floor((Math.max(e[0][1],e[1][1])-y0)/h)); for(let q=lo;q<=hi;q++) bands[q].push(k); });
  // grade 2D para cruzamentos
  let x0=Infinity,x1=-Infinity; poly.forEach(q=>{ x0=Math.min(x0,q[0]); x1=Math.max(x1,q[0]); });
  const G=Math.max(8,Math.min(256,Math.round(Math.sqrt(n)*2))), cw=(x1-x0)/G||1, ch=(y1-y0)/G||1, grid=new Map();
  E.forEach((e,k)=>{ const L=Math.hypot(e[1][0]-e[0][0],e[1][1]-e[0][1]), st=Math.max(1,Math.ceil(L/Math.min(cw,ch)*2)), vis=new Set();
    for(let s=0;s<=st;s++){ const x=e[0][0]+(e[1][0]-e[0][0])*s/st, y=e[0][1]+(e[1][1]-e[0][1])*s/st, key=Math.floor((x-x0)/cw)+','+Math.floor((y-y0)/ch);
      if(vis.has(key)) continue; vis.add(key); let c=grid.get(key); if(!c) grid.set(key,c=[]); c.push(k); } });
  return {E,bands,y0,h,NB,x0,y0g:y0,cw,ch,grid,bb:[x0,y0,x1,y1]};
}
function _e2Pip(p,I){ const q=Math.floor((p[1]-I.y0)/I.h); if(q<0||q>=I.NB) return false; let c=false;
  for(const k of I.bands[q]){ const a=I.E[k][0], b=I.E[k][1]; if(((a[1]>p[1])!==(b[1]>p[1])) && p[0]<(b[0]-a[0])*(p[1]-a[1])/((b[1]-a[1])||1e-12)+a[0]) c=!c; } return c; }
function _e2Clip(line, I){
  const segs=[]; const out=[];
  for(let i=0;i<line.length-1;i++){
    const p1=line[i], p2=line[i+1];
    // células atravessadas pelo segmento
    const L=Math.hypot(p2[0]-p1[0],p2[1]-p1[1]), st=Math.max(1,Math.ceil(L/Math.min(I.cw,I.ch)*2)), cand=new Set();
    for(let s=0;s<=st;s++){ const x=p1[0]+(p2[0]-p1[0])*s/st, y=p1[1]+(p2[1]-p1[1])*s/st, cx=Math.floor((x-I.x0)/I.cw), cy=Math.floor((y-I.y0g)/I.ch);
      for(let dx=-1;dx<=1;dx++) for(let dy=-1;dy<=1;dy++){ const c=I.grid.get((cx+dx)+','+(cy+dy)); if(c) c.forEach(k=>cand.add(k)); } }
    const ts=[];
    for(const k of cand){ const h=segInt(p1,p2,I.E[k][0],I.E[k][1]); if(h) ts.push(Math.hypot(h.pt[0]-p1[0],h.pt[1]-p1[1])); }
    ts.sort((a,b)=>a-b);
    const pts=[p1]; ts.forEach(t=>{ const f=L?t/L:0; pts.push([p1[0]+(p2[0]-p1[0])*f, p1[1]+(p2[1]-p1[1])*f]); }); pts.push(p2);
    for(let k=0;k<pts.length-1;k++){ const m=[(pts[k][0]+pts[k+1][0])/2,(pts[k][1]+pts[k+1][1])/2]; if(_e2Pip(m,I)) segs.push([pts[k],pts[k+1]]); }
  }
  for(const s of segs){ const last=out[out.length-1]; if(last && Math.hypot(last[last.length-1][0]-s[0][0],last[last.length-1][1]-s[0][1])<0.01) last.push(s[1]); else out.push([s[0],s[1]]); }
  return out;
}

/* ---------------------------------------------------------- PASSADAS (sem travar) */
_pasGerar=function(target, boundaryPoly, d, sides){
  sides=sides||[1,-1];
  const t0=performance.now();
  pushState();
  const I=_e2PolyIdx(boundaryPoly.pts);
  const [x0,y0,x1,y1]=I.bb, diag=Math.hypot(x1-x0,y1-y0), maxK=Math.min(5000, Math.ceil(diag/d)+3);
  const minPeca=Math.max(1, 2*d);
  let generated=0, lacos=0, migalhas=0; const novas=[];
  for(const sgn of sides){
    let started=false, vazios=0;
    for(let k=1;k<=maxK;k++){
      const off=d*k*sgn;
      let raw=offsetPolyline(target.pts, off);
      const lc=limparLacos(raw, Math.max(20, Math.abs(off)*7)); raw=lc.pts; lacos+=lc.n;
      const clipped=_e2Clip(raw, I);
      let any=false;
      clipped.forEach(seg=>{ if(seg.length<2) return; if(_e2Len(seg)<minPeca){ migalhas++; any=true; return; }
        novas.push({id:newId(),type:'pline',pts:seg,layer:activeLayer,cft:target.cft?{...target.cft}:undefined}); generated++; any=true; });
      if(any){ started=true; vazios=0; } else if(started){ if(++vazios>=3) break; }
    }
  }
  for(const e of novas) ents.push(e);
  renderLayers(); S.dirty=true;
  if(generated) log(`Passadas: ${generated} linha(s) geradas e cortadas no talhão (esp. ${d} m)`+(lacos?` · ${lacos} laço(s) de cotovelo removido(s)`:'')+(migalhas?` · ${migalhas} pedaço(s) < ${minPeca.toFixed(1)} m descartado(s)`:'')+` · ${((performance.now()-t0)/1000).toFixed(1)} s.`,'g');
  else log('Passadas: 0 geradas — a linha base não cruza esse talhão. Confira se clicou no polígono certo e se a linha passa por ele.','e');
};

/* ---------------------------------------------------------- DECLIVIDADE de linha (sem travar) */
function _e2Zstats(tr, mdt){
  const dens=densifica(tr,5); let ini=null, fim=null, mx=-Infinity, mn=Infinity, n=0;
  const z0=elevWorld(tr[0][0],tr[0][1],mdt), z1=elevWorld(tr[tr.length-1][0],tr[tr.length-1][1],mdt);
  const add=z=>{ if(z==null) return; if(z>mx) mx=z; if(z<mn) mn=z; n++; };
  for(const p of tr) add(elevWorld(p[0],p[1],mdt));
  let first=null, last=null;
  for(const p of dens){ const z=elevWorld(p[0],p[1],mdt); if(z!=null){ if(first==null) first=z; last=z; } add(z); }
  if(!n) return null;
  ini=z0!=null?z0:(first!=null?first:mn); fim=z1!=null?z1:(last!=null?last:mx);
  return {ini,fim,max:mx,min:mn};
}
let _declRodando=false;
analisarDeclividade=async function(){
  if(_declRodando){ log('Declividade: já tem um cálculo em andamento.','e'); return; }
  const mdt=mdtAtivo();
  if(!mdt){ log('Declividade: carregue antes um MDT (GeoTIFF de altimetria).','e'); return; }
  const tipoL=e=>(e.type==='line'||e.type==='pline'||e.type==='spline'||e.type==='arc');
  const deriv=/^(DECLIVIDADE|FLUXO_STRAHLER|CURVAS_NIVEL|SETAS_ESCOAMENTO|PXE_|LIMPEZA_)/;
  let alvo=ents.filter(e=>selection.has(e.id)&&tipoL(e));
  if(!alvo.length) alvo=ents.filter(e=>tipoL(e)&&!deriv.test(LB(e.layer).name)&&!e.hidden&&LB(e.layer).on!==false);
  if(!alvo.length){ log('Declividade: nenhuma linha encontrada.','e'); return; }
  const segLenStr=prompt(`Comprimento do trecho para a declividade (m):\n(${alvo.length} linha${alvo.length>1?'s':''} ${selection.size?'selecionada(s)':'visíveis — selecione antes para limitar'})`,'60');
  if(segLenStr===null) return;
  const segLen=parseFloat(String(segLenStr).replace(',','.')); if(!(segLen>0)){ log('Declividade: comprimento inválido.','e'); return; }
  _declRodando=true; const t0=performance.now();
  try{
    pushState();
    const layId=getOrCreateLayer('DECLIVIDADE','#d73027');
    ents=ents.filter(e=>e.layer!==layId);
    const novos=[]; let nSeg=0, semZ=0, tUlt=performance.now();
    for(let li=0;li<alvo.length;li++){
      const e=alvo[li]; const pts=e.type==='spline'?smoothCatmull(e.pts):e.pts;
      for(const tr of quebraPorComprimento(pts,segLen)){
        const z=_e2Zstats(tr,mdt); if(!z){ semZ++; continue; }
        const DH=compr(tr), decl=DH>0?((z.max-z.min)/DH*100):0, cl=classeDecliv(decl);
        novos.push({ id:newId(), type:'pline', pts:tr.map(p=>[p[0],p[1]]), layer:layId, color:cl.cor, closed:false,
          meta:{decl:+decl.toFixed(2), classe:cl.rot, fluxo:(z.ini>=z.fim)?'DIRETO':'INVERSO', z_ini:+z.ini.toFixed(2), z_fim:+z.fim.toFixed(2)} });
        nSeg++;
      }
      if(performance.now()-tUlt>60){ setPrompt(`Declividade: ${Math.round(100*(li+1)/alvo.length)}% (${nSeg} trechos)…`); await new Promise(r=>setTimeout(r,0)); tUlt=performance.now(); }
    }
    for(const n of novos) ents.push(n);
    renderLayers(); S.dirty=true; setPrompt('Comando:');
    log(`Declividade: ${nSeg} trecho(s) classificado(s) em ${alvo.length} linha(s)`+(semZ?`, ${semZ} sem cota (fora do MDT)`:'')+` · ${((performance.now()-t0)/1000).toFixed(1)} s.`,'g');
  } finally { _declRodando=false; }
};

/* =====================================================================
   EXTEND (EX) — igual ao AutoCAD: [L]imite (Boundary edges) · [F] cerca
   ===================================================================== */
const _X = { st:null };
function _xVis(e){ return typeof _edVisible==='function'?_edVisible(e):(e.pts&&e.pts.length>=2); }
function _xBB(e){ return (typeof entBB==='function'&&entBB(e))||_edBB(e.pts); }
/* direção da ponta: último segmento, ou os últimos ~3 m se o segmento for curto (linha de trator) */
function _xDirPonta(P, inicio){
  const n=P.length, o=inicio?P[0]:P[n-1];
  let acc=0, q=null;
  for(let k=1;k<n;k++){ const a=inicio?P[k-1]:P[n-k], b=inicio?P[k]:P[n-1-k]; acc+=Math.hypot(b[0]-a[0],b[1]-a[1]); q=b; if(acc>=3 || k===1&&acc>=1) break; }
  const dx=o[0]-q[0], dy=o[1]-q[1], l=Math.hypot(dx,dy)||1; return [dx/l,dy/l];
}
function _xLimites(target){ const s=_X.st; if(s&&s.lim.length) return s.lim.filter(e=>e!==target&&ents.includes(e)); return null; }
/* calcula o ponto de extensão (ou null) */
function _xCalc(target, inicio, limites){
  const P=target.pts; if(!P||P.length<2) return null;
  const o=inicio?P[0]:P[P.length-1], d=_xDirPonta(P,inicio), R=5000, f=[o[0]+d[0]*R,o[1]+d[1]*R];
  const rb=[Math.min(o[0],f[0]),Math.min(o[1],f[1]),Math.max(o[0],f[0]),Math.max(o[1],f[1])];
  const lista=limites||ents.filter(e=>e!==target&&_xVis(e));
  let best=null, bt=Infinity;
  for(const b of lista){ if(!b.pts||b.pts.length<2||b===target) continue; const bb=_xBB(b); if(bb&&!_edBBo(rb,bb,1e-6)) continue;
    const Q=_edPts(b);
    for(let i=0;i<Q.length-1;i++){ const h=raySegInt(o,f,Q[i],Q[i+1]); if(h&&h.t>1e-6&&h.t<bt){ bt=h.t; best=h.pt; } } }
  if(!best) return null; if(Math.hypot(best[0]-o[0],best[1]-o[1])<1e-4) return null;
  return {pt:best, d:Math.hypot(best[0]-o[0],best[1]-o[1])};
}
function _xAplica(target, inicio, pt){
  if(target.type==='line'||target.pts.length===2&&target.type!=='pline'){ if(inicio) target.pts[0]=pt; else target.pts[target.pts.length-1]=pt; }
  else if(inicio) target.pts.unshift(pt); else target.pts.push(pt);
}
function _xPonta(target, s){ const L=_e2Len(_edPts(target)); return s<L/2; }  // true = início
function xStart(){
  tool.reset(); tool.name='ext2'; _X.st={lim:[], passo:'pick', cerca:null};
  const pre=ents.filter(e=>selection.has(e.id)&&e.pts&&e.pts.length>=2);
  if(pre.length){ _X.st.lim=pre; log(`> EXTEND: ${pre.length} limite(s) pré-selecionado(s).`,'p'); }
  else log('> EXTEND (sem limite: estende até o objeto mais próximo)','p');
  _xPrompt(); S.dirty=true;
}
function _xPrompt(){ const s=_X.st; if(!s) return;
  if(s.passo==='lim') setPrompt(`EXTEND · Selecione os LIMITES (clique / janela) · ${s.lim.length} escolhido(s) · Enter confirma:`);
  else if(s.cerca) setPrompt(`EXTEND · Cerca: próximo ponto (${s.cerca.length} pt) · Enter executa · [D]esfaz ponto:`);
  else setPrompt(`EXTEND [${s.lim.length?s.lim.length+' limite(s)':'sem limite'}] · Clique perto da ponta a estender · [L]imite (B) · [F] cerca · [D]esfazer · Enter sai:`); }
function _xClique(p){
  const s=_X.st, hit=pick(p);
  if(s.passo==='lim'){
    if(!hit&&!s.box){ s.box=[p[0],p[1]]; setPrompt('EXTEND · Limites: clique o outro canto da janela:'); return; }
    if(s.box){ const b=s.box; s.box=null; const bb=[Math.min(b[0],p[0]),Math.min(b[1],p[1]),Math.max(b[0],p[0]),Math.max(b[1],p[1])];
      ents.forEach(e=>{ if(!_xVis(e)||s.lim.includes(e)) return; const eb=_xBB(e); if(eb&&_edBBo(bb,eb,1e-6)&&_edPts(e).some(q=>q[0]>=bb[0]&&q[0]<=bb[2]&&q[1]>=bb[1]&&q[1]<=bb[3])){ s.lim.push(e); selection.add(e.id); } });
      _xPrompt(); S.dirty=true; return; }
    if(hit&&hit.pts){ if(!s.lim.includes(hit)){ s.lim.push(hit); selection.add(hit.id); } else { s.lim=s.lim.filter(x=>x!==hit); selection.delete(hit.id); } } _xPrompt(); S.dirty=true; return; }
  if(s.cerca){ s.cerca.push([p[0],p[1]]); _xPrompt(); S.dirty=true; return; }
  if(!hit){ s.cerca=[[p[0],p[1]]]; _xPrompt(); log('Cerca iniciada (clique em vazio). Clique os próximos pontos e Enter.','p'); S.dirty=true; return; }
  const loc=_edLocate(hit,p), ini=_xPonta(hit,loc.s), r=_xCalc(hit,ini,_xLimites(hit));
  if(!r){ log('Nenhum limite no prolongamento dessa ponta.','e'); return; }
  pushState(); _xAplica(hit,ini,r.pt); if(typeof _bbReset==='function') _bbReset(); S.dirty=true;
  log(`Estendido ${r.d.toFixed(2)} m até o limite.`,'g');
}
function _xCercaExec(){
  const s=_X.st, F=s.cerca; s.cerca=null;
  if(!F||F.length<2){ _xPrompt(); return; }
  const fb=_edBB(F), lim=s.lim.length?s.lim:null, feitos=[];
  const alvos=ents.filter(e=>_xVis(e)&&!e.closed&&_edBBo(fb,_xBB(e),1e-6));
  for(const t of alvos){
    const P=_edPts(t), C=_edCum(P); let sx=null;
    for(let i=0;i<P.length-1&&sx==null;i++) for(let j=0;j<F.length-1;j++){ const h=segInt(P[i],P[i+1],F[j],F[j+1]); if(h){ sx=C[i]+h.t*(C[i+1]-C[i]); break; } }
    if(sx==null) continue;
    const ini=_xPonta(t,sx), r=_xCalc(t,ini,lim?lim.filter(x=>x!==t):null); if(r) feitos.push([t,ini,r]);
  }
  if(!feitos.length){ log('Cerca: nenhuma linha cruzada tem limite no prolongamento.','e'); _xPrompt(); S.dirty=true; return; }
  pushState(); feitos.forEach(([t,ini,r])=>_xAplica(t,ini,r.pt)); if(typeof _bbReset==='function') _bbReset();
  const dm=feitos.reduce((a,x)=>a+x[2].d,0)/feitos.length;
  log(`Cerca: ${feitos.length} linha(s) estendida(s) até o limite (média ${dm.toFixed(2)} m).`,'g'); _xPrompt(); S.dirty=true;
}
function _xEnter(k){
  const s=_X.st; k=(k||'').trim().toUpperCase();
  if(s.passo==='lim'){ if(k===''||k==='L'||k==='B'){ s.passo='pick'; log(s.lim.length?`${s.lim.length} limite(s) definido(s).`:'Sem limite: estende até o objeto mais próximo.','p'); _xPrompt(); } return; }
  if(s.cerca){ if(k===''){ _xCercaExec(); return; } if(k==='D'||k==='U'){ s.cerca.pop(); if(!s.cerca.length) s.cerca=null; _xPrompt(); return; } return; }
  if(k==='L'||k==='B'){ s.passo='lim'; s.lim=[]; selection.clear(); log('Selecione os limites (clique ou janela) e Enter.','p'); _xPrompt(); return; }
  if(k==='F'||k==='C'){ s.cerca=[]; setPrompt('EXTEND · Cerca: clique o 1º ponto:'); return; }
  if(k==='D'||k==='U'){ undo(); return; }
  if(k===''){ tool.reset(); _X.st=null; selection.clear(); if(typeof updateProps==='function') updateProps(); log('EXTEND concluído.','g'); return; }
}
/* seleção por janela durante o passo de limites: aproveita a seleção normal */
function _xJanelaParaLimites(){ const s=_X.st; if(!s||s.passo!=='lim') return; ents.forEach(e=>{ if(selection.has(e.id)&&e.pts&&!s.lim.includes(e)) s.lim.push(e); }); _xPrompt(); }

/* =====================================================================
   CERCA na seleção (F / FENCE / CERCA) e cerca com vários pontos no TRIM
   ===================================================================== */
const _FS={ st:null };
function fsStart(){ tool.reset(); tool.name='fence_sel'; _FS.st={pts:[]}; setPrompt('CERCA · Clique os pontos da cerca · Enter seleciona tudo que ela cruzar (Shift+Enter tira da seleção) · [D]esfaz ponto:'); log('> CERCA (seleção por cerca)','p'); }
function _fsCruzados(F){
  const fb=_edBB(F), out=[];
  for(const e of ents){ if(!_xVis(e)||!_edBBo(fb,_xBB(e),1e-6)) continue; const P=_edPts(e); let ok=false;
    for(let i=0;i<P.length-1&&!ok;i++) for(let j=0;j<F.length-1;j++){ if(segInt(P[i],P[i+1],F[j],F[j+1])){ ok=true; break; } }
    if(ok) out.push(e); }
  return out;
}
function _fsExec(tirar){
  const F=_FS.st.pts; if(F.length<2){ log('Cerca: precisa de pelo menos 2 pontos.','e'); return; }
  const L=_fsCruzados(F); L.forEach(e=>{ if(tirar) selection.delete(e.id); else selection.add(e.id); });
  tool.reset(); _FS.st=null; if(typeof updateProps==='function') updateProps(); S.dirty=true;
  log(`Cerca: ${L.length} objeto(s) ${tirar?'removido(s) da':'adicionado(s) à'} seleção (${selection.size} selecionado(s)).`,'g');
}

/* ---------------------------------------------------------- ganchos: clique, teclado, botão direito, desenho */
{ const _edOP=edOnPick; edOnPick=function(p){
    if(tool.name==='ext2'&&_X.st){ _xClique(p); return true; }
    if(tool.name==='fence_sel'&&_FS.st){ _FS.st.pts.push([p[0],p[1]]); S.dirty=true; return true; }
    if(tool.name==='trim2'&&edState&&(edState.fence==='wait'||Array.isArray(edState.fence))){   // cerca com vários pontos
      if(edState.fence==='wait') edState._fp=[[p[0],p[1]]];
      else if(!edState._fp) edState._fp=[edState.fence.slice(0,2),[p[0],p[1]]];
      else edState._fp.push([p[0],p[1]]);
      edState.fence=edState._fp[edState._fp.length-1].slice(); setPrompt(`TRIM · Cerca: próximo ponto (${edState._fp.length} pt) · Enter apara tudo que ela cruzar:`); S.dirty=true; return true; }
    return _edOP(p); }; }
window.addEventListener('keydown',ev=>{
  if(!(ev.target&&ev.target.id==='cmd')) return;
  if(ev.key!=='Enter'&&ev.code!=='Space') return;
  const v=ev.target.value;
  if(tool.name==='ext2'&&_X.st){ ev.preventDefault(); ev.stopImmediatePropagation(); ev.target.value=''; _xEnter(v); S.dirty=true; return; }
  if(tool.name==='fence_sel'&&_FS.st){ ev.preventDefault(); ev.stopImmediatePropagation(); ev.target.value='';
    const k=v.trim().toUpperCase(); if(k==='D'||k==='U'){ _FS.st.pts.pop(); S.dirty=true; return; } if(k===''){ _fsExec(ev.shiftKey); } return; }
},true);
{ const _ee=edEnter; edEnter=function(v){
    if(tool.name==='trim2'&&edState&&edState._fp){ const k=(v||'').trim().toUpperCase();
      if(k===''){ const F=edState._fp; edState._fp=null; edState.fence=null; for(let j=0;j<F.length-1;j++) _edFenceTrim(F[j],F[j+1]); _edTrimPrompt(); S.dirty=true; return true; }
      if(k==='D'||k==='U'){ edState._fp.pop(); if(edState._fp.length){ edState.fence=edState._fp[edState._fp.length-1].slice(); } else { edState._fp=null; edState.fence='wait'; } S.dirty=true; return true; }
      return true; }
    return _ee(v); }; }
/* Enter vazio no passo de limites também confirma quando a seleção foi por janela */
{ const _rc=edRightClick; edRightClick=function(){
    if(tool.name==='ext2'&&_X.st){ _xJanelaParaLimites(); _xEnter(''); S.dirty=true; return true; }
    if(tool.name==='fence_sel'&&_FS.st){ _fsExec(false); return true; }
    if(tool.name==='trim2'&&edState&&edState._fp){ const F=edState._fp; edState._fp=null; edState.fence=null; for(let j=0;j<F.length-1;j++) _edFenceTrim(F[j],F[j+1]); _edTrimPrompt(); S.dirty=true; return true; }
    return _rc(); }; }
{ const _dro=edDrawOverlay; edDrawOverlay=function(){
    try{ _dro(); }catch(_){}
    const linha=(P,cor,dash,lw)=>{ if(!P||P.length<2) return; ctx.strokeStyle=cor; ctx.lineWidth=lw||1.5; ctx.setLineDash(dash||[]); ctx.beginPath(); P.forEach((q,i)=>{ const x=w2sx(q[0]),y=w2sy(q[1]); if(i)ctx.lineTo(x,y); else ctx.moveTo(x,y); }); ctx.stroke(); ctx.setLineDash([]); };
    ctx.save();
    if(tool.name==='ext2'&&_X.st){ const s=_X.st;
      s.lim.forEach(e=>{ if(ents.includes(e)) linha(_edPts(e),'rgba(74,163,255,.95)',[8,4],2.5); });
      if(s.cerca){ const ep=effPoint(); linha(s.cerca.concat([ep]),'#ff9f43',[6,4],1.5); }
      else if(s.passo==='pick'){ const ep=effPoint(), hit=pick(ep);
        if(hit&&hit.pts&&!hit.closed){ const loc=_edLocate(hit,ep), ini=_xPonta(hit,loc.s), r=_xCalc(hit,ini,_xLimites(hit));
          if(r){ const o=ini?hit.pts[0]:hit.pts[hit.pts.length-1]; linha([o,r.pt],'rgba(55,214,122,.95)',[5,4],2.5); } } } }
    if(tool.name==='fence_sel'&&_FS.st&&_FS.st.pts.length){ linha(_FS.st.pts.concat([effPoint()]),'#ff9f43',[6,4],1.5); }
    if(tool.name==='trim2'&&edState&&edState._fp){ linha(edState._fp.concat([effPoint()]),'#ff9f43',[6,4],1.5); }
    ctx.restore(); }; }

/* =====================================================================
   LIMPAR LINHAS (LIMPAR) — multiplicação de linhas / colheita
   ===================================================================== */
const LMP={ p:{ minLen:5, sobre:true, cotov:true, cotAng:25, cotZona:30, lacos:true, par:'marcar', parTol:0.30 } };
try{ Object.assign(LMP.p, JSON.parse(localStorage.getItem('linhaspro_limpar')||'{}')); }catch(_){}
function _lmGrade(cel){ const g=new Map(), K=(i,j)=>i+','+j; return {
  add(a,b,dono){ const L=Math.hypot(b[0]-a[0],b[1]-a[1])||1e-9, d=[(b[0]-a[0])/L,(b[1]-a[1])/L], n=Math.max(1,Math.ceil(L/(cel*0.5))), vis=new Set();
    for(let q=0;q<=n;q++){ const x=Math.floor((a[0]+(b[0]-a[0])*q/n)/cel), y=Math.floor((a[1]+(b[1]-a[1])*q/n)/cel); for(let i=x-1;i<=x+1;i++) for(let j=y-1;j<=y+1;j++){ const k=K(i,j); if(vis.has(k)) continue; vis.add(k); let c=g.get(k); if(!c) g.set(k,c=[]); c.push({a,b,d,dono}); } } },
  perto(p){ return g.get(K(Math.floor(p[0]/cel),Math.floor(p[1]/cel)))||[]; } }; }
/* espaçamento típico entre linhas vizinhas (mediana) */
function _lmEspacamento(L){
  const G=_lmGrade(10); L.forEach((l,i)=>{ for(let k=1;k<l.pts.length;k++) G.add(l.pts[k-1],l.pts[k],i); });
  const ds=[];
  L.forEach((l,i)=>{ const P=l.pts, passo=Math.max(1,Math.floor(P.length/15));
    for(let k=passo;k<P.length-1;k+=passo){ const q=P[k], dv=[P[k+1][0]-P[k-1][0],P[k+1][1]-P[k-1][1]], dl=Math.hypot(dv[0],dv[1])||1; let m=Infinity;
      for(const s of G.perto(q)){ if(s.dono===i) continue; if(Math.abs(dv[0]/dl*s.d[0]+dv[1]/dl*s.d[1])<0.9) continue; const r=_exeDistSeg(q,s.a,s.b).d; if(r<m) m=r; }
      if(m>0.2&&m<12) ds.push(m); } });
  ds.sort((a,b)=>a-b); return ds.length?ds[ds.length>>1]:null;
}
/* apara cotovelo nas pontas: trecho final que desvia mais que ang da direção do corpo */
function _lmCotovelo(P, ang, zona){
  const L=_e2Len(P); if(L<zona*1.5) return {pts:P,ini:0,fim:0};
  const C=_edCum(P), at=s=>_edAt(P,C,Math.max(0,Math.min(L,s)));
  const dir=(s0,s1)=>{ const a=at(s0), b=at(s1), dx=b[0]-a[0], dy=b[1]-a[1], l=Math.hypot(dx,dy)||1; return [dx/l,dy/l]; };
  const cosA=Math.cos(ang*Math.PI/180), w=Math.min(5,zona/4);
  const corpoI=dir(zona,Math.min(L,zona+30)), corpoF=dir(Math.max(0,L-zona-30),L-zona);
  let cI=0, cF=L;
  for(let s=zona; s>=w; s-=0.5){ const d=dir(s-w,s); if(d[0]*corpoI[0]+d[1]*corpoI[1]<cosA){ cI=s; break; } }
  for(let s=L-zona; s<=L-w; s+=0.5){ const d=dir(s,s+w); if(d[0]*corpoF[0]+d[1]*corpoF[1]<cosA){ cF=s; break; } }
  if(cI===0&&cF===L) return {pts:P,ini:0,fim:0};
  return {pts:_edSlice(P,C,cI,cF), ini:cI, fim:L-cF};
}
function limparLinhas(alvo, q){
  const t0=performance.now(), R={antes:alvo.length, frag:0, sobre:0, cot:0, cotM:0, lacos:0, fora:0, foraM:0};
  let L=alvo.map(e=>({pts:(e.type==='spline'&&typeof smoothCatmull==='function')?smoothCatmull(e.pts):e.pts.slice(), a:{}, ent:e}));
  // 1) laços
  if(q.lacos) L.forEach(l=>{ const r=limparLacos(l.pts,60); if(r.n){ l.pts=r.pts; R.lacos+=r.n; } });
  const esp=q.esp||_lmEspacamento(L)||1.5;
  // 2) sobreposição / repasse (mais longas primeiro), 3) fragmentos curtos
  if(q.sobre){ const r=exeLimpar(L, Math.max(0.15,0.3*esp), q.minLen, 25); R.sobre=Math.max(0,r.cortes); L=r.linhas; }
  // 4) cotovelos nas pontas
  if(q.cotov) L.forEach(l=>{ const r=_lmCotovelo(l.pts,q.cotAng,q.cotZona); if(r.ini||r.fim){ l.pts=r.pts; R.cot+=(r.ini?1:0)+(r.fim?1:0); R.cotM+=r.ini+r.fim; } });
  const antesN=L.length; L=L.filter(l=>l.pts.length>=2&&_e2Len(l.pts)>=q.minLen); R.frag=antesN-L.length+(q.sobre?0:0);
  // 5) fora do paralelismo: distância ao vizinho foge do espaçamento típico
  const trechosFora=[];
  if(q.par!=='nao'){
    const G=_lmGrade(Math.max(4,esp*3)); L.forEach((l,i)=>{ for(let k=1;k<l.pts.length;k++) G.add(l.pts[k-1],l.pts[k],i); });
    L.forEach((l,i)=>{ const P=l.pts, C=_edCum(P), Ltot=C[C.length-1]; let ini=null; const flag=[];
      for(let s=1;s<Ltot-1;s+=1){ const q0=_edAt(P,C,s), q1=_edAt(P,C,Math.min(Ltot,s+1)), dv=[q1[0]-q0[0],q1[1]-q0[1]], dl=Math.hypot(dv[0],dv[1])||1;
        let mE=Infinity, mD=Infinity;
        for(const sg of G.perto(q0)){ if(sg.dono===i) continue; if(Math.abs(dv[0]/dl*sg.d[0]+dv[1]/dl*sg.d[1])<0.85) continue;
          const r=_exeDistSeg(q0,sg.a,sg.b); if(r.d>esp*2) continue; const lado=(dv[0]*(r.q[1]-q0[1])-dv[1]*(r.q[0]-q0[0]))>0; if(lado) mE=Math.min(mE,r.d); else mD=Math.min(mD,r.d); }
        const tol=q.parTol*esp, dE=isFinite(mE)?Math.abs(mE-esp):null, dD=isFinite(mD)?Math.abs(mD-esp):null;
        // a linha torta foge dos DOIS vizinhos; os vizinhos dela só fogem de um lado → não são marcados
        const ruim=(dE!=null&&dD!=null)?(dE>tol&&dD>tol):((dE!=null?dE:dD||0)>tol);
        flag.push([s, ruim]); }
      // junta trechos contínuos >= 3 m
      let a=null; flag.push([Ltot,false]);
      for(const [s,f] of flag){ if(f&&a==null) a=s; if(!f&&a!=null){ if(s-a>=3) trechosFora.push({i,s0:a,s1:s}); a=null; } }
    });
    R.fora=trechosFora.length; R.foraM=trechosFora.reduce((x,t)=>x+t.s1-t.s0,0);
  }
  pushState();
  const ids=new Set(alvo.map(e=>e.id)); ents=ents.filter(e=>!ids.has(e.id));
  const cortar=q.par==='cortar', porLinha=new Map(); trechosFora.forEach(t=>{ let a=porLinha.get(t.i); if(!a) porLinha.set(t.i,a=[]); a.push(t); });
  let novas=0;
  L.forEach((l,i)=>{ const e=l.ent, base={type:'pline',layer:e.layer}; if(e.color) base.color=e.color; if(e.cft) base.cft={...e.cft}; if(e.meta) base.meta=JSON.parse(JSON.stringify(e.meta)); if(e.lw) base.lw=e.lw;
    let pecas=[l.pts];
    if(cortar&&porLinha.has(i)){ const P=l.pts, C=_edCum(P), Lt=C[C.length-1]; pecas=[]; let a=0; porLinha.get(i).sort((x,y)=>x.s0-y.s0).forEach(t=>{ if(t.s0-a>=q.minLen) pecas.push(_edSlice(P,C,a,t.s0)); a=t.s1; }); if(Lt-a>=q.minLen) pecas.push(_edSlice(P,C,a,Lt)); }
    pecas.forEach(pts=>{ ents.push(Object.assign({id:newId(),pts},JSON.parse(JSON.stringify(base)))); novas++; }); });
  if(q.par==='marcar'&&trechosFora.length){ const lid=getOrCreateLayer('LIMPEZA_FORA_PARALELO','#ff2d55');
    ents=ents.filter(e=>e.layer!==lid);
    trechosFora.forEach(t=>{ const P=L[t.i].pts, C=_edCum(P); ents.push({id:newId(),type:'pline',pts:_edSlice(P,C,t.s0,t.s1),layer:lid,lw:4,meta:{COMP_M:+(t.s1-t.s0).toFixed(1)}}); }); }
  if(typeof _bbReset==='function') _bbReset(); selection.clear(); renderLayers(); if(typeof updateProps==='function') updateProps(); S.dirty=true;
  R.depois=novas; R.esp=esp; R.ms=performance.now()-t0; return R;
}
function lmDialogo(){
  const sel=ents.filter(e=>selection.has(e.id)&&e.pts&&e.pts.length>=2&&!e.closed&&['pline','line','spline'].includes(e.type));
  const cams=layers.filter(l=>ents.some(e=>e.layer===l.id&&e.pts&&e.pts.length>=2&&!e.closed&&['pline','line','spline'].includes(e.type)));
  if(!sel.length&&!cams.length){ log('LIMPAR: nenhuma linha no desenho.','e'); return; }
  const p=LMP.p, box=document.getElementById('modalbox'); box.style.width='470px';
  modalHTML(`
    <h3>Limpar linhas</h3>
    <div style="font-size:11px;color:var(--ink-dim);line-height:1.5">Tira as sujeiras antes/depois de multiplicar linhas: laços de cotovelo, repasses e pedaços sobrepostos, fragmentos curtos, cotovelos nas pontas, e marca (ou corta) trechos fora do paralelismo. Desfaz com Ctrl+Z.</div>
    <label>Linhas<select id="lm_alvo">${sel.length?`<option value="sel">Selecionadas (${sel.length})</option>`:''}${cams.map(l=>`<option value="${l.id}" ${!sel.length&&l.id===activeLayer?'selected':''}>Layer ${_dclEsc(l.name)} (${ents.filter(e=>e.layer===l.id&&e.pts&&e.pts.length>=2&&!e.closed).length})</option>`).join('')}</select></label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
      <label style="margin:0">Comprimento mínimo (m)<input type="number" id="lm_min" step="0.5" min="0" value="${p.minLen}"></label>
      <label style="margin:0">Espaçamento (m)<input type="number" id="lm_esp" step="0.05" min="0" placeholder="automático" value="${p.esp||''}"></label>
    </div>
    <label style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="lm_lac" style="width:auto" ${p.lacos?'checked':''}> Remover laços (linha cruzando a si mesma em cotovelo)</label>
    <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="lm_sob" style="width:auto" ${p.sobre?'checked':''}> Remover repasses / pedaços sobrepostos e atravessados</label>
    <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="lm_cot" style="width:auto" ${p.cotov?'checked':''}> Aparar cotovelos nas pontas — desvio &gt; <input type="number" id="lm_ca" style="width:48px" value="${p.cotAng}">° nos últimos <input type="number" id="lm_cz" style="width:48px" value="${p.cotZona}"> m</label>
    <div style="display:grid;grid-template-columns:1.4fr 1fr;gap:6px;margin-top:4px">
      <label style="margin:0">Fora do paralelismo<select id="lm_par"><option value="marcar" ${p.par==='marcar'?'selected':''}>Marcar (layer LIMPEZA_FORA_PARALELO)</option><option value="cortar" ${p.par==='cortar'?'selected':''}>Cortar o trecho</option><option value="nao" ${p.par==='nao'?'selected':''}>Não verificar</option></select></label>
      <label style="margin:0">Tolerância (× espaçamento)<input type="number" id="lm_pt" step="0.05" min="0.05" value="${p.parTol}"></label>
    </div>
    <div id="lm_msg" style="font-size:11px;margin-top:6px"></div>
    <div class="row"><button class="cancel" id="lm_x">Fechar</button><button class="ok" id="lm_ok">Limpar</button></div>`);
  const $=id=>document.getElementById(id);
  $('lm_x').onclick=()=>{ box.style.width=''; closeModal(); };
  $('lm_ok').onclick=()=>{
    const num=id=>parseFloat(String($(id).value).replace(',','.'));
    const q={ minLen:num('lm_min')||0, esp:num('lm_esp')||null, lacos:$('lm_lac').checked, sobre:$('lm_sob').checked, cotov:$('lm_cot').checked, cotAng:num('lm_ca')||25, cotZona:num('lm_cz')||30, par:$('lm_par').value, parTol:num('lm_pt')||0.3 };
    LMP.p=Object.assign({},q,{esp:q.esp||''}); try{ localStorage.setItem('linhaspro_limpar',JSON.stringify(LMP.p)); }catch(_){}
    const v=$('lm_alvo').value, tipoOk=e=>e.pts&&e.pts.length>=2&&!e.closed&&['pline','line','spline'].includes(e.type);
    const alvo=v==='sel'?ents.filter(e=>selection.has(e.id)&&tipoOk(e)):ents.filter(e=>e.layer===+v&&tipoOk(e));
    if(!alvo.length){ $('lm_msg').innerHTML='<span style="color:#f66">Nenhuma linha.</span>'; return; }
    $('lm_msg').textContent='Limpando...';
    setTimeout(()=>{ try{ const r=limparLinhas(alvo,q);
      $('lm_msg').innerHTML=`<span style="color:var(--green)">✔ ${r.antes} → ${r.depois} linhas</span> · espaçamento ${r.esp.toFixed(2)} m<br>`+
        `${r.lacos} laço(s) · ${r.sobre} linha(s) com repasse/sobreposição cortada · ${r.cot} cotovelo(s) aparado(s) (${r.cotM.toFixed(0)} m)`+
        (q.par!=='nao'?`<br>${r.fora} trecho(s) fora do paralelismo (${r.foraM.toFixed(0)} m) ${q.par==='marcar'?'marcados em LIMPEZA_FORA_PARALELO':'cortados'}`:'')+` · ${(r.ms/1000).toFixed(1)} s`;
      log(`LIMPAR: ${r.antes} → ${r.depois} linhas · ${r.lacos} laço(s), ${r.sobre} com sobreposição, ${r.cot} cotovelo(s), ${r.fora} trecho(s) fora do paralelismo.`,'g');
    }catch(err){ $('lm_msg').innerHTML='<span style="color:#f66">Erro: '+_dclEsc(err.message||err)+'</span>'; console.error(err); } },20);
  };
}

/* ---------------------------------------------------------- comandos + ribbon */
Object.assign(ALIASES,{ 'EX':'EXTEND2','EXTEND':'EXTEND2','ESTENDER':'EXTEND2', 'F':'FENCESEL','FENCE':'FENCESEL','CERCA':'FENCESEL',
  'LIMPAR':'LIMPAR','LIMPEZA':'LIMPAR','CLEAN':'LIMPAR','LIM':'LIMPAR' });
if(typeof CMD_DESC!=='undefined'){ CMD_DESC.EXTEND2='Estender até o limite — [L]imite, [F] cerca'; CMD_DESC.FENCESEL='Selecionar por cerca (fence)'; CMD_DESC.LIMPAR='Limpar linhas (laços, repasses, fragmentos, cotovelos, paralelismo)'; }
{ const _stE=startTool; startTool=function(c){
    if(c==='EXTEND'||c==='EXTEND2'){ try{ LAST_CMD='EXTEND2'; }catch(_){} xStart(); document.querySelectorAll('#ribbon .rb[data-cmd="EXTEND"]').forEach(b=>b.classList.add('active')); return; }
    if(c==='FENCESEL'){ try{ LAST_CMD=c; }catch(_){} fsStart(); return; }
    if(c==='LIMPAR'){ try{ LAST_CMD=c; }catch(_){} tool.reset(); lmDialogo(); return; }
    return _stE.apply(this,arguments); }; }
/* ao terminar uma seleção por janela no passo de limites do EXTEND, pega os selecionados */
{ const _upP=typeof updateProps==='function'?updateProps:null; if(_upP){ updateProps=function(){ const r=_upP.apply(this,arguments); try{ if(tool.name==='ext2'&&_X.st&&_X.st.passo==='lim') _xJanelaParaLimites(); }catch(_){} return r; }; } }
(function(){ function add(){ try{
    const ref=document.querySelector('#ribbon .rb[data-cmd="EXTEND"]')||document.querySelector('#ribbon .rb[data-cmd="TRIM"]');
    if(ref&&!document.querySelector('#ribbon .rb[data-cmd="LIMPAR"]')){
      const cls=ref.classList.contains('sm')?'rb sm':'rb';
      ref.insertAdjacentHTML('afterend',`<div class="${cls}" data-cmd="LIMPAR" title="Limpar linhas (LIMPAR) — laços de cotovelo, repasses, fragmentos, cotovelos nas pontas, fora do paralelismo"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 7h16M4 12h16M4 17h10" /><path d="M17 15l4 4M21 15l-4 4" class="a"/></svg><span>Limpar linhas</span></div>`+
        `<div class="${cls}" data-cmd="FENCESEL" title="Selecionar por cerca (F) — risca uma linha e seleciona tudo que ela cruzar"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M3 18l6-8 5 5 7-10" class="a" stroke-dasharray="3 2"/></svg><span>Cerca (F)</span></div>`);
      ref.parentElement.querySelectorAll('[data-cmd="LIMPAR"],[data-cmd="FENCESEL"]').forEach(b=>b.onclick=()=>startTool(b.dataset.cmd));
    } }catch(_){} }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',add); else setTimeout(add,0); })();
