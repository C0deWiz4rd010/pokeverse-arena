import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { german } from '../../../../testing/german';
import { ROOMS, ROOMS_PER_ZONE, buildMap } from '../../../game/rift/map';
import { driveControls } from '../../rpg/ui/pad-navigation';
import { OptionsMenu } from '../options/options-menu';
import { RiftHelpComponent } from './help-page';

describe('The help of Rift Hunter', () => {
  let fixture: ComponentFixture<RiftHelpComponent>;
  let el: HTMLElement;

  beforeEach(() => TestBed.configureTestingModule({ providers: [OptionsMenu] }));
  afterEach(() => {
    fixture.destroy();
    localStorage.clear();
  });

  function show(tutorial: (() => void) | null = null): void {
    TestBed.inject(OptionsMenu).tutorial = () => tutorial;
    fixture = TestBed.createComponent(RiftHelpComponent);
    el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    fixture.detectChanges();
  }
  const text = () => el.textContent.replace(/\s+/g, ' ');

  it('tells what is true', () => {
    show();
    expect(ROOMS).toBe(15);
    expect(text()).toContain(`through ${ROOMS} rooms`);
    expect(ROOMS_PER_ZONE).toBe(5);
    expect(buildMap('a').families).toHaveLength(4);
    expect(text()).toContain('cannot be played with a screen reader');
    expect(text()).toContain('You spend them in the Rift Camp');
    expect(text()).toContain('yours as soon as the run is over');
    expect(text()).toContain('After your first run you get to the camp');
    for (const way of ['WASD or arrow keys', 'Left stick or d-pad', 'Button with the wind']) {
      expect(text()).toContain(way);
    }
  });

  it('begins the tutorial where that is possible, and else says where', () => {
    const begin = vi.fn();
    show(begin);
    el.querySelector<HTMLElement>('.tutorial button')!.click();
    expect(begin).toHaveBeenCalledTimes(1);
    fixture.destroy();
    show();
    expect(el.querySelector('.tutorial button')).toBeNull();
    expect(text()).toContain('from the help on the start page');
  });

  it('can be read to its end with a gamepad', () => {
    show();
    const still = { up: false, down: false, left: false, right: false, run: false };
    const none = { ...still, aPressed: false, bPressed: false, nav: null };
    const parts = [...el.querySelectorAll('details')];
    expect(parts.map((one) => one.open)).toEqual(parts.map((_, n) => n === 0));
    driveControls(el, { ...none, nav: 'down' });
    for (const part of parts) {
      expect(document.activeElement).toBe(part.querySelector('summary'));
      if (!part.open) driveControls(el, { ...none, aPressed: true });
      expect(part.open).toBe(true);
      driveControls(el, { ...none, nav: 'down' });
    }
    const close = vi.spyOn(TestBed.inject(OptionsMenu), 'close');
    driveControls(el, { ...none, bPressed: true });
    expect(close).toHaveBeenCalled();
  });

  it('speaks German, every word that comes from code', async () => {
    await german();
    show(() => undefined);
    expect(text()).toContain('So läuft ein Lauf ab');
    expect(text()).not.toMatch(/\b(the|you|your|run|and|with|Walk|Dodge)\b/);
  });
});
