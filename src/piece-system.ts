import {
  BoxGeometry,
  createSystem,
  type Entity,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RingGeometry,
  SphereGeometry,
  type Material,
  Quaternion,
  type Sprite,
  Vector3,
} from '@iwsdk/core';
import { GunkanAssembly } from './assembly/gunkan.js';
import { InariAssembly } from './assembly/inari.js';
import { MakiAssembly } from './assembly/maki.js';
import { NigiriAssembly } from './assembly/nigiri.js';
import { type Assembly, normYaw, type PieceCore } from './assembly/types.js';
import { coach, type Grade } from './coach.js';
import { customerApi } from './customer-system.js';
import { COLOR_DONE, COLOR_WARN, feedback } from './feedback.js';
import { canTakeRice } from './pantry.js';
import { chef, type JudgeKind, knifeTurn, prawn, prep, progress, service, shari, type Side } from './game-state.js';
import type { HandReader } from './hand-reader.js';
import { sideSign } from './handedness.js';
import { hands, RubTracker } from './hands.js';
import { addPieceDirt } from './hygiene-system.js';
import { type MenuId, type NetaId, type PieceKind, TSUME_NETA } from './menu.js';
import { tsumeApi } from './prep-api.js';
import { Steady } from './steady.js';
import {
  DIAGONAL_DEG,
  TSUME_PIECE_RUB,
} from './tuning.js';
import { type PieceResult, scorePiece } from './scoring.js';
import { playPick, playRustle, playTone } from './sfx.js';
import { overStation, stations } from './station-system.js';
import { Held, Judge, NigiriStage, Piece, PieceKindValue, StationKind } from './sushi-components.js';
import { makeNetaMaterial, NetaPattern, restMaterial } from './scene-assets/lib/neta-material.js';
import { ownPieceGeometry, Shari, SHARI_HALF_LENGTH, SHARI_HALF_WIDTH, SHARI_HEIGHT } from './scene-assets/lib/nigiri-form.js';
import { makeTextSprite } from './text-sprites.js';
import {
  FRESH_SECONDS,
  JUDGE_EXCELLENT_MS,
  JUDGE_GOOD_MS,
  JUDGE_POOR_MS,
  RICE_BACK_DEG,
  RICE_BACK_SECONDS,
  RICE_HOOK_DEG,
  RICE_SCOOP_DEG,
  RICE_OPEN_DEG,
  TEZU_OVER_RIM,
  TEZU_RADIUS,
  TUB_REACH_Y,
  TUB_STAY_SECONDS,
  SERVE_HOLD_SECONDS,
  STALE_SECONDS,
  TEMPO_MS,
  JOIN_DISTANCE,
  TOUCH_DISTANCE,
} from './tuning.js';

import { seg, seg2 } from './scene-assets/lib/detail.js';
const WASABI_DAB_DISTANCE = 0.05;
const WASABI_TOUCH_HEIGHT = 0.035;
const JUDGE_TEXT_SECONDS = 0.8;
/** A held neta or rice lies this far off the palm's skin (m). */
const ON_PALM = 0.002;
const UP = new Vector3(0, 1, 0);
const IDENTITY = new Quaternion();
/** The rice hand counts as "gone to the tub" when it drops below the counter on its own side (the right; a left-handed chef's left), beside the body. */
const TUB_MAX_Y = 0.65;
const TUB_MIN_X = 0.25;
const TUB_MIN_Z = -0.15;
const COUNTER_Y = 0.72;
/** How fast the shari takes its next shape when pressed (stages per second: a touch shows in about 0.2 s). */
const SHAPE_RATE = 5;
/** Shari: packed grains of slightly warm white rice. */
const SHARI_MATERIAL = restMaterial(makeNetaMaterial('shari', NetaPattern.Shari, '#F4F0E7', '#DCD2BF', [SHARI_HALF_LENGTH * 2, SHARI_HEIGHT, SHARI_HALF_WIDTH * 2], 0.7, 0.3));

/** Let the cutting system start a nigiri without importing this class. */
export const pieceApi = {
  /** A piece is in progress (a slice exists, a gunkan is being made...): nothing else can start. */
  hasNeta: (): boolean => false,
  /** A saku may be taken up and sliced now: no piece in progress, or a roll waiting for its core (the tekka's tuna). */
  sliceWanted: (): boolean => true,
  /** A slice was cut from a saku and lies on the board at `at` (a nigiri's topping, or a waiting roll's core). */
  cut: (_neta: NetaId, _skinRight: boolean, _at: Vector3): void => undefined,
  /** A ready-cut piece was taken from the case straight onto this hand, either one. */
  take: (_neta: NetaId, _side: Side): void => undefined,
  /** An inari pouch was taken from the case onto this hand; false if another piece is in progress. */
  takeAge: (_side: Side): boolean => false,
};

/**
 * The piece being made, whatever its kind, and what all kinds share:
 *  - the rice hand dips in the tezu (beat 1), reaches down to the rice tub
 *    on the right and hooks its fingers into the rice (beat 2, judged; a
 *    hand whose hook was not seen still comes back up with rice); a fist
 *    rounds it;
 *  - wasabi with the index finger (where it goes is the kind's);
 *  - a ring shrinks to a target ring on every beat, and each timed touch is
 *    judged Excellent / Good / Poor / Bad;
 *  - once done: pinch, carry over the case, let go on the geta (turning the
 *    hand turns the piece), hold a fist over the geta to serve; scored.
 * Each kind (src/assembly/) builds the piece up to Done: NigiriAssembly
 * (slice, join, three touches, roll over, half turn), GunkanAssembly
 * (nori strip, wrap, topping on), InariAssembly (pouch, fill, fold shut)
 * and MakiAssembly (nori on the mat, spread, fillings, roll, squeeze, cut).
 * The first ingredient decides the kind: a cut or taken slice makes a
 * nigiri, a nori strip a gunkan, a pouch an inari, a half sheet a roll.
 */
export class PieceSystem extends createSystem({}) implements PieceCore {
  entity!: Entity;
  piece!: Group;
  rice!: Mesh<Shari['geometry'], Material>;
  readonly shari = new Shari();
  shariLevel = 0;
  wasabiBlob!: Mesh<SphereGeometry, MeshStandardMaterial>;
  readonly focus = new Vector3();
  readonly netaOnBoard = new Vector3();
  kind: PieceKind | null = null;
  stage: string = NigiriStage.None;
  netaId: NetaId = 'LeanTuna';
  hasNeta = false;
  netaHeld = false;
  netaPassing = false;
  hasRice = false;
  wasabi: 'none' | 'finger' | 'neta' = 'none';
  readonly judges: JudgeKind[] = [Judge.None, Judge.None, Judge.None, Judge.None];
  cutAge = 0;
  skinRight = true;
  pieceYaw = 0;
  boardWasDirty = false;

  private nigiri!: NigiriAssembly;
  private gunkan!: GunkanAssembly;
  private inari!: InariAssembly;
  private maki!: MakiAssembly;
  private beatRing!: Mesh<RingGeometry, MeshBasicMaterial>;
  private targetRing!: Mesh<RingGeometry, MeshBasicMaterial>;
  private judgeSprites = new Map<JudgeKind, Sprite>();
  private judgeTime = 0;
  private judgeShown: Sprite | null = null;
  private holdBar!: Mesh<BoxGeometry, MeshBasicMaterial>;
  private phaseStart: number | null = null;
  private metronomeUntil = 0;
  private lastBeat = -1;
  private inTub = false;
  /** The rice hand's straightest fingers since it went into the tub (degrees); a dry hand has been told so. */
  private tubOpenHook = 0;
  /** How the hand was turned as it went into the tub: a scoop turns it from there. */
  private readonly tubTurn = new Quaternion();
  private toldDry = false;
  /** Seconds the hand has been down in the tub this time (a hand lost there counts on): a shorter stay was only passing. */
  private tubTime = 0;
  private toldEmpty = false;
  /** The rice has been away from the ohitsu since it was taken: only then can it go back in. */
  private riceAway = false;
  /** The rice hand's most bent fingers since it came back over the ohitsu (degrees), and how long it has been open, and open down in the tub. */
  private backHook = 0;
  private backTime = 0;
  private backLow = 0;
  /** The rice went back in on this visit: more comes only by the hook, not by lifting the hand out. */
  private hookOnly = false;
  private lastLowRight = false;
  private carryYawOffset = 0;
  private holdTime = 0;
  /** It was put there before any order: what was ordered since, and whether that is this piece. */
  private early = false;
  private askedItem: MenuId | null = null;
  private askedFits = false;
  /** The tsume brushed on (the anago and hamaguri nigiri), the brush's stroke so far, its tip. */
  private tsumed = false;
  private readonly tsumeRub = new RubTracker();
  private readonly tipAt = new Vector3();
  private readonly tmp = new Vector3();
  private readonly qYaw = new Quaternion();
  private readonly qRice = new Quaternion();
  private readonly pieceQ = new Quaternion();
  private readonly steady = new Steady();
  /** This frame's length (s), for the layout. */
  private frame = 0;
  /** The rice is tipped with its hand's palm (its rotation is put back when it leaves the hand). */
  private riceTilted = false;

  private get active(): Assembly | null {
    switch (this.kind) {
      case 'nigiri':
        return this.nigiri;
      case 'gunkan':
        return this.gunkan;
      case 'inari':
        return this.inari;
      case 'maki':
        return this.maki;
      default:
        return null;
    }
  }

  init(): void {
    this.entity = this.world.createTransformEntity();
    this.entity.object3D!.name = 'Piece';
    this.entity.addComponent(Piece, {});

    this.piece = new Group();
    this.piece.name = 'Piece';
    this.rice = new Mesh(this.shari.geometry, SHARI_MATERIAL);
    this.rice.name = 'Shari';
    // Yaw to lie along the neta, then (before the roll-over) upside down about its length.
    this.rice.rotation.order = 'YXZ';
    this.wasabiBlob = new Mesh(new SphereGeometry(0.008, seg2(10), seg2(8)), new MeshStandardMaterial({ color: '#6B9E3A', roughness: 0.8 }));
    this.wasabiBlob.name = 'WasabiDab';
    this.piece.add(this.rice, this.wasabiBlob);
    this.world.createTransformEntity(this.piece);
    this.rice.visible = this.wasabiBlob.visible = false;

    this.beatRing = new Mesh(
      new RingGeometry(0.05, 0.058, seg(32)),
      new MeshBasicMaterial({ color: '#8fd3ff', transparent: true, opacity: 0.9, depthTest: false }),
    );
    this.beatRing.name = 'BeatRing';
    this.beatRing.rotation.x = -Math.PI / 2;
    this.beatRing.renderOrder = 800;
    this.beatRing.visible = false;
    this.world.createTransformEntity(this.beatRing);
    this.targetRing = new Mesh(
      new RingGeometry(0.044, 0.05, seg(32)),
      new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthTest: false }),
    );
    this.targetRing.name = 'TargetRing';
    this.targetRing.rotation.x = -Math.PI / 2;
    this.targetRing.renderOrder = 800;
    this.targetRing.visible = false;
    this.world.createTransformEntity(this.targetRing);

    for (const judge of [Judge.Excellent, Judge.Good, Judge.Poor, Judge.Bad] as JudgeKind[]) {
      const color = judge === Judge.Excellent ? '#7CFC8C' : judge === Judge.Good ? '#8fd3ff' : judge === Judge.Poor ? '#F2D35B' : '#F2B134';
      const sprite = makeTextSprite(judge, { color, width: 0.14 });
      sprite.visible = false;
      this.world.createTransformEntity(sprite);
      this.judgeSprites.set(judge, sprite);
    }

    this.holdBar = new Mesh(new BoxGeometry(0.2, 0.012, 0.012), new MeshBasicMaterial({ color: COLOR_DONE }));
    this.holdBar.name = 'ServeHold';
    this.holdBar.visible = false;
    this.world.createTransformEntity(this.holdBar);

    this.nigiri = new NigiriAssembly(this);
    this.gunkan = new GunkanAssembly(this, this.world);
    this.inari = new InariAssembly(this);
    this.maki = new MakiAssembly(this, this.world);

    pieceApi.hasNeta = () => this.kind !== null;
    pieceApi.sliceWanted = () => this.kind === null || (this.kind === 'maki' && this.maki.wantsCore());
    pieceApi.cut = (neta, skinRight, at) => (this.kind === 'maki' ? this.maki.coreCut(neta, at) : this.nigiri.cut(neta, skinRight, at));
    pieceApi.take = (neta, side) => this.nigiri.take(neta, side);
    pieceApi.takeAge = (side) => this.inari.take(side);
  }

  /** Claims the piece for a kind; false if another kind is already in progress. */
  begin(kind: PieceKind): boolean {
    if (this.kind && this.kind !== kind) return false;
    this.kind = kind;
    this.entity.setValue(Piece, 'kind', kind);
    return true;
  }

  holdNeta(side: Side): void {
    this.netaHeld = true;
    this.netaPassing = side === chef.riceSide;
    chef.hands[side].holding = Held.Neta;
  }

  /**
   * Either hand takes the neta (the owner, 2026-12-30), but the nigiri is
   * made with it on the neta hand, the rice coming with the other: taken with
   * the rice hand, it goes over as the two hands come together.
   */
  private updatePassing(): void {
    if (!this.netaPassing) return;
    const from = hands.all[chef.riceSide];
    const to = hands.all[chef.netaSide];
    const state = chef.hands[chef.netaSide];
    if (!from.tracked || !to.tracked || state.holding !== Held.None) return;
    if (from.palm.distanceTo(to.palm) > JOIN_DISTANCE) return;
    chef.hands[chef.riceSide].holding = Held.None;
    this.holdNeta(chef.netaSide);
    playPick();
    coach.done('passNeta');
    console.log('[Piece] the neta over to the neta hand');
  }

  update(delta: number): void {
    this.frame = delta;
    const riceHand = hands.all[chef.riceSide];
    const riceState = chef.hands[chef.riceSide];
    // The shari takes the shape it is being pressed toward (a short ease, not a jump).
    const at = this.shari.stage;
    if (Math.abs(at - this.shariLevel) > 1e-4) {
      const step = SHAPE_RATE * delta;
      this.shari.shape(at < this.shariLevel ? Math.min(this.shariLevel, at + step) : Math.max(this.shariLevel, at - step));
    }

    // Freshness clock (paused while the chef faces the washing station).
    if (this.hasNeta && !chef.facingBack) {
      this.cutAge = (this.entity.getValue(Piece, 'cutAge') ?? 0) + delta;
      this.entity.setValue(Piece, 'cutAge', this.cutAge);
    }

    this.updatePassing();
    this.updateTezuAndRice(riceHand, riceState, delta);
    const active = this.active;
    if (!active) {
      // No piece yet: a nori strip starts a gunkan, a half sheet on the mat a
      // roll (a slice or a pouch comes through pieceApi).
      this.gunkan.update(delta);
      this.maki.update(delta);
    } else if (this.stage === NigiriStage.Done) {
      this.updateTsume();
      this.updatePickUp(riceHand);
    } else if (this.stage === NigiriStage.Carried) {
      this.updateCarry(riceHand);
    } else if (this.stage === NigiriStage.Placed) {
      this.updateTsume();
      this.updatePlaced(riceHand, delta);
    } else {
      active.update(delta);
    }
    this.layout();
    this.updateRhythmVisuals(delta);
    this.updateHints();
    this.publish();
  }

  // ---- tezu and rice -------------------------------------------------------

  private updateTezuAndRice(hand: HandReader, state: (typeof chef.hands)[0], delta: number): void {
    if (!hand.tracked && !this.inTub) return;
    if (!chef.open || chef.facingBack) return;
    const free = state.holding === Held.None;
    // One touch, however the hand is held: the two fingertips in the bowl.
    if (free && hand.tracked && this.atTezu(hand)) {
      if (!state.wet) {
        state.wet = true;
        this.startMetronome(3);
        feedback.flash(StationKind.Tezu, COLOR_DONE);
        coach.done('tezu');
        console.log('[Piece] tezu (beat 1)');
      }
    }
    // Reaching down to the rice tub on the rice hand's side: by zone, or by leaving the camera's view there.
    const lowRight = hand.tracked && hand.palm.y < TUB_MAX_Y && hand.palm.x * sideSign() > TUB_MIN_X && hand.palm.z > TUB_MIN_Z;
    const inZone = hand.tracked && overStation(hand.palm, StationKind.RiceTub);
    const tubHome = shari.inTub || (!prep.active && shari.step === 'done');
    // Before the knife's turn is asked: a hand with rice cannot take the knife, so it may have to give the rice back first.
    if (hand.tracked && state.holding === Held.Rice && this.riceGoesBack(hand, tubHome && this.overTub(hand.palm), delta)) {
      this.riceBack(state);
      return;
    }
    const clear = hand.tracked && !inZone && !lowRight;
    // The knife stands right beside the tub: in its turn a hand here is on its way to it.
    if (knifeTurn()) {
      this.inTub = this.lastLowRight = false;
      if (clear) this.hookOnly = false;
      return;
    }
    // On full the ohitsu can run out (src/pantry.ts): an empty one gives nothing; nor one fetched off its stand for a batch in service (src/shari-system.ts).
    const riceIn = tubHome && canTakeRice();
    if (!riceIn && free && !this.hasRice && inZone && !this.toldEmpty && tubHome) {
      this.toldEmpty = true;
      feedback.flash(StationKind.RiceTub, COLOR_WARN);
      console.log('[Piece] the ohitsu is empty: no rice');
    }
    if (riceIn) this.toldEmpty = false;
    if (riceIn && free && !this.hasRice && !this.inTub && (inZone || lowRight || (!hand.tracked && this.lastLowRight))) {
      this.inTub = true;
      this.tubOpenHook = Infinity;
      this.tubTurn.copy(hand.wristQ);
      this.toldDry = false;
      this.tubTime = 0;
      playRustle();
    }
    this.lastLowRight = lowRight;
    if (this.inTub && (!hand.tracked || (inZone && hand.palm.y < TUB_REACH_Y))) this.tubTime += delta;
    // In the tub: the index, middle and ring fingers hook, or the whole hand scoops like a digger's
    // bucket (the owner, 2026-12-30), and the rice is in the hand at once.
    if (this.inTub && hand.tracked && (inZone || lowRight)) {
      this.tubOpenHook = Math.min(this.tubOpenHook, hand.hookDeg);
      const hooked = hand.hookDeg - this.tubOpenHook >= RICE_HOOK_DEG;
      const scooped = inZone && hand.palm.y < TUB_REACH_Y && (hand.wristQ.angleTo(this.tubTurn) * 180) / Math.PI >= RICE_SCOOP_DEG;
      if ((hooked || (scooped && !this.hookOnly)) && free) {
        if (state.wet) {
          this.inTub = false;
          this.takeRice(state, hooked ? 'hooked' : 'scooped');
        } else if (!this.toldDry && this.tubTime >= TUB_STAY_SECONDS) {
          this.toldDry = true;
          this.dryHand();
        }
      }
    }
    if (this.inTub && hand.tracked && hand.palm.y > COUNTER_Y && !lowRight && !inZone) {
      this.inTub = false;
      if (this.hookOnly) {
        // It has just given its rice back: it leaves empty.
      } else if (state.wet && free) {
        this.takeRice(state, 'came up');
      } else if (!this.toldDry && this.tubTime >= TUB_STAY_SECONDS) {
        this.dryHand();
      }
    }
    if (clear && !this.inTub) this.hookOnly = false;
    // Fist with the rice still on the rice hand: it rounds up.
    if (this.hasRice && hand.fistStart && state.holding === Held.Rice) this.shariLevel = Math.max(this.shariLevel, 1);
  }

  /** The index and the middle fingertip in the tezu bowl (the owner, 2026-12-30). */
  private atTezu(hand: HandReader): boolean {
    const bowl = stations.get(StationKind.Tezu);
    return !!bowl && this.inBowl(hand.indexTip, bowl.pos) && this.inBowl(hand.middleTip, bowl.pos);
  }

  private inBowl(tip: Vector3, bowl: Vector3): boolean {
    // A station's place is at its top: here the rim.
    const up = tip.y - bowl.y;
    return Math.hypot(tip.x - bowl.x, tip.z - bowl.z) < TEZU_RADIUS && up < TEZU_OVER_RIM && up > -0.1;
  }

  /** Over the ohitsu or down in it, however deep (the station's zone stops 5 cm under the rice). */
  private overTub(palm: Vector3): boolean {
    const tub = stations.get(StationKind.RiceTub);
    return !!tub && Math.hypot(palm.x - tub.pos.x, palm.z - tub.pos.z) <= tub.radius && palm.y < tub.pos.y + tub.above;
  }

  /** The rice hand is back over the ohitsu with its rice, and opens (or comes open and goes down into it). */
  private riceGoesBack(hand: HandReader, overTub: boolean, delta: number): boolean {
    if (!overTub) {
      this.riceAway = true;
      this.backHook = this.backTime = this.backLow = 0;
      return false;
    }
    if (!this.riceAway) return false;
    this.backHook = Math.max(this.backHook, hand.hookDeg);
    this.backTime = this.backHook - hand.hookDeg >= RICE_BACK_DEG ? this.backTime + delta : 0;
    this.backLow = hand.hookDeg <= RICE_OPEN_DEG && hand.palm.y < TUB_REACH_Y ? this.backLow + delta : 0;
    return this.backTime >= RICE_BACK_SECONDS || this.backLow >= TUB_STAY_SECONDS;
  }

  /** The rice goes back into the ohitsu: the hand is empty, still wet; none of the shari is used. */
  private riceBack(state: (typeof chef.hands)[0]): void {
    this.hasRice = this.inTub = false;
    this.hookOnly = true;
    state.holding = Held.None;
    this.rice.visible = false;
    this.judges[0] = Judge.None;
    this.entity.setValue(Piece, 'judgeRice', Judge.None);
    if (this.stage === NigiriStage.Rice) this.setStage(NigiriStage.Neta);
    playRustle();
    feedback.flash(StationKind.RiceTub, COLOR_DONE);
    coach.done('riceBack');
    console.log('[Piece] rice back into the ohitsu');
  }

  private takeRice(state: (typeof chef.hands)[0], how: string): void {
    this.hasRice = true;
    this.riceAway = false;
    state.holding = Held.Rice;
    // A new loose lump from the tub.
    this.rice.scale.set(1, 1, 1);
    this.rice.rotation.set(0, 0, 0);
    this.shari.reseed(1 + Math.random() * 6);
    this.shariLevel = 0;
    this.shari.shape(0);
    this.rice.visible = true;
    playRustle();
    this.judges[0] = this.judge(0);
    this.entity.setValue(Piece, 'judgeRice', this.judges[0]);
    if (this.stage === NigiriStage.Neta) this.setStage(NigiriStage.Rice);
    coach.done('rice');
    console.log(`[Piece] rice taken, ${how} (beat 2: ${this.judges[0]})`);
  }

  /** Rice does not come with a dry hand: the tezu lights up and the master asks for it. */
  private dryHand(): void {
    feedback.flash(StationKind.Tezu, COLOR_WARN);
    coach.nudge();
    console.log('[Piece] dry hand: no rice, tezu first');
  }

  updateWasabi(riceHand: HandReader, canTake: boolean): void {
    if (!riceHand.tracked) return;
    if (this.wasabi === 'none') {
      // The index finger comes down to the dish (passing high over it does not count).
      if (!canTake) return;
      const dish = stations.get(StationKind.Wasabi);
      const low = !!dish && riceHand.indexTip.y < dish.pos.y + WASABI_TOUCH_HEIGHT;
      if (low && overStation(riceHand.indexTip, StationKind.Wasabi)) {
        this.wasabi = 'finger';
        this.wasabiBlob.visible = true;
        feedback.flash(StationKind.Wasabi, COLOR_DONE);
      }
    } else if (this.wasabi === 'finger') {
      if (this.active?.wasabiTarget(this.tmp) && riceHand.indexTip.distanceTo(this.tmp) < WASABI_DAB_DISTANCE) {
        this.wasabi = 'neta';
        this.entity.setValue(Piece, 'wasabi', true);
        coach.done('wasabi');
        console.log('[Piece] wasabi on');
      }
    }
  }

  // ---- carry, place, serve ------------------------------------------------

  private updatePickUp(riceHand: HandReader): void {
    if (!riceHand.tracked || !riceHand.pinchStart) return;
    this.piece.getWorldPosition(this.tmp);
    if (riceHand.grasp.distanceTo(this.tmp) > TOUCH_DISTANCE) return;
    this.carryYawOffset = this.pieceYaw - riceHand.yawDeg;
    chef.hands[chef.riceSide].holding = Held.Sushi;
    if (this.netaHeld) {
      this.netaHeld = false;
      chef.hands[chef.netaSide].holding = Held.None;
    }
    this.setStage(NigiriStage.Carried);
  }

  private updateCarry(riceHand: HandReader): void {
    if (riceHand.tracked) this.pieceYaw = riceHand.yawDeg + this.carryYawOffset;
    if (!riceHand.pinchEnd && riceHand.tracked) return;
    chef.hands[chef.riceSide].holding = Held.None;
    // Opening the fingers moves the grasp point by some centimetres: the piece is let go where it was held just before.
    if (this.nearGeta(riceHand.pinchPoint(this.tmp))) {
      this.early = !service.order;
      this.askedItem = null;
      this.faceCustomer();
      this.setStage(NigiriStage.Placed);
      feedback.flash(StationKind.Geta, COLOR_DONE);
      coach.done('place');
      console.log(`[Piece] on the geta, heading ${normYaw(this.pieceYaw).toFixed(0)} deg`);
    } else {
      // Dropped elsewhere: back onto the neta hand.
      this.netaHeld = true;
      chef.hands[chef.netaSide].holding = Held.Neta;
      this.setStage(NigiriStage.Done);
    }
  }

  /**
   * On the geta a piece turns to the customer by itself, however the hand held
   * it (the owner, 2026-12-30): straight across for a new one, on the diagonal
   * once the hand they eat with is known. A roll's row lies straight.
   */
  private faceCustomer(): void {
    const diagonal = service.customerLeftHanded ? -DIAGONAL_DEG : DIAGONAL_DEG;
    this.pieceYaw = this.kind === 'maki' ? 0 : service.customerHandKnown ? diagonal : 90;
  }

  /**
   * Let go of about at the geta: over it, or nearer to it than to the hand the
   * piece was made on. The chef may have little room to reach out in (the
   * owner, 2026-12-30), and a finished piece goes nowhere else. Near that
   * hand it was a slip of the fingers.
   */
  private nearGeta(at: Vector3): boolean {
    if (overStation(at, StationKind.Geta)) return true;
    const geta = stations.get(StationKind.Geta);
    if (!geta) return false;
    const palm = hands.all[chef.netaSide].palm;
    return Math.hypot(at.x - geta.pos.x, at.z - geta.pos.z) < Math.hypot(at.x - palm.x, at.z - palm.z);
  }

  /** The tsume brush (src/tsume-system.ts) stroked over a finished nigiri, in the hand or on the geta: the glaze goes on. */
  private updateTsume(): void {
    if (this.kind !== 'nigiri' || this.tsumed) return;
    let held = false;
    for (const side of [0, 1] as const) if (!held && tsumeApi.tipAt(side, this.tipAt)) held = true;
    if (!held) {
      this.tsumeRub.reset();
      return;
    }
    const f = this.focus;
    const over = Math.hypot(this.tipAt.x - f.x, this.tipAt.z - f.z) < 0.04 && this.tipAt.y > f.y - 0.01 && this.tipAt.y < f.y + 0.05;
    if (this.tsumeRub.update(this.tipAt, over) < TSUME_PIECE_RUB) return;
    this.tsumed = true;
    this.nigiri.showTsume(true);
    playRustle();
    coach.done('tsumePiece');
    console.log(`[Piece] tsume on the ${this.netaId}${TSUME_NETA.includes(this.netaId) ? '' : ' (no tsume goes on this one)'}`);
  }

  private updatePlaced(riceHand: HandReader, delta: number): void {
    // Carried to the geta and let go: that is the serving, at once (the owner, 2026-12-30). Only a piece still
    // wanting its tsume waits there for the brush; it may be picked up again, or sent as it is with a fist.
    if ((!progress.tsumeWanted || this.tsumed) && this.asked()) return this.serve();
    this.updatePickUp(riceHand);
    if (this.stage !== NigiriStage.Placed || !service.order) return;
    let confirming = false;
    for (const hand of hands.all) {
      if (hand.tracked && hand.fist && overStation(hand.palm, StationKind.Geta)) confirming = true;
    }
    this.holdTime = confirming ? this.holdTime + delta : 0;
    if (this.holdTime >= SERVE_HOLD_SECONDS) {
      this.holdTime = 0;
      this.serve();
    }
  }

  /** The customer wants it now. One made before any order lies on the geta till the order that fits it comes (or it is picked up). */
  private asked(): boolean {
    const item = service.order?.item ?? null;
    if (!this.early || !item) return !this.early;
    if (item !== this.askedItem) {
      this.askedItem = item;
      this.askedFits = this.result().itemOk;
    }
    return this.askedFits;
  }

  /** The piece as it is now, held against the order as it is now. */
  private result(): PieceResult {
    const active = this.active!;
    const order = service.order;
    const result: PieceResult = {
      judges: this.judges.slice(0, active.judgeSlots),
      itemOk: false,
      served: null,
      wasabiOk: !!order && order.wasabi === (this.wasabi === 'neta'),
      tsumeOk: (this.kind === 'nigiri' && TSUME_NETA.includes(this.netaId)) === this.tsumed,
      prawnBoil: this.kind === 'nigiri' && this.netaId === 'BoiledPrawn' ? prawn.lastBoil : null,
      freshness:
        this.cutAge <= FRESH_SECONDS ? 1 : Math.max(0, 1 - (this.cutAge - FRESH_SECONDS) / (STALE_SECONDS - FRESH_SECONDS)),
      handsDirty: chef.hands[0].needsWash || chef.hands[1].needsWash,
      boardDirty: this.boardWasDirty,
      soapDuringService: chef.soapDuringService,
      knifeUnwiped: chef.knifeUnwiped,
      clothWithNeta: chef.clothWithNeta,
      knifeDull: chef.knifeDull,
    };
    active.score(result);
    return result;
  }

  private serve(): void {
    const order = service.order;
    const result = this.result();
    chef.soapDuringService = false;
    chef.knifeUnwiped = false;
    chef.clothWithNeta = false;
    chef.knifeDull = false;
    const score = scorePiece(result);
    this.entity.setValue(Piece, 'wrongItem', !result.itemOk);
    this.entity.setValue(Piece, 'boardWasDirty', result.boardDirty);
    this.entity.setValue(Piece, 'knifeUnwiped', result.knifeUnwiped);
    this.entity.setValue(Piece, 'soapDuringService', result.soapDuringService);

    // Hand a copy of the piece to the customer; it disappears when taken.
    const served = this.piece.clone();
    served.name = 'ServedPiece';
    // The working shari and neta are reshaped for the next piece: the served one keeps its own.
    ownPieceGeometry(served);
    const item = result.itemOk && order ? (result.served ?? order.item) : null;
    customerApi.serve(score, this.world.createTransformEntity(served), item);

    addPieceDirt();
    chef.hands[chef.riceSide].wet = false;
    this.resetPiece();
    feedback.flash(StationKind.Geta, COLOR_DONE);
    coach.done('serve');
    coach.served(score.grade as Grade);
    console.log(`[Piece] served: ${score.grade} ${score.score}`);
  }

  private resetPiece(): void {
    this.hasNeta = this.netaHeld = this.netaPassing = this.hasRice = false;
    this.tsumed = false;
    this.tsumeRub.reset();
    this.wasabi = 'none';
    this.judges.fill(Judge.None);
    this.boardWasDirty = false;
    this.pieceYaw = 0;
    this.cutAge = 0;
    this.rice.visible = this.wasabiBlob.visible = false;
    this.rice.scale.set(1, 1, 1);
    this.rice.rotation.set(0, 0, 0);
    this.shariLevel = 0;
    this.shari.shape(0);
    this.metronomeUntil = 0;
    this.phaseStart = null;
    this.nigiri.reset();
    this.gunkan.reset();
    this.inari.reset();
    this.maki.reset();
    this.kind = null;
    const e = this.entity;
    e.setValue(Piece, 'kind', PieceKindValue.None);
    e.setValue(Piece, 'hasNeta', false);
    e.setValue(Piece, 'cutAge', 0);
    e.setValue(Piece, 'wasabi', false);
    e.setValue(Piece, 'judgeRice', Judge.None);
    e.setValue(Piece, 'judge1', Judge.None);
    e.setValue(Piece, 'judge2', Judge.None);
    e.setValue(Piece, 'judge3', Judge.None);
    e.setValue(Piece, 'knifeUnwiped', false);
    e.setValue(Piece, 'wrongItem', false);
    e.setValue(Piece, 'boardWasDirty', false);
    e.setValue(Piece, 'soapDuringService', false);
    this.setStage(NigiriStage.None);
  }

  // ---- rhythm -------------------------------------------------------------

  startMetronome(beats: number): void {
    this.phaseStart = performance.now();
    this.metronomeUntil = this.phaseStart + beats * TEMPO_MS;
    this.lastBeat = 0;
  }

  judge(slot: number): JudgeKind {
    if (this.phaseStart === null) return Judge.Bad;
    const offset = (performance.now() - this.phaseStart) % TEMPO_MS;
    const d = Math.min(offset, TEMPO_MS - offset);
    const judge = d <= JUDGE_EXCELLENT_MS ? Judge.Excellent : d <= JUDGE_GOOD_MS ? Judge.Good : d <= JUDGE_POOR_MS ? Judge.Poor : Judge.Bad;
    this.showJudge(judge, slot);
    playTone(judge === Judge.Excellent ? 1320 : judge === Judge.Good ? 990 : judge === Judge.Poor ? 660 : 330, 0.12, 0.12);
    return judge;
  }

  private showJudge(judge: JudgeKind, slot: number): void {
    if (this.judgeShown) this.judgeShown.visible = false;
    const sprite = this.judgeSprites.get(judge) ?? null;
    this.judgeShown = sprite;
    this.judgeTime = JUDGE_TEXT_SECONDS;
    if (sprite) {
      sprite.visible = true;
      sprite.position.copy(slot === 0 ? hands.all[chef.riceSide].palmSurface : this.focus);
      sprite.position.y += 0.08;
    }
  }

  private updateRhythmVisuals(delta: number): void {
    const now = performance.now();
    const active = this.phaseStart !== null && now < this.metronomeUntil;
    this.beatRing.visible = this.targetRing.visible = active;
    if (active) {
      const elapsed = now - this.phaseStart!;
      const beat = Math.floor(elapsed / TEMPO_MS);
      if (beat !== this.lastBeat) {
        this.lastBeat = beat;
        playTone(880, 0.04, 0.05);
      }
      const k = (elapsed % TEMPO_MS) / TEMPO_MS;
      const onHand = !this.active || this.active.ringOnHand();
      this.beatRing.position.copy(onHand ? hands.all[chef.riceSide].palmSurface : this.focus);
      this.beatRing.position.y += 0.02;
      this.beatRing.scale.setScalar(1 + 1.4 * (1 - k));
      this.targetRing.position.copy(this.beatRing.position);
    }
    if (this.judgeShown) {
      this.judgeTime -= delta;
      this.judgeShown.position.y += delta * 0.06;
      if (this.judgeTime <= 0) {
        this.judgeShown.visible = false;
        this.judgeShown = null;
      }
    }
    const hold = this.stage === NigiriStage.Placed ? Math.min(1, this.holdTime / SERVE_HOLD_SECONDS) : 0;
    this.holdBar.visible = hold > 0;
    if (hold > 0) {
      const geta = stations.get(StationKind.Geta)!;
      this.holdBar.position.set(geta.pos.x, geta.pos.y + 0.12, geta.pos.z);
      this.holdBar.scale.x = Math.max(0.01, hold);
    }
  }

  // ---- layout -------------------------------------------------------------

  /** Where the piece is this frame; the kind places its own parts, the rice follows the rice hand until it is on. */
  private layout(): void {
    const riceHand = hands.all[chef.riceSide];
    // The hand the piece lies on: the neta hand, or the rice hand that has just taken the neta.
    const holder = hands.all[this.netaPassing ? chef.riceSide : chef.netaSide];
    this.qYaw.setFromAxisAngle(UP, (this.pieceYaw * Math.PI) / 180);
    let inPalm = false;
    let steadied = true;
    if (this.stage === NigiriStage.Carried) {
      this.piece.position.copy(riceHand.grasp);
    } else if (this.stage === NigiriStage.Placed) {
      const geta = stations.get(StationKind.Geta)!;
      this.piece.position.set(geta.pos.x, geta.pos.y + 0.004, geta.pos.z);
    } else if (this.netaHeld) {
      // On that hand's palm, whichever way it faces, tipped with it.
      this.piece.position.copy(holder.palmSurface).addScaledVector(holder.palmNormal, ON_PALM);
      inPalm = true;
    } else if (this.hasNeta) {
      this.piece.position.copy(this.netaOnBoard);
      steadied = false;
    } else steadied = false;
    if (this.stage === NigiriStage.Placed) steadied = false;
    if (steadied) {
      // In a hand: the hand's tremble is taken out of what lies on it. The turn (qYaw) is the player's own, and is not slowed.
      this.pieceQ.copy(inPalm ? holder.palmTilt : IDENTITY);
      this.steady.update(this.piece.position, this.pieceQ, this.frame);
      this.piece.position.copy(this.steady.position);
      this.piece.quaternion.multiplyQuaternions(this.steady.quaternion, this.qYaw);
    } else {
      this.steady.reset();
      this.piece.quaternion.copy(this.qYaw);
    }
    this.piece.updateMatrixWorld();
    this.piece.getWorldPosition(this.focus);

    // Out of the hand, the rice's own rotation is the kind's again (level, as it always was in the hand).
    if (this.riceTilted) {
      this.rice.rotation.set(0, 0, 0);
      this.riceTilted = false;
    }
    const riceOnPiece = this.active ? this.active.layout() : false;
    if (!riceOnPiece && this.hasRice) {
      // Rice on its own palm: placed in world space through the piece group,
      // its flat side (the origin) on the palm, tipped with the palm.
      this.piece.worldToLocal(this.rice.position.copy(riceHand.palmSurface).addScaledVector(riceHand.palmNormal, ON_PALM));
      // A slice still on the board lies slantwise, as it was cut: that is not the rice's turn.
      this.qRice.copy(riceHand.palmTilt);
      if (this.netaHeld || !this.hasNeta) this.qRice.multiply(this.qYaw);
      this.rice.quaternion.copy(this.piece.quaternion).invert().multiply(this.qRice);
      this.riceTilted = true;
    }
    if (this.wasabi === 'finger') this.piece.worldToLocal(this.wasabiBlob.position.copy(riceHand.indexTip));
  }

  // ---- helpers ------------------------------------------------------------

  setStage(stage: string): void {
    if (stage === this.stage) return;
    this.stage = stage;
    this.entity.setValue(Piece, 'stage', stage);
    this.entity.setValue(Piece, 'yawDeg', normYaw(this.pieceYaw));
  }

  private updateHints(): void {
    if (!chef.open) return;
    if (this.stage === NigiriStage.Done || this.stage === NigiriStage.Carried || this.stage === NigiriStage.Placed) {
      feedback.hints.add(StationKind.Geta);
      return;
    }
    if (this.active) this.active.hints();
    else {
      this.gunkan.hints();
      this.inari.hints();
      this.maki.hints();
    }
  }

  /** Share the piece's progress, for the master. */
  private publish(): void {
    progress.kind = this.kind;
    progress.stage = this.stage;
    progress.hasNeta = this.hasNeta;
    progress.netaHeld = this.netaHeld;
    progress.netaPassing = this.netaPassing;
    progress.hasRice = this.hasRice;
    progress.wasabi = this.wasabi;
    progress.tsumeWanted = this.kind === 'nigiri' && this.hasNeta && TSUME_NETA.includes(this.netaId);
    progress.tsume = this.tsumed;
    progress.beatOrigin = this.phaseStart ?? 0;
    // A roll's core slice publishes its own place (MakiAssembly.publish).
    if (this.kind !== 'maki') progress.sliceAt.copy(this.netaOnBoard);
    progress.pieceAt.copy(this.focus);
    this.gunkan.publish();
    this.nigiri.publish();
    this.inari.publish();
    this.maki.publish();
  }

  /** For the debug panel. */
  describe(): string {
    const slots = this.active?.judgeSlots ?? 1;
    const j = this.judges.slice(0, slots).map((x) => (x === Judge.None ? '-' : x[0])).join('');
    const own = this.active ? this.active.describe() : '';
    return `Piece: ${this.kind ?? '-'} ${this.stage} rice=${this.hasRice ? 'y' : 'n'} wasabi=${this.wasabi} judges=${j} age=${this.cutAge.toFixed(0)}s yaw=${normYaw(this.pieceYaw).toFixed(0)} ${own}`;
  }
}
