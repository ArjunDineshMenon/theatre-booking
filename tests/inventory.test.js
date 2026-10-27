import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../server/db.js';
import {
  movies,
  cities,
  ensureShows,
  todayIST,
  scheduleShow,
  holdSeats,
  confirmBooking,
  availability,
} from '../server/cinema.js';

test('all 100 movies are scheduled in every city without overlapping auditoriums', () => {
  const db = openDatabase(':memory:');
  try {
    for (const city of cities) for (const movie of movies) ensureShows(db, movie, city);
    const shows = db.prepare('SELECT * FROM shows ORDER BY city,theatre,screen,starts_at').all();
    assert.equal(shows.length, 2100);
    for (const city of cities)
      assert.equal(
        db.prepare('SELECT COUNT(DISTINCT movie_id) AS n FROM shows WHERE city=?').get(city).n,
        100,
      );
    const groups = new Map();
    for (const s of shows) {
      const key = `${s.city}/${s.theatre}/${s.screen}`;
      const previous = groups.get(key);
      if (previous) {
        const duration = movies.find((m) => m.id === previous.movie_id).runtime + 10;
        assert.ok(
          Date.parse(s.starts_at) >= Date.parse(previous.starts_at) + duration * 60000,
          `${key} overlaps`,
        );
      }
      groups.set(key, s);
    }
  } finally {
    db.close();
  }
});

test('custom scheduling validates auditorium overlaps and creates bookable inventory', () => {
  const db = openDatabase(':memory:');
  try {
    const input = {
      movieId: movies[0].id,
      city: 'Bengaluru',
      theatre: 'The Grand Cinema',
      address: 'Demo Main Street',
      screen: 1,
      format: '2D',
      startsAt: `${todayIST(3)}T09:00:00+05:30`,
    };
    assert.throws(() => scheduleShow(db, input), /overlapping/);
    const show = scheduleShow(db, { ...input, theatre: 'The Screening Room', screen: 8 });
    assert.equal(availability(db, show.id, 'guest').filter((s) => s.status === 'free').length, 120);
    assert.throws(() => scheduleShow(db, { ...input, startsAt: 'invalid' }), /future screening/);
    assert.throws(
      () => scheduleShow(db, { ...input, startsAt: '2000-01-01T12:00:00+05:30' }),
      /future screening/,
    );
  } finally {
    db.close();
  }
});

test('confirmed bookings and seat occupancy survive a database close and reopen', () => {
  const directory = mkdtempSync(join(tmpdir(), 'frame-persistence-'));
  const file = join(directory, 'test.sqlite');
  let db = openDatabase(file);
  try {
    ensureShows(db, movies[0], 'Bengaluru');
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(
      'persistent-guest',
      null,
      Date.now() + 86400000,
    );
    const show = `${movies[0].id}-Bengaluru-${todayIST(2)}`;
    const hold = holdSeats(db, 'persistent-guest', show, ['E9']);
    const booking = confirmBooking(
      db,
      { id: 'persistent-guest' },
      { holdId: hold.id, name: 'Test Guest', email: 'test@example.test', items: {}, promo: '' },
    );
    db.close();
    db = openDatabase(file);
    assert.equal(
      db.prepare('SELECT status FROM bookings WHERE id=?').get(booking.id).status,
      'confirmed',
    );
    assert.equal(
      availability(db, show, 'another-guest').find((s) => s.id === 'E9').status,
      'booked',
    );
    assert.throws(() => holdSeats(db, 'persistent-guest', show, ['E9']), /just taken/);
  } finally {
    db.close();
    // Only remove the specifically created test file and its now-empty temporary directory.
    rmSync(file);
    rmdirSync(directory);
  }
});
