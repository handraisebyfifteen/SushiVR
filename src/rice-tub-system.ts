import { createSystem, type Object3D, Vector3 } from '@iwsdk/core';
import { chef, knifeTurn, prep, progress, shari } from './game-state.js';
import { hands } from './hands.js';
import { stations } from './station-system.js';
import { Held, StationKind } from './sushi-components.js';

/** The rice hand counts as reaching for the tub within this horizontal radius, below this height above the rice. */
const REACH_RADIUS = 0.32;
const REACH_ABOVE = 0.45;
/** The hand coming out with rice is clear of the lid this far above the rice. */
const CLEAR_ABOVE = 0.16;
/** A hand bringing its rice back is right over the tub, this near and this low. */
const BACK_RADIUS = 0.2;
const BACK_ABOVE = 0.3;
/** How far the lid slides aside (outward, away from the chef) and lifts to clear the rim. */
const SLIDE = 0.26;
const LIFT = 0.02;
const LID_SPEED = 12;
/** The lid closes this long after the hand has gone. */
const CLOSE_DELAY = 0.25;

/**
 * The ohitsu's lid works by itself, like the neta case doors: it slides
 * aside as the empty rice hand reaches down to the tub, and closes the
 * moment the hand is out with the rice (or goes away), keeping the rice warm
 * and moist. It opens again for a hand that brings its rice back. Purely a look: the rice rule itself is in PieceSystem.
 */
export class RiceTubSystem extends createSystem({}) {
  private lid: Object3D | null = null;
  private readonly closed = new Vector3();
  private open = 0;
  private away = CLOSE_DELAY;
  /** The hand has been out of the tub since it took its rice. */
  private riceOut = false;

  update(delta: number): void {
    if (!this.findLid()) return;
    // Until the day's shari is in, the ohitsu is the shari-kiri's (src/shari-system.ts): it may be away on the work table.
    if (prep.active && !shari.inTub) return;
    const tub = stations.get(StationKind.RiceTub)!;
    const hand = hands.all[chef.riceSide];
    let near = false;
    // In the knife's turn an empty hand here is on its way to the knife: the lid stays shut, as the rice does (PieceSystem).
    if (hand?.tracked && !chef.facingBack && (progress.hasRice || (chef.hands[chef.riceSide].holding === Held.None && !knifeTurn()))) {
      const dx = hand.palm.x - tub.pos.x;
      const dz = hand.palm.z - tub.pos.z;
      near = dx * dx + dz * dz < REACH_RADIUS * REACH_RADIUS && hand.palm.y < tub.pos.y + (progress.hasRice ? CLEAR_ABOVE : REACH_ABOVE);
      // Rice is taken down in the tub: the lid waits for the hand to come out, but does not open for one passing.
      if (progress.hasRice && this.riceOut) near = dx * dx + dz * dz < BACK_RADIUS * BACK_RADIUS && hand.palm.y < tub.pos.y + BACK_ABOVE;
      else if (progress.hasRice && !near) this.riceOut = true;
      else if (progress.hasRice && this.open < 0.5) near = false;
    }
    if (!progress.hasRice) this.riceOut = false;
    // Out with the rice: close at once rather than after the delay.
    this.away = near ? 0 : progress.hasRice ? CLOSE_DELAY : this.away + delta;
    const target = this.away < CLOSE_DELAY ? 1 : 0;
    this.open += (target - this.open) * Math.min(1, delta * LID_SPEED);
    if (Math.abs(target - this.open) < 0.002) this.open = target;
    this.lid!.position.set(this.closed.x + SLIDE * this.open, this.closed.y + LIFT * Math.min(1, this.open * 3), this.closed.z);
  }

  private findLid(): boolean {
    if (this.lid) return true;
    const lid = stations.get(StationKind.RiceTub)?.entity.object3D?.getObjectByName('Lid');
    if (!lid) return false;
    this.lid = lid;
    this.closed.copy(lid.position);
    return true;
  }
}
