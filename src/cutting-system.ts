import { BoxGeometry, createSystem, type Entity, Euler, Mesh, MeshBasicMaterial, type Object3D, Quaternion, Vector3 } from '@iwsdk/core';
import { coach } from './coach.js';
import { COLOR_DONE, COLOR_WARN, feedback, glowObject } from './feedback.js';
import { bladeWay, chef, edgeCatches, knifeTurn, orderKind, orderTakes, paperTurn, prep, progress, service, type Side, wearKnife } from './game-state.js';
import { handedness, homePose, type Pose, sideSign, sideX } from './handedness.js';
import type { HandReader } from './hand-reader.js';
import { hands, RubTracker } from './hands.js';
import { atPaper, hangRack, RackDrop, rackPose, YANAGIBA_SLOT } from './knife-rack.js';
import { CUT_LIT, CUT_UNLIT, KnifeGrip, KnifeHold, type KnifeLine, newKnifeLine, YANAGIBA } from './knife-hold.js';
import { KNIFE_RACK_BAR, WORK_COUNTER_TOP } from './layout.js';
import { NETA, type NetaId } from './menu.js';
import { caseApi } from './neta-case-system.js';
import { pieceApi } from './piece-system.js';
import { prawnApi } from './prawn-system.js';
import { createKnifeRack } from './scene-assets/counter.scene-asset.js';
import { blockLength, CUT_LEAN_DEG, cutBack, cutSlant } from './scene-assets/lib/neta-look.js';
import { type Kind, overStation, stations } from './station-system.js';
import { Steady } from './steady.js';
import { CaseItem, Held, StationKind } from './sushi-components.js';
import { BOARD_DIRT_PER_CUT, CUT_LINE_HIGH, CUT_LINE_LEAVE, CUT_LINE_LOW, CUT_LINE_NEAR, CUT_REST_SECONDS, KNIFE_AIM, KNIFE_CUT_OPEN_SECONDS, KNIFE_OPEN_SECONDS, KNIFE_SWING_DEG, RUB_WIPE_KNIFE, SLICE_STROKE } from './tuning.js';

/** Where a saku's uncut end rests on the board (left of centre); it runs to the right. */
const SAKU_BOARD_LEFT = -0.2;
/** The slice lands this far right of the cut end. */
const SLICE_GAP = 0.06;
/** One slice is cut this far in from the saku's cut end (where the guide line shows). */
const SLICE_THICKNESS = 0.012;
const BLADE_REACH = 0.15;
/** The hand's place along the cut line, from the saku toward the chef, with the blade over the saku. */
const LINE_FROM = -0.03;
const LINE_TO = 0.3;
/** The edge's height over the board as the cut begins (on top of the saku) and at its end. */
const EDGE_FROM = 0.03;
const EDGE_TO = 0.001;
/** The slice's cut, from the middle of the saku's width to either side (along the slanted line). */
const SLICE_HALF = 0.04;
/** A pinch this close to the saku lying on the board picks it up again. */
const PICK_DISTANCE = 0.1;
/** The knife's handle along its own X, from the bolster to the butt (src/scene-assets/counter.scene-asset.ts createKnife). */
const HANDLE_FROM = -0.06;
const HANDLE_TO = -0.19;
/** A pinch or a hook of the fingers this close to the handle takes the knife; nearer the wet cloth beside it, the cloth. */
const HANDLE_PICK = 0.08;

/** The knife, for the roll and the prep: whether the rice hand holds it and where its blade is (world). */
export const knifeApi = {
  held: false,
  /** Being drawn from its rack or put into it: it cuts nothing. */
  atRack: false,
  /** A point of the blade as the hand's heading alone has it, level: what the roll and the stone are judged by. */
  blade: new Vector3(),
  /** The knife as it lies in the fist and is seen. */
  hold: new KnifeHold(YANAGIBA),
  /** What another system wants its blade laid to this frame (the prep's cut, the roll's); null: the hand has it. */
  line: null as KnifeLine | null,
  /** How far a point (world) is from the handle of the knife lying in its place (Infinity while it is held). */
  handleDistance: (_point: Vector3): number => Infinity,
};

/**
 * Taking from the neta case, cutting one slice with the yanagiba, and
 * keeping the knife clean.
 *  - The neta hand pinches what glows in the case (the hand must not need
 *    washing). A saku is set on the board; one that does not match the
 *    order glows amber and can be pinched back into the case. A ready-cut
 *    piece (kohada, prawn, shellfish, eel...) goes straight onto the
 *    fingers, so the wrong one is simply not taken.
 *  - The rice hand takes the knife by its handle, with a pinch or a fist, and
 *    holds it as long as either lasts; opening the hand puts it back.
 *  - With the neta hand resting on the saku, draw the blade toward you along
 *    the guide line at the saku's cut end, which runs slantwise (straight
 *    across, a slice would be too small for a topping): one slice is cut, the
 *    saku is a slice shorter and goes back to the case. Near the line the
 *    blade lies on it and only slides along it, whatever the hand trembles.
 *  - Wipe the blade on the wet cloth before putting it down.
 */
export class CuttingSystem extends createSystem({
  items: { required: [CaseItem] },
}) {
  private homes = new Map<Entity, { position: Vector3; quaternion: Quaternion }>();
  private held: Entity | null = null;
  /** The hand that carries it. */
  private heldSide: Side = 0;
  private onBoard: Entity | null = null;
  private knife: Entity | null = null;
  /** Where the knife is put down: beside the board on the knife hand's side (src/handedness.ts). */
  private readonly knifeRest: Pose = { position: new Vector3(), quaternion: new Quaternion(), scale: new Vector3() };
  private readonly sakuRest: Pose = { position: new Vector3(), quaternion: new Quaternion(), scale: new Vector3() };
  private knifeHeld = false;
  /** The rack at the waist, and whether the knife is in it (src/knife-rack.ts) or lies beside the board. */
  private rack!: Object3D;
  private inRack = true;
  private readonly rackDrop = new RackDrop(YANAGIBA_SLOT);
  private handsVersion = -1;
  /** The work was on last frame: the knife starts in the rack, and goes home to it at the end. */
  private working = false;
  private guide!: Mesh<BoxGeometry, MeshBasicMaterial>;
  /** The blade over the line is turned as the slice wants; and how far back it began to be drawn when it is not. */
  private wayRight = true;
  private wrongFrom = Infinity;
  /** The cut line (world): through the middle of the saku's width, toward the chef; to its side, away from the tip's; the tip's heading (degrees). */
  private readonly lineAt = new Vector3();
  private readonly lineDir = new Vector3();
  private readonly linePerp = new Vector3();
  private lineYaw = 0;
  /** The blade is on the line. */
  private onLine = false;
  /** Along the line: the farthest back the hand went, the stroke counting from there; how much of the cut is done (0..1). */
  private cutFrom: number | null = null;
  private cutPart = 0;
  /** Seconds since the neta hand was last on the saku. */
  private restAge = Infinity;
  /** The hand and its heading, its tremble taken out: what the slice is judged by. How the knife is seen is knifeApi.hold's. */
  private readonly steadyKnife = new Steady();
  private readonly handQ = new Quaternion();
  private readonly sliceLine = newKnifeLine();
  private readonly grip = new KnifeGrip();
  private readonly euler = new Euler();
  /** The dull edge caught on this slice: the next stroke takes it. */
  private caught = false;
  private wipeRub = new RubTracker();
  private readonly blade = new Vector3();
  /** The saku on the board: its uncut end, its centre and its cut end (world). */
  private readonly sakuPos = new Vector3();
  private readonly sakuMid = new Vector3();
  private sakuEndX = 0;
  private readonly tmp = new Vector3();
  private readonly flat = new Quaternion();

  init(): void {
    knifeApi.handleDistance = (point) =>
      this.knife && !this.knifeHeld ? this.toHandle(this.tmp.copy(point), this.knife.object3D!) : Infinity;
    this.guide = new Mesh(
      new BoxGeometry(0.006, 0.003, 0.08),
      new MeshBasicMaterial({ color: CUT_UNLIT, transparent: true, opacity: 0.9 }),
    );
    this.guide.name = 'CutGuide';
    this.guide.visible = false;
    this.world.createTransformEntity(this.guide);
    this.rack = createKnifeRack(WORK_COUNTER_TOP - KNIFE_RACK_BAR[1]);
    this.world.createTransformEntity(this.rack);
    hangRack(this.rack, 'bar');
    this.queries.items.subscribe('qualify', (entity) => {
      const object = entity.object3D;
      if (object) this.homes.set(entity, { position: object.position.clone(), quaternion: object.quaternion.clone() });
    });
  }

  update(delta: number): void {
    for (const entity of this.queries.items.entities) {
      if (!this.homes.has(entity) && entity.object3D) {
        this.homes.set(entity, { position: entity.object3D.position.clone(), quaternion: entity.object3D.quaternion.clone() });
      }
    }
    const knifeInfo = stations.get(StationKind.Knife);
    if (knifeInfo && !this.knife) this.knife = knifeInfo.entity;
    if (this.onBoard) this.measureSaku(this.onBoard);
    this.updateTake();
    this.updateKnife(delta);
    this.updateHints();
    this.publish();
  }

  /** Share where the saku and knife are, for the master. */
  private publish(): void {
    progress.knifeHeld = this.knifeHeld;
    if (this.knife && !this.knifeHeld) this.knife.object3D!.localToWorld(progress.knifeGripAt.set((HANDLE_FROM + HANDLE_TO) / 2, 0.014, 0));
    progress.sakuOnBoard = this.onBoard !== null;
    progress.sakuWrong = this.onBoard !== null && !orderTakes(caseApi.neta(this.onBoard));
    if (this.onBoard) {
      progress.sakuAt.copy(this.sakuMid);
      progress.cutAt.copy(this.lineAt);
      progress.cutYaw = this.lineYaw;
      if (homePose(this.onBoard.object3D!, this.sakuRest)) progress.sakuHome.copy(this.sakuRest.position);
      else {
        const home = this.homes.get(this.onBoard);
        if (home) progress.sakuHome.copy(home.position);
      }
    }
  }

  /**
   * The saku's ends on the board: it lies along +X from its uncut end (-X
   * for a left-handed chef, who cuts at its left end), as long as the
   * slices it has left.
   */
  private measureSaku(saku: Entity): void {
    const object = saku.object3D!;
    object.getWorldPosition(this.sakuPos);
    const body = object.getObjectByName('Body');
    const length = blockLength(caseApi.neta(saku)) * (body ? body.scale.x : 1) * sideSign();
    this.sakuEndX = this.sakuPos.x + length;
    this.sakuMid.set(this.sakuPos.x + length / 2, this.sakuPos.y, this.sakuPos.z);
    // Where the next slice comes off, and which way the knife goes through.
    const s = sideSign();
    const neta = caseApi.neta(saku);
    const x = this.sakuEndX - s * (cutBack(neta, Math.abs(length)) + SLICE_THICKNESS);
    this.lineAt.set(s * Math.max(s * this.sakuMid.x, s * x), this.sakuPos.y, this.sakuPos.z);
    this.lineYaw = cutSlant(neta) * s;
    const yaw = (this.lineYaw * Math.PI) / 180;
    this.lineDir.set(Math.sin(yaw), 0, Math.cos(yaw));
    this.linePerp.set(Math.cos(yaw), 0, -Math.sin(yaw));
  }

  /** Taking from the case with either hand, carrying a saku, setting it on the board or back. */
  private updateTake(): void {
    // The morning prep fills the case (src/prep-cut-system.ts); nothing is taken from it yet.
    if (prep.active) return;
    if (this.held) return this.carry();
    // Whichever hand closes on it; if both do at once, the neta hand.
    this.takeWith(chef.netaSide);
    if (!this.held) this.takeWith(chef.riceSide);
  }

  private takeWith(side: Side): void {
    const hand = hands.all[side];
    const state = chef.hands[side];
    if (!hand.tracked || !hand.pinchStart || state.holding !== Held.None) return;
    const isRice = side === chef.riceSide;
    // With a piece under way the rice hand is at the rice, the wasabi or the nori: it takes no fish then.
    if (isRice && !pieceApi.sliceWanted()) return;
    // The saku on the board, picked up again. The right one waits for the knife: the rice hand closing there means that,
    // and with the knife out the other hand holds it down, however it closes (on the Quest it was lifted so, and the strokes cut nothing).
    if (
      this.onBoard && hand.grasp.distanceTo(this.sakuMid) < PICK_DISTANCE && pieceApi.sliceWanted() &&
      !((isRice || this.knifeHeld) && orderTakes(caseApi.neta(this.onBoard)))
    ) {
      this.pickUp(this.onBoard, side);
      this.onBoard = null;
      return;
    }
    const item = caseApi.chosen(side);
    if (!item || caseApi.check(item) === 'shut') return;
    const neta = caseApi.neta(item);
    const { prep: how } = NETA[neta];
    // The uni, the roe and the fillings are taken by their own pieces (src/assembly/gunkan.ts, maki.ts).
    if (how !== 'saku' && how !== 'piece' && how !== 'age') return;
    if (state.needsWash) {
      feedback.flash(StationKind.NetaCase, COLOR_WARN);
      coach.mistake('washFirst', StationKind.NetaCase);
      console.log('[Cutting] wash your hand before touching the fish');
      return;
    }
    if (how === 'piece') this.takePiece(item, neta, side);
    else if (how === 'age') this.takeAge(item, side);
    else this.pickUp(item, side);
  }

  private pickUp(saku: Entity, side: Side): void {
    this.held = saku;
    this.heldSide = side;
    chef.hands[side].holding = Held.Saku;
    glowObject(saku.object3D!, null);
  }

  /** The saku goes with the hand that took it, until it lets go: into the case or onto the board. */
  private carry(): void {
    if (!this.held) return;
    const hand = hands.all[this.heldSide];
    const state = chef.hands[this.heldSide];
    const object = this.held.object3D!;
    if (hand.tracked) object.position.copy(hand.grasp);
    if (!hand.pinchEnd && hand.tracked) return;

    // Let go: into the case or onto the board.
    state.holding = Held.None;
    const neta = caseApi.neta(this.held);
    if (overStation(hand.grasp, StationKind.NetaCase)) {
      if (!orderTakes(neta)) coach.done('returnSaku');
      this.returnHome(this.held);
    } else {
      if (this.onBoard && this.onBoard !== this.held) this.returnHome(this.onBoard);
      const board = stations.get(StationKind.CuttingBoard)!;
      // Lengthwise on the board, cut end toward the knife hand (to the right; a left-handed chef's lies mirrored).
      object.position.set(board.pos.x + sideX(SAKU_BOARD_LEFT), board.pos.y, board.pos.z);
      object.quaternion.copy(this.flat);
      object.scale.x = Math.abs(object.scale.x) * sideSign();
      this.onBoard = this.held;
      this.measureSaku(this.held);
      if (!orderTakes(neta)) {
        glowObject(object, COLOR_WARN);
        feedback.flash(StationKind.CuttingBoard, COLOR_WARN);
        coach.mistake('wrongItem', StationKind.CuttingBoard);
        console.log(`[Cutting] ${neta} is not what was ordered`);
      } else {
        coach.done('takeSaku');
        feedback.flash(StationKind.CuttingBoard, COLOR_DONE);
      }
    }
    this.held = null;
  }

  /** A ready-cut piece straight onto that hand's fingers, if it is what was ordered. */
  private takePiece(item: Entity, neta: NetaId, side: Side): void {
    if (pieceApi.hasNeta() || prawnApi.busy()) return;
    if (!orderTakes(neta)) {
      glowObject(item.object3D!, COLOR_WARN);
      feedback.flash(StationKind.NetaCase, COLOR_WARN);
      coach.mistake('wrongItem', StationKind.NetaCase);
      console.log(`[Cutting] ${neta} is not what was ordered`);
      return;
    }
    if (!caseApi.consume(item, NETA[neta].perPiece)) return;
    // The kuruma-ebi is live: worked at the board first (boiled or raw), then onto the fingers.
    if (neta === 'Prawn') prawnApi.take(side);
    else pieceApi.take(neta, side);
    coach.done('takeSaku');
    feedback.flash(StationKind.NetaCase, COLOR_DONE);
    console.log(`[Cutting] took a piece of ${neta} (${item.getValue(CaseItem, 'remaining')} left)`);
  }

  /** An inari pouch onto that hand, if an inari was ordered. */
  private takeAge(item: Entity, side: Side): void {
    if (pieceApi.hasNeta()) return;
    if (service.order && orderKind() !== 'inari') {
      glowObject(item.object3D!, COLOR_WARN);
      feedback.flash(StationKind.NetaCase, COLOR_WARN);
      coach.mistake('wrongItem', StationKind.NetaCase);
      console.log('[Cutting] no inari was ordered');
      return;
    }
    if (caseApi.stock(item) < 1 || !pieceApi.takeAge(side)) return;
    caseApi.consume(item, 1);
    feedback.flash(StationKind.NetaCase, COLOR_DONE);
  }

  private returnHome(saku: Entity): void {
    const home = this.homes.get(saku);
    const object = saku.object3D!;
    // Its place in the case, for the chef's hand (src/handedness.ts); as first seen, failing that.
    if (homePose(object, this.sakuRest)) {
      object.position.copy(this.sakuRest.position);
      object.quaternion.copy(this.sakuRest.quaternion);
      object.scale.copy(this.sakuRest.scale);
    } else if (home) {
      object.position.copy(home.position);
      object.quaternion.copy(home.quaternion);
      object.scale.x = Math.abs(object.scale.x);
    }
    glowObject(saku.object3D!, null);
    if (this.onBoard === saku) this.onBoard = null;
  }

  private updateKnife(delta: number): void {
    knifeApi.held = this.knifeHeld;
    if (!this.knife) return;
    const side = chef.riceSide;
    const hand = hands.all[side];
    const state = chef.hands[side];
    const knifeObject = this.knife.object3D!;

    if (!this.knifeHeld) {
      this.guide.visible = false;
      this.updateRack(knifeObject);
      // In the rack the handle stands up: the fist closes on it, not over it.
      const gripped =
        hand.fistStart && (this.inRack ? this.nearHandle(this.tmp.copy(hand.palm), knifeObject) : overStation(hand.palm, StationKind.Knife));
      // Closing the fingers moves the pinch by some centimetres: where it was aimed or where it closed, either counts.
      const pinched =
        hand.pinchStart &&
        (this.nearHandle(hand.pinchPoint(this.tmp), knifeObject) || this.nearHandle(this.tmp.copy(hand.grasp), knifeObject));
      // The fingers hook round the handle, as they do into the rice: only in the knife's turn, and right at it (the wet cloth is close by).
      const beside =
        knifeTurn() && hand.tracked && state.holding === Held.None &&
        (this.nearHandle(this.tmp.copy(hand.palm), knifeObject) || this.nearHandle(this.tmp.copy(hand.grasp), knifeObject));
      const hooked = this.grip.hooks(hand, beside);
      // Wiped and put down with the piece under way, its work is over: fingers closing by it mean something else.
      if (!prep.active && !chef.knifeDirty && progress.kind !== null && progress.kind !== 'maki') return;
      // The kitchen paper hangs beside the rack: fingers nearer to it, while it is wanted, are after a sheet.
      if (this.inRack && paperTurn() && atPaper(YANAGIBA_SLOT, hand.grasp, hand.pinchPoint(this.tmp))) return;
      if (hand.tracked && state.holding === Held.None && (gripped || pinched || hooked)) {
        this.knifeHeld = true;
        this.grip.take(hand, gripped || hooked);
        state.holding = Held.Knife;
        this.leaveLine();
        this.steadyKnife.reset();
        knifeApi.hold.reset();
        this.rackDrop.reset();
        knifeApi.atRack = true;
        coach.done('holdKnife');
        console.log(`[Cutting] knife in hand (${gripped ? 'fist' : pinched ? 'pinch' : 'hook'})`);
      }
      return;
    }

    // Held: seen, the handle runs through the fist and turns with the wrist (src/knife-hold.ts); the slice is judged by the hand's heading alone.
    knifeApi.hold.read(hand, side, delta);
    if (hand.tracked) {
      this.rackDrop.follow(hand.palm, delta);
      knifeApi.atRack = this.rackDrop.busy;
      this.handQ.setFromEuler(this.euler.set(Math.PI / 2, (this.knifeYaw(hand) * Math.PI) / 180 + Math.PI / 2, 0, 'YXZ'));
      this.steadyKnife.update(hand.palm, this.handQ, delta);
    }
    this.blade.set(BLADE_REACH, 0, 0).applyQuaternion(this.steadyKnife.quaternion).add(this.steadyKnife.position);
    knifeApi.blade.copy(this.blade);

    // Wipe on the wet cloth: any part of the blade passing over it counts.
    const onCloth = this.bladeOver(StationKind.WetCloth, 0.1);
    if (this.wipeRub.update(this.blade, onCloth && chef.knifeDirty) >= RUB_WIPE_KNIFE) {
      chef.knifeDirty = false;
      this.wipeRub.reset();
      feedback.flash(StationKind.WetCloth, COLOR_DONE);
      coach.done('wipeKnife');
      console.log('[Cutting] knife wiped');
    }

    this.updateCut(hand, delta);
    this.poseKnife(knifeObject, delta);

    if (!this.grip.holds(hand, this.onLine || knifeApi.hold.settled > 0 ? KNIFE_CUT_OPEN_SECONDS : KNIFE_OPEN_SECONDS, delta)) {
      // Put down: into the rack at the waist, or else in its place beside the board.
      this.inRack = this.rackDrop.here;
      this.layKnife(knifeObject);
      this.knifeHeld = false;
      state.holding = Held.None;
      this.guide.visible = false;
      this.leaveLine();
      if (chef.knifeDirty) {
        chef.knifeUnwiped = true;
        feedback.flash(StationKind.Knife, COLOR_WARN);
        coach.mistake('knifeUnwiped', StationKind.Knife);
        console.log('[Cutting] knife put down without wiping');
      } else if (pieceApi.hasNeta()) {
        coach.done('putKnife');
      }
    }
  }

  /** The knife where it is kept now: in the rack, or beside the board. */
  private layKnife(knife: Object3D): void {
    if (this.inRack) rackPose(YANAGIBA_SLOT, this.knifeRest);
    else if (!homePose(knife, this.knifeRest)) return;
    knife.position.copy(this.knifeRest.position);
    knife.quaternion.copy(this.knifeRest.quaternion);
    knife.scale.copy(this.knifeRest.scale);
  }

  /** The knife starts the work in the rack and goes home to it when the work ends; a change of hands moves both across. */
  private updateRack(knife: Object3D): void {
    const working = chef.open || prep.active;
    const turned = this.handsVersion !== handedness.version;
    if (working === this.working && !turned) return;
    this.working = working;
    this.handsVersion = handedness.version;
    hangRack(this.rack, 'bar');
    this.inRack = true;
    this.layKnife(knife);
  }

  /**
   * The saku on the board and the knife in hand: near its cut line the blade
   * settles onto it. Drawn along it toward the chef by SLICE_STROKE, with the
   * neta hand resting on the saku, it takes the slice off.
   */
  private updateCut(hand: HandReader, delta: number): void {
    const saku = this.onBoard;
    if (!saku || !pieceApi.sliceWanted()) {
      this.guide.visible = false;
      this.restAge = Infinity;
      this.leaveLine();
      if (!prep.active) bladeWay.want = null;
      return;
    }
    this.guide.visible = true;
    // A block (the tamago) straight down, a fish at a slant.
    bladeWay.want = this.lineYaw === 0 ? 'upright' : 'slant';
    this.guide.position.set(this.lineAt.x, this.lineAt.y + 0.04, this.lineAt.z);
    this.guide.rotation.y = (this.lineYaw * Math.PI) / 180;

    const other = hands.all[chef.netaSide];
    const resting =
      other.tracked &&
      Math.hypot(other.palm.x - this.sakuMid.x, other.palm.z - this.sakuMid.z) < 0.15 &&
      other.palm.y < this.sakuPos.y + 0.16;
    this.restAge = resting ? 0 : this.restAge + delta;
    if (!hand.tracked) return;
    if (knifeApi.atRack) return this.leaveLine();

    // Where the hand is along the line, how far it is drawn toward the chef, and how far the blade's middle is off the line.
    const palm = this.steadyKnife.position;
    const along = (palm.x - this.lineAt.x) * this.lineDir.x + (palm.z - this.lineAt.z) * this.lineDir.z;
    const drawn = palm.z - this.lineAt.z;
    // By the hand's heading, or by the blade as it is seen in the fist: the nearer.
    const off = Math.min(this.offLine((palm.x + this.blade.x) / 2, (palm.z + this.blade.z) / 2), this.offLine(knifeApi.hold.mid.x, knifeApi.hold.mid.z));
    const height = Math.min(palm.y, this.blade.y) - this.sakuPos.y;
    const was = this.onLine;
    const near =
      along > LINE_FROM && along < LINE_TO &&
      off < (was ? CUT_LINE_LEAVE : CUT_LINE_NEAR) &&
      height < (was ? CUT_LINE_HIGH : CUT_LINE_LOW);
    if (!near) return this.leaveLine();
    this.onLine = true;
    // It lights while the blade over it is turned as the slice wants; turned another way it does not cut, and is seen as it is held.
    this.wayRight = knifeApi.hold.cuts(bladeWay.want, !was, delta);
    bladeWay.off = !this.wayRight;
    this.guide.material.color.set(this.wayRight ? CUT_LIT : CUT_UNLIT);
    if (!this.wayRight) {
      if (this.cutFrom !== null) this.cutFrom = null;
      this.wrongFrom = Math.min(this.wrongFrom, drawn);
      if (drawn - this.wrongFrom >= SLICE_STROKE) {
        this.wrongFrom = Infinity;
        coach.nudge();
        console.log(`[Cutting] the blade is turned another way (twist ${knifeApi.hold.twistDeg.toFixed(0)}, wanted ${bladeWay.want})`);
      }
      this.cutPart = 0;
      return;
    }
    this.wrongFrom = Infinity;

    // The stroke is the draw toward the chest, along the line or straight, from the farthest off the hand went (after a catch it is drawn again from there).
    this.cutFrom = this.cutFrom === null ? drawn : Math.min(this.cutFrom, drawn);
    if (this.restAge > CUT_REST_SECONDS) {
      // Without the neta hand on it the saku only slides: the master shows how.
      if (drawn - this.cutFrom >= SLICE_STROKE) {
        this.cutFrom = drawn;
        coach.nudge();
        console.log('[Cutting] rest the other hand on the saku');
      }
      this.cutPart = 0;
      return;
    }
    this.cutPart = Math.min(1, (drawn - this.cutFrom) / SLICE_STROKE);
    if (this.cutPart < 1) return;
    if (!this.caught && edgeCatches()) {
      // The dull edge caught in the flesh: the slice stays on; draw the blade again.
      this.caught = true;
      this.cutFrom = null;
      this.cutPart = 0;
      feedback.flash(StationKind.CuttingBoard, COLOR_WARN);
      coach.mistake('dullEdge', StationKind.Knife);
      console.log(`[Cutting] the dull edge caught in the flesh (edge ${chef.knifeSharp.toFixed(2)}): draw it again`);
    } else {
      this.cut(saku);
    }
  }

  /** Which way the knife points (degrees): as the fingers do, and with something to cut on the board mostly the way of the cut. */
  private knifeYaw(hand: HandReader): number {
    let aim: number;
    if (this.onBoard && pieceApi.sliceWanted()) aim = this.lineYaw;
    else if (progress.rollOnBoard && progress.cutsDone < progress.cutsNeeded) aim = 0;
    else return hand.yawDeg;
    const off = ((((hand.yawDeg - aim + 180) % 360) + 360) % 360) - 180;
    // Pointed well away from it (still at the knife box, or turned round), the hand has it.
    const share = KNIFE_AIM * Math.max(0, Math.min(1, (150 - Math.abs(off)) / 60));
    return aim + off * (1 - share);
  }

  private leaveLine(): void {
    if (this.onLine) {
      this.guide.material.color.set(CUT_UNLIT);
      bladeWay.off = false;
    }
    this.onLine = false;
    this.wrongFrom = Infinity;
    this.cutFrom = null;
  }

  private offLine(x: number, z: number): number {
    return Math.abs((x - this.lineAt.x) * this.linePerp.x + (z - this.lineAt.z) * this.linePerp.z);
  }

  /** The knife in the fist; near a cut its blade is laid to the line, from wherever the hand is. */
  private poseKnife(knifeObject: Object3D, delta: number): void {
    let line = knifeApi.line;
    knifeApi.line = null;
    if (this.onLine && this.wayRight) {
      line = this.sliceLine;
      // From the chef's end of the slice to its far one, down through the fish as the stroke goes on.
      line.from.copy(this.lineAt).addScaledVector(this.lineDir, SLICE_HALF);
      line.to.copy(this.lineAt).addScaledVector(this.lineDir, -SLICE_HALF);
      line.floor = this.lineAt.y + EDGE_TO;
      line.from.y = line.to.y = this.lineAt.y + EDGE_FROM;
      line.part = this.cutPart;
      line.lean = ((-CUT_LEAN_DEG * Math.PI) / 180) * sideSign();
      line.swing = (KNIFE_SWING_DEG * Math.PI) / 180;
    }
    knifeApi.hold.pose(knifeObject, line, delta);
  }

  /** True when a point (world; changed here) is within HANDLE_PICK of the knife's handle. */
  private nearHandle(point: Vector3, knifeObject: Object3D): boolean {
    return this.toHandle(point, knifeObject) < HANDLE_PICK;
  }

  /** From a point (world; changed here) to the nearest part of the knife's handle. */
  private toHandle(point: Vector3, knifeObject: Object3D): number {
    knifeObject.worldToLocal(point);
    const x = Math.max(HANDLE_TO, Math.min(HANDLE_FROM, point.x));
    return Math.hypot(point.x - x, point.y, point.z);
  }

  /** True when the blade, as it is seen or as the hand's heading has it, passes within `radius` of the station, at blade height. */
  private bladeOver(kind: Kind, radius: number): boolean {
    const { heel, tip } = knifeApi.hold;
    // Not while it lies along a cut: its far end may pass over the cloth there.
    return this.segmentOver(kind, radius, hands.all[chef.riceSide].palm, this.blade) || (knifeApi.hold.settled === 0 && this.segmentOver(kind, radius, heel, tip));
  }

  private segmentOver(kind: Kind, radius: number, a: Vector3, b: Vector3): boolean {
    const info = stations.get(kind);
    if (!info) return false;
    const ax = a.x, az = a.z;
    const bx = b.x, bz = b.z;
    const dx = bx - ax, dz = bz - az;
    const len2 = dx * dx + dz * dz;
    let t = len2 > 0 ? ((info.pos.x - ax) * dx + (info.pos.z - az) * dz) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + dx * t - info.pos.x;
    const cz = az + dz * t - info.pos.z;
    const y = a.y + (b.y - a.y) * t;
    return cx * cx + cz * cz < radius * radius && y > info.pos.y - 0.05 && y < info.pos.y + 0.2;
  }

  private cut(saku: Entity): void {
    const neta = caseApi.neta(saku);
    this.tmp.set(this.sakuEndX + sideSign() * SLICE_GAP, this.sakuPos.y, this.sakuPos.z);
    // The line is at the knife hand's end: that leaves the skin edge on the customer's right.
    pieceApi.cut(neta, true, this.tmp);
    caseApi.consume(saku, 1);
    this.returnHome(saku);
    chef.knifeDirty = true;
    wearKnife();
    chef.boardDirt = Math.min(1, chef.boardDirt + BOARD_DIRT_PER_CUT);
    this.leaveLine();
    this.caught = false;
    feedback.flash(StationKind.CuttingBoard, COLOR_DONE);
    coach.done('cut');
    console.log(`[Cutting] cut one slice of ${neta}, ${saku.getValue(CaseItem, 'remaining')} left`);
  }

  private updateHints(): void {
    if (!chef.open) return;
    if (this.held) return;
    if (orderKind() === 'nigiri' && !this.onBoard && !pieceApi.hasNeta()) feedback.hints.add(StationKind.NetaCase);
    if (this.onBoard && !this.knifeHeld && pieceApi.sliceWanted()) feedback.hints.add(StationKind.Knife);
    if (this.onBoard && this.knifeHeld && pieceApi.sliceWanted()) feedback.hints.add(StationKind.CuttingBoard);
    if (this.knifeHeld && chef.knifeDirty) feedback.hints.add(StationKind.WetCloth);
  }
}
