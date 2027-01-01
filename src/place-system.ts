import { createSystem, type Object3D, Quaternion, Vector3, VisibilityState } from '@iwsdk/core';
import { coach, type StepKey } from './coach.js';
import { COLOR_HINT, glowObject } from './feedback.js';
import { type FarTarget, FarChooser } from './far-choice.js';
import { chef, cure, isAt, nakago, type Place, prep, range, sharpen, sharpenWanted, tamago } from './game-state.js';
import {
  BACK_ROW_Z,
  BACK_SPOT_Z,
  DRAIN_SPOT_X,
  FOOD_SHELF_X,
  FOOD_SHELF_Z,
  MANAITA_TOP,
  MANAITA_Z,
  RANGE_HEIGHT,
  RANGE_SPOT_X,
  SHELF_SPOT_X,
  SHELF_SPOT_Z,
  SEATED_EYE_HEIGHT,
  SINK_BASIN_X,
  SINK_SPOT_X,
  SINK_TOP,
  STOVE_X,
  TABLE_SPOT_X,
  WORK_SPOT_Z,
  WORKTABLE_X,
} from './layout.js';
import { chefRiceInService } from './pantry.js';
import { playPress } from './sfx.js';
import { stations } from './station-system.js';
import { StationKind } from './sushi-components.js';
import { TurnSystem } from './turn-system.js';

type Where = Exclude<Place, 'seat'> | 'board';

const WORDS: Readonly<Record<Place, string>> = { seat: 'back on the stool at the bar', table: 'at the work table', sink: 'at the sink', drain: 'at the drainboard', range: 'at the range', shelf: 'at the food shelf' };
const PLACES = Object.keys(WORDS) as Place[];

/** Steps between the stool and the back row, for practice mode and the master. */
export const placeApi = {
  /** Go there now (the view blinks), as a chosen step would. */
  go: (_place: Place): boolean => false,
  /** Fit the bar to where the chef is and how tall they stand or sit, after this many seconds (time to look ahead). */
  fit: (_after: number): void => {},
  /** What may be pointed at to step now, with where it is. */
  targets: (): readonly FarTarget<Where>[] => [],
};

/** After coming into VR (or a recentre from the headset's own button) the headset is given this long to settle on the head. */
const FIT_AFTER_ENTRY_SECONDS = 1.5;
const FIT_AFTER_RESET_SECONDS = 0.4;
/** An eye height (m, over the floor) outside these is no person looking ahead yet: tried again shortly. */
const FIT_EYES_MIN = 0.7;
const FIT_EYES_MAX = 2.2;
const FIT_MIN_LEVEL = 0.3;
const UP = new Vector3(0, 1, 0);
/** Walked: this near a spot (m), nearer than the last one by this much, for this long (s), the chef stands there. */
const STAND_NEAR = 0.3;
const STAND_MARGIN = 0.08;
const STAND_SECONDS = 0.3;
const STEP_OF: Readonly<Record<Place, StepKey>> = { seat: 'stepSeat', table: 'stepTable', range: 'stepRange', sink: 'stepSink', drain: 'stepDrain', shelf: 'stepShelf' };

/** The browser's XR emulator (IWER) runs the page: practice mode sets its head, seated already. */
const emulated = (): boolean => !!(globalThis as { IWER_DEVICE?: unknown }).IWER_DEVICE;

/**
 * Where the chef stands. The bar is worked from the stool; in the morning
 * prep the work table (the shari), the range (the simmering) and, while there
 * is a whole fish to wash, the sink (水洗い) behind it are a step away; on the
 * full difficulty so is the drainboard beside the sink (the fish box at its
 * foot, the curing on it) while there is work there. Turned round, point at the work table or the range and
 * pinch (or look and pinch, on the glasses): the view blinks and you stand
 * in front of it. From there point at the other one to move along, or turn
 * back to the bar and point at the board to sit down again. Walking there
 * does as well. Once the bar opens the chef is back on the stool.
 *
 * The bar is fitted to the player on coming into VR, and again from the tag
 * beside the board (src/restart-tag-system.ts): the stool is brought under
 * the head, the bar turned to face it, and the floor raised or lowered till
 * the eyes are at the seated chef's height, whether they stand or sit.
 */
export class PlaceSystem extends createSystem({}) {
  private readonly chooser = new FarChooser<Where>();
  private readonly seatRig = new Vector3();
  private readonly headNow = new Vector3();
  private readonly fwd = new Vector3();
  private readonly q = new Quaternion();
  /** Seconds till the bar is fitted to the player (-1: not asked for). */
  private fitIn = -1;
  private immersive = false;
  /** That fit is to face the back row. */
  private fitBack = false;
  /** The other spot the head has come near, and for how long. */
  private nearing: Place = 'seat';
  private nearTime = 0;
  /** Recentred with the headset's own button: fitted again, facing what the chef was facing. */
  private readonly onRecentred = (): void => {
    this.fitBack = chef.facingBack;
    this.fitIn = FIT_AFTER_RESET_SECONDS;
  };
  private readonly spots: Record<Exclude<Place, 'seat'>, Vector3> = {
    table: new Vector3(TABLE_SPOT_X, 0, WORK_SPOT_Z),
    range: new Vector3(RANGE_SPOT_X, 0, BACK_SPOT_Z),
    sink: new Vector3(SINK_SPOT_X, 0, WORK_SPOT_Z),
    shelf: new Vector3(SHELF_SPOT_X, 0, SHELF_SPOT_Z),
    drain: new Vector3(DRAIN_SPOT_X, 0, WORK_SPOT_Z),
  };
  private readonly all: Record<Where, FarTarget<Where>> = {
    table: { id: 'table', at: new Vector3(WORKTABLE_X, SINK_TOP + 0.05, BACK_ROW_Z + 0.2), radius: 0.3 },
    range: { id: 'range', at: new Vector3(STOVE_X, RANGE_HEIGHT + 0.08, BACK_ROW_Z + 0.2), radius: 0.3 },
    // The sink and the drainboard are side by side: each is pointed at toward the wall (the tap, the drainboard's back), so it is far enough to point at from the other.
    sink: { id: 'sink', at: new Vector3(SINK_BASIN_X, SINK_TOP + 0.12, BACK_ROW_Z + 0.4), radius: 0.22 },
    drain: { id: 'drain', at: new Vector3(DRAIN_SPOT_X, SINK_TOP + 0.12, BACK_ROW_Z + 0.42), radius: 0.18 },
    shelf: { id: 'shelf', at: new Vector3(FOOD_SHELF_X, 0.95, FOOD_SHELF_Z), radius: 0.3 },
    board: { id: 'board', at: new Vector3(0, MANAITA_TOP + 0.03, MANAITA_Z), radius: 0.4 },
  };
  private enabled: FarTarget<Where>[] = [];
  private readonly service: FarTarget<Where>[] = [];
  private glowing: Where | null = null;
  private objects: Partial<Record<Where, Object3D>> = {};
  private turn: TurnSystem | undefined;

  init(): void {
    placeApi.go = (place) => this.go(place);
    placeApi.targets = () => this.enabled;
    placeApi.fit = (after) => {
      this.fitBack = false;
      this.fitIn = after;
    };
  }

  update(delta: number): void {
    this.turn ??= this.world.getSystem(TurnSystem);
    this.updateFit(delta);
    // The bar is open: back on the stool (unless cooking a batch of rice himself, full: src/shari-system.ts).
    if (!prep.active && chef.at !== 'seat' && !chefRiceInService()) this.go('seat');
    this.enabled = this.targetsNow();
    this.player.head.getWorldPosition(this.headNow);
    this.updateStands(delta);
    const chosen = this.enabled.length ? this.chooser.update(delta, this.player, this.headNow, this.enabled) : null;
    if (!this.enabled.length) this.chooser.reset();
    const glow = chosen ? null : this.chooser.hovered;
    if (glow !== this.glowing) {
      if (this.glowing) this.glow(this.glowing, false);
      if (glow) this.glow(glow, true);
      this.glowing = glow;
    }
    if (chosen) {
      playPress();
      this.go(chosen === 'board' ? 'seat' : chosen);
    }
  }

  /** Turned round, the work table and the range; back at the bar from the back row, the board (to sit down). */
  private targetsNow(): FarTarget<Where>[] {
    if (!prep.active) return this.serviceTargets();
    const out: FarTarget<Where>[] = [];
    if (chef.facingBack) {
      if (!isAt('table')) out.push(this.all.table);
      // (Not with a fish in the hand that goes to its board, the sink, its tray or the bar: pointed at across the body, the range was taken for the work table beside it.)
      const carrying = (prep.materialHeld && prep.takeTo !== 'pot') || prep.productHeld;
      if (!isAt('range') && !carrying) out.push(this.all.range);
      // The sink only while there is a fish to wash there, or the tamago's suribachi to take from the cupboard under it (and not while the hands want washing in it).
      const potStored = prep.next === 'take' && prep.takeToPot && prep.takeId !== 'Tamago' && !range.potHeld && range.burners.some((b) => b.id === prep.takeId && b.stored);
      // ... or the knife's edge wants the stone there (and its rinse after).
      const sink = prep.sinkWanted || tamago.next === 'cupboard' || (tamago.next === 'suribachi' && !tamago.bowlHeld) || potStored || sharpenWanted() || !sharpen.rinsed || nakago.held !== null;
      if (!isAt('sink') && sink && !chef.hands.some((h) => h.needsWash)) out.push(this.all.sink);
      // The drainboard while there is curing to do, a fish for its tray, or a fish to take from the box at its foot.
      const drain = cure.wanted || (prep.next === 'take' && prep.takeFrom === 'fish') || (prep.next === 'stock' && prep.stockTo === 'cure');
      if (!isAt('drain') && drain && !chef.hands.some((h) => h.needsWash)) out.push(this.all.drain);
      // The food shelf by the end wall while the tamago wants its salt or sugar from the jars there.
      if (!isAt('shelf') && (tamago.next === 'salt' || tamago.next === 'sugar' || tamago.next === 'oil') && !tamago.jarHeld && !tamago.oilHeld) out.push(this.all.shelf);
    } else if (!isAt('seat')) {
      out.push(this.all.board);
    }
    return out;
  }

  /** In service (full) the work table, for a batch of rice the chef cooks himself; from there, back to the stool by the board. */
  private serviceTargets(): FarTarget<Where>[] {
    this.service.length = 0;
    if (!chefRiceInService()) return this.service;
    if (chef.facingBack) {
      if (!isAt('table') && !chef.hands.some((h) => h.needsWash)) this.service.push(this.all.table);
    } else if (!isAt('seat')) {
      this.service.push(this.all.board);
    }
    return this.service;
  }

  /** Coming into VR, or recentred with the headset's own button, the bar is fitted again. */
  private updateFit(delta: number): void {
    // The headset's menu over the game (VisibleBlurred) is no leaving.
    const immersive = this.world.visibilityState.peek() !== VisibilityState.NonImmersive;
    if (immersive !== this.immersive) {
      this.immersive = immersive;
      if (immersive && !emulated()) {
        this.fitBack = chef.at !== 'seat';
        this.fitIn = FIT_AFTER_ENTRY_SECONDS;
        this.world.renderer.xr.getReferenceSpace()?.addEventListener('reset', this.onRecentred);
      }
    }
    if (this.fitIn < 0) return;
    this.fitIn -= delta;
    if (this.fitIn >= 0) return;
    const eyes = this.player.head.position.y;
    this.fwd.set(0, 0, -1).applyQuaternion(this.player.head.getWorldQuaternion(this.q));
    // Looking almost straight down gives no direction: a moment later, then.
    const ready = Number.isFinite(eyes) && eyes > FIT_EYES_MIN && eyes < FIT_EYES_MAX && Math.hypot(this.fwd.x, this.fwd.z) > FIT_MIN_LEVEL;
    if (!ready || !this.turn?.blinkThen(() => this.fitRig())) this.fitIn = 0.5;
  }

  /** The rig turns and moves so that the head is over the stool (or the spot stepped to), looking at the work, at the seated height. */
  private fitRig(): void {
    const p = this.player;
    p.head.getWorldPosition(this.headNow);
    this.fwd.set(0, 0, -1).applyQuaternion(p.head.getWorldQuaternion(this.q));
    // Turned about the head, so that it looks at the bar (or at the back row, if that is what the chef was facing).
    const yaw = Math.atan2(-this.fwd.x, -this.fwd.z);
    const turn = (this.fitBack ? Math.PI : 0) - yaw;
    this.q.setFromAxisAngle(UP, turn);
    p.position.sub(this.headNow).applyQuaternion(this.q).add(this.headNow);
    p.quaternion.premultiply(this.q);
    const at = chef.at === 'seat' ? null : this.spots[chef.at];
    p.position.x += (at?.x ?? 0) - this.headNow.x;
    p.position.z += (at?.z ?? 0) - this.headNow.z;
    p.position.y += SEATED_EYE_HEIGHT - this.headNow.y;
    p.updateMatrixWorld(true);
    // From there back to the stool: by as much as the spot is from it.
    if (at) this.seatRig.set(p.position.x - at.x, p.position.y, p.position.z - at.z);
    console.log(`[Place] the bar fitted to the chef: eyes were at ${this.headNow.y.toFixed(2)} m, ${Math.hypot(this.headNow.x - (at?.x ?? 0), this.headNow.z - (at?.z ?? 0)).toFixed(2)} m off, turned ${((-turn * 180) / Math.PI).toFixed(0)} deg`);
  }

  private go(place: Place): boolean {
    if (place === chef.at && chef.stands === place) return false;
    const act = () => this.moveTo(place);
    if (this.turn?.blinkThen(act)) return true;
    act();
    return true;
  }

  /** The rig moves so the head stands over the spot (the stool's own place is kept to come back to). */
  private moveTo(place: Place): void {
    const p = this.player;
    if (chef.at === 'seat') this.seatRig.copy(p.position);
    if (place === 'seat') {
      p.position.copy(this.seatRig);
      p.updateMatrixWorld(true);
      p.head.getWorldPosition(this.headNow);
      // Walked about meanwhile: the head over the stool all the same.
      if (Math.hypot(this.headNow.x, this.headNow.z) > STAND_NEAR) {
        p.position.x -= this.headNow.x;
        p.position.z -= this.headNow.z;
      }
    } else {
      p.head.getWorldPosition(this.headNow);
      const spot = this.spots[place];
      p.position.x += spot.x - this.headNow.x;
      p.position.z += spot.z - this.headNow.z;
    }
    chef.at = chef.stands = this.nearing = place;
    this.nearTime = 0;
    this.chooser.reset();
    coach.done(STEP_OF[place]);
    console.log(`[Place] ${WORDS[place]}`);
  }

  /** Which spot the head is nearest to; one come to on foot counts as stepped to. */
  private updateStands(delta: number): void {
    const { x, z } = this.headNow;
    if (!Number.isFinite(x + z)) return;
    let best: Place = chef.stands;
    let least = this.fromSpot(best) - STAND_MARGIN;
    for (const place of PLACES) {
      const d = this.fromSpot(place);
      if (place === chef.stands || d > STAND_NEAR || d >= least) continue;
      least = d;
      best = place;
    }
    this.nearTime = best !== chef.stands && best === this.nearing ? this.nearTime + delta : 0;
    this.nearing = best;
    if (this.nearTime >= STAND_SECONDS) {
      this.nearTime = 0;
      chef.stands = best;
      this.chooser.reset();
      coach.done(STEP_OF[best]);
      console.log(`[Place] walked: ${WORDS[best]}`);
    }
    // Back over the stool, facing the bar: on it again.
    if (chef.stands === 'seat' && chef.at !== 'seat' && !chef.facingBack) chef.at = 'seat';
  }

  /** From the head to a place's spot (seen from above). */
  private fromSpot(place: Place): number {
    const spot = place === 'seat' ? null : this.spots[place];
    return Math.hypot(this.headNow.x - (spot?.x ?? 0), this.headNow.z - (spot?.z ?? 0));
  }

  private glow(where: Where, on: boolean): void {
    const object = this.objectOf(where);
    if (object) glowObject(object, on ? COLOR_HINT : null);
  }

  private objectOf(where: Where): Object3D | undefined {
    if (where === 'board') return stations.get(StationKind.CuttingBoard)?.entity.object3D ?? undefined;
    if (!this.objects[where]) {
      const name = where === 'table' ? 'WorkTable' : where === 'sink' || where === 'drain' ? 'SinkUnit' : where === 'shelf' ? 'FoodShelf' : 'GasRange';
      this.world.scene.traverse((o) => {
        if (!this.objects[where] && o.name === name) this.objects[where] = o;
      });
    }
    return this.objects[where];
  }
}
