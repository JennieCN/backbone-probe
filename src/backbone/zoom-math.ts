export const BACKBONE_ZOOM_MIN = 0.75
export const BACKBONE_ZOOM_MAX = 3.4
export const BACKBONE_2D_ZOOM_MAX = 4.8

const GLOBE_DIST_AT_MIN = 430
const GLOBE_DIST_AT_MAX = 124

const RADAR_RADIUS_AT_MIN = 380
const RADAR_RADIUS_AT_MAX = 125

export function clampBackboneZoom(zoom: number, maxZoom = BACKBONE_ZOOM_MAX): number {
  if (!Number.isFinite(zoom)) return 1.18
  return Math.max(BACKBONE_ZOOM_MIN, Math.min(maxZoom, zoom))
}

/**
 * Strictly monotonic log-linear mapping from zoom [0.75, 3.4] to 3D globe camera distance [430, 124].
 * Every equal ratio zoom step (+20% / -20%) produces an equal proportional distance change with ZERO dead zone.
 */
export function globeDistanceForZoom(zoom: number): number {
  const z = clampBackboneZoom(zoom, BACKBONE_ZOOM_MAX)
  const t = Math.log(z / BACKBONE_ZOOM_MIN) / Math.log(BACKBONE_ZOOM_MAX / BACKBONE_ZOOM_MIN)
  return GLOBE_DIST_AT_MIN * Math.pow(GLOBE_DIST_AT_MAX / GLOBE_DIST_AT_MIN, t)
}

/**
 * Strictly monotonic invertible mapping between zoom [0.75, 3.4] and Orbit Radar camera radius [380, 125].
 */
export function radarRadiusForZoom(zoom: number): number {
  const z = clampBackboneZoom(zoom, BACKBONE_ZOOM_MAX)
  const t = Math.log(z / BACKBONE_ZOOM_MIN) / Math.log(BACKBONE_ZOOM_MAX / BACKBONE_ZOOM_MIN)
  return RADAR_RADIUS_AT_MIN * Math.pow(RADAR_RADIUS_AT_MAX / RADAR_RADIUS_AT_MIN, t)
}

export function radarZoomForRadius(radius: number): number {
  const r = Math.max(RADAR_RADIUS_AT_MAX, Math.min(RADAR_RADIUS_AT_MIN, Number.isFinite(radius) ? radius : 268))
  const t = Math.log(r / RADAR_RADIUS_AT_MIN) / Math.log(RADAR_RADIUS_AT_MAX / RADAR_RADIUS_AT_MIN)
  return clampBackboneZoom(BACKBONE_ZOOM_MIN * Math.pow(BACKBONE_ZOOM_MAX / BACKBONE_ZOOM_MIN, t), BACKBONE_ZOOM_MAX)
}

/**
 * Compute multiplicative zoom factor from a WheelEvent across Chrome, Firefox, Safari, mouse wheel, and trackpad.
 * Scrolling UP (deltaY < 0) or pinching OUT (ctrlKey + deltaY < 0) returns factor > 1 (zoom in).
 */
export function wheelZoomFactor(e: { deltaY: number; deltaMode: number; ctrlKey?: boolean }): number {
  let dy = e.deltaY
  if (e.deltaMode === 1) dy *= 16
  else if (e.deltaMode === 2) dy *= 120
  const clamped = Math.max(-140, Math.min(140, dy))
  const sens = e.ctrlKey ? 0.0085 : 0.0022
  return Math.exp(-clamped * sens)
}
