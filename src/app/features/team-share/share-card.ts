import { officialArtwork } from '../../core/api/pokeapi-endpoints';
import type { PokemonType } from '../../core/utils/type-chart';
import type { QrCode } from '../../game/share/qr';
import { TYPE_COLOURS } from '../../game/team/crest';

/**
 * Draws the picture of a team that can be sent or printed: crest, up to six Pokémon and the QR
 * code of the team link. Pure canvas, no Angular: the page hands over finished texts.
 */

export interface ShareCardMember {
  readonly id: number;
  readonly name: string;
  /** "Lv. 50 · Fire / Flying" */
  readonly line: string;
  readonly types: readonly PokemonType[];
}

export interface ShareCardData {
  readonly crest: string;
  readonly title: string;
  readonly subtitle: string;
  readonly members: readonly ShareCardMember[];
  /** Null when the link is too long for a code that a phone can scan. */
  readonly qr: QrCode | null;
  readonly scanHint: string;
}

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
const QR_SIDE = 460;
const FONT = '"Segoe UI", system-ui, sans-serif';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    // GitHub's sprite CDN sends ACAO:* — without this the canvas could not be exported.
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function box(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Draw one line in the largest size that fits, else shortened with an ellipsis. */
function fit(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  width: number,
  weight: number,
  maxPx: number,
  minPx: number,
): void {
  let px = maxPx;
  const measure = (value: string) => {
    ctx.font = `${weight} ${px}px ${FONT}`;
    return ctx.measureText(value).width;
  };
  while (px > minPx && measure(text) > width) px -= 2;
  let shown = [...text];
  let line = text;
  while (shown.length > 1 && measure(line) > width) {
    shown = shown.slice(0, -1);
    line = `${shown.join('').trimEnd()}…`;
  }
  ctx.fillText(line, x, y);
}

/** Break a sentence into lines of at most `width`. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && ctx.measureText(`${last} ${word}`).width <= width) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else lines.push(word);
  }
  return lines;
}

/** The card as a PNG; null when the browser cannot draw it. */
export async function renderShareCard(data: ShareCardData): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const [crest, ...arts] = await Promise.all([
    loadImage(data.crest),
    ...data.members.map((m) => loadImage(officialArtwork(m.id))),
  ]);

  const accent = TYPE_COLOURS[data.members[0]?.types[0] ?? 'normal'];
  ctx.fillStyle = '#0b0a1f';
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  const glow = ctx.createRadialGradient(150, 60, 40, 150, 60, 900);
  glow.addColorStop(0, `${accent}55`);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  if (crest) ctx.drawImage(crest, 60, 48, 138, 160);
  ctx.fillStyle = '#e9e8ff';
  fit(ctx, data.title, 230, 122, CARD_WIDTH - 290, 800, 60, 34);
  ctx.fillStyle = '#b9b7d6';
  fit(ctx, data.subtitle, 230, 176, CARD_WIDTH - 290, 600, 34, 22);

  data.members.forEach((m, i) => drawMember(ctx, m, arts[i] ?? null, i));
  drawFooter(ctx, data);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}

function drawMember(
  ctx: CanvasRenderingContext2D,
  member: ShareCardMember,
  art: HTMLImageElement | null,
  index: number,
): void {
  const w = 310;
  const h = 286;
  const x = 60 + (index % 3) * (w + 15);
  const y = 244 + Math.floor(index / 3) * (h + 15);
  const first = TYPE_COLOURS[member.types[0] ?? 'normal'];
  const fill = ctx.createLinearGradient(x, y, x + w, y + h);
  fill.addColorStop(0, `${first}55`);
  fill.addColorStop(1, `${TYPE_COLOURS[member.types[1] ?? member.types[0] ?? 'normal']}22`);
  ctx.fillStyle = fill;
  box(ctx, x, y, w, h, 24);
  ctx.fill();
  ctx.strokeStyle = `${first}aa`;
  ctx.lineWidth = 3;
  ctx.stroke();

  const cx = x + w / 2;
  ctx.textAlign = 'center';
  if (art) ctx.drawImage(art, cx - 88, y + 12, 176, 176);
  else {
    // Offline, or no picture of this form: a ball with its number.
    ctx.strokeStyle = first;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, y + 100, 66, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#e9e8ff';
    ctx.font = `800 34px ${FONT}`;
    ctx.fillText(`#${member.id}`, cx, y + 112);
  }
  ctx.fillStyle = '#ffffff';
  fit(ctx, member.name, cx, y + 226, w - 28, 800, 32, 20);
  ctx.fillStyle = '#cfcde8';
  fit(ctx, member.line, cx, y + 262, w - 28, 600, 22, 16);
  ctx.textAlign = 'left';
}

function drawFooter(ctx: CanvasRenderingContext2D, { qr, scanHint }: ShareCardData): void {
  const top = 854;
  if (qr) {
    const x = CARD_WIDTH - 60 - QR_SIDE;
    ctx.fillStyle = '#ffffff';
    box(ctx, x, top, QR_SIDE, QR_SIDE, 18);
    ctx.fill();
    // Whole pixels per module and four modules of white around it: that is what scanners need.
    const px = Math.floor(QR_SIDE / (qr.size + 8));
    const inset = Math.floor((QR_SIDE - px * qr.size) / 2);
    ctx.fillStyle = '#000000';
    qr.modules.forEach((row, my) =>
      row.forEach((dark, mx) => {
        if (dark) ctx.fillRect(x + inset + mx * px, top + inset + my * px, px, px);
      }),
    );
    ctx.fillStyle = '#e9e8ff';
    ctx.font = `800 48px ${FONT}`;
    const lines = wrap(ctx, scanHint, CARD_WIDTH - QR_SIDE - 170);
    lines.forEach((line, i) => ctx.fillText(line, 60, top + 190 + i * 60));
  }
  ctx.fillStyle = '#8f8db3';
  ctx.font = `700 26px ${FONT}`;
  ctx.fillText('PokéVerse Arena', 60, CARD_HEIGHT - 52);
}
