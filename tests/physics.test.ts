import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aimedVelocity, segmentBoxHit, segmentHitsSphere, segmentSphereHit, movementVector } from '../src/physics.ts'
import { AIM_ASSIST_ANGLE, bossForLevel, frostRequired, getWeapon, HOSE_RANGE, LEVEL_COUNT, levelRules, MONSTER_TYPES, splashDamage, unlockedWeapon, weaponsForLevel, WEAPONS } from '../src/rules.ts'
import { levelAvailable, nextUnbeatenLevel, parseCompletedLevels } from '../src/progress.ts'
import { ARENA_BOUNDS, COVER, RETREAT_LANDMARKS } from '../src/arena.ts'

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

test('weapons provide distinct rapid-fire and area-damage choices', () => {
  const [classic, flurry, cannon] = WEAPONS
  assert.ok(flurry.cooldown < classic.cooldown)
  assert.ok(cannon.damage > classic.damage)
  assert.ok(cannon.splash > 0)
  assert.ok(cannon.cooldown > classic.cooldown)
  assert.ok(cannon.damage / cannon.cooldown > flurry.damage / flurry.cooldown)
  assert.ok(cannon.damage >= 8)
})

test('every cleared level adds a unique, stronger weapon while keeping earlier gear', () => {
  let previousDps = getWeapon('cannon').damage / getWeapon('cannon').cooldown
  for (let level = 2; level <= LEVEL_COUNT; level++) {
    const current = weaponsForLevel(level), previous = weaponsForLevel(level - 1)
    assert.equal(current.length, previous.length + 1)
    assert.equal(new Set(current.map(weapon => weapon.id)).size, current.length)
    assert.ok(previous.every(weapon => current.some(item => item.id === weapon.id)))
    const reward = unlockedWeapon(level)
    assert.equal(reward.unlockLevel, level)
    assert.ok(reward.damage * reward.pellets / reward.cooldown > previousDps)
    previousDps = reward.damage * reward.pellets / reward.cooldown
  }
  assert.equal(unlockedWeapon(2).name, 'Ice hose')
  assert.equal(unlockedWeapon(2).mode, 'hose')
  assert.equal(unlockedWeapon(5).mode, 'beam')
})

test('aim assist requires a near-centered target and the hose reaches distant visible monsters', () => {
  assert.ok(AIM_ASSIST_ANGLE <= Math.PI / 60)
  assert.ok(HOSE_RANGE >= 24)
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
