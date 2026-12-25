import {createHash,randomUUID} from 'node:crypto';
import {readFile,mkdir,writeFile,rename,rm} from 'node:fs/promises';
import path from 'node:path';
const digest=value=>createHash('sha256').update(value).digest('hex');
export const inferenceKey=inputs=>digest(JSON.stringify(inputs));
// Only immutable inference results belong here. References and metrics are reevaluated.
export async function cachedInference(directory,key,produce){
 if(!/^[a-f0-9]{64}$/.test(key))throw Error('Invalid inference cache key');
 const filename=path.join(directory,key+'.json');
 try {
  const entry=JSON.parse(await readFile(filename,'utf8'));
  if(entry.schema!=='rallylab-inference-cache/1'||entry.key!==key||digest(JSON.stringify(entry.result))!==entry.sha256)throw Error('Inference cache integrity check failed: '+filename);
  return {result:entry.result,hit:true};
 }catch(error){if(error.code!=='ENOENT')throw error;}
 const result=await produce(),entry={schema:'rallylab-inference-cache/1',key,sha256:digest(JSON.stringify(result)),result};
 await mkdir(directory,{recursive:true});const tmp=filename+'.'+randomUUID()+'.tmp';
 try{await writeFile(tmp,JSON.stringify(entry));await rename(tmp,filename);}finally{await rm(tmp,{force:true});}
 return {result,hit:false};
}
