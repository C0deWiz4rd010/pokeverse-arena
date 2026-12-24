import 'fake-indexeddb/auto';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { deleteDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CacheService } from '../../core/cache/cache.service';
import { OTHER_TABS_WAIT, SaveService } from '../../core/storage/save.service';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { ToastService } from '../../core/ui/toast/toast.service';
import { PAGE_RELOAD } from '../../core/update/page-reload';
import { defaultSave } from '../../game/rpg/save';
import { AchievementWatcherService } from '../profile/achievement-watcher.service';
import { RpgStore } from '../rpg/state/rpg-store';
import { takeReloadMessage } from './after-reload';
import { CAPSULE_DB, CapsuleStore } from './capsule.store';
import { CapsulesService } from './capsules.service';
import { SaveDataComponent } from './save-data';

const COINS = 'pv:arena:coins';
const OWNED = 'pv:shop:owned';
const ROSTER = 'pv:team-builder:roster';
const RPG = 'pv:rpg:save';
const FIVE = '{"v":1,"data":5}';

describe('SaveDataComponent', () => {
  let fixture: ComponentFixture<SaveDataComponent>;
  let toast: { show: ReturnType<typeof vi.fn> };
  let cache: {
    loadState: ReturnType<typeof vi.fn>;
    deleteState: ReturnType<typeof vi.fn>;
    clearApiCache: ReturnType<typeof vi.fn>;
  };
  let reload: ReturnType<typeof vi.fn<() => void>>;
  let anchorClick: ReturnType<typeof vi.spyOn>;
  let exported: Blob | undefined;

  const root = () => fixture.nativeElement as HTMLElement;
  const button = (name: 'export' | 'import' | 'refresh' | 'reset') =>
    root().querySelector<HTMLButtonElement>(`.${name}-btn`)!;
  const fileInput = () => root().querySelector<HTMLInputElement>('input[type="file"]')!;
  const answer = (yes: boolean) =>
    vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(yes);
  const backupFile = (entries: Record<string, string>) =>
    JSON.stringify({ app: 'pokeverse-arena', format: 2, entries });
  const lastToast = () => toast.show.mock.lastCall![0] as { title: string; text: string };

  function mount(): void {
    fixture = TestBed.createComponent(SaveDataComponent);
    fixture.detectChanges();
  }

  function choose(file: File): void {
    Object.defineProperty(fileInput(), 'files', { value: [file], configurable: true });
    fileInput().dispatchEvent(new Event('change'));
  }
  const importText = (content: string) =>
    choose(new File([content], 'save.json', { type: 'application/json' }));

  async function exportedEntries(): Promise<Record<string, string>> {
    button('export').click();
    await vi.waitFor(() => expect(anchorClick).toHaveBeenCalled());
    const json = JSON.parse(await exported!.text()) as {
      app: string;
      entries: Record<string, string>;
    };
    expect(json.app).toBe('pokeverse-arena');
    return json.entries;
  }

  beforeEach(async () => {
    localStorage.clear();
    await deleteDB(CAPSULE_DB);
    TestBed.resetTestingModule();
    toast = { show: vi.fn() };
    cache = {
      loadState: vi.fn(() => Promise.resolve(undefined)),
      deleteState: vi.fn(() => Promise.resolve()),
      clearApiCache: vi.fn(() => Promise.resolve()),
    };
    reload = vi.fn<() => void>();
    TestBed.configureTestingModule({
      providers: [
        { provide: ToastService, useValue: toast },
        { provide: CacheService, useValue: cache },
        { provide: PAGE_RELOAD, useValue: reload },
        { provide: OTHER_TABS_WAIT, useValue: 0 },
      ],
    });
    anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    exported = undefined;
    Object.assign(URL, {
      createObjectURL: vi.fn((b: Blob) => {
        exported = b;
        return 'blob:fake';
      }),
      revokeObjectURL: vi.fn(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  describe('export', () => {
    it('downloads every owned save as JSON, also what a newer feature stores', async () => {
      localStorage.setItem('pv:arena:badges', '{"v":1,"data":["a"]}');
      localStorage.setItem('unrelated', 'x');
      TestBed.inject(SaveService).write('progress:journal', { battles: [] });
      mount();
      const keys = Object.keys(await exportedEntries());
      expect(keys).toContain('pv:arena:badges');
      expect(keys).toContain('pv:progress:journal');
      expect(keys).not.toContain('unrelated');
      expect(lastToast().title).toBe('Save exported');
      expect(reload).not.toHaveBeenCalled();
    });

    it('reports a failure', async () => {
      (URL.createObjectURL as ReturnType<typeof vi.fn>).mockImplementation(() => {
        throw new Error('nope');
      });
      mount();
      button('export').click();
      await vi.waitFor(() => expect(toast.show).toHaveBeenCalled());
      expect(lastToast().title).toBe('Export failed');
    });

    const volt = {
      id: 25,
      nickname: 'Volt',
      ability: 'static',
      moves: [],
      level: 12,
      natureName: 'Timid',
    };

    it('includes a roster that still lives in the old IndexedDB slot', async () => {
      cache.loadState.mockResolvedValue([volt]);
      mount();
      expect((await exportedEntries())[ROSTER]).toContain('Volt');
      expect(cache.deleteState).toHaveBeenCalledWith('team-builder:roster');
    });

    const openAdventure = () => {
      const rpg = TestBed.inject(RpgStore);
      rpg.phase.set('overworld');
      rpg.commit(defaultSave('Red'));
      rpg.game.update((g) => ({ ...g!, money: 4321 }));
    };

    it('holds the last steps that do not fit into the full storage', async () => {
      localStorage.setItem(COINS, FIVE);
      mount();
      openAdventure();
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('full', 'QuotaExceededError');
      });
      const entries = await exportedEntries();
      expect(localStorage.getItem(RPG)).not.toContain('4321');
      expect(entries[RPG]).toContain('4321');
      expect(entries[COINS]).toBe(FIVE);
      expect(lastToast().text).toContain('entries in your downloads');
    });

    it('says so when the last steps are missing', async () => {
      mount();
      openAdventure();
      // Another tab is replacing the save: this one must not write.
      TestBed.inject(SaveService).seal();
      expect((await exportedEntries())[RPG]).not.toContain('4321');
      expect(lastToast().text).toContain('your last steps are missing');
    });

    it('still works when the old slot cannot be read', async () => {
      cache.loadState.mockRejectedValue(new Error('idb'));
      localStorage.setItem(COINS, FIVE);
      mount();
      expect((await exportedEntries())[COINS]).toBe(FIVE);
    });

    it('does not let the old roster come back after a reset or a restore', async () => {
      localStorage.setItem(ROSTER, JSON.stringify({ v: 1, data: [volt] }));
      mount();
      answer(true);
      button('reset').click();
      await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
      expect(cache.deleteState).toHaveBeenCalledWith('team-builder:roster');
      expect(localStorage.getItem(ROSTER)).toBeNull();

      cache.deleteState.mockClear();
      importText(backupFile({ [COINS]: FIVE }));
      await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(2));
      expect(cache.deleteState).toHaveBeenCalledWith('team-builder:roster');
    });
  });

  describe('import', () => {
    it('opens from a real, focusable button', () => {
      mount();
      expect(button('import').tagName).toBe('BUTTON');
      expect(fileInput().hasAttribute('hidden')).toBe(false);
      const click = vi.spyOn(fileInput(), 'click').mockImplementation(() => undefined);
      button('import').click();
      expect(click).toHaveBeenCalled();
    });

    it('ignores an empty file selection', async () => {
      mount();
      const ask = answer(true);
      fileInput().dispatchEvent(new Event('change'));
      await fixture.whenStable();
      expect(ask).not.toHaveBeenCalled();
      expect(toast.show).not.toHaveBeenCalled();
    });

    it('rejects a file that is not a backup', async () => {
      mount();
      importText('not json');
      await vi.waitFor(() => expect(toast.show).toHaveBeenCalled());
      expect(lastToast()).toMatchObject({
        title: 'Import failed',
        text: 'This file is not valid JSON.',
      });
    });

    it('rejects a backup of a newer format', async () => {
      mount();
      importText(
        JSON.stringify({ app: 'pokeverse-arena', format: 99, entries: { [COINS]: FIVE } }),
      );
      await vi.waitFor(() => expect(toast.show).toHaveBeenCalled());
      expect(lastToast().text).toBe('This backup comes from a newer version of the app.');
      expect(localStorage.getItem(COINS)).toBeNull();
    });

    it('rejects an oversized file before reading it', async () => {
      mount();
      const big = new File(['x'], 'save.json');
      Object.defineProperty(big, 'size', { value: 20_000_000 });
      const read = vi.spyOn(big, 'text');
      choose(big);
      await vi.waitFor(() => expect(toast.show).toHaveBeenCalled());
      expect(lastToast().text).toBe('The backup is too large.');
      expect(read).not.toHaveBeenCalled();
    });

    it('does nothing when the restore is not confirmed', async () => {
      mount();
      const ask = answer(false);
      importText(backupFile({ [COINS]: FIVE }));
      await vi.waitFor(() => expect(ask).toHaveBeenCalled());
      expect(ask.mock.calls[0]![0]).toMatchObject({ params: [1], danger: true });
      await fixture.whenStable();
      expect(localStorage.getItem(COINS)).toBeNull();
      expect(reload).not.toHaveBeenCalled();
    });

    it('replaces the local progress and reloads', async () => {
      localStorage.setItem('pv:spire:meta', '{"v":1,"data":{}}');
      mount();
      answer(true);
      importText(backupFile({ [COINS]: FIVE }));
      await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
      expect(localStorage.getItem(COINS)).toBe(FIVE);
      expect(localStorage.getItem('pv:spire:meta')).toBeNull();
    });

    it('reports a restore that could not be written, and saving continues', async () => {
      localStorage.setItem('pv:spire:meta', '{"v":1,"data":{}}');
      mount();
      answer(true);
      // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its storage below
      const real = Storage.prototype.setItem;
      const quota = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
        this: Storage,
        key: string,
        value: string,
      ) {
        if (key === COINS) throw new Error('quota');
        real.call(this, key, value);
      });
      importText(backupFile({ [COINS]: FIVE }));
      await vi.waitFor(() => expect(toast.show).toHaveBeenCalled());
      expect(lastToast()).toMatchObject({
        title: 'Import failed',
        text: 'Browser storage is full — your previous save was kept unchanged.',
      });
      expect(localStorage.getItem('pv:spire:meta')).toBe('{"v":1,"data":{}}');
      expect(reload).not.toHaveBeenCalled();
      quota.mockRestore();
      expect(TestBed.inject(SaveService).write('arena:coins', 7)).toBe(true);
    });

    it.each(['import', 'reset'] as const)(
      'lets the other tabs write their last state before an %s',
      async (what) => {
        localStorage.setItem(COINS, FIVE);
        mount();
        answer(true);
        const save = TestBed.inject(SaveService);
        const order: string[] = [];
        vi.spyOn(save, 'holdOthers').mockImplementation(() => {
          order.push(`hold with ${localStorage.getItem(COINS)}`);
          return Promise.resolve();
        });
        vi.spyOn(save, 'announceReplaced').mockImplementation(() => void order.push('replaced'));
        if (what === 'import') importText(backupFile({ [COINS]: '{"v":1,"data":9}' }));
        else button('reset').click();
        await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
        expect(order).toEqual([`hold with ${FIVE}`, 'replaced']);
      },
    );
  });

  describe('reset', () => {
    it('deletes all progress only after confirmation and keeps settings', async () => {
      localStorage.setItem(COINS, FIVE);
      localStorage.setItem(OWNED, '{"v":1,"data":{"accent:lagoon":150}}');
      localStorage.setItem('pv:progress:journal', '{"v":1,"data":{}}');
      // Not the locale: that would leak German into later spec files, which share one environment.
      localStorage.setItem('sfx:volume', '0.3');
      mount();
      const ask = answer(false);
      button('reset').click();
      await vi.waitFor(() => expect(ask).toHaveBeenCalled());
      await fixture.whenStable();
      expect(ask.mock.lastCall![0].text).toContain(
        'your coins and everything you bought with them',
      );
      expect(ask.mock.lastCall![0].text).not.toContain('cannot be undone');
      expect(localStorage.getItem(COINS)).toBe(FIVE);
      expect(reload).not.toHaveBeenCalled();

      ask.mockResolvedValue(true);
      button('reset').click();
      await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
      expect(localStorage.getItem(COINS)).toBeNull();
      expect(localStorage.getItem(OWNED)).toBeNull();
      expect(localStorage.getItem('pv:progress:journal')).toBeNull();
      expect(localStorage.getItem('sfx:volume')).toBe('0.3');
    });
  });

  describe.each(['import', 'reset'] as const)('%s: safety copy', (what) => {
    const NINE = '{"v":1,"data":9}';
    const start = () => {
      if (what === 'import') importText(backupFile({ [COINS]: NINE }));
      else button('reset').click();
    };
    const after = what === 'import' ? NINE : null;
    const store = () => TestBed.inject(CapsuleStore);
    const idle = () =>
      vi.waitFor(() => expect(button('reset').getAttribute('aria-disabled')).toBe('false'));

    beforeEach(() => {
      localStorage.setItem(COINS, FIVE);
      mount();
    });

    it('is stored before anything changes, and can be brought back', async () => {
      const ask = answer(true);
      const real = store().add.bind(store());
      let atCopy: string | null = null;
      vi.spyOn(store(), 'add').mockImplementation(async (...args) => {
        const result = await real(...args);
        atCopy = localStorage.getItem(COINS);
        return result;
      });
      start();
      await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
      expect(ask).toHaveBeenCalledTimes(1);
      expect(atCopy).toBe(FIVE);
      expect(localStorage.getItem(COINS)).toBe(after);
      const [copy, ...rest] = (await store().list())!;
      expect(rest).toEqual([]);
      expect(copy).toMatchObject({ kind: 'auto', reason: what });

      TestBed.inject(SaveService).unseal();
      await idle();
      await TestBed.inject(CapsulesService).bringBack(copy!);
      expect(localStorage.getItem(COINS)).toBe(FIVE);
    });

    it('is not made without a yes', async () => {
      const ask = answer(false);
      start();
      await vi.waitFor(() => expect(ask).toHaveBeenCalled());
      await fixture.whenStable();
      expect(await store().list()).toEqual([]);
      expect(localStorage.getItem(COINS)).toBe(FIVE);
    });

    it.each([
      ['failed', 'use “Export save” first'],
      ['full', 'delete an old capsule first'],
    ] as const)('asks when it cannot be made (%s), and stops on a no', async (result, advice) => {
      const ask = answer(true).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      vi.spyOn(store(), 'add').mockResolvedValue(result);
      const save = TestBed.inject(SaveService);
      const release = vi.spyOn(save, 'releaseOthers');
      start();
      await vi.waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
      expect(ask.mock.lastCall![0]).toMatchObject({
        title: 'Go on without a safety copy?',
        danger: true,
      });
      expect(ask.mock.lastCall![0].text).toContain(advice);
      await idle();
      expect(localStorage.getItem(COINS)).toBe(FIVE);
      expect(reload).not.toHaveBeenCalled();
      expect(release).toHaveBeenCalledTimes(1);
      expect(save.write('arena:coins', 7)).toBe(true);
    });

    it('goes on without it after a second yes', async () => {
      const ask = answer(true);
      vi.spyOn(store(), 'add').mockResolvedValue('failed');
      start();
      await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
      expect(ask).toHaveBeenCalledTimes(2);
      expect(localStorage.getItem(COINS)).toBe(after);
      expect(TestBed.inject(SaveService).write('arena:coins', 7)).toBe(false);
    });

    it('asks when the last steps of an open Adventure do not fit, and keeps them in the copy', async () => {
      const rpg = TestBed.inject(RpgStore);
      rpg.phase.set('overworld');
      rpg.commit(defaultSave('Red'));
      rpg.game.update((g) => ({ ...g!, money: 4321 }));
      // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its storage below
      const real = Storage.prototype.setItem;
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
        this: Storage,
        key: string,
        value: string,
      ) {
        if (key === RPG) throw new DOMException('full', 'QuotaExceededError');
        real.call(this, key, value);
      });
      const ask = answer(true);
      start();
      await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
      expect(ask).toHaveBeenCalledTimes(2);
      const [copy] = (await store().list())!;
      const entries = ((await store().read(copy!.id)) as { entries: Record<string, string> })
        .entries;
      expect(entries[COINS]).toBe(FIVE);
      expect(entries[RPG]).toContain('Red');
      expect(entries[RPG]).toContain('4321');
    });

    it('needs none when there is no progress to lose', async () => {
      localStorage.clear();
      const ask = answer(true);
      start();
      await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
      expect(ask).toHaveBeenCalledTimes(1);
      expect(await store().list()).toEqual([]);
      expect(takeReloadMessage()).toEqual({
        title: what === 'import' ? 'Your save is loaded' : 'All progress is reset',
      });
    });

    it('needs none for a game that was only opened, so the real game stays in the list', async () => {
      localStorage.clear();
      TestBed.inject(AchievementWatcherService).start();
      expect(Object.keys(localStorage)).toContain('pv:tournaments:rival');
      const ask = answer(true);
      start();
      await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
      expect(ask).toHaveBeenCalledTimes(1);
      expect(await store().list()).toEqual([]);
    });

    it('is pointed out once after the reload', async () => {
      answer(true);
      start();
      await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
      expect(takeReloadMessage()).toEqual({
        title: what === 'import' ? 'Your save is loaded' : 'All progress is reset',
        text: 'Want your last game back? It is under “Save capsules”.',
      });
      expect(takeReloadMessage()).toBeNull();
    });

    it('lets nothing else touch the save meanwhile', async () => {
      const ask = answer(true);
      let add!: (result: 'ok') => void;
      const adding = vi
        .spyOn(store(), 'add')
        .mockReturnValue(new Promise((resolve) => (add = resolve)));
      start();
      await vi.waitFor(() => expect(adding).toHaveBeenCalled());
      fixture.detectChanges();
      expect(button('reset').getAttribute('aria-disabled')).toBe('true');
      expect(button('import').getAttribute('aria-disabled')).toBe('true');
      const picker = vi.spyOn(fileInput(), 'click').mockImplementation(() => undefined);
      button('import').click();
      button('reset').click();
      expect(picker).not.toHaveBeenCalled();
      expect(ask).toHaveBeenCalledTimes(1);
      add('ok');
      await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    });
  });

  it('shows the safety copy of an import that did not work', async () => {
    localStorage.setItem(COINS, FIVE);
    mount();
    answer(true);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key: string) => {
      if (key === COINS) throw new DOMException('full', 'QuotaExceededError');
    });
    importText(backupFile({ [COINS]: '{"v":1,"data":9}' }));
    await vi.waitFor(() => expect(toast.show).toHaveBeenCalled());
    // Not even the roll back worked.
    expect(lastToast().text).toContain('newest safety copy');
    await vi.waitFor(() =>
      expect(TestBed.inject(CapsulesService).list()).toMatchObject([{ reason: 'import' }]),
    );
  });

  describe('an open Adventure that saves while the page goes away', () => {
    /** An Adventure in play with a step that is not written yet, and a reload like the browser's. */
    function play(): void {
      const store = TestBed.inject(RpgStore);
      store.phase.set('overworld');
      store.commit(defaultSave('Red'));
      store.game.update((g) => ({ ...g!, money: g!.money + 1 }));
      reload.mockImplementation(() => void window.dispatchEvent(new Event('pagehide')));
    }

    it('does not bring its save back after a reset', async () => {
      mount();
      play();
      answer(true);
      button('reset').click();
      await vi.waitFor(() => expect(reload).toHaveBeenCalled());
      expect(localStorage.getItem(RPG)).toBeNull();
      expect(TestBed.inject(SaveService).write('arena:coins', 5)).toBe(false);
    });

    it('does not overwrite a restored save', async () => {
      mount();
      play();
      answer(true);
      const restored = JSON.stringify({ v: 1, data: defaultSave('Blue') });
      importText(backupFile({ [RPG]: restored }));
      await vi.waitFor(() => expect(reload).toHaveBeenCalled());
      expect(localStorage.getItem(RPG)).toBe(restored);
    });

    it('does not bring its save back when the backup holds none', async () => {
      mount();
      play();
      answer(true);
      importText(backupFile({ [COINS]: FIVE }));
      await vi.waitFor(() => expect(reload).toHaveBeenCalled());
      expect(localStorage.getItem(RPG)).toBeNull();
    });
  });

  describe('data refresh', () => {
    it('keeps the cached Pokémon data when offline', async () => {
      mount();
      const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      button('refresh').click();
      await vi.waitFor(() => expect(lastToast().title).toBe('You are offline'));
      expect(cache.clearApiCache).not.toHaveBeenCalled();
      online.mockReturnValue(true);
      button('refresh').click();
      await vi.waitFor(() => expect(lastToast().title).toBe('Pokémon data refreshed'));
      expect(cache.clearApiCache).toHaveBeenCalledTimes(1);
    });

    it('runs once at a time and stays focusable meanwhile', async () => {
      let done!: () => void;
      cache.clearApiCache.mockReturnValue(new Promise<void>((resolve) => (done = resolve)));
      mount();
      button('refresh').click();
      fixture.detectChanges();
      expect(button('refresh').getAttribute('aria-disabled')).toBe('true');
      expect(button('refresh').disabled).toBe(false);
      button('refresh').click();
      expect(cache.clearApiCache).toHaveBeenCalledTimes(1);
      done();
      await vi.waitFor(() => expect(toast.show).toHaveBeenCalledTimes(1));
      await fixture.whenStable();
      expect(button('refresh').getAttribute('aria-disabled')).toBe('false');
    });
  });
});
