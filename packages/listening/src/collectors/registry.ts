import type { Collector } from './types.ts';
import { finnhub } from './finnhub.ts';
import { secEdgar } from './secEdgar.ts';
import { neynar } from './neynar.ts';

export const collectors: Collector[] = [finnhub, secEdgar, neynar];
