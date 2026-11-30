import type { ProbeBucket, ProbePayload, ProbePingSeries, ProbeReturnRoute, ProbeServer } from '../src/types'
import { parseProbeBackend, resolveProbeOrigin, type ProbeBackend } from '../src/probe-setup'

export interface AdapterEnv {
  PROBE_BACKEND?: string
  PROBE_ORIGIN?: string
  MMWX_ORIGIN?: string
  PROBE_TOKEN?: string
}

export interface AdapterSeriesResult {
  success: boolean
  generated_at: number
  bucket_sec: number
  all_series?: ProbePingSeries[]
  series?: Record<string, Array<{ t: number; value: number | null }>>
}

const SITE_META_CACHE_TTL_MS = 5 * 60 * 1000
const siteMetaCache = new Map<string, { at: number; value: Record<string, unknown> | null }>()

async function cachedSiteMeta(
  cacheKey: string,
  loader: () => Promise<Record<string, unknown> | null>,
): Promise<Record<string, unknown> | null> {
  const now = Date.now()
  const hit = siteMetaCache.get(cacheKey)
  if (hit && now - hit.at < SITE_META_CACHE_TTL_MS) return hit.value
  const value = await loader()
  siteMetaCache.set(cacheKey, { at: now, value })
  return value
}

const RANGE_SPECS: Record<string, { hours: number; bucketSec: number }> = {
  '1h': { hours: 1, bucketSec: 300 },
  '6h': { hours: 6, bucketSec: 600 },
  '24h': { hours: 24, bucketSec: 1800 },
  '3d': { hours: 72, bucketSec: 3600 },
  '7d': { hours: 168, bucketSec: 7200 },
}

export function countryCodeToFlag(code?: string): string {
  const c = (code || '').trim().toUpperCase()
  if (!/^[A-Z]{2}$/.test(c)) return ''
  return String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65, 0x1f1e6 + c.charCodeAt(1) - 65)
}

export function flagToCountryCode(flag?: string): string | undefined {
  if (!flag) return undefined
  const cps = Array.from(flag.trim()).map((ch) => ch.codePointAt(0) ?? 0)
  for (let i = 0; i < cps.length - 1; i++) {
    const a = cps[i]
    const b = cps[i + 1]
    if (a >= 0x1f1e6 && a <= 0x1f1ff && b >= 0x1f1e6 && b <= 0x1f1ff) {
      return String.fromCharCode(65 + (a - 0x1f1e6), 65 + (b - 0x1f1e6))
    }
  }
  const iso = flag.trim().toUpperCase()
  return /^[A-Z]{2}$/.test(iso) ? iso : undefined
}

function inferPingIsp(label: string): string | undefined {
  const s = label.toLowerCase()
  if (/电信|telecom|189|ct\b|cn2/.test(s)) return 'telecom'
  if (/联通|unicom|10010|cu\b|9929|4837/.test(s)) return 'unicom'
  if (/移动|mobile|10086|cm\b|cmi/.test(s)) return 'mobile'
  return undefined
}

function normalizeBillingCycle(daysRaw?: number | string): ProbeServer['renewal_cycle'] {
  if (typeof daysRaw === 'string') {
    const s = daysRaw.trim().toLowerCase()
    if (s === 'month' || s === 'monthly' || s === '月') return 'month'
    if (s === 'quarter' || s === 'quarterly' || s === '季') return 'quarter'
    if (s === 'half_year' || s === 'semiannually' || s === '半年') return 'half_year'
    if (s === 'year' || s === 'yearly' || s === 'annual' || s === '年') return 'year'
    if (s === 'two_year' || s === 'biennially' || s === '两年') return 'two_year'
    if (s === 'three_year' || s === 'triennially' || s === '三年') return 'three_year'
    if (s === 'five_year' || s === '五年') return 'five_year'
    if (s === 'permanent' || s === '永久') return 'permanent'
  }
  const days = Number(daysRaw)
  if (!Number.isFinite(days) || days === 0) return undefined
  if (days < 0) return 'permanent'
  if (days <= 35) return 'month'
  if (days <= 100) return 'quarter'
  if (days <= 200) return 'half_year'
  if (days <= 400) return 'year'
  if (days <= 800) return 'two_year'
  if (days <= 1200) return 'three_year'
  return 'five_year'
}

function normalizeCurrency(raw?: string): string | undefined {
  if (!raw) return undefined
  const s = raw.trim()
  if (s === '$' || /^usd$/i.test(s)) return 'USD'
  if (s === '¥' || s === '￥' || /^cny|rmb$/i.test(s)) return 'CNY'
  if (s === '€' || /^eur$/i.test(s)) return 'EUR'
  if (s === '£' || /^gbp$/i.test(s)) return 'GBP'
  return s.toUpperCase()
}

function parseTimestampSec(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value > 1e12 ? Math.floor(value / 1000) : Math.floor(value)
  }
  if (typeof value === 'string' && value.trim()) {
    const num = Number(value)
    if (Number.isFinite(num) && num > 0) return num > 1e12 ? Math.floor(num / 1000) : Math.floor(num)
    const ms = Date.parse(value)
    if (Number.isFinite(ms)) return Math.floor(ms / 1000)
  }
  return null
}

function parseUptimeSeconds(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return Math.floor(value)
  if (typeof value !== 'string') return undefined
  const s = value.trim()
  if (!s) return undefined
  if (/^\d+$/.test(s)) return Number(s)
  let total = 0
  const days = /(\d+)\s*(?:days?|天|d)/i.exec(s)
  if (days) total += Number(days[1]) * 86400
  const hms = /(\d+):(\d+):(\d+)/.exec(s)
  if (hms) total += Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3])
  return total > 0 ? total : undefined
}

function parseCpuCoresFromModel(model?: string): number | undefined {
  if (!model) return undefined
  const paren = /\((\d+)\)/.exec(model)
  if (paren) return Number(paren[1])
  const vcore = /(\d+)\s*(?:Virtual|v?Core|CPU)/i.exec(model)
  if (vcore) return Number(vcore[1])
  return undefined
}

function bucketPingSamples(
  samples: Array<{ tsSec: number; ms: number }>,
  nowSec: number,
  hours: number,
  bucketSec: number,
): { buckets: ProbeBucket[]; currentMs: number; lossPct: number } {
  const count = Math.max(6, Math.round((hours * 3600) / bucketSec))
  const endTs = nowSec - (nowSec % bucketSec)
  const startTs = endTs - (count - 1) * bucketSec

  const sumMs = new Array<number>(count).fill(0)
  const okCnt = new Array<number>(count).fill(0)
  const failCnt = new Array<number>(count).fill(0)
  let lastValidMs = 0
  let lastValidTs = 0
  let totalOk = 0
  let totalFail = 0

  for (const s of samples) {
    if (s.tsSec < startTs - bucketSec || s.tsSec > endTs + bucketSec) continue
    const idx = Math.min(count - 1, Math.max(0, Math.floor((s.tsSec - startTs) / bucketSec)))
    if (Number.isFinite(s.ms) && s.ms > 0) {
      sumMs[idx] += s.ms
      okCnt[idx]++
      totalOk++
      if (s.tsSec >= lastValidTs) {
        lastValidTs = s.tsSec
        lastValidMs = s.ms
      }
    } else {
      failCnt[idx]++
      totalFail++
    }
  }

  const buckets: ProbeBucket[] = Array.from({ length: count }, (_, i) => {
    const ok = okCnt[i]
    const fail = failCnt[i]
    const tot = ok + fail
    if (tot === 0) return { ms: 0, loss: 0 }
    return {
      ms: ok > 0 ? Math.round((sumMs[i] / ok) * 10) / 10 : 0,
      loss: Math.round((fail / tot) * 1000) / 10,
    }
  })

  const totalSamples = totalOk + totalFail
  return {
    buckets,
    currentMs: Math.round(lastValidMs * 10) / 10,
    lossPct: totalSamples > 0 ? Math.round((totalFail / totalSamples) * 1000) / 10 : 0,
  }
}

function buildAuthHeaders(env: AdapterEnv, mode: 'bearer' | 'raw' = 'bearer'): Headers {
  const headers = new Headers({ Accept: 'application/json' })
  const tok = env.PROBE_TOKEN?.trim()
  if (tok && tok !== '待填写') {
    headers.set('Authorization', mode === 'bearer' ? `Bearer ${tok}` : tok)
  }
  return headers
}

function joinOrigin(base: string, pathname: string, search = ''): string {
  const u = new URL(base)
  const basePath = u.pathname.replace(/\/+$/, '')
  u.pathname = `${basePath}${pathname.startsWith('/') ? pathname : `/${pathname}`}`
  u.search = search
  return u.toString()
}

// ============================================================================
// 1. KOMARI MONITOR ADAPTER
// ============================================================================

interface KomariRawNode {
  uuid?: string
  name?: string
  os?: string
  cpu_name?: string
  cpu_model?: string
  cpu_cores?: number
  cpu_threads?: number
  kernel_version?: string
  kernel?: string
  arch?: string
  mem_total?: number
  disk_total?: number
  region?: string
  region_country?: string
  region_name?: string
  region_city?: string
  flag?: string
  expired_at?: string
  price?: number
  billing_cycle?: number | string
  currency?: string
  traffic_limit?: number
  traffic_limit_type?: string
  provider?: string
  provider_url?: string
  hidden?: boolean
  weight?: number
  return_routes?: ProbeReturnRoute[]
}

interface KomariStatusItem {
  online?: boolean
  cpu?: number | { usage?: number }
  ram?: number | { used?: number; total?: number }
  memory?: number
  mem_used?: number
  ram_used?: number
  ram_total?: number
  disk?: number | { used?: number; total?: number }
  disk_used?: number
  disk_total?: number
  net_in?: number
  net_out?: number
  net_total_up?: number
  net_total_down?: number
  network?: { up?: number; down?: number; totalUp?: number; totalDown?: number }
  connections?: number | { tcp?: number; udp?: number }
  connections_udp?: number
  tcp?: number
  udp?: number
  load?: number | { load1?: number; load5?: number; load15?: number }
  load1?: number
  load5?: number
  load15?: number
  uptime?: number
  updated_at?: string
}

export function normalizeKomariSnapshot(
  nodesInput: KomariRawNode[] | Record<string, KomariRawNode>,
  statusMap: Record<string, KomariStatusItem> = {},
  siteMeta?: { site_name?: string; sitename?: string; ping_record_preserve_time?: number },
): ProbePayload {
  const rawList: KomariRawNode[] = Array.isArray(nodesInput)
    ? nodesInput
    : Object.entries(nodesInput || {}).map(([uuid, n]) => ({ ...n, uuid: n.uuid || uuid }))

  const visible = rawList
    .filter((n) => !n.hidden)
    .sort((a, b) => (a.weight ?? 0) - (b.weight ?? 0))

  const servers: ProbeServer[] = visible.map((node, index) => {
    const st = (node.uuid ? statusMap[node.uuid] : undefined) || {}
    const cpuPct = typeof st.cpu === 'number' ? st.cpu : st.cpu?.usage
    const memTotal =
      (typeof st.ram === 'object' ? st.ram?.total : undefined) ??
      st.ram_total ??
      node.mem_total
    let memUsed =
      (typeof st.ram === 'object' ? st.ram?.used : typeof st.ram === 'number' ? st.ram : undefined) ??
      st.ram_used ??
      st.mem_used
    if (memUsed === undefined && typeof st.memory === 'number') {
      memUsed = st.memory <= 100 && memTotal ? Math.round((st.memory / 100) * memTotal) : st.memory
    }
    const diskTotal =
      (typeof st.disk === 'object' ? st.disk?.total : undefined) ??
      st.disk_total ??
      node.disk_total
    let diskUsed =
      (typeof st.disk === 'object' ? st.disk?.used : undefined) ??
      st.disk_used
    if (diskUsed === undefined && typeof st.disk === 'number') {
      diskUsed = st.disk <= 100 && diskTotal ? Math.round((st.disk / 100) * diskTotal) : st.disk
    }

    const upSpeed = st.network?.up ?? st.net_out ?? 0
    const downSpeed = st.network?.down ?? st.net_in ?? 0
    const cumUp = st.network?.totalUp ?? st.net_total_up
    const cumDown = st.network?.totalDown ?? st.net_total_down
    const tcpConn = typeof st.connections === 'object' ? st.connections?.tcp : st.tcp ?? st.connections
    const udpConn = typeof st.connections === 'object' ? st.connections?.udp : st.udp ?? st.connections_udp
    const l1 = typeof st.load === 'object' ? st.load?.load1 : st.load1 ?? st.load
    const l5 = typeof st.load === 'object' ? st.load?.load5 : st.load5
    const l15 = typeof st.load === 'object' ? st.load?.load15 : st.load15
    const loadavg =
      l1 !== undefined
        ? [l1, l5 ?? l1, l15 ?? l1].map((v) => Number(v).toFixed(2)).join(' ')
        : undefined

    const cc = node.region_country?.toUpperCase() || flagToCountryCode(node.region || node.flag)
    const rawRegion = (node.region || '').trim()
    const region = rawRegion && !/^[A-Za-z]{2}$/.test(rawRegion)
      ? rawRegion
      : (cc ? countryCodeToFlag(cc) : undefined)
    const hasRecentStatus = Object.keys(st).length > 0
    const online =
      typeof st.online === 'boolean'
        ? st.online
        : hasRecentStatus && ((st.uptime ?? 0) > 0 || cpuPct !== undefined)
    const renewalCycle = normalizeBillingCycle(node.billing_cycle)
    const limitType = (node.traffic_limit_type || '').trim().toLowerCase()
    const trafficStatsMode: ProbeServer['traffic_stats_mode'] =
      limitType === 'up' || limitType === 'upload' ? 'upload'
      : limitType === 'down' || limitType === 'download' ? 'download'
      : limitType === 'max' ? 'max'
      : 'both'

    return {
      name: node.name || `Node ${index + 1}`,
      region,
      region_country: cc,
      region_name: node.region_name,
      region_city: node.region_city,
      online,
      last_seen: !online ? st.updated_at : undefined,
      upload_speed: online ? upSpeed : 0,
      download_speed: online ? downSpeed : 0,
      cumulative_up: cumUp,
      cumulative_down: cumDown,
      traffic_limit: node.traffic_limit && node.traffic_limit > 0 ? node.traffic_limit : undefined,
      traffic_stats_mode: trafficStatsMode,
      cpu_pct: cpuPct !== undefined ? Math.round(cpuPct * 10) / 10 : undefined,
      loadavg,
      mem_used: memUsed,
      mem_total: memTotal,
      disk_used: diskUsed,
      disk_total: diskTotal,
      uptime: st.uptime,
      cpu_model: node.cpu_name || node.cpu_model,
      cpu_cores: node.cpu_cores,
      cpu_threads: node.cpu_threads,
      os: node.os,
      kernel: node.kernel_version || node.kernel,
      arch: node.arch,
      tcp_connections: tcpConn,
      udp_connections: udpConn,
      expires_at: node.expired_at || undefined,
      renewal_price:
        typeof node.price === 'number' && (node.price > 0 || (node.price === 0 && renewalCycle !== undefined))
          ? node.price
          : undefined,
      renewal_cycle: renewalCycle,
      renewal_currency: normalizeCurrency(node.currency),
      provider_name: node.provider,
      provider_url: node.provider_url,
      return_routes: node.return_routes,
    }
  })

  const preserveHours = siteMeta?.ping_record_preserve_time
  const historyDays =
    typeof preserveHours === 'number' && preserveHours > 0
      ? Math.min(7, Math.max(1, Math.round(preserveHours / 24)))
      : 3

  return {
    enabled: true,
    block_login: true,
    show_name: true,
    show_globe: true,
    show_forward: false,
    history_days: historyDays,
    title: siteMeta?.site_name || siteMeta?.sitename || 'Backbone Probe',
    appearance: { theme: 'backbone', color_mode: 'dark' },
    servers,
  }
}

async function komariRpc<T>(origin: string, method: string, params: Record<string, unknown>, env: AdapterEnv): Promise<T | null> {
  const headers = buildAuthHeaders(env, 'bearer')
  headers.set('Content-Type', 'application/json')
  try {
    const res = await fetch(joinOrigin(origin, '/api/rpc2'), {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 }),
    })
    if (!res.ok) return null
    const body = (await res.json()) as { result?: T; error?: unknown }
    if (body.error || body.result === undefined) return null
    return body.result
  } catch {
    return null
  }
}

async function readKomariClientsWsStatus(origin: string, env: AdapterEnv): Promise<Record<string, KomariStatusItem> | null> {
  try {
    const headers = buildAuthHeaders(env, 'bearer')
    headers.set('Upgrade', 'websocket')
    const res = await fetch(joinOrigin(origin, '/api/clients'), { headers })
    const ws = res.webSocket
    if (!ws) return null
    ws.accept()
    return await new Promise<Record<string, KomariStatusItem> | null>((resolve) => {
      const tid = setTimeout(() => {
        try { ws.close(1000, 'timeout') } catch { /* ignore */ }
        resolve(null)
      }, 5000)
      ws.addEventListener('message', (event: MessageEvent) => {
        clearTimeout(tid)
        try {
          const text = typeof event.data === 'string' ? event.data : new TextDecoder().decode(event.data as ArrayBuffer)
          const parsed = JSON.parse(text) as {
            data?: { online?: string[]; data?: Record<string, KomariStatusItem> }
          }
          const onlineSet = new Set(parsed.data?.online || [])
          const rawMap = parsed.data?.data || {}
          const merged: Record<string, KomariStatusItem> = {}
          for (const [uuid, item] of Object.entries(rawMap)) {
            merged[uuid] = { ...item, online: item.online ?? onlineSet.has(uuid) }
          }
          for (const uuid of onlineSet) {
            if (!merged[uuid]) merged[uuid] = { online: true }
          }
          try { ws.close(1000, 'done') } catch { /* ignore */ }
          resolve(merged)
        } catch {
          try { ws.close(1011, 'parse error') } catch { /* ignore */ }
          resolve(null)
        }
      })
      ws.addEventListener('error', () => {
        clearTimeout(tid)
        resolve(null)
      })
      try {
        ws.send('get')
      } catch {
        clearTimeout(tid)
        resolve(null)
      }
    })
  } catch {
    return null
  }
}

async function fetchKomariNodesAndStatus(
  origin: string,
  env: AdapterEnv,
): Promise<{
  nodes: KomariRawNode[]
  status: Record<string, KomariStatusItem>
  meta?: { site_name?: string; sitename?: string; ping_record_preserve_time?: number }
}> {
  const headers = buildAuthHeaders(env, 'bearer')
  const [rpcNodes, rpcStatus, pubMeta] = await Promise.all([
    komariRpc<KomariRawNode[] | Record<string, KomariRawNode>>(origin, 'common:getNodes', {}, env),
    komariRpc<Record<string, KomariStatusItem>>(origin, 'common:getNodesLatestStatus', {}, env),
    cachedSiteMeta(`komari:${origin}`, () =>
      fetch(joinOrigin(origin, '/api/public'), { headers })
        .then((r) => (r.ok ? (r.json() as Promise<{ data?: Record<string, unknown> } & Record<string, unknown>>) : null))
        .then((d) => (d?.data && typeof d.data === 'object' ? d.data : d))
        .catch(() => null),
    ),
  ])

  let nodesList: KomariRawNode[] = []
  if (rpcNodes) {
    nodesList = Array.isArray(rpcNodes)
      ? rpcNodes
      : Object.entries(rpcNodes).map(([uuid, n]) => ({ ...n, uuid: n.uuid || uuid }))
  } else {
    const restRes = await fetch(joinOrigin(origin, '/api/nodes'), { headers })
    if (!restRes.ok) throw new Error(`Komari /api/nodes returned ${restRes.status}`)
    const restJson = (await restRes.json()) as { data?: KomariRawNode[] } | KomariRawNode[]
    nodesList = Array.isArray(restJson) ? restJson : Array.isArray(restJson.data) ? restJson.data : []
  }

  let statusMap = rpcStatus
  if (!statusMap) {
    statusMap = (await readKomariClientsWsStatus(origin, env)) || {}
  }

  return {
    nodes: nodesList,
    status: statusMap,
    meta: pubMeta as { site_name?: string; sitename?: string; ping_record_preserve_time?: number } | undefined,
  }
}

export function normalizeKomariPingRecords(
  rawData: {
    tasks?: Array<{ id: number; name?: string }>
    records?: Array<{ task_id?: number; time?: string | number; value?: number; delay?: number }>
  },
  range: string,
  nowSec = Math.floor(Date.now() / 1000),
): AdapterSeriesResult {
  const spec = RANGE_SPECS[range] || RANGE_SPECS['24h']
  const taskNameById = new Map<number, string>()
  for (const t of rawData.tasks || []) {
    if (typeof t.id === 'number') taskNameById.set(t.id, t.name || `Ping #${t.id}`)
  }

  const byTask = new Map<number, Array<{ tsSec: number; ms: number }>>()
  for (const rec of rawData.records || []) {
    const tid = typeof rec.task_id === 'number' ? rec.task_id : 0
    const tsSec = parseTimestampSec(rec.time)
    if (tsSec === null) continue
    const ms = typeof rec.value === 'number' ? rec.value : typeof rec.delay === 'number' ? rec.delay : -1
    const arr = byTask.get(tid) ?? []
    arr.push({ tsSec, ms })
    byTask.set(tid, arr)
  }

  const allSeries: ProbePingSeries[] = []
  for (const [tid, samples] of byTask.entries()) {
    const label = taskNameById.get(tid) || `Ping #${tid}`
    const { buckets, currentMs, lossPct } = bucketPingSamples(samples, nowSec, spec.hours, spec.bucketSec)
    allSeries.push({
      key: `komari-task-${tid}`,
      label,
      isp: inferPingIsp(label),
      current_ms: currentMs,
      loss_pct: lossPct,
      buckets,
    })
  }

  return {
    success: true,
    generated_at: nowSec,
    bucket_sec: spec.bucketSec,
    all_series: allSeries,
  }
}

export function normalizeKomariLoadRecords(
  records: Array<{
    time?: string | number
    cpu?: number
    ram?: number
    ram_total?: number
    disk?: number
    disk_total?: number
    net_in?: number
    net_out?: number
    connections?: number
    connections_udp?: number
  }>,
  range: string,
  nowSec = Math.floor(Date.now() / 1000),
): AdapterSeriesResult {
  const spec = RANGE_SPECS[range] || RANGE_SPECS['24h']
  const series: Record<string, Array<{ t: number; value: number | null }>> = {
    cpu_pct: [],
    mem_used: [],
    mem_total: [],
    disk_used: [],
    disk_total: [],
    upload_speed: [],
    download_speed: [],
    tcp_connections: [],
    udp_connections: [],
  }

  for (const rec of records || []) {
    const t = parseTimestampSec(rec.time)
    if (t === null) continue
    if (typeof rec.cpu === 'number') series.cpu_pct.push({ t, value: rec.cpu })
    if (typeof rec.ram === 'number') series.mem_used.push({ t, value: rec.ram })
    if (typeof rec.ram_total === 'number') series.mem_total.push({ t, value: rec.ram_total })
    if (typeof rec.disk === 'number') series.disk_used.push({ t, value: rec.disk })
    if (typeof rec.disk_total === 'number') series.disk_total.push({ t, value: rec.disk_total })
    if (typeof rec.net_out === 'number') series.upload_speed.push({ t, value: rec.net_out })
    if (typeof rec.net_in === 'number') series.download_speed.push({ t, value: rec.net_in })
    if (typeof rec.connections === 'number') series.tcp_connections.push({ t, value: rec.connections })
    if (typeof rec.connections_udp === 'number') series.udp_connections.push({ t, value: rec.connections_udp })
  }

  return {
    success: true,
    generated_at: nowSec,
    bucket_sec: spec.bucketSec,
    series,
  }
}

async function fetchKomariSeries(
  origin: string,
  env: AdapterEnv,
  serverIndex: number,
  range: string,
  metric?: string,
): Promise<AdapterSeriesResult> {
  const spec = RANGE_SPECS[range] || RANGE_SPECS['24h']
  const { nodes } = await fetchKomariNodesAndStatus(origin, env)
  const visible = nodes.filter((n) => !n.hidden).sort((a, b) => (a.weight ?? 0) - (b.weight ?? 0))
  const target = visible[serverIndex]
  const nowSec = Math.floor(Date.now() / 1000)
  if (!target?.uuid) {
    return metric === 'system'
      ? { success: true, generated_at: nowSec, bucket_sec: spec.bucketSec, series: {} }
      : { success: true, generated_at: nowSec, bucket_sec: spec.bucketSec, all_series: [] }
  }
  const headers = buildAuthHeaders(env, 'bearer')
  if (metric === 'system') {
    const url = joinOrigin(origin, '/api/records/load', `?uuid=${encodeURIComponent(target.uuid)}&hours=${spec.hours}`)
    const res = await fetch(url, { headers })
    if (!res.ok) return { success: true, generated_at: nowSec, bucket_sec: spec.bucketSec, series: {} }
    const json = (await res.json()) as { data?: { records?: Array<Record<string, unknown>> } }
    return normalizeKomariLoadRecords((json.data?.records || []) as Parameters<typeof normalizeKomariLoadRecords>[0], range)
  }
  const url = joinOrigin(origin, '/api/records/ping', `?uuid=${encodeURIComponent(target.uuid)}&hours=${spec.hours}`)
  const res = await fetch(url, { headers })
  if (!res.ok) {
    return { success: true, generated_at: nowSec, bucket_sec: spec.bucketSec, all_series: [] }
  }
  const json = (await res.json()) as { data?: { tasks?: Array<{ id: number; name?: string }>; records?: Array<{ task_id?: number; time?: string | number; value?: number }> } }
  return normalizeKomariPingRecords(json.data || {}, range)
}

// ============================================================================
// 2. NEZHA V1 ADAPTER (WebSocket /api/v1/ws/server + REST /api/v1/service/{id})
// ============================================================================

interface NezhaV1Server {
  id?: number
  name?: string
  tag?: string
  public_note?: string
  country_code?: string
  last_active?: number | string
  display_index?: number
  host?: {
    platform?: string
    platform_version?: string
    cpu?: string[]
    mem_total?: number
    disk_total?: number
    arch?: string
    country_code?: string
  }
  state?: {
    cpu?: number
    mem_used?: number
    disk_used?: number
    net_in_transfer?: number
    net_out_transfer?: number
    net_in_speed?: number
    net_out_speed?: number
    uptime?: number
    load_1?: number
    load_5?: number
    load_15?: number
    tcp_conn_count?: number
    udp_conn_count?: number
  }
}

interface NezhaV1WsFrame {
  now?: number
  online?: number
  servers?: NezhaV1Server[]
}

function parseTrafficQuotaBytes(raw?: string): number | undefined {
  if (!raw) return undefined
  const m = /([\d.]+)\s*(t|tb|tib|g|gb|gib|m|mb|mib)/i.exec(raw.trim())
  if (!m) return undefined
  const val = Number(m[1])
  if (!Number.isFinite(val) || val <= 0) return undefined
  const unit = m[2].toLowerCase()
  if (unit.startsWith('t')) return Math.round(val * 1024 ** 4)
  if (unit.startsWith('g')) return Math.round(val * 1024 ** 3)
  if (unit.startsWith('m')) return Math.round(val * 1024 ** 2)
  return undefined
}

function parseNezhaPublicNote(note?: string): {
  expires_at?: string
  renewal_price?: number
  renewal_currency?: string
  renewal_cycle?: ProbeServer['renewal_cycle']
  traffic_limit?: number
  traffic_stats_mode?: ProbeServer['traffic_stats_mode']
  return_routes?: ProbeReturnRoute[]
} {
  if (!note || !note.trim().startsWith('{')) return {}
  try {
    const parsed = JSON.parse(note) as {
      billingDataMod?: { endDate?: string; amount?: string | number; cycle?: string }
      planDataMod?: { networkRoute?: string; trafficVol?: string; trafficType?: string | number }
    }
    const out: {
      expires_at?: string
      renewal_price?: number
      renewal_currency?: string
      renewal_cycle?: ProbeServer['renewal_cycle']
      traffic_limit?: number
      traffic_stats_mode?: ProbeServer['traffic_stats_mode']
      return_routes?: ProbeReturnRoute[]
    } = {}
    const billing = parsed.billingDataMod
    if (billing) {
      if (typeof billing.endDate === 'string' && billing.endDate && !billing.endDate.startsWith('0000')) {
        out.expires_at = billing.endDate
      }
      if (billing.cycle) out.renewal_cycle = normalizeBillingCycle(billing.cycle)
      if (typeof billing.amount === 'number' && Number.isFinite(billing.amount)) {
        out.renewal_price = billing.amount
      } else if (typeof billing.amount === 'string') {
        const curMatch = /^([^\d.\s-]+)?\s*([\d.]+)/.exec(billing.amount.trim())
        if (curMatch) {
          if (curMatch[1]) out.renewal_currency = normalizeCurrency(curMatch[1])
          const val = Number(curMatch[2])
          if (Number.isFinite(val)) out.renewal_price = val
        }
      }
    }
    const quota = parseTrafficQuotaBytes(parsed.planDataMod?.trafficVol)
    if (quota) {
      out.traffic_limit = quota
      const tType = String(parsed.planDataMod?.trafficType ?? '').trim()
      if (tType === '1') out.traffic_stats_mode = 'max'
      else if (tType === '2') out.traffic_stats_mode = 'both'
    }
    const routeStr = parsed.planDataMod?.networkRoute
    if (typeof routeStr === 'string' && routeStr.trim()) {
      const tokens = routeStr.split(/[,/|·]+/).map((t) => t.trim()).filter(Boolean)
      const routes: ProbeReturnRoute[] = []
      if (tokens.some((t) => /iepl|iplc/i.test(t))) {
        routes.push(
          { carrier: 'telecom', route_type: 'IEPL' },
          { carrier: 'unicom', route_type: 'IEPL' },
          { carrier: 'mobile', route_type: 'IEPL' },
        )
      } else {
        const ct = tokens.find((t) => /cn2|gia|163/i.test(t))
        const cu = tokens.find((t) => /9929|10099|4837/i.test(t))
        const cm = tokens.find((t) => /cmin2|cmi/i.test(t))
        if (ct) routes.push({ carrier: 'telecom', route_type: ct.toUpperCase().replace(/\s*CN2\s*GIA\s*/i, 'CN2 GIA') })
        if (cu) routes.push({ carrier: 'unicom', route_type: cu.toUpperCase() })
        if (cm) routes.push({ carrier: 'mobile', route_type: cm.toUpperCase() })
      }
      if (routes.length) out.return_routes = routes
    }
    return out
  } catch {
    return {}
  }
}

export function normalizeNezhaV1Snapshot(frame: NezhaV1WsFrame, siteTitle?: string): ProbePayload {
  const nowSec = parseTimestampSec(frame.now) ?? Math.floor(Date.now() / 1000)
  const sorted = [...(frame.servers || [])].sort((a, b) => (b.display_index ?? 0) - (a.display_index ?? 0) || (a.id ?? 0) - (b.id ?? 0))

  const servers: ProbeServer[] = sorted.map((srv, idx) => {
    const host = srv.host || {}
    const state = srv.state || {}
    const cc = (srv.country_code || host.country_code || '').trim().toUpperCase() || undefined
    const lastActiveSec = parseTimestampSec(srv.last_active)
    const fresh = lastActiveSec !== null ? nowSec - lastActiveSec <= 60 : true
    const online = (state.uptime ?? 0) > 0 && fresh
    const cpuModel = Array.isArray(host.cpu) && host.cpu.length ? host.cpu[0] : undefined
    const osLabel = [host.platform, host.platform_version].filter(Boolean).join(' ') || undefined
    const noteMeta = parseNezhaPublicNote(srv.public_note)

    return {
      name: srv.name || `Server ${srv.id ?? idx + 1}`,
      region: cc ? countryCodeToFlag(cc) : undefined,
      region_country: cc,
      online,
      last_seen: !online && lastActiveSec ? new Date(lastActiveSec * 1000).toISOString() : undefined,
      upload_speed: online ? state.net_out_speed ?? 0 : 0,
      download_speed: online ? state.net_in_speed ?? 0 : 0,
      cumulative_up: state.net_out_transfer,
      cumulative_down: state.net_in_transfer,
      cpu_pct: typeof state.cpu === 'number' ? Math.round(state.cpu * 10) / 10 : undefined,
      loadavg:
        state.load_1 !== undefined
          ? `${Number(state.load_1).toFixed(2)} ${Number(state.load_5 ?? 0).toFixed(2)} ${Number(state.load_15 ?? 0).toFixed(2)}`
          : undefined,
      mem_used: state.mem_used,
      mem_total: host.mem_total,
      disk_used: state.disk_used,
      disk_total: host.disk_total,
      uptime: state.uptime,
      cpu_model: cpuModel,
      cpu_cores: parseCpuCoresFromModel(cpuModel),
      os: osLabel,
      arch: host.arch,
      tcp_connections: state.tcp_conn_count,
      udp_connections: state.udp_conn_count,
      ...noteMeta,
    }
  })

  return {
    enabled: true,
    block_login: true,
    show_name: true,
    show_globe: true,
    show_forward: false,
    history_days: 1,
    title: siteTitle || 'Backbone Probe',
    appearance: { theme: 'backbone', color_mode: 'dark' },
    servers,
  }
}

async function readSingleNezhaWsFrame(origin: string, env: AdapterEnv): Promise<NezhaV1WsFrame> {
  const headers = buildAuthHeaders(env, 'bearer')
  headers.set('Upgrade', 'websocket')
  const res = await fetch(joinOrigin(origin, '/api/v1/ws/server'), { headers })
  const ws = res.webSocket
  if (!ws) throw new Error(`Nezha v1 WS upgrade failed (${res.status})`)
  ws.accept()
  return await new Promise<NezhaV1WsFrame>((resolve, reject) => {
    const tid = setTimeout(() => {
      try { ws.close(1000, 'timeout') } catch { /* ignore */ }
      reject(new Error('Nezha v1 WS timed out waiting for server frame'))
    }, 8000)
    ws.addEventListener('message', (event: MessageEvent) => {
      try {
        const text = typeof event.data === 'string' ? event.data : new TextDecoder().decode(event.data as ArrayBuffer)
        const parsed = JSON.parse(text) as NezhaV1WsFrame
        clearTimeout(tid)
        try { ws.close(1000, 'done') } catch { /* ignore */ }
        resolve(parsed)
      } catch (err) {
        clearTimeout(tid)
        try { ws.close(1011, 'parse error') } catch { /* ignore */ }
        reject(err)
      }
    })
    ws.addEventListener('error', () => {
      clearTimeout(tid)
      reject(new Error('Nezha v1 WS connection error'))
    })
  })
}

export function normalizeNezhaV1ServiceHistory(
  monitors: Array<{
    monitor_id?: number
    monitor_name?: string
    created_at?: Array<number | string>
    avg_delay?: number[]
  }>,
  range: string,
  nowSec = Math.floor(Date.now() / 1000),
): AdapterSeriesResult {
  const spec = RANGE_SPECS[range] || RANGE_SPECS['24h']
  const allSeries: ProbePingSeries[] = []

  for (const mon of monitors || []) {
    const times = Array.isArray(mon.created_at) ? mon.created_at : []
    const delays = Array.isArray(mon.avg_delay) ? mon.avg_delay : []
    const samples: Array<{ tsSec: number; ms: number }> = []
    for (let i = 0; i < Math.min(times.length, delays.length); i++) {
      const tsSec = parseTimestampSec(times[i])
      if (tsSec === null) continue
      samples.push({ tsSec, ms: Number(delays[i]) })
    }
    const label = mon.monitor_name || `Monitor #${mon.monitor_id ?? allSeries.length + 1}`
    const { buckets, currentMs, lossPct } = bucketPingSamples(samples, nowSec, spec.hours, spec.bucketSec)
    allSeries.push({
      key: `nezha-mon-${mon.monitor_id ?? allSeries.length}`,
      label,
      isp: inferPingIsp(label),
      current_ms: currentMs,
      loss_pct: lossPct,
      buckets,
    })
  }

  return {
    success: true,
    generated_at: nowSec,
    bucket_sec: spec.bucketSec,
    all_series: allSeries,
  }
}

async function fetchNezhaV1Series(origin: string, env: AdapterEnv, serverIndex: number, range: string): Promise<AdapterSeriesResult> {
  const spec = RANGE_SPECS[range] || RANGE_SPECS['24h']
  const frame = await readSingleNezhaWsFrame(origin, env)
  const sorted = [...(frame.servers || [])].sort((a, b) => (b.display_index ?? 0) - (a.display_index ?? 0) || (a.id ?? 0) - (b.id ?? 0))
  const target = sorted[serverIndex]
  if (target?.id === undefined) {
    return { success: true, generated_at: Math.floor(Date.now() / 1000), bucket_sec: spec.bucketSec, all_series: [] }
  }
  const headers = buildAuthHeaders(env, 'bearer')
  const res = await fetch(joinOrigin(origin, `/api/v1/service/${target.id}`), { headers })
  if (!res.ok) {
    return { success: true, generated_at: Math.floor(Date.now() / 1000), bucket_sec: spec.bucketSec, all_series: [] }
  }
  const json = (await res.json()) as {
    data?: Array<{ monitor_id?: number; monitor_name?: string; created_at?: number[]; avg_delay?: number[] }>
  }
  return normalizeNezhaV1ServiceHistory(Array.isArray(json.data) ? json.data : [], range)
}

// ============================================================================
// 3. NEZHA V0 ADAPTER (GET /api/v1/server/details with Authorization token)
// ============================================================================

interface NezhaV0Server {
  id?: number
  name?: string
  tag?: string
  last_active?: number
  host?: {
    Platform?: string
    PlatformVersion?: string
    CPU?: string[]
    MemTotal?: number
    DiskTotal?: number
    Arch?: string
    CountryCode?: string
  }
  status?: {
    CPU?: number
    MemUsed?: number
    DiskUsed?: number
    NetInTransfer?: number
    NetOutTransfer?: number
    NetInSpeed?: number
    NetOutSpeed?: number
    Uptime?: number
    Load1?: number
    Load5?: number
    Load15?: number
    TcpConnCount?: number
    UdpConnCount?: number
  }
}

export function normalizeNezhaV0Snapshot(
  raw: { result?: NezhaV0Server[] },
  nowSec = Math.floor(Date.now() / 1000),
): ProbePayload {
  const list = Array.isArray(raw?.result) ? raw.result : []
  const servers: ProbeServer[] = list.map((srv, idx) => {
    const h = srv.host || {}
    const s = srv.status || {}
    const cc = (h.CountryCode || '').trim().toUpperCase() || undefined
    const lastSec = parseTimestampSec(srv.last_active)
    const online = (s.Uptime ?? 0) > 0 && (lastSec === null || nowSec - lastSec <= 60)
    const cpuModel = Array.isArray(h.CPU) && h.CPU.length ? h.CPU[0] : undefined
    return {
      name: srv.name || `Server ${srv.id ?? idx + 1}`,
      region: cc ? countryCodeToFlag(cc) : undefined,
      region_country: cc,
      online,
      last_seen: !online && lastSec ? new Date(lastSec * 1000).toISOString() : undefined,
      upload_speed: online ? s.NetOutSpeed ?? 0 : 0,
      download_speed: online ? s.NetInSpeed ?? 0 : 0,
      cumulative_up: s.NetOutTransfer,
      cumulative_down: s.NetInTransfer,
      cpu_pct: typeof s.CPU === 'number' ? Math.round(s.CPU * 10) / 10 : undefined,
      loadavg:
        s.Load1 !== undefined
          ? `${Number(s.Load1).toFixed(2)} ${Number(s.Load5 ?? 0).toFixed(2)} ${Number(s.Load15 ?? 0).toFixed(2)}`
          : undefined,
      mem_used: s.MemUsed,
      mem_total: h.MemTotal,
      disk_used: s.DiskUsed,
      disk_total: h.DiskTotal,
      uptime: s.Uptime,
      cpu_model: cpuModel,
      cpu_cores: parseCpuCoresFromModel(cpuModel),
      os: [h.Platform, h.PlatformVersion].filter(Boolean).join(' ') || undefined,
      arch: h.Arch,
      tcp_connections: s.TcpConnCount,
      udp_connections: s.UdpConnCount,
    }
  })

  return {
    enabled: true,
    block_login: true,
    show_name: true,
    show_globe: true,
    show_forward: false,
    title: 'Backbone Probe',
    appearance: { theme: 'backbone', color_mode: 'dark' },
    servers,
  }
}

// ============================================================================
// 4. SERVERSTATUS-RUST / HOTARU / CPPLA ADAPTER (GET /json/stats.json)
// ============================================================================

interface ServerStatusItem {
  name?: string
  alias?: string
  type?: string
  host?: string
  location?: string
  online4?: boolean
  online6?: boolean
  uptime?: number | string
  load_1?: number
  load_5?: number
  load_15?: number
  cpu?: number
  memory_total?: number
  memory_used?: number
  hdd_total?: number
  hdd_used?: number
  network_rx?: number
  network_tx?: number
  network_in?: number
  network_out?: number
  ping_189?: number
  ping_10010?: number
  ping_10086?: number
  time_189?: number
  time_10010?: number
  time_10086?: number
  tcp_count?: number
  udp_count?: number
  os?: string
}

export function normalizeServerStatusSnapshot(raw: { servers?: ServerStatusItem[] }): ProbePayload {
  const list = Array.isArray(raw?.servers) ? raw.servers : []
  const servers: ProbeServer[] = list.map((srv, idx) => {
    const online = Boolean(srv.online4 || srv.online6)
    const loc = (srv.location || '').trim()
    const cc = flagToCountryCode(loc) || (/^[A-Za-z]{2}$/.test(loc) ? loc.toUpperCase() : undefined)
    // ServerStatus reports memory in KiB and hdd in MiB
    const memTotal = typeof srv.memory_total === 'number' && srv.memory_total > 0 ? srv.memory_total * 1024 : undefined
    const memUsed = typeof srv.memory_used === 'number' && srv.memory_used >= 0 ? srv.memory_used * 1024 : undefined
    const diskTotal = typeof srv.hdd_total === 'number' && srv.hdd_total > 0 ? srv.hdd_total * 1024 * 1024 : undefined
    const diskUsed = typeof srv.hdd_used === 'number' && srv.hdd_used >= 0 ? srv.hdd_used * 1024 * 1024 : undefined

    const ping: ProbePingSeries[] = []
    const triSpecs: Array<{ key: string; label: string; isp: string; time?: number; loss?: number }> = [
      { key: 'ct-189', label: '中国电信', isp: 'telecom', time: srv.time_189, loss: srv.ping_189 },
      { key: 'cu-10010', label: '中国联通', isp: 'unicom', time: srv.time_10010, loss: srv.ping_10010 },
      { key: 'cm-10086', label: '中国移动', isp: 'mobile', time: srv.time_10086, loss: srv.ping_10086 },
    ]
    for (const item of triSpecs) {
      if (typeof item.time === 'number' && item.time > 0) {
        const lossPct = typeof item.loss === 'number' && Number.isFinite(item.loss) ? Math.min(100, Math.max(0, item.loss)) : 0
        ping.push({
          key: item.key,
          label: item.label,
          isp: item.isp,
          current_ms: Math.round(item.time * 10) / 10,
          loss_pct: lossPct,
          buckets: [{ ms: Math.round(item.time * 10) / 10, loss: lossPct }],
        })
      }
    }

    return {
      name: srv.alias || srv.name || `Server ${idx + 1}`,
      region: cc ? countryCodeToFlag(cc) : loc || undefined,
      region_country: cc,
      region_city: cc ? undefined : loc || undefined,
      online,
      upload_speed: online ? srv.network_tx ?? 0 : 0,
      download_speed: online ? srv.network_rx ?? 0 : 0,
      cumulative_up: srv.network_out,
      cumulative_down: srv.network_in,
      cpu_pct: typeof srv.cpu === 'number' ? Math.round(srv.cpu * 10) / 10 : undefined,
      loadavg:
        srv.load_1 !== undefined
          ? `${Number(srv.load_1).toFixed(2)} ${Number(srv.load_5 ?? 0).toFixed(2)} ${Number(srv.load_15 ?? 0).toFixed(2)}`
          : undefined,
      mem_used: memUsed,
      mem_total: memTotal,
      disk_used: diskUsed,
      disk_total: diskTotal,
      uptime: parseUptimeSeconds(srv.uptime),
      os: srv.os || srv.type,
      tcp_connections: srv.tcp_count,
      udp_connections: srv.udp_count,
      ping: ping.length ? ping : undefined,
    }
  })

  const hasTriIsp = servers.some((s) => (s.ping?.length ?? 0) > 0)

  return {
    enabled: true,
    block_login: true,
    show_name: true,
    show_globe: true,
    show_forward: false,
    tri_isp: hasTriIsp
      ? {
          enabled: true,
          targets: [
            { isp: 'telecom', key: 'ct-189', label: '中国电信' },
            { isp: 'unicom', key: 'cu-10010', label: '中国联通' },
            { isp: 'mobile', key: 'cm-10086', label: '中国移动' },
          ],
        }
      : undefined,
    title: 'Backbone Probe',
    appearance: { theme: 'backbone', color_mode: 'dark' },
    servers,
  }
}

// ============================================================================
// UNIFIED DISPATCHER FOR NON-MMWX BACKENDS
// ============================================================================

export function resolveActiveBackend(env: AdapterEnv): ProbeBackend {
  return parseProbeBackend(env.PROBE_BACKEND)
}

export async function fetchAdaptedSnapshot(env: AdapterEnv): Promise<string> {
  const backend = resolveActiveBackend(env)
  const origin = resolveProbeOrigin(env)
  if (!origin) throw new Error('PROBE_ORIGIN is not configured')

  if (backend === 'komari') {
    const { nodes, status, meta } = await fetchKomariNodesAndStatus(origin, env)
    return JSON.stringify(normalizeKomariSnapshot(nodes, status, meta))
  }

  if (backend === 'nezha') {
    const [frame, setting] = await Promise.all([
      readSingleNezhaWsFrame(origin, env),
      cachedSiteMeta(`nezha:${origin}`, () =>
        fetch(joinOrigin(origin, '/api/v1/setting'), { headers: buildAuthHeaders(env, 'bearer') })
          .then((r) => (r.ok ? (r.json() as Promise<{ data?: Record<string, unknown> }>) : null))
          .then((d) => (d?.data && typeof d.data === 'object' ? d.data : null))
          .catch(() => null),
      ),
    ])
    const siteName = typeof setting?.site_name === 'string' ? setting.site_name : undefined
    return JSON.stringify(normalizeNezhaV1Snapshot(frame, siteName))
  }

  if (backend === 'nezha-v0') {
    const res = await fetch(joinOrigin(origin, '/api/v1/server/details'), {
      headers: buildAuthHeaders(env, 'raw'),
    })
    if (!res.ok) throw new Error(`Nezha v0 /api/v1/server/details returned ${res.status}`)
    const raw = (await res.json()) as { result?: NezhaV0Server[] }
    return JSON.stringify(normalizeNezhaV0Snapshot(raw))
  }

  if (backend === 'serverstatus') {
    const targetUrl = /\.json(?:$|\?)/i.test(origin) ? origin : joinOrigin(origin, '/json/stats.json')
    const res = await fetch(targetUrl, { headers: buildAuthHeaders(env, 'bearer') })
    if (!res.ok) throw new Error(`ServerStatus stats.json returned ${res.status}`)
    const raw = (await res.json()) as { servers?: ServerStatusItem[] }
    return JSON.stringify(normalizeServerStatusSnapshot(raw))
  }

  throw new Error(`Unsupported adapter backend: ${backend}`)
}

export async function fetchAdaptedSeries(
  env: AdapterEnv,
  serverIndex: number,
  range: string,
  metric?: string,
): Promise<AdapterSeriesResult> {
  const backend = resolveActiveBackend(env)
  const origin = resolveProbeOrigin(env)
  const spec = RANGE_SPECS[range] || RANGE_SPECS['24h']
  const nowSec = Math.floor(Date.now() / 1000)
  if (!origin) {
    return metric === 'system'
      ? { success: false, generated_at: nowSec, bucket_sec: spec.bucketSec, series: {} }
      : { success: false, generated_at: nowSec, bucket_sec: spec.bucketSec, all_series: [] }
  }

  if (backend === 'komari') {
    return fetchKomariSeries(origin, env, serverIndex, range, metric)
  }
  if (metric === 'system') {
    return { success: true, generated_at: nowSec, bucket_sec: spec.bucketSec, series: {} }
  }
  if (backend === 'nezha') {
    return fetchNezhaV1Series(origin, env, serverIndex, range)
  }
  return {
    success: true,
    generated_at: nowSec,
    bucket_sec: spec.bucketSec,
    all_series: [],
  }
}
