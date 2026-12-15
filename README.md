# AI Knowledge Inbox

Save a note or a public web page, then ask one question at a time. The app answers from your saved sources and shows the excerpts it used. When the sources don’t contain enough information, it says so.

## Run locally

1. Install Node.js 22.12 or newer and open the cloned project folder in a terminal.
2. Create a Gemini API key in [Google AI Studio](https://aistudio.google.com/api-keys).
3. Create a file called `.env` next to `package.json`. Git ignores `.env`, so each person who clones the project needs to add their own key. Replace the placeholder with your key.

   ```dotenv
   GEMINI_API_KEY=your_key_here
   ```

4. Install the dependencies, build the React frontend, and start the Express server.

   ```sh
   npm ci
   npm run build
   npm start
   ```

5. Open [http://localhost:3000](http://localhost:3000). Express serves the frontend and API on that port. Saving sources and asking questions require internet access for Gemini.

## How it works

The React frontend uses hooks for source list, form, and request state. It calls the Express API to add sources, list them, and ask questions. Express handles ingestion and retrieval, SQLite stores the inbox, and Gemini generates embeddings and answers.

1. **Ingest and index.** Express accepts a text note or fetches a public URL server-side and extracts readable text. It splits the text into passages of up to 900 characters, preferring paragraph, line, or sentence boundaries, with about 120 characters of overlap. The overlap keeps facts that span a boundary searchable. Gemini Embedding 001 processes up to four passages per request. Once all embeddings are ready, SQLite saves the source, its metadata, and its chunks in one transaction.
2. **Retrieve evidence.** The server embeds the question and ranks stored passages by cosine similarity. It passes up to five of the best matches to Gemini 3.5 Flash-Lite with the question.
3. **Answer and cite.** Gemini returns an answer, a supporting quote, and excerpt IDs. The server checks that the quote appears in a cited excerpt before returning the answer and source snippets. If the excerpts cannot support an answer, the app reports insufficient evidence. This check verifies where the quote came from. Answer quality still depends on the model and the retrieved text.

The Gemini key stays on the server. Text being indexed, questions, and retrieved excerpts are sent to Gemini.

### API and errors

| Endpoint | Purpose |
| --- | --- |
| `POST /ingest` | Accepts a note or URL and returns the indexed item with status `201`. |
| `GET /items` | Returns saved items with their source type, creation time, and preview. |
| `POST /query` | Accepts a question and returns an answer with the cited excerpts. |

The API validates request bodies and limits URL imports to public HTTP(S) pages with bounded response size and fetch time. Errors return a code, message, and request ID. Structured logs use the same ID and record the route, status, and latency without storing note text or credentials.

### Design tradeoffs

- **SQLite and exact vector search.** A single local database keeps this single-user app easy to run and lets the source and its index commit together. A query scans the stored vectors, so retrieval cost grows with the inbox. A larger deployment could add a vector index and paginate the source list.
- **Indexing during the request.** URL fetching and embedding run asynchronously, and the source becomes visible after indexing succeeds. Long pages and provider delays can make a request take longer. A larger deployment could use retryable background jobs and show indexing status in the UI.
- **Hosted AI.** Gemini keeps model setup out of the local install. Answering and indexing depend on network access and provider quotas.

Run `npm test` for the automated checks without an API key. With a Gemini key configured, `npm run test:gemini` runs a live check using a synthetic note.
