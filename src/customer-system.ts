import {
  BoxGeometry,
  createSystem,
  type Entity,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  SphereGeometry,
  type Sprite,
  Vector3,
} from '@iwsdk/core';
import { caseStock, chef, day, type Order, prep, service, staff, tea } from './game-state.js';
import { dayTally } from './day-tally.js';
import { releasePiece } from './scene-assets/lib/nigiri-form.js';
import { MENU, type MenuId, NETA, pairRest } from './menu.js';
import type { Score } from './scoring.js';
import { customerLeft, stage, stageMenu } from './stage.js';
import { stations } from './station-system.js';
import { Bar, Customer, CustomerState, StationKind } from './sushi-components.js';
import { makeOrderCard, redrawOrderCard } from './order-card.js';
import { playDoor } from './sfx.js';
import { type IconKind, makeIconSprite, makeTextSprite, setSpriteText } from './text-sprites.js';
import { CUSTOMER_SEAT_Z, ENTRANCE_X, ENTRANCE_Z, STEP_HEIGHT } from './layout.js';
import {
  ENABLED_KINDS,
  LEFT_HANDED_CUSTOMER_RATIO,
  MAX_ORDERS_PER_CUSTOMER,
  ORDERS_PER_CUSTOMER,
  RESULT_SECONDS,
  TEA_PATIENCE_SECONDS,
  TEA_REQUEST_RATIO,
  WALK_PACE,
} from './tuning.js';
import { TurnSystem } from './turn-system.js';

import { seg2 } from './scene-assets/lib/detail.js';
const REACH_SECONDS = 0.8;
const RETURN_SECONDS = 0.6;
const SAY_SECONDS = 2.5;
/** Where the customer sits: just beyond the customer counter, on the customer floor (one step below the chef's). */
const SEAT = new Vector3(0, -STEP_HEIGHT, CUSTOMER_SEAT_Z);
/** The way in from the shop's entrance: just inside the door, round behind the seat's left, to the seat. */
const DOOR = new Vector3(ENTRANCE_X + 0.25, -STEP_HEIGHT, ENTRANCE_Z + 0.35);
const TURN = new Vector3(SEAT.x - 0.45, -STEP_HEIGHT, SEAT.z - 0.4);
const FIRST_LEG = DOOR.distanceTo(TURN);
const WAY_LENGTH = FIRST_LEG + TURN.distanceTo(SEAT);
/**
 * Outside the entrance, out of sight behind the front wall but for the
 * doorway: where a customer comes from (on the right), the spot before the
 * door, and where they go (on the left).
 */
const FROM = new Vector3(ENTRANCE_X + 1.0, -STEP_HEIGHT, ENTRANCE_Z - 0.55);
const BEFORE_DOOR = new Vector3(ENTRANCE_X + 0.1, -STEP_HEIGHT, ENTRANCE_Z - 0.45);
const AWAY = new Vector3(ENTRANCE_X - 1.0, -STEP_HEIGHT, ENTRANCE_Z - 0.55);
/**
 * The entrance's lattice door ('LatticeDoor' in the entrance asset) slides
 * this far to the left (m), into the wall beside the doorway (0.65 wide),
 * leaving the doorway's right part open; and takes this long (s).
 */
const DOOR_SLIDE = 0.65;
const DOOR_SECONDS = 0.8;
const HAND_REST_X = 0.17;
const ALL_ICONS: IconKind[] = ['rhythm', 'fish', 'wasabi', 'tsume', 'boil', 'orientation', 'hand', 'fresh', 'hygiene', 'board', 'soap', 'knife'];

/**
 * How the nigiri system hands a served piece (its own entity) to the
 * customer: what it is, or null when it is not what was ordered.
 */
export const customerApi = {
  serve: (_score: Score, _piece: Entity, _item: MenuId | null): void => undefined,
};

/**
 * A menu item to order: weighted by how often it is ordered, among the kinds
 * on the menu now and only while everything it needs is in the case. With
 * the whole case sold out, anything on the menu.
 */
function pickOrder(): MenuId {
  // A nigiri stage keeps to its own part of the menu (src/stage.ts).
  const menu = stage.on ? stageMenu() : (Object.keys(MENU) as MenuId[]);
  const ids = menu.filter((id) => ENABLED_KINDS.includes(MENU[id].kind));
  const inStock = ids.filter((id) => MENU[id].neta.every((n) => caseStock[n] >= NETA[n].perPiece));
  const pool = inStock.length ? inStock : ids;
  let r = Math.random() * pool.reduce((sum, id) => sum + MENU[id].weight, 0);
  for (const id of pool) {
    r -= MENU[id].weight;
    if (r <= 0) return id;
  }
  return pool[pool.length - 1];
}

/**
 * One customer at a time, as an abstract figure (sphere head, box body, two
 * hand cubes) across the counter. They come to the shop's entrance from
 * outside, slide its lattice door open, step in and shut it behind them, and
 * walk to the seat (shown in by the part-timer when called in). The order
 * shows above the head as a card: fish color plus a wasabi mark. When a
 * piece is served the customer reaches with the dominant hand (revealing
 * it), eats, and the grade appears above the head for a few seconds. Each
 * customer comes in with a few orders in mind: an Excellent piece makes them
 * order one more, a Poor one one fewer, after a Bad one they order no more.
 * A piece that is not what they ordered is sent back and made again. Now
 * and then they ask for tea (src/tea-system.ts); left waiting too long, they
 * order one fewer. When done they say "Thank you!" and walk out through the
 * door the same way: there is no money in the game, the check is the
 * cashier's, off-screen. Then the
 * next customer comes, sometimes left-handed. Once the noren is taken in,
 * the seated customer's order is the last; when they have left, the day is
 * over.
 */
export class CustomerSystem extends createSystem({}) {
  private entity!: Entity;
  private figure!: Group;
  private handL!: Mesh;
  private handR!: Mesh;
  private orderCard: Sprite | null = null;
  private cardItem = '';
  private cardWasabi = false;
  /** The one order object shared through service.order (no allocation per frame). */
  private readonly order: Order = { item: 'LeanTunaNigiri', wasabi: false };
  private gradeSprites = new Map<string, Sprite>();
  /** A line of words under the grade ("Not my order"). */
  private resultSprite!: Sprite;
  /** The rest of a bonito pair, ordered next without counting as a new order. */
  private pairNext: MenuId | null = null;
  private icons = new Map<IconKind, Sprite>();
  private resultGroup!: Group;
  private resultTime = 0;
  /** 'closed' until the bar opens (the morning prep): nobody is seated. */
  private phase:
    | 'closed'
    | 'arriving'
    | 'door'
    | 'entering'
    | 'waiting'
    | 'reaching'
    | 'returning'
    | 'leaving'
    | 'exiting' = 'waiting';
  private t = 0;
  /** How far along the way in they are (0 at the door). */
  private walkS = WAY_LENGTH;
  /** Through the entrance ('arriving', 'exiting'): which part of it, and the straight leg being walked. */
  private step = 0;
  private readonly legFrom = new Vector3();
  private readonly legTo = new Vector3();
  private legS = 0;
  private legLen = 0;
  /** The one going out now had been seated (not turned away at the door with the noren in). */
  private outSeated = true;
  /** The entrance's lattice door (found once the scene is loaded); how far open it is and is wanted (0 shut, 1 open). */
  private door: Object3D | null = null;
  private doorOpen = 0;
  private doorWanted = 0;
  /** This customer will ask for tea after the first piece; has asked; how long they have waited. */
  private teaPlanned = false;
  private teaAsked = false;
  private teaWait = 0;
  /** A word over the head: "Tea, please", a thank-you. */
  private words!: Sprite;
  private wordsText = '';
  private sayText = '';
  private sayColor = '#ffffff';
  private sayTime = 0;
  private piece: Entity | null = null;
  private readonly getaPos = new Vector3();
  private readonly handRest = new Vector3();
  private readonly tmp = new Vector3();

  init(): void {
    const skin = new MeshStandardMaterial({ color: '#E8C9A8', roughness: 0.8 });
    const cloth = new MeshStandardMaterial({ color: '#3D5A80', roughness: 0.9 });
    this.figure = new Group();
    this.figure.name = 'Customer';
    const head = new Mesh(new SphereGeometry(0.1, seg2(16), seg2(12)), skin);
    head.name = 'Head';
    head.position.y = 1.2;
    const torso = new Mesh(new BoxGeometry(0.36, 0.4, 0.18), cloth);
    torso.name = 'Torso';
    torso.position.y = 0.95;
    this.handL = new Mesh(new BoxGeometry(0.06, 0.04, 0.08), skin);
    this.handL.name = 'HandLeft'; // the customer's left is the chef's right (+x)
    this.handL.position.set(HAND_REST_X, 0.77, 0.25);
    this.handR = new Mesh(new BoxGeometry(0.06, 0.04, 0.08), skin);
    this.handR.name = 'HandRight';
    this.handR.position.set(-HAND_REST_X, 0.77, 0.25);
    this.figure.add(head, torso, this.handL, this.handR);
    this.figure.position.copy(SEAT);
    this.resultGroup = new Group();
    this.resultGroup.name = 'Result';
    this.resultGroup.position.y = 1.62;
    this.resultGroup.visible = false;
    for (const grade of ['Excellent', 'Good', 'Poor', 'Bad']) {
      const sprite = makeTextSprite(grade, { color: grade === 'Bad' ? '#F2B134' : '#ffffff', width: 0.3 });
      sprite.visible = false;
      this.resultGroup.add(sprite);
      this.gradeSprites.set(grade, sprite);
    }
    this.resultSprite = makeTextSprite(' ', { width: 0.34 });
    this.resultSprite.name = 'ResultWords';
    this.resultSprite.position.y = 0.075;
    this.resultSprite.visible = false;
    this.resultGroup.add(this.resultSprite);
    for (const kind of ALL_ICONS) {
      const sprite = makeIconSprite(kind);
      sprite.visible = false;
      this.resultGroup.add(sprite);
      this.icons.set(kind, sprite);
    }
    this.figure.add(this.resultGroup);
    this.words = makeTextSprite(' ', { width: 0.3 });
    this.words.name = 'Words';
    this.words.visible = false;
    this.words.position.set(0.3, 1.32, 0);
    this.figure.add(this.words);

    this.entity = this.world.createTransformEntity(this.figure);
    this.entity.addComponent(Customer, {});
    if (prep.active && !chef.open) {
      this.phase = 'closed';
      this.figure.visible = false;
    } else {
      this.newCustomer(true);
    }
    customerApi.serve = (score, piece, item) => this.serve(score, piece, item);
  }

  private newCustomer(first: boolean): void {
    const e = this.entity;
    e.setValue(Customer, 'leftHanded', Math.random() < LEFT_HANDED_CUSTOMER_RATIO);
    e.setValue(Customer, 'handKnown', false);
    e.setValue(Customer, 'eaten', 0);
    e.setValue(Customer, 'orders', ORDERS_PER_CUSTOMER);
    e.setValue(Customer, 'ordersDone', 0);
    this.pairNext = null;
    e.setValue(Customer, 'lastGrade', '');
    e.setValue(Customer, 'state', CustomerState.Waiting);
    this.newOrder();
    service.customerHandKnown = false;
    service.eatenByCustomer = 0;
    // No tea in a nigiri stage: the hands stay on the pieces.
    this.teaPlanned = !stage.on && Math.random() < TEA_REQUEST_RATIO;
    this.teaAsked = false;
    this.teaWait = 0;
    tea.wanted = false;
    this.figure.visible = true;
    if (first) {
      this.phase = 'waiting';
      this.walkS = WAY_LENGTH;
      this.placeOnWay(this.walkS, 0);
    } else {
      // From outside: to the door, in through it, and they wait just inside to be shown in.
      this.phase = 'arriving';
      this.step = 0;
      this.t = 0;
      this.walkS = 0;
      this.startLeg(FROM, BEFORE_DOOR);
      this.walkLeg(0);
    }
    console.log(`[Customer] new customer, ${e.getValue(Customer, 'leftHanded') ? 'left' : 'right'}-handed`);
  }

  private newOrder(): void {
    const item = pickOrder();
    this.entity.setValue(Customer, 'item', item);
    this.entity.setValue(Customer, 'wasabi', MENU[item].wasabi === 'ask' && Math.random() < 0.5);
    console.log(`[Customer] orders ${MENU[item].name}${this.entity.getValue(Customer, 'wasabi') ? ' with wasabi' : ''}`);
  }

  /** The component is the source of truth, so a test can edit the order. */
  private syncOrder(): void {
    const item = this.entity.getValue(Customer, 'item') as MenuId;
    const wasabi = !!this.entity.getValue(Customer, 'wasabi');
    service.customerLeftHanded = !!this.entity.getValue(Customer, 'leftHanded');
    service.customerHandKnown = !!this.entity.getValue(Customer, 'handKnown');
    service.eatenByCustomer = this.entity.getValue(Customer, 'eaten') ?? 0;
    this.order.item = item;
    this.order.wasabi = wasabi;
    service.order = this.phase === 'waiting' ? this.order : null;
    if (item !== this.cardItem || wasabi !== this.cardWasabi) {
      this.cardItem = item;
      this.cardWasabi = wasabi;
      if (this.orderCard) {
        redrawOrderCard(this.orderCard, item, wasabi);
      } else {
        this.orderCard = makeOrderCard(item, wasabi, 0.26);
        this.orderCard.position.y = 1.45;
        this.figure.add(this.orderCard);
      }
    }
    if (this.orderCard) this.orderCard.visible = this.phase === 'waiting';
  }

  private serve(score: Score, piece: Entity, item: MenuId | null): void {
    if (this.phase !== 'waiting') {
      releasePiece(piece.object3D);
      piece.dispose({ disposeResources: false });
      return;
    }
    const e = this.entity;
    const done = e.getValue(Customer, 'ordersDone') ?? 0;
    const orders = e.getValue(Customer, 'orders') ?? ORDERS_PER_CUSTOMER;
    if (!item) {
      // Not what was ordered: sent back, to be made again.
      releasePiece(piece.object3D);
      piece.object3D?.removeFromParent();
      piece.dispose({ disposeResources: false });
      e.setValue(Customer, 'orders', Math.max(done + 1, orders - 1));
      this.showResult(null, score.penalties, 'Not my order', '#F2B134');
      console.log(`[Customer] sent back: not ${MENU[this.order.item].name}`);
      return;
    }
    this.piece = piece;
    this.phase = 'reaching';
    this.t = 0;
    const geta = stations.get(StationKind.Geta);
    if (geta) this.getaPos.copy(geta.pos).add(this.tmp.set(0, 0.02, 0));
    this.figure.worldToLocal(this.getaPos);
    e.setValue(Customer, 'state', CustomerState.Reaching);
    // The other half of a bonito pair comes next, as the same order.
    this.pairNext = pairRest(this.order.item, item);
    dayTally.grade(score.grade);
    // How the piece was made decides how many more they order.
    const counted = done + (this.pairNext ? 0 : 1);
    let next = orders;
    if (score.grade === 'Excellent') next = Math.min(MAX_ORDERS_PER_CUSTOMER, orders + 1);
    else if (score.grade === 'Poor') next = Math.max(counted, orders - 1);
    else if (score.grade === 'Bad') next = counted;
    e.setValue(Customer, 'orders', next);
    if (score.grade === 'Bad') this.pairNext = null;
    this.showResult(score.grade, score.penalties);
    const bar = this.world.getSystem(TurnSystem)?.barEntity;
    if (bar) bar.setValue(Bar, 'served', (bar.getValue(Bar, 'served') ?? 0) + 1);
    console.log(
      `[Customer] served ${MENU[item].name}: ${score.grade}; ${score.penalties.join(',') || 'nothing to improve'}; orders ${counted}/${next}`,
    );
  }

  /** The grade (none for a piece sent back), what to improve, and a line of words under it (none after a grade). */
  private showResult(grade: string | null, penalties: readonly IconKind[], words = '', color = '#ffffff', last = grade ?? 'Sent back'): void {
    this.resultSprite.visible = !!words;
    if (words) setSpriteText(this.resultSprite, words, { color });
    for (const [g, sprite] of this.gradeSprites) sprite.visible = g === grade;
    let i = 0;
    const n = penalties.length;
    for (const [kind, sprite] of this.icons) {
      const shown = penalties.includes(kind);
      sprite.visible = shown;
      if (shown) {
        sprite.position.set((i - (n - 1) / 2) * 0.06, -0.09, 0);
        i++;
      }
    }
    this.resultGroup.visible = true;
    this.resultTime = RESULT_SECONDS;
    this.entity.setValue(Customer, 'lastGrade', last);
  }

  /** A short word over the head (a thank-you, no tea after all). */
  private say(text: string, color: string): void {
    this.sayText = text;
    this.sayColor = color;
    this.sayTime = SAY_SECONDS;
  }

  /** On the way in from the door, distance s along it, facing the way they walk (seated: the bar). */
  private placeOnWay(s: number, dir: number): void {
    const first = s <= FIRST_LEG;
    const a = first ? DOOR : TURN;
    const b = first ? TURN : SEAT;
    const k = first ? s / FIRST_LEG : (s - FIRST_LEG) / (WAY_LENGTH - FIRST_LEG);
    this.figure.position.lerpVectors(a, b, Math.min(1, Math.max(0, k)));
    if (dir) {
      this.tmp.subVectors(b, a).multiplyScalar(dir);
      this.figure.rotation.y = Math.atan2(this.tmp.x, this.tmp.z);
    } else {
      this.figure.rotation.y = 0;
    }
  }

  private startLeg(from: Vector3, to: Vector3): void {
    this.legFrom.copy(from);
    this.legTo.copy(to);
    this.legS = 0;
    this.legLen = from.distanceTo(to);
  }

  /** Along the leg being walked outside or through the door, facing the way they walk; true at its end. */
  private walkLeg(delta: number): boolean {
    this.legS = Math.min(this.legLen, this.legS + WALK_PACE * delta);
    const k = this.legLen > 0 ? this.legS / this.legLen : 1;
    this.figure.position.lerpVectors(this.legFrom, this.legTo, k);
    this.tmp.subVectors(this.legTo, this.legFrom);
    if (this.tmp.lengthSq() > 0) this.figure.rotation.y = Math.atan2(this.tmp.x, this.tmp.z);
    return this.legS >= this.legLen;
  }

  /** Has the door slid open (or shut), starting it (with its rattle) if it is not on its way; true once it is there. */
  private setDoor(open: boolean): boolean {
    const want = open ? 1 : 0;
    if (this.doorWanted !== want) {
      this.doorWanted = want;
      playDoor();
      console.log(`[Customer] the door ${open ? 'opens' : 'shuts'}`);
    }
    return this.doorOpen === want;
  }

  /** Slides the door toward where it is wanted, eased at both ends. */
  private updateDoor(delta: number): void {
    if (this.doorOpen === this.doorWanted) return;
    this.door ??= this.world.scene.getObjectByName('LatticeDoor') ?? null;
    const dir = this.doorWanted > this.doorOpen ? 1 : -1;
    this.doorOpen = Math.min(1, Math.max(0, this.doorOpen + (dir * delta) / DOOR_SECONDS));
    if (this.door) {
      const k = this.doorOpen;
      this.door.position.x = -DOOR_SLIDE * k * k * (3 - 2 * k);
    }
  }

  /** From just inside the door: out through it (it opens and shuts), and away to the left. */
  private goOut(seated: boolean): void {
    this.phase = 'exiting';
    this.step = 0;
    this.outSeated = seated;
    staff.guestAtDoor = false;
  }

  /** Done: a thank-you, and they go (the check is the cashier's, off-screen). */
  private finish(): void {
    tea.wanted = false;
    this.say('Thank you!', '#FFD86B');
    console.log('[Customer] thank you: leaving');
    this.leave();
  }

  private leave(): void {
    this.phase = 'leaving';
    this.t = 0;
    this.walkS = WAY_LENGTH;
    this.entity.setValue(Customer, 'state', CustomerState.Leaving);
  }

  /** The tea: thanked for when it comes; given up on after a while, with one order fewer. */
  private updateTea(delta: number): void {
    if (tea.justServed) {
      tea.justServed = false;
      if (tea.wanted) {
        tea.wanted = false;
        this.say('Thank you', '#ffffff');
        console.log('[Customer] thanks for the tea');
      }
    }
    if (!tea.wanted) return;
    this.teaWait += delta;
    if (this.teaWait < TEA_PATIENCE_SECONDS) return;
    tea.wanted = false;
    const e = this.entity;
    const done = e.getValue(Customer, 'ordersDone') ?? 0;
    const orders = e.getValue(Customer, 'orders') ?? ORDERS_PER_CUSTOMER;
    e.setValue(Customer, 'orders', Math.max(done + 1, orders - 1));
    this.say('No tea, then', '#F2B134');
    console.log('[Customer] no tea came: one order fewer');
  }

  /** The word over the head, redrawn only when it changes. */
  private updateWords(delta: number): void {
    if (this.sayTime > 0) this.sayTime -= delta;
    let text = '';
    let color = '#ffffff';
    if (this.sayTime > 0) {
      text = this.sayText;
      color = this.sayColor;
    } else if (tea.wanted) {
      text = 'Tea, please';
    }
    if (text === this.wordsText) return;
    this.wordsText = text;
    this.words.visible = !!text;
    if (!text) return;
    setSpriteText(this.words, text, { color });
  }

  private dominantHand(): Mesh {
    return this.entity.getValue(Customer, 'leftHanded') ? this.handL : this.handR;
  }

  update(delta: number): void {
    this.updateDoor(delta);
    if (this.phase === 'closed') {
      service.order = null;
      staff.guestAtDoor = false;
      if (!chef.open || day.closing) return;
      // Open: the first customer comes in at the entrance.
      this.newCustomer(false);
    }
    this.syncOrder();
    if (this.resultTime > 0) {
      this.resultTime -= delta;
      if (this.resultTime <= 0) this.resultGroup.visible = false;
    }
    const hand = this.dominantHand();
    this.handRest.set(hand === this.handL ? HAND_REST_X : -HAND_REST_X, 0.77, 0.25);
    this.t += delta;
    this.updateTea(delta);
    switch (this.phase) {
      case 'arriving': {
        if (day.closing && this.step < 2) {
          // The noren is in before they are through the door: nobody more is seated today.
          this.setDoor(false);
          this.closeDay('nobody seated');
          break;
        }
        if (this.step === 0) {
          if (this.walkLeg(delta)) this.step = 1;
        } else if (this.step === 1) {
          // Before the door, facing it, until it is open.
          this.figure.rotation.y = 0;
          if (this.setDoor(true)) {
            this.startLeg(BEFORE_DOOR, DOOR);
            this.step = 2;
          }
        } else if (this.walkLeg(delta)) {
          // In, and the door shut behind them.
          this.setDoor(false);
          this.placeOnWay(0, 0);
          this.phase = 'door';
        }
        break;
      }
      case 'door': {
        if (day.closing) {
          // The noren is in: nobody more is seated today, and they go out again.
          this.goOut(false);
          break;
        }
        // Shown in by the part-timer when called in; otherwise they walk in on their own.
        staff.guestAtDoor = true;
        if (staff.partTimer && !staff.guideReady) break;
        staff.guestAtDoor = false;
        staff.guideReady = false;
        this.phase = 'entering';
        break;
      }
      case 'entering': {
        this.walkS = Math.min(WAY_LENGTH, this.walkS + WALK_PACE * delta);
        const seated = this.walkS >= WAY_LENGTH;
        this.placeOnWay(this.walkS, seated ? 0 : 1);
        if (seated) this.phase = 'waiting';
        break;
      }
      case 'reaching': {
        const k = Math.min(1, this.t / REACH_SECONDS);
        hand.position.lerpVectors(this.handRest, this.getaPos, k);
        if (k >= 1) {
          if (this.piece) {
            // The served copy shares its materials (and slice looks) with the case: keep them; its own shari and neta go.
            releasePiece(this.piece.object3D);
            this.piece.object3D?.removeFromParent();
            this.piece.dispose({ disposeResources: false });
            this.piece = null;
          }
          this.phase = 'returning';
          this.t = 0;
          this.entity.setValue(Customer, 'state', CustomerState.Eating);
          this.entity.setValue(Customer, 'handKnown', true);
          this.entity.setValue(Customer, 'eaten', (this.entity.getValue(Customer, 'eaten') ?? 0) + 1);
        }
        break;
      }
      case 'returning': {
        const k = Math.min(1, this.t / RETURN_SECONDS);
        hand.position.lerpVectors(this.getaPos, this.handRest, k);
        if (k >= 1) {
          const e = this.entity;
          if (this.pairNext) {
            // The bonito's other half, same wasabi.
            e.setValue(Customer, 'item', this.pairNext);
            this.pairNext = null;
            this.phase = 'waiting';
            e.setValue(Customer, 'state', CustomerState.Waiting);
            console.log(`[Customer] and the ${MENU[e.getValue(Customer, 'item') as MenuId].name.toLowerCase()}`);
            break;
          }
          const done = (e.getValue(Customer, 'ordersDone') ?? 0) + 1;
          e.setValue(Customer, 'ordersDone', done);
          if (done >= (e.getValue(Customer, 'orders') ?? ORDERS_PER_CUSTOMER) || day.closing) {
            console.log(`[Customer] done after ${done} orders${day.closing ? ' (last orders)' : ''}`);
            this.finish();
          } else {
            this.newOrder();
            this.phase = 'waiting';
            e.setValue(Customer, 'state', CustomerState.Waiting);
            if (this.teaPlanned && !this.teaAsked) {
              // After the first piece, some ask for tea.
              this.teaAsked = true;
              this.teaWait = 0;
              tea.wanted = true;
              console.log('[Customer] tea, please');
            }
          }
        }
        break;
      }
      case 'leaving': {
        this.walkS = Math.max(0, this.walkS - WALK_PACE * delta);
        this.placeOnWay(this.walkS, -1);
        if (this.walkS <= 0) {
          this.resultGroup.visible = false;
          tea.clear = true;
          this.goOut(true);
        }
        break;
      }
      case 'exiting': {
        if (this.step === 0) {
          // At the door, facing it, until it is open.
          this.figure.rotation.y = Math.PI;
          if (this.setDoor(true)) {
            this.startLeg(DOOR, BEFORE_DOOR);
            this.step = 1;
          }
        } else if (this.step === 1) {
          if (this.walkLeg(delta)) {
            this.setDoor(false);
            this.startLeg(BEFORE_DOOR, AWAY);
            this.step = 2;
          }
        } else if (this.walkLeg(delta)) {
          // Out of sight behind the front wall. A nigiri stage ends with its last customer.
          if (this.outSeated && stage.on && customerLeft()) day.closing = true;
          if (day.closing) this.closeDay(this.outSeated ? 'the last customer has left' : 'nobody seated');
          else this.newCustomer(false);
        }
        break;
      }
    }
    this.updateWords(delta);
  }

  /** Out of the door for the day: the day's results are final. */
  private closeDay(why: string): void {
    this.phase = 'closed';
    this.figure.visible = false;
    this.resultGroup.visible = false;
    staff.guestAtDoor = false;
    tea.wanted = false;
    tea.clear = true;
    day.closed = true;
    console.log(`[Customer] ${why}: closed for the day`);
  }
}
