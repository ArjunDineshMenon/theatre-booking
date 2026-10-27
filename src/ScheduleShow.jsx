import { useState } from 'react';
import { CalendarPlus, ChevronDown } from 'lucide-react';
import { api } from './api';
import { ErrorMessage } from './components';

export function ScheduleShow({ catalog, onSaved }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const input = Object.fromEntries(new FormData(e.target));
    input.screen = Number(input.screen);
    input.startsAt += ':00+05:30';
    try {
      await api('/admin/shows', { method: 'POST', body: JSON.stringify(input) });
      e.target.reset();
      onSaved();
      setOpen(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="schedule-panel">
      <button className="schedule-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
        <CalendarPlus size={20} />
        <span>
          <strong>Schedule a screening</strong>
          <small>Add a show with auditorium conflict checks.</small>
        </span>
        <ChevronDown size={17} />
      </button>
      {open && (
        <form onSubmit={submit} className="schedule-form">
          <label className="field">
            Film
            <select name="movieId" required>
              {catalog.movies.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} ({m.year})
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            City
            <select name="city">
              {catalog.cities.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Cinema
            <select name="theatre">
              {catalog.venues.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Address
            <input
              name="address"
              required
              minLength={4}
              maxLength={150}
              placeholder="Cinema street address"
            />
          </label>
          <label className="field">
            Screen
            <select name="screen">
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={i + 1}>
                  Screen {i + 1}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Format
            <select name="format">
              <option>2D</option>
              <option>IMAX</option>
              <option>Dolby Atmos</option>
            </select>
          </label>
          <label className="field">
            Showtime (India Standard Time)
            <input
              type="datetime-local"
              name="startsAt"
              required
              min={`${catalog.dates[0]}T00:00`}
              max={`${catalog.dates.at(-1)}T23:59`}
            />
          </label>
          <div className="schedule-submit">
            <p className="tiny muted">
              Allow the film runtime plus 10 minutes between screenings in the same auditorium. New
              shows start with all seats available.
            </p>
            <button className="primary" disabled={busy}>
              {busy ? 'Scheduling…' : 'Add screening'}
            </button>
          </div>
          <ErrorMessage>{error}</ErrorMessage>
        </form>
      )}
    </section>
  );
}
