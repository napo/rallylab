import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initializeReview} from '../web/tracking.mjs';
import {ensureAthletes, bindAthlete} from '../web/athletes.mjs';
import {homography} from '../web/project.mjs';
import {rallylabToVball, vballToRallylab, validateVball} from '../web/vball-external.mjs';

const box = [.1,.1,.2,.4], other = [.7,.1,.8,.4];
function sample() {
  const a = initializeReview({schema:'rallylab-detections/1',video_name:'match.mp4',video_size:123,width:1920,height:1080,start:132,end:134,fps:2,
    frames:[{t:132,detections:[{track_id:1,bbox:box,class_id:0,confidence:.9},{track_id:2,bbox:other,class_id:0,confidence:.8},{track_id:3,bbox:[.49,.49,.51,.51],class_id:32,confidence:.5}]},
            {t:132.5,detections:[{track_id:1,bbox:box,class_id:0,confidence:.9}]}]});
  const r = ensureAthletes(a);
  r.players[0].jersey = 7; r.players[0].starter_jersey = 7;
  r.calibration = homography([[0,1],[1,1],[.8,0],[.2,0]]);
  bindAthlete(a, 0, 'near-1', 1);
  return a;
}

test('export keeps bound identities, leaves unassigned detections anonymous, centres the ball', () => {
  const x = rallylabToVball(sample(), {netHeightM: 2.24,
    evidence: [{t:132.2,action:'spike',team:'near',jersey:7,contact_status:'confirmed',action_status:'confirmed'},
               {t:132.3,action:'dig',team:'far',jersey:null,contact_status:'uncertain',action_status:'confirmed'}]});
  validateVball(x);
  assert.equal(x.format, 'vball-external-2');
  assert.equal(x.people.length, 12);
  assert.deepEqual(x.people[0], {id:1,name:'near #7',team:1,source:'manual'});
  const bound = x.players.find(p => p.id === 1);
  assert.equal(bound.t_ms, 132000);
  assert.ok(Array.isArray(bound.at_m));
  assert.equal(x.players.filter(p => p.id === undefined).length, 2);
  assert.deepEqual(x.ball, [{t_ms:132000,x:.5,y:.5}]);
  assert.deepEqual(x.actions, [{t_ms:132200,action:'attack',source:'manual',player:1}]);
  assert.deepEqual(Object.keys(x.court.points).sort(), ['far_left','far_right','near_left','near_right']);
  assert.ok(Math.abs(x.court.points.near_left[0] - 0) < 1e-9);
});

test('bundled example exports without inventing identities', async () => {
  const example = JSON.parse(await readFile(new URL('../web/examples/detections-132-134.json', import.meta.url)));
  const x = rallylabToVball(example);
  validateVball(x);
  assert.equal(x.people, undefined);
  assert.ok(x.players.length > 0 && x.players.every(p => p.id === undefined));
  assert.ok(x._notes.some(n => n.includes('without an id')));
});

test('import builds a reviewable RallyLab analysis and preserves what it cannot represent', () => {
  const external = {format:'vball-external-2',video:'match.mp4',tool:'vball test',picture:{width:1920,height:1080,fps:60},
    court:{net_height_m:2.24,points:{near_left:[.1,.9],near_right:[.9,.9],far_right:[.7,.1],far_left:[.3,.1]}},
    people:[{id:5,name:'Ada',team:1},{id:9,name:'Bea',team:2}],
    players:[{t_ms:1000,id:5,box,at_m:[1,2]},{t_ms:1000,id:9,box:other},{t_ms:1083,id:5,box},{t_ms:1083,box:other}],
    ball:[{t_ms:1000,x:.5,y:.5,pos_m:[4.5,9,2.5]}],
    rallies:[{from_ms:0,to_ms:2000,served:1,won:2,confidence:.9,source:'model'}],
    actions:[{t_ms:1000,action:'attack',player:5,confidence:.8,source:'model'}]};
  const a = vballToRallylab(external, {videoSize: 456});
  assert.equal(a.frames.length, 2);
  assert.equal(a.frames[0].detections.filter(d => d.class_id === 32).length, 1);
  assert.equal(a.athletes.observations.length, 3);
  assert.ok(a.athletes.observations.every(o => o.source === 'iou_proposal'));
  assert.ok(Array.isArray(a.athletes.calibration));
  assert.equal(a.identities[5].name, 'Ada');
  assert.equal(a.external_import.rallies.length, 1);
  assert.equal(a.external_import.actions[0].action, 'attack');
  assert.doesNotThrow(() => initializeReview(JSON.parse(JSON.stringify(a))));
});

test('round trip preserves bound boxes and times', () => {
  const x = rallylabToVball(sample());
  const a = vballToRallylab(x, {videoSize: 123});
  const bound = a.athletes.observations.find(o => o.athlete_id === 'near-1');
  assert.deepEqual(bound.bbox, box);
  assert.equal(a.frames[bound.frame].t, 132);
});

test('import refuses more than 4000 sampled frames and says how to select an interval', () => {
  const players = Array.from({length: 4001}, (_, i) => ({t_ms: i * 100, id: 1, box}));
  assert.throws(() => vballToRallylab({format:'vball-external-2',people:[{id:1,team:1}],players}), /4000/);
  const a = vballToRallylab({format:'vball-external-2',people:[{id:1,team:1}],players}, {fromMs: 0, toMs: 60000});
  assert.equal(a.frames.length, 600);
});

test('invalid external files are rejected with the offending field', () => {
  assert.throws(() => validateVball({format:'nope'}), /format/);
  assert.throws(() => vballToRallylab({format:'vball-external-2',players:[{t_ms:0,box:[0,0,2,1]}]}), /box/);
});
