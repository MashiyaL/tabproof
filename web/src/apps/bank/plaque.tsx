import { Crest } from './ornaments';

/** The brass cartouche above the book: the house and its trade. */
export function Plaque() {
  return (
    <header className="bk-plaque">
      <div className="bk-plaque__plate">
        <span className="bk-plaque__rivet bk-plaque__rivet--tl" aria-hidden="true" />
        <span className="bk-plaque__rivet bk-plaque__rivet--tr" aria-hidden="true" />
        <span className="bk-plaque__rivet bk-plaque__rivet--bl" aria-hidden="true" />
        <span className="bk-plaque__rivet bk-plaque__rivet--br" aria-hidden="true" />
        <span className="bk-plaque__crest">
          <Crest />
        </span>
        <div className="bk-plaque__words">
          <p className="bk-plaque__kicker">The house of</p>
          <h1 className="bk-plaque__name">Bonded Tabs</h1>
          <p className="bk-plaque__trade">Bankers &amp; bond-writers</p>
        </div>
        <span className="bk-plaque__crest bk-plaque__crest--right">
          <Crest />
        </span>
      </div>
    </header>
  );
}
