/**
 * Frame-time probe for Rift Hunter: the budget of docs/rift-contract.md, section 9.
 *
 *   npm run build && PW_CHANNEL=chrome node tools/with-dist.mjs tools/perf-rift.mjs
 *
 * A phone screen (375 x 812, 3x pixels) with the CPU throttled (default 4x), 80 foes and full
 * pools of areas and shots. Walks and dodges for ten seconds per zone and prints one line of JSON
 * per zone. `ok` needs the budget *and* the full picture: `quality` is the lowest one in the measured
 * time, 0 means that nothing was left out to save time. Exit code 1 when a zone is not ok. The
 * numbers count only with a real GPU and a quiet computer, so the name of the GPU and the load of
 * all cores (`cpuLoadPct`, this measurement included) are printed too.
 *
 * Env: SHOTS_BASE, PERF_THROTTLE, PERF_DPR, PERF_SECONDS, PERF_ZONES ("0,1,2"), PW_CHANNEL.
 */
import { cpus } from 'node:os';
import { chromium } from 'playwright';

const BASE = process.env.SHOTS_BASE ?? 'http://localhost:4300';
const THROTTLE = Number(process.env.PERF_THROTTLE ?? 4);
const DPR = Number(process.env.PERF_DPR ?? 3);
const SECONDS = Number(process.env.PERF_SECONDS ?? 10);
const ZONES = (process.env.PERF_ZONES ?? '0,1,2').split(',');
const BUDGET = { simMs: 1.5, fps: 58, p95: 20 };

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
const ctx = await browser.newContext({
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: DPR,
  locale: 'en-US',
});

/** Busy and total time of all cores since the computer started. */
function cpuTimes() {
  let busy = 0;
  let total = 0;
  for (const { times } of cpus()) {
    const sum = Object.values(times).reduce((a, b) => a + b, 0);
    total += sum;
    busy += sum - times.idle;
  }
  return { busy, total };
}

/** Everything measured in one zone, with the start of the page left out. */
async function probe(zone) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`${BASE}/#/rift?probe=1&zone=${zone}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.riftStats?.report().frames > 0, null, {
    timeout: 60_000,
  });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  const ways = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'];
  /** Walks a square and dodges at every corner. */
  const walk = async (seconds) => {
    const end = Date.now() + seconds * 1000;
    for (let i = 0; Date.now() < end; i++) {
      await page.keyboard.down(ways[i % 4]);
      await page.keyboard.press('Space');
      await page.waitForTimeout(700);
      await page.keyboard.up(ways[i % 4]);
    }
  };
  // The engine compiles the code while it runs; players only notice that once.
  await walk(4);
  await page.evaluate(() => {
    window.__times = [];
    let last = performance.now();
    const frame = (now) => {
      window.__times.push(now - last);
      last = now;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    // The view may give the full picture back later, so the lowest quality counts, not the last.
    const canvas = document.querySelector('pv-rift canvas');
    const note = () => {
      window.__quality = Math.max(window.__quality ?? 0, Number(canvas.dataset.quality ?? 0));
    };
    note();
    new window.MutationObserver(note).observe(canvas, { attributeFilter: ['data-quality'] });
    window.riftStats.reset();
  });
  const before = cpuTimes();
  await walk(SECONDS);
  const after = cpuTimes();
  const measured = await page.evaluate(() => {
    const canvas = document.querySelector('pv-rift canvas');
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return {
      times: window.__times.slice(1),
      ...window.riftStats.report(),
      quality: window.__quality,
      pixels: `${canvas.width}x${canvas.height}`,
      gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown',
    };
  });
  await page.close();
  const cpuLoadPct = (100 * (after.busy - before.busy)) / (after.total - before.total);
  return { ...measured, cpuLoadPct };
}

let missed = false;
for (const zone of ZONES) {
  const m = await probe(zone);
  const times = m.times.sort((a, b) => a - b);
  const at = (part) => times[Math.min(times.length - 1, Math.floor(times.length * part))];
  const mean = times.reduce((sum, ms) => sum + ms, 0) / times.length;
  const inBudget =
    m.simMsPerTick <= BUDGET.simMs && 1000 / mean >= BUDGET.fps && at(0.95) <= BUDGET.p95;
  // A picture with something left out is no proof that the whole one is fast enough.
  const ok = inBudget && m.quality === 0;
  if (!ok) missed = true;
  console.log(
    JSON.stringify({
      zone: Number(zone),
      ok,
      inBudget,
      avgFps: +(1000 / mean).toFixed(1),
      p50: +at(0.5).toFixed(1),
      p95: +at(0.95).toFixed(1),
      p99: +at(0.99).toFixed(1),
      simMsPerTick: +m.simMsPerTick.toFixed(3),
      drawMsPerFrame: +m.drawMsPerFrame.toFixed(2),
      frames: times.length,
      ticks: m.ticks,
      quality: m.quality,
      pixels: m.pixels,
      throttle: THROTTLE,
      cpuLoadPct: Math.round(m.cpuLoadPct),
      gpu: m.gpu,
    }),
  );
}
await browser.close();
process.exit(missed ? 1 : 0);
