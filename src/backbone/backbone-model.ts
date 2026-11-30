import { geoDistance } from 'd3-geo'
import type { ForwardChainData, ProbePayload, ProbeServer } from '../types.ts'
import { enrichForwardChains } from '../forward-enrich.ts'
import { classifyServer, type ServerCategoryKey } from '../server-categories.ts'
import { globeCountryCode } from '../globe-regions.ts'
import { buildRealisticCorridorWaypoints } from './subsea-atlas.ts'

export const SPEED_OF_LIGHT_KM_S = 299792.458
const EARTH_RADIUS_KM = 6371

export interface GeoLocation {
  code: string
  city: string
  cityZh: string
  country: string
  coords: [number, number] // [lon, lat]
}

export interface BackboneStation {
  id: string
  serverIndex: number | null
  name: string
  shortName: string
  code: string
  city: string
  cityZh: string
  country: string
  coords: [number, number]
  baseCoords: [number, number]
  category: ServerCategoryKey
  online: boolean
  virtual: boolean
  uploadSpeed: number
  downloadSpeed: number
  cpuPct?: number
  memPct?: number
  pingMs?: number
  providerName?: string
  returnRouteSummary?: string
  server?: ProbeServer
}

export interface BackboneHub {
  code: string
  city: string
  cityZh: string
  country: string
  coords: [number, number]
  stations: BackboneStation[]
  realCount: number
  onlineCount: number
  relayCount: number
  landingCount: number
  bestPingMs?: number
}

export interface BackboneFiber {
  id: string
  label: string
  fromId: string
  toId: string
  /** Latency in ms (real controller/agent measurement when measured=true, geodesic estimate otherwise). */
  latencyMs: number
  measured: boolean
  distanceKm: number
  kind: 'subsea' | 'terrestrial' | 'ambient'
  healthy: boolean
  lossPct: number
  chainNames: string[]
  /** Waypoints [lon, lat][] for realistic submarine/terrestrial routing curves. */
  waypoints: [number, number][]
  /** Number of parallel ambient strands to render for bundle density. */
  strands: number
}

export interface BackboneRoutePreset {
  id: string
  label: string
  fromId: string
  toId: string
  chainName?: string
  preferredHopIds: string[]
  e2eMs?: number
  lossPct?: number
}

export interface OutageScenario {
  id: string
  label: string
  subtitle: string
  cutIds: string[]
}

export interface TracerouteHop {
  fiberId: string
  label: string
  fromId: string
  toId: string
  fromCode: string
  toCode: string
  latencyMs: number
  measured: boolean
  distanceKm: number
  velocityKmS: number
  percentC: number
  kind: 'subsea' | 'terrestrial' | 'ambient'
  fault: boolean
  faultReason?: string
  affectedCount?: number
}

export interface ActiveRouteTelemetry {
  from: BackboneStation | null
  to: BackboneStation | null
  reachable: boolean
  rerouted: boolean
  primaryMs: number
  rttMs: number
  baselineMs: number
  deltaMs: number
  distanceKm: number
  velocityKmS: number
  percentC: number
  hops: TracerouteHop[]
  faultHops: TracerouteHop[]
  activeFiberIds: Set<string>
  faultFiberIds: Set<string>
  sparkline: Array<{ label: string; velocityKmS: number; latencyMs: number }>
}

export interface BackboneGraph {
  stations: BackboneStation[]
  stationMap: Map<string, BackboneStation>
  hubs: BackboneHub[]
  hubMap: Map<string, BackboneHub>
  fibers: BackboneFiber[]
  fiberMap: Map<string, BackboneFiber>
  presets: BackboneRoutePreset[]
  scenarios: OutageScenario[]
  totalUpSpeed: number
  totalDownSpeed: number
  realStationCount: number
  onlineStationCount: number
  relayCount: number
  subseaCount: number
  terrestrialCount: number
}

const CITY_MATCHERS: ReadonlyArray<{ country?: string; pattern: RegExp; geo: GeoLocation }> = [
  // US specific cities (purely standard geographic city / state / IATA names)
  { country: 'US', pattern: /delaware|newark|\bewr\b|virginia|ashburn|\biad\b|特拉华|美东/i, geo: { code: 'EWR', city: 'Newark, US', cityZh: '美东', country: 'US', coords: [-75.75, 39.68] } },
  { country: 'US', pattern: /西雅图|washington|seattle|woodinville|\bsea\b/i, geo: { code: 'SEA', city: 'Seattle', cityZh: '西雅图', country: 'US', coords: [-122.33, 47.61] } },
  { country: 'US', pattern: /德州|达拉斯|休斯顿|texas|dallas|houston|\bdfw\b|\bdal\b/i, geo: { code: 'DAL', city: 'Dallas', cityZh: '达拉斯', country: 'US', coords: [-96.8, 32.78] } },
  { country: 'US', pattern: /圣何塞|硅谷|旧金山|san\s*jose|san\s*francisco|\bsjc\b|\bsfo\b/i, geo: { code: 'SJC', city: 'San Jose', cityZh: '圣何塞', country: 'US', coords: [-121.89, 37.34] } },
  { country: 'US', pattern: /纽约|new\s*york|\bnyc\b|\bjfk\b/i, geo: { code: 'NYC', city: 'New York', cityZh: '纽约', country: 'US', coords: [-74.01, 40.71] } },
  { country: 'US', pattern: /洛杉矶|美西|los\s*angeles|california|irvine|long\s*beach|\blax\b/i, geo: { code: 'LAX', city: 'Los Angeles', cityZh: '洛杉矶', country: 'US', coords: [-118.24, 34.05] } },
  // Hong Kong
  { country: 'HK', pattern: /香港|hong\s*kong|kowloon|kwun\s*tong|\bhkg\b|\bhk\b/i, geo: { code: 'HKG', city: 'Hong Kong', cityZh: '香港', country: 'HK', coords: [114.17, 22.32] } },
  // Taiwan
  { country: 'TW', pattern: /台北|台湾|新北|板桥|新竹|桃园|桃園|台中|高雄|banqiao|taiwan|taipei|kaohsiung|\btpe\b|seednet|hinet/i, geo: { code: 'TPE', city: 'Taipei', cityZh: '台北', country: 'TW', coords: [121.56, 25.03] } },
  // Japan
  { country: 'JP', pattern: /东京|日本|大阪|tokyo|osaka|\btyo\b|\bnrt\b|\bkix\b|\bjp\b/i, geo: { code: 'TYO', city: 'Tokyo', cityZh: '东京', country: 'JP', coords: [139.69, 35.69] } },
  // Singapore
  { country: 'SG', pattern: /新加坡|singapore|\bsin\b|\bsg\b/i, geo: { code: 'SIN', city: 'Singapore', cityZh: '新加坡', country: 'SG', coords: [103.82, 1.35] } },
  // Mainland China
  { country: 'CN', pattern: /上海|shanghai|\bsha\b|\bpvg\b/i, geo: { code: 'SHA', city: 'Shanghai', cityZh: '上海', country: 'CN', coords: [121.47, 31.23] } },
  { country: 'CN', pattern: /北京|beijing|\bbjs\b|\bpek\b/i, geo: { code: 'BJS', city: 'Beijing', cityZh: '北京', country: 'CN', coords: [116.4, 39.9] } },
  { country: 'CN', pattern: /深圳|广州|广东|东莞|珠海|shenzhen|guangzhou|\bszx\b|\bcan\b/i, geo: { code: 'SZX', city: 'Shenzhen', cityZh: '深圳', country: 'CN', coords: [114.06, 22.54] } },
  // Europe / KR / AU
  { country: 'GB', pattern: /伦敦|英国|london|\blon\b|\blhr\b/i, geo: { code: 'LON', city: 'London', cityZh: '伦敦', country: 'GB', coords: [-0.13, 51.51] } },
  { country: 'DE', pattern: /法兰克福|德国|frankfurt|\bfra\b/i, geo: { code: 'FRA', city: 'Frankfurt', cityZh: '法兰克福', country: 'DE', coords: [8.68, 50.11] } },
  { country: 'NL', pattern: /阿姆斯特丹|荷兰|amsterdam|\bams\b/i, geo: { code: 'AMS', city: 'Amsterdam', cityZh: '阿姆斯特丹', country: 'NL', coords: [4.9, 52.37] } },
  { country: 'KR', pattern: /首尔|韩国|seoul|\bsel\b|\bicn\b/i, geo: { code: 'ICN', city: 'Seoul', cityZh: '首尔', country: 'KR', coords: [126.98, 37.57] } },
  { country: 'AU', pattern: /悉尼|澳大利亚|sydney|\bsyd\b/i, geo: { code: 'SYD', city: 'Sydney', cityZh: '悉尼', country: 'AU', coords: [151.21, -33.87] } },
]

const COUNTRY_FALLBACK: Record<string, GeoLocation> = {
  US: { code: 'LAX', city: 'Los Angeles', cityZh: '美西', country: 'US', coords: [-118.24, 34.05] },
  HK: { code: 'HKG', city: 'Hong Kong', cityZh: '香港', country: 'HK', coords: [114.17, 22.32] },
  TW: { code: 'TPE', city: 'Taipei', cityZh: '台北', country: 'TW', coords: [121.56, 25.03] },
  JP: { code: 'TYO', city: 'Tokyo', cityZh: '东京', country: 'JP', coords: [139.69, 35.69] },
  SG: { code: 'SIN', city: 'Singapore', cityZh: '新加坡', country: 'SG', coords: [103.82, 1.35] },
  CN: { code: 'SZX', city: 'Shenzhen', cityZh: '大陆', country: 'CN', coords: [114.06, 22.54] },
  GB: { code: 'LON', city: 'London', cityZh: '伦敦', country: 'GB', coords: [-0.13, 51.51] },
  DE: { code: 'FRA', city: 'Frankfurt', cityZh: '法兰克福', country: 'DE', coords: [8.68, 50.11] },
  NL: { code: 'AMS', city: 'Amsterdam', cityZh: '阿姆斯特丹', country: 'NL', coords: [4.9, 52.37] },
  KR: { code: 'ICN', city: 'Seoul', cityZh: '首尔', country: 'KR', coords: [126.98, 37.57] },
  CA: { code: 'YVR', city: 'Vancouver', cityZh: '温哥华', country: 'CA', coords: [-123.12, 49.28] },
  AU: { code: 'SYD', city: 'Sydney', cityZh: '悉尼', country: 'AU', coords: [151.21, -33.87] },
  FR: { code: 'PAR', city: 'Paris', cityZh: '巴黎', country: 'FR', coords: [2.35, 48.86] },
}

export function resolveServerGeo(server: Pick<ProbeServer, 'name' | 'region' | 'region_country' | 'region_name' | 'region_city' | 'provider_name'>): GeoLocation {
  const cc = (server.region_country || globeCountryCode(server.region || '') || '').toUpperCase()
  const combined = `${server.region_city || ''} ${server.region_name || ''} ${server.name || ''} ${server.region || ''} ${server.provider_name || ''}`

  // Pass 1: When region_country is known, match ONLY within that country first so cross-country keywords in custom node names never misplace a server.
  if (cc) {
    for (const matcher of CITY_MATCHERS) {
      if (matcher.country === cc && matcher.pattern.test(combined)) return matcher.geo
    }
    if (COUNTRY_FALLBACK[cc]) return COUNTRY_FALLBACK[cc]
  }

  // Pass 2: Fallback when no region_country is provided (e.g. virtual/inferred endpoints)
  for (const matcher of CITY_MATCHERS) {
    if (matcher.pattern.test(combined)) return matcher.geo
  }
  return { code: cc || 'NET', city: server.region_city || server.region_name || 'Edge', cityZh: server.region_city || server.region_name || '节点', country: cc || 'XX', coords: [114.17, 22.32] }
}

export function compactStationName(name: string): string {
  const cleaned = name
    .replace(/^[\p{Regional_Indicator}\u{1F300}-\u{1FAFF}\uFE0F\s]+/gu, '')
    .replace(/\s*[|｜·]\s*/g, ' · ')
    .trim()
  return cleaned.length > 26 ? `${cleaned.slice(0, 25).trim()}…` : cleaned || name
}

export function greatCircleKm(from: [number, number], to: [number, number]): number {
  const km = geoDistance(from, to) * EARTH_RADIUS_KM
  return Number.isFinite(km) ? km : 0
}

export function opticalVelocity(distanceKm: number, latencyMs: number): { velocityKmS: number; percentC: number } {
  const effectiveKm = Math.max(distanceKm, 18)
  const oneWaySec = Math.max(latencyMs / 1000, 0.0005)
  // Real single-mode fiber refractive index n ≈ 1.47 -> theoretical max ~204k km/s (~68% c).
  const raw = effectiveKm / oneWaySec
  const velocityKmS = Math.min(raw, 204000)
  const percentC = (velocityKmS / SPEED_OF_LIGHT_KM_S) * 100
  return {
    velocityKmS: Math.round(velocityKmS),
    percentC: Math.round(percentC * 10) / 10,
  }
}

/** Generate ocean-aware realistic subsea / terrestrial corridor waypoints. */
function buildCorridorWaypoints(a: [number, number], b: [number, number]): { waypoints: [number, number][]; kind: 'subsea' | 'terrestrial' } {
  const km = greatCircleKm(a, b)
  const waypoints = buildRealisticCorridorWaypoints(a, b)
  if (km < 160) {
    return { waypoints, kind: 'terrestrial' }
  }
  const aAmericas = a[0] <= -60
  const bAmericas = b[0] <= -60
  if (aAmericas && bAmericas) {
    return { waypoints, kind: 'terrestrial' }
  }
  return { waypoints, kind: km > 350 ? 'subsea' : 'terrestrial' }
}

function segmentLabel(from: BackboneStation, to: BackboneStation, chainName?: string): string {
  const routes = `${from.returnRouteSummary || ''} ${to.returnRouteSummary || ''} ${chainName || ''}`
  const pair = `${from.code}→${to.code}`
  if (from.country === 'US' && to.country === 'US') {
    if (from.code === to.code) return `Metro Ring · ${from.city}`
    return `US West Backhaul (${pair})`
  }
  if (from.code === to.code) return `Metro Ring · ${from.city}`
  if (from.country === 'CN' && to.country === 'HK') return `Greater Bay Fiber (${pair})`
  if (from.country === 'HK' && to.country === 'TW') return /IEPL|MK/i.test(routes) ? `HK–TW IEPL/MK (${pair})` : `South China Sea (${pair})`
  if (/CN2\s*GIA|CTGGIA/i.test(routes)) return `CN2 GIA Subsea (${pair})`
  if (/9929|CUII/i.test(routes)) return `CUII 9929 Subsea (${pair})`
  if (/CMIN2/i.test(routes)) return `CMIN2 Subsea (${pair})`
  if (/IEPL|IPLC|\bMK\b/i.test(routes)) return `IEPL/MK Express (${pair})`
  if ((from.country === 'HK' || from.country === 'TW' || from.country === 'CN') && to.country === 'JP') return `East China Sea · SJC2 (${pair})`
  if (from.country === 'HK' && to.country === 'SG') return `South China Sea · SMW5 (${pair})`
  const km = greatCircleKm(from.baseCoords, to.baseCoords)
  return km > 4000 ? `Trans-Pacific Fiber (${pair})` : km > 350 ? `Regional Subsea (${pair})` : `Metro Fiber (${pair})`
}

function summarizeReturnRoutes(server: ProbeServer): string | undefined {
  if (!server.return_routes?.length) return undefined
  const types = [...new Set(server.return_routes.map((r) => r.route_type).filter(Boolean))]
  return types.length ? types.slice(0, 3).join(' / ') : undefined
}

function pickRepresentativePing(server: ProbeServer): number | undefined {
  if (!server.ping?.length) return undefined
  const valid = server.ping.map((p) => p.current_ms).filter((ms) => Number.isFinite(ms) && ms > 0)
  if (!valid.length) return undefined
  return Math.round(valid.reduce((a, b) => a + b, 0) / valid.length * 10) / 10
}

/** Spread co-located servers gently around their city hub so each node stays clickable & visible. */
function spreadCoLocatedStations(stations: BackboneStation[]): void {
  const byHub = new Map<string, BackboneStation[]>()
  for (const station of stations) {
    const key = `${station.baseCoords[0].toFixed(2)},${station.baseCoords[1].toFixed(2)}`
    const list = byHub.get(key) ?? []
    list.push(station)
    byHub.set(key, list)
  }
  for (const list of byHub.values()) {
    if (list.length <= 1) continue
    // Keep ring tight (radius 1.0–2.4 deg) so stations cluster near the actual city without colliding.
    list.forEach((station, idx) => {
      const ring = Math.floor(idx / 6)
      const slot = idx % 6
      const totalInRing = Math.min(6, list.length - ring * 6)
      const angle = (slot / totalInRing) * Math.PI * 2 + ring * 0.55 - Math.PI / 4
      const radius = 0.85 + ring * 0.95
      station.coords = [
        station.baseCoords[0] + Math.cos(angle) * radius * 1.15,
        station.baseCoords[1] + Math.sin(angle) * radius * 0.85,
      ]
    })
  }
}

export function buildBackboneGraph(payload: ProbePayload): BackboneGraph {
  const rawServers = payload.servers || []
  const chains = enrichForwardChains(payload.forward || [], rawServers)

  const stations: BackboneStation[] = []
  const stationMap = new Map<string, BackboneStation>()
  const byServerName = new Map<string, BackboneStation>()

  rawServers.forEach((server, index) => {
    const name = server.name?.trim() || `Node-${index + 1}`
    const geo = resolveServerGeo(server)
    const id = `srv:${index}`
    const memPct = server.mem_total && server.mem_total > 0 && server.mem_used !== undefined
      ? Math.round((server.mem_used / server.mem_total) * 1000) / 10
      : undefined
    const station: BackboneStation = {
      id,
      serverIndex: index,
      name,
      shortName: compactStationName(name),
      code: geo.code,
      city: geo.city,
      cityZh: geo.cityZh,
      country: geo.country,
      coords: [...geo.coords],
      baseCoords: [...geo.coords],
      category: classifyServer(server),
      online: !!server.online,
      virtual: false,
      uploadSpeed: server.upload_speed ?? 0,
      downloadSpeed: server.download_speed ?? 0,
      cpuPct: server.cpu_pct,
      memPct,
      pingMs: pickRepresentativePing(server),
      providerName: server.provider_name,
      returnRouteSummary: summarizeReturnRoutes(server),
      server,
    }
    stations.push(station)
    stationMap.set(id, station)
    if (!byServerName.has(name)) byServerName.set(name, station)
  })

  // Helper to ensure an external/unmonitored endpoint referenced by a forward chain still exists as a station.
  const ensureStationByName = (name: string): BackboneStation => {
    const existing = byServerName.get(name)
    if (existing) return existing
    // Fuzzy match against existing server names
    const lower = name.toLowerCase()
    for (const s of stations) {
      if (s.name.toLowerCase().includes(lower) || lower.includes(s.name.toLowerCase())) {
        return s
      }
    }
    const geo = resolveServerGeo({ name })
    const id = `ext:${name}`
    const virtualStation: BackboneStation = {
      id,
      serverIndex: null,
      name,
      shortName: compactStationName(name),
      code: geo.code,
      city: geo.city,
      cityZh: geo.cityZh,
      country: geo.country,
      coords: [...geo.coords],
      baseCoords: [...geo.coords],
      category: classifyServer({ name, online: true }),
      online: true,
      virtual: true,
      uploadSpeed: 0,
      downloadSpeed: 0,
    }
    stations.push(virtualStation)
    stationMap.set(id, virtualStation)
    byServerName.set(name, virtualStation)
    return virtualStation
  }

  // Ensure a Mainland China anchor station exists if we have overseas relays so CN -> Relay -> Exit routes are vivid.
  let cnOrigin = stations.find((s) => s.country === 'CN' && s.online) || stations.find((s) => s.country === 'CN')
  if (!cnOrigin && stations.length > 0) {
    cnOrigin = {
      id: 'anchor:cn-szx',
      serverIndex: null,
      name: '中国大陆 · 华南入口 (SZX)',
      shortName: '中国大陆 · SZX',
      code: 'SZX',
      city: 'Shenzhen',
      cityZh: '深圳',
      country: 'CN',
      coords: [114.06, 22.54],
      baseCoords: [114.06, 22.54],
      category: 'infra',
      online: true,
      virtual: true,
      uploadSpeed: 0,
      downloadSpeed: 0,
    }
    stations.push(cnOrigin)
    stationMap.set(cnOrigin.id, cnOrigin)
  }

  const fibers: BackboneFiber[] = []
  const fiberMap = new Map<string, BackboneFiber>()
  const pairFiberMap = new Map<string, BackboneFiber>()

  const upsertFiber = (
    from: BackboneStation,
    to: BackboneStation,
    opts: { latencyMs: number; measured?: boolean; healthy: boolean; lossPct: number; chainName?: string; ambient?: boolean },
  ): BackboneFiber => {
    const key = `${from.id}>>>${to.id}`
    const existing = pairFiberMap.get(key)
    if (existing) {
      if (opts.chainName && !existing.chainNames.includes(opts.chainName)) {
        existing.chainNames.push(opts.chainName)
        existing.strands = Math.min(5, existing.chainNames.length + 1)
      }
      if (!opts.ambient && existing.kind === 'ambient') {
        const corridor = buildCorridorWaypoints(from.baseCoords, to.baseCoords)
        existing.kind = corridor.kind
      }
      if (opts.measured) {
        existing.measured = true
      }
      if (opts.latencyMs > 0 && (existing.latencyMs <= 0 || opts.latencyMs < existing.latencyMs)) {
        existing.latencyMs = Math.round(opts.latencyMs * 10) / 10
      }
      existing.healthy = existing.healthy || opts.healthy
      return existing
    }

    const distanceKm = Math.round(greatCircleKm(from.baseCoords, to.baseCoords))
    const corridor = buildCorridorWaypoints(from.baseCoords, to.baseCoords)
    const fallbackMs = Math.max(1, Math.round((distanceKm / 120) * 10) / 10)
    const latencyMs = opts.latencyMs > 0 ? Math.round(opts.latencyMs * 10) / 10 : fallbackMs
    const id = `fib:${fibers.length + 1}`
    const fiber: BackboneFiber = {
      id,
      label: segmentLabel(from, to, opts.chainName),
      fromId: from.id,
      toId: to.id,
      latencyMs,
      measured: Boolean(opts.measured && opts.latencyMs > 0),
      distanceKm,
      kind: opts.ambient ? 'ambient' : corridor.kind,
      healthy: opts.healthy && from.online && to.online,
      lossPct: opts.lossPct,
      chainNames: opts.chainName ? [opts.chainName] : [],
      waypoints: corridor.waypoints,
      strands: opts.ambient ? 1 : 2,
    }
    fibers.push(fiber)
    fiberMap.set(id, fiber)
    pairFiberMap.set(key, fiber)
    return fiber
  }

  const presets: BackboneRoutePreset[] = []

  // 1. Build real fibers from controller forward chains
  chains.forEach((chain: ForwardChainData, cIdx: number) => {
    const groups = chain.groups || []
    const hopIds: string[] = []
    let firstStation: BackboneStation | null = null
    let lastStation: BackboneStation | null = null

    for (let g = 0; g < groups.length - 1; g++) {
      const curGroup = groups[g]
      const nextGroup = groups[g + 1]
      for (const srcEntry of curGroup.servers || []) {
        const from = ensureStationByName(srcEntry.name)
        if (!firstStation) firstStation = from
        for (const dstEntry of nextGroup.servers || []) {
          const to = ensureStationByName(dstEntry.name)
          lastStation = to
          const ms = srcEntry.to_next_ms > 0 ? srcEntry.to_next_ms : (curGroup.to_next_ms || 0)
          const fiber = upsertFiber(from, to, {
            latencyMs: ms,
            measured: ms > 0,
            healthy: srcEntry.healthy !== false,
            lossPct: chain.loss_pct ?? 0,
            chainName: chain.name,
          })
          if (!hopIds.includes(fiber.id)) hopIds.push(fiber.id)
        }
      }
    }

    // Connect CN anchor to overseas relay entry so user sees full China -> Relay -> Landing route
    if (cnOrigin && firstStation && firstStation.id !== cnOrigin.id && firstStation.country !== 'CN') {
      const hasRealPing = firstStation.pingMs !== undefined && firstStation.pingMs > 0
      const entryPing = firstStation.pingMs ?? (firstStation.country === 'HK' ? 14 : firstStation.country === 'TW' ? 38 : firstStation.country === 'JP' ? 52 : 138)
      const accessFiber = upsertFiber(cnOrigin, firstStation, {
        latencyMs: entryPing,
        measured: hasRealPing,
        healthy: firstStation.online,
        lossPct: 0,
        chainName: chain.name,
      })
      hopIds.unshift(accessFiber.id)
      firstStation = cnOrigin
    }

    if (firstStation && lastStation && firstStation.id !== lastStation.id) {
      presets.push({
        id: `chain:${cIdx}`,
        label: chain.name || `${firstStation.code} → ${lastStation.code}`,
        fromId: firstStation.id,
        toId: lastStation.id,
        chainName: chain.name,
        preferredHopIds: hopIds,
        e2eMs: chain.end_to_end_ms,
        lossPct: chain.loss_pct,
      })
    }
  })

  // 2. Connect Mainland / HK gateways to every real relay & landing server so every station participates in routing & failover!
  const relays = stations.filter((s) => !s.virtual && s.category === 'relay')
  const landings = stations.filter((s) => !s.virtual && (s.category === 'residential' || s.category === 'landing'))
  const hkStations = stations.filter((s) => s.country === 'HK')
  const usRelays = relays.filter((s) => s.country === 'US')
  const usLandings = landings.filter((s) => s.country === 'US')

  if (cnOrigin) {
    for (const relay of relays) {
      if (relay.id === cnOrigin.id) continue
      const hasRealPing = relay.pingMs !== undefined && relay.pingMs > 0
      const ms = relay.pingMs ?? (relay.country === 'HK' ? 14 : relay.country === 'US' ? 142 : 48)
      upsertFiber(cnOrigin, relay, { latencyMs: ms, measured: hasRealPing, healthy: relay.online, lossPct: 0 })
    }
    for (const hk of hkStations) {
      if (hk.id === cnOrigin.id) continue
      const hasRealPing = hk.pingMs !== undefined && hk.pingMs > 0
      upsertFiber(cnOrigin, hk, { latencyMs: hk.pingMs ?? 15, measured: hasRealPing, healthy: hk.online, lossPct: 0 })
    }
  }

  // US relays <-> US residential/landing (so cutting one US relay fails over cleanly to another US relay!)
  for (const relay of usRelays) {
    for (const land of usLandings) {
      if (relay.id === land.id) continue
      const km = greatCircleKm(relay.baseCoords, land.baseCoords)
      const ms = km < 80 ? 2.4 : Math.max(4, Math.round((km / 105) * 10) / 10)
      upsertFiber(relay, land, { latencyMs: ms, healthy: relay.online && land.online, lossPct: 0 })
    }
  }

  // HK direct -> overseas landings (fallback route when US relays are all cut!)
  const hkPrimary = hkStations.find((s) => s.online) || hkStations[0]
  if (hkPrimary) {
    for (const target of [...landings, ...relays]) {
      if (target.id === hkPrimary.id || target.country === 'CN') continue
      const km = greatCircleKm(hkPrimary.baseCoords, target.baseCoords)
      const estMs = Math.max(8, Math.round((km / 74) * 10) / 10)
      upsertFiber(hkPrimary, target, {
        latencyMs: estMs,
        healthy: hkPrimary.online && target.online,
        lossPct: 0,
        ambient: !usLandings.includes(target) && target.country !== 'TW' && target.country !== 'JP',
      })
    }
  }

  // Intra-Asia ambient optical mesh (TW <-> JP <-> US West <-> SG) for realistic failover & visual backbone density
  const hubReps = new Map<string, BackboneStation>()
  for (const s of stations) {
    if (!hubReps.has(s.code) || (s.online && !hubReps.get(s.code)!.online)) {
      hubReps.set(s.code, s)
    }
  }
  const meshPairs: Array<[string, string]> = [
    ['HKG', 'TPE'],
    ['TPE', 'TYO'],
    ['HKG', 'TYO'],
    ['HKG', 'SIN'],
    ['SIN', 'TYO'],
    ['TYO', 'SEA'],
    ['TYO', 'LAX'],
    ['TPE', 'LAX'],
    ['SEA', 'LAX'],
    ['LAX', 'DAL'],
    ['SZX', 'HKG'],
    ['SZX', 'TYO'],
    ['SZX', 'LAX'],
  ]
  for (const [c1, c2] of meshPairs) {
    const s1 = hubReps.get(c1)
    const s2 = hubReps.get(c2)
    if (!s1 || !s2 || s1.id === s2.id) continue
    const km = greatCircleKm(s1.baseCoords, s2.baseCoords)
    const estMs = Math.max(4, Math.round((km / 92) * 10) / 10)
    upsertFiber(s1, s2, { latencyMs: estMs, healthy: s1.online && s2.online, lossPct: 0, ambient: true })
  }

  // Compute deep-zoom spread coords for co-located stations, while keeping fiber waypoints anchored cleanly at hub centers!
  spreadCoLocatedStations(stations)

  // Group stations by Regional Hub (IATA code) so macro map renders crisp uncluttered Hubs instead of overlapping dot soup.
  const catOrder: Record<ServerCategoryKey, number> = { relay: 0, residential: 1, landing: 2, infra: 3 }
  const hubGroups = new Map<string, BackboneStation[]>()
  for (const s of stations) {
    const list = hubGroups.get(s.code) ?? []
    list.push(s)
    hubGroups.set(s.code, list)
  }
  const hubs: BackboneHub[] = []
  const hubMap = new Map<string, BackboneHub>()
  for (const [code, members] of hubGroups) {
    members.sort((a, b) => Number(a.virtual) - Number(b.virtual) || catOrder[a.category] - catOrder[b.category] || a.shortName.localeCompare(b.shortName, 'zh-CN'))
    const primary = members[0]
    const realMembers = members.filter((m) => !m.virtual)
    const pings = realMembers.map((m) => m.pingMs).filter((v): v is number => v !== undefined && v > 0)
    const hub: BackboneHub = {
      code,
      city: primary.city,
      cityZh: primary.cityZh,
      country: primary.country,
      coords: [...primary.baseCoords],
      stations: members,
      realCount: realMembers.length || members.length,
      onlineCount: (realMembers.length ? realMembers : members).filter((m) => m.online).length,
      relayCount: realMembers.filter((m) => m.category === 'relay').length,
      landingCount: realMembers.filter((m) => m.category === 'residential' || m.category === 'landing').length,
      bestPingMs: pings.length ? Math.min(...pings) : undefined,
    }
    hubs.push(hub)
    hubMap.set(code, hub)
  }

  // If no forward chains came from controller, synthesize clean default presets from real servers
  if (presets.length === 0 && cnOrigin) {
    const targets = [...landings, ...relays].filter((s) => s.id !== cnOrigin!.id).slice(0, 8)
    for (const target of targets) {
      presets.push({
        id: `auto:${cnOrigin.id}:${target.id}`,
        label: `${cnOrigin.code} → ${target.shortName}`,
        fromId: cnOrigin.id,
        toId: target.id,
        preferredHopIds: [],
      })
    }
  }

  // Build preset Outage Scenarios from real fleet topology
  const scenarios = buildOutageScenarios(stations, fibers)

  const realStations = stations.filter((s) => !s.virtual)
  const totalUpSpeed = realStations.reduce((sum, s) => sum + (s.uploadSpeed || 0), 0)
  const totalDownSpeed = realStations.reduce((sum, s) => sum + (s.downloadSpeed || 0), 0)
  const subseaCount = fibers.filter((f) => f.kind === 'subsea' || f.kind === 'ambient').length
  const terrestrialCount = fibers.filter((f) => f.kind === 'terrestrial').length

  return {
    stations,
    stationMap,
    hubs,
    hubMap,
    fibers,
    fiberMap,
    presets,
    scenarios,
    totalUpSpeed,
    totalDownSpeed,
    realStationCount: realStations.length,
    onlineStationCount: realStations.filter((s) => s.online).length,
    relayCount: relays.length,
    subseaCount,
    terrestrialCount,
  }
}

function buildOutageScenarios(stations: BackboneStation[], fibers: BackboneFiber[]): OutageScenario[] {
  const scenarios: OutageScenario[] = []

  const primaryRelay = stations.find((s) => !s.virtual && s.online && s.category === 'relay')
  if (primaryRelay) {
    scenarios.push({
      id: 'scenario:primary-relay',
      label: `主中转节点中断 (${primaryRelay.shortName})`,
      subtitle: '切断主用中转节点，观察流量自动切换至备选中转',
      cutIds: [primaryRelay.id],
    })
  }

  const cn2Relays = stations.filter((s) => /cn2\s*gia|ctggia/i.test(`${s.name} ${s.returnRouteSummary || ''}`))
  if (cn2Relays.length >= 1) {
    scenarios.push({
      id: 'scenario:cn2gia',
      label: 'CN2 GIA 干线抖动',
      subtitle: `模拟 ${cn2Relays.length} 个 CN2 GIA 入口同时离线，绕行 9929 / CMIN2 / 亚太直连`,
      cutIds: cn2Relays.map((s) => s.id),
    })
  }

  const ieplFibers = fibers.filter((f) => /IEPL|IPLC|HK–TW/i.test(f.label))
  if (ieplFibers.length > 0) {
    scenarios.push({
      id: 'scenario:iepl',
      label: '跨境专线 / 亚太海缆中断',
      subtitle: `切断 ${ieplFibers.length} 条专线光缆段，测试亚太绕行路径`,
      cutIds: ieplFibers.map((f) => f.id),
    })
  }

  const transPacFibers = fibers.filter((f) => f.distanceKm >= 6000 && f.kind !== 'ambient')
  if (transPacFibers.length > 0) {
    scenarios.push({
      id: 'scenario:transpac',
      label: '跨太平洋主干海缆故障',
      subtitle: `切断 ${transPacFibers.length} 条主力跨太海缆，触发多跳海缆绕行`,
      cutIds: transPacFibers.map((f) => f.id),
    })
  }

  if (scenarios.length === 0 && fibers.length > 0) {
    scenarios.push({
      id: 'scenario:primary-cut',
      label: '主干光缆模拟中断',
      subtitle: '切断首条主干链路测试自动绕行',
      cutIds: [fibers[0].id],
    })
  }

  return scenarios
}

function isFiberOperational(fiber: BackboneFiber, cutIds: ReadonlySet<string>, stationMap: Map<string, BackboneStation>, ignoreCuts = false): boolean {
  const from = stationMap.get(fiber.fromId)
  const to = stationMap.get(fiber.toId)
  if (!from || !to) return false
  if (!ignoreCuts) {
    if (cutIds.has(fiber.id) || cutIds.has(fiber.fromId) || cutIds.has(fiber.toId)) return false
  }
  return fiber.healthy && from.online && to.online
}

/** Undirected shortest-path Dijkstra over operational fibers (penalizing ambient fallbacks slightly so real forward links win first). */
function findShortestPath(
  graph: BackboneGraph,
  fromId: string,
  toId: string,
  cutIds: ReadonlySet<string>,
  ignoreCuts = false,
): BackboneFiber[] | null {
  if (fromId === toId) return []
  const adj = new Map<string, Array<{ nextId: string; fiber: BackboneFiber; cost: number }>>()
  for (const fiber of graph.fibers) {
    if (!isFiberOperational(fiber, cutIds, graph.stationMap, ignoreCuts)) continue
    const penalty = fiber.chainNames.length > 0 ? 0 : fiber.kind === 'ambient' ? 40 : 12
    const cost = Math.max(0.5, fiber.latencyMs) + penalty
    const listA = adj.get(fiber.fromId) ?? []
    listA.push({ nextId: fiber.toId, fiber, cost })
    adj.set(fiber.fromId, listA)
    const listB = adj.get(fiber.toId) ?? []
    listB.push({ nextId: fiber.fromId, fiber, cost })
    adj.set(fiber.toId, listB)
  }

  const dist = new Map<string, number>([[fromId, 0]])
  const prev = new Map<string, { node: string; fiber: BackboneFiber }>()
  const visited = new Set<string>()

  while (true) {
    let bestNode: string | null = null
    let bestDist = Infinity
    for (const [node, d] of dist) {
      if (!visited.has(node) && d < bestDist) {
        bestDist = d
        bestNode = node
      }
    }
    if (!bestNode) break
    if (bestNode === toId) break
    visited.add(bestNode)

    for (const edge of adj.get(bestNode) || []) {
      if (visited.has(edge.nextId)) continue
      const alt = bestDist + edge.cost
      if (alt < (dist.get(edge.nextId) ?? Infinity)) {
        dist.set(edge.nextId, alt)
        prev.set(edge.nextId, { node: bestNode, fiber: edge.fiber })
      }
    }
  }

  if (!prev.has(toId)) return null
  const path: BackboneFiber[] = []
  let cur = toId
  while (cur !== fromId) {
    const step = prev.get(cur)
    if (!step) return null
    path.push(step.fiber)
    cur = step.node
  }
  return path.reverse()
}

function toTracerouteHop(fiber: BackboneFiber, from: BackboneStation, to: BackboneStation, fault: boolean, faultReason?: string): TracerouteHop {
  const { velocityKmS, percentC } = opticalVelocity(fiber.distanceKm, fiber.latencyMs)
  return {
    fiberId: fiber.id,
    label: fiber.label,
    fromId: from.id,
    toId: to.id,
    fromCode: from.code,
    toCode: to.code,
    latencyMs: fiber.latencyMs,
    measured: fiber.measured,
    distanceKm: fiber.distanceKm,
    velocityKmS,
    percentC,
    kind: fiber.kind,
    fault,
    faultReason,
  }
}

export function computeActiveRoute(
  graph: BackboneGraph,
  fromId: string | null,
  toId: string | null,
  cutIds: ReadonlySet<string>,
): ActiveRouteTelemetry {
  const from = fromId ? graph.stationMap.get(fromId) ?? null : null
  const to = toId ? graph.stationMap.get(toId) ?? null : null
  const faultFiberIds = new Set<string>()
  for (const fiber of graph.fibers) {
    if (cutIds.has(fiber.id) || cutIds.has(fiber.fromId) || cutIds.has(fiber.toId) || !fiber.healthy) {
      faultFiberIds.add(fiber.id)
    }
  }

  if (!from || !to) {
    return {
      from,
      to,
      reachable: false,
      rerouted: false,
      primaryMs: 0,
      rttMs: 0,
      baselineMs: 0,
      deltaMs: 0,
      distanceKm: 0,
      velocityKmS: 0,
      percentC: 0,
      hops: [],
      faultHops: [],
      activeFiberIds: new Set(),
      faultFiberIds,
      sparkline: [],
    }
  }

  const baselinePath = findShortestPath(graph, from.id, to.id, new Set(), true) || []
  const baselineMs = Math.round(baselinePath.reduce((sum, f) => sum + f.latencyMs, 0) * 10) / 10
  const activePath = findShortestPath(graph, from.id, to.id, cutIds, false)

  // Determine which baseline fibers were broken by current cuts or real outages
  const faultHops: TracerouteHop[] = []
  const seenFault = new Set<string>()
  for (const fiber of baselinePath) {
    if (!isFiberOperational(fiber, cutIds, graph.stationMap, false) && !seenFault.has(fiber.id)) {
      seenFault.add(fiber.id)
      const fStation = graph.stationMap.get(fiber.fromId)!
      const tStation = graph.stationMap.get(fiber.toId)!
      const reason = cutIds.has(fiber.id) || cutIds.has(fiber.fromId) || cutIds.has(fiber.toId) ? 'Simulated Cut' : 'Offline'
      faultHops.push(toTracerouteHop(fiber, fStation, tStation, true, reason))
    }
  }
  // Also surface manually cut fibers even if they weren't on baseline
  for (const id of cutIds) {
    const fiber = graph.fiberMap.get(id)
    if (fiber && !seenFault.has(fiber.id)) {
      seenFault.add(fiber.id)
      const fStation = graph.stationMap.get(fiber.fromId)
      const tStation = graph.stationMap.get(fiber.toId)
      if (fStation && tStation) {
        faultHops.push(toTracerouteHop(fiber, fStation, tStation, true, 'Simulated Cut'))
      }
    }
  }

  if (!activePath || activePath.length === 0) {
    return {
      from,
      to,
      reachable: false,
      rerouted: faultHops.length > 0,
      primaryMs: 0,
      rttMs: 0,
      baselineMs,
      deltaMs: 0,
      distanceKm: 0,
      velocityKmS: 0,
      percentC: 0,
      hops: [],
      faultHops,
      activeFiberIds: new Set(),
      faultFiberIds,
      sparkline: [],
    }
  }

  const hops: TracerouteHop[] = []
  const activeFiberIds = new Set<string>()
  let cursor = from.id
  for (const fiber of activePath) {
    activeFiberIds.add(fiber.id)
    const forward = fiber.fromId === cursor
    const hopFrom = graph.stationMap.get(forward ? fiber.fromId : fiber.toId)!
    const hopTo = graph.stationMap.get(forward ? fiber.toId : fiber.fromId)!
    cursor = hopTo.id
    hops.push(toTracerouteHop(fiber, hopFrom, hopTo, false))
  }

  const totalMs = Math.round(hops.reduce((sum, h) => sum + h.latencyMs, 0) * 10) / 10
  const distanceKm = Math.round(hops.reduce((sum, h) => sum + h.distanceKm, 0))
  const primaryMs = Math.round((totalMs / 2) * 10) / 10
  const rttMs = totalMs
  const { velocityKmS, percentC } = opticalVelocity(distanceKm, primaryMs)
  const baselineIds = baselinePath.map((f) => f.id).join(',')
  const activeIds = activePath.map((f) => f.id).join(',')
  const rerouted = baselinePath.length > 0 && baselineIds !== activeIds
  const deltaMs = baselineMs > 0 ? Math.round((totalMs - baselineMs) * 10) / 10 : 0

  // Build expressive optical propagation profile across hops (ingress ramp -> subsea cruise -> metro tail)
  const sparkline: Array<{ label: string; velocityKmS: number; latencyMs: number }> = []
  hops.forEach((h, idx) => {
    const v = h.velocityKmS
    const dip = Math.round(v * (h.kind === 'terrestrial' ? 0.42 : 0.62))
    const peak = Math.min(204000, Math.round(v * (h.kind === 'subsea' ? 1.06 : 0.88)))
    if (idx === 0) {
      sparkline.push({ label: h.fromCode, velocityKmS: Math.round(v * 0.34), latencyMs: h.latencyMs })
    }
    sparkline.push(
      { label: `${h.fromCode}↗`, velocityKmS: peak, latencyMs: h.latencyMs },
      { label: idx === hops.length - 1 ? h.toCode : h.toCode, velocityKmS: dip, latencyMs: h.latencyMs },
    )
  })
  if (sparkline.length > 0) {
    sparkline[sparkline.length - 1].velocityKmS = Math.round(hops[hops.length - 1].velocityKmS * 0.52)
  }

  return {
    from,
    to,
    reachable: true,
    rerouted,
    primaryMs,
    rttMs,
    baselineMs,
    deltaMs,
    distanceKm,
    velocityKmS,
    percentC,
    hops,
    faultHops,
    activeFiberIds,
    faultFiberIds,
    sparkline,
  }
}

export function formatSpeedCompact(bytesPerSec: number): string {
  const bits = Math.max(0, bytesPerSec) * 8
  if (bits >= 1e9) return `${(bits / 1e9).toFixed(2)} Gbps`
  if (bits >= 1e6) return `${(bits / 1e6).toFixed(1)} Mbps`
  if (bits >= 1e3) return `${(bits / 1e3).toFixed(0)} Kbps`
  return `${Math.round(bits)} bps`
}
