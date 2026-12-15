# AI Knowledge Inbox

Save text notes and public web pages, then ask questions and see the saved excerpts behind each answer. The app uses React, Vite, Express and SQLite.

## Run locally

Install Node.js 22.12 or newer and [Ollama](https://ollama.com/download). Start the Ollama app or run `ollama serve` in a separate terminal, then run:

```sh
ollama pull nomic-embed-text:v1.5
ollama pull qwen2.5:1.5b
npm ci
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Ollama runs embeddings and answers on your machine without an API key. The two models take about 1.3 GB to download. The first answer may take longer while Ollama loads the chat model.

To try a known answer, save this note and ask “When will the handbook be delivered?”

> Project Fern will deliver its onboarding handbook on Friday, January 22, 2027. Priya owns the final review.

To serve a production build locally:

```sh
npm run build
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). The server binds to loopback, and SQLite creates `data/inbox.sqlite` on first run. Copy [`.env.example`](.env.example) to `.env` to override defaults.

### Hosted option with Gemini

Create a key in [Google AI Studio](https://aistudio.google.com/api-keys) and set these values in `.env` before starting the server:

```dotenv
AI_PROVIDER=gemini
GEMINI_API_KEY=your_key_here
```

This uses Gemini Embedding 001 and Gemini 3.5 Flash-Lite. Google offers free usage for these models on eligible projects, subject to [pricing](https://aistudio.google.com/docs/pricing) and [rate limits](https://aistudio.google.com/docs/rate-limits). Gemini receives the text being indexed and the question with retrieved excerpts. With an existing inbox, the first query after switching providers indexes the saved sources for the new embedding model.

## API

POST requests use `Content-Type: application/json`. The item shape is `{ id, type, title, url, createdAt, preview }`. For notes, `url` is `null`. The preview contains the first 240 characters of saved text.

| Endpoint | Request | Success |
| --- | --- | --- |
| `POST /ingest` | `{ "type": "note", "content": "…" }` or `{ "type": "url", "url": "https://example.com" }` | `201` with `{ item }` after indexing |
| `GET /items` | No body | `200` with `{ items }`, newest first |
| `POST /query` | `{ "question": "…" }` | `200` with `{ answer, sources }`. Each source includes `id`, `itemId`, `type`, `title`, `url` and `snippet`. |

Errors use `{ "error": { "code": "…", "message": "…", "requestId": "…" } }`. Invalid input returns `400`, unusable pages `422`, and upstream failures `502`, `503`, or `504` depending on cause. Responses include `X-Request-Id`. JSON request logs include the matching ID, route, status and latency. Logs omit source content, questions and credentials.

## Design and tradeoffs

- **Ingestion.** Notes are limited to 12,000 characters. A URL import fetches public HTTP(S) on the default port, validates resolved addresses on every redirect and connects only to approved addresses. It accepts up to 1 MB of HTML or plain text with a 12-second fetch deadline. SQLite stores the unchunked note or up to 50,000 characters of extracted page text with source type, timestamp and final URL. Pages that require JavaScript rendering or sign-in may be unavailable.
- **Chunking and retrieval.** Chunks are up to 900 characters. The splitter prefers paragraph, line or sentence boundaries near the end and carries over about 120 characters so facts spanning a boundary stay searchable. Vectors are normalized and stored as JSON in SQLite. Query-time cosine similarity scans vectors from the active embedding model and passes the top five excerpts to the LLM.
- **Citations.** The model reports whether the excerpts answer the question and supplies a supporting quote and excerpt IDs. The server checks that the quote appears in a cited excerpt before returning an answer. An unsupported answer or a missing quote produces an insufficient-evidence response. Whether the verified excerpt supports every claim still depends on model behavior.
- **Consistency and scale.** Fetching and embedding happen asynchronously within the HTTP request. The source and its chunks commit in one SQLite transaction. Indexing time grows with document length, and exact similarity scans grow with total chunk count. A larger deployment would move ingestion to retryable jobs, use a vector index and add pagination. A shared deployment would also need authentication, per-user data isolation, rate limits and outbound network controls.

## Verification

`npm test` exercises the HTTP API, retrieval and citation handling with deterministic model responses. It also checks chunk boundaries and public URL restrictions. The tests use temporary or in-memory SQLite and need no AI service. `npm run build` checks the production client bundle.

With Ollama running, `npm run test:ollama` checks that the live model distinguishes a date on a cited schedule from a date outside it.
