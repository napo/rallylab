// Unified playback step for the real <video> and the native FFmpeg
// stills preview. The preview is honest stills at about 4 fps: each
// tick advances rate * tick seconds of media time, so 1x, 0.5x and
// 0.25x mean the same thing in both modes, and the preview stops
// exactly at the requested limit (e.g. contact + 0.8 s) instead of
// running past it. It is not a fluid transcoded player.
export const NATIVE_PLAY_TICK_MS = 250;
export function nextPlaybackTime({time, rate = 1, tickMs = NATIVE_PLAY_TICK_MS, limit = null, duration = null}) {
  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
  const end = Math.min(
    limit !== null && Number.isFinite(limit) ? limit : Infinity,
    duration !== null && Number.isFinite(duration) ? duration : Infinity,
  );
  const next = time + safeRate * tickMs / 1000;
  if (next >= end) return {time: Math.max(time, end === Infinity ? next : end), stop: true};
  return {time: next, stop: false};
}
export function playbackLimitReached(time, limit) {
  return limit !== null && Number.isFinite(limit) && time >= limit;
}
