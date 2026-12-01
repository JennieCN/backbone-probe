import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildBackboneGraph,
  computeActiveRoute,
  computeFleetDefaultCenter,
  opticalVelocity,
  resolveServerGeo,
} from './backbone-model.ts'
import { GLOBAL_SUBSEA_ATLAS, buildRealisticCorridorWaypoints, sampleSmoothCable } from './subsea-atlas.ts'

const SAMPLE_PAYLOAD = {
  enabled: true,
  title: 'Example Probe',
  servers: [
    {
      name: '🇭🇰 香港 IEPL 入口',
      region: 'HK',
      region_country: 'HK',
      region_city: 'Hong Kong',
      online: true,
      upload_speed: 2_500_000,
      download_speed: 5_000_000,
      ping: [{ label: '广州电信', current_ms: 12, loss_pct: 0, buckets: [] }],
      return_routes: [{ carrier: 'telecom', route_type: 'IEPL' }],
    },
    {
      name: '🇺🇸 洛杉矶 CN2 GIA-01',
      region: 'US',
      region_country: 'US',
      region_city: 'Los Angeles',
      online: true,
      upload_speed: 4_000_000,
      download_speed: 12_000_000,
      ping: [{ label: '上海电信', current_ms: 135, loss_pct: 0, buckets: [] }],
      return_routes: [{ carrier: 'telecom', route_type: 'CN2 GIA' }],
    },
    {
      name: '🇺🇸 美西 CN2 GIA-02',
      region: 'US',
      region_country: 'US',
      region_city: 'Los Angeles',
      online: true,
      upload_speed: 1_500_000,
      download_speed: 6_000_000,
      ping: [{ label: '上海电信', current_ms: 146, loss_pct: 0, buckets: [] }],
      return_routes: [{ carrier: 'telecom', route_type: 'CN2 GIA' }],
    },
    {
      name: '🇺🇸 洛杉矶联通 9929',
      region: 'US',
      region_country: 'US',
      region_city: 'Los Angeles',
      online: true,
      upload_speed: 1_200_000,
      download_speed: 4_800_000,
      ping: [{ label: '上海联通', current_ms: 152, loss_pct: 0, buckets: [] }],
      return_routes: [{ carrier: 'unicom', route_type: '9929' }],
    },
    {
      name: '🇺🇸 洛杉矶 AT&T 家宽',
      region: 'US',
      region_country: 'US',
      region_city: 'Irvine',
      provider_name: 'AT&T',
      online: true,
      upload_speed: 800_000,
      download_speed: 3_200_000,
    },
    {
      name: '🇺🇸 西雅图 Wave 家宽',
      region: 'US',
      region_country: 'US',
      region_city: 'Seattle',
      online: true,
      upload_speed: 600_000,
      download_speed: 2_000_000,
    },
    {
      name: '🇹🇼 台北 SeedNet 家宽',
      region: 'TW',
      region_country: 'TW',
      region_city: 'Taipei',
      online: true,
    },
    {
      name: '🇯🇵 东京标准落地',
      region: 'JP',
      region_country: 'JP',
      region_city: 'Tokyo',
      online: false,
    },
  ],
  forward: [
    {
      name: '美西 GIA → 洛杉矶家宽',
      end_to_end_ms: 9,
      loss_pct: 0,
      groups: [
        { name: '入口组', role: 'entry', to_next_ms: 8, servers: [{ name: '🇺🇸 洛杉矶 CN2 GIA-01', healthy: true, to_next_ms: 8 }] },
        { name: '出口组', role: 'exit', to_next_ms: 0, servers: [{ name: '🇺🇸 洛杉矶 AT&T 家宽', healthy: false, to_next_ms: 0 }] },
      ],
    },
    {
      name: '香港 IEPL → 台北家宽',
      end_to_end_ms: 16,
      loss_pct: 0,
      groups: [
        { name: '入口组', role: 'entry', to_next_ms: 16, servers: [{ name: '🇭🇰 香港 IEPL 入口', healthy: true, to_next_ms: 16 }] },
        { name: '出口组', role: 'exit', to_next_ms: 0, servers: [{ name: '🇹🇼 台北 SeedNet 家宽', healthy: false, to_next_ms: 0 }] },
      ],
    },
  ],
}

test('resolveServerGeo maps standard cities, regions, and country codes to accurate IATA hubs', () => {
  assert.equal(resolveServerGeo({ name: '🇺🇸 美西 CN2 GIA', region: 'US' }).code, 'LAX')
  assert.equal(resolveServerGeo({ name: '🇺🇸 西雅图家宽', region: 'US' }).code, 'SEA')
  assert.equal(resolveServerGeo({ name: 'US-Dallas-01', region: '🇺🇸', region_country: 'US', region_name: 'Texas', region_city: 'Dallas' }).code, 'DAL')
  assert.equal(resolveServerGeo({ name: 'TW-Home-01', region: '🇹🇼', region_country: 'TW', region_city: 'Banqiao' }).code, 'TPE')
  assert.equal(resolveServerGeo({ name: 'HK-Edge-01', region: '🇭🇰', region_country: 'HK', region_city: 'Kowloon Bay' }).code, 'HKG')
  assert.equal(resolveServerGeo({ name: 'JP-Edge-01', region: '🇯🇵', region_country: 'JP', region_city: 'Tokyo' }).code, 'TYO')
  assert.equal(resolveServerGeo({ name: 'US-East-Gateway', region: '🇺🇸', region_country: 'US', region_name: 'Delaware', region_city: 'Newark' }).code, 'EWR')
  assert.equal(resolveServerGeo({ name: 'DE-Frankfurt-01', region: '🇩🇪', region_country: 'DE', region_city: 'Frankfurt' }).code, 'FRA')
})

test('opticalVelocity caps physically at ~204k km/s (~68% c) and returns sensible percentage', () => {
  const transPac = opticalVelocity(11600, 75)
  assert.ok(transPac.velocityKmS > 100000 && transPac.velocityKmS <= 204000)
  assert.ok(transPac.percentC > 30 && transPac.percentC <= 68.5)

  const ultrashort = opticalVelocity(200, 0.5)
  assert.equal(ultrashort.velocityKmS, 204000)
})

test('buildBackboneGraph constructs stations, fibers, presets, and dynamic outage scenarios', () => {
  const graph = buildBackboneGraph(SAMPLE_PAYLOAD)
  assert.equal(graph.realStationCount, 8)
  assert.equal(graph.onlineStationCount, 7)
  assert.ok(graph.fibers.length >= 8)
  assert.ok(graph.presets.length >= 2)
  assert.ok(graph.scenarios.some((s) => s.id === 'scenario:primary-relay'))
  assert.ok(graph.scenarios.some((s) => s.id === 'scenario:cn2gia'))
})

test('computeActiveRoute reroutes automatically when a relay or fiber is cut and restores cleanly', () => {
  const graph = buildBackboneGraph(SAMPLE_PAYLOAD)
  const cn = graph.stations.find((s) => s.country === 'CN')
  const home = graph.stations.find((s) => s.name.includes('AT&T'))
  const gia1 = graph.stations.find((s) => s.name.includes('GIA-01'))
  assert.ok(cn && home && gia1)

  const baseline = computeActiveRoute(graph, cn.id, home.id, new Set())
  assert.equal(baseline.reachable, true)
  assert.equal(baseline.rerouted, false)
  assert.equal(baseline.faultHops.length, 0)
  assert.ok(baseline.hops.some((h) => h.toId === gia1.id || h.fromId === gia1.id))

  // Cut primary relay -> should automatically failover via backup relay / HK
  const afterCut = computeActiveRoute(graph, cn.id, home.id, new Set([gia1.id]))
  assert.equal(afterCut.reachable, true)
  assert.equal(afterCut.rerouted, true)
  assert.ok(afterCut.faultHops.length >= 1)
  assert.ok(!afterCut.hops.some((h) => h.toId === gia1.id || h.fromId === gia1.id))
  assert.ok(afterCut.rttMs >= baseline.rttMs)
})

test('sampleSmoothCable smoothly interpolates antimeridian-crossing trans-Pacific subsea cables', () => {
  const faster = GLOBAL_SUBSEA_ATLAS.find((c) => c.id === 'amb:faster')
  assert.ok(faster)
  const samples = sampleSmoothCable(faster.waypoints, 10)
  assert.ok(samples.length > 40)
  for (const [lon, lat] of samples) {
    assert.ok(lon >= -180 && lon <= 180)
    assert.ok(lat >= -85 && lat <= 85)
  }
})

test('global non-CN fleet (Europe + Americas + MEA + Oceania + LATAM) maps accurately, avoids fake Shenzhen anchor, and centers globe on Europe/Atlantic', () => {
  const globalPayload = {
    enabled: true,
    title: 'Global Fleet',
    servers: [
      { name: 'DE-Frankfurt', region_country: 'DE', region_city: 'Frankfurt', online: true },
      { name: 'FR-Roubaix', region_country: 'FR', region_city: 'Roubaix', online: true },
      { name: 'GB-London', region_country: 'GB', region_city: 'London', online: true },
      { name: 'NL-Amsterdam', region_country: 'NL', region_city: 'Amsterdam', online: true },
      { name: 'FI-Helsinki', region_country: 'FI', region_city: 'Helsinki', online: true },
      { name: 'US-NewYork', region_country: 'US', region_city: 'New York', online: true },
      { name: 'AE-Dubai', region_country: 'AE', region_city: 'Dubai', online: true },
      { name: 'BR-SaoPaulo', region_country: 'BR', region_city: 'Sao Paulo', online: true },
      { name: 'AU-Sydney', region_country: 'AU', region_city: 'Sydney', online: true },
      { name: 'ZA-Johannesburg', region_country: 'ZA', region_city: 'Johannesburg', online: true },
      { name: 'IS-Reykjavik', region_country: 'IS', online: true },
    ],
  }
  const graph = buildBackboneGraph(globalPayload)
  assert.equal(graph.chinaCentric, false)
  assert.equal(graph.stations.some((s) => s.id === 'anchor:cn-szx'), false)

  // Verify Roubaix, Helsinki, Dubai, Sao Paulo, Johannesburg, Iceland map to real coordinates (never Hong Kong fallback)
  assert.equal(graph.hubMap.get('RBX')?.country, 'FR')
  assert.equal(graph.hubMap.get('HEL')?.country, 'FI')
  assert.equal(graph.hubMap.get('DXB')?.country, 'AE')
  assert.equal(graph.hubMap.get('GRU')?.country, 'BR')
  assert.equal(graph.hubMap.get('JNB')?.country, 'ZA')
  assert.equal(graph.hubMap.get('KEF')?.country, 'IS')

  // Zero-island guarantee: Iceland (not in static meshPairs) is automatically connected to its nearest real hubs
  const kefStation = graph.stations.find((s) => s.code === 'KEF')
  assert.ok(kefStation)
  assert.ok(graph.fibers.some((f) => f.fromId === kefStation.id || f.toId === kefStation.id))

  // Trans-Atlantic corridor uses ocean waypoints and accurate label (never "Trans-Pacific")
  const atlFiber = graph.fibers.find((f) => /Trans-Atlantic/i.test(f.label))
  assert.ok(atlFiber)
  assert.ok(atlFiber.waypoints.length >= 4)
  assert.equal(graph.fibers.some((f) => f.fromId === graph.hubMap.get('NYC')?.stations[0].id && /Trans-Pacific/i.test(f.label)), false)

  // Pure Europe + US-East fleet centers camera over Europe / North Atlantic, NOT the Pacific Ocean!
  const euUsGraph = buildBackboneGraph({
    enabled: true,
    servers: [
      { name: 'DE-FRA', region_country: 'DE', region_city: 'Frankfurt', online: true },
      { name: 'GB-LON', region_country: 'GB', region_city: 'London', online: true },
      { name: 'NL-AMS', region_country: 'NL', region_city: 'Amsterdam', online: true },
      { name: 'US-NYC', region_country: 'US', region_city: 'New York', online: true },
    ],
  })
  const [centerLon, centerLat] = computeFleetDefaultCenter(euUsGraph.hubs)
  assert.ok(centerLon > -55 && centerLon < 35, `expected Europe/Atlantic lon, got ${centerLon}`)
  assert.ok(centerLat > 35 && centerLat < 60, `expected Northern hemisphere lat, got ${centerLat}`)

  // Europe <-> South America corridor follows South Atlantic EllaLink waypoints
  const ella = buildRealisticCorridorWaypoints([-0.13, 51.51], [-46.63, -23.55])
  assert.ok(ella.length >= 4)
})
