import {
  CanvasTexture,
  createSystem,
  type Entity,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  type Sprite,
  SRGBColorSpace,
  Vector3,
} from '@iwsdk/core';
import { debugLines } from './debug.js';
import { display } from './display-settings.js';
import { chef, isAt, type Place } from './game-state.js';
import { aimOf, guideCardOn, guideProgress, type GuideText, guideText, isWay } from './guide-words.js';
import { sideX } from './handedness.js';
import { BACK_SPOT_Z, DRAIN_SPOT_X, RANGE_SPOT_X, SHELF_SPOT_X, SHELF_SPOT_Z, SINK_SPOT_X, TABLE_SPOT_X, WORK_SPOT_Z } from './layout.js';
import { masterApi } from './master-system.js';
import { phoneApi } from './phone-system.js';
import { Customer } from './sushi-components.js';
import { makeSideArrowSprite } from './text-sprites.js';
import { MASTER_WORD_IN_DEG, MASTER_WORD_OUT_DEG } from './tuning.js';

/** The card (m), and its canvas. */
const W = 0.4;
const H = 0.18;
const PX_PER_M = 2560;
/** Hung smaller than it is laid out (the owner, 2026-12-31: too big); under 0.65 its small letters are hard to read on the Quest. */
const SHOWN = 0.7;
/** The letters' sizes (m): what is done now is read at a glance, the rest is smaller. */
const NOW_EM = 0.032;
const HOW_EM = 0.0195;
const SMALL_EM = 0.0165;
const PAD = 0.014;
/**
 * Where it hangs: this far ahead of where the chef sits or stands, a little
 * under eye level (the owner, 2026-12-30: beyond the board). At the bar it
 * stands beside the customer, on the knife hand's side, so that their face
 * and their order stay in sight; behind the chef straight ahead, over the sink.
 */
const AHEAD = 0.66;
const BESIDE = 0.29;
const UP_FRONT = 1.14;
const UP_BACK = 1.05;
/** Before the sink the tap (and the mark over its lever) stands straight ahead: the card hangs to its right, as the chef sees it (facing back, that is toward -x). */
const BESIDE_TAP = -0.21;
/** Before the work table the hangiri on the wall is straight ahead: the card hangs to its left, over the soap. */
const BESIDE_TUB = 0.34;
const LEAN = -0.16;
/** The words are looked at again this often (s), and at once when the step changes. */
const LOOK_EVERY = 0.1;
/** A step the chef knows has no card; standing at it this long (s), it comes back. */
const STUCK_SECONDS = 8;
/** The mark over the place: its size, how far under the word's place it points, how it bobs (m). */
const MARK_SIZE = 0.05;
const MARK_DOWN = 0.05;
const MARK_BOB = 0.012;
/** The arrow to a place out of sight: this far ahead of the eyes, this far to the side and under where they look. */
const ARROW_AHEAD = 0.6;
const ARROW_SIDE = 0.25;
const ARROW_DOWN = 0.05;
/** A place counts as out of sight (or back in it) after this long (s), so that the arrow does not flicker. */
const ARROW_WAIT = 0.25;
const DEG = Math.PI / 180;

const FONT = '"Hiragino Sans", "Noto Sans CJK JP", "Noto Sans JP", sans-serif';
const PAPER = 'rgba(28,24,21,0.9)';
const INK = '#FFF6E0';
const FAINT = '#C9BDA4';
const LIT = '#FFD95E';

const SPOTS: Readonly<Record<Place, readonly [number, number]>> = {
  seat: [0, 0],
  table: [TABLE_SPOT_X, WORK_SPOT_Z],
  range: [RANGE_SPOT_X, BACK_SPOT_Z],
  sink: [SINK_SPOT_X, WORK_SPOT_Z],
  drain: [DRAIN_SPOT_X, WORK_SPOT_Z],
  shelf: [SHELF_SPOT_X, SHELF_SPOT_Z],
};

/**
 * The guide card (案内カード): one card in a fixed place, beyond the board
 * and a little under eye level, that says how far the stage is, what is done
 * now and how, and what comes next. It stays till the step is done; a mark
 * bobs over the place to act, and an arrow before the eyes shows the way
 * when that place is out of sight. The owner, 2026-12-30: the words that came
 * late, went away after three seconds and were smaller the longer they were
 * could not be followed. What was done three times is not said any more, as
 * with the master's words, whose place it takes (src/master-system.ts).
 *
 * On nigiri stage 1-1 and prep stage 1-1 so far (src/guide-words.ts).
 */
export class GuideCardSystem extends createSystem({
  customers: { required: [Customer] },
}) {
  private card!: Group;
  private canvas!: HTMLCanvasElement;
  private texture!: CanvasTexture;
  private mark!: Sprite;
  private arrows!: [Sprite, Sprite];
  private readonly text: GuideText = { head: '', now: '', how: '', next: '' };
  private readonly drawn: GuideText = { head: '', now: '', how: '', next: '' };
  private drawnBar = -1;
  private shown = false;
  private lookIn = 0;
  /** How long the step has been the same (s). */
  private still = 0;
  private lastSeen = '';
  private lastHow = '';
  private out = false;
  private outTime = 0;
  private time = 0;
  private readonly place = new Vector3();
  private readonly head = new Vector3();
  private readonly dir = new Vector3();
  private readonly q = new Quaternion();

  init(): void {
    if (!guideCardOn) return;
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.round(W * PX_PER_M);
    this.canvas.height = Math.round(H * PX_PER_M);
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 4;
    // Hands, the knife and the piece pass in front of it.
    const mesh = new Mesh(new PlaneGeometry(W, H), new MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false }));
    mesh.name = 'GuideCardFace';
    mesh.renderOrder = 5;
    this.card = new Group();
    this.card.name = 'GuideCard';
    this.card.add(mesh);
    this.card.scale.setScalar(SHOWN);
    this.card.visible = false;
    this.world.createTransformEntity(this.card);

    this.mark = makeSideArrowSprite('left');
    this.mark.name = 'GuideMark';
    // The arrowhead turned to point down.
    this.mark.material.rotation = Math.PI / 2;
    this.mark.scale.set(MARK_SIZE, MARK_SIZE, 1);
    this.arrows = [makeSideArrowSprite('left'), makeSideArrowSprite('right')];
    for (const s of [this.mark, ...this.arrows]) {
      s.visible = false;
      this.world.createTransformEntity(s);
    }
    debugLines.push(() => `Guide: ${this.shown ? `${this.text.now} | ${this.text.how} | next ${this.text.next}` : 'nothing'}`);
  }

  update(delta: number): void {
    if (!guideCardOn) return;
    this.time += delta;
    const { step } = masterApi;
    this.lookIn -= delta;
    this.still = step === this.lastStep ? this.still + delta : 0;
    if (this.lookIn <= 0 || step !== this.lastStep) {
      this.lookIn = LOOK_EVERY;
      this.lastStep = step;
      this.look();
    }
    this.card.visible = this.shown;
    if (this.shown) this.hang();
    this.point(delta);
  }
  private lastStep: typeof masterApi.step = null;

  /** What the card says now. */
  private look(): void {
    let made = 0;
    let asked = 0;
    for (const e of this.queries.customers.entities) {
      made = this.count(e, 'ordersDone');
      asked = this.count(e, 'orders');
    }
    this.shown = display.masterSteps && (!masterApi.known || this.still > STUCK_SECONDS) && !phoneApi.book && guideText(masterApi.step, masterApi.aim, made, asked, this.text);
    if (!this.shown) {
      if (this.lastSeen) console.log(`[Guide] off (${masterApi.known ? 'known' : 'nothing to say'}: ${masterApi.step ?? '-'})`);
      this.lastSeen = '';
      return;
    }
    const { text, drawn } = this;
    if (text.now !== this.lastSeen || text.how !== this.lastHow) {
      this.lastSeen = text.now;
      this.lastHow = text.how;
      console.log(`[Guide] ${text.head} | ${text.now} | ${text.how} | ${text.next}`);
    }
    const bar = guideProgress(masterApi.step);
    if (text.now === drawn.now && text.how === drawn.how && text.next === drawn.next && text.head === drawn.head && bar === this.drawnBar) return;
    Object.assign(drawn, text);
    this.drawnBar = bar;
    this.draw(bar);
  }

  private count(e: Entity, field: 'orders' | 'ordersDone'): number {
    return e.getValue(Customer, field) ?? 0;
  }

  /** Before the chef where they are, on the side they face. */
  private hang(): void {
    const [x, z] = SPOTS[chef.at !== 'seat' && isAt('seat') ? 'seat' : chef.stands];
    const back = chef.facingBack;
    const aside = back ? (chef.stands === 'sink' ? BESIDE_TAP : chef.stands === 'table' ? BESIDE_TUB : 0) : sideX(BESIDE);
    this.card.position.set(x + aside, back ? UP_BACK : UP_FRONT, z + (back ? AHEAD : -AHEAD));
    // Turned to the chef.
    this.card.rotation.set(LEAN, Math.atan2(-aside, back ? -AHEAD : AHEAD), 0, 'YXZ');
  }

  /** The mark over the place to act; out of sight, an arrow before the eyes to the side it is on. */
  private point(delta: number): void {
    const { step, aim } = masterApi;
    const goal = step && this.shown ? (isWay(step) && step.startsWith('turn') ? aimOf(step, aim) : step) : null;
    if (!goal || !masterApi.placeOf(goal, this.place)) {
      this.mark.visible = this.arrows[0].visible = this.arrows[1].visible = false;
      this.out = false;
      this.outTime = 0;
      return;
    }
    this.mark.visible = true;
    this.mark.position.copy(this.place);
    this.mark.position.y += Math.sin(this.time * 5) * MARK_BOB - MARK_DOWN;

    this.player.head.getWorldPosition(this.head);
    this.dir.set(0, 0, -1).applyQuaternion(this.player.head.getWorldQuaternion(this.q));
    const yaw = Math.atan2(-this.dir.x, -this.dir.z);
    // To the left is positive.
    let off = Math.atan2(-(this.place.x - this.head.x), -(this.place.z - this.head.z)) - yaw;
    off = Math.atan2(Math.sin(off), Math.cos(off));
    // How far to the side it is as the eyes see it (a place just below the chin is not to the side); behind the chef, by its bearing.
    const dx = this.place.x - this.head.x;
    const dy = this.place.y - this.head.y;
    const dz = this.place.z - this.head.z;
    const aside = Math.abs(off) > Math.PI / 2 ? Math.abs(off) : Math.asin((Math.abs(Math.sin(off)) * Math.hypot(dx, dz)) / Math.max(0.01, Math.hypot(dx, dy, dz)));
    const out = aside > (this.out ? MASTER_WORD_IN_DEG : MASTER_WORD_OUT_DEG) * DEG;
    this.outTime = out === this.out ? 0 : this.outTime + delta;
    if (this.outTime > ARROW_WAIT) {
      this.out = out;
      this.outTime = 0;
    }
    const left = off > 0;
    this.arrows[0].visible = this.out && left;
    this.arrows[1].visible = this.out && !left;
    if (!this.out) return;
    const slide = ARROW_SIDE + 0.02 * ((this.time / 0.7) % 1);
    const arrow = this.arrows[left ? 0 : 1];
    const side = left ? -slide : slide;
    arrow.position.set(
      this.head.x - Math.sin(yaw) * ARROW_AHEAD + Math.cos(yaw) * side,
      this.head.y + this.dir.y * ARROW_AHEAD - ARROW_DOWN,
      this.head.z - Math.cos(yaw) * ARROW_AHEAD - Math.sin(yaw) * side,
    );
  }

  private draw(bar: number): void {
    const ctx = this.canvas.getContext('2d')!;
    const { width: cw, height: ch } = this.canvas;
    const px = PX_PER_M;
    const pad = PAD * px;
    const inner = cw - pad * 2;
    const { head, now, how, next } = this.text;
    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = PAPER;
    ctx.beginPath();
    ctx.roundRect(0, 0, cw, ch, 0.012 * px);
    ctx.fill();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    // How far it is.
    ctx.fillStyle = FAINT;
    this.line(ctx, head, SMALL_EM * px, pad, 0.018 * px, inner);
    ctx.fillStyle = 'rgba(255,246,224,0.2)';
    ctx.fillRect(pad, 0.031 * px, inner, 0.0025 * px);
    ctx.fillStyle = LIT;
    ctx.fillRect(pad, 0.031 * px, inner * Math.min(1, bar), 0.0025 * px);
    // What is done now.
    ctx.fillStyle = LIT;
    this.line(ctx, now, NOW_EM * px, pad, 0.0605 * px, inner);
    // How: on two lines if it takes them.
    ctx.fillStyle = INK;
    const lines = this.wrap(ctx, how, HOW_EM * px, inner);
    const step = HOW_EM * 1.3 * px;
    const mid = 0.1105 * px;
    lines.forEach((l, i) => this.line(ctx, l, HOW_EM * px, pad, mid + (i - (lines.length - 1) / 2) * step, inner));
    // What comes next.
    if (next) {
      ctx.fillStyle = FAINT;
      this.line(ctx, `${display.language === 'ja' ? '次：' : 'Next: '}${next}`, SMALL_EM * px, pad, 0.162 * px, inner);
    }
    this.texture.needsUpdate = true;
  }

  /** One line of letters, narrowed only if it would run over the card's edge. */
  private line(ctx: CanvasRenderingContext2D, text: string, size: number, x: number, y: number, width: number): void {
    ctx.font = `bold ${size}px ${FONT}`;
    ctx.fillText(text, x, y, width);
  }

  /** Two lines at most: broken after a comma or at a space near the middle, else where the first is full. */
  private wrap(ctx: CanvasRenderingContext2D, text: string, size: number, width: number): string[] {
    ctx.font = `bold ${size}px ${FONT}`;
    const all = ctx.measureText(text).width;
    if (all <= width) return text ? [text] : [];
    let best = -1;
    let bestOff = Infinity;
    for (let i = 1; i < text.length; i++) {
      if (!'、：, '.includes(text[i - 1])) continue;
      const w = ctx.measureText(text.slice(0, i)).width;
      if (w > width || all - w > width) continue;
      const off = Math.abs(w - all / 2);
      if (off < bestOff) {
        bestOff = off;
        best = i;
      }
    }
    if (best < 0) {
      best = text.length;
      while (best > 1 && ctx.measureText(text.slice(0, best)).width > width) best--;
    }
    return [text.slice(0, best).trimEnd(), text.slice(best).trimStart()];
  }
}
