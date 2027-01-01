import { pause, RESUME_GRACE_MS } from './pause.js';
import { Matrix4, Quaternion, Vector3, type XRInputManager } from '@iwsdk/core';

export type Handedness = 'left' | 'right';

/**
 * Reads one tracked hand each frame and derives the two gestures this app
 * uses: pinch (thumb tip touching index tip) and fist (fingers curled into
 * the palm). Also exposes the palm point (the middle of the hand, for the
 * judgments), the palm's skin and the way it faces (where a held neta or
 * rice lies, whichever way the hand is turned) and the grasp point (between
 * thumb and index, where a pinched item sits).
 *
 * Joint transforms come from IWSDK's hand adapter relative to the grip space;
 * they are converted to world space here. No allocation per frame.
 */

const SQUEEZE_JOINTS: ReadonlyArray<readonly [string, string]> = [
  ['middle-finger-tip', 'middle-finger-phalanx-proximal'],
  ['ring-finger-tip', 'ring-finger-phalanx-proximal'],
  ['pinky-finger-tip', 'pinky-finger-phalanx-proximal'],
];
/** The three fingers that hook into the rice (the thumb stays closed): each one's joints from its knuckle to its tip. */
const HOOK_JOINTS: ReadonlyArray<readonly [string, string, string, string]> = (['index', 'middle', 'ring'] as const).map(
  (f) => [`${f}-finger-phalanx-proximal`, `${f}-finger-phalanx-intermediate`, `${f}-finger-phalanx-distal`, `${f}-finger-tip`] as const,
);
/** The pinching fingers' line, seen from above, has a heading only when at least this long (m). */
const PINCH_LINE_MIN = 0.012;
const RAD_TO_DEG = 180 / Math.PI;
/** Tip-to-knuckle distance (m) treated as fully open / fully closed. */
const CURL_OPEN_DISTANCE = 0.075;
const CURL_CLOSED_DISTANCE = 0.035;
/**
 * Set for real hands (Quest 3S, first headset test 2026-12-17), not the
 * emulator's perfect poses: a tracked fist seldom reads as fully closed, and
 * touching fingertips read 1-2 cm apart (the joints lie inside the fingers).
 * The wide gap between ON and OFF keeps a wavering reading from letting go.
 */
const FIST_ON = 0.6;
const FIST_OFF = 0.4;
/** A fist closed for certain: where a fist must hold a step back (see tightFist). */
const TIGHT_FIST_ON = 0.8;
const TIGHT_FIST_OFF = 0.55;
/** Pinch strength: 1 at 0.8 cm between the fingertips, 0 at 5 cm. ON = 2.1 cm, OFF = 3.3 cm. */
const PINCH_ON = 0.7;
const PINCH_OFF = 0.4;
/**
 * A hand the headset loses for less than this keeps its last pose, pinch and
 * fist. Hand tracking drops a hand now and then (one hand hiding the other
 * while shaping a piece, a fast move), and every pinch would otherwise let
 * go of what it holds (Meta's hand design guides ask apps to decide this).
 * Longer than this, the hand is gone and lets go.
 */
export const LOST_GRACE_MS = 400;

/** From the palm point (on the bones) out to the palm's skin (m). */
const PALM_SKIN = 0.015;
const WORLD_UP = new Vector3(0, 1, 0);

/** Frames of grasp history kept (a few hundred ms at 72-90 fps). */
const GRASP_RING = 24;
/** The fingers move the grasp point as they close: a pinch is judged where it was this long before. */
export const PINCH_LOOKBACK_MS = 150;

/** Into -180..180. */
const wrapDeg = (d: number): number => d - 360 * Math.round(d / 360);

/** Every joint within this of the first one (m, each axis): no hand has that shape. */
const ONE_POINT = 0.002;
function onOnePoint(joints: Float32Array): boolean {
  for (let i = 16; i + 15 < joints.length; i += 16) {
    for (let k = 12; k < 15; k++) if (Math.abs(joints[i + k] - joints[k]) > ONE_POINT) return false;
  }
  return true;
}

export class HandReader {
  /** The middle of the hand, on the bones: what the judgments measure. */
  readonly palm = new Vector3();
  /** The way the palm faces (unit; the wrist joint's -Y in WebXR's hand axes). */
  readonly palmNormal = new Vector3(0, 1, 0);
  /** On the palm's skin: where a held neta or rice lies. */
  readonly palmSurface = new Vector3();
  /**
   * How the palm is tipped from lying flat, face up, keeping the fingers'
   * heading: a held piece turned by it lies on the palm whichever way the
   * hand is turned (palm down, it hangs under the hand).
   */
  readonly palmTilt = new Quaternion();
  readonly grasp = new Vector3();
  /** Index fingertip: used to dab wasabi. */
  readonly indexTip = new Vector3();
  /** Middle fingertip (world). */
  readonly middleTip = new Vector3();
  readonly wrist = new Vector3();
  /** The way the hand is turned (the wrist joint's rotation, world). */
  readonly wristQ = new Quaternion();
  /** The thumb's tip from the wrist (world): it goes along when the wrist is truly turned. */
  readonly thumbReach = new Vector3();
  /** The grasp point over the last frames (a ring), for pinchPoint. */
  private readonly graspRing = new Float32Array(GRASP_RING * 3);
  private readonly graspTime = new Float64Array(GRASP_RING);
  private graspHead = 0;
  /** Unit vector from the wrist toward the knuckles, projected flat. */
  readonly fingerDir = new Vector3(0, 0, -1);
  /** Heading of fingerDir in degrees: 0 = forward (-Z), +90 = left. */
  yawDeg = 0;
  tracked = false;
  /** 0 = open hand, 1 = closed fist. */
  curl = 0;
  /**
   * How far the index, middle and ring fingers are hooked: the bend of each
   * one's two outer joints added up (degrees; 0 = straight), averaged. The
   * knuckles do not count, so a flat hand bent at the knuckles reads open.
   */
  hookDeg = 0;
  /**
   * How far the hand has turned about the vertical since it was first seen
   * (degrees, a running total; + = anticlockwise from above). Unlike yawDeg
   * it holds with the fingers pointing down, twisting like a dial.
   */
  turnDeg = 0;
  /** The same total for the line from the thumb to the index finger: a piece turned between the fingers. */
  pinchTurnDeg = 0;
  fist = false;
  fistStart = false;
  fistEnd = false;
  /**
   * Closed for certain. Steps that a fist blocks (setting the rice on the
   * neta, rolling it over) ask this, so that a hand merely curled round the
   * rice does not block them.
   */
  tightFist = false;
  /** How nearly the thumb and index tips touch: 0 = apart, 1 = touching. */
  pinchStrength = 0;
  pinch = false;
  pinchStart = false;
  pinchEnd = false;

  /** When the hand went missing (ms, performance.now), -1 while it is seen. */
  private lostAt = -1;
  private jointIndex = new Map<string, number>();
  private indexedCount = -1;
  private readonly mat = new Matrix4();
  private readonly flatBasis = new Matrix4();
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly fingers = new Vector3();
  private readonly flatFingers = new Vector3();
  private readonly side = new Vector3();
  private readonly c = new Vector3();
  private readonly lastWristQ = new Quaternion();
  private hasLastWrist = false;
  private lastPinchLine = Number.NaN;

  constructor(
    readonly handedness: Handedness,
    private readonly xr: XRInputManager,
  ) {}

  /**
   * Where the pinch was aimed: the grasp point PINCH_LOOKBACK_MS before (or
   * the oldest kept), since closing the fingers moves it by some centimetres.
   */
  pinchPoint(out: Vector3, lookbackMs = PINCH_LOOKBACK_MS): Vector3 {
    const want = performance.now() - lookbackMs;
    let best = this.graspHead;
    for (let k = 0; k < GRASP_RING; k++) {
      const i = (this.graspHead - k + GRASP_RING) % GRASP_RING;
      if (this.graspTime[i] === 0) break;
      best = i;
      if (this.graspTime[i] <= want) break;
    }
    return out.set(this.graspRing[best * 3], this.graspRing[best * 3 + 1], this.graspRing[best * 3 + 2]);
  }

  update(): void {
    const adapter = this.xr.visualAdapters.hand[this.handedness];
    const joints = adapter.jointTransforms;
    const grip = adapter.gripSpace;
    this.fistStart = this.fistEnd = this.pinchStart = this.pinchEnd = false;
    // Joints never filled in since the hand came (all zeros: the headset announces a hand before it sees it) would read as a closed fist;
    // so would those of a hand gone out of its sight, which the Quest puts all on one point.
    if (!joints || !grip || adapter.jointSpaces.length === 0 || joints[15] === 0 || onOnePoint(joints)) {
      if (this.tracked) {
        // Lost only for a moment: hold the last pose and grip.
        const now = performance.now();
        // A pause is not time lost: the grace starts again when the game goes on, and is longer then.
        if (this.lostAt < 0 || this.lostAt < pause.resumedAt) this.lostAt = now;
        const grace = pause.resumedAt > 0 && now - pause.resumedAt < RESUME_GRACE_MS ? RESUME_GRACE_MS : LOST_GRACE_MS;
        if (now - this.lostAt < grace) return;
        this.lostAt = -1;
        this.tracked = false;
        this.fistEnd = this.fist;
        this.pinchEnd = this.pinch;
        this.fist = this.tightFist = this.pinch = false;
        this.curl = this.hookDeg = this.pinchStrength = 0;
        this.hasLastWrist = false;
        this.lastPinchLine = Number.NaN;
      }
      return;
    }
    this.tracked = true;
    this.lostAt = -1;
    if (this.indexedCount !== adapter.jointSpaces.length) {
      this.jointIndex.clear();
      adapter.jointSpaces.forEach((space, i) =>
        this.jointIndex.set(space.jointName, i),
      );
      this.indexedCount = adapter.jointSpaces.length;
    }
    grip.updateWorldMatrix(true, false);

    // Palm: between the middle-finger metacarpal and its knuckle.
    this.jointWorld('middle-finger-metacarpal', joints, grip.matrixWorld, this.a);
    this.jointWorld('middle-finger-phalanx-proximal', joints, grip.matrixWorld, this.b);
    this.palm.addVectors(this.a, this.b).multiplyScalar(0.5);

    // Grasp: between thumb tip and index tip.
    this.jointWorld('thumb-tip', joints, grip.matrixWorld, this.a);
    this.jointWorld('index-finger-tip', joints, grip.matrixWorld, this.b);
    this.grasp.addVectors(this.a, this.b).multiplyScalar(0.5);
    this.graspHead = (this.graspHead + 1) % GRASP_RING;
    this.graspRing[this.graspHead * 3] = this.grasp.x;
    this.graspRing[this.graspHead * 3 + 1] = this.grasp.y;
    this.graspRing[this.graspHead * 3 + 2] = this.grasp.z;
    this.graspTime[this.graspHead] = performance.now();
    this.indexTip.copy(this.b);
    this.jointWorld('middle-finger-tip', joints, grip.matrixWorld, this.middleTip);

    this.jointWorld('wrist', joints, grip.matrixWorld, this.wrist);
    this.thumbReach.subVectors(this.a, this.wrist);
    this.updatePalmFacing(joints, grip.matrixWorld);
    this.updateTurn(joints, grip.matrixWorld);
    this.updateHook(joints, grip.matrixWorld);
    this.jointWorld('middle-finger-phalanx-proximal', joints, grip.matrixWorld, this.a);
    this.a.sub(this.wrist);
    this.a.y = 0;
    if (this.a.lengthSq() > 1e-6) {
      this.fingerDir.copy(this.a).normalize();
      this.yawDeg = (Math.atan2(-this.fingerDir.x, -this.fingerDir.z) * 180) / Math.PI;
    }

    // Curl: how close the three outer fingertips are to their knuckles.
    let curl = 0;
    for (const [tip, knuckle] of SQUEEZE_JOINTS) {
      this.jointWorld(tip, joints, grip.matrixWorld, this.a);
      this.jointWorld(knuckle, joints, grip.matrixWorld, this.b);
      const d = this.a.distanceTo(this.b);
      const t = (CURL_OPEN_DISTANCE - d) / (CURL_OPEN_DISTANCE - CURL_CLOSED_DISTANCE);
      curl += Math.min(1, Math.max(0, t));
    }
    this.curl = curl / SQUEEZE_JOINTS.length;

    const wasFist = this.fist;
    this.fist = wasFist ? this.curl > FIST_OFF : this.curl > FIST_ON;
    this.tightFist = this.curl > (this.tightFist ? TIGHT_FIST_OFF : TIGHT_FIST_ON);
    this.fistStart = this.fist && !wasFist;
    this.fistEnd = !this.fist && wasFist;

    const strength = (this.pinchStrength = adapter.getPinchStrength());
    const select = this.xr.getSelectState(this.handedness).active;
    const wasPinch = this.pinch;
    this.pinch = select || (wasPinch ? strength > PINCH_OFF : strength > PINCH_ON);
    this.pinchStart = this.pinch && !wasPinch;
    this.pinchEnd = !this.pinch && wasPinch;
  }

  /** The turning totals: this frame's turn of the wrist, and of the thumb-to-index line, about the vertical. */
  private updateTurn(joints: Float32Array, gripWorld: Matrix4): void {
    const index = this.jointIndex.get('wrist');
    if (index !== undefined) {
      this.mat.fromArray(joints, index * 16).premultiply(gripWorld);
      this.wristQ.setFromRotationMatrix(this.mat);
      if (this.hasLastWrist) {
        // now × last⁻¹ is the turn since the last frame, in world axes: its twist about Y.
        const q = this.lastWristQ.invert().premultiply(this.wristQ);
        this.turnDeg += wrapDeg(2 * Math.atan2(q.y, q.w) * RAD_TO_DEG);
      }
      this.lastWristQ.copy(this.wristQ);
      this.hasLastWrist = true;
    }
    // From the last joints, not the tips: those touch in a pinch, and their line would jitter.
    this.jointWorld('thumb-phalanx-distal', joints, gripWorld, this.a);
    this.jointWorld('index-finger-phalanx-distal', joints, gripWorld, this.b);
    this.b.sub(this.a);
    if (Math.hypot(this.b.x, this.b.z) < PINCH_LINE_MIN) {
      this.lastPinchLine = Number.NaN;
      return;
    }
    const line = Math.atan2(-this.b.x, -this.b.z) * RAD_TO_DEG;
    if (!Number.isNaN(this.lastPinchLine)) this.pinchTurnDeg += wrapDeg(line - this.lastPinchLine);
    this.lastPinchLine = line;
  }

  private updateHook(joints: Float32Array, gripWorld: Matrix4): void {
    let sum = 0;
    for (const [knuckle, middle, outer, tip] of HOOK_JOINTS) {
      this.jointWorld(knuckle, joints, gripWorld, this.a);
      this.jointWorld(middle, joints, gripWorld, this.b);
      this.jointWorld(outer, joints, gripWorld, this.c);
      this.a.subVectors(this.b, this.a);
      this.b.subVectors(this.c, this.b);
      sum += this.a.angleTo(this.b);
      this.jointWorld(tip, joints, gripWorld, this.a);
      this.a.sub(this.c);
      sum += this.b.angleTo(this.a);
    }
    this.hookDeg = (sum / HOOK_JOINTS.length) * RAD_TO_DEG;
  }

  /**
   * The palm's way of facing, its skin, and its tilt, from the wrist joint's
   * axes (WebXR hand joints: -Z toward the fingers, -Y out of the palm).
   */
  private updatePalmFacing(joints: Float32Array, gripWorld: Matrix4): void {
    const index = this.jointIndex.get('wrist');
    if (index === undefined) return;
    this.mat.fromArray(joints, index * 16).premultiply(gripWorld);
    this.palmNormal.setFromMatrixColumn(this.mat, 1).normalize().negate();
    this.fingers.setFromMatrixColumn(this.mat, 2).normalize().negate();
    this.palmSurface.copy(this.palm).addScaledVector(this.palmNormal, PALM_SKIN);

    // Tilt = the hand's frame (up: the palm, forward: the fingers) times the
    // inverse of the same hand lying flat, face up, with the same heading.
    this.flatFingers.set(this.fingers.x, 0, this.fingers.z);
    // Fingers straight up or down: no heading to keep; the last tilt stays.
    if (this.flatFingers.lengthSq() < 1e-6) return;
    this.flatFingers.normalize();
    // Basis columns (x, y, z), forward = -z: x = y × z = forward × up.
    this.side.crossVectors(this.fingers, this.palmNormal);
    this.a.copy(this.fingers).negate();
    this.mat.makeBasis(this.side, this.palmNormal, this.a);
    this.side.crossVectors(this.flatFingers, WORLD_UP);
    this.b.copy(this.flatFingers).negate();
    this.flatBasis.makeBasis(this.side, WORLD_UP, this.b).transpose();
    this.palmTilt.setFromRotationMatrix(this.mat.multiply(this.flatBasis));
  }

  private jointWorld(
    name: string,
    joints: Float32Array,
    gripWorld: Matrix4,
    out: Vector3,
  ): void {
    const index = this.jointIndex.get(name);
    if (index === undefined) {
      out.set(0, -10, 0);
      return;
    }
    this.mat.fromArray(joints, index * 16);
    out.setFromMatrixPosition(this.mat).applyMatrix4(gripWorld);
  }
}
