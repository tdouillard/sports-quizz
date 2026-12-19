/* Logic-grid constraint solver. Pure (no DOM), importable from Node and the browser.
   Variables = teams (N = rows × cols), values = grid cells, all-different (one team per cell).
   Constraint kinds (see clues.js):
     { type: 'un',   t, allow: Uint8Array(N) }          team t may only sit in cells where allow[c] = 1
     { type: 'bin',  a, b, tab: Uint8Array(N*N) }        tab[ca*N + cb] = 1 when a in ca and b in cb is fine
     { type: 'lazy', teams, check(assign) }              checked after each placement; assign[t] = cell or -1
   Deduction (propagate, deduce) only uses 'un' and 'bin': what a player can prove by simple reasoning. */

const BUDGET = { budget: true };

export function buildProblem(rows, cols, cons) {
  const N = rows * cols;
  return extendProblem({ rows, cols, N, dom: new Uint8Array(N * N).fill(1), adj: Array.from({ length: N }, () => []), lazyBy: Array.from({ length: N }, () => []) }, cons);
}

/** Returns a new problem = p + cons (p is not modified; cached transposes are stored on the constraints). */
export function extendProblem(p, cons) {
  const { N } = p;
  const dom = p.dom.slice();
  const adj = p.adj.slice();
  const lazyBy = p.lazyBy.slice();
  const copied = new Set();
  const own = (arr, i, store) => { if (!copied.has(store + i)) { copied.add(store + i); arr[i] = arr[i].slice(); } return arr[i]; };
  for (const k of cons) {
    if (k.type === 'un') {
      for (let c = 0; c < N; c++) if (!k.allow[c]) dom[k.t * N + c] = 0;
    } else if (k.type === 'bin') {
      if (!k.tba) {
        k.tba = new Uint8Array(N * N);
        for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) k.tba[y * N + x] = k.tab[x * N + y];
      }
      own(adj, k.a, 'adj').push({ o: k.b, tab: k.tab });
      own(adj, k.b, 'adj').push({ o: k.a, tab: k.tba });
    } else if (k.type === 'lazy') {
      for (const t of k.teams) own(lazyBy, t, 'lazy').push(k);
    }
  }
  return { rows: p.rows, cols: p.cols, N, dom, adj, lazyBy };
}

/* Places t in c (cell c already owned by t). Removes c from other teams, prunes binary neighbours, runs lazy checks. */
function forward(p, nd, assign, owner, t, c) {
  const { N } = p;
  for (let u = 0; u < N; u++) if (assign[u] < 0) nd[u * N + c] = 0;
  for (const { o, tab } of p.adj[t]) {
    if (assign[o] >= 0) { if (!tab[c * N + assign[o]]) return false; continue; }
    const base = o * N;
    let any = false;
    for (let co = 0; co < N; co++) {
      if (!nd[base + co]) continue;
      if (owner[co] >= 0 || !tab[c * N + co]) nd[base + co] = 0;
      else any = true;
    }
    if (!any) return false;
  }
  for (const k of p.lazyBy[t]) if (!k.check(assign)) return false;
  return true;
}

function search(p, dom, assign, owner, st) {
  if (++st.nodes > st.budget) throw BUDGET;
  const { N } = p;
  // most constrained team first
  let best = -1, bestCnt = Infinity;
  for (let t = 0; t < N; t++) {
    if (assign[t] >= 0) continue;
    let cnt = 0;
    const base = t * N;
    for (let c = 0; c < N; c++) if (dom[base + c] && owner[c] < 0) cnt++;
    if (cnt === 0) return 0;
    if (cnt < bestCnt) { bestCnt = cnt; best = t; }
  }
  if (best < 0) {
    if (st.sols) st.sols.push(Int16Array.from(assign));
    return 1;
  }
  // every free cell needs at least one candidate team
  for (let c = 0; c < N; c++) {
    if (owner[c] >= 0) continue;
    let any = false;
    for (let t = 0; t < N; t++) if (assign[t] < 0 && dom[t * N + c]) { any = true; break; }
    if (!any) return 0;
  }
  let total = 0;
  for (let c = 0; c < N && total < st.limit; c++) {
    if (owner[c] >= 0 || !dom[best * N + c]) continue;
    const nd = dom.slice();
    assign[best] = c;
    owner[c] = best;
    if (forward(p, nd, assign, owner, best, c)) total += search(p, nd, assign, owner, st);
    assign[best] = -1;
    owner[c] = -1;
  }
  return total;
}

/**
 * Counts solutions up to `limit` (returns a value ≥ limit when there are that many or more).
 * Returns -1 when the node budget runs out (treat as "unknown").
 * With keep:true also returns the solutions found (Int16Array team → cell).
 */
export function enumerate(p, { limit = 2, budget = 200000, keep = false } = {}) {
  const st = { nodes: 0, budget, limit, sols: keep ? [] : null };
  const assign = new Int16Array(p.N).fill(-1);
  const owner = new Int16Array(p.N).fill(-1);
  try {
    const count = search(p, p.dom, assign, owner, st);
    return { count, solutions: st.sols ?? [], nodes: st.nodes };
  } catch (e) {
    if (e === BUDGET) return { count: -1, solutions: st.sols ?? [], nodes: st.nodes };
    throw e;
  }
}

export const countSolutions = (p, opts) => enumerate(p, opts).count;

/**
 * Deduction: singletons (a team with one cell, a cell with one team) + arc consistency on binary constraints.
 * Returns the reduced domain (team × cell), or null on contradiction.
 */
export function propagate(p, dom0 = p.dom) {
  const { N } = p;
  const dom = dom0.slice();
  for (let iter = 0; iter < 30; iter++) {
    let changed = false;
    for (let t = 0; t < N; t++) {
      let cnt = 0, only = -1;
      for (let c = 0; c < N; c++) if (dom[t * N + c]) { cnt++; only = c; }
      if (cnt === 0) return null;
      if (cnt === 1) {
        for (let u = 0; u < N; u++) if (u !== t && dom[u * N + only]) { dom[u * N + only] = 0; changed = true; }
      }
    }
    for (let c = 0; c < N; c++) {
      let cnt = 0, only = -1;
      for (let t = 0; t < N; t++) if (dom[t * N + c]) { cnt++; only = t; }
      if (cnt === 0) return null;
      if (cnt === 1) {
        for (let c2 = 0; c2 < N; c2++) if (c2 !== c && dom[only * N + c2]) { dom[only * N + c2] = 0; changed = true; }
      }
    }
    for (let t = 0; t < N; t++) {
      for (const { o, tab } of p.adj[t]) {
        for (let ct = 0; ct < N; ct++) {
          if (!dom[t * N + ct]) continue;
          let sup = false;
          for (let co = 0; co < N && !sup; co++) if (dom[o * N + co] && tab[ct * N + co]) sup = true;
          if (!sup) { dom[t * N + ct] = 0; changed = true; }
        }
      }
    }
    if (!changed) break;
  }
  return dom;
}

/** Total number of remaining (team, cell) options after propagate(); lower = more pruning. -1 on contradiction. */
export function propagatedSize(p, dom0 = p.dom) {
  const dom = propagate(p, dom0);
  if (!dom) return -1;
  let total = 0;
  for (let i = 0; i < dom.length; i++) total += dom[i];
  return total;
}

/**
 * What a player can prove from known cells: `reveal` maps team → cell (those teams sit there for sure). Fixes them,
 * propagates, and returns { pins: Map(team → cell) of the other teams that now have a single cell, size } where size
 * is the remaining number of (team, cell) options. Returns null on contradiction.
 */
export function deduce(p, reveal) {
  const { N } = p;
  const dom = p.dom.slice();
  for (const [t, c] of reveal) {
    if (!dom[t * N + c]) return null;
    for (let k = 0; k < N; k++) dom[t * N + k] = 0;
    dom[t * N + c] = 1;
    for (let u = 0; u < N; u++) if (u !== t) dom[u * N + c] = 0;
  }
  const d = propagate(p, dom);
  if (!d) return null;
  const pins = new Map();
  let size = 0;
  for (let t = 0; t < N; t++) {
    let cnt = 0, only = -1;
    for (let c = 0; c < N; c++) if (d[t * N + c]) { cnt++; only = c; }
    if (cnt === 0) return null;
    size += cnt;
    if (cnt === 1 && !reveal.has(t)) pins.set(t, only);
  }
  return { pins, size };
}
