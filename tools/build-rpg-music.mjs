/**
 * Turns the Ninja Adventure music (CC0, large Ogg Vorbis files) into small Ogg Opus loops under
 * public/rpg/music/. Needs only Playwright's Chromium: Web Audio decodes, WebCodecs encodes, and
 * the few Ogg pages are written here. Pre-skip and the last granule position trim the encoder's
 * padding exactly, so a looped AudioBufferSourceNode has no gap.
 *
 *   PW_CHANNEL=chrome node tools/build-rpg-music.mjs "<pack>/Audio/Musics" [key …]
 */
import { readFile, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { openBrowser } from './lib/browser.mjs';

const OUT = 'public/rpg/music';
const KBPS = 48;
/** Mean level all tracks are brought to, so switching areas does not jump in loudness. */
const TARGET_RMS = 0.09;

/**
 * key (used by the game) → file in the pack. `title` is missing on purpose: it is not from the pack
 * (see public/rpg/LICENSE.md), and running this script must not overwrite it.
 */
const TRACKS = {
  town: '4 - Village.ogg',
  route: '23 - Road.ogg',
  cave: '2 - The Cave.ogg',
  mist: '26 - Lost Village.ogg',
  summit: '19 - Ascension.ogg',
  elite: '24 - Final Area.ogg',
  depths: '21 - Dungeon.ogg',
  camp: '9 - Quiet.ogg',
  battle: '17 - Fight.ogg',
  boss: '34  - Fight.ogg',
  sad: '7 - Sad Theme.ogg',
};

const [dir, ...only] = process.argv.slice(2);
if (!dir) {
  console.error('usage: node tools/build-rpg-music.mjs <dir with the pack music> [key …]');
  process.exit(2);
}

/* ---------------------------------------------------------------- Ogg writer */

const CRC = Array.from({ length: 256 }, (_, i) => {
  let r = i << 24;
  for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
  return r >>> 0;
});
function crc(buf) {
  let c = 0;
  for (const b of buf) c = ((c << 8) ^ CRC[((c >>> 24) ^ b) & 255]) >>> 0;
  return c;
}
function page(packets, { granule, seq, first = false, last = false }) {
  const lacing = packets.flatMap((p) => [
    ...Array(Math.floor(p.length / 255)).fill(255),
    p.length % 255,
  ]);
  const head = Buffer.alloc(27 + lacing.length);
  head.write('OggS', 0, 'latin1');
  head[5] = (first ? 2 : 0) | (last ? 4 : 0);
  head.writeBigInt64LE(BigInt(granule), 6);
  head.writeUInt32LE(0x70766d31, 14); // any fixed stream serial
  head.writeUInt32LE(seq, 18);
  head[26] = lacing.length;
  Buffer.from(lacing).copy(head, 27);
  const out = Buffer.concat([head, ...packets]);
  out.writeUInt32LE(crc(out), 22);
  return out;
}
function oggOpus({ head, packets, samples }) {
  const preSkip = head.readUInt16LE(10);
  const vendor = Buffer.from('pokeverse');
  const tags = Buffer.concat([Buffer.from('OpusTags'), Buffer.alloc(4), vendor, Buffer.alloc(4)]);
  tags.writeUInt32LE(vendor.length, 8);
  const pages = [
    page([head], { granule: 0, seq: 0, first: true }),
    page([tags], { granule: 0, seq: 1 }),
  ];
  let batch = [];
  let size = 0;
  let done = 0;
  packets.forEach((p, i) => {
    batch.push(p.data);
    size += Math.floor(p.data.length / 255) + 1;
    done += p.frames;
    const end = i === packets.length - 1;
    if (end || size > 200) {
      const granule = end ? Math.min(done, preSkip + samples) : done;
      pages.push(page(batch, { granule, seq: pages.length, last: end }));
      batch = [];
      size = 0;
    }
  });
  return Buffer.concat(pages);
}

/* ------------------------------------------------------------- in the browser */

async function encode({ url, kbps, target }) {
  const bytes = await (await fetch(url)).arrayBuffer();
  const audio = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes);
  const n = audio.length;
  const ch = [0, 1].map((c) =>
    audio.getChannelData(Math.min(c, audio.numberOfChannels - 1)).slice(),
  );
  let sum = 0;
  let peak = 0;
  for (const c of ch)
    for (const v of c) {
      sum += v * v;
      peak = Math.max(peak, Math.abs(v));
    }
  const gain = Math.min(target / Math.sqrt(sum / (2 * n)), 0.95 / peak);
  for (const c of ch) for (let i = 0; i < n; i++) c[i] *= gain;

  const b64 = (u8) => {
    let s = '';
    for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192));
    return btoa(s);
  };
  const packets = [];
  let head = null;
  const enc = new AudioEncoder({
    output: (chunk, meta) => {
      const u8 = new Uint8Array(chunk.byteLength);
      chunk.copyTo(u8);
      packets.push({ data: b64(u8), frames: Math.round((chunk.duration * 48) / 1000) });
      const d = meta?.decoderConfig?.description;
      if (d) head = b64(new Uint8Array(d.buffer ?? d));
    },
    error: (e) => {
      throw e;
    },
  });
  enc.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: kbps * 1000 });
  // The loop's own beginning follows its end, so the pre-skip delay is filled with real sound.
  const pad = 4800;
  const step = 48000;
  for (let at = 0; at < n + pad; at += step) {
    const len = Math.min(step, n + pad - at);
    const data = new Float32Array(len * 2);
    for (let c = 0; c < 2; c++)
      for (let i = 0; i < len; i++) data[c * len + i] = ch[c][(at + i) % n];
    enc.encode(
      new AudioData({
        format: 'f32-planar',
        sampleRate: 48000,
        numberOfFrames: len,
        numberOfChannels: 2,
        timestamp: Math.round((at / 48000) * 1e6),
        data,
      }),
    );
  }
  await enc.flush();
  return { packets, head, samples: n, gain };
}

/** Decoded length of the finished file — must equal the source for a seamless loop. */
async function decodedLength(url) {
  const bytes = await (await fetch(url)).arrayBuffer();
  return (await new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes)).length;
}

const server = createServer(async (req, res) => {
  const name = decodeURIComponent(req.url.slice(1));
  if (!name) return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html>');
  const [kind, key] = name.split('/');
  if (!TRACKS[key]) return res.writeHead(404).end(); // favicon.ico
  const file = kind === 'src' ? path.join(dir, TRACKS[key]) : path.join(OUT, `${key}.opus`);
  res.end(await readFile(file));
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await openBrowser();
const tab = await browser.newPage();
await tab.goto(base);
let total = 0;
for (const key of only.length ? only : Object.keys(TRACKS)) {
  const r = await tab.evaluate(encode, {
    url: `${base}src/${key}`,
    kbps: KBPS,
    target: TARGET_RMS,
  });
  const unb64 = (s) => Buffer.from(s, 'base64');
  const file = oggOpus({
    head: unb64(r.head),
    packets: r.packets.map((p) => ({ data: unb64(p.data), frames: p.frames })),
    samples: r.samples,
  });
  await writeFile(path.join(OUT, `${key}.opus`), file);
  const got = await tab.evaluate(decodedLength, `${base}out/${key}`);
  const { size } = await stat(path.join(OUT, `${key}.opus`));
  total += size;
  console.log(
    `${got === r.samples ? '✔' : '✘'} ${key.padEnd(8)} ${(r.samples / 48000).toFixed(1)} s, ${Math.round(size / 1024)} kB, gain ${r.gain.toFixed(2)}${got === r.samples ? '' : `, decoded ${got - r.samples} samples off`}`,
  );
}
console.log(`total ${(total / 1024 / 1024).toFixed(2)} MB`);
await browser.close();
server.close();
