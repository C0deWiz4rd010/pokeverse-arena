/**
 * Whether this run counts coverage. Then every step of a simulation is about ten times slower, so
 * specs that judge time, or play many fights, wait for `npm run test:cost`, which counts nothing.
 */
export function countsCoverage(): boolean {
  const { __vitest_worker__: worker } = globalThis as unknown as {
    __vitest_worker__?: { config?: { coverage?: { enabled?: boolean } } };
  };
  return worker?.config?.coverage?.enabled === true;
}
