# Ask J.

## Use the local dashboard

The Next.js app runs the portfolio and chat. FastAPI indexes extra knowledge and
serves semantic search. Start both from the repository root in separate terminals.

    npm run rag
    npm run dev

Visit http://127.0.0.1:3000/admin and paste LOCAL_ADMIN_KEY from .env.local.
This sign-in works only during development. Never share the key, use a
NEXT_PUBLIC variable for it, or expose the dev server to the internet.

1. Choose New entry. Type a title, category and answer, or import a PDF, DOCX,
   Markdown or plain text file. For FAQs use the question as the title.
2. Review the extracted text. Remove identifying details and secrets. Imports
   are limited to 4 MB, 50,000 characters and 60 PDF pages. Scans need OCR.
   The service does not keep the original file.
3. Save draft to keep text out of retrieval. Publishing sends eligible material
   to visitors and the model provider. Publish & index replaces the passage index
   in the same database transaction. Use Update & reindex after editing.
4. Test retrieval shows similarity scores for your published entries only.
   Ask J. tests generation using both those entries and the public portfolio.
   Sign out clears the admin page. Unpublish or delete to remove material from
   future retrieval. It cannot recall prior answers or provider requests.

## First setup on another machine

Install Node.js, uv and Python 3.12. Run npm ci and the following commands.

    uv venv --python 3.12 .venv
    uv pip install -r backend/requirements.txt
    .venv/bin/python backend/setup.py

Setup adds random RAG_TOKEN and LOCAL_ADMIN_KEY values and a loopback RAG_URL
to .env.local if missing. The local database is .ask-j/knowledge.db. Keep it
private and back it up separately. On a fresh machine the first search downloads
sentence-transformers/all-MiniLM-L6-v2 to .ask-j/cache. This checkout also
supports an offline copy with tokenizer.json and model.onnx under .ask-j/model. Run one service worker per model.

Set OPENROUTER_API_KEY in .env.local and restart Next.js. A key from
https://openrouter.ai/settings/keys enables openrouter/free, which takes precedence
over CHAT_* variables. No paid fallback. Free model availability and quotas vary.
Without a key, the public button stays hidden unless a custom model is configured.

For an alternative OpenAI-compatible chat server set CHAT_BASE_URL (including
/v1), CHAT_MODEL and optionally CHAT_API_KEY. CHAT_EMBEDDING_MODEL optionally
embeds the existing portfolio on that server. Personal entries always use MiniLM.

## Data flow

Next.js normalizes and ranks public profile and project passages from app/data.ts
using BM25. The separate service normalizes Unicode and whitespace, tokenizes
text, splits long entries into overlapping passages, adds category and title,
and computes normalized 384-dimensional vectors locally. The closest four public
passages above the similarity cutoff are combined with the profile search.
No model weights are changed. Only published notes are eligible for retrieval.
If FastAPI is unreachable, chat falls back to the original portfolio alone.

The model provider receives the current question and retrieved excerpts. For
follow-ups it may also receive up to two previous questions and the first 480
characters of each reply. Clear chat drops that context. Conversation history stays in browser memory in the app.
Provider retention rules still apply. The assistant can make mistakes.

## Manage production from localhost

Keep RAG_URL pointing to the local Python server. Initialize the destination
with backend/schema.sql in Supabase. Put the database URI in .env.local as
RAG_DATABASE_URL with sslmode=require or stronger. Use a URL-encoded password.
Do not share the URI or commit the file. Pause local edits while copying.

    .venv/bin/python -m backend.migrate
    .venv/bin/python -m backend.migrate --apply

The first command validates the SQLite snapshot and rolls back a test import
if connected. The second commits after verifying the published passages.
Existing matching IDs are skipped. Conflicts abort the whole import. Drafts
stay in SQLite. This is an initial copy, not a two-way sync.

Restart npm run rag and sign back in at /admin. Check the Postgres label before
editing. From then on, edits, drafts and deletes write directly to the connected
database. The hosted Python service must use the same database for public search.
Remove RAG_DATABASE_URL and restart the local service to return to the old local
snapshot. Changes made in PostgreSQL are not copied back automatically.

## Deploy

1. Create a Supabase project and run backend/schema.sql in its SQL editor.
   The tables live in a private schema with RLS and no browser grants. Use a
   trusted server database connection with access to the owner-only tables.
   The local SQLite database is separate. No local data is automatically copied.
2. Run FastAPI with ONNX Runtime. From the repository root, prefetch the model
   during the build to avoid downloading it on the first request.

       pip install -r backend/requirements.txt && python -m backend.embeddings

   Start one worker with
   .venv/bin/python -m uvicorn backend.main:app --host 0.0.0.0 --port 8010
   behind HTTPS. Use a fresh random RAG_TOKEN (32+ characters) and set
   RAG_DATABASE_URL to the Supabase PostgreSQL connection URI with SSL enabled.
   Restrict inbound traffic to the Next.js service. Do not deploy .env.local,
   the local SQLite database or LOCAL_ADMIN_KEY. The host needs a writable
   model cache. Configure upload size and resource limits.
3. Create your owner in Supabase Auth with email and password. Set SUPABASE_URL,
   SUPABASE_PUBLISHABLE_KEY and SUPABASE_ADMIN_ID (that user's UUID) on Next.js.
   Only that UUID can manage content. Without these settings production admin
   login is disabled. Access tokens stay in page memory. Sign in again after expiry.
4. Set RAG_URL to the HTTPS FastAPI origin and RAG_TOKEN to its matching secret on
   Next.js. Set OPENROUTER_API_KEY. Configure these before npm run build. The
   database URI belongs only on the Python server. Apply shared rate limiting
   at the edge. The chat route's in-memory limit resets per process.
5. Verify draft isolation, publication, deletion and cold starts before sharing.
   A deployed app cannot access the laptop through localhost.

## Tests

    .venv/bin/python -m unittest backend.test_service
    npm run build
    node chat-check.mjs

The Python test uses real MiniLM, temporary storage and generated files. The
Chrome test uses a temporary production server on port 3188 and mock LLM.
