/**
 * Sushi bar layout: every structural dimension in one place (meters).
 *
 * Coordinates: the player's head is at x = 0, z = 0 and the chef floor is
 * y = 0. The player faces -Z (toward the customers); +X is the player's right.
 *
 * Side view, from the customer side toward the chef:
 *
 *   customer counter | tsukedai | manaita ........ player ........ | sink, cabinet | back wall
 *        0.40        |   0.30   |  0.36  |<-------- aisle 1.0 -------->|     0.55
 *
 * The aisle is measured from the tsukedai's chef-side edge to the face of the
 * back row. The manaita lies inside it, against the tsukedai, on the chef's
 * work counter; the player is at PLAYER_ACROSS_AISLE of the aisle (0.5 = middle).
 *
 * After changing a number, run `npm run layout` so the scene nodes in
 * public/scenes/main.iwsdk.scene.json move to match. The models read these
 * constants directly.
 *
 * Keep this module import-free: scripts/sync-layout.mjs loads it on its own.
 */

// --- depths, along Z ---
export const CUSTOMER_COUNTER_DEPTH = 0.4;
export const TSUKEDAI_DEPTH = 0.3;
export const MANAITA_DEPTH = 0.36;
export const MANAITA_WIDTH = 1.0;
export const MANAITA_THICKNESS = 0.02;
/** Work counter depth beyond the manaita on the chef side (room for the knife and cloth). */
export const WORK_COUNTER_LIP = 0.04;
/** Chef aisle: tsukedai edge to the face of the sink and cabinet row. */
export const AISLE_WIDTH = 1.0;
/** Where the player is across the aisle: 0 = at the tsukedai, 0.5 = middle, 1 = at the sink. */
export const PLAYER_ACROSS_AISLE = 0.5;
/** Depth of the back row (sink unit); the back wall stands right behind it. */
export const BACK_ROW_DEPTH = 0.55;
/** On the tsukedai: the neta case on the chef side, the geta in front of it. */
export const NETA_CASE_DEPTH = 0.19;
export const GETA_DEPTH = 0.1;

// --- lengths, along X ---
/** Length of the counters, the tsukedai and the eaves. */
export const BAR_LENGTH = 1.8;
/** Neta case: outer length along the bar, and the machine housing at its left end. */
export const NETA_CASE_WIDTH = 1.525;
export const NETA_HOUSING_WIDTH = 0.12;
/** Sliding glass doors on the chef side, side by side across the glass part. */
export const NETA_DOOR_COUNT = 5;
/** Length of the chef's room between its end walls. */
export const ROOM_LENGTH = 3.0;

// --- heights ---
/** The customer floor is one step below the chef floor. */
export const STEP_HEIGHT = 0.2;
export const WORK_COUNTER_TOP = 0.75;
export const TSUKEDAI_TOP = 0.78;
/** Customer counter height above the customer floor. */
export const CUSTOMER_COUNTER_HEIGHT = 0.75;
/** The back row's top: about the waist of a seated chef (the owner, 2026-12-31, on the Quest: at 0.85 it stood at the chest). */
export const SINK_TOP = 0.65;
/** The shelf halfway up the cupboard under the sink (its top): the suribachi lives there (full difficulty). */
export const SINK_SHELF_Y = 0.3;
export const CEILING_HEIGHT = 2.4;

// --- eaves (hisashi) over the tsukedai ---
/** Underside of the eaves beam: a little above a standing chef's head. */
export const EAVES_HEIGHT = 1.95;
/** Roof depth (front to back) and how much higher its back edge is than its front. */
export const EAVES_DEPTH = 0.6;
export const EAVES_RISE = 0.2;
/** Gap between the roof's back edge and the tsukedai's chef-side edge (toward the chef). */
export const EAVES_BACK_OVERLAP = 0.04;
export const NOREN_LENGTH = 0.32;
export const NOREN_PANELS = 5;
export const LANTERN_COUNT = 4;
/** Lantern size and how far it hangs below the beam. */
export const LANTERN_WIDTH = 0.17;
export const LANTERN_HEIGHT = 0.24;
export const LANTERN_DROP = 0.1;
/** Where along the eaves the lanterns hang: 0 = back edge (chef side), 1 = front edge. */
export const LANTERN_ALONG = 0.65;
export const TILE_PITCH = 0.06;

// --- back row, along X ---
export const SINK_WIDTH = 0.9;
/**
 * Basin centre X: just left of straight behind the player (facing the sink),
 * so both hands reach it and the work table on its right is wide enough for
 * the hangiri and the ohitsu side by side.
 */
export const SINK_BASIN_X = 0.2;
export const SINK_BASIN_WIDTH = 0.45;
export const SINK_BASIN_DEPTH = 0.34;
/** Rim between the sink's front face and the basin. */
export const SINK_FRONT_RIM = 0.04;
/** The basin's floor below the top, and the shallow water standing on it (world height). */
export const SINK_BASIN_DROP = 0.16;
export const SINK_BASIN_WATER_Y = SINK_TOP - SINK_BASIN_DROP + 0.022;
/** The faucet's spout: its lower end, and how far behind the basin's front edge the water falls. */
export const SPOUT_Y = SINK_TOP + 0.21;
export const SPOUT_INSET = 0.11;
/** Top strip on the basin's right (seen facing the sink): the deba. */
export const SINK_END_STRIP = 0.125;
/**
 * Hand towel: over a small bar standing on the sink's front edge, a little
 * above it, so that the headset sees the hand that takes it (hung under the
 * edge it was too low for the cameras; Quest 3S, 2026-12-17).
 */
export const TOWEL_BAR_Y = SINK_TOP + 0.02;
/** From the bar down to the bottom hem of the towel's front panel. */
export const TOWEL_DROP = 0.205;
/** How far the towel bar stands off the sink's front edge. */
export const TOWEL_STANDOFF = 0.035;
export const CABINET_WIDTH = 0.7;
export const CABINET_DEPTH = 0.4;
export const CABINET_HEIGHT = 1.8;
export const CABINET_GAP = 0.03;
/**
 * Stainless work table, then a commercial gas range, on the sink's right
 * (seen facing the sink). The table takes the hangiri (shari-kiri) with the
 * ohitsu brought beside it; the gas rice cooker sits on its undershelf.
 */
export const WORKTABLE_WIDTH = 0.65;
/** Gas range: four burners over an oven with a side cupboard on each side. */
export const RANGE_WIDTH = 0.65;
/** Height of the range's top frame (the grates sit just above it): level with the sink. */
export const RANGE_HEIGHT = SINK_TOP;
export const BACK_ROW_GAP = 0.01;
/** Kitchen doorway in the end wall on the player's left (-X), centred on the aisle. */
export const KITCHEN_DOOR_WIDTH = 0.8;
export const KITCHEN_DOOR_HEIGHT = 1.85;
export const KITCHEN_DEPTH = 0.9;
export const WALL_THICKNESS = 0.06;

// --- the seated player's body, for the reach check ---
/** The bar fits itself to this height of the eyes; lower = a higher bar (the owner, 2026-12-31: a little higher than at 1.25). */
export const SEATED_EYE_HEIGHT = 1.2;
export const SHOULDER_BELOW_EYES = 0.23;
export const SHOULDER_BEHIND_EYES = 0.06;
export const SHOULDER_HALF_WIDTH = 0.18;
/** Shoulder joint to palm centre with the arm straight (average adult). */
export const ARM_REACH = 0.62;

// --- derived lines (do not edit; change the numbers above) ---
export const TSUKEDAI_CHEF_Z = -AISLE_WIDTH * PLAYER_ACROSS_AISLE;
export const TSUKEDAI_CUSTOMER_Z = TSUKEDAI_CHEF_Z - TSUKEDAI_DEPTH;
export const CUSTOMER_COUNTER_FAR_Z = TSUKEDAI_CUSTOMER_Z - CUSTOMER_COUNTER_DEPTH;
export const BACK_ROW_Z = TSUKEDAI_CHEF_Z + AISLE_WIDTH;
export const BACK_WALL_Z = BACK_ROW_Z + BACK_ROW_DEPTH;
/** Where the tap's water falls (world; it falls at SINK_BASIN_X). */
export const SPOUT_Z = BACK_ROW_Z + SINK_FRONT_RIM + SPOUT_INSET;
export const WORK_COUNTER_DEPTH = MANAITA_DEPTH + WORK_COUNTER_LIP;
export const MANAITA_Z = TSUKEDAI_CHEF_Z + MANAITA_DEPTH / 2;
export const MANAITA_NEAR_Z = TSUKEDAI_CHEF_Z + MANAITA_DEPTH;
export const MANAITA_TOP = WORK_COUNTER_TOP + MANAITA_THICKNESS;
export const NETA_CASE_Z = TSUKEDAI_CHEF_Z - NETA_CASE_DEPTH / 2;
/** Glass part of the neta case (right of the housing), centred on the player: case origin X. */
export const NETA_GLASS_WIDTH = NETA_CASE_WIDTH - NETA_HOUSING_WIDTH;
export const NETA_CASE_X = -NETA_HOUSING_WIDTH / 2;
export const NETA_DOOR_PITCH = NETA_GLASS_WIDTH / NETA_DOOR_COUNT;
/** Case floor top (where the case items stand) and the line their chef-side ends sit on, just inside the doors. */
export const NETA_FLOOR_Y = TSUKEDAI_TOP + 0.054;
export const NETA_FRONT_Z = NETA_CASE_Z + NETA_CASE_DEPTH / 2 - 0.025;
/** Space kept clear at each end of the glass part, and between the neta hand's items and the rice hand's. */
const NETA_END_MARGIN = 0.008;
export const NETA_ZONE_GAP = 0.014;

/**
 * X centres of the case items, left to right, spread evenly over the glass
 * part (which is centred on the player). `zoneStart` is the index of the
 * first rice-hand item, where a wider gap goes. Throws if they do not fit.
 */
export function caseItemXs(widths: readonly number[], zoneStart = -1): number[] {
  const left = -NETA_GLASS_WIDTH / 2 + NETA_END_MARGIN;
  const usable = NETA_GLASS_WIDTH - 2 * NETA_END_MARGIN - (zoneStart > 0 ? NETA_ZONE_GAP : 0);
  const total = widths.reduce((sum, w) => sum + w, 0);
  if (total > usable) throw new Error(`case items need ${total.toFixed(3)} m but the case has ${usable.toFixed(3)} m`);
  const gap = widths.length > 1 ? (usable - total) / (widths.length - 1) : 0;
  const xs: number[] = [];
  let x = left;
  widths.forEach((w, i) => {
    if (i === zoneStart) x += NETA_ZONE_GAP;
    xs.push(x + w / 2);
    x += w + gap;
  });
  return xs;
}
export const GETA_Z = TSUKEDAI_CUSTOMER_Z + GETA_DEPTH / 2 + 0.005;
/**
 * The geta is past the neta case, a little beyond a seated chef's straight
 * arm, so a piece let go over the case's far half counts as put on the geta
 * (it lands there): the zone reaches this far toward the chef from the
 * geta's near edge, and up this high, so the hand can come in from above,
 * over the case's top.
 */
export const GETA_ZONE_REACH = 0.08;
export const GETA_ZONE_WIDTH = 0.3;
export const GETA_ZONE_ABOVE = 0.45;
export const CUSTOMER_SEAT_Z = CUSTOMER_COUNTER_FAR_Z - 0.065;
export const EAVES_Z = TSUKEDAI_CHEF_Z - TSUKEDAI_DEPTH / 2;
export const ROOM_END_X = ROOM_LENGTH / 2;
export const AISLE_CENTER_Z = TSUKEDAI_CHEF_Z + AISLE_WIDTH / 2;
/** Sink unit centre X, so that its basin sits at SINK_BASIN_X. */
export const SINK_UNIT_X = SINK_BASIN_X - SINK_BASIN_WIDTH / 2 - SINK_END_STRIP + SINK_WIDTH / 2;
export const SINK_UNIT_Z = BACK_ROW_Z + BACK_ROW_DEPTH / 2;
/** Washing zone: the basin plus its front rim, measured from the sink's front face. */
export const SINK_ZONE_DEPTH = SINK_FRONT_RIM + SINK_BASIN_DEPTH;
export const SINK_ZONE_Z = BACK_ROW_Z + SINK_ZONE_DEPTH / 2;
/** Glass-door dish cabinet, in the same row as the sink, against the back wall. */
export const CABINET_X = SINK_UNIT_X + SINK_WIDTH / 2 + CABINET_GAP + CABINET_WIDTH / 2;
export const CABINET_Z = BACK_WALL_Z - CABINET_DEPTH / 2;
export const WORKTABLE_X = SINK_UNIT_X - SINK_WIDTH / 2 - BACK_ROW_GAP - WORKTABLE_WIDTH / 2;
export const STOVE_X = WORKTABLE_X - WORKTABLE_WIDTH / 2 - BACK_ROW_GAP - RANGE_WIDTH / 2;
/**
 * Standing at the back row (a step from the stool, in the morning prep): the
 * head over this point, in front of the range, from where the ice box is in
 * reach too, turned round; and, close in as the user stands to fillet (the
 * Quest, 2027-01-01: the middle of their places there is 14 cm from the
 * counter; 22 cm off the fish was out of reach), before the work table, the
 * sink and the drainboard.
 */
export const BACK_SPOT_Z = BACK_ROW_Z - 0.22;
export const WORK_SPOT_Z = BACK_ROW_Z - 0.16;
export const TABLE_SPOT_X = WORKTABLE_X;
export const RANGE_SPOT_X = STOVE_X;
/** On the work table: the hangiri at the back on the range side, the ohitsu (when brought) at the front by the sink, the awasezu at the front on the range side. */
export const HANGIRI_X = WORKTABLE_X - WORKTABLE_WIDTH / 2 + 0.18;
export const HANGIRI_Z = BACK_WALL_Z - 0.03 - 0.175;
export const TUB_ON_TABLE_X = WORKTABLE_X + WORKTABLE_WIDTH / 2 - 0.19;
export const TUB_ON_TABLE_Z = BACK_ROW_Z + 0.165;
export const AWASEZU_X = WORKTABLE_X - WORKTABLE_WIDTH / 2 + 0.07;
export const AWASEZU_Z = BACK_ROW_Z + 0.07;
/** The grill net's hook on the end wall beside the range. */
export const NET_HOOK_Y = 1.12;
export const NET_HOOK_Z = BACK_ROW_Z + 0.02;
/**
 * Stage 4, the whole fish, a step from the stool. It is scaled, gutted and
 * filleted on a board of its own (下ろし用のまな板) on the work table, right
 * beside the sink, and never at the bar or over the basin (the owner,
 * 2027-01-01: the つけ場 is not for filleting); the sink is for the one wash
 * after the guts, with a palm brush (たわし). The deba lies on its rest at the
 * board's end, its handle toward the chef; a trash bin stands before the
 * board. The fish shop's long box stands at the
 * sink's foot on the other side (the owner: on the floor; a low stand keeps
 * it in reach), lengthwise in front of the dish cabinet,
 * and the drainboard (the sink's far end, on the chef's left facing it) is
 * kept for the full difficulty's curing (締め): kohada and saba salted in
 * their trays, then soaked in vinegar in enamel containers. Its own standing spot is in front of
 * it, a step from the sink.
 */
export const SINK_SPOT_X = SINK_BASIN_X;
/** The fish's board: from the work table's end by the sink, leaving the deba's rest at its other end; the table's back stays free. */
export const WORK_BOARD_WIDTH = 0.58;
export const WORK_BOARD_DEPTH = 0.3;
export const WORK_BOARD_THICKNESS = 0.02;
export const WORK_BOARD_X = WORKTABLE_X + WORKTABLE_WIDTH / 2 - WORK_BOARD_WIDTH / 2;
export const WORK_BOARD_Z = BACK_ROW_Z + 0.01 + WORK_BOARD_DEPTH / 2;
export const WORK_BOARD_TOP = SINK_TOP + WORK_BOARD_THICKNESS;
/** A fish being washed lies on the basin's floor, under the tap. */
export const SINK_BASIN_FLOOR = SINK_TOP - SINK_BASIN_DROP + 0.006;
export const SINK_BASIN_Z = BACK_ROW_Z + SINK_FRONT_RIM + SINK_BASIN_DEPTH / 2;
/** The palm brush (たわし): on the strip at the basin's right; for a left-handed chef on the drainboard's corner by the basin. */
export const BRUSH_X = SINK_BASIN_X - SINK_BASIN_WIDTH / 2 - SINK_END_STRIP / 2;
export const BRUSH_LEFT_X = SINK_BASIN_X + SINK_BASIN_WIDTH / 2 + 0.05;
export const BRUSH_Z = BACK_ROW_Z + 0.07;
export const FISH_BOX_WIDTH = 0.3;
export const FISH_BOX_DEPTH = 0.48;
export const FISH_BOX_HEIGHT = 0.13;
/** Top of the ice bed inside (box-local y). */
export const FISH_BOX_ICE_TOP = 0.05;
/** The box's middle and its stand's top (the box lies long along X: its depth runs along X). */
export const FISH_BOX_X = SINK_UNIT_X + SINK_WIDTH / 2 + 0.22;
export const FISH_BOX_Z = BACK_ROW_Z - 0.02 - FISH_BOX_WIDTH / 2;
export const FISH_STAND_HEIGHT = 0.25;
/** In front of the drainboard: the curing's standing spot. */
export const DRAIN_SPOT_X = SINK_BASIN_X + SINK_BASIN_WIDTH / 2 + (SINK_WIDTH - SINK_BASIN_WIDTH - SINK_END_STRIP) / 2;
/**
 * On the drainboard (its left edge by the basin, its right at the sink's
 * end), used a stage at a time (a sushi bar's small space; what is done with
 * is put away): the kohada's round bamboo basket (平ざる) at the front by the
 * basin, the salt bowl on its left (the chef's left), the saba's stainless
 * tray behind, and the one enamel container of vinegar (ホーロー, kept for
 * vinegar; the kohada first, then the saba) at the back. The bowl of water
 * the salted kohada are rinsed in stands in the basin, at its
 * end by the drainboard; the timers hang on the dish cabinet's side, facing
 * the sink (out of the customers' sight).
 */
const DRAIN_LEFT_X = SINK_BASIN_X + SINK_BASIN_WIDTH / 2;
const DRAIN_RIGHT_X = SINK_UNIT_X + SINK_WIDTH / 2;
export const KOHADA_ZARU_D = 0.21;
export const KOHADA_ZARU_X = DRAIN_LEFT_X + 0.01 + KOHADA_ZARU_D / 2;
export const KOHADA_ZARU_Z = BACK_ROW_Z + 0.035 + KOHADA_ZARU_D / 2;
export const SALT_BOWL_X = DRAIN_RIGHT_X - 0.045;
export const SALT_BOWL_Z = BACK_ROW_Z + 0.07;
export const SABA_TRAY_W = 0.27;
export const SABA_TRAY_D = 0.13;
export const SABA_TRAY_X = DRAIN_SPOT_X;
export const SABA_TRAY_Z = BACK_ROW_Z + 0.25 + SABA_TRAY_D / 2;
export const VINEGAR_POT_W = 0.25;
export const VINEGAR_POT_D = 0.14;
export const VINEGAR_POT_X = DRAIN_SPOT_X;
export const VINEGAR_POT_Z = SABA_TRAY_Z + SABA_TRAY_D / 2 + 0.01 + VINEGAR_POT_D / 2;
export const WATER_BOWL_R = 0.08;
export const WATER_BOWL_X = SINK_BASIN_X + SINK_BASIN_WIDTH / 2 - 0.085;
/** The timers on the dish cabinet's side (its face toward the sink, -X): kohada over saba over aji. */
export const TIMER_X = SINK_UNIT_X + SINK_WIDTH / 2 + CABINET_GAP;
export const TIMER_Z = BACK_ROW_Z + 0.26;
export const TIMER_Y: readonly [number, number, number] = [1.2, 1.1, 1.0];
/** The deba on the work table, at the board's end on the knife hand's side; for a left-handed chef on the strip between the board and the basin. */
export const DEBA_X = WORKTABLE_X - WORKTABLE_WIDTH / 2 + 0.036;
export const DEBA_LEFT_X = SINK_BASIN_X - SINK_BASIN_WIDTH / 2 - 0.06;
/** Where the deba's bolster lies (Z). */
export const DEBA_Z = BACK_ROW_Z + 0.15;
/** The wooden rest under it, so that the whole knife is seen lying there (the owner, 2026-12-31: steel on steel, it looked stuck into the sink). */
export const DEBA_REST_W = 0.066;
export const DEBA_REST_D = 0.33;
export const DEBA_REST_H = 0.012;
export const DEBA_REST_Z = BACK_ROW_Z + 0.01 + DEBA_REST_D / 2;
/** The middle of the sink's end strip. */
export const SINK_END_X = SINK_BASIN_X - SINK_BASIN_WIDTH / 2 - SINK_END_STRIP / 2;
/**
 * The whetstone (砥石) is kept on the shelf under the work table, beside the rice cooker (the owner, 2027-01-01). For the
 * knife's sharpening it is up on the table's back corner by the sink, its length along Z, in reach from the sink, where
 * the knife is sharpened (src/sharpen-system.ts).
 */
export const WHETSTONE_X = WORKTABLE_X + WORKTABLE_WIDTH / 2 - 0.035;
export const WHETSTONE_Z = BACK_WALL_Z - 0.03 - 0.108;
export const WHETSTONE_SHELF_X = WORKTABLE_X + 0.225;
export const WHETSTONE_SHELF_Y = 0.19;
export const WHETSTONE_SHELF_Z = BACK_ROW_Z + 0.17;
export const WHETSTONE_TOP = 0.06;
/** The hand soap, just behind the basin. */
export const SOAP_Z = BACK_ROW_Z + SINK_FRONT_RIM + SINK_BASIN_DEPTH + 0.035;
/** The back row's trash bin, right before the fish's board, on the sink's side (the user, 2027-01-01: nearer, a little this side of the board; nobody stumbles over it in VR); for a left-handed chef on the other side, clear of the knife rack and the paper. */
export const SINK_BIN_X = WORK_BOARD_X + 0.13;
export const SINK_BIN_LEFT_X = WORK_BOARD_X - 0.13;
export const SINK_BIN_Z = BACK_ROW_Z - 0.16;
/** The tweezers (骨抜き) on the board's back row, between the paper box and the wasabi (X from the board's centre). */
export const TWEEZERS_X = 0.04;

type Vec3 = [number, number, number];
export interface NodeLayout {
  position: Vec3;
  /** Station zone fields to write into the node's Station component. */
  station?: { width?: number; depth?: number; height?: number; radius?: number; below?: number; above?: number };
}

/** Neta case height to the top glass (a real case is about 27 cm). */
export const NETA_CASE_HEIGHT = 0.27;
const DISH_Z = MANAITA_Z - 0.1;

/** The styrofoam ice box of the morning's materials: on the counter, left of the board. */
export const ICE_BOX_WIDTH = 0.34;
export const ICE_BOX_DEPTH = 0.32;
export const ICE_BOX_HEIGHT = 0.18;
/** Top of the ice bed inside, where the materials lie (box-local y). */
export const ICE_BOX_ICE_TOP = 0.1;
export const ICE_BOX_WALL = 0.02;
export const ICE_BOX_X = -MANAITA_WIDTH / 2 - 0.02 - ICE_BOX_WIDTH / 2;
export const ICE_BOX_Z = MANAITA_Z + 0.03;

/** The trash bin at the chef's left foot (opposite the rice tub), just clear of the cold table. */
export const TRASH_BIN_X = -0.36;
export const TRASH_BIN_Z = TSUKEDAI_CHEF_Z + WORK_COUNTER_DEPTH + 0.14;
export const TRASH_BIN_TOP = 0.42;
/** A hand may reach this far down into it: let go deep in the bin, a scrap is in it (the Quest, 2027-01-01). */
export const TRASH_BIN_DEEP = 0.3;
/**
 * The rice tub (ohitsu) on a low stand at the chef's right, between knee and
 * waist (the user's shop): under the counter, out of the customers' sight,
 * yet high enough for the headset's cameras to see the hand going in (hands
 * down by the thighs are not tracked). RICE_TUB_TOP is the rice surface.
 */
export const RICE_TUB_X = 0.48;
export const RICE_TUB_Z = 0.12;
export const RICE_TUB_TOP = 0.6;
/**
 * The knife box (包丁桶; the user's photo, 2026-11-11): a long open hinoki
 * box lying on the counter to the right of the board, running away from the
 * chef, with a low lip at the chef's end. The yanagiba lies over the lip,
 * blade in the box pitched down to the floor, handle out toward the chef,
 * who takes it by the handle (the user: bare on the counter looks odd; the
 * box is used in service). KNIFE_REST is the knife node's place in the box
 * (box-local, right-handed), from the knife's own measures: its blade's
 * underside 1.4 cm over its origin, its heel 6 cm behind it; the heel rests
 * 6 mm out from the lip. The box, with the knife, is mirrored for a
 * left-handed chef (src/handedness.ts). The cloth lies between the board
 * and the box.
 */
export const KNIFE_HOLDER_X = 0.7;
export const KNIFE_HOLDER_Z = MANAITA_Z + 0.02;
export const KNIFE_HOLDER_LENGTH = 0.38;
export const KNIFE_HOLDER_WIDTH = 0.11;
export const KNIFE_HOLDER_HEIGHT = 0.075;
export const KNIFE_HOLDER_WALL = 0.008;
/** The low lip at the chef's end, that the blade lies over. */
export const KNIFE_HOLDER_LIP = 0.044;
/** The bay at the far end, where the cooking chopsticks stand. */
export const KNIFE_HOLDER_TOOL_BAY = 0.07;
/** The two knife slots' centres, either side of the middle partition; the knife lies in the inner one. */
export const KNIFE_SLOT_X = KNIFE_HOLDER_WALL / 2 + (KNIFE_HOLDER_WIDTH - 3 * KNIFE_HOLDER_WALL) / 4;
/** The blade's pitch down into the box, degrees. */
export const KNIFE_PITCH_DEG = 7;
const knifePitch = (KNIFE_PITCH_DEG * Math.PI) / 180;
export const KNIFE_REST: Vec3 = [
  -KNIFE_SLOT_X,
  KNIFE_HOLDER_LIP - (0.014 * Math.cos(knifePitch) + 0.06 * Math.sin(knifePitch)),
  KNIFE_HOLDER_LENGTH / 2 + 0.006 - (0.06 * Math.cos(knifePitch) - 0.014 * Math.sin(knifePitch)),
];
/**
 * The knife racks (包丁差し; the user, 2026-12-31: "at about the waist"): a
 * flat hinoki case hung on the chef's edge of the counter for the yanagiba,
 * and one on the work table's for the deba, each on the knife hand's side:
 * the blades down inside, the handles up, their butts level with the board
 * they hang by, so that a hand on its way to the work passes over them. No
 * lower: the headset's cameras lose a hand down by the thigh (see
 * RICE_TUB_TOP). At the counter it hangs on this side of the rice tub: past
 * it the tub hides it from the chef.
 */
export const KNIFE_RACK_WIDTH = 0.17;
export const KNIFE_RACK_DEPTH = 0.036;
export const KNIFE_RACK_HEIGHT = 0.33;
/** The slots' centres, either side of the partition. */
export const KNIFE_RACK_SLOT_X = 0.05;
/** The middle of each rack's open top, where the handles begin, on its back face. */
export const KNIFE_RACK_BAR: Vec3 = [0.2, WORK_COUNTER_TOP - 0.13, TSUKEDAI_CHEF_Z + WORK_COUNTER_DEPTH];
/** Turned half round: its back is on the work table's front edge, before the chef who stands there. */
export const KNIFE_RACK_BACK: Vec3 = [WORKTABLE_X - 0.215, SINK_TOP - 0.11, BACK_ROW_Z];
/** For a left-handed chef, clear of the trash bin. */
export const KNIFE_RACK_BACK_LEFT_X = WORKTABLE_X + 0.185;
/**
 * The kitchen paper (the user, 2027-01-01: off the board, stuck up beside
 * the knife rack): a flat holder by each rack, on its side toward the chef's
 * middle, so that nobody turns round for a sheet in the middle of a fish.
 * Its open top is this much over the rack's, the sheets standing out of it.
 */
export const PAPER_HOLDER_WIDTH = 0.12;
export const PAPER_HOLDER_HEIGHT = 0.15;
export const PAPER_HOLDER_DEPTH = 0.036;
export const PAPER_HOLDER_UP = 0.05;
/** At the bar it hangs on the cold table's door pull, which runs across there: this far out from the counter's edge. */
export const PAPER_HOLDER_BAR_OUT = 0.03;
/** Between the middles of a rack and its holder. */
export const PAPER_HOLDER_FROM_RACK = KNIFE_RACK_WIDTH / 2 + 0.012 + PAPER_HOLDER_WIDTH / 2;
export const WET_CLOTH_X = 0.575;
/**
 * The office corner (帳場) on the aisle's right end wall (seen from the bar;
 * the left wall seen from the customers), out of the customers' way: the
 * food shelf toward the front, and toward the back, by the dish cabinet, the
 * day's results board on the wall over the black telephone on its shelf. All face
 * the aisle (-X); the phone is out of reach from the seat: it is pointed at.
 */
export const END_WALL_X = ROOM_END_X - WALL_THICKNESS / 2;
export const FOOD_SHELF_X = END_WALL_X - 0.18;
export const FOOD_SHELF_Z = AISLE_CENTER_Z - 0.1;
/** Where the chef stands for the food shelf (the salt and sugar for the tamago; full difficulty): in the aisle before it, facing the back row, the shelf at the right hand. */
export const SHELF_SPOT_X = FOOD_SHELF_X - 0.42;
export const SHELF_SPOT_Z = FOOD_SHELF_Z;
/** The phone and the day's results board, between the food shelf and the dish cabinet. */
export const OFFICE_BACK_Z = AISLE_CENTER_Z + 0.5;
export const PHONE_SHELF_Y = 1.0;
export const BOOKS_BOARD_Y = 1.5;
/**
 * The tea things (お茶), made out of the customers' sight: a low cabinet
 * under the phone, hidden from the seats behind the food shelf, with the
 * hot-water urn, the powdered tea and the cups. Pointed at, like the phone.
 */
export const TEA_STATION_Z = OFFICE_BACK_Z - 0.01;
/** Where a cup the chef makes is set down at hand: the stainless strip right of the board, past the cloth. */
export const TEA_CUP_X = 0.68;
export const TEA_CUP_Z = TSUKEDAI_CHEF_Z + 0.1;
/** Where the tea goes before the customer: the tsukedai's front strip, right of the geta. */
export const TEA_SERVE_X = 0.24;
/** The long noren (長のれん) in the kitchen doorway and in the passage to the customer room at the bar's right end. */
export const LONG_NOREN_LENGTH = 1.45;
/** The menu board (お品書き) high on the back wall over the sink, the work table and the range, clear of the dish cabinet. */
export const MENU_BOARD_X = -0.36;
export const MENU_BOARD_Y = 1.81;
/** The shop's entrance, beyond the customer's seat on the left, facing the bar. */
export const ENTRANCE_X = -0.8;
export const ENTRANCE_Z = CUSTOMER_SEAT_Z - 1.1;

/** Scene node id -> where `npm run layout` puts it. Nodes not listed are left alone. */
export const SCENE_LAYOUT: Record<string, NodeLayout> = {
  'chef-platform': {
    position: [0, 0, (TSUKEDAI_CUSTOMER_Z + BACK_WALL_Z + WALL_THICKNESS) / 2],
  },
  counter: { position: [0, 0, TSUKEDAI_CHEF_Z + WORK_COUNTER_DEPTH / 2] },
  'cutting-board': {
    position: [0, WORK_COUNTER_TOP, MANAITA_Z],
    station: { width: MANAITA_WIDTH, depth: MANAITA_DEPTH - 0.02, height: MANAITA_THICKNESS },
  },
  // Back row of the board, just left of the tezu bowl: easy to see in VR.
  'wasabi-dish': { position: [0.24, MANAITA_TOP, DISH_Z] },
  'tezu-bowl': { position: [0.4, MANAITA_TOP, DISH_Z] },
  // Back-left corner of the board, for the neta hand (gunkan nori).
  'nori-box': { position: [-0.38, MANAITA_TOP, DISH_Z] },
  // Left of centre, toward the chef, where both hands reach it (rolled up at the board's left edge when not in use).
  makisu: { position: [-0.2, MANAITA_TOP, MANAITA_Z + 0.07], station: { width: 0.24, depth: 0.22, height: 0.004 } },
  // The one by the work table's rack is hung by src/prep-cut-system.ts.
  'paper-box': { position: [KNIFE_RACK_BAR[0] - PAPER_HOLDER_FROM_RACK, KNIFE_RACK_BAR[1] + PAPER_HOLDER_UP, KNIFE_RACK_BAR[2] + PAPER_HOLDER_BAR_OUT], station: { radius: 0.06, height: 0.02 } },
  'trash-bin': { position: [TRASH_BIN_X, 0, TRASH_BIN_Z], station: { radius: 0.14, height: TRASH_BIN_TOP, below: TRASH_BIN_DEEP } },
  'rice-tub': { position: [RICE_TUB_X, RICE_TUB_TOP, RICE_TUB_Z] },
  // The phone's body, 11 cm out from the wall, on its shelf.
  phone: { position: [END_WALL_X - 0.11, PHONE_SHELF_Y, OFFICE_BACK_Z], station: { radius: 0.12, height: 0.12 } },
  'phone-shelf': { position: [END_WALL_X, PHONE_SHELF_Y, OFFICE_BACK_Z] },
  'books-board': { position: [END_WALL_X, BOOKS_BOARD_Y, OFFICE_BACK_Z] },
  'tea-station': { position: [END_WALL_X, 0, TEA_STATION_Z] },
  'menu-board': { position: [MENU_BOARD_X, MENU_BOARD_Y, BACK_WALL_Z] },
  'food-shelf': { position: [FOOD_SHELF_X, 0, FOOD_SHELF_Z] },
  entrance: { position: [ENTRANCE_X, -STEP_HEIGHT, ENTRANCE_Z] },
  'ice-box': {
    position: [ICE_BOX_X, WORK_COUNTER_TOP, ICE_BOX_Z],
    station: { width: ICE_BOX_WIDTH - 2 * ICE_BOX_WALL, depth: ICE_BOX_DEPTH - 2 * ICE_BOX_WALL, height: ICE_BOX_ICE_TOP },
  },
  // Standing in its holder: the zone is a fist's reach round the handle.
  // The knife's zone: from its origin at the box's lip, out along the handle (14 cm reaches the handle's far half).
  knife: {
    position: [KNIFE_HOLDER_X + KNIFE_REST[0], WORK_COUNTER_TOP + KNIFE_REST[1], KNIFE_HOLDER_Z + KNIFE_REST[2]],
    station: { radius: 0.14, height: 0.03, below: 0.06, above: 0.12 },
  },
  'knife-holder': {
    position: [KNIFE_HOLDER_X, WORK_COUNTER_TOP, KNIFE_HOLDER_Z],
    station: { width: KNIFE_HOLDER_WIDTH, depth: KNIFE_HOLDER_LENGTH, height: KNIFE_HOLDER_HEIGHT },
  },
  'wet-cloth': { position: [WET_CLOTH_X, WORK_COUNTER_TOP, MANAITA_NEAR_Z - 0.06] },
  ledge: { position: [0, 0, TSUKEDAI_CHEF_Z - TSUKEDAI_DEPTH / 2] },
  'neta-case': {
    position: [NETA_CASE_X, TSUKEDAI_TOP, NETA_CASE_Z],
    station: { width: NETA_CASE_WIDTH, depth: NETA_CASE_DEPTH },
  },
  geta: {
    position: [0, TSUKEDAI_TOP, GETA_Z],
    station: { width: GETA_ZONE_WIDTH, depth: GETA_DEPTH + 2 * GETA_ZONE_REACH, above: GETA_ZONE_ABOVE },
  },
  'customer-counter': {
    position: [0, -STEP_HEIGHT, TSUKEDAI_CUSTOMER_Z - CUSTOMER_COUNTER_DEPTH / 2],
  },
  'sink-unit': { position: [SINK_UNIT_X, 0, SINK_UNIT_Z] },
  whetstone: { position: [WHETSTONE_SHELF_X, WHETSTONE_SHELF_Y, WHETSTONE_SHELF_Z], station: { radius: 0.13, height: WHETSTONE_TOP, below: 0.05, above: 0.25 } },
  sink: {
    position: [SINK_BASIN_X, SINK_TOP, SINK_ZONE_Z],
    // Hands wash down inside the basin, so the zone reaches 15 cm below the rim.
    station: { width: SINK_BASIN_WIDTH, depth: SINK_ZONE_DEPTH, below: 0.15 },
  },
  soap: {
    // At the sink's far end, by the wall, left of the tap (the owner, 2026-12-31: nearer, it was always in the way).
    position: [SINK_BASIN_X + 0.1, SINK_TOP, SOAP_Z],
  },
  towel: {
    // At the basin's front edge (its face is 1.8 cm out from the row's), clear of the fish shop's dry cloth on its left.
    // The zone is round the bar, where the towel is taken, from its hem's half up to a hand just over it.
    position: [SINK_BASIN_X - 0.08, TOWEL_BAR_Y - TOWEL_DROP, BACK_ROW_Z - 0.018 - TOWEL_STANDOFF],
    station: { width: 0.3, depth: 0.16, height: TOWEL_DROP, below: 0.16, above: 0.18 },
  },
  'dish-cabinet': { position: [CABINET_X, 0, CABINET_Z] },
  'work-table': { position: [WORKTABLE_X, 0, SINK_UNIT_Z] },
  'gas-stove': { position: [STOVE_X, 0, SINK_UNIT_Z] },
  eaves: { position: [0, 0, EAVES_Z] },
  'itaba-room': { position: [0, 0, 0] },
};
