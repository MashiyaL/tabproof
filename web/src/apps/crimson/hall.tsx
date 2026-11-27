/** The hall itself: stone, one lamp, a slow moving light and the dust in it. */
export function Hall({ brand }: { brand: boolean }) {
  return (
    <div className="cr-hall" aria-hidden="true">
      <div className="cr-hall__still" />
      <video
        className="cr-hall__video"
        src="/media/crimson/hall.mp4"
        poster="/media/crimson/hall-poster.jpg"
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        tabIndex={-1}
      />
      <video
        className="cr-hall__embers"
        src="/media/crimson/embers.mp4"
        poster="/media/crimson/embers-poster.jpg"
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        tabIndex={-1}
      />
      <div className={`cr-hall__blood${brand ? ' is-lit' : ''}`} />
      <div className="cr-hall__lamp" />
      <div className="cr-hall__vignette" />
      <div className="cr-hall__touch" />
      <div className="cr-hall__dust" />
      <div className="cr-hall__grain" />
    </div>
  );
}
