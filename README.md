# FRAME — Great films. Your seat.

A full-stack repertory cinema booking application with a React frontend, Express API and durable SQLite database. Includes 100 films from the **official IMDb Top 250 chart, observed on 27 October 2026**.

## Run locally

Requires **Node.js 22.13 or later** (Node 22 LTS recommended). SQLite is bundled with Node; no separate database installation or API key is needed.

```sh
npm install
npm run dev
```

Open **http://localhost:5173**. The API runs on **http://localhost:3001**. A database is created automatically at `data/cinema.sqlite`. Keep that file to retain accounts, bookings and availability across restarts; it is deliberately excluded from Git.

For a production frontend build served by Express:

```sh
npm run build
npm start
```

Then open **http://localhost:3001**. Stop the development API before starting the production server on the same port. Optional settings can be placed in `.env` using `.env.example` as a reference. Behind HTTPS, set `NODE_ENV=production` and `APP_ORIGIN=https://your-domain.example` so cookies are secure and origin checks allow your frontend. Set Express trust proxy appropriately for your own trusted reverse proxy; do not enable blanket trust on an untrusted network. The Vite development proxy expects API port 3001.

## Included

- Responsive cinema interface, featured film carousel and official movie poster artwork.
- Search across titles, cast, genres and release years; filter by genre; sort by rank, rating, title or runtime.
- Three cities, four fictional cinema venues per city, seven days of automatic screenings and multiple auditorium formats.
- Movie descriptions, cast, runtimes, age certificates and IMDb ratings.
- Interactive 120-seat auditoriums with Classic, Prime and Recliner pricing, wheelchair spaces, grey disabled sold seats, amber holds and lime selected seats.
- Adjacent-seat suggestions that respect aisles and availability; up to eight tickets per order.
- SQLite transactions, unique show/seat constraints, five-minute seat holds, three-second availability refresh, server-calculated prices and idempotent booking confirmation.
- Optional snacks, FIRSTFRAME offer (10% of tickets, capped at ₹150), zero booking fees and an itemized checkout.
- Guest bookings, accounts with scrypt password hashing, HttpOnly sessions and account-specific wishlists and history.
- QR tickets, downloadable printable HTML tickets, private guest ticket links and calendar downloads.
- Self-service cancellation and full demo refunds until 30 minutes before showtime; cancelled seats become available again.
- Administrator dashboard, custom screening creation with auditorium overlap checks, show cancellation and ticket check-in.
- Request validation, rate limits, role checks, origin protections and security headers.
- Automated integration tests and GitHub Actions build/test workflow.

## Administrator access

Register an account in the app, then run this **locally on the server machine**:

```sh
npm run admin -- your-registered-email@example.com
```

Refresh the app. Dashboard appears in the navigation. There are no default administrator credentials. The dashboard can schedule screenings within the next seven days, cancel screenings with demo refunds, and validate the JSON payload from a ticket QR code. Check-in opens two hours before the screening and closes two hours after it starts, rejects reused tickets, and rejects cancelled tickets.

Automatic programmes keep stable slots independently of chart ranks. Movies longer than 230 minutes get dedicated auditoriums. Custom shows require a ten-minute turnaround after the previous film's full runtime. Administrator screens 1–12 are available for demonstration scheduling.

## Verification

```sh
npm test
npm run build
npm run format:check
```

The 15 automated tests cover 100 unique ranked films, competing seat requests, sold seats, expired holds, duplicate submissions, price tampering, guest ownership, private tickets, cancellations, account switching, wishlist isolation, role and origin checks, complete schedule coverage, overlapping screenings, check-in and database restart persistence. After building, `npm run smoke` also checks the production HTML, JavaScript, API, SPA fallback and security headers.

Browser verification also exercised movie discovery → showtime → best seats → snacks and offer → ₹756 confirmation → QR ticket → reload → My tickets → cancellation.

## Catalog and research

The raw browser-observed chart is tracked in `data/imdb-chart-2026-10-27.json`. `data/movies.json` is the ready-to-use catalog; `data/catalog-source.json` records provenance. Rankings and ratings are a dated snapshot, not a continuously live feed. IMDb displays rounded vote counts, preserved as `voteLabel`. Genres are supplemented from the attributed dataset described in the source record and earlier chart metadata.

`npm run catalog:refresh` rebuilds the catalog from the **tracked snapshot** and fetches supplemental genre metadata; it does not claim to fetch a fresh official chart. To update the ranking, supply a newly observed chart snapshot in the same schema, update its date/provenance in the importer, and review the resulting data changes. Restart the server after catalog changes. Preserve film metadata for titles with historical bookings when retiring a title from a future catalog.

[Research and product decisions](docs/RESEARCH.md) documents the official Fandango and BookMyShow sources and the improvements implemented here: clear totals, visible cancellation rules, group seat suggestions and immediate ticket access.

## Demo scope and production integration

The booking engine and database are functional. **Cinemas, screenings, payments, refunds and tickets are demonstration inventory. No real money is collected.** No payment-card fields are collected or stored. Confirmation emails/SMS, password-recovery emails, live theatre inventory and a production payment gateway are not connected.

For commercial operation, connect licensed theatre inventory and screening rights, a payment provider with verified webhooks and reconciliation, and a transactional notification service. Finalize a booking only after the payment webhook succeeds; retain the atomic seat allocation and idempotency safeguards. Serve over HTTPS, configure the trusted proxy/origin, back up SQLite with its supported backup mechanism, and plan account recovery, data retention and operational monitoring. This implementation targets one Node server and a local SQLite database, not shared database files across multiple hosts.

Film information is courtesy of IMDb; posters and backdrop art belong to their respective owners. The included metadata is for educational, personal, non-commercial demonstration use. See [IMDb's non-commercial dataset guidance](https://developer.imdb.com/non-commercial-datasets/) and obtain appropriate licenses before commercial reuse.
