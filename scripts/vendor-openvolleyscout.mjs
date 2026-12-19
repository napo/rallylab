// SPDX-License-Identifier: AGPL-3.0-or-later
// Rebuild the vendored JavaScript from the pinned upstream TypeScript (Node 24).
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const base=existsSync('web')?'web':'dist';
for(const name of ['serializer','parser','static-rotation-repair']){
 let code=stripTypeScriptTypes(readFileSync(`upstream/openvolleyscout/${name}.ts`,'utf8'),{mode:'strip'});
 code=code.replace("from './static-rotation-repair'","from './static-rotation-repair.mjs'");
 writeFileSync(`${base}/vendor/openvolleyscout/${name}.mjs`,'// SPDX-License-Identifier: AGPL-3.0-or-later\n// OpenVolleyScout, napo/openvolleyscout, commit dbba7efde1890f095664e490bbbb9c3d461d7036.\n// TypeScript types erased only; module extension adjusted for ESM.\n'+code);
}
