import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { buildBackboneGraph } from './backbone-model.ts'
import { analyzeVisitorRoute, classifyVisitorNetwork, resolveCfColo } from './visitor-trace.ts'

const SAMPLE_PAYLOAD = {
  enabled: true,
  servers: [
    {
      name: 'HK-IEPL-01',
      region: '🇭🇰',
      region_country: 'HK',
      region_city: 'Hong Kong',
      provider_name: 'EdgeLine',
      online: true,
      ping: [{ label: '深圳电信', isp: 'telecom', current_ms: 8.2, loss_pct: 0, buckets: [] }],
      return_routes: [
        { carrier: 'telecom', route_type: 'IEPL' },
        { carrier: 'unicom', route_type: 'IEPL' },
        { carrier: 'mobile', route_type: 'IEPL' },
      ],
    },
    {
      name: 'HK-Transit-02',
      region: '🇭🇰',
      region_country: 'HK',
      region_city: 'Hong Kong',
      provider_name: 'TransitNet',
      online: true,
    },
    {
      name: 'TW-Taipei-SeedNet-Home',
      region: '🇹🇼',
      region_country: 'TW',
      region_city: 'Banqiao',
      provider_name: 'SeedNet',
      online: true,
    },
    {
      name: 'US-LAX-GIA-01',
      region: '🇺🇸',
      region_country: 'US',
      region_city: 'Los Angeles',
      provider_name: 'CloudWest',
      online: true,
      ping: [{ label: '上海电信', isp: 'telecom', current_ms: 135, loss_pct: 0, buckets: [] }],
      return_routes: [
        { carrier: 'telecom', route_type: 'CN2 GIA' },
        { carrier: 'unicom', route_type: '10099' },
        { carrier: 'mobile', route_type: 'CMIN2' },
      ],
    },
    {
      name: 'US-LAX-ATT-Home',
      region: '🇺🇸',
      region_country: 'US',
      region_city: 'Irvine',
      provider_name: 'AT&T',
      online: true,
    },
  ],
  forward: [
    {
      name: '🇹🇼 港专 IEPL → 香港中继 → 台北家宽',
      end_to_end_ms: 16.5,
      loss_pct: 0,
      bucket_sec: 300,
      trend: [],
      groups: [
        { name: 'IEPL 入口', role: 'entry', to_next_ms: 2.1, servers: [{ name: 'HK-IEPL-01', healthy: true, to_next_ms: 2.1 }] },
        { name: '香港中继', role: 'mid', to_next_ms: 14.4, servers: [{ name: 'HK-Transit-02', healthy: true, to_next_ms: 14.4 }] },
        { name: '台北落地', role: 'exit', to_next_ms: 0, servers: [{ name: 'TW-Taipei-SeedNet-Home', healthy: true, to_next_ms: 0 }] },
      ],
    },
    {
      name: '🇺🇸 美西优化 → AT&T 家宽',
      end_to_end_ms: 8.5,
      loss_pct: 0,
      bucket_sec: 300,
      trend: [],
      groups: [
        { name: '美西三网优化', role: 'entry', to_next_ms: 8.5, servers: [{ name: 'US-LAX-GIA-01', healthy: true, to_next_ms: 8.5 }] },
        { name: 'US-LAX-ATT-Home', role: 'exit', to_next_ms: 0, servers: [{ name: 'US-LAX-ATT-Home', healthy: true, to_next_ms: 0 }] },
      ],
    },
  ],
}

const graph = buildBackboneGraph(SAMPLE_PAYLOAD)

test('analyzeVisitorRoute matches SeedNet residential split-tunnel exit to upstream forward chain', () => {
  const analysis = analyzeVisitorRoute(
    {
      ip: '198.51.100.42',
      country: 'TW',
      region: 'New Taipei City',
      city: 'New Taipei City',
      isp: 'Digital United Inc.',
      asn: 4780,
      lat: 25.0693,
      lon: 121.4626,
      colo: 'TPE',
      tcp_rtt_ms: 14,
      http_protocol: 'HTTP/2',
    },
    {
      status: 'ok',
      ip: '203.0.113.88',
      country: '中国',
      region: '上海',
      city: '上海',
      isp: '电信',
      label: '中国 · 上海 · 电信',
      coords: [121.47, 31.23],
      rttMs: 12,
    },
    graph,
    SAMPLE_PAYLOAD.forward,
  )

  assert.equal(analysis.kind, 'fleet-chain')
  assert.equal(analysis.isSplitTunnel, true)
  assert.equal(analysis.matchedStation?.name, 'TW-Taipei-SeedNet-Home')
  assert.equal(analysis.matchedChain?.name, '🇹🇼 港专 IEPL → 香港中继 → 台北家宽')
  assert.equal(analysis.hops[0].role, 'direct-origin')
  assert.equal(analysis.hops[analysis.hops.length - 1].role, 'cf-edge')
  assert.equal(analysis.coloInfo?.code, 'TPE')
})

test('analyzeVisitorRoute matches US AT&T Irvine residential exit to forward chain', () => {
  const analysis = analyzeVisitorRoute(
    {
      ip: '192.0.2.30',
      country: 'US',
      region: 'California',
      city: 'Irvine',
      isp: 'AT&T Services, Inc.',
      asn: 7018,
      lat: 33.68,
      lon: -117.82,
      colo: 'LAX',
      tcp_rtt_ms: 9,
    },
    null,
    graph,
    SAMPLE_PAYLOAD.forward,
  )

  assert.equal(analysis.kind, 'fleet-chain')
  assert.equal(analysis.matchedStation?.name, 'US-LAX-ATT-Home')
  assert.equal(analysis.matchedChain?.name, '🇺🇸 美西优化 → AT&T 家宽')
})

test('analyzeVisitorRoute classifies Mainland China AS4134 direct access and surfaces Telecom fleet hints', () => {
  const analysis = analyzeVisitorRoute(
    {
      ip: '203.0.113.20',
      country: 'CN',
      region: 'Beijing',
      city: 'Beijing',
      isp: 'Chinanet',
      asn: 4134,
      lat: 39.9,
      lon: 116.4,
      colo: 'SJC',
      tcp_rtt_ms: 162,
    },
    { status: 'ok', ip: '203.0.113.20', country: '中国', region: '北京', city: '北京', coords: [116.41, 39.9] },
    graph,
    SAMPLE_PAYLOAD.forward,
  )

  assert.equal(analysis.kind, 'china-direct')
  assert.equal(analysis.isSplitTunnel, false)
  assert.equal(analysis.network.carrierKey, 'CT')
  assert.match(analysis.network.backboneLabel, /163/)
  assert.ok(analysis.carrierHints.some((h) => h.stationName === 'HK-IEPL-01'))
  assert.ok(analysis.carrierHints.some((h) => h.stationName === 'US-LAX-GIA-01'))
})

test('analyzeVisitorRoute honestly reports external unmatched overseas proxy without false fleet claim', () => {
  const analysis = analyzeVisitorRoute(
    {
      ip: '198.51.100.99',
      country: 'DE',
      region: 'Hesse',
      city: 'Frankfurt',
      isp: 'Example Cloud Transit',
      asn: 64500,
      lat: 50.11,
      lon: 8.68,
      colo: 'FRA',
    },
    null,
    graph,
    SAMPLE_PAYLOAD.forward,
  )

  assert.equal(analysis.kind, 'proxy-external')
  assert.equal(analysis.matchedStation, null)
  assert.equal(analysis.matchedChain, null)
  assert.equal(resolveCfColo('FRA')?.name, '法兰克福')
  assert.equal(classifyVisitorNetwork({ asn: 9929, isp: 'China Unicom', country: 'CN' }).carrierKey, 'CU')
})

test('Worker /api/visitor returns self-only CF edge telemetry and does not expose any cross-visitor endpoint', async () => {
  const workerEntry = fileURLToPath(new URL('../../worker/index.ts', import.meta.url))
  const bundle = await build({ entryPoints: [workerEntry], bundle: true, write: false, format: 'esm', platform: 'neutral' })
  const { default: worker } = await import(
    `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
  )

  const env = {
    MMWX_ORIGIN: 'https://panel.example',
    PROBE_TOKEN: 'test-token',
    ASSETS: { fetch: async () => new Response('', { status: 404 }) },
  }

  const req = new Request('https://probe.example/api/visitor', {
    headers: { 'CF-Connecting-IP': '198.51.100.42' },
  })
  Object.defineProperty(req, 'cf', {
    value: {
      city: 'New Taipei City',
      region: 'New Taipei',
      country: 'TW',
      continent: 'AS',
      asOrganization: 'Digital United Inc.',
      asn: 4780,
      latitude: '25.0693',
      longitude: '121.4626',
      colo: 'TPE',
      clientTcpRtt: 14,
      httpProtocol: 'HTTP/3',
      tlsVersion: 'TLSv1.3',
      timezone: 'Asia/Taipei',
    },
  })

  const res = await worker.fetch(req, env, { waitUntil() {} })
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('Cache-Control'), 'private, no-store')
  const body = await res.json()
  assert.equal(body.ip, '198.51.100.42')
  assert.equal(body.asn, 4780)
  assert.equal(body.colo, 'TPE')
  assert.equal(body.tcp_rtt_ms, 14)
  assert.equal(body.http_protocol, 'HTTP/3')
  assert.equal(body.tls_version, 'TLSv1.3')

  // Privacy guarantee: no cross-visitor listing endpoint exists
  const crossVisitorRes = await worker.fetch(
    new Request('https://probe.example/api/visitors', { headers: { 'Sec-Fetch-Site': 'same-origin' } }),
    env,
    { waitUntil() {} },
  )
  assert.equal(crossVisitorRes.status, 404)
})
