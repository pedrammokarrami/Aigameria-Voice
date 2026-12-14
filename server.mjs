// Aigameria Voice — the words that are said, written by the AI Studio model.
//
// One route: `POST /api/v1/voice` with the recording as the body, and `?lang=fa`
// naming the language it was said in. The recording goes to Google AI Studio's
// Gemini, which writes exactly what is heard in it, in that language, and the
// words come back in `text`.
//
// Nothing is invented here. When the model hears nothing, the answer is an empty
// text, and when the key is missing the route says so instead of guessing. The
// app has no npm dependency: Node's own fetch does the one call.

import { createServer } from 'node:http';

const PORT = Number(process.env.PORT) || 8080;
const KEY = String(process.env.GEMINI_API_KEY || '');
const MODEL = String(process.env.GEMINI_MODEL || 'gemini-2.5-flash');
const AI_STUDIO = 'https://generativelanguage.googleapis.com/v1beta/models';
const LIMIT = 12 * 1024 * 1024;
const ORIGINS = String(process.env.ALLOWED_ORIGINS || 'https://aigameria.com,https://www.aigameria.com')
  .split(',')
  .map((one) => one.trim())
  .filter(Boolean);

// The language the recording is heard in, as the model is told it.
const LANGUAGES = {
  fa: 'Persian',
  en: 'English',
  ar: 'Arabic',
  tr: 'Turkish',
  ru: 'Russian',
  de: 'German',
  es: 'Spanish',
  fr: 'French',
};

function allowed(origin) {
  if (!origin) return '';
  if (ORIGINS.includes(origin)) return origin;
  try {
    // The site's own previews and published links are the same app as the site.
    if (/(^|\.)freemilk\.app$/.test(new URL(origin).hostname)) return origin;
  } catch {
    return '';
  }
  return '';
}

function headersFor(origin, type) {
  const headers = {
    'access-control-allow-origin': allowed(origin),
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
  if (type) headers['content-type'] = type;
  return headers;
}

function answer(response, status, body, origin, type = 'application/json') {
  response.writeHead(status, headersFor(origin, type));
  response.end(typeof body === 'string' ? body : JSON.stringify(body));
}

// The recording, capped, or nothing when it is bigger than one question may be.
function body(response) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    response.on('data', (chunk) => {
      size += chunk.length;
      if (size > LIMIT) {
        reject(new Error('too big'));
        response.destroy();
        return;
      }
      chunks.push(chunk);
    });
    response.on('end', () => resolve(Buffer.concat(chunks)));
    response.on('error', reject);
  });
}

// The prompt: the words exactly, in the language, and nothing else.
function promptFor(language) {
  return [
    `Write down exactly the words that are said in this recording, in ${language},`,
    `as ${language} is written, and nothing else: no translation into another`,
    `language, no commentary, no title, no summary, and no punctuation that is not`,
    `in the recording. If nothing is said, answer with nothing at all.`,
  ].join(' ');
}

async function transcribe(audio, type, language) {
  const called = await fetch(`${AI_STUDIO}/${MODEL}:generateContent?key=${encodeURIComponent(KEY)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { inline_data: { mime_type: type, data: audio.toString('base64') } },
            { text: promptFor(language) },
          ],
        },
      ],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 1024,
        // The answer is the words themselves, so no thinking goes before them:
        // the fastest answer is the whole point of asking the model here.
        thinkingConfig: { thinkingBudget: 0 },
      },
    }),
  });

  const body = await called.json().catch(() => null);
  if (!called.ok) {
    const detail = body && body.error && body.error.message;
    throw new Error(detail || `AI Studio answered ${called.status}`);
  }
  const candidate = body && body.candidates && body.candidates[0];
  const parts = (candidate && candidate.content && candidate.content.parts) || [];
  return parts
    // A thought is not the words that were said.
    .filter((part) => !part.thought)
    .map((part) => String(part.text || ''))
    .join('')
    .trim();
}

const server = createServer(async (request, response) => {
  const origin = String(request.headers.origin || '');
  const url = new URL(request.url || '/', 'http://localhost');

  if (request.method === 'OPTIONS') {
    response.writeHead(204, headersFor(origin));
    response.end();
    return;
  }

  if (request.method === 'GET' && url.pathname === '/health') {
    answer(response, 200, { ok: true, service: 'aigameria-voice', model: MODEL, key: Boolean(KEY) }, origin);
    return;
  }

  if (request.method === 'GET' && url.pathname === '/') {
    answer(
      response,
      200,
      [
        'Aigameria Voice — the words that are said, written by the AI Studio model.',
        '',
        'POST /api/v1/voice  the recording as the body, ?lang=fa, and { text } back.',
        'GET  /health        the model in use, and whether its key is set.',
        '',
        'Nothing is invented: the words are what the model hears in the recording.',
      ].join('\n'),
      origin,
      'text/plain; charset=utf-8'
    );
    return;
  }

  if (request.method === 'POST' && url.pathname === '/api/v1/voice') {
    if (!KEY) {
      answer(
        response,
        503,
        { error: 'No AI Studio key is set for the voice service.' },
        origin
      );
      return;
    }
    const type = String(request.headers['content-type'] || '').split(';')[0].trim();
    if (!type.startsWith('audio/') && type !== 'application/octet-stream') {
      answer(response, 415, { error: 'The recording must be audio.' }, origin);
      return;
    }
    const language = LANGUAGES[url.searchParams.get('lang') || 'fa'] || LANGUAGES.fa;
    try {
      const audio = await body(response);
      if (!audio.length) {
        answer(response, 400, { error: 'The recording is empty.' }, origin);
        return;
      }
      const text = await transcribe(audio, type, language);
      answer(response, 200, { text, language, model: MODEL }, origin);
    } catch (error) {
      const tooBig = String(error && error.message) === 'too big';
      answer(
        response,
        tooBig ? 413 : 502,
        { error: tooBig ? 'The recording is longer than a question may be.' : String(error && error.message) },
        origin
      );
    }
    return;
  }

  answer(response, 404, { error: 'Nothing is served at that path.' }, origin);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`aigameria-voice on ${PORT} with ${MODEL}: ${KEY ? 'a key is set' : 'no key yet'}`);
});
