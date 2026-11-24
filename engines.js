// Image engines. Each is called straight from the browser with the user's own
// key, so nothing passes through mco.dev. Every function resolves to an image
// data URL, or throws an EngineError whose `kind` the UI turns into a message.

export class EngineError extends Error {
  constructor(kind, detail) {
    super(detail || kind);
    this.kind = kind; // noKey | auth | quota | safety | network | empty | other
  }
}

const MATERIALS = {
  grey: 'wet grey clay',
  terracotta: 'warm terracotta clay',
  stoneware: 'pale white stoneware clay',
};

// The final work comes first; stages 1–3 are edits of it, which keeps the
// subject, pose, camera and lighting the same across all four.
export function promptFor(stage, { subject, material, fromImage }) {
  const clay = MATERIALS[material] ?? MATERIALS.grey;
  const keep = 'Keep exactly the same camera angle, framing, scale in frame, background, turntable or base, and lighting as the reference image.';
  switch (stage) {
    case 4:
      if (fromImage) {
        return `Create a finished, highly detailed masterpiece sculpture in ${clay}, based on this reference image. Interpret the subject of the image as a hand-modelled clay sculpture${subject ? ` (${subject})` : ''}. Intricate textures, lifelike detail, sound proportions. The clay looks fresh and malleable, with subtle tool marks. The sculpture stands on a simple wooden modelling stand against a plain, softly lit warm-grey studio backdrop. Photorealistic studio photography, three-quarter view, soft directional light.`;
      }
      return `A finished, highly detailed masterpiece sculpture in ${clay} of ${subject}. Hand-modelled, intricate textures, lifelike detail, sound proportions. The clay looks fresh and malleable, with subtle tool marks. The sculpture stands on a simple wooden modelling stand against a plain, softly lit warm-grey studio backdrop. Photorealistic studio photography, three-quarter view, soft directional light.`;
    case 1:
      return `Transform this photo of a finished clay sculpture into the very first stage of its making: a single, smooth, amorphous lump of the same ${clay}. It has roughly the volume and overall silhouette of the subject but ABSOLUTELY NO internal detail: no face, no separated limbs, no texture, no features. Like a smooth potato or river stone in the vague shape of the subject, with a few broad hand-pressed planes. ${keep}`;
    case 2:
      return `Transform this photo of a finished clay sculpture into the blocking-out stage: the subject is built from distinct, crude geometric masses of the same ${clay} (spheres, cylinders, slabs, blocks) pressed together. The pose, gesture, configuration and orientation match the finished work, but every form is simple and faceted. NO fine detail, NO eyes, NO hair or fur texture. It reads as a low-resolution structural study. ${keep}`;
    case 3:
      return `Transform this photo of a finished clay sculpture into a work-in-progress stage: the blocks have been joined and smoothed, and the main anatomy and forms are established. Details are only beginning to emerge: features are faintly marked or sketched in. The surface is rough, with rake and loop-tool marks, thumb prints and small pellets of the same ${clay}. An expressive, unfinished bozzetto. ${keep}`;
    default:
      throw new Error(`No stage ${stage}`);
  }
}

// ---------- OpenAI: GPT Image ----------

const OPENAI_MODEL = 'gpt-image-2.6-sunburst';

async function openai({ key, prompt, image, quality, signal }) {
  let res;
  try {
    if (image) {
      const form = new FormData();
      form.append('model', OPENAI_MODEL);
      form.append('prompt', prompt);
      form.append('image[]', dataUrlToBlob(image), 'reference.png');
      form.append('size', '1024x1024');
      form.append('quality', quality);
      form.append('output_format', 'jpeg');
      form.append('output_compression', '90');
      res = await fetch('https://api.openai.com/v1/images/edits', {
        method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal,
      });
    } else {
      res = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: OPENAI_MODEL, prompt, size: '1024x1024', quality,
          output_format: 'jpeg', output_compression: 90,
        }),
        signal,
      });
    }
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new EngineError('network', err.message);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body.error?.message ?? `HTTP ${res.status}`;
    const code = body.error?.code ?? '';
    if (res.status === 401) throw new EngineError('auth', msg);
    if (res.status === 429 || code === 'insufficient_quota' || code === 'billing_hard_limit_reached') throw new EngineError('quota', msg);
    if (code === 'moderation_blocked' || /safety|moderation/i.test(msg)) throw new EngineError('safety', msg);
    throw new EngineError('other', msg);
  }
  const b64 = body.data?.[0]?.b64_json;
  if (!b64) throw new EngineError('empty');
  return `data:image/${body.output_format === 'png' ? 'png' : 'jpeg'};base64,${b64}`;
}

// ---------- Google: Gemini 3 Pro Image ----------

const GEMINI_MODEL = 'gemini-3-pro-image-preview';

async function gemini({ key, prompt, image, quality, signal }) {
  const parts = [];
  if (image) {
    const [, mimeType, data] = image.match(/^data:([^;]+);base64,(.*)$/s) ?? [];
    parts.push({ inlineData: { mimeType, data } });
  }
  parts.push({ text: prompt });
  let res;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          responseModalities: ['IMAGE'],
          imageConfig: { aspectRatio: '1:1', imageSize: quality === 'high' ? '2K' : '1K' },
        },
      }),
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new EngineError('network', err.message);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body.error?.message ?? `HTTP ${res.status}`;
    if (res.status === 400 && /api key/i.test(msg)) throw new EngineError('auth', msg);
    if (res.status === 401 || res.status === 403) throw new EngineError('auth', msg);
    if (res.status === 429) throw new EngineError('quota', msg);
    throw new EngineError('other', msg);
  }
  const cand = body.candidates?.[0];
  const img = cand?.content?.parts?.find((p) => p.inlineData)?.inlineData;
  if (!img) {
    if (body.promptFeedback?.blockReason || /SAFETY|PROHIBITED/.test(cand?.finishReason ?? '')) throw new EngineError('safety');
    throw new EngineError('empty');
  }
  return `data:${img.mimeType ?? 'image/png'};base64,${img.data}`;
}

// ---------- Demo: no network, for trying the UI (?demo) ----------

async function demo({ prompt, stage, signal }) {
  await new Promise((resolve, reject) => {
    const t = setTimeout(resolve, 900 + Math.random() * 1400);
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')); });
  });
  const c = new OffscreenCanvas(768, 768);
  const g = c.getContext('2d');
  const bg = g.createRadialGradient(384, 300, 60, 384, 384, 560);
  bg.addColorStop(0, '#e9e4dc'); bg.addColorStop(1, '#a39b90');
  g.fillStyle = bg; g.fillRect(0, 0, 768, 768);
  g.fillStyle = '#6f5f50'; g.fillRect(250, 600, 268, 40);
  const clay = g.createRadialGradient(330, 320, 20, 384, 420, 260);
  clay.addColorStop(0, '#b9b2a8'); clay.addColorStop(1, '#5f5a54');
  g.fillStyle = clay;
  const blobs = { 1: 1, 2: 5, 3: 9, 4: 14 }[stage];
  let seed = [...prompt].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
  g.beginPath(); g.ellipse(384, 430, 150, 175, 0, 0, Math.PI * 2); g.fill();
  for (let i = 1; i < blobs; i++) {
    g.beginPath();
    g.ellipse(270 + rnd() * 230, 260 + rnd() * 300, 30 + rnd() * 70 / (stage / 2), 30 + rnd() * 60 / (stage / 2), rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
  const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
  return blobToDataUrl(blob);
}

export const ENGINES = {
  openai: { name: 'GPT Image 2.6 Sunburst', run: openai, keyUrl: 'https://platform.openai.com/api-keys' },
  gemini: { name: 'Gemini 3 Pro Image', run: gemini, keyUrl: 'https://aistudio.google.com/apikey' },
  demo: { name: 'démo / demo', run: demo, keyUrl: '' },
};

// ---------- helpers ----------

export function dataUrlToBlob(url) {
  const [, mime, b64] = url.match(/^data:([^;]+);base64,(.*)$/s);
  const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
  return new Blob([bytes], { type: mime });
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

// Shrink a user's reference image so uploads stay small (long edge ≤ 1536px),
// and turn anything the browser can draw (HEIC on Safari, WebP, GIF) into PNG.
export async function normaliseImage(blob) {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, 1536 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const c = new OffscreenCanvas(w, h);
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return blobToDataUrl(await c.convertToBlob({ type: 'image/png' }));
}
