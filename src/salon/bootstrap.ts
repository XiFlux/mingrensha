import { startWithArt } from '../art/bootstrap';
import { readMeta, resumesHere, retainMatch } from './packages/matchRetention';

// Claim a refreshing table before a slow art download or Wasm startup.
const saved = readMeta();
if (saved && resumesHere(saved)) retainMatch(saved.id);
void startWithArt(() => import('./main'));
