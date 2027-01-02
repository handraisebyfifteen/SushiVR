import { CanvasTexture, Sprite, SpriteMaterial } from '@iwsdk/core';

/**
 * Small text and icon sprites drawn on a canvas with the browser's default
 * font and plain shapes, so the app ships no font or image files.
 */

type TextOptions = { color?: string; background?: string; width?: number; fontPx?: number };

function drawText(canvas: HTMLCanvasElement, text: string, options: TextOptions): void {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (options.background) {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  let fontPx = options.fontPx ?? 72;
  ctx.font = `bold ${fontPx}px sans-serif`;
  // Shrink long words so they fit the canvas.
  const measured = ctx.measureText(text).width;
  if (measured > canvas.width - 32) {
    fontPx = Math.floor((fontPx * (canvas.width - 32)) / measured);
    ctx.font = `bold ${fontPx}px sans-serif`;
  }
  ctx.fillStyle = options.color ?? '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.strokeText(text, canvas.width / 2, canvas.height / 2);
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);
}

/** Redraws a sprite made by makeTextSprite with new text (same canvas, no new texture). */
export function setSpriteText(sprite: Sprite, text: string, options: TextOptions = {}): void {
  const texture = sprite.material.map as CanvasTexture | null;
  if (!texture) return;
  drawText(texture.image as HTMLCanvasElement, text, options);
  texture.needsUpdate = true;
  sprite.name = `Text_${text}`;
}

export function makeTextSprite(text: string, options: TextOptions = {}): Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  drawText(canvas, text, options);
  const texture = new CanvasTexture(canvas);
  const sprite = new Sprite(new SpriteMaterial({ map: texture, depthTest: false, transparent: true }));
  const w = options.width ?? 0.16;
  sprite.scale.set(w, w / 4, 1);
  sprite.renderOrder = 900;
  sprite.name = `Text_${text}`;
  return sprite;
}

/** A note's letters (canvas pixels, and metres), and the most letters a line holds. */
const NOTE_PX = 56;
const NOTE_EM = 0.029;
const NOTE_LINE = 24;

/** Words that do not fit on one short line: broken into lines of even length, the letters all one size (makeTextSprite shrinks a long line instead). */
export function makeNoteSprite(text: string, options: { color?: string; background?: string } = {}): Sprite {
  const words = text.split(' ');
  const want = Math.max(NOTE_LINE * 0.6, text.length / Math.ceil(text.length / NOTE_LINE));
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const longer = line ? `${line} ${w}` : w;
    if (line && (longer.length > NOTE_LINE || line.length >= want)) {
      lines.push(line);
      line = w;
    } else line = longer;
  }
  if (line) lines.push(line);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = `bold ${NOTE_PX}px sans-serif`;
  ctx.font = font;
  canvas.width = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width)) + NOTE_PX);
  canvas.height = Math.ceil(NOTE_PX * (1.25 * lines.length + 0.6));
  if (options.background) {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  // A canvas resized forgets its font.
  ctx.font = font;
  ctx.fillStyle = options.color ?? '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((l, i) => ctx.fillText(l, canvas.width / 2, canvas.height / 2 + (i - (lines.length - 1) / 2) * NOTE_PX * 1.25));
  const sprite = new Sprite(new SpriteMaterial({ map: new CanvasTexture(canvas), depthTest: false, transparent: true }));
  const m = NOTE_EM / NOTE_PX;
  sprite.scale.set(canvas.width * m, canvas.height * m, 1);
  sprite.renderOrder = 900;
  sprite.name = `Text_${text}`;
  return sprite;
}

export type IconKind =
  | 'rhythm'
  | 'fish'
  | 'wasabi'
  | 'tsume'
  | 'boil'
  | 'fresh'
  | 'hygiene'
  | 'knife'
  | 'board'
  | 'soap';

/** 64x64 glyphs for penalty reasons, drawn with canvas shapes only. */
export function makeIconSprite(kind: IconKind): Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(40,20,20,0.85)';
  ctx.beginPath();
  ctx.arc(32, 32, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#F2B134';
  ctx.fillStyle = '#F2B134';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  switch (kind) {
    case 'rhythm': // a note
      ctx.beginPath();
      ctx.arc(26, 42, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(33, 42);
      ctx.lineTo(33, 16);
      ctx.lineTo(44, 20);
      ctx.stroke();
      break;
    case 'fish': // a fish outline
      ctx.beginPath();
      ctx.ellipse(28, 32, 14, 8, 0, 0, Math.PI * 2);
      ctx.moveTo(42, 32);
      ctx.lineTo(52, 24);
      ctx.lineTo(52, 40);
      ctx.closePath();
      ctx.stroke();
      break;
    case 'wasabi': // a green mound with a cross
      ctx.fillStyle = '#6B9E3A';
      ctx.beginPath();
      ctx.ellipse(32, 36, 14, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(18, 18);
      ctx.lineTo(46, 46);
      ctx.stroke();
      break;
    case 'tsume': // a dark brown drop with a cross
      ctx.fillStyle = '#5A2E12';
      ctx.beginPath();
      ctx.moveTo(32, 14);
      ctx.quadraticCurveTo(46, 34, 42, 42);
      ctx.arc(32, 40, 10, 0.2, Math.PI - 0.2);
      ctx.quadraticCurveTo(18, 34, 32, 14);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(18, 18);
      ctx.lineTo(46, 46);
      ctx.stroke();
      break;
    case 'boil': // a pot with steam and a cross
      ctx.fillRect(18, 34, 28, 14);
      ctx.fillRect(14, 32, 36, 4);
      ctx.beginPath();
      for (const x of [24, 32, 40]) {
        ctx.moveTo(x, 28);
        ctx.quadraticCurveTo(x - 4, 22, x, 16);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(18, 18);
      ctx.lineTo(46, 46);
      ctx.stroke();
      break;
    case 'fresh': // a clock
      ctx.beginPath();
      ctx.arc(32, 32, 15, 0, Math.PI * 2);
      ctx.moveTo(32, 32);
      ctx.lineTo(32, 20);
      ctx.moveTo(32, 32);
      ctx.lineTo(41, 36);
      ctx.stroke();
      break;
    case 'hygiene': // a drop
      ctx.beginPath();
      ctx.moveTo(32, 14);
      ctx.bezierCurveTo(44, 30, 46, 40, 32, 50);
      ctx.bezierCurveTo(18, 40, 20, 30, 32, 14);
      ctx.fill();
      break;
    case 'knife': // a blade
      ctx.beginPath();
      ctx.moveTo(14, 44);
      ctx.lineTo(44, 18);
      ctx.lineTo(50, 24);
      ctx.lineTo(24, 46);
      ctx.closePath();
      ctx.fill();
      break;
    case 'board': // a board with specks
      ctx.strokeRect(14, 22, 36, 22);
      ctx.fillRect(22, 30, 4, 4);
      ctx.fillRect(34, 34, 4, 4);
      ctx.fillRect(40, 27, 4, 4);
      break;
    case 'soap': // a bottle
      ctx.fillRect(24, 26, 16, 24);
      ctx.fillRect(29, 16, 6, 10);
      ctx.fillRect(29, 14, 14, 4);
      break;
  }
  const texture = new CanvasTexture(canvas);
  const sprite = new Sprite(new SpriteMaterial({ map: texture, depthTest: false, transparent: true }));
  sprite.scale.set(0.05, 0.05, 1);
  sprite.renderOrder = 901;
  sprite.name = `Icon_${kind}`;
  return sprite;
}

/** A plain arrowhead pointing to the viewer's left or right: "over there". */
export function makeSideArrowSprite(side: 'left' | 'right'): Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const [tip, base] = side === 'left' ? [10, 48] : [54, 16];
  ctx.fillStyle = '#FFE08A';
  ctx.strokeStyle = 'rgba(25,22,20,0.9)';
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(tip, 32);
  ctx.lineTo(base, 8);
  ctx.lineTo(base, 56);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  const sprite = new Sprite(new SpriteMaterial({ map: new CanvasTexture(canvas), depthTest: false, transparent: true }));
  sprite.scale.set(0.055, 0.055, 1);
  sprite.renderOrder = 902;
  sprite.name = `SideArrow_${side}`;
  return sprite;
}

/** A curved arrow pointing to the viewer's left: "turn around" (to the sink behind). */
export function makeTurnArrowSprite(): Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = '#FFF6E0';
  ctx.fillStyle = '#FFF6E0';
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(70, 70, 38, Math.PI * 1.05, Math.PI * 1.95, false);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(14, 74);
  ctx.lineTo(44, 74);
  ctx.lineTo(30, 46);
  ctx.closePath();
  ctx.fill();
  const texture = new CanvasTexture(canvas);
  const sprite = new Sprite(new SpriteMaterial({ map: texture, depthTest: false, transparent: true }));
  sprite.scale.set(0.08, 0.08, 1);
  sprite.renderOrder = 902;
  sprite.name = 'TurnArrow';
  return sprite;
}

