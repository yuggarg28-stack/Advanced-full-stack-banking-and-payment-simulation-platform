/**
 * Undirected graph with adjacency lists, plus the two algorithms the fraud
 * endpoints need: DFS cycle detection and BFS shortest path.
 *
 * The graph in this app is built from real customer data — an edge between
 * two customers means they share a phone number or email (see
 * dsaController.fraudRings). Cycle detection finds rings of accounts linked
 * in a circle (a classic fraud/identity pattern); BFS finds how many hops
 * apart two accounts are. Both are O(V + E) with adjacency lists.
 *
 * See dsa/GRAPH.md.
 */
class Graph {
  constructor() {
    this.adj = new Map(); // node -> Set of neighbors (Set dedupes multi-edges)
  }

  addNode(node) {
    if (!this.adj.has(node)) this.adj.set(node, new Set());
  }

  addEdge(a, b) {
    this.addNode(a);
    this.addNode(b);
    this.adj.get(a).add(b);
    this.adj.get(b).add(a);
  }

  has(node) {
    return this.adj.has(node);
  }

  get nodeCount() {
    return this.adj.size;
  }

  get edgeCount() {
    let n = 0;
    for (const set of this.adj.values()) n += set.size;
    return n / 2; // undirected: each edge counted twice
  }

  neighbors(node) {
    return this.adj.get(node) || new Set();
  }

  /** Connected components as arrays of nodes (BFS over everything). */
  components() {
    const seen = new Set();
    const out = [];
    for (const start of this.adj.keys()) {
      if (seen.has(start)) continue;
      const comp = [];
      const queue = [start];
      seen.add(start);
      for (let head = 0; head < queue.length; head++) {
        const u = queue[head];
        comp.push(u);
        for (const v of this.adj.get(u)) {
          if (!seen.has(v)) {
            seen.add(v);
            queue.push(v);
          }
        }
      }
      out.push(comp);
    }
    return out;
  }

  /**
   * First cycle found via iterative DFS, or null if the graph is acyclic.
   * Returns the vertices of one cycle (v -> ... -> u -> v), or an array with
   * a single node for a self-loop. `start` limits the search to the component
   * containing that node.
   */
  findCycle(start = null) {
    const GRAY = 1;
    const BLACK = 2;
    const color = new Map();
    const parent = new Map();
    // Copy neighbor Sets once so the DFS can index into plain arrays.
    const neighbors = new Map();
    for (const [node, set] of this.adj) neighbors.set(node, [...set]);

    const visit = (root) => {
      const stack = [{ node: root, parent: null, i: 0 }];
      while (stack.length) {
        const top = stack[stack.length - 1];
        const u = top.node;
        color.set(u, GRAY);
        const list = neighbors.get(u) || [];
        if (top.i < list.length) {
          const v = list[top.i++];
          if (v === top.parent) continue; // edge back to parent is not a cycle
          const cv = color.get(v);
          if (cv === GRAY) {
            // Back edge u -> v where v is an ancestor: a cycle. Reconstruct
            // the path from v down to u via DFS-tree parents.
            const path = [v];
            let cur = u;
            while (cur && cur !== v) {
              path.push(cur);
              cur = parent.get(cur);
            }
            return path;
          }
          if (cv === BLACK) continue;
          parent.set(v, u);
          stack.push({ node: v, parent: u, i: 0 });
        } else {
          color.set(u, BLACK);
          stack.pop();
        }
      }
      return null;
    };

    if (start !== null) return visit(start);
    for (const node of this.adj.keys()) {
      if (!color.has(node)) {
        const cycle = visit(node);
        if (cycle) return cycle;
      }
    }
    return null;
  }

  /**
   * Shortest path (fewest hops) between two nodes via BFS.
   * @returns {{ distance: number, path: string[] } | null}
   */
  shortestPath(from, to) {
    if (!this.adj.has(from) || !this.adj.has(to)) return null;
    if (from === to) return { distance: 0, path: [from] };

    const prev = new Map();
    const seen = new Set([from]);
    const queue = [from];
    for (let head = 0; head < queue.length; head++) {
      const u = queue[head];
      for (const v of this.adj.get(u)) {
        if (seen.has(v)) continue;
        seen.add(v);
        prev.set(v, u);
        if (v === to) {
          const path = [v];
          let cur = u;
          while (cur !== undefined) {
            path.push(cur);
            cur = prev.get(cur);
          }
          return { distance: path.length - 1, path: path.reverse() };
        }
        queue.push(v);
      }
    }
    return null; // disconnected
  }
}

module.exports = { Graph };
