import { Vector3 } from '@iwsdk/core';
import { CORE_FROM, FROM_CASE, MENU, type MenuId, NETA, type NetaId, type PieceKind } from './menu.js';
import { DULL_CATCH_MAX, DULL_CATCH_MIN, KNIFE_DULL, KNIFE_WEAR_PER_CUT } from './tuning.js';
import { Held, Judge } from './sushi-components.js';
import { handedness, onHandsChanged } from './handedness.js';
import type { KnifeWay } from './knife-hold.js';

export type HeldKind = (typeof Held)[keyof typeof Held];
export type JudgeKind = (typeof Judge)[keyof typeof Judge];
export type Side = 0 | 1; // 0 = left hand, 1 = right hand

/** One hand's hygiene and what it carries. */
export interface HandState {
  dirt: number;
  needsWash: boolean;
  needsTowel: boolean;
  wet: boolean;
  holding: HeldKind;
}

export type Place = 'seat' | 'table' | 'range' | 'sink' | 'drain' | 'shelf';

/**
 * How the cut in hand wants the blade turned (null: any way, or nothing to
 * cut), and whether it is held to the line turned another way: then it does
 * not cut (the owner, 2027-01-01: if anything cuts, it is not a game).
 */
export const bladeWay = { want: null as KnifeWay | null, off: false };
/** How far the wrist is twisted for it, as the owner showed it (degrees; 0 = palm down). */
export const knifeTwist = (): number => (bladeWay.want === 'flat' ? 140 : bladeWay.want === 'slant' ? 100 : 0);

/** Plain game state shared by the systems (fast to read every frame). */
export const chef = {
  hands: [
    { dirt: 0, needsWash: true, needsTowel: false, wet: false, holding: Held.None },
    { dirt: 0, needsWash: true, needsTowel: false, wet: false, holding: Held.None },
  ] as [HandState, HandState],
  /** Soap is on the hands, till they are washed. */
  soaped: false,
  /**
   * The wash waited for is one with soap. The shop's rule (the owner,
   * 2026-12-31): soap before the work, after it, and on coming back from
   * outside the kitchen (nothing in the game leads out of it yet); while
   * working, water only.
   */
  soapDue: true,
  soapDuringService: false,
  open: false,
  boardDirt: 0,
  clothDirty: false,
  knifeDirty: false,
  /** Set by the knife system when the knife is put down dirty; consumed per piece. */
  knifeUnwiped: false,
  /** The edge: 1 sharp, worn by every cut. */
  knifeSharp: 1,
  /** A cut was made with a worn edge; consumed per piece. */
  knifeDull: false,
  /**
   * The wet cloth was held while the piece's neta or rice was in hand (the
   * shop's order: neta, tezu, rice, shaping, serve, and only then the wipe);
   * consumed per piece.
   */
  clothWithNeta: false,
  facingBack: false,
  /** Where the chef is: on the stool at the bar. */
  at: 'seat' as Place,
  /** The spot the head is nearest to: walked to, or stepped to by pointing (src/place-system.ts). */
  stands: 'seat' as Place,
  /** Side index of the rice hand and the neta hand (swapped for a left-handed chef, src/handedness.ts). */
  riceSide: (handedness.left ? 0 : 1) as Side,
  netaSide: (handedness.left ? 1 : 0) as Side,
};

onHandsChanged(() => {
  chef.riceSide = handedness.left ? 0 : 1;
  chef.netaSide = handedness.left ? 1 : 0;
});

/** The chef is where this place's work is in reach: stepped there by pointing, or walked there (the owner, 2026-12-31, stood at the sink and was still told to point at it). */
export function isAt(place: Place): boolean {
  return chef.stands === place || (place === 'seat' && chef.at === 'seat');
}

/** True while a hand carries food, the knife or the finished piece (the wet cloth may travel to the sink). */
export function holdingAnything(): boolean {
  return chef.hands.some((h) => h.holding !== Held.None && h.holding !== Held.Cloth && h.holding !== Held.Dish);
}

/** The current order; null while no customer is seated. */
export interface Order {
  item: MenuId;
  wasabi: boolean;
}
export const service = {
  order: null as Order | null,
  /** Handedness of the seated customer and whether the chef has seen it yet. */
  customerLeftHanded: false,
  customerHandKnown: false,
  /** Pieces already eaten by the seated customer. */
  eatenByCustomer: 0,
};

/**
 * The customer's tea (お茶), asked for now and then and made out of the
 * customers' sight at the office corner (src/tea-system.ts): by the
 * part-timer when called in, otherwise by the chef, who points at the urn
 * and then sets the cup on the tsukedai.
 */
export const tea = {
  /** The seated customer asked for tea and has not had it. */
  wanted: false,
  /**
   * The cup: none; being poured at the urn by the chef; waiting at hand;
   * held; the part-timer's (poured at the office, then carried out); served
   * before the customer.
   */
  cup: 'none' as 'none' | 'pouring' | 'atHand' | 'held' | 'partTimer' | 'served',
  /** The cup has just been set before the customer (the customer thanks, then clears this). */
  justServed: false,
  /** The customer has left: the cup is cleared away (the tea system clears this). */
  clear: false,
  /** The urn (to point at), the cup, and the spot on the tsukedai before the customer (world). */
  urnAt: new Vector3(),
  cupAt: new Vector3(),
  serveAt: new Vector3(),
};

/**
 * Where the current piece stands, written each frame by the cutting, nigiri
 * and hygiene systems so the master can tell which step comes next.
 */
export const progress = {
  /** The nigiri in progress takes tsume (anago, hamaguri), and whether the brush has put it on. */
  tsumeWanted: false,
  tsume: false,
  sakuOnBoard: false,
  /** The saku on the board is not the ordered fish. */
  sakuWrong: false,
  knifeHeld: false,
  /** The middle of the board knife's handle where it is kept now: in the rack at the waist or beside the board (world). */
  knifeGripAt: new Vector3(),
  clothHeld: false,
  /** The kind of piece in progress, null until its first ingredient (a slice, a nori strip...). */
  kind: null as PieceKind | null,
  stage: 'None' as string,
  hasNeta: false,
  netaHeld: false,
  /** The neta (or the inari's pouch) was taken with the rice hand and is still on it: it goes over to the neta hand. */
  netaPassing: false,
  /**
   * Gunkan (made on the board): the rice in the hand has had its squeeze, the
   * shari is on the board, a nori strip is in the neta hand's pinch, the rice
   * is wrapped, the topping is on.
   */
  shaped: false,
  shariDown: false,
  noriHeld: false,
  /** The rice hand's finger holds the gunkan strip's end on the shari (two-point wrap). */
  noriPinned: false,
  wrapped: false,
  topped: false,
  /** Inari: the pouch is on the neta hand, the rice is in it, its mouth is folded shut. */
  ageHeld: false,
  stuffed: false,
  closed: false,
  /** Rolls: nori on the mat, how far the rice is spread (0..1), fillings on, rolled, squeezed, cuts made of cuts needed. */
  matNori: false,
  spread: 0,
  fillings: 0,
  rolled: false,
  squeezed: false,
  /** The squeezed roll is off the mat, on the bare board (it is cut there); a hand holds it on its way. */
  rollOnBoard: false,
  rollHeld: false,
  /** Where on the board the roll is laid to be cut (world): clear of the mat, on the knife's side. */
  rollSpot: new Vector3(),
  cutsDone: 0,
  cutsNeeded: 0,
  /** Where the next cut of the roll goes (world), and the middle of the roll or mat. */
  guideAt: new Vector3(),
  hasRice: false,
  wasabi: 'none' as 'none' | 'finger' | 'neta',
  /** performance.now() of the current metronome's first beat, 0 when none. */
  beatOrigin: 0,
  sakuAt: new Vector3(),
  /** The saku's cut line (world, on top of its middle), and which way the knife's tip points along it (degrees, as HandReader.yawDeg). */
  cutAt: new Vector3(),
  cutYaw: 0,
  /** The case slot of the saku on the board. */
  sakuHome: new Vector3(),
  sliceAt: new Vector3(),
  pieceAt: new Vector3(),
  /** Rolls whose core is cut in service (the tekka): the slice lies on the board (at sliceAt), or is on the neta hand. */
  coreOnBoard: false,
  coreHeld: false,
};

/**
 * The sink's tap (src/tap-system.ts): open or shut by its lever. What is
 * washed at the sink calls `wash()` while it is being washed: true with the
 * water running; with the tap shut the try is noted, and the master says so.
 */
export const tap = {
  on: false,
  /** Something was washed at the shut tap (the tap system reads and clears this every frame). */
  tried: false,
  /** The lever's grip (world). */
  leverAt: new Vector3(),
  /** What the arm is swung aside for, while no water is wanted: the big board stood to drain. */
  clearOfBoard: false,
  wash(): boolean {
    if (!tap.on) tap.tried = true;
    return tap.on;
  },
};

export type CupboardSide = 'left' | 'right';
/** The cupboard under the sink (src/cupboard-system.ts): which half is open, and where each door's handle is (world). */
export const cupboard = {
  open: 'none' as CupboardSide | 'none',
  leftHandleAt: new Vector3(),
  rightHandleAt: new Vector3(),
};

/** The end of the day: the noren taken in (last orders), then the last customer gone. */
export const day = {
  /** Seconds since the bar opened. */
  openFor: 0,
  closing: false,
  closed: false,
};

/** The knife's edge wears with a cut; worn past KNIFE_DULL, the cut marks the piece. */
export function wearKnife(): void {
  chef.knifeSharp = Math.max(0, chef.knifeSharp - KNIFE_WEAR_PER_CUT);
  if (chef.knifeSharp < KNIFE_DULL) chef.knifeDull = true;
}

/** A stroke with a dull edge catches in the flesh (the slice stays on): at random, more often the duller the edge (the owner: a dull knife should hurt a little). */
export function edgeCatches(): boolean {
  if (chef.knifeSharp >= KNIFE_DULL) return false;
  const dullness = 1 - chef.knifeSharp / KNIFE_DULL;
  return Math.random() < DULL_CATCH_MIN + (DULL_CATCH_MAX - DULL_CATCH_MIN) * dullness;
}

/** The kind of the current order (nigiri, gunkan...), or null. */
export function orderKind(): PieceKind | null {
  return service.order ? MENU[service.order.item].kind : null;
}

/** The piece being made, or else the order, is one that nori goes on: only then is the nori tin worked. */
export function usesNori(): boolean {
  const kind = progress.kind ?? orderKind();
  return kind === 'gunkan' || kind === 'maki';
}

/** The next thing the neta hand takes is nori: at the tin it is at the tin, not at the case behind it. */
export function noriTurn(): boolean {
  const kind = progress.kind ?? orderKind();
  if (kind === 'maki') return !progress.matNori;
  return kind === 'gunkan' && progress.shariDown && !progress.wrapped;
}

/** The order takes this neta as its topping (either one, for a pair of pieces); true with no order. */
export function orderTakes(neta: NetaId): boolean {
  if (!service.order) return true;
  const m = MENU[service.order.item];
  // A roll takes the saku its core is cut from (the tekka: the lean tuna).
  if (m.kind === 'maki') return m.neta.some((n) => CORE_FROM[n] === neta);
  if (FROM_CASE[m.neta[0]] === neta) return true;
  return m.pair ? m.neta.includes(neta) : m.neta[0] === neta;
}

/** The neta of the current order's first ingredient (the topping of a nigiri; for a roll whose core is cut in service, the saku it is cut from). */
export function orderNeta(): NetaId | null {
  if (!service.order) return null;
  const n = MENU[service.order.item].neta[0];
  return FROM_CASE[n] ?? CORE_FROM[n] ?? n;
}

/**
 * Units left in the neta case per neta (slices, pieces or servings), kept
 * current by NetaCaseSystem from the CaseItem components.
 */
export const caseStock = Object.fromEntries(Object.keys(NETA).map((id) => [id, 0])) as Record<NetaId, number>;

/** The tsume pot and its brush on the counter (src/tsume-system.ts), for the master, practice and hints. */
export const tsume = {
  /** The brush's grip (world): in its pot, or in the hand. */
  gripAt: new Vector3(),
  /** The pot's middle (world). */
  potAt: new Vector3(),
  /** The hand holding the brush, or -1. */
  held: -1 as -1 | Side,
};

/** The kuruma-ebi's work at the board (src/prawn-system.ts), for the master and practice. */
export type PrawnNext = 'board' | 'skewer' | 'pot' | 'boil' | 'out' | 'chill' | 'cold' | 'iceOut' | 'unskewer' | 'peel' | 'hand' | null;
export const prawn = {
  next: null as PrawnNext,
  /** Boiled (the order) or peeled raw. */
  boil: true,
  /** The prawn's middle, its head end, the skewer's grip end (world). */
  at: new Vector3(),
  headAt: new Vector3(),
  skewerAt: new Vector3(),
  /** Its spot on the board, the water's surface in the pot and in the ice-water bowl (world). */
  boardAt: new Vector3(),
  potAt: new Vector3(),
  bowlAt: new Vector3(),
  /** Seconds in the boiling water, and then in the ice water, so far. */
  boilT: 0,
  chillT: 0,
  /** The last boiled prawn's grade (read when the nigiri is served). */
  lastBoil: null as 'Excellent' | 'Good' | 'Poor' | 'Bad' | null,
};

/**
 * The knife's turn: it is held, a saku is on the board, or a squeezed roll
 * is there (also once cut, for wiping the knife). The rice and the knife are never worked at the same
 * time (the owner, 2026-12-23), so then the ohitsu leaves the hand alone,
 * and only then do hooked fingers take the knife.
 */
export function knifeTurn(): boolean {
  return progress.knifeHeld || progress.sakuOnBoard || progress.squeezed;
}
