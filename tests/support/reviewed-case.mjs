import {readFile} from 'node:fs/promises';
import {initializeReview} from '../../web/tracking.mjs';
import {classifyPerson,confirmPerson} from '../../web/review-wizard.mjs';

// Small, reproducible regression scenario matching the reported saved-work conflict.
// The user's actual export stays outside the repository and can be supplied via env.
export async function reviewedCase(){
 const a=initializeReview(JSON.parse(await readFile(new URL('../../web/examples/reference/sample.json',import.meta.url))));
 const numbers={near:[68,17,8,2,15,24],far:[13,9,8,6,3,10]};
 for(const p of a.athletes.players)p.jersey=p.starter_jersey=numbers[p.team][p.rotation_slot-1];
 classifyPerson(a,0,1,'outside');classifyPerson(a,0,2,'outside');
 confirmPerson(a,0,3,'near-1',[135,116,112]);confirmPerson(a,0,4,'near-6',[51,37,39]);confirmPerson(a,0,5,'near-4',[84,74,83]);
 classifyPerson(a,0,6,'near');return a;
}
