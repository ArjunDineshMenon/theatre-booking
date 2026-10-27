# Frame API

All routes are under `/api`. Responses are JSON, including errors (`{ "error": "message" }`). The server establishes an HttpOnly `frame_session` cookie automatically. Send that cookie with subsequent requests. Normal browser requests use the same origin; Vite proxies `/api` during development.

| Method | Path                               | Behaviour                                                         |
| ------ | ---------------------------------- | ----------------------------------------------------------------- |
| GET    | `/health`                          | API health and demo payment mode                                  |
| GET    | `/catalog`                         | 100 movies, source record, cities, venues, snacks and seven dates |
| GET    | `/me`                              | Current public user or `null`                                     |
| POST   | `/auth/register`                   | `{name,email,password}`; password minimum 10 characters           |
| POST   | `/auth/login`                      | `{email,password}`; rotate session ID                             |
| POST   | `/auth/logout`                     | Expire session and release holds                                  |
| GET    | `/movies/:id/shows?city=Bengaluru` | Available future screenings for a film and city                   |
| GET    | `/shows/:id/seats`                 | Screening and all 120 seat states and server prices               |
| POST   | `/holds`                           | `{showId,seats:["F7","F8"]}`; reserve for five minutes            |
| DELETE | `/holds/:id`                       | Release a hold owned by this session                              |
| POST   | `/bookings`                        | Confirm a valid hold in demo payment mode                         |
| GET    | `/bookings`                        | Current session/account booking history                           |
| GET    | `/bookings/:id`                    | Authorized booking and full ticket details                        |
| GET    | `/bookings/:id/qr`                 | Authorized ticket QR image as PNG data URL                        |
| POST   | `/bookings/:id/cancel`             | Cancel until 30 minutes before showtime, releasing seats          |
| GET    | `/wishlist`                        | Account's saved film IDs; authentication required                 |
| PUT    | `/wishlist/:id`                    | Save a film; authentication required                              |
| DELETE | `/wishlist/:id`                    | Remove a saved film; authentication required                      |
| GET    | `/admin`                           | Admin metrics and recent bookings/screenings                      |
| POST   | `/admin/shows`                     | Add a custom screening, rejecting auditorium overlaps             |
| POST   | `/admin/shows/:id/cancel`          | Cancel show, all bookings and active holds                        |
| POST   | `/admin/check-in`                  | `{reference,token}` from QR; validate and mark checked in         |

Booking request:

```json
{
  "holdId": "uuid-returned-by-holds",
  "name": "Film Fan",
  "email": "fan@example.com",
  "items": { "popcorn": 1, "combo": 0, "nachos": 0 },
  "promo": "FIRSTFRAME"
}
```

Prices are integer INR amounts. Classic rows A–D cost ₹220, Prime rows E–H ₹320, and Recliner rows I–J ₹480. Prices include all demo charges. The server computes the total independently of any submitted `total`. FIRSTFRAME discounts tickets by 10%, up to ₹150. Snacks are excluded. Every booking has a `breakdown`, reference, historical seats, ownership record, status and private token.

A session can hold up to eight seats in one order; creating a new hold replaces its earlier hold. Occupied seats are `booked`, another session's hold is `held`, and the requesting session's own hold is `yours`. Available seats are `free`. A `409` response means a seat was taken, a hold expired, a screening is closed or a business constraint prevents the action. Refresh seat availability and offer another selection. Repeating confirmation for the same hold and session returns its original booking, preventing duplicate bookings.

Guest ticket retrieval and cancellation also accept an `X-Ticket-Token` header. Private ticket links place that token in the URL fragment; the frontend sends it in the header, keeping it out of server request URLs. Treat this token as a bearer credential. Account and session ownership are checked independently; email address alone never grants access to a ticket.

Custom screening request:

```json
{
  "movieId": "tt0111161",
  "city": "Bengaluru",
  "theatre": "The Screening Room",
  "address": "Example cinema address",
  "screen": 12,
  "format": "Dolby Atmos",
  "startsAt": "2026-10-29T15:00:00+05:30"
}
```

Use a future date within seven days. City and cinema must be from the catalog; screen is 1–12; format is 2D, IMAX or Dolby Atmos. The app displays all times in India Standard Time. Add the full runtime plus ten minutes between screenings in the same city, cinema and auditorium. Check-in accepts only a confirmed, unused ticket in the two-hour window before or after its start.

The API uses SQLite transactions with unique `(show_id,seat)` constraints. Expired holds are removed when inventory is accessed or a confirmation is attempted. Cancellations keep historical seats while removing active occupancy. Real payment webhooks and email/SMS delivery are intentionally not connected; `payment` is always `demo`.
