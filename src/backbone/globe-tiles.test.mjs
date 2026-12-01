import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildTileSphereGeometry,
  desiredDetailTileZoom,
  mercatorYToLatDeg,
  tileBoundsLatLon,
  tileUrlForStyle,
} from './globe-tiles.ts'

test('desiredDetailTileZoom scales smoothly from z=2 to z=8 across full 3D globe zoom range', () => {
  assert.equal(desiredDetailTileZoom(0.75), 2)
  assert.equal(desiredDetailTileZoom(1.18), 3)
  assert.ok(desiredDetailTileZoom(1.7) >= 4)
  assert.ok(desiredDetailTileZoom(3.5) >= 5)
  assert.ok(desiredDetailTileZoom(7.0) >= 6)
  assert.ok(desiredDetailTileZoom(14.0) >= 7)
  assert.equal(desiredDetailTileZoom(24.0), 8)
})

test('tileBoundsLatLon and buildTileSphereGeometry map Web Mercator tiles cleanly onto sphere radius', () => {
  const b = tileBoundsLatLon(2, 3, 1)
  assert.equal(b.lonMin, 90)
  assert.equal(b.lonMax, 180)
  assert.ok(b.latMax > 66 && b.latMax < 67)
  assert.ok(Math.abs(b.latMin) < 1e-9)
  assert.ok(Math.abs(mercatorYToLatDeg(0.5)) < 1e-9)

  const geo = buildTileSphereGeometry(2, 3, 1, 100.05)
  const pos = geo.getAttribute('position')
  const idx = geo.getIndex()
  assert.ok(pos.count > 0 && idx && idx.count > 0)
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i))
    assert.ok(Math.abs(r - 100.05) < 1e-3, `vertex radius ${r} should match 100.05`)
  }
  // Verify every triangle's CCW face normal points strictly outward from sphere center
  for (let t = 0; t < idx.count; t += 3) {
    const i0 = idx.getX(t), i1 = idx.getX(t + 1), i2 = idx.getX(t + 2)
    const ax = pos.getX(i0), ay = pos.getY(i0), az = pos.getZ(i0)
    const bx = pos.getX(i1) - ax, by = pos.getY(i1) - ay, bz = pos.getZ(i1) - az
    const cx = pos.getX(i2) - ax, cy = pos.getY(i2) - ay, cz = pos.getZ(i2) - az
    const nx = by * cz - bz * cy
    const ny = bz * cx - bx * cz
    const nz = bx * cy - by * cx
    assert.ok(nx * ax + ny * ay + nz * az > 0, `triangle ${t / 3} winding must face outward`)
  }
  geo.dispose()
})

test('tileUrlForStyle emits valid HTTPS tile URLs for dark, satellite, and voyager styles', () => {
  assert.match(tileUrlForStyle('dark', 4, 12, 6), /^https:\/\/[a-d]\.basemaps\.cartocdn\.com\/dark_all\/4\/12\/6@2x\.png$/)
  assert.match(tileUrlForStyle('voyager', 4, 12, 6), /^https:\/\/[a-d]\.basemaps\.cartocdn\.com\/rastertiles\/voyager\/4\/12\/6@2x\.png$/)
  assert.match(tileUrlForStyle('satellite', 4, 12, 6), /^https:\/\/server\.arcgisonline\.com\/ArcGIS\/rest\/services\/World_Imagery\/MapServer\/tile\/4\/6\/12$/)
})
