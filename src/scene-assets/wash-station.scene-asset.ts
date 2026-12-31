import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
} from '@iwsdk/core';
import {
  BACK_ROW_DEPTH,
  SINK_BASIN_DEPTH,
  SINK_BASIN_DROP,
  SINK_BASIN_WIDTH,
  SINK_BASIN_X,
  SINK_FRONT_RIM,
  SINK_SHELF_Y,
  SINK_TOP,
  SINK_UNIT_X,
  SINK_WIDTH,
  SPOUT_INSET,
  TOWEL_DROP,
  TOWEL_STANDOFF,
} from '../layout.js';

import { seg } from './lib/detail.js';
/**
 * Behind the chef (reached by turning around): a stainless prep sink unit
 * with sliding doors, a backsplash and a long faucet, plus the soap and towel.
 * Primitives only; origins at floor contact. The chef faces +Z after turning,
 * so "far side" here is +Z and the chef's right is -X.
 */

const steel = new MeshStandardMaterial({ color: '#C9CDD2', roughness: 0.3, metalness: 0.8 });
const steelDark = new MeshStandardMaterial({ color: '#8E949A', roughness: 0.45, metalness: 0.7 });
const groove = new MeshStandardMaterial({ color: '#2B2E31', roughness: 0.6 });
const waterMat = new MeshStandardMaterial({
  color: '#9CCBE0',
  roughness: 0.15,
  transparent: true,
  opacity: 0.85,
});
const cloth = new MeshStandardMaterial({ color: '#F1EFE6', roughness: 1.0 });
const soapBottle = new MeshStandardMaterial({
  color: '#DDEBD2',
  roughness: 0.3,
  transparent: true,
  opacity: 0.9,
});
const plastic = new MeshStandardMaterial({ color: '#F4F4F4', roughness: 0.5 });

function box(w: number, h: number, d: number, material: MeshStandardMaterial, name: string): Mesh {
  const mesh = new Mesh(new BoxGeometry(w, h, d), material);
  mesh.name = name;
  return mesh;
}

/** Basin centre in the unit's own coordinates (the unit itself is placed by layout.ts). */
export const SINK_BASIN_LOCAL_X = SINK_BASIN_X - SINK_UNIT_X;
export { SINK_BASIN_X, SINK_TOP };
const BASIN_DROP = SINK_BASIN_DROP;

/**
 * Prep sink unit: a stainless cabinet with two sliding doors, a top with the
 * basin straight behind the player and a drainboard on its far side, a rolled
 * front edge, a backsplash, and a long faucet whose spout reaches the front of
 * the basin. The basin starts right behind the front rim so a seated chef in
 * the middle of the aisle can wash without leaning. The dish cabinet stands
 * beside the sink as its own asset (dish-cabinet).
 */
export function createSinkUnit(): Group {
  const root = new Group();
  root.name = 'SinkUnit';
  const W = SINK_WIDTH;
  const D = BACK_ROW_DEPTH;
  const BW = SINK_BASIN_WIDTH;
  const BD = SINK_BASIN_DEPTH;
  const top = SINK_TOP;
  const bx = SINK_BASIN_LOCAL_X;
  const bz = -D / 2 + SINK_FRONT_RIM + BD / 2;
  const nearFace = -(D - 0.04) / 2 - 0.002;
  // Cabinet on four short legs: a cupboard, its floor, back, ends and a shelf halfway up (the suribachi lives in
  // its left half; full difficulty, src/tamago-system.ts). The near face is two sliding doors.
  const BD_ = D - 0.04;
  const H = top - 0.1;
  const floorC = box(W, 0.02, BD_, steel, 'CupboardFloor');
  floorC.position.set(0, 0.08, 0);
  const backC = box(W, H, 0.02, steel, 'CupboardBack');
  backC.position.set(0, 0.07 + H / 2, BD_ / 2 - 0.01);
  const endL = box(0.02, H, BD_, steel, 'CupboardEndL');
  endL.position.set(-W / 2 + 0.01, 0.07 + H / 2, 0);
  const endR = box(0.02, H, BD_, steel, 'CupboardEndR');
  endR.position.set(W / 2 - 0.01, 0.07 + H / 2, 0);
  const shelf = box(W - 0.04, 0.015, BD_ - 0.03, steelDark, 'CupboardShelf');
  shelf.position.set(0, SINK_SHELF_Y - 0.0075, 0);
  root.add(floorC, backC, endL, endR, shelf);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const leg = new Mesh(new CylinderGeometry(0.02, 0.02, 0.07, seg(8), 1), steelDark);
    leg.name = 'Leg';
    leg.position.set(x * (W / 2 - 0.05), 0.035, z * (D / 2 - 0.05));
    root.add(leg);
  }
  // Sliding doors, each half the width with a recessed black handle: the left one runs in the outer groove, and
  // slides to the right (over the other) to open the cupboard's left half.
  const doorH = H - 0.02;
  const doorL = new Group();
  doorL.name = 'DoorL';
  doorL.position.set(-W / 4, 0.08 + doorH / 2, nearFace - 0.004);
  const handleL = box(0.02, 0.1, 0.004, groove, 'HandleL');
  handleL.position.set(W / 4 - 0.08, 0, -0.006);
  doorL.add(box(W / 2 - 0.004, doorH, 0.008, steel, 'DoorPanel'), handleL);
  const doorR = new Group();
  doorR.name = 'DoorR';
  doorR.position.set(W / 4, 0.08 + doorH / 2, nearFace + 0.006);
  const handleR = box(0.02, 0.1, 0.004, groove, 'HandleR');
  handleR.position.set(W / 4 - 0.08, 0, -0.006);
  doorR.add(box(W / 2 - 0.004, doorH, 0.008, steel, 'DoorPanel'), handleR);
  root.add(doorL, doorR);

  // Top slab, built around the basin opening.
  const slabY = top - 0.015;
  const leftEdge = bx - BW / 2;
  const rightEdge = bx + BW / 2;
  const backDepth = D - SINK_FRONT_RIM - BD;
  const drain = box(W / 2 - rightEdge, 0.03, D, steel, 'TopDrainboard');
  drain.position.set((W / 2 + rightEdge) / 2, slabY, 0);
  const endStrip = box(leftEdge + W / 2, 0.03, D, steel, 'TopEnd');
  endStrip.position.set((leftEdge - W / 2) / 2, slabY, 0);
  const front = box(BW, 0.03, SINK_FRONT_RIM, steel, 'TopFront');
  front.position.set(bx, slabY, -D / 2 + SINK_FRONT_RIM / 2);
  const back = box(BW, 0.03, backDepth, steel, 'TopBack');
  back.position.set(bx, slabY, D / 2 - backDepth / 2);
  const lip = box(W, 0.045, 0.02, steel, 'FrontLip');
  lip.position.set(0, top - 0.02, -D / 2 - 0.008);
  root.add(drain, endStrip, front, back, lip);
  // Drainboard ridges.
  const drainX = (W / 2 + rightEdge) / 2;
  const ridgeLen = Math.min(0.3, W / 2 - rightEdge - 0.08);
  for (let i = 0; i < 5; i++) {
    const ridge = box(ridgeLen, 0.004, 0.01, steelDark, 'Ridge');
    ridge.position.set(drainX, top + 0.002, -D / 2 + 0.08 + (i * (D - 0.16)) / 4);
    root.add(ridge);
  }
  // Basin: floor and four walls, darker steel.
  const floor = box(BW, 0.012, BD, steelDark, 'BasinFloor');
  floor.position.set(bx, top - BASIN_DROP, bz);
  const wallN = box(BW, BASIN_DROP, 0.012, steelDark, 'BasinWallNear');
  wallN.position.set(bx, top - BASIN_DROP / 2, bz - BD / 2);
  const wallF = box(BW, BASIN_DROP, 0.012, steelDark, 'BasinWallFar');
  wallF.position.set(bx, top - BASIN_DROP / 2, bz + BD / 2);
  const wallL = box(0.012, BASIN_DROP, BD, steelDark, 'BasinWallL');
  wallL.position.set(leftEdge, top - BASIN_DROP / 2, bz);
  const wallR = box(0.012, BASIN_DROP, BD, steelDark, 'BasinWallR');
  wallR.position.set(rightEdge, top - BASIN_DROP / 2, bz);
  const water = box(BW - 0.03, 0.004, BD - 0.03, waterMat, 'Water');
  water.position.set(bx, top - BASIN_DROP + 0.02, bz);
  root.add(floor, wallN, wallF, wallL, wallR, water);
  // Backsplash on the far edge; a long faucet arm reaches the front of the basin.
  const splash = box(W, 0.12, 0.03, steel, 'Backsplash');
  splash.position.set(0, top + 0.06, D / 2 - 0.015);
  const riserZ = D / 2 - 0.06;
  const spoutZ = -D / 2 + SINK_FRONT_RIM + SPOUT_INSET;
  const riser = new Mesh(new CylinderGeometry(0.014, 0.016, 0.26, seg(10), 1), steel);
  riser.name = 'FaucetRiser';
  riser.position.set(bx, top + 0.13, riserZ);
  const armLen = riserZ - spoutZ;
  // The arm and all that hangs on its end turn about the riser (src/tap-system.ts swings it clear of a board).
  const swing = new Group();
  swing.name = 'FaucetSwing';
  swing.position.set(bx, top, riserZ);
  const arm = new Mesh(new CylinderGeometry(0.011, 0.011, armLen, seg(10), 1), steel);
  arm.name = 'FaucetArm';
  arm.rotation.x = Math.PI / 2;
  arm.position.set(0, 0.26, -armLen / 2);
  const spout = new Mesh(new CylinderGeometry(0.011, 0.013, 0.05, seg(10), 1), steel);
  spout.name = 'FaucetSpout';
  spout.position.set(0, 0.235, -armLen);
  // The valve over the spout, on the arm's front end, where a seated chef reaches it: a round body, and the lever
  // on its cap. The lever runs toward the chef (-Z); tilted up about its root (rotation.x > 0) the water runs (src/tap-system.ts).
  const valve = new Mesh(new CylinderGeometry(0.02, 0.018, 0.045, seg(16), 1), steel);
  valve.name = 'FaucetValve';
  valve.position.set(0, 0.265, -armLen);
  const lever = new Group();
  lever.name = 'FaucetLever';
  lever.position.set(0, 0.295, -armLen);
  const cap = new Mesh(new CylinderGeometry(0.017, 0.02, 0.016, seg(16), 1), steel);
  cap.name = 'FaucetCap';
  const stem = box(0.014, 0.009, 0.06, steel, 'FaucetStem');
  stem.position.set(0, 0.002, -0.04);
  const grip = box(0.026, 0.011, 0.04, steelDark, 'FaucetGrip');
  grip.position.set(0, 0.002, -0.085);
  lever.add(cap, stem, grip);
  swing.add(arm, spout, valve, lever);
  root.add(splash, riser, swing);
  return root;
}

/**
 * Hand soap: a pump bottle. Used when the bar opens, not during service. The
 * head (PumpHead, its origin on top of the pad a hand presses) slides down
 * its neck and back (src/soap-system.ts); its nozzle reaches out over +X, the
 * chef's left, so that the hand catching the soap stays clear of the bottle.
 */
export function createSoap(): Group {
  const root = new Group();
  root.name = 'Soap';
  const bottle = new Mesh(new CylinderGeometry(0.03, 0.03, 0.12, seg(14), 1), soapBottle);
  bottle.name = 'Bottle';
  bottle.position.y = 0.06;
  const neck = new Mesh(new CylinderGeometry(0.008, 0.008, 0.04, seg(8), 1), plastic);
  neck.name = 'Neck';
  neck.position.y = 0.14;
  const collar = new Mesh(new CylinderGeometry(0.014, 0.016, 0.014, seg(14), 1), plastic);
  collar.name = 'Collar';
  collar.position.y = 0.127;
  const head = new Group();
  head.name = 'PumpHead';
  head.position.y = 0.172;
  const pad = new Mesh(new CylinderGeometry(0.017, 0.015, 0.012, seg(16), 1), plastic);
  pad.name = 'PumpPad';
  pad.position.y = -0.006;
  const spout = box(0.075, 0.009, 0.012, plastic, 'PumpSpout');
  spout.position.set(0.0375, -0.008, 0);
  const nozzle = new Mesh(new CylinderGeometry(0.005, 0.004, 0.012, seg(10), 1), plastic);
  nozzle.name = 'PumpNozzle';
  nozzle.position.set(0.07, -0.018, 0);
  head.add(pad, spout, nozzle);
  root.add(bottle, neck, collar, head);
  return root;
}

/**
 * Hand towel hanging over a small stainless bar at the sink's front edge,
 * for drying both hands (take it with either) after washing. Origin: the
 * bottom hem of the front panel, which faces -Z; the edge's face is
 * TOWEL_STANDOFF behind the origin, where the two brackets end, 4 cm under
 * the bar they carry.
 */
export function createTowel(): Group {
  const root = new Group();
  root.name = 'Towel';
  const W = 0.24;
  const barY = TOWEL_DROP;
  const barZ = 0.01;
  const barR = 0.006;
  const t = 0.008; // cloth thickness
  const bar = new Mesh(new CylinderGeometry(barR, barR, W + 0.04, seg(10), 1), steel);
  bar.name = 'Bar';
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, barY, barZ);
  root.add(bar);
  for (const side of [-1, 1]) {
    const bracket = box(0.012, 0.016, TOWEL_STANDOFF - barZ + 0.008, steel, 'Bracket');
    bracket.position.set(side * (W / 2 + 0.015), barY - 0.04, (barZ + TOWEL_STANDOFF) / 2 - 0.003);
    const post = box(0.012, 0.046, 0.012, steel, 'Post');
    post.position.set(side * (W / 2 + 0.015), barY - 0.017, barZ);
    root.add(bracket, post);
  }
  // Cloth: front panel down to the hem, a rounded fold over the bar, a shorter back panel.
  const front = box(W, barY, t, cloth, 'FrontPanel');
  front.position.set(0, barY / 2, barZ - barR - t / 2);
  const fold = new Mesh(new CylinderGeometry(barR + t, barR + t, W, seg(14), 1, false, 0, Math.PI), cloth);
  fold.name = 'Fold';
  fold.rotation.z = Math.PI / 2; // the half that faced +X now faces up
  fold.position.set(0, barY, barZ);
  const back = box(W, 0.13, t, cloth, 'BackPanel');
  back.position.set(0, barY - 0.065, barZ + barR + t / 2);
  root.add(front, fold, back);
  return root;
}
