import assert from 'node:assert/strict'
import test from 'node:test'
import { classifyServer, clusterHardwareSummary, SERVER_CATEGORIES, unpricedAssetBadge } from './server-categories.ts'

const FLEET = [
  { name: 'HK-IEPL-01', expected: 'relay', cpu_cores: 2, mem_total: 2 * 1024 ** 3, disk_total: 20 * 1024 ** 3, renewal_price: 50 },
  { name: 'US-LAX-Relay-01', expected: 'relay', cpu_cores: 1, mem_total: 1 * 1024 ** 3, disk_total: 20 * 1024 ** 3, renewal_price: 30, return_routes: [{ carrier: 'telecom', route_type: 'CN2 GIA' }] },
  { name: 'US-LAX-三网优化', expected: 'relay', cpu_cores: 1, mem_total: 1 * 1024 ** 3, disk_total: 10 * 1024 ** 3, renewal_price: 10 },
  { name: 'US-LAX-9929回程', expected: 'relay', cpu_cores: 1, mem_total: 1 * 1024 ** 3, disk_total: 10 * 1024 ** 3, renewal_price: 12 },
  { name: 'US-LAX-CMIN2', expected: 'relay', cpu_cores: 1, mem_total: 2 * 1024 ** 3, disk_total: 20 * 1024 ** 3, renewal_price: 12 },
  { name: 'US-LAX-AT&T家宽', provider_name: 'AT&T', expected: 'residential', cpu_cores: 4, mem_total: 8 * 1024 ** 3, disk_total: 50 * 1024 ** 3, renewal_price: 30 },
  { name: 'US-SEA-Wave住宅', expected: 'residential', cpu_cores: 2, mem_total: 2 * 1024 ** 3, disk_total: 20 * 1024 ** 3, renewal_price: 20 },
  { name: 'US-LAX-Verizon', expected: 'residential', cpu_cores: 1, mem_total: 1 * 1024 ** 3, disk_total: 10 * 1024 ** 3, renewal_price: 14 },
  { name: 'US-LAX-双ISP', expected: 'residential', cpu_cores: 1, mem_total: 1 * 1024 ** 3, disk_total: 10 * 1024 ** 3, renewal_price: 6 },
  { name: 'SG-原生IP', expected: 'residential', cpu_cores: 1, mem_total: 1 * 1024 ** 3, disk_total: 20 * 1024 ** 3, renewal_price: 15 },
  { name: 'TW-SeedNet-Home', expected: 'residential', cpu_cores: 1, mem_total: 1 * 1024 ** 3, disk_total: 10 * 1024 ** 3, cpu_model: 'Intel Xeon Processor (Skylake, IBRS)' },
  { name: 'US-LAX-4837', expected: 'landing', cpu_cores: 1, mem_total: 1 * 1024 ** 3, disk_total: 10 * 1024 ** 3, renewal_price: 18 },
  { name: 'US-DAL-BGP', expected: 'landing', cpu_cores: 1, mem_total: 1 * 1024 ** 3, disk_total: 10 * 1024 ** 3, renewal_price: 5 },
  { name: 'JP-TYO-Edge', expected: 'landing', cpu_cores: 1, mem_total: 512 * 1024 ** 2, disk_total: 10 * 1024 ** 3, renewal_price: 12 },
  { name: 'HK-Compute-01', expected: 'infra', cpu_cores: 8, mem_total: 24 * 1024 ** 3, disk_total: 1024 * 1024 ** 3, cpu_model: 'AMD Ryzen 9 9955HX 16-Core Processor' },
  { name: 'CN-Compute-02', expected: 'infra', cpu_cores: 12, mem_total: 32 * 1024 ** 3, disk_total: 110 * 1024 ** 3, cpu_model: 'Intel(R) Xeon(R) CPU E5-2696 v2 @ 2.50GHz' },
  { name: 'US-Gateway-Web', expected: 'infra', cpu_cores: 4, mem_total: 8 * 1024 ** 3, disk_total: 80 * 1024 ** 3, renewal_price: 8 },
  { name: 'HK-TencentCloud', expected: 'infra', cpu_cores: 2, mem_total: 2 * 1024 ** 3, disk_total: 40 * 1024 ** 3, renewal_price: 25 },
]

test('通用规则将 18 台示例节点精确归入四大分类（5 中转 / 6 家宽 / 3 落地 / 4 基建）', () => {
  assert.equal(SERVER_CATEGORIES.length, 4)
  for (const item of FLEET) {
    assert.equal(classifyServer({ online: true, ...item }), item.expected, item.name)
  }
  const counts = Object.fromEntries(SERVER_CATEGORIES.map((c) => [c.key, 0]))
  for (const item of FLEET) counts[classifyServer({ online: true, ...item })]++
  assert.deepEqual(counts, { relay: 5, residential: 6, landing: 3, infra: 4 })
})

test('未标价节点生成硬件或独享家宽铭牌，已标价节点返回 undefined', () => {
  assert.equal(unpricedAssetBadge({ online: true, name: 'HK-IEPL-01', renewal_price: 50 }), undefined)
  assert.equal(
    unpricedAssetBadge({ online: true, name: 'HK-Compute-01', cpu_model: 'AMD Ryzen 9 9955HX 16-Core Processor', cpu_cores: 8, mem_total: 24 * 1024 ** 3 }),
    'Ryzen 9 9955HX · 8 核 · 自持算力',
  )
  assert.equal(
    unpricedAssetBadge({ online: true, name: 'CN-Compute-02', cpu_model: 'Intel(R) Xeon(R) CPU E5-2696 v2 @ 2.50GHz', cpu_cores: 12, mem_total: 32 * 1024 ** 3 }),
    'Xeon E5-2696 v2 · 12 核 · 自持算力',
  )
  assert.equal(
    unpricedAssetBadge({ online: true, name: 'TW-SeedNet-Home', cpu_model: 'Intel Xeon Processor (Skylake, IBRS)', cpu_cores: 1 }),
    '原生独享家宽',
  )
  assert.equal(
    unpricedAssetBadge({ online: true, name: 'US-SEA-Wave住宅', cpu_cores: 1 }),
    '原生独享家宽',
  )
})

test('clusterHardwareSummary 汇总总核数、总内存与总存储', () => {
  const summary = clusterHardwareSummary(FLEET.map((item) => ({ online: true, ...item })))
  assert.ok(summary)
  assert.equal(summary.cores, 45)
  assert.match(summary.shortText, /^45 核 \/ /)
  assert.match(summary.detailText, /45 核/)
})
