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

- Express saves notes and extracts readable text from public URLs. It splits the text into short, overlapping passages so nearby details stay together.
- Gemini turns the passages and the question into embeddings. The app searches the embeddings stored in SQLite, sends up to five relevant excerpts to Gemini, and checks that the returned quote appears in a cited excerpt.
- SQLite keeps the setup simple for a single-user app. Searching every embedding works for a small inbox. A larger version would use a vector index and run indexing in the background.

The Gemini key stays on the server. Text being indexed, questions, and retrieved excerpts are sent to Gemini.
