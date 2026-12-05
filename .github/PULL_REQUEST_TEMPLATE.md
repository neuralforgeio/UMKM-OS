<!--
Thank you for contributing! 🎉

Before opening the PR, please make sure:
- `npm run build` succeeds in frontend/ (includes tsc)
- `go vet ./...` and `go test ./...` pass in backend/
- No secrets (.env values, gsk_ keys, passwords) are in the diff
- New behavior is covered by tests (vitest for frontend, go test for backend)
-->

## What does this PR do?

<!-- One or two sentences: the problem and the fix/feature. -->

## Why is it needed?

<!-- Link the issue it closes, e.g. "Closes #123", or explain the context. -->

Closes #

## What changed?

<!-- Bullet points of the key changes. Include screenshots for UI changes. -->

-

## How was it tested?

<!-- Which gates did you run (vitest / tsc / next build / go test / selftest --db)? Paste the summary lines. -->

- [ ] `go vet ./...` (backend)
- [ ] `go test ./...` (backend)
- [ ] `npx vitest run` (frontend)
- [ ] `npx tsc --noEmit` (frontend)
- [ ] `npx next build` (frontend)
- [ ] Manual test on a real deployment (Docker Compose)

## Security checklist

- [ ] No passwords, API keys (`gsk_...`), JWT tokens, or customer data in this diff
- [ ] New endpoints/inputs validate ownership (outlet/user scope)
- [ ] `.env` and backup files are not committed
