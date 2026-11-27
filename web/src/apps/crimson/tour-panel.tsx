import { actFor, TOUR_LENGTH, type TourState } from './tour';

/**
 * The judge's control: a brass plaque on the hall wall that walks the five
 * required behaviours in order. While it runs it becomes the narration panel -
 * the act, the clerk's line, and pause or stop.
 */
export function TourPanel({ tour }: { tour: TourState }) {
  const live = tour.running || tour.paused || Boolean(tour.error);
  const step = Math.min(tour.index, TOUR_LENGTH);
  const act = actFor(Math.max(1, step));

  if (!live) {
    return (
      <div className={`cr-tour${tour.done ? ' is-done' : ''}`}>
        <div className="cr-tour__frame">
          <span className="cr-tour__head">The day&rsquo;s walk</span>
          <span className="cr-tour__sub">
            {tour.done ? 'five acts, all of them on the record' : 'five acts, in order'}
          </span>
          <button
            type="button"
            className="cr-tour__run"
            onClick={tour.start}
            data-testid="tour-start"
          >
            <span className="cr-tour__play" aria-hidden="true" />
            {tour.done ? 'Walk it again' : 'Walk the book'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="cr-tour is-live" role="status" aria-live="polite">
      <div className="cr-tour__frame">
        <span className="cr-tour__head">
          Act {act} of 5
          <span className="cr-tour__count"> · step {step} of {TOUR_LENGTH}</span>
        </span>
        <p className="cr-tour__say" data-testid="tour-say">
          {tour.error ? `The walk stopped: ${tour.error}` : tour.say}
        </p>
        <div className="cr-tour__acts" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className={`cr-tour__dot${n < act ? ' is-past' : n === act ? ' is-now' : ''}`} />
          ))}
        </div>
        <div className="cr-tour__actions">
          {tour.error ? null : (
            <button
              type="button"
              className="cr-tour__btn"
              onClick={tour.paused ? tour.resume : tour.pause}
              data-testid="tour-pause"
            >
              {tour.paused ? 'Resume' : 'Pause'}
            </button>
          )}
          <button type="button" className="cr-tour__btn" onClick={tour.stop} data-testid="tour-stop">
            {tour.error ? 'Close' : 'Stop'}
          </button>
        </div>
      </div>
    </div>
  );
}
