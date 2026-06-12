import type { ExpressionSource } from "./useExpressionSource";
import { ARKIT_BLENDSHAPES } from "./arkit";

interface SequenceFrame {
  weights: number[];
  time: number;
}
interface ArkitSequence {
  names?: string[];
  frames: SequenceFrame[];
}

/**
 * Plays a canned ARKit expression sequence (LAM's `{names, frames:[{weights,
 * time}]}` format) onto an ExpressionSource, scheduling frames by their `time`
 * field against the wall clock. Returns a stop function. Useful for exercising
 * the avatar's expression rig without the full audio2expression stack — and the
 * same frame shape the streaming service emits.
 */
export async function playArkitSequence(
  source: ExpressionSource,
  url: string,
  opts: { loop?: boolean } = {},
): Promise<() => void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`expression sequence ${res.status}`);
  const seq: ArkitSequence = await res.json();
  const names = seq.names ?? [...ARKIT_BLENDSHAPES];
  const frames = seq.frames;
  if (frames.length === 0) return () => {};

  const duration = frames[frames.length - 1].time || frames.length / 30;
  let raf = 0;
  let stopped = false;
  let start: number | null = null;

  const toExpression = (weights: number[]) => {
    const expr: Record<string, number> = {};
    for (let i = 0; i < names.length; i++) expr[names[i]] = weights[i] ?? 0;
    return expr;
  };

  const tick = (now: number) => {
    if (stopped) return;
    if (start === null) start = now;
    let elapsed = (now - start) / 1000;
    if (opts.loop) elapsed %= duration;

    // Last frame whose time has passed.
    let i = 0;
    while (i + 1 < frames.length && frames[i + 1].time <= elapsed) i++;
    source.setExpression(toExpression(frames[i].weights));

    if (!opts.loop && elapsed >= duration) {
      source.clear();
      return;
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    source.clear();
  };
}
