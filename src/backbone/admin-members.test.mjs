import assert from 'node:assert/strict'
import test from 'node:test'
import { buildBackboneGraph } from './backbone-model.ts'
import {
  buildMemberGlobeOverlay,
  formatBytesCompact,
  formatRelativeTime,
  maskMemberUsername,
} from './admin-members.ts'

const SAMPLE_GRAPH = buildBackboneGraph({
  enabled: true,
  servers: [
    {
      name: 'US-LAX-Relay-01',
      region: '🇺🇸',
      region_country: 'US',
      region_city: 'Los Angeles',
      online: true,
    },
    {
      name: 'US-SEA-Home-02',
      region: '🇺🇸',
      region_country: 'US',
      region_city: 'Seattle',
      online: true,
    },
  ],
})

const SAMPLE_MEMBERS = [
  {
    username: 'alice',
    nickname: 'Alice',
    role: 'user',
    package_name: 'Standard Plan',
    online_now: true,
    active_today: true,
    last_seen: '2026-12-01T10:50:00Z',
    today_bytes: 2 * 1024 * 1024 * 1024,
    cycle_bytes: 10 * 1024 * 1024 * 1024,
    traffic_limit_bytes: 100 * 1024 * 1024 * 1024,
    peak_down_bps: 48_000_000,
    peak_up_bps: 8_000_000,
    active_nodes_today: 4,
    active_routes: [
      {
        relay_name: 'US-LAX-Relay-01',
        landing_name: 'US-SEA-Home-02',
        hits: 320,
        last_seen: '2026-12-01T10:50:00Z',
      },
    ],
    client_ips: [
      {
        ip: '203.0.113.45',
        server_name: 'US-SEA-Home-02',
        hits: 12,
        last_seen: '2026-12-01T10:40:00Z',
        city: 'Shenzhen',
        region: 'Guangdong',
        country: 'CN',
        isp: 'Example ISP',
        lat: 22.54,
        lon: 114.05,
      },
    ],
    top_nodes: [],
  },
  {
    username: 'bob',
    nickname: 'Bob',
    role: 'user',
    package_name: 'Standard Plan',
    online_now: false,
    active_today: true,
    last_seen: '2026-12-01T08:00:00Z',
    today_bytes: 256 * 1024 * 1024,
    cycle_bytes: 512 * 1024 * 1024,
    traffic_limit_bytes: 100 * 1024 * 1024 * 1024,
    peak_down_bps: 5_000_000,
    peak_up_bps: 1_000_000,
    active_nodes_today: 2,
    active_routes: [],
    client_ips: [],
    top_nodes: [],
  },
]

test('buildMemberGlobeOverlay maps client GeoIP pins and relay-to-landing arcs accurately', () => {
  const all = buildMemberGlobeOverlay(SAMPLE_MEMBERS, null, SAMPLE_GRAPH)
  assert.equal(all.pins.length, 1)
  assert.equal(all.pins[0].role, 'client-ip')
  assert.match(all.pins[0].label, /Alice/)
  assert.equal(all.arcs.length, 2)
  assert.ok(all.arcs.some((a) => a.kind === 'client-to-landing'))
  assert.ok(all.arcs.some((a) => a.kind === 'relay-to-landing'))
  assert.ok(all.activeHubCodes.has('LAX'))
  assert.ok(all.activeHubCodes.has('SEA'))

  const bobOnly = buildMemberGlobeOverlay(SAMPLE_MEMBERS, 'bob', SAMPLE_GRAPH)
  assert.equal(bobOnly.pins.length, 0)
  assert.equal(bobOnly.arcs.length, 0)
})

test('member formatting and masking helpers produce clean compact strings', () => {
  assert.equal(formatBytesCompact(0), '0 B')
  assert.equal(formatBytesCompact(1536 * 1024 * 1024), '1.50 GB')
  assert.equal(formatRelativeTime('2026-12-01T10:49:30Z', Date.parse('2026-12-01T10:50:00Z')), '刚刚')
  assert.equal(formatRelativeTime('2026-12-01T10:35:00Z', Date.parse('2026-12-01T10:50:00Z')), '15分钟前')
  assert.equal(maskMemberUsername('charlie', true), 'c****e')
  assert.equal(maskMemberUsername('sam', true), 's*m')
  assert.equal(maskMemberUsername('alice', false), 'alice')
})
