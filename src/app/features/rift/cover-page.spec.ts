import { coverPage } from './cover-page';

describe('coverPage', () => {
  const { style } = document.documentElement;
  let page: HTMLElement;
  beforeEach(() => {
    page = document.createElement('div');
    page.innerHTML = `
      <a class="skip-link"></a><header class="topbar"></header><footer class="footer" inert></footer>
      <button class="to-top"></button><pv-bottom-nav></pv-bottom-nav>
      <pv-install-prompt></pv-install-prompt><pv-toasts></pv-toasts>`;
    document.body.append(page);
    style.overflow = 'clip';
  });
  afterEach(() => {
    page.remove();
    style.overflow = '';
  });
  const inert = () => [...page.children].filter((el) => el.hasAttribute('inert')).length;

  it('takes the bars of the app out of reach and leaves messages alone', () => {
    const uncover = coverPage();
    expect(inert()).toBe(6);
    expect(page.querySelector('pv-toasts')!.hasAttribute('inert')).toBe(false);
    expect(style.overflow).toBe('hidden');
    uncover();
  });

  it('puts everything back as it was, also what was out of reach before', () => {
    coverPage()();
    expect(inert()).toBe(1);
    expect(page.querySelector('.footer')!.hasAttribute('inert')).toBe(true);
    expect(style.overflow).toBe('clip');
  });
});
