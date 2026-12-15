# Graph Algorithms for Fraud Detection — `server/dsa/graph.js`

An undirected graph with adjacency lists, plus two algorithms: **DFS cycle
detection** and **BFS shortest path**. Both power admin fraud endpoints.

## The fraud graph

The graph is built from two kinds of real edges:

1. **Shared identity** — two customers are linked when they share a phone
   number or email address (the same linkage the duplicate-customers check
   uses). A ring of accounts connected in a circle through shared identity
   is a classic coordinated-fraud pattern.
2. **Transfers** — an edge between sender and receiver for every P2P
   transfer in the `Transfer` collection. A cycle here is **circular fund
   movement** — money going out and coming back through a chain of
   accounts — which is the textbook circular-transfer fraud pattern.

Both edge types feed the same algorithms: cycle detection flags rings of
accounts, and BFS reports degrees of separation through actual money
movement.

## The algorithms

**DFS cycle detection** (`findCycle`) — an iterative DFS with node colors. A
back edge to an ancestor (a node still gray on the stack) means a cycle; the
path is reconstructed from the DFS parent pointers. O(V + E).

**BFS shortest path** (`shortestPath`) — standard queue BFS from the source,
stopping at the target. Returns hop count and the path. O(V + E) with an
adjacency list; the naive adjacency-matrix version is O(V²) per query.

| Operation | Complexity |
| --------- | ---------- |
| `components` | O(V + E) |
| `findCycle` | O(V + E) |
| `shortestPath` | O(V + E) |
| space | O(V + E) |

## Benchmark — real numbers

`npm run bench:graph` (seeded, reproducible):

```text
cycle detection on a 10,000-node tree (acyclic — worst case for the naive)
  DFS (mine)         :   4.6 ms   O(V+E)
  naive per-edge BFS : 16,652 ms  O(E·(V+E)), must rule out all 9,999 edges
  speedup            : 3,619x

parity: both detect the single cycle when one edge is added ✓

shortest path, 8 queries on a random graph
  BFS (mine)         :   5.3 ms   O(V+E) per query
  naive matrix BFS   :  74.2 ms   O(V²) per query
  speedup            : 14x
```

The cycle-detection gap is the story: on an acyclic graph the naive approach
re-runs a BFS for every edge before concluding there's no cycle, while the
DFS proves it in one pass. Both implementations agree on every case (parity
checks included in the script).

## How it's wired in

Admin endpoints in `dsaController.js`, built from live customer and
Transfer data on each request (fine at this scale):

- `GET /api/admin/fraud-rings` — builds the shared-contact + transfer graph
  and returns every connected component that contains a cycle, with the
  cycle path and member details. The response also reports how many edges
  came from transfers (`graph.transferEdges`), so a ring visible purely
  through money movement stands out.
- `GET /api/admin/account-link?from=<email>&to=<email>` — BFS degrees of
  separation between two accounts (through shared identity *and* transfers),
  or `linked: false` if they're not connected.

## Tests

```bash
cd server && npm test        # includes tests/graph.test.js
```

Covers adjacency and dedupe, connected components, cycle detection on trees
and on triangles/squares, per-component search, and shortest path on known
graphs (direct, multi-hop, same-node, disconnected).
