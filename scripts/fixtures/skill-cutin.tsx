import {useState, type ComponentProps} from 'react';
import {createRoot} from 'react-dom/client';
import '@fontsource/noto-serif-sc/900.css';
import '@fontsource/noto-serif-sc/600.css';
import '@fontsource/noto-sans-sc/500.css';
import {prepareLocalEngine} from '../../src/local-engine/client';
import {CUTIN_MS} from '../../src/salon/ui/skillTimeline';
import '../../src/salon/styles/tokens.css';
await prepareLocalEngine();
const {SkillCutinLayer} = await import('../../src/salon/ui/SkillCutin');
type MissionCutin = ComponentProps<typeof SkillCutinLayer>['cutin'];
const kind = location.search.includes('fail') ? 'chaocuo-fail' : 'chaocuo-success';
function Preview() {
  const [cutin, setCutin] = useState<MissionCutin>(null);
  function play() {
    setCutin({key: Date.now(), kind, charId: 'wangjw'});
    setTimeout(() => setCutin(null), CUTIN_MS);
  }
  return <><button onClick={play}>播放任务结局</button><SkillCutinLayer cutin={cutin}/></>;
}
createRoot(document.getElementById('fx-root')!).render(<Preview/>);
