import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const adapterBundle = await build({
  entryPoints: [fileURLToPath(new URL('./adapters.ts', import.meta.url))],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'neutral',
})
const {
  countryCodeToFlag,
  flagToCountryCode,
  normalizeKomariLoadRecords,
  normalizeKomariPingRecords,
  normalizeKomariSnapshot,
  normalizeNezhaV0Snapshot,
  normalizeNezhaV1ServiceHistory,
  normalizeNezhaV1Snapshot,
  normalizeServerStatusSnapshot,
} = await import(`data:text/javascript;base64,${Buffer.from(adapterBundle.outputFiles[0].text).toString('base64')}`)

const workerBundle = await build({
  entryPoints: [fileURLToPath(new URL('./index.ts', import.meta.url))],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'neutral',
})
const { default: worker, ProbeHub } = await import(
  `data:text/javascript;base64,${Buffer.from(workerBundle.outputFiles[0].text).toString('base64')}`
)

const ownPage = { 'Sec-Fetch-Site': 'same-origin' }

function createMockWebSocketResponse(payloadText) {
  const listeners = new Map()
  const ws = {
    accept() {
      queueMicrotask(() => {
        for (const fn of listeners.get('message') || []) {
          fn({ data: payloadText })
        }
      })
    },
    addEventListener(type, fn) {
      const arr = listeners.get(type) || []
      arr.push(fn)
      listeners.set(type, arr)
    },
    send() {},
    close() {},
  }
  return { status: 101, ok: true, webSocket: ws }
}

async function withMockFetchAndCache(handler, run) {
  const calls = []
  const origFetch = globalThis.fetch
  const origCaches = globalThis.caches
  globalThis.fetch = async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init)
    calls.push({ url: req.url, method: req.method, headers: req.headers, req, init })
    return handler(req, init)
  }
  globalThis.caches = {
    default: {
      match: async () => undefined,
      put: async () => {},
    },
  }
  try {
    return await run(calls)
  } finally {
    globalThis.fetch = origFetch
    globalThis.caches = origCaches
  }
}

function makeHubState() {
  const storage = new Map()
  return {
    storage,
    state: {
      storage: {
        get: async (k) => storage.get(k),
        put: async (k, v) => { storage.set(k, structuredClone(v)) },
        getAlarm: async () => 1,
        setAlarm: async () => {},
      },
      blockConcurrencyWhile: (fn) => fn(),
      waitUntil: () => {},
      getWebSockets: () => [],
      getTags: () => [],
    },
  }
}

test('国旗与 ISO 国家码互转', () => {
  assert.equal(countryCodeToFlag('hk'), '🇭🇰')
  assert.equal(countryCodeToFlag('US'), '🇺🇸')
  assert.equal(flagToCountryCode('🇯🇵'), 'JP')
  assert.equal(flagToCountryCode('🇭🇰 香港'), 'HK')
  assert.equal(flagToCountryCode('sg'), 'SG')
})

test('Komari 适配器：节点过滤、排序、资源映射、计费周期与流量模式', () => {
  const payload = normalizeKomariSnapshot(
    [
      {
        uuid: 'u-us',
        name: 'LA CN2 GIA',
        region: 'US',
        cpu_name: 'AMD EPYC 7763',
        cpu_cores: 2,
        mem_total: 2 * 1024 ** 3,
        disk_total: 40 * 1024 ** 3,
        os: 'Debian 12',
        kernel_version: '6.1.0',
        arch: 'amd64',
        price: 36,
        billing_cycle: 365,
        currency: '$',
        expired_at: '2027-06-01T00:00:00Z',
        traffic_limit: 1024 ** 4,
        traffic_limit_type: 'up',
        weight: 2,
      },
      {
        uuid: 'u-hk',
        name: 'HK Edge',
        region: '🇭🇰',
        cpu_cores: 4,
        mem_total: 4 * 1024 ** 3,
        disk_total: 80 * 1024 ** 3,
        price: 0,
        billing_cycle: 0,
        weight: 1,
      },
      {
        uuid: 'u-hidden',
        name: 'Secret Node',
        hidden: true,
        weight: 0,
      },
    ],
    {
      'u-hk': {
        online: true,
        cpu: 18.46,
        ram: 1024 ** 3,
        disk: 20 * 1024 ** 3,
        net_in: 500_000,
        net_out: 1_200_000,
        net_total_up: 90_000_000_000,
        net_total_down: 40_000_000_000,
        connections: 120,
        connections_udp: 15,
        load: 0.42,
        load5: 0.35,
        load15: 0.28,
        uptime: 86400,
      },
      'u-us': {
        online: false,
        updated_at: '2026-11-30T10:00:00Z',
      },
    },
    { site_name: 'Demo Komari', ping_record_preserve_time: 72 },
  )

  assert.equal(payload.title, 'Demo Komari')
  assert.equal(payload.history_days, 3)
  assert.equal(payload.appearance?.theme, 'backbone')
  assert.equal(payload.servers.length, 2)

  const [hk, us] = payload.servers
  assert.equal(hk.name, 'HK Edge')
  assert.equal(hk.region_country, 'HK')
  assert.equal(hk.region, '🇭🇰')
  assert.equal(hk.online, true)
  assert.equal(hk.cpu_pct, 18.5)
  assert.equal(hk.upload_speed, 1_200_000)
  assert.equal(hk.download_speed, 500_000)
  assert.equal(hk.loadavg, '0.42 0.35 0.28')
  assert.equal(hk.renewal_cycle, undefined)
  assert.equal(hk.renewal_price, undefined)

  assert.equal(us.name, 'LA CN2 GIA')
  assert.equal(us.region_country, 'US')
  assert.equal(us.region, '🇺🇸')
  assert.equal(us.online, false)
  assert.equal(us.last_seen, '2026-11-30T10:00:00Z')
  assert.equal(us.renewal_cycle, 'year')
  assert.equal(us.renewal_currency, 'USD')
  assert.equal(us.renewal_price, 36)
  assert.equal(us.traffic_stats_mode, 'upload')
})

test('Komari 适配器：延迟分桶与系统负载历史转换', () => {
  const now = 1_760_000_000
  const ping = normalizeKomariPingRecords(
    {
      tasks: [
        { id: 1, name: '上海电信' },
        { id: 2, name: '广东移动' },
      ],
      records: [
        { task_id: 1, time: now - 600, value: 32.4 },
        { task_id: 1, time: now - 300, value: -1 },
        { task_id: 1, time: now - 60, value: 36.2 },
        { task_id: 2, time: now - 120, value: 44.0 },
      ],
    },
    '1h',
    now,
  )
  assert.equal(ping.success, true)
  assert.equal(ping.all_series.length, 2)
  const ct = ping.all_series.find((s) => s.key === 'komari-task-1')
  assert.equal(ct.isp, 'telecom')
  assert.equal(ct.current_ms, 36.2)
  assert.ok(ct.loss_pct > 30 && ct.loss_pct < 35)

  const sys = normalizeKomariLoadRecords(
    [{ time: now - 60, cpu: 25.5, ram: 512, ram_total: 1024, net_in: 100, net_out: 200, connections: 42, connections_udp: 7 }],
    '1h',
    now,
  )
  assert.equal(sys.success, true)
  assert.deepEqual(sys.series.cpu_pct, [{ t: now - 60, value: 25.5 }])
  assert.deepEqual(sys.series.tcp_connections, [{ t: now - 60, value: 42 }])
})

test('哪吒 v1 适配器：WS 快照、public_note 账单/线路/流量解析与服务监控历史', () => {
  const nowSec = 1_760_000_000
  const payload = normalizeNezhaV1Snapshot(
    {
      now: nowSec * 1000,
      servers: [
        {
          id: 2,
          name: 'TYO-Opt',
          country_code: 'jp',
          display_index: 10,
          last_active: new Date((nowSec - 5) * 1000).toISOString(),
          public_note: JSON.stringify({
            billingDataMod: { endDate: '2027-01-15 00:00:00+08:00', amount: '€12.50', cycle: '年' },
            planDataMod: { trafficVol: '2TB/月', trafficType: '2', networkRoute: 'CN2 GIA, 9929, CMIN2' },
          }),
          host: {
            platform: 'ubuntu',
            platform_version: '24.04',
            cpu: ['Intel Xeon Platinum (4 Virtual Core)'],
            mem_total: 4 * 1024 ** 3,
            disk_total: 50 * 1024 ** 3,
            arch: 'x86_64',
          },
          state: {
            cpu: 12.34,
            mem_used: 1024 ** 3,
            disk_used: 10 * 1024 ** 3,
            net_in_speed: 100_000,
            net_out_speed: 200_000,
            net_in_transfer: 500_000_000,
            net_out_transfer: 800_000_000,
            uptime: 36000,
            load_1: 0.2,
            load_5: 0.15,
            load_15: 0.1,
            tcp_conn_count: 88,
            udp_conn_count: 12,
          },
        },
        {
          id: 1,
          name: 'SG-Offline',
          country_code: 'sg',
          display_index: 1,
          last_active: nowSec - 300,
          state: { uptime: 100 },
        },
      ],
    },
    'My Nezha',
  )

  assert.equal(payload.title, 'My Nezha')
  assert.equal(payload.servers.length, 2)
  const [tyo, sg] = payload.servers
  assert.equal(tyo.name, 'TYO-Opt')
  assert.equal(tyo.online, true)
  assert.equal(tyo.region_country, 'JP')
  assert.equal(tyo.region, '🇯🇵')
  assert.equal(tyo.cpu_cores, 4)
  assert.equal(tyo.renewal_currency, 'EUR')
  assert.equal(tyo.renewal_price, 12.5)
  assert.equal(tyo.renewal_cycle, 'year')
  assert.equal(tyo.traffic_limit, 2 * 1024 ** 4)
  assert.equal(tyo.traffic_stats_mode, 'both')
  assert.deepEqual(tyo.return_routes, [
    { carrier: 'telecom', route_type: 'CN2 GIA' },
    { carrier: 'unicom', route_type: '9929' },
    { carrier: 'mobile', route_type: 'CMIN2' },
  ])
  assert.equal(sg.online, false)

  const hist = normalizeNezhaV1ServiceHistory(
    [{ monitor_id: 7, monitor_name: '江苏联通', created_at: [(nowSec - 120) * 1000, (nowSec - 60) * 1000], avg_delay: [52.1, 49.8] }],
    '1h',
    nowSec,
  )
  assert.equal(hist.all_series.length, 1)
  assert.equal(hist.all_series[0].isp, 'unicom')
  assert.equal(hist.all_series[0].current_ms, 49.8)
})

test('哪吒 v0 适配器：标准 PascalCase 字段映射', () => {
  const nowSec = 1_760_000_000
  const payload = normalizeNezhaV0Snapshot(
    {
      result: [
        {
          id: 5,
          name: 'DE-Edge',
          last_active: nowSec - 10,
          host: { Platform: 'debian', PlatformVersion: '12', CountryCode: 'de', CPU: ['AMD EPYC (2)'], MemTotal: 2e9, DiskTotal: 20e9 },
          status: { CPU: 9.8, MemUsed: 5e8, DiskUsed: 4e9, NetInSpeed: 1000, NetOutSpeed: 2000, Uptime: 7200, Load1: 0.1, Load5: 0.2, Load15: 0.3 },
        },
      ],
    },
    nowSec,
  )
  assert.equal(payload.servers.length, 1)
  assert.equal(payload.servers[0].region_country, 'DE')
  assert.equal(payload.servers[0].region, '🇩🇪')
  assert.equal(payload.servers[0].cpu_cores, 2)
  assert.equal(payload.servers[0].online, true)
})

test('ServerStatus-Rust 适配器：KiB/MiB 换算、字符串 uptime 与三网延迟丢包', () => {
  const payload = normalizeServerStatusSnapshot({
    servers: [
      {
        name: 's1',
        alias: 'HK-BGP',
        location: 'HK',
        online4: true,
        online6: false,
        uptime: '12 days, 04:30:10',
        load_1: 0.5,
        load_5: 0.4,
        load_15: 0.3,
        cpu: 22.3,
        memory_total: 2097152,
        memory_used: 524288,
        hdd_total: 40960,
        hdd_used: 10240,
        network_rx: 300_000,
        network_tx: 450_000,
        network_in: 12_000_000,
        network_out: 34_000_000,
        time_189: 38.6,
        ping_189: 0.5,
        time_10010: 42.1,
        ping_10010: 0,
        time_10086: 35.9,
        ping_10086: 1.2,
        tcp_count: 64,
        udp_count: 8,
      },
    ],
  })

  assert.equal(payload.tri_isp?.enabled, true)
  assert.equal(payload.servers.length, 1)
  const s = payload.servers[0]
  assert.equal(s.name, 'HK-BGP')
  assert.equal(s.region_country, 'HK')
  assert.equal(s.region, '🇭🇰')
  assert.equal(s.mem_total, 2097152 * 1024)
  assert.equal(s.disk_total, 40960 * 1024 * 1024)
  assert.equal(s.uptime, 12 * 86400 + 4 * 3600 + 30 * 60 + 10)
  assert.equal(s.ping?.length, 3)
  assert.equal(s.ping?.[0].isp, 'telecom')
  assert.equal(s.ping?.[0].current_ms, 38.6)
  assert.equal(s.ping?.[0].loss_pct, 0.5)
})

test('Worker 端到端集成：ServerStatus 免令牌运行 ProbeHub、/api/probe、/api/forward 与非 MMWX 路由隔离', async () => {
  const ssrEnv = {
    PROBE_BACKEND: 'serverstatus',
    PROBE_ORIGIN: 'https://status.example.test',
    MMWX_ORIGIN: '待填写',
    PROBE_TOKEN: '待填写',
  }
  const baseHub = makeHubState()
  const hub = new ProbeHub(baseHub.state, ssrEnv)
  const envWithHub = { ...ssrEnv, PROBE_HUB: { getByName: () => hub } }

  await withMockFetchAndCache(
    (req) => {
      assert.equal(req.url, 'https://status.example.test/json/stats.json')
      return Response.json({
        servers: [{ name: 'tokyo', alias: 'JP-Edge', location: 'JP', online4: true, cpu: 15, time_189: 55, ping_189: 0 }],
      })
    },
    async (calls) => {
      const probeRes = await worker.fetch(new Request('https://probe.test/api/probe', { headers: ownPage }), envWithHub, { waitUntil() {} })
      assert.equal(probeRes.status, 200)
      const data = await probeRes.json()
      assert.equal(data.servers[0].name, 'JP-Edge')
      assert.equal(data.servers[0].region_country, 'JP')
      assert.equal(data.servers[0].ping[0].current_ms, 55)
      assert.equal(calls.length, 1)

      const fwd = await worker.fetch(new Request('https://probe.test/api/forward', { headers: ownPage }), envWithHub, { waitUntil() {} })
      assert.equal(fwd.status, 200)
      assert.deepEqual(await fwd.json(), { chains: [] })

      const login = await worker.fetch(new Request('https://probe.test/login'), envWithHub, { waitUntil() {} })
      assert.equal(login.status, 302)
      assert.equal(login.headers.get('Location'), 'https://probe.test/')

      const passkey = await worker.fetch(new Request('https://probe.test/api/login/passkey/begin', { method: 'POST' }), envWithHub, { waitUntil() {} })
      assert.equal(passkey.status, 404)

      const logo = await worker.fetch(new Request('https://probe.test/api/provider-logo/1.abcdef12.png'), envWithHub, { waitUntil() {} })
      assert.equal(logo.status, 404)
    },
  )
})

test('Worker 端到端集成：Komari RPC2 快照与 ping/system 历史接口', async () => {
  const komariEnv = {
    PROBE_BACKEND: 'komari',
    PROBE_ORIGIN: 'https://komari.example.test',
  }

  await withMockFetchAndCache(
    async (req) => {
      const u = new URL(req.url)
      if (u.pathname === '/api/rpc2') {
        const body = await req.json()
        if (body.method === 'common:getNodes') {
          return Response.json({ jsonrpc: '2.0', id: 1, result: [{ uuid: 'k-1', name: 'SG-Komari', region: '🇸🇬', weight: 1 }] })
        }
        if (body.method === 'common:getNodesLatestStatus') {
          return Response.json({ jsonrpc: '2.0', id: 1, result: { 'k-1': { online: true, cpu: 11.2, uptime: 5000 } } })
        }
      }
      if (u.pathname === '/api/public') {
        return Response.json({ data: { site_name: 'Komari Lab' } })
      }
      if (u.pathname === '/api/records/ping') {
        assert.equal(u.searchParams.get('uuid'), 'k-1')
        return Response.json({
          data: {
            tasks: [{ id: 3, name: '深圳电信' }],
            records: [{ task_id: 3, time: Math.floor(Date.now() / 1000) - 60, value: 29.5 }],
          },
        })
      }
      if (u.pathname === '/api/records/load') {
        return Response.json({
          data: { records: [{ time: Math.floor(Date.now() / 1000) - 60, cpu: 19.4, connections: 51 }] },
        })
      }
      return new Response('not found', { status: 404 })
    },
    async () => {
      // 无 PROBE_HUB 时走直连适配器回落路径
      const probeRes = await worker.fetch(new Request('https://probe.test/api/probe', { headers: ownPage }), komariEnv, { waitUntil() {} })
      assert.equal(probeRes.status, 200)
      const payload = await probeRes.json()
      assert.equal(payload.title, 'Komari Lab')
      assert.equal(payload.servers[0].name, 'SG-Komari')

      const pingRes = await worker.fetch(
        new Request('https://probe.test/api/series?server=0&range=24h&all=1', { headers: ownPage }),
        komariEnv,
        { waitUntil() {} },
      )
      assert.equal(pingRes.status, 200)
      const pingJson = await pingRes.json()
      assert.equal(pingJson.all_series[0].isp, 'telecom')
      assert.equal(pingJson.all_series[0].current_ms, 29.5)

      const sysRes = await worker.fetch(
        new Request('https://probe.test/api/series?server=0&range=24h&metric=system', { headers: ownPage }),
        komariEnv,
        { waitUntil() {} },
      )
      assert.equal(sysRes.status, 200)
      const sysJson = await sysRes.json()
      assert.equal(sysJson.series.cpu_pct[0].value, 19.4)
    },
  )
})

test('Worker 端到端集成：哪吒 v1 WS 快照 + /api/v1/service/{id} 延迟曲线', async () => {
  const nezhaEnv = {
    PROBE_BACKEND: 'nezha',
    PROBE_ORIGIN: 'https://nezha.example.test',
  }
  const nowSec = Math.floor(Date.now() / 1000)

  await withMockFetchAndCache(
    (req) => {
      const u = new URL(req.url)
      if (u.pathname === '/api/v1/ws/server') {
        assert.equal(req.headers.get('Upgrade'), 'websocket')
        return createMockWebSocketResponse(
          JSON.stringify({
            now: nowSec * 1000,
            servers: [
              { id: 42, name: 'HK-Nezha', country_code: 'hk', last_active: nowSec - 5, state: { uptime: 9999, cpu: 7.5 } },
            ],
          }),
        )
      }
      if (u.pathname === '/api/v1/setting') {
        return Response.json({ data: { site_name: 'Nezha Fleet' } })
      }
      if (u.pathname === '/api/v1/service/42') {
        return Response.json({
          data: [{ monitor_id: 9, monitor_name: '北京移动', created_at: [(nowSec - 60) * 1000], avg_delay: [41.3] }],
        })
      }
      return new Response('not found', { status: 404 })
    },
    async () => {
      const res = await worker.fetch(new Request('https://probe.test/api/probe', { headers: ownPage }), nezhaEnv, { waitUntil() {} })
      assert.equal(res.status, 200)
      const data = await res.json()
      assert.equal(data.title, 'Nezha Fleet')
      assert.equal(data.servers[0].name, 'HK-Nezha')

      const seriesRes = await worker.fetch(
        new Request('https://probe.test/api/series?server=0&range=24h&all=1', { headers: ownPage }),
        nezhaEnv,
        { waitUntil() {} },
      )
      assert.equal(seriesRes.status, 200)
      const series = await seriesRes.json()
      assert.equal(series.all_series[0].isp, 'mobile')
      assert.equal(series.all_series[0].current_ms, 41.3)
    },
  )
})

test('Worker 端到端集成：哪吒 v0 要求 PROBE_TOKEN 并以原始 Authorization 发送', async () => {
  const missingRes = await worker.fetch(
    new Request('https://probe.test/api/probe', { headers: ownPage }),
    { PROBE_BACKEND: 'nezha-v0', PROBE_ORIGIN: 'https://v0.example.test' },
    { waitUntil() {} },
  )
  assert.equal(missingRes.status, 503)
  assert.equal(missingRes.headers.get('X-Probe-Setup'), 'PROBE_TOKEN')

  await withMockFetchAndCache(
    (req) => {
      assert.equal(req.url, 'https://v0.example.test/api/v1/server/details')
      assert.equal(req.headers.get('Authorization'), 'secret-v0-token')
      return Response.json({
        result: [{ id: 1, name: 'V0-Node', last_active: Math.floor(Date.now() / 1000), host: { CountryCode: 'us' }, status: { Uptime: 500, CPU: 8 } }],
      })
    },
    async () => {
      const okRes = await worker.fetch(
        new Request('https://probe.test/api/probe', { headers: ownPage }),
        { PROBE_BACKEND: 'nezha-v0', PROBE_ORIGIN: 'https://v0.example.test', PROBE_TOKEN: 'secret-v0-token' },
        { waitUntil() {} },
      )
      assert.equal(okRes.status, 200)
      const data = await okRes.json()
      assert.equal(data.servers[0].name, 'V0-Node')
      assert.equal(data.servers[0].region_country, 'US')
    },
  )
})
