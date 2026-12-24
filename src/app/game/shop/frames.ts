/**
 * The frames for the trainer card. One square tile serves the page (CSS border-image, in two
 * layers) and the picture (canvas): four corners of FRAME_SLICE and the edges between them, which repeat.
 * Edge art stays 8 to 18 units from the outer side, so it covers no text on the picture.
 */
export type FrameId = 'double' | 'dots' | 'leaves' | 'stars' | 'crystal';

export const FRAME_IDS: readonly FrameId[] = ['double', 'dots', 'leaves', 'stars', 'crystal'];
export const FRAME_TILE = 120;
export const FRAME_SLICE = 40;

/** Shop id of the frame `id`. */
export function frameItem(id: FrameId): string {
  return `frame:${id}`;
}

/** The frame sold under `itemId`, or null for anything this build cannot draw. */
export function frameOf(itemId: string | null): FrameId | null {
  return FRAME_IDS.find((id) => frameItem(id) === itemId) ?? null;
}

interface Part {
  /** Lines along all four sides, under everything else. They must look right when stretched. */
  readonly lines?: string;
  /** The top left corner. */
  readonly corner?: string;
  /** What repeats along the top edge, from x 40 to 80. */
  readonly edge?: string;
}

const line = (d: string, colour: string, width: number): string =>
  `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}"/>`;

const square = (at: number, radius: number, colour: string, width: number): string =>
  `<rect x="${at}" y="${at}" width="${FRAME_TILE - 2 * at}" height="${FRAME_TILE - 2 * at}" rx="${radius}" fill="none" stroke="${colour}" stroke-width="${width}"/>`;

/** Four straight lines, 13 from the outer side, that leave the corners open. */
const sides = (colour: string): string => line('M32 13H88M107 32V88M88 107H32M13 88V32', colour, 2);

const dot = (x: number, y: number, r: number, colour: string): string =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${colour}"/>`;

const leaf = (x: number, y: number, size: number, turn: number, colour: string): string =>
  `<ellipse cx="${x}" cy="${y}" rx="${size}" ry="${size / 2}" transform="rotate(${turn} ${x} ${y})" fill="${colour}"/>`;

const shape = (points: string, fill: string, stroke: string): string =>
  `<polygon points="${points}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;

function star(cx: number, cy: number, r: number, colour: string): string {
  const points = Array.from({ length: 10 }, (_, i) => {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const reach = i % 2 ? r * 0.45 : r;
    const at = (v: number) => Math.round(v * 10) / 10;
    return `${at(cx + Math.cos(angle) * reach)},${at(cy + Math.sin(angle) * reach)}`;
  });
  return `<polygon points="${points.join(' ')}" fill="${colour}"/>`;
}

const PARTS: Readonly<Record<FrameId, (accent: string, accent2: string) => Part>> = {
  double: (a, b) => ({
    lines: square(10, 0, a, 4) + square(16, 0, b, 2),
  }),
  dots: (a, b) => ({
    corner: dot(13, 13, 8, a) + dot(30, 13, 4, b) + dot(13, 30, 4, b),
    edge: dot(50, 13, 4, a) + dot(70, 13, 4, b),
  }),
  leaves: (a, b) => ({
    lines: square(13, 7, b, 2),
    corner: leaf(19, 19, 14, 45, a) + leaf(32, 10, 7, -25, a) + leaf(10, 32, 7, 115, a),
    edge: leaf(60, 13, 9, -25, a),
  }),
  stars: (a, b) => ({
    lines: sides(b),
    corner: star(19, 19, 17, a) + star(35, 33, 5, b),
    edge: star(60, 13, 6, a),
  }),
  crystal: (a, b) => ({
    lines: sides(b),
    corner: shape('20,4 36,20 20,36 4,20', a, b) + line('M20 4V36M4 20H36', b, 1),
    edge: shape('40,13 50,8 60,13 50,18', a, b) + shape('60,13 70,8 80,13 70,18', a, b),
  }),
};

/** Top left corner and top edge, turned three times for the other sides. */
const ornaments = ({ corner = '', edge = '' }: Part): string =>
  [0, 90, 180, 270]
    .map((turn) => `<g transform="rotate(${turn} 60 60)">${corner}${edge}</g>`)
    .join('');

const tile = (content: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${FRAME_TILE}" height="${FRAME_TILE}" viewBox="0 0 ${FRAME_TILE} ${FRAME_TILE}">${content}</svg>`;

/** A square SVG tile in the two colours; the middle stays empty. */
export function frameTile(id: FrameId, accent: string, accent2: string): string {
  const part = PARTS[id](accent, accent2);
  return tile((part.lines ?? '') + ornaments(part));
}

/**
 * The same tile in two layers for the `card-frame` mixin. Browsers leave hairline gaps between
 * repeated edges, which cut a line into dashes: so the page stretches the lines and repeats the rest.
 * A layer without art is still a picture, because a border without one shows in forced colours.
 */
export function frameStyle(
  id: FrameId,
  accent: string,
  accent2: string,
): Readonly<Record<'--frame-lines' | '--frame-ornaments', string>> {
  const part = PARTS[id](accent, accent2);
  const url = (content: string) => `url("${frameUrl(tile(content))}")`;
  return { '--frame-lines': url(part.lines ?? ''), '--frame-ornaments': url(ornaments(part)) };
}

/** The tile as an address an image or a style sheet can load. */
export function frameUrl(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
