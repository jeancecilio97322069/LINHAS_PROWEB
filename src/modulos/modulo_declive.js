/* =====================================================================
   DECLIVE (raster) — igual ao "Declive" do QGIS (Análise de terreno raster)
   Método de Horn 3x3; vizinho sem dado assume o valor da célula central
   (mesma regra do QgsNineCellFilter); saída em graus (padrão QGIS) ou %.
   + estilo .qml do QGIS (pseudocor interpolado / discreto / exato, paleta,
   cinza, opacidade, transparência) para qualquer raster de 1 banda.
   ===================================================================== */
const DCL = { ND:-9999, p:{ zf:1, unid:'graus', res:'orig', estilo:'ultimo' } };
try{ Object.assign(DCL.p, JSON.parse(localStorage.getItem('linhaspro_decl')||'{}')); }catch(_){}
const _dclEsc = s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* ---------------------------------------------------------- QML */
function _qmlCor(s,a){ s=String(s||'').trim(); let r=0,g=0,b=0,al=a!=null?+a:255, m;
  if((m=s.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/i))){ r=parseInt(m[1],16); g=parseInt(m[2],16); b=parseInt(m[3],16); if(m[4]&&a==null) al=parseInt(m[4],16); }
  else if((m=s.match(/^(\d+),(\d+),(\d+)(?:,(\d+))?/))){ r=+m[1]; g=+m[2]; b=+m[3]; if(m[4]!=null&&a==null) al=+m[4]; }
  return [r,g,b,al]; }
function qmlLer(txt, nome){
  const doc=new DOMParser().parseFromString(txt,'application/xml');
  if(doc.getElementsByTagName('parsererror').length) throw new Error('arquivo .qml inválido');
  const rr=doc.getElementsByTagName('rasterrenderer')[0]; if(!rr) throw new Error('o .qml não é de raster (sem <rasterrenderer>)');
  const tipo=rr.getAttribute('type')||'', E={ nome:nome||'estilo.qml', tipo:'', opacity:rr.hasAttribute('opacity')?+rr.getAttribute('opacity'):1, transp:[] };
  for(const pe of doc.getElementsByTagName('pixelListEntry')){ const pct=+(pe.getAttribute('percentTransparent')||100); E.transp.push({min:+pe.getAttribute('min'),max:+pe.getAttribute('max'),pct}); }
  if(tipo==='singlebandpseudocolor'){
    const sh=rr.getElementsByTagName('colorrampshader')[0]; if(!sh) throw new Error('.qml sem <colorrampshader>');
    E.tipo='pseudo'; E.modo=(sh.getAttribute('colorRampType')||'INTERPOLATED').toUpperCase(); E.clip=sh.getAttribute('clip')==='1';
    E.itens=[...sh.getElementsByTagName('item')].map(it=>{ const c=_qmlCor(it.getAttribute('color'),it.getAttribute('alpha')); const v=it.getAttribute('value');
      return {v:/inf/i.test(v)?Infinity:+v, c, rot:it.getAttribute('label')||v}; }).filter(x=>!isNaN(x.v)).sort((a,b)=>a.v-b.v);
    if(!E.itens.length) throw new Error('.qml sem classes de cor (<item>)');
  } else if(tipo==='paletted'){
    E.tipo='paleta'; E.itens=[...doc.getElementsByTagName('paletteEntry')].map(it=>({v:+it.getAttribute('value'),c:_qmlCor(it.getAttribute('color'),it.getAttribute('alpha')),rot:it.getAttribute('label')||it.getAttribute('value')}));
  } else if(tipo==='singlebandgray'){
    const ce=rr.getElementsByTagName('contrastEnhancement')[0], g=t=>{ const e=ce&&ce.getElementsByTagName(t)[0]; return e?+e.textContent:null; };
    E.tipo='cinza'; E.min=g('minValue'); E.max=g('maxValue'); E.inv=(rr.getAttribute('gradient')||'')==='WhiteToBlack';
  } else throw new Error('tipo de estilo não suportado: '+tipo+' (use pseudocor, paleta ou cinza)');
  return E;
}
/* cor de um valor (null = transparente) — mesmas regras do QgsColorRampShader */
function estiloCor(E, v, st){
  if(!E){ // padrão do QGIS para raster novo: cinza mín–máx
    const t=st&&st.max>st.min?(v-st.min)/(st.max-st.min):0; const g=Math.round(255*Math.max(0,Math.min(1,t))); return [g,g,g,255]; }
  for(const t of E.transp) if(v>=t.min&&v<=t.max){ if(t.pct>=100) return null; }
  if(E.tipo==='cinza'){ const mn=E.min!=null?E.min:st.min, mx=E.max!=null?E.max:st.max; let t=mx>mn?(v-mn)/(mx-mn):0; t=Math.max(0,Math.min(1,t)); if(E.inv) t=1-t; const g=Math.round(255*t); return [g,g,g,255]; }
  const I=E.itens, n=I.length;
  if(E.tipo==='paleta'){ for(const it of I) if(Math.abs(v-it.v)<1e-9) return it.c; return null; }
  if(E.modo==='EXACT'){ for(const it of I) if(Math.abs(v-it.v)<1e-6*Math.max(1,Math.abs(it.v))) return it.c; return null; }
  if(E.modo==='DISCRETE'){ for(const it of I) if(v<=it.v) return it.c; return E.clip?null:I[n-1].c; }
  if(v<=I[0].v) return (E.clip&&v<I[0].v)?null:I[0].c;
  if(v>=I[n-1].v) return (E.clip&&v>I[n-1].v)?null:I[n-1].c;
  let lo=0, hi=n-1; while(hi-lo>1){ const m=(lo+hi)>>1; if(I[m].v<=v) lo=m; else hi=m; }
  const a=I[lo], b=I[hi], f=(v-a.v)/((b.v-a.v)||1);
  return [0,1,2,3].map(k=>Math.round(a.c[k]+(b.c[k]-a.c[k])*f));
}
function _rstStats(z,nd){ let mn=Infinity,mx=-Infinity,s=0,n=0; for(let i=0;i<z.length;i++){ const v=z[i]; if(v===nd||!isFinite(v)) continue; if(v<mn)mn=v; if(v>mx)mx=v; s+=v; n++; } return {min:mn,max:mx,media:n?s/n:NaN,n}; }
/* raster de 1 banda (decl.vals ou mdt.elev) -> imagem com o estilo */
function rasterRenderEstilo(r){
  const z=r.tipo==='decl'?r.vals:r.elev; if(!z) return;
  if(r.tipo==='mdt'&&!r.estilo){ r.bmp=mdtParaImagem(r.elev,r.rw,r.rh,r.nodata); return; }
  const st=r.stats||(r.stats=_rstStats(z,r.nodata)), E=r.estilo;
  const cv=document.createElement('canvas'); cv.width=r.rw; cv.height=r.rh;
  const c=cv.getContext('2d'), id=c.createImageData(r.rw,r.rh), px=id.data;
  for(let i=0;i<z.length;i++){ const v=z[i]; if(v===r.nodata||!isFinite(v)) continue; const col=estiloCor(E,v,st); if(!col) continue; const k=i*4; px[k]=col[0]; px[k+1]=col[1]; px[k+2]=col[2]; px[k+3]=col[3]; }
  c.putImageData(id,0,0); r.bmp=cv; if(E&&E.opacity!=null&&r._opAplicada!==E) { r.opacity=E.opacity; r._opAplicada=E; }
}
function _estiloLegenda(r){
  const E=r.estilo, u=r.tipo==='decl'?(r.unid==='pct'?'%':'°'):(r.tipo==='mdt'?' m':''), num=s=>/^-?\d+([.,]\d+)?$/.test(String(s).trim());
  if(!E){ const st=r.stats||{}; return [{c:[0,0,0,255],rot:(isFinite(st.min)?+st.min.toFixed(2):'')+u},{c:[255,255,255,255],rot:(isFinite(st.max)?+st.max.toFixed(2):'')+u}]; }
  if(E.tipo==='cinza'){ return [{c:E.inv?[255,255,255,255]:[0,0,0,255],rot:(E.min!=null?E.min:'mín')+u},{c:E.inv?[0,0,0,255]:[255,255,255,255],rot:(E.max!=null?E.max:'máx')+u}]; }
  return E.itens.map(it=>({c:it.c, rot:num(it.rot)?String(it.rot).trim()+u:it.rot}));
}
function rasterAplicarQml(r, txt, nome){
  const E=qmlLer(txt,nome); r.estilo=E; r._opAplicada=null; rasterRenderEstilo(r);
  if(typeof renderRasterPanel==='function') renderRasterPanel(); S.dirty=true;
  log(`Estilo "${nome}" aplicado em ${r.nome} (${E.tipo==='pseudo'?'pseudocor '+E.modo.toLowerCase()+', '+E.itens.length+' classes':E.tipo}).`,'g');
  return E;
}
function _qmlEscolher(cb){
  const i=document.createElement('input'); i.type='file'; i.accept='.qml'; i.style.display='none'; document.body.appendChild(i);
  i.onchange=async()=>{ const f=i.files&&i.files[0]; i.remove(); if(!f) return; try{ cb(await f.text(), f.name); }catch(err){ log('Estilo: '+(err.message||err),'e'); } };
  i.click();
}

/* ---------------------------------------------------------- Horn (QGIS) */
function _dclCelulaM(r, w, h){
  const [minX,minY,maxX,maxY]=r.rasterBbox; let cx=(maxX-minX)/w, cy=(maxY-minY)/h;
  if(!r.utm){ const lat=(minY+maxY)/2; cx*=111320*Math.cos(lat*Math.PI/180); cy*=110574; } // geográfico: graus -> metros
  return [cx,cy];
}
/* calcula linhas [y0,y1) do raster de saída; z = bloco com linhas [zy0, zy0+zh) */
function _dclLinhas(z, zy0, zh, w, H, y0, y1, nd, cx, cy, zf, pct, out, oy0){
  const k8x=8*cx, k8y=8*cy, R2D=180/Math.PI;
  const isND=v=>v===nd||v!==v;
  for(let y=y0;y<y1;y++){
    const r0=y-zy0, rN=r0-1, rS=r0+1;
    for(let x=0;x<w;x++){
      const c=z[r0*w+x]; const o=(y-oy0)*w+x;
      if(isND(c)){ out[o]=DCL.ND; continue; }
      const g=(rr,xx)=>{ if(xx<0||xx>=w||rr<0||rr>=zh||(rr+zy0)<0||(rr+zy0)>=H) return c; const v=z[rr*w+xx]; return isND(v)?c:v; };
      const x11=g(rN,x-1), x12=g(rN,x), x13=g(rN,x+1), x21=g(r0,x-1), x23=g(r0,x+1), x31=g(rS,x-1), x32=g(rS,x), x33=g(rS,x+1);
      const dx=((x13+2*x23+x33)-(x11+2*x21+x31))/k8x, dy=((x31+2*x32+x33)-(x11+2*x12+x13))/(-k8y);
      const t=Math.sqrt(dx*dx+dy*dy)*zf;
      out[o]=pct?t*100:Math.atan(t)*R2D;
    }
  }
}
/* resolução do MDT carregado (síncrono) */
function declivGrade(r, zf, pct){
  const w=r.rw, h=r.rh, [cx,cy]=_dclCelulaM(r,w,h), out=new Float32Array(w*h);
  _dclLinhas(r.elev,0,h,w,h,0,h,r.nodata,cx,cy,zf,pct,out,0);
  return {vals:out,w,h,cx,cy};
}
/* resolução original do GeoTIFF (lê em faixas) */
async function declivOriginal(r, zf, pct, prog){
  const img=r._tifImg, W=r._W0, H=r._H0, [cx,cy]=_dclCelulaM(r,W,H);
  if(W*H>90e6) throw new Error(`GeoTIFF muito grande para a resolução original (${W}x${H}); use a resolução do MDT carregado`);
  const full=new Float32Array(W*H), FX=512;
  for(let y0=0;y0<H;y0+=FX){
    const y1=Math.min(H,y0+FX), a=Math.max(0,y0-1), b=Math.min(H,y1+1);
    const d=await img.readRasters({window:[0,a,W,b],interleave:false,samples:[0]}); const z=d[0];
    _dclLinhas(z,a,b-a,W,H,y0,y1,r.nodata,cx,cy,zf,pct,full.subarray(y0*W,y1*W),y0);
    if(prog) prog(y1/H); await new Promise(s=>setTimeout(s,0));
  }
  return {full,W,H,cx,cy};
}
/* reduz a grade cheia para a grade de exibição (média das células válidas) */
function _dclReduz(full,W,H,w,h){
  const out=new Float32Array(w*h), fx=W/w, fy=H/h;
  for(let y=0;y<h;y++){ const ya=Math.floor(y*fy), yb=Math.max(ya+1,Math.floor((y+1)*fy));
    for(let x=0;x<w;x++){ const xa=Math.floor(x*fx), xb=Math.max(xa+1,Math.floor((x+1)*fx)); let s=0,n=0;
      for(let yy=ya;yy<yb;yy++) for(let xx=xa;xx<xb;xx++){ const v=full[yy*W+xx]; if(v!==DCL.ND){ s+=v; n++; } }
      out[y*w+x]=n?s/n:DCL.ND; } }
  return out;
}

/* ---------------------------------------------------------- comando DECLIVE */
function _dclUltimoQml(){ try{ return JSON.parse(localStorage.getItem('linhaspro_qml_decl')||'null'); }catch(_){ return null; } }
function declDialogo(rIn){
  const mdts=rasters.filter(r=>r.tipo==='mdt'&&r.elev);
  if(!mdts.length){ log('Declive: carregue antes um MDT (GeoTIFF de altimetria).','e'); return; }
  const p=DCL.p, ult=_dclUltimoQml(), sel=rIn||mdtAtivo()||mdts[mdts.length-1];
  const box=document.getElementById('modalbox'); box.style.width='460px';
  const resTxt=r=>{ const [a,b]=_dclCelulaM(r,r.rw,r.rh); const o=r._tifImg&&r._W0&&(r._W0!==r.rw||r._H0!==r.rh);
    const [oa]=o?_dclCelulaM(r,r._W0,r._H0):[0];
    return (o?`<option value="orig" ${p.res!=='carr'?'selected':''}>Original do GeoTIFF — ${r._W0}×${r._H0} (${oa.toFixed(2)} m) · igual ao QGIS</option>`:'')+
      `<option value="carr" ${(!o||p.res==='carr')?'selected':''}>MDT carregado — ${r.rw}×${r.rh} (${a.toFixed(2)} m)${o?' · mais rápido':''}</option>`; };
  modalHTML(`
    <h3>Declive (raster) — igual ao QGIS</h3>
    <div style="font-size:11px;color:var(--ink-dim);line-height:1.5">Inclinação do terreno célula a célula a partir do MDT (método de Horn, mesmo do <i>Análise de terreno raster → Declive</i> do QGIS). Sai como camada raster com estilo.</div>
    <label>Camada de elevação<select id="dc_mdt">${mdts.map(r=>`<option value="${r.id}" ${r===sel?'selected':''}>${_dclEsc(r.nome)}</option>`).join('')}</select></label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
      <label style="margin:0">Fator Z<input type="number" id="dc_zf" step="0.1" value="${p.zf}"></label>
      <label style="margin:0">Unidade<select id="dc_un"><option value="graus" ${p.unid!=='pct'?'selected':''}>Graus (°) — padrão QGIS</option><option value="pct" ${p.unid==='pct'?'selected':''}>Porcentagem (%)</option></select></label>
    </div>
    <label>Resolução<select id="dc_res"></select></label>
    <label>Estilo<select id="dc_est">
      ${ult?`<option value="ultimo" ${p.estilo!=='cinza'?'selected':''}>Último .qml usado — ${_dclEsc(ult.nome)}</option>`:''}
      <option value="qml" ${!ult&&p.estilo!=='cinza'?'selected':''}>Carregar .qml…</option>
      <option value="cinza" ${p.estilo==='cinza'?'selected':''}>Cinza mín–máx (padrão do QGIS)</option></select></label>
    <div id="dc_msg" style="font-size:11px;margin-top:6px"></div>
    <div class="row"><button class="cancel" id="dc_x">Cancelar</button><button class="ok" id="dc_ok">Executar</button></div>`);
  const $=id=>document.getElementById(id);
  const upd=()=>{ const r=rasters.find(x=>x.id==+$('dc_mdt').value); $('dc_res').innerHTML=resTxt(r); };
  $('dc_mdt').onchange=upd; upd();
  $('dc_x').onclick=()=>{ box.style.width=''; closeModal(); };
  $('dc_ok').onclick=()=>{
    const q={ zf:parseFloat(String($('dc_zf').value).replace(',','.'))||1, unid:$('dc_un').value, res:$('dc_res').value, estilo:$('dc_est').value };
    DCL.p=q; try{ localStorage.setItem('linhaspro_decl',JSON.stringify(q)); }catch(_){}
    const r=rasters.find(x=>x.id==+$('dc_mdt').value);
    const rodar=async(qml)=>{ $('dc_ok').disabled=true; $('dc_msg').textContent='Calculando...';
      try{ await declGerar(r,q,qml,f=>{ $('dc_msg').textContent='Calculando... '+Math.round(f*100)+'%'; }); box.style.width=''; closeModal(); }
      catch(err){ $('dc_msg').innerHTML='<span style="color:#f66">Erro: '+_dclEsc(err.message||err)+'</span>'; $('dc_ok').disabled=false; console.error(err); } };
    if(q.estilo==='qml') _qmlEscolher((txt,nome)=>{ try{ qmlLer(txt,nome); rodar({txt,nome}); }catch(err){ $('dc_msg').innerHTML='<span style="color:#f66">'+_dclEsc(err.message)+'</span>'; } });
    else rodar(q.estilo==='ultimo'?ult:null);
  };
}
async function declGerar(r, q, qml, prog){
  const t0=performance.now(), pct=q.unid==='pct';
  let vals, full=null, W=r.rw, H=r.rh, cx, cy;
  if(q.res==='orig' && r._tifImg && r._W0 && (r._W0!==r.rw||r._H0!==r.rh)){
    const o=await declivOriginal(r,q.zf,pct,prog); full=o.full; W=o.W; H=o.H; cx=o.cx; cy=o.cy; vals=_dclReduz(full,W,H,r.rw,r.rh);
  } else { const g=declivGrade(r,q.zf,pct); vals=g.vals; cx=g.cx; cy=g.cy; if(r._tifImg&&r._W0===r.rw&&r._H0===r.rh) full=vals; }
  const base=String(r.nome).replace(/\.(tif|tiff|ecw)$/i,'');
  const novo={ id:ridc++, nome:'Declive '+base+(pct?' (%)':' (°)'), tipo:'decl', unid:pct?'pct':'graus', zf:q.zf,
    vals, rw:r.rw, rh:r.rh, nodata:DCL.ND, cantos:JSON.parse(JSON.stringify(r.cantos)), bboxLL:r.bboxLL&&Object.assign({},r.bboxLL),
    epsg:r.epsg, utm:r.utm, rasterBbox:r.rasterBbox.slice(), on:true, opacity:1, origem:r.nome, cel:[cx,cy],
    _full:full, _fullW:W, _fullH:H };
  novo.stats=_rstStats(full||vals,DCL.ND);
  if(qml){ try{ novo.estilo=qmlLer(qml.txt,qml.nome); try{ localStorage.setItem('linhaspro_qml_decl',JSON.stringify(qml)); }catch(_){} }catch(err){ log('Estilo: '+err.message+' — usado cinza.','e'); } }
  rasterRenderEstilo(novo);
  rasters.push(novo);
  if(typeof renderRasterPanel==='function') renderRasterPanel(); S.dirty=true;
  const u=pct?'%':'°', st=novo.stats;
  log(`Declive gerado: ${novo.nome} — ${W}×${H} células de ${cx.toFixed(2)}×${cy.toFixed(2)} m, fator Z ${q.zf}; `+
      `mín ${st.min.toFixed(2)}${u} · média ${st.media.toFixed(2)}${u} · máx ${st.max.toFixed(2)}${u} (${((performance.now()-t0)/1000).toFixed(1)} s).`+
      (novo.estilo?` Estilo: ${novo.estilo.nome}.`:' Estilo: cinza (carregue um .qml no painel raster).'),'g');
  return novo;
}
function declExportarTif(r){
  const usaFull=r._full&&r._fullW, w=usaFull?r._fullW:r.rw, h=usaFull?r._fullH:r.rh;
  const buf=mdtpGeoTIFF({rw:w,rh:h,rasterBbox:r.rasterBbox,elev:usaFull?r._full:r.vals,nodata:DCL.ND,utm:r.utm,epsg:r.epsg});
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([buf],{type:'image/tiff'}));
  a.download=String(r.nome).replace(/[\\/:*?"<>|°%()]+/g,'').trim().replace(/\s+/g,'_')+(r.unid==='pct'?'_PCT':'_GRAUS')+'.tif';
  document.body.appendChild(a); a.click(); a.remove();
  log(`GeoTIFF exportado: ${a.download} (${w}×${h}${usaFull?', resolução original':''}).`,'g');
}

/* ---------------------------------------------------------- painel raster: estilo, legenda, GeoTIFF */
{ const _rrpD=renderRasterPanel; renderRasterPanel=function(){
    const res=_rrpD.apply(this,arguments);
    try{
      const list=document.getElementById('rst-list'); if(!list) return res;
      if(rasters.some(r=>r.tipo==='decl'||r.estilo)) list.style.maxHeight='min(55vh,460px)';
      const bt='font-size:8px;padding:1px 5px;cursor:pointer;border:1px solid var(--line);border-radius:3px;background:var(--bg2,#2a2a36);color:var(--ink,#ccc)';
      rasters.forEach(r=>{
        if(r.tipo!=='decl'&&r.tipo!=='mdt') return;
        const cb=list.querySelector('.rst-on[data-rid="'+r.id+'"]'); if(!cb) return;
        const row=cb.parentElement&&cb.parentElement.parentElement; if(!row||row===list) return;
        if(r.tipo==='decl'){ const tag=cb.nextElementSibling; if(tag&&tag.tagName==='SPAN') { tag.textContent='DECLIVE'; tag.style.color='#ffb347'; } }
        const bx=document.createElement('div'); bx.style.cssText='display:flex;gap:4px;padding-left:2px;margin-top:2px;flex-wrap:wrap';
        bx.innerHTML=`<button class="rst-qml" data-rid="${r.id}" style="${bt}" title="Carregar estilo do QGIS (.qml)">Estilo .qml</button>`+
          (r.estilo?`<button class="rst-qmlx" data-rid="${r.id}" style="${bt}" title="Voltar ao estilo padrão">Sem estilo</button>`:'')+
          (r.tipo==='mdt'?`<button class="rst-decl" data-rid="${r.id}" style="${bt}" title="Declive (raster) deste MDT">Declive</button>`:'')+
          (r.tipo==='decl'?`<button class="rst-dtif" data-rid="${r.id}" style="${bt}" title="Exportar a declividade em GeoTIFF (Float32)">GeoTIFF</button>`:'');
        row.appendChild(bx);
        if(r.tipo==='decl'||r.estilo){
          const lg=document.createElement('div'); lg.style.cssText='margin:3px 0 0 2px;font-size:9px;display:flex;flex-wrap:wrap;gap:2px 8px';
          const L=_estiloLegenda(r), grad=r.estilo&&r.estilo.tipo==='pseudo'&&r.estilo.modo==='INTERPOLATED';
          if(grad){ lg.innerHTML=`<div style="width:100%;height:8px;border-radius:2px;border:1px solid rgba(255,255,255,.2);background:linear-gradient(90deg,${L.map((x,i)=>`rgba(${x.c[0]},${x.c[1]},${x.c[2]},${x.c[3]/255}) ${(100*i/Math.max(1,L.length-1)).toFixed(0)}%`).join(',')})"></div>`+
            `<div style="width:100%;display:flex;justify-content:space-between;color:var(--ink-dim,#aaa)">${L.map(x=>`<span>${_dclEsc(x.rot)}</span>`).join('')}</div>`; }
          else lg.innerHTML=L.map(x=>`<span style="display:inline-flex;align-items:center;gap:3px;color:var(--ink-dim,#aaa)"><i style="display:inline-block;width:12px;height:8px;border-radius:1px;background:rgba(${x.c[0]},${x.c[1]},${x.c[2]},${x.c[3]/255});border:1px solid rgba(255,255,255,.2)"></i>${_dclEsc(x.rot)}</span>`).join('');
          if(r.tipo==='decl'&&r.stats&&isFinite(r.stats.min)){ const u=r.unid==='pct'?'%':'°'; lg.innerHTML+=`<div style="width:100%;color:var(--ink-dim,#888)">mín ${r.stats.min.toFixed(1)}${u} · média ${r.stats.media.toFixed(1)}${u} · máx ${r.stats.max.toFixed(1)}${u}</div>`; }
          row.appendChild(lg);
        }
      });
      list.querySelectorAll('.rst-qml').forEach(b=>b.onclick=()=>{ const r=rasters.find(x=>x.id==+b.dataset.rid); if(!r) return;
        _qmlEscolher((txt,nome)=>{ try{ rasterAplicarQml(r,txt,nome); if(r.tipo==='decl') try{ localStorage.setItem('linhaspro_qml_decl',JSON.stringify({txt,nome})); }catch(_){} }catch(err){ log('Estilo: '+(err.message||err),'e'); } }); });
      list.querySelectorAll('.rst-qmlx').forEach(b=>b.onclick=()=>{ const r=rasters.find(x=>x.id==+b.dataset.rid); if(!r) return; r.estilo=null; rasterRenderEstilo(r); renderRasterPanel(); S.dirty=true; });
      list.querySelectorAll('.rst-decl').forEach(b=>b.onclick=()=>{ const r=rasters.find(x=>x.id==+b.dataset.rid); if(r) declDialogo(r); });
      list.querySelectorAll('.rst-dtif').forEach(b=>b.onclick=()=>{ const r=rasters.find(x=>x.id==+b.dataset.rid); if(r) declExportarTif(r); });
    }catch(e){ console.error(e); }
    return res; }; }

/* legenda do compositor de impressão: classes do estilo dos rasters ligados */
if(typeof _pltItensLegenda==='function'){ const _pil=_pltItensLegenda; _pltItensLegenda=function(bb){
  const out=_pil.apply(this,arguments);
  try{ rasters.forEach(r=>{ if(!r.on||(r.tipo!=='decl'&&!r.estilo)) return;
    const L=_estiloLegenda(r); const tit=r.tipo==='decl'?('DECLIVIDADE ('+(r.unid==='pct'?'%':'°')+')'):String(r.nome).toUpperCase();
    L.forEach((x,i)=>out.push({id:'R'+r.id+':'+i, nome:(i===0?tit+' — ':'')+x.rot, cor:'#'+x.c.slice(0,3).map(v=>v.toString(16).padStart(2,'0')).join(''), tipo:'area'})); }); }catch(_){}
  return out; }; }

/* persistência: valores e estilo da declividade / estilo do MDT */
if(typeof _safeSerializeRasters==='function'){ const _ssr=_safeSerializeRasters; _safeSerializeRasters=async function(){
  const out=await _ssr.apply(this,arguments);
  try{ out.forEach(b=>{ const r=rasters.find(x=>x.id===b.id); if(!r) return;
    if(r.tipo==='decl'){ b.vals=r.vals; b.unid=r.unid; b.stats=r.stats; b.origem=r.origem; b.cel=r.cel; b.zf=r.zf; }
    if(r.estilo) b.estilo=r.estilo; }); }catch(_){}
  return out; }; }
if(typeof safeRehydrateRasters==='function'){ const _srr=safeRehydrateRasters; safeRehydrateRasters=async function(){
  const res=await _srr.apply(this,arguments);
  try{ let n=0; rasters.forEach(r=>{ if((r.tipo==='decl'&&r.vals)||(r.estilo&&r.elev)){ rasterRenderEstilo(r); n++; } }); if(n){ renderRasterPanel(); S.dirty=true; } }catch(_){}
  return res; }; }

/* comando + ribbon */
['DECLIVE','SLOPE','DECLRAST','DECLIVRASTER','DECLRASTER'].forEach(a=>ALIASES[a]='DECLRAST');
if(typeof CMD_DESC!=='undefined') CMD_DESC.DECLRAST='Declive (raster) do MDT — igual ao QGIS, com estilo .qml';
{ const _stD=startTool; startTool=function(c){ if(c==='DECLRAST'){ try{ LAST_CMD=c; }catch(_){} tool.reset(); declDialogo(); return; } return _stD.apply(this,arguments); }; }
(function(){ function add(){ try{ const ref=document.querySelector('#ribbon .rb[data-cmd="DECLIV"]'); if(ref&&!document.querySelector('#ribbon .rb[data-cmd="DECLRAST"]')){
    ref.insertAdjacentHTML('afterend','<div class="rb lg" data-cmd="DECLRAST" title="Declive raster (DECLIVE) — inclinação do terreno célula a célula do MDT, igual ao QGIS (graus ou %), com estilo .qml" style="--ic:#ffb347"><svg viewBox="0 0 24 24" width="26" height="26"><rect x="3" y="3" width="18" height="18" rx="1"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18" class="a"/><path d="M5 19L19 6"/></svg><span>Declive raster</span></div>');
    const b=ref.nextElementSibling; b.onclick=()=>startTool('DECLRAST'); } }catch(_){} }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',add); else setTimeout(add,0); })();

/* a restauração automática dos rasters roda num timer próprio: depois dela, redesenha declividade e estilos */
setTimeout(()=>{ try{ let n=0; (rasters||[]).forEach(r=>{ if((r.tipo==='decl'&&r.vals)||(r.estilo&&(r.elev||r.vals))){ rasterRenderEstilo(r); n++; } }); if(n){ renderRasterPanel(); S.dirty=true; } }catch(_){} }, 1800);
