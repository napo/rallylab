// Person-review layout for the real wizard window: photo and court map
// side by side, whole image at its own aspect ratio (no letterbox bars,
// no crop), compact selected-person panel always visible. Pure and
// testable; the UI applies the returned pixel sizes on resize.
export function personReviewLayout({ width, height, photoAspect = 16 / 9, mapAspect = 15 / 24, gap = 12 } = {}) {
  const W = Math.max(0, Number(width) || 0), H = Math.max(0, Number(height) || 0);
  const aspect = Number.isFinite(photoAspect) && photoAspect > 0 ? photoAspect : 16 / 9;
  const panelWidth = Math.round(Math.min(350, Math.max(248, W * 0.24)));
  const available = Math.max(0, W - panelWidth - gap * 2);
  // Photo and map share one height; shrink both together when the window
  // is narrow instead of stacking or scrolling the page. Panel height
  // includes the static heading row above the image surface, so the
  // displayed frame itself keeps the photo aspect ratio and fills the
  // panel width instead of letterboxing inside it.
  const chrome = 36;
  const sharedHeight = Math.min(Math.max(0, H - chrome), available / (aspect + mapAspect));
  const photoWidth = Math.floor(aspect * sharedHeight);
  const mapWidth = Math.floor(mapAspect * sharedHeight);
  const heightPx = Math.floor(sharedHeight) + chrome;
  return {
    photo: { width: photoWidth, height: heightPx },
    map: { width: mapWidth, height: heightPx },
    panel: { width: panelWidth, height: Math.floor(H) },
    gap,
    chrome,
    // Leftover width goes to breathing room, never to distorted media.
    leftover: Math.max(0, W - photoWidth - mapWidth - panelWidth - gap * 2),
  };
}
