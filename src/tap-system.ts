import { createSystem, CylinderGeometry, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from '@iwsdk/core';
import { coach } from './coach.js';
import { chef, tap } from './game-state.js';
import { hands } from './hands.js';
import { masterApi } from './master-system.js';
import { SINK_BASIN_X, SINK_BASIN_WATER_Y, SPOUT_Y, SPOUT_Z } from './layout.js';
import { playPress, playPut, pourWater } from './sfx.js';
import { StationKind, Held } from './sushi-components.js';

const runningWater = new MeshStandardMaterial({ color: '#D6EEF8', roughness: 0.05, transparent: true, opacity: 0.75, depthWrite: false });

/** The water running from the spout: a thin column, its top at the origin. */
function createWaterStream(length: number): Mesh {
  const g = new CylinderGeometry(0.009, 0.007, length, 12, 1);
  g.translate(0, -length / 2, 0);
  const stream = new Mesh(g, runningWater);
  stream.name = 'TapWater';
  return stream;
}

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
/** Swung aside, the arm lies along the sink's back, the turn takes this long; the water falls once it is this near its place. */
const ASIDE_ANGLE = (88 * Math.PI) / 180;
const ASIDE_SECONDS = 0.6;
const OVER_BASIN = 0.05;

/**
 * The sink's faucet: one lever over the spout, on the end of the long arm.
 * A pinch or a fist on it lifts it and the water runs; again, it drops and
 * the water stops. The hand that works (the right one; the left for a
 * left-handed chef) turns it, the other only while that one is full: passing
 * by with its fingers closing, it turned the tap unasked (the owner's play,
 * 2027-01-01). It opens only when something wants washing. The water runs till
 * it is shut, wherever the chef looks.
 * Everything washed at the sink asks `tap.wash()` whether water is running.
 *
 * A board under the spout (the big board stood to drain) wants the space: the arm swings aside till water is wanted
 * again (the owner, 2026-12-30: the board and the tap were in each other's
 * way). Opening it brings it back over the basin first.
 */
export class TapSystem extends createSystem({}) {
  private lever: Object3D | null = null;
  private grip: Object3D | null = null;
  private stream!: Mesh;
  private swing = 0;
  private arm: Object3D | null = null;
  /** 0 over the basin, 1 swung aside. */
  private aside = 0;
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
      this.arm = this.world.scene.getObjectByName('FaucetSwing') ?? null;
      if (!this.lever || !this.grip) return;
    }
    const away = tap.clearOfBoard && !tap.on ? 1 : 0;
    if (this.arm && this.aside !== away) {
      const turn = delta / ASIDE_SECONDS;
      this.aside = this.aside < away ? Math.min(away, this.aside + turn) : Math.max(away, this.aside - turn);
      this.arm.rotation.y = ASIDE_ANGLE * this.aside * this.aside * (3 - 2 * this.aside);
      this.arm.updateMatrixWorld(true);
    }
    this.grip.getWorldPosition(tap.leverAt);
    for (let side = 0; side < 2; side++) if (this.worked(side, delta)) this.turn();

    const target = tap.on ? 1 : 0;
    const step = delta / SWING_SECONDS;
    this.swing = this.swing < target ? Math.min(target, this.swing + step) : Math.max(target, this.swing - step);
    this.lever.rotation.x = OPEN_ANGLE * this.swing;

    const runs = tap.on && this.aside < OVER_BASIN;
    this.stream.visible = runs;
    if (runs) {
      // A slight shiver, so the column reads as running water.
      const w = 1 + 0.12 * Math.sin(time * 31) + 0.06 * Math.sin(time * 53);
      this.stream.scale.set(w, 1, 2 - w);
    }
    pourWater(runs);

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
    if (side !== chef.riceSide && chef.hands[chef.riceSide].holding === Held.None) return false;
    if (!hand.pinchStart && !hand.fistStart) return false;
    hand.pinchPoint(this.aim);
    if (this.aim.distanceTo(tap.leverAt) >= FINGER_REACH && hand.palm.distanceTo(tap.leverAt) >= PALM_REACH) return false;
    // Shut it goes at any time; it opens only when there is something to wash.
    if (tap.on || this.wanted()) return true;
    console.log('[Tap] a hand closed by the lever, nothing to wash: left shut');
    return false;
  }

  /**
   * Water is for something: the step now, hands or cloth to wash, soap on the
   * hands, or whatever a hand holds. Else a hand closing by the lever while
   * talking opened it (the owner's play, 2027-01-01).
   */
  private wanted(): boolean {
    if (masterApi.step === 'tapOn' || chef.soaped || chef.clothDirty || chef.knifeDirty) return true;
    return chef.hands.some((h) => h.needsWash || h.holding !== Held.None);
  }

  private turn(): void {
    tap.on = !tap.on;
    if (tap.on) playPress();
    else playPut();
    coach.done(tap.on ? 'tapOn' : 'tapOff');
    console.log(`[Tap] ${tap.on ? 'open: the water runs' : 'shut'}`);
  }
}
