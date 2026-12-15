# AI Knowledge Inbox

Save text notes and public web pages, then ask questions and see the saved excerpts behind each answer. The app uses React, Vite, Express, SQLite, and Google Gemini for embeddings and answer generation.

## Run locally

Install Node.js 22.12 or newer and create a [Gemini API key in Google AI Studio](https://aistudio.google.com/api-keys). From the cloned repository, install dependencies and copy the example environment file.

```sh
npm ci
cp .env.example .env
```

Open `.env` in an editor and set `GEMINI_API_KEY` to your key. The key stays on the server. Git ignores `.env`. Keep it out of screenshots, demo recordings, and shared files. Build and start the local app.

```sh
npm run build
npm start
```

Open [http://localhost:3000](http://localhost:3000). Express serves both the UI and API. SQLite creates `data/inbox.sqlite` on first run. For development with live reload, run `npm run dev` and open [http://127.0.0.1:5173](http://127.0.0.1:5173). Both modes use port 3000 for the API, so use one mode at a time.

To try a known answer, save this note and ask “When will the handbook be delivered?”

> Project Fern will deliver its onboarding handbook on Friday, January 22, 2027. Priya owns the final review.

### Gemini and existing sources

The app uses Gemini Embedding 001 and Gemini 3.5 Flash-Lite. Google offers free usage for these models on eligible projects, subject to its [pricing](https://aistudio.google.com/docs/pricing) and [rate limits](https://aistudio.google.com/docs/rate-limits). Saving and querying require internet access. Gemini receives the text being indexed and each question with its retrieved excerpts. If you already have sources indexed by an earlier version, the first question sends their text to Gemini to build the new index. Your saved sources stay in SQLite.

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
- **Chunking and retrieval.** Chunks are up to 900 characters. The splitter prefers paragraph, line or sentence boundaries near the end and carries over about 120 characters so facts spanning a boundary stay searchable. The app sends up to four chunks per embedding request to bound the size of each request on long pages. Vectors are normalized and stored as JSON in SQLite. Query-time cosine similarity scans vectors from the active embedding model and passes the top five excerpts to the LLM.
- **Citations.** The model reports whether the excerpts answer the question and supplies a supporting quote and excerpt IDs. The server checks that the quote appears in a cited excerpt before returning an answer. An unsupported answer or a missing quote produces an insufficient-evidence response. Whether the verified excerpt supports every claim still depends on model behavior.
- **Consistency and scale.** Fetching and embedding happen asynchronously within the HTTP request. The source and its chunks commit in one SQLite transaction. Indexing time grows with document length, and exact similarity scans grow with total chunk count. A larger deployment would move ingestion to retryable jobs, use a vector index and add pagination. A shared deployment would also need authentication, per-user data isolation, rate limits and outbound network controls.

## Verification

`npm test` checks the HTTP API, retrieval, citations, Gemini request formats, provider errors, chunk boundaries, and public URL restrictions. The tests use temporary or in-memory SQLite and need no API key. `npm run build` checks the production client bundle.

With your key configured, `npm run test:gemini` makes live Gemini calls using a synthetic note and checks a cited answer and an unrelated question. It uses an in-memory inbox.
