export default function Thumbnail({ t, item, pos }) {
  const swapsDimensions = item.rotation % 180 !== 0
  return (
    <div
      className="relative w-full overflow-hidden bg-white"
      style={{ aspectRatio: swapsDimensions ? `${t.h} / ${t.w}` : `${t.w} / ${t.h}` }}
    >
      <img
        src={t.url}
        alt={`Page ${pos + 1}, from original page ${item.pageIndex + 1}`}
        className={swapsDimensions ? 'absolute left-1/2 top-1/2 max-w-none' : 'block w-full'}
        style={
          swapsDimensions
            ? {
                width: `${(t.w / t.h) * 100}%`,
                transform: `translate(-50%, -50%) rotate(${item.rotation}deg)`,
              }
            : item.rotation
              ? { transform: `rotate(${item.rotation}deg)` }
              : undefined
        }
      />
    </div>
  )
}
