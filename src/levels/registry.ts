/** Every level package by id. Only src/levels/install.ts (and the composition roots through it) import this. */
import type { LevelId, LevelPackage } from '../sim/level/level';
import { levelOne } from './L1';
import { levelTwo } from './L2';
import { levelThree } from './L3';
import { levelFour } from './L4';
import { levelFive } from './L5';
import { levelSix } from './L6';
import { levelSeven } from './L7';
import { levelEight } from './L8';
import { levelNine } from './L9';
import { levelTen } from './L10';

export const levelPackages = {
  L1: levelOne,
  L2: levelTwo,
  L3: levelThree,
  L4: levelFour,
  L5: levelFive,
  L6: levelSix,
  L7: levelSeven,
  L8: levelEight,
  L9: levelNine,
  L10: levelTen,
} satisfies Readonly<{ [Id in LevelId]: LevelPackage<Id> }>;
