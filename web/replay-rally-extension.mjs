// Extension layer for the existing manual 3D replay. It never replaces the
// pilot scene: reviewed rally markers are added only when explicitly requested.
export function validateRallyExtension(data){
 if(data?.schema!=='rallylab-replay-rally-extension/1')throw Error('Estensione 3D non valida.');
 for(const c of data.contacts||[]){
  if(c.review_state!=='confirmed'||c.contact_status!=='confirmed')throw Error('Solo contatti confermati possono entrare nel 3D.');
  if(!Array.isArray(c.position)||c.position.length!==3||c.position.some(v=>!Number.isFinite(v)))throw Error('Posizione contatto 3D non valida.');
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
 return group;
}
// SPDX-License-Identifier: AGPL-3.0-or-later
