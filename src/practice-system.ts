import {
  CanvasTexture,
  createSystem,
  Euler,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from '@iwsdk/core';
import { chef, holdingAnything, knifeTwist, orderKind, orderNeta, progress, prawn, service, tap, tea, tsume } from './game-state.js';
import type { HandReader } from './hand-reader.js';
import { handedness, setLeftHanded, sideSign, sideX } from './handedness.js';
import { hands } from './hands.js';
import { SEATED_EYE_HEIGHT } from './layout.js';
import { rackGrip, YANAGIBA_SLOT } from './knife-rack.js';
import { masterApi } from './master-system.js';
import { CASE_ORDER, CORE_FROM, FROM_CASE, MENU, type MenuId, menuFor, NETA, type NetaId } from './menu.js';
import { caseApi } from './neta-case-system.js';
import { type Kind, stations } from './station-system.js';
import { CaseItem, Customer, Held, NigiriStage, Piece, StationKind } from './sushi-components.js';
import { TurnSystem } from './turn-system.js';
import { DRY_HANDS_SECONDS, WASH_HANDS_SECONDS } from './tuning.js';
import { restartTagApi } from './restart-tag-system.js';
import { phoneBookApi, type PhoneRowId } from './phone-book-system.js';
import { phoneApi } from './phone-system.js';
import { unlockAll } from './stage.js';

/**
 * Practice mode (development only): play the bar from the keyboard in the
 * desktop emulator (IWER). P switches it on and off. While it is on, this
 * system drives the emulated headset and hands directly, the same way the
 * emulator's remote control does, so every game rule runs unchanged: a key
 * only moves a hand to a place and makes a gesture there, and the game judges
 * that motion as it would judge a real hand. Timed gestures (the rice, the
 * three touches) happen the moment the key is pressed or let go, so the
 * rhythm is still the player's.
 *
 * Hands are pinned by the wrist; each frame the wrist target is corrected by
 * the measured offset from the wrist to the point that matters (palm, pinch
 * point or fingertip), so a step can switch between them without a jump.
 *
 * Not part of production builds: src/index.ts imports it only in dev.
 */

// ---- the slice of IWER's emulated device this system uses ------------------

interface EmuVector {
  set(x: number, y: number, z: number): unknown;
}
interface EmuQuaternion {
  set(x: number, y: number, z: number, w: number): unknown;
}
type EmuFinger = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
interface EmuHand {
  poseId: string;
  updatePinchValue(value: number): void;
  setFingerPose(finger: EmuFinger, poseId: string, weight?: number): void;
  clearFingerPoses(finger?: EmuFinger): void;
  setPin(pin: { anchor: string; target: ArrayLike<number>; wristRotation?: ArrayLike<number> } | null): void;
  /** False: the headset has lost the hand (as real hand tracking does now and then). */
  connected: boolean;
  /** Where the hand is (XR origin), for the emulator's own controls. */
  position: EmuVector;
}
interface EmuDevice {
  controlMode: 'manual' | 'programmatic';
  primaryInputMode: 'controller' | 'hand';
  position: EmuVector;
  quaternion: EmuQuaternion;
  hands: { left: EmuHand; right: EmuHand };
  /** As the headset reports it: 'visible', or 'visible-blurred' while its menu is over the game. */
  visibilityState: string;
  updateVisibilityState(state: string): void;
}

function emulatedDevice(): EmuDevice | null {
  return ((window as unknown as { IWER_DEVICE?: EmuDevice }).IWER_DEVICE) ?? null;
}

// ---- steps -------------------------------------------------------------------

/** Which point of the hand a step places: what the game checks for that action. */
type Anchor = 'palm' | 'grasp' | 'tip';

interface Step {
  kind: 'move' | 'rub' | 'pinch' | 'pose' | 'wait' | 'hold';
  /** move/rub: a world point, captured when the key is pressed. */
  at?: Vector3;
  /** move/rub: a point in the chef's frame instead (x right, y up, -z forward). */
  local?: Vector3;
  /** Added to the point in the chef's frame. */
  offset?: Vector3;
  anchor?: Anchor;
  seconds?: number;
  /** pinch: 0..1. */
  value?: number;
  /** pose: an emulator hand pose id ('default', 'open', 'fist', 'point'). */
  pose?: string;
  /** move: turn the hand to this heading (degrees, 0 = fingers forward, + = left); null = natural. */
  yaw?: number | null;
  /** move: turn the hand by this many degrees (negative = clockwise seen from above). */
  yawBy?: number;
  /** move: curl the middle, ring and little fingers this far toward a fist (0..1). */
  curl?: number;
  /** rub: side-to-side amplitude (m), frequency (Hz) and phase (rad). */
  amp?: number;
  hz?: number;
  phase?: number;
  /**
   * rub: stops early once this turns true (the game has counted the rub), so
   * the hand does not keep going and trigger the same check a second time.
   */
  until?: () => boolean;
}

type MoveOptions = Pick<Step, 'yaw' | 'yawBy' | 'curl'>;

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** A right-handed waypoint (chef's frame or world) for the chef there is: mirrored across x = 0 for a left-handed chef. */
const sideV = (p: Vector3) => (handedness.left ? v(-p.x, p.y, p.z) : p);
const ZERO = v(0, 0, 0);
const move = (at: Vector3, offset: Vector3, anchor: Anchor, seconds: number, options: MoveOptions = {}): Step => ({
  kind: 'move', at, offset, anchor, seconds, ...options,
});
/** Move to a point in the chef's frame. */
const moveLocal = (local: Vector3, anchor: Anchor, seconds: number, options: MoveOptions = {}): Step => ({
  kind: 'move', local, offset: ZERO, anchor, seconds, ...options,
});
const rub = (
  at: Vector3,
  offset: Vector3,
  anchor: Anchor,
  seconds: number,
  amp: number,
  hz: number,
  until: () => boolean,
  phase = 0,
): Step => ({ kind: 'rub', at, offset, anchor, seconds, amp, hz, phase, until });
const pinch = (value: number): Step => ({ kind: 'pinch', value });
const pose = (id: string): Step => ({ kind: 'pose', pose: id });
const wait = (seconds: number): Step => ({ kind: 'wait', seconds });
/** Stay put until the key is let go (the verb then replaces the steps). */
const hold = (): Step => ({ kind: 'hold' });
/** Washing (hands, or the cloth with them) leaves both hands clean and waiting for the towel. */
const washedJustNow = () => chef.hands.every((h) => h.needsTowel && !h.needsWash);

/** Where each hand waits, in the chef's frame (grasp point): low, in front, off the board. */
const REST: [Vector3, Vector3] = [v(-0.15, 0.98, -0.2), v(0.15, 0.98, -0.2)];
/** Where the neta hand holds the slice while the piece is made (palm, chef's frame). */
const WORK = v(-0.06, 1.0, -0.27);
/** Where the rice hand holds the knife between cuts (palm, chef's frame). */
const KNIFE_READY = v(0.22, 0.93, -0.18);
/** A carried piece is let go here, from the geta's surface: above the case's glass, over its far half (inside the geta's zone, short of the geta itself). */
const GETA_LET_GO = v(0, 0.32, 0.11);
/** The rice tub, low on the right (world, facing the bar): down in it, and back up out of it. */
const TUB_DOWN = v(0.4, 0.55, 0.02);
const TUB_WAY = v(0.36, 0.8, -0.06);
const TUB_UP = v(0.3, 0.88, -0.14);
const SHOULDER_X = 0.18;
/** Pinch point offsets from the wrist before the hand is first measured (chef's frame). */
const DEFAULT_OFFSET: Record<Anchor, Vector3> = {
  palm: v(0, -0.02, -0.06),
  grasp: v(0, -0.03, -0.11),
  tip: v(0, -0.03, -0.17),
};
const CURL_FINGERS: EmuFinger[] = ['middle', 'ring', 'pinky'];
const FINGER_PITCH = -0.35;
/** How fast a hand turns over to hold the neta or rice palm up (rad per second: half a turn in 0.3 s). */
const ROLL_RATE = 10;
const LOOK_PITCH_DEG = -22;
const HEAD_TURN_RATE_DEG = 320;
/** Where the emulator's hands start (seated, resting just over the board): either side, height, forward. */
const EMU_HAND_X = 0.16;
const EMU_HAND_Y = 0.93;
const EMU_HAND_Z = -0.3;
/**
 * Shaky hands (the ` key), to try the game against hand tracking without a
 * headset: a slow wobble and a quick jitter of the hands (metres), a wobble
 * of their heading (degrees), and short losses of a hand, more often while
 * the hands are together (one hides the other from the cameras).
 */
const SHAKE_WOBBLE = 0.006;
const SHAKE_JITTER = 0.002;
const SHAKE_YAW = (3 * Math.PI) / 180;
const LOSS_PER_SECOND = 0.03;
const LOSS_PER_SECOND_TOGETHER = 0.15;
const TOGETHER_DISTANCE = 0.12;
const LOSS_MIN_SECONDS = 0.1;
const LOSS_MAX_SECONDS = 0.5;

/** A small seeded random (mulberry32), so a shaky run can be repeated. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** What can be ordered from the case, in case order (what 6 steps through): nigiri neta, gunkan toppings, the inari pouch, roll fillings; then the roll cores cut in service (the tekka's tuna), to order their rolls. */
const NIGIRI_NETA: readonly NetaId[] = [
  ...CASE_ORDER.filter((id) => ['saku', 'piece', 'scoop', 'age', 'filling'].includes(NETA[id].prep)),
  ...(Object.keys(CORE_FROM) as NetaId[]),
];

class DriverHand {
  steps: Step[] = [];
  index = 0;
  t = 0;
  anchor: Anchor = 'grasp';
  pinch = 0;
  pose = 'default';
  /** Rig-space point of the current anchor, now and where the current move began. */
  readonly point = new Vector3();
  readonly start = new Vector3();
  /** Heading of the fingers (degrees, chef's frame); `yawFixed` holds it, else it follows the reach. */
  yawDeg = 0;
  yawStart = 0;
  yawFixed = false;
  /** Finger curl toward a fist (0..1), now and where the current move began. */
  curl = 0;
  curlStart = 0;
  /** Turn of the hand about its fingers (rad): 0 palm down, π palm up. */
  roll = 0;
  readonly sentWrist = new Vector3(Number.NaN, 0, 0);
  sentYaw = Number.NaN;
  sentRoll = Number.NaN;
  sentPinch = -1;
  sentPose = '';
  sentCurl = 0;
  /** The verb's `until` value when the key was pressed (true: rub the full time). */
  untilAtStart = false;

  constructor(readonly side: 0 | 1) {}

  get busy(): boolean {
    return this.index < this.steps.length;
  }

  get holding(): boolean {
    return this.steps[this.index]?.kind === 'hold';
  }
}

export class PracticeSystem extends createSystem({
  items: { required: [CaseItem] },
  customer: { required: [Customer] },
  nigiri: { required: [Piece] },
}) {
  private on = false;
  /** Index into NIGIRI_NETA of the neta 5 takes and 7 orders. */
  private selected = NIGIRI_NETA.indexOf('LeanTuna');
  private device: EmuDevice | null = null;
  private driver: [DriverHand, DriverHand] = [new DriverHand(0), new DriverHand(1)];
  private lookYaw = 0;
  private lookPitch = LOOK_PITCH_DEG;
  private headYaw = 0;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private status = 'Ready';
  private panel!: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private canvas!: HTMLCanvasElement;
  private texture!: CanvasTexture;
  private drawn = '';
  /** Piece heading while it is carried: the game's heading at pick-up plus the hand's turn since. */
  private carried = false;
  private headingAtPickup = 0;
  private handYawAtPickup = 0;
  private heading = 0;

  private readonly euler = new Euler(0, 0, 0, 'YXZ');
  private readonly q = new Quaternion();
  private readonly qRig = new Quaternion();
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly goal = new Vector3();
  private readonly wrist = new Vector3();
  private readonly noisy = new Vector3();
  /** Shaky hands: on, the clock, the random, and per hand its wobble phases, the end of a loss and the losses so far. */
  private shaky = false;
  /** The emulator is set up once, at the start: hands, and seated at the bar (it comes up standing with controllers). */
  private handsChosen = false;
  private clock = 0;
  private random = seededRandom(1);
  private readonly shake = [0, 1].map((i) => ({ phase: [0.3 + i, 1.9 + i, 4.1 + i, 2.7 + i], lostUntil: 0, losses: 0 }));
  private readonly pinArray = [0, 0, 0];
  private readonly rotArray = [0, 0, 0, 1];

  init(): void {
    this.buildPanel();
    const onKeyDown = (e: KeyboardEvent) => this.onKey(e, true);
    const onKeyUp = (e: KeyboardEvent) => this.onKey(e, false);
    const onDown = (e: PointerEvent) => {
      if (!this.on || e.button !== 0 || !(e.target instanceof HTMLCanvasElement)) return;
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!this.dragging) return;
      this.lookYaw -= (e.clientX - this.lastX) * 0.25;
      this.lookPitch = Math.max(-70, Math.min(60, this.lookPitch - (e.clientY - this.lastY) * 0.25));
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    };
    const onUp = () => {
      this.dragging = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    this.cleanupFuncs.push(() => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (this.on) this.setOn(false);
    });
  }

  update(delta: number): void {
    // The emulator comes up standing (eyes at 1.6 m, hands at chest height) with controllers;
    // this bar is worked seated, with the hands alone.
    if (!this.handsChosen) {
      const emu = emulatedDevice();
      if (emu) {
        this.handsChosen = true;
        if (emu.primaryInputMode !== 'hand') emu.primaryInputMode = 'hand';
        // Seated: eyes at the seated height, looking down at the board; both hands resting just over it.
        emu.position.set(0, SEATED_EYE_HEIGHT, 0);
        this.euler.set((LOOK_PITCH_DEG * Math.PI) / 180, 0, 0, 'YXZ');
        this.q.setFromEuler(this.euler);
        emu.quaternion.set(this.q.x, this.q.y, this.q.z, this.q.w);
        emu.hands.left.position.set(-EMU_HAND_X, EMU_HAND_Y, EMU_HAND_Z);
        emu.hands.right.position.set(EMU_HAND_X, EMU_HAND_Y, EMU_HAND_Z);
        console.log('[Practice] the emulator is set to hands, seated at the bar');
      }
    }
    if (!this.on || !this.device) return;
    const device = this.device;
    // The emulator's own tools hand control back when they finish; keep it.
    if (device.controlMode !== 'programmatic') device.controlMode = 'programmatic';

    // Head: seated, looking where the mouse says.
    const want = this.lookYaw;
    const step = HEAD_TURN_RATE_DEG * delta;
    this.headYaw += Math.max(-step, Math.min(step, want - this.headYaw));
    this.euler.set((this.lookPitch * Math.PI) / 180, (this.headYaw * Math.PI) / 180, 0, 'YXZ');
    this.q.setFromEuler(this.euler);
    device.position.set(0, SEATED_EYE_HEIGHT, 0);
    device.quaternion.set(this.q.x, this.q.y, this.q.z, this.q.w);

    this.clock += delta;
    this.updateShake(delta, device);
    for (const d of this.driver) this.updateHand(d, delta, d.side === 0 ? device.hands.left : device.hands.right);
    this.trackHeading();
    this.drawPanel();
  }

  // ---- keys --------------------------------------------------------------------

  private onKey(e: KeyboardEvent, down: boolean): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyP' && e.shiftKey) {
      // Shift+P: the headset's menu comes up over the game, and goes again (a test of pause and resume, src/pause.ts).
      const emu = emulatedDevice();
      if (down && !e.repeat && emu) {
        const open = emu.visibilityState === 'visible';
        emu.updateVisibilityState(open ? 'visible-blurred' : 'visible');
        console.log(`[Practice] the headset's menu ${open ? 'opened' : 'closed'} (test)`);
      }
      return;
    }
    if (e.code === 'KeyP') {
      if (down && !e.repeat) this.setOn(!this.on);
      return;
    }
    if (!this.on) return;
    if (e.code === 'Backquote') {
      if (down && !e.repeat) {
        this.shaky = !this.shaky;
        // Shift+` starts from another seed, for another run of losses.
        this.random = seededRandom(e.shiftKey ? 1 + Math.floor(performance.now()) : 1);
        for (const s of this.shake) s.losses = 0;
        this.status = this.shaky ? 'Shaky hands on: wobble and short losses' : 'Shaky hands off';
        console.log(`[Practice] shaky hands ${this.shaky ? 'on' : 'off'}`);
      }
      return;
    }
    if (e.code === 'KeyD' && e.shiftKey) {
      // Shift+D: the edge worn down to nearly nothing, to try a dull knife (test).
      if (down && !e.repeat) {
        chef.knifeSharp = 0.1;
        chef.knifeDull = true;
        this.status = 'The edge worn down (test): strokes may catch';
        console.log('[Practice] the edge worn down to 0.10 (test)');
      }
      return;
    }
    if (e.code === 'KeyT') {
      // The headset turns round on the stool; the keyboard blinks and turns the bar half round.
      if (down && !e.repeat) {
        this.world.getSystem(TurnSystem)?.turnAround();
        this.status = 'Turning around';
      }
      return;
    }
    if (e.code === 'KeyL') {
      // Held: down in the rice tub. Let go: back up (beat 2 is judged then). Shift+L: the rice in hand back into it.
      if (!e.repeat) (down && e.shiftKey ? this.riceBack() : down ? this.riceDown() : this.riceUp());
      e.preventDefault();
      return;
    }
    if (!down || e.repeat) return;
    const caseKeys: Record<string, () => void> = {
      Digit4: () => {
        const order = service.order;
        if (order && MENU[order.item].kind === 'maki') {
          const next = MENU[order.item].neta[progress.fillings];
          if (!next) return this.say('Every filling is on: roll it (I)');
          const from = CORE_FROM[next];
          if (!from) return this.placeFilling(next);
          // The tekka's core: the lean tuna to the board, one slice (K, X), the slice onto the mat (N).
          if (progress.coreHeld || progress.coreOnBoard) return this.say('The core is cut: lay it on the mat (N)');
          if (progress.sakuOnBoard) return this.say('Cut a slice for the core (K, X)');
          if (progress.spread < 1) return this.say('Spread the rice first (U)');
          return this.takeSaku(from);
        }
        const neta = orderNeta();
        if (neta) this.takeSaku(neta);
        else this.say('No order yet');
      },
      // Shift+5: every stage open, and the phone's settings step the stage to play next (test).
      Digit5: () => {
        if (!e.shiftKey) return this.takeSaku(NIGIRI_NETA[this.selected]);
        unlockAll();
        this.phoneLine(['settings', 'stage'], 'Phone: settings, the stage (all open)');
      },
      Digit6: () => this.select(e.shiftKey ? -1 : 1),
      // Shift+7: the phone's first line after a stage (next stage, try again).
      Digit7: () => (e.shiftKey ? this.phoneLine(['goOn'], 'Phone: go on') : this.orderSelected()),
      Digit8: () => {
        if (e.shiftKey) return;
        caseApi.restockAll();
        this.say('Case restocked');
      },
      Digit0: () => {
        if (e.shiftKey) this.phoneLine(['settings', 'restart'], 'Phone: settings, start');
      },
      Semicolon: () => {
        if (e.shiftKey) this.phoneLine(['settings', 'hands'], 'Phone: settings, hands');
      },
      Quote: () => {
        if (e.shiftKey) this.phoneLine(['settings', 'display', 'frontNames'], 'Phone: tool names, counter');
      },
      Comma: () => (e.shiftKey ? this.askTea() : this.pourTea()),
      Period: () => this.serveTea(),
      Tab: () => this.masterKey(),
    };
    const caseKey = caseKeys[e.code];
    if (caseKey) {
      caseKey();
      e.preventDefault();
      return;
    }
    const verbs: Record<string, () => void> = {
      Digit1: () => (e.shiftKey ? this.restartTag(true) : this.soap()),
      // Shift+2: the rice hand from the lap over the ohitsu toward the knife, fingers closing on the way: the tub must not react (test).
      Digit2: () => (e.shiftKey ? this.passTub() : this.washHands()),
      Digit3: () => this.towel(),
      KeyC: () => this.cloth(),
      KeyV: () => this.wipeBoard(),
      KeyB: () => this.rinseCloth(),
      // Shift+R: the start-again tag: asks, then yes (Shift+1: keep playing).
      KeyR: () => (e.shiftKey ? this.restartTag(false) : this.returnSaku()),
      KeyK: () => (e.shiftKey ? this.changeHands() : this.knife()),
      KeyE: () => this.knifeHome(),
      KeyX: () => this.cut(),
      KeyW: () => this.wipeBlade(),
      KeyN: () => this.takeNeta(),
      KeyJ: () => this.tezu(),
      KeyY: () => this.wasabi(),
      KeyH: () => this.join(),
      KeyZ: () => this.takeNori(),
      KeyU: () => this.spreadRice(),
      KeyI: () => this.rollMaki(),
      Space: () => this.touch(),
      KeyF: () => this.flip(),
      KeyG: () => this.halfTurn(),
      KeyM: () => this.carry(),
      KeyS: () => this.serve(),
    };
    const verb = verbs[e.code];
    if (!verb) return;
    verb();
    e.preventDefault();
  }

  private setOn(on: boolean): void {
    const device = emulatedDevice();
    if (on && !device) {
      console.warn('[Practice] no emulated device (IWER) on this page');
      return;
    }
    this.on = on;
    this.panel.visible = on;
    this.dragging = false;
    if (!on && device) {
      // Off: no shaking, and any hand lost by it is back.
      this.shaky = false;
      this.shake.forEach((s, side) => {
        if (s.lostUntil > 0) (side === 0 ? device.hands.left : device.hands.right).connected = true;
        s.lostUntil = 0;
      });
    }
    if (on) {
      this.device = device;
      device!.controlMode = 'programmatic';
      device!.primaryInputMode = 'hand';
      this.headYaw = this.lookYaw = 0;
      this.lookPitch = LOOK_PITCH_DEG;
      for (const d of this.driver) {
        d.steps = [];
        d.index = 0;
        d.anchor = 'grasp';
        d.point.copy(REST[d.side]);
        d.pinch = 0;
        d.pose = 'default';
        d.curl = 0;
        d.yawFixed = false;
        d.sentPinch = -1;
        d.sentPose = '';
        d.sentCurl = 0;
        d.sentWrist.set(Number.NaN, 0, 0);
      }
      this.status = 'Practice mode on';
      console.log('[Practice] on');
    } else if (this.device) {
      for (const hand of [this.device.hands.left, this.device.hands.right]) {
        hand.setPin(null);
        hand.updatePinchValue(0);
        hand.poseId = 'default';
      }
      this.device.controlMode = 'manual';
      this.device = null;
      console.log('[Practice] off');
    }
  }

  // ---- verbs: hygiene ----------------------------------------------------------

  /** 1: the left hand waits under the soap's nozzle, the right one presses the pump down. */
  private soap(): void {
    const at = this.reachable(StationKind.Soap);
    if (!at) return;
    if (this.driver[0].busy || this.driver[1].busy) return this.say('Hands are busy');
    if (chef.hands[0].holding !== Held.None || chef.hands[1].holding !== Held.None) {
      return this.say('Put things down first');
    }
    this.run(0, 'Soap pump', [
      move(at, v(-0.09, -0.1, 0.02), 'palm', 0.35),
      wait(0.9),
      this.rest(0),
    ]);
    this.run(1, 'Soap pump', [
      move(at, v(0, 0.12, 0), 'palm', 0.45),
      move(at, v(0, 0, 0), 'palm', 0.25),
      wait(0.1),
      move(at, v(0, 0.12, 0), 'palm', 0.2),
      this.rest(1),
    ]);
  }

  /** Tab: an empty hand lifts the tap's lever, or presses it down. */
  private tapKey(): void {
    if (!this.inFront(tap.leverAt)) return;
    const main = chef.riceSide;
    const side = !this.driver[main].busy && chef.hands[main].holding === Held.None ? main : this.freeHand();
    if (side === null) return;
    const at = tap.leverAt.clone();
    this.run(side, tap.on ? 'Shutting the tap' : 'Opening the tap', [
      pinch(0),
      move(at, v(0, 0.02, 0.1), 'grasp', 0.35),
      move(at, v(0, 0, 0), 'grasp', 0.2),
      wait(0.1),
      pinch(1),
      wait(0.15),
      pinch(0),
      wait(0.05),
      move(at, v(0, 0.02, 0.1), 'grasp', 0.2),
      this.rest(side),
    ]);
  }

  /** The water runs; or the tap is opened first (press the key again after). */
  private water(): boolean {
    if (!tap.on) this.tapKey();
    return tap.on;
  }

  private washHands(): void {
    const at = this.reachable(StationKind.Sink);
    if (!at) return;
    if (this.driver[0].busy || this.driver[1].busy) return this.say('Hands are busy');
    if (chef.hands[0].holding !== Held.None || chef.hands[1].holding !== Held.None) {
      return this.say('Put things down first');
    }
    if (!this.water()) return;
    for (const side of [0, 1] as const) {
      const x = side === 0 ? -0.07 : 0.07;
      this.run(side, 'Washing hands', [
        move(at, v(x, 0.36, 0), 'palm', 0.35),
        // Down into the basin, under the faucet: chest-to-belly height for a seated chef.
        move(at, v(x, -0.06, 0), 'palm', 0.25),
        // Held still, side by side, till the game has counted them washed.
        rub(at, v(x, -0.06, 0), 'palm', WASH_HANDS_SECONDS + 1, 0, 1, washedJustNow),
        move(at, v(x, 0.36, 0), 'palm', 0.2),
        this.rest(side),
      ]);
    }
  }

  /** 3: one hand pinches the towel at the sink's front edge, which dries both. */
  private towel(): void {
    const side = this.freeHand();
    const at = this.reachable(StationKind.Towel);
    if (side === null || !at) return;
    this.run(side, 'Drying on the towel', [
      move(at, v(0, 0.14, 0.04), 'grasp', 0.35),
      move(at, v(0, 0.01, 0.01), 'grasp', 0.2),
      pinch(1),
      wait(DRY_HANDS_SECONDS + 0.2),
      pinch(0),
      wait(0.05),
      move(at, v(0, 0.14, 0.04), 'grasp', 0.2),
      this.rest(side),
    ]);
  }

  /** C: take the wet cloth with the right hand, or put it back. */
  private cloth(): void {
    const d = this.driver[1];
    if (d.busy) return this.say('Right hand is busy');
    if (chef.hands[1].holding === Held.Cloth) {
      this.run(1, 'Cloth put back', [pinch(0), wait(0.1), this.rest(1)]);
      return;
    }
    if (chef.hands[1].holding !== Held.None) return this.say('Right hand is holding something');
    const at = this.reachable(StationKind.WetCloth);
    if (!at) return;
    this.run(1, 'Cloth taken', [
      move(at, v(0, 0.12, 0), 'grasp', 0.35),
      move(at, v(0, 0.03, 0), 'grasp', 0.15),
      pinch(1),
      wait(0.15),
      move(at, v(0, 0.12, 0), 'grasp', 0.2),
      this.rest(1),
    ]);
  }

  private wipeBoard(): void {
    if (!this.clothInHand()) return;
    const at = this.reachable(StationKind.CuttingBoard);
    if (!at) return;
    this.run(1, 'Wiping the board', [
      move(at, v(0.15, 0.1, 0), 'grasp', 0.3),
      move(at, v(0.15, 0.04, 0), 'grasp', 0.15),
      rub(at, v(0.15, 0.04, 0), 'grasp', 1.0, 0.12, 1.4, () => chef.boardDirt === 0),
      move(at, v(0.15, 0.1, 0), 'grasp', 0.2),
      this.rest(1),
    ]);
  }

  private rinseCloth(): void {
    if (!this.clothInHand()) return;
    const at = this.reachable(StationKind.Sink);
    if (!at || !this.water()) return;
    this.run(1, 'Rinsing the cloth', [
      move(at, v(0.05, 0.36, 0), 'grasp', 0.35),
      move(at, v(0.05, -0.04, 0), 'grasp', 0.25),
      rub(at, v(0.05, -0.04, 0), 'grasp', 1.6, 0.04, 2.5, washedJustNow),
      move(at, v(0.05, 0.36, 0), 'grasp', 0.2),
      this.rest(1),
    ]);
  }

  // ---- verbs: saku and knife -------------------------------------------------------

  /** Z: the neta hand takes nori from the nori box: a strip for a gunkan, or a half sheet laid on the mat for a roll. */
  private takeNori(): void {
    const side = chef.netaSide;
    if (!this.ready(side, Held.None)) return;
    const box = this.reachable(StationKind.NoriBox);
    if (!box) return;
    if (orderKind() === 'maki') {
      const mat = this.reachable(StationKind.Makisu);
      if (!mat) return;
      this.run(side, 'Nori on the mat (then J, L, U to spread the rice)', [
        move(box, v(0, 0.1, 0.02), 'grasp', 0.35),
        move(box, v(0, 0.02, 0), 'grasp', 0.2),
        pinch(1),
        wait(0.12),
        move(box, v(0, 0.1, 0), 'grasp', 0.2),
        move(mat, v(0, 0.06, 0), 'grasp', 0.35),
        move(mat, v(0, 0.02, 0), 'grasp', 0.15),
        pinch(0),
        wait(0.1),
        this.rest(side),
      ]);
      return;
    }
    // A gunkan is made on the board, the strip two-point wrapped (二点留め):
    // its end to the shari's near side, the rice hand's index finger on it,
    // the strip once round and on over it, a small pull out, let go.
    if (!progress.shariDown) return this.say('Shari on the board first (J, hold L, Space to squeeze, H to set it down)');
    const rice = chef.riceSide;
    if (this.driver[rice].busy || chef.hands[rice].holding !== Held.None) return this.say('Rice hand is busy');
    const shari = progress.pieceAt.clone();
    const s = sideX(-1);
    const a0 = Math.atan2(s * 0.03, 0.05);
    const round = Math.PI * 2 * 1.45;
    const steps = [
      move(box, v(0, 0.1, 0.02), 'grasp', 0.35),
      move(box, v(0, 0.02, 0), 'grasp', 0.2),
      pinch(1),
      wait(0.12),
      move(box, v(0, 0.1, 0), 'grasp', 0.2),
      move(shari, v(s * 0.03, 0.08, 0.05), 'grasp', 0.35),
      move(shari, v(s * 0.03, 0.02, 0.05), 'grasp', 0.15),
      wait(0.6),
    ];
    for (let i = 1; i <= 14; i++) {
      const t = a0 + (i / 14) * round;
      steps.push(move(shari, v(Math.sin(t) * 0.045, 0.02, Math.cos(t) * 0.045), 'grasp', 0.1));
    }
    steps.push(move(shari, v(Math.sin(a0 + round) * 0.065, 0.02, Math.cos(a0 + round) * 0.065), 'grasp', 0.12), wait(0.1), pinch(0), wait(0.1), this.rest(side));
    this.run(side, 'Nori: end on the shari, round, a small pull (then Y for wasabi, 4 for the topping)', steps);
    // The rice hand's index finger holds the end until the strip is most of the way round.
    this.run(rice, 'A finger on the nori\'s end', [
      wait(1.25),
      move(shari, v(0, 0.018, 0.025), 'tip', 0.25),
      wait(1.6),
      move(shari, v(sideX(0.06), 0.1, 0.08), 'tip', 0.2),
      this.rest(rice),
    ]);
  }

  /** 4 / 5 for uni or roe: the rice hand spoons it from the tray onto the gunkan on the neta hand. */
  private spoonTopping(neta: NetaId, at: Vector3): void {
    const side = chef.riceSide;
    if (!progress.wrapped) return this.say('Wrap the shari on the board first (J, L, Space, H, then Z)');
    if (this.driver[side].busy || chef.hands[side].holding !== Held.None) return this.say('Rice hand is busy');
    const piece = progress.pieceAt.clone();
    this.run(side, `Spooning the ${NETA[neta].name.toLowerCase()}`, [
      move(at, v(0, 0.1, 0.03), 'grasp', 0.35),
      move(at, v(0, 0.015, -0.015), 'grasp', 0.2),
      wait(0.2),
      pinch(1),
      wait(0.12),
      move(at, v(0, 0.12, 0.03), 'grasp', 0.2),
      move(piece, v(0, 0.08, 0), 'grasp', 0.35),
      move(piece, v(0, 0.04, 0), 'grasp', 0.15),
      pinch(0),
      wait(0.1),
      this.rest(side),
    ]);
  }

  /** U: the open rice hand sweeps the rice out over the nori on the mat. */
  private spreadRice(): void {
    const side = chef.riceSide;
    if (!progress.matNori) return this.say('Nori on the mat first (Z)');
    if (!progress.hasRice) return this.say('Take rice first (J, then hold L)');
    if (this.driver[side].busy) return this.say('Rice hand is busy');
    const mat = this.reachable(StationKind.Makisu);
    if (!mat) return;
    this.run(side, 'Spreading the rice', [
      pose('open'),
      move(mat, v(0, 0.06, 0.02), 'palm', 0.3),
      move(mat, v(0, 0.03, 0.02), 'palm', 0.15),
      rub(mat, v(0, 0.03, 0.02), 'palm', 2.2, 0.07, 1.1, () => progress.spread >= 1),
      pose('default'),
      this.rest(side),
    ]);
  }

  /** 4 on a roll order: the rice hand lays the next filling along the rice. */
  private placeFilling(neta: NetaId): void {
    const side = chef.riceSide;
    if (progress.spread < 1) return this.say('Spread the rice first (U)');
    if (this.driver[side].busy || chef.hands[side].holding !== Held.None) return this.say('Rice hand is busy');
    const at = this.sakuAt(neta);
    if (!at) return;
    const mat = progress.pieceAt.clone();
    this.run(side, `Laying the ${NETA[neta].name.toLowerCase()}`, [
      move(at, v(0, 0.1, 0.03), 'grasp', 0.35),
      move(at, v(0, 0.015, -0.015), 'grasp', 0.2),
      wait(0.2),
      pinch(1),
      wait(0.12),
      move(at, v(0, 0.12, 0.03), 'grasp', 0.2),
      move(mat, v(0, 0.07, 0), 'grasp', 0.35),
      move(mat, v(0, 0.025, 0), 'grasp', 0.15),
      pinch(0),
      wait(0.1),
      this.rest(side),
    ]);
  }

  /** I: both hands at the near edge of the mat push it away: rolled. */
  private rollMaki(): void {
    if (progress.fillings < 1) return this.say('Lay the filling first (4)');
    if (this.driver[0].busy || this.driver[1].busy) return this.say('Hands are busy');
    const mat = progress.pieceAt.clone();
    for (const side of [chef.netaSide, chef.riceSide] as const) {
      const x = (side === chef.netaSide ? -0.06 : 0.06) * sideSign();
      this.run(side, 'Rolling: both fists on the beat (Space)', [
        move(mat, v(x, 0.06, 0.08), 'palm', 0.3),
        move(mat, v(x, 0.035, 0.08), 'palm', 0.15),
        move(mat, v(x, 0.035, -0.02), 'palm', 0.35),
        wait(0.2),
      ]);
    }
  }

  /** 6 / Shift+6: the next or previous neta for 5 and 7. */
  private select(step: number): void {
    this.selected = (this.selected + step + NIGIRI_NETA.length) % NIGIRI_NETA.length;
    const neta = NIGIRI_NETA[this.selected];
    const from = CORE_FROM[neta];
    this.say(from ? `Selected: ${NETA[neta].name} (cut from the ${NETA[from].name.toLowerCase()}, ${this.stockOf(from)} left)` : `Selected: ${NETA[neta].name} (${this.stockOf(neta)} left)`);
  }

  /** 7: the customer orders the selected neta (to try every one). */
  private orderSelected(): void {
    const neta = NIGIRI_NETA[this.selected];
    const prep = NETA[neta].prep;
    // A roll filling orders the roll that starts with it (shiso: ume-shiso, plum: ume-kyu).
    const roll = (Object.keys(MENU) as MenuId[]).find((id) => MENU[id].kind === 'maki' && MENU[id].neta[0] === neta);
    // The live kuruma-ebi: boiled and raw by turns.
    const worked = (Object.keys(FROM_CASE) as NetaId[]).filter((n) => FROM_CASE[n] === neta);
    if (worked.length) this.workedTurn++;
    const topping = worked.length ? worked[this.workedTurn % worked.length] : neta;
    const item = prep === 'filling' ? (roll ?? null) : menuFor(prep === 'scoop' ? 'gunkan' : prep === 'age' ? 'inari' : 'nigiri', [topping]);
    const customer = this.queries.customer.entities.values().next().value;
    if (!item || !customer) return;
    customer.setValue(Customer, 'item', item);
    customer.setValue(Customer, 'wasabi', NETA[neta].prep === 'saku' && neta !== 'Tamago');
    this.say(`Ordered: ${NETA[topping].name}`);
  }
  private workedTurn = 1;

  private stockOf(neta: NetaId): number {
    for (const entity of this.queries.items.entities) {
      if (entity.getValue(CaseItem, 'neta') === neta) return entity.getValue(CaseItem, 'remaining') ?? 0;
    }
    return 0;
  }

  /**
   * 4 / 5: the neta hand reaches into the case for that neta: a saku is laid
   * on the board, a ready-cut piece comes straight onto the fingers.
   */
  private takeSaku(neta: NetaId): void {
    if (NETA[neta].prep === 'scoop') {
      const at = this.sakuAt(neta);
      if (at) this.spoonTopping(neta, at);
      return;
    }
    const side = chef.netaSide;
    if (!this.ready(side, Held.None)) return;
    const at = this.sakuAt(neta);
    const board = this.reachable(StationKind.CuttingBoard);
    if (!at || !board) return;
    const name = NETA[neta].name.toLowerCase();
    if (NETA[neta].prep === 'piece' || NETA[neta].prep === 'age') {
      this.run(side, `Taking the ${name}`, [
        move(at, v(0, 0.1, 0.03), 'grasp', 0.35),
        move(at, v(0, 0.015, -0.015), 'grasp', 0.2),
        wait(0.2),
        pinch(1),
        wait(0.12),
        pinch(0),
        this.rest(side),
      ]);
      return;
    }
    this.run(side, `Taking the ${name}`, [
      move(at, v(0, 0.1, 0.03), 'grasp', 0.35),
      move(at, v(0, 0.015, -0.015), 'grasp', 0.2),
      wait(0.2),
      pinch(1),
      wait(0.12),
      move(at, v(0, 0.14, 0), 'grasp', 0.2),
      move(board, v(sideX(-0.12), 0.12, 0), 'grasp', 0.35),
      move(board, v(sideX(-0.12), 0.05, 0), 'grasp', 0.15),
      pinch(0),
      wait(0.1),
      this.rest(side),
    ]);
  }

  /** R: the neta hand puts the saku on the board back in its slot in the case. */
  private returnSaku(): void {
    const side = chef.netaSide;
    if (!progress.sakuOnBoard) return this.say('No saku on the board');
    if (!this.ready(side, Held.None)) return;
    const at = progress.sakuAt.clone();
    const home = progress.sakuHome.clone();
    this.run(side, 'Saku back in the case', [
      move(at, v(0, 0.1, 0), 'grasp', 0.3),
      move(at, v(0, 0.01, 0), 'grasp', 0.15),
      pinch(1),
      wait(0.12),
      move(at, v(0, 0.14, 0), 'grasp', 0.2),
      move(home, v(0, 0.12, 0), 'grasp', 0.35),
      move(home, v(0, 0.06, 0), 'grasp', 0.15),
      pinch(0),
      wait(0.1),
      this.rest(side),
    ]);
  }

  /** E: the knife in hand taken to its rack at the waist and let go there. */
  private knifeHome(): void {
    const side = chef.riceSide;
    if (chef.hands[side].holding !== Held.Knife) return this.say('No knife in hand');
    if (this.driver[side].busy) return this.say('Rice hand is busy');
    const at = rackGrip(YANAGIBA_SLOT, new Vector3());
    this.run(side, 'Knife into the rack', [
      move(at, v(0, 0.14, 0.02), 'palm', 0.35),
      move(at, v(0, 0.05, 0.01), 'palm', 0.2),
      pose('default'),
      wait(0.2),
      this.rest(side, null),
    ]);
  }

  /** K: the rice hand closes on the knife handle, or opens to put the knife down. */
  private knife(): void {
    const side = chef.riceSide;
    const d = this.driver[side];
    if (d.busy) return this.say('Rice hand is busy');
    if (chef.hands[side].holding === Held.Knife) {
      this.run(side, chef.knifeDirty ? 'Knife put down (not wiped!)' : 'Knife put down', [
        pose('default'),
        wait(0.1),
        this.rest(side, null),
      ]);
      return;
    }
    if (chef.hands[side].holding !== Held.None) return this.say('Rice hand is holding something');
    const at = this.reachable(StationKind.Knife);
    if (!at) return;
    this.run(side, 'Knife in hand', [
      // To the handle, in the rack at the waist or out of the knife box toward the chef.
      move(progress.knifeGripAt.clone(), v(0, 0.12, 0.03), 'palm', 0.35, { yaw: 0 }),
      move(progress.knifeGripAt.clone(), v(0, 0.04, 0.01), 'palm', 0.15),
      // The fingers hook round the handle, short of a fist.
      move(progress.knifeGripAt.clone(), v(0, 0.04, 0.01), 'palm', 0.12, { curl: 0.55 }),
      wait(0.12),
      moveLocal(sideV(KNIFE_READY), 'palm', 0.3),
    ]);
  }

  /** X: neta hand on the saku, blade drawn toward the chef along the guide line. */
  private cut(): void {
    const rice = chef.riceSide;
    const neta = chef.netaSide;
    if (chef.hands[rice].holding !== Held.Knife) return this.say('Hold the knife first (K)');
    if (progress.kind === 'maki' && !progress.sakuOnBoard) return this.cutRoll();
    if (!progress.sakuOnBoard) return this.say('Put a saku on the board first (4 or 5)');
    if (progress.kind === 'maki' ? progress.coreOnBoard || progress.coreHeld : progress.hasNeta) return this.say('A slice is already cut');
    if (this.driver[rice].busy || !this.ready(neta, Held.None)) return;
    const saku = progress.sakuAt.clone();
    // The blade runs 0.15 m ahead of the palm: from the slanted line, over the saku, drawn to the chest.
    const guide = progress.cutAt.clone();
    const slant = (progress.cutYaw * Math.PI) / 180;
    const on = (back: number, up: number) => v(Math.sin(slant) * back, up, Math.cos(slant) * back);
    this.run(neta, 'Hand on the saku', [
      move(saku, sideV(v(-0.06, 0.06, 0)), 'palm', 0.3),
      wait(1.25),
      this.rest(neta),
    ]);
    this.run(rice, 'Cutting', [
      wait(0.3),
      move(guide, on(0.1, 0.18), 'palm', 0.3, { yaw: progress.cutYaw }),
      move(guide, on(0.1, 0.06), 'palm', 0.15),
      move(guide, on(0.1, 0.06).add(v(0, 0, 0.1)), 'palm', 0.5),
      move(guide, on(0.1, 0.18).add(v(0, 0, 0.1)), 'palm', 0.15),
      moveLocal(sideV(KNIFE_READY), 'palm', 0.3),
    ]);
  }

  // ---- the master's step (Tab) ------------------------------------------------------

  /** Tab : do what the master asks for now (one motion), whatever it is. */
  private masterKey(): void {
    const step = masterApi.step;
    if (!step) return this.say('The master asks nothing now');
    switch (step) {
      case 'turnBack':
      case 'turnFront':
        this.world.getSystem(TurnSystem)?.turnAround();
        return this.say('Turning around');
      case 'soap':
        return this.soap();
      case 'tapOn':
      case 'tapOff':
        return this.tapKey();
      case 'washHands':
        return this.washHands();
      case 'towel':
        return this.towel();
      case 'phoneOn':
        return this.phoneLine(['goOn'], 'Phone: go on');
      case 'tsumePiece':
        return this.tsumeOnPiece();
      case 'prawnBoard':
      case 'skewerPrawn':
      case 'prawnPot':
      case 'prawnBoil':
      case 'prawnOut':
      case 'prawnIce':
      case 'prawnCold':
      case 'prawnIceOut':
      case 'prawnUnskewer':
      case 'peelPrawn':
      case 'prawnFingers':
        return this.prawnKey();
      case 'riceBack':
        return this.riceBack();
      case 'holdKnife':
      case 'putKnife':
        return this.knife();
      case 'wipeKnife':
        return this.wipeBlade();
      case 'rollToBoard':
        return this.rollToBoard();
      default:
        return this.say(`Tab does not do "${step}": use its own key`);
    }
  }

  /** Shift+K: change hands (before the bar opens, nothing held), as the handedness setting does. */
  private changeHands(): void {
    if (chef.open || holdingAnything()) return this.say('Hands change before the bar opens, with nothing held');
    setLeftHanded(!handedness.left);
    this.say(`${handedness.left ? 'Left' : 'Right'}-handed`);
    console.log(`[Practice] ${handedness.left ? 'left' : 'right'}-handed`);
  }

  /**
   * A line of the phone book (src/phone-book-system.ts), one key press a
   * step: with the book shut, point at the phone; then pinch the deepest
   * line of the path the card shows now (or Back, to get there).
   */
  private phoneLine(path: PhoneRowId[], label: string): void {
    if (!phoneApi.book) return this.pointAt(phoneApi.at, 'Pointing at the phone');
    const at = new Vector3();
    for (let i = path.length - 1; i >= 0; i--) {
      if (phoneBookApi.rowAt(path[i], at)) return this.pinchCard(at, `${label} (${path[i]})`);
    }
    if (phoneBookApi.rowAt('back', at)) this.pinchCard(at, 'Phone: back');
  }

  private passTub(): void {
    const side = chef.riceSide;
    if (!this.ready(side, Held.None)) return;
    this.run(side, 'Over the ohitsu, not into it (test)', [
      moveLocal(sideV(v(0.28, 0.62, 0.15)), 'palm', 0.3),
      moveLocal(sideV(v(0.42, 0.77, 0.08)), 'palm', 0.25, { curl: 0.5 }),
      moveLocal(sideV(v(0.56, 0.86, 0)), 'palm', 0.15),
      moveLocal(REST[side], 'grasp', 0.35, { curl: 0 }),
    ]);
  }

  private restartTag(keep: boolean): void {
    const at = new Vector3();
    if (restartTagApi.rowAt(keep ? 'cancel' : 'yes', at) || restartTagApi.rowAt('ask', at)) this.pinchCard(at, 'Start-again tag');
    else this.say('The tag shows from the stool, facing the bar');
  }

  /**
   * Pinch a point on the phone book's card, from just in front of it, with
   * the nearer empty hand. The card reads where the pinch was aimed
   * (HandReader.pinchPoint), so the hand rests on the line a moment first.
   */
  private pinchCard(at: Vector3, label: string): void {
    const side: 0 | 1 = this.player.worldToLocal(at.clone()).x > 0 ? 1 : 0;
    if (!this.ready(side, Held.None)) return;
    this.run(side, label, [move(at, v(0, 0, 0.01), 'grasp', 0.4), wait(0.25), pinch(1), wait(0.15), pinch(0), wait(0.1), this.rest(side)]);
  }

  /** Shift+, (practice only): the seated customer asks for tea now. */
  private askTea(): void {
    if (!service.order || tea.wanted) return this.say(tea.wanted ? 'Tea is already asked for' : 'No customer waiting');
    tea.wanted = true;
    this.say('The customer asks for tea (practice)');
  }

  /** , : tea asked for: point at the urn under the phone and pinch. */
  private pourTea(): void {
    if (!tea.wanted) return this.say('Nobody has asked for tea');
    if (tea.cup !== 'none') return this.say('The tea is made: carry it (.)');
    this.pointAt(tea.urnAt, 'Pointing at the urn');
  }

  /** . : the cup at hand, right of the board, over the case and down onto the tsukedai before the customer. */
  private serveTea(): void {
    if (tea.cup !== 'atHand') return this.say(tea.cup === 'pouring' ? 'Pouring: wait a moment' : 'No cup at hand (, to pour one)');
    const side: 0 | 1 = 1;
    if (!this.ready(side, Held.None)) return;
    const cup = tea.cupAt.clone();
    const to = tea.serveAt.clone();
    this.run(side, 'Tea onto the tsukedai', [
      move(cup, v(0, 0.16, 0.03), 'grasp', 0.35),
      move(cup, v(0, 0.06, 0), 'grasp', 0.2),
      wait(0.2),
      pinch(1),
      wait(0.12),
      move(cup, v(0, 0.22, 0), 'grasp', 0.25),
      move(to, v(0, 0.4, 0.05), 'grasp', 0.45),
      move(to, v(0, 0.08, 0), 'grasp', 0.3),
      pinch(0),
      wait(0.1),
      move(to, v(0, 0.35, 0.05), 'grasp', 0.25),
      this.rest(side),
    ]);
  }

  /** Out from the shoulder toward something far, index finger pointing, then a pinch: the hand on that side. */
  private pointAt(target: Vector3, label: string, hand?: 0 | 1): void {
    const right = hand !== undefined ? hand === 1 : this.player.worldToLocal(target.clone()).x > 0;
    const side: 0 | 1 = right ? 1 : 0;
    if (!this.ready(side, Held.None)) return;
    const shoulder = this.player.localToWorld(v(right ? SHOULDER_X : -SHOULDER_X, 1.02, 0.06));
    // The arm well out (a near target, the customer, still has the fingertip clear of the head), the fingertip short of a target near at hand.
    const reach = Math.min(0.55, Math.max(0.42, target.clone().sub(shoulder).setY(0).length() - 0.3));
    const toward = target.clone().sub(shoulder).setY(0).normalize().multiplyScalar(reach).add(shoulder);
    toward.y = 1.08;
    // Pointed across the body, the hand still goes well out from the head (the game wants it held out).
    const head = this.player.localToWorld(v(0, SEATED_EYE_HEIGHT, 0));
    const out = toward.clone().sub(head).setY(0);
    if (out.length() < 0.5) toward.copy(head).add(out.setLength(0.5)).setY(1.08);
    // The fingers turned toward it from where the hand is (0 = forward, + = left, in the chef's frame).
    const local = this.player.worldToLocal(target.clone()).sub(this.player.worldToLocal(toward.clone()));
    const yaw = (Math.atan2(-local.x, -local.z) * 180) / Math.PI;
    this.run(side, label, [move(toward, v(0, 0, 0), 'grasp', 0.4, { yaw }), pose('point'), wait(0.5), pinch(1), wait(0.15), pinch(0), pose('default'), wait(0.1), this.rest(side)]);
  }

  /** Tab: the squeezed roll pinched off the mat and laid on the bare board, to be cut there. */
  private rollToBoard(): void {
    const neta = chef.netaSide;
    if (!this.ready(neta, Held.None)) return;
    const roll = progress.pieceAt.clone();
    const spot = progress.rollSpot.clone();
    this.run(neta, 'The roll onto the board', [
      pinch(0),
      move(roll, v(0, 0.06, 0), 'grasp', 0.35),
      move(roll, v(0, 0.012, 0), 'grasp', 0.2),
      wait(0.2),
      pinch(1),
      wait(0.12),
      move(roll, v(0, 0.08, 0), 'grasp', 0.25),
      move(spot, v(0, 0.08, 0), 'grasp', 0.4),
      move(spot, v(0, 0.015, 0), 'grasp', 0.2),
      pinch(0),
      wait(0.1),
      this.rest(neta),
    ]);
  }

  /** X on a roll: the neta hand steadies the roll, the blade is drawn across the next guide line. */
  private cutRoll(): void {
    const rice = chef.riceSide;
    const neta = chef.netaSide;
    if (!progress.squeezed) return this.say('Roll and squeeze it first (I, Space)');
    if (!progress.rollOnBoard) return this.say('Off the mat onto the board first (Tab)');
    if (progress.cutsDone >= progress.cutsNeeded) return this.say('All cut: put the knife down (W, K), carry it (M)');
    if (this.driver[rice].busy || this.driver[neta].busy) return this.say('Hands are busy');
    const roll = progress.pieceAt.clone();
    const guide = progress.guideAt.clone();
    this.run(neta, 'Hand on the roll', [move(roll, v(sideX(-0.07), 0.04, 0), 'palm', 0.3), wait(1.25), this.rest(neta)]);
    this.run(rice, `Cut ${progress.cutsDone + 1} of ${progress.cutsNeeded}`, [
      wait(0.3),
      move(guide, v(0, 0.18, 0.09), 'palm', 0.3, { yaw: 0 }),
      move(guide, v(0, 0.05, 0.09), 'palm', 0.15),
      move(guide, v(0, 0.05, 0.23), 'palm', 0.5),
      move(guide, v(0, 0.18, 0.23), 'palm', 0.15),
      moveLocal(sideV(KNIFE_READY), 'palm', 0.3),
    ]);
  }

  /** W: wipe the blade on the wet cloth before putting the knife down. */
  private wipeBlade(): void {
    const side = chef.riceSide;
    if (chef.hands[side].holding !== Held.Knife) return this.say('Hold the knife first (K)');
    if (this.driver[side].busy) return this.say('Rice hand is busy');
    const at = this.reachable(StationKind.WetCloth);
    if (!at) return;
    this.run(side, 'Wiping the blade', [
      move(at, v(0, 0.16, 0.1), 'palm', 0.3, { yaw: 0 }),
      move(at, v(0, 0.08, 0.1), 'palm', 0.15),
      rub(at, v(0, 0.08, 0.1), 'palm', 0.8, 0.04, 2, () => !chef.knifeDirty),
      move(at, v(0, 0.16, 0.1), 'palm', 0.15),
      moveLocal(sideV(KNIFE_READY), 'palm', 0.3),
    ]);
  }

  // ---- verbs: the nigiri ------------------------------------------------------------

  /** N: the neta hand picks the slice up; it rests on the fingers in front of the chef. */
  private takeNeta(): void {
    const side = chef.netaSide;
    if (progress.kind === 'maki') return this.layCore();
    if (!progress.hasNeta || progress.netaHeld) return this.say('Cut a slice first (X)');
    if (!this.ready(side, Held.None)) return;
    const at = progress.sliceAt.clone();
    this.run(side, 'Neta on the hand', [
      move(at, v(0, 0.1, 0), 'grasp', 0.3),
      move(at, v(0, 0.02, 0), 'grasp', 0.15),
      pinch(1),
      wait(0.12),
      pinch(0),
      moveLocal(sideV(WORK), 'palm', 0.35),
    ]);
  }

  /** N for a roll whose core is cut in service (the tekka): the neta hand takes the slice from the board and lays it on the mat. */
  private layCore(): void {
    const side = chef.netaSide;
    if (!progress.coreOnBoard) return this.say(progress.coreHeld ? 'The core is on the hand' : 'Cut the core first (4, K, X)');
    if (!this.ready(side, Held.None)) return;
    const at = progress.sliceAt.clone();
    const mat = progress.pieceAt.clone();
    this.run(side, 'Laying the core', [
      move(at, v(0, 0.1, 0), 'grasp', 0.3),
      move(at, v(0, 0.02, 0), 'grasp', 0.15),
      pinch(1),
      wait(0.12),
      move(at, v(0, 0.12, 0), 'grasp', 0.2),
      move(mat, v(0, 0.07, 0), 'grasp', 0.35),
      move(mat, v(0, 0.025, 0), 'grasp', 0.15),
      pinch(0),
      wait(0.1),
      this.rest(side),
    ]);
  }

  /** J: the rice hand dips in the tezu (beat 1 starts here). */
  private tezu(): void {
    const side = chef.riceSide;
    if (!this.ready(side, Held.None)) return;
    const at = this.reachable(StationKind.Tezu);
    if (!at) return;
    // Come in from the right and in front, so the fingertip never passes over
    // the wasabi dish beside the bowl (that would pick wasabi up).
    this.run(side, 'Tezu', [
      pose('open'),
      move(at, v(0.13, 0.16, 0.12), 'palm', 0.25),
      // The index and middle fingertips into the bowl.
      move(at, v(sideX(0.01), 0.1, 0.01), 'tip', 0.15),
      move(at, v(sideX(0.01), -0.01, 0.01), 'tip', 0.15),
      wait(0.1),
      move(at, v(sideX(0.01), 0.1, 0.01), 'tip', 0.15),
      move(at, v(0.13, 0.16, 0.12), 'palm', 0.15),
      pose('default'),
      this.rest(side),
    ]);
  }

  /** L down: the rice hand reaches into the tub and stays there. */
  private riceDown(): void {
    const side = chef.riceSide;
    if (chef.facingBack) return this.say('Turn back to the bar first (T)');
    if (!this.ready(side, Held.None)) return;
    this.run(side, 'In the rice tub: let go of L on the beat', [
      move(sideV(TUB_WAY), ZERO, 'palm', 0.2),
      move(sideV(TUB_DOWN), ZERO, 'palm', 0.2),
      hold(),
    ]);
  }

  /** L up: the fingers hook into the rice at once (judged on this beat), and the hand comes out. */
  private riceUp(): void {
    const side = chef.riceSide;
    const d = this.driver[side];
    if (!d.busy || !d.steps.some((s) => s.kind === 'hold')) return;
    this.run(side, 'Rice', [
      move(sideV(TUB_DOWN), ZERO, 'palm', 0.05, { curl: 0.7 }),
      wait(0.1),
      move(sideV(TUB_UP), ZERO, 'palm', 0.2),
      moveLocal(REST[side], 'grasp', 0.35, { curl: 0 }),
    ]);
  }

  /** Shift+L: the rice hand comes back over the ohitsu and opens: the rice goes back in. */
  private riceBack(): void {
    const side = chef.riceSide;
    if (!this.ready(side, Held.Rice)) return;
    this.run(side, 'Rice back into the ohitsu', [
      move(sideV(TUB_UP), ZERO, 'palm', 0.3, { curl: 0.7 }),
      move(sideV(TUB_DOWN), ZERO, 'palm', 0.3, { curl: 0.7 }),
      move(sideV(TUB_DOWN), ZERO, 'palm', 0.2, { curl: 0 }),
      wait(0.3),
      move(sideV(TUB_UP), ZERO, 'palm', 0.3),
      moveLocal(REST[side], 'grasp', 0.35, { curl: 0 }),
    ]);
  }

  /** Y: the rice hand's index finger takes wasabi from the dish and dabs it on the neta. */
  private wasabi(): void {
    const side = chef.riceSide;
    const roll = progress.kind === 'maki';
    const gunkan = progress.kind === 'gunkan';
    if (roll && progress.spread < 1) return this.say('Spread the rice first (U)');
    if (gunkan && !progress.wrapped) return this.say('Nori round the shari first (Z)');
    if (!roll && !gunkan && !progress.netaHeld) return this.say('Take the neta first (N)');
    if (!roll && !gunkan && !progress.hasRice) return this.say('Take rice first: wasabi comes on the way up (J, then hold L)');
    if (this.driver[side].busy) return this.say('Rice hand is busy');
    const dish = this.reachable(StationKind.Wasabi);
    if (!dish) return;
    const neta = progress.pieceAt.clone();
    this.run(side, 'Wasabi', [
      pose('point'),
      move(dish, v(0, 0.1, 0), 'tip', 0.3),
      move(dish, v(0, 0.01, 0), 'tip', 0.15),
      wait(0.1),
      move(dish, v(0, 0.1, 0), 'tip', 0.15),
      move(neta, v(0, 0.07, 0), 'tip', 0.3),
      move(neta, v(0, 0.012, 0), 'tip', 0.15),
      wait(0.1),
      move(neta, v(0, 0.07, 0), 'tip', 0.15),
      pose('default'),
      this.rest(side),
    ]);
  }

  /** H: palms together: the rice goes onto the neta. The rice hand stays for the touches. */
  private join(): void {
    const side = chef.riceSide;
    if (orderKind() === 'gunkan' && !progress.shariDown) return this.setShari();
    if (!progress.netaHeld) return this.say('Take the neta first (N)');
    if (!progress.hasRice) return this.say('Take rice first (J, then hold L)');
    if (this.driver[side].busy) return this.say('Rice hand is busy');
    const at = progress.pieceAt.clone();
    const label = progress.ageHeld
        ? 'Hands together: fill the pouch, then Space on the beat to fold it'
        : 'Hands together: touch on the beat (Space)';
    this.run(side, label, [
      move(at, v(0, 0.12, 0), 'palm', 0.3),
      move(at, v(0, 0.045, 0), 'palm', 0.2),
    ]);
  }

  /** H for a gunkan: the shaped shari down on the board's near half, on the rice hand's side (made there, not in the palm). */
  private setShari(): void {
    const side = chef.riceSide;
    if (!progress.hasRice) return this.say('Take rice first (J, then hold L)');
    if (!progress.shaped) return this.say('Squeeze the rice first (Space)');
    if (this.driver[side].busy) return this.say('Rice hand is busy');
    const board = this.reachable(StationKind.CuttingBoard);
    if (!board) return;
    this.run(side, 'Shari on the board (then Z: nori round it)', [
      move(board, v(sideX(0.12), 0.1, 0.06), 'palm', 0.3),
      move(board, v(sideX(0.12), 0.025, 0.06), 'palm', 0.2),
      wait(0.1),
      move(board, v(sideX(0.12), 0.1, 0.06), 'palm', 0.2),
      this.rest(side),
    ]);
  }

  /** Space: the timed touch for this moment of the piece (fist, then two pinches); for a gunkan, the one squeeze that shapes the rice. */
  private touch(): void {
    const side = chef.riceSide;
    const stage = progress.stage;
    const d = this.driver[side];
    if (orderKind() === 'gunkan' && !progress.shariDown && progress.hasRice) {
      if (d.busy) return this.say('Rice hand is busy');
      this.run(side, 'Shaped: set it on the board (H)', [pose('fist'), wait(0.2), pose('default')]);
      return;
    }
    if (stage === NigiriStage.Joined) {
      if (d.busy) return this.say('Rice hand is busy');
      const at = progress.pieceAt.clone();
      this.run(side, 'Touch 1: now flip (F)', [
        pose('fist'),
        wait(0.2),
        pose('default'),
        move(at, v(sideX(0.02), 0.045, 0), 'grasp', 0.25),
      ]);
    } else if (stage === NigiriStage.Flipped || stage === NigiriStage.Rotated) {
      if (d.busy) return this.say('Rice hand is busy');
      // The roll moved the piece forward: a quick step onto it first (80 ms), then the pinch.
      const at = progress.pieceAt.clone();
      this.run(side, stage === NigiriStage.Flipped ? 'Touch 2: now the half turn (G)' : 'Touch 3: done, carry it (M)', [
        move(at, v(0, 0.012, 0), 'grasp', 0.08),
        pinch(1),
        wait(0.15),
        pinch(0),
      ]);
    } else if (stage === 'Rolled') {
      // A roll: both fists together on the beat.
      if (this.driver[0].busy || this.driver[1].busy) return this.say('Hands are busy');
      for (const s of [0, 1] as const) this.run(s, 'Squeezed: knife (K), then cut on the line (X)', [pose('fist'), wait(0.2), pose('default')]);
    } else if (stage === 'Stuffed') {
      // Inari: the hand holding the pouch makes a fist on the beat.
      const neta = chef.netaSide;
      if (this.driver[neta].busy) return this.say('Neta hand is busy');
      this.run(neta, 'Folded shut: carry it (M)', [pose('fist'), wait(0.2), pose('default')]);
    } else {
      this.say('Nothing to touch now');
    }
  }

  /** F: the neta hand pushes forward while the fingers curl: the piece rolls over. */
  private flip(): void {
    const side = chef.netaSide;
    if (progress.stage !== NigiriStage.Touched1) return this.say('Flip comes after touch 1');
    if (this.driver[side].busy) return this.say('Neta hand is busy');
    this.run(side, 'Flip: touch on the beat (Space)', [
      pose('open'),
      wait(0.08),
      moveLocal(v(sideX(WORK.x), WORK.y, WORK.z - 0.06), 'palm', 0.25, { curl: 0.55 }),
      moveLocal(sideV(WORK), 'palm', 0.3, { curl: 0 }),
      pose('default'),
    ]);
  }

  /** G: pinch the piece and turn the hand clockwise: it spins half a turn. */
  private halfTurn(): void {
    const side = chef.riceSide;
    if (progress.stage !== NigiriStage.Touched2) return this.say('The half turn comes after touch 2');
    if (this.driver[side].busy) return this.say('Rice hand is busy');
    const at = progress.pieceAt.clone();
    this.run(side, 'Half turn: touch on the beat (Space)', [
      move(at, v(sideX(0.02), 0.045, 0), 'grasp', 0.1),
      pinch(1),
      wait(0.08),
      move(at, v(sideX(0.02), 0.045, 0), 'grasp', 0.45, { yawBy: -80 * sideSign() }),
      pinch(0),
      wait(0.1),
      move(at, v(sideX(0.02), 0.045, 0), 'grasp', 0.25, { yaw: null }),
    ]);
  }

  /** M: pick the finished piece up and hold it over the geta; press again to let go. */
  private carry(): void {
    const rice = chef.riceSide;
    const d = this.driver[rice];
    if (d.busy) return this.say('Rice hand is busy');
    const geta = this.reachable(StationKind.Geta);
    if (!geta) return;
    if (chef.hands[rice].holding === Held.Sushi) {
      this.run(rice, 'Let go on the geta: served', [
        pinch(0),
        wait(0.1),
        move(geta, v(0, 0.4, 0.16), 'grasp', 0.2),
        this.rest(rice, null),
      ]);
      return;
    }
    if (progress.stage !== NigiriStage.Done) return this.say('Finish the piece first (touch 3)');
    const at = progress.pieceAt.clone();
    this.run(rice, 'Carrying: M to let go', [
      move(at, v(0, 0.02, 0), 'grasp', 0.15, { yawBy: 0 }),
      pinch(1),
      wait(0.12),
      move(at, v(0, 0.12, 0), 'grasp', 0.25),
      // In from above, over the case's glass, and held over its far half: as far as a seated chef reaches (GETA_ZONE_* in layout.ts).
      move(geta, v(0, 0.38, 0.16), 'grasp', 0.4),
      move(geta, GETA_LET_GO, 'grasp', 0.3),
    ]);
    // The neta hand is free once the piece is lifted off it.
    this.run(chef.netaSide, 'Carrying: M to let go', [wait(0.35), this.rest(chef.netaSide)]);
  }

  /** Tab on an anago or hamaguri nigiri on the geta: the tsume brush from its pot, one short stroke over the piece, let go (back into its pot). */
  private tsumeOnPiece(): void {
    if (!progress.tsumeWanted || progress.tsume) return this.say('No tsume wanted');
    const side = chef.riceSide;
    if (!this.ready(side, Held.None)) return;
    const grip = tsume.gripAt.clone();
    const piece = progress.pieceAt.clone();
    // The brush leans toward the chef: its tip 12 cm below the grip and 5 cm out beyond it.
    const over = v(0, 0.128, 0.053);
    this.run(side, 'Tsume on the piece', [
      move(grip, v(0, 0.06, 0.02), 'grasp', 0.3),
      move(grip, v(0, 0, 0), 'grasp', 0.15),
      wait(0.2),
      pinch(1),
      wait(0.12),
      move(piece, v(0, 0.2, 0.053), 'grasp', 0.45),
      move(piece, over, 'grasp', 0.15),
      rub(piece, over, 'grasp', 2, 0.02, 1, () => progress.tsume),
      move(piece, v(0, 0.2, 0.053), 'grasp', 0.2),
      pinch(0),
      wait(0.1),
      this.rest(side),
    ]);
  }

  /** Tab on the kuruma-ebi at the board (src/prawn-system.ts): its next step, boiled or raw. */
  private prawnKey(): void {
    const neta = chef.netaSide;
    const rice = chef.riceSide;
    const grip = prawn.skewerAt.clone();
    const pot = prawn.potAt.clone();
    const bowl = prawn.bowlAt.clone();
    const board = prawn.boardAt.clone();
    const body = prawn.at.clone();
    const head = prawn.headAt.clone();
    // Take a part in the fingers: down onto it, pinch.
    const take = (at: Vector3): Step[] => [move(at, v(0, 0.03, 0), 'grasp', 0.35), move(at, v(0, 0, 0), 'grasp', 0.15), wait(0.15), pinch(1), wait(0.1)];
    switch (prawn.next) {
      case 'board': {
        const side = chef.hands[neta].holding === Held.Saku ? neta : rice;
        return this.run(side, 'The prawn onto the board', [move(board, v(0, 0.06, 0), 'grasp', 0.45), pinch(0), wait(0.1), this.rest(side)]);
      }
      case 'skewer':
        if (!this.ready(rice, Held.None)) return;
        return this.run(rice, 'Skewering it', [...take(grip), move(grip, v(0, 0, -0.11), 'grasp', 0.6), pinch(0), wait(0.1), this.rest(rice)]);
      case 'pot': {
        if (chef.hands[neta].holding === Held.Saku) return this.run(neta, 'Into the pot', [move(pot, v(0, 0.08, 0.06), 'grasp', 0.5), pinch(0), wait(0.1), this.rest(neta)]);
        if (!this.ready(neta, Held.None)) return;
        return this.run(neta, 'Into the pot', [...take(grip), move(pot, v(0, 0.12, 0.08), 'grasp', 0.6), move(pot, v(0, 0.05, 0.08), 'grasp', 0.2), pinch(0), wait(0.1), this.rest(neta)]);
      }
      case 'boil':
        return this.say(`Boiling: ${prawn.boilT.toFixed(0)} of about 10 s`);
      case 'out':
        if (!this.ready(neta, Held.None)) return;
        return this.run(neta, 'Out of the pot, into the ice water', [...take(grip), move(bowl, v(0, 0.1, 0.06), 'grasp', 0.5), move(bowl, v(0, 0.04, 0.06), 'grasp', 0.2), pinch(0), wait(0.1), this.rest(neta)]);
      case 'chill': {
        if (chef.hands[neta].holding === Held.Saku) return this.run(neta, 'Into the ice water', [move(bowl, v(0, 0.06, 0.06), 'grasp', 0.5), pinch(0), wait(0.1), this.rest(neta)]);
        if (!this.ready(neta, Held.None)) return;
        return this.run(neta, 'Into the ice water', [...take(grip), move(bowl, v(0, 0.1, 0.06), 'grasp', 0.5), move(bowl, v(0, 0.04, 0.06), 'grasp', 0.2), pinch(0), wait(0.1), this.rest(neta)]);
      }
      case 'cold':
        return this.say(`In the ice water: ${prawn.chillT.toFixed(0)} s`);
      case 'iceOut':
        if (!this.ready(neta, Held.None)) return;
        return this.run(neta, 'Out of the ice, onto the board', [...take(grip), move(board, v(0, 0.08, 0.1), 'grasp', 0.5), move(board, v(0, 0.04, 0.1), 'grasp', 0.2), pinch(0), wait(0.1), this.rest(neta)]);
      case 'unskewer':
        if (!this.ready(rice, Held.None)) return;
        return this.run(rice, 'The skewer out', [...take(grip), move(grip, v(0, 0.01, 0.09), 'grasp', 0.5), pinch(0), wait(0.1), this.rest(rice)]);
      case 'peel':
        if (!this.ready(neta, Held.None) || !this.ready(rice, Held.None)) return;
        this.run(neta, 'Holding the prawn', [...take(body), wait(1.6), pinch(0), wait(0.1), this.rest(neta)]);
        this.run(rice, 'Peeling it', [wait(0.7), ...take(head), move(head, v(0, 0.03, -0.1), 'grasp', 0.45), pinch(0), wait(0.1), this.rest(rice)]);
        return;
      case 'hand':
        if (!this.ready(neta, Held.None)) return;
        return this.run(neta, 'Onto the fingers', [...take(body), pinch(0), wait(0.1), this.rest(neta)]);
    }
  }

  /** S: hold a fist over the geta for a moment to serve a piece without the tsume it waits for. */
  private serve(): void {
    const side = chef.riceSide;
    // Let go on the geta, a piece goes by itself; only one still waiting for its tsume can be sent as it is.
    if (progress.stage !== NigiriStage.Placed) return this.say('Carry the piece to the geta and let go (M): it is served');
    if (!this.ready(side, Held.None)) return;
    const geta = this.reachable(StationKind.Geta);
    if (!geta) return;
    this.run(side, 'Serving', [
      move(geta, v(0, 0.08, 0.02), 'palm', 0.3),
      pose('fist'),
      wait(1.3),
      pose('default'),
      move(geta, v(0, 0.2, 0.05), 'palm', 0.2),
      this.rest(side),
    ]);
  }

  // ---- verb helpers ----------------------------------------------------------------

  private say(text: string): void {
    this.status = text;
    console.log(`[Practice] ${text}`);
  }

  /** Back to the rest spot; `yaw` null also lets the heading follow the reach again. */
  private rest(side: 0 | 1, yaw?: null): Step {
    return moveLocal(REST[side], 'grasp', 0.35, yaw === null ? { yaw: null } : {});
  }

  private run(side: 0 | 1, label: string, steps: Step[]): void {
    const d = this.driver[side];
    d.steps = steps;
    d.index = 0;
    d.t = 0;
    d.start.copy(d.point);
    d.yawStart = d.yawDeg;
    d.curlStart = d.curl;
    d.untilAtStart = !!steps.find((step) => step.until)?.until?.();
    this.status = label;
    console.log(`[Practice] ${label}`);
  }

  /** True when that hand is idle and holds `holding`; otherwise says why not. */
  private ready(side: 0 | 1, holding: string): boolean {
    if (this.driver[side].busy) {
      this.say(`${side === chef.riceSide ? 'Rice' : 'Neta'} hand is busy`);
      return false;
    }
    if (chef.hands[side].holding !== holding) {
      this.say(`${side === chef.riceSide ? 'Rice' : 'Neta'} hand is holding ${chef.hands[side].holding}`);
      return false;
    }
    return true;
  }

  /** The right hand if it is idle and empty, else the left, else none. */
  private freeHand(): 0 | 1 | null {
    for (const side of [1, 0] as const) {
      if (!this.driver[side].busy && chef.hands[side].holding === Held.None) return side;
    }
    this.say('Both hands are busy');
    return null;
  }

  private clothInHand(): boolean {
    if (this.driver[1].busy) {
      this.say('Right hand is busy');
      return false;
    }
    if (chef.hands[1].holding !== Held.Cloth) {
      this.say('Take the cloth first (C)');
      return false;
    }
    return true;
  }

  /** A station's surface point, if it is in front of the chef (not behind). */
  private reachable(kind: Kind): Vector3 | null {
    const info = stations.get(kind);
    if (!info) {
      this.say(`No ${kind} in this scene`);
      return null;
    }
    if (!this.inFront(info.pos)) return null;
    return info.pos.clone();
  }

  private inFront(point: Vector3): boolean {
    this.a.copy(point);
    this.player.worldToLocal(this.a);
    if (this.a.z > 0.1) {
      this.say('Out of reach: turn around first (T)');
      return false;
    }
    return true;
  }

  /** Where that neta is now in the case (its end nearest the chef). */
  private sakuAt(neta: NetaId): Vector3 | null {
    for (const entity of this.queries.items.entities) {
      if (entity.getValue(CaseItem, 'neta') !== neta || !entity.object3D) continue;
      if ((entity.getValue(CaseItem, 'remaining') ?? 0) < NETA[neta].perPiece) {
        this.say(`${NETA[neta].name}: sold out (8 restocks)`);
        return null;
      }
      const at = new Vector3();
      entity.object3D.getWorldPosition(at);
      return this.inFront(at) ? at : null;
    }
    this.say(`No ${NETA[neta].name} in the case`);
    return null;
  }

  /** While the piece is carried, its heading follows the hand from where it was picked up. */
  private trackHeading(): void {
    const carried = progress.stage === NigiriStage.Carried;
    const reader = hands.all[chef.riceSide];
    if (carried && !this.carried) {
      const entity = this.queries.nigiri.entities.values().next().value;
      this.headingAtPickup = entity ? (entity.getValue(Piece, 'yawDeg') ?? 0) : 0;
      this.handYawAtPickup = reader?.yawDeg ?? 0;
    }
    this.carried = carried;
    if (carried && reader) {
      let h = (this.headingAtPickup + reader.yawDeg - this.handYawAtPickup) % 360;
      if (h > 180) h -= 360;
      if (h <= -180) h += 360;
      this.heading = Math.round(h);
    }
  }

  // ---- per-frame hand driving -----------------------------------------------------

  private updateHand(d: DriverHand, delta: number, hand: EmuHand): void {
    // Advance the current step (zero-time steps run in the same frame).
    while (d.busy) {
      const s = d.steps[d.index];
      if (s.kind === 'pinch') {
        d.pinch = s.value ?? 0;
        this.nextStep(d);
        continue;
      }
      if (s.kind === 'pose') {
        d.pose = s.pose ?? 'default';
        d.curl = d.curlStart = 0; // a pose resets the finger blends
        this.nextStep(d);
        continue;
      }
      if (s.kind === 'hold') break;
      d.t += delta;
      const seconds = s.seconds ?? 0;
      // A rub that the game has already counted (even on the way in) ends now.
      if (s.kind === 'rub' && s.until && !d.untilAtStart && s.until()) {
        this.nextStep(d);
        continue;
      }
      if (s.kind === 'move' || s.kind === 'rub') {
        if (s.anchor && s.anchor !== d.anchor) {
          // Same hand, another point of it: start from where that point is now.
          d.anchor = s.anchor;
          this.measured(d, this.a);
          d.start.copy(this.a);
          d.point.copy(this.a);
        }
        this.stepGoal(d, s, this.goal);
        if (s.kind === 'move') {
          const k0 = Math.min(1, d.t / Math.max(seconds, 1e-3));
          const k = k0 * k0 * (3 - 2 * k0);
          d.point.lerpVectors(d.start, this.goal, k);
          if (s.yawBy !== undefined) {
            d.yawFixed = true;
            d.yawDeg = d.yawStart + s.yawBy * k;
          } else if (typeof s.yaw === 'number') {
            d.yawFixed = true;
            d.yawDeg = d.yawStart + (s.yaw - d.yawStart) * k;
          } else if (s.yaw === null) {
            d.yawFixed = false;
          }
          if (s.curl !== undefined) d.curl = d.curlStart + (s.curl - d.curlStart) * k;
        } else {
          const swing = Math.sin(d.t * (s.hz ?? 2) * Math.PI * 2 + (s.phase ?? 0)) * (s.amp ?? 0.03);
          d.point.copy(this.goal);
          d.point.x += swing;
        }
      }
      if (d.t < seconds) break;
      this.nextStep(d);
    }

    if (d.pose !== d.sentPose) {
      hand.poseId = d.pose;
      d.sentPose = d.pose;
      d.sentCurl = 0;
    }
    if (Math.abs(d.curl - d.sentCurl) > 0.02 || (d.curl === 0 && d.sentCurl !== 0)) {
      if (d.curl === 0) hand.clearFingerPoses();
      else for (const finger of CURL_FINGERS) hand.setFingerPose(finger, 'fist', d.curl);
      d.sentCurl = d.curl;
    }
    if (d.pinch !== d.sentPinch) {
      hand.updatePinchValue(d.pinch);
      d.sentPinch = d.pinch;
    }

    // Fingers point from the shoulder toward the work, tipped a little down,
    // unless a step has set the heading (the knife, the half turn, the carry).
    if (!d.yawFixed) {
      const sx = d.side === 0 ? -SHOULDER_X : SHOULDER_X;
      d.yawDeg = (Math.max(-1.4, Math.min(1.4, Math.atan2(-(d.point.x - sx), -(d.point.z - 0.06)))) * 180) / Math.PI;
    }
    let yaw = (d.yawDeg * Math.PI) / 180;
    const shake = this.shake[d.side];
    if (this.shaky) yaw += SHAKE_YAW * Math.sin(0.9 * this.clock + shake.phase[3]);
    // Holding the neta or the rice: the hand turns over, palm up, as a chef holds them.
    const holding = chef.hands[d.side].holding;
    // With a knife, as the cut wants the blade.
    const twist = (knifeTwist() * Math.PI) / 180;
    const wantRoll = holding === Held.Neta || holding === Held.Rice ? Math.PI : holding === Held.Knife ? (d.side === 1 ? -twist : twist) : 0;
    const rollStep = ROLL_RATE * delta;
    d.roll += Math.max(-rollStep, Math.min(rollStep, wantRoll - d.roll));
    this.euler.set(FINGER_PITCH, yaw, d.roll, 'YXZ');
    this.q.setFromEuler(this.euler);

    // Wrist = anchor target minus the measured wrist-to-anchor offset.
    const reader = d.side === 0 ? hands.left : hands.right;
    if (reader?.tracked) {
      this.anchorOf(reader, d.anchor, this.b);
      this.b.sub(reader.wrist); // world offset
      this.player.getWorldQuaternion(this.qRig);
      this.b.applyQuaternion(this.qRig.invert()); // to the rig's frame
    } else {
      this.b.copy(DEFAULT_OFFSET[d.anchor]).applyQuaternion(this.q);
    }
    // Shaky hands: the tracked point wobbles about where the hand means to be.
    this.noisy.copy(d.point);
    if (this.shaky) {
      const t = this.clock;
      const p = shake.phase;
      this.noisy.x += SHAKE_WOBBLE * Math.sin(1.3 * t + p[0]) + SHAKE_JITTER * (this.random() * 2 - 1);
      this.noisy.y += SHAKE_WOBBLE * Math.sin(1.7 * t + p[1]) + SHAKE_JITTER * (this.random() * 2 - 1);
      this.noisy.z += SHAKE_WOBBLE * Math.sin(1.1 * t + p[2]) + SHAKE_JITTER * (this.random() * 2 - 1);
    }
    this.wrist.copy(this.noisy).sub(this.b);

    const moved = Number.isNaN(d.sentWrist.x) || d.sentWrist.distanceToSquared(this.wrist) > 1e-6;
    if (moved || Math.abs(yaw - d.sentYaw) > 0.005 || Math.abs(d.roll - d.sentRoll) > 0.005) {
      // setPin copies its arrays, so it is only called while the hand moves.
      this.pinArray[0] = this.wrist.x;
      this.pinArray[1] = this.wrist.y;
      this.pinArray[2] = this.wrist.z;
      this.rotArray[0] = this.q.x;
      this.rotArray[1] = this.q.y;
      this.rotArray[2] = this.q.z;
      this.rotArray[3] = this.q.w;
      hand.setPin({ anchor: 'wrist', target: this.pinArray, wristRotation: this.rotArray });
      d.sentWrist.copy(this.wrist);
      d.sentYaw = yaw;
      d.sentRoll = d.roll;
    }
  }

  /** Shaky hands: now and then the emulator loses a hand for a moment (more often with the hands together). */
  private updateShake(delta: number, device: EmuDevice): void {
    const left = hands.left;
    const right = hands.right;
    const together = !!left?.tracked && !!right?.tracked && left.palm.distanceTo(right.palm) < TOGETHER_DISTANCE;
    for (const side of [0, 1] as const) {
      const s = this.shake[side];
      const hand = side === 0 ? device.hands.left : device.hands.right;
      if (s.lostUntil > 0) {
        if (this.shaky && this.clock < s.lostUntil) continue;
        hand.connected = true;
        s.lostUntil = 0;
        continue;
      }
      if (!this.shaky || this.random() >= (together ? LOSS_PER_SECOND_TOGETHER : LOSS_PER_SECOND) * delta) continue;
      const seconds = LOSS_MIN_SECONDS + (LOSS_MAX_SECONDS - LOSS_MIN_SECONDS) * this.random();
      s.lostUntil = this.clock + seconds;
      s.losses++;
      hand.connected = false;
      console.log(`[Practice] shaky: the ${side === 0 ? 'left' : 'right'} hand is lost for ${seconds.toFixed(2)} s${together ? ' (hands together)' : ''}`);
    }
  }

  private nextStep(d: DriverHand): void {
    d.index++;
    d.t = 0;
    d.start.copy(d.point);
    d.yawStart = d.yawDeg;
    d.curlStart = d.curl;
  }

  /** The rig-space goal of a move/rub step. */
  private stepGoal(_d: DriverHand, s: Step, out: Vector3): void {
    if (s.local) {
      out.copy(s.local);
    } else if (s.at) {
      out.copy(s.at);
      this.player.worldToLocal(out);
    }
    if (s.offset) out.add(s.offset);
  }

  /** Where the hand's current anchor is now, in the rig's frame. */
  private measured(d: DriverHand, out: Vector3): void {
    const reader = d.side === 0 ? hands.left : hands.right;
    if (reader?.tracked) {
      this.anchorOf(reader, d.anchor, out);
      this.player.worldToLocal(out);
    } else {
      out.copy(d.point);
    }
  }

  private anchorOf(reader: HandReader, anchor: Anchor, out: Vector3): Vector3 {
    return out.copy(anchor === 'palm' ? reader.palm : anchor === 'tip' ? reader.indexTip : reader.grasp);
  }

  // ---- key guide ------------------------------------------------------------------

  private buildPanel(): void {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 720;
    this.canvas.height = 628;
    this.texture = new CanvasTexture(this.canvas);
    this.panel = new Mesh(
      new PlaneGeometry(0.27, 0.221),
      new MeshBasicMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false }),
    );
    this.panel.name = 'PracticePanel';
    this.panel.renderOrder = 950;
    this.panel.position.set(-0.24, 0.1, -0.42);
    this.panel.visible = false;
    this.world.camera.add(this.panel);
  }

  private drawPanel(): void {
    const left = chef.hands[0].holding;
    const right = chef.hands[1].holding;
    const heading = progress.stage === NigiriStage.Carried ? `   Heading ${this.heading}` : '';
    const lost = this.shake[0].losses + this.shake[1].losses;
    const shaky = this.shaky ? `   Shaky (lost ${lost})` : '';
    const key = `${this.status}|${left}|${right}|${chef.open}|${progress.stage}|${heading}|${shaky}`;
    if (key === this.drawn) return;
    this.drawn = key;
    const ctx = this.canvas.getContext('2d')!;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.fillStyle = 'rgba(20,18,16,0.82)';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.fillStyle = '#FFF6E0';
    ctx.font = 'bold 32px sans-serif';
    ctx.fillText('PRACTICE  (P: exit)', 20, 42);
    ctx.font = 'bold 24px sans-serif';
    const lines = [
      'Drag: look     T: turn around     ` shaky hands (test)',
      '1 soap  2 wash  3 towel  C cloth  V wipe  B rinse',
      '4 take the order  5 selected  6 next  7 order it  8 restock  R back',
      'K knife   E knife into the rack   X cut   W wipe the blade',
      'N neta   J tezu   L hold, let go on the beat: rice',
      'Y wasabi   H hands   Z nori   U spread   I roll',
      'Space touch on the beat   F flip   G half turn',
      'M carry / let go   S serve',
      "Phone (a press a step): Shift+5 stage (all open)  Shift+7 go on",
      "  Shift+0 start it  Shift+; hands  Shift+' tool names  Shift+P headset menu",
      ', tea urn (Shift: ask for tea)   . tea to the tsukedai',
      "Tab: the master's step",
      `L ${left}  R ${right}  ${chef.open ? 'Open' : 'Closed'}  ${progress.stage}${heading}${shaky}`,
    ];
    lines.forEach((line, i) => ctx.fillText(line, 20, 90 + i * 44));
    ctx.fillStyle = '#8fd3ff';
    ctx.font = 'bold 25px sans-serif';
    ctx.fillText(`> ${this.status}`, 20, 90 + lines.length * 44 + 8);
    this.texture.needsUpdate = true;
  }
}
