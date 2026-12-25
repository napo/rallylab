// Inputs contain detections only. References are read separately, after selection.
const selection = (() => {
  const area = ([l,t,r,b]) => (r-l)*(b-t)
  function intersection([l,t,r,b],[x,y,u,v]) {
    return Math.max(0, Math.min(r,u)-Math.max(l,x))*Math.max(0, Math.min(b,v)-Math.max(t,y))
  }
  function iou(a,b) {
    const n=intersection(a,b)
    return n/(area(a)+area(b)-n)
  }
  function project([x,y], matrix) {
    if (!matrix || matrix.length!==9 || !matrix.every(Number.isFinite)) return null
    const [a,b,c,d,e,f,g,h,i]=matrix, z=g*x+h*y+i
    return Math.abs(z)<1e-10 ? null : [(a*x+b*y+c)/z,(d*x+e*y+f)/z]
  }
  function validCalibration(cfg) {
    const [w,h]=cfg.courtMetres
    const expected=[[0,0],[w,0],[w,h],[0,h]]
    const cal=cfg.calibration
    return cal?.points?.length===4 && cal.points.every((p,i)=>{
      const q=project(p,cal.matrix)
      return q && q.every((v,k)=>Math.abs(v-expected[i][k])<1e-5)
    })
  }
  function validate(cfg) {
    const [w,h]=cfg.size, {xyxy:[l,t,r,b]}=cfg.station
    if (!(l>=0 && t>=0 && r<=w && b<=h && l<r && t<b)) throw Error('Rettangolo arbitrale non valido')
    if (![cfg.linkCoverage,cfg.station.coverage,cfg.fusionIoU].every(v=>v>0 && v<=1)
      || !(cfg.marginMetres>=0 && cfg.edgeTolerancePx>=0)) throw Error('Parametri non validi')
  }
  function edges(box,origin,cfg) {
    if (origin==='full') return []
    const [x,y,w,h]=cfg.regions[origin], [W,H]=cfg.size
    const boundary=[x,y,x+w,y+h], limits=[0,0,W,H]
    return ['left','top','right','bottom'].filter((_,i)=>
      boundary[i]!==limits[i] && Math.abs(box[i]-boundary[i])<=cfg.edgeTolerancePx)
  }
  function select(frame,pass,cfg) {
    validate(cfg)
    const valid=validCalibration(cfg), [W,H]=cfg.size, [w,h]=cfg.courtMetres
    const all=[],kept=[]
    for (const origin of pass==='full'?['full']:['full',pass]) {
      const raw=frame.passes[origin].map((det,index)=>({det,index}))
      if (origin!=='full') raw.sort((a,b)=>b.det.confidence-a.det.confidence)
      for (const {det,index} of raw) {
        const key=origin+'/'+index
        const box=det.bbox.map((n,k)=>n*(k%2?H:W))
        const [l,t,r,b]=box,x=(l+r)/2,y=(t+b)/2
        const foot=valid?project([x/W,b/H],cfg.calibration.matrix):null
        const distance=foot?Math.hypot(Math.max(-foot[0],foot[0]-w,0),Math.max(-foot[1],foot[1]-h,0)):null
        const zone=!foot?'unknown':distance===0?'court':distance<=cfg.marginMetres?'margin':'outside'
        const [L,T,R,B]=cfg.station.xyxy
        const coverage=intersection(box,cfg.station.xyxy)/area(box)
        const insideStation=cfg.station.enabled && x>=L && x<=R && y>=T && y<=B && coverage>=cfg.station.coverage
        const edge=edges(box,origin,cfg)
        // Reproduce the frozen fusion before applying the eligibility rules.
        const blocker=origin!=='full' && kept.find(a=>iou(det.bbox,a.det.bbox)>=cfg.fusionIoU)
        const links=edge.length?all.filter(a=>a.det.origin==='full').map(a=>({
          key:a.key,coverage:intersection(a.box,box)/area(box)
        })).filter(a=>a.coverage>=cfg.linkCoverage):[]
        const reasons=[]
        if (blocker) reasons.push('fusion_overlap')
        if (edge.length) reasons.push('crop_boundary')
        if (insideStation) reasons.push(zone==='outside'?'station':'station_review')
        // Fusion and review are independent. Even an overlapping crop is useful evidence.
        const automatic=insideStation && zone==='outside' && !blocker ? 'excluded'
          : edge.length ? 'uncertain_fragment' : blocker ? 'merged' : 'candidate'
        const decision=cfg.manual?.[frame.imageSHA256+'/'+key]
        const restored=automatic==='uncertain_fragment' && !blocker && !insideStation && decision?.action==='restore'
          && decision.note?.trim() && decision.detFingerprint===JSON.stringify(det)
        const status=restored?'candidate':automatic
        if(restored) reasons.push('manual_restore')
        const priority=zone==='court'?0:zone==='margin'?1:2
        const record={key,det,box,foot,distance,zone,priority,coverage,edge,links,
          blocker:blocker?blocker.key:null,automatic,status,reasons,decision:restored?decision:null}
        all.push(record)
        if (!blocker) kept.push(record)
      }
    }
    const candidates=kept.filter(d=>d.status==='candidate').sort((a,b)=>a.priority-b.priority)
    const candidateKeys=candidates.map(d=>d.key)
    const fragmentKeys=all.filter(d=>d.status==='uncertain_fragment').map(d=>d.key)
    const excludedKeys=all.filter(d=>d.status==='excluded').map(d=>d.key)
    return {pass,validCalibration:!!valid,all,candidateKeys,fragmentKeys,excludedKeys,
      evidenceKeys:[...candidateKeys,...fragmentKeys],
      summary:{candidates:candidateKeys.length,uncertainFragments:fragmentKeys.length,
        exclusions:excludedKeys.length,overlappingFragments:all.filter(d=>d.status==='uncertain_fragment' && d.blocker).length}}
  }
  return {select,validCalibration,validate,edges,project}
})()
if(typeof module!=='undefined') module.exports=selection
