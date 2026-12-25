#!/usr/bin/env node
// Convert between RallyLab detections and vball-external-2 JSON.
//   node scripts/vball-external.mjs to-vball <rallylab.json> <out.json> [--project project.json] [--evidence review.json] [--net-height 2.24]
//   node scripts/vball-external.mjs from-vball <external.json> <out.json> [--from-ms 0] [--to-ms 60000] [--video-size bytes] [--video-name name]
import {readFile, writeFile} from 'node:fs/promises';
import {rallylabToVball, vballToRallylab} from '../web/vball-external.mjs';

const [command, input, output, ...rest] = process.argv.slice(2);
const flag = name => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : undefined; };
if (!['to-vball', 'from-vball'].includes(command) || !input || !output) {
  console.error('Usage: vball-external.mjs to-vball|from-vball <input.json> <output.json> [options]');
  process.exit(2);
}
const read = async path => JSON.parse(await readFile(path, 'utf8'));
let result;
if (command === 'to-vball') {
  result = rallylabToVball(await read(input), {
    project: flag('--project') ? await read(flag('--project')) : undefined,
    evidence: flag('--evidence') ? await read(flag('--evidence')) : undefined,
    netHeightM: flag('--net-height') ? Number(flag('--net-height')) : undefined,
  });
  console.log(`${result.players.length} player rows, ${result.ball.length} ball sightings, ${result.actions.length} actions, ${result.people?.length || 0} people`);
  for (const note of result._notes) console.log(`note: ${note}`);
} else {
  result = vballToRallylab(await read(input), {
    fromMs: flag('--from-ms') ? Number(flag('--from-ms')) : undefined,
    toMs: flag('--to-ms') ? Number(flag('--to-ms')) : undefined,
    videoSize: flag('--video-size') ? Number(flag('--video-size')) : undefined,
    videoName: flag('--video-name'),
  });
  console.log(`${result.frames.length} frames, ${result.frames.reduce((n, f) => n + f.detections.length, 0)} detections, ${result.athletes.observations.length} proposed bindings`);
  for (const warning of result.warnings) console.log(`warning: ${warning}`);
}
await writeFile(output, JSON.stringify(result, null, 2) + '\n');
console.log(`Wrote ${output}`);
