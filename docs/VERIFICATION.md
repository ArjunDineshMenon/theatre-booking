# Verification record

Verified locally on 27 October 2026 using Node.js 22.23.3.

- **15 integration tests passed** (`npm test`). Uses isolated in-memory databases plus a temporary on-disk database for restart verification.
- **Production frontend build passed** (`npm run build`).
- **Production smoke check passed** (`npm run smoke`): Express serves HTML and compiled JavaScript, API health, the 100-film catalog, SPA fallback and security headers.
- **Formatting passed** (`npm run format:check`).
- Dependency installation reported **0 known vulnerabilities**.
- The first GitHub Actions run could not start a runner because GitHub reported: "The job was not started because recent account payments have failed or your spending limit needs to be increased." No workflow steps ran. Local verification passed; hosted CI remains unverified until the account billing/spending-limit issue is resolved. See [the Actions run](https://github.com/ArjunDineshMenon/theatre-booking/actions/runs/40492887494).

## Browser journey

The app was exercised in the in-app browser at desktop and narrow mobile widths:

1. Browse official chart films and open Interstellar.
2. Choose tomorrow's screening in Bengaluru.
3. Inspect the 120-seat map: sample sold seats F5/F6 grey and disabled; available seats selectable.
4. Use Best seats to select adjacent F7/F8 seats for ₹640.
5. Reserve seats, observe five-minute checkout countdown, add ₹180 popcorn, apply FIRSTFRAME for ₹64 off.
6. Confirm the ₹756 demo order and receive a QR ticket with download, private-link and calendar actions.
7. Reload and open My tickets: confirmed seats and total persist.
8. Cancel through the confirmation dialog: the order becomes cancelled with a full demo refund.
9. Reopen the same screening: F7/F8 are free again and can be selected. Previously sold F5/F6 remain disabled.
10. Check desktop artwork loading, layout overflow, hero selection and trailers: all observed images loaded; body width matched viewport width; no console errors or warnings were captured.

Official IMDb chart entries were read from the browser's rendered detailed chart on the verification date. The first 100 unique ranks were saved with source provenance. All 100 titles have screening coverage across all three cities; automatic auditorium schedules are checked for runtime overlaps, including the 253-minute Kill Bill screening.

![Desktop home](screenshots/frame-home.png)

![Movie discovery](screenshots/frame-movies.png)

![Seat map with grey booked seats and lime selected seats](screenshots/frame-seats.png)

## Limits

The screenshots show demo inventory. Real ticket payments, refunds, theatre inventory, email delivery and commercial screening licenses have not been integrated. The backend's correctness and persistence checks apply to the supported single-server SQLite deployment. GitHub Actions performs formatting, integration tests, production build and smoke checks on pushes to main and pull requests.
