import { useEffect, useRef } from "react";

/**
 * Visualises the live RMS level of the assistant audio by driving a bar's width
 * directly via ref in a rAF loop (no per-frame React render). This is the
 * visible proof that the Web Audio tap on the Realtime output track works — the
 * same signal feeds the audio2expression model in Phase 3.
 */
export function OutputLevelMeter({
  getLevel,
  active,
}: {
  getLevel: () => number;
  active: boolean;
}) {
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!active) {
      if (barRef.current) barRef.current.style.inlineSize = "0%";
      return;
    }
    let raf = 0;
    const tick = () => {
      if (barRef.current) {
        barRef.current.style.inlineSize = `${Math.round(getLevel() * 100)}%`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, getLevel]);

  return (
    <div
      className="level-meter"
      role="meter"
      aria-label="Assistant audio output level"
    >
      <div ref={barRef} className="level-meter-bar" />
    </div>
  );
}
