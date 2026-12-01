import test from 'node:test'
import assert from 'node:assert/strict'
import { buildRouteNetwork, composeRoutePath, nodeKey, sampleNetworkEdge } from './route-network.ts'
import { buildRealisticCorridorWaypoints } from './subsea-atlas.ts'

const SZX = [114.06, 22.54]
const TPE = [121.56, 25.03]
const TYO = [139.69, 35.69]
const LAX = [-118.24, 34.05]
const DAL = [-96.8, 32.78]

test('trans-Pacific routes from different East Asia cities merge into one shared ocean trunk', () => {
  const routes = [
    { id: 'szx-lax', waypoints: buildRealisticCorridorWaypoints(SZX, LAX) },
    { id: 'tpe-lax', waypoints: buildRealisticCorridorWaypoints(TPE, LAX) },
    { id: 'tyo-lax', waypoints: buildRealisticCorridorWaypoints(TYO, LAX) },
    { id: 'szx-dal', waypoints: buildRealisticCorridorWaypoints(SZX, DAL) },
  ]
  const net = buildRouteNetwork(routes)

  // The widest edge is the mid-Pacific trunk carrying all 4 routes
  assert.equal(net.edges[0].routeIds.length, 4)
  // Shared junction off Chikura is a branch node (≥ 3 edges meet)
  const junction = net.nodes.get(nodeKey([141.2, 34.2]))
  assert.ok(junction, 'shared Chikura junction exists')
  assert.ok(junction.edgeKeys.size >= 3)
  // Feeder from Taipei is carried by exactly one route
  const tpeFeeder = net.edges.find((e) => e.routeIds.length === 1 && e.routeIds[0] === 'tpe-lax')
  assert.ok(tpeFeeder)
})

test('edge sampling is smooth across the antimeridian and composed routes stay continuous', () => {
  const routes = [{ id: 'szx-lax', waypoints: buildRealisticCorridorWaypoints(SZX, LAX) }]
  const net = buildRouteNetwork(routes)
  for (const edge of net.edges) {
    const pts = sampleNetworkEdge(edge)
    for (let i = 1; i < pts.length; i++) {
      let dLon = Math.abs(pts[i][0] - pts[i - 1][0])
      if (dLon > 180) dLon = 360 - dLon
      assert.ok(dLon < 6, `no longitude jump inside edge ${edge.key} (${dLon})`)
    }
  }
  const path = composeRoutePath(net, routes[0].waypoints, new Map())
  assert.ok(path.length > 20)
  assert.ok(Math.abs(path[0][0] - SZX[0]) < 1e-6 && Math.abs(path[0][1] - SZX[1]) < 1e-6)
  const last = path[path.length - 1]
  assert.ok(Math.abs(last[0] - LAX[0]) < 1e-6 && Math.abs(last[1] - LAX[1]) < 1e-6)
})
