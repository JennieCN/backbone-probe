import assert from 'node:assert/strict'
import test from 'node:test'
import { buildBackboneGraph } from './backbone-model.ts'
import {
  buildMemberGlobeOverlay,
  compactMemberClientIps,
  formatBytesCompact,
  formatMemberPinDisplay,
  formatRelativeTime,
  layoutGlobeOverlayLabels,
  localizeMemberCity,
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
      {
        ip: '203.0.113.45',
        server_name: 'US-LAX-Relay-01',
        hits: 5,
        last_seen: '2026-12-01T10:20:00Z',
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
    client_ips: [
      {
        ip: '198.51.100.12',
        server_name: 'US-SEA-Home-02',
        hits: 4,
        last_seen: '2026-12-01T07:55:00Z',
        city: 'Shenzhen',
        region: 'Guangdong',
        country: 'CN',
        isp: 'Example Mobile',
        lat: 22.56,
        lon: 114.08,
      },
    ],
    top_nodes: [],
  },
]

test('buildMemberGlobeOverlay clusters co-located city pins and preserves per-member drilldown', () => {
  const all = buildMemberGlobeOverlay(SAMPLE_MEMBERS, null, SAMPLE_GRAPH)
  assert.equal(all.pins.length, 1, 'Alice and Bob in Shenzhen merge into 1 clean city pin in overview mode')
  assert.equal(all.pins[0].cityLabel, '深圳')
  assert.deepEqual(all.pins[0].memberNames, ['Alice', 'Bob'])
  assert.match(formatMemberPinDisplay(all.pins[0], false), /深圳 · Alice 等2人/)
  assert.match(formatMemberPinDisplay(all.pins[0], true), /深圳 · A\*\*\*e 等2人/)
  assert.ok(all.arcs.some((a) => a.kind === 'client-to-landing'))
  assert.ok(all.arcs.some((a) => a.kind === 'relay-to-landing'))
  assert.ok(all.activeHubCodes.has('LAX'))
  assert.ok(all.activeHubCodes.has('SEA'))

  const bobOnly = buildMemberGlobeOverlay(SAMPLE_MEMBERS, 'bob', SAMPLE_GRAPH)
  assert.equal(bobOnly.pins.length, 1)
  assert.equal(formatMemberPinDisplay(bobOnly.pins[0], false), 'Bob · 深圳')

  const compacted = compactMemberClientIps(SAMPLE_MEMBERS[0].client_ips)
  assert.equal(compacted.length, 1)
  assert.equal(compacted[0].hits, 17)
  assert.equal(compacted[0].serverCount, 2)
})

test('layoutGlobeOverlayLabels separates co-located and neighboring pins cleanly without overlap', () => {
  const placed = layoutGlobeOverlayLabels(
    [
      { id: 'p1', anchorX: 400, anchorY: 360, width: 132, height: 26, priority: 3 },
      { id: 'p2', anchorX: 406, anchorY: 364, width: 132, height: 26, priority: 2 },
      { id: 'p3', anchorX: 414, anchorY: 356, width: 132, height: 26, priority: 1 },
      { id: 'p4', anchorX: 404, anchorY: 372, width: 132, height: 26, priority: 0 },
    ],
    [{ x: 402, y: 362, width: 84, height: 24 }],
    { minX: 40, maxX: 960, minY: 60, maxY: 760 },
  )
  assert.equal(placed.length, 4)
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const dx = Math.abs(placed[i].x - placed[j].x)
      const dy = Math.abs(placed[i].y - placed[j].y)
      assert.ok(dx >= 132 || dy >= 26, `pins ${placed[i].id} and ${placed[j].id} must not overlap (${dx}x${dy})`)
    }
  }
})

test('member formatting, city localization, and masking helpers produce clean compact strings', () => {
  assert.equal(localizeMemberCity('Guangzhou', 'Guangdong', 'CN'), '广州')
  assert.equal(localizeMemberCity('Suzhou', 'Jiangsu', 'CN'), '苏州')
  assert.equal(formatBytesCompact(0), '0 B')
  assert.equal(formatBytesCompact(1536 * 1024 * 1024), '1.50 GB')
  assert.equal(formatRelativeTime('2026-12-01T10:49:30Z', Date.parse('2026-12-01T10:50:00Z')), '刚刚')
  assert.equal(formatRelativeTime('2026-12-01T10:35:00Z', Date.parse('2026-12-01T10:50:00Z')), '15分钟前')
  assert.equal(maskMemberUsername('charlie', true), 'c****e')
  assert.equal(maskMemberUsername('sam', true), 's*m')
  assert.equal(maskMemberUsername('alice', false), 'alice')
})
