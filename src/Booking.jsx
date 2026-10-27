import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Clock,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  Ticket,
  Users,
  Accessibility,
} from 'lucide-react';
import { api, dateLabel, money, timeLabel } from './api';
import { ErrorMessage, Modal, Poster, Rating } from './components';
import { TicketDetail } from './Account';

const priceFor = (seat) => (seat[0] >= 'I' ? 480 : seat[0] >= 'E' ? 320 : 220);
export function BookingFlow({ movie, city, catalog, user, onClose, onBooked }) {
  const [step, setStep] = useState('show');
  const [shows, setShows] = useState([]);
  const [show, setShow] = useState(null);
  const [date, setDate] = useState('');
  const [seats, setSeats] = useState([]);
  const [selected, setSelected] = useState([]);
  const [hold, setHold] = useState(null);
  const holdRef = useRef(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [group, setGroup] = useState(2);
  const [items, setItems] = useState({});
  const [promo, setPromo] = useState('');
  const [code, setCode] = useState('');
  const [remaining, setRemaining] = useState(300);
  const [ticket, setTicket] = useState(null);
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  useEffect(() => {
    let active = true;
    api(`/movies/${movie.id}/shows?city=${encodeURIComponent(city)}`)
      .then((data) => {
        if (active) {
          setShows(data);
          setDate(data[0]?.starts_at.slice(0, 10) || '');
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [movie.id, city]);
  useEffect(
    () => () => {
      if (holdRef.current)
        fetch(`/api/holds/${holdRef.current.id}`, { method: 'DELETE', keepalive: true }).catch(
          () => {},
        );
    },
    [],
  );
  useEffect(() => {
    if (!show || step !== 'seats') return;
    let active = true;
    const refresh = () =>
      api(`/shows/${encodeURIComponent(show.id)}/seats`)
        .then((data) => {
          if (!active) return;
          setSeats(data.seats);
          if (data.show.cancelled)
            setError('This screening has been cancelled. Please choose another.');
          setSelected((prev) =>
            prev.filter((id) =>
              data.seats.some((s) => s.id === id && ['free', 'yours'].includes(s.status)),
            ),
          );
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    refresh();
    const interval = setInterval(refresh, 3000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [show, step]);
  useEffect(() => {
    if (!hold || step !== 'checkout') return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((hold.expires - Date.now()) / 1000));
      setRemaining(left);
      if (!left) {
        holdRef.current = null;
        setHold(null);
        setSelected([]);
        setStep('seats');
        setError('Your hold expired. Select your seats again to continue.');
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [hold, step]);
  function toggleSeat(seat) {
    setError('');
    if (selected.includes(seat)) setSelected(selected.filter((s) => s !== seat));
    else if (selected.length === 8) setError('You can book up to 8 seats per order.');
    else setSelected([...selected, seat]);
  }
  function bestSeats() {
    const free = new Set(
      seats.filter((s) => s.status === 'free' || s.status === 'yours').map((s) => s.id),
    );
    const choices = [];
    for (const row of 'ABCDEFGHIJ')
      for (let start = 1; start <= 13 - group; start++) {
        const block = Array.from({ length: group }, (_, i) => `${row}${start + i}`);
        if (
          block.every((s) => free.has(s)) &&
          !(start <= 3 && start + group - 1 > 3) &&
          !(start <= 9 && start + group - 1 > 9)
        )
          choices.push({
            block,
            score: Math.abs(row.charCodeAt(0) - 70) * 2 + Math.abs(start + (group - 1) / 2 - 6.5),
          });
      }
    choices.sort((a, b) => a.score - b.score);
    if (choices[0]) {
      setSelected(choices[0].block);
      setError('');
    } else
      setError('No adjacent seats fit this group. Try a smaller group or select individual seats.');
  }
  async function reserve() {
    setBusy(true);
    setError('');
    try {
      const h = await api('/holds', {
        method: 'POST',
        body: JSON.stringify({ showId: show.id, seats: selected }),
      });
      holdRef.current = h;
      setHold(h);
      setStep('checkout');
    } catch (e) {
      setError(e.message);
      try {
        const data = await api(`/shows/${encodeURIComponent(show.id)}/seats`);
        setSeats(data.seats);
        setSelected((s) =>
          s.filter((id) =>
            data.seats.some((x) => x.id === id && ['free', 'yours'].includes(x.status)),
          ),
        );
      } catch {
        setSelected([]);
      }
    } finally {
      setBusy(false);
    }
  }
  async function release() {
    if (holdRef.current) {
      await api(`/holds/${holdRef.current.id}`, { method: 'DELETE' });
      holdRef.current = null;
      setHold(null);
    }
  }
  async function checkout(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const b = await api('/bookings', {
        method: 'POST',
        body: JSON.stringify({ holdId: hold.id, name, email, items, promo }),
      });
      holdRef.current = null;
      setHold(null);
      setTicket(b);
      setStep('done');
      onBooked(b);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const ticketTotal = selected.reduce((n, s) => n + priceFor(s), 0);
  const foodTotal = catalog.snacks.reduce((n, s) => n + s.price * (items[s.id] || 0), 0);
  const discount = promo ? Math.min(150, Math.round(ticketTotal * 0.1)) : 0;
  const total = ticketTotal + foodTotal - discount;
  return (
    <Modal wide onClose={onClose} title={`Book ${movie.title}`}>
      <div className="booking-top">
        <span className="eyebrow">YOUR NEXT BIG-SCREEN MOMENT</span>
        <div className="booking-steps">
          {['Showtime', 'Your seats', 'Checkout'].map((s, i) => (
            <span
              key={s}
              className={
                i === ['show', 'seats', 'checkout'].indexOf(step) || step === 'done' ? 'active' : ''
              }
            >
              <b>{step === 'done' ? <Check size={10} /> : i + 1}</b>
              {s}
            </span>
          ))}
        </div>
      </div>
      {step === 'done' ? (
        <TicketDetail ticket={ticket} />
      ) : (
        <>
          <div className="booking-movie">
            <Poster movie={movie} />
            <div>
              <Rating value={movie.rating} />
              <h2>{movie.title}</h2>
              <p>
                {movie.year} · {Math.floor(movie.runtime / 60)}h {movie.runtime % 60}m ·{' '}
                {movie.certificate}
              </p>
              <p>{movie.genres.join(' · ')}</p>
            </div>
          </div>
          {step === 'show' && (
            <>
              <p className="synopsis">{movie.description}</p>
              {movie.cast && (
                <p className="cast">
                  <strong>Starring</strong> {movie.cast}
                </p>
              )}
              <div className="section-heading booking-section-head">
                <h3>Choose your showtime</h3>
                <span>
                  <MapPin size={14} />
                  {city}
                </span>
              </div>
              <div className="date-strip">
                {catalog.dates.map((d, i) => (
                  <button
                    key={d}
                    className={date === d ? 'selected' : ''}
                    disabled={!shows.some((s) => s.starts_at.startsWith(d))}
                    onClick={() => setDate(d)}
                  >
                    <span>
                      {i === 0
                        ? 'TODAY'
                        : i === 1
                          ? 'TOMORROW'
                          : dateLabel(`${d}T12:00:00+05:30`, { weekday: 'short' })
                              .split(',')[0]
                              .toUpperCase()}
                    </span>
                    <strong>{dateLabel(`${d}T12:00:00+05:30`)}</strong>
                  </button>
                ))}
              </div>
              {loading ? (
                <p className="muted pulse">Finding screenings…</p>
              ) : shows.filter((s) => s.starts_at.startsWith(date)).length ? (
                shows
                  .filter((s) => s.starts_at.startsWith(date))
                  .map((s) => (
                    <div className="showtime-card" key={s.id}>
                      <div>
                        <h3>{s.theatre}</h3>
                        <p>
                          <MapPin size={13} />
                          {s.address}
                        </p>
                        <div className="show-tags">
                          <span>{s.format}</span>
                          <span>Screen {s.screen}</span>
                          <span>Accessible seats</span>
                        </div>
                      </div>
                      <button
                        className="showtime-button"
                        onClick={() => {
                          setShow(s);
                          setSelected([]);
                          setSeats([]);
                          setError('');
                          setStep('seats');
                        }}
                      >
                        <strong>{timeLabel(s.starts_at)}</strong>
                        <span>From ₹220</span>
                      </button>
                    </div>
                  ))
              ) : (
                <div className="info-panel">
                  <CalendarDays size={20} />
                  <p>No more screenings on this date. Choose another day.</p>
                </div>
              )}
              <div className="booking-note">
                <ShieldCheck size={15} />
                Zero booking fees. Full demo refund until 30 minutes before showtime.
              </div>
              <p className="tiny muted">
                Repertory demonstration screenings. Original film ratings are shown; venue age
                restrictions may differ.
              </p>
            </>
          )}
          {step === 'seats' && (
            <>
              <button
                className="text-link back-link"
                onClick={() => {
                  setStep('show');
                  setError('');
                }}
              >
                <ArrowLeft size={14} />
                Change showtime
              </button>
              <div className="selected-show">
                <span>
                  <MapPin size={14} />
                  {show.theatre} · Screen {show.screen}
                </span>
                <span>
                  <CalendarDays size={14} />
                  {dateLabel(show.starts_at)} · {timeLabel(show.starts_at)} · {show.format}
                </span>
              </div>
              <div className="seat-toolbar">
                <div>
                  <h3>Your seat, your view.</h3>
                  <p>Pick up to 8 seats. Availability refreshes every 3 seconds.</p>
                </div>
                <div className="group-picker">
                  <label htmlFor="group-size">
                    <Users size={15} />
                  </label>
                  <select
                    id="group-size"
                    aria-label="Group size"
                    value={group}
                    onChange={(e) => setGroup(Number(e.target.value))}
                  >
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>
                        {n} {n === 1 ? 'person' : 'people'}
                      </option>
                    ))}
                  </select>
                  <button onClick={bestSeats} disabled={!seats.length}>
                    <Sparkles size={14} />
                    Best seats
                  </button>
                </div>
              </div>
              <div className="seat-map-scroll">
                <div className="seat-map">
                  <div className="screen-line" />
                  <div className="screen-label">SCREEN — THIS WAY</div>
                  {'ABCDEFGHIJ'.split('').map((row, ri) => (
                    <div key={row}>
                      <div className="tier-label">
                        {ri === 0
                          ? 'CLASSIC · ₹220'
                          : ri === 4
                            ? 'PRIME · ₹320'
                            : ri === 8
                              ? 'RECLINER · ₹480'
                              : ''}
                      </div>
                      <div className="seat-row">
                        <span className="row-letter">{row}</span>
                        {Array.from({ length: 12 }, (_, i) => {
                          const id = `${row}${i + 1}`;
                          const seat = seats.find((s) => s.id === id);
                          return (
                            <button
                              key={id}
                              className={`seat ${selected.includes(id) ? 'selected' : seat?.status || 'loading'} ${i === 3 || i === 9 ? 'aisle' : ''} ${seat?.accessible ? 'accessible' : ''}`}
                              disabled={!seat || ['booked', 'held'].includes(seat.status)}
                              aria-pressed={selected.includes(id)}
                              aria-label={`Seat ${id}, ${seat ? (selected.includes(id) ? 'selected' : seat.status) : 'loading'}, ${money(priceFor(id))}${seat?.accessible ? ', wheelchair space' : ''}`}
                              onClick={() => toggleSeat(id)}
                            >
                              {seat?.accessible ? <Accessibility size={13} /> : i + 1}
                            </button>
                          );
                        })}
                        <span className="row-letter right-letter">{row}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="seat-legend">
                <span>
                  <i className="free" />
                  Available
                </span>
                <span>
                  <i className="selected" />
                  Selected
                </span>
                <span>
                  <i className="booked" />
                  Booked
                </span>
                <span>
                  <i className="held" />
                  On hold
                </span>
                <span>
                  <Accessibility size={14} />
                  Wheelchair space
                </span>
              </div>
              <div className="seat-summary">
                <div>
                  <span className="muted">
                    {selected.length
                      ? `${selected.length} ${selected.length === 1 ? 'seat' : 'seats'} selected`
                      : 'Choose your seats'}
                  </span>
                  <strong>
                    {selected.length ? selected.join(', ') : 'The best stories start here.'}
                  </strong>
                </div>
                <div className="summary-price">
                  <strong>{money(ticketTotal)}</strong>
                  <span>No booking fee</span>
                </div>
                <button className="primary" disabled={!selected.length || busy} onClick={reserve}>
                  {busy ? 'Holding seats…' : 'Continue'}
                  <ArrowRight size={16} />
                </button>
              </div>
            </>
          )}
          {step === 'checkout' && (
            <form onSubmit={checkout}>
              <div className="checkout-heading">
                <button
                  type="button"
                  className="text-link"
                  disabled={busy}
                  onClick={async () => {
                    try {
                      await release();
                      setStep('seats');
                      setError('');
                    } catch (e) {
                      setError(e.message);
                    }
                  }}
                >
                  <ArrowLeft size={14} />
                  Change seats
                </button>
                <span className={`hold-timer ${remaining < 60 ? 'urgent' : ''}`}>
                  <Clock size={14} />
                  Seats held for {Math.floor(remaining / 60)}:
                  {String(remaining % 60).padStart(2, '0')}
                </span>
              </div>
              <div className="checkout-grid">
                <div>
                  <h3>A little something for the show?</h3>
                  <p className="muted small">Optional snacks. Big-screen essentials.</p>
                  <div className="snacks">
                    {catalog.snacks.map((s, i) => (
                      <div className="snack-row" key={s.id}>
                        <span className="snack-emoji" aria-hidden="true">
                          {['🍿', '🥤', '🧀'][i]}
                        </span>
                        <div>
                          <strong>{s.name}</strong>
                          <span>{money(s.price)}</span>
                        </div>
                        <div className="quantity-control">
                          <button
                            type="button"
                            aria-label={`Remove ${s.name}`}
                            disabled={!(items[s.id] || 0)}
                            onClick={() =>
                              setItems({ ...items, [s.id]: Math.max(0, (items[s.id] || 0) - 1) })
                            }
                          >
                            <Minus size={13} />
                          </button>
                          <span>{items[s.id] || 0}</span>
                          <button
                            type="button"
                            aria-label={`Add ${s.name}`}
                            disabled={(items[s.id] || 0) >= 10}
                            onClick={() => setItems({ ...items, [s.id]: (items[s.id] || 0) + 1 })}
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <h3 className="contact-title">Who's coming to the movies?</h3>
                  <label className="field">
                    Your name
                    <input
                      autoComplete="name"
                      required
                      minLength={2}
                      maxLength={80}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Full name"
                    />
                  </label>
                  <label className="field">
                    Email address
                    <input
                      type="email"
                      autoComplete="email"
                      required
                      maxLength={254}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                    />
                  </label>
                  <p className="tiny muted">
                    Your ticket is available instantly here. Email delivery is not enabled in this
                    demo.
                  </p>
                </div>
                <div className="order-summary">
                  <span className="eyebrow">YOUR MOVIE NIGHT</span>
                  <h3>{movie.title}</h3>
                  <p>
                    {show.theatre}, {city}
                  </p>
                  <p>
                    {dateLabel(show.starts_at)} · {timeLabel(show.starts_at)}
                  </p>
                  <div className="summary-seats">
                    <Ticket size={16} />
                    {selected.join(', ')}
                  </div>
                  <div className="price-lines">
                    <div>
                      <span>Tickets × {selected.length}</span>
                      <span>{money(ticketTotal)}</span>
                    </div>
                    <div>
                      <span>Food & drinks</span>
                      <span>{money(foodTotal)}</span>
                    </div>
                    <div>
                      <span>Booking fee</span>
                      <span className="lime">FREE</span>
                    </div>
                    {discount > 0 && (
                      <div className="lime">
                        <span>FIRSTFRAME savings</span>
                        <span>−{money(discount)}</span>
                      </div>
                    )}
                  </div>
                  <div className="promo-input">
                    <input
                      aria-label="Offer code"
                      placeholder="Have an offer code?"
                      value={code}
                      onChange={(e) => setCode(e.target.value.toUpperCase())}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (code.trim() === 'FIRSTFRAME') {
                          setPromo('FIRSTFRAME');
                          setError('');
                        } else if (!code.trim()) {
                          setPromo('');
                          setError('');
                        } else setError('Use FIRSTFRAME for 10% off tickets, up to ₹150.');
                      }}
                    >
                      {promo ? 'Applied ✓' : 'Apply'}
                    </button>
                  </div>
                  <div className="grand-total">
                    <span>Total</span>
                    <strong>{money(total)}</strong>
                  </div>
                  <span className="tiny muted">Demo prices include all applicable charges.</span>
                  <div className="demo-payment">
                    <ShieldCheck size={16} />
                    <div>
                      <strong>Demo checkout</strong>
                      <p>No payment details needed. No money charged.</p>
                    </div>
                  </div>
                  <button
                    className="primary pay-button"
                    type="submit"
                    disabled={busy || remaining === 0}
                  >
                    {busy ? 'Confirming…' : 'Confirm demo booking'}
                    <ArrowRight size={16} />
                  </button>
                  <p className="cancellation-note">
                    Full demo refund until 30 minutes before your screening. Cancel from My tickets.
                  </p>
                </div>
              </div>
            </form>
          )}
          <ErrorMessage>{error}</ErrorMessage>
        </>
      )}
    </Modal>
  );
}
