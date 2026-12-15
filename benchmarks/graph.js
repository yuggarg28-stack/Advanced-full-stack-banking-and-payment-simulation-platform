#!/usr/bin/env node
/**
 * Benchmark: graph algorithms vs naive alternatives.
 *
 *   1. cycle detection on an ACYCLIC tree (10,000 nodes) — the worst case
 *      for the naive "for every edge, BFS to see if its endpoints are
 *      already connected" (O(E·(V+E))): it must rule out every edge. DFS
 *      does one O(V+E) pass. A parity check on a cyclic graph confirms both
 *      implementations agree when a cycle exists.
 *   2. shortest path on a random graph — adjacency-list BFS (O(V+E)) vs a
 *      naive BFS that scans the whole adjacency matrix per level (O(V^2)).
 *
 * Seeded RNG, reproducible. Both comparisons assert parity.
 *
 * Usage: node benchmarks/graph.js   (or `npm run bench:graph`)
 */

const { Graph } = require('../server/dsa/graph');

const N = 10_000;
const QUERIES = 8;

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1. A tree: 10,000 nodes, 9,999 edges, no cycles.
const tree = new Graph();
for (let i = 0; i < N; i++) tree.addNode(`n${i}`);
for (let i = 1; i < N; i++) tree.addEdge(`n${i}`, `n${Math.floor((i - 1) / 2)}`);

// 2. A random graph for shortest-path queries.
const rand = mulberry32(99);
const g = new Graph();
for (let i = 0; i < N; i++) g.addNode(`n${i}`);
for (let i = 0; i < N * 2; i++) {
  const a = Math.floor(rand() * N);
  let b = Math.floor(rand() * N);
  if (b === a) b = (b + 1) % N;
  g.addEdge(`n${a}`, `n${b}`);
}
const pairs = [];
for (let i = 0; i < QUERIES; i++) {
  const a = Math.floor(rand() * N);
  const b = Math.floor(rand() * N);
  pairs.push([`n${a}`, `n${b}`]);
}

// Cycle detection: mine.
function myCycles(graph) {
  const t0 = performance.now();
  const cycle = graph.findCycle();
  return { ms: performance.now() - t0, found: !!cycle };
}

// Cycle detection: naive — for every edge (u,v), BFS from v (without using
// that edge) to see if u is reachable by another path. Correct, but must
// exhaust every edge on an acyclic graph: O(E·(V+E)).
function naiveCycles(graph) {
  let found = false;
  const t0 = performance.now();
  for (const [u, set] of graph.adj) {
    for (const v of set) {
      if (found) break;
      const seen = new Set([v]);
      const queue = [v];
      for (let head = 0; head < queue.length && !found; head++) {
        const x = queue[head];
        for (const y of graph.adj.get(x)) {
          if (x === v && y === u) continue; // the edge under test: don't use it
          if (y === u) { found = true; break; } // u reachable via another path
          if (!seen.has(y)) {
            seen.add(y);
            queue.push(y);
          }
        }
      }
    }
    if (found) break;
  }
  return { ms: performance.now() - t0, found };
}

// Shortest path: mine (adjacency-list BFS).
function myShortest() {
  let found = 0;
  const t0 = performance.now();
  for (const [a, b] of pairs) {
    if (g.shortestPath(a, b)) found++;
  }
  return { ms: performance.now() - t0, found };
}

// Shortest path: naive — BFS scanning the whole adjacency matrix per level
// (O(V^2) per query).
function naiveShortest() {
  const idx = new Map([...g.adj.keys()].map((n, i) => [n, i]));
  const matrix = new Uint8Array(N * N);
  for (const [u, set] of g.adj) {
    for (const v of set) matrix[idx.get(u) * N + idx.get(v)] = 1;
  }

  const run = (fromIdx, toIdx) => {
    const seen = new Uint8Array(N);
    seen[fromIdx] = 1;
    const queue = [fromIdx];
    for (let head = 0; head < queue.length; head++) {
      const u = queue[head];
      const base = u * N;
      for (let v = 0; v < N; v++) {
        if (matrix[base + v] && !seen[v]) {
          seen[v] = 1;
          if (v === toIdx) return true;
          queue.push(v);
        }
      }
    }
    return false;
  };

  let found = 0;
  const t0 = performance.now();
  for (const [a, b] of pairs) {
    if (run(idx.get(a), idx.get(b))) found++;
  }
  return { ms: performance.now() - t0, found };
}

myCycles(tree);
const mineC = myCycles(tree);
naiveCycles(tree);
const naiveC = naiveCycles(tree);
myShortest();
const mineS = myShortest();
naiveShortest();
const naiveS = naiveShortest();

// Parity on a cyclic graph (untimed): tree + one edge must be found by both.
const cyclic = new Graph();
for (let i = 0; i < N; i++) cyclic.addNode(`n${i}`);
for (let i = 1; i < N; i++) cyclic.addEdge(`n${i}`, `n${Math.floor((i - 1) / 2)}`);
cyclic.addEdge('n0', 'n7000'); // closes exactly one cycle
const mineCyc = !!cyclic.findCycle();
const naiveCyc = naiveCycles(cyclic).found;
if (mineCyc !== naiveCyc || !mineCyc) throw new Error('cycle parity mismatch');
if (mineC.found !== naiveC.found) throw new Error('acyclic parity mismatch');
if (mineS.found !== naiveS.found) throw new Error('shortest path parity mismatch');

console.log('Benchmark: graph algorithms (DFS cycle detection, BFS shortest path)');
console.log('------------------------------------------------------------------------');
console.log(`  cycle detection on a ${N.toLocaleString()}-node tree (acyclic — worst case for the naive)`);
console.log(`    DFS (mine)         : ${mineC.ms.toFixed(1)} ms   O(V+E), no cycle`);
console.log(`    naive per-edge BFS : ${naiveC.ms.toFixed(1)} ms   O(E·(V+E)), must rule out all ${(N - 1).toLocaleString()} edges`);
console.log(`    speedup            : ${(naiveC.ms / mineC.ms).toFixed(0)}x`);
console.log('');
console.log(`  parity: both detect the single cycle when one edge is added ✓`);
console.log('');
console.log(`  shortest path, ${QUERIES} queries on a random graph (found: ${mineS.found}/${QUERIES})`);
console.log(`    BFS (mine)         : ${mineS.ms.toFixed(1)} ms   O(V+E) per query`);
console.log(`    naive matrix BFS   : ${naiveS.ms.toFixed(1)} ms   O(V^2) per query`);
console.log(`    speedup            : ${(naiveS.ms / mineS.ms).toFixed(0)}x`);
console.log('');
console.log('  takeaway: identical answers, but adjacency-list DFS/BFS stay linear');
console.log('  while the naive alternatives degrade to O(E·(V+E)) or O(V^2).');
