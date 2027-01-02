import type { Vector3 } from '@iwsdk/core';
import type { Side } from './game-state.js';

/** The tsume pot and its brush on the counter (src/tsume-system.ts): kept apart so the systems need not import one another. */
export const tsumeApi = {
  /** The brush is in this hand. */
  brushIn: (_side: Side): boolean => false,
  /** The brush's bristle tip (world) while in this hand; false if it is not. */
  tipAt: (_side: Side, _out: Vector3): boolean => false,
};
