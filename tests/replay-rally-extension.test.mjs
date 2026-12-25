import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {validateRallyExtension} from '../web/replay-rally-extension.mjs';
test('3D extension reuses existing replay and only confirmed contacts',()=>{
 const data=JSON.parse(fs.readFileSync(new URL('../web/examples/part02-rally-3d-extension.json',import.meta.url)));
 assert.equal(validateRallyExtension(data).contacts.length,4);
 assert.ok(data.contacts.every(c=>c.jersey===null&&c.athlete_id===null));
 assert.throws(()=>validateRallyExtension({...data,contacts:[{...data.contacts[0],review_state:'proposed'}]}),/Solo contatti confermati/);
 const app=fs.readFileSync(new URL('../web/app.mjs',import.meta.url),'utf8');
 assert.match(app,/rally.*part02-test/);assert.match(app,/addRallyExtension\(T,scene/);
});
