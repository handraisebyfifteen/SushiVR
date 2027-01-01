import { Matrix4, Object3D, Quaternion, Vector3 } from '@iwsdk/core';
import { handedness, type Pose } from './handedness.js';
import {
  KNIFE_RACK_BACK,
  KNIFE_RACK_BACK_LEFT_X,
  KNIFE_RACK_BAR,
  KNIFE_RACK_DEPTH,
  KNIFE_RACK_SLOT_X,
  MANAITA_TOP,
  PAPER_HOLDER_BAR_OUT,
  PAPER_HOLDER_DEPTH,
  PAPER_HOLDER_FROM_RACK,
  PAPER_HOLDER_UP,
  WORK_BOARD_TOP,
} from './layout.js';

/**
 * The knife racks at the waist (the owner, 2026-12-31): one on the chef's
 * edge of the counter for the yanagiba, one on the work table's for the
 * deba, each on the knife hand's side. A knife starts in its rack and goes
 * back there at the end of the work; let go anywhere else it lies in its
 * place beside the board or the sink, as before.
 */
export type RackAt = 'bar' | 'back';

/** Let go under the board's top with the hand this close to the handle's place, a knife goes into the rack. */
const RACK_NEAR = 0.2;
const RACK_MEMORY = 0.5;
/** Under the board's top and this close to the handle's place, the fist is putting the knife in or drawing it. */
const RACK_HAND = 0.16;
/** Over the board for this long since, it is at work. */
const RACK_CLEAR = 0.3;
/** The handles' middle over the rack's open top, and half a handle. */
const GRIP_UP = 0.07;
const GRIP_HALF = 0.065;
/** A pinch this close to the sheet standing out of the paper's holder takes it, this much higher or lower for nothing; the sheet's middle over the holder's open top. */
const PAPER_PICK = 0.07;
const PAPER_LOOSE_Y = 0.04;
const PAPER_SPOT_UP = 0.025;

/** A knife lying flat (blade +X, its edge +Z) stood in a slot: blade down, flat toward the chef. */
const STOOD = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(0, -1, 0), new Vector3(0, 0, 1), new Vector3(-1, 0, 0)));
const HALF_TURN_Y = new Quaternion(0, 1, 0, 0);
const HALF_TURN_Z = new Quaternion(0, 0, 1, 0);

/** The slot a knife stands in (-1 toward the chef's middle, +1 outside), its origin over the rack's top, its flat's middle over its origin. */
export interface Slot {
  at: RackAt;
  slot: -1 | 1;
  up: number;
  flat: number;
  /** A single-bevel knife is mirrored for a left-handed chef (src/handedness.ts). */
  mirrored: boolean;
}

export const YANAGIBA_SLOT: Slot = { at: 'bar', slot: -1, up: -0.054, flat: 0.014, mirrored: true };
export const DEBA_SLOT: Slot = { at: 'back', slot: -1, up: 0.002, flat: 0.006, mirrored: false };

/** Hang a rack in its place for this chef. */
export function hangRack(rack: Object3D, at: RackAt): void {
  const [x, y, z] = at === 'bar' ? KNIFE_RACK_BAR : KNIFE_RACK_BACK;
  if (at === 'bar') rack.position.set(handedness.left ? -x : x, y, z);
  else rack.position.set(handedness.left ? KNIFE_RACK_BACK_LEFT_X : x, y, z);
  rack.quaternion.identity();
  if (at === 'back') rack.quaternion.copy(HALF_TURN_Y);
}

/** Away from the chef's middle, along world x: the knife hand's side is +x at the bar and -x at the back; the other way round for a left-handed chef. */
function outward(at: RackAt): number {
  return (at === 'bar' ? 1 : -1) * (handedness.left ? -1 : 1);
}

/** Across from the rack's middle to a slot (world x): the inner slot is toward the chef's middle. */
function slotX(s: Slot): number {
  return s.slot * outward(s.at) * KNIFE_RACK_SLOT_X;
}

/** Hang a holder of kitchen paper beside a rack, toward the chef's middle. */
export function hangPaper(holder: Object3D, at: RackAt): void {
  hangRack(holder, at);
  holder.position.x -= outward(at) * PAPER_HOLDER_FROM_RACK;
  holder.position.y += PAPER_HOLDER_UP;
  if (at === 'bar') holder.position.z += PAPER_HOLDER_BAR_OUT;
}

const frame = new Object3D();

/** Where a knife stands in its slot. */
export function rackPose(s: Slot, out: Pose): void {
  hangRack(frame, s.at);
  const back = s.at === 'back';
  out.position.copy(frame.position);
  out.position.x += slotX(s);
  out.position.y += s.up;
  const mirror = s.mirrored && handedness.left;
  out.position.z += (back ? -1 : 1) * (KNIFE_RACK_DEPTH / 2 - s.flat);
  out.quaternion.copy(STOOD);
  if (mirror) {
    // As homePose does: the reflection across x = 0, written with the thickness flipped.
    const q = out.quaternion;
    q.set(q.x, -q.y, -q.z, q.w).multiply(HALF_TURN_Z);
  }
  if (back) out.quaternion.premultiply(HALF_TURN_Y);
  out.scale.set(1, mirror ? -1 : 1, 1);
}

const grip = new Vector3();

/** The middle of the handle of a knife in its slot (world). */
export function rackGrip(s: Slot, out: Vector3): Vector3 {
  hangRack(frame, s.at);
  out.copy(frame.position);
  out.x += slotX(s);
  out.y += GRIP_UP;
  out.z += ((s.at === 'back' ? -1 : 1) * KNIFE_RACK_DEPTH) / 2;
  return out;
}

/** The sheet standing out of the holder beside this rack (world). */
export function paperSpot(at: RackAt, out: Vector3): Vector3 {
  hangPaper(frame, at);
  out.copy(frame.position);
  out.y += PAPER_SPOT_UP;
  out.z += ((at === 'back' ? -1 : 1) * PAPER_HOLDER_DEPTH) / 2;
  return out;
}

const sheet = new Vector3();

/** From a point to the sheet, and to the handle that stands beside it. */
function toSheet(p: Vector3): number {
  return Math.hypot(p.x - sheet.x, p.z - sheet.z, Math.max(0, Math.abs(p.y - sheet.y) - PAPER_LOOSE_Y));
}
function toHandle(p: Vector3): number {
  return Math.hypot(p.x - grip.x, p.z - grip.z, Math.max(0, Math.abs(p.y - grip.y) - GRIP_HALF));
}

/** The fingers (either point) are at the sheet beside this slot's rack, and nearer to it than to the handle there: the nearer is taken. */
export function atPaper(s: Slot, a: Vector3, b: Vector3): boolean {
  paperSpot(s.at, sheet);
  const near = Math.min(toSheet(a), toSheet(b));
  if (near > PAPER_PICK) return false;
  rackGrip(s, grip);
  return near < Math.min(toHandle(a), toHandle(b));
}

/**
 * A held knife and its rack. The rack hangs right before the work, so the
 * height tells them apart: at the rack the fist is under the board's top; at
 * work it never was (the Quest, 2026-12-30 to 01-01: 0.70 m and up at the
 * back row's 0.67, 0.773 and up at the bar's 0.77).
 *  - Let go there it goes into the rack. A hand reads as open only a moment
 *    after it opened (KNIFE_OPEN_SECONDS) and may be on its way by then:
 *    where it was within RACK_MEMORY counts.
 *  - Drawing it and putting it in cut and scrape nothing: not till the fist
 *    has been over the board for RACK_CLEAR.
 */
export class RackDrop {
  private age = Infinity;
  private clear = 0;

  constructor(private readonly slot: Slot) {}

  /** Taken in the hand. */
  reset(): void {
    this.age = Infinity;
    this.clear = 0;
  }

  /** Each frame while it is held; `beside`: its place beside the board, if that is close by (the nearer of the two gets it). */
  follow(palm: Vector3, delta: number, beside?: Vector3): void {
    const low = palm.y < (this.slot.at === 'bar' ? MANAITA_TOP : WORK_BOARD_TOP);
    const away = rackGrip(this.slot, grip).distanceTo(palm);
    const here = low && away < RACK_NEAR && !(beside && beside.distanceTo(palm) < away);
    this.age = here ? 0 : this.age + delta;
    if (!low) this.clear += delta;
    else if (away < RACK_HAND) this.clear = 0;
  }

  /** Being drawn or put in: not at work. */
  get busy(): boolean {
    return this.clear < RACK_CLEAR;
  }

  /** Let go now, the knife goes into the rack. */
  get here(): boolean {
    return this.age < RACK_MEMORY;
  }
}
