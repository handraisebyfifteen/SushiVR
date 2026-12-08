/**
 * Model detail (polygon count) for round and organic shapes.
 *
 * Box-shaped props (shelves, walls, counters) are not affected: they stay
 * flat whatever their subdivision, so more triangles would only cost frames.
 *
 * To make everything lighter or heavier, change DETAIL only.
 *   3   = about 3x the triangles of the competition build
 *   1   = the competition build as it was
 *   1.5 = a middle ground if the headset drops frames
 */
export const DETAIL = 3;

/**
 * Subdivision along one direction (around a cylinder, a lathe, a ring):
 * the triangle count grows by DETAIL.
 */
export const seg = (n: number): number => Math.max(3, Math.round(n * DETAIL));

/**
 * Subdivision along two directions at once (a sphere's width and height, a
 * torus's tube and ring, a surface's columns and rows): each side grows by
 * the square root of DETAIL, so the triangle count grows by DETAIL.
 */
export const seg2 = (n: number): number => Math.max(2, Math.round(n * Math.sqrt(DETAIL)));
