// SPDX-License-Identifier: AGPL-3.0-or-later
// Evidence is independent of model-player IDs, 3D estimates and DVW ratings.
export const ACTIONS={contact:'Contatto da classificare',serve:'Battuta',pass:'Ricezione',set:'Alzata',spike:'Attacco',block:'Muro',dig:'Difesa',cover:'Copertura',freeball:'Freeball',ground:'Palla a terra',point:'Esito del punto',note:'Osservazione'};
export const SKILLS={serve:'S',pass:'R',set:'E',spike:'A',block:'B',dig:'D',cover:'D',freeball:'F'};
export const CONTACTS={confirmed:'Confermato',uncertain:'Da rivedere',not_touch:'Non è un tocco'};
export const TEAMS={near:'Lato vicino',far:'Lato lontano','':'Non attribuita'};
export const RATINGS=['=','/','-','!','+','#'];
export function seedEvidence(events,meta){return events.map((e,i)=>{const action=/copertura/i.test(e.title)?'cover':e.type;const touch=!!SKILLS[action]||action==='contact';return{id:e.id||`ev-${i+1}-${Math.round(e.t*1000)}`,t:e.t,start:e.window?.[0]??Math.max(0,e.t-.2),end:Math.min(meta.duration,e.window?.[1]??e.t+.2),team:e.player?.startsWith('N')?'near':e.player?.startsWith('F')?'far':'',jersey:null,action:ACTIONS[action]?action:'note',action_status:e.status==='observed'?'confirmed':'uncertain',contact_status:touch?'uncertain':'not_touch',outcome:'',evaluation:'',start_zone:'',end_zone:'',visual_evidence:e.detail||'',audio_clue:meta.hasAudio?(e.audio_candidate?'Transiente sonoro candidato vicino al tempo indicato; non conferma il tocco.':'Non verificato'):'Traccia audio assente',review_reason:touch?'Il gesto visibile non conferma da solo il contatto. Verificare sulla palla.':'Evento di contesto, escluso dal conteggio dei tocchi.',model_ref:e.player||null,source:e.source||meta.evidenceSource||'preliminary_visual_review',reviewed:false};});}
export function validateEvidence(rows,meta){
 if(!Array.isArray(rows)||rows.length>10000)throw new Error('Elenco evidenze non valido.');
 const ids=new Set();return rows.map(r=>{
  if(!r||typeof r.id!=='string'||!r.id||r.id.length>120||ids.has(r.id))throw new Error('ID evidenza mancante o duplicato.');ids.add(r.id);
  for(const k of ['t','start','end'])if(typeof r[k]!=='number'||!Number.isFinite(r[k])||r[k]<0||r[k]>meta.duration)throw new Error('Tempo fuori dall’intervallo analizzato.');
  if(r.start>r.t||r.end<r.t)throw new Error('Il tempo deve essere compreso nella finestra di verifica.');
  if(!Object.hasOwn(ACTIONS,r.action)||!Object.hasOwn(TEAMS,r.team)||!Object.hasOwn(CONTACTS,r.contact_status)||!['confirmed','uncertain'].includes(r.action_status))throw new Error('Classificazione dell’evidenza non valida.');
  if(r.jersey!==null&&(!Number.isInteger(r.jersey)||r.jersey<1||r.jersey>99))throw new Error('La maglia deve essere ignota oppure un intero da 1 a 99.');
  if(r.evaluation&&!RATINGS.includes(r.evaluation))throw new Error('Valutazione DataVolley non valida.');
  for(const k of ['start_zone','end_zone'])if(r[k]&&!/^[1-9]$/.test(String(r[k])))throw new Error('Zona DataVolley non valida.');
  if(r.contact_status==='confirmed'&&(!SKILLS[r.action]||!String(r.visual_evidence||'').trim()))throw new Error('Un tocco confermato richiede un’azione e un’evidenza visiva. Un suono da solo non basta.');
  for(const k of ['outcome','visual_evidence','audio_clue','review_reason'])if(typeof r[k]!=='string'||r[k].length>5000)throw new Error('Testo dell’evidenza non valido.');
  if(!meta.hasAudio&&r.audio_clue!=='Traccia audio assente')throw new Error('Il file non contiene audio: non sono ammesse evidenze acustiche.');
  return {...r};
 });
}
export function countConfirmed(rows){const counts={near:{},far:{},'':{}};let total=0;for(const r of rows){if(r.contact_status!=='confirmed'||r.action_status!=='confirmed'||!SKILLS[r.action])continue;counts[r.team][r.action]=(counts[r.team][r.action]||0)+1;total++;}return{counts,total,uncertain:rows.filter(r=>r.contact_status==='uncertain'||(r.contact_status==='confirmed'&&r.action_status!=='confirmed')).length};}
export function evidenceAt(rows,t){return rows.filter(r=>t>=r.start&&t<=r.end).sort((a,b)=>Math.abs(a.t-t)-Math.abs(b.t-t))[0]||null;}
export function clock(seconds){return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${(seconds%60).toFixed(2).padStart(5,'0')}`;}
export function toCSV(rows,meta){
 const cols=['id','timestamp_start','timestamp_end','timestamp','timecode','team','jersey_number','action','outcome','contact_status','action_status','visual_evidence','audio_clue','review_reason','evaluation','start_zone','end_zone','model_reference_estimated'];
 // Real observed direction (project truth) vs schematic DataVolley zones
 // (start_zone/end_zone above): extra columns only when present.
 const extra=[...(rows.some(r=>r.observable!==undefined)?['observable']:[]),
  ...(rows.some(r=>r.direction_real_observed_json!==undefined)
  ?['direction_real_observed_json','direction_schematic_status','direction_schematic_source']:[])];
 cols.push(...extra);
 const quote=(v,safe=false)=>{let s=v==null?'':String(v);if(safe&&/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
 return '\uFEFF'+[cols.join(','),...rows.map(r=>[r.id,meta.sourceStart+r.start,meta.sourceStart+r.end,meta.sourceStart+r.t,clock(meta.sourceStart+r.t),r.team,r.jersey,r.action,r.outcome,r.contact_status,r.action_status,r.visual_evidence,r.audio_clue,r.review_reason,r.evaluation,r.start_zone||'',r.end_zone||'',r.model_ref,...extra.map(k=>r[k]??'')].map((v,i)=>quote(v,[0,8,11,12,13,16].includes(i))).join(','))].join('\r\n')+'\r\n';
}
export function reviewMoments(rows){const priorities={block:0,cover:1,ground:2,dig:3,spike:4,set:5,pass:6,serve:7};const selected=rows.filter(r=>r.action in priorities).sort((a,b)=>priorities[a.action]-priorities[b.action]||a.t-b.t).slice(0,3);
 const checks={block:['Segui la palla rispetto alle mani, prima e dopo il salto.','Un cambio di direzione sulle mani confermerebbe il tocco; il solo salto non basta.'],cover:['Guarda se la palla rimbalza su braccia o mani oppure è già diretta verso il pavimento.','Un contatto visibile aggiungerebbe una copertura; se è nascosto la chiamata resta dubbia.'],ground:['Confronta il primo rimbalzo sul pavimento con l’arrivo della difendente.','Un tocco prima del suolo cambierebbe la sequenza; l’assegnazione ufficiale del punto richiede conferma.']};
 return selected.map(r=>({row:r,look:checks[r.action]?.[0]||'Cerca il contatto tra palla e corpo e il cambiamento della traiettoria.',change:checks[r.action]?.[1]||'Un contatto visibile confermerebbe la chiamata; un gesto senza palla rimane insufficiente.'}));
}
