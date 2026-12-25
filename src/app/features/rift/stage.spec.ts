import type { RiftView, RiftViewOptions } from './render/rift-view';
import { Stage, typeOf } from './stage';

/** Loading waits until it is let through or fails. */
function setUp() {
  const calls: string[] = [];
  const doors: { open: () => void; fail: () => void }[] = [];
  let options!: RiftViewOptions;
  const host = { field: () => document.body, lost: vi.fn(), gone: vi.fn() };
  const stage = new Stage(
    {
      supported: () => true,
      create: (o: RiftViewOptions) => {
        options = o;
        calls.push('create');
        return {
          mount: () => Promise.resolve(),
          load: (zone: number) => {
            calls.push(`load ${zone}`);
            return new Promise<void>((open, fail) =>
              doors.push({ open, fail: () => fail(new Error('no')) }),
            );
          },
          destroy: () => calls.push('destroy'),
        } as unknown as RiftView;
      },
    },
    { lean: false, calm: false },
    host,
  );
  const turn = () => new Promise((resolve) => setTimeout(resolve));
  return { stage, calls, doors, host, turn, lose: (lost: boolean) => options.lost(lost) };
}

describe('Stage', () => {
  it('knows the main type of a species', () => {
    expect([25, 60, 208, 9999].map(typeOf)).toEqual(['electric', 'water', 'steel', 'normal']);
  });

  it('is mounted once and loads the same people only once', async () => {
    const { stage, calls, doors, turn } = setUp();
    stage.prepare(1, [25]);
    const open = stage.open(1, [25]);
    await turn();
    doors[0]!.open();
    expect(await open).toBe(stage.now);
    await stage.open(1, [25]);
    expect(calls).toEqual(['create', 'load 1']);
  });

  it('loads one zone after the other, so that the last one stays', async () => {
    const { stage, calls, doors, turn } = setUp();
    stage.prepare(0, [25]);
    const open = stage.open(1, [25]);
    await turn();
    expect(calls).toEqual(['create', 'load 0']);
    doors[0]!.open();
    await turn();
    expect(calls).toEqual(['create', 'load 0', 'load 1']);
    doors[1]!.open();
    expect(await open).not.toBeNull();
  });

  it('tries again after a failure, also after one ahead of time', async () => {
    const { stage, calls, doors, turn } = setUp();
    stage.prepare(1, [25]);
    await turn();
    doors[0]!.fail();
    await turn();
    const open = stage.open(1, [25]);
    await turn();
    doors[1]!.open();
    expect(await open).toBe(stage.now);
    expect(calls).toEqual(['create', 'load 1', 'load 1']);
  });

  it('gives nothing back when it was closed in the meantime', async () => {
    const { stage, calls, doors, turn } = setUp();
    const open = stage.open(0, [25]);
    await turn();
    stage.close();
    doors[0]!.fail();
    expect(await open).toBeNull();
    expect(calls.at(-1)).toBe('destroy');
  });

  it('waits a while for a lost picture', async () => {
    vi.useFakeTimers();
    const { stage, doors, host, lose } = setUp();
    void stage.open(0, [25]);
    await vi.advanceTimersByTimeAsync(0);
    doors[0]!.open();
    lose(true);
    vi.advanceTimersByTime(4000);
    lose(false);
    vi.advanceTimersByTime(9000);
    expect(host.lost.mock.calls).toEqual([[true], [false]]);
    expect(host.gone).not.toHaveBeenCalled();
    lose(true);
    vi.advanceTimersByTime(5000);
    expect(host.gone).toHaveBeenCalledOnce();
    stage.destroy();
    vi.useRealTimers();
  });
});
