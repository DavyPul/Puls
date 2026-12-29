import { detectClimbs } from '../../app/cycling-analysis'
import { roads } from '../../app/roads.js'
import { metres } from '../../health/track'

// Made-up times and heights on the public shape of five known climbs, so the
// real detector has something to find. The hills are not joined by fake roads.
type Point = { x: number; y: number }
export const examples = () => (roads as { path: Point[] }[]).map((r, j) => {
  const legs = r.path.slice(1).map((p, i) => metres(r.path[i], p)), length = legs.reduce((s, n) => s + n, 0), gain = [43, 61, 42, 91, 46][j], pace = 3 + j * 0.23, points: Parameters<typeof detectClimbs>[0] = []
  let far = 0
  legs.forEach((leg, i) => {
    const a = r.path[i], b = r.path[i + 1], n = Math.ceil(leg / 12)
    for (let k = i ? 1 : 0; k <= n; k++) {
      const f = k / n, d = far + f * leg, q = d / length
      points.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, sec: d / pace, speed: pace * 3.6, alt: 32 + gain * (q - 0.04 * Math.sin(q * 2 * Math.PI)), hr: 135 + 24 * q, power: 232 + 35 * Math.sin(q * 3.1), rpm: 75 - 6 * q })
    }
    far += leg
  })
  return detectClimbs(points).climbs[0]
})
