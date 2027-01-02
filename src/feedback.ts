import {
  BoxGeometry,
  Color,
  createSystem,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  RingGeometry,
} from '@iwsdk/core';
import { chef } from './game-state.js';
import { hands } from './hands.js';
import { playDone, playPick, playProgress, playPut, playWarn } from './sfx.js';
import { type Kind, overStation, stations } from './station-system.js';
import { Held, StationKind } from './sushi-components.js';
import { display } from './display-settings.js';

import { seg } from './scene-assets/lib/detail.js';
/** The ohitsu's hint ring over its rice surface: just over the closed lid (src/scene-assets/counter.scene-asset.ts). */
const RICE_TUB_RING_Y = 0.072;
export const COLOR_HINT = new Color('#8fd3ff');
export const COLOR_READY = new Color('#ffffff');
export const COLOR_DONE = new Color('#7CFC8C');
export const COLOR_WARN = new Color('#F2B134');
const FLASH_SECONDS = 0.4;
/** The progress gauge: a ring this big (outer radius, m), this high over the work, filling clockwise from the top in this many steps. */
const GAUGE_RADIUS = 0.05;
const GAUGE_HEIGHT = 0.2;
const GAUGE_SEGMENTS = 48;
/** The full gauge stays, green, this long. */
const GAUGE_DONE_SECONDS = 0.8;
/** A note is heard each time this much more is done. */
const GAUGE_NOTES = 6;
/** The same result sound is not repeated sooner than this (ms). */
const SOUND_GAP_MS = 120;
let lastSoundAt = -1e9;

/** Shared feedback channel: systems hint where to act and flash results. */
export const feedback = {
  /** Stations a hand can act on this frame (cleared after drawing). */
  hints: new Set<Kind>(),
  flashKind: null as Kind | null,
  flashColor: COLOR_DONE,
  flashTime: 0,
  /** The work going on this frame and how far it is (0..1), for the gauge; cleared after drawing. */
  progressKind: null as Kind | null,
  progressValue: 0,
  /** Call each frame while washing, drying or wiping at a station goes on; with 1 as it is done. */
  progress(kind: Kind, value: number): void {
    this.progressKind = kind;
    this.progressValue = Math.min(1, value);
  },
  flash(kind: Kind, color: Color): void {
    this.flashKind = kind;
    this.flashColor = color;
    this.flashTime = FLASH_SECONDS;
    // Hands have no vibration: a result is heard as well as seen.
    const now = performance.now();
    if (now - lastSoundAt < SOUND_GAP_MS) return;
    lastSoundAt = now;
    if (color === COLOR_WARN) playWarn();
    else if (color === COLOR_DONE) playDone();
  },
};

const cloned = new WeakSet<Mesh>();

/** Tint an object (and its children) with an emissive glow, or clear it. */
export function glowObject(object: Object3D, color: Color | null): void {
  object.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh) return;
    let material = mesh.material as MeshStandardMaterial;
    if (!material.isMeshStandardMaterial) return;
    if (!cloned.has(mesh)) {
      material = material.clone();
      mesh.material = material;
      cloned.add(mesh);
    }
    if (color) {
      material.emissive.copy(color);
      material.emissiveIntensity = 0.5;
    } else {
      material.emissiveIntensity = 0;
    }
  });
}

/**
 * Draws the station highlights: a soft ring (or frame, for box zones) on the
 * stations a hand can use next, bright while a hand is over one, and a short
 * green or amber flash for results. Runs after the gameplay systems.
 */
export class FeedbackSystem extends createSystem({}) {
  private marks = new Map<Kind, { group: Group; material: MeshBasicMaterial }>();
  /** What each hand held last frame, so a take or a put is heard. */
  private readonly held: string[] = [Held.None, Held.None];

  private gauge!: Group;
  private gaugeFill!: Mesh<RingGeometry, MeshBasicMaterial>;
  private gaugeKind: Kind | null = null;
  /** How many notes the work going on has sounded. */
  private gaugeNotes = 0;
  /** Seconds the finished gauge still shows. */
  private gaugeDone = 0;

  init(): void {
    this.gauge = new Group();
    this.gauge.name = 'ProgressGauge';
    this.gauge.visible = false;
    const back = new Mesh(
      new RingGeometry(GAUGE_RADIUS * 0.62, GAUGE_RADIUS * 1.06, GAUGE_SEGMENTS),
      new MeshBasicMaterial({ color: '#10161c', transparent: true, opacity: 0.6, depthTest: false }),
    );
    back.renderOrder = 910;
    this.gaugeFill = new Mesh(
      new RingGeometry(GAUGE_RADIUS * 0.68, GAUGE_RADIUS, GAUGE_SEGMENTS, 1, Math.PI / 2),
      new MeshBasicMaterial({ color: COLOR_HINT, transparent: true, depthTest: false, side: DoubleSide }),
    );
    // Its steps run anticlockwise from the top: mirrored, they fill clockwise.
    this.gaugeFill.scale.x = -1;
    this.gaugeFill.renderOrder = 911;
    this.gauge.add(back, this.gaugeFill);
    this.world.createTransformEntity(this.gauge);
    for (const kind of Object.values(StationKind)) {
      const material = new MeshBasicMaterial({ color: COLOR_HINT, transparent: true, opacity: 0.6 });
      const group = new Group();
      group.name = `Mark_${kind}`;
      group.visible = false;
      this.world.createTransformEntity(group);
      this.marks.set(kind, { group, material });
    }
  }

  private build(kind: Kind): void {
    const mark = this.marks.get(kind)!;
    const info = stations.get(kind)!;
    if (info.halfW > 0) {
      const w = info.halfW * 2;
      const d = info.halfD * 2;
      const t = 0.012;
      const edges: Array<[number, number, number, number]> = [
        [w + t, t, 0, -info.halfD],
        [w + t, t, 0, info.halfD],
        [t, d + t, -info.halfW, 0],
        [t, d + t, info.halfW, 0],
      ];
      for (const [ew, ed, x, z] of edges) {
        const edge = new Mesh(new BoxGeometry(ew, 0.004, ed), mark.material);
        edge.position.set(x, 0, z);
        mark.group.add(edge);
      }
    } else {
      const ring = new Mesh(new RingGeometry(info.radius * 0.85, info.radius, seg(32)), mark.material);
      ring.rotation.x = -Math.PI / 2;
      mark.group.add(ring);
    }
  }

  /** The gauge over the work going on: it fills, sounds a rising note at each step, and is green when done. */
  private updateGauge(delta: number): void {
    const kind = feedback.progressKind;
    const value = feedback.progressValue;
    feedback.progressKind = null;
    this.gaugeDone = Math.max(0, this.gaugeDone - delta);
    if (kind === null || value <= 0) {
      if (this.gaugeDone <= 0) {
        this.gauge.visible = false;
        this.gaugeKind = null;
        this.gaugeNotes = 0;
        return;
      }
    } else {
      if (kind !== this.gaugeKind) this.gaugeNotes = 0;
      this.gaugeKind = kind;
      const done = value >= 1;
      const notes = Math.floor(value * GAUGE_NOTES);
      // The last step is heard as the chime of the result (feedback.flash).
      if (notes > this.gaugeNotes && !done) playProgress(value);
      this.gaugeNotes = notes;
      this.gaugeDone = done ? GAUGE_DONE_SECONDS : 0;
      this.gaugeFill.material.color.copy(done ? COLOR_DONE : COLOR_HINT);
      // Six indices to a step of the ring.
      this.gaugeFill.geometry.setDrawRange(0, Math.ceil(value * GAUGE_SEGMENTS) * 6);
      const info = stations.get(kind);
      if (info) this.gauge.position.set(info.pos.x, info.pos.y + GAUGE_HEIGHT, info.pos.z);
      this.gauge.visible = !!info;
    }
    this.world.camera.getWorldQuaternion(this.gauge.quaternion);
  }

  update(delta: number): void {
    this.updateGauge(delta);
    feedback.flashTime = Math.max(0, feedback.flashTime - delta);
    // A take or a put is heard (the rice has its own rustle in the tub).
    for (let side = 0; side < 2; side++) {
      const now: string = chef.hands[side].holding;
      const was = this.held[side];
      if (now === was) continue;
      this.held[side] = now;
      if (was === Held.None && now !== Held.Rice) playPick();
      else if (now === Held.None && was !== Held.Rice) playPut();
    }
    for (const [kind, mark] of this.marks) {
      const info = stations.get(kind);
      if (!info) {
        mark.group.visible = false;
        continue;
      }
      if (mark.group.children.length === 0) this.build(kind);
      // The ohitsu's station is its rice, under the lid: its ring goes on the lid's rim, where it is seen.
      mark.group.position.set(info.pos.x, info.pos.y + (kind === StationKind.RiceTub ? RICE_TUB_RING_Y : 0.004), info.pos.z);
      const flashing = feedback.flashKind === kind && feedback.flashTime > 0;
      if (flashing) {
        mark.group.visible = true;
        mark.material.color.copy(feedback.flashColor);
        mark.material.opacity = 0.3 + 0.7 * (feedback.flashTime / FLASH_SECONDS);
        continue;
      }
      // The ring on the next place, unless the player has turned the hint rings off (results still flash).
      if (!feedback.hints.has(kind) || !display.hintRings) {
        mark.group.visible = false;
        continue;
      }
      let over = false;
      for (const hand of hands.all) {
        if (hand.tracked && (overStation(hand.palm, kind) || overStation(hand.grasp, kind))) over = true;
      }
      mark.group.visible = true;
      mark.material.color.copy(over ? COLOR_READY : COLOR_HINT);
      mark.material.opacity = over ? 0.9 : 0.45;
    }
    feedback.hints.clear();
  }
}
