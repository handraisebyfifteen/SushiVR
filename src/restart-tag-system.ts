import { CanvasTexture, createSystem, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Vector3 } from '@iwsdk/core';
import { chef } from './game-state.js';
import { sideSign } from './handedness.js';
import { hands } from './hands.js';
import { placeApi } from './place-system.js';
import { playPress } from './sfx.js';
import { restart } from './stage.js';
import { stations } from './station-system.js';
import { Held, StationKind } from './sushi-components.js';

/** The tag: this wide, up to three lines of this height (m). */
const W = 0.17;
const ROWS = 3;
const ROW_H = 0.045;
const PX_PER_M = 2600;
/** From the board's middle: out to the neta hand's side, up over the nori tin, clear of the hands' work. */
const TAG_X = -0.44;
const TAG_UP = 0.36;
/** A pinch counts this close to the tag's face (m), and not again for this long (s). */
const PINCH_DEPTH = 0.06;
const PINCH_GAP = 0.4;
/** Asked "sure?" and not answered for this long (s), it goes back. */
const ASK_SECONDS = 6;

const INK = '#2B2118';
const PAPER = '#F3EDDC';
const LIT = '#FFE08A';
const RED = '#A8322A';

type TagRow = 'fit' | 'look' | 'ask' | 'cancel' | 'yes' | 'leave' | 'stay' | 'out';
const LABELS: Record<TagRow, string> = { fit: 'Fit the bar to me', look: 'Look ahead…', ask: 'Start again', cancel: 'Keep playing', yes: 'Yes, start again', leave: 'VRを終わる Leave VR', stay: '続ける Keep playing', out: '終わる Yes, leave' };
const CLOSED: readonly TagRow[] = ['fit', 'ask', 'leave'];
/** "Keep playing" comes where the first pinch was, so a second pinch by mistake starts nothing. */
const ASKING: readonly TagRow[] = ['yes', 'cancel'];
/** Leaving VR is asked once more too; "keep playing" comes where the first pinch was (the third line). */
const LEAVING: readonly TagRow[] = ['out', 'stay', 'stay'];
/** The bar is about to be fitted to the player, who looks from the tag to the bar meanwhile. */
const FITTING: readonly TagRow[] = ['look'];
const FIT_SECONDS = 2;

/** What the practice keys may ask of the tag. */
export const restartTagApi = {
  /** World point of a line on the tag now (false if it is not shown). */
  rowAt: (_row: TagRow, _out: Vector3): boolean => false,
};

/**
 * Start again, at hand (the owner, 2026-12-23): a small tag beside the work,
 * within reach from the stool, so that nobody has to point at the far phone
 * to begin again. A pinch on it asks once more; "Yes" starts the same game
 * and stage from the beginning (src/stage.ts: the page loads again). Only an
 * empty hand pinches it. Choosing another game or stage stays on the phone.
 * Its first line fits the bar to the player: where they stand or sit, which
 * way they look and how high their eyes are (src/place-system.ts).
 */
export class RestartTagSystem extends createSystem({}) {
  private tag!: Group;
  private canvas!: HTMLCanvasElement;
  private texture!: CanvasTexture;
  private rows = CLOSED;
  private askLeft = 0;
  private hover = -1;
  private drawnRows: readonly TagRow[] | null = null;
  private drawnHover = -2;
  private sincePinch = 10;
  private readonly local = new Vector3();

  init(): void {
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.round(W * PX_PER_M);
    this.canvas.height = Math.round(ROW_H * ROWS * PX_PER_M);
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    // Hung from its top edge: closed, only the first line shows.
    const mesh = new Mesh(
      new PlaneGeometry(W, ROW_H * ROWS).translate(0, (-ROW_H * ROWS) / 2, 0),
      new MeshBasicMaterial({ map: this.texture, transparent: true }),
    );
    mesh.name = 'RestartTagCard';
    this.tag = new Group();
    this.tag.name = 'RestartTag';
    this.tag.add(mesh);
    this.tag.visible = false;
    this.world.createTransformEntity(this.tag);
    restartTagApi.rowAt = (row, out) => {
      const i = this.rows.indexOf(row);
      if (!this.tag.visible || i < 0) return false;
      this.tag.localToWorld(out.set(0, -(i + 0.5) * ROW_H, 0));
      return true;
    };
  }

  update(delta: number): void {
    this.sincePinch += delta;
    const board = stations.get(StationKind.CuttingBoard);
    const shown = !!board && chef.at === 'seat' && !chef.facingBack;
    this.tag.visible = shown;
    if (!shown) {
      this.rows = CLOSED;
      return;
    }
    // Turned toward the chef on the stool (at x = 0, z = 0).
    this.tag.position.set(TAG_X * sideSign(), board.pos.y + TAG_UP, board.pos.z);
    this.tag.rotation.set(0, Math.atan2(-this.tag.position.x, -this.tag.position.z), 0);
    this.tag.updateMatrixWorld(true);

    if (this.rows !== CLOSED && (this.askLeft -= delta) <= 0) this.rows = CLOSED;
    this.hover = -1;
    for (let side = 0; side < 2; side++) {
      const over = this.rowUnder(side, false);
      if (over >= 0) this.hover = over;
      if (!hands.all[side].pinchStart || this.sincePinch < PINCH_GAP) continue;
      // Where the pinch was aimed: closing the fingers moves the grasp point.
      const aimed = this.rowUnder(side, true);
      if (aimed < 0) continue;
      this.sincePinch = 0;
      this.choose(this.rows[aimed]);
      break;
    }
    this.draw();
  }

  private choose(row: TagRow): void {
    if (row === 'look') return;
    playPress();
    if (row === 'fit') {
      this.rows = FITTING;
      this.askLeft = FIT_SECONDS + 0.5;
      placeApi.fit(FIT_SECONDS);
      console.log('[Restart] fitting the bar to the player');
      return;
    }
    if (row === 'leave') {
      this.rows = LEAVING;
      this.askLeft = ASK_SECONDS;
      console.log('[Restart] asked: leave VR?');
      return;
    }
    if (row === 'out') {
      // The owner (2027-01-01): the headset's own gesture for its menu would not come; this ends the session from inside the game.
      console.log('[Restart] leaving VR');
      this.rows = CLOSED;
      void this.world.session?.end();
      return;
    }
    if (row === 'yes') {
      console.log('[Restart] starting again');
      restart();
      return;
    }
    this.rows = row === 'ask' ? ASKING : CLOSED; // 'cancel' and 'stay' both go back
    this.askLeft = ASK_SECONDS;
    console.log(`[Restart] ${row === 'ask' ? 'asked: start again?' : 'keep playing'}`);
  }

  /** The line at this empty hand's grasp point (or where its pinch was aimed), or -1. */
  private rowUnder(side: number, aimed: boolean): number {
    const hand = hands.all[side];
    if (!hand.tracked || chef.hands[side].holding !== Held.None) return -1;
    if (aimed) hand.pinchPoint(this.local);
    else this.local.copy(hand.grasp);
    this.tag.worldToLocal(this.local);
    if (Math.abs(this.local.z) > PINCH_DEPTH || Math.abs(this.local.x) > W / 2) return -1;
    const i = Math.floor(-this.local.y / ROW_H);
    return i >= 0 && i < this.rows.length ? i : -1;
  }

  /** Redrawn only when the lines or the lit line change. */
  private draw(): void {
    if (this.rows === this.drawnRows && this.hover === this.drawnHover) return;
    this.drawnRows = this.rows;
    this.drawnHover = this.hover;
    const ctx = this.canvas.getContext('2d')!;
    const w = this.canvas.width;
    const h = ROW_H * PX_PER_M;
    ctx.clearRect(0, 0, w, this.canvas.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 40px sans-serif';
    ctx.strokeStyle = '#8C7B5A';
    ctx.lineWidth = 4;
    for (let i = 0; i < this.rows.length; i++) {
      ctx.fillStyle = i === this.hover ? LIT : PAPER;
      ctx.fillRect(0, i * h, w, h);
      ctx.strokeRect(2, i * h + 2, w - 4, h - 4);
      ctx.fillStyle = this.rows[i] === 'yes' || this.rows[i] === 'out' ? RED : INK;
      ctx.fillText(LABELS[this.rows[i]], w / 2, (i + 0.5) * h, w - 20);
    }
    this.texture.needsUpdate = true;
  }
}
