import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDatabase(path = process.env.DATABASE_PATH || 'data/cinema.sqlite') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'customer');
    CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS shows(id TEXT PRIMARY KEY, movie_id TEXT NOT NULL, city TEXT NOT NULL, theatre TEXT NOT NULL, address TEXT NOT NULL, screen INTEGER NOT NULL, format TEXT NOT NULL, starts_at TEXT NOT NULL, cancelled INTEGER NOT NULL DEFAULT 0, UNIQUE(city,theatre,screen,starts_at));
    CREATE TABLE IF NOT EXISTS holds(id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id), show_id TEXT NOT NULL REFERENCES shows(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS hold_seats(show_id TEXT NOT NULL, seat TEXT NOT NULL, hold_id TEXT NOT NULL REFERENCES holds(id) ON DELETE CASCADE, PRIMARY KEY(show_id,seat));
    CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id), user_id TEXT REFERENCES users(id), show_id TEXT NOT NULL REFERENCES shows(id), name TEXT NOT NULL, email TEXT NOT NULL, total INTEGER NOT NULL, breakdown TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'confirmed', token TEXT NOT NULL, created_at TEXT NOT NULL, hold_id TEXT UNIQUE NOT NULL, checked_in INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS booked_seats(show_id TEXT NOT NULL, seat TEXT NOT NULL, booking_id TEXT NOT NULL REFERENCES bookings(id), PRIMARY KEY(show_id,seat));
    CREATE TABLE IF NOT EXISTS booking_seat_history(booking_id TEXT NOT NULL REFERENCES bookings(id), seat TEXT NOT NULL, PRIMARY KEY(booking_id,seat));
    CREATE TABLE IF NOT EXISTS reserved_seats(show_id TEXT NOT NULL REFERENCES shows(id), seat TEXT NOT NULL, PRIMARY KEY(show_id,seat));
    CREATE TABLE IF NOT EXISTS wishlist(user_id TEXT NOT NULL REFERENCES users(id), movie_id TEXT NOT NULL, PRIMARY KEY(user_id,movie_id));
    CREATE INDEX IF NOT EXISTS shows_movie_date ON shows(movie_id,city,starts_at);
    CREATE INDEX IF NOT EXISTS bookings_user ON bookings(user_id);
    CREATE INDEX IF NOT EXISTS holds_expiry ON holds(expires);
  `);
  return db;
}
export function transaction(db, action) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = action();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
