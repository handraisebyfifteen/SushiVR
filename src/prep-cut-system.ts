import {
  Box3,
  BoxGeometry,
  Color,
  createSystem,
  type Entity,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  Quaternion,
  SphereGeometry,
  type Sprite,
  Vector3,
} from '@iwsdk/core';
import { coach, type Grade } from './coach.js';
import { knifeApi } from './cutting-system.js';
import { CUT_LIT, CUT_UNLIT, DEBA, KnifeGrip, KnifeHold, type KnifeLine, newKnifeLine } from './knife-hold.js';
import { debugLines } from './debug.js';
import { COLOR_DONE, COLOR_WARN, feedback, glowObject } from './feedback.js';
import { bladeWay, chef, edgeCatches, paperTurn, prep, riceOnTable, type Side, staff, tap, wearKnife } from './game-state.js';
import { handedness, type Pose, sideX } from './handedness.js';
import { atPaper, DEBA_SLOT, hangPaper, hangRack, paperSpot, RackDrop, rackGrip, rackPose, YANAGIBA_SLOT } from './knife-rack.js';
import { createKnifeRack } from './scene-assets/counter.scene-asset.js';
import { hands, RubTracker } from './hands.js';
import { cureApi, nakagoApi, prepApi, rangeApi, tamagoApi, tsumeApi } from './prep-api.js';
import { NAKAGO_FLOOR } from './scene-assets/lib/nakago-look.js';
import { NETA, type NetaId } from './menu.js';
import { scrapsApi } from './opening-system.js';
import {
  BACK_ROW_Z,
  BACK_WALL_Z,
  BRUSH_LEFT_X,
  BRUSH_X,
  BRUSH_Z,
  KNIFE_RACK_BACK,
  DEBA_LEFT_X,
  DEBA_REST_D,
  DEBA_REST_H,
  DEBA_REST_W,
  DEBA_REST_Z,
  DEBA_X,
  DEBA_Z,
  FISH_BOX_DEPTH,
  FISH_BOX_HEIGHT,
  FISH_BOX_ICE_TOP,
  FISH_BOX_WIDTH,
  FISH_BOX_X,
  FISH_BOX_Z,
  FISH_STAND_HEIGHT,
  SINK_BASIN_FLOOR,
  SINK_BASIN_DEPTH,
  SINK_BASIN_WIDTH,
  SINK_BASIN_X,
  SINK_BASIN_Z,
  SINK_BIN_LEFT_X,
  SINK_BIN_X,
  SINK_BIN_Z,
  SINK_TOP,
  SPOUT_Z,
  TRASH_BIN_DEEP,
  TWEEZERS_X,
  WORK_BOARD_DEPTH,
  WORK_BOARD_THICKNESS,
  WORK_BOARD_TOP,
  WORK_BOARD_WIDTH,
  WORK_BOARD_X,
  WORK_BOARD_Z,
} from './layout.js';
import { fractionOf, kohadaScale, noteAdded, todaysMaterials, todaysTaskCount } from './fish-order.js';
import { stage, stageRice } from './stage.js';
import { NAKAGO_IDS, PREP, type PrepId, prepTasks } from './prep.js';
import { createDeba } from './scene-assets/lib/deba-look.js';
import {
  createCarryTray,
  createDebaRest,
  createFishBox,
  createPalmBrush,
  createTweezers,
  createWorkBoard,
  liftFlap,
  PIN_LENGTH,
  SCALES_OPACITY,
} from './scene-assets/lib/fillet-look.js';
import { type PrepMaterialLook, type PrepProduct, type PrepStep, type Slit, paperSheet, prepMaterialLook } from './scene-assets/lib/prep-look.js';
import { createFishStand } from './scene-assets/lib/cure-look.js';
import { createPaperHolder, createTrashBin } from './scene-assets/shop-props.scene-asset.js';
import { overStation, stations } from './station-system.js';
import { CaseItem, Held, StationKind } from './sushi-components.js';
import { makeTextSprite, setSpriteText } from './text-sprites.js';
import {
  BOARD_DIRT_PER_CUT,
  COOK_SECONDS,
  CUT_REST_SECONDS,
  CUT_STROKE,
  KNIFE_CUT_OPEN_SECONDS,
  KNIFE_OPEN_SECONDS,
  PREP_CUT_EXCELLENT,
  PREP_CUT_GOOD,
  PREP_CUT_POOR,
  PREP_STAGE,
  PIN_GRIP,
  PIN_PULL,
  PREP_YIELD_LOSS,
  RESULT_SECONDS,
  RINSE_ABOVE,
  RINSE_DRY_SECONDS,
  RINSE_FISH_SECONDS,
  RINSE_REACH,
  CUT_BETWEEN_SECONDS,
  RUB_WIPE_BOARD,
  SCALE_RUB,
  SLIT_AHEAD,
  SLIT_REST,
  SQUID_PULL_DISTANCE,
  TURN_LIFT,
  TURN_SWING,
} from './tuning.js';

/**
 * Where each material lies in the ice box (box-local x, height above the
 * ice): the tuna and the bonito side by side, the squid on top of them.
 */
const SLOT: Partial<Record<PrepId, [number, number, number?]>> = {
  TunaBelly: [0.068, 0],
  BonitoHalf: [-0.088, 0],
  Squid: [0, 0.058],
  // The range's ingredients on top (box-local x, height, z).
  SeaEel: [-0.09, 0.1, 0],
  Octopus: [0.075, 0.1, 0.065],
  Abalone: [0.08, 0.1, -0.085],
  // The hamaguri, live in their net bag.
  Hamaguri: [-0.005, 0.105, -0.09],
  // The tamago's batter bowl (full) on top of them.
  Tamago: [0.005, 0.16, 0],
};
/** Stage 4's fish box at the sink's foot (across the box, height above the ice): the flounder flat, the jack and the hamachi half on it, the saba and the kohada (full) over them. */
const FISH_SLOT: Partial<Record<PrepId, [number, number]>> = {
  Flounder: [0, 0],
  StripedJack: [0.066, 0.031],
  Yellowtail: [-0.068, 0.031],
  Saba: [0.03, 0.062],
  Aji: [-0.05, 0.062],
  Kohada: [0, 0.09],
};
/** In the fish box a fish lies along the box (along X) as on its board: head on the chef's left facing the back row (away from it), belly toward the chef. */
const FISH_BOX_YAW = Math.PI;
/** On its board on the work table, and in the sink, the fish is turned round: head on the chef's left, facing the back row. */
const BACK_YAW = Math.PI;
const SINK_BIN_TOP = 0.42;
/** The fish's board lights up this long at a result. */
const FLASH_SECONDS = 0.5;
/** The fish's board comes down from the wall, where it stands on edge behind the table, in this long. */
const BOARD_SECONDS = 0.5;
const WORK_BOARD_AWAY = new Vector3(WORK_BOARD_X, SINK_TOP + WORK_BOARD_DEPTH / 2, BACK_WALL_Z - 0.05);
/** The scraps of the filleting go to the board's far side: this far from its middle to the chef's left, beyond the fish's place by this much. */
const BACK_PILE_X = -0.11;
const BACK_PILE_GAP = 0.065;
/** The tweezers on the board's far right corner (from its middle: to the chef's right, away from the chef). */
const BACK_TWEEZERS: readonly [number, number] = [0.21, 0.115];
/** The palm brush: a hand closing this near takes it; open for this long, the hand has let go of it. */
const BRUSH_PICK = 0.1;
const BRUSH_OPEN_SECONDS = 0.25;
/** The tweezers' grip: a pinch this close takes them. */
const TOOL_PICK = 0.07;
/** The deba's handle: a pinch, or the closing hand, this close to it takes it. */
const DEBA_PICK = 0.085;
const DEBA_HANDLE = 0.06;
/** From where it lies on its rest to the middle of its handle. */
const DEBA_LAID_GRIP = new Vector3(0, 0.01, -0.07);
/** The pile of scraps on the board, front right of the work (root-local), lying across the board. */
const SCRAP_X = 0.28;
const SCRAP_Z = 0.08;
/** A pinch this close to a piece picks it up (across it, or beyond its ends). */
const PICK_RADIUS = 0.08;
/** The fingers move the pinch point as they close: judge where they were this long before. */
const PINCH_LOOKBACK = 0.15;
const HISTORY = 24;
/**
 * A cut is judged by where the fist with the knife is, its blade being laid to
 * the line from there (src/knife-hold.ts): this near the line (m, seen from
 * above), this far to the side of one the blade lies along, this high over it.
 * The first of each settles it, the second leaves it.
 */
const CUT_NEAR = [0.25, 0.3] as const;
const CUT_BESIDE = [0.15, 0.2] as const;
const CUT_HIGH = [0.1, 0.15] as const;
/**
 * The fist slows down at the line (under this, m/s, for this long) before a
 * stroke counts: a knife only carried past, or on its way from the last cut,
 * cuts nothing. On the Quest (2026-12-31) every stroke began so.
 */
const CUT_AIM_SPEED = 0.2;
const CUT_AIM_SECONDS = 0.1;
/** Stopped altogether (m/s), it sets out from there: what it did before was the way to the line. */
const CUT_STILL_SPEED = 0.05;
/** Along the bone the blade goes on from where it is, within this; the last of it the blade is through already. */
const BONE_AHEAD = 0.06;
const BONE_REST = 0.04;
/** How far beside, before and over the fish on its board a pinch still takes it, to be carried; and beside and before the basin it may be let go (m). */
const FISH_BESIDE = 0.08;
const FISH_BEFORE = 0.16;
const FISH_OVER = 0.16;
const BASIN_BESIDE = 0.1;
const BASIN_BEFORE = 0.14;
/** The fish rolls over in this long. */
const ROLL_SECONDS = 0.35;
/** Scraping, the blade leans this far over the skin (radians). */
const SCALE_LEAN = 0.9;
/** How high over the board a shave's blade lies. */
const SHAVE_Y = 0.012;
/** The guide's mark where the point goes in, its size, and the blade over the skin while it is not in yet. */
const ENTRY_R = 0.006;
const SLIT_OVER = 0.01;
/** What lies in the belly swells out of it once it is this far open. */
const GUTS_FROM = 0.2;
const GRADE_POINTS: Record<Grade, number> = { Excellent: 100, Good: 80, Poor: 60, Bad: 40 };

/** Lying so, the fish's head is at its root's +X. */
const headRight = (lie: PrepStep['lie']): boolean => lie === 'endOver' || lie === 'endUp';

interface Material {
  id: PrepId;
  look: PrepMaterialLook;
  root: Object3D;
  /** The root's place in the ice box (world). */
  slot: Vector3;
  /** 'work': on its board on the work table; 'basin': in the sink, under the tap; 'cook': taken to the back by the cook (src/staff-system.ts); 'pot': on the range (src/range-system.ts). */
  /** 'cure': in its tray on the drainboard (src/cure-system.ts, the full difficulty). */
  state: 'box' | 'held' | 'board' | 'work' | 'basin' | 'cook' | 'pot' | 'cure' | 'done';
  /** Where it goes back to when let go elsewhere: its box, or its board on the work table (once it has been laid there). */
  home: 'box' | 'work';
  /** Its turn about Y in the box (the fish box lays them lengthwise). */
  boxYaw: number;
  /** How it lies now (its turnable group). */
  lie: NonNullable<PrepStep['lie']>;
  /** The height its root rests at (lifted a little while it is being turned). */
  baseY: number;
  /** Of a full yield (a 1/16 tuna belly or a hamachi quarter gives half: the full difficulty's order). */
  frac: number;
  step: number;
  parts: Map<string, Object3D>;
  /** Each part's bounding-box centre relative to its position (root-local). */
  centres: Map<string, Vector3>;
  grades: Grade[];
  loose: Loose[];
}

/** A piece lying loose on the board: a saku to put away, or a scrap to throw out. */
interface Loose {
  kind: 'product' | 'scrap';
  m: Material | null;
  parts: Object3D[];
  /** Where each part lies when not in a hand (its parent's frame). */
  home: Vector3[];
  /** parts[0]'s centre relative to its position. */
  centre: Vector3;
  length: number;
  /** Lying across the board (X) rather than toward the chef (Z). */
  alongX?: boolean;
  product: PrepProduct | null;
  /** Slices this saku gives (fewer after crooked cuts), and what it would give cut straight. */
  stock?: number;
  full?: number;
  done: boolean;
}

/** A tool of the whole fish's work: held by a pinch (tweezers), by a pinch or a fist (palm brush) or, like every knife, in the fist (deba); let go, it goes back to its place. */
interface Tool {
  object: Object3D;
  home: Vector3;
  homeYaw: number;
  /** Where the hand takes it (world, at home). */
  grip: Vector3;
  held: Side | -1;
  kind: 'Deba' | 'Tweezers' | 'PalmBrush';
}

type Carried =
  | { kind: 'material'; m: Material }
  | { kind: 'loose'; loose: Loose }
  | { kind: 'paper'; mesh: Mesh; used: boolean };

const usedPaper = new MeshStandardMaterial({ color: '#D9D2C2', roughness: 0.95 });
/** The tsume's dark brown, brushed over the opened clams. */
const TSUME_COLOR = new Color('#5A2E12');

/**
 * Saku-taking (柵取り) in the morning prep, on the itaba manaita.
 *  - The case items the prep fills start the day empty. The fish shop's
 *    delivery (src/phone-system.ts) brings the ice box of wrapped fish.
 *  - The neta hand (washed) takes a fish from the ice and lays it on the
 *    board, its length toward the chef.
 *  - Its wrapping is pulled off (the neta hand holds the fish, the rice hand
 *    pulls), then each white line is cut with the knife: drawn toward the
 *    chef along the fish, across it, or flat along the board under the
 *    flesh (shaving off skin). The squid's legs and its skin are pulled off
 *    the same way as the wrapping, and it is patted dry with kitchen paper.
 *  - Each saku is let go over the case (it fills its item), the bonito belly
 *    over the ice (it waits for the range). Scraps stay on the board until
 *    they are dropped in the trash bin at the chef's left foot.
 *  - A crooked cut wastes flesh, so the saku gives fewer slices to serve.
 *    With the cook in (called on the phone) the fish still in the ice box go
 *    to the back and come out as full saku; on the easy difficulty the cook
 *    has readied every case item the chef does not prep.
 */
export class PrepCutSystem extends createSystem({
  items: { required: [CaseItem] },
}) {
  private readonly materials: Material[] = [];
  private readonly loose: Loose[] = [];
  private readonly caseItems = new Map<NetaId, Entity>();
  private readonly carried: [Carried | null, Carried | null] = [null, null];
  private readonly grabOffset = [new Vector3(), new Vector3()];
  private cutStart: number | null = null;
  /** The dull edge caught on this line: the next stroke cuts it. */
  private caught = false;
  private offSum = 0;
  private offCount = 0;
  private netaGrip = false;
  private riceGrip = false;
  private pullStart: number | null = null;
  private readonly pullFrom = new Vector3();
  private readonly pullHome: Vector3[] = [];
  private readonly wipeRub = new RubTracker();
  private readonly brushRub = new RubTracker();
  /** The material cooling on the board (the hamaguri off the range), and for how long so far. */
  private coolFor: Material | null = null;
  private coolT = 0;
  private guide!: Mesh<BoxGeometry, MeshBasicMaterial>;
  /** Where the point goes in (a slit's start). */
  private entry!: Mesh;
  private summary!: Sprite;
  private summaryTime = 0;
  /** The material the cook is on, and seconds until it is done. */
  private cooking: Material | null = null;
  private cookLeft = 0;
  /** Slices the saku gave, against what perfect cuts would give. */
  private yieldGot = 0;
  private yieldFull = 0;
  private built = false;
  /** The cook took a material to the back this morning. */
  private cookDid = false;
  private cleared = false;
  private readonly tmp = new Vector3();
  private readonly tmp2 = new Vector3();
  private readonly pinchAt = new Vector3();
  private time = 0;
  private readonly graspTime = [new Float64Array(HISTORY), new Float64Array(HISTORY)];
  private readonly graspXYZ = [new Float32Array(HISTORY * 3), new Float32Array(HISTORY * 3)];
  private readonly graspHead = [0, 0];
  // Stage 4: the fish box, the fish's board on the work table, the tools, the back row's trash bin.
  private fishBox: Object3D | null = null;
  private fishStand: Object3D | null = null;
  private workBoard: Object3D | null = null;
  private workGlow = 0;
  /** The tray under the fillets on their way to the bar. */
  private tray: Object3D | null = null;
  private debaRest: Object3D | null = null;
  /** The rack at the waist (src/knife-rack.ts), and whether the deba is in it or lies on its rest beside the fish's board. */
  private rack: Object3D | null = null;
  /** The kitchen paper beside it (the bar's is the scene's paper-box). */
  private paperHolder: Object3D | null = null;
  private debaInRack = true;
  private debaWorking = false;
  private readonly debaDrop = new RackDrop(DEBA_SLOT);
  private readonly debaPose: Pose = { position: new Vector3(), quaternion: new Quaternion(), scale: new Vector3() };
  /** 0 on the table, 1 stood up at the wall. */
  private boardUp = 1;
  private sinkBin: Object3D | null = null;
  private sinkLid: Object3D | null = null;
  private sinkLidAngle = 0;
  private readonly tools: Tool[] = [];
  private readonly debaHold = new KnifeHold(DEBA);
  private readonly debaGrip = new KnifeGrip();
  /** What the deba's blade is laid to this frame. */
  private debaLine: KnifeLine | null = null;
  private readonly cutLine = newKnifeLine();
  /** The cut under way (the fish and its step), whether the blade is at its line and was brought to rest there, how far along the bone it has come; where the stroke began, to the side (its straightness is read from there), and the lowest the fist has been in it. */
  private cutKey = '';
  private cutNear = false;
  /** Where the fist was when the blade came to the line turned another way. */
  private wrongAt = 0;
  private cutSlow = 0;
  private cutStill = 0;
  private cutAimed = false;
  private cutSpeed = 0;
  private readonly cutFist = new Vector3();
  private boneDone = 0;
  /** A slit: the blade's height, between over the skin and in the cut. */
  private slitY = 0;
  private strokeSide = 0;
  private strokeLow = 0;
  private restAge = Infinity;
  /** The fish rolling over: from where, about which axis (z: end over end), how far. */
  private rolling: { m: Material; from: Quaternion; y0: number; y1: number; axis: Vector3; sign: number; high: number; t: number } | null = null;
  /** The blade's travel over the fish so far (kept while it strays off it for a moment). */
  private scaled = 0;
  private readonly scaleLast = new Vector3();
  /** Seconds the fish has been washed, and this frame's. */
  private rinsed = 0;
  private dryFor = 0;
  private readonly brushGrip: readonly [KnifeGrip, KnifeGrip] = [new KnifeGrip(), new KnifeGrip()];
  /** Since the last cut was through. */
  private sinceCut = Infinity;
  private toolHands = -1;
  private delta = 0;
  private turnSide: Side | -1 = -1;
  private turnY = 0;
  private turnX = 0;
  private pinGrip: Object3D | null = null;
  private pinY = 0;
  private pileCount = 0;
  private readonly yAxis = new Vector3(0, 1, 0);
  private readonly tmpL = new Vector3();
  private readonly tmpW = new Vector3();
  private readonly quat = new Quaternion();

  init(): void {
    this.guide = new Mesh(new BoxGeometry(1, 0.002, 1), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 }));
    this.guide.name = 'PrepCutGuide';
    this.guide.visible = false;
    this.world.createTransformEntity(this.guide);
    this.entry = new Mesh(new SphereGeometry(ENTRY_R, 14, 10), new MeshBasicMaterial({ color: '#ffd23c' }));
    this.entry.name = 'PrepCutEntry';
    this.entry.visible = false;
    this.world.createTransformEntity(this.entry);
    this.summary = makeTextSprite(' ', { width: 0.36 });
    this.summary.name = 'PrepSummary';
    this.summary.visible = false;
    this.world.createTransformEntity(this.summary);
    this.cleanupFuncs.push(this.queries.items.subscribe('qualify', (e) => this.seeCaseItem(e)));
    for (const e of this.queries.items.entities) this.seeCaseItem(e);
    // Every material and the range's work, and the shari (src/shari-system.ts).
    prep.tasksTotal = prepTasks(PREP_STAGE).length + 1;
    scrapsApi.clear = () => this.clearScraps();
    prepApi.taskDone = (what) => this.taskDone(what);
    prepApi.stock = (neta, stock) => this.stock(neta, stock, NETA[neta].stock);
    prepApi.paperIn = (side) => this.carried[side]?.kind === 'paper';
    prepApi.fromPot = (id, grade) => this.fromPot(id, grade);
    prepApi.boardFree = () => !this.boardMaterial() && !prep.boardBusy;
    prepApi.potWanted = (id) => !this.built || this.materials.some((m) => m.id === id && (m.state === 'box' || m.state === 'held' || m.state === 'pot'));
    prepApi.awaitingPot = (id) => this.materials.some((m) => m.id === id && (m.state === 'box' || m.state === 'held'));
    prepApi.usePaper = (side) => {
      const c = this.carried[side];
      if (c?.kind !== 'paper') return;
      c.used = true;
      c.mesh.material = usedPaper;
    };
    debugLines.push(() => {
      if (!prep.active) return 'Prep: done, the bar is open';
      const board = this.boardMaterial();
      const back = this.backMaterial();
      const on =
        (board ? ` | board: ${board.id} step ${board.step + 1}/${board.look.steps.length}` : '') +
        (back ? ` | ${back.state === 'basin' ? 'sink' : 'work table'}: ${back.id} step ${back.step + 1}` : '');
      return `Prep: ${prep.tasksDone}/${prep.tasksTotal} | scraps ${prep.scrapsLeft} | next ${prep.next ?? '-'}${on}`;
    });
  }

  /** Remember where each case item sits (the morning's stock is src/fish-order-system.ts's). */
  private seeCaseItem(entity: Entity): void {
    const neta = entity.getValue(CaseItem, 'neta') as NetaId;
    this.caseItems.set(neta, entity);
  }

  /** The delivered fish, laid in the ice box (each in its wrapping), and stage 4's whole fish in their box at the sink. */
  private build(): void {
    const box = stations.get(StationKind.IceBox)!;
    // The fish box on its low stand at the sink's foot, lying long along X.
    const fishBox = new Vector3(FISH_BOX_X, FISH_STAND_HEIGHT, FISH_BOX_Z);
    // Everything on easy; what was ordered on full.
    nakagoApi.clear();
    for (const id of todaysMaterials()) {
      const look = prepMaterialLook(id, kohadaScale());
      if (!look) continue;
      const root = look.root;
      const parts = new Map<string, Object3D>();
      const centres = new Map<string, Vector3>();
      root.updateMatrixWorld(true);
      root.traverse((o) => {
        if (o === root || !o.name) return;
        parts.set(o.name, o);
        const c = new Box3().setFromObject(o, true).getCenter(new Vector3()).sub(o.position);
        centres.set(o.name, c);
      });
      const inFishBox = 'fishBox' in PREP[id];
      let slot: Vector3;
      if (inFishBox) {
        const [sx, sy] = FISH_SLOT[id] ?? [0, 0];
        // The box lies long along X: across it (the slot's x) runs along Z.
        slot = new Vector3(fishBox.x, fishBox.y + FISH_BOX_ICE_TOP + sy, fishBox.z + sx);
      } else {
        const [sx, sy, sz] = SLOT[id] ?? [0, 0];
        slot = new Vector3(box.pos.x + sx, box.pos.y + sy, box.pos.z + (sz ?? 0));
        // The range's ingredients come in the fish shop's inserts (the anago opened, in its pack): each rests on its floor.
        if (NAKAGO_IDS.includes(id)) {
          slot.y += NAKAGO_FLOOR;
          nakagoApi.deliver(id, slot);
        }
      }
      const boxYaw = inFishBox ? FISH_BOX_YAW : 0;
      root.position.copy(slot);
      root.rotation.y = boxYaw;
      this.world.createTransformEntity(root);
      const frac = fractionOf(id);
      this.materials.push({ id, look, root, slot, state: 'box', home: 'box', boxYaw, lie: 'up', baseY: slot.y, frac, step: 0, parts, centres, grades: [], loose: [] });
    }
    if (this.materials.some((m) => this.fromFishBox(m))) this.buildSink(fishBox);
    this.built = true;
    // Today's tasks: what came, the work that comes with it, and the shari. Done already if nothing came.
    prep.tasksTotal = todaysTaskCount() + (stage.prep && !stageRice() ? 0 : 1);
    console.log(`[Prep] the delivery is in the ice box: ${this.materials.length} material(s)`);
    this.checkDone();
  }

  /** The back row's things for the whole fish: the box on its stand at the sink's foot, the board on the work table, the tools, a trash bin. */
  private buildSink(fishBox: Vector3): void {
    this.fishStand = createFishStand(FISH_BOX_DEPTH + 0.04, FISH_BOX_WIDTH + 0.04, FISH_STAND_HEIGHT);
    this.fishStand.position.set(fishBox.x, 0, fishBox.z);
    this.world.createTransformEntity(this.fishStand);
    this.fishBox = createFishBox(FISH_BOX_WIDTH, FISH_BOX_DEPTH, FISH_BOX_HEIGHT, FISH_BOX_ICE_TOP);
    this.fishBox.position.copy(fishBox);
    this.fishBox.rotation.y = Math.PI / 2;
    this.world.createTransformEntity(this.fishBox);
    this.workBoard = createWorkBoard(WORK_BOARD_WIDTH, WORK_BOARD_DEPTH, WORK_BOARD_THICKNESS);
    this.placeWorkBoard();
    this.world.createTransformEntity(this.workBoard);
    this.sinkBin = createTrashBin();
    this.sinkBin.name = 'SinkTrashBin';
    this.world.createTransformEntity(this.sinkBin);
    this.sinkLid = this.sinkBin.getObjectByName('Lid') ?? null;
    // The deba on its rest at the board's end, its handle toward the chef; the palm brush at the basin; the tweezers where the pin bones are.
    this.debaRest = createDebaRest(DEBA_REST_W, DEBA_REST_D, DEBA_REST_H);
    this.world.createTransformEntity(this.debaRest);
    this.rack = createKnifeRack(SINK_TOP - KNIFE_RACK_BACK[1]);
    this.world.createTransformEntity(this.rack);
    this.paperHolder = createPaperHolder();
    this.world.createTransformEntity(this.paperHolder);
    this.addTool('Deba', createDeba(), -Math.PI / 2);
    this.addTool('Tweezers', createTweezers(), 0);
    this.addTool('PalmBrush', createPalmBrush(), Math.PI / 2);
    this.placeTools();
    console.log('[Prep] the whole fish are in their box by the sink');
  }

  private addTool(kind: Tool['kind'], object: Object3D, homeYaw: number): void {
    this.world.createTransformEntity(object);
    this.tools.push({ object, home: new Vector3(), homeYaw, grip: new Vector3(), held: -1, kind });
  }

  /** Each tool's place, on the side this chef takes it from; the tweezers on the board where the next pin bones are, the fish's or the bar's. */
  private placeTools(): void {
    this.toolHands = handedness.version;
    this.sinkBin?.position.set(handedness.left ? SINK_BIN_LEFT_X : SINK_BIN_X, 0, SINK_BIN_Z);
    for (const t of this.tools) {
      if (t.kind === 'Deba') {
        const x = handedness.left ? DEBA_LEFT_X : DEBA_X;
        this.debaRest?.position.set(x, SINK_TOP, DEBA_REST_Z);
        t.home.set(x, SINK_TOP + DEBA_REST_H + 0.001, DEBA_Z);
        if (this.rack) hangRack(this.rack, 'back');
        if (this.paperHolder) hangPaper(this.paperHolder, 'back');
      } else if (t.kind === 'PalmBrush') {
        t.home.set(handedness.left ? BRUSH_LEFT_X : BRUSH_X, SINK_TOP, BRUSH_Z);
        t.grip.copy(t.home).add(this.tmp.set(0, 0.03, 0));
      } else this.placeTweezers(t);
      if (t.held < 0) this.layTool(t);
    }
  }

  /** Gripped on the knife hand's side (src/handedness.ts). */
  private placeTweezers(t: Tool): void {
    const back = this.materials.some((m) => m.state !== 'done' && m.look.steps.some((s, i) => i >= m.step && s.kind === 'pins' && s.back && m.state !== 'box'));
    const board = stations.get(StationKind.CuttingBoard);
    if (back || !board) {
      t.home.set(WORK_BOARD_X - sideX(BACK_TWEEZERS[0] + 0.055), WORK_BOARD_TOP + 0.001, WORK_BOARD_Z + BACK_TWEEZERS[1]);
      t.homeYaw = handedness.left ? 0 : Math.PI;
      t.grip.copy(t.home).add(this.tmp.set(-sideX(-0.05), 0.004, 0));
      return;
    }
    t.home.set(board.pos.x + sideX(TWEEZERS_X + 0.055), board.pos.y + 0.001, board.pos.z - 0.1);
    t.homeYaw = handedness.left ? Math.PI : 0;
    t.grip.copy(t.home).add(this.tmp.set(sideX(-0.05), 0.004, 0));
  }

  /** By the quaternion: set through the Euler angles at a quarter turn, the tilt it had in the hand stays (the deba stood stuck in the sink). */
  private layTool(t: Tool): void {
    if (t.kind === 'Deba') {
      if (this.debaInRack) {
        rackPose(DEBA_SLOT, this.debaPose);
        t.object.position.copy(this.debaPose.position);
        t.object.quaternion.copy(this.debaPose.quaternion);
        rackGrip(DEBA_SLOT, t.grip);
        return;
      }
      t.grip.copy(this.debaBeside(t));
    }
    t.object.position.copy(t.home);
    t.object.quaternion.setFromAxisAngle(this.yAxis, t.homeYaw);
  }

  /** The deba's handle when it lies on its rest. */
  private debaBeside(t: Tool): Vector3 {
    return this.tmp.copy(t.home).add(DEBA_LAID_GRIP);
  }

  private tool(kind: Tool['kind']): Tool | undefined {
    return this.tools.find((t) => t.kind === kind);
  }

  /** Delivered in the fish box at the sink (stage 4). */
  private fromFishBox(m: Material): boolean {
    return 'fishBox' in PREP[m.id];
  }

  /** Its next step is done at the back row: on its board on the work table, or in the sink. */
  private backNext(m: Material): boolean {
    return !!m.look.steps[m.step]?.back;
  }

  /** Its next step is the wash in the sink. */
  private washNext(m: Material): boolean {
    return m.look.steps[m.step]?.kind === 'rinse';
  }

  update(delta: number): void {
    this.time += delta;
    this.delta = delta;
    this.recordGrasps();
    if (this.summaryTime > 0) {
      this.summaryTime -= delta;
      if (this.summaryTime <= 0) this.summary.visible = false;
    }
    // The empty styrofoam box is put away once every fish in it is prepped (the user's shop).
    const box = stations.get(StationKind.IceBox);
    if (box?.entity.object3D) {
      // Nothing in it today (full: no ice box material ordered): it never comes.
      const shown = prep.delivered && prep.active && !prep.done && (!this.built || this.materials.some((m) => !this.fromFishBox(m)));
      if (box.entity.object3D.visible && !shown && prep.done) console.log('[Prep] the empty ice box is put away');
      box.entity.object3D.visible = shown;
    }
    if (!prep.active) {
      if (!this.cleared) this.clearAway();
      return;
    }
    if (!prep.delivered || !box) {
      this.publish();
      return;
    }
    if (!this.built) this.build();
    this.updateCook(delta);
    this.updateCarried(chef.netaSide);
    this.updateCarried(chef.riceSide);
    this.updateTools(delta);
    this.updateRolling(delta);
    this.updateSinkThings(delta);
    const board = this.boardMaterial();
    const step = board ? board.look.steps[board.step] : undefined;
    // The work in front of the chef: the fish on the work table (or being washed, in the sink or in a hand) facing the back row, the manaita facing the bar.
    const work = chef.facingBack ? this.backWork() : board;
    const live = work ? work.look.steps[work.step] : undefined;
    this.guide.visible = this.entry.visible = false;
    // Cooling goes on whichever way the chef faces.
    if (board && step?.kind === 'cool') this.updateCool(board, step, delta);
    this.debaLine = null;
    this.sinceCut += delta;
    if (work && live?.kind === 'cut') this.updateCut(work, live, delta);
    else if (work && live?.kind === 'pull') this.updatePull(work, live);
    else if (work && live?.kind === 'wipe') this.updateWipe(work);
    else if (work && live?.kind === 'brush') this.updateBrush(work);
    else if (work && live?.kind === 'scale') this.updateScale(work, live, delta);
    else if (work && live?.kind === 'turn') this.updateTurn(work, live);
    else if (work && live?.kind === 'rinse') this.updateRinse(work, live);
    else if (work && live?.kind === 'pins') this.updatePins(work, live);
    if (live?.kind !== 'turn' && this.turnSide >= 0) this.turnSide = -1;
    const deba = this.tool('Deba');
    if (deba && deba.held >= 0) this.debaHold.pose(deba.object, this.debaLine, delta);
    this.updatePick(chef.netaSide, board, live);
    this.updatePick(chef.riceSide, board, live);
    prep.scrapsLeft = this.loose.filter((l) => l.kind === 'scrap' && !l.done).length + this.carried.filter((c) => c?.kind === 'paper').length;
    this.publish();
    this.hints();
  }

  private boardMaterial(): Material | null {
    for (const m of this.materials) if (m.state === 'board') return m;
    return null;
  }

  /** The whole fish on its board on the work table, or in the sink. */
  private backMaterial(): Material | null {
    for (const m of this.materials) if (m.state === 'work' || m.state === 'basin') return m;
    return null;
  }

  /** The fish whose step is done at the back row now: the wash wherever it is held under the tap, the rest on its board. */
  private backWork(): Material | null {
    for (const m of this.materials) {
      if (this.washNext(m) ? m.state === 'basin' || m.state === 'held' : m.state === 'work' && this.backNext(m)) return m;
    }
    return null;
  }

  /** One is out of its box at the back row already. */
  private backBusy(): boolean {
    return this.materials.some((m) => m.state === 'work' || m.state === 'basin' || (m.state === 'held' && m.home === 'work'));
  }

  /** Root-local to world: the root's place, its turn about Y, and its mirror (a whole fish lies head right on the board). */
  private toWorld(m: Material, local: Vector3, out: Vector3): Vector3 {
    out.copy(local);
    out.x *= m.root.scale.x;
    return out.applyAxisAngle(this.yAxis, m.root.rotation.y).add(m.root.position);
  }

  private toLocal(m: Material, world: Vector3, out: Vector3): Vector3 {
    out.copy(world).sub(m.root.position).applyAxisAngle(this.yAxis, -m.root.rotation.y);
    out.x *= m.root.scale.x;
    return out;
  }

  /**
   * Laid on the board mirrored for a left-handed chef (all of the board's
   * work is). A fish lies head left, belly toward the chef, as built and as
   * it was washed (the owner, 2026-11-17: always so).
   */
  private boardFlip(): boolean {
    return handedness.left;
  }

  /** A point over the material's footprint (plus a margin), between its bottom and a little over its top. */
  private overMaterial(m: Material, p: Vector3, margin: number, above = 0.07): boolean {
    const l = this.toLocal(m, p, this.tmpL);
    const { halfWidth, length, top, alongX } = m.look;
    const ax = alongX ? length / 2 : halfWidth;
    const az = alongX ? halfWidth : length / 2;
    return Math.abs(l.x) < ax + margin && Math.abs(l.z) < az + margin && l.y > -0.02 && l.y < top + above;
  }

  /** The bar is open: the ice box and what is left in it are put away. */
  private clearAway(): void {
    this.cleared = true;
    this.guide.visible = this.entry.visible = false;
    for (const m of this.materials) m.root.visible = false;
    for (const l of this.loose) for (const p of l.parts) p.visible = false;
    for (const o of [this.fishBox, this.fishStand, this.workBoard, this.debaRest, this.sinkBin, ...this.tools.filter((t) => t.kind !== 'Deba').map((t) => t.object)]) if (o) o.visible = false;
    // The deba stays in sight, home in its rack.
    const deba = this.tool('Deba');
    if (deba && deba.held < 0) {
      this.debaInRack = true;
      deba.object.visible = true;
      this.layTool(deba);
    }
    this.showBarBin(true);
    console.log('[Prep] the ice box is put away');
  }

  private recordGrasps(): void {
    for (let side = 0; side < 2; side++) {
      const hand = hands.all[side];
      if (!hand.tracked) continue;
      const i = (this.graspHead[side] = (this.graspHead[side] + 1) % HISTORY);
      this.graspTime[side][i] = this.time;
      this.graspXYZ[side][i * 3] = hand.grasp.x;
      this.graspXYZ[side][i * 3 + 1] = hand.grasp.y;
      this.graspXYZ[side][i * 3 + 2] = hand.grasp.z;
    }
  }

  /** Where this hand's pinch point was just before the fingers closed (scratch vector). */
  private pinchPoint(side: number): Vector3 {
    const want = this.time - PINCH_LOOKBACK;
    let best = this.graspHead[side];
    for (let k = 0; k < HISTORY; k++) {
      const i = (this.graspHead[side] - k + HISTORY) % HISTORY;
      if (this.graspTime[side][i] === 0) break;
      best = i;
      if (this.graspTime[side][i] <= want) break;
    }
    const xyz = this.graspXYZ[side];
    return this.pinchAt.set(xyz[best * 3], xyz[best * 3 + 1], xyz[best * 3 + 2]);
  }

  // ---- the whole fish's tools and the sink -----------------------------------------------

  /**
   * The tweezers are taken with a pinch and held while it lasts; the deba is
   * chosen with a pinch or a closing hand and held in the fist, like the
   * board's knife. Let go, each goes back to its place.
   */
  private updateTools(delta: number): void {
    if (this.toolHands !== handedness.version) this.placeTools();
    for (const t of this.tools) {
      if (t.kind === 'Deba') {
        this.updateDeba(t, delta);
        continue;
      }
      if (t.kind === 'PalmBrush') {
        this.updatePalmBrush(t, delta);
        continue;
      }
      if (t.held < 0) {
        this.placeTweezers(t);
        this.layTool(t);
      }
      if (t.held < 0) {
        for (const side of [chef.riceSide, chef.netaSide]) {
          const hand = hands.all[side];
          const state = chef.hands[side];
          if (!hand.tracked || state.holding !== Held.None || this.carried[side]) continue;
          if (!hand.pinchStart || this.pinchPoint(side).distanceTo(t.grip) > TOOL_PICK) continue;
          if (state.needsWash) {
            this.washFirst(StationKind.Sink);
            continue;
          }
          t.held = side;
          state.holding = Held[t.kind];
          hand.pinchStart = false;
          console.log(`[Prep] the ${t.kind.toLowerCase()} in hand`);
          break;
        }
        continue;
      }
      const side = t.held as Side;
      const hand = hands.all[side];
      if (!hand.tracked || hand.pinchEnd) {
        this.putBack(t);
        coach.done('putTool');
        continue;
      }
      const yaw = (hand.yawDeg * Math.PI) / 180;
      t.object.position.copy(hand.grasp);
      t.object.quaternion.setFromAxisAngle(this.yAxis, yaw + Math.PI / 2);
    }
    prep.debaHeld = (this.tool('Deba')?.held ?? -1) >= 0;
    prep.tweezersHeld = (this.tool('Tweezers')?.held ?? -1) >= 0;
    prep.brushHeld = (this.tool('PalmBrush')?.held ?? -1) >= 0;
  }

  /** The palm brush in either hand, taken by a pinch, a fist or the fingers hooked round it while a fish is to be washed; the hand opened, it lies in its place again. */
  private updatePalmBrush(t: Tool, delta: number): void {
    if (t.held < 0) {
      if (prep.next !== 'rinse') return;
      for (const side of [chef.riceSide, chef.netaSide]) {
        const hand = hands.all[side];
        const beside = hand.tracked && chef.hands[side].holding === Held.None && !this.carried[side] && (hand.palm.distanceTo(t.grip) < BRUSH_PICK || hand.grasp.distanceTo(t.grip) < BRUSH_PICK);
        const hooked = this.brushGrip[side].hooks(hand, beside);
        const gripped = beside && hand.fistStart;
        if (!gripped && !hooked && !(beside && hand.pinchStart)) continue;
        // Held as the knives are: till the hand has plainly opened (loose fingers round a brush are no fist).
        this.brushGrip[side].take(hand, gripped || hooked);
        t.held = side;
        chef.hands[side].holding = Held.PalmBrush;
        hand.pinchStart = false;
        coach.done('holdBrush');
        console.log('[Prep] the palm brush in hand');
        return;
      }
      return;
    }
    const hand = hands.all[t.held];
    if (!this.brushGrip[t.held as Side].holds(hand, BRUSH_OPEN_SECONDS, delta)) {
      this.putBack(t);
      coach.done('putBrush');
      return;
    }
    if (!hand.tracked) return;
    // Under the fingers, its length across the hand.
    t.object.position.copy(hand.grasp).add(this.tmp.set(0, -0.03, 0));
    t.object.quaternion.setFromAxisAngle(this.yAxis, (hand.yawDeg * Math.PI) / 180);
  }

  private putBack(t: Tool): void {
    chef.hands[t.held as Side].holding = Held.None;
    t.held = -1;
    this.layTool(t);
    console.log(`[Prep] the ${t.kind === 'PalmBrush' ? 'palm brush' : t.kind.toLowerCase()} back in its place`);
  }

  /** The deba in the knife hand: taken while the scales or a cut at the back row wait for it. */
  private updateDeba(t: Tool, delta: number): void {
    const side = chef.riceSide;
    const hand = hands.all[side];
    const state = chef.hands[side];
    if (t.held < 0) {
      this.updateDebaRack(t);
      const free = (prep.next === 'cut' || prep.next === 'scale') && prep.where === 'table' && hand.tracked && state.holding === Held.None && !this.carried[side];
      const beside = free && (this.toDeba(t, hand.palm) < DEBA_PICK || this.toDeba(t, hand.grasp) < DEBA_PICK);
      const hooked = this.debaGrip.hooks(hand, beside);
      const gripped = beside && hand.fistStart;
      const pinched = free && hand.pinchStart && (beside || this.toDeba(t, this.pinchPoint(side)) < DEBA_PICK);
      if (!gripped && !hooked && !pinched) return;
      this.debaGrip.take(hand, gripped || hooked);
      this.debaHold.reset();
      this.debaDrop.reset();
      this.debaHold.read(hand, side, delta);
      t.held = side;
      state.holding = Held.Deba;
      hand.pinchStart = false;
      coach.done('holdDeba');
      console.log(`[Prep] the deba in hand (${gripped ? 'fist' : hooked ? 'hook' : 'pinch'})`);
      return;
    }
    this.debaHold.read(hand, side, delta);
    if (hand.tracked) this.debaDrop.follow(hand.palm, delta, this.debaBeside(t));
    if (this.debaGrip.holds(hand, this.debaHold.settled > 0 ? KNIFE_CUT_OPEN_SECONDS : KNIFE_OPEN_SECONDS, delta)) return;
    // Let go at the rack, it goes in; anywhere else it lies beside the board.
    this.debaInRack = this.debaDrop.here;
    this.putBack(t);
    coach.done('putDeba');
  }

  /** It starts the prep in the rack at the waist and goes home to it at the end, and when the rice takes the table (its rest is put away then). */
  private updateDebaRack(t: Tool): void {
    const home = this.debaWorking !== prep.active || (!this.debaInRack && riceOnTable());
    this.debaWorking = prep.active;
    if (!home) return;
    this.debaInRack = true;
    this.layTool(t);
  }

  /** From a point to the nearest part of the deba's handle: standing in the rack, or lying on its rest (along Z). */
  private toDeba(t: Tool, p: Vector3): number {
    const dz = p.z - t.grip.z;
    if (this.debaInRack) {
      const dy = p.y - t.grip.y;
      return Math.hypot(p.x - t.grip.x, dz, dy - Math.max(-DEBA_HANDLE, Math.min(DEBA_HANDLE, dy)));
    }
    return Math.hypot(p.x - t.grip.x, p.y - t.grip.y, dz - Math.max(-DEBA_HANDLE, Math.min(DEBA_HANDLE, dz)));
  }

  /** The fish box shows while a fish lies in it; the fish's board while one is still to be worked on it; the trash bin on the side the chef faces, its lid opening for a hand. */
  private updateSinkThings(delta: number): void {
    if (this.fishBox) this.fishBox.visible = this.materials.some((m) => this.fromFishBox(m) && (m.state === 'box' || (m.state === 'held' && m.home === 'box')));
    if (this.fishStand && this.fishBox) this.fishStand.visible = this.fishBox.visible;
    const scraps = this.loose.some((l) => l.kind === 'scrap' && !l.done && this.atBack(l));
    prep.tableBusy = scraps || this.backBusy();
    if (this.workBoard) {
      // It stays down till the last fish and its scraps have left it: put away while a fish was in the hand, it was missed (the owner, 2027-01-01). The rice wants its place for a while (the whole prep).
      const down = prep.tableBusy || (!riceOnTable() && this.materials.some((m) => this.backNext(m) && m.state !== 'cook' && m.state !== 'done'));
      const to = down ? 0 : 1;
      if (this.boardUp !== to) {
        const step = delta / BOARD_SECONDS;
        this.boardUp = this.boardUp < to ? Math.min(to, this.boardUp + step) : Math.max(to, this.boardUp - step);
        this.placeWorkBoard();
      }
      this.workBoard.visible = prep.workBoardOut = this.boardUp < 1;
      const deba = this.tool('Deba');
      if (this.debaRest && deba) {
        this.debaRest.visible = !riceOnTable() || deba.held >= 0;
        deba.object.visible = this.debaRest.visible || this.debaInRack;
      }
      if (this.workGlow > 0) {
        this.workGlow -= delta;
        if (this.workGlow <= 0) glowObject(this.workBoard, null);
      }
    }
    // One bin, seen on the side the chef works on (the owner, 2027-01-01: not two of them).
    if (this.sinkBin) {
      this.sinkBin.visible = chef.facingBack;
      this.showBarBin(!chef.facingBack);
    }
    if (this.sinkLid && this.sinkBin) {
      let near = false;
      for (const side of [0, 1] as const) {
        const hand = hands.all[side];
        if (!hand.tracked) continue;
        // (It stands before the board: a hand at work over it does not open it, one that brings something does.)
        const c = this.carried[side];
        const brings = !!c && c.kind !== 'material';
        const dx = hand.grasp.x - this.sinkBin.position.x;
        const dz = hand.grasp.z - SINK_BIN_Z;
        if (dx * dx + dz * dz < 0.06 && hand.grasp.y > SINK_BIN_TOP - TRASH_BIN_DEEP && hand.grasp.y < SINK_BIN_TOP + (brings ? 0.45 : 0.12)) near = true;
      }
      this.sinkLidAngle += ((near ? 1.2 : 0) - this.sinkLidAngle) * Math.min(1, delta * 10);
      this.sinkLid.rotation.z = this.sinkLidAngle;
    }
  }

  private showBarBin(on: boolean): void {
    const bin = stations.get(StationKind.TrashBin)?.entity.object3D;
    if (bin) bin.visible = on;
  }

  /** The fish's board between lying on the work table and standing on edge at the wall behind it. */
  private placeWorkBoard(): void {
    const k = this.boardUp * this.boardUp * (3 - 2 * this.boardUp);
    const board = this.workBoard!;
    board.rotation.x = (-Math.PI / 2) * k;
    board.position.set(WORK_BOARD_X, SINK_TOP, WORK_BOARD_Z).lerp(WORK_BOARD_AWAY, k);
    board.position.y += Math.sin(Math.PI * k) * 0.08;
  }

  /** A flash where this fish is worked on: the manaita, its board on the work table, or the sink. */
  private flashAt(m: Material, color: Color): void {
    if (m.state === 'board') feedback.flash(StationKind.CuttingBoard, color);
    else if (m.state !== 'work') feedback.flash(StationKind.Sink, color);
    else if (this.workBoard) {
      glowObject(this.workBoard, color);
      this.workGlow = FLASH_SECONDS;
    }
  }

  /** Over the back row's trash bin (its opening). */
  private overSinkBin(p: Vector3): boolean {
    if (!this.sinkBin) return false;
    const dx = p.x - this.sinkBin.position.x;
    const dz = p.z - SINK_BIN_Z;
    return dx * dx + dz * dz < 0.15 * 0.15 && p.y > SINK_BIN_TOP - TRASH_BIN_DEEP && p.y < SINK_BIN_TOP + 0.3;
  }

  /** Over the fish's board on the work table. */
  private overWork(p: Vector3): boolean {
    return (
      !!this.workBoard?.visible &&
      Math.abs(p.x - WORK_BOARD_X) < WORK_BOARD_WIDTH / 2 + 0.05 &&
      Math.abs(p.z - WORK_BOARD_Z) < WORK_BOARD_DEPTH / 2 + 0.06 &&
      p.y > WORK_BOARD_TOP - 0.05 &&
      p.y < WORK_BOARD_TOP + 0.35
    );
  }

  // ---- picking things up -----------------------------------------------------------

  /** A free hand's pinch: a fish from the ice (or the fish box, its board, the sink), a saku or scrap, or a sheet of paper. */
  private updatePick(side: Side, board: Material | null, live: PrepStep | undefined): void {
    const hand = hands.all[side];
    const state = chef.hands[side];
    if (!hand.tracked || !hand.pinchStart || state.holding !== Held.None || this.carried[side]) return;
    // A pull step's grips are taken by updatePull, a turn's by updateTurn.
    if (live?.kind === 'pull' && ((side === chef.netaSide && this.netaGrip) || (side === chef.riceSide && this.riceGrip))) return;
    if (live?.kind === 'turn' && this.turnSide === side) return;
    const at = this.pinchPoint(side);
    // A sheet from the holder beside the knife rack on the side the chef faces.
    const paper = paperTurn() && atPaper(chef.facingBack ? DEBA_SLOT : YANAGIBA_SLOT, at, hand.grasp);
    const loose = paper ? null : this.looseAt(at);
    if (loose) {
      if (state.needsWash && loose.kind === 'product') return this.washFirst(StationKind.CuttingBoard);
      this.carry(side, { kind: 'loose', loose });
      state.holding = Held.Saku;
      this.grabOffset[side].copy(this.worldOf(loose, 0)).sub(hand.grasp);
      return;
    }
    if (paper) {
      const mesh = paperSheet();
      this.world.createTransformEntity(mesh);
      this.carry(side, { kind: 'paper', mesh, used: false });
      state.holding = Held.Paper;
      this.wipeRub.reset();
      console.log('[Prep] a sheet of kitchen paper');
      return;
    }
    const m = this.materialAt(at);
    if (!m) return;
    // Either hand takes any of them (the owner, 2026-12-30: whichever is nearer). A fish for the board: the board free; a whole fish for its board: that one free, and the rice off the table.
    if (PREP[m.id].kind !== 'simmer') {
      if (m.state === 'box' && this.backNext(m)) {
        if (this.backBusy() || riceOnTable()) return;
      } else if (!this.backNext(m) && (board || prep.boardBusy)) return;
    }
    if (state.needsWash) return this.washFirst(this.fromFishBox(m) ? StationKind.Sink : StationKind.IceBox);
    const from = m.state === 'work' ? 'its board' : m.state === 'basin' ? 'the sink' : this.fromFishBox(m) ? 'the fish box' : 'the ice';
    this.endRolling();
    // The fillets go to the bar on a tray.
    if (m.state === 'work' && !this.backNext(m)) this.showTray(m);
    this.carry(side, { kind: 'material', m });
    m.state = 'held';
    state.holding = Held.Saku;
    this.grabOffset[side].copy(m.root.position).sub(hand.grasp);
    console.log(`[Prep] took the ${PREP[m.id].name.toLowerCase()} from ${from}`);
  }

  private washFirst(at: (typeof StationKind)[keyof typeof StationKind]): void {
    feedback.flash(at, COLOR_WARN);
    coach.mistake('washFirst', at);
    console.log('[Prep] wash your hands before touching the fish');
  }

  /** The highest material in a box under a point; or the fish on its board that goes to the sink or, filleted, to the bar; or the washed one in the sink. */
  private materialAt(p: Vector3): Material | null {
    let best: Material | null = null;
    for (const m of this.materials) {
      const takeable =
        m.state === 'box' ||
        (m.state === 'work' && m.step < m.look.steps.length && (this.washNext(m) || !this.backNext(m))) ||
        (m.state === 'basin' && !this.washNext(m));
      if (!takeable || !(this.overMaterial(m, p, 0.03) || this.byFish(m, p))) continue;
      if (!best || m.root.position.y > best.root.position.y) best = m;
    }
    return best;
  }

  /**
   * A pinch by the fish on its board, short of it: taken too, when carrying it
   * is what comes next and no knife is in the hand. On the Quest (2027-01-01),
   * in a small room, three pinches for it fell 3 to 13 cm short, and the work
   * stood still there.
   */
  private byFish(m: Material, p: Vector3): boolean {
    if (m.state !== 'work' || (this.tool('Deba')?.held ?? -1) >= 0) return false;
    const { halfWidth, length, top } = m.look;
    const before = m.root.position.z - p.z;
    return (
      Math.abs(p.x - m.root.position.x) < length / 2 + FISH_BESIDE &&
      before > -halfWidth - 0.03 && before < halfWidth + FISH_BEFORE &&
      p.y > m.root.position.y - 0.06 && p.y < m.root.position.y + top + FISH_OVER
    );
  }

  /** Let go over the basin or near it, a fish to be washed is in it. */
  private overBasin(p: Vector3): boolean {
    return (
      overStation(p, StationKind.Sink) ||
      (Math.abs(p.x - SINK_BASIN_X) < SINK_BASIN_WIDTH / 2 + BASIN_BESIDE && p.z > SINK_BASIN_Z - SINK_BASIN_DEPTH / 2 - BASIN_BEFORE && p.z < SINK_BASIN_Z + SINK_BASIN_DEPTH / 2 && p.y > SINK_TOP - 0.2 && p.y < SINK_TOP + 0.5)
    );
  }

  /** The tray under a fish's fillets while they are carried: as large as they lie. */
  private showTray(m: Material): void {
    this.dropTray();
    m.root.updateMatrixWorld(true);
    const box = new Box3();
    for (const p of m.parts.values()) if ((p as Mesh).isMesh && this.shows(p, m.root)) box.expandByObject(p, true);
    if (box.isEmpty()) return;
    const size = box.getSize(this.tmp);
    const tray = createCarryTray(size.x + 0.03, size.z + 0.03);
    const middle = box.getCenter(this.tmp2);
    middle.y = box.min.y;
    m.root.worldToLocal(middle);
    tray.position.copy(middle).add(this.tmp.set(0, -0.003, 0));
    m.root.add(tray);
    this.tray = tray;
  }

  private dropTray(): void {
    this.tray?.removeFromParent();
    this.tray?.traverse((o) => (o as Mesh).geometry?.dispose());
    this.tray = null;
  }

  private shows(p: Object3D, root: Object3D): boolean {
    for (let o: Object3D | null = p; o && o !== root; o = o.parent) if (!o.visible) return false;
    return true;
  }

  /** The nearest saku (once the work is done) or scrap under a point. */
  private looseAt(p: Vector3): Loose | null {
    let best: Loose | null = null;
    let bestD = PICK_RADIUS;
    for (const l of this.loose) {
      if (l.done) continue;
      const c = this.centreOf(l, this.tmp);
      const along = l.alongX ? Math.abs(p.x - c.x) : Math.abs(p.z - c.z);
      const across = l.alongX ? Math.abs(p.z - c.z) : Math.abs(p.x - c.x);
      const d = Math.hypot(across, Math.max(0, along - l.length / 2));
      if (d < bestD && Math.abs(p.y - c.y) < 0.08) {
        best = l;
        bestD = d;
      }
    }
    return best;
  }

  /** World position of a loose piece's part i (its home, or wherever it is now). */
  private worldOf(l: Loose, i: number): Vector3 {
    const p = l.parts[i];
    return this.tmp2.copy(p.position).add(l.m && p.parent === l.m.root ? l.m.root.position : this.zero);
  }
  private readonly zero = new Vector3();

  private centreOf(l: Loose, out: Vector3): Vector3 {
    return out.copy(this.worldOf(l, 0)).add(l.centre);
  }

  // ---- carrying and letting go ---------------------------------------------------------

  /** What a hand carries of the prep; shared, as chef.hands' holding does not cover it. */
  private carry(side: Side, c: Carried | null): void {
    this.carried[side] = c;
    prep.carrying[side] = c !== null;
  }

  private updateCarried(side: Side): void {
    const c = this.carried[side];
    if (!c) return;
    const hand = hands.all[side];
    if (hand.tracked) this.follow(c, side);
    if (hand.tracked && !hand.pinchEnd) return;
    this.carry(side, null);
    chef.hands[side].holding = Held.None;
    const at = hand.grasp;
    if (c.kind === 'material') return this.releaseMaterial(c.m, at);
    if (c.kind === 'paper') return this.releasePaper(c, at);
    this.releaseLoose(c.loose, at);
  }

  private follow(c: Carried, side: Side): void {
    const g = hands.all[side].grasp;
    if (c.kind === 'material') {
      c.m.root.position.copy(g).add(this.grabOffset[side]);
      rangeApi.carried(c.m.id, c.m.root);
    } else if (c.kind === 'paper') {
      c.mesh.position.copy(g);
    } else {
      const l = c.loose;
      const parent = l.m && l.parts[0].parent === l.m.root ? l.m.root.position : this.zero;
      // part 0 to the hand (plus the grab offset), the others keep their places around it
      const target = this.tmp.copy(g).add(this.grabOffset[side]).sub(parent);
      for (let i = 0; i < l.parts.length; i++) l.parts[i].position.copy(target).add(l.home[i]).sub(l.home[0]);
    }
  }

  private releaseMaterial(m: Material, at: Vector3): void {
    if (PREP[m.id].kind === 'simmer') {
      // Into its pot on the range (or back on the ice).
      if (rangeApi.putIn(m.id, m.root, at)) {
        m.state = 'pot';
        return;
      }
      m.root.position.copy(m.slot);
      m.state = 'box';
      return;
    }
    const board = stations.get(StationKind.CuttingBoard);
    this.dropTray();
    if (this.backNext(m)) {
      if (this.washNext(m) && this.overBasin(at)) {
        this.layInSink(m);
        feedback.flash(StationKind.Sink, COLOR_DONE);
        coach.done('takeMaterial');
        console.log(`[Prep] the ${PREP[m.id].name.toLowerCase()} is in the sink, under the tap`);
        return;
      }
      // (One fish on it at a time: a second one, from the other hand, goes back to its box.)
      if (this.overWork(at) && !this.materials.some((o) => o !== m && (o.state === 'work' || o.state === 'basin'))) {
        this.layOnWork(m);
        // Not the wash's way out: it was put down again where it came from.
        if (!this.washNext(m)) {
          this.flashAt(m, COLOR_DONE);
          coach.done('takeMaterial');
        }
        console.log(`[Prep] the ${PREP[m.id].name.toLowerCase()} is on its board by the sink`);
        return;
      }
      if (overStation(at, StationKind.CuttingBoard)) {
        feedback.flash(StationKind.CuttingBoard, COLOR_WARN);
        console.log(`[Prep] the ${PREP[m.id].name.toLowerCase()} is filleted on the board by the sink first`);
      }
    } else if (board && overStation(at, StationKind.CuttingBoard) && !this.boardMaterial() && !prep.boardBusy) {
      const [bx, bz] = m.look.boardAt ?? [0, 0];
      const flip = this.boardFlip();
      m.root.position.set(board.pos.x + sideX(bx), board.pos.y, board.pos.z + bz);
      m.root.rotation.y = 0;
      m.root.scale.x = flip ? -1 : 1;
      m.baseY = board.pos.y;
      m.state = 'board';
      prep.boardUsed = true;
      feedback.flash(StationKind.CuttingBoard, COLOR_DONE);
      coach.done('takeMaterial');
      console.log(`[Prep] the ${PREP[m.id].name.toLowerCase()} is on the board`);
      return;
    }
    this.backHome(m);
  }

  /** On its board on the work table, head on the chef's left; from the wash on mirrored for a left-handed chef, as all of the filleting is. */
  private layOnWork(m: Material): void {
    const [bx, bz] = m.look.workAt ?? [0, 0];
    const washed = !m.look.steps.some((s, i) => i >= m.step && s.kind === 'rinse');
    m.root.position.set(WORK_BOARD_X - sideX(bx), WORK_BOARD_TOP, WORK_BOARD_Z - bz);
    m.root.rotation.y = BACK_YAW;
    m.root.scale.x = washed && handedness.left ? -1 : 1;
    m.baseY = WORK_BOARD_TOP;
    m.state = 'work';
    m.home = 'work';
  }

  /** In the basin, under the tap, lying as it lay on its board. */
  private layInSink(m: Material): void {
    m.root.position.set(SINK_BASIN_X, SINK_BASIN_FLOOR, SINK_BASIN_Z);
    m.root.rotation.y = BACK_YAW;
    m.root.scale.x = 1;
    m.baseY = SINK_BASIN_FLOOR;
    m.state = 'basin';
    m.home = 'work';
  }

  /** Let go elsewhere: back in its box, or back on its board once it has been laid there. */
  private backHome(m: Material): void {
    if (m.home === 'work') {
      this.layOnWork(m);
      return;
    }
    m.root.scale.x = 1;
    m.root.position.copy(m.slot);
    m.root.rotation.y = m.boxYaw;
    m.baseY = m.slot.y;
    m.home = 'box';
    m.state = 'box';
  }

  private releasePaper(c: Extract<Carried, { kind: 'paper' }>, at: Vector3): void {
    if (overStation(at, StationKind.TrashBin) || !c.used) {
      // Thrown away (or an unused sheet put back in its box).
      c.mesh.visible = false;
      c.mesh.removeFromParent();
      if (c.used) this.thrown('paper');
      return;
    }
    // A used sheet left lying: one more scrap on the board.
    const board = stations.get(StationKind.CuttingBoard);
    if (board) c.mesh.position.set(board.pos.x + sideX(SCRAP_X), board.pos.y + 0.002, board.pos.z - 0.06);
    this.loose.push({ kind: 'scrap', m: null, parts: [c.mesh], home: [c.mesh.position.clone()], centre: new Vector3(), length: 0.1, product: null, done: false });
  }

  private releaseLoose(l: Loose, at: Vector3): void {
    if (l.kind === 'scrap') {
      if (overStation(at, StationKind.TrashBin) || this.overSinkBin(at)) {
        l.done = true;
        for (const p of l.parts) p.visible = false;
        this.thrown(l.parts[0].name);
        return;
      }
      this.putHome(l);
      return;
    }
    const product = l.product!;
    if (product.dest === 'case' && overStation(at, StationKind.NetaCase)) {
      l.done = true;
      for (const p of l.parts) p.visible = false;
      const full = l.full ?? NETA[product.neta].stock;
      const stock = l.stock ?? full;
      this.stock(product.neta, stock, full);
      feedback.flash(StationKind.NetaCase, COLOR_DONE);
      coach.done('stockSaku');
      console.log(`[Prep] ${product.neta} in the case (${stock} of ${full})`);
    } else if (product.dest === 'ice' && overStation(at, StationKind.IceBox)) {
      l.done = true;
      // Back on the ice where the bonito lay, to be seared later.
      const m = l.m!;
      const target = this.tmp.copy(m.slot).sub(m.root.position).sub(l.centre).add(this.tmp2.set(0, l.centre.y + 0.004, 0));
      for (let i = 0; i < l.parts.length; i++) l.parts[i].position.copy(target).add(l.home[i]).sub(l.home[0]);
      if (PREP_STAGE >= 3) {
        // The range takes it from here (skewers, the net): its own belly lies where this one would.
        for (const p of l.parts) p.visible = false;
        rangeApi.bellyOnIce(this.tmp.copy(m.slot).add(this.tmp2.set(0, 0.004, 0)));
      }
      feedback.flash(StationKind.IceBox, COLOR_DONE);
      coach.done('stockSaku');
      console.log(`[Prep] ${product.neta} back on the ice, to be seared`);
    } else if (product.dest === 'cure' && cureApi.lay(l.m!.id, l.parts, at)) {
      // Into its tray on the drainboard: the curing keeps it from here, and finishes its task.
      l.done = true;
      l.m!.state = 'cure';
      return;
    } else {
      this.putHome(l);
      return;
    }
    const m = l.m!;
    if (m.loose.every((x) => x.kind !== 'product' || x.done)) this.finish(m);
  }

  private putHome(l: Loose): void {
    for (let i = 0; i < l.parts.length; i++) l.parts[i].position.copy(l.home[i]);
  }

  private thrown(what: string): void {
    feedback.flash(StationKind.TrashBin, COLOR_DONE);
    coach.done('discardScrap');
    console.log(`[Prep] ${what} in the trash`);
  }

  // ---- the work on the board -------------------------------------------------------------

  /** Where a cut's guide line lies (world): its middle. (A root turns by 0 or π, so the axes stay the world's.) */
  private lineOf(m: Material, s: Extract<PrepStep, { kind: 'cut' }>, out: Vector3): Vector3 {
    const y = s.low ? 0.006 : m.look.top;
    this.tmpL.set(s.axis === 'z' ? s.at : s.mid, y, s.axis === 'z' ? s.mid : s.at);
    return this.toWorld(m, this.tmpL, out);
  }

  /** Which way along X (world) a cut along the bone, or a slit, goes: away from the end it starts at. */
  private boneWay(m: Material, from: 1 | -1): 1 | -1 {
    return -from * Math.sign(m.root.scale.x) * (Math.cos(m.root.rotation.y) < 0 ? -1 : 1) > 0 ? 1 : -1;
  }

  /**
   * The knife in the fist, near the line: its blade is laid to it, and the
   * fist's way along it is the stroke, the other hand steadying the fish.
   * Toward the chef for a line that runs so; to and fro for one across; along
   * the bone from the neck to the tail, in as many strokes as it takes. A
   * slit follows the knife's point instead, turned by the wrist or taken
   * along with the hand: on the Quest (2027-01-01) the belly was opened so,
   * the fist hardly moving, and the game saw nothing of it for five seconds.
   */
  private updateCut(m: Material, s: Extract<PrepStep, { kind: 'cut' }>, delta: number): void {
    const line = this.lineOf(m, s, this.tmp);
    const across = s.axis === 'x';
    const half = s.len / 2;
    const r = m.root.position;
    // Toward the chef (who stands at -Z of the work table, at +Z of the manaita).
    const toward = Math.cos(m.root.rotation.y) < 0 ? -1 : 1;
    const { slit } = s;
    // From one end to the other, on from where it has come to.
    const run = s.bone ?? slit;
    const way = run ? this.boneWay(m, run.from) : 0;
    const key = `${m.id}/${m.step}`;
    if (key !== this.cutKey) {
      this.cutKey = key;
      this.cutStart = null;
      this.boneDone = 0;
      this.slitY = r.y + m.look.top + SLIT_OVER;
      this.leaveCut();
      this.restAge = Infinity;
    }
    // At the back row the deba cuts; on the board the yanagiba (the deba too, if it is in hand).
    const deba = this.tool('Deba');
    const debaHeld = !!deba && deba.held >= 0;
    const held = debaHeld || knifeApi.held;
    this.guide.visible = held;
    this.guide.material.color.set(CUT_UNLIT);
    if (run) {
      // On the flank toward the chef, where the blade goes in: what is left of it.
      const left = s.len - this.boneDone;
      this.guide.position.set(line.x + way * (half - left / 2), r.y + run.y, line.z + toward * (slit ? m.look.halfWidth * 0.88 - s.at : (s.bone?.z ?? m.look.halfWidth - 0.008)));
      this.guide.scale.set(left, 1.5, 0.004);
      if (slit && held && this.boneDone < SLIT_REST) {
        this.entry.visible = true;
        this.entry.position.copy(this.guide.position).setX(line.x - way * half);
        this.entry.scale.setScalar(1 + 0.25 * Math.sin(this.time * 6));
      }
    } else {
      this.guide.position.copy(line).add(this.tmp2.set(0, 0.003, 0));
      this.guide.scale.set(across ? s.len : 0.003, 1, across ? 0.003 : s.len);
    }
    if (!held) {
      this.cutStart = null;
      this.leaveCut();
      return;
    }
    const hold = debaHeld ? this.debaHold : knifeApi.hold;
    const f = hold.fist;
    // A slit: where the blade, as the hand holds it, comes to the line; its tip, held short of it.
    let sx = f.x;
    if (slit) {
      const dz = hold.point.z - f.z;
      const k = Math.abs(dz) > 0.02 ? (line.z - f.z) / dz : 1;
      sx += (hold.point.x - f.x) * (k > 0 && k < 1 ? k : 1);
    }
    const y = slit ? this.slitY : s.bone ? r.y + s.bone.y : s.low ? r.y + SHAVE_Y : line.y;
    const x0 = line.x - half, x1 = line.x + half;
    // Along the bone the blade is where the fist is; a short cut across may be made with the fist beside its end, the blade pointing along it.
    const cx = s.bone ? Math.max(x0, Math.min(x1, f.x)) : sx;
    if (!this.fistNear(f, line, half, across, r.y)) {
      this.cutStart = null;
      this.leaveCut();
      return;
    }
    // The other hand, empty, steadies the fish: on it, or by the line (a fillet laid out beside it). The knife hand may hide it for a moment.
    const neta = hands.all[chef.netaSide];
    const nearRoot = Math.hypot(neta.palm.x - r.x, neta.palm.z - r.z) < m.look.halfWidth + m.look.length / 2 + 0.06;
    const nearLine = Math.hypot(neta.palm.x - line.x, neta.palm.z - line.z) < half + 0.12;
    const resting = neta.tracked && chef.hands[chef.netaSide].holding === Held.None && (nearRoot || nearLine) && neta.palm.y < r.y + m.look.top + 0.15;
    this.restAge = resting ? 0 : this.restAge + delta;
    const arrived = !this.cutNear;
    this.readAim(f, delta);
    const l = this.cutLine;
    l.along = !across;
    l.flat = !!(s.low || run);
    l.aim = slit ? Math.max(0, Math.min(1, (cx - x0) / s.len)) : -1;
    // The edge looks the way it goes; for a shave to the chef's left (a right-handed chef's), palm up.
    l.edge.set(way || -sideX(1) * toward, 0, 0);
    if (across) {
      l.from.set(x0, y, line.z);
      l.to.set(x1, y, line.z);
    } else {
      l.from.set(line.x, y, line.z + half * toward);
      l.to.set(line.x, y, line.z - half * toward);
    }
    l.floor = r.y + 0.004;
    l.part = l.lean = 0;
    // Turned another way than the cut wants, the blade does not cut: it is seen as it is held, and the line stays white.
    bladeWay.off = !hold.cuts(bladeWay.want, arrived, delta);
    if (bladeWay.off) {
      this.cutStart = null;
      const along = across ? f.x : f.z;
      if (arrived) this.wrongAt = along;
      if (Math.abs(along - this.wrongAt) >= CUT_STROKE) {
        this.wrongAt = along;
        coach.nudge();
        console.log(`[Prep] the blade is turned another way (twist ${hold.twistDeg.toFixed(0)}, wanted ${bladeWay.want})`);
      }
      return;
    }
    if (debaHeld) this.debaLine = l;
    else knifeApi.line = l;

    if (slit) {
      // In the belly where it is open (or about to be), over the skin anywhere else.
      const at = way > 0 ? cx - x0 : x1 - cx;
      const over = at > this.boneDone + SLIT_AHEAD || at < -SLIT_AHEAD || !this.cutAimed;
      this.slitY += (r.y + (over ? m.look.top + SLIT_OVER : slit.y) - this.slitY) * Math.min(1, delta * 14);
    }

    if (!this.cutAimed) return;
    this.guide.material.color.set(CUT_LIT);

    if (this.cutStart === null) {
      this.cutStart = across ? cx : f.z;
      this.offSum = this.offCount = 0;
    }
    // Drawn back the other way (after a catch, the blade is taken back for another stroke): the stroke starts over from there.
    if (!across && (f.z - this.cutStart) * toward < -0.005) {
      this.cutStart = f.z;
      this.offSum = this.offCount = 0;
    }
    const start = this.cutStart;
    const need = s.bone ? s.len - BONE_REST : slit ? s.len - SLIT_REST : across ? Math.min(CUT_STROKE, s.len * 0.8) : CUT_STROKE;
    const travel = across ? Math.abs(cx - start) : (f.z - start) * toward;
    // How straight: how far the fist strays to the side from where its stroke began (the blade lies on the line, wherever the fist is beside it).
    const side = across ? f.z : f.x;
    if (travel < 0.01) {
      this.strokeSide = side;
      this.strokeLow = f.y;
      this.offSum = this.offCount = 0;
    }
    this.strokeLow = Math.min(this.strokeLow, f.y);
    if (!run && (Math.abs(side - this.strokeSide) > travel * 0.5 + 0.015 || f.y > this.strokeLow + 0.03)) {
      // Rising, or too much to the side for a stroke along the line: only on its way somewhere.
      this.cutStart = null;
      return;
    }
    this.offSum += Math.abs(side - this.strokeSide) * 0.5;
    this.offCount++;
    if (this.restAge > CUT_REST_SECONDS) {
      // Without the other hand on it the fish only slides: the master shows how.
      if (travel >= Math.min(need, CUT_STROKE)) {
        this.cutStart = null;
        coach.nudge();
        console.log('[Prep] hold the fish with the other hand');
      }
      return;
    }
    if (run) {
      const at = way > 0 ? cx - x0 : x1 - cx;
      if (at > this.boneDone && at < this.boneDone + (slit ? SLIT_AHEAD : BONE_AHEAD)) this.boneDone = Math.min(at, s.len);
      else if (at > this.boneDone && travel >= Math.min(CUT_STROKE, need)) {
        // Begun farther on: the blade goes in at the neck (the vent), or where it left off. The master shows where.
        this.cutStart = null;
        coach.nudge();
        console.log(`[Prep] the ${slit ? 'point goes in at the vent' : 'blade goes in at the neck'}, on from where it is`);
      }
      if (slit) this.openSlit(m, slit, this.boneDone / need);
      if (s.open) {
        // The half comes up off the bone as the blade goes (パカっと開く; the owner, 2027-01-01).
        const half = m.parts.get(s.open.part);
        if (half) liftFlap(half, this.boneDone / need, s.open.edge);
      }
      if (this.boneDone < need) return;
    } else {
      l.part = Math.max(0, Math.min(1, travel / need));
      if (travel < need) return;
    }
    if (!debaHeld && !this.caught && edgeCatches()) {
      // The yanagiba's dull edge caught in the flesh: the line is not cut; draw it again.
      this.caught = true;
      this.cutStart = null;
      this.boneDone = Math.max(0, this.boneDone - CUT_STROKE);
      this.flashAt(m, COLOR_WARN);
      coach.mistake('dullEdge', StationKind.Knife);
      console.log(`[Prep] the dull edge caught in the flesh (edge ${chef.knifeSharp.toFixed(2)}): draw it again`);
      return;
    }
    this.caught = false;
    this.cutStart = null;
    this.sinceCut = 0;
    const mean = this.offSum / Math.max(1, this.offCount);
    const grade: Grade = mean < PREP_CUT_EXCELLENT ? 'Excellent' : mean < PREP_CUT_GOOD ? 'Good' : mean < PREP_CUT_POOR ? 'Poor' : 'Bad';
    m.grades.push(grade);
    if (!debaHeld) {
      chef.knifeDirty = true;
      wearKnife();
    }
    if (m.state === 'board') chef.boardDirt = Math.min(1, chef.boardDirt + BOARD_DIRT_PER_CUT);
    coach.done('cutPrep');
    console.log(`[Prep] ${s.say.toLowerCase()} (${PREP[m.id].name.toLowerCase()}, step ${m.step + 1}): ${grade}, ${(mean * 1000).toFixed(1)} mm off the line`);
    this.stepDone(m, s);
  }

  /** A slit opened this far (0..1): its opening shown from its start on, and what is inside swelling out of it. */
  private openSlit(m: Material, slit: Slit, k: number): void {
    k = Math.min(1, k);
    const mouth = slit.mouth ? (m.parts.get(slit.mouth) as Mesh | undefined) : undefined;
    if (mouth) {
      mouth.visible = k > 0;
      const count = mouth.geometry.getIndex()!.count;
      mouth.geometry.setDrawRange(0, Math.ceil((count * k) / 6) * 6);
    }
    const inside = slit.inside && m.parts.get(slit.inside.part);
    if (!inside) return;
    const u = Math.max(0, (k - GUTS_FROM) / (1 - GUTS_FROM));
    const out = u * u * (3 - 2 * u);
    inside.position.z = slit.inside!.z[0] + (slit.inside!.z[1] - slit.inside!.z[0]) * out;
  }

  private updatePull(m: Material, s: Extract<PrepStep, { kind: 'pull' }>): void {
    const neta = hands.all[chef.netaSide];
    const rice = hands.all[chef.riceSide];
    const netaAt = this.toWorld(m, s.netaAt, this.tmp);
    const riceAt = this.toWorld(m, s.riceAt, this.tmp2);
    // The holding hand: a pinch by its grip point, or anywhere on the fish.
    const holdAt = neta.tracked && neta.pinchStart ? this.pinchPoint(chef.netaSide) : null;
    if (holdAt && chef.hands[chef.netaSide].holding === Held.None && (holdAt.distanceTo(netaAt) < 0.09 || this.overMaterial(m, holdAt, 0.02))) {
      if (chef.hands[chef.netaSide].needsWash) this.washFirst(StationKind.CuttingBoard);
      else this.netaGrip = true;
    }
    if (rice.tracked && rice.pinchStart && chef.hands[chef.riceSide].holding === Held.None && this.pinchPoint(chef.riceSide).distanceTo(riceAt) < 0.09) {
      if (chef.hands[chef.riceSide].needsWash) this.washFirst(StationKind.CuttingBoard);
      else this.riceGrip = true;
    }
    if (!neta.pinch || !neta.tracked) this.netaGrip = false;
    if (!rice.pinch || !rice.tracked) this.riceGrip = false;
    const parts = s.parts.map((n) => m.parts.get(n)).filter((p): p is Object3D => !!p);
    if (!this.netaGrip || !this.riceGrip) {
      if (this.pullStart !== null) parts.forEach((p, i) => p.position.copy(this.pullHome[i]));
      this.pullStart = null;
      return;
    }
    if (this.pullStart === null) {
      this.pullStart = neta.grasp.distanceTo(rice.grasp);
      this.pullFrom.copy(rice.grasp);
      parts.forEach((p, i) => (this.pullHome[i] ??= new Vector3()).copy(p.position));
    }
    const moved = this.tmp.copy(rice.grasp).sub(this.pullFrom);
    parts.forEach((p, i) => p.position.copy(this.pullHome[i]).add(this.inParent(p, moved, this.tmpW)));
    // Pulled apart, or drawn well away from where it was gripped (toward the chef, past the holding hand).
    const apart = neta.grasp.distanceTo(rice.grasp) - this.pullStart;
    if (Math.max(apart, moved.length() * 0.8) < SQUID_PULL_DISTANCE) return;
    parts.forEach((p, i) => p.position.copy(this.pullHome[i]));
    this.pullStart = null;
    this.netaGrip = this.riceGrip = false;
    m.grades.push('Excellent');
    coach.done('pullPrep');
    console.log(`[Prep] ${s.say.toLowerCase()} (${PREP[m.id].name.toLowerCase()})`);
    this.stepDone(m, s);
  }

  /** Kitchen paper in either hand, rubbed over the material. */
  private updateWipe(m: Material): void {
    for (const side of [chef.netaSide, chef.riceSide]) {
      const c = this.carried[side];
      if (c?.kind !== 'paper') continue;
      const g = hands.all[side].grasp;
      // Over the fish, or over the fillets laid out beside it.
      const over = this.overMaterial(m, g, 0.05, 0.06) || this.overMaterial(m, this.tmp2.copy(g).setX(g.x - (this.toWorld(m, this.tmpL.set(0.27, 0, 0), this.tmp).x - m.root.position.x)), 0.05, 0.06);
      if (this.wipeRub.update(g, over) < RUB_WIPE_BOARD) continue;
      this.wipeRub.reset();
      c.used = true;
      c.mesh.material = usedPaper;
      m.grades.push('Excellent');
      coach.done('wipePaper');
      console.log(`[Prep] patted dry (${PREP[m.id].name.toLowerCase()})`);
      this.stepDone(m, m.look.steps[m.step]);
      return;
    }
  }

  /** Hot from the pot, it lies on the board a while before it can be worked. */
  private updateCool(m: Material, s: Extract<PrepStep, { kind: 'cool' }>, delta: number): void {
    if (this.coolFor !== m) {
      this.coolFor = m;
      this.coolT = 0;
    }
    this.coolT += delta;
    if (this.coolT < s.seconds) return;
    this.coolFor = null;
    console.log(`[Prep] the ${PREP[m.id].name.toLowerCase()} are cool enough to handle`);
    this.stepDone(m, s);
  }

  /** The tsume brush stroked over the material: the opened clams darken and shine. */
  private updateBrush(m: Material): void {
    for (const side of [chef.netaSide, chef.riceSide]) {
      if (!tsumeApi.tipAt(side, this.tmpW)) continue;
      // The bristles over the clams, touching or nearly (a few centimetres' grace).
      const over = this.overMaterial(m, this.tmpW, 0.03, 0.05);
      if (this.brushRub.update(this.tmpW, over) < RUB_WIPE_BOARD) continue;
      this.brushRub.reset();
      for (const mat of (m.root.userData.glaze as MeshStandardMaterial[] | undefined) ?? []) {
        mat.color.lerp(TSUME_COLOR, 0.5);
        mat.roughness = 0.22;
      }
      m.grades.push('Excellent');
      coach.done('brushTsume');
      console.log(`[Prep] tsume on (${PREP[m.id].name.toLowerCase()})`);
      this.stepDone(m, m.look.steps[m.step]);
      return;
    }
  }

  /** The hamaguri out of their pot, let go over the board (their broth stays for the soup): on the board to cool, then worked there. */
  private fromPot(id: PrepId, grade: Grade): boolean {
    const m = this.materials.find((x) => x.id === id && x.state === 'pot');
    const board = stations.get(StationKind.CuttingBoard);
    if (!m || !board) return false;
    if (this.boardMaterial() || prep.boardBusy) {
      feedback.flash(StationKind.CuttingBoard, COLOR_WARN);
      console.log(`[Prep] the board is in use: finish what is on it first`);
      return false;
    }
    const [bx, bz] = m.look.boardAt ?? [0, 0];
    m.root.position.set(board.pos.x + sideX(bx), board.pos.y, board.pos.z + bz);
    m.root.rotation.set(0, 0, 0);
    m.root.scale.x = 1;
    m.baseY = board.pos.y;
    m.state = 'board';
    m.step = 0;
    m.grades.push(grade);
    prep.boardUsed = true;
    feedback.flash(StationKind.CuttingBoard, COLOR_DONE);
    console.log(`[Prep] the ${PREP[m.id].name.toLowerCase()} are on the board to cool (${grade})`);
    return true;
  }

  /** A world direction in a part's parent's frame (the root turns; the fish's group rolls over). */
  private inParent(p: Object3D, dir: Vector3, out: Vector3): Vector3 {
    out.copy(dir);
    if (!p.parent) return out;
    out.applyQuaternion(p.parent.getWorldQuaternion(this.quat).invert());
    // A mirrored fish (a left-handed chef's board): its X runs the other way.
    p.parent.updateWorldMatrix(true, false);
    if (p.parent.matrixWorld.determinant() < 0) out.x = -out.x;
    return out;
  }

  /**
   * The deba scraped over the fish (tail to head, again and again) until the
   * scales on top are gone. The owner, 2026-12-31: only a sea bream wants a
   * scaler; all other fish are done with the knife, scraped with its edge,
   * and the flounder's shaved off with the blade flat (すき取り).
   */
  private updateScale(m: Material, s: Extract<PrepStep, { kind: 'scale' }>, delta: number): void {
    const deba = this.tool('Deba');
    const f = this.debaHold.fist;
    const line = this.tmp.copy(m.root.position).add(this.tmp2.set(0, m.look.top, 0));
    const half = m.look.length / 2;
    if (!deba || deba.held < 0 || !this.fistNear(f, line, half, true, m.root.position.y)) {
      this.leaveCut();
      return;
    }
    // Along the fish only, not up and away from it: lifting the knife just taken took the jack's few scales off within a second (the Quest, 2027-01-01).
    const dx = Math.abs(f.x - this.scaleLast.x);
    if (this.cutAimed && dx > Math.abs(f.y - this.scaleLast.y) + Math.abs(f.z - this.scaleLast.z)) this.scaled += dx;
    this.scaleLast.copy(f);
    this.readAim(f, delta);
    // The edge on the skin, leaning; or the blade flat on it, its edge toward the head.
    const l = this.cutLine;
    l.along = false;
    l.aim = -1;
    l.flat = !!s.shave;
    l.edge.set((headRight(m.lie) ? 1 : -1) * Math.sign(m.root.scale.x) * Math.sign(Math.cos(m.root.rotation.y)), 0, 0);
    l.from.set(line.x - half, line.y, line.z);
    l.to.set(line.x + half, line.y, line.z);
    l.floor = line.y;
    l.part = 0;
    l.lean = SCALE_LEAN * (chef.riceSide === 1 ? 1 : -1);
    this.debaLine = l;
    const part = m.parts.get(s.part) as Mesh | undefined;
    const left = Math.max(0, 1 - this.scaled / (s.rub ?? SCALE_RUB));
    if (part) (part.material as MeshStandardMaterial).opacity = SCALES_OPACITY * left;
    if (left > 0) return;
    this.scaled = 0;
    this.leaveCut();
    m.grades.push('Excellent');
    coach.done('scaleFish');
    console.log(`[Prep] scales off (${PREP[m.id].name.toLowerCase()})`);
    this.stepDone(m, { ...s, hide: [...(s.hide ?? []), s.part] });
  }

  /** The knife is at its line: once the fist has slowed there, what it does next is the stroke. */
  private readAim(f: Vector3, delta: number): void {
    if (this.cutNear) this.cutSpeed += (f.distanceTo(this.cutFist) / Math.max(delta, 1e-3) - this.cutSpeed) * Math.min(1, delta / 0.06);
    else this.cutSpeed = 1;
    this.cutFist.copy(f);
    this.cutNear = true;
    this.cutSlow = this.cutSpeed < CUT_AIM_SPEED ? this.cutSlow + delta : 0;
    // Not in the moment after a cut: the fist's way back from it went for the next one (the belly opened itself behind the head, twice on the Quest).
    if (this.cutSlow >= CUT_AIM_SECONDS && this.sinceCut > CUT_BETWEEN_SECONDS) this.cutAimed = true;
    this.cutStill = this.cutSpeed < CUT_STILL_SPEED ? this.cutStill + delta : 0;
    if (this.cutStill >= CUT_AIM_SECONDS) this.cutStart = null;
  }

  private leaveCut(): void {
    if (this.cutNear) bladeWay.off = false;
    this.cutNear = this.cutAimed = false;
    this.cutSlow = this.cutStill = 0;
  }

  /** The fist with the knife is by this line (its middle, half its length; across the board or toward the chef), low enough to work on it. */
  private fistNear(f: Vector3, line: Vector3, half: number, across: boolean, floor: number): boolean {
    if ((this.tool('Deba')?.held ?? -1) >= 0 ? this.debaDrop.busy : knifeApi.atRack) return false;
    const was = this.cutNear ? 1 : 0;
    const dx = Math.abs(f.x - line.x);
    const dz = Math.abs(f.z - line.z);
    return (
      Math.hypot(Math.max(0, dx - (across ? half : 0)), Math.max(0, dz - (across ? 0 : half))) < CUT_NEAR[was] &&
      (across || dx < CUT_BESIDE[was]) &&
      f.y < line.y + CUT_HIGH[was] && f.y > floor - 0.1
    );
  }

  /** A pinch on the fish (by the tail, or anywhere), taken over to the other side or lifted a little: it rolls over. */
  private updateTurn(m: Material, s: Extract<PrepStep, { kind: 'turn' }>): void {
    if (this.turnSide < 0) {
      for (const side of [chef.netaSide, chef.riceSide]) {
        const hand = hands.all[side];
        if (!hand.tracked || !hand.pinchStart || chef.hands[side].holding !== Held.None || this.carried[side]) continue;
        const at = this.pinchPoint(side);
        if (!this.overMaterial(m, at, 0.03) && at.distanceTo(this.toWorld(m, s.at, this.tmp)) > 0.08) continue;
        if (chef.hands[side].needsWash) {
          this.washFirst(m.state === 'work' ? StationKind.Sink : StationKind.CuttingBoard);
          return;
        }
        this.endRolling();
        this.turnSide = side;
        this.turnX = hand.grasp.x;
        this.turnY = hand.grasp.y;
        break;
      }
      if (this.turnSide < 0) return;
    }
    const hand = hands.all[this.turnSide];
    if (!hand.tracked || !hand.pinch) {
      this.turnSide = -1;
      this.layRolled(m, s.lie, 0);
      return;
    }
    const done = Math.max((hand.grasp.y - this.turnY) / TURN_LIFT, Math.abs(hand.grasp.x - this.turnX) / TURN_SWING);
    if (done < 1) {
      // It comes up with the hand a part of the way.
      this.layRolled(m, s.lie, 0.3 * Math.max(0, done));
      return;
    }
    this.turnSide = -1;
    m.grades.push('Excellent');
    coach.done('turnFish');
    console.log(`[Prep] turned over (${PREP[m.id].name.toLowerCase()})`);
    this.startRolling(m, s.lie);
    this.stepDone(m, s);
  }

  /** The way from how the fish lies to how it is to lie: end over end (its tail up and across), or over on its length. */
  private rollTo(m: Material, lie: PrepStep['lie']): void {
    const { group, thickness } = m.look.turnable!;
    const ends = headRight(lie) !== headRight(m.lie);
    this.rolling = {
      m, from: group.quaternion.clone(), y0: group.position.y, y1: lie === 'up' || lie === 'endUp' ? 0 : thickness,
      axis: ends ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0), sign: ends && headRight(m.lie) ? -1 : 1,
      high: ends ? m.look.length * 0.36 : m.look.halfWidth * 0.8, t: 0,
    };
  }

  /** The fish so far (0..1) on its way over; 0 lays it down again. */
  private layRolled(m: Material, lie: PrepStep['lie'], k: number): void {
    if (!m.look.turnable || !lie) return;
    if (!this.rolling) this.rollTo(m, lie);
    this.poseRolled(k);
    if (k === 0) this.rolling = null;
  }

  private poseRolled(k: number): void {
    const o = this.rolling!;
    const { group } = o.m.look.turnable!;
    group.quaternion.setFromAxisAngle(o.axis, o.sign * Math.PI * k).multiply(o.from);
    group.position.y = o.y0 + (o.y1 - o.y0) * k + Math.sin(Math.PI * k) * o.high;
  }

  private startRolling(m: Material, lie: PrepStep['lie']): void {
    if (!m.look.turnable || !lie) return;
    if (!this.rolling) this.rollTo(m, lie);
    this.rolling!.t = 0.3;
  }

  private updateRolling(delta: number): void {
    const o = this.rolling;
    if (!o || o.t <= 0) return;
    o.t = Math.min(1, o.t + delta / ROLL_SECONDS);
    if (o.t >= 1) this.endRolling();
    else this.poseRolled(o.t);
  }

  /** Over: as it lies now. */
  private endRolling(): void {
    if (!this.rolling) return;
    const { m } = this.rolling;
    this.rolling = null;
    this.lieDown(m);
  }

  private lieDown(m: Material): void {
    const { group, thickness } = m.look.turnable!;
    group.rotation.set(m.lie === 'over' ? Math.PI : 0, m.lie === 'endUp' ? Math.PI : 0, m.lie === 'endOver' ? Math.PI : 0);
    group.position.y = m.lie === 'up' || m.lie === 'endUp' ? 0 : thickness;
  }

  /** The fish washed under the running tap with the palm brush: the brush on it, or in the water over it, for a moment (the owner's own hands on the Quest, 2026-12-31, stood still there), the fish lying in the sink or held there. */
  private updateRinse(m: Material, s: Extract<PrepStep, { kind: 'rinse' }>): void {
    const brush = this.tool('PalmBrush');
    const hand = brush && brush.held >= 0 ? hands.all[brush.held] : null;
    const scrubs = !!hand?.tracked && (this.atWater(m, hand.grasp) || this.atWater(m, hand.palm));
    const washing = scrubs && this.fishUnderTap(m) && tap.wash();
    this.dryFor = scrubs && !tap.on ? this.dryFor + this.delta : 0;
    if (this.dryFor >= RINSE_DRY_SECONDS) tap.wash();
    // A hand that slips out for a moment loses little: the wash runs back as fast as it ran on.
    this.rinsed = Math.max(0, this.rinsed + (washing ? this.delta : -this.delta));
    if (this.rinsed > 0) feedback.progress(StationKind.Sink, this.rinsed / RINSE_FISH_SECONDS);
    if (this.rinsed < RINSE_FISH_SECONDS) return;
    this.rinsed = 0;
    m.grades.push('Excellent');
    coach.done('rinseFish');
    console.log(`[Prep] washed under the tap with the palm brush (${PREP[m.id].name.toLowerCase()})`);
    this.stepDone(m, s);
  }

  /** On the fish, or where the tap's water falls beside it. */
  private atWater(m: Material, p: Vector3): boolean {
    const y = m.root.position.y;
    const inWater = Math.hypot(p.x - SINK_BASIN_X, p.z - SPOUT_Z) < RINSE_REACH && p.y > y - 0.03 && p.y < y + RINSE_ABOVE + 0.05;
    return inWater || this.overMaterial(m, p, 0.03, RINSE_ABOVE - m.look.top);
  }

  /** The fish lies in the basin, or is held so that the water falls on it. */
  private fishUnderTap(m: Material): boolean {
    if (m.state === 'basin') return true;
    const y = m.root.position.y;
    return y > SINK_BASIN_FLOOR - 0.05 && y < SINK_TOP + 0.2 && this.overMaterial(m, this.tapAt.set(SINK_BASIN_X, y + 0.01, SPOUT_Z), 0.07);
  }
  private readonly tapAt = new Vector3();

  /** A pin bone's tip (world). */
  private pinTip(p: Object3D, out: Vector3): Vector3 {
    return p.localToWorld(out.set(-Math.sin(0.45) * PIN_LENGTH, Math.cos(0.45) * PIN_LENGTH, 0));
  }

  /** The tweezers' tips to a pin bone, then up: it comes out. Every pin out, the step is done. */
  private updatePins(m: Material, s: Extract<PrepStep, { kind: 'pins' }>): void {
    const tool = this.tool('Tweezers');
    if (!tool || tool.held < 0) {
      this.pinGrip = null;
      return;
    }
    const tip = hands.all[tool.held].grasp;
    if (!this.pinGrip) {
      for (const name of s.pins) {
        const p = m.parts.get(name);
        if (!p?.visible || this.pinTip(p, this.tmp).distanceTo(tip) > PIN_GRIP) continue;
        this.pinGrip = p;
        this.pinY = tip.y;
        break;
      }
      return;
    }
    const p = this.pinGrip;
    const at = this.pinTip(p, this.tmp);
    if (Math.hypot(at.x - tip.x, at.z - tip.z) > 0.04) {
      this.pinGrip = null;
      return;
    }
    if (tip.y - this.pinY < PIN_PULL) return;
    p.visible = false;
    this.pinGrip = null;
    console.log(`[Prep] a pin bone out (${PREP[m.id].name.toLowerCase()})`);
    if (s.pins.some((n) => m.parts.get(n)?.visible)) return;
    m.grades.push('Excellent');
    coach.done('pullPins');
    this.stepDone(m, s);
  }

  /** A step done: its effects, then the next step (or the saku, once all are done). */
  private stepDone(m: Material, s: PrepStep): void {
    if (s.kind !== 'turn') this.endRolling();
    for (const [name, dx, dz, dy = 0] of s.shift ?? []) {
      const p = m.parts.get(name);
      // Root-local offsets, in the part's own parent's frame (a part in the fish's group may be rolled over).
      if (p) p.position.add(p.parent === m.root || !p.parent ? this.tmp.set(dx, dy, dz) : this.tmp.set(dx, dy, dz).applyQuaternion(this.quat.copy(p.parent.quaternion).invert()));
    }
    if (s.lie && m.look.turnable) {
      m.lie = s.lie;
      this.lieDown(m);
    }
    for (const name of s.hide ?? []) {
      const p = m.parts.get(name);
      if (p) p.visible = false;
    }
    for (const name of s.show ?? []) {
      const p = m.parts.get(name);
      if (p) p.visible = true;
    }
    for (const name of s.scrap ?? []) {
      // The head and the guts stay where they fell on the fish's board; what the filleting leaves goes to its far side, or on the manaita to a pile clear of the work.
      if (m.state === 'work') this.scrapAside(m, name, name === 'Bone' || name.startsWith('Bones') || name === 'Spines' ? 'far' : null);
      else if (m.look.pileAt) this.scrapAside(m, name, 'pile');
      else this.toScrap(m, name);
    }
    m.step++;
    this.flashAt(m, COLOR_DONE);
    if (m.step < m.look.steps.length) return;
    // Every step done: the saku lie ready. Each crooked cut cost a slice or more, shared out among them.
    let loss = m.grades.reduce((sum, g) => sum + PREP_YIELD_LOSS[g], 0);
    const forCase = m.look.products.filter((p) => p.dest === 'case');
    const lost = forCase.map(() => 0);
    for (let i = 0; loss > 0 && forCase.length; i++, loss--) lost[i % forCase.length]++;
    // Off a mirrored fish, or one turned round at the back row, the pieces stand on their own.
    const apart = m.root.scale.x < 0 || m.state === 'work';
    for (const product of m.look.products) {
      const parts = product.parts.map((n) => m.parts.get(n)!);
      // Their places and middles in the world, as the scraps'.
      if (apart) for (const p of parts) this.toWorldPart(p);
      const centre = apart ? new Box3().setFromObject(parts[0], true).getCenter(new Vector3()).sub(parts[0].position) : m.centres.get(product.parts[0])!.clone();
      const full = this.shareOf(m, product);
      const k = forCase.indexOf(product);
      const l: Loose = {
        kind: 'product', m, parts, home: parts.map((p) => p.position.clone()), centre,
        length: this.lengthOf(m, product.parts[0]), alongX: m.look.alongX, product,
        stock: k < 0 ? full : Math.max(Math.ceil(full / 2), full - lost[k]), full, done: false,
      };
      m.loose.push(l);
      this.loose.push(l);
    }
  }

  // ---- the cook and the part-timer ---------------------------------------------------

  /** With the cook asked (and at the ice box), the fish still in it go to the back one by one and come out as full saku. */
  private updateCook(delta: number): void {
    staff.boxLeft = this.materials.filter((x) => x.state === 'box').length;
    if (!this.cooking && staff.cook && staff.cookReady) {
      const m = this.materials.filter((x) => x.state === 'box').sort((a, b) => b.slot.y - a.slot.y)[0];
      if (m) {
        staff.cookReady = false;
        m.state = 'cook';
        m.root.visible = false;
        this.cooking = m;
        this.cookLeft = COOK_SECONDS;
        this.cookDid = true;
        staff.cookOn = PREP[m.id].name;
        if (m.id === 'Tamago') tamagoApi.byCook();
        console.log(`[Prep] the cook takes the ${PREP[m.id].name.toLowerCase()} to the back`);
      }
    }
    const m = this.cooking;
    if (!m) return;
    this.cookLeft -= delta;
    if (this.cookLeft > 0) return;
    this.cooking = null;
    staff.cookOn = '';
    for (const product of m.look.products) {
      if (product.dest === 'ice' && PREP_STAGE >= 3) {
        // The belly too: seared in the back.
        this.stock(product.neta, NETA[product.neta].stock);
        rangeApi.bellyByCook();
        this.completeTask();
        continue;
      }
      // Cured too, in the back (the full difficulty's kohada and saba).
      if (product.dest !== 'case' && product.dest !== 'cure') continue;
      this.stock(product.neta, this.shareOf(m, product));
    }
    feedback.flash(StationKind.NetaCase, COLOR_DONE);
    console.log(`[Prep] the cook has put the ${PREP[m.id].name.toLowerCase()} saku in the case`);
    this.finish(m);
  }

  /** The part-timer's cleaning: every scrap on the board into the trash (one in a hand stays there). */
  private clearScraps(): void {
    for (const l of this.loose) {
      if (l.kind !== 'scrap' || l.done || this.carried.some((c) => c?.kind === 'loose' && c.loose === l)) continue;
      l.done = true;
      for (const p of l.parts) p.visible = false;
    }
    prep.scrapsLeft = this.loose.filter((l) => l.kind === 'scrap' && !l.done).length + this.carried.filter((c) => c?.kind === 'paper').length;
  }

  private lengthOf(m: Material, name: string): number {
    const p = m.parts.get(name)!;
    const size = new Box3().setFromObject(p, true).getSize(this.tmp);
    return m.look.alongX ? size.x : size.z;
  }

  /** A part out of its material into the world, where it is (its place, turn and mirror kept). */
  private toWorldPart(p: Object3D): void {
    p.updateWorldMatrix(true, true);
    const pos = new Vector3();
    const q = new Quaternion();
    const scale = new Vector3();
    p.matrixWorld.decompose(pos, q, scale);
    p.removeFromParent();
    this.world.createTransformEntity(p);
    p.position.copy(pos);
    p.quaternion.copy(q);
    p.scale.copy(scale);
    p.updateMatrixWorld(true);
  }

  /**
   * A freed scrap taken out of the material (so it stays put when the fish
   * is carried on): left where it fell, or laid clear of the rest of the
   * work: on the manaita's pile (rows toward the back, stacked a little), or
   * on the far side of the fish's board.
   */
  private scrapAside(m: Material, name: string, to: 'pile' | 'far' | null): void {
    const p = m.parts.get(name);
    if (!p) return;
    p.visible = true;
    p.updateWorldMatrix(true, true);
    const pos = new Vector3();
    const q = new Quaternion();
    const scale = new Vector3();
    p.matrixWorld.decompose(pos, q, scale);
    p.removeFromParent();
    this.world.createTransformEntity(p);
    p.position.copy(pos);
    p.quaternion.copy(q);
    p.scale.copy(scale);
    p.updateMatrixWorld(true);
    let box = new Box3().setFromObject(p, true);
    const board = stations.get(StationKind.CuttingBoard);
    if (to === 'far') {
      const n = this.pileCount++;
      const c = box.getCenter(new Vector3());
      p.position.x += WORK_BOARD_X - sideX(BACK_PILE_X) - c.x;
      p.position.y += WORK_BOARD_TOP + 0.002 + (n % 4) * 0.004 - box.min.y;
      p.position.z += m.root.position.z + BACK_PILE_GAP + (box.max.z - box.min.z) / 2 - c.z;
      p.updateMatrixWorld(true);
      box = new Box3().setFromObject(p, true);
    }
    if (to === 'pile' && board && m.look.pileAt) {
      const n = this.pileCount++;
      const c = box.getCenter(new Vector3());
      p.position.x += board.pos.x + sideX(m.look.pileAt[0]) - c.x;
      p.position.y += board.pos.y + 0.002 + (n % 4) * 0.004 - box.min.y;
      p.position.z += board.pos.z + m.look.pileAt[1] - (n % 4) * 0.035 - c.z;
      p.updateMatrixWorld(true);
      box = new Box3().setFromObject(p, true);
    }
    const size = box.getSize(new Vector3());
    const centre = box.getCenter(new Vector3()).sub(p.position);
    const l: Loose = {
      kind: 'scrap', m, parts: [p], home: [p.position.clone()], centre, length: Math.max(size.x, size.z), alongX: size.x >= size.z, product: null, done: false,
    };
    m.loose.push(l);
    this.loose.push(l);
  }

  /** A freed scrap goes to the pile on the board's left, to be thrown away. */
  private toScrap(m: Material, name: string): void {
    const p = m.parts.get(name);
    if (!p) return;
    const n = this.loose.filter((l) => l.kind === 'scrap').length;
    const big = name === 'Plastic' || name === 'Paper';
    // Laid across the board (its long side along X), the wrapping crumpled smaller.
    p.rotation.y = 0;
    if (big) p.scale.set(0.45, 0.6, 0.45);
    const geometry = (p as Mesh).geometry;
    geometry.computeBoundingBox();
    const bb = geometry.boundingBox!;
    const centre = bb.getCenter(new Vector3()).multiply(p.scale);
    const length = (bb.max.x - bb.min.x) * p.scale.x;
    // Its centre to the pile spot (root-local), in rows toward the back, stacked a little.
    p.position.set(SCRAP_X - centre.x, 0.002 + (n % 4) * 0.004 - (bb.min.y * p.scale.y), SCRAP_Z - (n % 4) * 0.035 - centre.z);
    p.visible = true;
    const l: Loose = { kind: 'scrap', m, parts: [p], home: [p.position.clone()], centre, length, alongX: true, product: null, done: false };
    m.loose.push(l);
    this.loose.push(l);
  }

  private finish(m: Material): void {
    m.state = 'done';
    if (m.grades.length) {
      const score = Math.round(m.grades.reduce((s, g) => s + GRADE_POINTS[g], 0) / m.grades.length);
      console.log(`[Prep] ${PREP[m.id].name} done: ${score}`);
    }
    this.completeTask();
  }

  /** Slices into a case item from the prep (added to what is there; its yield counted against straight cuts). */
  private stock(neta: NetaId, stock: number, full = stock): void {
    const item = this.caseItems.get(neta);
    if (item) {
      const left = item.getValue(CaseItem, 'remaining') ?? 0;
      const now = Math.min(NETA[neta].stock, left + stock);
      item.setValue(CaseItem, 'remaining', now);
      noteAdded(neta, now - left);
    }
    this.yieldGot += stock;
    this.yieldFull += full;
  }

  /** A saku's share of its case item: the item's full stock over the saku of it this material gives. */
  private shareOf(m: Material, product: PrepProduct): number {
    const n = m.look.products.filter((p) => p.neta === product.neta).length;
    return Math.round((NETA[product.neta].stock * m.frac) / Math.max(1, n));
  }

  /** A task from elsewhere is done: a material from its pot (its own task), the seared belly, the shari. */
  private taskDone(what: string): void {
    const m = this.materials.find((x) => x.id === what && (x.state === 'pot' || x.state === 'cure'));
    if (m) {
      m.state = 'done';
      m.root.visible = false;
    }
    console.log(`[Prep] ${what} done`);
    this.completeTask();
  }

  /** One more task done; once all are, the prep is over (cleaning comes next). */
  private completeTask(): void {
    prep.tasksDone++;
    this.checkDone();
  }

  private checkDone(): void {
    if (prep.done || prep.tasksDone < prep.tasksTotal) return;
    prep.done = true;
    const all = this.materials.flatMap((x) => x.grades);
    for (const g of all) prep.cutGrades[g]++;
    const total = Math.round(all.reduce((s, g) => s + GRADE_POINTS[g], 0) / Math.max(1, all.length));
    const grade: Grade = total >= 90 ? 'Excellent' : total >= 75 ? 'Good' : total >= 55 ? 'Poor' : 'Bad';
    const pct = Math.round((100 * this.yieldGot) / Math.max(1, this.yieldFull));
    // No grade here (shops differ in their prep): only what came of it.
    setSpriteText(this.summary, all.length ? `Prep done: ${this.yieldGot} of ${this.yieldFull} slices` : this.cookDid ? 'Prep done by the cook' : 'Prep done');
    const board = stations.get(StationKind.CuttingBoard);
    if (board) this.summary.position.copy(board.pos).add(this.tmp.set(0, 0.32, -0.05));
    this.summary.visible = true;
    this.summaryTime = RESULT_SECONDS * 2;
    console.log(`[Prep] all prep done${all.length ? ` (cuts ${grade} ${total}, ${pct}%)` : this.cookDid ? ' by the cook' : ''}, yield ${this.yieldGot}/${this.yieldFull} slices; now clean up`);
  }

  // ---- what comes next (master, practice, hints) ------------------------------------

  private publish(): void {
    prep.next = null;
    prep.takeToPot = false;
    prep.takeId = '';
    prep.onBoard = '';
    prep.say = '';
    prep.fish = prep.sayNext = '';
    prep.stepAt = prep.stepCount = 0;
    prep.guideAcross = prep.guideLow = false;
    prep.guideBone = 0;
    bladeWay.want = null;
    prep.where = 'board';
    prep.takeFrom = 'ice';
    prep.takeTo = 'board';
    prep.materialHeld = this.carried.some((c) => c?.kind === 'material');
    prep.productHeld = this.carried.some((c) => c?.kind === 'loose' && c.loose.kind === 'product');
    prep.washBusy = this.materials.some((m) => m.state === 'basin' || (m.state === 'held' && this.washNext(m)));
    prep.scrapHeld = this.carried.some((c) => c?.kind === 'loose' && c.loose.kind === 'scrap');
    prep.paperHeld = this.carried.some((c) => c?.kind === 'paper');
    prep.pinsAt.length = 0;
    const trash = stations.get(StationKind.TrashBin);
    if (trash) prep.trashAt.copy(trash.pos);
    paperSpot(chef.facingBack ? 'back' : 'bar', prep.paperAt);
    prep.sinkBinAt.set(this.sinkBin?.position.x ?? SINK_BIN_X, SINK_BIN_TOP, SINK_BIN_Z);
    for (const t of this.tools) (t.kind === 'Deba' ? prep.debaAt : t.kind === 'PalmBrush' ? prep.brushAt : prep.tweezersAt).copy(t.grip);
    prep.sinkWanted = prep.washBusy || this.materials.some((m) => m.state === 'work' && this.washNext(m));
    if (!prep.delivered) {
      prep.next = prep.ordered ? 'wait' : 'call';
      return;
    }
    const m = this.boardMaterial();
    if (m) {
      prep.onBoard = m.id;
      this.publishFish(m, 1);
      if (this.publishStep(m)) return;
      if (this.publishProduct(m)) return;
    }
    // A whole fish at the back row: its work on the board on the work table, its one wash in the sink.
    const back = this.backMaterial();
    if (back) {
      this.publishFish(back, 1);
      if (back.state === 'basin') {
        if (!this.washNext(back)) return this.publishTake(back);
        this.publishStep(back);
        prep.where = 'sink';
        return;
      }
      if (this.backNext(back) && !this.washNext(back)) {
        this.publishStep(back);
        prep.where = 'table';
        return;
      }
      // Its head and guts, then its bones, are thrown away before it is carried off the board.
      if (this.publishBackScrap()) return;
      if (this.washNext(back)) return this.publishTake(back);
      // Cured whole: from there to its tray.
      if (this.publishProduct(back)) {
        prep.onBoard = back.id;
        prep.where = 'table';
        return;
      }
    }
    const held = this.materials.find((x) => x.state === 'held');
    if (held && PREP[held.id].kind === 'simmer') {
      // The range's ingredient goes into its own pot.
      prep.next = 'pot';
      prep.onBoard = held.id;
      rangeApi.potAt(held.id, prep.slotAt);
      return;
    }
    // What is in a hand; the fillets, to the manaita at the bar; then the boxes, the ice box first, the one on top first.
    const filleted = back && back.step < back.look.steps.length && !m && !prep.boardBusy ? back : null;
    const byTop = (a: Material, b: Material) => b.slot.y - a.slot.y;
    const inBox = this.materials.filter((x) => x.state === 'box');
    // The tamago's scallops and eggs wait on the ice till the suribachi is out on the work table.
    const fromIce = inBox.filter((x) => !this.fromFishBox(x) && (x.id !== 'Tamago' || tamagoApi.ready())).sort(byTop)[0];
    const fromFish = back || riceOnTable() ? undefined : inBox.filter((x) => this.fromFishBox(x)).sort(byTop)[0];
    // The fish's board cleared of scraps before the next one comes onto it.
    if (!held && !filleted && !fromIce && fromFish && this.publishBackScrap()) return;
    const next = held ?? filleted ?? fromIce ?? fromFish;
    if (next) {
      this.publishTake(next);
      return;
    }
    // The scraps where the chef stands first (the work table's or the manaita's), not back and forth.
    const scraps = this.loose.filter((l) => l.kind === 'scrap' && !l.done);
    const scrap = scraps.find((l) => this.atBack(l) === (chef.stands === 'table' || chef.stands === 'sink')) ?? scraps[0];
    if (scrap) {
      prep.next = 'discard';
      this.centreOf(scrap, prep.scrapAt);
      if (this.atBack(scrap)) {
        prep.where = 'table';
        prep.trashAt.copy(prep.sinkBinAt);
      }
    }
  }

  /** A scrap of the whole fish's, left at the back row: thrown in the bin there. */
  private atBack(l: Loose): boolean {
    return this.worldOf(l, 0).z > BACK_ROW_Z - 0.25;
  }

  /** The next scrap at the back row, if one is left there. */
  private publishBackScrap(): boolean {
    const held = this.carried.find((c) => c?.kind === 'loose' && c.loose.kind === 'scrap') as Extract<Carried, { kind: 'loose' }> | undefined;
    const l = held?.loose ?? this.loose.find((o) => o.kind === 'scrap' && !o.done && this.atBack(o));
    if (!l) return false;
    prep.next = 'discard';
    this.centreOf(l, prep.scrapAt);
    prep.where = 'table';
    prep.trashAt.copy(prep.sinkBinAt);
    return true;
  }

  /** What the material gave, to be put in its place. */
  private publishProduct(m: Material): boolean {
    const p = m.loose.find((o) => o.kind === 'product' && !o.done);
    if (!p) return false;
    prep.next = 'stock';
    this.centreOf(p, prep.productAt);
    prep.stockTo = p.product!.dest;
    if (p.product!.dest === 'ice') prep.slotAt.copy(m.slot).add(this.tmp.set(0, 0.02, 0));
    else if (p.product!.dest === 'cure') cureApi.trayAt(m.id, prep.slotAt);
    else {
      // Its place in the case (where the chef's hand has it, src/handedness.ts).
      this.caseItems.get(p.product!.neta)?.object3D?.getWorldPosition(prep.slotAt);
    }
    return true;
  }

  /** Which fish it is and how far, for the guide card; `ahead`: the step it names as the next, counted from the one to do now. */
  private publishFish(m: Material, ahead: 0 | 1): void {
    prep.fish = m.id;
    prep.stepAt = m.step;
    prep.stepCount = m.look.steps.length;
    prep.sayNext = m.look.steps[m.step + ahead]?.say ?? '';
  }

  /** The material's next step, if it has one, for the master and practice. */
  private publishStep(m: Material): boolean {
    const s = m.look.steps[m.step];
    if (!s) return false;
    prep.materialAt.copy(m.root.position).add(this.tmp.set(0, m.look.top, 0));
    prep.say = s.say;
    switch (s.kind) {
      case 'cut':
        prep.next = 'cut';
        this.lineOf(m, s, prep.guideAt);
        prep.guideLength = s.len;
        prep.guideAcross = s.axis === 'x';
        prep.guideLow = !!s.low;
        prep.guideBone = s.bone ? this.boneWay(m, s.bone.from) : 0;
        prep.guideSlit = s.slit ? this.boneWay(m, s.slit.from) : 0;
        // Straight down, but flat along the bone, under a skin or belly bones; a belly is opened with the wrist turning.
        bladeWay.want = s.slit ? null : s.bone || s.low ? 'flat' : 'upright';
        break;
      case 'pull':
        prep.next = 'pull';
        this.toWorld(m, s.netaAt, prep.pullNeta);
        this.toWorld(m, s.riceAt, prep.pullRice);
        break;
      case 'wipe':
        prep.next = 'wipe';
        break;
      case 'cool':
        prep.next = 'cool';
        break;
      case 'brush':
        prep.next = 'tsume';
        break;
      case 'scale':
        prep.next = 'scale';
        prep.guideLow = !!s.shave;
        break;
      case 'turn':
        prep.next = 'turn';
        prep.turnEnds = headRight(s.lie) !== headRight(m.lie);
        this.toWorld(m, s.at, prep.pullNeta);
        break;
      case 'rinse':
        prep.next = 'rinse';
        // Where the water falls on it.
        prep.rinseAt.set(SINK_BASIN_X, this.toWorld(m, s.at, this.tmp).y, SPOUT_Z);
        break;
      case 'pins':
        prep.next = 'pins';
        for (const name of s.pins) {
          const p = m.parts.get(name);
          if (!p?.visible) continue;
          const k = prep.pinsAt.length;
          this.pinsPool[k] ??= new Vector3();
          prep.pinsAt.push(this.pinTip(p, this.pinsPool[k]));
        }
        break;
    }
    return true;
  }
  private readonly pinsPool: Vector3[] = [];

  /** The next material to take: where it lies (its near end, on top) and where it goes. */
  private publishTake(x: Material): void {
    prep.next = 'take';
    this.publishFish(x, 0);
    prep.takeTo = PREP[x.id].kind === 'simmer' ? 'pot' : this.washNext(x) ? 'sink' : this.backNext(x) ? 'work' : 'board';
    prep.takeToPot = prep.takeTo === 'pot';
    prep.takeId = x.id;
    prep.takeFrom = x.state === 'basin' ? 'sink' : x.home === 'work' ? 'work' : this.fromFishBox(x) ? 'fish' : 'ice';
    const { alongX, length, top } = x.look;
    this.tmpL.set(alongX ? length / 2 - 0.04 : 0, top + 0.012, alongX ? 0 : length / 2 - 0.04);
    if (x.look.takeAt) this.tmpL.set(x.look.takeAt[0], top + 0.012, x.look.takeAt[1]);
    if (x.state === 'held') prep.boxAt.copy(x.root.position);
    else this.toWorld(x, this.tmpL, prep.boxAt);
    const work = x.look.workAt ?? [0, 0];
    if (prep.takeTo === 'sink') prep.slotAt.set(SINK_BASIN_X, SINK_BASIN_FLOOR, SINK_BASIN_Z);
    else if (prep.takeTo === 'work') prep.slotAt.set(WORK_BOARD_X - sideX(work[0]), WORK_BOARD_TOP, WORK_BOARD_Z - work[1]);
    else {
      const board = stations.get(StationKind.CuttingBoard);
      const [bx, bz] = x.look.boardAt ?? [0, 0];
      if (board) prep.slotAt.copy(board.pos).add(this.tmp.set(sideX(bx), 0, bz));
    }
    // Where the chef stands for it: to take it, by what it lies on (the fish box: the drainboard); in the hand, where it goes.
    const at = x.state === 'held' ? prep.takeTo : prep.takeFrom;
    prep.where = at === 'sink' ? 'sink' : at === 'work' || at === 'fish' ? 'table' : 'board';
  }

  private hints(): void {
    switch (prep.next) {
      case 'take':
        // (The fish's board, its box and its bin are no stations: the master's mark shows them.)
        if (prep.materialHeld) {
          if (prep.where !== 'table') feedback.hints.add(prep.where === 'sink' ? StationKind.Sink : StationKind.CuttingBoard);
        } else if (prep.where === 'board' && prep.takeFrom === 'ice') feedback.hints.add(StationKind.IceBox);
        break;
      case 'cut':
        if (prep.where === 'board') feedback.hints.add(knifeApi.held ? StationKind.CuttingBoard : StationKind.Knife);
        break;
      case 'pull':
      case 'turn':
      case 'pins':
      case 'tsume':
        if (prep.where === 'board') feedback.hints.add(StationKind.CuttingBoard);
        break;
      case 'rinse':
        feedback.hints.add(StationKind.Sink);
        break;
      case 'wipe':
        if (prep.where === 'board') feedback.hints.add(this.carried.some((c) => c?.kind === 'paper') ? StationKind.CuttingBoard : StationKind.PaperBox);
        break;
      case 'stock':
        if (prep.where === 'board') feedback.hints.add(prep.productHeld ? StationKind.NetaCase : StationKind.CuttingBoard);
        break;
      case 'discard':
        if (prep.where === 'board') feedback.hints.add(this.carried.some((c) => c?.kind === 'loose') ? StationKind.TrashBin : StationKind.CuttingBoard);
        break;
    }
  }
}
