import { asCount, asString, isRecord, type Guard } from '../../core/storage/guards';

/** `mine`: kept by the player. `auto`: a safety copy the game made by itself. */
export type CapsuleKind = 'mine' | 'auto';
/** What the game was about to do when it made a safety copy. */
export type AutoReason = 'restore';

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

export function sizeOf(entries: Readonly<Record<string, string>>): number {
  return Object.values(entries).reduce((sum, value) => sum + value.length, 0);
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
  return {
    id: v['id'],
    name: cleanName(asString(400)(v['name']) ?? ''),
    kind,
    ...(kind === 'auto' && v['reason'] === 'restore' ? { reason: 'restore' as const } : {}),
    createdAt: asCount(v['createdAt']) ?? 0,
    size: asCount(v['size']) ?? 0,
  };
};
