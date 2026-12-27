// Entrypoint so `bun test tests/conformance` discovers all *.conformance.ts suites
// without matching vitest's `tests/**/*.test.ts` glob or Playwright's `./tests/browser` dir.
import "./health-cors.conformance";
import "./auth-profile.conformance";
import "./chat.conformance";
import "./rooms.conformance";
import "./cases-assets.conformance";
import "./cases-workflow.conformance";
