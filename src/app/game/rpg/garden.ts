/** The berry garden: four plots that ripen in real time. Times are epoch milliseconds, passed in. */
import { addItem, consumeItem } from './inventory';
import type { BerryId, Plot, RpgSave } from './rpg-types';

export const PLOT_COUNT = 4;
const HOUR = 3_600_000;
export const GROW_MS: Readonly<Record<BerryId, number>> = {
  'cheri-berry': 4 * HOUR,
  'pecha-berry': 6 * HOUR,
  'oran-berry': 8 * HOUR,
  'leppa-berry': 12 * HOUR,
};
const YIELD = 3;

export type PlotState = 'empty' | 'growing' | 'ripe';

export function plotsOf(save: Pick<RpgSave, 'garden'>): (Plot | null)[] {
  return Array.from({ length: PLOT_COUNT }, (_, i) => save.garden?.[i] ?? null);
}

const stateOf = (plot: Plot | null, now: number): PlotState =>
  !plot ? 'empty' : now >= plot.readyAt ? 'ripe' : 'growing';

export function plotViews(save: Pick<RpgSave, 'garden'>, now: number): readonly PlotState[] {
  return plotsOf(save).map((p) => stateOf(p, now));
}

const withPlot = (save: RpgSave, i: number, plot: Plot | null): RpgSave => ({
  ...save,
  garden: plotsOf(save).map((p, j) => (j === i ? plot : p)),
});

/** A clock set back never leaves a plot waiting longer than it takes to grow. */
export function clampGarden(save: RpgSave, now: number): RpgSave {
  const late = (p: Plot | null): boolean => !!p && p.readyAt > now + GROW_MS[p.berry];
  if (!save.garden?.some(late)) return save;
  return { ...save, garden: plotsOf(save).map((p) => (p && late(p) ? { ...p, readyAt: now + GROW_MS[p.berry] } : p)) };
}

export function plant(save: RpgSave, i: number, berry: BerryId, now: number): RpgSave | null {
  if (i < 0 || i >= PLOT_COUNT || plotsOf(save)[i]) return null;
  const paid = consumeItem(save, berry);
  return paid && withPlot(paid, i, { berry, readyAt: now + GROW_MS[berry] });
}

/** Once per planting: a quarter of the growing time sooner, and one berry more. */
export function water(save: RpgSave, i: number, now: number): RpgSave | null {
  const plot = plotsOf(save)[i];
  if (!plot || plot.watered || stateOf(plot, now) !== 'growing') return null;
  return withPlot(save, i, { ...plot, readyAt: plot.readyAt - GROW_MS[plot.berry] / 4, watered: true });
}

export function harvest(save: RpgSave, i: number, now: number): { save: RpgSave; berry: BerryId; qty: number } | null {
  const plot = plotsOf(save)[i];
  if (!plot || stateOf(plot, now) !== 'ripe') return null;
  const qty = YIELD + (plot.watered ? 1 : 0);
  return { save: addItem(withPlot(save, i, null), plot.berry, qty), berry: plot.berry, qty };
}
