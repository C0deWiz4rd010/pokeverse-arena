import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OverlayService } from './overlay.service';

/**
 * Page shape mirroring the app shell:
 *   body > root > [header, main > [list, panelA], toasts(keep-live), palette-host > panelB]
 */
function page() {
  document.body.innerHTML = `
    <div id="root">
      <header id="header"></header>
      <main id="main"><div id="list"></div><div id="panelA"></div></main>
      <div id="toasts" data-keep-live></div>
      <div id="palette-host"><div id="panelB"></div></div>
      <div id="already" inert></div>
    </div>`;
  const $ = (id: string) => document.getElementById(id) as HTMLElement;
  return { $ };
}

describe('OverlayService', () => {
  let svc: OverlayService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    svc = TestBed.inject(OverlayService);
  });
  afterEach(() => {
    document.body.innerHTML = '';
    document.body.style.overflow = '';
  });

  it('makes everything outside a single overlay inert and locks scrolling', () => {
    const { $ } = page();
    const ref = svc.open($('panelA'));
    expect($('header').hasAttribute('inert')).toBe(true);
    expect($('list').hasAttribute('inert')).toBe(true);
    expect($('palette-host').hasAttribute('inert')).toBe(true);
    expect($('panelA').hasAttribute('inert')).toBe(false);
    expect($('main').hasAttribute('inert')).toBe(false);
    expect(document.body.style.overflow).toBe('hidden');
    expect(svc.depth()).toBe(1);
    expect(ref.isTop()).toBe(true);

    ref.release();
    expect($('header').hasAttribute('inert')).toBe(false);
    expect($('palette-host').hasAttribute('inert')).toBe(false);
    expect(document.body.style.overflow).toBe('');
    expect(svc.anyOpen()).toBe(false);
  });

  it('never inerts keep-live regions (toasts) and leaves foreign inert alone', () => {
    const { $ } = page();
    const ref = svc.open($('panelA'));
    expect($('toasts').hasAttribute('inert')).toBe(false);
    ref.release();
    // was inert before any overlay opened, so it must stay inert
    expect($('already').hasAttribute('inert')).toBe(true);
  });

  it('only the top overlay holds the page inert, so a second overlay stays usable', () => {
    const { $ } = page();
    const a = svc.open($('panelA'));
    const b = svc.open($('panelB'));
    // B's subtree was inert under A — now live again, and A's subtree is inert
    expect($('palette-host').hasAttribute('inert')).toBe(false);
    expect($('main').hasAttribute('inert')).toBe(true);
    expect(a.isTop()).toBe(false);
    expect(b.isTop()).toBe(true);
    expect(svc.isInTop($('panelB'))).toBe(true);
    expect(svc.isInTop($('panelA'))).toBe(false);
    expect(svc.depth()).toBe(2);

    // closing the top hands the page back to A
    b.release();
    expect($('main').hasAttribute('inert')).toBe(false);
    expect($('palette-host').hasAttribute('inert')).toBe(true);
    expect(a.isTop()).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');

    a.release();
    expect($('palette-host').hasAttribute('inert')).toBe(false);
    expect(document.body.style.overflow).toBe('');
  });

  it('releasing a lower layer first keeps the top layer in charge', () => {
    const { $ } = page();
    const a = svc.open($('panelA'));
    const b = svc.open($('panelB'));
    a.release();
    expect(b.isTop()).toBe(true);
    expect($('main').hasAttribute('inert')).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');
    b.release();
    expect($('main').hasAttribute('inert')).toBe(false);
    expect(document.body.style.overflow).toBe('');
  });

  it('ignores a double release', () => {
    const { $ } = page();
    const a = svc.open($('panelA'));
    a.release();
    a.release();
    expect(svc.depth()).toBe(0);
    expect(document.body.style.overflow).toBe('');
  });

  it('restores a pre-existing body overflow style', () => {
    const { $ } = page();
    document.body.style.overflow = 'auto';
    const a = svc.open($('panelA'));
    expect(document.body.style.overflow).toBe('hidden');
    a.release();
    expect(document.body.style.overflow).toBe('auto');
  });
});
