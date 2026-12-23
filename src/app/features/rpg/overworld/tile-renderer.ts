/**
 * The canvas side of the overworld (reduced motion, or no WebGL): the same scene plan and sheets as
 * the PixiJS renderer, painted statically at the art's own resolution and scaled up with hard edges.
 */
import { SHEET_IDS, SHEET_URL, TILE_PX, type Rect, type SheetId } from './atlas';
import { makeLakeSheet, makePropSheet } from './props';
import type { Op, ScenePlan, SpriteOp } from './plan';

export const VOID = '#05060f';

export type Sheets = ReadonlyMap<SheetId, CanvasImageSource>;

let loading: Promise<Sheets> | null = null;

/** All sheets, loaded once; a failed load is tried again next time. */
export function loadSheets(): Promise<Sheets> {
  loading ??= (async () => {
    const entries = await Promise.all(
      SHEET_IDS.map(async (id) => {
        const img = new Image();
        img.src = SHEET_URL[id];
        await img.decode();
        return [id, img] as const;
      }),
    );
    const water = entries.find(([id]) => id === 'water')![1];
    return new Map<SheetId, CanvasImageSource>([
      ...entries,
      ['props', makePropSheet()],
      ['lake', makeLakeSheet(water, water.naturalWidth, water.naturalHeight)],
    ]);
  })().catch((e: unknown) => {
    loading = null;
    throw e;
  });
  return loading;
}

const tinted = new Map<string, HTMLCanvasElement>();

/** A sheet rectangle multiplied by a tint, cached. */
function tintedCut(sheets: Sheets, op: SpriteOp, tint: number): CanvasImageSource | null {
  const key = `${op.s}:${op.sx}:${op.sy}:${op.w}:${op.h}:${tint}`;
  let c = tinted.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = op.w;
    c.height = op.h;
    const g = c.getContext('2d');
    if (!g) return null;
    const src = sheets.get(op.s)!;
    g.drawImage(src, op.sx, op.sy, op.w, op.h, 0, 0, op.w, op.h);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = `#${tint.toString(16).padStart(6, '0')}`;
    g.fillRect(0, 0, op.w, op.h);
    // multiply paints the transparent pixels too: cut them out again
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(src, op.sx, op.sy, op.w, op.h, 0, 0, op.w, op.h);
    tinted.set(key, c);
  }
  return c;
}

export function drawOp(ctx: CanvasRenderingContext2D, sheets: Sheets, op: Op, dx = op.x, dy = op.y): void {
  if (op.s === 'solid') {
    ctx.fillStyle = `#${op.color.toString(16).padStart(6, '0')}`;
    ctx.fillRect(dx, dy, op.w, op.h);
    return;
  }
  if (op.tint !== undefined && op.tint !== 0xffffff) {
    const c = tintedCut(sheets, op, op.tint);
    if (c) ctx.drawImage(c, dx, dy);
    return;
  }
  ctx.drawImage(sheets.get(op.s)!, op.sx, op.sy, op.w, op.h, dx, dy, op.w, op.h);
}

export function drawRect(ctx: CanvasRenderingContext2D, sheets: Sheets, sheet: SheetId, r: Rect, x: number, y: number): void {
  ctx.drawImage(sheets.get(sheet)!, r.x, r.y, r.w, r.h, x, y, r.w, r.h);
}

/** The static scene in two pictures: below the walkers and above them. */
export interface Painted {
  readonly below: HTMLCanvasElement;
  readonly above: HTMLCanvasElement;
  /** Map pixel of the pictures' top-left corner. */
  readonly x: number;
  readonly y: number;
}

export function paintScene(sheets: Sheets, plan: ScenePlan): Painted {
  let x0 = 0, y0 = 0, x1 = TILE_PX, y1 = TILE_PX;
  for (const op of plan.ground) {
    x0 = Math.min(x0, op.x);
    y0 = Math.min(y0, op.y);
    x1 = Math.max(x1, op.x + op.w);
    y1 = Math.max(y1, op.y + op.h);
  }
  const paint = (ops: readonly Op[], extra?: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = x1 - x0;
    c.height = y1 - y0;
    const ctx = c.getContext('2d');
    if (!ctx) return c;
    ctx.imageSmoothingEnabled = false;
    ctx.translate(-x0, -y0);
    for (const op of ops) drawOp(ctx, sheets, op);
    extra?.(ctx);
    return c;
  };
  return {
    below: paint([...plan.ground, ...plan.decor, ...plan.sway]),
    above: paint(plan.over, (ctx) => {
      for (const f of plan.flags) drawRect(ctx, sheets, 'flag', { x: 0, y: 0, w: TILE_PX, h: TILE_PX }, f.x, f.y);
    }),
    x: x0,
    y: y0,
  };
}
