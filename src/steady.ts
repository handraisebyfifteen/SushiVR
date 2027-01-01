import { Quaternion, Vector3 } from '@iwsdk/core';
import { TURN_FREE_DEG, TURN_SETTLE_HZ, TURN_THUMB_PER_DEG } from './tuning.js';

/**
 * At rest a steadied thing follows the hand this slowly (`rest`, Hz); it gets
 * quicker by so much per m/s of travel (or per rad/s of turning). How fast the
 * hand travels and turns is itself read this smoothly (`read`, Hz), as a
 * direction: a tremble goes to and fro and adds up to nothing.
 */
export interface Pace {
  rest: number;
  perSpeed: number;
  perTurn: number;
  read: number;
}
const CALM: Pace = { rest: 0.8, perSpeed: 22, perTurn: 2.5, read: 1.5 };
/** Close behind the hand: for a knife, which must be felt to move with it (the owner, 2026-12-31). */
export const PROMPT: Pace = { rest: 2, perSpeed: 45, perTurn: 6, read: 4 };
/** What little is left of it counts as standing still (m/s, rad/s). */
const STILL_SPEED = 0.03;
const STILL_TURN = 0.15;

/** The share of the way to go this frame, for a follower of this cutoff. */
const share = (hz: number, delta: number): number => 1 - Math.exp(-2 * Math.PI * hz * delta);

/**
 * Something held, steadied: the headset reads a hand with a tremble of some
 * millimetres and degrees, more when one hand hides the other, and a knife or
 * a piece fixed to it trembles along (the owner, 2026-12-30: the knife
 * wobbles). It follows slowly while the hand is nearly still and at once when
 * the hand really moves. For what is seen and drawn along a line only: the
 * gestures read the hand itself.
 */
export class Steady {
  readonly position = new Vector3();
  readonly quaternion = new Quaternion();
  private readonly lastAt = new Vector3();
  private readonly lastQ = new Quaternion();
  /** The hand's travel and turn (m/s, rad/s), the tremble averaged out. */
  private readonly travel = new Vector3();
  private readonly turn = new Vector3();
  private readonly v = new Vector3();
  private readonly q = new Quaternion();
  private started = false;

  constructor(private readonly pace: Pace = CALM) {}

  /** The next update starts from where the hand is. */
  reset(): void {
    this.started = false;
  }

  update(position: Vector3, quaternion: Quaternion, delta: number): void {
    if (!this.started) {
      this.started = true;
      this.position.copy(position);
      this.quaternion.copy(quaternion);
      this.lastAt.copy(position);
      this.lastQ.copy(quaternion);
      this.travel.set(0, 0, 0);
      this.turn.set(0, 0, 0);
      return;
    }
    if (delta <= 0) return;
    const s = share(this.pace.read, delta);
    this.travel.lerp(this.v.subVectors(position, this.lastAt).divideScalar(delta), s);
    // This frame's turn, as an axis times radians.
    const q = this.q.copy(this.lastQ).invert().premultiply(quaternion);
    this.turn.lerp(this.v.set(q.x, q.y, q.z).multiplyScalar((q.w < 0 ? -2 : 2) / delta), s);
    this.lastAt.copy(position);
    this.lastQ.copy(quaternion);
    const speed = Math.max(0, this.travel.length() - STILL_SPEED);
    const turning = Math.max(0, this.turn.length() - STILL_TURN);
    this.position.lerp(position, share(this.pace.rest + this.pace.perSpeed * speed, delta));
    this.quaternion.slerp(quaternion, share(this.pace.rest + this.pace.perSpeed * speed * 0.5 + this.pace.perTurn * turning, delta));
  }
}

/**
 * The turn of a closed hand, believed only as far as its thumb bears it out.
 * Of a fist that points away from it the headset sees the back alone, and it
 * guesses the wrist's turn: on the Quest (2027-01-01) the knife swung 80
 * degrees to and fro, twice a second, in a fist that stood still, while the
 * thumb's tip had not moved two centimetres. A wrist that is truly turned
 * takes the thumb's tip along.
 */
export class BorneTurn {
  /** The turn last believed, and where the thumb's tip was then (from the wrist). */
  private readonly from = new Quaternion();
  private readonly thumb = new Vector3();
  private started = false;

  reset(): void {
    this.started = false;
  }

  /** `thumb`: the thumb's tip from the wrist (world). The turn to go by, into `out`. */
  read(wrist: Quaternion, thumb: Vector3, delta: number, out: Quaternion): void {
    if (!this.started) {
      this.started = true;
      this.from.copy(wrist);
      this.thumb.copy(thumb);
      out.copy(wrist);
      return;
    }
    const turned = (this.from.angleTo(wrist) * 180) / Math.PI;
    const borne = TURN_FREE_DEG + this.thumb.distanceTo(thumb) / TURN_THUMB_PER_DEG;
    const believed = turned <= borne;
    if (believed) out.copy(wrist);
    else out.slerpQuaternions(this.from, wrist, borne / turned);
    // What lasts is true after all.
    const s = share(believed ? TURN_SETTLE_HZ * 3 : TURN_SETTLE_HZ, delta);
    this.from.slerp(wrist, s);
    this.thumb.lerp(thumb, s);
  }
}
