/* global process */
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

// Run the local Vite server first. Uses installed Chrome; no browser download is needed.
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => { HTMLCanvasElement.prototype.requestPointerLock = undefined })
  await page.goto(process.env.SNOWDAY_URL ?? 'http://localhost:5174/')
  await page.getByRole('button', { name: 'Let’s play' }).click()
  await page.getByRole('button', { name: 'Disable auto-fire' }).waitFor()
  await page.keyboard.press('KeyF')
  await page.getByRole('button', { name: 'Enable auto-fire' }).waitFor()
  assert.equal(await page.getByRole('meter', { name: 'Weapon heat' }).getAttribute('aria-valuenow'), '0')
  assert.equal(await page.getByRole('group', { name: 'Choose a weapon', exact: true }).getByRole('button').count(), 3)
  await page.getByRole('button', { name: 'Equip Snow Grenade Launcher', exact: true }).click()
  assert.equal(await page.getByRole('button', { name: 'Equip Snow Grenade Launcher', exact: true }).getAttribute('aria-pressed'), 'true')
  const canvasBounds = await page.locator('canvas').boundingBox()
  await page.mouse.move(canvasBounds.x + canvasBounds.width / 2, canvasBounds.y + canvasBounds.height / 2)
  await page.mouse.wheel(0, 120)
  await page.waitForFunction(() => document.querySelector('[aria-label="Equip Snow Rocket Launcher"]')?.getAttribute('aria-pressed') === 'true')
  await page.waitForTimeout(190)
  await page.mouse.wheel(0, -120)
  await page.waitForFunction(() => document.querySelector('[aria-label="Equip Snow Grenade Launcher"]')?.getAttribute('aria-pressed') === 'true')
  await page.mouse.click(canvasBounds.x + canvasBounds.width / 2, canvasBounds.y + canvasBounds.height / 2, { button: 'middle' })
  await page.waitForFunction(() => document.querySelector('[aria-label="Equip Snow Rocket Launcher"]')?.getAttribute('aria-pressed') === 'true')
  await page.keyboard.press('Digit2')
  await page.keyboard.press('Space')
  await page.locator('.grenade-feedback').waitFor()
  assert.match(await page.locator('.grenade-feedback').innerText(), /GRENADE AWAY/)
  assert.match(await page.locator('.aim-guide').innerText(), /90 m.*6 m/)

  await page.keyboard.press('Digit1')
  await page.keyboard.press('KeyE')
  assert.equal(await page.getByRole('button', { name: 'Lower trash can lid shield' }).getAttribute('aria-pressed'), 'true')
  await page.keyboard.press('KeyE')
  await page.keyboard.press('Escape')
  await page.getByRole('dialog', { name: 'Pick your next snow day.' }).waitFor()
  assert.equal(await page.locator('.level-card').count(), 8)
  assert.equal(await page.locator('.level-card.unbeaten').count(), 8)
  await page.getByRole('button', { name: 'Resume level 1', exact: true }).click()
  await page.keyboard.press('KeyP')
  await page.waitForSelector('.mode-paused')

  const checks = await page.evaluate(async () => {
    const { SnowGame } = await import('/src/game.ts')
    const { frostRequired, getWeapon, levelRules, MONSTER_TYPES } = await import('/src/rules.ts')
    const { ARENA_BOUNDS, COVER, RETREAT_LANDMARKS, SNIPER_HIDE } = await import('/src/arena.ts')
    const canvas = document.createElement('canvas')
    canvas.style.cssText = 'width:1000px;height:700px;position:fixed;left:-9999px'
    document.body.append(canvas)
    let sawOverheat = false
    const game = new SnowGame(canvas, state => { sawOverheat ||= state.overheated })
    cancelAnimationFrame(game.frame)
    game.lockMouse = () => {}
    const checks = {}
    const step = duration => { for (let i = 0; i < duration / .016; i++) { game.time += .016; game.update(.016) } }
    const prepare = (level, distance = 12) => {
      game.resetLevel(level); game.state.autoFire = false; game.selectWeapon('rifle')
      game.monsters.forEach((monster, i) => {
        monster.homeX = monster.x = 100 + i * 5; monster.homeZ = monster.z = 10; monster.nextAttack = Infinity
      })
      const target = game.monsters[0]
      target.homeX = target.x = 0; target.homeZ = target.z = distance
      game.camera.pitch = (game.monsterCenter(target).y - 1.65) / distance * game.focal
      return target
    }

    let target = prepare(1)
    target.homeX = target.x = 12; game.camera.pitch = 0; game.selectWeapon('rifle')
    game.throwSnowball()
    const firstShot = game.balls[0]
    checks.rifleHasNoSpreadOrDrop = game.balls.length === 1 && firstShot.vx === 0 && firstShot.vy === 0 && firstShot.vz === 100 && firstShot.gravity === 0
    step(.49); game.throwSnowball()
    checks.rifleRepeatableAccuracy = game.balls.filter(ball => ball.owner === 'player').every(ball => ball.vx === 0 && ball.vy === 0 && ball.vz === 100)
    target = prepare(1)
    game.selectWeapon('rifle'); game.throwSnowball(); step(.2)
    checks.rifleRequiresRepeatHits = !target.frozen && target.hits > 0 && game.state.frozen === 0
    step(.3); game.throwSnowball(); step(.49); game.throwSnowball(); step(.2)
    checks.preciseRepeatHitsFreeze = target.frozen && game.state.frozen === 1

    target = prepare(1, 24)
    game.selectWeapon('grenade'); game.camera.pitch = -1.6 / 24 * game.focal; game.throwSnowball()
    const grenade = game.balls[0]
    checks.grenadeUsesHighArc = grenade.vy > Math.hypot(grenade.vx, grenade.vz) && grenade.gravity > 0 && grenade.splash > 0
    step(2.2)
    checks.grenadeReachesAimedTarget = target.frozen && game.blasts.length > 0

    target = prepare(1, 20)
    game.selectWeapon('grenade'); game.camera.pitch = -1.6 / 20 * game.focal
    const predicted = game.grenadePrediction().impact
    game.throwSnowball()
    checks.grenadeLaunchIsVisible = game.state.grenadesInFlight === 1 && game.balls[0].radius >= .24 && game.time - game.shotTimes.grenade < .01
    step(.3)
    checks.grenadeTrailAndFlightPersist = game.balls[0]?.trail.length > 5 && game.state.grenadesInFlight === 1
    // Hide the target only after launch so the impact location can be compared to the ring.
    target.x = target.homeX = 100
    step(2.2)
    const blast = game.blasts[0]
    checks.previewMatchesActualLanding = !!blast && Math.hypot(blast.x - predicted.x, blast.z - predicted.z) < .1
    checks.grenadeFlightEndsAtImpact = game.state.grenadesInFlight === 0 && game.blasts.length > 0

    target = prepare(1, 100)
    target.homeX = target.x = 22; game.camera.x = 22
    game.selectWeapon('rocket'); game.throwSnowball()
    const rocket = game.balls[0]
    checks.rocketHasStraightLongFlight = rocket.gravity === 0 && rocket.vz > 47 && rocket.splash > 0
    step(1.85)
    checks.rocketStillTravelsBeyondRifleReach = game.balls.some(ball => ball.weapon === 'rocket' && ball.z > 85)
    step(.4)
    checks.rocketHitsAtLongRange = target.hits > 0 && !target.frozen
    game.throwSnowball(); step(2.2)
    checks.rocketCanFreezeAtLongRange = target.frozen

    target = prepare(1, 14)
    target.homeX = target.x = Math.tan(Math.PI / 18) * 14
    game.state.autoFire = true; step(.6)
    checks.noWideAutoAim = target.hits === 0 && game.shotTimes.rifle === -10
    game.camera.yaw = Math.atan2(target.x, target.z)
    game.camera.pitch = (game.monsterCenter(target).y - 1.65) / Math.hypot(target.x, target.z) * game.focal
    step(.8)
    checks.aimedAutoFireWorks = target.hits > 0

    prepare(1); sawOverheat = false
    game.camera.x = 23; game.camera.yaw = Math.PI; game.camera.pitch = 0
    game.selectWeapon('rifle'); game.setFiring(true); step(6)
    checks.longerRifleBursts = !sawOverheat && !game.state.overheated && game.state.heat > 0
    step(34); game.setFiring(false)
    checks.overheatingStillExists = sawOverheat
    const rifleHeat = game.temperatures.rifle
    game.selectWeapon('grenade')
    checks.weaponsHaveIndependentHeat = game.state.heat === 0 && !game.state.overheated
    const before = game.balls.length; game.throwSnowball()
    checks.otherWeaponWorksWhileCooling = game.balls.length === before + 1
    step(.5)
    checks.inactiveWeaponCools = game.temperatures.rifle < rifleHeat
    const remainingHeat = game.temperatures.rifle; game.selectWeapon('rifle')
    checks.switchDoesNotEraseOwnHeat = game.state.heat === remainingHeat
    step(6)
    checks.heatRecovers = !game.state.overheated && game.state.heat === 0

    prepare(1)
    const shieldShot = (front = true, damage = 1) => ({ x: 0, y: 1.1, z: front ? 5 : -5, vx: 0, vy: 0, vz: front ? -400 : 400, gravity: 0, life: 2, owner: 'monster', damage, radius: .14, splash: 0 })
    game.camera.pitch = 0; game.toggleShield()
    game.balls.push(shieldShot()); step(.016)
    checks.lidBlocksFrontalHit = game.state.hearts === 5 && game.state.shieldEnergy < 100
    const shieldHeat = game.state.heat, shotsBeforeShield = game.balls.length
    game.throwSnowball()
    checks.raisedLidPreventsFiring = game.balls.length === shotsBeforeShield && game.state.heat === shieldHeat
    game.balls.push(shieldShot(false)); step(.016)
    checks.lidDoesNotBlockRearHits = game.state.hearts === 4
    prepare(1); game.camera.pitch = 0; game.toggleShield()
    for (let i = 0; i < 4; i++) { game.balls.push(shieldShot()); step(.016) }
    checks.lidCanExhaust = game.state.shieldBroken && !game.state.shieldRaised && game.state.shieldEnergy === 0 && game.state.hearts === 5
    step(4)
    checks.lidRecharges = !game.state.shieldBroken && game.state.shieldEnergy >= 30

    prepare(1); game.keys.add('KeyW'); game.setFiring(true); game.toggleShield()
    const mapZ = game.camera.z, mapSeconds = game.state.seconds
    game.showLevels(); step(.5)
    checks.levelMapPausesRun = game.state.mode === 'levels' && game.state.canResume && game.camera.z === mapZ && game.state.seconds === mapSeconds && !game.state.shieldRaised
    game.resume()
    checks.levelMapCanResume = game.state.mode === 'playing'
    game.showLevels(); game.returnHome()
    checks.canLeaveLevel = game.state.mode === 'ready' && !game.state.canResume && game.state.shieldEnergy === 100

    // Fire a missile that crosses the wall and player within a single simulation frame.
    const fort = COVER[0], fortX = (fort.min.x + fort.max.x) / 2
    prepare(1); game.camera.x = fortX; game.camera.z = 2.5
    const incoming = x => ({ x, y: 1.1, z: 8, vx: 0, vy: 0, vz: -400, gravity: 0, life: 2, owner: 'monster', damage: 1, radius: .14, splash: 0 })
    game.balls.push(incoming(fortX)); step(.016)
    checks.fortBlocksFastEnemyShot = game.state.hearts === 5 && game.balls.length === 0
    prepare(1); game.camera.x = fort.max.x + .9; game.camera.z = 2.5
    game.balls.push(incoming(game.camera.x)); step(.016)
    checks.exposedPlayerStillGetsHit = game.state.hearts === 4
    target = prepare(1, 6.3); target.homeX = target.x = fortX
    game.camera.x = fortX; game.camera.z = 2.5; game.camera.pitch = 0
    checks.noAutoAimThroughCover = game.assistedTarget() === null
    game.selectWeapon('rifle'); game.throwSnowball(); step(.25)
    game.frostBlast(fortX, 1.1, fort.min.z - .1, 10, 3.2)
    checks.fortBlocksShotsAndSplash = target.hits === 0 && game.balls.length === 0
    prepare(1); game.camera.x = fortX; game.camera.z = 2.5
    game.keys.add('KeyW'); step(1); game.keys.clear()
    checks.fortIsSolid = game.camera.z <= fort.min.z - .29
    game.keys.add('KeyA'); step(1); game.keys.clear()
    game.keys.add('KeyW'); step(1); game.keys.clear()
    checks.playerCanDodgeAroundFort = game.camera.z > fort.max.z && game.camera.x < fort.min.x
    target = prepare(1, 10.5); target.homeX = target.x = fortX
    game.camera.x = fortX; game.camera.z = 2.5; game.camera.pitch = -1.6 / 8 * game.focal
    game.selectWeapon('grenade'); game.throwSnowball(); step(2)
    checks.grenadeLobsOverSolidCover = target.frozen
    target = prepare(1, 6.3); target.homeX = target.x = fortX
    game.camera.x = fortX; game.camera.z = 2.5; game.camera.pitch = 0
    game.selectWeapon('rocket'); game.throwSnowball(); step(.3)
    checks.coverBlocksRocketAndBlast = target.hits === 0 && game.balls.length === 0 && game.blasts.length > 0

    target = prepare(1, 20)
    game.selectWeapon('grenade'); game.camera.pitch = -1.6 / 20 * game.focal
    game.state.autoFire = true; step(.1)
    checks.grenadeAutoFireUsesBlastRing = game.shotTimes.grenade > -10 && game.state.grenadesInFlight === 1


    prepare(1); game.camera.x = 23; game.keys.add('KeyS'); step(13); game.keys.clear()
    checks.deepRetreatSpace = game.camera.z === ARENA_BOUNDS.minZ && game.camera.z < -40
    game.movePlayer(-1000, 0)
    checks.widerRetreatSpace = game.camera.x === ARENA_BOUNDS.minX && game.camera.x < -20
    const igloo = RETREAT_LANDMARKS.igloo
    prepare(1); game.camera.x = igloo.x; game.camera.z = igloo.z + 5
    game.movePlayer(0, -5)
    checks.iglooEntranceIsWalkable = game.camera.z < igloo.z + .1
    game.movePlayer(-20, 0)
    checks.iglooWallIsSolid = game.camera.x > igloo.x - 3 && game.camera.x < igloo.x - 1
    game.camera.x = igloo.x; game.camera.z = igloo.z
    game.balls.push({ ...incoming(igloo.x - 8), x: igloo.x - 8, z: igloo.z, vx: 700, vz: 0 }); step(.016)
    checks.iglooStopsEnemyShot = game.state.hearts === 5 && game.balls.length === 0
    game.camera.z = igloo.z - 1
    game.balls.push({ ...incoming(igloo.x), x: igloo.x, y: 6, z: igloo.z - 1, vx: 0, vy: -500, vz: 0 }); step(.016)
    checks.iglooRoofStopsLob = game.state.hearts === 5 && game.balls.length === 0
    const plane = RETREAT_LANDMARKS.plane
    prepare(1); game.camera.x = plane.x + 3; game.camera.z = plane.z - 2
    game.balls.push({ ...incoming(plane.x - 6), x: plane.x - 6, z: plane.z - 2, vx: 700, vz: 0 }); step(.016)
    checks.planeStopsEnemyShot = game.state.hearts === 5 && game.balls.length === 0
    game.camera.x = plane.x - 4; game.movePlayer(8, 0)
    checks.planeBodyIsSolid = game.camera.x < plane.x - 1.3

    // Real level-8 shot from behind the deep rear barricade to the final boss.
    prepare(8)
    const coveredQueen = game.monsters.find(monster => monster.kind === 'boss-wizard')
    game.monsters.forEach(monster => { monster.x = monster.homeX = 200; monster.z = monster.homeZ = 200 })
    coveredQueen.x = coveredQueen.homeX = 0; coveredQueen.z = coveredQueen.homeZ = 25
    game.camera.x = -1.5; game.camera.z = -37
    const queenDistance = Math.hypot(coveredQueen.x - game.camera.x, coveredQueen.z - game.camera.z)
    game.camera.yaw = Math.atan2(coveredQueen.x - game.camera.x, coveredQueen.z - game.camera.z)
    game.camera.pitch = (game.monsterCenter(coveredQueen).y - game.eyeHeight()) / queenDistance * game.focal
    game.selectWeapon('rifle')
    checks.rearBarricadeStillBlocksStraightSight = game.assistedTarget() === null
    game.selectWeapon('grenade')
    checks.grenadeCanSelectTargetBehindCover = game.assistedTarget() === coveredQueen && !game.grenadePrediction().blocked
    game.throwSnowball(); step(4.5)
    checks.level8CoveredGrenadeDamagesQueen = coveredQueen.hits > 0 && game.state.hearts === 5

    target = prepare(8, 24)
    target.homeX = target.x = 0
    const neighbor = game.monsters[1]; neighbor.homeX = neighbor.x = 4.5; neighbor.homeZ = neighbor.z = 24
    const grenadeKit = getWeapon('grenade', 8)
    game.frostBlast(0, .05, 24, grenadeKit.damage, grenadeKit.splash)
    checks.widerBlastHitsSpreadOutMonsters = target.frozen && neighbor.hits > 0

    // Walk the real ramp, turn onto the deck, and descend without a jump or teleport.
    prepare(8)
    const rampX = (SNIPER_HIDE.ramp.minX + SNIPER_HIDE.ramp.maxX) / 2
    game.camera.x = rampX; game.camera.z = -19
    for (let i = 0; i < 145; i++) game.movePlayer(0, -.1)
    checks.rampRaisesPlayerView = Math.abs(game.eyeHeight() - 4.65) < .001
    for (let i = 0; i < 50; i++) game.movePlayer(.1, 0)
    checks.hideEntranceWalkable = game.camera.x > SNIPER_HIDE.minX + 2 && game.state.elevation === 3
    for (let i = 0; i < 50; i++) game.movePlayer(-.1, 0)
    for (let i = 0; i < 145; i++) game.movePlayer(0, .1)
    checks.rampReturnsToGround = Math.abs(game.eyeHeight() - 1.65) < .001
    game.camera.x = -17; game.camera.z = -29; game.movePlayer(0, -10)
    checks.cannotWalkThroughRaisedDeck = game.camera.z > SNIPER_HIDE.maxZ && game.state.elevation === 0

    target = prepare(8, 15); target.x = target.homeX = -17
    game.camera.x = -17; game.camera.z = -34.5
    game.camera.pitch = (game.monsterCenter(target).y - game.eyeHeight()) / (target.z - game.camera.z) * game.focal
    game.selectWeapon('rifle'); game.state.autoFire = true; step(3)
    checks.rifleFiresFromElevatedHide = target.hits > 0
    checks.elevatedMuzzleMatchesPlayer = game.eyeHeight() === 4.65 && game.state.elevation === 3

    target = prepare(8, 20); target.x = target.homeX = -17
    game.camera.x = -17; game.camera.z = -34.5
    game.camera.pitch = (game.monsterCenter(target).y - game.eyeHeight()) / (target.z - game.camera.z) * game.focal
    game.selectWeapon('grenade'); game.throwSnowball(); step(4)
    checks.grenadeClearsHideForwardOpening = target.frozen

    prepare(8); game.camera.x = -17; game.camera.z = -34.5
    game.balls.push({ ...incoming(-17), y: 4.1, z: -20 }); step(.06)
    checks.hideFrontWallProtectsPlayer = game.state.hearts === 5 && game.balls.length === 0
    game.camera.z = -38
    game.balls.push({ ...incoming(-17), y: 10, z: -38, vx: 0, vy: -500, vz: 0 }); step(.016)
    checks.hideRoofBlocksOverheadShot = game.state.hearts === 5 && game.balls.length === 0
    game.camera.z = -34.5
    game.balls.push({ ...incoming(-17), y: 4.1, z: -33, vz: -100 }); step(.016)
    checks.exposedElevatedPlayerCanStillBeHit = game.state.hearts === 4

    // The user's balance preference: keep every original level-8 enemy firing rule.
    prepare(8)
    const unchangedQueen = game.monsters.find(monster => monster.kind === 'boss-wizard')
    const random = Math.random; Math.random = () => 0
    game.balls = []; game.monsterThrow(unchangedQueen)
    checks.queenNormalFireUnchanged = game.balls.length === 5 && Math.abs(unchangedQueen.nextAttack - game.elapsed - 1.0725) < 1e-8
    unchangedQueen.hits = frostRequired(8, unchangedQueen.kind) / 2
    game.balls = []; game.monsterThrow(unchangedQueen)
    checks.queenEnragedFireUnchanged = game.balls.length === 7 && Math.abs(unchangedQueen.nextAttack - game.elapsed - .6435) < 1e-8
    checks.level8EnemySpeedUnchanged = Math.abs(levelRules(8).projectileSpeed - 16.1) < 1e-8
    Math.random = random

    game.resetLevel(4); game.state.autoFire = false
    game.monsters.forEach(monster => { monster.nextAttack = Infinity })
    const baron = game.monsters.find(monster => monster.kind === 'boss-yeti')
    checks.midpointBoss = !!baron && game.state.boss.name === 'Baron Brr'
    game.hit(baron, 8)
    checks.bossArmor = baron.hits > 0 && baron.hits < 8
    baron.hits = frostRequired(4, baron.kind) / 2
    game.balls = []; game.monsterThrow(baron); game.emit()
    checks.bossSecondPhase = game.state.boss.phase === 2 && game.balls.length === MONSTER_TYPES[baron.kind].pellets + 2

    game.resetLevel(8); game.state.autoFire = false
    const queen = game.monsters.find(monster => monster.kind === 'boss-wizard')
    checks.finalBoss = !!queen && game.state.boss.name === 'Queen Flurry'
    game.monsters.forEach(monster => game.hit(monster, 100000))
    checks.campaignCanFinish = game.state.mode === 'won' && game.state.frozen === game.state.total
    game.nextRound()
    checks.noNinthLevel = game.state.round === 8 && game.state.mode === 'won'
    game.restartCampaign()
    checks.replayResetsCampaign = game.state.round === 1 && game.state.score === 0 && game.state.hearts === 5 && game.state.weapon === 'rifle' && !game.state.boss
    game.destroy(); canvas.remove()
    return checks
  })
  assert.deepEqual(Object.entries(checks).filter(([, passed]) => !passed).map(([name]) => name), [], 'Game simulation regressions')

  // Completion unlocks the next level and survives a real reload of the application.
  const progressPage = await browser.newPage({ viewport: { width: 1200, height: 900 } })
  await progressPage.goto(process.env.SNOWDAY_URL ?? 'http://localhost:5174/')
  await progressPage.evaluate(async () => {
    const { SnowGame } = await import('/src/game.ts')
    const canvas = document.createElement('canvas'); canvas.style.cssText = 'width:600px;height:400px'; document.body.append(canvas)
    const game = new SnowGame(canvas, () => {}); cancelAnimationFrame(game.frame); game.lockMouse = () => {}
    game.resetLevel(1); game.monsters.forEach(monster => game.hit(monster, 100000)); game.destroy(); canvas.remove()
  })
  await progressPage.reload()
  await progressPage.getByRole('button', { name: 'Choose a level', exact: true }).click()
  const replay = progressPage.getByRole('button', { name: 'Play level 1: Frosty Forest', exact: true })
  const nextLevel = progressPage.getByRole('button', { name: 'Play level 2: Peppermint Village', exact: true })
  assert.equal(await replay.getAttribute('data-completed'), 'true')
  assert.equal(await nextLevel.getAttribute('data-completed'), 'false')
  assert.equal(await nextLevel.isEnabled(), true)
  assert.equal(await progressPage.getByRole('button', { name: 'Level 3: Aurora Lake (locked)', exact: true }).isDisabled(), true)
  await nextLevel.click()
  await progressPage.keyboard.press('Escape')
  await progressPage.getByRole('button', { name: 'Leave level & go home', exact: true }).click()
  await progressPage.getByRole('button', { name: 'Play level 2', exact: true }).waitFor()

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  mobile.on('pageerror', error => errors.push(error.message))
  await mobile.goto(process.env.SNOWDAY_URL ?? 'http://localhost:5174/')
  await mobile.getByRole('button', { name: 'Let’s play' }).tap()
  await mobile.getByRole('button', { name: 'Disable auto-fire' }).tap()
  await mobile.getByRole('button', { name: 'Equip Snow Grenade Launcher', exact: true }).tap()
  await mobile.getByRole('button', { name: 'Throw snowball', exact: true }).tap()
  await mobile.locator('.grenade-feedback').waitFor()
  await mobile.getByRole('button', { name: 'Equip Snow Rocket Launcher', exact: true }).tap()
  assert.equal(await mobile.getByRole('button', { name: 'Equip Snow Rocket Launcher', exact: true }).getAttribute('aria-pressed'), 'true')
  await mobile.getByRole('button', { name: 'Equip Frost Rifle', exact: true }).tap()
  assert.equal(await mobile.getByRole('button', { name: 'Equip Frost Rifle', exact: true }).getAttribute('aria-pressed'), 'true')
  await mobile.getByRole('button', { name: 'Raise trash can lid shield', exact: true }).tap()
  assert.equal(await mobile.getByRole('button', { name: 'Lower trash can lid shield', exact: true }).getAttribute('aria-pressed'), 'true')
  assert.equal(await mobile.getByRole('meter', { name: 'Weapon heat' }).isVisible(), true)
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await mobile.getByRole('button', { name: 'Open level map' }).tap()
  await mobile.getByRole('dialog', { name: 'Pick your next snow day.' }).waitFor()
  assert.equal(await mobile.locator('.level-card').count(), 8)
  await mobile.getByRole('button', { name: 'Leave level & go home' }).tap()
  const capturedMousePage = await browser.newPage({ viewport: { width: 1200, height: 900 } })
  await capturedMousePage.goto(process.env.SNOWDAY_URL ?? 'http://localhost:5174/')
  await capturedMousePage.getByRole('button', { name: 'Let’s play' }).click()
  await capturedMousePage.waitForFunction(() => document.pointerLockElement instanceof HTMLCanvasElement)
  await capturedMousePage.keyboard.press('Escape')
  await capturedMousePage.getByRole('dialog', { name: 'Pick your next snow day.' }).waitFor()
  assert.equal(await capturedMousePage.evaluate(() => document.pointerLockElement === null), true)
  await capturedMousePage.getByRole('button', { name: 'Leave level & go home' }).click()
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ checks, desktop: 'passed', mobile: 'passed', browserErrors: errors }, null, 2))
} finally { await browser.close() }
