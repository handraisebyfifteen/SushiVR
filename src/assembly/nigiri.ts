import { type BufferGeometry, type Material, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from '@iwsdk/core';
import { coach } from '../coach.js';
import { feedback } from '../feedback.js';
import { chef, service } from '../game-state.js';
import type { HandReader } from '../hand-reader.js';
import { handedness } from '../handedness.js';
import { hands } from '../hands.js';
import { menuFor, NETA, type NetaId, orderAccepts } from '../menu.js';
import type { PieceResult } from '../scoring.js';
import { sliceLook } from '../scene-assets/lib/neta-look.js';
import { restMaterial } from '../scene-assets/lib/neta-material.js';
import { useShari } from '../pantry.js';
import { Drape, SHARI_FINISHED, TOPPING_STIFFNESS } from '../scene-assets/lib/nigiri-form.js';
import { Held, NigiriStage, Piece, StationKind } from '../sushi-components.js';
import {
  BOARD_DIRT_PER_NIGIRI,
  COVER_DISTANCE,
  DIAGONAL_DEG,
  FLIP_CURL_DELTA,
  FLIP_PUSH_DISTANCE,
  FLIP_ROLL_DEG,
  FLIP_START_DEG,
  FLIP_WINDOW_SECONDS,
  JOIN_DISTANCE,
  ORIENTATION_TOLERANCE_DEG,
  PRESS_MIN,
  PRESS_RISE,
  ROTATE_DEG,
  ROTATE_GRACE_SECONDS,
  TOUCH_DISTANCE,
} from '../tuning.js';
import { type Assembly, lineDiff, normYaw, type PieceCore } from './types.js';

/**
 * The shaping through the work (the user's shop): the stage the shari is
 * pressed toward and how far the neta bends (negative: cupped up in the palm,
 * under the shari; positive: draped over it once it is rolled over).
 * Touch 1 presses the top (the shari's future bottom) flat, touch 2 sets the
 * form and lays the neta over it, touch 3 evens it into the finished piece.
 */
const FORM: Partial<Record<string, readonly [number, number]>> = {
  [NigiriStage.Joined]: [1, -0.3],
  [NigiriStage.Touched1]: [2, -0.4],
  [NigiriStage.Flipped]: [2, 0.45],
  [NigiriStage.Touched2]: [3, 0.85],
  [NigiriStage.Rotated]: [3, 0.85],
  [NigiriStage.Done]: [SHARI_FINISHED, 1],
  [NigiriStage.Carried]: [SHARI_FINISHED, 1],
  [NigiriStage.Placed]: [SHARI_FINISHED, 1],
};
/** How fast the neta settles to its bend (amount per second). */
const DRAPE_RATE = 5;
/** The neta sinks this little into the rice, so no gap shows between them. */
const SINK = 0.0008;
/** Flip detection keeps this many recent neta-hand samples (enough for FLIP_WINDOW_SECONDS at 120 fps). */
const FLIP_SAMPLES = 72;
/** The piece rolls after the hand at most this fast (whole rolls per second). */
const ROLL_RATE = 6;

/**
 * The nigiri, from the slice to the finished piece (rice hand = right, neta
 * hand = left, swapped for a left-handed chef, src/handedness.ts):
 *  1 the neta hand pinches the slice on the board (a ready-cut piece comes
 *    straight onto the fingers)       2-4 the rice (PieceSystem)
 *  5 index finger: wasabi dish, then the neta   6 palms together: rice on neta
 *  From here the covering hand (the rice hand) is what is judged:
 *  7 touch 1: it closes on the piece (judged)   8 it rolls over with the
 *    piece, or the neta hand pushes forward while its fingers curl: neta on top
 *  9 touch 2: it closes (judged)      10 closed on the piece, it turns
 *    clockwise: half a turn           11 touch 3: it closes (judged) - done.
 */
export class NigiriAssembly implements Assembly {
  readonly kind = 'nigiri' as const;
  readonly judgeSlots = 4;
  private readonly neta: Mesh<BufferGeometry, Material>;
  /** The tsume brushed over the neta: a thin glossy dark glaze on the neta's own shape. */
  private readonly tsume: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly flipT = new Float64Array(FLIP_SAMPLES);
  private readonly flipZ = new Float32Array(FLIP_SAMPLES);
  private readonly flipCurl = new Float32Array(FLIP_SAMPLES);
  private flipCount = 0;
  private flipHead = 0;
  /** The half turn so far (degrees outward), by the hand and between the fingers, and how long the pinch has been off. */
  private turning = false;
  private handTurn = 0;
  private lineTurn = 0;
  private lastHand = 0;
  private lastLine = 0;
  private turnLost = 0;
  private time = 0;
  /** The covering hand's loosest since it came onto the piece in this step, and how it was turned then. */
  private covering = false;
  private looseCurl = 0;
  private loosePinch = 0;
  private readonly coverQ = new Quaternion();
  /** The roll-over: how far the covering hand has taken it, how far it is shown (0..1), and which way (about the shari's length). */
  private rollTo = 0;
  private rollShown = 0;
  private rollSign = 1;
  private netaYaw = 0;
  private readonly axis = new Vector3();
  private readonly turned = new Quaternion();
  /** The neta's own bendable copy of the slice, how far it may bend, and the shari's yaw to lie along it. */
  private drape: Drape | null = null;
  private stiffness = 1;
  private shariYaw = 0;
  private readonly tmp = new Vector3();

  constructor(private readonly core: PieceCore) {
    const first = sliceLook(core.netaId);
    this.neta = new Mesh(first.geometry, first.material);
    this.neta.name = 'Neta';
    this.neta.visible = false;
    core.piece.add(this.neta);
    const glaze = new MeshStandardMaterial({ color: '#4A220C', roughness: 0.12, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.tsume = new Mesh(first.geometry, glaze);
    this.tsume.name = 'Tsume';
    this.tsume.position.y = 0.0004;
    this.tsume.visible = false;
    this.neta.add(this.tsume);
  }

  /** The tsume on (the brush stroked over the piece) or off (a new piece). */
  showTsume(on: boolean): void {
    this.tsume.visible = on;
    if (on) this.tsume.geometry = this.neta.geometry;
  }

  // ---- the slice ----------------------------------------------------------

  /** A slice was cut and lies on the board. */
  cut(neta: NetaId, skinRight: boolean, at: Vector3): void {
    if (!this.core.begin('nigiri')) return;
    this.setNeta(neta, skinRight);
    this.core.netaHeld = false;
    this.core.netaOnBoard.copy(at);
  }

  /** A ready-cut piece onto the neta hand's fingers: as if the slice had just been picked up. */
  take(neta: NetaId): void {
    if (!this.core.begin('nigiri')) return;
    this.setNeta(neta, true);
    this.core.netaHeld = true;
    chef.hands[chef.netaSide].holding = Held.Neta;
    this.core.setStage(this.core.hasRice ? NigiriStage.Rice : NigiriStage.Neta);
    console.log(`[Nigiri] ${neta} on the palm`);
  }

  /**
   * The topping's shape and material for this neta. Its material is the
   * neta's own (shared, never recoloured), so a served piece keeps its look.
   * A saku slice is turned a quarter turn onto the rice and mirrored so its
   * skin edge lands on the side the cut left it (-X when skinRight).
   */
  private setNeta(neta: NetaId, skinRight: boolean): void {
    const core = this.core;
    const look = sliceLook(neta);
    core.netaId = neta;
    core.skinRight = skinRight;
    core.hasNeta = true;
    core.cutAge = 0;
    // Its own copy to bend over the shari (a served piece keeps its own: PieceSystem.serve).
    const old = this.drape;
    this.drape = new Drape(look.geometry);
    this.neta.geometry = this.drape.geometry;
    this.neta.material = restMaterial(look.material);
    old?.dispose();
    this.stiffness = TOPPING_STIFFNESS[NETA[neta].look.shape] ?? 1;
    const yaw = look.blockAxes ? -Math.PI / 2 : 0;
    this.netaYaw = yaw;
    this.neta.rotation.set(0, yaw, 0);
    this.neta.scale.set(1, 1, look.blockAxes && !skinRight ? -1 : 1);
    // The shari lies along the neta's length (its own length is along X).
    this.shariYaw = this.drape.alongZ ? yaw - Math.PI / 2 : yaw;
    this.neta.visible = true;
    core.pieceYaw = 0;
    core.entity.setValue(Piece, 'neta', neta);
    core.entity.setValue(Piece, 'hasNeta', true);
    core.entity.setValue(Piece, 'skinRight', skinRight);
    core.entity.setValue(Piece, 'cutAge', 0);
  }

  // ---- the steps ----------------------------------------------------------

  update(delta: number): void {
    this.time += delta;
    const core = this.core;
    // Shaping: the shari toward this step's form, the neta settling over it.
    const form = FORM[core.stage];
    if (form) core.shariLevel = form[0];
    if (this.drape) {
      const want = (form ? form[1] : 0) * this.stiffness;
      const at = this.drape.amount;
      if (Math.abs(at - want) > 1e-4) {
        const step = DRAPE_RATE * delta;
        this.drape.bend(at < want ? Math.min(want, at + step) : Math.max(want, at - step));
      }
    }
    const rollTo = core.stage === NigiriStage.Touched1 ? this.rollTo : core.stage === NigiriStage.Flipped ? 1 : 0;
    const roll = ROLL_RATE * delta;
    this.rollShown = this.rollShown < rollTo ? Math.min(rollTo, this.rollShown + roll) : Math.max(rollTo, this.rollShown - roll);
    const riceHand = hands.all[chef.riceSide];
    const netaHand = hands.all[chef.netaSide];
    switch (core.stage) {
      case NigiriStage.None:
        this.updatePickNeta(netaHand);
        break;
      case NigiriStage.Neta:
      case NigiriStage.Rice:
        // Wasabi only while the rice is in hand (taken on the way up from the tub).
        core.updateWasabi(riceHand, core.hasRice);
        this.updateJoin(riceHand, netaHand);
        break;
      case NigiriStage.Joined:
        this.updateTouch(riceHand, 1, NigiriStage.Touched1);
        break;
      case NigiriStage.Touched1:
        this.updateFlip(riceHand, netaHand);
        break;
      case NigiriStage.Flipped:
        this.updateTouch(riceHand, 2, NigiriStage.Touched2);
        break;
      case NigiriStage.Touched2:
        this.updateRotate(riceHand, delta);
        break;
      case NigiriStage.Rotated:
        this.updateTouch(riceHand, 3, NigiriStage.Done);
        break;
    }
  }

  private updatePickNeta(hand: HandReader): void {
    const state = chef.hands[chef.netaSide];
    if (!hand.tracked || !hand.pinchStart || state.holding !== Held.None) return;
    if (hand.grasp.distanceTo(this.core.netaOnBoard) > TOUCH_DISTANCE) return;
    this.core.netaHeld = true;
    state.holding = Held.Neta;
    this.core.setStage(this.core.hasRice ? NigiriStage.Rice : NigiriStage.Neta);
    coach.done('takeNeta');
    console.log('[Nigiri] neta on the palm');
  }

  private updateJoin(riceHand: HandReader, netaHand: HandReader): void {
    const core = this.core;
    if (!core.hasRice || !core.netaHeld) return;
    if (!riceHand.tracked || !netaHand.tracked || riceHand.tightFist) return;
    if (riceHand.palm.distanceTo(netaHand.palm) > JOIN_DISTANCE) return;
    chef.hands[chef.riceSide].holding = Held.None;
    // The wasabi is now between the neta and the rice.
    core.wasabiBlob.visible = false;
    core.boardWasDirty = chef.boardDirt >= 1;
    chef.boardDirt = Math.min(1, chef.boardDirt + BOARD_DIRT_PER_NIGIRI);
    this.covering = false;
    core.startMetronome(60);
    core.setStage(NigiriStage.Joined);
    useShari('nigiri');
    coach.done('join');
    console.log('[Nigiri] rice on the neta');
  }

  /** The covering hand is at the piece: its palm or its fingertips. */
  private near(hand: HandReader): boolean {
    const at = this.core.focus;
    return Math.min(hand.palm.distanceTo(at), hand.grasp.distanceTo(at)) <= COVER_DISTANCE;
  }

  /** True while the covering hand is at the piece; keeps its loosest since it came, or since the last step. */
  private cover(hand: HandReader): boolean {
    if (!hand.tracked || !this.near(hand)) {
      this.covering = false;
      return false;
    }
    if (!this.covering) {
      this.covering = true;
      this.looseCurl = hand.curl;
      this.loosePinch = hand.pinchStrength;
      this.coverQ.copy(hand.wristQ);
    }
    this.looseCurl = Math.min(this.looseCurl, hand.curl);
    this.loosePinch = Math.min(this.loosePinch, hand.pinchStrength);
    return true;
  }

  /** A touch: the covering hand closes on the piece, as a fist or a pinch, from wherever it had loosened to. */
  private updateTouch(hand: HandReader, n: 1 | 2 | 3, next: string): void {
    if (!this.cover(hand)) return;
    const curled = hand.curl >= PRESS_MIN && hand.curl - this.looseCurl >= PRESS_RISE;
    const pinched = hand.pinchStrength >= PRESS_MIN && hand.pinchStrength - this.loosePinch >= PRESS_RISE;
    if (curled || pinched || hand.fistStart || hand.pinchStart) this.touch(n, next);
  }

  private touch(n: 1 | 2 | 3, next: string): void {
    const judge = this.core.judge(n);
    this.core.judges[n] = judge;
    this.core.entity.setValue(Piece, n === 1 ? 'judge1' : n === 2 ? 'judge2' : 'judge3', judge);
    this.covering = false;
    this.core.setStage(next);
    coach.done(n === 1 ? 'touch1' : n === 2 ? 'touch2' : 'touch3');
    console.log(`[Nigiri] touch ${n}: ${judge}`);
  }

  private flipped(how: string): void {
    this.flipCount = 0;
    this.covering = false;
    this.core.setStage(NigiriStage.Flipped);
    coach.done('flip');
    console.log(`[Nigiri] rolled over: neta on top (${how})`);
  }

  /**
   * Roll over: the covering hand, lying on the piece, changes its angle by
   * FLIP_ROLL_DEG, the piece rolling along;
   * or within FLIP_WINDOW_SECONDS the neta palm moves forward (-Z) while the
   * fingers curl more.
   */
  private updateFlip(riceHand: HandReader, netaHand: HandReader): void {
    this.rollTo = 0;
    if (this.cover(riceHand)) {
      const q = this.turned.copy(this.coverQ).invert().premultiply(riceHand.wristQ);
      const deg = (2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180) / Math.PI;
      if (deg >= FLIP_ROLL_DEG) return this.flipped('covering hand');
      this.rollTo = Math.max(0, (deg - FLIP_START_DEG) / (FLIP_ROLL_DEG - FLIP_START_DEG));
      if (this.rollShown === 0) {
        // The way the hand turns about the piece's length is the way it rolls.
        this.axis.set(Math.cos(this.shariYaw), 0, -Math.sin(this.shariYaw)).applyQuaternion(this.core.piece.quaternion);
        this.rollSign = (q.x * this.axis.x + q.y * this.axis.y + q.z * this.axis.z) * q.w < 0 ? -1 : 1;
      }
    }
    if (!netaHand.tracked) return;
    this.flipHead = (this.flipHead + 1) % FLIP_SAMPLES;
    this.flipT[this.flipHead] = this.time;
    this.flipZ[this.flipHead] = netaHand.palm.z;
    this.flipCurl[this.flipHead] = netaHand.curl;
    this.flipCount = Math.min(FLIP_SAMPLES, this.flipCount + 1);
    if (this.flipCount < 2) return;
    let maxZ = -Infinity;
    let minCurl = Infinity;
    for (let k = 0; k < this.flipCount; k++) {
      const i = (this.flipHead - k + FLIP_SAMPLES) % FLIP_SAMPLES;
      if (this.time - this.flipT[i] > FLIP_WINDOW_SECONDS) break;
      if (this.flipZ[i] > maxZ) maxZ = this.flipZ[i];
      if (this.flipCurl[i] < minCurl) minCurl = this.flipCurl[i];
    }
    const pushed = maxZ - netaHand.palm.z >= FLIP_PUSH_DISTANCE;
    const curled = netaHand.curl - minCurl >= FLIP_CURL_DELTA && !netaHand.tightFist;
    if (pushed && curled) {
      this.flipped('neta hand');
    }
  }

  /**
   * Half turn: the covering hand, closed on the piece (pinch or fist), turns it outward by ROTATE_DEG (clockwise;
   * a left-handed chef's anticlockwise), with the hand or between the
   * fingers, whichever turned further. The piece turns along as it is
   * counted. Turning back a little and going on again is fine.
   */
  private updateRotate(riceHand: HandReader, delta: number): void {
    const core = this.core;
    const on = riceHand.tracked && (riceHand.pinch || riceHand.fist) && this.near(riceHand);
    const hand = riceHand.turnDeg;
    const line = riceHand.pinchTurnDeg;
    if (on) {
      const out = handedness.left ? 1 : -1;
      if (this.turning) {
        this.handTurn = Math.max(0, this.handTurn + (hand - this.lastHand) * out);
        // Only a pinch has a steady line between the fingers.
        if (riceHand.pinch) this.lineTurn = Math.max(0, this.lineTurn + (line - this.lastLine) * out);
      }
      this.turning = true;
      this.turnLost = 0;
      const k = Math.min(1, Math.max(this.handTurn, this.lineTurn) / ROTATE_DEG);
      core.pieceYaw = 180 * k * out;
      if (k >= 1) {
        console.log(`[Nigiri] turned half round (hand ${this.handTurn.toFixed(0)}, fingers ${this.lineTurn.toFixed(0)} deg)`);
        this.resetTurn();
        this.covering = false;
        core.setStage(NigiriStage.Rotated);
        coach.done('rotate');
      }
    } else {
      // What the hand turns while it is off the piece does not count.
      this.turning = false;
      this.turnLost += delta;
      if (this.turnLost > ROTATE_GRACE_SECONDS && (this.handTurn > 0 || this.lineTurn > 0)) {
        this.handTurn = this.lineTurn = 0;
        core.pieceYaw = 0;
      }
    }
    this.lastHand = hand;
    this.lastLine = line;
  }

  private resetTurn(): void {
    this.turning = false;
    this.handTurn = this.lineTurn = this.turnLost = 0;
  }

  // ---- shared hooks ---------------------------------------------------------

  layout(): boolean {
    const stage = this.core.stage;
    const flipped =
      stage === NigiriStage.Flipped || stage === NigiriStage.Touched2 || stage === NigiriStage.Rotated ||
      stage === NigiriStage.Done || stage === NigiriStage.Carried || stage === NigiriStage.Placed;
    const joined = flipped || stage === NigiriStage.Joined || stage === NigiriStage.Touched1;
    const minY = this.drape ? this.drape.minY : 0;
    const top = (this.drape ? this.drape.maxY : 0.006) - minY;
    const rice = this.core.rice;
    const h = this.core.shari.height;
    this.neta.rotation.set(0, this.netaYaw, 0);
    if (joined) {
      if (flipped && !(stage === NigiriStage.Flipped && this.rollShown < 1)) {
        // On its flat bottom, the neta over it, the wasabi between.
        rice.rotation.set(0, this.shariYaw, 0);
        rice.position.set(0, 0, 0);
        this.neta.position.set(0, h - minY - SINK, 0);
        this.core.wasabiBlob.position.set(0, h - 0.002, 0);
      } else {
        // In the palm: the neta below, cupped; the shari upside down on it, its dome down into the neta.
        this.neta.position.set(0, -minY, 0);
        rice.rotation.set(Math.PI, this.shariYaw, 0);
        rice.position.set(0, top + h - SINK, 0);
        this.core.wasabiBlob.position.set(0, top + 0.002, 0);
        if (this.rollShown > 0) {
          // On its way over: all of it turned about the shari's length, through the piece's middle.
          const mid = (top + h) / 2;
          this.turned.setFromAxisAngle(this.axis.set(Math.cos(this.shariYaw), 0, -Math.sin(this.shariYaw)), Math.PI * this.rollShown * this.rollSign);
          this.rollPart(this.neta, mid);
          this.rollPart(rice, mid);
          this.rollPart(this.core.wasabiBlob, mid);
        }
      }
    } else {
      this.neta.position.set(0, -minY, 0);
      if (this.core.wasabi === 'neta') this.core.wasabiBlob.position.set(0, top + 0.003, 0);
    }
    return joined;
  }

  private rollPart(part: Mesh, mid: number): void {
    part.position.y -= mid;
    part.position.applyQuaternion(this.turned);
    part.position.y += mid;
    part.quaternion.premultiply(this.turned);
  }

  wasabiTarget(out: Vector3): boolean {
    this.neta.getWorldPosition(out);
    return true;
  }

  ringOnHand(): boolean {
    const s = this.core.stage;
    return s === NigiriStage.None || s === NigiriStage.Neta || s === NigiriStage.Rice;
  }

  hints(): void {
    const core = this.core;
    const riceState = chef.hands[chef.riceSide];
    if (core.stage === NigiriStage.None) {
      if (core.hasNeta) feedback.hints.add(StationKind.CuttingBoard);
    } else if (core.stage === NigiriStage.Neta || core.stage === NigiriStage.Rice) {
      if (!core.hasRice) feedback.hints.add(riceState.wet ? StationKind.RiceTub : StationKind.Tezu);
      else if (service.order?.wasabi && core.wasabi === 'none') feedback.hints.add(StationKind.Wasabi);
    }
  }

  /** Right neta; orientation on the geta (straight across first, then diagonal, head toward the customer); skin side. */
  score(r: PieceResult): void {
    const core = this.core;
    const order = service.order;
    const yaw = normYaw(core.pieceYaw);
    let angleOk: boolean;
    let headOk = true;
    if (!service.customerHandKnown) {
      // Straight across the geta: the long axis runs left-right.
      angleOk = Math.abs(lineDiff(yaw, 90)) <= ORIENTATION_TOLERANCE_DEG;
    } else {
      const expected = service.customerLeftHanded ? -DIAGONAL_DEG : DIAGONAL_DEG;
      angleOk = Math.abs(lineDiff(yaw, expected)) <= ORIENTATION_TOLERANCE_DEG;
      headOk = Math.cos((yaw * Math.PI) / 180) > 0;
    }
    const served = menuFor('nigiri', [core.netaId]);
    r.served = served;
    r.itemOk = !!order && !!served && orderAccepts(order.item, served);
    r.headOk = headOk;
    r.angleOk = angleOk;
    r.skinOk = !NETA[core.netaId].skinEdge || core.skinRight;
    r.hospitalityOk = angleOk;
  }

  reset(): void {
    this.neta.visible = false;
    this.tsume.visible = false;
    this.drape?.bend(0);
    this.shariYaw = 0;
    this.flipCount = 0;
    this.rollTo = this.rollShown = 0;
    this.resetTurn();
  }

  publish(): void {}

  describe(): string {
    return `neta=${this.core.hasNeta ? this.core.netaId : '-'}`;
  }
}
