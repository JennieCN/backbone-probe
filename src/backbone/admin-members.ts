import type { BackboneGraph, BackboneStation } from './backbone-model'

export interface AdminMemberRoute {
  relay_name: string
  landing_name: string
  node_name?: string
  hits: number
  last_seen: string | null
}

export interface AdminMemberClientIp {
  ip: string
  server_name: string
  node_name?: string
  hits: number
  first_seen?: string | null
  last_seen: string | null
  city?: string | null
  region?: string | null
  country?: string | null
  isp?: string | null
  asn?: number | null
  lat?: number | null
  lon?: number | null
}

export interface AdminMemberTopNode {
  server_name: string
  node_name: string
  bytes: number
}

export interface AdminMemberEntry {
  username: string
  nickname: string
  role: string
  is_self?: boolean
  package_name: string
  online_now: boolean
  active_today: boolean
  last_seen: string | null
  today_bytes: number
  cycle_bytes: number
  traffic_limit_bytes: number
  peak_down_bps: number
  peak_up_bps: number
  active_nodes_today: number
  active_routes: AdminMemberRoute[]
  client_ips: AdminMemberClientIp[]
  top_nodes: AdminMemberTopNode[]
}

export interface AdminMemberActivityPayload {
  access_level?: 'admin' | 'public'
  admin_user: string | null
  generated_at: string
  include_self: boolean
  excluded_usernames: string[]
  summary: {
    package_names: string[]
    total_members: number
    online_now: number
    active_today: number
    today_bytes: number
    external_ip_count: number
    relay_route_count: number
  }
  members: AdminMemberEntry[]
}

export interface MemberGlobePin {
  id: string
  role: 'client-ip' | 'relay' | 'landing'
  label: string
  sub?: string
  coords: [number, number]
  username: string
  stationId?: string
  online: boolean
}

export interface MemberGlobeArc {
  id: string
  kind: 'client-to-landing' | 'relay-to-landing'
  fromCoords: [number, number]
  toCoords: [number, number]
  username: string
  online: boolean
  hits: number
}

export interface MemberGlobeOverlay {
  pins: MemberGlobePin[]
  arcs: MemberGlobeArc[]
  activeHubCodes: Set<string>
  focusCoords: [number, number] | null
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let val = bytes
  let idx = 0
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024
    idx++
  }
  if (idx <= 1) return `${Math.round(val)} ${units[idx]}`
  return `${val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[idx]}`
}

export function formatRelativeTime(iso: string | null | undefined, nowMs = Date.now()): string {
  if (!iso) return '—'
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) return '—'
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000))
  if (diffSec < 90) return '刚刚'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}分钟前`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}小时前`
  return `${Math.floor(diffSec / 86400)}天前`
}

export function maskMemberUsername(name: string, mask: boolean): string {
  if (!mask || !name) return name
  if (name.length <= 2) return `${name[0]}*`
  return `${name[0]}${'*'.repeat(Math.min(4, name.length - 2))}${name[name.length - 1]}`
}

function findStationByName(graph: BackboneGraph, serverName: string): BackboneStation | null {
  if (!serverName) return null
  const needle = serverName.trim().toLowerCase()
  const exact = graph.stations.find((s) => !s.virtual && s.name.trim().toLowerCase() === needle)
  if (exact) return exact
  return (
    graph.stations.find(
      (s) =>
        !s.virtual &&
        (s.name.toLowerCase().includes(needle) || needle.includes(s.name.toLowerCase())),
    ) ?? null
  )
}

export function buildMemberGlobeOverlay(
  members: AdminMemberEntry[],
  selectedUsername: string | null,
  graph: BackboneGraph,
): MemberGlobeOverlay {
  const targetMembers = selectedUsername
    ? members.filter((m) => m.username === selectedUsername)
    : members.filter((m) => m.online_now || m.active_today || m.client_ips.length > 0).slice(0, 6)

  const pins: MemberGlobePin[] = []
  const seenPinKeys = new Set<string>()
  const arcs: MemberGlobeArc[] = []
  const seenArcKeys = new Set<string>()
  const activeHubCodes = new Set<string>()
  let focusCoords: [number, number] | null = null

  for (const m of targetMembers) {
    // 1. Real external client source IPs -> landing server
    for (const cip of m.client_ips.slice(0, selectedUsername ? 6 : 2)) {
      const dst = findStationByName(graph, cip.server_name)
      if (dst) activeHubCodes.add(dst.code)
      if (typeof cip.lon === 'number' && typeof cip.lat === 'number' && Number.isFinite(cip.lon) && Number.isFinite(cip.lat)) {
        const srcCoords: [number, number] = [cip.lon, cip.lat]
        if (!focusCoords) focusCoords = srcCoords
        const cityLabel = [cip.city, cip.region].filter(Boolean)[0] || cip.country || '外部访客'
        const pinKey = `ip:${m.username}:${cip.lon.toFixed(1)},${cip.lat.toFixed(1)}`
        if (!seenPinKeys.has(pinKey)) {
          seenPinKeys.add(pinKey)
          pins.push({
            id: pinKey,
            role: 'client-ip',
            label: `${m.nickname || m.username} · ${cityLabel}`,
            sub: cip.isp || cip.ip,
            coords: srcCoords,
            username: m.username,
            online: m.online_now,
          })
        }
        if (dst) {
          const arcKey = `ip-arc:${m.username}:${cip.ip}->${dst.code}`
          if (!seenArcKeys.has(arcKey)) {
            seenArcKeys.add(arcKey)
            arcs.push({
              id: arcKey,
              kind: 'client-to-landing',
              fromCoords: srcCoords,
              toCoords: dst.coords,
              username: m.username,
              online: m.online_now,
              hits: cip.hits,
            })
          }
        }
      }
    }

    // 2. Active Relay -> Landing paths
    for (const rt of m.active_routes.slice(0, selectedUsername ? 6 : 3)) {
      const relay = findStationByName(graph, rt.relay_name)
      const landing = findStationByName(graph, rt.landing_name)
      if (relay) activeHubCodes.add(relay.code)
      if (landing) {
        activeHubCodes.add(landing.code)
        if (!focusCoords) focusCoords = landing.coords
      }
      if (relay && landing) {
        const arcKey = `rt:${relay.code}->${landing.code}:${selectedUsername ? m.username : 'all'}`
        if (!seenArcKeys.has(arcKey)) {
          seenArcKeys.add(arcKey)
          arcs.push({
            id: arcKey,
            kind: 'relay-to-landing',
            fromCoords: relay.coords,
            toCoords: landing.coords,
            username: m.username,
            online: m.online_now,
            hits: rt.hits,
          })
        }
      }
    }
  }

  return { pins, arcs, activeHubCodes, focusCoords }
}
