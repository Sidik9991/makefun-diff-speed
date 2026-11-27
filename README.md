# Fast line diff — entry for make.fun diff-speed-01-run-20261126

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/Sidik9991/makefun-diff-speed/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/Sidik9991/makefun-diff-speed/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)

This repository is my entry to the make.fun bounty **diff-speed-01-run-20261126**: produce exactly the same unified-diff patch as the reference program (makefun-diff 1.0.0), only faster. The entry keeps the house driver (`main.ts`, copied unchanged from the kit baseline — it switches off V8 incremental marking, reads the cases, and writes the answers) and replaces only `solve.js` with a faster implementation of the same `run(input)` contract. No dependencies; plain ES module JavaScript.

## How it works

Comparing strings line by line is slow when every comparison is a string comparison, so the solver first turns the problem into integer arithmetic:

1. **Line interning.** Both texts are scanned once with an `indexOf`/`slice` walk, and every distinct line is assigned a small integer id through one shared `Map`. The two texts become two arrays of ids, and from then on equality is a single integer comparison.
2. **Common prefix/suffix trim.** Matching heads and tails of the two id arrays are stripped before the real search, so unchanged regions never enter the quadratic part of the algorithm.
3. **Myers greedy search on ids.** The edit search runs the classic Myers greedy walk over the id arrays. For each depth it keeps a snapshot of the V array as a typed `Int32Array`, which is what makes the later backtrack cheap and allocation-light. Where the reference implementation can step either way on a tie, this solver prefers deletion, matching the reference's choice exactly — that tie rule is what keeps the chosen path, and therefore the emitted patch, identical.
4. **Identical patch emission.** The backtracked edit script is rendered with the same rules as the reference: same patch header, same hunk splitting with 3 lines of context, hunks merged when separated by at most 6 unchanged lines, and the `%` marker on lines that lack a trailing newline.

## Measured results

Correctness was checked byte-for-byte against the reference makefun-diff 1.0.0, not by eye:

- **41/41 test cases byte-identical** — the 4 practice cases from the kit (matching `expected.json` exactly), 16 generated cases from two fresh seeds produced with the kit's own generator, and 21 hand-written edge cases (empty texts, missing trailing newlines, CRLF and CR-only lines, duplicate line runs, a 100k-character line, insert-only and delete-only inputs, and more).

Speed was measured as CPU time under `node --no-incremental-marking`, interleaved medians over 5 rounds, against the kit's baseline `solve.js` on this machine:

| Case set | Baseline | This solver | Speedup |
|---|---|---|---|
| Practice (4 cases) | ~1,462 ms | ~275 ms | ~4.9× |
| Generated (16 cases) | ~5,000 ms | ~1,082 ms | ~4.7× |
| Combined (20 cases) | ~6,462 ms | ~1,358 ms | **~4.76×** |

## Layout

- `main.ts` — the standard house driver, unchanged.
- `solve.js` — the fast solver described above.
- `package.json` — marks the package as an ES module, as in the baseline.
