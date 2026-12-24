import { RunFlight } from './run-flight';

describe('RunFlight', () => {
  it('recognises answers of the running run only', () => {
    const flight = new RunFlight();
    const old = flight.token();
    expect(flight.isCurrent(old)).toBe(true);
    const next = flight.renew();
    expect(flight.token()).toBe(next);
    expect(flight.isCurrent(next)).toBe(true);
    expect(flight.isCurrent(old)).toBe(false);
  });

  it('never lets a late answer end the loading of the next run', () => {
    const flight = new RunFlight();
    const old = flight.token();
    flight.busy.set(true);
    const next = flight.renew();
    expect(flight.busy()).toBe(false);
    flight.busy.set(true);
    flight.release(old);
    expect(flight.busy()).toBe(true);
    flight.release(next);
    expect(flight.busy()).toBe(false);
  });

  it('forgets the settled fight with its run, not when loading ends', () => {
    const flight = new RunFlight();
    flight.settled = { won: true };
    flight.release(flight.token());
    expect(flight.settled).toEqual({ won: true });
    flight.renew();
    expect(flight.settled).toBeNull();
  });
});
