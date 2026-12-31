import { Color, createSystem, type Entity, Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from '@iwsdk/core';
import { coach } from './coach.js';
import { knifeApi } from './cutting-system.js';
import { COLOR_DONE, COLOR_WARN, feedback } from './feedback.js';
import { chef, day, prep, prepCleaned, progress, type Side, tap } from './game-state.js';
import { onHandsChanged } from './handedness.js';
import { hands, RubTracker } from './hands.js';
import { stage } from './stage.js';
import { overStation, stations } from './station-system.js';
import { Bar, Chef, Held, StationKind } from './sushi-components.js';
import { TurnSystem } from './turn-system.js';
import {
  DRY_HANDS_SECONDS,
  PIECES_PER_WASH,
  RUB_WASH_CLOTH,
  RUB_WIPE_BOARD,
  WASH_HANDS_SECONDS,
  WASH_KEEP_SECONDS,
} from './tuning.js';

import { seg } from './scene-assets/lib/detail.js';
/** For the soap (src/soap-system.ts): the rinsing starts over. */
export const washApi = { restart: (): void => undefined };

/** Hands under the water this long without soap, at the opening: the soap is asked for. */
const NEED_SOAP_SECONDS = 0.5;
/** Both hands over the sink this long for a wash, the tap shut, before it counts as washing with no water: they come over it on the way from the soap to the lever. */
const NO_WATER_SECONDS = 1.5;
const COLOR_UNWASHED = new Color('#8C8C8C');
const COLOR_TOWEL = new Color('#F2D35B');
const COLOR_WET = new Color('#5FB8FF');
const HAND_FIELDS = [
  ['leftDirt', 'leftNeedsWash', 'leftNeedsTowel', 'leftWet', 'leftHolding'],
  ['rightDirt', 'rightNeedsWash', 'rightNeedsTowel', 'rightWet', 'rightHolding'],
] as const;

/**
 * Hand and board hygiene.
 *  - Before the work and after it (the start, the end of the prep, the end of
 *    the day): soap (src/soap-system.ts), then open the tap and hold both hands under it for a few seconds
 *    (side by side: no rubbing, a headset loses hands that cover each
 *    other), then take the towel at the sink's front edge with one hand, a
 *    pinch or a fist, to dry both. Service starts when the hands are dry.
 *  - While working, in the prep and in service: water only (in service soap
 *    taints the food), towel after.
 *  - Dirt builds up with every piece; at 1.0 the hand needs washing.
 *  - The wet cloth wipes the board clean (the cloth gets dirty) and is
 *    washed in the sink, which washes the hands along with it.
 * Small rings under each palm show grey (needs washing), yellow (needs the
 * towel) or blue (wet from tezu); no ring means clean and dry.
 */
export class HygieneSystem extends createSystem({}) {
  private chefEntity!: Entity;
  /** The wash after the day's work has been asked for. */
  private endWashAsked = false;
  /** Seconds both hands have waited over the sink with the tap shut, a wash due. */
  private noWater = 0;
  private handRings!: [Mesh<RingGeometry, MeshBasicMaterial>, Mesh<RingGeometry, MeshBasicMaterial>];
  /** Seconds each hand has been under the water this visit. */
  private readonly washTime = [0, 0];
  /** Seconds since a hand was last at the sink. */
  private awayTime = 0;
  /** Seconds the towel has been held. */
  private dryTime = 0;
  // Rinsing in the basin counts only the rubbing (horizontal) travel.
  private clothRub = new RubTracker(true);
  /** One wash (or rinse) per visit: re-armed once the hands (or the cloth) leave the sink. */
  private washArmed = true;
  private rinseArmed = true;
  private boardRub = new RubTracker();
  private clothHome = new Vector3();
  private clothHomeSet = false;
  private clothSide: Side | null = null;
  /** This hold of the cloth has already been marked as taken with the piece in hand. */
  private clothMarked = false;
  private readonly tmp = new Vector3();
  /** Progress 0..1 of the washing, drying or wiping going on, for the debug panel (the player sees feedback.progress). */
  rubProgress = 0;

  init(): void {
    washApi.restart = () => {
      this.washTime[0] = this.washTime[1] = 0;
      this.washArmed = true;
    };
    // The cloth crosses over with the chef's hands (src/handedness.ts): its home is taken again.
    this.cleanupFuncs.push(onHandsChanged(() => (this.clothHomeSet = false)));
    this.chefEntity = this.world.createTransformEntity();
    this.chefEntity.object3D!.name = 'Chef';
    this.chefEntity.addComponent(Chef, {});

    const makeRing = (name: string) => {
      const ring = new Mesh(
        new RingGeometry(0.028, 0.038, seg(24)),
        new MeshBasicMaterial({ color: COLOR_UNWASHED, transparent: true, opacity: 0.85 }),
      );
      ring.name = name;
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      this.world.createTransformEntity(ring);
      return ring;
    };
    this.handRings = [makeRing('HandRing_left'), makeRing('HandRing_right')];
  }

  update(delta: number): void {
    this.rubProgress = 0;
    const cloth = stations.get(StationKind.WetCloth);
    if (cloth && !this.clothHomeSet) {
      cloth.entity.object3D!.getWorldPosition(this.clothHome);
      this.clothHomeSet = true;
    }

    this.updateWash(delta);

    // --- wet cloth: pick up, wipe the board, wash it in the sink ---
    this.updateCloth();
    // The shop's order: neta, tezu, rice, shaping, serve, and only then the
    // cloth. Held while the piece's neta or rice is in hand, it marks the
    // piece down (hygiene) and the master says so, once a hold.
    if (this.clothSide === null) {
      this.clothMarked = false;
    } else if (!this.clothMarked && chef.open && (progress.hasNeta || progress.hasRice)) {
      this.clothMarked = true;
      chef.clothWithNeta = true;
      feedback.flash(StationKind.WetCloth, COLOR_WARN);
      // The word over the board, in front of the chef (the cloth sits at the edge of the view).
      coach.mistake('clothWithNeta', StationKind.CuttingBoard);
      console.log('[Hygiene] the cloth with the piece in hand: wipe after serving');
    }

    this.updateTowel(delta);

    if (day.closed && !this.endWashAsked) {
      this.endWashAsked = true;
      // The day's work is over: a last wash with soap. A stage ends with its result (the next one starts with a wash).
      if (!stage.on && !stage.prep) {
        chef.soapDue = true;
        for (const h of chef.hands) h.needsWash = true;
        console.log('[Hygiene] the work is over: wash the hands with soap');
      }
    }

    // --- hints ---
    if (chef.hands[0].needsWash || chef.hands[1].needsWash || chef.clothDirty) {
      feedback.hints.add(StationKind.Sink);
      if (chef.soapDue && !chef.soaped) feedback.hints.add(StationKind.Soap);
    }
    if (chef.hands[0].needsTowel || chef.hands[1].needsTowel) feedback.hints.add(StationKind.Towel);
    if (chef.boardDirt >= 1) feedback.hints.add(StationKind.WetCloth);

    progress.clothHeld = this.clothSide !== null;
    this.updateRings();
    this.sync();
  }

  private washed(): void {
    for (const h of chef.hands) {
      h.dirt = 0;
      h.needsWash = false;
      h.needsTowel = true;
      h.wet = false;
    }
    chef.soaped = false;
    chef.soapDue = false;
    console.log('[Hygiene] hands washed');
  }

  /**
   * Washing the hands: each is timed on its own while it is under the
   * faucet. One the headset loses there goes on being washed while the other
   * is seen; with both lost, the time waits where it is.
   */
  private updateWash(delta: number): void {
    const [a, b] = chef.hands;
    // Not while a whole fish is washed in the basin (the hands are working on it),
    // nor again while the washed hands wait for the towel. In the prep only a wash that is due counts: hands over the
    // sink are at other work there, or only pointing (the owner, 2027-01-01: no judging but when washing the hands).
    const due = a.needsWash || b.needsWash;
    const free = a.holding === Held.None && b.holding === Held.None && !prep.washBusy && (due || !prep.active);
    const waiting = chef.hands.every((h) => h.needsTowel && !h.needsWash && h.dirt === 0);
    let anyOver = false;
    let anySeen = false;
    for (const hand of hands.all) {
      // A lost hand keeps its last place (src/hand-reader.ts).
      if (!overStation(hand.palm, StationKind.Sink)) continue;
      anyOver = true;
      if (hand.tracked) anySeen = true;
    }
    this.awayTime = anyOver && free ? 0 : this.awayTime + delta;
    const over = !tap.on && due && (!chef.soapDue || chef.soaped) && hands.all.every((h) => overStation(h.palm, StationKind.Sink));
    this.noWater = over ? this.noWater + delta : 0;
    if (!free || this.awayTime >= WASH_KEEP_SECONDS) {
      this.washTime[0] = this.washTime[1] = 0;
      this.washArmed = true;
      return;
    }
    if (!this.washArmed || waiting) return;
    if (!tap.on) {
      // No water: noted once both hands stay there for a wash, its soap on them.
      if (this.noWater >= NO_WATER_SECONDS) tap.wash();
      // What was washed so far waits, its gauge still shown.
      const held = (this.washTime[0] + this.washTime[1]) / (2 * WASH_HANDS_SECONDS);
      if (held > 0) feedback.progress(StationKind.Sink, held);
      return;
    }
    if (anySeen) {
      for (let i = 0; i < 2; i++) {
        if (!overStation(hands.all[i].palm, StationKind.Sink)) continue;
        this.washTime[i] = Math.min(WASH_HANDS_SECONDS, this.washTime[i] + delta);
      }
    }
    const [l, r] = this.washTime;
    if (chef.soapDue && !chef.soaped) {
      // This wash needs soap first: said soon, not after the whole wash.
      if (Math.min(l, r) < NEED_SOAP_SECONDS) return;
      feedback.flash(StationKind.Soap, COLOR_WARN);
      coach.mistake('needSoap', StationKind.Soap);
      console.log('[Hygiene] this wash needs soap');
      this.washArmed = false;
      return;
    }
    this.rubProgress = (l + r) / (2 * WASH_HANDS_SECONDS);
    feedback.progress(StationKind.Sink, this.rubProgress);
    if (l < WASH_HANDS_SECONDS || r < WASH_HANDS_SECONDS) return;
    this.washed();
    coach.done('washHands');
    feedback.flash(StationKind.Sink, COLOR_DONE);
    this.washArmed = false;
  }

  /** The towel: either hand holding it, with a pinch or a fist, dries both. */
  private updateTowel(delta: number): void {
    const needsWash = chef.hands[0].needsWash || chef.hands[1].needsWash;
    const needsTowel = chef.hands[0].needsTowel || chef.hands[1].needsTowel;
    let held = false;
    for (let i = 0; i < 2; i++) {
      const hand = hands.all[i];
      if (!hand.tracked || chef.hands[i].holding !== Held.None) continue;
      if (!overStation(hand.palm, StationKind.Towel) && !overStation(hand.grasp, StationKind.Towel)) continue;
      // In the prep a pinch here may be for the sink's other work: only a fist is surely for the towel.
      if (chef.hands[i].needsWash && (hand.fistStart || (hand.pinchStart && !prep.active))) {
        feedback.flash(StationKind.Towel, COLOR_WARN); // wash first
        coach.mistake('washFirst', StationKind.Towel);
      }
      if (hand.pinch || hand.fist) held = true;
    }
    if (!held || !needsTowel || needsWash) {
      this.dryTime = 0;
      return;
    }
    this.dryTime += delta;
    this.rubProgress = Math.min(1, this.dryTime / DRY_HANDS_SECONDS);
    feedback.progress(StationKind.Towel, this.rubProgress);
    if (this.dryTime < DRY_HANDS_SECONDS) return;
    this.dryTime = 0;
    for (const h of chef.hands) {
      h.needsTowel = false;
      h.wet = false;
    }
    feedback.flash(StationKind.Towel, COLOR_DONE);
    coach.done('towel');
    console.log('[Hygiene] hands dried');
    if (!chef.open && prep.active) {
      // After the prep and the cleaning, this is the opening wash: the noren may go out.
      if (prepCleaned()) {
        prep.washedAfter = true;
        console.log('[Hygiene] hands clean for opening: hang the noren');
      } else {
        console.log('[Hygiene] hands dried; the prep goes on');
      }
    } else if (!chef.open) {
      chef.open = true;
      console.log('[Hygiene] bar is open');
    }
  }

  private updateCloth(): void {
    const info = stations.get(StationKind.WetCloth);
    if (!info) return;
    const clothObject = info.entity.object3D!;
    if (this.clothSide === null) {
      for (let i = 0; i < 2; i++) {
        const hand = hands.all[i];
        if (!hand.tracked || chef.hands[i].holding !== Held.None) continue;
        if (!hand.pinchStart) continue;
        // Closing the fingers moves the pinch by some centimetres: where it was aimed or where it closed, either counts.
        const aim = hand.pinchPoint(this.tmp);
        if (overStation(aim, StationKind.WetCloth) || overStation(hand.grasp, StationKind.WetCloth)) {
          // The knife's handle lies beside the cloth: the nearer of the two is meant.
          const toCloth = Math.min(Math.hypot(aim.x - info.pos.x, aim.z - info.pos.z), Math.hypot(hand.grasp.x - info.pos.x, hand.grasp.z - info.pos.z));
          const toKnife = Math.min(knifeApi.handleDistance(aim), knifeApi.handleDistance(hand.grasp));
          if (i === chef.riceSide && toKnife < toCloth) continue;
          this.clothSide = i as Side;
          chef.hands[i].holding = Held.Cloth;
          coach.done('takeCloth');
          console.log('[Hygiene] cloth picked up');
        }
      }
      return;
    }
    const side = this.clothSide;
    const hand = hands.all[side];
    if (hand.tracked) clothObject.position.copy(hand.grasp);
    this.tmp.copy(hand.grasp);

    // Wipe the board: the cloth travels over it.
    const board = stations.get(StationKind.CuttingBoard);
    const onBoard = !!board && overStation(this.tmp, StationKind.CuttingBoard) && this.tmp.y < board.pos.y + 0.08;
    const wiped = this.boardRub.update(this.tmp, onBoard);
    if (onBoard && chef.boardDirt > 0) {
      this.rubProgress = Math.min(1, wiped / RUB_WIPE_BOARD);
      feedback.progress(StationKind.CuttingBoard, this.rubProgress);
    }
    if (wiped >= RUB_WIPE_BOARD && chef.boardDirt > 0) {
      chef.boardDirt = 0;
      chef.clothDirty = true;
      this.boardRub.reset();
      feedback.flash(StationKind.CuttingBoard, COLOR_DONE);
      coach.done('wipeBoard');
      console.log('[Hygiene] board wiped; the cloth is dirty now');
    }

    // Wash the cloth under the faucet: hands get washed along with it.
    const inSink = overStation(this.tmp, StationKind.Sink);
    if (!inSink) this.rinseArmed = true;
    // With the tap shut the count waits where it is.
    const dry = inSink && this.rinseArmed && !tap.wash();
    const washed = dry ? this.clothRub.distance : this.clothRub.update(this.tmp, inSink && this.rinseArmed);
    if (inSink && this.rinseArmed) {
      this.rubProgress = Math.min(1, washed / RUB_WASH_CLOTH);
      feedback.progress(StationKind.Sink, this.rubProgress);
    }
    if (washed >= RUB_WASH_CLOTH) {
      this.rinseArmed = false;
      chef.clothDirty = false;
      this.washed();
      this.clothRub.reset();
      feedback.flash(StationKind.Sink, COLOR_DONE);
      coach.done('rinseCloth');
      console.log('[Hygiene] cloth washed');
    }

    if (hand.pinchEnd || !hand.tracked) {
      // Put down: the cloth goes back to its place beside the knife.
      clothObject.position.copy(this.clothHome);
      chef.hands[side].holding = Held.None;
      this.clothSide = null;
      this.boardRub.reset();
      this.clothRub.reset();
    }
  }

  private updateRings(): void {
    for (let i = 0; i < 2; i++) {
      const hand = hands.all[i];
      const ring = this.handRings[i];
      const state = chef.hands[i];
      const color = state.needsWash ? COLOR_UNWASHED : state.needsTowel ? COLOR_TOWEL : state.wet ? COLOR_WET : null;
      if (!hand.tracked || !color) {
        ring.visible = false;
        continue;
      }
      ring.visible = true;
      ring.position.copy(hand.palm);
      ring.position.y -= 0.015;
      ring.material.color.copy(color);
    }
  }

  private sync(): void {
    const e = this.chefEntity;
    for (let i = 0; i < 2; i++) {
      const h = chef.hands[i];
      const f = HAND_FIELDS[i];
      e.setValue(Chef, f[0], h.dirt);
      e.setValue(Chef, f[1], h.needsWash);
      e.setValue(Chef, f[2], h.needsTowel);
      e.setValue(Chef, f[3], h.wet);
      e.setValue(Chef, f[4], h.holding);
    }
    e.setValue(Chef, 'soaped', chef.soaped);
    e.setValue(Chef, 'soapDuringService', chef.soapDuringService);
    e.setValue(Chef, 'knifeUnwiped', chef.knifeUnwiped);
    e.setValue(Chef, 'boardDirt', chef.boardDirt);
    e.setValue(Chef, 'clothDirty', chef.clothDirty);
    e.setValue(Chef, 'knifeDirty', chef.knifeDirty);
    const bar = this.world.getSystem(TurnSystem)?.barEntity;
    if (bar && bar.getValue(Bar, 'open') !== chef.open) bar.setValue(Bar, 'open', chef.open);
  }
}

/** Called when a piece is served: rice and fish oils build up on both hands. */
export function addPieceDirt(): void {
  for (const h of chef.hands) {
    h.dirt = Math.min(1, h.dirt + 1 / PIECES_PER_WASH);
    if (h.dirt >= 1) h.needsWash = true;
  }
}
