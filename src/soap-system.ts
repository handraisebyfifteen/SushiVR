import { createSystem, Mesh, MeshStandardMaterial, type Object3D, SphereGeometry, Vector3 } from '@iwsdk/core';
import { coach } from './coach.js';
import { COLOR_DONE, COLOR_WARN, feedback } from './feedback.js';
import { chef, day, prep, type Side, tap } from './game-state.js';
import { hands } from './hands.js';
import { washApi } from './hygiene-system.js';
import { masterApi } from './master-system.js';
import { seg } from './scene-assets/lib/detail.js';
import { playPut } from './sfx.js';
import { Held, StationKind } from './sushi-components.js';
import { SOAP_CATCH_RADIUS, SOAP_PRESS_RADIUS, SOAP_PRESS_SLACK, SOAP_PUMP_STROKE } from './tuning.js';

/** The pump stands behind the basin, left of the tap, its nozzle to the chef's left (the back row is not mirrored): the right hand presses, the left catches. */
const PRESS: Side = 1;
const CATCH: Side = 0;
/** Pressed, the head must come back up to this much of its stroke before it can be pressed again. */
const REARM_PUSH = 0.3;
/** The catching palm: this far under the nozzle at most, or this little over it (m). */
const CATCH_BELOW = 0.25;
const CATCH_ABOVE = 0.04;
/** How quickly the head follows the hand and springs back (1/s). */
const HEAD_RATE = 25;
/** The drop's fall from the nozzle (s), and how far it falls with no hand there (m). */
const DROP_SECONDS = 0.15;
const DROP_MISS = 0.14;
/** The foam on the palm: its size, and its middle's height off the hand's bones, on the palm or on the back of the hand (m). */
const FOAM_RADIUS = 0.02;
const FOAM_PALM = 0.018;
const FOAM_BACK = 0.022;
const UP = new Vector3(0, 1, 0);

/**
 * The hand soap's pump (the owner, 2026-12-30: no pinch; the right hand
 * presses the nozzle down and the soap comes out into the left). The press is
 * read from the hand's way down over the head, with the palm or the
 * fingertips; the fingers need not close. The head goes down with the
 * hand and springs back. The left hand catches the soap under the nozzle: it
 * may also come there while the head is still held down. When the headset does
 * not see the left hand and a wash with soap is due, the press alone will do
 * (the owner, 2026-12-31: the hand was lost for 16 s at the pump). Soap is for
 * the washes before and after the work (chef.soapDue): in between it is water
 * only, and a press then gives none in the prep and taints the food in service.
 * From the soap to its rinsing off is one wash: soap taken again on the way
 * starts the rinsing over, and once it is rinsed off none comes till the tap
 * is shut (the owner, 2027-01-01).
 */
export class SoapSystem extends createSystem({}) {
  private bottle: Object3D | null = null;
  private head: Object3D | null = null;
  private nozzle: Object3D | null = null;
  private headHome = 0;
  /** The hand came over the head from above (a hand arriving low, from the side, does not press). */
  private armed = false;
  /** The head is at the bottom of its stroke, till it comes back up. */
  private down = false;
  private given = false;
  /** Soap came and was rinsed off, the tap still open: no more till it is shut. */
  private spent = false;
  private drop!: Mesh;
  private dropTime = DROP_SECONDS;
  private foam!: Mesh;
  private readonly at = new Vector3();
  private readonly tip = new Vector3();
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly normal = new Vector3();

  init(): void {
    const material = new MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.6 });
    this.drop = new Mesh(new SphereGeometry(0.006, seg(10), seg(8)), material);
    this.drop.name = 'SoapDrop';
    this.drop.visible = false;
    this.foam = new Mesh(new SphereGeometry(FOAM_RADIUS, seg(16), seg(10)), material);
    this.foam.name = 'SoapFoam';
    this.foam.scale.y = 0.45;
    this.foam.visible = false;
    this.world.createTransformEntity(this.drop);
    this.world.createTransformEntity(this.foam);
  }

  update(delta: number): void {
    if (!this.head || !this.nozzle) {
      this.head = this.world.scene.getObjectByName('PumpHead') ?? null;
      this.nozzle = this.world.scene.getObjectByName('PumpNozzle') ?? null;
      if (!this.head || !this.nozzle) return;
      this.headHome = this.head.position.y;
    }
    // The washed board leans there to drain: the bottle is moved out of its way.
    this.bottle ??= this.head.parent;
    if (this.bottle) this.bottle.visible = !tap.clearOfBoard;
    if (chef.soaped) this.spent = true;
    else if (!tap.on) this.spent = false;
    // A new wash that needs soap (the cleaning is done, the day is over) gets it, the tap still open or not.
    const rinsed = this.spent && !chef.soaped && !this.due();
    const push = tap.clearOfBoard ? -1 : this.readPush();
    if (push < 0) {
      this.armed = false;
    } else if (!this.armed && push < 1) {
      this.armed = true;
    }
    const held = this.armed ? push : 0;
    if (!this.down && held >= 1) {
      this.down = true;
      this.given = rinsed;
      if (!rinsed) playPut();
    }
    if (this.down && !this.given) {
      if (this.caught()) this.give(true);
      else if (this.unseen()) this.give(false);
    }
    if (this.down && held < REARM_PUSH) {
      this.down = false;
      if (!this.given) this.miss();
    }

    const goal = this.headHome - SOAP_PUMP_STROKE * held;
    this.head.position.y += (goal - this.head.position.y) * Math.min(1, HEAD_RATE * delta);
    this.moveDrop(delta);
    this.moveFoam();
  }

  /** How far the empty right hand holds the head down: 0 = not at all, 1 = its whole stroke; -1 = not over it. */
  private readPush(): number {
    const hand = hands.all[PRESS];
    if (!hand?.tracked || chef.hands[PRESS].holding !== Held.None) return -1;
    this.head!.getWorldPosition(this.at);
    // The head at rest, whatever its spring is doing.
    this.at.y += this.headHome - this.head!.position.y;
    const low = Math.min(this.over(hand.palmSurface), this.over(hand.indexTip), this.over(hand.middleTip));
    if (low === Infinity) return -1;
    return Math.min(1, Math.max(0, (this.at.y + SOAP_PRESS_SLACK - low) / SOAP_PUMP_STROKE));
  }

  /** The height of a point of the hand that is over the head; Infinity beside it. */
  private over(point: Vector3): number {
    return Math.hypot(point.x - this.at.x, point.z - this.at.z) <= SOAP_PRESS_RADIUS ? point.y : Infinity;
  }

  /** The empty left hand is seen under the nozzle. */
  private caught(): boolean {
    const hand = hands.all[CATCH];
    if (!hand?.tracked || chef.hands[CATCH].holding !== Held.None) return false;
    this.nozzle!.getWorldPosition(this.tip);
    if (hand.palm.y > this.tip.y + CATCH_ABOVE || hand.palm.y < this.tip.y - CATCH_BELOW) return false;
    return Math.min(this.beside(hand.palm), this.beside(hand.middleTip)) <= SOAP_CATCH_RADIUS;
  }

  /**
   * The empty left hand is out of the headset's sight while a wash waits for
   * soap: nothing else can be meant by the press. Never while working.
   */
  private unseen(): boolean {
    return this.due() && !hands.all[CATCH]?.tracked && chef.hands[CATCH].holding === Held.None;
  }

  /** A wash with soap is waited for, and the soap is not on the hands yet. */
  private due(): boolean {
    return chef.soapDue && !chef.soaped && (chef.hands[0].needsWash || chef.hands[1].needsWash);
  }

  /** A press brings soap now: for a wash that is due or under way, or in service, where it does harm. */
  private gives(): boolean {
    return chef.soaped || this.due() || (chef.open && !day.closed);
  }

  private beside(point: Vector3): number {
    return Math.hypot(point.x - this.tip.x, point.z - this.tip.z);
  }

  /** What the press brings, by when it comes; the drop falls to the left palm, or straight down when that hand is not seen. */
  private give(seen: boolean): void {
    this.given = true;
    if (this.gives()) this.fall(seen ? hands.all[CATCH].palm : null);
    if (chef.soaped) {
      washApi.restart();
      console.log('[Soap] more soap: the rinsing starts over');
    } else if (this.due()) {
      washApi.restart();
      chef.soaped = true;
      feedback.flash(StationKind.Soap, COLOR_DONE);
      coach.done('soap');
      console.log(seen ? '[Soap] pressed: soap in the left hand' : '[Soap] pressed: soap given, the left hand is not seen');
    } else if (chef.open && !day.closed) {
      chef.soaped = true;
      chef.soapDuringService = true;
      feedback.flash(StationKind.Soap, COLOR_WARN);
      coach.mistake('soapInService', StationKind.Soap);
      console.log('[Soap] during service: the food will smell of it');
    } else if (prep.active) {
      feedback.flash(StationKind.Soap, COLOR_WARN);
      coach.mistake('soapInService', StationKind.Soap);
      console.log('[Soap] none now: water only while working');
    }
  }

  /** Pressed with the left hand seen elsewhere, or full: said only while soap is what is wanted now. */
  private miss(): void {
    if (this.gives()) this.fall(null);
    console.log('[Soap] pressed with no hand under the nozzle');
    if (masterApi.step !== 'soap') return;
    feedback.flash(StationKind.Soap, COLOR_WARN);
    coach.mistake('soapNoHand', StationKind.Soap);
  }

  private fall(to: Vector3 | null): void {
    this.nozzle!.getWorldPosition(this.from);
    if (to) this.to.copy(to);
    else this.to.copy(this.from).y -= DROP_MISS;
    this.dropTime = 0;
  }

  private moveDrop(delta: number): void {
    this.drop.visible = this.dropTime < DROP_SECONDS;
    if (!this.drop.visible) return;
    this.dropTime += delta;
    const k = Math.min(1, this.dropTime / DROP_SECONDS);
    this.drop.position.lerpVectors(this.from, this.to, k * k);
  }

  /** The foam lies on whichever side of the left hand is up, till the hands are washed. */
  private moveFoam(): void {
    const hand = hands.all[CATCH];
    this.foam.visible = chef.soaped && this.dropTime >= DROP_SECONDS && !!hand?.tracked;
    if (!this.foam.visible) return;
    const palmUp = hand.palmNormal.y >= 0;
    this.normal.copy(hand.palmNormal);
    if (!palmUp) this.normal.negate();
    this.foam.position.copy(hand.palm).addScaledVector(this.normal, palmUp ? FOAM_PALM : FOAM_BACK);
    this.foam.quaternion.setFromUnitVectors(UP, this.normal);
  }
}
