# Booking experience research

Research date: 27 October 2026.

Primary sources:

- Fandango ticket and concessions policy: https://www.fandango.com/policies/ticket-and-concessions-policy (updated 22 July 2026). Explains convenience fees, full-order refund eligibility, theatre-specific deadlines, digital tickets, and concessions.
- BookMyShow PVR cancellation guide: https://support.bookmyshow.com/support/solutions/articles/4000188405-pvr-cancellation. Describes cancellation windows, retained booking fees, refund percentages, and order management.
- IMDb chart: https://www.imdb.com/chart/top/. Automated access returned 403; no claim of live verification is made.

Product decisions:

1. Show the complete price and itemized breakdown before checkout. Frame demo uses no convenience fee.
2. Provide explicit cancellation terms next to checkout and the ticket: full demo refund until 30 minutes before the screening.
3. Offer a best-seats-together suggestion, accessible seat labels, and a visible reserved/held/selected legend.
4. Hold seats in the database for five minutes. Protect bookings with transactions and a unique show/seat constraint; refresh availability while the seat picker is open.
5. Support guest checkout and protected guest ticket retrieval as well as account booking history.
6. Let audiences explore a repertory collection of 100 IMDb chart films instead of only new releases.

These are deliberate differences for this implementation, not a claim that every competitor lacks these features. All theatres, screenings, offers, payments, and tickets in this app are demonstration inventory. Film metadata attribution and snapshot provenance are recorded in data/catalog-source.json. Commercial screening rights and production payments are outside the demo.
