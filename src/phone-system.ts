import { createSystem, type Object3D, Vector3 } from '@iwsdk/core';
import { stations } from './station-system.js';
import { StationKind } from './sushi-components.js';

/** The handset rises this far off its cradle, and goes back down after this long. */
const LIFT = 0.07;
const HOLD_SECONDS = 1.3;
const HANG_UP_SECONDS = 3.0;

/** How the office corner (src/office-system.ts) and the phone book (src/phone-book-system.ts) use the phone. */
export const phoneApi = {
  /** True while the phone can be pointed at (any time; the office corner checks the stool). */
  ready: (): boolean => false,
  /** Pointed at and pinched: the phone book comes up; again, it is hung up. */
  call: (): void => undefined,
  /** The phone book is open, the handset up. */
  book: false,
  hangUp: (): void => undefined,
  /** The handset (world). */
  at: new Vector3(),
};

/**
 * The telephone in the office corner. It is out of reach from the seat:
 * point at it and pinch (src/office-system.ts), and the handset comes up
 * off its cradle with the phone book (src/phone-book-system.ts).
 */
export class PhoneSystem extends createSystem({}) {
  private handset: Object3D | null = null;
  private readonly home = new Vector3();
  /** Seconds since the handset was picked up, or -1 while it rests. */
  private lifted = -1;
  private readonly tmp = new Vector3();

  init(): void {
    phoneApi.ready = () => !!this.handset;
    phoneApi.call = () => {
      if (!phoneApi.ready()) return;
      if (phoneApi.book) phoneApi.hangUp();
      else {
        phoneApi.book = true;
        this.lifted = Math.min(Math.max(this.lifted, 0), 0.3);
      }
    };
    phoneApi.hangUp = () => {
      phoneApi.book = false;
      if (this.lifted >= 0) this.lifted = Math.max(this.lifted, HANG_UP_SECONDS - 0.6);
    };
  }

  update(delta: number): void {
    const phone = stations.get(StationKind.Phone);
    if (!phone) return;
    if (!this.handset) {
      this.handset = phone.entity.object3D?.getObjectByName('Handset') ?? null;
      if (!this.handset) return;
      this.home.copy(this.handset.position);
    }
    const handset = this.handset;
    handset.getWorldPosition(phoneApi.at);
    if (this.lifted >= 0) {
      // Up off the cradle and tilted, as held to the ear; then back down.
      this.lifted += delta;
      // Held to the ear while the book is open.
      if (phoneApi.book) this.lifted = Math.min(this.lifted, HOLD_SECONDS);
      const up = Math.min(1, this.lifted / 0.3, Math.max(0, (HANG_UP_SECONDS - this.lifted) / 0.3));
      handset.position.copy(this.home).add(this.tmp.set(0, LIFT * up, -0.02 * up));
      handset.rotation.x = 0.5 * up;
      if (this.lifted >= HANG_UP_SECONDS) {
        this.lifted = -1;
        handset.position.copy(this.home);
        handset.rotation.x = 0;
      }
    }
  }
}
