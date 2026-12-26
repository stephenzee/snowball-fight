import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aimedVelocity, grenadeLandingPoint, lobVelocity, segmentBoxHit, segmentHitsSphere, segmentSphereHit, movementVector } from '../src/physics.ts'
import { AIM_ASSIST_ANGLE, bossForLevel, frostRequired, getWeapon, LEVEL_COUNT, levelRules, MONSTER_TYPES, splashDamage, weaponsForLevel } from '../src/rules.ts'
import { levelAvailable, nextUnbeatenLevel, parseCompletedLevels } from '../src/progress.ts'
import { ARENA_BOUNDS, COVER, RETREAT_LANDMARKS, SNIPER_HIDE, surfaceHeightAt } from '../src/arena.ts'

test('a fast snowball hits a monster even when it crosses the whole target between frames', () => {
  assert.equal(segmentHitsSphere({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 12 }, { x: 0, y: 1, z: 6 }, .8), true)
})

test('shots above or beside a monster miss, and a target behind the shot cannot be hit', () => {
  const target = { x: 0, y: 1, z: 6 }
  assert.equal(segmentHitsSphere({ x: 0, y: 3, z: 0 }, { x: 0, y: 3, z: 12 }, target, .8), false)
  assert.equal(segmentHitsSphere({ x: 2, y: 1, z: 0 }, { x: 2, y: 1, z: 12 }, target, .8), false)
  assert.equal(segmentHitsSphere({ x: 0, y: 1, z: 8 }, { x: 0, y: 1, z: 12 }, target, .8), false)
})

test('stationary snowballs handle overlap without dividing by zero', () => {
  const point = { x: 0, y: 1, z: 6 }
  assert.equal(segmentHitsSphere(point, point, point, .8), true)
  assert.equal(segmentHitsSphere(point, point, { ...point, x: 2 }, .8), false)
})

test('moving diagonally has the same speed as walking straight', () => {
  const move = movementVector(1, 1, .7)
  assert.ok(Math.abs(Math.hypot(move.x, move.z) - 1) < 1e-10)
})

test('movement follows the viewing direction after turning', () => {
  const move = movementVector(1, 0, Math.PI / 2)
  assert.ok(Math.abs(move.x - 1) < 1e-10)
  assert.ok(Math.abs(move.z) < 1e-10)
})

test('the first four levels have different settings and strictly tougher freezes', () => {
  const levels = [1, 2, 3, 4].map(levelRules)
  assert.equal(new Set(levels.map(level => level.setting.type)).size, 4)
  for (let i = 1; i < levels.length; i++) {
    assert.ok(levels[i].frostNeeded > levels[i - 1].frostNeeded)
    assert.ok(levels[i].projectileSpeed > levels[i - 1].projectileSpeed)
    assert.ok(levels[i].movementSpeed > levels[i - 1].movementSpeed)
    assert.ok(levels[i].attackInterval < levels[i - 1].attackInterval)
  }
  assert.equal(levelRules(5).setting.name, levelRules(1).setting.name)
  assert.ok(levelRules(5).frostNeeded > levelRules(4).frostNeeded)
})

test('every level offers three distinct weapon roles', () => {
  for (let level = 1; level <= LEVEL_COUNT; level++) {
    const weapons = weaponsForLevel(level)
    assert.deepEqual(weapons.map(weapon => weapon.id), ['rifle', 'grenade', 'rocket'])
    assert.equal(weapons[0].gravity, 0)
    assert.ok(weapons[0].speed >= 100)
    assert.ok(weapons[1].gravity > 0 && weapons[1].splash >= 3)
    assert.ok(weapons[1].range >= 90 && weapons[2].range > weapons[1].range)
  }
  assert.ok(getWeapon('rocket').range > getWeapon('rifle').range)
  assert.ok(getWeapon('rocket').cooldown > getWeapon('grenade').cooldown)
})

test('level rewards improve all three weapons without adding more guns or heat cost', () => {
  for (let level = 2; level <= LEVEL_COUNT; level++) for (const id of ['rifle', 'grenade', 'rocket'] as const) {
    assert.ok(getWeapon(id, level).damage > getWeapon(id, level - 1).damage)
    assert.equal(getWeapon(id, level).heat, getWeapon(id, 1).heat)
  }
  assert.ok(AIM_ASSIST_ANGLE <= Math.PI / 60)
})

test('rifle freezes need repeated accurate hits and monster strength still matters', () => {
  let previousHits = 0
  for (let level = 1; level <= LEVEL_COUNT; level++) {
    const rifle = getWeapon('rifle', level)
    const hits = Math.ceil(frostRequired(level, 'puff') / rifle.damage)
    assert.ok(hits >= 3 && hits <= 5)
    assert.ok(hits >= previousHits)
    assert.ok(Math.ceil(frostRequired(level, 'yeti') / rifle.damage) > hits)
    previousHits = hits
  }
})

test('pointing at the snow places the grenade ring at that sight line, with near and far limits', () => {
  const origin = { x: 3, y: 1.65, z: -10 }
  for (const distance of [4, 12, 24, 32]) {
    const point = grenadeLandingPoint(origin, Math.PI / 2, -1.6 / distance, 32)
    assert.ok(Math.abs(point.x - (3 + distance)) < 1e-8)
    assert.ok(Math.abs(point.z + 10) < 1e-8)
    assert.equal(point.y, .05)
  }
  assert.equal(grenadeLandingPoint(origin, 0, 0, 32).z, 22)
  assert.equal(grenadeLandingPoint(origin, 0, 1, 32).z, 22)
  assert.equal(grenadeLandingPoint(origin, 0, -10, 32).z, -7)
})

test('rockets cover 120 metres in a straight flight and trade rate of fire for impact power', () => {
  const rocket = getWeapon('rocket'), rifle = getWeapon('rifle')
  assert.equal(rocket.gravity, 0)
  assert.ok(rocket.speed * rocket.lifetime >= rocket.range)
  assert.ok(rocket.range >= 120 && rocket.splash > 0 && rocket.splash < getWeapon('grenade').splash)
  assert.ok(rocket.damage > rifle.damage && rocket.damage / rocket.cooldown < rifle.damage / rifle.cooldown)
})

test('snow grenades use a high arc and land accurately at short and long ranges', () => {
  for (const distance of [8, 20, 32, 62, 90]) {
    const from = { x: 0, y: 1.65, z: 0 }, to = { x: 0, y: .12, z: distance }
    const weapon = getWeapon('grenade'), velocity = lobVelocity(from, to, weapon.speed, weapon.gravity)!
    assert.ok(velocity && velocity.y > velocity.z)
    const time = distance / velocity.z
    assert.ok(Math.abs(from.y + velocity.y * time - .5 * weapon.gravity * time ** 2 - to.y) < 1e-8)
    assert.ok(Math.hypot(velocity.x, velocity.y, velocity.z) <= weapon.speed)
  }
  assert.equal(lobVelocity({ x: 0, y: 1.65, z: 0 }, { x: 0, y: .12, z: 100 }, 25, 18), null)
})

test('a high-arc grenade clears a wall that blocks a straight rifle shot', () => {
  const from = { x: 0, y: 1.65, z: 0 }, to = { x: 0, y: .12, z: 10 }
  const wall = { min: { x: -2, y: 0, z: 3 }, max: { x: 2, y: 2, z: 4 } }
  assert.ok(segmentBoxHit(from, to, wall) !== null)
  const velocity = lobVelocity(from, to, 25, 18)!
  let previous = from
  for (let time = .02; time <= 10 / velocity.z; time += .02) {
    const next = { x: 0, y: from.y + velocity.y * time - 9 * time ** 2, z: velocity.z * time }
    assert.equal(segmentBoxHit(previous, next, wall, .16), null)
    previous = next
  }
})

test('eight-level campaign has two different bosses at the midpoint and finale', () => {
  assert.equal(LEVEL_COUNT, 8)
  assert.equal(bossForLevel(4), 'boss-yeti')
  assert.equal(bossForLevel(8), 'boss-wizard')
  assert.equal(bossForLevel(3), null)
  assert.ok(frostRequired(4, 'boss-yeti') > 10 * frostRequired(4, 'puff'))
  assert.ok(frostRequired(8, 'boss-wizard') > frostRequired(4, 'boss-yeti'))
})

test('splash weakens toward the edge of a blast and never reaches beyond it', () => {
  assert.equal(splashDamage(8, 0, 3), 8)
  assert.equal(splashDamage(8, 3, 3), 2)
  assert.equal(splashDamage(8, 3.01, 3), 0)
})

test('monster species have different toughness, mobility, and attacks', () => {
  assert.ok(frostRequired(3, 'yeti') > frostRequired(3, 'puff'))
  assert.ok(MONSTER_TYPES.hopper.moveSpeed > MONSTER_TYPES.puff.moveSpeed)
  assert.ok(MONSTER_TYPES.yeti.scale > MONSTER_TYPES.hopper.scale)
  assert.equal(MONSTER_TYPES.yeti.damage, 2)
  assert.equal(MONSTER_TYPES.wizard.pellets, 3)
})

test('assisted aim compensates for gravity and reaches the monster center', () => {
  const from = { x: 2, y: 1.65, z: 0 }, target = { x: 7, y: .8, z: 18 }
  const gravity = 3.2, speed = 26
  const velocity = aimedVelocity(from, target, speed, gravity)!
  const flight = (target.z - from.z) / velocity.z
  assert.ok(Math.abs(from.x + velocity.x * flight - target.x) < 1e-8)
  assert.ok(Math.abs(from.y + velocity.y * flight - .5 * gravity * flight ** 2 - target.y) < 1e-8)
  assert.ok(Math.abs(Math.hypot(velocity.x, velocity.y, velocity.z) - speed) < 1e-8)
})

test('assisted aim handles a gravity-free ray and unreachable ballistic targets', () => {
  const velocity = aimedVelocity({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 20 }, 30, 0)!
  assert.deepEqual(velocity, { x: 0, y: 0, z: 30 })
  assert.equal(aimedVelocity({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 1000 }, 10, 9.8), null)
})

test('a snow fort catches fast shots, while shots above or beside it miss', () => {
  const wall = { min: { x: -2, y: 0, z: 4 }, max: { x: 2, y: 2, z: 5 } }
  assert.equal(segmentBoxHit({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 10 }, wall), .4)
  assert.equal(segmentBoxHit({ x: 3, y: 1, z: 0 }, { x: 3, y: 1, z: 10 }, wall), null)
  assert.equal(segmentBoxHit({ x: 0, y: 3, z: 0 }, { x: 0, y: 3, z: 10 }, wall), null)
  assert.ok(segmentBoxHit({ x: 2.1, y: 1, z: 0 }, { x: 2.1, y: 1, z: 10 }, wall, .2) !== null)
})

test('the first impact stops a missile at cover before it reaches the player', () => {
  const from = { x: 0, y: 1, z: 10 }, to = { x: 0, y: 1, z: 0 }
  const cover = segmentBoxHit(from, to, { min: { x: -2, y: 0, z: 4 }, max: { x: 2, y: 2, z: 5 } }, .15)!
  const player = segmentSphereHit(from, to, { x: 0, y: 1, z: 1 }, .65)!
  assert.ok(cover < player)
  assert.equal(segmentBoxHit({ x: 0, y: 1, z: 4.5 }, { x: 0, y: 1, z: 4.5 }, { min: { x: -2, y: 0, z: 4 }, max: { x: 2, y: 2, z: 5 } }), 0)
})

test('progress parsing keeps only unique, valid completed levels and tolerates damaged storage', () => {
  assert.deepEqual(parseCompletedLevels('[2,1,2,0,9,"3",1.5,null]'), [1, 2])
  assert.deepEqual(parseCompletedLevels('{bad json'), [])
  assert.deepEqual(parseCompletedLevels('null'), [])
})

test('clearing a level unlocks the next while earlier completed levels remain replayable', () => {
  assert.equal(levelAvailable(1, []), true)
  assert.equal(levelAvailable(2, []), false)
  assert.equal(levelAvailable(1, [1, 2]), true)
  assert.equal(levelAvailable(3, [1, 2]), true)
  assert.equal(levelAvailable(4, [1, 2]), false)
  assert.equal(nextUnbeatenLevel([1, 2]), 3)
  assert.equal(nextUnbeatenLevel([1, 2, 3, 4, 5, 6, 7, 8]), 1)
})

test('the expanded arena has a deep retreat area and two solid landmarks behind the start', () => {
  assert.ok(ARENA_BOUNDS.minZ <= -40)
  assert.ok(ARENA_BOUNDS.maxX - ARENA_BOUNDS.minX >= 50)
  assert.ok(RETREAT_LANDMARKS.igloo.z < -12 && RETREAT_LANDMARKS.plane.z < -12)
  assert.ok(COVER.some(part => part.type === 'igloo'))
  assert.ok(COVER.some(part => part.type === 'plane'))
  assert.ok(COVER.every(part => part.min.x < part.max.x && part.min.y < part.max.y && part.min.z < part.max.z))
})

test('the broken igloo has an open entrance, a solid side wall, and an overhead roof', () => {
  const { x, z } = RETREAT_LANDMARKS.igloo
  const parts = COVER.filter(part => part.type === 'igloo')
  assert.ok(parts.every(part => segmentBoxHit({ x, y: 1.1, z: z + 5 }, { x, y: 1.1, z }, part) === null))
  assert.ok(parts.some(part => segmentBoxHit({ x: x - 8, y: 1.1, z }, { x, y: 1.1, z }, part) !== null))
  assert.ok(parts.some(part => segmentBoxHit({ x, y: 6, z: z - 1 }, { x, y: 1.1, z: z - 1 }, part) !== null))
})


test('grenades reach the rear-cover firing distances with a wider and stronger blast', () => {
  const oldDamage = [10, 16, 24, 36, 52, 76, 108, 144]
  for (let level = 1; level <= LEVEL_COUNT; level++) {
    const grenade = getWeapon('grenade', level)
    assert.equal(grenade.damage, oldDamage[level - 1] * 1.5)
    assert.equal(grenade.splash, 6)
    for (const height of [1.65, 4.65]) {
      const velocity = lobVelocity({ x: 0, y: height, z: 0 }, { x: 0, y: .05, z: grenade.range }, grenade.speed, grenade.gravity)
      assert.ok(velocity)
      const time = grenade.range / velocity.z
      assert.ok(time < grenade.lifetime)
      assert.ok(Math.abs(height + velocity.y * time - .5 * grenade.gravity * time ** 2 - .05) < 1e-8)
    }
  }
})

test('the sniper hide is three metres up with a continuous walkable ramp', () => {
  const h = SNIPER_HIDE, rampX = (h.ramp.minX + h.ramp.maxX) / 2
  assert.equal(surfaceHeightAt(-17, -35), 3)
  assert.equal(surfaceHeightAt(rampX, h.ramp.maxZ), 0)
  assert.equal(surfaceHeightAt(rampX, (h.ramp.maxZ + h.ramp.topZ) / 2), 1.5)
  assert.equal(surfaceHeightAt(rampX, h.ramp.topZ), 3)
  assert.equal(surfaceHeightAt(0, 0), 0)
  assert.equal(surfaceHeightAt(h.minX - .1, -38), 0)
  assert.ok(COVER.some(part => part.type === 'ramp'))
})

test('the hide stops frontal and overhead shots while its forward firing position stays open', () => {
  const parts = COVER.filter(part => part.type === 'hide')
  const player = { x: -17, y: 4.1, z: -34.5 }
  assert.ok(parts.some(part => segmentBoxHit({ ...player, z: -20 }, player, part, .14) !== null))
  assert.ok(parts.some(part => segmentBoxHit({ x: -17, y: 10, z: -38 }, { x: -17, y: 4.1, z: -38 }, part, .14) !== null))
  assert.ok(parts.every(part => segmentBoxHit({ ...player, y: 4.65 }, { x: -17, y: 1.05, z: 20 }, part, .065) === null))
  const origin = { ...player, y: 4.65 }, target = { x: -17, y: .05, z: 20 }, grenade = getWeapon('grenade')
  const velocity = lobVelocity(origin, target, grenade.speed, grenade.gravity)
  assert.ok(velocity)
  let previous = origin
  for (let time = .02; time < 54.5 / velocity.z; time += .02) {
    const next = { x: -17, y: origin.y + velocity.y * time - .5 * grenade.gravity * time ** 2, z: origin.z + velocity.z * time }
    assert.ok(parts.every(part => segmentBoxHit(previous, next, part, grenade.radius) === null))
    previous = next
  }
})
