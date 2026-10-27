import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import QRCode from 'qrcode';
import {
  movies,
  catalogSource,
  cities,
  venues,
  snacks,
  ensureShows,
  scheduleShow,
  programme,
  todayIST,
  getShow,
  availability,
  holdSeats,
  confirmBooking,
  bookingDetail,
  cancelBooking,
  fault,
} from './cinema.js';
import { transaction } from './db.js';

const derive = promisify(scrypt);
const customerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.email().max(254),
  password: z.string().min(10).max(128),
});
const orderSchema = z.object({
  holdId: z.uuid(),
  name: z.string().trim().min(2).max(80),
  email: z.email().max(254),
  promo: z.string().max(30).default(''),
  items: z
    .object({
      popcorn: z.number().int().min(0).max(10).optional(),
      combo: z.number().int().min(0).max(10).optional(),
      nachos: z.number().int().min(0).max(10).optional(),
    })
    .strict()
    .default({}),
});
const publicUser = (u) => (u ? { id: u.id, name: u.name, email: u.email, role: u.role } : null);
export function createApp(db) {
  const app = express();
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https://m.media-amazon.com', 'https://image.tmdb.org'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          scriptSrc: ["'self'"],
          connectSrc: ["'self'"],
          upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
        },
      },
    }),
  );
  app.use(express.json({ limit: '16kb' }));
  app.use(
    '/api',
    rateLimit({ windowMs: 60000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false }),
  );
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.get('origin');
      const allowed = new Set([`${req.protocol}://${req.get('host')}`, process.env.APP_ORIGIN]);
      if (process.env.NODE_ENV !== 'production') {
        allowed.add('http://localhost:5173');
        allowed.add('http://127.0.0.1:5173');
      }
      if (origin && !allowed.has(origin))
        return next(fault(403, 'This request origin is not allowed.'));
      if (req.get('sec-fetch-site') === 'cross-site')
        return next(fault(403, 'Cross-site requests are not allowed.'));
    }
    const cookie = req.headers.cookie
      ?.split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith('frame_session='))
      ?.slice(14);
    let session =
      cookie &&
      db
        .prepare(
          'SELECT s.*,u.role FROM sessions s LEFT JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires>?',
        )
        .get(cookie, Date.now());
    if (!session) {
      session = {
        id: randomBytes(32).toString('hex'),
        user_id: null,
        expires: Date.now() + 30 * 86400000,
      };
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(session.id, null, session.expires);
      res.cookie('frame_session', session.id, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 30 * 86400000,
        path: '/',
      });
    }
    req.session = session;
    next();
  });
  const authLimit = rateLimit({
    windowMs: 15 * 60000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });
  const requireAuth = (req, res, next) =>
    req.session.user_id ? next() : next(fault(401, 'Please sign in first.'));
  const admin = (req, res, next) =>
    req.session.role === 'admin' ? next() : next(fault(403, 'Administrator access required.'));
  const rotate = (req, res, userId) => {
    const oldId = req.session.id;
    const newId = randomBytes(32).toString('hex');
    const expiry = Date.now() + 30 * 86400000;
    transaction(db, () => {
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(newId, userId, expiry);
      if (!req.session.user_id || req.session.user_id === userId) {
        db.prepare(
          'UPDATE bookings SET session_id=?,user_id=COALESCE(user_id,?) WHERE session_id=?',
        ).run(newId, userId, oldId);
        db.prepare('UPDATE holds SET session_id=? WHERE session_id=?').run(newId, oldId);
        db.prepare('DELETE FROM sessions WHERE id=?').run(oldId);
      } else {
        db.prepare('DELETE FROM holds WHERE session_id=?').run(oldId);
        db.prepare('UPDATE sessions SET expires=0 WHERE id=?').run(oldId);
      }
    });
    res.cookie('frame_session', newId, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 30 * 86400000,
      path: '/',
    });
  };
  app.get('/api/health', (req, res) => res.json({ ok: true, paymentMode: 'demo' }));
  app.get('/api/catalog', (req, res) =>
    res.json({
      movies: movies.map((movie) => ({ ...movie, ...programme(movie) })),
      source: catalogSource,
      cities,
      venues,
      snacks,
      dates: Array.from({ length: 7 }, (_, i) => todayIST(i)),
    }),
  );
  app.get('/api/me', (req, res) =>
    res.json({
      user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(req.session.user_id || '')),
    }),
  );
  app.post('/api/auth/register', authLimit, async (req, res) => {
    const input = customerSchema.parse(req.body);
    input.email = input.email.toLowerCase();
    const salt = randomBytes(16).toString('hex');
    const hash = (await derive(input.password, salt, 64)).toString('hex');
    const id = randomUUID();
    try {
      db.prepare('INSERT INTO users(id,name,email,password) VALUES(?,?,?,?)').run(
        id,
        input.name,
        input.email,
        `${salt}:${hash}`,
      );
    } catch (e) {
      if (e.message.includes('UNIQUE'))
        throw fault(409, 'An account with this email already exists.');
      throw e;
    }
    rotate(req, res, id);
    res
      .status(201)
      .json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(id)) });
  });
  app.post('/api/auth/login', authLimit, async (req, res) => {
    const input = customerSchema.pick({ email: true, password: true }).parse(req.body);
    const user = db.prepare('SELECT * FROM users WHERE email=?').get(input.email.toLowerCase());
    const [salt, hash] = (user?.password || 'dummy:' + '00'.repeat(64)).split(':');
    const actual = await derive(input.password, salt, 64);
    if (!user || !timingSafeEqual(Buffer.from(hash, 'hex'), actual))
      throw fault(401, 'Email or password is incorrect.');
    rotate(req, res, user.id);
    res.json({ user: publicUser(user) });
  });
  app.post('/api/auth/logout', (req, res) => {
    // Expire rather than delete: historical bookings retain their foreign-key owner.
    db.prepare('UPDATE sessions SET expires=0 WHERE id=?').run(req.session.id);
    db.prepare('DELETE FROM holds WHERE session_id=?').run(req.session.id);
    res.clearCookie('frame_session', { path: '/' });
    res.json({ ok: true });
  });
  app.get('/api/movies/:id/shows', (req, res) => {
    const movie = movies.find((m) => m.id === req.params.id);
    if (!movie) throw fault(404, 'Movie not found.');
    const city = z.enum(cities).parse(req.query.city || cities[0]);
    ensureShows(db, movie, city);
    res.json(
      db
        .prepare(
          'SELECT * FROM shows WHERE movie_id=? AND city=? AND starts_at>? AND cancelled=0 ORDER BY starts_at',
        )
        .all(movie.id, city, new Date(Date.now() + 19800000).toISOString().replace('Z', '+05:30')),
    );
  });
  app.get('/api/shows/:id/seats', (req, res) =>
    res.json({
      show: getShow(db, req.params.id),
      seats: availability(db, req.params.id, req.session.id),
    }),
  );
  app.post('/api/holds', (req, res) => {
    const input = z
      .object({ showId: z.string().max(160), seats: z.array(z.string().max(4)).min(1).max(8) })
      .parse(req.body);
    res.status(201).json(holdSeats(db, req.session.id, input.showId, input.seats));
  });
  app.delete('/api/holds/:id', (req, res) => {
    db.prepare('DELETE FROM holds WHERE id=? AND session_id=?').run(req.params.id, req.session.id);
    res.json({ ok: true });
  });
  app.post('/api/bookings', (req, res) =>
    res.status(201).json(confirmBooking(db, req.session, orderSchema.parse(req.body))),
  );
  app.get('/api/bookings', (req, res) => {
    const rows = db
      .prepare('SELECT id FROM bookings WHERE session_id=? OR user_id=? ORDER BY created_at DESC')
      .all(req.session.id, req.session.user_id || '');
    res.json(rows.map((b) => bookingDetail(db, b.id, req.session)));
  });
  app.get('/api/bookings/:id', (req, res) =>
    res.json(bookingDetail(db, req.params.id, req.session, req.get('x-ticket-token'))),
  );
  app.post('/api/bookings/:id/cancel', (req, res) =>
    res.json(cancelBooking(db, req.params.id, req.session, req.get('x-ticket-token'))),
  );
  app.get('/api/bookings/:id/qr', async (req, res) => {
    // QR is fetched with a header token; secrets are never placed in server URLs/logs.
    const b = bookingDetail(db, req.params.id, req.session, req.get('x-ticket-token'));
    const png = await QRCode.toDataURL(JSON.stringify({ reference: b.id, token: b.token }));
    res.json({ image: png });
  });
  app.get('/api/wishlist', requireAuth, (req, res) =>
    res.json(
      db
        .prepare('SELECT movie_id FROM wishlist WHERE user_id=?')
        .all(req.session.user_id)
        .map((x) => x.movie_id),
    ),
  );
  app.put('/api/wishlist/:id', requireAuth, (req, res) => {
    if (!movies.some((m) => m.id === req.params.id)) throw fault(404, 'Movie not found.');
    db.prepare('INSERT OR IGNORE INTO wishlist VALUES(?,?)').run(
      req.session.user_id,
      req.params.id,
    );
    res.json({ ok: true });
  });
  app.delete('/api/wishlist/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM wishlist WHERE user_id=? AND movie_id=?').run(
      req.session.user_id,
      req.params.id,
    );
    res.json({ ok: true });
  });
  app.get('/api/admin', admin, (req, res) => {
    const bookings = db
      .prepare('SELECT id FROM bookings ORDER BY created_at DESC LIMIT 200')
      .all()
      .map((b) => bookingDetail(db, b.id, req.session));
    res.json({
      bookings,
      shows: db.prepare('SELECT * FROM shows ORDER BY starts_at DESC LIMIT 500').all(),
      users: db.prepare('SELECT COUNT(*) AS count FROM users').get().count,
      revenue: db
        .prepare("SELECT COALESCE(SUM(total),0) AS total FROM bookings WHERE status='confirmed'")
        .get().total,
    });
  });
  app.post('/api/admin/shows', admin, (req, res) => {
    const input = z
      .object({
        movieId: z.string().regex(/^tt\d+$/),
        city: z.enum(cities),
        theatre: z.enum(venues),
        address: z.string().trim().min(4).max(150),
        screen: z.number().int().min(1).max(12),
        format: z.enum(['2D', 'IMAX', 'Dolby Atmos']),
        startsAt: z.string().max(40),
      })
      .parse(req.body);
    res.status(201).json(scheduleShow(db, input));
  });
  app.post('/api/admin/shows/:id/cancel', admin, (req, res) => {
    getShow(db, req.params.id);
    transaction(db, () => {
      db.prepare('UPDATE shows SET cancelled=1 WHERE id=?').run(req.params.id);
      db.prepare("UPDATE bookings SET status='cancelled' WHERE show_id=?").run(req.params.id);
      db.prepare('DELETE FROM booked_seats WHERE show_id=?').run(req.params.id);
      db.prepare('DELETE FROM holds WHERE show_id=?').run(req.params.id);
    });
    res.json({ ok: true });
  });
  app.post('/api/admin/check-in', admin, (req, res) => {
    const input = z
      .object({ reference: z.string().max(30), token: z.string().max(100) })
      .parse(req.body);
    const b = bookingDetail(db, input.reference, req.session);
    if (b.token !== input.token || b.status !== 'confirmed')
      throw fault(400, 'This ticket is invalid or cancelled.');
    if (b.checked_in) throw fault(409, 'This ticket has already been checked in.');
    if (Math.abs(Date.parse(b.show.starts_at) - Date.now()) > 7200000)
      throw fault(409, 'Check-in opens two hours before the screening and closes two hours after.');
    db.prepare('UPDATE bookings SET checked_in=1 WHERE id=?').run(b.id);
    res.json({ ok: true, name: b.name, seats: b.seats });
  });
  app.use('/api', (req, res) => res.status(404).json({ error: 'API endpoint not found.' }));
  if (existsSync(resolve('dist/index.html'))) {
    app.use(express.static(resolve('dist')));
    app.get('/{*path}', (req, res) => res.sendFile(resolve('dist/index.html')));
  }
  app.use((err, req, res, next) => {
    if (err instanceof z.ZodError)
      return res
        .status(400)
        .json({ error: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
    const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
    if (status >= 500) console.error(err);
    res
      .status(status)
      .json({ error: status >= 500 ? 'Something went wrong. Please try again.' : err.message });
  });
  return app;
}
