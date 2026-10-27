import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  LogIn,
  MapPin,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Ticket,
  X,
} from 'lucide-react';
import { api, dateLabel, money, timeLabel } from './api';
import { Empty, ErrorMessage, Modal, Poster } from './components';
import { ScheduleShow } from './ScheduleShow';

export function Auth({ onClose, onSuccess }) {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const input = Object.fromEntries(new FormData(e.target));
    try {
      const data = await api(`/auth/${register ? 'register' : 'login'}`, {
        method: 'POST',
        body: JSON.stringify(input),
      });
      onSuccess(data.user);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal onClose={onClose} title={register ? 'Create an account' : 'Sign in'}>
      <span className="auth-icon">
        <Ticket size={26} />
      </span>
      <div className="eyebrow">YOUR SEAT IS WAITING</div>
      <h2>{register ? 'Join the film club.' : 'Welcome back.'}</h2>
      <p className="muted">Save your favourites. Keep your tickets. Make it a movie night.</p>
      <form onSubmit={submit}>
        {register && (
          <label className="field">
            Your name
            <input
              name="name"
              required
              minLength={2}
              maxLength={80}
              autoComplete="name"
              placeholder="Full name"
            />
          </label>
        )}
        <label className="field">
          Email address
          <input
            type="email"
            name="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
          />
        </label>
        <label className="field">
          Password
          <div className="password-field">
            <input
              type={visible ? 'text' : 'password'}
              name="password"
              required
              minLength={10}
              maxLength={128}
              autoComplete={register ? 'new-password' : 'current-password'}
              placeholder={register ? 'At least 10 characters' : 'Your password'}
            />
            <button
              type="button"
              aria-label={visible ? 'Hide password' : 'Show password'}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </label>
        <ErrorMessage>{error}</ErrorMessage>
        <button type="submit" className="primary full-width" disabled={busy}>
          {busy ? 'One moment…' : register ? 'Create account' : 'Sign in'}
          <ArrowRight size={16} />
        </button>
      </form>
      <p className="auth-switch">
        {register ? 'Already part of the club?' : 'New around here?'}{' '}
        <button
          onClick={() => {
            setRegister(!register);
            setError('');
          }}
        >
          {register ? 'Sign in' : 'Create an account'}
        </button>
      </p>
      <p className="tiny muted">You can also book as a guest. No account required.</p>
    </Modal>
  );
}

const escapeHTML = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
function download(name, type, data) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function TicketDetail({ ticket, accessToken }) {
  const [qr, setQR] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    api(`/bookings/${ticket.id}/qr`, {
      headers: accessToken ? { 'X-Ticket-Token': accessToken } : {},
    })
      .then((d) => {
        if (active) setQR(d.image);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [ticket.id, accessToken]);
  const privateLink = `${location.origin}/#ticket=${ticket.id}&token=${ticket.token}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(privateLink);
      setCopied(true);
    } catch {
      setError('Clipboard is unavailable. Download your ticket to keep its private link.');
    }
  }
  function exportTicket() {
    const t = ticket;
    const e = escapeHTML;
    download(
      `${t.id}.html`,
      'text/html',
      `<!doctype html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width"><meta name="referrer" content="no-referrer"><title>${e(t.id)} — Frame ticket</title><body style="font-family:Arial,sans-serif;max-width:600px;margin:40px auto;padding:24px;color:#172017"><h1>FRAME.</h1><p>DEMO TICKET · ${e(t.status.toUpperCase())}</p><h2>${e(t.show.movie.title)}</h2><p>${e(t.show.theatre)}, ${e(t.show.city)} · Screen ${t.show.screen}</p><p>${e(dateLabel(t.show.starts_at))} · ${e(timeLabel(t.show.starts_at))}</p><p>Seats: <strong>${e(t.seats.join(', '))}</strong></p><p>${e(t.name)} · ${e(t.id)}</p><p>Demo total: ${e(money(t.total))}. No money charged.</p>${qr && t.status === 'confirmed' ? `<img width="180" height="180" alt="Ticket verification QR code" src="${qr}">` : ''}<p><a href="${e(privateLink)}">Manage this ticket</a> — keep this private link safe.</p><p>Full demo cancellation until 30 minutes before showtime.</p></body></html>`,
    );
  }
  function addCalendar() {
    const format = (d) => d.toISOString().replace(/[-:]/g, '').replace('.000', '');
    const start = new Date(ticket.show.starts_at);
    const end = new Date(start.getTime() + ticket.show.movie.runtime * 60000);
    const clean = (v) =>
      String(v)
        .replaceAll('\\', '\\\\')
        .replaceAll('\n', '\\n')
        .replaceAll(',', '\\,')
        .replaceAll(';', '\\;');
    download(
      `${ticket.id}.ics`,
      'text/calendar',
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Frame//Cinema//EN',
        'BEGIN:VEVENT',
        `UID:${ticket.id}@frame.local`,
        `DTSTAMP:${format(new Date())}`,
        `DTSTART:${format(start)}`,
        `DTEND:${format(end)}`,
        `SUMMARY:${clean(ticket.show.movie.title)} — Frame`,
        `LOCATION:${clean(ticket.show.theatre + ', ' + ticket.show.city)}`,
        `DESCRIPTION:${clean('Demo screening. Seats: ' + ticket.seats.join(', ') + '. Booking ' + ticket.id)}`,
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n'),
    );
  }
  return (
    <div className="ticket-detail">
      <div className="ticket-success">
        <span>
          <CheckCircle2 size={28} />
        </span>
        <div className="eyebrow">
          {ticket.status === 'confirmed' ? 'YOU’RE GOING TO THE MOVIES' : 'BOOKING CANCELLED'}
        </div>
        <h2>
          {ticket.status === 'confirmed'
            ? 'Consider your evening booked.'
            : 'Until the next movie night.'}
        </h2>
        <p>
          {ticket.status === 'confirmed'
            ? 'Your seats are saved. The big screen awaits.'
            : 'Your demo payment has been refunded and your seats released.'}
        </p>
      </div>
      <div className={`digital-ticket ${ticket.status === 'cancelled' ? 'cancelled' : ''}`}>
        <div className="digital-ticket-main">
          <Poster movie={ticket.show.movie} />
          <div>
            <span className="eyebrow">FRAME CINEMA · {ticket.payment.toUpperCase()}</span>
            <h3>{ticket.show.movie.title}</h3>
            <p>
              <MapPin size={13} />
              {ticket.show.theatre} · {ticket.show.city}
            </p>
            <p>
              <CalendarDays size={13} />
              {dateLabel(ticket.show.starts_at)} · {timeLabel(ticket.show.starts_at)}
            </p>
            <div className="ticket-facts">
              <div>
                <span>SEATS</span>
                <strong>{ticket.seats.join(', ')}</strong>
              </div>
              <div>
                <span>SCREEN</span>
                <strong>
                  {ticket.show.screen} · {ticket.show.format}
                </strong>
              </div>
            </div>
          </div>
        </div>
        <div className="ticket-tear" />
        <div className="digital-ticket-bottom">
          <div>
            <span className="eyebrow">BOOKING REFERENCE</span>
            <strong>{ticket.id}</strong>
            <p>
              {ticket.name} · {money(ticket.total)}
            </p>
            <span className={`status-pill ${ticket.status}`}>
              {ticket.checked_in
                ? 'Checked in'
                : ticket.status === 'confirmed'
                  ? 'Confirmed · Demo payment'
                  : 'Cancelled · Demo refund'}
            </span>
          </div>
          {ticket.status === 'confirmed' && qr && (
            <img className="ticket-qr" src={qr} alt="Booking verification QR code" />
          )}
        </div>
      </div>
      <div className="ticket-actions">
        <button className="primary" onClick={exportTicket} disabled={!qr}>
          <Download size={15} />
          Download ticket
        </button>
        <button className="secondary" onClick={copy}>
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? 'Link copied' : 'Copy private link'}
        </button>
        {ticket.status === 'confirmed' && (
          <button className="secondary" onClick={addCalendar}>
            <CalendarDays size={15} />
            Add to calendar
          </button>
        )}
      </div>
      <ErrorMessage>{error}</ErrorMessage>
      <p className="ticket-disclaimer">
        <ShieldCheck size={14} />
        Save your private link or download this ticket. No confirmation email is sent in this demo.
      </p>
    </div>
  );
}

export function Tickets({ user, onSignIn, notify, sharedTicket }) {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [active, setActive] = useState(null);
  const [tab, setTab] = useState('upcoming');
  const [cancel, setCancel] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api('/bookings');
      setBookings(data);
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load, user]);
  useEffect(() => {
    if (sharedTicket)
      api(`/bookings/${sharedTicket.id}`, { headers: { 'X-Ticket-Token': sharedTicket.token } })
        .then((b) => {
          setActive(b);
          setBookings((prev) => [b, ...prev.filter((x) => x.id !== b.id)]);
        })
        .catch((e) => setError(e.message));
  }, [sharedTicket]);
  const rows = bookings.filter(
    (b) =>
      tab === 'all' ||
      (tab === 'upcoming'
        ? b.status === 'confirmed' && Date.parse(b.show.starts_at) > Date.now()
        : b.status === 'cancelled' || Date.parse(b.show.starts_at) <= Date.now()),
  );
  async function cancelTicket() {
    setBusy(true);
    try {
      const b = await api(`/bookings/${cancel.id}/cancel`, {
        method: 'POST',
        headers: { 'X-Ticket-Token': cancel.token },
      });
      setBookings((bs) => bs.map((x) => (x.id === b.id ? b : x)));
      setCancel(null);
      notify('Booking cancelled. Full demo refund recorded. Seats are available again.');
    } catch (e) {
      setError(e.message);
      setCancel(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">YOUR NEXT OPENING CREDITS</div>
          <h1>
            Good times. <span>Great tickets.</span>
          </h1>
          <p>All your movie nights, in one place.</p>
        </div>
        <button className="secondary" onClick={load} disabled={loading}>
          <RefreshCw size={14} />
          Refresh
        </button>
      </div>
      {!user && (
        <div className="info-panel">
          <LogIn size={20} />
          <div>
            <h3>Keep every movie night.</h3>
            <p>Guest bookings appear in this browser. Sign in to keep them with your account.</p>
          </div>
          <button className="text-link" onClick={onSignIn}>
            Sign in <ArrowUpRight size={15} />
          </button>
        </div>
      )}
      <div className="ticket-tabs">
        {['upcoming', 'past', 'all'].map((t) => (
          <button key={t} className={tab === t ? 'selected' : ''} onClick={() => setTab(t)}>
            {t === 'past' ? 'Past & cancelled' : t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>
      <ErrorMessage>{error}</ErrorMessage>
      {loading ? (
        <p className="muted pulse">Finding your movie nights…</p>
      ) : rows.length ? (
        <div className="bookings-list">
          {rows.map((b) => (
            <article className="booking-list-card" key={b.id}>
              <Poster movie={b.show.movie} />
              <div>
                <span className={`status-pill ${b.status}`}>{b.status}</span>
                <h2>{b.show.movie.title}</h2>
                <p>
                  {b.show.theatre}, {b.show.city}
                </p>
                <p>
                  {dateLabel(b.show.starts_at)} · {timeLabel(b.show.starts_at)} · Seats{' '}
                  {b.seats.join(', ')}
                </p>
                <span className="tiny muted">
                  {b.id} · {money(b.total)} · Demo payment
                </span>
              </div>
              <div className="booking-list-actions">
                <button className="primary" onClick={() => setActive(b)}>
                  <Ticket size={15} />
                  View ticket
                </button>
                {b.status === 'confirmed' &&
                  !b.checked_in &&
                  Date.parse(b.show.starts_at) - Date.now() > 1800000 && (
                    <button className="text-link cancel-link" onClick={() => setCancel(b)}>
                      Cancel booking
                    </button>
                  )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty title="Your next movie night starts here">
          Choose a film from Discover and book your favourite seat.
        </Empty>
      )}
      {active && (
        <Modal wide onClose={() => setActive(null)} title="Your movie ticket">
          <TicketDetail ticket={active} accessToken={active.token} />
        </Modal>
      )}
      {cancel && (
        <Modal onClose={() => setCancel(null)} title="Cancel booking">
          <h2>Cancel this movie night?</h2>
          <p className="muted">
            Your {cancel.seats.length} seats for {cancel.show.movie.title} will be released. The
            full {money(cancel.total)} will be recorded as a demo refund. No real money was charged.
          </p>
          <div className="confirm-actions">
            <button className="secondary" disabled={busy} onClick={() => setCancel(null)}>
              Keep my seats
            </button>
            <button className="danger-button" disabled={busy} onClick={cancelTicket}>
              {busy ? 'Cancelling…' : 'Cancel booking'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

export function Admin({ notify, catalog }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('bookings');
  const [cancel, setCancel] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    () =>
      api('/admin')
        .then(setData)
        .catch((e) => setError(e.message)),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);
  async function checkIn(e) {
    e.preventDefault();
    const code = new FormData(e.target).get('code');
    try {
      setBusy(true);
      const input = JSON.parse(code);
      const result = await api('/admin/check-in', { method: 'POST', body: JSON.stringify(input) });
      notify(`Checked in ${result.name} · seats ${result.seats.join(', ')}`);
      load();
    } catch (e) {
      setError(
        e instanceof SyntaxError ? 'Paste the JSON payload from the ticket QR code.' : e.message,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">BEHIND THE SCENES</div>
          <h1>
            The cinema <span>dashboard.</span>
          </h1>
          <p>Manage demonstration screenings, bookings and check-ins.</p>
        </div>
        <button className="secondary" onClick={load}>
          <RefreshCw size={14} />
          Refresh
        </button>
      </div>
      <ErrorMessage>{error}</ErrorMessage>
      {data && (
        <>
          <div className="stat-grid">
            <div>
              <span>Confirmed demo revenue</span>
              <strong>{money(data.revenue)}</strong>
            </div>
            <div>
              <span>Recent bookings</span>
              <strong>{data.bookings.length}</strong>
            </div>
            <div>
              <span>Registered audiences</span>
              <strong>{data.users}</strong>
            </div>
            <div>
              <span>Loaded screenings</span>
              <strong>{data.shows.length}</strong>
            </div>
          </div>
          <form className="admin-checkin" onSubmit={checkIn}>
            <QrCode size={26} />
            <label className="field">
              Ticket check-in
              <input
                name="code"
                required
                placeholder='Paste QR payload: {"reference":"FR-…","token":"…"}'
              />
            </label>
            <button className="primary" disabled={busy}>
              Check in <Check size={15} />
            </button>
          </form>
          <ScheduleShow
            catalog={catalog}
            onSaved={() => {
              load();
              notify('Screening added. Audiences can book it now.');
            }}
          />
          <div className="ticket-tabs">
            <button
              className={tab === 'bookings' ? 'selected' : ''}
              onClick={() => setTab('bookings')}
            >
              Bookings
            </button>
            <button className={tab === 'shows' ? 'selected' : ''} onClick={() => setTab('shows')}>
              Screenings
            </button>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {(tab === 'bookings'
                    ? ['Reference', 'Movie / customer', 'Seats', 'Total', 'Status']
                    : ['Movie', 'Cinema', 'Showtime', 'Screen', 'Action']
                  ).map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tab === 'bookings'
                  ? data.bookings.map((b) => (
                      <tr key={b.id}>
                        <td>{b.id}</td>
                        <td>
                          {b.show.movie.title}
                          <small>
                            {b.name} · {b.email}
                          </small>
                        </td>
                        <td>{b.seats.join(', ')}</td>
                        <td>{money(b.total)}</td>
                        <td>{b.checked_in ? 'Checked in' : b.status}</td>
                      </tr>
                    ))
                  : data.shows.map((s) => (
                      <tr key={s.id}>
                        <td>
                          {catalog.movies.find((m) => m.id === s.movie_id)?.title || s.movie_id}
                        </td>
                        <td>
                          {s.theatre}
                          <small>{s.city}</small>
                        </td>
                        <td>
                          {dateLabel(s.starts_at)} · {timeLabel(s.starts_at)}
                        </td>
                        <td>{s.screen}</td>
                        <td>
                          {s.cancelled ? (
                            'Cancelled'
                          ) : (
                            <button className="text-link cancel-link" onClick={() => setCancel(s)}>
                              Cancel show
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {cancel && (
        <Modal onClose={() => setCancel(null)} title="Cancel screening">
          <h2>Cancel this screening?</h2>
          <p className="muted">
            All bookings for {cancel.theatre}, {dateLabel(cancel.starts_at)},{' '}
            {timeLabel(cancel.starts_at)} will be cancelled with full demo refunds. Active seat
            holds will be released.
          </p>
          <div className="confirm-actions">
            <button className="secondary" onClick={() => setCancel(null)}>
              Keep screening
            </button>
            <button
              className="danger-button"
              disabled={busy}
              onClick={async () => {
                try {
                  setBusy(true);
                  await api(`/admin/shows/${encodeURIComponent(cancel.id)}/cancel`, {
                    method: 'POST',
                  });
                  setCancel(null);
                  load();
                  notify('Screening cancelled. Demo refunds recorded.');
                } catch (e) {
                  setError(e.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Cancel screening
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
