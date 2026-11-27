# Installation and Phase 1 verification

## Troubleshooting formatter and Windows native dependencies

The Phase 0 checker parses the mapping table's cells, so Prettier alignment, tabs and CRLF do not invalidate the requirement numbers. It still rejects missing/duplicate sections or empty evidence. If `requirement section 1` appears after formatting, use the corrected scripts/check-phase0.mjs and rerun `npm run check:phase0`.

On the inspected Windows x64 installation, Lightning CSS is 1.33.0 but both node_modules and the lockfile lack lightningcss-win32-x64-msvc. A plain `npm install --include=optional` did not restore it. From a terminal with authorized registry access, the targeted workaround is:

```powershell
npm.cmd install --include=optional --save-optional --save-exact lightningcss-win32-x64-msvc@1.33.0
node -e "require('lightningcss'); console.log('Lightning CSS native OK')"
npm.cmd ci --include=optional
node -e "require('lightningcss'); console.log('Lightning CSS native OK after clean install')"
npm.cmd run format
npm.cmd run verify:phase1
```

Run one command at a time and stop on failure. The install command intentionally records the already-required native companion as an exact optional dependency and updates the real lockfile; it is not a new CSS library. Recheck its version against the installed Lightning CSS version when updating dependencies. Other OS/CPU combinations use their own native companions; do not copy this Windows package into another platform or copy a different binary version from another project. A successful install message alone is not proof: the module-load checks and subsequent clean install/build must pass.

References reviewed 2026-11-26: https://docs.npmjs.com/cli/v11/commands/npm-install/ (`--save-optional`, `--save-exact`, `--include`) and https://github.com/npm/cli/issues/4828 (historical platform-optional lockfile issue; similarity does not establish the exact cause here). Registry download/clean-install repair was not completed by the agent because its environment still returns ENOTFOUND. No existing lockfile or node_modules was deleted for diagnosis.

## Build and load

1. Install Node.js 22.19+ and npm 11+.
2. If no lockfile exists, run `npm install` using an authorized registry to generate it. Then run `npm ci` to verify a clean installation, followed by `npm run build` from the repository root. A locally copied partial node_modules cannot satisfy this gate.
3. Open Chrome `chrome://extensions`, enable Developer mode, click Load unpacked, and select `apps/extension/dist` (not the source directory).
4. Pin AI Browser Gateway. Open its popup, then Dashboard and Settings. All resources are local; no development server or backend is needed.
5. Change compact view, save, reload Settings and Dashboard, and confirm persistence. Restore defaults to remove only the versioned settings key.
6. Check extension errors and service-worker console. The only permission is storage. All provider execution remains disabled and no job history is fabricated.

After code changes rebuild, click Reload on the extension card and reload existing extension pages. To uninstall, remove the extension through Chrome; its local extension data is removed. Do not use real photos, provider sessions, or secrets for skeleton verification.

## Automated actual-browser smoke

`npm run test:chrome` is the existing command name for the installed-extension smoke. It uses Playwright only as a test tool and now defaults to Playwright's bundled Chromium. Install that test browser with `npx playwright install chromium` after installing dependencies. An explicit `GATEWAY_CHROME_PATH` can instead point to an absolute Chrome for Testing executable path. No provider browser/profile is used.

The smoke creates an isolated temporary profile, audits the actual built package, loads the unpacked extension, verifies the service worker, popup, dashboard, settings persistence/reset, message rejection and browser errors, captures screenshots and writes `test-results/chrome-smoke.json`. Missing dependencies, missing build and unavailable browser produce an actionable BLOCKED report before launch. Behavioral test failures remain FAILED. The profile is removed only after validating that its absolute path is inside the OS temporary directory.

Official Playwright guidance: https://playwright.dev/docs/chrome-extensions (reviewed 2026-11-26). Branded Google Chrome and Edge removed the command-line flags required for automated side-loading. Bundled Chromium is appropriate for this automated test; it does not substitute for the manual Chrome Load unpacked gate above. A custom browser's failure to load the extension is never a passing installation.

An automated installed-extension smoke is separate from a human clicking Load unpacked. If installation cannot run, PROJECT_STATUS must mark Phase 1 BLOCKED, list the exact failure and leave Phase 2 NOT_STARTED. Follow the manual checklist to supply missing evidence. Never equate a localhost/web UI preview or mocked Chrome APIs with installed-extension testing.

## Combined readiness report

Run `npm run verify:phase1` after dependency setup. The command runs independent checks even if build fails, but skips browser launch after a failed build so stale output cannot be accepted. It writes a timestamped `test-results/phase1-verification.json` with each command's result. A nonzero exit and BLOCKED summary mean the gate remains unmet. Successful automation reports REVIEW_REQUIRED for the phase gate because the manual Chrome installation and a clean `npm ci` still need recorded evidence. No command here installs a backend, changes provider permissions or starts Phase 2.

The package auditor scans all packaged JS, HTML and CSS, checks the Phase 1 manifest/CSP and rejects selected unsafe executable/resource patterns and missing/out-of-package references. It is a targeted static check, not a comprehensive JavaScript security proof. Its unit tests use synthetic package fixtures; only auditing a successful Vite build counts as actual bundle evidence.
