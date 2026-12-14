# Aigameria Voice — the words that are said, by the AI Studio model

One small, open service: the AI core's voice recording goes in, and the words that
were said come back, written by Google AI Studio's Gemini. Nothing is translated into
another language and nothing is invented: the model writes exactly what it hears, in the
language it was said in, and answers with an empty text when the recording is silent.

The app has no npm dependency at all: Node's own `fetch` does the one call, and a full
response takes about a second after the recording ends, which is what makes the voice
button feel like it is writing while you speak.

## Route

| Method | Path | What it does |
| --- | --- | --- |
| POST | `/api/v1/voice?lang=fa` | The recording as the body (`audio/*`), and `{ text, language, model }` back |
| GET | `/health` | The model in use, and whether its key is set |
| GET | `/` | One page that says what the service is and does |

The body is the recording as it was made by the browser (WebM, MP4, OGG or WAV), up to
12 MB. `lang` is the language that was said (`fa`, `en`, `ar`, `tr`, `ru`, `de`, `es`,
`fr`; Persian when it is left out). A request with no key answers `503`, with the reason
in `error`, instead of something that was not heard.

## The key (AI Studio)

The key is a **Google AI Studio** key — free, no card:

1. Open <https://aistudio.google.com/apikey> and create a key.
2. Enter it where the app asks for `GEMINI_API_KEY` (in FreeMilk: the card above the
   message field; on a server: `GEMINI_API_KEY` in the environment, or `.env`).

The model is `gemini-2.5-flash` (also the fastest for audio); `GEMINI_MODEL` names
another one. Nothing is bought and no account is needed beyond the AI Studio key.

## Run

```bash
GEMINI_API_KEY=... node server.mjs      # http://localhost:8080/health
curl -X POST "http://localhost:8080/api/v1/voice?lang=fa" \
  -H 'content-type: audio/webm' --data-binary @voice.webm
```

It is also a server app: its `Dockerfile` builds it as it is, with `node:22-slim` and
nothing to install, and the container listens on `$PORT` (8080) at `0.0.0.0`.

## Who calls it

The AI core (`Aigameria`, `src/main.js`) records the voice note and posts it to
`window.AIGAMERIA_VOICE_URL` or to this service's own address, then writes the words it
gets back into the message box, for `Send`. The site's adapter
(`code-studio/site/ai/ai-adapter.js`) sets that address for the page it is served on, so
`aigameria.com` and the app's own preview use the same service on the same origin.

`Access-Control-Allow-Origin` is granted to `aigameria.com`, `www.aigameria.com` and the
app's own `*.freemilk.app` pages, and to no other origin.

## What it does not do

- It does not translate the question into English: the model writes it in the language it
  was said in, and the coach behind the chat takes that question as it is.
- It does not keep the recording: it is heard once and dropped.
- It does not guess: a silent recording comes back as an empty `text`, and a missing key or
  a refused model call says why in `error`.
