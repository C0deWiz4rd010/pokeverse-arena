import type { PadState } from '../../../core/input/gamepad';
import { InputHub } from '../../../core/input/input-hub';
import { PadRouter } from './pad-router';
import { PAD_START } from './rift-input';

describe('PadRouter', () => {
  let menu: HTMLElement | null;
  let log: string[];
  let stop: () => void;
  let router: PadRouter;

  beforeEach(() => {
    menu = null;
    log = [];
    const hub = new InputHub(() => menu !== null);
    stop = hub.push({
      level: 'overworld',
      press: () => true,
      pad: (state) => {
        if (state) log.push('game');
        return !!state;
      },
    });
    router = new PadRouter(hub, { menu: () => menu, goOn: () => log.push('go on') });
  });
  afterEach(() => {
    stop();
    menu?.remove();
  });

  const frame = (state: Partial<PadState> = {}) =>
    router.frame({
      up: false,
      down: false,
      left: false,
      right: false,
      run: false,
      aPressed: false,
      bPressed: false,
      nav: null,
      held: 0,
      ...state,
    });
  const openMenu = () => {
    menu = document.createElement('div');
    for (const name of ['first', 'second']) {
      const button = document.createElement('button');
      button.textContent = name;
      button.addEventListener('click', () => log.push(name));
      menu.append(button);
    }
    document.body.append(menu);
    menu.querySelector('button')!.focus();
  };

  it('steers the game while there is no menu', () => {
    frame();
    router.frame(null);
    expect(log).toEqual(['game']);
  });

  it('moves the focus in the menu, presses with A and goes on with B', () => {
    openMenu();
    frame({ nav: 'down' });
    expect(document.activeElement!.textContent).toBe('second');
    frame({ aPressed: true });
    frame({ bPressed: true });
    expect(log).toEqual(['second', 'go on']);
  });

  it('closes the menu with Start, but not with the press that opened it', () => {
    frame({ held: PAD_START });
    openMenu();
    frame({ held: PAD_START });
    expect(log).toEqual(['game']);
    frame();
    frame({ held: PAD_START });
    frame({ held: PAD_START });
    expect(log).toEqual(['game', 'go on']);
  });
});
