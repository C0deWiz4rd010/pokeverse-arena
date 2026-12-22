import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { buildBackup } from './app/core/storage/backup';
import { reloadThroughNewestWorker } from './app/core/update/newest-worker';
import { APP_VERSION } from './app/core/version';

const TEXT = {
  en: {
    message:
      'PokéVerse Arena could not start. Your saves are untouched — reload to try again, and download a backup if the problem persists.',
    reload: 'Reload',
    backup: 'Download backup',
  },
  de: {
    message:
      'PokéVerse Arena konnte nicht starten. Deine Spielstände sind unverändert – lade neu, und lade ein Backup herunter, falls das Problem bleibt.',
    reload: 'Neu laden',
    backup: 'Backup herunterladen',
  },
} as const;

function startLocale(): keyof typeof TEXT {
  try {
    const stored = localStorage.getItem('pv:locale');
    if (stored === 'de' || stored === 'en') return stored;
  } catch {
    /* storage blocked */
  }
  return navigator.language.toLowerCase().startsWith('de') ? 'de' : 'en';
}

function downloadBackup(): void {
  try {
    const blob = new Blob([JSON.stringify(buildBackup(localStorage, APP_VERSION))], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pokeverse-save-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch {
    /* nothing readable to save */
  }
}

/**
 * Last-resort screen when Angular cannot boot. Built with plain DOM (no app code may work).
 * It never suggests clearing site data — that would delete every save — but offers a backup
 * download instead.
 */
function showStartError(): void {
  const t = TEXT[startLocale()];
  const root = document.querySelector('app-root') ?? document.body;
  const box = document.createElement('div');
  box.setAttribute('role', 'alert');
  box.style.cssText =
    'padding:2rem 1rem;max-width:32rem;margin:10vh auto;font:16px/1.5 system-ui,sans-serif;text-align:center;color:#e8ecf4';
  const p = document.createElement('p');
  p.textContent = t.message;
  const actions = document.createElement('div');
  actions.style.cssText =
    'display:flex;gap:.75rem;justify-content:center;flex-wrap:wrap;margin-top:1rem';
  const button = (label: string, onClick: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText =
      'min-height:44px;padding:.6rem 1.1rem;border-radius:10px;border:1px solid #6ce0ff;background:#14132e;color:#e8ecf4;font:inherit;cursor:pointer';
    b.addEventListener('click', onClick);
    return b;
  };
  actions.append(
    button(
      t.reload,
      () => void reloadThroughNewestWorker(navigator.serviceWorker, () => location.reload()),
    ),
    button(t.backup, downloadBackup),
  );
  box.append(p, actions);
  root.replaceChildren(box);
}

bootstrapApplication(App, appConfig).catch((err: unknown) => {
  console.error(err);
  showStartError();
});

// Register the PWA service worker outside the local dev server so HMR stays
// untouched while production (e.g. GitHub Pages) gains offline support.
if ('serviceWorker' in navigator) {
  const host = location.hostname;
  const isLocalDev = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  if (!isLocalDev) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => undefined);
    });
  }
}
