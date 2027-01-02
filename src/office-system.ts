import {
  CanvasTexture,
  createSystem,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  type Sprite,
  Vector3,
} from '@iwsdk/core';
import { debugLines } from './debug.js';
import { dayTally } from './day-tally.js';
import { COLOR_HINT, glowObject } from './feedback.js';
import { chef, day, type Side, tea } from './game-state.js';
import { hands } from './hands.js';
import { CUSTOMER_SEAT_Z, TSUKEDAI_CHEF_Z } from './layout.js';
import { phoneApi } from './phone-system.js';
import { GAZE_CONE_DEG, gazeOff, GazePinch } from './gaze.js';
import { heldOut, POINT_ACROSS_DEG, POINT_LATCH_SECONDS, pointOff } from './pointing.js';
import { BOOKS_SHEET_HEIGHT, BOOKS_SHEET_WIDTH } from './scene-assets/shop-props.scene-asset.js';
import { playPress } from './sfx.js';
import { averagePoints, CLEAR_POINTS, finishStage, stage, stageWords } from './stage.js';
import { stations } from './station-system.js';
import { teaApi } from './tea-system.js';
import { Held, StationKind } from './sushi-components.js';
import { makeTextSprite, setSpriteText } from './text-sprites.js';

const SHEET_W = 512;
const SHEET_H = Math.round((SHEET_W * BOOKS_SHEET_HEIGHT) / BOOKS_SHEET_WIDTH);

type Target = 'phone' | 'urn';
const TARGETS: readonly Target[] = ['phone', 'urn'];
/** Each target's rough radius, for looking at it (eye tracking). */
const TARGET_RADIUS: Record<Target, number> = { phone: 0.1, urn: 0.08 };
/** The grades a served piece gets (src/scoring.ts), in the order the board lists them, and each one's ink. */
const GRADES = ['Excellent', 'Good', 'Poor', 'Bad'] as const;
const GRADE_INK: Record<(typeof GRADES)[number], string> = { Excellent: '#2E6B2E', Good: '#2B2118', Poor: '#2B2118', Bad: '#A3242E' };

/** Draws one line of text, its font shrunk (down to 14 px) until it fits the width. */
function fitText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, px: number): void {
  ctx.font = `${px}px sans-serif`;
  while (px > 14 && ctx.measureText(text).width > width) ctx.font = `${--px}px sans-serif`;
  ctx.fillText(text, x, y);
}

/** One line of the results: its label on the left, its number on the right in `ink`. */
function figureRow(ctx: CanvasRenderingContext2D, label: string, n: number, ink: string, y: number, px: number): void {
  const value = String(n);
  ctx.textAlign = 'right';
  ctx.font = `bold ${px}px sans-serif`;
  ctx.fillStyle = ink;
  ctx.fillText(value, SHEET_W - 24, y);
  // The label shrinks to fit beside the figure.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#2B2118';
  fitText(ctx, label, 24, y, SHEET_W - 48 - ctx.measureText(value).width - 16, px);
}

/**
 * The office corner (帳場) on the aisle's right end wall, out of the
 * customers' way: the black telephone on its shelf and the stage's results.
 * Both are out of reach from the seat: point at one with the index finger
 * and pinch.
 *  - The phone (any time): the handset comes up with the phone book
 *    (src/phone-system.ts, src/phone-book-system.ts): the settings and the
 *    way on to the next stage are chosen from it.
 *  - The hot-water urn under the phone (when a customer asks for tea): a
 *    cup is poured, out of the customers' sight, and set down at hand
 *    (src/tea-system.ts).
 *  - The board on the wall over the phone keeps the stage's results up to
 *    date: the pieces served, how many of each grade, and the points; when
 *    the last customer has left they are final, and a word over the counter
 *    says so.
 */
export class OfficeSystem extends createSystem({}) {
  private time = 0;
  private readonly lastPointed: [number, number] = [-10, -10];
  private readonly pointedAt: [Target | null, Target | null] = [null, null];
  private glowing: Target | null = null;
  private readonly gazePinch = new GazePinch<Target>();
  private urn: Object3D | null = null;
  private sheet: { canvas: HTMLCanvasElement; texture: CanvasTexture } | null = null;
  private drawn = '';
  private notice!: Sprite;
  private noticeTime = 0;
  private readonly head = new Vector3();

  init(): void {
    this.notice = makeTextSprite(' ', { width: 0.6 });
    this.notice.name = 'ClosedNotice';
    this.notice.visible = false;
    this.notice.position.set(0, 1.45, (TSUKEDAI_CHEF_Z + CUSTOMER_SEAT_Z) / 2);
    this.world.createTransformEntity(this.notice);
    debugLines.push(() => {
      const state = day.closed ? 'closed' : day.closing ? 'last orders' : chef.open ? 'open' : 'not open yet';
      return `Stage ${stage.id}: served ${dayTally.served} | ${state}`;
    });
  }

  update(delta: number): void {
    this.time += delta;
    if (!this.sheet) this.find();
    if (!this.urn) this.urn = this.world.scene.getObjectByName('TeaUrn') ?? null;
    if (this.noticeTime > 0) {
      this.noticeTime -= delta;
      if (this.noticeTime <= 0) this.notice.visible = false;
    }
    this.updateResults();
    this.updatePointing();
  }

  private enabled(t: Target): boolean {
    // The office corner is worked from the stool (from the back row a point at the board could line up with it).
    if (chef.at !== 'seat') return false;
    // With its card open the phone has nothing more to be pointed at for: the card's own last line hangs up (a second pinch at the phone used to shut a card not yet seen).
    if (t === 'phone') return phoneApi.ready() && !phoneApi.book;
    return chef.open && !!this.urn && tea.wanted && tea.cup === 'none';
  }

  private where(t: Target): Vector3 {
    return t === 'urn' ? tea.urnAt : phoneApi.at;
  }

  /** Point at the phone or the urn and pinch: the nearest one pointed at, within the latch, is pressed. */
  private updatePointing(): void {
    let glow: Target | null = null;
    let pressed = false;
    this.player.head.getWorldPosition(this.head);
    for (const side of [chef.netaSide, chef.riceSide] as Side[]) {
      const hand = hands.all[side];
      if (!hand.tracked || chef.hands[side].holding !== Held.None) continue;
      // Only with the hand held out pointing (a pinch at work on the board is not a call).
      if (!heldOut(hand, this.head)) {
        if (hand.pinchStart) this.pointedAt[side] = null;
        continue;
      }
      let best: Target | null = null;
      let off: number = POINT_ACROSS_DEG;
      for (const t of TARGETS) {
        if (!this.enabled(t)) continue;
        const o = pointOff(hand, this.where(t));
        if (o < off) {
          off = o;
          best = t;
        }
      }
      if (best) {
        this.pointedAt[side] = best;
        this.lastPointed[side] = this.time;
        glow = best;
      }
      // The pinch bends the index finger: it counts if it pointed just before.
      const chosen = this.pointedAt[side];
      if (!hand.pinchStart || !chosen || this.time - this.lastPointed[side] > POINT_LATCH_SECONDS) continue;
      this.pointedAt[side] = null;
      if (!this.enabled(chosen)) continue;
      this.press(chosen);
      pressed = true;
      glow = null;
      break;
    }
    // Eye tracking (the glasses): look at one and pinch with an empty hand.
    const seen = this.gazed();
    if (pressed) this.gazePinch.cancel();
    else {
      if (seen) glow = seen;
      const chosen = this.gazePinch.update(seen);
      if (chosen && this.enabled(chosen)) {
        this.press(chosen);
        glow = null;
      }
    }
    if (glow !== this.glowing) {
      if (this.glowing) this.glowTarget(this.glowing, false);
      if (glow) this.glowTarget(glow, true);
      this.glowing = glow;
    }
  }

  private press(t: Target): void {
    playPress();
    if (t === 'phone') phoneApi.call();
    else teaApi.pour();
  }

  /** The target the eyes are on, if any (the nearest to the gaze). */
  private gazed(): Target | null {
    let best: Target | null = null;
    let off = GAZE_CONE_DEG;
    for (const t of TARGETS) {
      if (!this.enabled(t)) continue;
      const o = gazeOff(this.player, this.where(t), TARGET_RADIUS[t]);
      if (o < off) {
        off = o;
        best = t;
      }
    }
    return best;
  }

  private glowTarget(t: Target, on: boolean): void {
    const object = t === 'phone' ? stations.get(StationKind.Phone)?.entity.object3D : this.urn;
    if (object) glowObject(object, on ? COLOR_HINT : null);
  }

  /** The results board (the books-board asset) comes with the scene: give its sheet a page once it is there. */
  private find(): void {
    // A placed asset's root takes the scene node's name: find it by a part with its own name.
    const sheet = this.world.scene.getObjectByName('BooksSheet');
    if (!sheet) return;
    const canvas = document.createElement('canvas');
    canvas.width = SHEET_W;
    canvas.height = SHEET_H;
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    const page = new Mesh(new PlaneGeometry(BOOKS_SHEET_WIDTH * 0.96, BOOKS_SHEET_HEIGHT * 0.96), new MeshStandardMaterial({ map: texture, roughness: 0.9 }));
    page.name = 'BooksPage';
    // The plane faces +Z; the board's front is -Z.
    page.rotation.y = Math.PI;
    page.position.set(0, -0.015, -0.0145);
    sheet.parent!.add(page);
    this.sheet = { canvas, texture };
  }

  // ---- the day's results ------------------------------------------------------------

  /** Redrawn only when a figure changes (a piece served), and once more when the stage is over. */
  private updateResults(): void {
    if (!this.sheet) return;
    const key = `${dayTally.served}|${day.closed}|${stage.version}`;
    if (key === this.drawn) return;
    this.drawn = key;
    const grades = dayTally.grades;
    const graded = dayTally.served;
    const points = averagePoints(grades);
    if (day.closed && !stage.over) {
      // The stage's last customer has left: its points are final (a clear unlocks the next).
      finishStage(points);
      setSpriteText(
        this.notice,
        stage.clear ? `Stage ${stage.id} clear! ${points} points` : `${points} points: ${CLEAR_POINTS} to clear`,
        { color: stage.clear ? '#FFD86B' : '#ffffff' },
      );
      this.notice.visible = true;
      // It stays up: the phone is the way on.
      this.noticeTime = Infinity;
      console.log(`[Stage] ${stage.id} over: ${points} points, ${stage.clear ? 'clear' : 'not cleared'}`);
    }
    const ctx = this.sheet.canvas.getContext('2d')!;
    ctx.fillStyle = '#F7F3EA';
    ctx.fillRect(0, 0, SHEET_W, SHEET_H);
    ctx.fillStyle = '#2B2118';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.font = 'bold 40px sans-serif';
    const title = `Stage ${stage.id}`;
    ctx.fillText(day.closed ? `${title}: ${stage.clear ? 'CLEAR' : 'not yet'}` : title, SHEET_W / 2, 50);
    ctx.fillStyle = '#5B5348';
    fitText(ctx, `${stageWords()}. Clear at ${CLEAR_POINTS} points`, SHEET_W / 2, 88, SHEET_W - 40, 20);
    // The pieces served, underlined; then each grade on a ruled line.
    let y = 150;
    figureRow(ctx, 'Served', graded, '#2B2118', y, 34);
    ctx.fillStyle = '#2B2118';
    ctx.fillRect(24, y + 28, SHEET_W - 48, 3);
    y += 78;
    ctx.strokeStyle = '#C9D4E0';
    ctx.lineWidth = 2;
    for (const g of GRADES) {
      ctx.beginPath();
      ctx.moveTo(20, y + 24);
      ctx.lineTo(SHEET_W - 20, y + 24);
      ctx.stroke();
      figureRow(ctx, g, grades[g], GRADE_INK[g], y, 28);
      y += 50;
    }
    // The stage's points so far: the grades averaged (Excellent 100, Good 75, Poor 40, Bad 0).
    figureRow(ctx, 'Points (average)', points, points >= CLEAR_POINTS ? '#2E6B2E' : '#A3242E', y + 6, 30);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#5B5348';
    if (day.closed) fitText(ctx, 'Point at the phone and pinch to go on.', SHEET_W / 2, SHEET_H - 26, SHEET_W - 32, 22);
    this.sheet.texture.needsUpdate = true;
  }
}
