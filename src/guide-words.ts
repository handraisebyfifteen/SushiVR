import type { MistakeKey, StepKey } from './coach.js';
import { display } from './display-settings.js';
import type { KnifeWay } from './knife-hold.js';
import { bladeWay, chef, day, prep, progress, service, tap } from './game-state.js';
import { handedness } from './handedness.js';
import { SINK_TOP, WORK_COUNTER_TOP } from './layout.js';
import { MENU, MENU_BOARD, NETA } from './menu.js';
import type { PrepId } from './prep.js';
import { stage, stageMaterials } from './stage.js';
import { Held } from './sushi-components.js';

/**
 * The guide card's words (案内カード; src/guide-card-system.ts), in Japanese
 * and English: for every step what is done and what for, and under it how
 * the hands do it. The owner, 2026-12-30: the guidance has to be easy to
 * understand; Japanese is shown first. Only the steps of nigiri stage 1-1
 * and prep stage 1-1 are written so far, the two stages the card is on.
 */

/** The stages with the card (fixed till the next start, as the stage is). */
export const guideCardOn = (stage.on || stage.prep) && stage.id === '1-1';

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
  // The prep: the fish and what comes off it. Its cuts and pulls are in SAID.
  holdDeba: [['', ''], ['まず出刃包丁を持つ：柄をつまんで取り、グーで握る', 'First the deba: pinch its handle, then hold it in your fist']],
  putDeba: [['出刃包丁を置く', 'Put the deba down'], ['手を開いて、離す', 'Open your hand']],
  holdBrush: [['', ''], ['まず、パームたわしをつまむ', 'First pinch the palm brush']],
  putBrush: [['たわしを戻す', 'Put the brush back'], ['手を開いて、離す', 'Open your hand']],
  putTool: [['道具を戻す', 'Put the tool back'], ['手を開いて、離す', 'Open your fingers']],
};

/** How to get to a place in the back row (what for is in the big line). */
const GO: Partial<Record<StepKey, Words>> = {
  turnBack: ['後ろを向く', 'Turn around: it is behind you'],
  turnFront: ['前（まな板のほう）を向く', 'Turn back to the board'],
  // Walking there does as well (src/place-system.ts).
  stepDrain: ['流しの横の台の前へ：歩くか、指さしてつまむ', 'To the drainboard beside the sink: walk, or point at it and pinch'],
  stepSink: ['流しの前へ：歩くか、指さしてつまむ', 'To the sink: walk, or point at it and pinch'],
  stepSeat: ['まな板の前へ：歩くか、指さしてつまむ', 'To the board: walk, or point at it and pinch'],
  stepTable: ['作業台の前へ：歩くか、指さしてつまむ', 'To the work table: walk, or point at it and pinch'],
  stepRange: ['コンロの前へ：歩くか、指さしてつまむ', 'To the stove: walk, or point at it and pinch'],
};

/** The prep has a board beside the sink as well: there the bar's is named. */
const GO_PREP: Partial<Record<StepKey, Words>> = {
  turnFront: ['前（つけ場のほう）を向く', 'Turn to the bar'],
  stepSeat: ['つけ場の前へ：歩くか、指さしてつまむ', 'To the bar: walk, or point at its board and pinch'],
};

/** The prep's work on a fish, by what the step says (prep.say): the big line. */
const SAID: Readonly<Record<string, Words>> = {
  'Scrape the scales off: tail to head': ['うろこを取る', 'Scale the fish'],
  'Shave the scales off: tail to head': ['うろこをすき取る', 'Shave the scales off'],
  'And the other side': ['裏のうろこを取る', 'Scale the other side'],
  'And the white side': ['白い側のうろこをすき取る', 'Shave the white side'],
  'Turn it over: belly toward you': ['魚を裏返す', 'Turn the fish over'],
  'Turn it back: head left, belly toward you': ['魚を表に戻す', 'Turn it back'],
  'Turn it over: head left': ['魚を裏返す', 'Turn the fish over'],
  'Off with the head': ['頭を落とす', 'Cut off the head'],
  'Open the belly': ['腹を開く', 'Open the belly'],
  'Pull the guts out': ['内臓を取る', 'Take the guts out'],
  'Scrub it with the palm brush, under the tap': ['魚をたわしで洗う', 'Scrub the fish'],
  'Over by the tail: neck to your knife hand': ['頭のほうを、{rice}側に向ける', 'Turn its neck to your {rice}'],
  'Blade flat along the bone: neck to tail': ['三枚おろし：身を骨から切り離す', 'Fillet it: cut the flesh off the bone'],
  'Turn it over: the neck stays there': ['魚を裏返す', 'Turn the fish over'],
  'And the other side: neck to tail': ['三枚おろし：反対の身も切り離す', 'Fillet the other side'],
  'Lift it off the bone': ['骨から身を外す', 'Lift it off the bone'],
  'Down the middle, to the bone': ['真ん中を、骨まで切る', 'Cut down the middle, to the bone'],
  'Along the fins': ['ひれにそって切る', 'Cut along the fins'],
  'Lift the back fillet off': ['背の身を外す', 'Lift the back fillet off'],
  'And the belly fillet': ['腹の身を外す', 'Lift the belly fillet off'],
  'And the belly fillet: off the bone': ['腹の身を、骨から外す', 'Lift the belly fillet off the bone'],
  'Score the blood line: along the backbone': ['血合いに切れ目を入れる', 'Score the blood line'],
  'In from the back: along the bone, neck to tail': ['三枚おろし：背から包丁を入れる', 'Fillet it: cut in from the back'],
  'In from the belly: neck to tail': ['三枚おろし：腹から包丁を入れる', 'Fillet it: cut in from the belly'],
  'Off the bone: neck to tail': ['三枚おろし：身を骨から切り離す', 'Fillet it: cut the flesh off the bone'],
  'The other side, in from the back: neck to tail': ['三枚おろし：反対の身、背から包丁を入れる', 'The other side: cut in from the back'],
  'Pat the fish dry with paper': ['魚の水気を紙で取る', 'Pat the fish dry'],
  'Cut off the chest and belly fins': ['胸びれと腹びれを切り落とす', 'Cut off the chest and belly fins'],
  'Pat the fillets dry with paper': ['身の水気を紙で取る', 'Pat the fillets dry'],
  'Split along the pin bones: back and belly': ['小骨にそって、背と腹に分ける', 'Split back and belly along the pin bones'],
  'Skin the saku with the knife': ['サクの皮を引く', 'Skin the saku'],
  'Shave off the belly bones': ['腹骨をすき取る', 'Shave off the belly bones'],
  'Tweezers: pull the pin bones': ['小骨を抜く', 'Pull the pin bones'],
  'Skin it with the knife': ['皮を引く', 'Skin it'],
  'Split into back and belly': ['背と腹に分ける', 'Split back and belly'],
  'Split along the blood line: back and belly': ['血合いで、背と腹に分ける', 'Split back and belly along the blood line'],
  'Cut the engawa off': ['えんがわを切り離す', 'Cut the engawa off'],
  'Pat the saku dry with paper': ['サクの水気を取る', 'Pat the fish dry'],
  'Off with the bag': ['袋を外す', 'Take the bag off'],
  'Unwrap the paper': ['紙を外す', 'Unwrap the paper'],
};

/** A prep phrase in the card's language; a count at its end, "(3 of 8)", stays with it. */
function said(phrase: string): string {
  const m = /^(.*?)\s*(?:\((\d+) of (\d+)\))?$/.exec(phrase);
  const words = m ? SAID[m[1]] : undefined;
  if (!m || !words) return phrase;
  return m[2] ? `${fill(words)} (${m[2]}/${m[3]})` : fill(words);
}

const FISH: Partial<Record<PrepId, Words>> = {
  StripedJack: ['シマアジ', 'striped jack'],
  Yellowtail: ['ハマチの半身', 'hamachi half'],
  Flounder: ['ヒラメ', 'flounder'],
};
const fish = (id: string): Words => FISH[id as PrepId] ?? ['魚', 'fish'];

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

/** Which carrying the 'takeMaterial' step is now: from the box, to the wash, back from it, the fillets to the bar. Each is learned on its own. */
export function carryKey(): string {
  if (prep.takeTo === 'work') return prep.takeFrom === 'fish' ? 'box' : 'back';
  if (prep.takeTo === 'board') return prep.takeFrom === 'work' ? 'fillets' : 'box';
  return prep.takeTo;
}

/** A step that only brings the chef to where the work is. */
export const isWay = (step: StepKey): boolean => GO[step] !== undefined;

/** The cloth is clean and still in the hand, and the board needs no wiping: it is let go (it goes back to its place by itself). */
const clothDone = (): boolean => progress.clothHeld && !chef.clothDirty && (chef.boardDirt <= 0 || progress.hasNeta || progress.hasRice);
const LET_CLOTH_GO: readonly [Words, Words] = [['布巾を離す', 'Let go of the cloth'], ['指を開くと、元の場所に戻る', 'Open your fingers: it goes back to its place']];

/** What a way there is for, when the master has not said: the cloth, the hands. */
export function aimOf(step: StepKey, aim: StepKey | null): StepKey | null {
  // The water is for something: the fish, the cloth, the hands. That is what is being done (and what has to be known before the card is quiet).
  if (step === 'tapOn') return aim && !isWay(aim) ? aim : progress.clothHeld ? 'rinseCloth' : 'washHands';
  if (!isWay(step)) return step;
  if (aim && !isWay(aim)) return aim;
  // The stage is over: the way is to the phone (a full day has its last wash first).
  if (day.closed && (stage.on || stage.prep)) return 'phoneOn';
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

/** What the clean hands go to: the ordered neta, or the next fish. */
function firstWork(): StepKey | null {
  if (prep.active) return prep.next === 'take' ? 'takeMaterial' : null;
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
    case 'takeMaterial': {
      const f = say(fish(prep.takeId));
      // From the board beside the sink to the wash, back to it, and the fillets to the bar.
      if (prep.takeTo === 'sink') return ja ? `${f}を流しへ運ぶ` : `Take the ${f} to the sink`;
      if (prep.takeTo === 'work' && prep.takeFrom !== 'fish') return ja ? `${f}をまな板に戻す` : `Put the ${f} back on the board`;
      if (prep.takeFrom === 'work') return ja ? 'おろした身をつけ場へ運ぶ' : 'Take the fillets to the bar';
      if (prep.materialHeld) return ja ? `${f}をまな板に置く` : `Put the ${f} on the board`;
      return ja ? `${f}を取る` : `Take the ${f}`;
    }
    case 'stockSaku':
      return ja ? 'サクをケースに入れる' : 'Put the fish in the case';
    case 'discardScrap':
      return ja ? 'アラを捨てる' : 'Throw the scraps away';
    case 'holdKnife':
    case 'holdDeba':
      // In the prep the knife is for the cut that comes: that is what is being done.
      if (!prep.active) break;
      return said(prep.say);
    case 'cutPrep':
    case 'pullPrep':
    case 'scaleFish':
    case 'turnFish':
    case 'holdBrush':
    case 'rinseFish':
    case 'pullPins':
    case 'wipePaper':
      return said(prep.say);
  }
  const entry = STEPS[step];
  return entry ? fill(entry[0]) : '';
}

/** The line under it: how the hands do it, by what they hold. */
function howOf(step: StepKey): string {
  const way = (prep.active ? GO_PREP[step] : undefined) ?? GO[step];
  if (way) return say(way);
  const pick = (held: boolean, take: Words, then: Words): string => fill(held ? then : take);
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
    case 'takeMaterial':
      if (prep.materialHeld) {
        if (prep.takeTo === 'sink') return fill(['流しの中で、指を開く', 'Open your fingers in the sink']);
        return prep.takeTo === 'work' ? fill(['流しの横のまな板の上で、指を開く', 'Open your fingers over the board beside the sink']) : fill(['つけ場のまな板の上で、指を開く', "Open your fingers over the bar's board"]);
      }
      if (prep.takeFrom === 'fish') return fill(['左下の箱から、つまんで持ち上げる', 'From the box low on your left: pinch it and lift']);
      if (prep.takeFrom === 'sink') return fill(['流しの中の魚を、つまんで持ち上げる', 'Pinch the fish in the sink and lift it']);
      if (prep.takeFrom === 'work' && prep.takeTo === 'board') return fill(['身をつまんで、お盆ごと持ち上げる', 'Pinch the fillets: they come up on their tray']);
      return fill(['つまんで持ち上げる', 'Pinch it and lift']);
    case 'stockSaku':
      return pick(prep.productHeld, ['まな板の上のサクをつまむ', 'Pinch the cut piece on the board'], ['ケースの目印の所で、指を開く', 'Open your fingers at the mark in the case']);
    case 'discardScrap':
      return pick(prep.scrapHeld, ['アラをつまむ', 'Pinch the scrap'], ['ゴミ箱の上で、指を開く', 'Open your fingers over the bin']);
    case 'scaleFish':
      return prep.guideLow ? fill(['包丁を寝かせて、尾から頭へすき取る', 'Lay the blade flat, shave from tail to head']) : fill(['包丁の刃で、尾から頭へ軽くこする', "With the knife's edge, scrape lightly from tail to head"]);
    case 'pullPins':
      return pick(prep.tweezersHeld, ['まず、毛抜きをつまむ', 'First pinch the tweezers'], ['先を骨にあてて、上に引き抜く', 'Tips to a bone, then pull it up']);
    case 'wipePaper':
      return pick(prep.paperHeld, ['まず、包丁ラックの横の紙を1枚つまむ', 'First pinch a sheet of the paper beside the knife rack'], prep.where === 'table' ? ['紙で、身の上をこする', 'Rub the fillets with the paper'] : ['紙で、サクの上をこする', 'Rub the fish with the paper']);
    case 'turnFish':
      return prep.turnEnds ? fill(['尻尾をつまんで、反対側へ動かす', 'Pinch the tail and take it over to the other side']) : fill(['つまんで、持ち上げる', 'Pinch the fish and lift it']);
    case 'rinseFish':
      return fill(['水の下で、たわしを魚にあててこする', 'Rub the fish with the brush, under the water']);
    case 'cutPrep':
      if (bladeWay.off && bladeWay.want) return fill(TURN_BLADE[bladeWay.want]);
      if (prep.guideSlit && prep.say.startsWith('Score')) return fill(['印に刃先を入れて、中骨にそって頭のほうへ切る', 'Put the tip in at the mark, score along the backbone toward the head']);
      if (prep.guideSlit) return fill(['印（肛門）に刃先を入れて、頭のほうへ切る', 'Put the tip in at the mark (the vent), cut toward the head']);
      if (prep.guideBone) return fill(['{neta}で押さえ、包丁を寝かせて首から尻尾へ切る', 'Hold it with your {neta}; blade flat, cut from neck to tail']);
      if (prep.guideLow) return fill(['{neta}で押さえ、包丁を寝かせて線にそって切る', 'Hold it with your {neta}; blade flat, cut along the line']);
      return fill(['{neta}で押さえて、線にそって切る', 'Hold it with your {neta}, cut along the line']);
    case 'pullPrep':
      return fill(['両手でつまんで、引き離す', 'Pinch with both hands and pull apart']);
    case 'holdKnife':
      if (progress.knifeGripAt.y < WORK_COUNTER_TOP) {
        return fill(
          prep.active
            ? ['まず腰のラックの包丁：柄をつまみ、グーで握る', 'First the knife in the rack at your waist: pinch its handle, then your fist']
            : ['腰のラックから、{rice}で柄をつまみ、グーで握る', 'In the rack at your waist: pinch the handle with your {rice}, then your fist'],
        );
      }
      if (prep.active) return fill(['まず包丁を持つ：柄をつまんで取り、グーで握る', 'First the knife: pinch its handle, then hold it in your fist']);
      break;
    case 'holdDeba':
      // Kept in the rack under the table's top, or lying on its rest beside the board.
      if (prep.debaAt.y < SINK_TOP) return fill(['まず腰のラックの出刃包丁：柄をつまみ、グーで握る', 'First the deba in the rack at your waist: pinch its handle, then your fist']);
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

/** In the prep: the work that is waiting, once the hands are free (a tool put back, the tap shut). */
function prepWork(): string {
  switch (prep.next) {
    case 'take':
      return nowOf('takeMaterial');
    case 'stock':
      return nowOf('stockSaku');
    case 'discard':
      return nowOf('discardScrap');
  }
  return said(prep.say);
}

/** The step after this one, as far as it is known ('' otherwise). */
function nextOf(step: StepKey): string {
  const ja = display.language === 'ja';
  if (step === 'place' || step === 'serve') return ja ? '次の注文' : 'the next order';
  if (step === 'tapOff' && clothDone()) return say(LET_CLOTH_GO[0]);
  if (step === 'tapOff' && !chef.hands.some((h) => h.needsTowel)) return prep.active ? prepWork() : '';
  if (step === 'towel') {
    const work = firstWork();
    return work ? nowOf(work) : '';
  }
  const after = AFTER[step];
  if (after) return nowOf(after);
  if (prep.active) {
    switch (step) {
      case 'takeMaterial':
      case 'holdKnife':
      case 'holdDeba':
      case 'cutPrep':
      case 'pullPrep':
      case 'scaleFish':
      case 'turnFish':
      case 'holdBrush':
      case 'rinseFish':
      case 'pullPins':
      case 'wipePaper':
        // Its last step: then what it gave goes to the case.
        if (!prep.sayNext) return nowOf('stockSaku');
        return said(prep.sayNext);
      case 'putBrush':
        return tap.on ? nowOf('tapOff') : prepWork();
      case 'wipeKnife':
        return nowOf('putKnife');
      case 'putTool':
      case 'putDeba':
      case 'putKnife':
        return prepWork();
    }
    return '';
  }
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

/** How far the piece (or the fish) is, 0..1. */
export function guideProgress(step: StepKey | null): number {
  if (prep.active) return prep.stepCount > 0 ? prep.stepAt / prep.stepCount : 0;
  const at = step ? PIECE.indexOf(step) : -1;
  return at < 0 ? 0 : at / PIECE.length;
}

/** The card's lines now. `made` and `asked`: the seated customer's pieces so far and in all. False when there is nothing to say. */
export function guideText(step: StepKey | null, aim: StepKey | null, made: number, asked: number, out: GuideText): boolean {
  const ja = display.language === 'ja';
  if (stage.prep) {
    const all = stageMaterials().length;
    const n = Math.min(prep.tasksDone + 1, all);
    out.head = `${ja ? '白身の仕込み' : 'White fish prep'}  ${n}/${all}${prep.fish ? `  ${say(fish(prep.fish))}` : ''}`;
  } else {
    out.head = day.closed || !service.order ? (ja ? '握り 1-1' : 'Nigiri 1-1') : ja ? `握り 1-1  ${made + 1}/${asked}貫目` : `Nigiri 1-1  piece ${made + 1} of ${asked}`;
  }
  out.how = out.next = '';
  if (clothDone() && (!step || step === 'turnFront')) {
    out.now = say(LET_CLOTH_GO[0]);
    out.how = say(LET_CLOTH_GO[1]);
    const after = chef.hands.some((h) => h.needsTowel) ? 'towel' : firstWork();
    if (after) out.next = nowOf(after);
    return true;
  }
  if (!step) {
    // Nothing to do but wait: for the customer, or for the fish.
    if (stage.prep || day.closed || !chef.open || service.order) return false;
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
