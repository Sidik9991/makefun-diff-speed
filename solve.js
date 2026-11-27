// Fast drop-in for makefun-diff 1.0.0 (MIT, derived from jsdiff 9.0.0).
// Same patch rule, same tie-break (deletion wins), implemented on interned
// line ids with a flat Int32Array Myers search and stored V snapshots.

const CONTEXT = 3;

function tokenizeIds(text, map, texts) {
  const ids = [];
  let start = 0;
  const len = text.length;
  while (start < len) {
    const nl = text.indexOf('\n', start);
    if (nl === -1) {
      const line = text.slice(start);
      let id = map.get(line);
      if (id === undefined) { id = texts.length; map.set(line, id); texts.push(line); }
      ids.push(id);
      break;
    }
    const line = text.slice(start, nl + 1);
    let id = map.get(line);
    if (id === undefined) { id = texts.length; map.set(line, id); texts.push(line); }
    ids.push(id);
    start = nl + 1;
  }
  return Int32Array.from(ids);
}

/** Myers greedy search on id arrays; returns runs [{kind:0 keep,1 del,2 ins, count}] for the middle region. */
function myersRuns(A, B, n, m) {
  // V snapshots: snaps[d] is Int32Array(2d+1), index k+d, storing x = old lines
  // consumed (>=0), -1 = unreachable. Every in-range entry is written by its
  // d-loop before any later read, so no initialisation is needed.
  const snaps = [];
  // d = 0: snake from (0,0) on diagonal 0.
  let x = 0;
  let y = 0;
  while (x < n && y < m && A[x] === B[y]) { x++; y++; }
  const s0 = new Int32Array(1);
  s0[0] = x;
  snaps.push(s0);
  if (x >= n && y >= m) return [];
  let D = -1;
  let finalK = 0;
  for (let d = 1; d <= n + m; d++) {
    const Vprev = snaps[d - 1];
    const Vcur = new Int32Array(2 * d + 1);
    let done = false;
    // k = -d: only the insertion candidate (from diagonal -d+1) exists.
    {
      const vI = Vprev[0];
      if (vI >= 0 && vI - (-d + 1) < m) {
        let xx = vI;
        let yy = xx + d; // y = x - k = x + d
        while (xx < n && yy < m && A[xx] === B[yy]) { xx++; yy++; }
        Vcur[0] = xx;
        if (xx >= n && yy >= m) { D = d; finalK = -d; done = true; }
      } else {
        Vcur[0] = -1;
      }
    }
    if (!done) {
      // Interior diagonals: ki = k+d = 2..2d-2 step 2.
      // Deletion predecessor of ki is the insertion predecessor of ki-2: carry it.
      let vD = Vprev[0];
      for (let ki = 2; ki <= 2 * d - 2; ki += 2) {
        const k = ki - d;
        const vI = Vprev[ki];
        let x0 = -1;
        if (vD >= 0 && vD < n) x0 = vD + 1;
        if (vI >= 0 && vI - k - 1 < m && vI > x0) x0 = vI;
        vD = vI;
        if (x0 < 0) { Vcur[ki] = -1; continue; }
        let xx = x0;
        let yy = xx - k;
        while (xx < n && yy < m && A[xx] === B[yy]) { xx++; yy++; }
        Vcur[ki] = xx;
        if (xx >= n && yy >= m) { D = d; finalK = k; done = true; break; }
      }
    }
    if (!done) {
      // k = d: only the deletion candidate (from diagonal d-1) exists.
      const vD = Vprev[2 * d - 2];
      if (vD >= 0 && vD < n) {
        let xx = vD + 1;
        let yy = xx - d;
        while (xx < n && yy < m && A[xx] === B[yy]) { xx++; yy++; }
        Vcur[2 * d] = xx;
        if (xx >= n && yy >= m) { D = d; finalK = d; done = true; }
      } else {
        Vcur[2 * d] = -1;
      }
    }
    snaps.push(Vcur);
    if (done) break;
  }
  if (D < 0) throw new Error('makefun-diff: the search ended without reaching both ends');

  // Backtrack: collect segments in reverse (snake keep, then the edit), then reverse+merge.
  const rev = []; // {kind: 0 keep, 1 del, 2 ins, count}
  let k = finalK;
  for (let d = D; d >= 1; d--) {
    const Vd = snaps[d];
    const Vp = snaps[d - 1];
    const x = Vd[k + d];
    const vDelPrev = (k - 1 >= -(d - 1)) ? Vp[(k - 1) + (d - 1)] : -1;
    const vInsPrev = (k + 1 <= d - 1) ? Vp[(k + 1) + (d - 1)] : -1;
    let xDel = -1;
    let xIns = -1;
    if (vDelPrev >= 0 && vDelPrev < n) xDel = vDelPrev + 1;
    if (vInsPrev >= 0 && vInsPrev - (k + 1) < m) xIns = vInsPrev;
    if (xDel < 0 && xIns < 0) throw new Error('makefun-diff: backtrack lost the path');
    let kind;
    let x0;
    if (xDel >= xIns) { kind = 1; x0 = xDel; k = k - 1; }
    else { kind = 2; x0 = xIns; k = k + 1; }
    const keep = x - x0;
    if (keep > 0) rev.push({ kind: 0, count: keep });
    rev.push({ kind, count: 1 });
  }
  // d = 0 snake
  const keep0 = snaps[0][0];
  if (keep0 > 0) rev.push({ kind: 0, count: keep0 });
  // reverse and merge adjacent same-kind
  const runs = [];
  for (let i = rev.length - 1; i >= 0; i--) {
    const r = rev[i];
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === r.kind) last.count += r.count;
    else runs.push({ kind: r.kind, count: r.count });
  }
  return runs;
}

export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const map = new Map();
  const texts = [];
  const a = tokenizeIds(input.old, map, texts);
  const b = tokenizeIds(input.new, map, texts);
  const n = a.length;
  const m = b.length;
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;
  const n2 = n - prefix - suffix;
  const m2 = m - prefix - suffix;
  const runs = [];
  if (prefix > 0) runs.push({ kind: 0, count: prefix });
  if (n2 > 0 || m2 > 0) {
    const mid = myersRuns(a.subarray(prefix, n - suffix), b.subarray(prefix, m - suffix), n2, m2);
    for (const r of mid) runs.push(r);
  }
  if (suffix > 0) runs.push({ kind: 0, count: suffix });

  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === 0) { o += r.count; p += r.count; continue; }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === 1) { c.dels += r.count; o += r.count; deleted += r.count; }
    else { c.ins += r.count; p += r.count; inserted += r.count; }
  }

  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) {
        const line = texts[a[at]];
        out.push(line.endsWith('\n') ? '=' + line : '=' + line + '\n%\n');
      }
      for (let i = 0; i < c.dels; i++) {
        const line = texts[a[c.o + i]];
        out.push(line.endsWith('\n') ? '-' + line : '-' + line + '\n%\n');
      }
      for (let i = 0; i < c.ins; i++) {
        const line = texts[b[c.p + i]];
        out.push(line.endsWith('\n') ? '+' + line : '+' + line + '\n%\n');
      }
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) {
      const line = texts[a[at]];
      out.push(line.endsWith('\n') ? '=' + line : '=' + line + '\n%\n');
    }
  }
  return out.join('');
}
