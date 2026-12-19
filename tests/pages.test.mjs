import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {checkPages} from '../scripts/check-pages.mjs';
test('all three web views and their modules, JSON and videos resolve under /rallylab/',async()=>{const result=await checkPages('web');assert.equal(result.videos,7);assert.equal(result.pages.length,3);});
test('Pages deploy depends only on the dedicated web build',async()=>{const workflow=await readFile(new URL('../.github/workflows/pages.yml',import.meta.url),'utf8');for(const text of ['branches: [main]','workflow_dispatch:','contents: read','pages: write','id-token: write',"node-version: '24'",'npm ci','npm test','npm run build','actions/configure-pages@v5','actions/upload-pages-artifact@v4','path: dist','needs: build','name: github-pages','actions/deploy-pages@v4'])assert.ok(workflow.includes(text),text);assert.ok(!/desktop|tauri|cargo|workflow_run/.test(workflow));});
