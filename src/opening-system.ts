import { createSystem, type Object3D } from '@iwsdk/core';
import { chef, day, usesNori } from './game-state.js';
import { hands } from './hands.js';
import { stations } from './station-system.js';
import { StationKind } from './sushi-components.js';

/** The trash bin's lid opens when a hand is this close above it. */
const LID_NEAR = 0.3;
const LID_OPEN = 1.25;
/** The nori tin's lid opens back this far when a hand is this close to the tin. */
const NORI_NEAR = 0.2;
const NORI_LID_OPEN = 1.9;
/**
 * The wasabi is out only while the bar is open; at other times its little
 * dish is kept turned over on the board (the owner: 伏せておく).
 */
let wasabiCovered: boolean | null = null;

/**
 * Opening and closing the bar in a stage:
 *  - the trash bin's lid opens as a hand comes near, the nori tin's as a
 *    hand comes for nori;
 *  - the noren goes out with the opening wash (src/hygiene-system.ts) and
 *    comes in with the last customer, by itself.
 */
export class OpeningSystem extends createSystem({}) {
  private lid: Object3D | null = null;
  private noriLid: Object3D | null = null;
  private noriAngle = 0;
  private lidAngle = 0;
  private norenIn: Object3D | null = null;
  private norenOut: Object3D | null = null;

  update(delta: number): void {
    this.updateLid(delta);
    this.updateNoriLid(delta);
    this.updateWasabi();
    this.stageNoren();
    if (chef.open) day.openFor += delta;
  }

  // ---- the trash bin's lid ---------------------------------------------------------

  /** The wasabi's dish: upright while the bar is open, turned over (the wasabi under it) otherwise. */
  private updateWasabi(): void {
    const covered = !chef.open || day.closed;
    if (covered === wasabiCovered) return;
    const o = stations.get(StationKind.Wasabi)?.entity.object3D;
    const dish = o?.getObjectByName('Dish');
    const mound = o?.getObjectByName('Wasabi');
    if (!dish || !mound) return;
    wasabiCovered = covered;
    dish.rotation.x = covered ? Math.PI : 0;
    mound.visible = !covered;
  }

  private updateLid(delta: number): void {
    const bin = stations.get(StationKind.TrashBin);
    if (!bin) return;
    this.lid ??= bin.entity.object3D?.getObjectByName('Lid') ?? null;
    if (!this.lid) return;
    let near = false;
    for (const hand of hands.all) {
      if (!hand.tracked) continue;
      const dx = hand.grasp.x - bin.pos.x;
      const dz = hand.grasp.z - bin.pos.z;
      const dy = hand.grasp.y - bin.pos.y;
      if (dx * dx + dz * dz < LID_NEAR * LID_NEAR && dy > -0.05 && dy < 0.45) near = true;
    }
    const target = near ? LID_OPEN : 0;
    this.lidAngle += (target - this.lidAngle) * Math.min(1, delta * 10);
    this.lid.rotation.z = this.lidAngle;
  }

  /** The nori tin's lid: raised back while a hand is near the tin and the order wants nori, shut again to keep the nori dry. */
  private updateNoriLid(delta: number): void {
    const tin = stations.get(StationKind.NoriBox);
    if (!tin) return;
    this.noriLid ??= tin.entity.object3D?.getObjectByName('Lid') ?? null;
    if (!this.noriLid) return;
    let near = false;
    for (const hand of hands.all) {
      if (!hand.tracked || !usesNori()) continue;
      const dx = hand.grasp.x - tin.pos.x;
      const dz = hand.grasp.z - tin.pos.z;
      const dy = hand.grasp.y - tin.pos.y;
      if (dx * dx + dz * dz < NORI_NEAR * NORI_NEAR && dy > -0.03 && dy < 0.3) near = true;
    }
    const target = near ? NORI_LID_OPEN : 0;
    this.noriAngle += (target - this.noriAngle) * Math.min(1, delta * 8);
    // Hinged at its back edge: its front swings up and over, away from the chef.
    this.noriLid.rotation.x = -this.noriAngle;
  }

  // ---- the noren -------------------------------------------------------------------

  private stageNorenOut: boolean | null = null;

  private stageNoren(): void {
    const out = chef.open && !day.closing;
    if (out === this.stageNorenOut) return;
    this.norenIn ??= this.world.scene.getObjectByName('NorenInside') ?? null;
    this.norenOut ??= this.world.scene.getObjectByName('NorenOutside') ?? null;
    if (!this.norenIn || !this.norenOut) return;
    this.stageNorenOut = out;
    this.norenIn.visible = !out;
    this.norenOut.visible = out;
  }
}
