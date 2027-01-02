// Person-review layout for the real wizard window: photo and court map
// side by side, whole image at its own aspect ratio (no crop), compact
// selected-person panel always visible. Pure and testable; the UI
// applies the returned pixel sizes on resize.
export function personReviewLayout({ width, height, photoAspect = 16 / 9, mapAspect = 15 / 24, gap = 12, chrome = 36 } = {}) {
  const W = Math.max(0, Number(width) || 0), H = Math.max(0, Number(height) || 0);
  const aspect = Number.isFinite(photoAspect) && photoAspect > 0 ? photoAspect : 16 / 9;
  const panelWidth = Math.round(Math.min(350, Math.max(248, W * 0.24)));
  const available = Math.max(0, W - panelWidth - gap * 2);
  // `chrome` is the static command row above the image surface, so the
  // displayed frame keeps the photo aspect ratio instead of letterboxing.
  const imageHeight = Math.max(0, H - chrome);
  const landscape = mapAspect > 1;
  // Portrait map: photo and map share one height. Landscape map (side
  // camera): an equal height would give the map almost half of the
  // width, so the photo takes two thirds and the map fits the rest.
  const sharedHeight = landscape
    ? Math.min(imageHeight, (available * 2 / 3) / aspect)
    : Math.min(imageHeight, available / (aspect + mapAspect));
  const photoWidth = Math.floor(aspect * sharedHeight);
  const mapWidth = landscape
    ? Math.floor(Math.min(available - photoWidth, mapAspect * imageHeight))
    : Math.floor(mapAspect * sharedHeight);
  const heightPx = Math.floor(sharedHeight) + chrome;
  return {
    photo: { width: photoWidth, height: heightPx },
    // A landscape court is limited by width: its panel uses the full
    // height so the commands above it do not shrink the drawing.
    map: { width: mapWidth, height: landscape ? Math.floor(H) : heightPx },
    panel: { width: panelWidth, height: Math.floor(H) },
    gap,
    chrome,
    // Leftover width goes to breathing room, never to distorted media.
    leftover: Math.max(0, W - photoWidth - mapWidth - panelWidth - gap * 2),
  };
}
