/** What the browser reports while the checks look at the app, and what of it is not the app's doing. */

/** Too many requests, and a server that is down for the moment. */
const OUTAGE = /responded with a status of (?:429|5\d\d)\b/;

/**
 * Collects the errors of a page in `report(text)`. Another host that is down for a moment is only
 * counted: pictures come from GitHub, which sometimes answers 503 to a CI machine, and the app has a
 * stand-in for them. A wrong address (404) counts wherever it leads, and so does everything of our own.
 */
export function watchErrors(page, base, report) {
  const own = new URL(base).origin;
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const { url } = message.location();
    const text = message.text();
    if (OUTAGE.test(text) && URL.canParse(url) && new URL(url).origin !== own) {
      const { host } = new URL(url);
      outages.set(host, (outages.get(host) ?? 0) + 1);
    } else report(url && !url.startsWith(own) ? `${text} ${url}` : text);
  });
  page.on('pageerror', (error) => report(`PAGEERROR ${error.message}`));
}

const outages = new Map();

/** One line for every host that was down. */
export function logOutages() {
  for (const [host, times] of outages) console.log(`⚠ ${host} was down for ${times} request(s)`);
}
