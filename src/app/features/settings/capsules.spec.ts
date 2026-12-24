import 'fake-indexeddb/auto';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { deleteDB, openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { CacheService } from '../../core/cache/cache.service';
import { OTHER_TABS_WAIT, SaveService } from '../../core/storage/save.service';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { ToastService } from '../../core/ui/toast/toast.service';
import { PAGE_RELOAD } from '../../core/update/page-reload';
import { defaultSave } from '../../game/rpg/save';
import { RpgStore } from '../rpg/state/rpg-store';
import { CAPSULE_DB, CapsuleStore } from './capsule.store';
import { CapsulesComponent } from './capsules';
import { CapsulesService } from './capsules.service';
import { SaveDataService } from './save-data.service';

const COINS = 'pv:arena:coins';
const RPG = 'pv:rpg:save';
const VOLUME = 'sfx:volume';
const FIVE = '{"v":1,"data":5}';
const NINE = '{"v":1,"data":9}';

describe('CapsulesComponent', () => {
  let fixture: ComponentFixture<CapsulesComponent>;
  let toast: { show: ReturnType<typeof vi.fn> };
  let reload: ReturnType<typeof vi.fn<() => void>>;
  let ask: MockInstance<ConfirmService['ask']>;

  const root = () => fixture.nativeElement as HTMLElement;
  const $ = <T extends HTMLElement = HTMLButtonElement>(sel: string) =>
    root().querySelector<T>(sel)!;
  const items = () => [...root().querySelectorAll<HTMLElement>('li')];
  const svc = () => TestBed.inject(CapsulesService);
  const store = () => TestBed.inject(CapsuleStore);
  const lastToast = () => toast.show.mock.lastCall![0] as { title: string; text?: string };

  async function settle(): Promise<void> {
    await vi.waitFor(() => {
      expect(svc().busy()).toBe(false);
      expect(svc().list()).not.toBeUndefined();
    });
    fixture.detectChanges();
    await fixture.whenStable();
  }
  async function mount(): Promise<void> {
    fixture = TestBed.createComponent(CapsulesComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    await settle();
  }
  async function press(el: HTMLElement): Promise<void> {
    el.click();
    await settle();
  }
  async function keep(name = ''): Promise<void> {
    $<HTMLInputElement>('input').value = name;
    await press($('.keep-btn'));
  }
  /** Everything stored, as another start of the app would find it. */
  const stored = () => ({ ...localStorage }) as Record<string, string>;
  const failWrites = (forKey: (key: string) => boolean) => {
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its storage below
    const real = Storage.prototype.setItem;
    return vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (forKey(key)) throw new DOMException('full', 'QuotaExceededError');
      real.call(this, key, value);
    });
  };

  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    await deleteDB(CAPSULE_DB);
    TestBed.resetTestingModule();
    toast = { show: vi.fn() };
    reload = vi.fn<() => void>();
    TestBed.configureTestingModule({
      providers: [
        { provide: ToastService, useValue: toast },
        { provide: PAGE_RELOAD, useValue: reload },
        { provide: OTHER_TABS_WAIT, useValue: 0 },
      ],
    });
    ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);
    localStorage.setItem(COINS, FIVE);
    localStorage.setItem(VOLUME, '0.3');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    (fixture.nativeElement as HTMLElement).remove();
    localStorage.clear();
    sessionStorage.clear();
  });

  describe('keeping', () => {
    it('keeps a named copy and lists it', async () => {
      await mount();
      await keep('  Before the   Elite Four ');
      expect(items()).toHaveLength(1);
      expect(items()[0]!.textContent).toContain('Before the Elite Four');
      expect(root().textContent).toContain('1 of 5 capsules');
      expect($<HTMLInputElement>('input').value).toBe('');
      expect(lastToast().title).toBe('Capsule saved');
      expect(localStorage.getItem(COINS)).toBe(FIVE);
    });

    it('names a copy without a name after its day', async () => {
      await mount();
      await keep();
      expect(items()[0]!.querySelector('strong')!.textContent).toMatch(/^Copy from \d/);
    });

    it('stops at five and says why, without losing the focus', async () => {
      await mount();
      for (let i = 1; i <= 5; i++) await keep(`Copy ${i}`);
      const button = $('.keep-btn');
      expect(button.getAttribute('aria-disabled')).toBe('true');
      expect(button.disabled).toBe(false);
      const reason = root().querySelector(`#${button.getAttribute('aria-describedby')}`);
      expect(reason!.textContent).toContain('All places are full');
      await keep('Sixth');
      expect(items()).toHaveLength(5);
      expect($<HTMLInputElement>('input').value).toBe('Sixth');
    });

    it('holds the steps of an open Adventure that are not written yet', async () => {
      const rpg = TestBed.inject(RpgStore);
      rpg.phase.set('overworld');
      rpg.commit(defaultSave('Red'));
      rpg.game.update((g) => ({ ...g!, money: 4321 }));
      await mount();
      await keep();
      const [capsule] = svc().list()!;
      expect(JSON.stringify(await store().read(capsule!.id))).toContain('4321');
    });

    it('keeps nothing when there is no progress', async () => {
      localStorage.removeItem(COINS);
      await mount();
      await keep();
      expect(items()).toHaveLength(0);
      expect(lastToast().text).toContain('nothing to keep yet');
    });

    it('says so when the storage is full, and keeps the typed name', async () => {
      await mount();
      vi.spyOn(store(), 'add').mockResolvedValue('failed');
      await keep('My copy');
      expect(lastToast()).toMatchObject({
        title: 'The copy was not saved',
        text: 'Browser storage is full or blocked.',
      });
      expect($<HTMLInputElement>('input').value).toBe('My copy');
    });

    it('points to the export where the browser has no IndexedDB', async () => {
      vi.stubGlobal('indexedDB', undefined);
      await mount();
      expect(root().textContent).toContain('This browser can\'t keep capsules. Use "Export save"');
      expect(root().querySelector('form')).toBeNull();
    });

    it('shows what another tab kept once the page is visible again', async () => {
      await mount();
      const other = new CapsuleStore();
      const file = { app: 'pokeverse-arena', format: 2, entries: {} } as never;
      await other.add({ id: 'x', name: 'Other tab', kind: 'mine', createdAt: 1, size: 1 }, file);
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.waitFor(() => expect(svc().list()).toHaveLength(1));
      await settle();
      expect(items()[0]!.textContent).toContain('Other tab');
    });
  });

  describe('deleting', () => {
    it('asks first, then moves the focus to the count', async () => {
      await mount();
      await keep('One');
      ask.mockResolvedValue(false);
      await press($('.delete-btn'));
      expect(items()).toHaveLength(1);
      ask.mockResolvedValue(true);
      $('.delete-btn').focus();
      await press($('.delete-btn'));
      expect(items()).toHaveLength(0);
      expect(localStorage.getItem(COINS)).toBe(FIVE);
      await vi.waitFor(() => expect(document.activeElement).toBe($('.count')));
    });

    it('says which one it is when two copies have the same title', async () => {
      await mount();
      await keep();
      await press($('.back-btn'));
      const [safety, own] = svc().list()!;
      expect(svc().title(safety!)).toBe(svc().title(own!));
      ask.mockResolvedValue(false);

      await press(items()[0]!.querySelector<HTMLElement>('.delete-btn')!);
      const { text, params } = ask.mock.lastCall![0];
      expect(text).toContain('safety copy from {1}');
      expect(params![1]).toBe(svc().when(safety!));
      await press(items()[1]!.querySelector<HTMLElement>('.delete-btn')!);
      expect(ask.mock.lastCall![0].text).toContain('“{0}” ({1})');
      expect(ask.mock.lastCall![0].params).toEqual([svc().title(own!), svc().when(own!)]);

      const described = items().map((li) => {
        const id = li.querySelector('.delete-btn')!.getAttribute('aria-describedby');
        return document.getElementById(id!)!.textContent;
      });
      expect(described[0]).toContain('Safety copy');
      expect(described[1]).not.toContain('Safety copy');
      expect(described[1]).toContain(svc().when(own!));
    });
  });

  describe('saving as a file', () => {
    let files: { blob: Blob; name: string }[];

    beforeEach(() => {
      files = [];
      let blob!: Blob;
      Object.assign(URL, {
        createObjectURL: vi.fn((b: Blob) => {
          blob = b;
          return 'blob:fake';
        }),
        revokeObjectURL: vi.fn(),
      });
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        files.push({ blob, name: this.download });
      });
    });

    it('downloads the kept game, and "Import save" brings it back', async () => {
      await mount();
      await keep('Before the cave');
      localStorage.setItem(COINS, NINE);
      await press($('.file-btn'));
      expect(localStorage.getItem(COINS)).toBe(NINE);
      expect(files).toHaveLength(1);
      const [{ blob, name }] = files as [(typeof files)[0]];
      expect(name).toMatch(/^pokeverse-capsule-\d{4}-\d\d-\d\d-Before-the-cave\.json$/);
      expect(lastToast().title).toBe('Capsule saved as a file');

      await TestBed.inject(SaveDataService).importSave(new File([blob], name));
      expect(reload).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem(COINS)).toBe(FIVE);
    });

    it('says that parts of a capsule are missing', async () => {
      localStorage.setItem(RPG, '{"v":1,"da');
      await mount();
      await keep();
      await press($('.file-btn'));
      expect(files).toHaveLength(1);
      expect(lastToast().text).toContain("Parts of it can't be read");
    });

    it('downloads nothing that could not be imported', async () => {
      await mount();
      await keep();
      const db = await openDB(CAPSULE_DB, 1);
      await db.put('data', { id: svc().list()![0]!.id, file: 'garbage' });
      db.close();
      await press($('.file-btn'));
      expect(files).toHaveLength(0);
      expect(lastToast()).toMatchObject({
        title: 'The file was not saved',
        text: 'This capsule is damaged or was deleted.',
      });
    });
  });

  describe('bringing back', () => {
    /** A capsule with 5 coins, and a game that went on since. */
    async function played(): Promise<void> {
      await mount();
      await keep('Old');
      localStorage.setItem(COINS, NINE);
      localStorage.setItem('pv:spire:meta', '{"v":1,"data":{"runs":3}}');
      localStorage.setItem(VOLUME, '0.9');
    }

    it('puts the old game in place, keeps the settings of today and a safety copy', async () => {
      await played();
      const before = stored();
      await press($('.back-btn'));
      expect(ask.mock.calls.at(-1)![0]).toMatchObject({ danger: true });
      expect(reload).toHaveBeenCalledTimes(1);
      expect(stored()).toEqual({ [COINS]: FIVE, [VOLUME]: '0.9' });

      const [safety, old] = svc().list()!;
      expect(safety).toMatchObject({ kind: 'auto', reason: 'restore' });
      expect(old).toMatchObject({ kind: 'mine', name: 'Old' });
      expect(((await store().read(safety!.id)) as { entries: unknown }).entries).toEqual(before);
      expect(items()[0]!.textContent).toContain('Safety copy');
      expect(root().textContent).toContain('1 of 5 capsules');

      // Changed your mind: the safety copy brings back what was there.
      TestBed.inject(SaveService).unseal();
      await press($('.back-btn'));
      expect(stored()).toEqual(before);
    });

    it('says once after the reload that the game is back', async () => {
      await played();
      await press($('.back-btn'));
      toast.show.mockClear();
      fixture.destroy();
      await mount();
      expect(toast.show).toHaveBeenCalledTimes(1);
      expect(lastToast().title).toBe('Your game is back');
      fixture.destroy();
      await mount();
      expect(toast.show).toHaveBeenCalledTimes(1);
    });

    it('changes nothing without a yes', async () => {
      await played();
      const before = stored();
      ask.mockResolvedValue(false);
      await press($('.back-btn'));
      expect(stored()).toEqual(before);
      expect(items()).toHaveLength(1);
      expect(reload).not.toHaveBeenCalled();
    });

    it('changes nothing when the safety copy cannot be saved', async () => {
      await played();
      const before = stored();
      vi.spyOn(store(), 'add').mockResolvedValue('failed');
      await press($('.back-btn'));
      expect(stored()).toEqual(before);
      expect(reload).not.toHaveBeenCalled();
      expect(lastToast()).toMatchObject({
        title: 'Your game stays as it is',
        text: 'The safety copy could not be saved.',
      });
      expect(TestBed.inject(SaveService).write('arena:coins', 7)).toBe(true);
    });

    it('changes nothing when the last steps of an open Adventure cannot be stored', async () => {
      await played();
      const rpg = TestBed.inject(RpgStore);
      rpg.phase.set('overworld');
      rpg.commit(defaultSave('Red'));
      rpg.game.update((g) => ({ ...g!, money: 4321 }));
      const before = stored();
      const quota = failWrites((key) => key === RPG);
      await press($('.back-btn'));
      expect(stored()).toEqual(before);
      expect(items()).toHaveLength(1);
      expect(reload).not.toHaveBeenCalled();
      expect(lastToast().text).toBe('The safety copy could not be saved.');
      await keep('Too old');
      expect(items()).toHaveLength(1);
      expect(lastToast().title).toBe('The copy was not saved');

      quota.mockRestore();
      await press($('.back-btn'));
      expect(reload).toHaveBeenCalledTimes(1);
      const safety = svc().list()![0]!;
      expect(JSON.stringify(await store().read(safety.id))).toContain('4321');
    });

    it('keeps a team from an old version that does not fit into the save', async () => {
      await played();
      const cache = TestBed.inject(CacheService);
      const team = [{ id: 25, nickname: 'Volt' }];
      vi.spyOn(cache, 'loadState').mockResolvedValue(team);
      const drop = vi.spyOn(cache, 'deleteState').mockResolvedValue();
      const before = stored();
      const quota = failWrites((key) => key === 'pv:team-builder:roster');
      await press($('.back-btn'));
      quota.mockRestore();
      expect(stored()).toEqual(before);
      expect(drop).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();
    });

    it('has the safety copy stored before the first change to the save', async () => {
      await played();
      const real = store().add.bind(store());
      let atCopy: Record<string, string> = {};
      const add = vi.spyOn(store(), 'add').mockImplementation(async (...args) => {
        const result = await real(...args);
        atCopy = Object.fromEntries(
          Object.entries(stored()).filter(([key]) => !key.startsWith('pokeverse:')),
        );
        return result;
      });
      const before = stored();
      await press($('.back-btn'));
      expect(add).toHaveBeenCalled();
      expect(atCopy).toEqual(before);
    });

    it('rolls back when the storage is full, and saving goes on', async () => {
      await played();
      const before = stored();
      let first = true;
      const quota = failWrites((key) => {
        const fail = key === COINS && first;
        if (fail) first = false;
        return fail;
      });
      await press($('.back-btn'));
      quota.mockRestore();
      expect(stored()).toEqual(before);
      expect(reload).not.toHaveBeenCalled();
      expect(lastToast()).toMatchObject({ title: 'Bringing it back did not work' });
      expect(lastToast().text).toContain('kept unchanged');
      expect(TestBed.inject(SaveService).write('arena:coins', 7)).toBe(true);
      expect(sessionStorage.length).toBe(0);
    });

    it('still has the last game in the safety copy when even the roll back fails', async () => {
      await played();
      const before = stored();
      const quota = failWrites((key) => key === COINS);
      await press($('.back-btn'));
      quota.mockRestore();
      expect(lastToast().text).toContain('newest safety copy');
      await press($('.back-btn'));
      expect(localStorage.getItem(COINS)).toBe(before[COINS]);
      expect(localStorage.getItem('pv:spire:meta')).toBe(before['pv:spire:meta']);
    });

    it('does not send the player to a safety copy that was not needed', async () => {
      await played();
      localStorage.removeItem(COINS);
      localStorage.removeItem('pv:spire:meta');
      failWrites((key) => key === COINS || key === VOLUME);
      await press($('.back-btn'));
      expect(reload).not.toHaveBeenCalled();
      expect(lastToast().text).toBe('Browser storage is full or blocked.');
    });

    it('needs no safety copy when there is no progress to lose', async () => {
      await played();
      localStorage.removeItem(COINS);
      localStorage.removeItem('pv:spire:meta');
      await press($('.back-btn'));
      expect(localStorage.getItem(COINS)).toBe(FIVE);
      expect(items()).toHaveLength(1);
    });

    it('drops the oldest safety copy, never the one being brought back', async () => {
      await played();
      for (let i = 0; i < 5; i++) {
        TestBed.inject(SaveService).unseal();
        localStorage.setItem(COINS, `{"v":1,"data":${100 + i}}`);
        const auto = svc()
          .list()!
          .filter((c) => c.kind === 'auto');
        const target = auto.length === 3 ? auto.at(-1)! : svc().list()!.at(-1)!;
        await svc().bringBack(target);
        expect(svc().list()).toContainEqual(target);
      }
      expect(
        svc()
          .list()!
          .filter((c) => c.kind === 'auto'),
      ).toHaveLength(3);
      expect(
        svc()
          .list()!
          .filter((c) => c.kind === 'mine'),
      ).toHaveLength(1);
    });

    it.each([
      ['no data', undefined],
      ['text', 'garbage'],
      ['another app', { app: 'other', format: 2, entries: { [COINS]: FIVE } }],
      ['a newer format', { app: 'pokeverse-arena', format: 99, entries: { [COINS]: FIVE } }],
      ['broken values', { app: 'pokeverse-arena', format: 2, entries: { [COINS]: '{bro' } }],
      [
        'settings only',
        { app: 'pokeverse-arena', format: 2, entries: { [COINS]: 5, [VOLUME]: '0.1' } },
      ],
    ])('leaves the game alone when a capsule is damaged: %s', async (_, file) => {
      await played();
      const before = stored();
      const db = await openDB(CAPSULE_DB, 1);
      const id = svc().list()![0]!.id;
      if (file === undefined) await db.delete('data', id);
      else await db.put('data', { id, file });
      db.close();
      ask.mockClear();
      await press($('.back-btn'));
      expect(ask).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();
      expect(stored()).toEqual(before);
      expect(lastToast().text).toBe('This capsule is damaged or was deleted.');
    });

    it.each([
      ['cut off', '{"v":1,"da'],
      ['from a newer version', '{"v":999,"data":{}}'],
    ])('says before it that a part of the capsule cannot be used: %s', async (_, bad) => {
      localStorage.setItem(RPG, JSON.stringify({ v: 1, data: defaultSave('Blue') }));
      await played();
      const { id } = svc().list()![0]!;
      const file = (await store().read(id)) as { entries: Record<string, string> };
      const db = await openDB(CAPSULE_DB, 1);
      await db.put('data', { id, file: { ...file, entries: { ...file.entries, [RPG]: bad } } });
      db.close();
      const before = stored();
      ask.mockResolvedValue(false);
      await press($('.back-btn'));
      expect(ask.mock.lastCall![0].text).toContain("Parts of this capsule can't be read");
      expect(stored()).toEqual(before);
    });

    it('lets the other tabs write their last steps into the safety copy', async () => {
      await played();
      vi.spyOn(TestBed.inject(SaveService), 'holdOthers').mockImplementation(() => {
        localStorage.setItem(RPG, '{"v":1,"data":"other tab"}');
        return Promise.resolve();
      });
      await press($('.back-btn'));
      const safety = svc().list()![0]!;
      expect(JSON.stringify(await store().read(safety.id))).toContain('other tab');
      expect(localStorage.getItem(RPG)).toBeNull();
    });

    it('lets the other tabs go on when nothing was replaced', async () => {
      await played();
      const release = vi.spyOn(TestBed.inject(SaveService), 'releaseOthers');
      vi.spyOn(store(), 'add').mockResolvedValue('failed');
      await press($('.back-btn'));
      expect(release).toHaveBeenCalledTimes(1);
    });

    it('does not let an open Adventure write itself back during the reload', async () => {
      const old = JSON.stringify({ v: 1, data: defaultSave('Blue') });
      localStorage.setItem(RPG, old);
      await mount();
      await keep('Blue');
      const rpg = TestBed.inject(RpgStore);
      rpg.phase.set('overworld');
      rpg.commit(defaultSave('Red'));
      rpg.game.update((g) => ({ ...g!, money: 4321 }));
      reload.mockImplementation(() => {
        rpg.game.update((g) => ({ ...g!, money: 1 }));
        window.dispatchEvent(new Event('pagehide'));
      });
      await press($('.back-btn'));
      expect(reload).toHaveBeenCalled();
      expect(localStorage.getItem(RPG)).toBe(old);
      const safety = svc().list()![0]!;
      expect(JSON.stringify(await store().read(safety.id))).toContain('4321');
    });
  });
});
