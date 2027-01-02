import type { MistakeKey, StepKey } from './coach.js';
import { display } from './display-settings.js';
import type { KnifeWay } from './knife-hold.js';
import { bladeWay, chef, day, progress, service, tap } from './game-state.js';
import { handedness } from './handedness.js';
import { WORK_COUNTER_TOP } from './layout.js';
import { MENU, MENU_BOARD, NETA } from './menu.js';
import { stage } from './stage.js';
import { Held } from './sushi-components.js';

/** The stage with the card (fixed till the next start, as the stage is). */
export const guideCardOn = stage.id === '1-1';

/** Japanese, then English. */
type Words = readonly [ja: string, en: string];
/** What is done now; how. */
type Entry = readonly [now: Words, how: Words];

const say = (w: Words): string => w[display.language === 'ja' ? 0 : 1];

/** The hand that takes the rice and the knife, and the one that holds the neta. */
const riceHand = (): Words => (handedness.left ? ['左手', 'left hand'] : ['右手', 'right hand']);
const netaHand = (): Words => (handedness.left ? ['右手', 'right hand'] : ['左手', 'left hand']);

/** {rice} and {neta} stand for those two hands. */
/** The tap is worked by the rice hand; while that one holds something, by the other (src/tap-system.ts). */
const tapHand = (): Words => (chef.hands[chef.riceSide].holding === Held.None ? riceHand() : netaHand());

function fill(w: Words): string {
  const i = display.language === 'ja' ? 0 : 1;
  return w[i].replace('{rice}', riceHand()[i]).replace('{neta}', netaHand()[i]).replace('{tap}', tapHand()[i]);
}

const STEPS: Partial<Record<StepKey, Entry>> = {
  // The sink.
  soap: [['手を洗う：石けん', 'Wash your hands: soap'], ['左手をノズルの下に出して、右手でポンプを押す', 'Left hand under the nozzle, press the pump with the right']],
  tapOn: [['水を出す', 'Turn the water on'], ['まず水を出す：{tap}で蛇口のレバーをつまんで、上げる', "First the water: pinch the tap's lever with your {tap} and lift it"]],
  washHands: [['手を洗う', 'Wash your hands'], ['両手を水の下に入れて、こする', 'Rub both hands under the water']],
  tapOff: [['水を止める', 'Turn the water off'], ['{tap}で蛇口のレバーをつまんで、下げる', "Pinch the tap's lever with your {tap} and press it down"]],
  towel: [['手を拭く', 'Dry your hands'], ['流しの手前のタオルをつまむ', 'Pinch the towel at the front of the sink']],
  takeCloth: [['布巾を洗う', 'Rinse the cloth'], ['汚れた布巾をつまんで取る', 'Pinch the dirty cloth']],
  rinseCloth: [['布巾を洗う', 'Rinse the cloth'], ['布巾を持ったまま、水の下でこする', 'Rub it under the water']],
  wipeBoard: [['まな板を拭く', 'Wipe the board'], ['布巾をつまんで、まな板の上をこする', 'Pinch the cloth and rub the board with it']],
  // A nigiri.
  returnSaku: [['ネタをケースに戻す', 'Put this fish back'], ['注文と違うネタ。つまんで、ケースの上で離す', 'Not the one ordered: pinch it, let go over the case']],
  holdKnife: [['包丁を持つ', 'Take the knife'], ['{rice}で柄をつまんで取り、グーで握る', 'Pinch the handle with your {rice}, then hold it in your fist']],
  cut: [['ネタを切る', 'Cut a slice'], ['{neta}をネタに添えて、線にそって手前に引く', 'Your {neta} on the fish, draw the knife to you along the line']],
  wipeKnife: [['包丁を拭く', 'Wipe the knife'], ['刃を布巾にあてて、こする', 'Rub the blade on the cloth']],
  putKnife: [['包丁を置く', 'Put the knife down'], ['手を開いて、離す', 'Open your hand']],
  takeNeta: [['切ったネタを取る', 'Take the slice'], ['{neta}でつまむ', 'Pinch it with your {neta}']],
  passNeta: [['ネタを{neta}に移す', 'Over to your {neta}'], ['両手の手のひらを近づける', 'Bring your palms together']],
  tezu: [['手酢をつける', 'Wet your fingers (tezu)'], ['{rice}の人差し指と中指の先を、手酢に入れる', 'Index and middle fingertips of your {rice} into the bowl']],
  rice: [['シャリを取る', 'Take the rice'], ['{rice}をおひつに入れて、すくう', 'Your {rice} into the tub, scoop']],
  riceBack: [['シャリを戻す', 'Put the rice back'], ['おひつの上で、手を開く', 'Open your hand over the tub']],
  wasabi: [['わさびをつける', 'Put wasabi on'], ['指先でわさびを取って、ネタにつける', 'Take some on a fingertip, touch the neta']],
  join: [['シャリをネタにのせる', 'Rice onto the neta'], ['両手を合わせる', 'Bring your hands together']],
  touch1: [['一手目：押さえる', 'First press'], ['{rice}をかぶせて、拍に合わせて軽く握る', 'Cover it with your {rice}, close lightly on the beat']],
  flip: [['ひっくり返す', 'Roll it over'], ['かぶせた{rice}を、クルッと返す', 'Swing the covering {rice} over']],
  touch2: [['二手目：押さえる', 'Second press'], ['{rice}で、拍に合わせてもう一度軽く握る', 'Close your {rice} lightly again, on the beat']],
  rotate: [['半回転させる', 'Turn it half round'], ['{rice}を時計回りにひねる', 'Twist your {rice} clockwise']],
  touch3: [['三手目：押さえる', 'Last press'], ['{rice}で、拍に合わせて最後にもう一度', 'Close your {rice} once more, on the beat']],
  place: [['ゲタに置く', 'Onto the geta'], ['ゲタの上で、手を離す', 'Let go over the geta']],
  serve: [['お出しする', 'It is served'], ['そのまま、少し待つ', 'Wait a moment']],
  phoneOn: [['終わり！ 電話で次へ', 'Done! On by phone'], ['右の壁の電話を指さして、つまむ', 'Point at the phone on the right wall and pinch']],
};

/** How to get to where the work is (what for is in the big line). */
const GO: Partial<Record<StepKey, Words>> = {
  turnBack: ['後ろを向く', 'Turn around: it is behind you'],
  turnFront: ['前（まな板のほう）を向く', 'Turn back to the board'],
};

/** The words on a mistake, and after a piece, over the place it happened. */
export const MISTAKES_JA: Readonly<Record<MistakeKey | 'Good.' | 'Again.', string>> = {
  needSoap: '先に石けん',
  soapNoHand: '左手をノズルの下に',
  soapInService: '作業中は水だけで',
  washFirst: '先に手を洗う',
  wrongItem: '注文と違うネタ',
  knifeUnwiped: '包丁を拭く',
  dullEdge: '刃が引っかかった。もう一度引く',
  clothWithNeta: '布巾は、お出ししてから',
  tapShut: '水が出ていない',
  tapLeftOn: '水が出たまま',
  'Good.': 'いいね',
  'Again.': 'もう一度',
};

/** What the card shows; empty lines are left out. */
export interface GuideText {
  /** The stage and how far it is. */
  head: string;
  now: string;
  how: string;
  next: string;
}

/** A step that only brings the chef to where the work is. */
export const isWay = (step: StepKey): boolean => GO[step] !== undefined;

/** The cloth is clean and still in the hand, and the board needs no wiping: it is let go (it goes back to its place by itself). */
const clothDone = (): boolean => progress.clothHeld && !chef.clothDirty && (chef.boardDirt <= 0 || progress.hasNeta || progress.hasRice);
const LET_CLOTH_GO: readonly [Words, Words] = [['布巾を離す', 'Let go of the cloth'], ['指を開くと、元の場所に戻る', 'Open your fingers: it goes back to its place']];

/** What a way there is for, when the master has not said: the cloth, the hands. */
export function aimOf(step: StepKey, aim: StepKey | null): StepKey | null {
  // The water is for something: the cloth, the hands. That is what is being done (and what has to be known before the card is quiet).
  if (step === 'tapOn') return aim && !isWay(aim) ? aim : progress.clothHeld ? 'rinseCloth' : 'washHands';
  if (!isWay(step)) return step;
  if (aim && !isWay(aim)) return aim;
  // The stage is over: the way is to the phone.
  if (day.closed) return 'phoneOn';
  if (progress.clothHeld) return chef.clothDirty ? 'rinseCloth' : clothDone() ? null : 'wipeBoard';
  if (chef.hands.some((h) => h.needsWash)) return chef.soapDue && !chef.soaped ? 'soap' : 'washHands';
  if (chef.hands.some((h) => h.needsTowel)) return 'towel';
  if (tap.on) return 'tapOff';
  return firstWork();
}

/** The blade is held to its line turned another way than the cut wants: how the wrist turns it (the owner, 2027-01-01: told by how much of the thumb is seen). */
const TURN_BLADE: Record<KnifeWay, Words> = {
  upright: ['包丁を縦にする。手の甲を上に向ける', 'Turn the blade upright: the back of your hand up'],
  slant: ['包丁を斜めにする。親指を上に向ける', 'Slant the blade: your thumb up'],
  flat: ['包丁を寝かせる。手のひらを少し上に向ける', 'Lay the blade flat: your palm a little up'],
};

/** What the clean hands go to: the ordered neta. */
function firstWork(): StepKey | null {
  return service.order && progress.kind === null && !progress.hasNeta ? 'takeSaku' : null;
}

/** The big line of a step. */
function nowOf(step: StepKey): string {
  const ja = display.language === 'ja';
  switch (step) {
    case 'takeSaku': {
      const order = service.order;
      if (!order) break;
      return ja ? `${MENU_BOARD.find((p) => p.item === order.item)?.ja ?? 'ネタ'}を取る` : `Take the ${NETA[MENU[order.item].neta[0]].name.toLowerCase()}`;
    }
  }
  const entry = STEPS[step];
  return entry ? fill(entry[0]) : '';
}

/** The line under it: how the hands do it, by what they hold. */
function howOf(step: StepKey): string {
  const way = GO[step];
  if (way) return say(way);
  switch (step) {
    case 'cut':
      if (bladeWay.off && bladeWay.want) return fill(TURN_BLADE[bladeWay.want]);
      if (bladeWay.want === 'upright') break;
      return fill(['{neta}をネタに添え、包丁を斜めにして手前に引く', 'Your {neta} on the fish; slant the blade, draw it to you']);
    case 'takeSaku': {
      const order = service.order;
      return order && NETA[MENU[order.item].neta[0]].prep === 'saku'
        ? fill(['ケースからつまんで、まな板の上で離す', 'Pinch it in the case, let go over the board'])
        : fill(['ケースからつまんで取る', 'Pinch it in the case']);
    }
    case 'holdKnife':
      if (progress.knifeGripAt.y < WORK_COUNTER_TOP) {
        return fill(['腰のラックから、{rice}で柄をつまみ、グーで握る', 'In the rack at your waist: pinch the handle with your {rice}, then your fist']);
      }
      break;
    case 'rotate':
      // Outward: a left-handed chef turns it the other way.
      if (handedness.left) return fill(['{rice}を反時計回りにひねる', 'Twist your {rice} anticlockwise']);
      break;
  }
  const entry = STEPS[step];
  return entry ? fill(entry[1]) : '';
}

/** A nigiri from the case to the geta, in the shop's order. */
const PIECE: readonly StepKey[] = ['takeSaku', 'holdKnife', 'cut', 'wipeKnife', 'putKnife', 'takeNeta', 'passNeta', 'tezu', 'rice', 'wasabi', 'join', 'touch1', 'flip', 'touch2', 'rotate', 'touch3', 'place'];
const WITH_KNIFE: ReadonlySet<StepKey> = new Set<StepKey>(['holdKnife', 'cut', 'wipeKnife', 'putKnife', 'takeNeta']);
const AFTER: Partial<Record<StepKey, StepKey>> = { soap: 'tapOn', washHands: 'tapOff', tapOff: 'towel', wipeBoard: 'rinseCloth', takeCloth: 'rinseCloth', returnSaku: 'takeSaku' };

/** The step after this one, as far as it is known ('' otherwise). */
function nextOf(step: StepKey): string {
  const ja = display.language === 'ja';
  if (step === 'place' || step === 'serve') return ja ? '次の注文' : 'the next order';
  if (step === 'tapOff' && clothDone()) return say(LET_CLOTH_GO[0]);
  if (step === 'tapOff' && !chef.hands.some((h) => h.needsTowel)) return '';
  if (step === 'towel') {
    const work = firstWork();
    return work ? nowOf(work) : '';
  }
  const after = AFTER[step];
  if (after) return nowOf(after);
  const at = PIECE.indexOf(step);
  const order = service.order;
  if (at < 0 || !order) return '';
  const saku = NETA[MENU[order.item].neta[0]].prep === 'saku';
  for (let i = at + 1; i < PIECE.length; i++) {
    const s = PIECE[i];
    // A ready-cut neta needs no knife; one taken with the neta hand need not go over; the wasabi only if asked for.
    if ((!saku && WITH_KNIFE.has(s)) || s === 'passNeta' || (s === 'wasabi' && !order.wasabi)) continue;
    return nowOf(s);
  }
  return '';
}

/** How far the piece is, 0..1. */
export function guideProgress(step: StepKey | null): number {
  const at = step ? PIECE.indexOf(step) : -1;
  return at < 0 ? 0 : at / PIECE.length;
}

/** The card's lines now. `made` and `asked`: the seated customer's pieces so far and in all. False when there is nothing to say. */
export function guideText(step: StepKey | null, aim: StepKey | null, made: number, asked: number, out: GuideText): boolean {
  const ja = display.language === 'ja';
  out.head = day.closed || !service.order ? (ja ? '握り 1-1' : 'Nigiri 1-1') : ja ? `握り 1-1  ${made + 1}/${asked}貫目` : `Nigiri 1-1  piece ${made + 1} of ${asked}`;
  out.how = out.next = '';
  if (clothDone() && (!step || step === 'turnFront')) {
    out.now = say(LET_CLOTH_GO[0]);
    out.how = say(LET_CLOTH_GO[1]);
    const after = chef.hands.some((h) => h.needsTowel) ? 'towel' : firstWork();
    if (after) out.next = nowOf(after);
    return true;
  }
  if (!step) {
    // Nothing to do but wait for the customer.
    if (day.closed || !chef.open || service.order) return false;
    out.now = ja ? '注文を待つ' : 'Wait for the order';
    return true;
  }
  const goal = aimOf(step, aim);
  out.now = goal ? nowOf(goal) : '';
  out.how = howOf(step);
  if (!out.now) {
    // No more is known than the way.
    out.now = out.how;
    out.how = '';
  }
  if (!out.now) return false;
  out.next = goal ? nextOf(goal) : '';
  if (out.next === out.now) out.next = '';
  return true;
}
