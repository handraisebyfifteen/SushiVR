import { createSystem, type Mesh, type Object3D, Vector3 } from '@iwsdk/core';
import { coach } from './coach.js';
import { chef, tap } from './game-state.js';
import { hands } from './hands.js';
import { SINK_BASIN_X, SINK_BASIN_WATER_Y, SPOUT_Y, SPOUT_Z } from './layout.js';
import { createWaterStream } from './scene-assets/lib/fillet-look.js';
import { playPress, playPut, pourWater } from './sfx.js';
import { StationKind, Held } from './sushi-components.js';

/** The fingertips or the palm this close to the lever's grip work it, closing in a pinch or a fist (on a headset the palm is some 8 cm behind a pinch). */
const FINGER_REACH = 0.09;
const PALM_REACH = 0.12;
/** The lever's tilt open (up) and shut, and the time it takes between them. */
const OPEN_ANGLE = 0.5;
const SWING_SECONDS = 0.15;
/** Washing this long at a shut tap brings the master's word, once till the tap is opened. */
const DRY_SECONDS = 1.2;
/** A hand turns the lever once per closing: it must read open for this long before it works the lever again. */
const REOPEN_SECONDS = 0.15;

/**
 * The sink's faucet: one lever over the spout, on the end of the long arm.
 * A pinch or a fist on it lifts it and the water runs; again, it drops and
 * the water stops. The water runs till it is shut, wherever the chef looks.
 * Everything washed at the sink asks `tap.wash()` whether water is running.
 */
export class TapSystem extends createSystem({}) {
  private lever: Object3D | null = null;
  private grip: Object3D | null = null;
  private stream!: Mesh;
  private swing = 0;
  private dry = 0;
  private told = false;
  private wasBack = false;
  /** Seconds each hand has read open (neither pinch nor fist). */
  private readonly openTime = [REOPEN_SECONDS, REOPEN_SECONDS];
  private readonly aim = new Vector3();

  init(): void {
    this.stream = createWaterStream(SPOUT_Y - SINK_BASIN_WATER_Y);
    this.stream.position.set(SINK_BASIN_X, SPOUT_Y, SPOUT_Z);
    this.stream.visible = false;
    this.world.createTransformEntity(this.stream);
    this.cleanupFuncs.push(() => pourWater(false));
  }

  update(delta: number, time: number): void {
    if (!this.lever || !this.grip) {
      this.lever = this.world.scene.getObjectByName('FaucetLever') ?? null;
      this.grip = this.world.scene.getObjectByName('FaucetGrip') ?? null;
      if (!this.lever || !this.grip) return;
    }
    this.grip.getWorldPosition(tap.leverAt);
    for (let side = 0; side < 2; side++) if (this.worked(side, delta)) this.turn();

    const target = tap.on ? 1 : 0;
    const step = delta / SWING_SECONDS;
    this.swing = this.swing < target ? Math.min(target, this.swing + step) : Math.max(target, this.swing - step);
    this.lever.rotation.x = OPEN_ANGLE * this.swing;

    this.stream.visible = tap.on;
    if (tap.on) {
      // A slight shiver, so the column reads as running water.
      const w = 1 + 0.12 * Math.sin(time * 31) + 0.06 * Math.sin(time * 53);
      this.stream.scale.set(w, 1, 2 - w);
    }
    pourWater(tap.on);

    // Washing at a shut tap (asked since the last frame): the master says so.
    this.dry = tap.tried ? this.dry + delta : 0;
    tap.tried = false;
    if (tap.on) this.told = false;
    else if (this.dry >= DRY_SECONDS && !this.told) {
      this.told = true;
      coach.mistake('tapShut', StationKind.Sink);
      console.log('[Tap] washing with no water: open the tap');
    }
    // Turned away with the water running.
    if (this.wasBack && !chef.facingBack && tap.on) {
      coach.mistake('tapLeftOn', StationKind.CuttingBoard);
      console.log('[Tap] left running');
    }
    this.wasBack = chef.facingBack;
  }

  /** An empty hand closing on the lever. A closing fist reads as a pinch first, then as a fist: that is one closing, not two. */
  private worked(side: number, delta: number): boolean {
    const hand = hands.all[side];
    const wasOpen = this.openTime[side] >= REOPEN_SECONDS;
    this.openTime[side] = hand?.tracked && (hand.pinch || hand.fist) ? 0 : this.openTime[side] + delta;
    if (!wasOpen) return false;
    if (!hand?.tracked || chef.hands[side].holding !== Held.None) return false;
    if (!hand.pinchStart && !hand.fistStart) return false;
    hand.pinchPoint(this.aim);
    return this.aim.distanceTo(tap.leverAt) < FINGER_REACH || hand.palm.distanceTo(tap.leverAt) < PALM_REACH;
  }

  private turn(): void {
    tap.on = !tap.on;
    if (tap.on) playPress();
    else playPut();
    coach.done(tap.on ? 'tapOn' : 'tapOff');
    console.log(`[Tap] ${tap.on ? 'open: the water runs' : 'shut'}`);
  }
}
