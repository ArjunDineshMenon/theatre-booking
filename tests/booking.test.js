import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';
import { movies, ensureShows, todayIST } from '../server/cinema.js';

let db, server, base;
let serial = 0;
before(async () => {
  db = openDatabase(':memory:');
  server = createApp(db).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((r) => server.close(r));
  db.close();
});
function client() {
  let cookie = '';
  return async (path, method = 'GET', body, headers = {}) => {
    const r = await fetch(base + '/api' + path, {
      method,
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (r.headers.getSetCookie().length) cookie = r.headers.getSetCookie().at(-1).split(';')[0];
    return { status: r.status, body: await r.json(), headers: r.headers };
  };
}
function futureShow(movie = movies[0]) {
  ensureShows(db, movie, 'Bengaluru');
  return `${movie.id}-Bengaluru-${todayIST(2)}`;
}
async function reserve(c, seats, showId = futureShow()) {
  return c('/holds', 'POST', { showId, seats });
}
const order = (holdId) => ({
  holdId,
  name: 'Cinema Test',
  email: 'cinema@example.test',
  items: { popcorn: 1 },
  promo: 'FIRSTFRAME',
});
const credentials = () => ({
  name: 'Film Fan',
  email: `fan-${++serial}@example.test`,
  password: 'strong-test-password',
});

test('catalog includes exactly 100 unique IMDb films with posters and provenance', async () => {
  const r = await client()('/catalog');
  assert.equal(r.status, 200);
  assert.equal(r.body.movies.length, 100);
  assert.equal(new Set(r.body.movies.map((m) => m.id)).size, 100);
  assert.deepEqual(
    r.body.movies.map((m) => m.rank),
    Array.from({ length: 100 }, (_, i) => i + 1),
  );
  assert.ok(
    r.body.movies.every((m) => m.poster.startsWith('https://') && m.year > 1900 && m.runtime > 0),
  );
  assert.equal(r.body.source.chartSnapshot, '2026-10-27');
});
test('competing sessions cannot hold or book the same seat', async () => {
  const a = client(),
    b = client();
  await a('/me');
  await b('/me');
  const result = await Promise.all([reserve(a, ['E1', 'E2']), reserve(b, ['E1', 'E2'])]);
  assert.deepEqual(result.map((r) => r.status).sort(), [201, 409]);
  const winner = result[0].status === 201 ? a : b;
  const loser = winner === a ? b : a;
  const h = result.find((r) => r.status === 201).body;
  const booked = await winner('/bookings', 'POST', order(h.id));
  assert.equal(booked.status, 201);
  assert.deepEqual(booked.body.seats, ['E1', 'E2']);
  assert.equal(booked.body.total, 756); // 640 + 180 - 64
  const states = await loser(`/shows/${futureShow()}/seats`);
  assert.equal(states.body.seats.find((s) => s.id === 'E1').status, 'booked');
  assert.equal((await reserve(loser, ['E1'])).status, 409);
  const retry = await winner('/bookings', 'POST', order(h.id));
  assert.equal(retry.body.id, booked.body.id);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bookings WHERE hold_id=?').get(h.id).n, 1);
});
test('private ticket ownership and token are enforced, and cancellation releases seats', async () => {
  const a = client(),
    stranger = client();
  const h = await reserve(a, ['J1']);
  const b = await a('/bookings', 'POST', order(h.body.id));
  assert.equal((await stranger(`/bookings/${b.body.id}`)).status, 404);
  assert.equal(
    (await stranger(`/bookings/${b.body.id}`, 'GET', undefined, { 'X-Ticket-Token': 'wrong' }))
      .status,
    404,
  );
  const token = { 'X-Ticket-Token': b.body.token };
  assert.equal((await stranger(`/bookings/${b.body.id}`, 'GET', undefined, token)).status, 200);
  const qr = await stranger(`/bookings/${b.body.id}/qr`, 'GET', undefined, token);
  assert.match(qr.body.image, /^data:image\/png;base64,/);
  assert.equal((await stranger(`/bookings/${b.body.id}/cancel`, 'POST')).status, 404);
  const cancel = await a(`/bookings/${b.body.id}/cancel`, 'POST');
  assert.equal(cancel.body.status, 'cancelled');
  assert.deepEqual(cancel.body.seats, ['J1']);
  assert.equal((await a(`/bookings/${b.body.id}/cancel`, 'POST')).status, 200);
  assert.equal((await reserve(stranger, ['J1'])).status, 201);
});
test('expired holds are released and cannot be confirmed', async () => {
  const a = client(),
    b = client();
  const h = await reserve(a, ['B1']);
  db.prepare('UPDATE holds SET expires=? WHERE id=?').run(Date.now() - 1, h.body.id);
  assert.equal((await a('/bookings', 'POST', order(h.body.id))).status, 409);
  assert.equal((await reserve(b, ['B1'])).status, 201);
});
test('validation rejects duplicate, invalid, reserved, oversized seats and forged prices', async () => {
  const a = client();
  for (const seats of [
    ['A2', 'A2'],
    ['Z99'],
    [],
    ['F5'],
    Array.from({ length: 9 }, (_, i) => `D${i + 1}`),
  ])
    assert.ok([400, 409].includes((await reserve(a, seats)).status));
  const h = await reserve(a, ['B2']);
  assert.equal(
    (await a('/bookings', 'POST', { ...order(h.body.id), items: { popcorn: -2 } })).status,
    400,
  );
  assert.equal(
    (await a('/bookings', 'POST', { ...order(h.body.id), items: { invented: 1 } })).status,
    400,
  );
  const b = await a('/bookings', 'POST', { ...order(h.body.id), total: 1 });
  assert.equal(b.status, 201);
  assert.equal(b.body.total, 378);
});
test('accounts claim guest bookings and keep them across logout/login', async () => {
  const a = client();
  const cred = credentials();
  const h = await reserve(a, ['B3']);
  const b = await a('/bookings', 'POST', order(h.body.id));
  const reg = await a('/auth/register', 'POST', cred);
  assert.equal(reg.status, 201);
  assert.equal(reg.body.user.role, 'customer');
  assert.equal(reg.body.user.password, undefined);
  assert.ok((await a('/bookings')).body.some((x) => x.id === b.body.id));
  const stored = db.prepare('SELECT password FROM users WHERE id=?').get(reg.body.user.id).password;
  assert.notEqual(stored, cred.password);
  assert.match(stored, /:/);
  assert.equal((await a('/auth/logout', 'POST')).status, 200);
  assert.equal((await a('/bookings')).body.length, 0);
  assert.equal(
    (await a('/auth/login', 'POST', { email: cred.email, password: 'incorrect-password' })).status,
    401,
  );
  assert.equal((await a('/auth/login', 'POST', cred)).status, 200);
  assert.ok((await a('/bookings')).body.some((x) => x.id === b.body.id));
});
test('customer wishlist is persistent and isolated', async () => {
  const a = client(),
    b = client();
  assert.equal((await a('/wishlist')).status, 401);
  await a('/auth/register', 'POST', credentials());
  await b('/auth/register', 'POST', credentials());
  await a(`/wishlist/${movies[0].id}`, 'PUT');
  assert.deepEqual((await a('/wishlist')).body, [movies[0].id]);
  assert.deepEqual((await b('/wishlist')).body, []);
  await a(`/wishlist/${movies[0].id}`, 'DELETE');
  assert.deepEqual((await a('/wishlist')).body, []);
});
test('switching authenticated accounts never transfers another account’s bookings', async () => {
  const a = client(),
    b = client();
  const first = credentials(),
    second = credentials();
  await a('/auth/register', 'POST', first);
  await b('/auth/register', 'POST', second);
  const h = await reserve(a, ['B4']);
  const booking = await a('/bookings', 'POST', order(h.body.id));
  await a('/auth/login', 'POST', second);
  assert.equal((await a(`/bookings/${booking.body.id}`)).status, 404);
  assert.equal((await a('/bookings')).body.length, 0);
});
test('CSRF origin and administrator boundaries reject unauthorized writes', async () => {
  const a = client();
  assert.equal(
    (
      await a(
        '/holds',
        'POST',
        { showId: futureShow(), seats: ['A4'] },
        { Origin: 'https://evil.example' },
      )
    ).status,
    403,
  );
  assert.equal((await a('/admin')).status, 403);
  assert.equal((await a(`/admin/shows/${futureShow()}/cancel`, 'POST')).status, 403);
});
test('cancelled and past screenings cannot be held, and late cancellation is blocked', async () => {
  const a = client();
  const show = futureShow(movies[3]);
  const h = await reserve(a, ['E3'], show);
  const b = await a('/bookings', 'POST', order(h.body.id));
  db.prepare('UPDATE shows SET starts_at=? WHERE id=?').run(
    new Date(Date.now() + 10 * 60000).toISOString(),
    show,
  );
  assert.equal((await a(`/bookings/${b.body.id}/cancel`, 'POST')).status, 409);
  db.prepare('UPDATE shows SET starts_at=? WHERE id=?').run(
    new Date(Date.now() - 1000).toISOString(),
    show,
  );
  assert.equal((await reserve(a, ['E4'], show)).status, 409);
});
test('admin show cancellation refunds all demo bookings and clears holds', async () => {
  const a = client(),
    guest = client();
  const cred = credentials();
  const reg = await a('/auth/register', 'POST', cred);
  db.prepare("UPDATE users SET role='admin' WHERE id=?").run(reg.body.user.id);
  const show = futureShow(movies[4]);
  const h = await reserve(guest, ['A5'], show);
  const b = await guest('/bookings', 'POST', order(h.body.id));
  await reserve(guest, ['A6'], show);
  assert.equal((await a(`/admin/shows/${show}/cancel`, 'POST')).status, 200);
  assert.equal((await guest(`/bookings/${b.body.id}`)).body.status, 'cancelled');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM holds WHERE show_id=?').get(show).n, 0);
  assert.equal((await reserve(guest, ['A7'], show)).status, 409);
});

test('admin scheduling is validated, visible to customers, and supports single-use QR check-in', async () => {
  const admin = client(),
    guest = client();
  const reg = await admin('/auth/register', 'POST', credentials());
  db.prepare("UPDATE users SET role='admin' WHERE id=?").run(reg.body.user.id);
  const input = {
    movieId: movies[0].id,
    city: 'Mumbai',
    theatre: 'The Screening Room',
    address: 'Test Screening Avenue',
    screen: 12,
    format: 'Dolby Atmos',
    startsAt: new Date(Date.now() + 3600000).toISOString(),
  };
  assert.equal((await guest('/admin/shows', 'POST', input)).status, 403);
  assert.equal((await admin('/admin/shows', 'POST', { ...input, screen: 99 })).status, 400);
  const show = await admin('/admin/shows', 'POST', input);
  assert.equal(show.status, 201);
  const list = await guest(`/movies/${movies[0].id}/shows?city=Mumbai`);
  assert.ok(list.body.some((s) => s.id === show.body.id));
  const h = await reserve(guest, ['D12'], show.body.id);
  const booking = await guest('/bookings', 'POST', order(h.body.id));
  const payload = { reference: booking.body.id, token: booking.body.token };
  assert.equal(
    (await admin('/admin/check-in', 'POST', { ...payload, token: 'wrong' })).status,
    400,
  );
  assert.equal((await admin('/admin/check-in', 'POST', payload)).status, 200);
  assert.equal((await admin('/admin/check-in', 'POST', payload)).status, 409);
  assert.equal((await guest(`/bookings/${booking.body.id}/cancel`, 'POST')).status, 409);
});
