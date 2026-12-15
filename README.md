# Bank System App

A full-stack banking system — React frontend (`client/`) + Express/MongoDB backend (`server/`).
Users can register/login, view loans, pay EMIs, make lump-sum payments, send P2P transfers
(with a tamper-evident ledger), contact customer care, and upload a profile picture.

**What makes this project different: the data structures & algorithms aren't homework — they're
hand-written, unit-tested, benchmarked, and wired into the running API.** Most DSA projects stop
at a standalone script; here every structure solves a real problem in the live system.

## Why this project is different

- **Hand-written DSA inside production code paths.** The hot loan-reads endpoint
  (`GET /api/loan-data`) is served by a from-scratch **LRU cache** (hash map + doubly linked
  list, O(1) get/put) instead of hitting MongoDB on every request — with invalidation on every
  write. No `lru-cache` package, no Redis.
- **Unit tested in isolation and benchmarked against the naive approach.** The
  `npm run bench:*` scripts replay realistic workloads and measure the win — e.g. the LRU
  cache avoids **87.7% of DB fetches (7.6x faster)**, the rate limiter's deque beats a naive
  array **16.3x** on burst traffic, the ledger's SHA-256 chaining adds ~2 µs per entry in
  exchange for tamper-evidence, DFS cycle detection is **3,619x** faster than the naive
  per-edge check, the trie is **101x** faster than a linear scan, and union-find beats a
  pairwise scan **260x**. Real numbers, not claims.
- **Documented with complexity analysis.** Each structure ships with a short doc explaining
  its time/space complexity and why it beats the obvious library/DB approach.
- **Built one phase at a time**, each as its own commit — see the
  [DSA showcase](#data-structures--algorithms-dsa-showcase) below.

## Architecture

| Part     | Tech                          | Location    | Dev port | Production               |
| -------- | ----------------------------- | ----------- | -------- | ------------------------ |
| Frontend | React (create-react-app)      | `client/`   | 3000     | Built into `client/build` |
| Backend  | Express + Mongoose (MongoDB)  | `server/`   | 5000     | Serves API + built frontend |

In production the Express server serves both the `/api` routes and the built React app,
so the whole thing deploys as a single unit.

## Data structures & algorithms (DSA showcase)

Hand-written data structures/algorithms that solve real problems in this system — each
implemented from scratch, framework-free, unit tested in isolation, documented, and wired
into an actual endpoint. Built one phase at a time; every phase is its own commit.
All benchmark output is collected in one place: **[BENCHMARKS.md](BENCHMARKS.md)**.

| Phase | Structure | Where it lives | Wired into | Status |
| ----- | --------- | -------------- | ---------- | ------ |
| 1 | LRU cache (hash map + doubly linked list) | `server/dsa/lruCache.js` · [doc](server/dsa/LRU_CACHE.md) · [benchmark](benchmarks/lru-cache.js) | `GET /api/loan-data` (hot loan reads, invalidated on writes) | ✅ done |
| 2 | Sliding window log rate limiter (deque per key) | `server/dsa/slidingWindowRateLimiter.js` + `server/dsa/deque.js` · [doc](server/dsa/RATE_LIMITER.md) · [benchmark](benchmarks/rate-limiter.js) | `POST /api/login`, `POST /api/pay-loan`, `POST /api/pay-lumpsum` | ✅ done |
| 3 | Hash-chained transaction ledger (SHA-256 chain) | `server/dsa/hashChain.js` · [doc](server/dsa/HASH_CHAIN.md) · [benchmark](benchmarks/hash-chain.js) | `GET /api/ledger` + `GET /api/ledger/verify`; recorded on `submit-loan`, `pay-loan`, `pay-lumpsum` | ✅ done |
| 4 | Hash table (FNV-1a, separate chaining, auto-resize) | `server/dsa/hashTable.js` · [doc](server/dsa/HASH_TABLE.md) · [benchmark](benchmarks/hash-table.js) | `GET /api/admin/customer-index/:email` (in-memory customer index) | ✅ done |
| 5 | Fraud-detection graphs (DFS cycle detection, BFS shortest path) | `server/dsa/graph.js` · [doc](server/dsa/GRAPH.md) · [benchmark](benchmarks/graph.js) | `GET /api/admin/fraud-rings` + `GET /api/admin/account-link` (shared phone/email **and** P2P transfer edges) | ✅ done |
| 6 | Concurrency-safe queue (ring buffer + per-key serialization) | `server/dsa/queue.js` + `server/dsa/serialQueue.js` · [doc](server/dsa/QUEUE.md) · [benchmark](benchmarks/queue.js) | `POST /api/pay-loan`, `POST /api/pay-lumpsum` (one payment at a time per loan) | ✅ done |
| 7 | Trie, min-heap top-K, union-find, minimum-loss (utilities) | `server/utils/dsa.js` · [doc](server/utils/DSA_UTILS.md) · [benchmarks](benchmarks/trie.js) | `/api/admin/search`, `/api/admin/top-loans`, `/api/admin/duplicates`, `/api/admin/min-loss` | ✅ done |

**Phase 1 — LRU cache.** Serves the hot loan-reads endpoint in O(1) from memory instead of
hitting MongoDB every time; every write that changes a customer's loans (`submit-loan`,
`pay-loan`, `pay-lumpsum`) evicts their cache entry, and a 30 s TTL is the safety net.
Benchmark (`npm run bench:lru`, reproducible seed):

```text
reads         : 100,000 (90% hot / 10% cold, Zipf-skewed)
no cache      : 100,000 fetches -> 1252.6 ms
LRU cache     : 87,739 hits (87.7%) + 12,261 fetches -> 165.0 ms

DB fetches avoided: 87,739 of 100,000 (87.7%)   speedup: 7.6x
```

**Phase 2 — sliding window log rate limiter.** A hand-written deque per key holds request
timestamps in arrival order; expired ones are popped from the front in O(1), so each check is
O(1) amortized with no `express-rate-limit`. Protects `login` (20/15 min per IP) and the
payment endpoints (`pay-loan`, `pay-lumpsum` — 60/min per user), returning `429` +
`Retry-After` on denial. Benchmark (`npm run bench:ratelimit`):

```text
requests  : 1,000,000 (1,000-request burst per key, 60s window)
naive     : 3,497.0 ms (array + filter per request)
deque     :   215.2 ms (sliding window log)

speedup: 16.3x — and identical allow/deny decisions on both paths (parity ✓)
```

**Phase 3 — hash-chained transaction ledger.** Every money movement (`submit-loan`,
`pay-loan`, `pay-lumpsum`) appends a SHA-256-chained transaction to the customer's ledger
(`hash[i] = SHA-256(hash[i-1] | payload[i])`), stored in the `Transaction` collection.
`GET /api/ledger` lists the audit trail; `GET /api/ledger/verify` recomputes the whole
chain and reports `{ valid, tamperedIndex }` — editing, deleting, or inserting any entry is
detected. Benchmark (`npm run bench:hashchain`):

```text
entries      : 100,000
append chain : 226.7 ms  (2267 ns/entry, with integrity)
append array :  13.8 ms  ( 138 ns/entry, no integrity)
verify chain : 145.2 ms  (100,000 hashes recomputed, valid=true)
tamper demo  : entry #50,000 edited -> flagged index 50000 (valid=false)
```

**Phase 4 — hash table.** A hand-written table (FNV-1a, separate chaining, auto-resize past a
0.75 load factor) backs an in-memory email index for `GET /api/admin/customer-index/:email`
— O(1) average admin lookups instead of a collection scan. Benchmark
(`npm run bench:hashtable`) runs the same lookup three ways on 100k records:

```text
linear scan    : 36,433 ms (364 µs/lookup)
hash table     :     64 ms (639 ns/lookup — 570x faster than the scan)
MongoDB index  :  1,970 ms (394 µs/lookup, 5,000 findOne calls)
```

The custom table beats the O(n) scan outright; MongoDB's B-tree index is the same idea done
properly (durable, shared, O(log n)) — the in-memory table is for hot read-mostly data served
inside the process, and the benchmark exists to show that tradeoff honestly.

**Phase 5 — fraud-detection graphs.** An undirected graph of customers linked by shared
phone/email, with two algorithms: **DFS cycle detection** (finds rings of accounts — a classic
coordinated-fraud pattern) and **BFS shortest path** (degrees of separation between accounts).
Endpoints `GET /api/admin/fraud-rings` and `GET /api/admin/account-link?from=&to=`.
Benchmark (`npm run bench:graph`, 10k-node graph):

```text
cycle detection (acyclic worst case): DFS 4.6 ms vs naive per-edge BFS 16,652 ms (3,619x)
shortest path (8 queries):            BFS 5.3 ms vs naive matrix BFS 74.2 ms (14x)
```

The graph now runs on real transfer edges too: `POST /api/transfer` records each money
movement, so a cycle in the graph can be actual **circular fund movement** (A→B→C→A) —
verified live with a 3-account transfer ring.

## P2P transfers

Customers get a wallet `balance` (new accounts start with 10,000 for demo use; `npm run seed`
funds the test user with 50,000). Money can be added with `POST /api/deposit` and moved
between accounts with `POST /api/transfer`:

- **Atomic, race-free money movement.** The transfer debit is a conditional `findOneAndUpdate`
  (`balance >= amount` + `$inc` in one step), so concurrent transfers can never overspend;
  the credit is an atomic `$inc`. Deposits are a single atomic `$inc` too. No lost updates,
  no locks.
- **Ledger integrity preserved.** Each transfer appends one entry to the *sender's* and one
  to the *receiver's* hash-chained ledger (phase 3), and each deposit appends to the
  customer's own chain — all serialized per customer with the phase-6 `SerialQueue`
  (enqueued per side and awaited independently, so concurrent A→B and B→A transfers can't
  deadlock, and no chain ever has two writers at once). Verified: the chain still passes
  `GET /api/ledger/verify` after transfers and deposits.
- **Rate-limited** like payments (60/min per user) and guarded by validation (positive
  amount, existing receiver, no self-transfers).
- Endpoints: `POST /api/transfer`, `POST /api/deposit`, and `GET /api/transfers` (sent +
  received, newest first).

**Phase 6 — concurrency-safe queue.** A hand-written ring buffer (O(1) push/shift) plus a
`SerialQueue` that chains async work per key. Payments (`pay-loan`, `pay-lumpsum`) now run
one at a time per loan, so concurrent requests can't interleave their read-modify-write; the
optimistic-concurrency retry stays as the multi-process safety net. Benchmark
(`npm run bench:queue`):

```text
enqueue+dequeue 50k: ring buffer 3.2 ms vs Array.shift 140.6 ms (46x)
lost-update demo, 2,000 concurrent increments:
  no queue : 1 landed (1,999 updates lost)
  queued   : 2,000 landed (every update applied)
```

**Phase 7 — utility structures (trie, min-heap, union-find, minimum-loss).** The admin
tooling was already built on four hand-written algorithms in `server/utils/dsa.js`; this
phase gave them the same benchmark + doc treatment as the six structures above, so the
whole showcase is uniformly covered:

```text
npm run bench:trie        (49,941 names, 1,000 prefix queries)
  trie 5.4 ms  |  scan 546.1 ms (101x)  |  regex 1,047.9 ms (195x)

npm run bench:heap        (100,000 balances)
  k = 100    : heap 1.5 ms  |  sort 22.0 ms (14.7x)  |  naive 8.0 ms (5.3x)
  k = 5,000  : heap 3.5 ms  |  sort 24.0 ms (6.8x)   |  naive 381.5 ms (108.8x)

npm run bench:unionfind   (10,000 customers, 9 duplicate clusters)
  union-find 2.4 ms  |  naive pair scan 627.8 ms (260x)
```

Every benchmark runs a parity check first — the optimized path must produce the exact
same answers as the naive one — so the speedups are honest apples-to-apples numbers.

## Prerequisites

- Node.js 18+ (tested with v22)
- npm
- MongoDB — any of these work:
  - **Docker** (recommended) — run MongoDB with `docker compose up -d` (see below), or
  - a local MongoDB install, or
  - a free MongoDB Atlas cluster (only the connection string `DB_URL` is needed)

## Quick start (local development)

```bash
# 1. Install dependencies for the server, client, and root scripts
npm install
npm run install:all

# 2. Start MongoDB (Docker) — uses port 27018 so it won't clash with an
#    existing MongoDB on 27017. Skip if you already have MongoDB running.
docker compose up -d

# 3. Configure environment variables
cp server/.env.example server/.env
#    → DB_URL defaults to mongodb://127.0.0.1:27018/bank-system (matches docker compose).
#      If you use your own MongoDB instead, point DB_URL at it (e.g. 127.0.0.1:27017 or Atlas).
#    → set JWT_SECRET in server/.env
#    Cloudinary vars are optional — only needed for profile picture uploads.
#    Leave REACT_APP_BACKEND_URL unset: the client dev server proxies /api to the backend.

# 4. (Optional) Create a test user
npm run seed
#    → logs in as testuser@bank.com / Test@123

# 5. Run server (port 5000) + client (port 3000) together
npm run dev
```

Open http://localhost:3000. The client dev server proxies `/api/*` requests to the backend on
port 5000 (see `"proxy"` in `client/package.json`), so no CORS or URL configuration is needed.

To run the two processes in separate terminals instead:

```bash
cd server && npm run dev     # API on http://localhost:5000
cd client && npm start       # App on http://localhost:3000
```

## Local MongoDB with Docker

A `docker-compose.yml` at the repo root runs MongoDB for development:

| Command                              | What it does                              |
| ------------------------------------ | ----------------------------------------- |
| `docker compose up -d` (or `npm run db:up`)   | Start MongoDB in the background   |
| `docker compose down` (or `npm run db:down`)  | Stop and remove the container     |
| `docker compose logs -f mongo` (or `npm run db:logs`) | Follow MongoDB logs       |

- The container publishes port **27018** by default (`MONGO_PORT` env var to override),
  so it coexists with a MongoDB already installed on 27017. Data is stored in a named
  Docker volume (`mongo_data`) and survives restarts.
- `DB_URL` for the container is `mongodb://127.0.0.1:27018/bank-system` — the default in
  `server/.env.example`.
- Prefer the standard 27017? Stop the other MongoDB first, then:
  `MONGO_PORT=27017 docker compose up -d` and set `DB_URL=mongodb://127.0.0.1:27017/bank-system`.

## Continuous integration (GitHub Actions)

`.github/workflows/ci.yml` runs three jobs on every push and pull request:

| Job | What it does |
| --- | ------------ |
| `server-tests` | `npm ci` + `npm test` in `server/` — the full unit suite (`node --test`) |
| `smoke-test` | Spins up a `mongo:7` service container, starts the API with CI-provided `DB_URL`/`JWT_SECRET`, waits for `/health`, then runs the end-to-end smoke test (`scripts/smoke-test.mjs`) — register → loans → payments → transfers → deposit → ledger integrity — with self-cleanup |
| `client-build` | `npm ci` + `npm run build` in `client/` with warnings-as-errors (CRA fails the build on any ESLint warning when `CI=true`) |

One dependency note: `npm ci` resolves peer dependencies strictly, so `server/package.json`
pins `cloudinary@^1.41.3` to match `multer-storage-cloudinary@4.x`'s peer requirement
(`cloudinary@^1.21.0`). The upload middleware uses `require('cloudinary').v2`, which the
1.x package exposes identically — no upload code changes were needed.

## Environment variables


### `server/.env`

| Variable                 | Required | Description                                                            |
| ------------------------ | -------- | ---------------------------------------------------------------------- |
| `DB_URL`                 | Yes      | MongoDB connection string (local or Atlas)                             |
| `JWT_SECRET`             | Yes      | Secret for signing auth tokens; use a long random string in production |
| `PORT`                   | No       | API port, defaults to `5000` (platforms override this in production)   |
| `CLOUDINARY_CLOUD_NAME`  | No       | Cloudinary account, only for profile picture upload                     |
| `CLOUDINARY_API_KEY`     | No       | Cloudinary account, only for profile picture upload                     |
| `CLOUDINARY_API_SECRET`  | No       | Cloudinary account, only for profile picture upload                     |
| `CLIENT_BUILD_PATH`      | No       | Where to find the built frontend; defaults to `../client/build`         |
| `CORS_ORIGINS`           | No       | Comma-separated allowed browser origins; defaults to the local dev client. Same-origin requests always work — set this only when hosting the frontend separately |

### `client/.env`

| Variable                 | Required | Description                                                       |
| ------------------------ | -------- | ----------------------------------------------------------------- |
| `REACT_APP_BACKEND_URL`  | No       | Full API URL when the frontend is hosted separately from the API. Leave unset otherwise — the app defaults to same-origin `/api`. |

> Note: `REACT_APP_*` values are baked into the bundle at **build** time, so set them before
> running `npm run build`.

## Production

The production build is a single deployable unit: the Express server serves the compiled React
app and the API together.

```bash
# 1. Install and configure (as in Quick start)
npm install
npm run install:all
cp server/.env.example server/.env   # fill in production DB_URL, JWT_SECRET, etc.

# 2. Build the frontend (static files land in client/build)
npm run build

# 3. Start the server — it serves the API and the built app
npm start
```

Then open the server's URL (e.g. http://localhost:5000). The server:

- serves the API under `/api/*`, and
- serves `client/build` (with an SPA fallback to `index.html`) when that folder exists.

If the frontend and backend are deployed separately (e.g. frontend on a CDN/static host and the
API on its own server), set `REACT_APP_BACKEND_URL` to the API URL **before** running
`npm run build`, and deploy `client/build` to the static host.

### Deploying to Render (one click)

A `render.yaml` Blueprint is included, so you can deploy without touching the dashboard:

1. Push this folder to a GitHub repo.
2. In Render: **New → Blueprint**, and select that repo.
3. Render reads `render.yaml`, creates the service, then asks you to fill in the
   secret env vars (`DB_URL`, `JWT_SECRET`, optional Cloudinary keys) — paste a
   MongoDB Atlas connection string as `DB_URL`.
4. Deploy. The health check hits `GET /health`.

### Deploying to any platform (Render, Railway, Fly, etc.)

- Build command: `npm install && npm run install:all && npm run build`
- Start command: `npm start`
- Set the env vars from `server/.env.example` (the platform will inject `PORT` automatically).
- A MongoDB Atlas connection string works as `DB_URL` with no extra setup.
- When the frontend and API are hosted separately, set `CORS_ORIGINS` to the frontend's
  origin (comma-separated for multiple). Same-origin deployments need no CORS config —
  the API also sends security headers (helmet) on every response.
- On Railway specifically, set the root build/start commands as above (Nixpacks
  won't install the `server/` and `client/` dependencies on its own).

### Pushing the repo for deployment

This is a single git repository containing both `client/` and `server/` (the
nested `.git` folders from the old split repos were removed). Push the root repo
to GitHub as usual — every file is tracked by the one root repository.

## Useful scripts (from the project root)

| Command             | What it does                                              |
| ------------------- | --------------------------------------------------------- |
| `npm run install:all` | Installs dependencies for both `server/` and `client/`   |
| `npm run dev`       | Runs API + client dev servers together (concurrently)     |
| `npm run seed`      | Creates the test user `testuser@bank.com` / `Test@123`    |
| `npm run db:up`     | Start the MongoDB Docker container                        |
| `npm run db:down`   | Stop the MongoDB Docker container                         |
| `npm run db:logs`   | Follow the MongoDB container logs                         |
| `npm run build`     | Builds the React frontend into `client/build`             |
| `npm start`         | Starts the Express server (API + built frontend)          |
| `npm run bench:lru` | Runs the LRU cache benchmark (`benchmarks/lru-cache.js`)  |
| `npm run bench:ratelimit` | Runs the rate limiter benchmark (`benchmarks/rate-limiter.js`) |
| `npm run bench:hashchain` | Runs the ledger benchmark (`benchmarks/hash-chain.js`) |
| `npm run bench:hashtable` | Runs the hash table benchmark (`benchmarks/hash-table.js`) |
| `npm run bench:graph` | Runs the graph benchmark (`benchmarks/graph.js`) |
| `npm run bench:queue` | Runs the queue benchmark (`benchmarks/queue.js`) |
| `npm run bench:trie` | Runs the trie benchmark (`benchmarks/trie.js`) |
| `npm run bench:heap` | Runs the min-heap top-K benchmark (`benchmarks/heap.js`) |
| `npm run bench:unionfind` | Runs the union-find benchmark (`benchmarks/union-find.js`) |

## Test user

`npm run seed` creates:

- Email: `testuser@bank.com`
- Password: `Test@123`

You can also sign up a new account from the app's Sign Up page.

## Payment lifecycle extension

The project now includes an auditable payment workflow:

`PENDING -> AUTHORIZED -> CAPTURED -> REFUNDED`

Payment creation requires an `Idempotency-Key`, so retrying the same request returns the original payment instead of creating a duplicate. Every state transition is validated, serialized per payment, and recorded in the hash-chained ledger when a payment is captured or refunded.

API examples:

```text
POST  /api/payments                         { "amount": 500, "currency": "INR" }
PATCH /api/payments/:paymentId              { "status": "AUTHORIZED" }
PATCH /api/payments/:paymentId              { "status": "CAPTURED" }
PATCH /api/payments/:paymentId              { "status": "REFUNDED" }
GET   /api/payments
```

Use a test account and test data only. This project simulates payment orchestration; it does not move real funds or replace a PCI-compliant payment provider.
