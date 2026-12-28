/* =====================================================================
   EXECUTADO DO MONITOR (comando EXEC) + PROJETADO x EXECUTADO (comando PXE)
   ---------------------------------------------------------------------
   EXEC  — lê o log de trabalho ISO 11783-10 (TASKDATA com TLGxxxxx.XML/.BIN),
           validado com CNH AFS Pro 1200 (DLVs DFFE = PGNs NMEA2000/J1939).
           Gera as LINHAS EXECUTADAS (só com o implemento trabalhando) com
           atributos por vértice (hora, velocidade, sinal) e LIMPA repasses /
           fragmentos sobrepostos / trechos curtos atravessados.
   PXE   — amostras perpendiculares a cada N m entre o executado e o projetado,
           classificadas BOM / TOLERÁVEL / FORA, com frota, data, hora,
           velocidade e sinal. Legenda com %, recolorir por análise / velocidade
           / sinal, exportação SHP.
   ===================================================================== */
const EXE = { p:{ frota:'', limpar:true, tolFrac:0.4, minLen:10, ang:25, largura:2.4 } };
try{ Object.assign(EXE.p, JSON.parse(localStorage.getItem('linhaspro_exec')||'{}')); EXE.p.frota=''; }catch(_){}
const PXE = { p:{ v:2, bom:0.05, tol:0.10, ignMax:0.50, ignMin:0.00, passo:5, desenho:'real', compVis:1.0, angMax:20, cor:'analise', substituir:true, proj:null, exe:null }, ult:null };
try{ const _s=JSON.parse(localStorage.getItem('linhaspro_pxe')||'{}'); if(_s.v!==2){ delete _s.desenho; _s.v=2; } Object.assign(PXE.p,_s); }catch(_){}

/* ISO 11783-10 PTN D (posição) */
const EXE_STATUS = {0:'SEM GPS',1:'GNSS',2:'DGNSS',3:'GNSS PRECISO',4:'RTK',5:'RTK FLOAT',6:'ESTIMADO',7:'MANUAL',8:'SIMULADO',14:'ERRO',15:'N/A'};
const _exeEsc = s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const _exeDia0 = Date.UTC(1980,0,1);
function _exeData(dia){ return new Date(_exeDia0+dia*86400000).toISOString().slice(0,10); }
function _exeHora(seg){ seg=((Math.round(seg)%86400)+86400)%86400; const h=Math.floor(seg/3600), m=Math.floor(seg/60)%60, s=seg%60; return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0'); }
const _exeAttrs = el => { const o={}; for(const a of el.attributes) o[a.name]=a.value; return o; };

/* ---------------------------------------------------------- leitor TLG */
function exeLerTLG(xmlTxt, bin){
  const doc=new DOMParser().parseFromString(xmlTxt,'application/xml');
  const tim=doc.getElementsByTagName('TIM')[0]; if(!tim) throw new Error('TLG sem TIM');
  const T=_exeAttrs(tim), ptnEl=tim.getElementsByTagName('PTN')[0], P=ptnEl?_exeAttrs(ptnEl):{};
  const dlvs=[...tim.getElementsByTagName('DLV')].map(_exeAttrs);
  const em=k=>Object.prototype.hasOwnProperty.call(P,k) && P[k]==='';         // atributo vazio = valor no binário
  const fixo=k=>Object.prototype.hasOwnProperty.call(P,k) && P[k]!=='' ? +P[k] : null;
  const dv=new DataView(bin.buffer,bin.byteOffset,bin.byteLength), N=bin.byteLength;
  const temT = !('A' in T) || T.A==='';
  const recs=[]; let o=0;
  while(o<N){
    const r={};
    if(temT){ if(o+6>N) break; r.ms=dv.getUint32(o,true); r.dia=dv.getUint16(o+4,true); o+=6; }
    if(em('A')){ r.lat=dv.getInt32(o,true)*1e-7; o+=4; }
    if(em('B')){ r.lon=dv.getInt32(o,true)*1e-7; o+=4; }
    if(em('C')){ r.alt=dv.getInt32(o,true); o+=4; }
    if(em('D')){ r.st=dv.getUint8(o); o+=1; } else r.st=fixo('D');
    if(em('E')){ r.pdop=dv.getUint16(o,true)/10; o+=2; }
    if(em('F')){ r.hdop=dv.getUint16(o,true)/10; o+=2; }
    if(em('G')){ r.sats=dv.getUint8(o); o+=1; }
    if(em('H')){ o+=4; } if(em('I')){ o+=2; }
    if(o>=N) break;
    const n=dv.getUint8(o); o+=1; if(o+5*n>N) break;
    const v={}; for(let k=0;k<n;k++){ v[dv.getUint8(o)]=dv.getInt32(o+1,true); o+=5; }
    r.v=v; recs.push(r);
  }
  return { dlvs, recs, stBin: em('D') };
}

/* escolhe os índices de DLV: trabalho, largura, velocidade */
function _exeIndices(dlvs, detNome){
  const ach=(f)=>dlvs.findIndex(f);
  const naoTrip=d=>!/trip|vehicle|ve[ií]culo|geometry/i.test(detNome(d.C)||'');
  let iW=ach(d=>d.A==='008D'&&naoTrip(d)); if(iW<0) iW=ach(d=>d.A==='008D');
  let iSec=ach(d=>d.A==='00A1'); // estados de seção (2 bits/seção: 01 = ligada)
  let iL=ach(d=>d.A==='0043'&&naoTrip(d)); if(iL<0) iL=ach(d=>d.A==='0046'&&naoTrip(d)); if(iL<0) iL=ach(d=>d.A==='0043'||d.A==='0046');
  const iSOG=ach(d=>d.A==='DFFE'&&d.D==='129026'&&d.E==='32');
  const iGBS=ach(d=>d.A==='DFFE'&&d.D==='65097'&&d.E==='0');
  return {iW,iSec,iL,iSOG,iGBS};
}

/* texto + reparo de XML truncado (pendrive retirado antes de gravar: final zerado) */
function _exeTxt(b){ try{ return new TextDecoder('utf-8',{fatal:true}).decode(b); }catch(e){ return new TextDecoder('windows-1252').decode(b); } }
function _exeRepararXML(b){
  let s=_exeTxt(b); const z=s.indexOf('\u0000'); const cortado=z>=0; if(cortado) s=s.slice(0,z);
  if(!s.trim().startsWith('<')) return {ok:false,cortado,vazio:true};
  const P=t=>{ const d=new DOMParser().parseFromString(t,'application/xml'); return d.getElementsByTagName('parsererror').length?null:d; };
  let doc=P(s); if(doc) return {ok:true,doc,cortado,reparado:false,txt:s};
  const raiz=(s.match(/<(ISO11783_TaskData|ISO11783LinkList)\b/)||[])[1]; if(!raiz) return {ok:false,cortado};
  let pos=-1; for(const t of ['PFD','TSK','DVC','CPC','PDT','CTP','VPN','WKR','CTR','FRM']){ const m='</'+t+'>', k=s.lastIndexOf(m); if(k>=0) pos=Math.max(pos,k+m.length); }
  if(pos<0) return {ok:false,cortado};
  const t2=s.slice(0,pos)+'\n</'+raiz+'>'; doc=P(t2); return doc?{ok:true,doc,cortado,reparado:true,txt:t2}:{ok:false,cortado};
}
/* TLG sem cabeçalho (XML perdido): estrutura do PTN de um cabeçalho válido (ou o padrão AFS)
   e o estado de trabalho descoberto pelo comportamento (0/1, alterna, trator andando quando 1) */
function exeLerTLGsemCab(bin, layouts){
  const dv=new DataView(bin.buffer,bin.byteOffset,bin.byteLength), N=bin.byteLength, SZ={A:4,B:4,C:4,D:1,E:2,F:2,G:1,H:4,I:2};
  for(const lay of layouts){
    const recs=[]; let o=0, ok=true;
    while(o<N){
      if(o+6>N){ ok=false; break; }
      const r={ms:dv.getUint32(o,true), dia:dv.getUint16(o+4,true)}; o+=6;
      for(const k of lay){ if(o+SZ[k]>N){ ok=false; break; }
        if(k==='A') r.lat=dv.getInt32(o,true)*1e-7; else if(k==='B') r.lon=dv.getInt32(o,true)*1e-7; else if(k==='D') r.st=dv.getUint8(o);
        else if(k==='E') r.pdop=dv.getUint16(o,true)/10; else if(k==='F') r.hdop=dv.getUint16(o,true)/10; else if(k==='G') r.sats=dv.getUint8(o);
        o+=SZ[k]; }
      if(!ok||o>=N){ ok=false; break; }
      const n=dv.getUint8(o); o+=1; if(o+5*n>N){ ok=false; break; }
      const v={}; for(let q=0;q<n;q++){ v[dv.getUint8(o)]=dv.getInt32(o+1,true); o+=5; } r.v=v; recs.push(r);
    }
    if(!ok||o!==N||!recs.length) continue;
    const bons=recs.filter(r=>r.lat!=null&&Math.abs(r.lat)<=90&&Math.abs(r.lon)<=180).length; if(bons<recs.length*0.9) continue;
    // estado de trabalho
    const vals=new Map(), muda=new Map(), cur={};
    for(const r of recs) for(const i in r.v){ const x=r.v[i]; if(!vals.has(i)) vals.set(i,new Set()); vals.get(i).add(x); if(i in cur&&cur[i]!==x) muda.set(i,(muda.get(i)||0)+1); cur[i]=x; }
    const cand=[...vals.keys()].filter(i=>[...vals.get(i)].every(x=>x===0||x===1)&&(muda.get(i)||0)>=2);
    const vel=recs.map((r,k)=>{ if(!k) return 0; const a=recs[k-1], dt=(r.dia-a.dia)*86400+(r.ms-a.ms)/1000; if(!(dt>0&&dt<5)) return 0;
      return Math.hypot((r.lat-a.lat)*111320,(r.lon-a.lon)*111320*Math.cos(r.lat*Math.PI/180))/dt*3.6; });
    let best=null;
    for(const i of cand){ let c=null, on=0, mov=0; recs.forEach((r,k)=>{ if(i in r.v) c=r.v[i]; if(c===1){ on++; if(vel[k]>1.5) mov++; } });
      if(on<10) continue; const sc=mov/on; if(!best||sc>best.sc+1e-9||(Math.abs(sc-best.sc)<1e-9&&on>best.on)) best={i:+i,sc,on}; }
    return { dlvs:[], recs, stBin:lay.includes('D'), idx:{iW:best?best.i:-1,iSec:-1,iL:-1,iSOG:-1,iGBS:-1}, semTrabalho:!best };
  }
  return null;
}

/* lê TASKDATA(s) -> trilhas por TLG (inclusive TLG órfão / cabeçalho perdido) + linhas de guiagem (para nomear talhão) */
function exeLerTaskdata(arqs){
  const out=[], avisos=[], guias=[], por=new Map(arqs.map(a=>[a.caminho.toLowerCase(),a]));
  const dirs=new Map();
  for(const a of arqs){ const c=a.caminho, b=c.split('/').pop().toLowerCase(), d=c.slice(0,c.lastIndexOf('/')+1);
    if(b==='taskdata.xml'||/^tlg\d+\.bin$/.test(b)){ if(!dirs.has(d.toLowerCase())) dirs.set(d.toLowerCase(),d); } }
  // estruturas de PTN conhecidas (de todo cabeçalho TLG válido) + padrão AFS
  const lays=[], ks=new Set();
  for(const a of arqs){ if(!/\/?tlg\d+\.xml$/i.test(a.caminho)) continue; const t=_exeTxt(a.bytes).replace(/\u0000+/g,''); const m=t.match(/<PTN\b([^>]*)\/>/); if(!m) continue;
    const at=Object.fromEntries([...m[1].matchAll(/(\w)="([^"]*)"/g)].map(x=>[x[1],x[2]])); const lay='ABCDEFGHI'.split('').filter(k=>at[k]===''); const k=lay.join(''); if(!ks.has(k)){ ks.add(k); lays.push(lay); } }
  if(!ks.has('ABCEFGHI')) lays.push(['A','B','C','E','F','G','H','I']);
  for(const [dl,dir] of dirs){
    const partes=dir.split('/').filter(Boolean); const frotaPasta=(partes.length>=2&&/^taskdata$/i.test(partes[partes.length-1])?partes[partes.length-2]:(partes[partes.length-1]||'')).replace(/^[0-9a-f]{8}-/i,'');
    const refs=new Map(), detNomes=new Map(); let chassi='', fab='';
    const td=por.get(dl+'taskdata.xml');
    if(td){
      const r=_exeRepararXML(td.bytes);
      if(!r.ok) avisos.push((frotaPasta||'pasta')+': TASKDATA.XML ilegível'+(r.cortado?' (arquivo zerado/corrompido)':''));
      else {
        if(r.cortado||r.reparado) avisos.push((frotaPasta||'pasta')+': TASKDATA.XML corrompido (final zerado) — lida só a parte inteira');
        const raiz=r.doc.documentElement, filhos=(el,t)=>[...el.children].filter(e=>!t||e.tagName===t);
        const frm=new Map(filhos(raiz,'FRM').map(e=>[e.getAttribute('A'),e.getAttribute('B')]));
        const pfd=new Map(filhos(raiz,'PFD').map(e=>[e.getAttribute('A'),{nome:e.getAttribute('C'),faz:frm.get(e.getAttribute('F'))||''}]));
        for(const dvc of filhos(raiz,'DVC')){
          for(const det of filhos(dvc,'DET')) detNomes.set(det.getAttribute('A'),(dvc.getAttribute('B')||'')+' '+(det.getAttribute('D')||''));
          if(!chassi){ const hx=dvc.getAttribute('F')||''; let q=''; for(let i=0;i+1<hx.length;i+=2){ const c=parseInt(hx.substr(i,2),16); if(c>=48&&c<=90&&!(c>57&&c<65)) q+=String.fromCharCode(c); else break; } if(q.length>=10) chassi=q; }
        }
        fab=raiz.getAttribute('TaskControllerManufacturer')||'';
        for(const tsk of filhos(raiz,'TSK')){ const pf=pfd.get(tsk.getAttribute('E'))||{};
          for(const tl of filhos(tsk,'TLG')) refs.set(String(tl.getAttribute('A')).toUpperCase(),{talhao:pf.nome||tsk.getAttribute('B')||'',faz:pf.faz||frm.get(tsk.getAttribute('D'))||'',tarefa:tsk.getAttribute('B')||''}); }
        for(const p of filhos(raiz,'PFD')){ const inf=pfd.get(p.getAttribute('A'))||{};
          for(const lsg of p.querySelectorAll('LSG[A="5"]')){ const pts=[...lsg.children].filter(e=>e.tagName==='PNT').map(q=>[+q.getAttribute('C'),+q.getAttribute('D')]).filter(q=>isFinite(q[0])&&isFinite(q[1]));
            if(pts.length>1) guias.push({talhao:inf.nome||'',faz:inf.faz||'',ll:pts}); } }
      }
    }
    const bins=arqs.filter(a=>{ const c=a.caminho; return c.slice(0,c.lastIndexOf('/')+1).toLowerCase()===dl && /^tlg\d+\.bin$/i.test(c.split('/').pop()); })
      .sort((x,y)=>x.caminho.localeCompare(y.caminho));
    let apagados=0, recup=0;
    for(const fb of bins){
      const nm=fb.caminho.split('/').pop().replace(/\.bin$/i,'').toUpperCase();
      if(!fb.bytes.some(x=>x!==0)){ apagados++; continue; }
      const fx=por.get((dl+nm+'.xml').toLowerCase()); let t=null, rec=false;
      if(fx){ const tx=_exeTxt(fx.bytes).replace(/\u0000+$/,''); if(tx.trim().startsWith('<')) try{ t=exeLerTLG(tx,fb.bytes); t.idx=_exeIndices(t.dlvs,id=>detNomes.get(id)); }catch(_){ t=null; } }
      if(!t || !t.recs.length){ t=exeLerTLGsemCab(fb.bytes,lays); rec=true;
        if(!t){ avisos.push(nm+': binário sem estrutura reconhecível'); continue; }
        if(t.semTrabalho){ avisos.push(nm+': cabeçalho perdido e sem estado de trabalho identificável — log ignorado ('+t.recs.length+' pontos)'); continue; }
        recup++; }
      const ref=refs.get(nm)||{};
      out.push({ frota:frotaPasta, chassi, fab, talhao:ref.talhao||'', faz:ref.faz||'', tarefa:ref.tarefa||'', tlg:nm, recuperado:rec, ...t });
    }
    if(apagados) avisos.push(`${frotaPasta||'pasta'}: ${apagados} log(s) TLG zerado(s) — sem dado para recuperar`);
    if(recup) avisos.push(`${frotaPasta||'pasta'}: ${recup} log(s) com cabeçalho perdido reconstruído pelo binário (posição, hora e estado de trabalho; velocidade calculada pelo GPS)`);
  }
  return {trilhas:out, avisos, guias};
}


/* =====================================================================
   JOHN DEERE (JDL — Gen4 / JD-Data) e AgData — decodificador do Conversor
   Universal acoplado sem alterações (iframe escondido, carregado sob demanda).
   ===================================================================== */
let _jdWin=null, _jdProm=null;
function jdDecodificador(){
  if(_jdWin) return Promise.resolve(_jdWin);
  if(_jdProm) return _jdProm;
  _jdProm=new Promise((res,rej)=>{
    const el=document.getElementById('lpJdSrc'); if(!el){ _jdProm=null; return rej(new Error('decodificador John Deere/AgData ausente neste HTML')); }
    const b=atob(el.textContent.trim()), u=new Uint8Array(b.length); for(let i=0;i<b.length;i++) u[i]=b.charCodeAt(i);
    const f=document.createElement('iframe'); f.setAttribute('aria-hidden','true'); f.tabIndex=-1;
    f.style.cssText='position:fixed;width:900px;height:600px;left:-10000px;top:0;border:0;visibility:hidden';
    f.onload=()=>{ const w=f.contentWindow&&f.contentWindow.__jd; if(!w||typeof w.convert!=='function'){ _jdProm=null; return rej(new Error('decodificador John Deere/AgData não carregou')); } _jdWin=w; res(w); };
    f.srcdoc=new TextDecoder('utf-8').decode(u); document.body.appendChild(f);
  });
  return _jdProm;
}
function _jdTem(items){ return items.some(i=>/\.(jdl|agt|agf)$/i.test(i.caminho||i.path||'')); }
function _jdT(s){ const m=String(s||'').match(/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2}):(\d{2})/); if(!m) return null;
  return (Date.UTC(+m[3],+m[2]-1,+m[1],+m[4],+m[5],+m[6])-Date.UTC(1980,0,1))/1000; }
/* lê JDL/AgData -> trilhas no mesmo formato do log TLG (P por ponto: t, lat, lon, w, vel, larg, sn) */
async function jdLer(items){
  if(!_jdTem(items)) return null;
  const grupos=new Map();
  for(const it of items){ const c=String(it.caminho||it.path).replace(/\\/g,'/'); const i=c.indexOf('/'); const raiz=i>0?c.slice(0,i):'';
    let g=grupos.get(raiz); if(!g) grupos.set(raiz,g={nome:raiz.replace(/^[0-9a-f]{8}-/i,''),entries:[]});
    const bytes=it.bytes; g.entries.push({path:i>0?c.slice(i+1):c, getText:async()=>_exeTxt(bytes), getBuffer:async()=>bytes}); }
  const w=await jdDecodificador(); const trilhas=[], avisos=[];
  for(const g of grupos.values()){
    const j=g.entries.some(e=>/\.jdl$/i.test(e.path)), ag=g.entries.some(e=>/\.(agt|agf)$/i.test(e.path));
    const mk=(pts,orig)=>{ const P=[];
      for(const q of pts){ const a=q.a||{}, t=_jdT(a.datahora); if(t==null||!isFinite(q.lat)||!isFinite(q.lon)||Math.abs(q.lat)<1e-6) continue;
        P.push({t, dia:Math.floor(t/86400), lat:q.lat, lon:q.lon, w:q.w, larg:+a.largura>0?+a.largura:0, vel:a.veloc!=null&&isFinite(a.veloc)?+a.veloc:null,
          st:null, est:null, sn:a.sinal?String(a.sinal).toUpperCase():'', run:q.run, talhao:a.talhao||'', faz:a.fazenda||'', maq:a.maquina||''}); }
      if(P.length) trilhas.push({frota:g.nome||P[0].maq||'SEM FROTA', chassi:P[0].maq||'', talhao:'', faz:'', tarefa:'', tlg:orig, P, jd:true}); };
    try{
      if(j){ const r=await w.convert(g.entries); mk((r.points||[]).map(q=>({lat:q.lat,lon:q.lon,w:q.active?1:0,a:q.attrs})),'JDL'); }
      if(ag){ const r=await w.convertAgData(g.entries,{seenAreas:new Set(),seenLines:new Set()},false);
        for(const gr of (r.groups||[])){ const P=gr.polys.filter(x=>x.attrs&&x.attrs.lat!=null).slice().sort((a,b)=>(a.runIdx-b.runIdx)||(a.seqInRun-b.seqInRun));
          mk(P.map(x=>({lat:x.attrs.lat,lon:x.attrs.lon,w:1,a:x.attrs,run:x.runIdx})),'AgData'); } }
    }catch(err){ avisos.push((g.nome||'pacote')+': falha no decodificador JD/AgData — '+(err.message||err)); }
  }
  return {trilhas, avisos};
}

/* trilha -> segmentos trabalhando (em coordenadas do desenho) */
function exeSegmentos(tr){
  const {iW,iSec,iL,iSOG,iGBS}=tr.idx; const cur={}; const P=[];
  const temW=iW>=0||iSec>=0;
  for(const r of tr.recs){
    Object.assign(cur,r.v);
    if(r.lat==null||r.lon==null||Math.abs(r.lat)<1e-6||Math.abs(r.lat)>90) continue;
    let w=1;
    if(iW>=0) w=cur[iW]===1?1:0;
    else if(iSec>=0){ const s=cur[iSec]>>>0; w=0; for(let k=0;k<16;k++) if(((s>>>(2*k))&3)===1){ w=1; break; } }
    const larg=iL>=0&&cur[iL]>0?cur[iL]/1000:0;
    let vel=null; if(iSOG>=0&&cur[iSOG]!=null) vel=Math.abs(cur[iSOG])*0.036; else if(iGBS>=0&&cur[iGBS]!=null) vel=cur[iGBS]*0.0036;
    const est = (r.pdop!=null&&r.hdop!=null) ? ((r.pdop<=0.6&&r.hdop<=1.0)?1:0) : null;
    P.push({t:(r.dia||0)*86400+(r.ms||0)/1000, dia:r.dia||0, lat:r.lat, lon:r.lon, w, larg, vel, st:tr.stBin?r.st:null, est});
  }
  // sem velocidade no log (DFFE/radar ausentes): calcula pelas posições (janela de ±2 s)
  for(let k=0;k<P.length;k++){ if(P[k].vel!=null) continue;
    let a=k, b=k; while(a>0&&P[k].t-P[a-1].t<=2.5) a--; while(b<P.length-1&&P[b+1].t-P[k].t<=2.5) b++;
    const dt=P[b].t-P[a].t; if(dt<=0){ P[k].vel=0; continue; }
    let d=0; for(let i=a+1;i<=b;i++) d+=Math.hypot((P[i].lat-P[i-1].lat)*111320,(P[i].lon-P[i-1].lon)*111320*Math.cos(P[i].lat*Math.PI/180));
    P[k].vel=d/dt*3.6; P[k].velGps=1; }
  return {P, temW};
}

/* ------------------------------------------------------------ limpeza
   linhas: [{pts:[[x,y]..], a:{t,v,s,g}, ...}]  — mais longas primeiro; tira de cada
   uma os vértices que ficam a < tol de uma linha já aceita E paralelos (< ang°);
   sobras < minLen saem; trechos curtos atravessados (não paralelos) colados numa
   passada maior também saem. */
function _exeCompr(p){ let s=0; for(let i=1;i<p.length;i++) s+=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]); return s; }
function _exeGrade(cel){
  const g=new Map(), key=(i,j)=>i+','+j;
  return {
    add(a,b,dono){ // rasteriza ao longo do segmento (célula + vizinhas), sem varrer a caixa inteira
      const L=Math.hypot(b[0]-a[0],b[1]-a[1])||1, s={a,b,d:[(b[0]-a[0])/L,(b[1]-a[1])/L],dono};
      const n=Math.max(1,Math.ceil(L/(cel*0.5))), vis=new Set();
      for(let q=0;q<=n;q++){ const x=Math.floor((a[0]+(b[0]-a[0])*q/n)/cel), y=Math.floor((a[1]+(b[1]-a[1])*q/n)/cel);
        for(let i=x-1;i<=x+1;i++) for(let j=y-1;j<=y+1;j++){ const k=key(i,j); if(vis.has(k)) continue; vis.add(k); let c=g.get(k); if(!c) g.set(k,c=[]); c.push(s); } } },
    perto(p,r){ // r <= cel: a célula do ponto já tem tudo que passa a menos de uma célula
      const c=g.get(key(Math.floor(p[0]/cel),Math.floor(p[1]/cel))); return c||[]; }
  };
}
function _exeDistSeg(p,a,b){ const dx=b[0]-a[0], dy=b[1]-a[1], l2=dx*dx+dy*dy; let t=l2?((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l2:0; t=Math.max(0,Math.min(1,t)); const q=[a[0]+t*dx,a[1]+t*dy]; return {d:Math.hypot(p[0]-q[0],p[1]-q[1]),q,t}; }
function _exeDir(p,i){ const a=p[Math.max(0,i-1)], b=p[Math.min(p.length-1,i+1)]; const L=Math.hypot(b[0]-a[0],b[1]-a[1])||1; return [(b[0]-a[0])/L,(b[1]-a[1])/L]; }
function _exeFatia(l,i,j){ const a={}; for(const k in l.a) a[k]=l.a[k].slice(i,j); return Object.assign({},l,{pts:l.pts.slice(i,j),a}); }
function exeLimpar(linhas, tol, minLen, ang){
  const cosA=Math.cos(ang*Math.PI/180), G=_exeGrade(Math.max(2,tol*2)); const kept=[];
  const ord=linhas.map((l,i)=>[i,_exeCompr(l.pts)]).sort((x,y)=>y[1]-x[1]);
  let cortes=0, fora=0;
  for(const [i] of ord){
    const l=linhas[i], p=l.pts, n=p.length; if(n<2) continue;
    const cob=new Uint8Array(n);
    for(let k=0;k<n;k++){ const d=_exeDir(p,k);
      for(const s of G.perto(p[k],tol)){ if(Math.abs(d[0]*s.d[0]+d[1]*s.d[1])<cosA) continue; if(_exeDistSeg(p[k],s.a,s.b).d<tol){ cob[k]=1; break; } } }
    let k=0, partes=0;
    while(k<n){ if(cob[k]){ k++; continue; } let j=k; while(j<n&&!cob[j]) j++;
      const f=_exeFatia(l,k,j); f.L=_exeCompr(f.pts); if(f.pts.length>=2 && f.L>=minLen){ f.id=kept.length; kept.push(f); for(let q=1;q<f.pts.length;q++) G.add(f.pts[q-1],f.pts[q],f.id); partes++; }
      k=j; }
    if(partes!==1 || cob.some(x=>x)) cortes++;
    if(!partes) fora++;
  }
  // trechos curtos atravessados colados numa passada maior
  const cosB=Math.cos(15*Math.PI/180), final=[];
  for(const f of kept){
    const L=f.L; if(L>=30){ final.push(f); continue; }
    let ruins=0;
    f.pts.forEach((q,k)=>{ const d=_exeDir(f.pts,k); for(const s of G.perto(q,tol*1.5)){ if(s.dono===f.id || kept[s.dono].L<=L) continue;
      if(_exeDistSeg(q,s.a,s.b).d<tol*1.5 && Math.abs(d[0]*s.d[0]+d[1]*s.d[1])<cosB){ ruins++; break; } } });
    if(ruins>=f.pts.length/2){ fora++; continue; }
    final.push(f);
  }
  return {linhas:final, cortes, removidas:fora};
}

/* ------------------------------------------------------------ IMPORTAR (EXEC) */
function exeDialogo(){
  const box=document.getElementById('modalbox'); box.style.width='440px';
  const p=EXE.p;
  modalHTML(`
    <h3>Importar EXECUTADO do monitor (log de trabalho)</h3>
    <div style="font-size:11px;color:var(--ink-dim);line-height:1.5"><b>Log de trabalho</b>: TASKDATA (TLG — CNH AFS Pro 1200 / ISOBUS), <b>John Deere JDL</b> (Gen4 / JD-Data) e <b>AgData</b>: linhas por onde o implemento trabalhou, com hora, velocidade e sinal em cada vértice. Recupera TASKDATA corrompido (pendrive).<br>
      <b>Demais formatos do importador</b> — GS3 2630, Gen4, Trimble, TASKDATA/CN1 sem log, SHP, KML/KMZ: as linhas entram como executado; atributos do SHP/KML (data, hora, velocidade, sinal, frota) são aproveitados.</div>
    <label>Frota <small>(vazio = nome da pasta acima do TASKDATA)</small><input type="text" id="ex2_frota" value="${_exeEsc(p.frota)}" placeholder="ex.: 38124"></label>
    <label style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="ex2_limp" style="width:auto" ${p.limpar?'checked':''}> Limpar repasses, fragmentos sobrepostos e trechos atravessados</label>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:6px;margin-top:4px">
      <label style="margin:0">Largura impl. (m)<small> se o arquivo não tiver</small><input type="number" id="ex2_larg" step="0.1" min="0.3" value="${p.largura}"></label>
      <label style="margin:0">Sobreposição<small> (× largura)</small><input type="number" id="ex2_tol" step="0.05" min="0.1" max="0.9" value="${p.tolFrac}"></label>
      <label style="margin:0">Trecho mínimo (m)<input type="number" id="ex2_min" step="1" min="0" value="${p.minLen}"></label>
      <label style="margin:0">Paralelo até (°)<input type="number" id="ex2_ang" step="1" min="5" max="60" value="${p.ang}"></label>
    </div>
    <div class="row"><button class="ok" id="ex2_files">Arquivos / .zip</button><button class="ok" id="ex2_dir">Pasta</button></div>
    <div id="ex2_msg" style="font-size:11px;margin-top:8px;color:var(--ink-dim)"></div>
    <div class="row"><button class="cancel" id="ex2_close">Fechar</button></div>
    <input type="file" id="ex2_if" multiple style="display:none"><input type="file" id="ex2_id" webkitdirectory directory multiple style="display:none">`);
  const $=id=>document.getElementById(id);
  $('ex2_close').onclick=()=>{ box.style.width=''; closeModal(); };
  $('ex2_files').onclick=()=>$('ex2_if').click(); $('ex2_dir').onclick=()=>$('ex2_id').click();
  const go=async files=>{
    const q={frota:$('ex2_frota').value.trim(), limpar:$('ex2_limp').checked, tolFrac:+$('ex2_tol').value||0.4, minLen:+$('ex2_min').value||0, ang:+$('ex2_ang').value||25, largura:+String($('ex2_larg').value).replace(',','.')||2.4};
    EXE.p=q; try{ localStorage.setItem('linhaspro_exec',JSON.stringify(q)); }catch(_){}
    $('ex2_msg').textContent='Lendo...';
    try{
      const items=[];
      for(const f of files){ const b=new Uint8Array(await f.arrayBuffer());
        if(/\.zip$/i.test(f.name)){ (await CONV.readZip(b)).forEach(e=>items.push({caminho:(f.name.replace(/\.zip$/i,'')+'/'+e.path).replace(/\\/g,'/'),bytes:e.bytes})); }
        else items.push({caminho:String(f.webkitRelativePath||f.name).replace(/\\/g,'/'),bytes:b}); }
      const r=await exeImportar(items,q);
      $('ex2_msg').innerHTML=`<span style="color:var(--green)">✔ ${r.n} linha(s) executada(s) — ${r.km.toLocaleString('pt-BR',{maximumFractionDigits:2})} km na camada <b>${_exeEsc(r.camada)}</b> (${_exeEsc(r.origem)})</span>`+
        (r.limpeza?`<br>Limpeza: ${r.limpeza}`:'')+(r.avisos.length?'<br><span style="color:var(--yellow)">'+r.avisos.slice(0,6).map(_exeEsc).join('<br>')+'</span>':'');
    }catch(err){ $('ex2_msg').innerHTML='<span style="color:#f66">Erro: '+_exeEsc(err.message||err)+'</span>'; console.error(err); }
  };
  $('ex2_if').onchange=function(){ if(this.files.length) go([...this.files]); };
  $('ex2_id').onchange=function(){ if(this.files.length) go([...this.files]); };
}

/* atributos de SHP/KML -> campos do executado (nomes usuais, sem diferenciar maiúsc./acentos) */
function _exeMapAttrs(a){
  const K=Object.keys(a||{}), n=k=>String(k).normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase();
  const pega=re=>{ const k=K.find(k=>re.test(n(k))); return k==null?null:a[k]; };
  const o={};
  const fr=pega(/^(FROTA|FLEET|MAQUINA|MACHINE|EQUIP|VEICULO|TRATOR|VEHICLE)/); if(fr!=null&&String(fr).trim()) o.FROTA=String(fr).trim();
  let d=pega(/^(DATA|DATE|DT)(_|$)|^DATA/); if(d!=null){ d=String(d).trim(); let m;
    if((m=d.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/))) d=`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
    else if((m=d.match(/^(\d{4})[\/.-]?(\d{2})[\/.-]?(\d{2})/))) d=`${m[1]}-${m[2]}-${m[3]}`; o.DATA=d; }
  const h=pega(/^(HR_INI|HORA_INI|HORA|HOUR|TIME|HR)(_|$)|^HORA/); if(h!=null){ const m=String(h).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/); if(m) o.HR_INI=`${m[1].padStart(2,'0')}:${m[2]}:${m[3]||'00'}`; }
  const hf=pega(/^(HR_FIM|HORA_FIM|HORAFIM|END_TIME|FIM)/); if(hf!=null){ const m=String(hf).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/); if(m) o.HR_FIM=`${m[1].padStart(2,'0')}:${m[2]}:${m[3]||'00'}`; }
  const v=pega(/^(VEL|SPEED|VELOC)/); if(v!=null&&isFinite(parseFloat(String(v).replace(',','.')))) o.VEL_MED=+parseFloat(String(v).replace(',','.')).toFixed(2);
  const g=pega(/^(SINAL|SIGNAL|GPS|RTK|CORR|FIX|QUALI)/); if(g!=null&&String(g).trim()) o.SINAL=String(g).trim().toUpperCase();
  return o;
}
async function exeImportar(items, opt){
  opt=Object.assign({},EXE.p,opt||{});
  const lido=exeLerTaskdata(items); const avisos=lido.avisos.slice(); let origem='', brutas=[], largs=[];
  const nTlg=lido.trilhas.length;
  const jdr=await jdLer(items); if(jdr){ jdr.trilhas.forEach(t=>lido.trilhas.push(t)); jdr.avisos.forEach(a=>avisos.push(a)); }
  if(lido.trilhas.length){
    origem=[nTlg?'log TLG':'', lido.trilhas.some(t=>t.jd&&t.tlg==='JDL')?'John Deere JDL':'', lido.trilhas.some(t=>t.jd&&t.tlg==='AgData')?'AgData':''].filter(Boolean).join(' + ');
    const segsPorTr=lido.trilhas.map(tr=>tr.P?{P:tr.P,temW:true}:exeSegmentos(tr));
    if(segsPorTr.some((s,k)=>!s.temW&&!lido.trilhas[k].recuperado)) avisos.push('log sem estado de trabalho (008D/00A1): todo o trajeto entrou como executado');
    if(!ents.length){ let sl=0,so=0,c=0; segsPorTr.forEach(s=>s.P.forEach(q=>{ if(q.w){ sl+=q.lat; so+=q.lon; c++; } }));
      if(c){ S.lat0=sl/c; S.lon0=so/c; S.cosLat0=Math.cos(S.lat0*Math.PI/180); } }
    lido.trilhas.forEach((tr,ti)=>{
      const P=segsPorTr[ti].P; const frota=opt.frota||tr.frota||'SEM FROTA';
      let ini=0;
      const dts=[]; for(let k=1;k<Math.min(P.length,400);k++){ const d=P[k].t-P[k-1].t; if(d>0) dts.push(d); } dts.sort((x,y)=>x-y);
      const gap=Math.max(5,3*(dts.length?dts[dts.length>>1]:1)), salto=Math.max(20,gap*4);
      const fecha=(a,b)=>{ if(b-a<2 || !P[a].w) return; const Q=P.slice(a,b);
        const pts=Q.map(q=>fromLatLon(q.lat,q.lon)); if(_exeCompr(pts)<5) return;
        Q.forEach(q=>{ if(q.larg>0) largs.push(q.larg); });
        const av={ t:Q.map(q=>Math.round(q.t)), v:Q.map(q=>q.vel==null?-1:Math.round(q.vel*10)), s:Q.map(q=>q.st==null?-1:q.st), g:Q.map(q=>q.est==null?-1:q.est) };
        if(Q.some(q=>q.sn)) av.n=Q.map(q=>q.sn||'');
        brutas.push({ pts, frota, chassi:tr.chassi, talhao:tr.talhao||(Q[0].talhao||''), faz:tr.faz||(Q[0].faz||''), tarefa:tr.tarefa, tlg:tr.tlg, larg:Q.find(q=>q.larg>0)?.larg||0, a:av }); };
      for(let k=1;k<P.length;k++){
        const a=P[k-1], b=P[k];
        if(a.w!==b.w || a.run!==b.run || b.t-a.t>gap || Math.hypot((b.lat-a.lat)*111320,(b.lon-a.lon)*111320*Math.cos(a.lat*Math.PI/180))>salto){ fecha(ini,k); ini=k; }
      }
      fecha(ini,P.length);
    });
    // talhão pela linha de guiagem mais próxima (log órfão / TASKDATA corrompido)
    const semT=brutas.filter(b=>!b.talhao);
    if(semT.length && lido.guias.length){
      const G=_exeGrade(10);
      lido.guias.forEach(g=>{ const p=g.ll.map(q=>fromLatLon(q[0],q[1])); for(let i=1;i<p.length;i++) G.add(p[i-1],p[i],g); });
      let n=0;
      semT.forEach(b=>{ const cnt=new Map(); const passo=Math.max(1,Math.floor(b.pts.length/12));
        for(let k=0;k<b.pts.length;k+=passo){ let best=null; for(const sg of G.perto(b.pts[k],5)){ const d=_exeDistSeg(b.pts[k],sg.a,sg.b).d; if(d<5&&(!best||d<best.d)) best={d,g:sg.dono}; }
          if(best){ const key=best.g.faz+'\u0001'+best.g.talhao; cnt.set(key,(cnt.get(key)||0)+1); } }
        let bk=null,bn=0; cnt.forEach((v,k)=>{ if(v>bn){ bn=v; bk=k; } });
        if(bk){ const [f,t]=bk.split('\u0001'); b.faz=f; b.talhao=t; n++; } });
      if(n<semT.length) avisos.push(`${semT.length-n} trecho(s) fora das linhas de guiagem que sobraram no TASKDATA: talhão = nome do log`);
    }
    brutas.forEach(b=>{ if(!b.talhao) b.talhao=b.tlg||''; });
  } else {
    // ----- demais formatos do importador (linhas) -----
    const its=items.map(i=>({path:i.caminho,bytes:i.bytes}));
    const fmt=CONV.detectFormat(its);
    if(!fmt) throw new Error('formato não reconhecido (TASKDATA, GS3, Gen4, Trimble, CN1, SHP, KML/KMZ)');
    origem=CONV.FORMATS[fmt].label;
    const feats=[];
    if(CONV.FORMATS[fmt].attr){
      const L=await CONV.readLayers(fmt,its); const m=CONV.guessMapping(L);
      for(const l of L) for(const f of (l.feats||[])){ const r=CONV.applyMapping([Object.assign({},l,{feats:[f]})],m,null,fmt)[0]; if(r) feats.push(Object.assign(r,{attrs:f.attrs||{}})); }
      if(L.some(l=>l.crsFrom==='guess')) avisos.push('sem .prj: assumido '+L.find(l=>l.crsFrom==='guess').crs.label);
    } else {
      const r=await CONV.readMonitor(fmt,its); (r.lines||[]).filter(l=>!l._perim).forEach(l=>feats.push(Object.assign({},l,{attrs:{}}))); (r.warn||[]).forEach(w=>avisos.push(w));
      avisos.push('arquivo sem log de trabalho: sem hora/velocidade/sinal por ponto');
    }
    if(!feats.length) throw new Error('nenhuma linha encontrada em '+origem);
    if(!ents.length){ let sl=0,so=0,c=0; feats.forEach(f=>f.parts.forEach(p=>p.forEach(q=>{ so+=q[0]; sl+=q[1]; c++; })));
      if(c){ S.lat0=sl/c; S.lon0=so/c; S.cosLat0=Math.cos(S.lat0*Math.PI/180); } }
    const ok=v=>v&&!/^SEM (CLIENTE|FAZENDA|TALHAO)$/.test(v);
    feats.forEach(f=>{ const at=_exeMapAttrs(f.attrs);
      f.parts.forEach(p=>{ const pts=p.map(q=>fromLatLon(q[1],q[0])); if(pts.length<2||_exeCompr(pts)<1) return;
        brutas.push({ pts, frota:opt.frota||at.FROTA||'SEM FROTA', chassi:'', talhao:ok(f.field)?f.field:'', faz:ok(f.farm)?f.farm:'', tarefa:f.name||'', larg:0, a:{}, at }); }); });
  }
  if(!brutas.length) throw new Error('o arquivo não tem trechos com o implemento trabalhando');
  largs.sort((x,y)=>x-y); const largMed=largs.length?largs[largs.length>>1]:(opt.largura||2.4);
  let linhas=brutas, limpeza='';
  if(opt.limpar){
    const tol=Math.max(0.3,opt.tolFrac*largMed);
    const r=exeLimpar(brutas,tol,opt.minLen,opt.ang); linhas=r.linhas;
    limpeza=`${brutas.length} → ${linhas.length} linhas (tolerância ${tol.toFixed(2)} m = ${opt.tolFrac}× largura ${largMed.toFixed(2)} m${largs.length?'':' informada'}; ${r.removidas} trecho(s) removido(s))`;
  }
  pushState();
  const frotas=[...new Set(linhas.map(l=>l.frota))];
  const camada=frotas.length===1?'EXECUTADO_'+String(frotas[0]).toUpperCase().replace(/[^A-Z0-9_-]/g,'_'):'EXECUTADO';
  const lay=getOrCreateLayer(camada,'#ff4dd2');
  let km=0, n=0;
  linhas.sort((x,y)=>((x.a.t&&x.a.t[0])||0)-((y.a.t&&y.a.t[0])||0));
  for(const l of linhas){
    const c=_exeCompr(l.pts); km+=c/1000; n++;
    const base={ FROTA:String(l.frota), CHASSI:l.chassi||'', FAZENDA:l.faz||'', TALHAO:l.talhao||'' };
    let meta, e;
    if(l.a&&l.a.t&&l.a.t.length===l.pts.length){
      const vs=l.a.v.filter(v=>v>=0), gs=l.a.g.filter(g=>g>=0), ss=l.a.s.filter(s=>s>=0), ns=(l.a.n||[]).filter(Boolean);
      const sinal=ns.length?_exeModa(ns):ss.length?_exeModa(ss.map(s=>EXE_STATUS[s]||String(s))):'N/A';
      const t0=l.a.t[0], t1=l.a.t[l.a.t.length-1];
      meta=Object.assign(base,{ DATA:_exeData(Math.floor(t0/86400)), HR_INI:_exeHora(t0%86400), HR_FIM:_exeHora(t1%86400),
        COMP_M:+c.toFixed(1), VEL_MED:vs.length?+(vs.reduce((s,v)=>s+v,0)/vs.length/10).toFixed(2):null, LARG_M:+(l.larg||largMed).toFixed(2),
        SINAL:sinal, GPS_ALTA:gs.length?+(100*gs.filter(g=>g===1).length/gs.length).toFixed(1):null });
      e={ id:newId(), type:'pline', pts:l.pts, layer:lay, meta, exe:l.a, exec:1 };
    } else {
      const at=l.at||{};
      meta=Object.assign(base,{ DATA:at.DATA||'', HR_INI:at.HR_INI||'', HR_FIM:at.HR_FIM||'', COMP_M:+c.toFixed(1), VEL_MED:at.VEL_MED!=null?at.VEL_MED:null,
        LARG_M:+largMed.toFixed(2), SINAL:at.SINAL||'N/A', GPS_ALTA:null });
      e={ id:newId(), type:'pline', pts:l.pts, layer:lay, meta, exec:1 };
    }
    ents.push(e);
  }
  renderLayers(); zoomExtents(); S.dirty=true;
  log(`EXEC (${origem}): ${n} linha(s) executada(s), ${km.toFixed(2)} km → camada ${camada}.`+(limpeza?' Limpeza: '+limpeza:''),'g');
  if(avisos.length) log('EXEC: '+avisos.slice(0,4).join(' · '),'e');
  return {n,km,camada,limpeza,avisos,origem};
}
function _exeModa(arr){ const m=new Map(); arr.forEach(x=>m.set(x,(m.get(x)||0)+1)); let b=null,bn=-1; m.forEach((v,k)=>{ if(v>bn){ bn=v; b=k; } }); return b; }

/* ------------------------------------------------------------ ANÁLISE (PXE) */
const PXE_CLS = [ ['BOM','#00ff00'], ['TOLERAVEL','#ffff00'], ['FORA','#ff0000'] ];
const PXE_VEL = [ ['VEL_ATE_3',  '#ffff80', v=>v<=3,       '≤ 3 km/h'],
                  ['VEL_3_4',    '#7fd3ff', v=>v>3&&v<=4,   '3 - 4 km/h'],
                  ['VEL_4_7',    '#37d67a', v=>v>4&&v<=7,   '4 - 7 km/h'],
                  ['VEL_7_8',    '#ff8c42', v=>v>7&&v<8,    '7 - 8 km/h'],
                  ['VEL_ACIMA_8','#a0281e', v=>v>=8,        '≥ 8 km/h'] ];
const PXE_SIN_COR = {'RTK-X':'#7fb2ff','SF1':'#ffd23f','SF2':'#ff8c42','SF3':'#ffb347','SF-RTK':'#7cfc00','RTK FIXO':'#3a3aff','RTK FLUTUANTE':'#7fb2ff','SEM CORREÇÃO':'#ff0000','GPS AUTÔNOMO':'#ff4040','SBAS':'#ffd23f','WAAS/EGNOS':'#ffd23f','RTK':'#3a3aff','RTK FLOAT':'#7fb2ff','RTKX':'#7fb2ff','SFRTK':'#7cfc00','DGNSS':'#37d67a','GNSS PRECISO':'#37d67a','GNSS':'#ffd23f',
                     'PREC. ALTA (EST.)':'#3a3aff','PREC. BAIXA (EST.)':'#ff8c42','N/A':'#ff0000'};
const _pxeFmt=(v,d=2)=>Number(v).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
function _pxeCamadasLinhas(){
  return layers.map(L=>({L,n:ents.filter(e=>e.layer===L.id&&e.pts&&e.pts.length>=2&&(e.type==='pline'||e.type==='line'||e.type==='spline')).length,
    exe:ents.some(e=>e.layer===L.id&&(e.exe||e.exec))})).filter(x=>x.n&&!/^PXE_/.test(x.L.name));
}
function pxeDialogo(){
  const cams=_pxeCamadasLinhas();
  if(!cams.length){ log('PXE: nenhuma camada com linhas no desenho.','e'); return; }
  const p=PXE.p;
  const exeDef=(cams.find(c=>c.L.name===p.exe)||cams.find(c=>c.exe)||cams[0]).L.name;
  const projDef=(cams.find(c=>c.L.name===p.proj&&c.L.name!==exeDef)||cams.find(c=>!c.exe&&c.L.name!==exeDef)||cams[0]).L.name;
  const opt=sel=>cams.map(c=>`<option value="${_exeEsc(c.L.name)}" ${c.L.name===sel?'selected':''}>${_exeEsc(c.L.name)} (${c.n}${c.exe?' · executado':''})</option>`).join('');
  const box=document.getElementById('modalbox'); box.style.width='470px';
  modalHTML(`
    <style>.pxe-g{display:grid;gap:6px;margin-top:6px}.pxe-g label{margin:0;font-size:10.5px}.pxe-f{border:1px solid var(--line);border-radius:4px;padding:6px 7px;margin-top:8px}
      .pxe-f>div:first-child{font-size:10px;color:var(--ink-dim);margin-bottom:2px}</style>
    <h3>Projetado x Executado — análise de paralelismo (PXE)</h3>
    <div class="pxe-g" style="grid-template-columns:1fr 1fr">
      <label>Linhas PROJETADAS<select id="pxe_proj">${opt(projDef)}</select></label>
      <label>Linhas EXECUTADAS<select id="pxe_exe">${opt(exeDef)}</select></label>
    </div>
    <div class="pxe-f"><div>Classes (desvio entre executado e projetado, em metros)</div>
      <div class="pxe-g" style="grid-template-columns:1fr 1fr">
        <label><b style="color:#00ff00">BOM</b> até<input type="number" id="pxe_bom" step="0.01" min="0" value="${p.bom}"></label>
        <label><b style="color:#ffff00">TOLERÁVEL</b> até<input type="number" id="pxe_tol" step="0.01" min="0" value="${p.tol}"></label>
      </div><div style="font-size:9.5px;color:var(--ink-dim);margin-top:3px">Acima de TOLERÁVEL = <b style="color:#ff4040">FORA</b>.</div></div>
    <div class="pxe-f"><div>Ignorar / amostras</div>
      <div class="pxe-g" style="grid-template-columns:1fr 1fr 1fr">
        <label>Ignorar maior que<input type="number" id="pxe_imax" step="0.05" min="0" value="${p.ignMax}"></label>
        <label>Ignorar menor que<input type="number" id="pxe_imin" step="0.01" min="0" value="${p.ignMin}"></label>
        <label>Amostras a cada (m)<input type="number" id="pxe_passo" step="0.5" min="0.5" value="${p.passo}"></label>
      </div></div>
    <div class="pxe-f"><div>Desenho da amostra</div>
      <div class="pxe-g" style="grid-template-columns:1.6fr 1fr">
        <label>Geometria<select id="pxe_des"><option value="real" ${p.desenho!=='fixo'?'selected':''}>Real — do executado até o projetado (extensão = desvio)</option><option value="fixo" ${p.desenho==='fixo'?'selected':''}>Perpendicular de comprimento fixo (só para impressão)</option></select></label>
        <label>Compr. fixo (m)<input type="number" id="pxe_comp" step="0.1" min="0.1" value="${p.compVis}"></label>
      </div>
      <div class="pxe-g" style="grid-template-columns:1fr 1fr">
        <label>Colorir por<select id="pxe_cor"><option value="analise" ${p.cor==='analise'?'selected':''}>Análise (BOM/TOL./FORA)</option><option value="vel" ${p.cor==='vel'?'selected':''}>Velocidade</option><option value="sinal" ${p.cor==='sinal'?'selected':''}>Sinal GPS</option></select></label>
        <label style="display:flex;gap:6px;align-items:end"><input type="checkbox" id="pxe_subst" style="width:auto" ${p.substituir?'checked':''}> Substituir análise anterior</label>
      </div></div>
    <div style="font-size:9.5px;color:var(--ink-dim);margin-top:6px;line-height:1.4">Amostras ao longo do EXECUTADO: cada amostra é o segmento perpendicular do executado até a linha projetada mais próxima e paralela (até ${p.angMax}°). Pontos fora do fim da linha projetada são ignorados. Frota, data, hora, velocidade e sinal vêm do log (EXEC).</div>
    <div id="pxe_msg" style="font-size:11px;margin-top:6px"></div>
    <div class="row"><button class="cancel" id="pxe_cancel">Cancelar</button><button class="ok" id="pxe_ok">Gerar amostras</button></div>`);
  const $=id=>document.getElementById(id);
  $('pxe_cancel').onclick=()=>{ box.style.width=''; closeModal(); };
  $('pxe_ok').onclick=()=>{
    const num=id=>parseFloat(String($(id).value).replace(',','.'));
    const q=Object.assign({},PXE.p,{ proj:$('pxe_proj').value, exe:$('pxe_exe').value, bom:num('pxe_bom'), tol:num('pxe_tol'), ignMax:num('pxe_imax'), ignMin:num('pxe_imin')||0,
      passo:num('pxe_passo'), desenho:$('pxe_des').value, compVis:num('pxe_comp')||1, cor:$('pxe_cor').value, substituir:$('pxe_subst').checked });
    if(q.proj===q.exe){ $('pxe_msg').innerHTML='<span style="color:#f66">Escolha camadas diferentes para projetado e executado.</span>'; return; }
    if(!(q.bom>=0&&q.tol>=q.bom&&q.ignMax>q.ignMin&&q.passo>0)){ $('pxe_msg').innerHTML='<span style="color:#f66">Confira os valores (BOM ≤ TOLERÁVEL, ignorar maior que &gt; menor que, amostra &gt; 0).</span>'; return; }
    PXE.p=q; try{ localStorage.setItem('linhaspro_pxe',JSON.stringify(q)); }catch(_){}
    $('pxe_msg').textContent='Calculando...';
    setTimeout(()=>{ try{ const r=pxeGerar(q); box.style.width=''; pxeResumo(r); }catch(err){ $('pxe_msg').innerHTML='<span style="color:#f66">Erro: '+_exeEsc(err.message||err)+'</span>'; console.error(err); } },20);
  };
}

/* atributos do log no ponto (segmento k, fração f) */
function _pxeAttr(e,k,f){
  const m=e.meta||{}, a=e.exe, n=e.pts.length;
  const o={FROTA:m.FROTA||'', FAZENDA:m.FAZENDA||'', TALHAO:m.TALHAO||'', DATA:m.DATA||'', HORA:m.HR_INI||'', VEL_KMH:m.VEL_MED!=null?m.VEL_MED:null, SINAL:m.SINAL||'N/A', GPS_EST:''};
  if(a && a.t && a.t.length===n){
    const k1=Math.min(n-1,k+1), t=a.t[k]+(a.t[k1]-a.t[k])*f, kk=f<0.5?k:k1;
    o.DATA=_exeData(Math.floor(t/86400)); o.HORA=_exeHora(t%86400);
    const v0=a.v[k], v1=a.v[k1]; if(v0>=0&&v1>=0) o.VEL_KMH=+((v0+(v1-v0)*f)/10).toFixed(2); else if(a.v[kk]>=0) o.VEL_KMH=a.v[kk]/10;
    if(a.n && a.n[kk]) o.SINAL=a.n[kk]; else if(a.s[kk]>=0) o.SINAL=EXE_STATUS[a.s[kk]]||String(a.s[kk]);
    if(a.g && a.g[kk]>=0) o.GPS_EST=a.g[kk]===1?'ALTA':'BAIXA';
  }
  return o;
}
function pxeGerar(q){
  const Lp=layers.find(l=>l.name===q.proj), Le=layers.find(l=>l.name===q.exe);
  if(!Lp||!Le) throw new Error('camada não encontrada');
  const lin=e=>e.pts&&e.pts.length>=2&&(e.type==='pline'||e.type==='line'||e.type==='spline');
  const proj=ents.filter(e=>e.layer===Lp.id&&lin(e)), exe=ents.filter(e=>e.layer===Le.id&&lin(e));
  if(!proj.length) throw new Error('nenhuma linha projetada em '+q.proj);
  if(!exe.length) throw new Error('nenhuma linha executada em '+q.exe);
  const G=_exeGrade(Math.max(2,q.ignMax*4));
  proj.forEach((e,pi)=>{ const p=e.type==='spline'&&typeof smoothCatmull==='function'?smoothCatmull(e.pts):e.pts; e._pxeP=p;
    for(let i=1;i<p.length;i++) G.add(p[i-1],p[i],{pi,i:i-1,last:p.length-2}); });
  const cosA=Math.cos(q.angMax*Math.PI/180);
  pushState();
  if(q.substituir){ const ids=new Set(layers.filter(l=>/^PXE_/.test(l.name)).map(l=>l.id)); ents=ents.filter(e=>!ids.has(e.layer)); }
  const am=[]; let ign={longe:0,ponta:0,cruz:0}, nEst=0;
  for(const e of exe){
    const p=e.type==='spline'&&typeof smoothCatmull==='function'?smoothCatmull(e.pts):e.pts;
    const segL=[]; let tot=0; for(let i=1;i<p.length;i++){ const l=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]); segL.push(l); tot+=l; }
    let k=0, acc=0;
    for(let s=q.passo/2; s<tot; s+=q.passo){
      while(k<segL.length-1 && acc+segL[k]<s){ acc+=segL[k]; k++; }
      const f=segL[k]?(s-acc)/segL[k]:0, a=p[k], b=p[k+1];
      const P=[a[0]+(b[0]-a[0])*f, a[1]+(b[1]-a[1])*f], L=segL[k]||1, d=[(b[0]-a[0])/L,(b[1]-a[1])/L];
      nEst++;
      let best=null;
      for(const sg of G.perto(P,q.ignMax)){
        const r=_exeDistSeg(P,sg.a,sg.b); if(r.d>q.ignMax) continue;
        const par=Math.abs(d[0]*sg.d[0]+d[1]*sg.d[1]);
        if(par<cosA){ if(!best) best={cruz:true,d:Infinity}; continue; }
        if(!best||r.d<best.d) best={d:r.d,q:r.q,t:r.t,sg};
      }
      if(!best||best.d===Infinity){ if(best&&best.cruz) ign.cruz++; else ign.longe++; continue; }
      const sg=best.sg.dono;
      if((sg.i===0&&best.t<=1e-9)||(sg.i===sg.last&&best.t>=1-1e-9)){ ign.ponta++; continue; }
      if(best.d<q.ignMin){ ign.longe++; continue; }
      const cls=best.d<=q.bom+1e-9?'BOM':(best.d<=q.tol+1e-9?'TOLERAVEL':'FORA');
      const lado=(d[0]*(P[1]-best.q[1])-d[1]*(P[0]-best.q[0]))>0?'ESQ':'DIR';
      const at=_pxeAttr(e,k,f);
      let geo;
      if(q.desenho!=='fixo') geo=[P,best.q];          // começa no executado e termina no pé da perpendicular no projetado
      else { const sd=best.sg.d, nx=-sd[1]*q.compVis/2, ny=sd[0]*q.compVis/2; geo=[[best.q[0]-nx,best.q[1]-ny],[best.q[0]+nx,best.q[1]+ny]]; }
      am.push({geo, P:[P[0],P[1]], d:[d[0],d[1]], li:e.id, meta:{ ID:am.length+1, CLASSE:cls, DESV_CM:+(best.d*100).toFixed(1), DESV_SIN:+((lado==='ESQ'?1:-1)*best.d*100).toFixed(1), LADO:lado,
        FROTA:at.FROTA, FAZENDA:at.FAZENDA, TALHAO:at.TALHAO, DATA:at.DATA, HORA:at.HORA, VEL_KMH:at.VEL_KMH, VEL_CLS:_pxeVelCls(at.VEL_KMH), SINAL:at.SINAL, GPS_EST:at.GPS_EST } });
    }
  }
  proj.forEach(e=>{ delete e._pxeP; });
  am.forEach(a=>ents.push({id:newId(),type:'line',pts:a.geo,layer:0,lw:2,meta:a.meta,pxe:{p:a.P,d:a.d,li:a.li}}));
  const r={q, total:am.length, nEst, ign, ids:new Set()};
  ents.forEach(e=>{ if(e.layer===0&&e.meta&&e.meta.CLASSE) r.ids.add(e.id); });
  PXE.ult=r;
  pxeColorir(q.cor);
  S.dirty=true;
  log(`PXE: ${am.length} amostra(s) a cada ${q.passo} m (${nEst} estações; ignoradas: ${ign.longe} sem projetado a ≤ ${q.ignMax} m, ${ign.ponta} na ponta, ${ign.cruz} cruzando).`,'g');
  return r;
}
function _pxeVelCls(v){ if(v==null) return ''; const c=PXE_VEL.find(x=>x[2](v)); return c?c[3]:''; }
function _pxeAmostras(){ return ents.filter(e=>e.meta&&e.meta.CLASSE&&(e.layer===0||/^PXE_/.test(LB(e.layer).name))); }
function _pxeStats(A){
  const n=A.length||1, cont=(f)=>{ const m=new Map(); A.forEach(e=>{ const k=f(e.meta); m.set(k,(m.get(k)||0)+1); }); return m; };
  return { n:A.length, cls:cont(m=>m.CLASSE), vel:cont(m=>m.VEL_CLS||'s/ vel.'), sin:cont(m=>_pxeSinalCat(m)), frota:cont(m=>m.FROTA||'—'), pct:k=>100*k/n };
}
function _pxeSinalCat(m){ if(m.SINAL&&m.SINAL!=='N/A'&&m.SINAL!=='GNSS') return m.SINAL; if(m.GPS_EST) return m.GPS_EST==='ALTA'?'PREC. ALTA (EST.)':'PREC. BAIXA (EST.)'; return m.SINAL||'N/A'; }
/* move as amostras para as camadas do modo escolhido e põe a % na legenda de impressão */
function pxeColorir(modo){
  const A=_pxeAmostras(); if(!A.length) return;
  const st=_pxeStats(A), q=PXE.p, cm=v=>Math.round(v*100);
  const usadas=new Set();
  const leg=(lid,nome)=>{ try{ if(typeof PLT!=='undefined'&&PLT.c){ PLT.c.leg=PLT.c.leg||{}; PLT.c.leg['L'+lid]=Object.assign({},PLT.c.leg['L'+lid],{nome}); if(typeof _pltSalva==='function') _pltSalva(); } }catch(_){} };
  if(modo==='vel'){
    PXE_VEL.forEach(([nm,cor,,rot])=>{ const id=getOrCreateLayer('PXE_'+nm,cor); usadas.add(id); leg(id,`${rot} - ${_pxeFmt(st.pct(st.vel.get(rot)||0))}%`); });
    A.forEach(e=>{ const c=PXE_VEL.find(x=>x[3]===e.meta.VEL_CLS); if(c){ e.layer=layers.find(l=>l.name==='PXE_'+c[0]).id; return; }
      const sv=getOrCreateLayer('PXE_VEL_SEM','#808080'); usadas.add(sv); e.layer=sv; });
  } else if(modo==='sinal'){
    const cats=[...st.sin.keys()];
    cats.forEach(c=>{ const id=getOrCreateLayer('PXE_SINAL_'+c.replace(/[^A-Z0-9]+/gi,'_').replace(/_+$/,''),PXE_SIN_COR[c]||PXE_SIN_COR[String(c).toUpperCase()]||'#c0c0c0'); usadas.add(id); leg(id,`${c} - ${_pxeFmt(st.pct(st.sin.get(c)))}%`); });
    A.forEach(e=>{ const c=_pxeSinalCat(e.meta); e.layer=layers.find(l=>l.name===('PXE_SINAL_'+c.replace(/[^A-Z0-9]+/gi,'_').replace(/_+$/,'')).toUpperCase()).id; });
  } else {
    const rot={BOM:`BOM ≤${cm(q.bom)}cm`, TOLERAVEL:`TOLERÁVEL ${cm(q.bom)}-${cm(q.tol)}cm`, FORA:`FORA >${cm(q.tol)}cm`};
    PXE_CLS.forEach(([c,cor])=>{ const id=getOrCreateLayer('PXE_'+c,cor); usadas.add(id); leg(id,`${rot[c]} - ${_pxeFmt(st.pct(st.cls.get(c)||0))}%`); });
    A.forEach(e=>{ e.layer=layers.find(l=>l.name==='PXE_'+e.meta.CLASSE).id; });
  }
  // liga só as camadas do modo atual
  layers.forEach(l=>{ if(/^PXE_/.test(l.name)){ l.on=usadas.has(l.id); } });
  PXE.p.cor=modo; try{ localStorage.setItem('linhaspro_pxe',JSON.stringify(PXE.p)); }catch(_){}
  renderLayers(); S.dirty=true;
}
function pxeResumo(){
  const A=_pxeAmostras(); if(!A.length){ log('PXE: nenhuma amostra no desenho — rode o PXE.','e'); return; }
  const st=_pxeStats(A), q=PXE.p, cm=v=>Math.round(v*100);
  const barra=(nome,cor,k)=>`<div style="display:flex;align-items:center;gap:6px;margin:2px 0"><i style="width:14px;height:4px;background:${cor||'#c0c0c0'};display:inline-block"></i><span style="flex:1">${_exeEsc(nome)}</span><b style="font-family:var(--mono)">${_pxeFmt(st.pct(k))}%</b><small style="width:52px;text-align:right;color:var(--ink-dim)">${k}</small></div>`;
  const cls=PXE_CLS.map(([c,cor])=>barra({BOM:`BOM ≤ ${cm(q.bom)} cm`,TOLERAVEL:`TOLERÁVEL ${cm(q.bom)}–${cm(q.tol)} cm`,FORA:`FORA > ${cm(q.tol)} cm`}[c],cor,st.cls.get(c)||0)).join('');
  const vel=PXE_VEL.map(v=>barra(v[3],v[1],st.vel.get(v[3])||0)).join('')+(st.vel.get('s/ vel.')?barra('sem velocidade','#808080',st.vel.get('s/ vel.')):'');
  const sin=[...st.sin.entries()].sort((a,b)=>b[1]-a[1]).map(([k,v])=>barra(k,PXE_SIN_COR[k]||PXE_SIN_COR[String(k).toUpperCase()]||'#c0c0c0',v)).join('');
  // por frota x classe
  const fr=[...st.frota.keys()].sort();
  const tab=`<table style="width:100%;font-size:10.5px;border-collapse:collapse;margin-top:4px"><tr style="color:var(--ink-dim)"><td>Frota</td><td style="text-align:right">amostras</td><td style="text-align:right">BOM</td><td style="text-align:right">TOL.</td><td style="text-align:right">FORA</td><td style="text-align:right">desvio méd.</td></tr>`+
    fr.map(f=>{ const B=A.filter(e=>(e.meta.FROTA||'—')===f), n=B.length||1, c=k=>_pxeFmt(100*B.filter(e=>e.meta.CLASSE===k).length/n,1)+'%';
      const dm=B.reduce((s,e)=>s+e.meta.DESV_CM,0)/n;
      return `<tr><td>${_exeEsc(f)}</td><td style="text-align:right">${B.length}</td><td style="text-align:right">${c('BOM')}</td><td style="text-align:right">${c('TOLERAVEL')}</td><td style="text-align:right">${c('FORA')}</td><td style="text-align:right">${_pxeFmt(dm,1)} cm</td></tr>`; }).join('')+'</table>';
  const r=PXE.ult, ig=r&&r.ign?`<div style="font-size:9.5px;color:var(--ink-dim);margin-top:4px">${r.nEst} estações a cada ${q.passo} m · ignoradas: ${r.ign.longe} sem projetado a ≤ ${q.ignMax} m, ${r.ign.ponta} na ponta do projetado, ${r.ign.cruz} cruzando.</div>`:'';
  const box=document.getElementById('modalbox'); box.style.width='470px';
  modalHTML(`
    <h3>PXE — ${A.length.toLocaleString('pt-BR')} amostras</h3>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:11px">
      <div><div style="color:var(--ink-dim);font-size:10px">ANÁLISE</div>${cls}<div style="color:var(--ink-dim);font-size:10px;margin-top:8px">SINAL</div>${sin}</div>
      <div><div style="color:var(--ink-dim);font-size:10px">VELOCIDADE</div>${vel}</div>
    </div>
    ${tab}${ig}
    <label style="margin-top:8px">Colorir as amostras por
      <select id="pxr_cor"><option value="analise">Análise (BOM / TOLERÁVEL / FORA)</option><option value="vel">Velocidade</option><option value="sinal">Sinal GPS</option></select></label>
    <div style="font-size:9.5px;color:var(--ink-dim);margin-top:3px">As % já vão para a legenda do compositor de impressão (PLOT). Sinal "EST." = estimado pela precisão do receptor quando o monitor não grava o tipo de correção.</div>
    <div class="row"><button class="cancel" id="pxr_x">Fechar</button><button class="ok" id="pxr_csv">CSV</button><button class="ok" id="pxr_shp">Exportar SHP</button></div>`);
  const $=id=>document.getElementById(id);
  $('pxr_cor').value=q.cor||'analise';
  $('pxr_cor').onchange=()=>{ pushState(); pxeColorir($('pxr_cor').value); };
  $('pxr_x').onclick=()=>{ box.style.width=''; closeModal(); };
  $('pxr_shp').onclick=()=>{ box.style.width=''; pxeExportarSHP(); };
  $('pxr_csv').onclick=()=>{
    const K=['ID','CLASSE','DESV_CM','DESV_SIN','LADO','FROTA','FAZENDA','TALHAO','DATA','HORA','VEL_KMH','VEL_CLS','SINAL','GPS_EST','ASSOC_M'];
    const t=[K.join(';')].concat(A.map(e=>K.map(k=>{ const v=e.meta[k]; return typeof v==='number'?String(v).replace('.',','):String(v==null?'':v); }).join(';'))).join('\r\n');
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['﻿'+t],{type:'text/csv'})); a.download='PXE_amostras.csv'; document.body.appendChild(a); a.click(); a.remove();
  };
}
/* SHP: amostras + linhas executadas (com atributos) */
const PXE_CAMPOS=[['ID','N',8,0],['CLASSE','C',10,0],['DESV_CM','N',8,1],['DESV_SIN','N',8,1],['LADO','C',3,0],['FROTA','C',20,0],['FAZENDA','C',20,0],['TALHAO','C',30,0],
                  ['DATA','C',10,0],['HORA','C',8,0],['VEL_KMH','N',7,2],['VEL_CLS','C',12,0],['SINAL','C',18,0],['GPS_EST','C',5,0],['ASSOC_M','N',7,2]];
const EXE_CAMPOS=[['FROTA','C',20,0],['CHASSI','C',20,0],['FAZENDA','C',20,0],['TALHAO','C',30,0],['DATA','C',10,0],['HR_INI','C',8,0],['HR_FIM','C',8,0],['COMP_M','N',10,1],
                  ['VEL_MED','N',7,2],['LARG_M','N',6,2],['SINAL','C',18,0],['GPS_ALTA','N',6,1]];
function pxeExportarSHP(){
  const A=_pxeAmostras(); const E=ents.filter(e=>(e.exe||e.exec)&&e.pts&&e.pts.length>=2);
  if(!A.length&&!E.length){ log('PXE: nada para exportar.','e'); return; }
  askExportCRS('PXE — exportar amostras e executado (SHP)', crs=>{
    const zip=new JSZip();
    let prj='GEOGCS["GCS_SIRGAS_2000",DATUM["D_SIRGAS_2000",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';
    if(crs.mode==='utm') prj=`PROJCS["SIRGAS_2000_UTM_Zone_${crs.zone}${crs.south?'S':'N'}",GEOGCS["GCS_SIRGAS_2000",DATUM["D_SIRGAS_2000",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",${crs.south?10000000.0:0.0}],PARAMETER["Central_Meridian",${crs.zone*6-183}.0],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]`;
    if(typeof dtmPrj==='function') prj=dtmPrj(crs,prj);
    const put=(nm,regs,campos)=>{ const sh=linhasParaShp(regs,campos); zip.file(nm+'.shp',sh.shp); zip.file(nm+'.shx',sh.shx); zip.file(nm+'.dbf',sh.dbf); zip.file(nm+'.cpg','ISO-8859-1'); if(crs.mode!=='local') zip.file(nm+'.prj',prj); };
    if(A.length) put('PXE_AMOSTRAS',A.map(e=>({pts:e.pts.map(p=>transformPtForExport(p,crs)),attrs:PXE_CAMPOS.map(c=>e.meta[c[0]])})),PXE_CAMPOS);
    if(E.length) put('EXECUTADO_LINHAS',E.map(e=>({pts:e.pts.map(p=>transformPtForExport(p,crs)),attrs:EXE_CAMPOS.map(c=>e.meta?e.meta[c[0]]:null)})),EXE_CAMPOS);
    zip.generateAsync({type:'blob'}).then(b=>{ const a=document.createElement('a'); a.href=URL.createObjectURL(b); a.download='PXE_'+new Date().toISOString().slice(0,10)+'.zip'; document.body.appendChild(a); a.click(); a.remove();
      log(`PXE: SHP exportado (${A.length} amostras, ${E.length} linhas executadas).`,'g'); });
  });
}

/* exportação SHP genérica: polylines com atributos (meta) saem com os campos */
{ const _bsb=buildShapefileBuffers;
  buildShapefileBuffers=function(layerEnts,crs){
    const L=layerEnts.filter(e=>e.pts&&e.pts.length>=2);
    if(typeof linhasParaShp==='function' && L.length && !L.some(e=>e.closed) && L.every(e=>e.meta&&Object.keys(e.meta).length)){
      const keys=[]; L.forEach(e=>Object.keys(e.meta).forEach(k=>{ if(!/^_/.test(k)&&!keys.includes(k)) keys.push(k); }));
      const campos=keys.slice(0,40).map(k=>{ const vals=L.map(e=>e.meta[k]).filter(v=>v!=null&&v!=='');
        const num=vals.length&&vals.every(v=>typeof v==='number'); const dec=num?Math.min(6,Math.max(0,...vals.map(v=>{ const t=String(v).split('.')[1]; return t?t.length:0; }))):0;
        const nm=String(k).normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^A-Za-z0-9_]/g,'_').slice(0,10).toUpperCase()||'CAMPO';
        return num?[nm,'N',Math.min(19,12+dec),dec,k]:[nm,'C',Math.min(254,Math.max(10,...vals.map(v=>String(v).length))),0,k]; });
      const sh=linhasParaShp(L.map(e=>({pts:e.pts.map(p=>transformPtForExport(p,crs)),attrs:campos.map(c=>e.meta[c[4]])})),campos.map(c=>c.slice(0,4)));
      return { shpBuffer:sh.shp, shxBuffer:sh.shx, dbfBuffer:sh.dbf };
    }
    return _bsb(layerEnts,crs);
  };
}

/* ------------------------------------------------------------ comandos + ribbon */
['EXEC','EXECUTADO','IMPEXEC','LOGMON','IMPEXE'].forEach(a=>ALIASES[a]='EXEC');
['PXE','PARALELISMO','PARAL','PROJXEXEC','ANPAR'].forEach(a=>ALIASES[a]='PXE');
['PXERES','PXETAB','PXERESUMO'].forEach(a=>ALIASES[a]='PXERES');
if(typeof CMD_DESC!=='undefined'){ CMD_DESC.EXEC='Importar executado do monitor (log TLG — AFS Pro 1200 / ISOBUS)'; CMD_DESC.PXE='Projetado x Executado — amostras de paralelismo'; CMD_DESC.PXERES='Resumo / legenda / exportar do PXE'; }
{ const _stX=startTool; startTool=function(c){
    if(c==='EXEC'){ try{ LAST_CMD=c; }catch(_){} tool.reset(); exeDialogo(); return; }
    if(c==='PXE'){ try{ LAST_CMD=c; }catch(_){} tool.reset(); pxeDialogo(); return; }
    if(c==='PXERES'){ try{ LAST_CMD=c; }catch(_){} tool.reset(); pxeResumo(); return; }
    return _stX.apply(this,arguments); }; }
(function(){
  function add(){
    try{
      const mon=document.querySelector('.rb-menu .rm-it[data-cmd="IMPMON"]');
      if(mon && !document.querySelector('.rm-it[data-cmd="EXEC"]')){
        mon.insertAdjacentHTML('afterend','<div class="rm-it" data-cmd="EXEC"><svg viewBox="0 0 24 24" width="18" height="18"><rect x="3" y="3" width="18" height="12" rx="1.5"/><path d="M8 19h8M12 15v4"/><path d="M6 12c2-5 4-5 6-2s4 3 6-2" class="a"/></svg><div><b>Executado do monitor (log)</b><small>TLG ISO-XML · AFS Pro 1200 — linhas executadas</small></div></div>');
      }
      const tab=document.querySelector('#ribbon .rb-tab[data-tab="io"]');
      if(tab && !tab.querySelector('[data-cmd="PXE"]')){
        const pn=document.createElement('div'); pn.className='rb-panel';
        pn.innerHTML='<div class="rb-items">'+
          '<div class="rb lg" data-cmd="EXEC" title="Importar executado do monitor (EXEC) — log TLG do TASKDATA: linhas por onde o implemento trabalhou, com hora, velocidade e sinal" style="--ic:#ff4dd2"><svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 18c3-9 6-9 8-4s5 5 8-4"/><path d="M4 21h16" class="a"/></svg><span>Executado</span></div>'+
          '<div class="rb lg" data-cmd="PXE" title="Projetado x Executado (PXE) — amostras perpendiculares BOM / TOLERÁVEL / FORA com frota, data, velocidade e sinal" style="--ic:#37d67a"><svg viewBox="0 0 24 24" width="26" height="26"><path d="M3 7h18M3 17h18"/><path d="M6 7v10M11 7v10M16 7v10M21 7v10" class="a"/></svg><span>Projetado x Executado</span></div>'+
          '<div class="rb sm" data-cmd="PXERES" title="Resumo do PXE (PXERES) — %, recolorir por velocidade / sinal, CSV e SHP"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" class="a"/></svg><span>Resumo PXE</span></div>'+
          '</div><div class="rb-lbl">Qualidade de plantio</div>';
        tab.appendChild(pn);
        pn.querySelectorAll('[data-cmd]').forEach(b=>b.onclick=()=>startTool(b.dataset.cmd));
      }
    }catch(_){}
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',add); else add();
})();

/* amostras e executado mantêm a cor da camada mesmo com a vista por classificação ligada */
{ const _cec=cftEntColor; cftEntColor=function(e){ if(e && !e.cft && (e.exe || e.exec || (e.meta && e.meta.CLASSE && e.meta.DESV_CM!=null))) return e.color || LB(e.layer).color; return _cec(e); }; }

/* importador de linhas (IMPMON): TASKDATA.XML com final zerado é reparado antes de ler */
{ const _rmX=CONV.readMonitor;
  CONV.readMonitor=async function(fmt,items){
    if(fmt==='taskdata'){ const w=[];
      items=items.map(it=>{ if(String(it.path).split('/').pop().toLowerCase()!=='taskdata.xml') return it;
        const r=_exeRepararXML(it.bytes); if(r.ok&&(r.cortado||r.reparado)){ w.push('TASKDATA.XML corrompido (final zerado): lida só a parte inteira'); return Object.assign({},it,{bytes:new TextEncoder().encode(r.txt)}); } return it; });
      const res=await _rmX.call(this,fmt,items); if(w.length) res.warn=(res.warn||[]).concat(w); return res; }
    return _rmX.apply(this,arguments); }; }


/* =====================================================================
   ASSOCIAR AMOSTRAS À FROTA (comando ASSOC)
   Cada amostra recebe frota / data / hora / velocidade / sinal pela
   LOCALIZAÇÃO, de uma cobertura (polígonos), log de pontos ou linhas com
   atributos — de arquivo (SHP/ZIP, KML/KMZ) ou de uma camada do desenho.
   O ponto de busca é o pé da amostra sobre o executado.
   ===================================================================== */
const ASC={ p:{raio:3, unid:'kmh', soVazias:false, frotaFixa:''}, fonte:null };
try{ Object.assign(ASC.p, JSON.parse(localStorage.getItem('linhaspro_assoc')||'{}')); }catch(_){}
const _ascN=k=>String(k).normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase();
const ASC_PAD={ FROTA:/^(FROTA|FLEET|MAQUINA|MACHINE|EQUIP|VEICULO|TRATOR|VEHICLE|UNIDADE)/, DATA:/^(DATA|DATE|DT)(_|$)|^DATA/, HORA:/^(HORA|HR_INI|HOUR|TIME|HR)(_|$)|^HORA|^TIMESTAMP|^DATAHORA|^DATA_HORA/,
  VEL:/^(VEL|SPEED|VELOC)/, SINAL:/^(SINAL|SIGNAL|GPS|RTK|CORR|FIX|QUALI|POSITION)/, RUMO:/^(RUMO|COG|HEADING|DIREC|AZIM|COURSE)/ };
function _ascAuto(campos){ const m={}; for(const k in ASC_PAD){ const f=campos.find(c=>ASC_PAD[k].test(_ascN(c))); m[k]=f||''; }
  if(m.HORA&&m.HORA===m.DATA) m.HORA=campos.find(c=>c!==m.DATA&&ASC_PAD.HORA.test(_ascN(c)))||m.HORA; return m; }

/* ---------- leitura da fonte ---------- */
/* log bruto do monitor (TASKDATA com TLG — mesmo leitor do EXEC) -> pontos de trabalho com atributos */
async function _ascDoLog(items){
  const its=items.map(i=>({caminho:i.path,bytes:i.bytes}));
  const lido=exeLerTaskdata(its); const jdr=await jdLer(its); if(jdr){ jdr.trilhas.forEach(t=>lido.trilhas.push(t)); jdr.avisos.forEach(a=>lido.avisos.push(a)); }
  if(!lido.trilhas.length) return null;
  const feats=[], frotas=new Set();
  for(const tr of lido.trilhas){
    const P=tr.P||exeSegmentos(tr).P; const W=P.filter(q=>q.w); const frota=tr.frota||'SEM FROTA'; if(W.length) frotas.add(frota);
    const xy=W.map(q=>fromLatLon(q.lat,q.lon));
    W.forEach((q,k)=>{ const a=xy[Math.max(0,k-1)], b=xy[Math.min(xy.length-1,k+1)];
      const rumo=(Math.atan2(b[0]-a[0],b[1]-a[1])*180/Math.PI+360)%360;
      const st=q.sn?q.sn:q.st!=null&&EXE_STATUS[q.st]&&q.st!==1?EXE_STATUS[q.st]:(q.est===1?'ALTA':q.est===0?'BAIXA':'');
      feats.push({k:'pt',pts:[xy[k]],attrs:{FROTA:frota,DATA:_exeData(q.dia),HORA:_exeHora(q.t%86400),VEL_KMH:q.vel!=null?+q.vel.toFixed(2):null,SINAL:st,RUMO:+rumo.toFixed(1)}}); });
  }
  if(!feats.length) throw new Error('o log do monitor não tem pontos com o implemento trabalhando');
  return {feats, log:true, frotas:[...frotas], aviso:lido.avisos.slice(0,3).join(' · ')};
}
async function _ascLerArquivos(files){
  const items=[];
  for(const f of files){ const b=new Uint8Array(await f.arrayBuffer());
    if(/\.zip$/i.test(f.name)) (await CONV.readZip(b)).forEach(e=>items.push({path:(f.name.replace(/\.zip$/i,'')+'/'+e.path),bytes:e.bytes}));
    else items.push({path:String(f.webkitRelativePath||f.name).replace(/\\/g,'/'),bytes:b}); }
  const lg=await _ascDoLog(items);
  if(lg){ lg.nome='log do monitor ('+files.length+' arquivo'+(files.length>1?'s':'')+')'; return lg; }
  const by=new Map(items.map(i=>[i.path.toLowerCase(),i])), feats=[], txt=b=>_exeTxt(b); let crsAviso='';
  for(const it of items){
    const lp=it.path.toLowerCase();
    if(lp.endsWith('.shp')){
      const base=lp.slice(0,-4), shp=CONV.readShp(it.bytes), dbfI=by.get(base+'.dbf'), prjI=by.get(base+'.prj'), cpgI=by.get(base+'.cpg');
      const dbf=dbfI?CONV.readDbf(dbfI.bytes,cpgI?txt(cpgI.bytes):null):{rows:[]};
      let crs=prjI?CONV.parsePrj(txt(prjI.bytes)):null;
      const geo=!crs?shp.recs.slice(0,50).every(r=>!r.parts||r.parts.every(p=>p.every(q=>Math.abs(q[0])<=180&&Math.abs(q[1])<=90))):crs.type==='geo';
      if(!crs){ crsAviso=geo?'sem .prj: assumido WGS 84 (graus)':'sem .prj: assumido SIRGAS 2000 UTM 22S'; if(!geo) crs={type:'tm',a:6378137,invf:298.257222101,lon0:-51,lat0:0,k0:0.9996,fe:500000,fn:10000000}; }
      if(crs&&crs.type==='unsupported') throw new Error('projeção do .prj não suportada: '+crs.label);
      const ll=q=>geo?[q[1],q[0]]:(()=>{ const r=CONV.tmInverse(q[0],q[1],crs); return [r[1],r[0]]; })();
      shp.recs.forEach((r,i)=>{ if(!r.parts||!r.parts.length) return; const at=dbf.rows[i]||{};
        const P=r.parts.map(p=>p.map(q=>{ const g=ll(q); return fromLatLon(g[0],g[1]); }));
        if(r.point) P.forEach(p=>feats.push({k:'pt',pts:p,attrs:at}));
        else if(r.poly) feats.push({k:'pol',rings:P,attrs:at});
        else P.forEach(p=>feats.push({k:'lin',pts:p,attrs:at})); });
    } else if(lp.endsWith('.kml')||lp.endsWith('.kmz')){
      let x=null; if(lp.endsWith('.kml')) x=txt(it.bytes); else { const z=await CONV.readZip(it.bytes); const k=z.find(e=>/\.kml$/i.test(e.path)); if(k) x=txt(k.bytes); }
      if(!x) continue; const doc=new DOMParser().parseFromString(x,'application/xml');
      const co=el=>String((el&&el.textContent)||'').trim().split(/\s+/).map(t=>t.split(',').map(Number)).filter(v=>isFinite(v[0])&&isFinite(v[1])).map(v=>fromLatLon(v[1],v[0]));
      for(const pm of doc.getElementsByTagName('Placemark')){
        const at={}; for(const d of pm.getElementsByTagName('Data')){ const v=d.getElementsByTagName('value')[0]; at[d.getAttribute('name')]=v?v.textContent.trim():''; }
        for(const d of pm.getElementsByTagName('SimpleData')) at[d.getAttribute('name')]=d.textContent.trim();
        for(const g of pm.getElementsByTagName('Point')) { const c=co(g.getElementsByTagName('coordinates')[0]); if(c.length) feats.push({k:'pt',pts:[c[0]],attrs:at}); }
        for(const g of pm.getElementsByTagName('Polygon')){ const ob=g.getElementsByTagName('outerBoundaryIs')[0]||g; const c=co(ob.getElementsByTagName('coordinates')[0]); if(c.length>2) feats.push({k:'pol',rings:[c],attrs:at}); }
        for(const g of pm.getElementsByTagName('LineString')){ const c=co(g.getElementsByTagName('coordinates')[0]); if(c.length>1) feats.push({k:'lin',pts:c,attrs:at}); }
      }
    }
  }
  if(!feats.length) throw new Error('nenhuma feição com geometria (SHP/ZIP, KML/KMZ)');
  return {feats, aviso:crsAviso, nome:files.map(f=>f.name).join(', ')};
}
function _ascDaCamada(lid){
  const feats=[];
  ents.forEach(e=>{ if(e.layer!==lid||!e.pts||!e.pts.length||!e.meta) return;
    if(e.type==='point'||e.pts.length===1) feats.push({k:'pt',pts:[e.pts[0]],attrs:e.meta});
    else if(e.closed) feats.push({k:'pol',rings:[e.pts],attrs:e.meta});
    else feats.push({k:'lin',pts:e.pts,attrs:e.meta}); });
  return {feats, aviso:'', nome:LB(lid).name};
}

/* ---------- valores ---------- */
function _ascData(v){ if(v==null) return ''; let s=String(v).trim(), m;
  if((m=s.match(/^(\d{4})[-\/.]?(\d{2})[-\/.]?(\d{2})/))) return `${m[1]}-${m[2]}-${m[3]}`;
  if((m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/))) return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`; return s; }
function _ascHora(v){ if(v==null) return ''; const m=String(v).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/); return m?`${m[1].padStart(2,'0')}:${m[2]}:${(m[3]||'00')}`:''; }
function _ascNum(v){ const x=parseFloat(String(v==null?'':v).replace(',','.')); return isFinite(x)?x:null; }

/* ---------- junção espacial ---------- */
function _ascPip(p,ring){ let c=false; for(let i=0,j=ring.length-1;i<ring.length;j=i++){ const a=ring[i], b=ring[j];
  if(((a[1]>p[1])!==(b[1]>p[1])) && p[0]<(b[0]-a[0])*(p[1]-a[1])/((b[1]-a[1])||1e-12)+a[0]) c=!c; } return c; }
function ascAssociar(fonte, map, opt){
  const A=_pxeAmostras(); if(!A.length) throw new Error('nenhuma amostra do PXE no desenho');
  const F=fonte.feats, cel=10, G=new Map(), K=(i,j)=>i+','+j;
  const put=(x0,y0,x1,y1,f)=>{ for(let i=Math.floor(x0/cel);i<=Math.floor(x1/cel);i++) for(let j=Math.floor(y0/cel);j<=Math.floor(y1/cel);j++){ const k=K(i,j); let c=G.get(k); if(!c) G.set(k,c=[]); c.push(f); } };
  for(const f of F){ const P=f.k==='pol'?f.rings[0]:f.pts; let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(const q of P){ if(q[0]<x0)x0=q[0]; if(q[0]>x1)x1=q[0]; if(q[1]<y0)y0=q[1]; if(q[1]>y1)y1=q[1]; } f.bb=[x0,y0,x1,y1];
    if(f.k==='pol') put(x0,y0,x1,y1,f); else put(x0-opt.raio,y0-opt.raio,x1+opt.raio,y1+opt.raio,f);
    if(map.RUMO){ const r=_ascNum(f.attrs[map.RUMO]); if(r!=null) f.rumo=r; } }
  const kv=opt.unid==='ms'?3.6:1;
  let ok=0, fora=0, dentro=0, perto=0;
  const porId=new Map(ents.map(x=>[x.id,x])), seg=h=>{ const m=String(h||'').match(/(\d{1,2}):(\d{2}):?(\d{2})?/); return m?(+m[1])*3600+(+m[2])*60+(+(m[3]||0)):null; };
  const tAbs=(d,h)=>{ const s=seg(h); if(s==null||!d) return null; const t=Date.parse(_ascData(d)+'T00:00:00Z'); return isFinite(t)?t/1000+s:null; };
  const ctxL=new Map();
  const ctx=e=>{ const li=e.pxe&&e.pxe.li; if(li==null) return null; if(ctxL.has(li)) return ctxL.get(li);
    const L=porId.get(li), m=L&&L.meta||{}; let c=null;
    if(L){ const fr=m.FROTA&&m.FROTA!=='SEM FROTA'?String(m.FROTA):null; let t0=tAbs(m.DATA,m.HR_INI), t1=m.HR_FIM?tAbs(m.DATA,m.HR_FIM):null;
      if(L.exe&&L.exe.t&&L.exe.t.length){ t0=Date.UTC(1980,0,1)/1000+L.exe.t[0]; t1=Date.UTC(1980,0,1)/1000+L.exe.t[L.exe.t.length-1]; }
      if(t0!=null&&t1!=null&&t1<t0) t1+=86400;
      c={fr, t0, t1:t1!=null?t1:null}; }
    ctxL.set(li,c); return c; };
  F.forEach(f=>{ f._fr=map.FROTA&&map.FROTA!=='__fixa__'&&f.attrs[map.FROTA]!=null?String(f.attrs[map.FROTA]).trim():null; f._t=map.DATA&&map.HORA?tAbs(f.attrs[map.DATA],f.attrs[map.HORA]):null; });
  const penCtx=(f,c)=>{ if(!c) return 0; let p=0; if(c.fr&&f._fr&&f._fr!==c.fr) p+=50;
    if(c.t0!=null&&c.t1!=null&&f._t!=null&&(f._t<c.t0-90||f._t>c.t1+90)) p+=30; return p; };
  for(const e of A){
    if(opt.soVazias && e.meta.ASSOC_M!=null) continue;
    const P=(e.pxe&&e.pxe.p)||e.pts[0], d=(e.pxe&&e.pxe.d)||null, c=ctx(e);
    const cand=G.get(K(Math.floor(P[0]/cel),Math.floor(P[1]/cel)))||[];
    let best=null;
    for(const f of cand){
      if(P[0]<f.bb[0]-opt.raio||P[0]>f.bb[2]+opt.raio||P[1]<f.bb[1]-opt.raio||P[1]>f.bb[3]+opt.raio) continue;
      let sc=null, dist=0;
      if(f.k==='pol'){
        if(!_ascPip(P,f.rings[0]) || f.rings.slice(1).some(h=>_ascPip(P,h))) continue;
        // repasse: preferir polígono com borda paralela ao trajeto e o ponto mais ao centro
        let db=Infinity, dir=null; const R=f.rings[0];
        for(let i=1;i<R.length;i++){ const r=_exeDistSeg(P,R[i-1],R[i]); if(r.d<db){ db=r.d; const L=Math.hypot(R[i][0]-R[i-1][0],R[i][1]-R[i-1][1])||1; dir=[(R[i][0]-R[i-1][0])/L,(R[i][1]-R[i-1][1])/L]; } }
        const par=d&&dir?Math.abs(d[0]*dir[0]+d[1]*dir[1]):1;
        sc=-1000 + (par<0.85?500:0) - db + penCtx(f,c)*10; dist=0;
      } else {
        let dm=Infinity, dir=null;
        if(f.k==='pt') dm=Math.hypot(P[0]-f.pts[0][0],P[1]-f.pts[0][1]);
        else for(let i=1;i<f.pts.length;i++){ const r=_exeDistSeg(P,f.pts[i-1],f.pts[i]); if(r.d<dm){ dm=r.d; const L=Math.hypot(f.pts[i][0]-f.pts[i-1][0],f.pts[i][1]-f.pts[i-1][1])||1; dir=[(f.pts[i][0]-f.pts[i-1][0])/L,(f.pts[i][1]-f.pts[i-1][1])/L]; } }
        if(dm>opt.raio) continue;
        let pen=0;
        if(d&&f.rumo!=null){ const a=f.rumo*Math.PI/180, v=[Math.sin(a),Math.cos(a)]; if(Math.abs(d[0]*v[0]+d[1]*v[1])<0.85) pen=100; }
        else if(d&&dir&&Math.abs(d[0]*dir[0]+d[1]*dir[1])<0.85) pen=100;
        sc=dm+pen+penCtx(f,c); dist=dm;
      }
      if(!best||sc<best.sc) best={sc,f,dist};
    }
    if(!best){ fora++; continue; }
    const at=best.f.attrs, m=e.meta;
    const fr=map.FROTA==='__fixa__'?opt.frotaFixa:(map.FROTA?at[map.FROTA]:null); if(fr!=null&&String(fr).trim()) m.FROTA=String(fr).trim();
    if(map.DATA){ const v=_ascData(at[map.DATA]); if(v) m.DATA=v; }
    if(map.HORA){ const v=_ascHora(at[map.HORA]); if(v) m.HORA=v; }
    if(map.VEL){ const v=_ascNum(at[map.VEL]); if(v!=null){ m.VEL_KMH=+(v*kv).toFixed(2); m.VEL_CLS=_pxeVelCls(m.VEL_KMH); } }
    if(map.SINAL){ const v=String(at[map.SINAL]==null?'':at[map.SINAL]).trim().toUpperCase();
      if(v==='ALTA'||v==='BAIXA') m.GPS_EST=v; else if(v){ m.SINAL=EXE_STATUS[+v]&&/^\d+$/.test(v)?EXE_STATUS[+v]:v; } }
    m.ASSOC_M=+best.dist.toFixed(2); ok++; if(best.f.k==='pol') dentro++; else perto++;
  }
  return {ok, fora, dentro, perto, total:A.length};
}

/* ---------- diálogo ---------- */
function ascDialogo(){
  if(!_pxeAmostras().length){ log('ASSOC: rode o PXE antes (não há amostras no desenho).','e'); return; }
  const cams=layers.filter(L=>!/^PXE_/.test(L.name)&&ents.some(e=>e.layer===L.id&&e.meta&&!(e.exe||e.exec)));
  const p=ASC.p, box=document.getElementById('modalbox'); box.style.width='480px';
  modalHTML(`
    <style>.asc-g{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px}.asc-g label{margin:0;font-size:10.5px}</style>
    <h3>Associar amostras à frota (ASSOC)</h3>
    <div style="font-size:11px;color:var(--ink-dim);line-height:1.5">Cada amostra do PXE recebe frota, data, hora, velocidade e sinal pela <b>localização</b>: o ponto da amostra sobre o executado é cruzado com os dados do monitor naquele local.<br>
      <b>Direto do monitor</b> (zip/pasta: TASKDATA com log TLG, John Deere JDL, AgData): frota, data, hora, velocidade e sinal são lidos e associados automaticamente — sem exportar nada.<br>
      <b>Ou</b> cobertura / pontos / linhas com atributos (SHP/ZIP, KML/KMZ) ou uma camada do desenho.</div>
    <label>Fonte dos atributos</label>
    <div class="row" style="margin-top:2px"><button class="ok" id="asc_arq">Arquivos / .zip</button><button class="ok" id="asc_dir">Pasta</button>
      <select id="asc_cam" style="flex:1"><option value="">— ou camada do desenho —</option>${cams.map(L=>`<option value="${L.id}">${_exeEsc(L.name)}</option>`).join('')}</select></div>
    <div id="asc_src" style="font-size:11px;margin-top:6px;color:var(--ink-dim)">Nenhuma fonte carregada.</div>
    <div id="asc_map" style="display:none;margin-top:6px">
      <div class="asc-g">
        <label>Frota<select id="asc_FROTA"></select></label><label id="asc_ffw">Frota (texto)<input type="text" id="asc_ff" value="${_exeEsc(p.frotaFixa)}"></label><label>Rumo (opcional)<select id="asc_RUMO"></select></label>
        <label>Data<select id="asc_DATA"></select></label><label>Hora<select id="asc_HORA"></select></label><label>Sinal / GPS<select id="asc_SINAL"></select></label>
        <label>Velocidade<select id="asc_VEL"></select></label><label>Unidade<select id="asc_un"><option value="kmh" ${p.unid!=='ms'?'selected':''}>km/h</option><option value="ms" ${p.unid==='ms'?'selected':''}>m/s</option></select></label>
        <label>Raio p/ pontos e linhas (m)<input type="number" id="asc_raio" step="0.5" min="0.1" value="${p.raio}"></label>
      </div>
      <label style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" id="asc_vaz" style="width:auto" ${p.soVazias?'checked':''}> Só amostras ainda não associadas (para juntar várias frotas, uma de cada vez)</label>
    </div>
    <div id="asc_msg" style="font-size:11px;margin-top:6px"></div>
    <div class="row"><button class="cancel" id="asc_x">Fechar</button><button class="ok" id="asc_ok" disabled>Associar</button></div>
    <input type="file" id="asc_if" multiple style="display:none"><input type="file" id="asc_id" webkitdirectory directory multiple style="display:none">`);
  const $=id=>document.getElementById(id);
  const montar=fonte=>{
    ASC.fonte=fonte; const campos=[]; fonte.feats.forEach(f=>Object.keys(f.attrs||{}).forEach(k=>{ if(!campos.includes(k)) campos.push(k); }));
    const n={pt:0,pol:0,lin:0}; fonte.feats.forEach(f=>n[f.k]++);
    if(fonte.log){
      $('asc_src').innerHTML=`<b>Log do monitor</b> — ${n.pt.toLocaleString('pt-BR')} pontos de trabalho · frota(s) <b>${fonte.frotas.map(_exeEsc).join(', ')}</b><br><span style="color:var(--ink-dim)">frota, data, hora, velocidade, sinal e rumo mapeados automaticamente</span>`+(fonte.aviso?`<br><span style="color:var(--yellow)">${_exeEsc(fonte.aviso)}</span>`:'');
      const fix=(k,v)=>{ $('asc_'+k).innerHTML=`<option value="${v}">${v}</option>`; };
      fix('FROTA','FROTA'); fix('DATA','DATA'); fix('HORA','HORA'); fix('VEL','VEL_KMH'); fix('SINAL','SINAL'); fix('RUMO','RUMO'); $('asc_un').value='kmh';
      $('asc_ffw').style.visibility='hidden'; $('asc_map').style.display='block'; $('asc_ok').disabled=false; return;
    }
    $('asc_src').innerHTML=`<b>${_exeEsc(fonte.nome)}</b> — ${n.pol?n.pol.toLocaleString('pt-BR')+' polígono(s) ':''}${n.pt?n.pt.toLocaleString('pt-BR')+' ponto(s) ':''}${n.lin?n.lin.toLocaleString('pt-BR')+' linha(s) ':''}· ${campos.length} campo(s)`+(fonte.aviso?`<br><span style="color:var(--yellow)">${_exeEsc(fonte.aviso)}</span>`:'');
    const auto=_ascAuto(campos), opt=(sel,extra)=>`<option value="">— não usar —</option>${extra||''}`+campos.map(c=>`<option ${c===sel?'selected':''}>${_exeEsc(c)}</option>`).join('');
    ['DATA','HORA','VEL','SINAL','RUMO'].forEach(k=>$('asc_'+k).innerHTML=opt(auto[k]));
    $('asc_FROTA').innerHTML=opt(auto.FROTA,`<option value="__fixa__" ${!auto.FROTA?'selected':''}>Texto fixo →</option>`);
    const upd=()=>{ $('asc_ffw').style.visibility=$('asc_FROTA').value==='__fixa__'?'visible':'hidden'; }; $('asc_FROTA').onchange=upd; upd();
    $('asc_map').style.display='block'; $('asc_ok').disabled=false;
  };
  $('asc_x').onclick=()=>{ box.style.width=''; closeModal(); };
  $('asc_arq').onclick=()=>$('asc_if').click(); $('asc_dir').onclick=()=>$('asc_id').click();
  const ler=function(){ if(!this.files.length) return; $('asc_src').textContent='Lendo...'; const fs=[...this.files];
    setTimeout(async()=>{ try{ const f=await _ascLerArquivos(fs); montar(f); $('asc_cam').value=''; if(f.log) $('asc_ok').click(); }
      catch(err){ $('asc_src').innerHTML='<span style="color:#f66">Erro: '+_exeEsc(err.message||err)+'</span>'; } },20); };
  $('asc_if').onchange=ler; $('asc_id').onchange=ler;
  $('asc_cam').onchange=function(){ if(!this.value) return; try{ montar(_ascDaCamada(+this.value)); }catch(err){ $('asc_src').innerHTML='<span style="color:#f66">Erro: '+_exeEsc(err.message||err)+'</span>'; } };
  $('asc_ok').onclick=()=>{
    const map={}; ['FROTA','DATA','HORA','VEL','SINAL','RUMO'].forEach(k=>map[k]=$('asc_'+k).value);
    const q={raio:+String($('asc_raio').value).replace(',','.')||3, unid:$('asc_un').value, soVazias:$('asc_vaz').checked, frotaFixa:$('asc_ff').value.trim()};
    ASC.p=q; try{ localStorage.setItem('linhaspro_assoc',JSON.stringify(q)); }catch(_){}
    if(map.FROTA==='__fixa__'&&!q.frotaFixa){ $('asc_msg').innerHTML='<span style="color:#f66">Informe a frota (texto) ou escolha o campo.</span>'; return; }
    $('asc_msg').textContent='Associando...';
    setTimeout(()=>{ try{
      pushState(); const r=ascAssociar(ASC.fonte,map,q); pxeColorir(PXE.p.cor||'analise');
      $('asc_msg').innerHTML=`<span style="color:var(--green)">✔ ${r.ok.toLocaleString('pt-BR')} de ${r.total.toLocaleString('pt-BR')} amostras associadas</span> (${r.dentro.toLocaleString('pt-BR')} dentro de polígono, ${r.perto.toLocaleString('pt-BR')} por proximidade ≤ ${q.raio} m)`+
        (r.fora?`<br><span style="color:var(--yellow)">${r.fora.toLocaleString('pt-BR')} sem cobertura no local — mantiveram os atributos anteriores.</span>`:'')+`<br><a href="#" id="asc_res" style="color:#7fd3ff;font-weight:600">Abrir resumo do PXE →</a>`;
      $('asc_res').onclick=ev=>{ ev.preventDefault(); box.style.width=''; pxeResumo(); };
      log(`ASSOC: ${r.ok}/${r.total} amostras associadas por localização (${ASC.fonte.nome}).`,'g');
    }catch(err){ $('asc_msg').innerHTML='<span style="color:#f66">Erro: '+_exeEsc(err.message||err)+'</span>'; console.error(err); } },20);
  };
}
['ASSOC','ASSOCIAR','ASSFROTA','ASSOCFROTA'].forEach(a=>ALIASES[a]='ASSOC');
if(typeof CMD_DESC!=='undefined') CMD_DESC.ASSOC='Associar amostras à frota — atributos por localização (cobertura / pontos)';
{ const _stA=startTool; startTool=function(c){ if(c==='ASSOC'){ try{ LAST_CMD=c; }catch(_){} tool.reset(); ascDialogo(); return; } return _stA.apply(this,arguments); }; }
(function(){ function add(){ try{ const r=document.querySelector('#ribbon .rb[data-cmd="PXERES"]'); if(r&&!document.querySelector('#ribbon .rb[data-cmd="ASSOC"]')){
    r.insertAdjacentHTML('beforebegin','<div class="rb sm" data-cmd="ASSOC" title="Associar amostras à frota (ASSOC) — frota, data, hora, velocidade e sinal por localização, a partir da cobertura / log de pontos"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 12h6M14 12h6" class="a"/><circle cx="12" cy="12" r="2.5"/><path d="M4 6h16M4 18h16"/></svg><span>Associar à frota</span></div>');
    const b=r.previousElementSibling; if(b) b.onclick=()=>startTool('ASSOC'); } }catch(_){} }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',add); else setTimeout(add,0); })();
