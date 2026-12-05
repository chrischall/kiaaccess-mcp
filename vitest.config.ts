import { defineFleetConfig } from '@chrischall/mcp-utils/test/vitest';

// Coverage-enforced: `npm run test:coverage` (wired into CI) fails the build on
// any regression below 100% over src/ (minus the stdio entry src/index.ts).
// Genuinely-unreachable defensive branches are excluded inline with
// `/* v8 ignore next */`. The bare `npm test` stays coverage-free for fast
// local iteration. The fleet preset also excludes `.claude/**` agent worktrees.
export default defineFleetConfig({
  coverage100: true,
  exclude: ['**/worktrees/**'],
});
