/* Career map projection. Pure (no DOM): the build script (scripts/maps/build.js) and the game use the same functions,
   so the pre-drawn country paths in maps/<region>.json line up with the stars and arrows.
   Equirectangular, scaled by cos(lat0) so that degrees keep their real proportions near the region's middle latitude.
   viewBox is always WIDTH units wide; x grows east, y grows south. */

export const WIDTH = 1000;

/** Regions: west/east/north/south in degrees, lat0 = standard parallel. Listed smallest first. */
export const REGIONS = {
  europe: { west: -12, east: 32, north: 62, south: 34, lat0: 48 },
  'north-america': { west: -128, east: -64, north: 52, south: 20, lat0: 38 },
  'east-asia': { west: 100, east: 150, north: 48, south: 17, lat0: 32 },
  world: { west: -180, east: 180, north: 84, south: -58, lat0: 0 },
};
export const REGION_ORDER = ['europe', 'north-america', 'east-asia', 'world'];

/** Margin (degrees) a stop must keep from the region edge, so markers and badges stay inside the frame. */
export const REGION_MARGIN = 2;

const rad = (deg) => (deg * Math.PI) / 180;

/** Full projection parameters of a region (what maps/<region>.json stores as `proj`). */
export function projectionOf(region) {
  const r = REGIONS[region];
  if (!r) throw new Error(`Unknown region ${region}`);
  const k = WIDTH / (r.east - r.west);
  const height = ((r.north - r.south) * k) / Math.cos(rad(r.lat0));
  return { west: r.west, east: r.east, north: r.north, south: r.south, lat0: r.lat0, width: WIDTH, height };
}

/** [x, y] in viewBox units for a lat/lng, with the parameters returned by projectionOf(). */
export function projectPoint(lat, lng, proj) {
  const k = proj.width / (proj.east - proj.west);
  return [(lng - proj.west) * k, ((proj.north - lat) * k) / Math.cos(rad(proj.lat0))];
}

/**
 * Smallest region whose box (shrunk by REGION_MARGIN) holds every point; 'world' otherwise.
 * points: [{ lat, lng }]. No points → 'world'.
 */
export function regionFor(points) {
  const pts = points.filter((p) => p && p.lat != null && p.lng != null);
  if (!pts.length) return 'world';
  for (const name of REGION_ORDER) {
    const r = REGIONS[name];
    const inside = pts.every((p) => p.lng >= r.west + REGION_MARGIN && p.lng <= r.east - REGION_MARGIN
      && p.lat >= r.south + REGION_MARGIN && p.lat <= r.north - REGION_MARGIN);
    if (inside) return name;
  }
  return 'world';
}
