import assert from 'node:assert/strict'
import test from 'node:test'
import { enrichForwardChains } from './forward-enrich.ts'
import { chainStatus, forwardSummary } from './forward-model.ts'

test('同城 <1ms (0 ms) 健康链路归一为 1 ms，不误报暂无有效延迟数据；真实断连保持 down', () => {
  const subMsChain = {
    name: 'Relay-A → Edge-4837',
    end_to_end_ms: 0,
    loss_pct: 0,
    bucket_sec: 300,
    trend: [],
    groups: [
      {
        name: '入口-Relay',
        role: 'entry',
        to_next_ms: 0,
        servers: [
          { name: 'US-LAX-GIA-01', healthy: true, to_next_ms: 0 },
          { name: 'US-LAX-9929-02', healthy: true, to_next_ms: 0 },
        ],
      },
      {
        name: '出口-Edge',
        role: 'exit',
        to_next_ms: 0,
        servers: [{ name: 'US-LAX-4837', healthy: true, to_next_ms: 0 }],
      },
    ],
  }
  const brokenChain = {
    name: '故障链',
    end_to_end_ms: 0,
    loss_pct: 0,
    bucket_sec: 300,
    trend: [],
    groups: [
      {
        name: '入口组',
        role: 'entry',
        to_next_ms: 0,
        servers: [{ name: 'US-LAX-GIA-01', healthy: false, to_next_ms: 0 }],
      },
      {
        name: '出口组',
        role: 'exit',
        to_next_ms: 0,
        servers: [{ name: 'US-LAX-4837', healthy: false, to_next_ms: 0 }],
      },
    ],
  }

  const [fixed, stillBroken] = enrichForwardChains(
    [subMsChain, brokenChain],
    [
      { name: 'US-LAX-GIA-01', online: true },
      { name: 'US-LAX-9929-02', online: true },
      { name: 'US-LAX-4837', online: true },
    ],
  )

  assert.equal(fixed.end_to_end_ms, 1)
  assert.equal(fixed.groups[0].to_next_ms, 1)
  assert.deepEqual(fixed.groups[0].servers.map((s) => s.to_next_ms), [1, 1])
  assert.equal(chainStatus(fixed).status, 'ok')
  assert.equal(chainStatus(stillBroken).status, 'down')
})

test('直连 terminus_addr 空出口组链路按在线服务器动态匹配目标出口，离线服务器不伪造健康', () => {
  const referenceChain = {
    name: '美西中转 → AT&T',
    end_to_end_ms: 9,
    loss_pct: 0,
    bucket_sec: 300,
    trend: [],
    groups: [
      {
        name: '入口组',
        role: 'entry',
        to_next_ms: 9,
        servers: [
          { name: 'US-LAX-GIA-01', healthy: true, to_next_ms: 15 },
          { name: 'US-LAX-9929-02', healthy: true, to_next_ms: 3 },
        ],
      },
      {
        name: '出口-AT&T',
        role: 'exit',
        to_next_ms: 0,
        servers: [{ name: 'US-LAX-AT&T-Home', healthy: true, to_next_ms: 0 }],
      },
    ],
  }
  const direct9929 = {
    name: '9929中转＋AT&T',
    end_to_end_ms: 0,
    loss_pct: 0,
    bucket_sec: 300,
    trend: [],
    groups: [
      { name: '入口组', role: 'entry', to_next_ms: 0, servers: [{ name: 'US-LAX-9929-02', healthy: false, to_next_ms: 0 }] },
      { name: '出口组', role: 'exit', to_next_ms: 0, servers: [] },
    ],
  }
  const directTri = {
    name: '三网优化＋AT&T',
    end_to_end_ms: 0,
    loss_pct: 0,
    bucket_sec: 300,
    trend: [],
    groups: [
      { name: '入口组', role: 'entry', to_next_ms: 0, servers: [{ name: 'US-LAX-Tri-03', healthy: false, to_next_ms: 0 }] },
      { name: '出口组', role: 'exit', to_next_ms: 0, servers: [] },
    ],
  }

  const onlineServers = [
    { name: 'US-LAX-GIA-01', online: true },
    { name: 'US-LAX-9929-02', online: true },
    { name: 'US-LAX-Tri-03', online: true },
    { name: 'US-LAX-AT&T-Home', provider_name: 'AT&T', online: true },
  ]

  const enriched = enrichForwardChains([referenceChain, direct9929, directTri], onlineServers)
  assert.deepEqual(forwardSummary(enriched), { total: 3, ok: 3, warn: 0, down: 0 })
  assert.equal(enriched[1].end_to_end_ms, 3)
  assert.equal(enriched[1].groups[1].servers[0].name, 'US-LAX-AT&T-Home')
  assert.equal(enriched[2].end_to_end_ms, 9)

  // 若入口离线，则保持异常告警
  const withOffline = enrichForwardChains([referenceChain, directTri], [
    ...onlineServers.slice(0, 2),
    { name: 'US-LAX-Tri-03', online: false },
    { name: 'US-LAX-AT&T-Home', provider_name: 'AT&T', online: true },
  ])
  assert.equal(chainStatus(withOffline[1]).status, 'down')
})
