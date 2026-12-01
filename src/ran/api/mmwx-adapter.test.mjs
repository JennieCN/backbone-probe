import assert from 'node:assert/strict'
import test from 'node:test'
import { toMmwxNode, toMmwxPingHistory, toMmwxRecord } from './mmwx-adapter.ts'
import { regionToLocalizedName } from '../utils/region.ts'

test('maps current-period fields without mixing them with cumulative counters', () => {
  const server = {
    online: true,
    traffic_used: 700,
    traffic_used_up: 300,
    traffic_used_down: 500,
    traffic_used_total: 800,
    traffic_limit: 1_000,
    period_start: '2026-08-01',
    period_end: '2026-09-01',
    cumulative_up: 9_000,
    cumulative_down: 12_000,
    cpu_threads: 8,
    kernel: '6.1.0',
  }

  const node = toMmwxNode(server, 0)
  const record = toMmwxRecord(server, 0)

  assert.equal(node.traffic_used, 700)
  assert.equal(node.traffic_used_up, 300)
  assert.equal(node.traffic_used_down, 500)
  assert.equal(node.traffic_used_total, 800)
  assert.equal(node.period_start, '2026-08-01')
  assert.equal(node.period_end, '2026-09-01')
  assert.equal(node.cpu_threads, 8)
  assert.equal(node.kernel, '6.1.0')
  assert.equal(record.network_total_up, 9_000)
  assert.equal(record.network_total_down, 12_000)
})

test('preserves missing cumulative fields instead of deriving them from daily traffic', () => {
  const server = {
    online: true,
    daily_traffic: [{ date: '2026-08-10', uplink: 10, downlink: 20, total: 30 }],
  }

  const record = toMmwxRecord(server, 0)
  assert.equal(record.network_total_up, undefined)
  assert.equal(record.network_total_down, undefined)
})

test('keeps ping no-data buckets distinct from packet loss', () => {
  const server = {
    online: true,
    ping: [{
      key: 'cm',
      label: 'China Mobile',
      isp: 'mobile',
      current_ms: 32,
      loss_pct: 12.5,
      buckets: [
        { ms: -1, loss: -1 },
        { ms: 31, loss: 0 },
        { ms: -1, loss: 100 },
      ],
    }],
  }

  const history = toMmwxPingHistory([server], Date.UTC(2026, 7, 10))
  assert.equal(history.tasks[0]?.isp, 'mobile')
  assert.deepEqual(history.records.map((record) => record.loss), [null, 0, 100])
  assert.deepEqual(history.records.map((record) => record.value), [-1, 31, -1])
})

test('renewal cycles map to Komari billing days, including multi-year terms', () => {
  for (const [renewal_cycle, days] of [['month', 30], ['quarter', 90], ['half_year', 180], ['year', 365], ['two_year', 730], ['three_year', 1095], ['five_year', 1825], ['permanent', 30]]) {
    assert.equal(toMmwxNode({ online: true, renewal_cycle }, 0).billing_cycle, days)
  }
  assert.equal(toMmwxNode({ online: true }, 0).billing_cycle, undefined)
})

test('normalizes missing or unknown return_routes route_type to 未知', () => {
  const node = toMmwxNode({
    online: true,
    return_routes: [
      { carrier: 'telecom', route_type: 'Unknown' },
      { carrier: 'unicom', route_type: '回程未知' },
      { carrier: 'mobile', route_type: '  ' },
      { carrier: 'telecom', route_type: 'CN2 GIA' },
    ],
  }, 0)
  assert.deepEqual(
    node.return_routes?.map((r) => r.route_type),
    ['未知', '未知', '未知', 'CN2 GIA'],
  )
})

test('resolves ISO codes and emoji flags to localized Chinese region names', () => {
  assert.equal(regionToLocalizedName('US'), '美国')
  assert.equal(regionToLocalizedName('HK'), '香港')
  assert.equal(regionToLocalizedName('JP'), '日本')
  assert.equal(regionToLocalizedName('TW'), '台湾')
  assert.equal(regionToLocalizedName('🇸🇬'), '新加坡')
  assert.equal(regionToLocalizedName('其他'), '其他')
})
