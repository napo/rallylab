import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {checkPages} from '../scripts/check-pages.mjs';
test('real root entry is Home and views/modules/JSON/videos resolve under /rallylab/',async()=>{const result=await checkPages('web');assert.equal(result.videos,7);assert.equal(result.entry,'root-home');assert.deepEqual(result.pages,['','index.html','tracking.html','replay.html']);});
test('Pages deploy depends only on the dedicated web build',async()=>{const workflow=await readFile(new URL('../.github/workflows/pages.yml',import.meta.url),'utf8');for(const text of ['branches: [main]','workflow_dispatch:','contents: read','pages: write','id-token: write',"node-version: '24'",'npm ci','npm test','npm run build','actions/configure-pages@v5','actions/upload-pages-artifact@v4','path: dist','needs: build','name: github-pages','actions/deploy-pages@v4'])assert.ok(workflow.includes(text),text);assert.ok(!/desktop|tauri|cargo|workflow_run/.test(workflow));});
