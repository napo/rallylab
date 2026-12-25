const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path')
const {select}=require('./selection.js')
const read=name=>JSON.parse(fs.readFileSync(path.resolve(__dirname,name),'utf8'))
const config=read(process.argv[2]||'config.json')
const frames=read('inputs.json').map(({passes,...meta})=>({...meta,
  variants:Object.fromEntries(Object.keys(passes).map(p=>[p,select({passes,...meta},p,config)]))}))
const codeSHA256=crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,'selection.js'))).digest('hex')
fs.writeFileSync(path.resolve(__dirname,process.argv[3]||'audit.json'),JSON.stringify({config,codeSHA256,frames},null,2))
