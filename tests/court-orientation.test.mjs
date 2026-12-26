import {test} from 'node:test';
import assert from 'node:assert/strict';
import {courtOrientationProposal,resolveCourtOrientation,mapViewTransform,halfForWorld}
 from '../web/court-orientation.mjs';

// Calibration points are normalized image coordinates in COURT order
// [[0,0],[9,0],[9,18],[0,18]].

// End view from behind the y0 end: y0 line low in the image, y18 high.
const END_NEAR_Y0=[[.15,.85],[.85,.85],[.85,.15],[.15,.15]];
// End view from behind the y18 end: y18 line low, y0 high, x mirrored.
const END_NEAR_Y18=[[.85,.15],[.15,.15],[.15,.85],[.85,.85]];
// Side view: court length across the image, y0 end on the left.
const SIDE_Y0_LEFT=[[.08,.78],[.12,.42],[.88,.34],[.92,.66]];
// Side view the other way round: y18 end on the left.
const SIDE_Y18_LEFT=[[.92,.66],[.88,.34],[.12,.42],[.08,.78]];

test('end view with near y0: proposal, resolution, unrotated map',()=>{
 const proposal=courtOrientationProposal(END_NEAR_Y0);
 assert.deepEqual(proposal,{
  cameraView:'end',nearPhysicalEnd:'y0',farPhysicalEnd:'y18',
  leftPhysicalEnd:'y0',rightPhysicalEnd:'y18',teamAViewHalfDefault:'near',nearSideline:'x9',expectedNearSideline:'x0',orientationConsistent:true,
 });
 const orientation=resolveCourtOrientation(END_NEAR_Y0,{source:'human'});
 assert.deepEqual(orientation,{
  camera_view:'end',team_a_view_half:'near',
  team_a_physical_half:'y0',team_b_physical_half:'y18',
  near_physical_end:'y0',far_physical_end:'y18',
  left_physical_end:'y0',right_physical_end:'y18',near_sideline:'x9',expected_near_sideline:'x0',orientation_consistent:true,needs_reconfirmation:false,source:'human',
 });
 // Serializable as-is, no functions or class instances.
 assert.deepEqual(JSON.parse(JSON.stringify(orientation)),orientation);

 const map=mapViewTransform(orientation);
 assert.equal(map.widthM,15);
 assert.equal(map.heightM,24);
 assert.equal(map.rotationDeg,0);
 // Near end (y0) at the bottom of the map, far end (y18) at the top.
 assert.deepEqual(map.toView([4.5,0]),[7.5,21]);
 assert.deepEqual(map.toView([4.5,18]),[7.5,3]);
 // Margins included: world [-3,12] x [-3,21] fills the whole map.
 assert.deepEqual(map.toView([-3,-3]),[0,24]);
 assert.deepEqual(map.toView([12,21]),[15,0]);
 for(const world of [[-3,-3],[12,-3],[12,21],[-3,21],[0,0],[9,18],[4.5,9],[1.25,17.5]])
  assert.deepEqual(map.fromView(map.toView(world)),world);

 assert.equal(halfForWorld([4.5,4.5],orientation),'A');
 assert.equal(halfForWorld([4.5,13.5],orientation),'B');
 assert.equal(halfForWorld([4.5,-2],orientation),'A'); // serving free zone
 assert.equal(halfForWorld([4.5,9],orientation),null); // on the net line
 assert.equal(halfForWorld([4.5,22],orientation),null); // outside the map
 assert.equal(halfForWorld([-4,4.5],orientation),null);
});

test('end view with near y18: R1 world unchanged, map pixel rotated 180',()=>{
 const proposal=courtOrientationProposal(END_NEAR_Y18);
 assert.equal(proposal.cameraView,'end');
 assert.equal(proposal.nearPhysicalEnd,'y18');
 assert.equal(proposal.farPhysicalEnd,'y0');
 assert.equal(proposal.teamAViewHalfDefault,'near');

 const orientation=resolveCourtOrientation(END_NEAR_Y18,{teamAViewHalf:'near'});
 assert.equal(orientation.team_a_physical_half,'y18');
 assert.equal(orientation.team_b_physical_half,'y0');
 assert.equal(orientation.source,'proposal');

 // A player at R1 of the y0 half keeps the same physical world point;
 // only the map drawing rotates.
 const r1=[7.5,1.5];
 const unrotated=mapViewTransform(resolveCourtOrientation(END_NEAR_Y0,{}));
 const rotated=mapViewTransform(orientation);
 assert.equal(rotated.rotationDeg,180);
 assert.deepEqual(unrotated.toView(r1),[10.5,19.5]);
 assert.deepEqual(rotated.toView(r1),[4.5,4.5]);
 assert.deepEqual(r1,[7.5,1.5]); // input never mutated
 // At 10 px per metre the pixel is the exact 180-degree rotation inside
 // the 150x240 map.
 const scale=10,px=view=>view.map(v=>v*scale);
 assert.deepEqual(px(rotated.toView(r1)),
  [150-px(unrotated.toView(r1))[0],240-px(unrotated.toView(r1))[1]]);
 // Near end (y18) at the bottom of the rotated map, margins included.
 assert.deepEqual(rotated.toView([4.5,18]),[7.5,21]);
 assert.deepEqual(rotated.toView([4.5,0]),[7.5,3]);
 assert.deepEqual(rotated.toView([-3,-3]),[15,0]);
 assert.deepEqual(rotated.toView([12,21]),[0,24]);
 for(const world of [[-3,-3],[12,-3],[12,21],[-3,21],[0,0],[9,18],[7.5,1.5],[1.25,17.5]]){
  assert.deepEqual(rotated.fromView(rotated.toView(world)),world);
  const view=rotated.toView(world);
  assert.deepEqual(rotated.toView(rotated.fromView(view)),view);
 }
 // Rotation is not a mirror: both axes flip together.
 assert.deepEqual(rotated.toView([0,0]),[12,3]);
 assert.deepEqual(rotated.toView([9,18]),[3,21]);

 assert.equal(halfForWorld(r1,orientation),'B'); // y0 half is team B here
 assert.equal(halfForWorld([4.5,13.5],orientation),'A');
});

test('side view: team A on the left or on the right',()=>{
 const proposal=courtOrientationProposal(SIDE_Y0_LEFT);
 assert.deepEqual(proposal,{
  cameraView:'side',nearPhysicalEnd:'y0',farPhysicalEnd:'y18',
  leftPhysicalEnd:'y0',rightPhysicalEnd:'y18',teamAViewHalfDefault:'left',nearSideline:'x0',expectedNearSideline:'x0',orientationConsistent:true,
 });

 const left=resolveCourtOrientation(SIDE_Y0_LEFT,{});
 assert.equal(left.camera_view,'side');
 assert.equal(left.team_a_view_half,'left'); // side default
 assert.equal(left.team_a_physical_half,'y0');
 assert.equal(left.team_b_physical_half,'y18');
 assert.equal(halfForWorld([4.5,4.5],left),'A');
 assert.equal(halfForWorld([4.5,13.5],left),'B');

 const right=resolveCourtOrientation(SIDE_Y0_LEFT,{teamAViewHalf:'right'});
 assert.equal(right.team_a_physical_half,'y18');
 assert.equal(right.team_b_physical_half,'y0');
 assert.equal(halfForWorld([4.5,4.5],right),'B');
 assert.equal(halfForWorld([4.5,13.5],right),'A');

 // Mirrored side view: the y18 end is the one on the left of the image.
 const mirrored=courtOrientationProposal(SIDE_Y18_LEFT);
 assert.equal(mirrored.cameraView,'side');
 assert.equal(mirrored.leftPhysicalEnd,'y18');
 assert.equal(mirrored.rightPhysicalEnd,'y0');
 const mirroredLeft=resolveCourtOrientation(SIDE_Y18_LEFT,{teamAViewHalf:'left'});
 assert.equal(mirroredLeft.team_a_physical_half,'y18');
});

test('invalid points, views, halves and orientations are refused',()=>{
 assert.throws(()=>courtOrientationProposal(null),/four finite/);
 assert.throws(()=>courtOrientationProposal([[0,0],[1,0],[1,1]]),/four finite/);
 assert.throws(()=>courtOrientationProposal([[0,0],[1,0],[1,1],[0,Number.NaN]]),/four finite/);
 // Both end lines share a centre: no length axis to read.
 assert.throws(()=>courtOrientationProposal([[.2,.5],[.8,.5],[.8,.5],[.2,.5]]),/degenerate/);

 assert.throws(()=>resolveCourtOrientation(END_NEAR_Y0,{cameraView:'diagonal'}),/cameraView/);
 assert.throws(()=>resolveCourtOrientation(END_NEAR_Y0,{cameraView:'end',teamAViewHalf:'left'}),
  /teamAViewHalf/);
 assert.throws(()=>resolveCourtOrientation(END_NEAR_Y0,{cameraView:'end',teamAViewHalf:'right'}),
  /teamAViewHalf/);
 assert.throws(()=>resolveCourtOrientation(SIDE_Y0_LEFT,{cameraView:'side',teamAViewHalf:'near'}),
  /teamAViewHalf/);
 assert.throws(()=>resolveCourtOrientation(SIDE_Y0_LEFT,{cameraView:'side',teamAViewHalf:'far'}),
  /teamAViewHalf/);
 assert.throws(()=>resolveCourtOrientation(END_NEAR_Y0,{teamAViewHalf:'middle'}),/teamAViewHalf/);
 assert.throws(()=>resolveCourtOrientation(END_NEAR_Y0,{source:''}),/source/);
 assert.throws(()=>resolveCourtOrientation(END_NEAR_Y0,{source:42}),/source/);

 assert.throws(()=>mapViewTransform(null),/Orientation/);
 assert.throws(()=>mapViewTransform({near_physical_end:'y9'}),/near_physical_end/);
 const map=mapViewTransform(resolveCourtOrientation(END_NEAR_Y0,{}));
 assert.throws(()=>map.toView([1]),/world/);
 assert.throws(()=>map.fromView('x'),/view/);

 const orientation=resolveCourtOrientation(END_NEAR_Y0,{});
 assert.throws(()=>halfForWorld([4.5],orientation),/world/);
 assert.throws(()=>halfForWorld([4.5,4.5],{team_a_physical_half:'near'}),
  /team_a_physical_half/);
});

test('changing team A half keeps identity and world, only the half flips',()=>{
 const person={id:'person-1',world:[7.5,1.5]};
 const snapshot=JSON.parse(JSON.stringify(person));

 const near=resolveCourtOrientation(END_NEAR_Y0,{teamAViewHalf:'near',source:'human'});
 const far=resolveCourtOrientation(END_NEAR_Y0,{teamAViewHalf:'far',source:'human'});
 assert.equal(near.team_a_physical_half,'y0');
 assert.equal(far.team_a_physical_half,'y18');
 assert.equal(far.team_b_physical_half,'y0');
 // Camera geometry is untouched by the team choice.
 for(const key of ['camera_view','near_physical_end','far_physical_end',
                   'left_physical_end','right_physical_end'])
  assert.equal(far[key],near[key],key);
 // The map rotation depends on the near end, not on team A.
 assert.equal(mapViewTransform(far).rotationDeg,mapViewTransform(near).rotationDeg);
 assert.deepEqual(mapViewTransform(far).toView(person.world),
  mapViewTransform(near).toView(person.world));

 assert.equal(halfForWorld(person.world,near),'A');
 assert.equal(halfForWorld(person.world,far),'B');
 assert.deepEqual(person,snapshot); // identity and world point unchanged
});

test('side view map is horizontal, corners where the photo puts them',()=>{
 // Napo's side view: y18 end on the left of the photo, A initially left.
 const orientation=resolveCourtOrientation(SIDE_Y18_LEFT,{teamAViewHalf:'left'});
 const map=mapViewTransform(orientation);
 assert.equal(map.widthM,24);assert.equal(map.heightM,15);
 assert.equal(map.rotationDeg,90);
 // Corner numbers 1-4 in the same relative places as the photo:
 // 1 top-right, 2 bottom-right, 3 bottom-left, 4 top-left.
 assert.deepEqual(map.toView([0,0]),[21,3]);
 assert.deepEqual(map.toView([9,0]),[21,12]);
 assert.deepEqual(map.toView([9,18]),[3,12]);
 assert.deepEqual(map.toView([0,18]),[3,3]);
 // Team A half (y18) on the left of the map, B (y0) on the right.
 assert.ok(map.toView([4.5,13.5])[0]<12);
 assert.ok(map.toView([4.5,4.5])[0]>12);
 assert.equal(halfForWorld([4.5,13.5],orientation),'A');
 // R1 physical world unchanged; only its map drawing moves.
 const r1=[7.5,13.5];
 assert.deepEqual(map.fromView(map.toView(r1)),r1);
 assert.deepEqual(r1,[7.5,13.5]);
 for(const world of [[-3,-3],[12,-3],[12,21],[-3,21],[0,0],[9,18],[4.5,9]])
  assert.deepEqual(map.fromView(map.toView(world)),world);
 // Margins fill the whole horizontal map.
 assert.deepEqual(map.toView([-3,21]),[0,0]);
 assert.deepEqual(map.toView([12,-3]),[24,15]);

 // Opposite side view: y0 end left in photo, map rotated the other way,
 // corners 1 bottom-left, 2 top-left, 3 top-right, 4 bottom-right.
 const other=mapViewTransform(resolveCourtOrientation(SIDE_Y0_LEFT,{}));
 assert.equal(other.widthM,24);assert.equal(other.heightM,15);
 assert.equal(other.rotationDeg,270);
 assert.deepEqual(other.toView([0,0]),[3,12]);
 assert.deepEqual(other.toView([9,0]),[3,3]);
 assert.deepEqual(other.toView([9,18]),[21,3]);
 assert.deepEqual(other.toView([0,18]),[21,12]);
 for(const world of [[-3,-3],[12,21],[0,0],[9,18]])
  assert.deepEqual(other.fromView(other.toView(world)),world);

 // Changing team A half never rotates the map or moves a world point.
 const aRight=resolveCourtOrientation(SIDE_Y18_LEFT,{teamAViewHalf:'right'});
 assert.deepEqual(mapViewTransform(aRight).toView(r1),map.toView(r1));
 assert.equal(halfForWorld(r1,aRight),'B');
});

test('near sideline: screenshot geometry 3-2 lower is consistent, opposite choice flags reconfirmation',()=>{
 // napo screenshot corners approx: 1 right, 2 bottom, 3 left, 4 centre-top
 const shot=[[.83,.64],[.58,.71],[.22,.61],[.42,.58]];
 const proposal=courtOrientationProposal(shot);
 assert.equal(proposal.cameraView,'side');
 assert.equal(proposal.leftPhysicalEnd,'y18');
 assert.equal(proposal.nearSideline,'x9'); // edge 3-2 lower in photo
 assert.equal(proposal.orientationConsistent,true);
 const ok=resolveCourtOrientation(shot,{cameraView:'side',teamAViewHalf:'left',nearSideline:'x9',source:'human'});
 assert.equal(ok.needs_reconfirmation,false);
 const map=mapViewTransform(ok);
 // 4-1 far sideline on top, 3-2 near sideline at bottom of map
 assert.ok(map.toView([0,9])[1]<map.toView([9,9])[1]);
 const bad=resolveCourtOrientation(shot,{cameraView:'side',teamAViewHalf:'left',nearSideline:'x0',source:'human'});
 assert.equal(bad.orientation_consistent,false);
 assert.equal(bad.needs_reconfirmation,true);
 // inverse click transform exact with zoom-independent view coords
 for(const w of [[0,0],[9,0],[9,18],[0,18],[4.5,9]])assert.deepEqual(map.fromView(map.toView(w)),w);
});

test('manual map rotation: four quarter turns, view only, legend follows',async()=>{
 const {rotateMapRotation,normalizeMapRotation,mapTeamPositions,proposedMapRotation}=
  await import('../web/court-orientation.mjs');
 const orientation=resolveCourtOrientation(SIDE_Y18_LEFT,{teamAViewHalf:'left'});
 assert.equal(proposedMapRotation(orientation),90);
 const person={id:'R1',world:[7.5,13.5]},snapshot=structuredClone(person);
 const orientationSnapshot=structuredClone(orientation);
 let rotation=proposedMapRotation(orientation);
 const seen=[rotation];
 for(let i=0;i<4;i++){rotation=rotateMapRotation(rotation,90);seen.push(rotation);}
 assert.deepEqual(seen,[90,180,270,0,90]); // four turns: initial view
 assert.equal(rotateMapRotation(90,-90),0);
 assert.equal(normalizeMapRotation(-90),270);
 assert.throws(()=>normalizeMapRotation(45),/multiple of 90/);
 assert.throws(()=>mapViewTransform(orientation,45),/multiple of 90/);
 const positions={0:['top','bottom'],90:['left','right'],180:['bottom','top'],270:['right','left']};
 for(const deg of [0,90,180,270]){
  const map=mapViewTransform(orientation,deg);
  assert.equal(map.rotationDeg,deg);
  assert.equal(map.widthM,deg%180?24:15);
  assert.equal(map.heightM,deg%180?15:24);
  // Same physical point selectable: click inverse exact at every turn.
  for(const world of [[-3,-3],[12,21],[0,0],[9,0],[9,18],[0,18],person.world,[4.5,9]]){
   assert.deepEqual(map.fromView(map.toView(world)),world);
   const view=map.toView(world);
   assert.deepEqual(map.toView(map.fromView(view)),view);
  }
  const pos=mapTeamPositions(orientation,deg);
  assert.deepEqual([pos.A,pos.B],positions[deg]);
  // Corner numbers rotate with the court, never mirror.
  const corners=[[0,0],[9,0],[9,18],[0,18]].map(c=>map.toView(c));
  assert.equal(new Set(corners.map(c=>c.join(','))).size,4);
 }
 // Reset = no manual override: back to the camera proposal.
 assert.deepEqual(mapViewTransform(orientation,null).toView(person.world),
  mapViewTransform(orientation,90).toView(person.world));
 assert.deepEqual(person,snapshot);
 assert.deepEqual(orientation,orientationSnapshot);
 assert.equal(halfForWorld(person.world,orientation),'A');
});
