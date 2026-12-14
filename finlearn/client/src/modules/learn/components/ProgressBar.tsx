export function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  const percent = max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0
  return (
    <div
      className="learn-progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
    >
      <span className="fl-progress" style={{ clipPath: `inset(0 ${100 - percent}% 0 0 round 999px)` }} aria-hidden="true">
        <span className="fl-paint-texture fl-paint-texture--progress" data-paint="ocean" />
      </span>
    </div>
  )
}
