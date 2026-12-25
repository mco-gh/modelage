const { expect } = require('@playwright/test');
const zlib = require('zlib');

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };

/** A small picture in one color. */
function picture(red, green, blue, size = 32) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), head = Buffer.alloc(4), tail = Buffer.alloc(4);
    head.writeUInt32BE(data.length); tail.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([head, body, tail]);
  };
  const shape = Buffer.alloc(13);
  shape.writeUInt32BE(size, 0); shape.writeUInt32BE(size, 4); shape.set([8, 2], 8);
  const row = Buffer.concat([Buffer.from([0]), ...Array(size).fill(Buffer.from([red, green, blue]))]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', shape),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(size).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}

// Each stage gets its own color, so a test can tell which picture is where.
const STAGES = ['First mass', 'Structure', 'Emergence', 'Finished work'];
const PICTURES = [picture(90, 60, 40), picture(120, 80, 60), picture(150, 110, 80), picture(200, 160, 130)].map((png) => png.toString('base64'));
const stageOf = (prompt) => (/very first stage/.test(prompt) ? 1 : /blocking-out stage/.test(prompt) ? 2 : /work-in-progress stage/.test(prompt) ? 3 : 4);

/**
 * Stands in for OpenAI and Google. `fail(stage)` can return an answer such as
 * { status: 401 } instead of a picture. Returns the list of requests made.
 */
async function fakeStudio(page, fail = () => null) {
  const asked = [];
  await page.route(/^https:\/\/(api\.openai\.com|generativelanguage\.googleapis\.com)\//, (route) => {
    const request = route.request(), google = request.url().includes('google');
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const body = request.postDataBuffer().toString('latin1'), stage = stageOf(body);
    asked.push({ stage, body, google, edit: request.url().endsWith('/edits'), key: request.headers()['x-goog-api-key'] ?? request.headers().authorization });
    const no = fail(stage, asked.length);
    if (no) return route.fulfill({ headers: CORS, json: { error: { message: 'No' } }, ...no });
    const data = PICTURES[stage - 1];
    return route.fulfill({ headers: CORS, json: google
      ? { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data } }] } }] }
      : { output_format: 'png', data: [{ b64_json: data }] } });
  });
  return asked;
}

/** Open the app in English, with an OpenAI key already saved. */
async function openApp(page, { key = 'sk-test', lang = 'en' } = {}) {
  await page.addInitScript(([key, lang]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    if (key) localStorage.setItem('modelage:key-openai', key);
    if (lang) localStorage.setItem('modelage:lang', lang);
  }, [key, lang]);
  await page.goto('/');
}

const button = (page, name) => page.getByRole('button', { name, exact: true });

async function sculpt(page, subject) {
  await page.getByLabel('Your sculpture').fill(subject);
  await button(page, 'Sculpt').click();
}

/** The picture of a finished stage, as shown under "The four stages". */
const stage = (page, title) => page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
async function expectAllDone(page, titles = STAGES) {
  for (const [i, title] of titles.entries()) {
    await expect(stage(page, title).getByRole('img', { name: title })).toHaveAttribute('src', `data:image/png;base64,${PICTURES[i]}`);
  }
}

module.exports = { STAGES, PICTURES, picture, fakeStudio, openApp, button, sculpt, stage, expectAllDone };
