import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildTileSphereGeometry,
  desiredDetailTileZoom,
  mercatorYToLatDeg,
  tileBoundsLatLon,
  tileOverlayUrlForStyle,
  tileUrlForStyle,
} from './globe-tiles.ts'

test('desiredDetailTileZoom scales smoothly from z=3 to z=9 across full 3D globe zoom range', () => {
  assert.equal(desiredDetailTileZoom(0.75), 3)
  assert.equal(desiredDetailTileZoom(1.18), 4)
  assert.ok(desiredDetailTileZoom(1.7) >= 5)
  assert.ok(desiredDetailTileZoom(3.5) >= 6)
  assert.ok(desiredDetailTileZoom(7.0) >= 7)
  assert.ok(desiredDetailTileZoom(14.0) >= 8)
  assert.equal(desiredDetailTileZoom(24.0), 9)
})

test('tileBoundsLatLon and buildTileSphereGeometry map Web Mercator tiles cleanly with safe sagitta above inner sphere', () => {
  const b = tileBoundsLatLon(2, 3, 1)
  assert.equal(b.lonMin, 90)
  assert.equal(b.lonMax, 180)
  assert.ok(b.latMax > 66 && b.latMax < 67)
  assert.ok(Math.abs(b.latMin) < 1e-9)
  assert.ok(Math.abs(mercatorYToLatDeg(0.5)) < 1e-9)

  const geo = buildTileSphereGeometry(2, 3, 1, 100.0)
  const pos = geo.getAttribute('position')
  const idx = geo.getIndex()
  assert.ok(pos.count > 0 && idx && idx.count > 0)
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i))
    assert.ok(Math.abs(r - 100.0) < 1e-3, `vertex radius ${r} should match 100.0`)
  }
  // Verify every triangle's CCW face normal points outward AND its centroid never dips below the 99.86 inner sphere!
  for (let t = 0; t < idx.count; t += 3) {
    const i0 = idx.getX(t), i1 = idx.getX(t + 1), i2 = idx.getX(t + 2)
    const ax = pos.getX(i0), ay = pos.getY(i0), az = pos.getZ(i0)
    const bx = pos.getX(i1) - ax, by = pos.getY(i1) - ay, bz = pos.getZ(i1) - az
    const cx = pos.getX(i2) - ax, cy = pos.getY(i2) - ay, cz = pos.getZ(i2) - az
    const nx = by * cz - bz * cy
    const ny = bz * cx - bx * cz
    const nz = bx * cy - by * cx
    assert.ok(nx * ax + ny * ay + nz * az > 0, `triangle ${t / 3} winding must face outward`)

    const mx = (ax + pos.getX(i1) + pos.getX(i2)) / 3
    const my = (ay + pos.getY(i1) + pos.getY(i2)) / 3
    const mz = (az + pos.getZ(i1) + pos.getZ(i2)) / 3
    const midR = Math.hypot(mx, my, mz)
    assert.ok(midR > 99.94, `triangle ${t / 3} centroid radius ${midR} must stay strictly outside inner sphere 99.86`)
  }
  geo.dispose()
})

test('tileUrlForStyle and tileOverlayUrlForStyle use keyless Esri ArcGIS Online tiles', () => {
  assert.equal(
    tileUrlForStyle('satellite', 4, 13, 6),
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/4/6/13',
  )
  assert.equal(
    tileUrlForStyle('dark', 4, 13, 6),
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/4/6/13',
  )
  assert.equal(
    tileUrlForStyle('voyager', 4, 13, 6),
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/4/6/13',
  )
  assert.equal(
    tileOverlayUrlForStyle('dark', 4, 13, 6),
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/4/6/13',
  )
  assert.equal(
    tileOverlayUrlForStyle('satellite', 4, 13, 6),
    'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/4/6/13',
  )
  assert.equal(tileOverlayUrlForStyle('voyager', 4, 13, 6), null)
})
