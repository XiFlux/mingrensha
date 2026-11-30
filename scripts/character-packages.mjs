import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {dirname,join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const check=process.argv.includes('--check');
const sha=b=>createHash('sha256').update(b).digest('hex');
const json=b=>JSON.parse(b.toString('utf8'));
function put(path,data){
 const target=join(root,path),bytes=Buffer.from(data);
 if(check){if(!existsSync(target)||!readFileSync(target).equals(bytes))throw new Error(`Generated content is stale: ${path}`);}
 else {mkdirSync(dirname(target),{recursive:true});writeFileSync(target,bytes);}
}
const crcTable=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(bytes){let n=0xffffffff;for(const b of bytes)n=crcTable[(n^b)&255]^(n>>>8);return(n^0xffffffff)>>>0;}
// Deterministic, bounded build-time ZIP writer. Runtime uploads use the Go validator.
export function zip(entries){
 const local=[],central=[];let offset=0;
 for(const [name,input] of [...entries].sort(([a],[b])=>a<b?-1:a>b?1:0)){
  const filename=Buffer.from(name),data=Buffer.from(input),body=data,crc=crc32(data);
  // Store already compressed artwork verbatim. ZIP bytes do not depend on the
  // build host's zlib version, timestamps, permissions or directory order.
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(0x800,6);h.writeUInt16LE(33,12);h.writeUInt32LE(crc,14);h.writeUInt32LE(body.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(filename.length,26);
  local.push(h,filename,body);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt16LE(33,14);c.writeUInt32LE(crc,16);c.writeUInt32LE(body.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(filename.length,28);c.writeUInt32LE(offset,42);central.push(c,filename);offset+=h.length+filename.length+body.length;
 }
 const cd=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...local,cd,end]);
}
function walk(dir){return readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:1).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):[join(dir,e.name)]);}
const ids=json(readFileSync(join(root,'content/characters/index.json'))),characters=[],collection=[],packages=[];
if(new Set(ids).size!==ids.length)throw new Error('Duplicate built-in character ID');
for(const id of ids){
 if(!/^[a-z][a-z0-9_]{0,63}$/.test(id))throw new Error('Invalid built-in ID');
 const dir=join(root,'content/characters',id),files=walk(dir).filter(p=>relative(dir,p).replaceAll('\\','/')!=='checksums.sha256');
 const entries=files.map(p=>[relative(dir,p).replaceAll('\\','/'),readFileSync(p)]),map=new Map(entries);
 const manifest=json(map.get('manifest.json')),character=json(map.get('character.json'));
 if(manifest.formatVersion!==1||manifest.characterId!==id||character.id!==id||manifest.entry!=='character.json')throw new Error(`Invalid manifest: ${id}`);
 const modes=json(map.get('modes.json')),presentation=json(map.get('presentation.json'));
 const skills=entries.filter(([name])=>/^skills\/[a-z][a-z0-9_]*\.json$/.test(name)).map(([,data])=>json(data));
 // Keep skill order explicit: runtime and dossier presentation must not drift with directory sorting.
 const order=manifest.skillOrder??skills.map(s=>s.id);if(order.length!==skills.length||new Set(order).size!==skills.length)throw new Error(`Invalid skill order: ${id}`);
 const ordered=order.map(key=>{const s=skills.find(s=>s.id===key);if(!s)throw new Error(`Missing skill: ${key}`);return s;});
 const sum=entries.map(([name,data])=>`${sha(data)}  ${name}`).join('\n')+'\n';put(`content/characters/${id}/checksums.sha256`,sum);entries.push(['checksums.sha256',Buffer.from(sum)]);
 const packed=zip(entries),checksum=sha(packed),filename=`${manifest.packageId}-${manifest.version}.mrs-character.zip`;
 put(`output/character-packages/${filename}`,packed);collection.push([filename,packed]);packages.push({id:manifest.packageId,version:manifest.version,characterId:id,filename,sha256:checksum});
 for(const [path,data] of entries)if(path.startsWith('assets/'))put(`public/${path}`,data);
 characters.push({...character,skills:ordered,modeProfiles:modes,presentation,packageRef:{id:manifest.packageId,version:manifest.version,checksum}});
}
const index=JSON.stringify({formatVersion:1,packages},null,2)+'\n';collection.push(['collection.json',Buffer.from(index)]);
put('output/character-packages/collection.json',index);
put('output/character-packages/builtin-characters.mrs-collection.zip',zip(collection));
put('src/content/generated-characters.json',JSON.stringify({formatVersion:1,characters},null,2)+'\n');
if(check){
 const {id,...definitions}=json(readFileSync(join(root,'backend/seed/catalog.json')));
 const seedChecksums=new Map(definitions.characters.map(c=>[c.id,c.packageRef?.checksum]));
 const packagesMatch=definitions.characters.length===characters.length &&
  characters.every(c=>seedChecksums.get(c.id)===c.packageRef.checksum);
 if(!packagesMatch || id!==`baseline-${sha(JSON.stringify(definitions)).slice(0,16)}`){
  throw new Error('Seed catalog is stale. Run npm run export:backend after updating character packages.');
 }
}
console.log(JSON.stringify({check,characters:characters.length,individualPackages:packages.length,collection:'output/character-packages/builtin-characters.mrs-collection.zip'}));
