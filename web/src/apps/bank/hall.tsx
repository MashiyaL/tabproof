/** The hall itself: stone, one lamp, a slow moving light and the dust in it. */
export function Hall({ brand }: { brand: boolean }) {
  return (
    <div className="bk-hall" aria-hidden="true">
      <div className="bk-hall__still" />
      <video
        className="bk-hall__video"
        src="/media/hall/hall.mp4"
        poster="/media/hall/hall-poster.jpg"
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        tabIndex={-1}
      />
      <video
        className="bk-hall__embers"
        src="/media/hall/embers.mp4"
        poster="/media/hall/embers-poster.jpg"
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        tabIndex={-1}
      />
      <div className={`bk-hall__blood${brand ? ' is-lit' : ''}`} />
      <div className="bk-hall__lamp" />
      <div className="bk-hall__vignette" />
      <div className="bk-hall__touch" />
      <div className="bk-hall__dust" />
      <div className="bk-hall__grain" />
    </div>
  );
}
