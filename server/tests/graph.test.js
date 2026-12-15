const test = require('node:test');
const assert = require('node:assert/strict');
const { Graph } = require('../dsa/graph');

test('addEdge builds undirected adjacency', () => {
  const g = new Graph();
  g.addEdge('a', 'b');
  assert.deepEqual([...g.neighbors('a')], ['b']);
  assert.deepEqual([...g.neighbors('b')], ['a']);
  assert.equal(g.nodeCount, 2);
  assert.equal(g.edgeCount, 1);
});

test('duplicate edges are deduped', () => {
  const g = new Graph();
  g.addEdge('a', 'b');
  g.addEdge('b', 'a');
  assert.equal(g.edgeCount, 1);
  assert.equal(g.neighbors('a').size, 1);
});

test('components splits disconnected graphs', () => {
  const g = new Graph();
  g.addEdge('a', 'b');
  g.addEdge('b', 'c');
  g.addEdge('x', 'y');
  g.addNode('solo');
  const comps = g.components().map((c) => c.sort());
  assert.equal(comps.length, 3);
  assert.ok(comps.some((c) => c.join() === 'a,b,c'));
  assert.ok(comps.some((c) => c.join() === 'x,y'));
  assert.ok(comps.some((c) => c.join() === 'solo'));
});

test('findCycle returns null on a tree', () => {
  const g = new Graph();
  g.addEdge('a', 'b');
  g.addEdge('b', 'c');
  g.addEdge('c', 'd');
  assert.equal(g.findCycle(), null);
});

test('findCycle detects a triangle', () => {
  const g = new Graph();
  g.addEdge('a', 'b');
  g.addEdge('b', 'c');
  g.addEdge('c', 'a');
  const cycle = g.findCycle();
  assert.ok(cycle, 'expected a cycle');
  // The reported cycle must be a real cycle: every consecutive pair is an edge,
  // including the last->first.
  for (let i = 0; i < cycle.length; i++) {
    const u = cycle[i];
    const v = cycle[(i + 1) % cycle.length];
    assert.ok(g.neighbors(u).has(v), `no edge ${u}-${v}`);
  }
});

test('findCycle detects a square and returns 4 vertices', () => {
  const g = new Graph();
  g.addEdge('a', 'b');
  g.addEdge('b', 'c');
  g.addEdge('c', 'd');
  g.addEdge('d', 'a');
  const cycle = g.findCycle();
  assert.equal(cycle.length, 4);
});

test('findCycle finds a cycle in a disconnected graph and ignores acyclic components', () => {
  const g = new Graph();
  g.addEdge('a', 'b'); // acyclic component
  g.addEdge('x', 'y');
  g.addEdge('y', 'z');
  g.addEdge('z', 'x'); // cyclic component
  const cycle = g.findCycle();
  assert.ok(cycle.includes('x') || cycle.includes('y') || cycle.includes('z'));
});

test('findCycle(start) only searches the start component', () => {
  const g = new Graph();
  g.addEdge('a', 'b'); // acyclic
  g.addEdge('x', 'y');
  g.addEdge('y', 'z');
  g.addEdge('z', 'x'); // cycle here
  assert.equal(g.findCycle('a'), null);
  assert.ok(g.findCycle('x'));
});

test('shortestPath direct edge is distance 1', () => {
  const g = new Graph();
  g.addEdge('a', 'b');
  assert.deepEqual(g.shortestPath('a', 'b'), { distance: 1, path: ['a', 'b'] });
});

test('shortestPath multi-hop finds the fewest hops', () => {
  const g = new Graph();
  g.addEdge('a', 'b');
  g.addEdge('b', 'c');
  g.addEdge('c', 'd');
  g.addEdge('a', 'd'); // direct edge: a-d is shorter than a-b-c-d
  const r = g.shortestPath('a', 'd');
  assert.equal(r.distance, 1);
  assert.deepEqual(r.path, ['a', 'd']);
});

test('shortestPath on a known graph', () => {
  const g = new Graph();
  // a - b - c - d
  //   \___/
  g.addEdge('a', 'b');
  g.addEdge('b', 'c');
  g.addEdge('c', 'd');
  g.addEdge('a', 'c');
  const r = g.shortestPath('a', 'd');
  assert.equal(r.distance, 2);
  assert.deepEqual(r.path, ['a', 'c', 'd']);
});

test('shortestPath same node is distance 0', () => {
  const g = new Graph();
  g.addNode('a');
  assert.deepEqual(g.shortestPath('a', 'a'), { distance: 0, path: ['a'] });
});

test('shortestPath returns null for disconnected nodes', () => {
  const g = new Graph();
  g.addEdge('a', 'b');
  g.addNode('z');
  assert.equal(g.shortestPath('a', 'z'), null);
  assert.equal(g.shortestPath('a', 'missing'), null);
});
