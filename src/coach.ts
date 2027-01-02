import type { Kind } from './station-system.js';

/**
 * The master's ears: gameplay systems report what just happened here, and
 * the master system reads it once per frame. Events are rare (one per action),
 * so pushing to small arrays costs nothing per frame.
 */

/** One step of the basic process, in the order a chef works. */
export type StepKey =
  | 'turnBack'
  | 'turnFront'
  | 'soap'
  | 'washHands'
  // the sink's lever (src/tap-system.ts)
  | 'tapOn'
  | 'tapOff'
  | 'towel'
  | 'takeCloth'
  | 'wipeBoard'
  | 'rinseCloth'
  | 'takeSaku'
  | 'returnSaku'
  | 'holdKnife'
  | 'cut'
  | 'wipeKnife'
  | 'putKnife'
  | 'takeNeta'
  | 'passNeta'
  | 'tezu'
  | 'rice'
  | 'riceBack'
  | 'wasabi'
  | 'join'
  | 'touch1'
  | 'flip'
  | 'touch2'
  | 'rotate'
  | 'touch3'
  | 'place'
  | 'serve'
  // gunkan
  | 'shapeShari'
  | 'setShari'
  | 'takeNori'
  | 'pinNori'
  | 'wrapNori'
  | 'spoonTopping'
  // inari
  | 'takeAge'
  | 'stuffAge'
  | 'closeAge'
  // rolls
  | 'layNori'
  | 'spreadRice'
  | 'placeFilling'
  | 'rollMaki'
  | 'squeezeRoll'
  | 'rollToBoard'
  | 'cutRoll'
  /** The stage is over: the phone is the way on. */
  | 'phoneOn'
  // stepping to the back row and back
  | 'stepTable'
  | 'stepRange'
  | 'stepSink'
  | 'stepSeat'
  | 'stepDrain'
  | 'stepShelf'
  | 'tsumePiece'
  // the kuruma-ebi to order (src/prawn-system.ts)
  | 'prawnBoard'
  | 'skewerPrawn'
  | 'prawnPot'
  | 'prawnBoil'
  | 'prawnOut'
  | 'prawnIce'
  | 'prawnCold'
  | 'prawnIceOut'
  | 'prawnUnskewer'
  | 'peelPrawn'
  | 'prawnFingers'
  // customer care
  | 'makeTea'
  | 'serveTea';

/** Mistakes the master corrects with a word, whatever has been learned. */
export type MistakeKey = 'needSoap' | 'soapNoHand' | 'soapInService' | 'washFirst' | 'wrongItem' | 'knifeUnwiped' | 'dullEdge' | 'clothWithNeta' | 'tapShut' | 'tapLeftOn';

export type Grade = 'Excellent' | 'Good' | 'Poor' | 'Bad';

export const coach = {
  doneSteps: [] as StepKey[],
  mistakes: [] as Array<{ key: MistakeKey; at: Kind | null }>,
  /** The player tried something that did nothing (e.g. rice with a dry hand). */
  nudged: false,
  servedGrade: null as Grade | null,

  done(key: StepKey): void {
    this.doneSteps.push(key);
  },
  mistake(key: MistakeKey, at: Kind | null = null): void {
    this.mistakes.push({ key, at });
  },
  nudge(): void {
    this.nudged = true;
  },
  served(grade: Grade): void {
    this.servedGrade = grade;
  },
};
