// Extension layer for the existing manual 3D replay. It never replaces the
// pilot scene: reviewed rally markers are added only when explicitly requested.
export function validateRallyExtension(data){
 if(data?.schema!=='rallylab-replay-rally-extension/1')throw Error('Estensione 3D non valida.');
 for(const c of data.contacts||[]){
  if(c.review_state!=='confirmed'||c.contact_status!=='confirmed')throw Error('Solo contatti confermati possono entrare nel 3D.');
  if(!Array.isArray(c.position)||c.position.length!==3||c.position.some(v=>!Number.isFinite(v)))throw Error('Posizione contatto 3D non valida.');
  if(c.direction_arrow){const a=c.direction_arrow;
   if(a.status!=='confirmed'||a.basis!=='observed_ball_only')throw Error('Freccia 3D solo da direzione confermata e palla osservata.');
   for(const k of ['from','to'])if(!Array.isArray(a[k])||a[k].length!==3||a[k].some(v=>!Number.isFinite(v)))throw Error('Freccia direzione 3D non valida.');}
 }
 return data;
}
export async function loadRallyExtension(fetchFn=fetch){
 const response=await fetchFn('examples/part02-rally-3d-extension.json');
 if(!response.ok)throw Error('Estensione 3D non disponibile.');
 return validateRallyExtension(await response.json());
}
export function addRallyExtension(T,scene,data){
 validateRallyExtension(data);const group=new T.Group();group.name='reviewed-rally-extension';scene.add(group);
 const personMat=new T.MeshBasicMaterial({color:'#7ee0c3'});
 for(const p of data.people||[]){
  const [x,,z]=p.position;const body=new T.Mesh(new T.CylinderGeometry(.16,.2,1.7,10),personMat);body.position.set(x,.85,z);group.add(body);
 }
 const arcPoints=[];
 data.contacts.forEach((c,i)=>{
  const marker=new T.Mesh(new T.SphereGeometry(.16,18,12),new T.MeshBasicMaterial({color:'#ffcf5c'}));
  marker.position.set(...c.position);marker.name=`${c.t.toFixed(2)} ${c.action}`;group.add(marker);
  if(i){const a=data.contacts[i-1].position,b=c.position;for(let k=0;k<=24;k++){const u=k/24;arcPoints.push(new T.Vector3(a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u+Math.sin(Math.PI*u)*1.1,a[2]+(b[2]-a[2])*u));}}
 });
 if(arcPoints.length)group.add(new T.Line(new T.BufferGeometry().setFromPoints(arcPoints),new T.LineDashedMaterial({color:'#ff9f43',dashSize:.18,gapSize:.12})));
 // Confirmed serve/attack direction arrows, added to the existing scene.
 for(const c of data.contacts)if(c.direction_arrow){
  const from=new T.Vector3(...c.direction_arrow.from),to=new T.Vector3(...c.direction_arrow.to);
  const dir=to.clone().sub(from),len=dir.length();if(len<.1)continue;
  const arrow=new T.ArrowHelper(dir.normalize(),from,len,'#5ff1cd',Math.min(.45,len*.25),.22);
  arrow.name=`direction ${c.t.toFixed(2)} ${c.action} schematic zone ${c.direction_arrow.start_zone??'?'}->${c.direction_arrow.end_zone??'?'}`;
  group.add(arrow);
 }
 return group;
}
// SPDX-License-Identifier: AGPL-3.0-or-later
