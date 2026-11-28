import type * as API from './ink.contract';
import { nativeRule } from '../native';
export const canReadInk = nativeRule<typeof API.canReadInk>("canReadInk");
export const receiveCards = nativeRule<typeof API.receiveCards>("receiveCards");
export const enforceSnow = nativeRule<typeof API.enforceSnow>("enforceSnow");
