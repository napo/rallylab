// Court orientation: which physical end is near / far / left / right in the
// camera image, and which physical half belongs to team A.
//
// Calibration points are normalized image coordinates in COURT order
// [[0,0],[9,0],[9,18],[0,18]]: points[0..1] are the y=0 end line and
// points[2..3] are the y=18 end line. Physical world coordinates are never
// flipped here: orientation only labels the two physical halves ('y0' for
// world y in [0,9), 'y18' for world y in (9,18]) and rotates the map view.

const ENDS=['y0','y18'];
const otherEnd=end=>end==='y0'?'y18':'y0';

function checkPoints(points){
 if(!Array.isArray(points)||points.length!==4||
    points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))
  throw Error('Calibration points must be four finite [x,y] image points in COURT order.');
 return points;
}

function checkPoint(point,name){
 if(!Array.isArray(point)||point.length!==2||!point.every(Number.isFinite))
  throw Error(`${name} must be a finite [x,y] point.`);
 return point;
}

// Accept the serializable snake_case orientation returned by
// resolveCourtOrientation, and tolerate the camelCase proposal spelling.
function orientationField(orientation,snake,camel){
 if(!orientation||typeof orientation!=='object')
  throw Error('Orientation must be an object from resolveCourtOrientation.');
 return orientation[snake]??orientation[camel];
}

function checkEnd(value,name){
 if(!ENDS.includes(value))throw Error(`${name} must be 'y0' or 'y18'.`);
 return value;
}

// Proposal from image geometry alone, to confirm or correct in the wizard:
// the court length axis (end-line centre to end-line centre) running mostly
// vertically in the image means an end view, mostly horizontally a side
// view. The near end is the end line lower in the image (larger image y),
// the left end is the one further left (smaller image x). Exact ties are
// resolved deterministically: a 45-degree axis counts as 'end', and equal
// centre coordinates put 'y0' near / left.
export function courtOrientationProposal(points){
 checkPoints(points);
 const centreY0=[(points[0][0]+points[1][0])/2,(points[0][1]+points[1][1])/2];
 const centreY18=[(points[2][0]+points[3][0])/2,(points[2][1]+points[3][1])/2];
 const dx=centreY18[0]-centreY0[0],dy=centreY18[1]-centreY0[1];
 if(dx===0&&dy===0)
  throw Error('Calibration points are degenerate: the two end lines share a centre.');
 const cameraView=Math.abs(dy)>=Math.abs(dx)?'end':'side';
 const nearPhysicalEnd=centreY0[1]>=centreY18[1]?'y0':'y18';
 const leftPhysicalEnd=centreY0[0]<=centreY18[0]?'y0':'y18';
 // Sidelines: x=0 is corner edge 4-1 (points[3]-points[0]), x=9 is
 // edge 3-2 (points[2]-points[1]). The one lower in the image is the
 // camera-side sideline. For a proper (non-mirrored) corner assignment
 // in a side view, left end y18 implies near sideline x=9 and left end
 // y0 implies near sideline x=0; the opposite pairing means the corner
 // order is mirrored and needs human reconfirmation, never a silent flip.
 const sidelineX0Y=(points[0][1]+points[3][1])/2;
 const sidelineX9Y=(points[1][1]+points[2][1])/2;
 const nearSideline=sidelineX9Y>=sidelineX0Y?'x9':'x0';
 const expectedNearSideline=leftPhysicalEnd==='y18'?'x9':'x0';
 return {
  cameraView,
  nearPhysicalEnd,
  farPhysicalEnd:otherEnd(nearPhysicalEnd),
  leftPhysicalEnd,
  rightPhysicalEnd:otherEnd(leftPhysicalEnd),
  teamAViewHalfDefault:cameraView==='end'?'near':'left',
  nearSideline,
  expectedNearSideline,
  orientationConsistent:cameraView!=='side'||nearSideline===expectedNearSideline,
 };
}

// Resolve the (possibly user-corrected) camera view and team A view half
// into a plain serializable orientation. Defaults come from the proposal:
// cameraView from the image geometry, teamAViewHalf 'near' for an end view
// and 'left' for a side view, source 'proposal'. Valid combinations are
// end + near/far and side + left/right; anything else is an error, never a
// silent reinterpretation.
export function resolveCourtOrientation(points,{cameraView,teamAViewHalf,nearSideline,source='proposal'}={}){
 const proposal=courtOrientationProposal(points);
 const view=cameraView??proposal.cameraView;
 if(view!=='end'&&view!=='side')
  throw Error("cameraView must be 'end' or 'side'.");
 const half=teamAViewHalf??(view==='end'?'near':'left');
 const validHalves=view==='end'?['near','far']:['left','right'];
 if(!validHalves.includes(half))
  throw Error(`teamAViewHalf must be ${validHalves.map(h=>`'${h}'`).join(' or ')} for a '${view}' camera view.`);
 if(typeof source!=='string'||!source.trim())
  throw Error('source must be a non-empty string.');
 const nearSide=nearSideline??proposal.nearSideline;
 if(!['x0','x9'].includes(nearSide))throw Error("nearSideline must be 'x0' or 'x9'.");
 const consistent=view!=='side'||nearSide===proposal.expectedNearSideline;
 const teamAPhysicalHalf={
  near:proposal.nearPhysicalEnd,
  far:proposal.farPhysicalEnd,
  left:proposal.leftPhysicalEnd,
  right:proposal.rightPhysicalEnd,
 }[half];
 return {
  camera_view:view,
  team_a_view_half:half,
  team_a_physical_half:teamAPhysicalHalf,
  team_b_physical_half:otherEnd(teamAPhysicalHalf),
  near_physical_end:proposal.nearPhysicalEnd,
  far_physical_end:proposal.farPhysicalEnd,
  left_physical_end:proposal.leftPhysicalEnd,
  right_physical_end:proposal.rightPhysicalEnd,
  near_sideline:nearSide,
  expected_near_sideline:proposal.expectedNearSideline,
  orientation_consistent:consistent,
  needs_reconfirmation:!consistent,
  source,
 };
}

// Map view transform. This rotates only the drawing, never the stored
// physical coordinates. The map is drawn as the camera sees the court:
// - end view: vertical map (15x24 m), near end at the bottom (180-degree
//   rotation when the near physical end is y18, else 0);
// - side view: horizontal map (24x15 m), court length across the map with
//   the end that is on the left of the photo on the left of the map and
//   the camera-side sideline at the bottom, so corner numbers 1-4 sit in
//   the same relative places as in the photo (90/270-degree rotation).
// The user may override the proposed rotation in 90-degree steps
// (manualRotationDeg): still view-only, a proper rotation, never a
// mirror, and the physical world point of every person is unchanged.
// View coordinates are metres with the origin at the map's top-left
// corner, x to the right and y downwards, so a pixel is origin +
// view * scale. The map covers the court plus 3 m margins: world x in
// [-3,12] and world y in [-3,21]. toView/fromView are exact inverses
// over the whole extent, margins included, and neither mutates input.
export const MAP_ROTATIONS=[0,90,180,270];
export function normalizeMapRotation(deg){
 if(!Number.isFinite(deg)||deg%90!==0)
  throw Error('Map rotation must be a multiple of 90 degrees.');
 return ((deg%360)+360)%360;
}
// Quarter turns of the drawing: +90 turns it counterclockwise on
// screen (the top edge goes to the left), matching rotationDeg 90 for
// napo's side view; -90 turns it clockwise.
export function rotateMapRotation(current,delta){
 return normalizeMapRotation(normalizeMapRotation(current)+delta);
}
function rotationTransform(rotationDeg){
 // u across the court width (world x -3..12), v along its length
 // from the y18 end (world y 21..-3): rotation 0 view is [u,v].
 const horizontal=rotationDeg===90||rotationDeg===270;
 return {widthM:horizontal?24:15,heightM:horizontal?15:24,rotationDeg,
  toView:world=>{
   const [x,y]=checkPoint(world,'world'),u=x+3,v=21-y;
   return rotationDeg===0?[u,v]:rotationDeg===90?[v,u]:
    rotationDeg===180?[15-u,24-v]:[24-v,15-u];
  },
  fromView:view=>{
   const [a,b]=checkPoint(view,'view');
   const [u,v]=rotationDeg===0?[a,b]:rotationDeg===90?[b,a]:
    rotationDeg===180?[15-a,24-b]:[15-b,24-a];
   return [u-3,21-v];
  }};
}
export function proposedMapRotation(orientation){
 const cameraView=orientationField(orientation,'camera_view','cameraView')??'end';
 if(cameraView==='side'){
  const left=checkEnd(orientationField(orientation,'left_physical_end','leftPhysicalEnd'),
   'left_physical_end');
  return left==='y18'?90:270;
 }
 if(cameraView!=='end')throw Error("camera_view must be 'end' or 'side'.");
 const near=checkEnd(orientationField(orientation,'near_physical_end','nearPhysicalEnd'),
  'near_physical_end');
 return near==='y18'?180:0;
}
export function mapViewTransform(orientation,manualRotationDeg=null){
 const proposed=proposedMapRotation(orientation);
 return rotationTransform(manualRotationDeg===null||manualRotationDeg===undefined
  ?proposed:normalizeMapRotation(manualRotationDeg));
}
// Where each team's half sits in the current map view, for legends
// outside the court surface: 'left'/'right' when the halves are side
// by side, 'top'/'bottom' when stacked. Rotating the view updates the
// legend; team identity and physical halves never change.
export function mapTeamPositions(orientation,manualRotationDeg=null){
 const t=mapViewTransform(orientation,manualRotationDeg);
 const teamA=checkEnd(orientationField(orientation,'team_a_physical_half','teamAPhysicalHalf'),
  'team_a_physical_half');
 const centreA=t.toView([4.5,teamA==='y18'?13.5:4.5]);
 const dx=centreA[0]-t.widthM/2,dy=centreA[1]-t.heightM/2;
 const a=Math.abs(dx)>=Math.abs(dy)?(dx<0?'left':'right'):(dy<0?'top':'bottom');
 const b={left:'right',right:'left',top:'bottom',bottom:'top'}[a];
 return {A:a,B:b,rotationDeg:t.rotationDeg};
}

// Which team's half a world point is in, from team A's physical half.
// Returns null on the net line (world y exactly 9) and outside the map
// extent (world x in [-3,12], y in [-3,21]); free-zone points behind an end
// line or beside a sideline still belong to that side's half.
export function halfForWorld(world,orientation){
 const [x,y]=checkPoint(world,'world');
 const teamA=checkEnd(orientationField(orientation,'team_a_physical_half','teamAPhysicalHalf'),
  'team_a_physical_half');
 if(x<-3||x>12||y<-3||y>21||y===9)return null;
 const physicalHalf=y<9?'y0':'y18';
 return physicalHalf===teamA?'A':'B';
}
