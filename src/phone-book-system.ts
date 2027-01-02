import {
  CanvasTexture,
  createSystem,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from '@iwsdk/core';
import { cycleDisplay, display, DISPLAY_ROWS, type DisplayKey, displayValueText } from './display-settings.js';
import { chef, holdingAnything } from './game-state.js';
import { handedness, setLeftHanded } from './handedness.js';
import { hands } from './hands.js';
import { phoneApi } from './phone-system.js';
import { playPress } from './sfx.js';
import { bestPoints, cycleStage, nextStageId, restart, savedStageId, stage } from './stage.js';
import { stations } from './station-system.js';
import { Held, StationKind } from './sushi-components.js';

type Page = 'lines' | 'settings' | 'display';
export type PhoneRowId =
  | 'settings'
  | 'hangUp'
  | 'goOn'
  | 'stage'
  | 'restart'
  | 'hands'
  | 'display'
  | 'back'
  | DisplayKey;

interface Row {
  id: PhoneRowId;
  label: string;
  value: string;
  enabled: boolean;
}

/** The card: this wide, a header and up to this many lines of this height (m). */
const W = 0.26;
const HEADER = 0.045;
const ROW_H = 0.03;
const MAX_ROWS = 10;
const H = HEADER + MAX_ROWS * ROW_H;
const PX_PER_M = 2600;
/** Where the card opens: before the chef's eyes, this far from the stool and at most this far round to a side, its top this far under them (but no lower and no higher over the board than these), leaning back. */
const CARD_UNDER_EYES = 0.08;
const CARD_UP_MIN = 0.4;
const CARD_UP_MAX = 0.65;
const CARD_OUT = 0.36;
const CARD_ROUND_DEG = 75;
const CARD_LEAN = -0.25;
/** A pinch counts this close to the card's face (m), and not again for this long. */
const PINCH_DEPTH = 0.06;
const PINCH_GAP = 0.35;

const INK = '#2B2118';
const PAPER = '#F3EDDC';
const FADED = '#A89F8E';
const LIT = '#FFE08A';

/** What other systems (the practice keys, the master) may ask of the card. */
export const phoneBookApi = {
  /** World point of a line on the card now (false if it is not shown). */
  rowAt: (_id: PhoneRowId, _out: Vector3): boolean => false,
};

/**
 * The phone book (電話帳): the shop's settings are reached by telephone (the
 * owner, 2026-11-10). Pointing at the phone and pinching lifts the handset
 * (src/office-system.ts, src/phone-system.ts), and this card comes up within
 * reach over the board. A pinch on a line chooses it: the way on once the
 * stage is over, the settings (the stage, the hands, the display) and
 * hanging up.
 */
export class PhoneBookSystem extends createSystem({}) {
  private card!: Group;
  private mesh!: Mesh;
  private canvas!: HTMLCanvasElement;
  private texture!: CanvasTexture;
  private page: Page = 'lines';
  private rows: Row[] = [];
  private hover = -1;
  private drawn = '';
  private wasOpen = false;
  private lastPinch = -10;
  private time = 0;
  private readonly local = new Vector3();
  private readonly q = new Quaternion();

  init(): void {
    this.canvas = document.createElement('canvas');
    this.canvas.width = Math.round(W * PX_PER_M);
    this.canvas.height = Math.round(H * PX_PER_M);
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    // The plane hangs from its top edge, so a shorter page shows only the top of the canvas.
    this.mesh = new Mesh(
      new PlaneGeometry(W, H).translate(0, -H / 2, 0),
      new MeshBasicMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false }),
    );
    this.mesh.name = 'PhoneBookCard';
    this.mesh.renderOrder = 940;
    this.card = this.world.createTransformEntity().object3D as Group;
    this.card.name = 'PhoneBook';
    this.card.add(this.mesh);
    this.card.visible = false;
    phoneBookApi.rowAt = (id, out) => {
      if (!this.card.visible) return false;
      const i = this.rows.findIndex((r) => r.id === id);
      if (i < 0) return false;
      out.set(0, -HEADER - (i + 0.5) * ROW_H, 0);
      this.card.localToWorld(out);
      return true;
    };
  }

  update(delta: number): void {
    this.time += delta;
    const open = phoneApi.book;
    // Away from the stool (turned round, at the back row) the call ends.
    if (open && (chef.at !== 'seat' || chef.facingBack)) {
      phoneApi.hangUp();
      return;
    }
    if (open && !this.wasOpen) {
      this.page = 'lines';
      this.place();
      // The pinch that opened it is not a line's, wherever the hand is.
      this.lastPinch = this.time;
    }
    this.wasOpen = open;
    this.card.visible = open;
    if (!open) return;
    this.build();
    this.hover = -1;
    for (let side = 0; side < 2; side++) {
      const row = this.rowUnder(side, false);
      if (row >= 0) this.hover = row;
      if (!hands.all[side].pinchStart || this.time - this.lastPinch <= PINCH_GAP) continue;
      // The line the pinch was aimed at: closing the fingers moves the grasp point.
      const aimed = this.rowUnder(side, true);
      if (aimed < 0) continue;
      this.lastPinch = this.time;
      this.choose(this.rows[aimed]);
      this.build();
      break;
    }
    this.draw();
  }

  /**
   * Before the chef's eyes as it opens (mostly turned to the phone), facing
   * the stool and leaning back. It stays there till the call ends.
   */
  private place(): void {
    const board = stations.get(StationKind.CuttingBoard);
    if (!board) return;
    this.player.head.getWorldPosition(this.local);
    const x = this.local.x;
    const z = this.local.z;
    const y = board.pos.y + Math.max(CARD_UP_MIN, Math.min(CARD_UP_MAX, this.local.y - CARD_UNDER_EYES - board.pos.y));
    this.local.set(0, 0, -1).applyQuaternion(this.player.head.getWorldQuaternion(this.q));
    const most = (CARD_ROUND_DEG * Math.PI) / 180;
    // 0: the bar; + to the left.
    const round = Math.max(-most, Math.min(most, Math.atan2(-this.local.x, -this.local.z)));
    this.card.position.set(x - Math.sin(round) * CARD_OUT, y, z - Math.cos(round) * CARD_OUT);
    this.card.rotation.set(CARD_LEAN, round, 0, 'YXZ');
    this.card.updateMatrixWorld(true);
  }

  /** The line under this hand's grasp point, or where its pinch was aimed (an empty hand at the card's face), or -1. */
  private rowUnder(side: number, aimed: boolean): number {
    const hand = hands.all[side];
    if (!hand?.tracked || chef.hands[side].holding !== Held.None) return -1;
    if (aimed) hand.pinchPoint(this.local);
    else this.local.copy(hand.grasp);
    this.card.worldToLocal(this.local);
    if (Math.abs(this.local.z) > PINCH_DEPTH || Math.abs(this.local.x) > W / 2) return -1;
    const i = Math.floor((-this.local.y - HEADER) / ROW_H);
    return i >= 0 && i < this.rows.length ? i : -1;
  }

  /** The lines of the page as things are now. */
  private build(): void {
    const rows: Row[] = [];
    if (this.page === 'lines') {
      if (stage.over) {
        const next = stage.clear ? nextStageId() : null;
        rows.push({ id: 'goOn', label: stage.clear ? (next ? 'Next stage' : 'Play it again') : 'Try again', value: next ?? stage.id, enabled: true });
      }
      rows.push({ id: 'settings', label: 'Settings', value: '>', enabled: true });
      rows.push({ id: 'hangUp', label: 'Hang up', value: '', enabled: true });
    } else if (this.page === 'settings') {
      // The stage is for the next start: "Start" loads the page again with it.
      const best = bestPoints(savedStageId());
      rows.push({ id: 'stage', label: 'Stage', value: `${savedStageId()}${best !== null ? ` (best ${best})` : ''}`, enabled: true });
      rows.push({ id: 'restart', label: 'Start', value: `stage ${savedStageId()}`, enabled: true });
      rows.push({ id: 'hands', label: 'Hands', value: handedness.left ? 'Left-handed' : 'Right-handed', enabled: this.canChangeHands() });
      rows.push({ id: 'language', label: 'Guide 案内', value: displayValueText('language'), enabled: true });
      rows.push({ id: 'display', label: 'Display', value: '>', enabled: true });
      rows.push({ id: 'back', label: 'Back', value: '', enabled: true });
    } else {
      for (const r of DISPLAY_ROWS) rows.push({ id: r.key, label: r.label, value: displayValueText(r.key), enabled: true });
      rows.push({ id: 'back', label: 'Back', value: '', enabled: true });
    }
    this.rows = rows;
  }

  /** The hands change before the bar opens, with nothing held (src/handedness.ts). */
  private canChangeHands(): boolean {
    return !chef.open && !holdingAnything();
  }

  private choose(row: Row): void {
    if (!row.enabled) return;
    playPress();
    switch (row.id) {
      case 'settings':
        this.page = 'settings';
        return;
      case 'goOn':
      case 'restart':
        console.log('[Phone] starting again');
        restart();
        return;
      case 'stage':
        cycleStage();
        console.log(`[Phone] settings: stage ${savedStageId()} (from the next start)`);
        return;
      case 'hangUp':
        phoneApi.hangUp();
        return;
      case 'hands':
        setLeftHanded(!handedness.left);
        console.log(`[Phone] settings: ${handedness.left ? 'left' : 'right'}-handed`);
        return;
      case 'display':
        this.page = 'display';
        return;
      case 'back':
        this.page = this.page === 'display' ? 'settings' : 'lines';
        return;
      default:
        cycleDisplay(row.id);
        console.log(`[Phone] display: ${row.id} ${displayValueText(row.id)}`);
    }
  }

  /** The header's small note. */
  private note(): string {
    return 'pinch a line';
  }

  /** Redrawn only when a line or the lit line changes. */
  private draw(): void {
    let key = `${this.page}|${this.hover}|${display.version}|${this.note()}`;
    for (const r of this.rows) key += `|${r.value}${r.enabled ? 1 : 0}`;
    if (key === this.drawn) return;
    this.drawn = key;
    const ctx = this.canvas.getContext('2d')!;
    const px = PX_PER_M;
    const cw = this.canvas.width;
    const shown = HEADER + this.rows.length * ROW_H;
    ctx.clearRect(0, 0, cw, this.canvas.height);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, cw, shown * px);
    ctx.strokeStyle = '#8C7B5A';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, cw - 4, shown * px - 4);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = INK;
    ctx.font = 'bold 50px sans-serif';
    ctx.textAlign = 'left';
    const title = { lines: 'Telephone', settings: 'Settings', display: 'Settings: display' }[this.page];
    ctx.fillText(title, 22, (HEADER / 2) * px);
    ctx.font = '28px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = FADED;
    ctx.fillText(this.note(), cw - 22, (HEADER / 2) * px + 4);
    for (let i = 0; i < this.rows.length; i++) {
      const r = this.rows[i];
      const top = (HEADER + i * ROW_H) * px;
      const h = ROW_H * px;
      if (i === this.hover && r.enabled) {
        ctx.fillStyle = LIT;
        ctx.fillRect(6, top + 3, cw - 12, h - 6);
      }
      ctx.strokeStyle = '#C9BC9C';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(14, top);
      ctx.lineTo(cw - 14, top);
      ctx.stroke();
      ctx.fillStyle = r.enabled ? INK : FADED;
      ctx.textAlign = 'right';
      ctx.font = '34px sans-serif';
      const valueW = r.value ? ctx.measureText(r.value).width + 24 : 0;
      ctx.fillText(r.value, cw - 22, top + h / 2);
      // The name shrinks to fit beside its value.
      ctx.textAlign = 'left';
      let font = 40;
      ctx.font = `bold ${font}px sans-serif`;
      while (font > 24 && ctx.measureText(r.label).width > cw - 44 - valueW) ctx.font = `bold ${--font}px sans-serif`;
      ctx.fillText(r.label, 22, top + h / 2);
    }
    // Only the page's own height shows.
    const frac = shown / H;
    this.mesh.scale.y = frac;
    this.texture.repeat.set(1, frac);
    this.texture.offset.set(0, 1 - frac);
    this.texture.needsUpdate = true;
  }
}
