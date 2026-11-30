import { geoDistance, geoInterpolate } from 'd3-geo'

export interface AmbientCable {
  id: string
  name: string
  region: 'transpac' | 'asia' | 'eu-asia' | 'transatl' | 'americas'
  waypoints: [number, number][]
  strands: number
}

export interface GlobalHubDot {
  code: string
  name: string
  coords: [number, number]
}

/** Major global submarine cable landing hubs & IXPs (subtle ambient coastal shimmer). */
export const GLOBAL_HUB_DOTS: readonly GlobalHubDot[] = [
  { code: 'HKG', name: 'Hong Kong', coords: [114.17, 22.32] },
  { code: 'TPE', name: 'Taipei', coords: [121.56, 25.03] },
  { code: 'TYO', name: 'Tokyo / Chikura', coords: [139.95, 34.98] },
  { code: 'SHA', name: 'Shanghai', coords: [121.85, 31.05] },
  { code: 'ICN', name: 'Busan / Seoul', coords: [129.07, 35.18] },
  { code: 'SIN', name: 'Singapore', coords: [103.82, 1.35] },
  { code: 'MNL', name: 'Manila / Luzon', coords: [120.98, 14.6] },
  { code: 'GUM', name: 'Guam', coords: [144.79, 13.44] },
  { code: 'HNL', name: 'Hawaii', coords: [-157.86, 21.31] },
  { code: 'SYD', name: 'Sydney', coords: [151.21, -33.87] },
  { code: 'PER', name: 'Perth', coords: [115.86, -31.95] },
  { code: 'SEA', name: 'Seattle / Oregon', coords: [-123.9, 45.6] },
  { code: 'SJC', name: 'San Jose / Bay', coords: [-122.42, 37.77] },
  { code: 'LAX', name: 'Los Angeles', coords: [-118.4, 33.94] },
  { code: 'DAL', name: 'Dallas', coords: [-96.8, 32.78] },
  { code: 'NYC', name: 'New York', coords: [-74.01, 40.71] },
  { code: 'MIA', name: 'Miami', coords: [-80.19, 25.76] },
  { code: 'LON', name: 'London / Bude', coords: [-4.54, 50.83] },
  { code: 'FRA', name: 'Frankfurt', coords: [8.68, 50.11] },
  { code: 'AMS', name: 'Amsterdam', coords: [4.9, 52.37] },
  { code: 'MRS', name: 'Marseille', coords: [5.37, 43.3] },
  { code: 'LIS', name: 'Lisbon', coords: [-9.14, 38.72] },
  { code: 'CAI', name: 'Suez / Cairo', coords: [32.55, 29.97] },
  { code: 'DXB', name: 'Fujairah / Dubai', coords: [56.33, 25.13] },
  { code: 'BOM', name: 'Mumbai', coords: [72.88, 19.08] },
  { code: 'MAA', name: 'Chennai', coords: [80.27, 13.08] },
  { code: 'CPT', name: 'Cape Town', coords: [18.42, -33.92] },
  { code: 'GRU', name: 'Sao Paulo', coords: [-46.33, -23.96] },
]

/** Real-world global subsea & terrestrial backbone corridors for rich ambient atlas texture. */
export const GLOBAL_SUBSEA_ATLAS: readonly AmbientCable[] = [
  // Trans-Pacific North & Central
  { id: 'amb:faster', name: 'FASTER', region: 'transpac', strands: 3, waypoints: [[139.95, 34.98], [156, 40.5], [178, 45.2], [-158, 46.8], [-138, 46.2], [-124.0, 45.5]] },
  { id: 'amb:ncp', name: 'New Cross Pacific', region: 'transpac', strands: 3, waypoints: [[121.85, 31.05], [130, 31.5], [142, 35.2], [162, 41.2], [-174, 44.5], [-148, 44.8], [-124.0, 45.5]] },
  { id: 'amb:jupiter', name: 'JUPITER', region: 'transpac', strands: 3, waypoints: [[139.95, 34.98], [155, 36.2], [176, 38.0], [-162, 37.8], [-139, 36.2], [-118.4, 33.94]] },
  { id: 'amb:unity', name: 'Unity / EAC-Pacific', region: 'transpac', strands: 2, waypoints: [[139.95, 34.98], [158, 33.0], [-176, 33.2], [-152, 33.5], [-132, 34.0], [-118.4, 33.94]] },
  { id: 'amb:plcn', name: 'PLCN / HK-Americas', region: 'transpac', strands: 3, waypoints: [[114.17, 22.32], [120.8, 21.6], [128.5, 22.8], [145, 25.5], [168, 28.0], [-168, 29.8], [-142, 31.5], [-118.4, 33.94]] },
  { id: 'amb:guam-lax', name: 'HK-Guam-Hawaii-LA', region: 'transpac', strands: 2, waypoints: [[121.56, 25.03], [132, 18.5], [144.79, 13.44], [168, 17.5], [-157.86, 21.31], [-138, 27.5], [-118.4, 33.94]] },
  { id: 'amb:syd-hnl', name: 'Southern Cross / Hawaiki', region: 'transpac', strands: 2, waypoints: [[151.21, -33.87], [168, -22], [178, -10], [-168, 6], [-157.86, 21.31], [-136, 31], [-122.42, 37.77]] },
  { id: 'amb:tyo-gum-syd', name: 'JGA-North / South', region: 'transpac', strands: 2, waypoints: [[139.95, 34.98], [143.5, 24.5], [144.79, 13.44], [150, -4], [154, -20], [151.21, -33.87]] },

  // Intra-Asia dense optical corridors
  { id: 'amb:apg', name: 'APG', region: 'asia', strands: 3, waypoints: [[103.82, 1.35], [107.8, 6.5], [111.5, 13.5], [114.17, 22.32], [121.56, 25.03], [131.5, 30.2], [139.95, 34.98]] },
  { id: 'amb:sjc2', name: 'SJC2', region: 'asia', strands: 3, waypoints: [[103.82, 1.35], [108.5, 5.2], [113.5, 12.8], [115.6, 20.8], [121.56, 25.03], [129.07, 35.18], [139.95, 34.98]] },
  { id: 'amb:eac', name: 'EAC-C2C', region: 'asia', strands: 2, waypoints: [[103.82, 1.35], [111, 7.5], [119.5, 14.5], [122.5, 22.2], [125.5, 28.5], [135.5, 33.0], [139.95, 34.98]] },
  { id: 'amb:sin-per', name: 'INDIGO-West', region: 'asia', strands: 2, waypoints: [[103.82, 1.35], [105.5, -8.5], [110, -21], [115.86, -31.95], [134, -36.5], [151.21, -33.87]] },

  // Europe-Asia / Indian Ocean / Red Sea
  { id: 'amb:smw5', name: 'SeaMeWe-5', region: 'eu-asia', strands: 3, waypoints: [[5.37, 43.3], [16, 36], [32.55, 29.97], [43.2, 12.6], [56.33, 25.13], [72.88, 19.08], [80.27, 13.08], [94, 6.5], [103.82, 1.35]] },
  { id: 'amb:aae1', name: 'AAE-1', region: 'eu-asia', strands: 2, waypoints: [[5.37, 43.3], [20, 34.5], [32.55, 29.97], [44.5, 12.2], [62, 16.5], [76, 8.2], [93, 5.2], [103.82, 1.35], [114.17, 22.32]] },
  { id: 'amb:2africa', name: '2Africa West', region: 'eu-asia', strands: 2, waypoints: [[-4.54, 50.83], [-9.14, 38.72], [-18, 15], [-4, 2], [10, -18], [18.42, -33.92], [38, -22], [52, 8], [72.88, 19.08]] },

  // Trans-Atlantic
  { id: 'amb:havfrus', name: 'Havfrus / AEC-2', region: 'transatl', strands: 3, waypoints: [[-74.01, 40.71], [-52, 47.5], [-28, 53.2], [-10, 54.5], [4.9, 52.37]] },
  { id: 'amb:grace', name: 'Grace Hopper / Dunant', region: 'transatl', strands: 3, waypoints: [[-74.01, 40.71], [-50, 44.2], [-26, 48.0], [-4.54, 50.83], [8.68, 50.11]] },
  { id: 'amb:marea', name: 'MAREA', region: 'transatl', strands: 2, waypoints: [[-75.9, 36.85], [-52, 38.5], [-28, 41.2], [-9.14, 38.72], [5.37, 43.3]] },
  { id: 'amb:latam', name: 'SAm-1 / Monet', region: 'americas', strands: 2, waypoints: [[-80.19, 25.76], [-64, 15], [-42, 2], [-34, -12], [-46.33, -23.96]] },

  // US & Europe Terrestrial Core Rings
  { id: 'amb:us-west', name: 'US West I-5 Core', region: 'americas', strands: 2, waypoints: [[-122.33, 47.61], [-122.6, 42.5], [-122.42, 37.77], [-118.4, 33.94]] },
  { id: 'amb:us-south', name: 'US Southern Optical Core', region: 'americas', strands: 2, waypoints: [[-118.4, 33.94], [-109, 33.0], [-96.8, 32.78], [-84.4, 33.75], [-74.01, 40.71]] },
  { id: 'amb:us-north', name: 'US Northern Long-Haul', region: 'americas', strands: 2, waypoints: [[-122.33, 47.61], [-105, 43.5], [-87.6, 41.88], [-74.01, 40.71]] },
]

/**
 * Compute realistic ocean-aware waypoints between any two stations so probe fibers
 * follow genuine subsea corridors (never awkwardly slicing straight across Siberia).
 */
export function buildRealisticCorridorWaypoints(a: [number, number], b: [number, number]): [number, number][] {
  const km = geoDistance(a, b) * 6371
  if (km < 160) return [a, b]

  const isEastAsia = (p: [number, number]) => p[0] >= 95 && p[0] <= 150 && p[1] >= -10 && p[1] <= 46
  const isAmericas = (p: [number, number]) => p[0] <= -60 && p[1] >= 15 && p[1] <= 60
  const isEurope = (p: [number, number]) => p[0] >= -15 && p[0] <= 40 && p[1] >= 34 && p[1] <= 62

  // East Asia <-> North America (Trans-Pacific ocean arc via off-Japan & North Pacific)
  if ((isEastAsia(a) && isAmericas(b)) || (isEastAsia(b) && isAmericas(a))) {
    const start = isEastAsia(a) ? a : b
    const end = isEastAsia(a) ? b : a
    const northBias = end[1] > 42 ? 5.5 : 1.5
    // Keep route cleanly over the ocean east of Taiwan/Japan -> North Pacific -> US West
    const wp1: [number, number] = start[0] < 130
      ? [131.5, Math.max(24.5, start[1] + 5.5)]
      : [start[0] + 6, start[1] + 2.5]
    const wp2: [number, number] = [154, Math.min(44, 34.5 + northBias)]
    const wp3: [number, number] = [-168, Math.min(46, 37.8 + northBias)]
    const wp4: [number, number] = [-138, Math.min(46, (end[1] + 36) * 0.5 + northBias * 0.4)]
    const pts: [number, number][] = [start, wp1, wp2, wp3, wp4, end]
    return isEastAsia(a) ? pts : pts.reverse()
  }

  // East Asia <-> Europe (Southern ocean route via Malacca / Indian Ocean / Suez)
  if ((isEastAsia(a) && isEurope(b)) || (isEastAsia(b) && isEurope(a))) {
    const start = isEastAsia(a) ? a : b
    const end = isEastAsia(a) ? b : a
    const pts: [number, number][] = [start, [103.8, 1.5], [78, 10], [43.5, 13], [32.5, 30], [16, 36.5], end]
    return isEastAsia(a) ? pts : pts.reverse()
  }

  // Intra-Asia subsea curves (hug ocean offshore)
  if (isEastAsia(a) && isEastAsia(b) && km >= 260) {
    const midLon = (a[0] + b[0]) * 0.5 + (a[1] < 10 || b[1] < 10 ? 3.2 : 1.9)
    const midLat = (a[1] + b[1]) * 0.5 - (a[1] < 10 || b[1] < 10 ? 1.5 : 0.8)
    return [a, [midLon, midLat], b]
  }

  // US domestic terrestrial gentle curve
  if (isAmericas(a) && isAmericas(b)) {
    const midLon = (a[0] + b[0]) * 0.5
    const midLat = (a[1] + b[1]) * 0.5 + (Math.abs(a[0] - b[0]) > 10 ? -1.4 : 0.7)
    return [a, [midLon, midLat], b]
  }

  return [a, b]
}

/**
 * Unwrap longitudes into a continuous monotonic track (handling the 180° antimeridian cleanly),
 * run Catmull-Rom spline interpolation for silky kink-free ocean curves, then re-wrap to [-180, 180].
 */
export function sampleSmoothCable(
  waypoints: readonly [number, number][],
  stepsPerSegment = 14,
): [number, number][] {
  if (waypoints.length < 2) return [...waypoints]
  if (waypoints.length === 2) {
    const interp = geoInterpolate(waypoints[0], waypoints[1])
    const total = Math.max(12, stepsPerSegment * 2)
    const out: [number, number][] = []
    for (let i = 0; i <= total; i++) {
      out.push(interp(i / total))
    }
    return out
  }

  // Unwrap longitudes so antimeridian crossings (e.g. 165 -> -168) interpolate smoothly as 165 -> 192
  const unwrapped: [number, number][] = [[waypoints[0][0], waypoints[0][1]]]
  for (let i = 1; i < waypoints.length; i++) {
    let lon = waypoints[i][0]
    const prevLon = unwrapped[i - 1][0]
    while (lon - prevLon > 180) lon -= 360
    while (lon - prevLon < -180) lon += 360
    unwrapped.push([lon, waypoints[i][1]])
  }

  const out: [number, number][] = []
  const n = unwrapped.length
  for (let i = 0; i < n - 1; i++) {
    const p0 = unwrapped[Math.max(0, i - 1)]
    const p1 = unwrapped[i]
    const p2 = unwrapped[i + 1]
    const p3 = unwrapped[Math.min(n - 1, i + 2)]

    const startStep = i === 0 ? 0 : 1
    for (let s = startStep; s <= stepsPerSegment; s++) {
      const t = s / stepsPerSegment
      const t2 = t * t
      const t3 = t2 * t
      // Centripetal-feel Catmull-Rom
      const lon = 0.5 * (
        (2 * p1[0]) +
        (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
      )
      const lat = 0.5 * (
        (2 * p1[1]) +
        (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
      )
      const wrappedLon = ((((lon + 180) % 360) + 360) % 360) - 180
      out.push([wrappedLon, Math.max(-85, Math.min(85, lat))])
    }
  }
  return out
}
