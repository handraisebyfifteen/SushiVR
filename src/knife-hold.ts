import { Matrix4, type Object3D, Quaternion, Vector3 } from '@iwsdk/core';
import type { HandReader } from './hand-reader.js';
import { PROMPT, Steady } from './steady.js';
import {
  CUT_LINE_SECONDS,
  KNIFE_CLOSE_SECONDS,
  KNIFE_HOOK_DEG,
  KNIFE_LOST_SECONDS,
  KNIFE_OPEN_DEG,
  KNIFE_OPEN_SHARE,
  KNIFE_SQUEEZE_CAP_DEG,
} from './tuning.js';

/**
 * How a knife sits in the closed hand (the owner, 2026-12-31: a knife is held
 * in a fist, and its blade comes out by the thumb and the index finger). The
 * handle runs through the curled fingers, from the little finger's side to
 * the thumb's, slanting toward the knuckles by this much. All in the wrist
 * joint's axes (WebXR: -Z toward the fingers, +Y out of the back of the hand).
 */
const SLANT_DEG = 45;
/** The hand as it holds a knife with its edge straight down (its twist from palm down, thumb up = 90, and its tip; from the Quest's recordings, 2026-12-31). */
const EDGE_DOWN_TWIST_DEG = 50;
const EDGE_DOWN_TIP_DEG = -10;
/** The middle of the curled fingers from the middle of the hand's bones (HandReader.palm). */
const FIST_AHEAD = 0.016;
const FIST_UNDER = 0.024;

const RAD = Math.PI / 180;
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);

/** The knife's turn in the wrist's axes: its own +X the blade, +Z the edge. */
function gripOf(left: boolean): Quaternion {
  const blade = new Vector3(-Math.cos(SLANT_DEG * RAD), 0, -Math.sin(SLANT_DEG * RAD));
  const hand = new Quaternion().setFromAxisAngle(X, EDGE_DOWN_TIP_DEG * RAD).multiply(new Quaternion().setFromAxisAngle(Z, -EDGE_DOWN_TWIST_DEG * RAD));
  const edge = new Vector3(0, -1, 0).applyQuaternion(hand.invert());
  edge.addScaledVector(blade, -edge.dot(blade)).normalize();
  if (left) {
    blade.x = -blade.x;
    edge.x = -edge.x;
  }
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(blade, new Vector3().crossVectors(edge, blade), edge));
}
const GRIPS: readonly [Quaternion, Quaternion] = [gripOf(true), gripOf(false)];

/** A knife's own measures along its +X: from its origin back to the middle of the hand on the handle, on to the tip; the handle's height over the origin; the edge below the middle line. */
export interface KnifeShape {
  grip: number;
  tip: number;
  up: number;
  edge: number;
}
/** src/scene-assets/counter.scene-asset.ts createKnife, src/scene-assets/lib/fillet-look.ts createDeba. */
export const YANAGIBA: KnifeShape = { grip: 0.105, tip: 0.21, up: 0.014, edge: 0.016 };
export const DEBA: KnifeShape = { grip: 0.065, tip: 0.172, up: 0.006, edge: 0.024 };

/** What the blade is laid to while it cuts: the knife stays in the hand and only its blade is guided. */
export interface KnifeLine {
  /** The cut's two ends (world, at the height it starts from); for one the blade lies along, `to` is the one away from the chef. */
  from: Vector3;
  to: Vector3;
  /** The blade lies along the line (drawn along it); otherwise it lies over it and is moved along it. */
  along: boolean;
  /** How far down the cut goes in the end (world height), and how far it is (0..1). */
  floor: number;
  part: number;
  /** The blade laid flat, its edge looking this way; upright otherwise. */
  flat: boolean;
  edge: Vector3;
  /** Upright, leaning by this much (radians). */
  lean: number;
  /** The blade turns at most this far from the line itself (radians; only for one it lies along). */
  swing: number;
}

export function newKnifeLine(): KnifeLine {
  return { from: new Vector3(), to: new Vector3(), along: true, floor: 0, part: 0, flat: false, edge: new Vector3(-1, 0, 0), lean: 0, swing: Math.PI };
}

/** A knife as a hand holds it: through the fist, turning with the wrist, and laid to the cut near its line. */
export class KnifeHold {
  /** The middle of the closed fingers, steadied (world). */
  readonly fist = new Vector3();
  /** The middle of the blade as the hand alone holds it, before it is laid to a cut (world): where the player sees it on the way there. */
  readonly mid = new Vector3();
  /** The blade as it is seen: where it leaves the handle, and its tip (world). */
  readonly heel = new Vector3();
  readonly tip = new Vector3();
  /** How far it has settled onto the line (0..1). */
  settled = 0;
  private readonly steady = new Steady(PROMPT);
  private readonly q = new Quaternion();
  private readonly laid = new Quaternion();
  private readonly shown = new Quaternion();
  private readonly at = new Vector3();
  private readonly dir = new Vector3();
  private readonly to = new Vector3();
  private readonly edge = new Vector3();
  private readonly up = new Vector3();
  private readonly basis = new Matrix4();
  private side = 1;

  constructor(private readonly shape: KnifeShape) {}

  /** Just taken: it starts from where the hand is. */
  reset(): void {
    this.steady.reset();
    this.settled = 0;
  }

  /** The hand's place and turn this frame. */
  read(hand: HandReader, side: number, delta: number): void {
    this.side = side;
    if (hand.tracked) {
      this.at.set(0, -FIST_UNDER, -FIST_AHEAD).applyQuaternion(hand.wristQ).add(hand.palm);
      this.steady.update(this.at, this.q.copy(hand.wristQ).multiply(GRIPS[this.side]), delta);
    }
    this.fist.copy(this.steady.position);
    this.mid.set(this.shape.grip + this.shape.tip / 2, 0, 0).applyQuaternion(this.steady.quaternion).add(this.fist);
  }

  /** The knife in the hand, or on the way to lie along the cut. */
  pose(object: Object3D, line: KnifeLine | null, delta: number): void {
    const step = delta / CUT_LINE_SECONDS;
    this.settled = Math.max(0, Math.min(1, this.settled + (line ? step : -step)));
    if (line) this.lay(line);
    const k = this.settled * this.settled * (3 - 2 * this.settled);
    this.shown.slerpQuaternions(this.steady.quaternion, this.laid, k);
    // A left-handed chef's knife is mirrored: what is over its origin is under it.
    const up = this.shape.up * Math.sign(object.scale.y || 1);
    object.quaternion.copy(this.shown);
    object.position.set(this.shape.grip, -up, 0).applyQuaternion(this.shown).add(this.fist);
    this.heel.set(this.shape.grip, 0, 0).applyQuaternion(this.shown).add(this.fist);
    this.tip.set(this.shape.grip + this.shape.tip, 0, 0).applyQuaternion(this.shown).add(this.fist);
  }

  /** From the fist over the line: which way the blade points, how its tip dips to the cut, which way its edge looks. */
  private lay(line: KnifeLine): void {
    const f = this.fist;
    const { from, to } = line;
    // Where on the line it is held to: its far end, or right across from the hand.
    if (line.along) this.to.copy(to);
    else {
      const lx = to.x - from.x, lz = to.z - from.z;
      const l2 = lx * lx + lz * lz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((f.x - from.x) * lx + (f.z - from.z) * lz) / l2)) : 0;
      this.to.lerpVectors(from, to, t);
    }
    const dx = this.to.x - f.x, dz = this.to.z - f.z;
    const d = Math.hypot(dx, dz);
    // The hand right over the line: it says no direction; the way it holds the blade does.
    this.dir.copy(X).applyQuaternion(this.steady.quaternion);
    this.dir.y = 0;
    if (this.dir.lengthSq() < 0.01) this.dir.set(dx, 0, dz);
    this.dir.normalize();
    const w = Math.max(0, Math.min(1, (d - 0.03) / 0.07));
    if (d > 1e-4) {
      this.dir.multiplyScalar(1 - w).add(this.edge.set((dx / d) * w, 0, (dz / d) * w));
      if (this.dir.lengthSq() < 1e-3) this.dir.set(dx, 0, dz);
      this.dir.normalize();
    }
    if (line.along) {
      // Not farther round than the swing from the line itself.
      this.edge.subVectors(to, from).setY(0).normalize();
      const off = Math.atan2(this.edge.z * this.dir.x - this.edge.x * this.dir.z, this.edge.dot(this.dir));
      if (Math.abs(off) > line.swing) this.dir.copy(this.edge).applyAxisAngle(this.up.set(0, 1, 0), Math.sign(off) * line.swing);
    }
    const reach = this.shape.grip + this.shape.tip;
    const goal = line.flat ? from.y : from.y + (line.floor - from.y) * line.part + this.shape.edge;
    const dip = Math.asin(Math.max(-0.75, Math.min(0.3, (goal - f.y) / reach)));
    this.dir.multiplyScalar(Math.cos(dip)).setY(Math.sin(dip));
    if (line.flat) this.edge.copy(line.edge);
    else {
      this.edge.set(0, -1, 0);
      if (line.lean) this.edge.applyAxisAngle(this.dir, line.lean);
    }
    this.edge.addScaledVector(this.dir, -this.edge.dot(this.dir));
    // The blade along the way its edge was to look: to the side, then.
    if (this.edge.lengthSq() < 1e-3) this.edge.set(this.dir.z, 0, -this.dir.x);
    this.edge.normalize();
    this.up.crossVectors(this.edge, this.dir);
    this.laid.setFromRotationMatrix(this.basis.makeBasis(this.dir, this.up, this.edge));
  }
}

/**
 * A hand on a knife's handle. It may be chosen with a pinch; once in the hand
 * it is held with the fist (the owner, 2026-12-31), or with the fingers bent
 * round it: opening them lets go. A pinch alone keeps it till they close.
 */
export class KnifeGrip {
  /** The fingers have closed round the handle. */
  private wrapped = false;
  /** The hand's finger bend (HandReader.hookDeg): the straightest beside the handle, and the most while it holds. */
  private openHook = Infinity;
  private heldHook = 0;
  /** Seconds the hand has read open, and since it was last seen. */
  private openTime = 0;
  private lostTime = 0;

  /** Not in hand: the fingers beside the handle (`beside`) hook round it. */
  hooks(hand: HandReader, beside: boolean): boolean {
    this.openHook = beside ? Math.min(this.openHook, hand.hookDeg) : Infinity;
    return beside && hand.hookDeg - this.openHook >= KNIFE_HOOK_DEG;
  }

  take(hand: HandReader, closed: boolean): void {
    this.wrapped = closed;
    this.heldHook = hand.hookDeg;
    if (this.openHook === Infinity) this.openHook = KNIFE_OPEN_DEG;
    this.openTime = this.lostTime = 0;
  }

  /** In hand: false once it is let go. `openFor`: the closed hand must read open for this long (s). */
  holds(hand: HandReader, openFor: number, delta: number): boolean {
    if (hand.fist || hand.hookDeg - this.openHook >= KNIFE_HOOK_DEG) this.wrapped = true;
    this.heldHook = Math.max(this.heldHook, hand.hookDeg);
    const round = this.wrapped && hand.hookDeg > this.openHook + Math.min(this.heldHook - this.openHook, KNIFE_SQUEEZE_CAP_DEG) * KNIFE_OPEN_SHARE;
    // One hand hides the other over the board: unseen for a moment, the knife stays in it.
    this.lostTime = hand.tracked ? 0 : this.lostTime + delta;
    if (hand.tracked) this.openTime = hand.fist || round || (!this.wrapped && hand.pinch) ? 0 : this.openTime + delta;
    const open = this.openTime >= (this.wrapped ? openFor : Math.max(openFor, KNIFE_CLOSE_SECONDS));
    if (!open && this.lostTime < KNIFE_LOST_SECONDS) return true;
    this.openHook = Infinity;
    return false;
  }
}
