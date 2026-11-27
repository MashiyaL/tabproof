import { Crest } from './ornaments';

/** The brass cartouche above the book: the house, its trade, and its credit. */
export function Plaque() {
  return (
    <header className="cr-plaque">
      <div className="cr-plaque__plate">
        <span className="cr-plaque__rivet cr-plaque__rivet--tl" aria-hidden="true" />
        <span className="cr-plaque__rivet cr-plaque__rivet--tr" aria-hidden="true" />
        <span className="cr-plaque__rivet cr-plaque__rivet--bl" aria-hidden="true" />
        <span className="cr-plaque__rivet cr-plaque__rivet--br" aria-hidden="true" />
        <span className="cr-plaque__crest">
          <Crest />
        </span>
        <div className="cr-plaque__words">
          <p className="cr-plaque__kicker">The house of</p>
          <h1 className="cr-plaque__name">Bonded Tabs</h1>
          <p className="cr-plaque__trade">Bankers &amp; bond-writers</p>
        </div>
        <span className="cr-plaque__crest cr-plaque__crest--right">
          <Crest />
        </span>
      </div>
      <p className="cr-plaque__credit">styled after the banking halls of Crimson Desert</p>
    </header>
  );
}
