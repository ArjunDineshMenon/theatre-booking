import { readFileSync } from 'node:fs';
import { randomUUID, randomBytes } from 'node:crypto';
import { transaction } from './db.js';

export const movies = JSON.parse(readFileSync(new URL('../data/movies.json', import.meta.url)));
export const catalogSource = JSON.parse(
  readFileSync(new URL('../data/catalog-source.json', import.meta.url)),
);
export const cities = ['Bengaluru', 'Mumbai', 'Delhi'];
export const venues = [
  'The Grand Cinema',
  'Lumière Cinemas',
  'Parkside Pictures',
  'The Screening Room',
];
export const snacks = [
  { id: 'popcorn', name: 'Classic salted popcorn', price: 180 },
  { id: 'combo', name: 'Popcorn + chilled cola', price: 280 },
  { id: 'nachos', name: 'Nachos & cheese', price: 220 },
];
export const seatIds = 'ABCDEFGHIJ'
  .split('')
  .flatMap((row) => Array.from({ length: 12 }, (_, i) => `${row}${i + 1}`));
const seatSet = new Set(seatIds);
export const seatPrice = (seat) => (seat[0] >= 'I' ? 480 : seat[0] >= 'E' ? 320 : 220);
export const fault = (status, message) => Object.assign(new Error(message), { status });
export function todayIST(offset = 0) {
  return new Date(Date.now() + 19800000 + offset * 86400000).toISOString().slice(0, 10);
}
export function programme(movie) {
  // Keep scheduling slots stable when chart rankings change.
  const index = movie.programmeIndex ?? movie.rank - 1;
  const screen = Math.floor(index / 4);
  const venue = Math.floor(screen / 8);
  const extraScreen =
    movie.runtime > 230
      ? 9 +
        movies.filter(
          (m) =>
            m.runtime > 230 &&
            Math.floor(Math.floor((m.programmeIndex ?? m.rank - 1) / 4) / 8) === venue &&
            (m.programmeIndex ?? m.rank - 1) < index,
        ).length
      : null;
  return {
    venue,
    theatre: venues[venue],
    screen: extraScreen || (screen % 8) + 1,
    hour: 8 + (index % 4) * 4,
    format: screen % 3 === 0 ? 'IMAX' : screen % 3 === 1 ? 'Dolby Atmos' : '2D',
  };
}
export function ensureShows(db, movie, city) {
  const addresses = {
    Bengaluru: [
      'Indiranagar, 100 Feet Road',
      'Koramangala, 5th Block',
      'Whitefield, Main Road',
      'Jayanagar, 4th Block',
    ],
    Mumbai: [
      'Bandra West, Linking Road',
      'Lower Parel, High Street',
      'Andheri West, Link Road',
      'Powai, Central Avenue',
    ],
    Delhi: [
      'Saket, District Centre',
      'Connaught Place, Outer Circle',
      'Vasant Kunj, Nelson Mandela Road',
      'Dwarka, Sector 12',
    ],
  };
  const plan = programme(movie);
  const venue = plan.venue;
  for (let day = 0; day < 7; day++) {
    const date = todayIST(day);
    const starts = `${date}T${String(plan.hour).padStart(2, '0')}:00:00+05:30`;
    const id = `${movie.id}-${city}-${date}`;
    db.prepare(
      'INSERT OR IGNORE INTO shows(id,movie_id,city,theatre,address,screen,format,starts_at) VALUES(?,?,?,?,?,?,?,?)',
    ).run(
      id,
      movie.id,
      city,
      venues[venue],
      addresses[city][venue],
      plan.screen,
      plan.format,
      starts,
    );
    // Persist sample sold seats as demo inventory; never fabricate availability in the UI.
    for (const seat of ['F5', 'F6', 'G7', 'G8', 'H6', 'H7', 'I3', 'I4', 'C10', 'C11'])
      db.prepare('INSERT OR IGNORE INTO reserved_seats VALUES(?,?)').run(id, seat);
  }
}
export function scheduleShow(db, input) {
  const movie = movies.find((m) => m.id === input.movieId);
  if (!movie) throw fault(404, 'Movie not found.');
  const start = Date.parse(input.startsAt);
  if (!Number.isFinite(start) || start <= Date.now() || start > Date.now() + 7 * 86400000)
    throw fault(400, 'Choose a future screening within the next 7 days.');
  return transaction(db, () => {
    // Materialize the automatic programme first, so custom screenings cannot overlap it.
    for (const film of movies) ensureShows(db, film, input.city);
    const end = start + (movie.runtime + 10) * 60000;
    const screenings = db
      .prepare('SELECT * FROM shows WHERE city=? AND theatre=? AND screen=? AND cancelled=0')
      .all(input.city, input.theatre, input.screen);
    if (
      screenings.some((s) => {
        const otherStart = Date.parse(s.starts_at);
        const otherMovie = movies.find((m) => m.id === s.movie_id);
        return start < otherStart + (otherMovie.runtime + 10) * 60000 && end > otherStart;
      })
    )
      throw fault(
        409,
        'This auditorium has an overlapping screening. Allow 10 minutes between films.',
      );
    const id = randomUUID();
    const startsAt = new Date(start + 19800000).toISOString().replace('Z', '+05:30');
    db.prepare(
      'INSERT INTO shows(id,movie_id,city,theatre,address,screen,format,starts_at) VALUES(?,?,?,?,?,?,?,?)',
    ).run(
      id,
      movie.id,
      input.city,
      input.theatre,
      input.address,
      input.screen,
      input.format,
      startsAt,
    );
    return getShow(db, id);
  });
}
export function getShow(db, id) {
  const show = db.prepare('SELECT * FROM shows WHERE id=?').get(id);
  if (!show) throw fault(404, 'Screening not found.');
  return { ...show, movie: movies.find((m) => m.id === show.movie_id) };
}
export function requireOpen(show) {
  if (show.cancelled || Date.parse(show.starts_at) <= Date.now())
    throw fault(409, 'This screening is no longer available. Please choose another.');
}
export function cleanup(db) {
  db.prepare('DELETE FROM holds WHERE expires<=?').run(Date.now());
}
export function availability(db, showId, sessionId) {
  cleanup(db);
  const reserved = new Set(
    db
      .prepare(
        'SELECT seat FROM reserved_seats WHERE show_id=? UNION SELECT seat FROM booked_seats WHERE show_id=?',
      )
      .all(showId, showId)
      .map((s) => s.seat),
  );
  const held = new Map(
    db
      .prepare(
        'SELECT hs.seat,h.session_id,h.expires FROM hold_seats hs JOIN holds h ON h.id=hs.hold_id WHERE hs.show_id=?',
      )
      .all(showId)
      .map((s) => [s.seat, s]),
  );
  return seatIds.map((id) => ({
    id,
    price: seatPrice(id),
    accessible: id === 'A1' || id === 'A12',
    status: reserved.has(id)
      ? 'booked'
      : held.has(id)
        ? held.get(id).session_id === sessionId
          ? 'yours'
          : 'held'
        : 'free',
  }));
}
export function holdSeats(db, sessionId, showId, seats) {
  return transaction(db, () => {
    cleanup(db);
    requireOpen(getShow(db, showId));
    if (
      !seats.length ||
      seats.length > 8 ||
      new Set(seats).size !== seats.length ||
      seats.some((s) => !seatSet.has(s))
    )
      throw fault(400, 'Choose between 1 and 8 valid, different seats.');
    const states = availability(db, showId, sessionId);
    if (seats.some((id) => !['free', 'yours'].includes(states.find((s) => s.id === id).status)))
      throw fault(409, 'One of these seats was just taken. Please select another seat.');
    db.prepare('DELETE FROM holds WHERE session_id=?').run(sessionId);
    const hold = { id: randomUUID(), showId, seats, expires: Date.now() + 300000 };
    db.prepare('INSERT INTO holds VALUES(?,?,?,?)').run(hold.id, sessionId, showId, hold.expires);
    for (const seat of seats)
      db.prepare('INSERT INTO hold_seats VALUES(?,?,?)').run(showId, seat, hold.id);
    return hold;
  });
}
export function priceOrder(seats, items = {}, promo = '') {
  const tickets = seats.reduce((n, s) => n + seatPrice(s), 0);
  const food = snacks.reduce((n, s) => n + s.price * (items[s.id] || 0), 0);
  if (promo && promo !== 'FIRSTFRAME')
    throw fault(400, 'That offer code is not valid. Try FIRSTFRAME.');
  const discount = promo === 'FIRSTFRAME' ? Math.min(150, Math.round(tickets * 0.1)) : 0;
  return {
    tickets,
    food,
    discount,
    fee: 0,
    total: tickets + food - discount,
    items,
    promo,
    currency: 'INR',
  };
}
export function confirmBooking(db, session, input) {
  return transaction(db, () => {
    const previous = db
      .prepare('SELECT id FROM bookings WHERE hold_id=? AND session_id=?')
      .get(input.holdId, session.id);
    if (previous) return bookingDetail(db, previous.id, session);
    cleanup(db);
    const hold = db
      .prepare('SELECT * FROM holds WHERE id=? AND session_id=?')
      .get(input.holdId, session.id);
    if (!hold) throw fault(409, 'Your seat hold has expired. Please choose your seats again.');
    requireOpen(getShow(db, hold.show_id));
    const seats = db
      .prepare('SELECT seat FROM hold_seats WHERE hold_id=?')
      .all(hold.id)
      .map((s) => s.seat);
    const breakdown = priceOrder(seats, input.items, input.promo);
    const id = 'FR-' + randomBytes(5).toString('hex').toUpperCase();
    db.prepare(
      'INSERT INTO bookings(id,session_id,user_id,show_id,name,email,total,breakdown,token,created_at,hold_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
    ).run(
      id,
      session.id,
      session.user_id || null,
      hold.show_id,
      input.name,
      input.email.toLowerCase(),
      breakdown.total,
      JSON.stringify(breakdown),
      randomBytes(24).toString('hex'),
      new Date().toISOString(),
      hold.id,
    );
    for (const seat of seats) {
      db.prepare('INSERT INTO booked_seats VALUES(?,?,?)').run(hold.show_id, seat, id);
      db.prepare('INSERT INTO booking_seat_history VALUES(?,?)').run(id, seat);
    }
    db.prepare('DELETE FROM holds WHERE id=?').run(hold.id);
    return bookingDetail(db, id, session);
  });
}
export function bookingDetail(db, id, session, token) {
  const b = db.prepare('SELECT * FROM bookings WHERE id=?').get(id);
  if (
    !b ||
    !(
      b.session_id === session?.id ||
      (b.user_id && b.user_id === session?.user_id) ||
      (token && token === b.token) ||
      session?.role === 'admin'
    )
  )
    throw fault(
      404,
      'Ticket not found. Sign in with the account used to book, or use your private ticket link.',
    );
  return {
    ...b,
    breakdown: JSON.parse(b.breakdown),
    seats: db
      .prepare('SELECT seat FROM booking_seat_history WHERE booking_id=?')
      .all(id)
      .map((s) => s.seat),
    show: getShow(db, b.show_id),
    payment: 'demo',
  };
}
export function cancelBooking(db, id, session, token) {
  return transaction(db, () => {
    const b = bookingDetail(db, id, session, token);
    if (b.status === 'cancelled') return b;
    if (Date.parse(b.show.starts_at) - Date.now() < 1800000 || b.checked_in)
      throw fault(409, 'Cancellation closes 30 minutes before the screening, or after check-in.');
    db.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").run(id);
    db.prepare('DELETE FROM booked_seats WHERE booking_id=?').run(id);
    return bookingDetail(db, id, session, token);
  });
}
