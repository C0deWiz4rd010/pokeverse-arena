/** What things cost in Taler, the money of a run. It never becomes coins. */
export const PRICE = {
  visitor: 80,
  ditto: 150,
  judge: 30,
  bracer: 120,
  incubator: 250,
  third: 300,
} as const;

/** What selling an animal pays. */
export const SELL_PRICE = 30;
export const START_MONEY = 100;
/** More than any run can bring. */
export const MAX_MONEY = 20_000;
export const MAX_POINTS = 20_000;
