import {spawnSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
mkdirSync('public/assets/skill-fx',{recursive:true});
// 抠绿后将全透明像素的 RGB 清零，避免 VP9 色度采样把绿幕渗进泡沫边缘。
const rgb='geq='+[
 "r='if(lt(alpha(X,Y),16),0,r(X,Y))'",
 "g='if(lt(alpha(X,Y),16),0,if(gt(g(X,Y)-max(r(X,Y),b(X,Y)),30),max(r(X,Y),b(X,Y)),g(X,Y)))'",
 "b='if(lt(alpha(X,Y),16),0,b(X,Y))'","a='alpha(X,Y)'",
].join(':');
const key=`format=rgba,colorkey=0x00FF00:0.35:0.08,${rgb}`;
function run(args){const r=spawnSync('ffmpeg',['-y',...args,'-loglevel','error'],{stdio:'inherit'});if(r.status!==0)throw new Error('素材处理失败');}
for(const [kind,name] of [['wave','毁堤-巨浪'],['petals','逢共-花瓣']]){
 const filter=kind==='petals'?key.replace('if(gt(g(X,Y)-max(r(X,Y),b(X,Y)),30),max(r(X,Y),b(X,Y)),g(X,Y))','min(g(X,Y),max(r(X,Y),b(X,Y)))'):key;
 run(['-i',`art-source/skill-fx/海上暗局-${name}运动原片-v1.mp4`,'-vf',`setpts=0.75*PTS,fps=30,${filter}`,'-t','3','-an','-c:v','libvpx-vp9','-pix_fmt','yuva420p','-auto-alt-ref','0','-crf','24','-b:v','0','-row-mt','1','-cpu-used','4',`public/assets/skill-fx/${kind}.webm`]);
 run(['-i',`art-source/skill-fx/海上暗局-${name}关键帧-v1.png`,'-vf',filter,'-frames:v','1',`public/assets/skill-fx/${kind}-poster.png`]);
}
writeFileSync('art-source/skill-fx/processing.json',JSON.stringify({videoSeconds:3,fps:30,key,codec:'VP9 with alpha',sound:false},null,2));
