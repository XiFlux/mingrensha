import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import '@fontsource/noto-serif-sc/900.css';
import '@fontsource/noto-serif-sc/600.css';
import '@fontsource/noto-sans-sc/500.css';
import {SkillCutinLayer,type Cutin,CUTIN_MS} from '../../src/ui/SkillCutin';
import '../../src/styles/tokens.css';
import '../../src/styles/app.css';
const kind=new URLSearchParams(location.search).get('kind')==='huidi'?'huidi':'fenggong';
function Preview(){
 const [cutin,setCutin]=useState<Cutin|null>(null);
 return <><div style={{position:'fixed',inset:0,background:"linear-gradient(#03080588,#03080544),url('/assets/ui/codex/study-backdrop-v1.webp') center/cover"}}/>
 <button style={{position:'absolute',right:20,top:20,padding:15,visibility:cutin?'hidden':'visible'}} onClick={()=>{setCutin({key:Date.now(),kind,charId:kind==='huidi'?'jiang':'lanping'});setTimeout(()=>setCutin(null),CUTIN_MS);}}>播放三秒演出</button><SkillCutinLayer cutin={cutin}/></>;
}
createRoot(document.getElementById('fx-root')!).render(<Preview/>);
