export type Vec3 = { x: number; y: number; z: number }
export type Box = { min: Vec3; max: Vec3 }

/** Point at the snow: the sight ray sets the landing point, capped at the launcher's reach. */
export function grenadeLandingPoint(origin: Vec3, yaw: number, slope: number, range: number): Vec3 {
  const distance = Math.max(3, Math.min(range, slope < 0 ? (origin.y - .05) / -slope : range))
  return { x: origin.x + Math.sin(yaw) * distance, y: .05, z: origin.z + Math.cos(yaw) * distance }
}

/** First contact along a segment with a solid box. Padding accounts for projectile radius. */
export function segmentBoxHit(from: Vec3, to: Vec3, box: Box, padding = 0): number | null {
  let enter = 0, leave = 1
  for (const axis of ['x', 'y', 'z'] as const) {
    const delta = to[axis] - from[axis], min = box.min[axis] - padding, max = box.max[axis] + padding
    if (Math.abs(delta) < 1e-10) { if (from[axis] < min || from[axis] > max) return null; continue }
    const a = (min - from[axis]) / delta, b = (max - from[axis]) / delta
    enter = Math.max(enter, Math.min(a, b)); leave = Math.min(leave, Math.max(a, b))
    if (enter > leave) return null
  }
  return enter
}

export function segmentSphereHit(from: Vec3, to: Vec3, center: Vec3, radius: number): number | null {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z
  const ox = from.x - center.x, oy = from.y - center.y, oz = from.z - center.z
  const c = ox * ox + oy * oy + oz * oz - radius * radius
  if (c <= 0) return 0
  const a = dx * dx + dy * dy + dz * dz
  if (a < 1e-12) return null
  const b = ox * dx + oy * dy + oz * dz, discriminant = b * b - a * c
  if (discriminant < 0) return null
  const t = (-b - Math.sqrt(discriminant)) / a
  return t >= 0 && t <= 1 ? t : null
}

/** Swept collision avoids fast snowballs skipping through a monster between frames. */
export function segmentHitsSphere(from: Vec3, to: Vec3, center: Vec3, radius: number) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z
  const lengthSq = dx * dx + dy * dy + dz * dz
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1,
    ((center.x - from.x) * dx + (center.y - from.y) * dy + (center.z - from.z) * dz) / lengthSq))
  return (from.x + dx * t - center.x) ** 2 + (from.y + dy * t - center.y) ** 2 +
    (from.z + dz * t - center.z) ** 2 <= radius * radius
}

export function movementVector(forward: number, sideways: number, yaw: number) {
  const length = Math.max(1, Math.hypot(forward, sideways))
  return { x: (forward * Math.sin(yaw) + sideways * Math.cos(yaw)) / length,
    z: (forward * Math.cos(yaw) - sideways * Math.sin(yaw)) / length }
}

/** Low ballistic arc to the target. Returns null for a target beyond the weapon's reach. */
export function aimedVelocity(from: Vec3, to: Vec3, speed: number, gravity: number): Vec3 | null {
  const dx = to.x - from.x, dz = to.z - from.z, dy = to.y - from.y
  const distance = Math.hypot(dx, dz)
  if (distance < .001) return { x: 0, y: Math.sign(dy) * speed, z: 0 }
  let slope = dy / distance
  if (gravity > 0) {
    const discriminant = speed ** 4 - gravity * (gravity * distance ** 2 + 2 * dy * speed ** 2)
    if (discriminant < 0) return null
    slope = (speed ** 2 - Math.sqrt(discriminant)) / (gravity * distance)
  }
  const horizontalSpeed = speed / Math.hypot(1, slope)
  return { x: dx / distance * horizontalSpeed, y: horizontalSpeed * slope, z: dz / distance * horizontalSpeed }
}

/** A consistent high arc for the game's snow grenades, with speed adjusted to the landing point. */
export function lobVelocity(from: Vec3, to: Vec3, maxSpeed: number, gravity: number): Vec3 | null {
  const dx = to.x - from.x, dz = to.z - from.z, distance = Math.hypot(dx, dz), rise = to.y - from.y
  if (distance < .1 || gravity <= 0) return null
  const angle = Math.PI * 55 / 180, cosine = Math.cos(angle)
  const denominator = 2 * cosine * cosine * (distance * Math.tan(angle) - rise)
  if (denominator <= 0) return null
  const speed = Math.sqrt(gravity * distance * distance / denominator)
  if (speed > maxSpeed) return null
  const horizontal = speed * cosine
  return { x: dx / distance * horizontal, y: speed * Math.sin(angle), z: dz / distance * horizontal }
}
