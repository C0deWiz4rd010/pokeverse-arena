import { asCount, asOneOf, asString, isRecord, type Guard } from '../../core/storage/guards';
import { RIVAL_KEY } from '../tournament/rival';

/** `mine`: kept by the player. `auto`: a safety copy the game made by itself. */
export type CapsuleKind = 'mine' | 'auto';
const AUTO_REASONS = ['restore', 'import', 'reset'] as const;
/** What the game was about to do when it made a safety copy. */
export type AutoReason = (typeof AUTO_REASONS)[number];
const asReason = asOneOf(AUTO_REASONS);

/** What the list shows of a capsule; the copied save itself is stored apart from it. */
export interface CapsuleMeta {
  readonly id: string;
  /** Typed by the player; empty when there is none. */
  readonly name: string;
  readonly kind: CapsuleKind;
  readonly reason?: AutoReason;
  readonly createdAt: number;
  /** Characters of all copied values. */
  readonly size: number;
}

export const MAX_OWN = 5;
export const MAX_AUTO = 3;
export const MAX_NAME = 30;
export const MAX_CAPSULE_CHARS = 8_000_000;
export const MAX_ALL_CHARS = 20_000_000;

/** A typed name in one line: no control or invisible characters, at most {@link MAX_NAME} long. */
export function cleanName(raw: string): string {
  const visible = raw
    .slice(0, 400)
    .replace(/\s+/gu, ' ')
    .replace(/(?!\u200d)[\p{Cc}\p{Cf}\p{Co}\p{Cs}]/gu, '')
    .trim();
  let out = '';
  for (const ch of visible) {
    if (out.length + ch.length > MAX_NAME) break;
    out += ch;
  }
  return /(?!\u200d|\ufe0f|\s)./su.test(out) ? out.trim() : '';
}

/** Name of the downloaded file: the day the list shows for it, and what is usable of its name. */
export function fileNameOf(c: Pick<CapsuleMeta, 'name' | 'createdAt'>): string {
  const made = new Date(c.createdAt);
  const day = [made.getFullYear(), made.getMonth() + 1, made.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-');
  const name = c.name.replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  const parts = ['pokeverse-capsule', Number.isNaN(made.getTime()) ? '' : day, name];
  return `${parts.filter(Boolean).join('-')}.json`;
}

export function sizeOf(entries: Readonly<Record<string, string>>): number {
  return Object.values(entries).reduce((sum, value) => sum + value.length, 0);
}

/**
 * Is there anything to lose in these stored values? The app writes a few start values by itself
 * (zeros, empty lists, a rival nobody has met), and a copy of nothing else must not push out the
 * copy of a real game. What cannot be read counts as progress.
 */
export function hasProgress(entries: Readonly<Record<string, string>>): boolean {
  return Object.entries(entries).some(([key, value]) => {
    try {
      const stored: unknown = JSON.parse(value);
      const data = isRecord(stored) && 'data' in stored ? stored['data'] : stored;
      if (key === `pv:${RIVAL_KEY}` && isRecord(data))
        return data['playerWins'] !== 0 || data['rivalWins'] !== 0;
      return !isBlank(data);
    } catch {
      return true;
    }
  });
}

function isBlank(value: unknown): boolean {
  if (typeof value === 'object' && value !== null) return Object.values(value).every(isBlank);
  return value === null || value === false || value === 0 || value === '';
}

export type Admission =
  | { readonly result: 'ok'; /** Safety copies that make room. */ readonly drop: readonly string[] }
  | { readonly result: 'full' | 'too-big' };

/**
 * May `next` join `list`, and which old safety copies have to go for it? Only a new safety copy
 * pushes out older ones; the player's own capsules never go by themselves, and neither does
 * `spare` (the one being brought back: it must still be there if that fails).
 */
export function admit(
  list: readonly CapsuleMeta[],
  next: Pick<CapsuleMeta, 'kind' | 'size'>,
  spare?: string,
): Admission {
  if (next.size > MAX_CAPSULE_CHARS) return { result: 'too-big' };
  let total = list.reduce((sum, m) => sum + m.size, next.size);
  if (next.kind === 'mine') {
    const own = list.filter((m) => m.kind === 'mine').length;
    return own < MAX_OWN && total <= MAX_ALL_CHARS
      ? { result: 'ok', drop: [] }
      : { result: 'full' };
  }
  const auto = newestFirst(list).filter((m) => m.kind === 'auto');
  const droppable = auto.filter((m) => m.id !== spare);
  const drop: string[] = [];
  while (auto.length - drop.length >= MAX_AUTO || total > MAX_ALL_CHARS) {
    const oldest = droppable.pop();
    if (!oldest) return { result: 'full' };
    drop.push(oldest.id);
    total -= oldest.size;
  }
  return { result: 'ok', drop };
}

export function newestFirst(list: readonly CapsuleMeta[]): CapsuleMeta[] {
  return [...list].sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
}

/**
 * Shape guard for a stored row. Everything but the id falls back to a safe value, so that a
 * damaged capsule is still listed, counted and can be deleted.
 */
export const asCapsuleMeta: Guard<CapsuleMeta> = (v) => {
  if (!isRecord(v) || typeof v['id'] !== 'string') return undefined;
  const kind = v['kind'] === 'auto' ? 'auto' : 'mine';
  const reason = asReason(v['reason']);
  return {
    id: v['id'],
    name: cleanName(asString(400)(v['name']) ?? ''),
    kind,
    ...(kind === 'auto' && reason ? { reason } : {}),
    createdAt: asCount(v['createdAt']) ?? 0,
    size: asCount(v['size']) ?? 0,
  };
};
