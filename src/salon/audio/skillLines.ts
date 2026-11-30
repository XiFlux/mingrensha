import { packageCharacter, currentCatalog, catalogRevision } from '../packages/catalog';
import type { SkillVoiceKey } from '../game/types';

export interface Recording {
  character:string; name:string;
  lines:{key:SkillVoiceKey;text:string;form?:string;level?:number}[];
}
let version=-1;
const groups=new Map<string,Recording>();
export function recordingFor(characterId:string,skill:string) {
  if(version!==catalogRevision()){
    groups.clear();version=catalogRevision();
    for(const c of currentCatalog().characters)for(const line of c.voices??[]){
      const id=c.id+'/'+line.skill;
      const group=groups.get(id)??{character:c.id,name:c.skills?.find(s=>s.id===line.skill)?.name??(line.skill==='death'?'阵亡':line.skill),lines:[]};
      group.lines.push({key:`${c.id}/${line.id}`,text:line.text,form:line.form,level:line.level});
      groups.set(id,group);
    }
  }
  return groups.get(characterId+'/'+skill);
}
export function pickVoice(characterId:string,skill:string,form:string,serial:number, level?:number) {
  const c=packageCharacter(characterId);
  const lines=c?.voices?.filter(v=>v.skill===skill && (v.level==null||level==null||v.level===level) && (!v.form || v.form===form || (level!=null && v.level===level)))??[];
  const match=lines.filter(v=>level!=null?v.level===level:v.form===form);
  const choices=match.length?match:lines;
  const line=choices[serial%choices.length];
  return line?`${characterId}/${line.id}` as SkillVoiceKey:undefined;
}
