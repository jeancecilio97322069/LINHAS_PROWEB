/* =====================================================================
   CORREÇÃO: visualização da classificação (cliente/fazenda/talhão) por DESENHO
   Antes S.cftView era global: classificar (ou importar do monitor) num desenho
   deixava o modo ligado nos outros, e as linhas sem classificação (DWG, curvas…)
   ficavam cinza, ignorando a cor do layer.
   ===================================================================== */
{ const _snapP=snapshotProject; snapshotProject=function(){
    const s=_snapP.apply(this,arguments);
    try{ s.cftView=!!S.cftView; s.cftLegendOn=(typeof cftLegendOn!=='undefined')?!!cftLegendOn:!!S.cftView; }catch(_){}
    return s; }; }
{ const _applyP=applyProject; applyProject=function(d){
    const r=_applyP.apply(this,arguments);
    try{ if(d){
      const tem=Array.isArray(ents)&&ents.some(e=>e&&e.cft);
      S.cftView = (d.cftView!=null) ? (!!d.cftView && tem) : tem;      // projeto antigo: liga só se houver classificação
      if(typeof cftLegendOn!=='undefined') cftLegendOn = S.cftView && (d.cftLegendOn!=null ? !!d.cftLegendOn : true);
      if(typeof cftRefresh==='function') cftRefresh();
      S.dirty=true; } }catch(_){}
    return r; }; }
/* linha sem classificação segue a cor própria / do layer (antes: cinza fixo) */
{ const _cecC=cftEntColor; cftEntColor=function(e){ if(e && !e.cft) return e.color || LB(e.layer).color; return _cecC(e); }; }
