import { aimedVelocity, movementVector, segmentBoxHit, segmentHitsSphere, segmentSphereHit } from './physics'
import type { Vec3 } from './physics'
import { ARENA_BOUNDS, COVER, RETREAT_LANDMARKS } from './arena'
import type { Cover } from './arena'
import { AIM_ASSIST_ANGLE, bossForLevel, frostRequired, getWeapon, HEAT_CAPACITY, HEAT_GAIN_SCALE, HEAT_RECOVERY, HOSE_RANGE, LEVEL_COUNT, levelRules, MONSTER_TYPES, OVERHEAT_RECOVER_AT, splashDamage, unlockedWeapon, weaponsForLevel } from './rules'
import type { MonsterKind, WeaponId } from './rules'
import { levelAvailable, nextUnbeatenLevel, parseCompletedLevels, PROGRESS_KEY } from './progress'

export type GameState = {
  mode: 'ready' | 'levels' | 'playing' | 'paused' | 'won' | 'lost'; frozen: number; total: number
  score: number; seconds: number; round: number; combo: number; toast: string; muted: boolean
  hearts: number; weapon: WeaponId; cooldown: number; autoFire: boolean
  heat: number; overheated: boolean; outOfRange: boolean
  boss: { name: string; frost: number; max: number; phase: number } | null
  completedLevels: number[]; canResume: boolean
  shieldRaised: boolean; shieldEnergy: number; shieldBroken: boolean
}
type Monster = { kind: MonsterKind; x: number; z: number; homeX: number; homeZ: number; color: number; phase: number; hits: number; frozen: boolean; freezeTime: number; wobble: number; nextAttack: number; slowUntil: number }
type Ball = Vec3 & { vx: number; vy: number; vz: number; life: number; owner: 'player' | 'monster'; damage: number; radius: number; splash: number; gravity: number; color?: string }
type Beam = { from: Vec3; to: Vec3; color: string; life: number; width: number }
type Particle = Vec3 & { vx: number; vy: number; vz: number; life: number; maxLife: number; color: string; size: number }
type Tree = { x: number; z: number; size: number; shade: number }
const palettes = [
  { body: '#b7a0d7', light: '#d1bde8', dark: '#9682bb', belly: '#daceed', hat: '#efaaa7' },
  { body: '#9dc6a7', light: '#c0dfbb', dark: '#75a889', belly: '#d4e9c9', hat: '#eac178' },
  { body: '#f0b394', light: '#f8d3b3', dark: '#d9947e', belly: '#fce0c5', hat: '#8ab3c8' },
  { body: '#9ebfdc', light: '#c3dced', dark: '#7ba3c7', belly: '#d4e9f3', hat: '#c69dbf' },
  { body: '#e5a8bb', light: '#f6c9d3', dark: '#c38baf', belly: '#f9dbe2', hat: '#9ab99b' },
  { body: '#d8ca8c', light: '#f4e6b8', dark: '#b9aa70', belly: '#f7eecb', hat: '#adabc9' },
]
const TAU = Math.PI * 2
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

export class SnowGame {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private onChange: (state: GameState) => void
  private state: GameState = { mode: 'ready', frozen: 0, total: 6, score: 0, seconds: 0, round: 1, combo: 0, toast: '', muted: false, hearts: 5, weapon: 'snowball', cooldown: 0, autoFire: true, heat: 0, overheated: false, outOfRange: false, boss: null, completedLevels: [], canResume: false, shieldRaised: false, shieldEnergy: 100, shieldBroken: false }
  private camera = { x: 0, z: 0, yaw: 0, pitch: 0 }
  private monsters: Monster[] = []
  private balls: Ball[] = []
  private particles: Particle[] = []
  private beams: Beam[] = []
  private trees: Tree[] = []
  private keys = new Set<string>()
  private width = 1000
  private height = 700
  private focal = 700
  private time = 0
  private elapsed = 0
  private lastFrame = 0
  private lastShot = -10
  private lastHeatShot = -10
  private lastEmit = 0
  private toastUntil = 0
  private frame = 0
  private dead = false
  private throwAnim = 0
  private hitFlash = 0
  private damageFlash = 0
  private invulnerableUntil = 0
  private heldFire = false
  private shieldLatched = false
  private shieldHeld = false
  private shieldFlash = 0
  private lastShieldHit = -10
  private previousWeapon: WeaponId = 'snowball'
  private wheelAmount = 0
  private lastWheelSwitch = -1000
  private scoreAtLevelStart = 0
  private moving = false
  private pointer: { x: number; y: number; id: number } | null = null
  private audio: AudioContext | null = null
  private resizeObserver: ResizeObserver
  private cleanups: (() => void)[] = []

  constructor(canvas: HTMLCanvasElement, onChange: (state: GameState) => void) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.onChange = onChange
    try { this.state.completedLevels = parseCompletedLevels(localStorage.getItem(PROGRESS_KEY)) } catch { /* Gameplay works with browser storage disabled. */ }
    this.state.round = nextUnbeatenLevel(this.state.completedLevels)
    this.state.total = levelRules(this.state.round).total
    if (this.state.round > 1) this.state.weapon = unlockedWeapon(this.state.round).id
    let seed = 42
    const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }
    for (let i = 0; i < 230; i++) {
      const x = (random() - .5) * 130, z = random() * 165 - 60
      const clearing = z < 2 ? Math.abs(x) < 24 && z > -49 : Math.abs(x) < 9 && z < 42
      if (!clearing) this.trees.push({ x, z, size: 1.8 + random() * 3.3, shade: random() })
    }
    this.spawnMonsters()
    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(canvas)
    this.resize()
    this.listen(window, 'keydown', this.keyDown as EventListener)
    this.listen(window, 'keyup', this.keyUp as EventListener)
    this.listen(window, 'blur', () => this.pause())
    this.listen(document, 'visibilitychange', () => { if (document.hidden) this.pause() })
    this.listen(document, 'pointerlockchange', () => {
      if (document.pointerLockElement !== this.canvas && this.state.mode === 'playing' && !this.pointer) this.showLevels()
    })
    this.listen(document, 'mousemove', this.mouseMove as EventListener)
    this.listen(canvas, 'pointerdown', this.pointerDown as EventListener)
    this.listen(canvas, 'pointermove', this.pointerMove as EventListener)
    this.listen(window, 'pointerup', event => { this.pointer = null; this.heldFire = false; if ((event as PointerEvent).button === 2) this.setShieldHeld(false) })
    this.listen(canvas, 'pointercancel', () => this.releaseControls())
    this.listen(canvas, 'contextmenu', event => event.preventDefault())
    const wheel = (event: WheelEvent) => {
      if (this.state.mode !== 'playing') return
      event.preventDefault()
      const delta = (event.deltaY || event.deltaX) * (event.deltaMode === 1 ? 16 : 1)
      if (!delta || performance.now() - this.lastWheelSwitch < 180) return
      if (Math.sign(delta) !== Math.sign(this.wheelAmount)) this.wheelAmount = 0
      this.wheelAmount += delta
      if (Math.abs(this.wheelAmount) >= 30) {
        this.cycleWeapon(Math.sign(this.wheelAmount)); this.wheelAmount = 0; this.lastWheelSwitch = performance.now()
      }
    }
    canvas.addEventListener('wheel', wheel, { passive: false })
    this.cleanups.push(() => canvas.removeEventListener('wheel', wheel))
    this.emit()
    this.frame = requestAnimationFrame(this.animate)
  }

  private listen(target: EventTarget, name: string, handler: EventListener) {
    target.addEventListener(name, handler)
    this.cleanups.push(() => target.removeEventListener(name, handler))
  }

  private resize() {
    const rect = this.canvas.getBoundingClientRect()
    this.width = rect.width; this.height = rect.height
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    this.canvas.width = Math.round(rect.width * ratio)
    this.canvas.height = Math.round(rect.height * ratio)
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    this.focal = Math.max(this.width * .7, this.height * .7)
  }

  private spawnMonsters() {
    const positions = [[-3.6, 10], [1.6, 8], [5, 13], [-1, 18], [-6, 22], [7, 24], [-8, 28], [4, 31], [0, 34], [9, 35], [-10, 17], [10, 8]]
    const kinds: MonsterKind[] = ['puff', 'hopper', 'yeti', 'wizard', 'hopper', 'puff', 'yeti', 'wizard', 'hopper', 'yeti', 'wizard', 'puff']
    this.monsters = positions.slice(0, this.state.total).map(([x, z], i) => ({ kind: kinds[i], x, z, homeX: x, homeZ: z, color: MONSTER_TYPES[kinds[i]].color, phase: i * 1.7, hits: 0, frozen: false, freezeTime: -10, wobble: 0, nextAttack: 3.5 + i * .85, slowUntil: 0 }))
    const bossKind = bossForLevel(this.state.round)
    if (bossKind) {
      const boss = this.monsters[this.monsters.length - 1]
      Object.assign(boss, { kind: bossKind, color: MONSTER_TYPES[bossKind].color, homeX: 0, x: 0, homeZ: 25, z: 25, nextAttack: 4 })
    }
  }

  private emit() {
    const boss = this.monsters.find(monster => monster.kind.startsWith('boss-'))
    this.state.boss = boss && !boss.frozen ? { name: MONSTER_TYPES[boss.kind].name, frost: Math.floor(boss.hits), max: frostRequired(this.state.round, boss.kind), phase: this.bossEnraged(boss) ? 2 : 1 } : null
    if (!this.dead) this.onChange({ ...this.state, completedLevels: [...this.state.completedLevels] })
  }

  private lockMouse() {
    this.canvas.focus({ preventScroll: true })
    if (matchMedia('(pointer:fine)').matches && this.canvas.requestPointerLock) {
      try { const request = this.canvas.requestPointerLock(); request?.catch(() => { /* Drag to look remains available if pointer lock is denied. */ }) } catch { /* Browser can deny capture; drag controls remain active. */ }
    }
  }

  start() {
    this.startLevel(nextUnbeatenLevel(this.state.completedLevels))
    this.ensureAudio()
  }

  startLevel(level: number) {
    if (!levelAvailable(level, this.state.completedLevels)) return
    this.scoreAtLevelStart = this.state.score
    this.state.weapon = level > 1 ? unlockedWeapon(level).id : 'snowball'
    this.resetLevel(level)
  }

  showLevels() {
    if (this.state.mode === 'levels') return
    this.state.canResume = this.state.mode === 'playing' || this.state.mode === 'paused'
    this.state.mode = 'levels'; this.releaseControls()
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
    this.emit()
  }

  returnHome() {
    this.state.canResume = false; this.state.score = this.scoreAtLevelStart; this.releaseControls()
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
    this.resetLevel(nextUnbeatenLevel(this.state.completedLevels), false)
  }

  private releaseControls() {
    this.keys.clear(); this.pointer = null; this.heldFire = false; this.shieldHeld = false; this.shieldLatched = false; this.state.shieldRaised = false
  }

  pause() {
    if (this.state.mode !== 'playing') return
    this.state.mode = 'paused'; this.state.canResume = true; this.releaseControls()
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
    this.emit()
  }

  resume() { if (this.state.mode === 'paused' || (this.state.mode === 'levels' && this.state.canResume)) { this.state.mode = 'playing'; this.state.canResume = false; this.emit(); this.lockMouse() } }
  togglePause() { if (this.state.mode === 'playing') this.pause(); else this.resume() }

  nextRound() {
    if (this.state.mode !== 'won' || this.state.round >= LEVEL_COUNT) return
    this.scoreAtLevelStart = this.state.score
    this.resetLevel(this.state.round + 1)
  }

  restartCampaign() {
    this.scoreAtLevelStart = 0; this.state.score = 0; this.state.weapon = 'snowball'
    this.resetLevel(1)
  }

  retryLevel() {
    if (this.state.mode !== 'lost') return
    this.state.score = this.scoreAtLevelStart
    this.resetLevel(this.state.round)
  }

  private resetLevel(level: number, play = true) {
    const advancing = level > this.state.round
    this.state = { ...this.state, round: level, total: levelRules(level).total, frozen: 0, seconds: 0, combo: 0, toast: '', mode: play ? 'playing' : 'ready', hearts: 5, cooldown: 0, heat: 0, overheated: false, outOfRange: false, canResume: false, shieldRaised: false, shieldEnergy: 100, shieldBroken: false }
    if (!weaponsForLevel(level).some(weapon => weapon.id === this.state.weapon)) this.state.weapon = level > 1 ? unlockedWeapon(level).id : 'snowball'
    if (advancing) { this.state.weapon = unlockedWeapon(level).id; this.state.toast = `Unlocked: ${getWeapon(this.state.weapon).name}!`; this.toastUntil = this.time + 3 }
    this.camera = { x: 0, z: 0, yaw: 0, pitch: 0 }; this.elapsed = 0; this.balls = []; this.particles = []; this.beams = []; this.lastShot = -10; this.lastHeatShot = -10; this.lastWeaponCooldown = 0
    this.releaseControls(); this.invulnerableUntil = 0; this.damageFlash = 0; this.shieldFlash = 0; this.lastShieldHit = -10
    this.previousWeapon = this.state.weapon === 'snowball' ? 'flurry' : 'snowball'; this.wheelAmount = 0
    this.spawnMonsters(); this.emit(); if (play) { this.lockMouse(); this.sound('start') }
  }

  selectWeapon(weapon: WeaponId) {
    if (!weaponsForLevel(this.state.round).some(item => item.id === weapon)) return
    if (weapon !== this.state.weapon) this.previousWeapon = this.state.weapon
    this.state.weapon = weapon; this.emit()
    this.canvas.focus({ preventScroll: true })
  }

  cycleWeapon(direction = 1) {
    const weapons = weaponsForLevel(this.state.round), current = weapons.findIndex(weapon => weapon.id === this.state.weapon)
    this.selectWeapon(weapons[(current + (direction < 0 ? -1 : 1) + weapons.length) % weapons.length].id)
  }

  quickSwapWeapon() { this.selectWeapon(this.previousWeapon) }

  setFiring(firing: boolean) { this.heldFire = firing; if (firing) this.throwSnowball() }

  toggleAutoFire() { this.state.autoFire = !this.state.autoFire; this.emit() }

  toggleShield() {
    if (this.state.mode !== 'playing' || this.state.shieldBroken) return
    this.shieldLatched = !this.shieldLatched; this.updateShieldRaised(); this.emit()
  }

  private setShieldHeld(held: boolean) {
    this.shieldHeld = held; this.updateShieldRaised(); this.emit()
  }

  private updateShieldRaised() {
    this.state.shieldRaised = this.state.mode === 'playing' && !this.state.shieldBroken && this.state.shieldEnergy > 0 && (this.shieldLatched || this.shieldHeld)
    if (this.state.shieldRaised) this.heldFire = false
  }

  private blockWithShield(ball: Ball) {
    if (!this.state.shieldRaised) return false
    const horizontalSpeed = Math.hypot(ball.vx, ball.vz)
    const facing = horizontalSpeed > .001 ? (-ball.vx * Math.sin(this.camera.yaw) - ball.vz * Math.cos(this.camera.yaw)) / horizontalSpeed : -1
    if (facing < Math.cos(Math.PI * .36)) return false
    this.state.shieldEnergy = Math.max(0, this.state.shieldEnergy - (8 + ball.damage * 22))
    this.lastShieldHit = this.elapsed; this.shieldFlash = 1
    this.state.toast = this.state.shieldEnergy > 0 ? 'Clang! Lid blocked the snowball.' : 'Lid needs a breather! Find cover.'; this.toastUntil = this.time + 1.1
    if (this.state.shieldEnergy === 0) {
      this.state.shieldBroken = true; this.shieldHeld = false; this.shieldLatched = false; this.state.shieldRaised = false
    }
    this.emit(); return true
  }

  toggleSound() { this.state.muted = !this.state.muted; this.ensureAudio(); this.emit() }

  touchMove(direction: 'forward' | 'back' | 'left' | 'right', down: boolean) {
    const key = { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD' }[direction]
    if (down) this.keys.add(key); else this.keys.delete(key)
  }

  private keyDown = (event: KeyboardEvent) => {
    if ((event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement) && event.code === 'Space') return
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault()
    if (event.code === 'Escape') {
      event.preventDefault()
      this.showLevels()
      return
    }
    if (event.code === 'KeyP') { this.togglePause(); return }
    if (this.state.mode !== 'playing') return
    if (event.code === 'KeyE' && !event.repeat) { this.toggleShield(); return }
    if (event.code === 'KeyF' && !event.repeat) { this.toggleAutoFire(); return }
    const availableWeapons = weaponsForLevel(this.state.round)
    const weapon = availableWeapons.find(item => item.key && `Digit${item.key}` === event.code)
    if (weapon) { this.selectWeapon(weapon.id); return }
    if (event.code === 'KeyQ' && !event.repeat) { this.cycleWeapon(event.shiftKey ? -1 : 1); return }
    this.keys.add(event.code)
    if (event.code === 'Space' && !event.repeat) this.throwSnowball()
  }

  private keyUp = (event: KeyboardEvent) => { this.keys.delete(event.code) }

  private mouseMove = (event: MouseEvent) => {
    if (this.state.mode !== 'playing' || document.pointerLockElement !== this.canvas) return
    this.camera.yaw += event.movementX * .0023
    this.camera.pitch = clamp(this.camera.pitch - event.movementY * 1.5, -this.height * .52, this.height * .52)
  }

  private pointerDown = (event: PointerEvent) => {
    if (this.state.mode !== 'playing') return
    if (event.button === 1) { event.preventDefault(); this.quickSwapWeapon(); return }
    if (event.button === 2) { event.preventDefault(); this.setShieldHeld(true); return }
    if (event.button !== 0) return
    if (event.pointerType === 'mouse') this.heldFire = true
    if (document.pointerLockElement === this.canvas) this.throwSnowball()
    else {
      this.pointer = { x: event.clientX, y: event.clientY, id: event.pointerId }
      this.canvas.setPointerCapture(event.pointerId)
      if (event.pointerType === 'mouse') this.throwSnowball()
    }
  }

  private pointerMove = (event: PointerEvent) => {
    if (this.state.mode !== 'playing' || !this.pointer || document.pointerLockElement === this.canvas) return
    this.camera.yaw += (event.clientX - this.pointer.x) * .004
    this.camera.pitch = clamp(this.camera.pitch - (event.clientY - this.pointer.y) * 1.3, -this.height * .52, this.height * .52)
    this.pointer.x = event.clientX; this.pointer.y = event.clientY
  }

  throwSnowball() {
    if (this.state.shieldRaised) return
    const weapon = getWeapon(this.state.weapon)
    // Use the longer of the old/new weapon cooldown to prevent switch-spamming the cannon.
    if (this.state.mode !== 'playing' || this.time - this.lastShot < Math.max(weapon.cooldown, this.lastWeaponCooldown)) return
    const heatGain = weapon.heat * HEAT_GAIN_SCALE
    if (weapon.heat > 0 && (this.state.overheated || this.state.heat + heatGain > HEAT_CAPACITY)) {
      if (!this.state.overheated) {
        this.state.overheated = true; this.state.toast = 'Too toasty! Switch to snowballs while gear cools.'; this.toastUntil = this.time + 2; this.emit()
      }
      return
    }
    this.state.heat = Math.min(HEAT_CAPACITY, this.state.heat + heatGain)
    if (weapon.heat > 0) this.lastHeatShot = this.time
    this.lastShot = this.time; this.throwAnim = 1
    this.lastWeaponCooldown = weapon.cooldown
    const target = this.assistedTarget()
    if (weapon.mode === 'hose' || weapon.mode === 'beam') { this.sprayFrost(target); this.sound('throw'); return }
    const speed = weapon.speed, slope = this.camera.pitch / this.focal, length = Math.hypot(1, slope)
    const origin = { x: this.camera.x + Math.sin(this.camera.yaw) * .35, y: 1.65, z: this.camera.z + Math.cos(this.camera.yaw) * .35 }
    const velocity = (target && aimedVelocity(origin, this.monsterCenter(target), speed, weapon.gravity)) ?? { x: Math.sin(this.camera.yaw) * speed / length, z: Math.cos(this.camera.yaw) * speed / length, y: slope * speed / length + .6 }
    for (let pellet = 0; pellet < weapon.pellets; pellet++) {
      const angle = weapon.pellets === 1 ? 0 : (pellet - (weapon.pellets - 1) / 2) * .04
      this.balls.push({ ...origin, vx: velocity.x * Math.cos(angle) + velocity.z * Math.sin(angle), vz: velocity.z * Math.cos(angle) - velocity.x * Math.sin(angle), vy: velocity.y + (pellet % 3 - 1) * (weapon.pellets > 1 ? .5 : 0), life: 3,
        owner: 'player', damage: weapon.damage, radius: weapon.radius, splash: weapon.splash, gravity: weapon.gravity, color: weapon.color })
    }
    this.sound('throw')
  }

  private monsterCenter(monster: Monster): Vec3 {
    return { x: monster.x, y: 1.05 * MONSTER_TYPES[monster.kind].scale, z: monster.z }
  }

  private targetVisible(monster: Monster) {
    const origin = { x: this.camera.x, y: 1.65, z: this.camera.z }, target = this.monsterCenter(monster)
    return this.coverContact(origin, target) === null && !this.monsters.some(other => other !== monster && segmentHitsSphere(origin, target, this.monsterCenter(other), .65 * MONSTER_TYPES[other.kind].scale))
  }

  private coverContact(from: Vec3, to: Vec3, radius = 0) {
    let first: number | null = null
    for (const cover of COVER) {
      const time = segmentBoxHit(from, to, cover, radius)
      if (time !== null && (first === null || time < first)) first = time
    }
    return first
  }

  private movePlayer(x: number, z: number) {
    for (const [axis, amount] of [['x', x], ['z', z]] as const) {
      const from = { x: this.camera.x, y: 0, z: this.camera.z }, to = { ...from, [axis]: from[axis] + amount }
      let contact: number | null = null
      for (const cover of COVER) {
        const playerBox = { min: { x: cover.min.x - .3, y: cover.min.y - 1.7, z: cover.min.z - .3 }, max: { x: cover.max.x + .3, y: cover.max.y, z: cover.max.z + .3 } }
        const hit = segmentBoxHit(from, to, playerBox)
        if (hit !== null && (contact === null || hit < contact)) contact = hit
      }
      const travel = contact === null ? 1 : Math.max(0, contact - .001)
      this.camera[axis] = clamp(from[axis] + amount * travel, axis === 'x' ? ARENA_BOUNDS.minX : ARENA_BOUNDS.minZ, axis === 'x' ? ARENA_BOUNDS.maxX : ARENA_BOUNDS.maxZ)
    }
  }

  private assistedTarget(ignoreRange = false) {
    const weapon = getWeapon(this.state.weapon), slope = this.camera.pitch / this.focal
    const forward = { x: Math.sin(this.camera.yaw), y: slope, z: Math.cos(this.camera.yaw) }
    const length = Math.hypot(1, slope)
    let best: Monster | null = null, bestAngle = Math.cos(AIM_ASSIST_ANGLE)
    for (const monster of this.monsters) {
      if (monster.frozen) continue
      const center = this.monsterCenter(monster), dx = center.x - this.camera.x, dy = center.y - 1.65, dz = center.z - this.camera.z
      const distance = Math.hypot(dx, dy, dz)
      if (distance > (weapon.mode === 'hose' && !ignoreRange ? HOSE_RANGE : 55)) continue
      const angle = (dx * forward.x + dy * forward.y + dz * forward.z) / (distance * length)
      const visible = weapon.mode === 'beam' ? this.coverContact({ x: this.camera.x, y: 1.65, z: this.camera.z }, center) === null : this.targetVisible(monster)
      if (angle > bestAngle && visible) { best = monster; bestAngle = angle }
    }
    return best
  }

  private sprayFrost(target: Monster | null) {
    const weapon = getWeapon(this.state.weapon), origin = { x: this.camera.x, y: 1.65, z: this.camera.z }
    const aimed = target ? this.monsterCenter(target) : { x: origin.x + Math.sin(this.camera.yaw) * HOSE_RANGE, y: origin.y + this.camera.pitch / this.focal * HOSE_RANGE, z: origin.z + Math.cos(this.camera.yaw) * HOSE_RANGE }
    const direction = { x: aimed.x - origin.x, y: aimed.y - origin.y, z: aimed.z - origin.z }
    const length = Math.max(.01, Math.hypot(direction.x, direction.y, direction.z)), range = weapon.mode === 'hose' ? HOSE_RANGE : 55
    const end = { x: origin.x + direction.x / length * range, y: origin.y + direction.y / length * range, z: origin.z + direction.z / length * range }
    let connected = false
    for (const monster of this.monsters) {
      if (monster.frozen) continue
      const center = this.monsterCenter(monster), dx = center.x - origin.x, dy = center.y - origin.y, dz = center.z - origin.z
      const distance = Math.hypot(dx, dy, dz)
      const inCone = (dx * direction.x + dy * direction.y + dz * direction.z) / (Math.max(.01, distance) * length) > Math.cos(.1)
      const hit = weapon.mode === 'hose' ? distance <= range && inCone && this.targetVisible(monster) : this.coverContact(origin, center) === null && segmentHitsSphere(origin, end, center, MONSTER_TYPES[monster.kind].scale * .73 + .25)
      if (hit) {
        monster.slowUntil = this.elapsed + 1.5; this.hit(monster, weapon.damage); connected = true
      }
    }
    const desiredEnd = target ? aimed : end, obstacle = this.coverContact(origin, desiredEnd)
    const visibleEnd = obstacle === null ? desiredEnd : { x: origin.x + (desiredEnd.x - origin.x) * obstacle, y: origin.y + (desiredEnd.y - origin.y) * obstacle, z: origin.z + (desiredEnd.z - origin.z) * obstacle }
    this.beams.push({ from: origin, to: visibleEnd, color: weapon.color, life: .13, width: weapon.mode === 'hose' ? 9 : 5 })
    if (!connected && this.state.combo) { this.state.combo = 0; this.emit() }
  }

  private lastWeaponCooldown = 0

  private monsterThrow(monster: Monster) {
    const rules = levelRules(this.state.round)
    const type = MONSTER_TYPES[monster.kind], speed = rules.projectileSpeed * type.projectileSpeed
    const dx = this.camera.x - monster.x, dz = this.camera.z - monster.z, distance = Math.max(.5, Math.hypot(dx, dz))
    const heavy = monster.kind === 'yeti' || monster.kind === 'boss-yeti', phaseTwo = this.bossEnraged(monster)
    const count = type.pellets + (phaseTwo ? 2 : 0)
    const flight = distance / speed, height = 1.4 * type.scale, gravity = heavy ? 2.4 : 1.2
    for (let i = 0; i < count; i++) {
      const angle = (i - (count - 1) / 2) * .15
      this.balls.push({ x: monster.x, y: height, z: monster.z, vx: (dx * Math.cos(angle) + dz * Math.sin(angle)) / distance * speed,
        vz: (dz * Math.cos(angle) - dx * Math.sin(angle)) / distance * speed, vy: (1.1 - height) / flight + .5 * gravity * flight,
        gravity, life: Math.min(18, flight + 1), owner: 'monster', damage: type.damage, radius: heavy ? .29 : .14, splash: 0 })
    }
    monster.nextAttack = this.elapsed + rules.attackInterval * type.attack * (phaseTwo ? .6 : 1) + Math.random() * .7
  }

  private bossEnraged(monster: Monster) {
    return monster.kind.startsWith('boss-') && monster.hits >= frostRequired(this.state.round, monster.kind) / 2
  }

  private playerHit(damage = 1) {
    if (this.elapsed < this.invulnerableUntil || this.state.mode !== 'playing') return
    this.state.hearts = Math.max(0, this.state.hearts - damage); this.state.combo = 0; this.damageFlash = 1
    this.invulnerableUntil = this.elapsed + 1.2
    this.state.toast = 'Snow tag! Keep moving!'; this.toastUntil = this.time + 1.3
    this.sound('hit')
    if (this.state.hearts <= 0) {
      this.state.mode = 'lost'; this.heldFire = false; this.keys.clear()
      if (document.pointerLockElement === this.canvas) document.exitPointerLock()
    }
    this.emit()
  }

  private ensureAudio() {
    if (!this.audio) { try { this.audio = new AudioContext() } catch { return } }
    if (this.audio.state === 'suspended') void this.audio.resume().catch(() => {})
  }

  private sound(kind: 'throw' | 'hit' | 'freeze' | 'start') {
    if (this.state.muted || !this.audio) return
    const audio = this.audio
    const weapon = getWeapon(this.state.weapon)
    const notes = kind === 'freeze' ? [660, 880, 1100] : kind === 'start' ? [440, 554, 660] : kind === 'hit' ? [340, 500] : weapon.splash > 0 ? [75, 50] : weapon.mode === 'hose' ? [310] : [180]
    notes.forEach((frequency, index) => {
      const osc = audio.createOscillator(), gain = audio.createGain(), now = audio.currentTime + index * .075
      osc.type = kind === 'throw' ? 'sine' : 'triangle'
      osc.frequency.setValueAtTime(frequency, now)
      osc.frequency.exponentialRampToValueAtTime(kind === 'throw' ? 65 : frequency * 1.1, now + .12)
      const volume = kind === 'throw' && (weapon.mode === 'hose' || weapon.mode === 'beam') ? .008 : .055
      gain.gain.setValueAtTime(.0001, now); gain.gain.exponentialRampToValueAtTime(volume, now + .01); gain.gain.exponentialRampToValueAtTime(.0001, now + .22)
      osc.connect(gain); gain.connect(audio.destination); osc.start(now); osc.stop(now + .24)
    })
  }

  private burst(x: number, y: number, z: number, freeze = false) {
    for (let i = 0; i < (freeze ? 38 : 16); i++) {
      const life = .4 + Math.random() * .6
      this.particles.push({ x, y, z, vx: (Math.random() - .5) * 6, vy: Math.random() * 5, vz: (Math.random() - .5) * 6, life, maxLife: life, color: freeze && i % 3 === 0 ? '#b0e8f0' : '#ffffff', size: .025 + Math.random() * .055 })
    }
  }

  private hit(monster: Monster, damage = 1) {
    if (monster.frozen || this.state.mode !== 'playing') return
    const required = frostRequired(this.state.round, monster.kind)
    const wasEnraged = this.bossEnraged(monster)
    const armor = monster.kind.startsWith('boss-') && !wasEnraged ? .65 : 1
    monster.hits = Math.min(required, monster.hits + damage * armor); monster.wobble = 1; this.hitFlash = 1
    if (monster.hits >= required) {
      monster.frozen = true; monster.freezeTime = this.time
      this.state.frozen++; this.state.combo++; this.state.score += 100 + Math.max(0, this.state.combo - 1) * 25
      const phrases = ['Ice, ice, buddy! +100', 'Chill out, little pal! +100', 'One cool customer! +100', 'Looking ice! +100', 'Freeze a jolly good fellow! +100', 'Snow nice! +100']
      this.state.toast = phrases[(this.state.frozen - 1) % phrases.length]
      this.burst(monster.x, 1.2, monster.z, true); this.sound('freeze')
      if (this.state.frozen === this.state.total) {
        this.state.mode = 'won'; this.releaseControls(); this.state.canResume = false
        if (!this.state.completedLevels.includes(this.state.round)) {
          this.state.completedLevels = [...this.state.completedLevels, this.state.round].sort((a, b) => a - b)
          try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(this.state.completedLevels)) } catch { /* Keep progress in memory if storage is unavailable. */ }
        }
        if (document.pointerLockElement === this.canvas) document.exitPointerLock()
      }
    } else {
      const remaining = Math.ceil(required - monster.hits)
      this.state.score += 25; this.state.toast = !wasEnraged && this.bossEnraged(monster) ? `${MONSTER_TYPES[monster.kind].name}: phase two! Keep dodging!` : `Brrr! ${remaining} more frost to freeze. +25`
      this.burst(monster.x, 1.3, monster.z); this.sound('hit')
    }
    this.toastUntil = this.time + 1.6; this.emit()
  }

  private update(dt: number) {
    this.throwAnim = Math.max(0, this.throwAnim - dt * 3.5)
    this.hitFlash = Math.max(0, this.hitFlash - dt * 4)
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.8)
    this.shieldFlash = Math.max(0, this.shieldFlash - dt * 3.5)
    for (const m of this.monsters) m.wobble = Math.max(0, m.wobble - dt * 3)
    if (this.state.mode !== 'playing') return
    this.elapsed += dt; this.state.seconds = Math.floor(this.elapsed)
    if (!this.state.shieldRaised && this.elapsed - this.lastShieldHit > 1) this.state.shieldEnergy = Math.min(100, this.state.shieldEnergy + dt * 18)
    if (this.state.shieldBroken && this.state.shieldEnergy >= 30) this.state.shieldBroken = false
    if (this.time - this.lastHeatShot > .3) this.state.heat = Math.max(0, this.state.heat - HEAT_RECOVERY * dt)
    if (this.state.overheated && this.state.heat <= OVERHEAT_RECOVER_AT) this.state.overheated = false
    this.camera.yaw += (Number(this.keys.has('KeyL')) - Number(this.keys.has('KeyJ'))) * dt * 1.6
    this.camera.pitch = clamp(this.camera.pitch + (Number(this.keys.has('KeyI')) - Number(this.keys.has('KeyK'))) * dt * 450, -this.height * .52, this.height * .52)
    this.beams = this.beams.filter(beam => { beam.life -= dt; return beam.life > 0 })
    const autoTarget = this.assistedTarget()
    this.state.outOfRange = getWeapon(this.state.weapon).mode === 'hose' && !autoTarget && this.assistedTarget(true) !== null
    if (this.heldFire || this.keys.has('Space') || (this.state.autoFire && autoTarget)) this.throwSnowball()
    this.state.cooldown = clamp(1 - (this.time - this.lastShot) / Math.max(.01, this.lastWeaponCooldown), 0, 1)
    const rules = levelRules(this.state.round)
    const forward = Number(this.keys.has('KeyW') || this.keys.has('ArrowUp')) - Number(this.keys.has('KeyS') || this.keys.has('ArrowDown'))
    const sideways = Number(this.keys.has('KeyD') || this.keys.has('ArrowRight')) - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft'))
    const move = movementVector(forward, sideways, this.camera.yaw)
    this.moving = Boolean(forward || sideways)
    const movementSpeed = this.state.shieldRaised ? 2.6 : 4.2
    this.movePlayer(move.x * dt * movementSpeed, move.z * dt * movementSpeed)
    for (const m of this.monsters) if (!m.frozen) {
      const type = MONSTER_TYPES[m.kind], slow = this.elapsed < m.slowUntil ? (m.kind.startsWith('boss-') ? .8 : .3) : 1
      const speed = rules.movementSpeed * type.moveSpeed, range = rules.movementRange * type.range
      const nextX = m.homeX + Math.sin(this.time * speed + m.phase) * range
      const nextZ = m.homeZ + Math.cos(this.time * speed * .7 + m.phase) * range * .6
      m.x += (nextX - m.x) * Math.min(1, dt * 12 * slow)
      m.z += (nextZ - m.z) * Math.min(1, dt * 12 * slow)
      if (this.elapsed >= m.nextAttack) this.monsterThrow(m)
    }
    for (const ball of this.balls) {
      if (ball.life <= 0) continue
      const previous = { x: ball.x, y: ball.y, z: ball.z }
      ball.x += ball.vx * dt; ball.y += ball.vy * dt; ball.z += ball.vz * dt; ball.vy -= ball.gravity * dt; ball.life -= dt
      // Resolve the first physical contact, so cover cannot be skipped by a fast projectile.
      let stopTime = this.coverContact(previous, ball, ball.radius) ?? 2
      if (ball.y < .05 && previous.y > .05) stopTime = Math.min(stopTime, (previous.y - .05) / (previous.y - ball.y))
      let target: Monster | null = null, playerContact = false
      if (ball.owner === 'monster') {
        const contact = segmentSphereHit(previous, ball, { x: this.camera.x, y: 1.1, z: this.camera.z }, .65)
        if (contact !== null && contact < stopTime) { stopTime = contact; playerContact = true }
      } else for (const monster of this.monsters) {
        const contact = segmentSphereHit(previous, ball, this.monsterCenter(monster), .73 * MONSTER_TYPES[monster.kind].scale + ball.radius)
        if (contact !== null && contact < stopTime) { stopTime = contact; target = monster }
      }
      if (stopTime <= 1) {
        ball.x = previous.x + (ball.x - previous.x) * stopTime; ball.y = previous.y + (ball.y - previous.y) * stopTime; ball.z = previous.z + (ball.z - previous.z) * stopTime
        ball.life = 0
        if (ball.owner === 'monster') { if (playerContact && !this.blockWithShield(ball)) this.playerHit(ball.damage); this.burst(ball.x, ball.y, ball.z) }
        else if (ball.splash > 0) {
          const connected = this.cannonBlast(ball.x, ball.y, ball.z, ball.damage, ball.splash, target ?? undefined)
          if (!connected && this.state.combo) { this.state.combo = 0; this.emit() }
        }
        else if (target && !target.frozen) this.hit(target, ball.damage)
        else { this.burst(ball.x, ball.y, ball.z); if (this.state.combo) { this.state.combo = 0; this.emit() } }
        continue
      }
      if (ball.life <= 0 || ball.y <= .05) {
        ball.life = 0; this.burst(ball.x, Math.max(.05, ball.y), ball.z)
        if (ball.owner === 'player' && this.state.combo) { this.state.combo = 0; this.emit() }
      }
    }
    this.balls = this.balls.filter(ball => ball.life > 0)
    for (const p of this.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= dt * 9; p.life -= dt }
    this.particles = this.particles.filter(p => p.life > 0 && p.y > 0)
    if (this.state.toast && this.time > this.toastUntil) { this.state.toast = ''; this.emit() }
    if (this.time - this.lastEmit > .25) { this.lastEmit = this.time; this.emit() }
  }

  private cannonBlast(x: number, y: number, z: number, damage: number, radius: number, direct?: Monster) {
    let hit = false
    this.burst(x, y, z, true)
    for (const monster of this.monsters) {
      const center = this.monsterCenter(monster), distance = Math.hypot(monster.x - x, center.y - y, monster.z - z)
      const nudge = Math.max(.001, distance)
      const origin = { x: x + (center.x - x) / nudge * .02, y: y + (center.y - y) / nudge * .02, z: z + (center.z - z) / nudge * .02 }
      if (!monster.frozen && (monster === direct || (distance <= radius && this.coverContact(origin, center) === null))) {
        this.hit(monster, monster === direct ? damage : splashDamage(damage, distance, radius)); hit = true
      }
    }
    return hit
  }

  private animate = (now: number) => {
    if (this.dead) return
    const dt = this.lastFrame ? Math.min((now - this.lastFrame) / 1000, .04) : 0
    this.lastFrame = now
    if (this.state.mode === 'ready' || this.state.mode === 'playing') this.time += dt
    this.update(dt); this.draw()
    this.frame = requestAnimationFrame(this.animate)
  }

  private project(x: number, y: number, z: number) {
    const dx = x - this.camera.x, dz = z - this.camera.z
    const depth = dx * Math.sin(this.camera.yaw) + dz * Math.cos(this.camera.yaw)
    const side = dx * Math.cos(this.camera.yaw) - dz * Math.sin(this.camera.yaw)
    const scale = this.focal / Math.max(depth, .01)
    return { x: this.width / 2 + side * scale, y: this.height / 2 + this.camera.pitch + (1.65 - y) * scale, scale, depth }
  }

  private ellipse(x: number, y: number, rx: number, ry: number, color: string | CanvasGradient) {
    const c = this.ctx; c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fill()
  }

  private polygon(points: number[][], color: string | CanvasGradient) {
    const c = this.ctx; c.fillStyle = color; c.beginPath()
    points.forEach(([x, y], i) => { if (i === 0) c.moveTo(x, y); else c.lineTo(x, y) }); c.closePath(); c.fill()
  }

  private draw() {
    const c = this.ctx, w = this.width, h = this.height
    const theme = levelRules(this.state.round).setting
    const horizon = h / 2 + this.camera.pitch
    c.clearRect(0, 0, w, h)
    const sky = c.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, theme.sky); sky.addColorStop(.55, theme.haze); sky.addColorStop(1, '#f7f9ef')
    c.fillStyle = sky; c.fillRect(0, 0, w, h)
    const sunX = w * .72 - Math.sin(this.camera.yaw) * 100
    const sunY = horizon - h * .27
    const glow = c.createRadialGradient(sunX, sunY, 1, sunX, sunY, 120)
    glow.addColorStop(0, '#fffbe5d9'); glow.addColorStop(.4, '#fffce56b'); glow.addColorStop(1, '#fffde500')
    c.fillStyle = glow; c.fillRect(0, 0, w, h); this.ellipse(sunX, sunY, 31, 31, '#fffae4d9')
    if (theme.type === 'aurora') {
      c.save(); c.globalAlpha = .3
      for (let band = 0; band < 4; band++) {
        c.strokeStyle = ['#9bffcf', '#c5c1ff', '#9ef4e5', '#e8c7ff'][band]; c.lineWidth = 12 + band * 8
        c.beginPath(); c.moveTo(-50, horizon - 150 - band * 28)
        c.bezierCurveTo(w * .25, horizon - 300 + band * 18, w * .65, horizon - 100 - band * 37, w + 50, horizon - 270 + band * 10); c.stroke()
      }
      c.restore()
      for (let i = 0; i < 38; i++) this.ellipse((i * 131.73) % w, (i * 37.19) % Math.max(1, horizon - 80), 1, 1, '#fff9')
    }
    if (theme.type === 'cave') {
      const ceiling = [[0, 0], [w, 0], [w, 45]]
      for (let i = 12; i >= 0; i--) ceiling.push([i * w / 12, 60 + Math.sin(i * 13) ** 2 * 85])
      this.polygon(ceiling, '#8f82b4aa')
      for (let i = 0; i < 9; i++) this.polygon([[i * w / 8 - 16, 35], [i * w / 8 + 12, 35], [i * w / 8 + 4, 100 + i % 3 * 30]], '#c2bde38c')
    }
    // Soft paper-cut mountain silhouettes frame the open snowy clearing.
    for (let layer = 0; layer < 3; layer++) {
      const points = [[-w, horizon + 30]]
      for (let i = -5; i <= 18; i++) {
        const x = i * w / 10 - Math.sin(this.camera.yaw + layer) * 35
        const peak = Math.sin(i * 2.3 + layer * 5) * 30 + (layer === 0 ? 95 : 50)
        points.push([x, horizon - peak + layer * 25])
      }
      points.push([w * 2, h + 100], [-w, h + 100])
      this.polygon(points, theme.mountain[layer])
    }
    const ground = c.createLinearGradient(0, horizon, 0, h)
    ground.addColorStop(0, theme.haze); ground.addColorStop(.55, '#e9f3f3'); ground.addColorStop(1, theme.ground)
    c.fillStyle = ground; c.fillRect(0, Math.max(0, horizon + 6), w, h - horizon + 20)
    // Snowbanks and a meandering path are projected in world space.
    c.save(); c.lineCap = 'round'
    for (let i = 32; i > -26; i--) {
      const z = i * 1.8, center = Math.sin(z * .07) * 2
      const a = this.project(center - 1.9, .02, z), b = this.project(center + 1.9, .02, z)
      if (a.depth < .5) continue
      c.strokeStyle = '#c5dce433'; c.lineWidth = Math.max(1, a.scale * .5)
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke()
    }
    c.restore()
    if (theme.type === 'aurora') {
      for (let i = 0; i < 14; i++) {
        const p = this.project(Math.sin(i * 4) * 7, .01, 4 + i * 2)
        if (p.depth > .5) this.ellipse(p.x, p.y, p.scale * 1.6, p.scale * .12, '#9cc8df42')
      }
    }
    const objects: { depth: number; render: () => void }[] = []
    for (const cover of COVER) {
      const center = this.project((cover.min.x + cover.max.x) / 2, 0, (cover.min.z + cover.max.z) / 2)
      const reach = Math.hypot(cover.max.x - cover.min.x, cover.max.z - cover.min.z)
      if (center.depth > -reach) objects.push({ depth: center.depth, render: () => this.drawCover(cover) })
    }
    for (const landmark of Object.values(RETREAT_LANDMARKS)) {
      const p = this.project(landmark.x, 5.3, landmark.z)
      if (p.depth > 3 && p.x > 20 && p.x < w - 20) objects.push({ depth: p.depth, render: () => {
        c.save(); c.textAlign = 'center'; c.font = '700 10px sans-serif'
        const text = `${landmark.name.toUpperCase()} · COVER`, size = c.measureText(text).width
        c.fillStyle = '#faffefc9'; c.beginPath(); c.roundRect(p.x - size / 2 - 10, p.y - 15, size + 20, 23, 9); c.fill()
        c.fillStyle = '#658574'; c.fillText(text, p.x, p.y); c.restore()
      } })
    }
    for (const [index, tree] of this.trees.entries()) {
      const p = this.project(tree.x, 0, tree.z)
      if (p.depth > .5 && p.x > -p.scale * tree.size && p.x < w + p.scale * tree.size) {
        if (theme.type === 'cave') objects.push({ depth: p.depth, render: () => this.drawCrystal(tree, p) })
        else if (theme.type !== 'village' || index % 3 !== 0) objects.push({ depth: p.depth, render: () => this.drawTree(tree, p) })
      }
    }
    if (theme.type === 'village') for (const [index, house] of [[-9, 12], [10, 19], [-12, 28], [12, 36], [-13, -3]].entries()) {
      const p = this.project(house[0], 0, house[1])
      if (p.depth > .5) objects.push({ depth: p.depth, render: () => this.drawHouse(p, index) })
    }
    // A few little snow-covered boulders anchor the clearing.
    for (const rock of [[-6, 7], [8, 10], [-9, 30], [5, 33], [-4, -4], [12, 20]]) {
      const p = this.project(rock[0], 0, rock[1])
      if (p.depth > .5) objects.push({ depth: p.depth, render: () => { this.ellipse(p.x, p.y, p.scale * .8, p.scale * .21, '#aac7ce33'); this.ellipse(p.x, p.y - p.scale * .12, p.scale * .65, p.scale * .34, '#c6dce0'); this.ellipse(p.x - p.scale * .05, p.y - p.scale * .24, p.scale * .61, p.scale * .25, '#fbfff8') } })
    }
    for (const monster of this.monsters) {
      const p = this.project(monster.x, 0, monster.z)
      if (p.depth > .6 && p.x > -p.scale * 2 && p.x < w + p.scale * 2) objects.push({ depth: p.depth, render: () => this.drawMonster(monster, p) })
    }
    for (const ball of this.balls) {
      const p = this.project(ball.x, ball.y, ball.z)
      if (p.depth > .1) objects.push({ depth: p.depth, render: () => {
        const r = Math.max(2, Math.min(w * .075, p.scale * ball.radius))
        if (ball.owner === 'monster') { this.ellipse(p.x, p.y, r * 1.5, r * 1.5, '#f1a98b55'); c.strokeStyle = '#d68e75'; c.lineWidth = 2; c.beginPath(); c.arc(p.x, p.y, r + 3, 0, TAU); c.stroke() }
        else if (ball.splash > 0) this.ellipse(p.x, p.y, r * 1.4, r * 1.4, '#a6e9e47d')
        this.ellipse(p.x + 2, p.y + 2, r * 1.1, r * 1.1, '#acd0dd70'); this.ellipse(p.x, p.y, r, r, ball.color ?? '#fff'); this.ellipse(p.x - r * .25, p.y - r * .3, r * .35, r * .22, '#f3fbff')
      } })
    }
    for (const particle of this.particles) {
      const p = this.project(particle.x, particle.y, particle.z)
      if (p.depth > .2) objects.push({ depth: p.depth, render: () => { c.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1); this.ellipse(p.x, p.y, Math.max(1, p.scale * particle.size), Math.max(1, p.scale * particle.size), particle.color); c.globalAlpha = 1 } })
    }
    objects.sort((a, b) => b.depth - a.depth).forEach(o => o.render())
    for (const beam of this.beams) {
      const end = this.project(beam.to.x, beam.to.y, beam.to.z)
      if (end.depth <= .1) continue
      c.save(); c.globalAlpha = Math.min(1, beam.life / .13)
      c.strokeStyle = beam.color; c.lineWidth = beam.width * 3; c.lineCap = 'round'; c.globalAlpha *= .3
      c.beginPath(); c.moveTo(w * .69, h * .81); c.lineTo(end.x, end.y); c.stroke()
      c.globalAlpha *= 2; c.lineWidth = beam.width * .5; c.strokeStyle = '#f2ffff'
      c.beginPath(); c.moveTo(w * .69, h * .81); c.lineTo(end.x, end.y); c.stroke()
      for (let i = 0; i < 9; i++) {
        const t = ((i / 9 + this.time * 2) % 1), x = w * .69 + (end.x - w * .69) * t, y = h * .81 + (end.y - h * .81) * t
        this.ellipse(x + Math.sin(i * 7 + this.time * 15) * 14 * t, y + Math.cos(i * 9) * 10 * t, 2 + (1 - t) * 3, 2 + (1 - t) * 3, beam.color)
      }
      c.restore()
    }
    // Slow, drifting foreground flakes, with no external images or assets.
    for (let i = 0; i < 58; i++) {
      const x = ((i * 137.51 + Math.sin(this.time * .28 + i) * 19 - this.camera.yaw * 80) % w + w) % w
      const y = ((i * 87.33 + this.time * (8 + i % 7)) % h + h) % h
      this.ellipse(x, y, i % 5 === 0 ? 2.5 : 1.25, i % 5 === 0 ? 2.5 : 1.25, '#ffffffb3')
    }
    this.drawHands()
    this.drawShield()
    if (this.damageFlash > 0) {
      const flash = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .15, w / 2, h / 2, Math.max(w, h) * .6)
      flash.addColorStop(0, '#f2bca500'); flash.addColorStop(1, `rgba(235,139,108,${this.damageFlash * .6})`)
      c.fillStyle = flash; c.fillRect(0, 0, w, h)
    }
    if (this.hitFlash > 0 && this.state.mode === 'playing') {
      c.strokeStyle = `rgba(255,255,255,${this.hitFlash})`; c.lineWidth = 2
      for (let i = 0; i < 4; i++) { const angle = i * Math.PI / 2 + Math.PI / 4; c.beginPath(); c.moveTo(w / 2 + Math.cos(angle) * 18, h / 2 + Math.sin(angle) * 18); c.lineTo(w / 2 + Math.cos(angle) * 27, h / 2 + Math.sin(angle) * 27); c.stroke() }
    }
    if (this.state.mode === 'playing') this.drawRadar()
    if (this.state.mode === 'playing' && this.assistedTarget()) {
      c.strokeStyle = '#e6ffd7'; c.lineWidth = 2; c.beginPath(); c.arc(w / 2, h / 2, 19, 0, TAU); c.stroke()
    }
  }

  private drawTree(tree: Tree, p: ReturnType<SnowGame['project']>) {
    const c = this.ctx, s = p.scale * tree.size
    c.save(); c.translate(p.x, p.y)
    this.ellipse(0, 2, s * .36, s * .075, '#8eafb426')
    c.fillStyle = '#8f9b8a'; c.fillRect(-s * .045, -s * .4, s * .09, s * .4)
    for (let i = 0; i < 4; i++) {
      const base = -s * (.08 + i * .19), half = s * (.36 - i * .067), top = base - s * .43
      this.polygon([[-half, base], [-half * .22, top + s * .1], [0, top], [half * .3, top + s * .1], [half, base], [0, base + s * .045]], tree.shade > .5 ? '#729e96' : '#89b0a3')
      this.polygon([[-half * .91, base - s * .027], [0, top - s * .018], [half * .92, base - s * .027], [half * .42, base - s * .06], [0, base - s * .035], [-half * .4, base - s * .07]], '#f4faf1')
    }
    c.restore()
  }

  private worldFace(vertices: Vec3[], color: string) {
    const clipped: Vec3[] = []
    for (let i = 0; i < vertices.length; i++) {
      const a = vertices[i], b = vertices[(i + 1) % vertices.length]
      const da = this.project(a.x, a.y, a.z).depth, db = this.project(b.x, b.y, b.z).depth
      if (da >= .15) clipped.push(a)
      if ((da >= .15) !== (db >= .15)) {
        const t = (.15 - da) / (db - da)
        clipped.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t })
      }
    }
    if (clipped.length > 2) this.polygon(clipped.map(vertex => { const p = this.project(vertex.x, vertex.y, vertex.z); return [p.x, p.y] }), color)
  }

  private drawCover(cover: Cover) {
    const c = this.ctx, a = cover.min, b = cover.max, ice = cover.type === 'boulder', plane = cover.type === 'plane'
    const vertex = (x: number, y: number, z: number) => ({ x, y, z })
    const faces = [
      { points: [vertex(a.x, a.y, a.z), vertex(b.x, a.y, a.z), vertex(b.x, b.y, a.z), vertex(a.x, b.y, a.z)], color: ice ? '#b6dce7' : plane ? '#dfe7df' : '#e5f1f1' },
      { points: [vertex(b.x, a.y, b.z), vertex(a.x, a.y, b.z), vertex(a.x, b.y, b.z), vertex(b.x, b.y, b.z)], color: ice ? '#a3cddf' : plane ? '#d0dfd9' : '#d7e9ed' },
      { points: [vertex(a.x, a.y, b.z), vertex(a.x, a.y, a.z), vertex(a.x, b.y, a.z), vertex(a.x, b.y, b.z)], color: ice ? '#96c3d7' : plane ? '#b9ceca' : '#c8dfe7' },
      { points: [vertex(b.x, a.y, a.z), vertex(b.x, a.y, b.z), vertex(b.x, b.y, b.z), vertex(b.x, b.y, a.z)], color: ice ? '#89b9ce' : plane ? '#b0c8c2' : '#c1dbe3' },
      { points: [vertex(a.x, b.y, a.z), vertex(b.x, b.y, a.z), vertex(b.x, b.y, b.z), vertex(a.x, b.y, b.z)], color: ice ? '#e5f5f6' : '#fffef6' },
      { points: [vertex(a.x, a.y, b.z), vertex(b.x, a.y, b.z), vertex(b.x, a.y, a.z), vertex(a.x, a.y, a.z)], color: '#b4ced1' },
    ]
    faces.sort((left, right) => {
      const depth = (face: typeof left) => face.points.reduce((sum, point) => sum + this.project(point.x, point.y, point.z).depth, 0) / 4
      return depth(right) - depth(left)
    }).forEach(face => this.worldFace(face.points, face.color))
    const frontZ = this.camera.z < (a.z + b.z) / 2 ? a.z - .01 : b.z + .01
    if (cover.type === 'fort' || cover.type === 'igloo') {
      for (let row = 1; row < 4; row++) {
        const y = a.y + (b.y - a.y) * row / 4
        this.worldFace([vertex(a.x, y, frontZ), vertex(b.x, y, frontZ), vertex(b.x, y + .025, frontZ), vertex(a.x, y + .025, frontZ)], '#bdd6df88')
      }
      for (let row = 0; row < 4; row++) for (let x = a.x + (row % 2 ? .45 : .9); x < b.x; x += .9) {
        this.worldFace([vertex(x, a.y + (b.y - a.y) * row / 4, frontZ), vertex(x + .018, a.y + (b.y - a.y) * row / 4, frontZ), vertex(x + .018, a.y + (b.y - a.y) * (row + 1) / 4, frontZ), vertex(x, a.y + (b.y - a.y) * (row + 1) / 4, frontZ)], '#bdd6df70')
      }
      if (cover.type === 'fort') {
        const flagX = (a.x + b.x) / 2 + .5, z = (a.z + b.z) / 2
        this.worldFace([vertex(flagX, b.y, z), vertex(flagX + .025, b.y, z), vertex(flagX + .025, b.y + .75, z), vertex(flagX, b.y + .75, z)], '#83aa96')
        this.worldFace([vertex(flagX, b.y + .75, z), vertex(flagX + .55, b.y + .55, z), vertex(flagX, b.y + .36, z)], '#bedb91')
      }
    } else if (ice) {
      this.worldFace([vertex(a.x + .15, b.y * .15, frontZ), vertex(a.x + .23, b.y * .15, frontZ), vertex(b.x - .3, b.y * .85, frontZ), vertex(b.x - .42, b.y * .85, frontZ)], '#eefcff8c')
    } else if (plane) {
      const sideX = this.camera.x < (a.x + b.x) / 2 ? a.x - .012 : b.x + .012
      if (cover.id === 'plane-fuselage') {
        this.worldFace([vertex(sideX, .66, a.z), vertex(sideX, .66, b.z), vertex(sideX, 1.02, b.z), vertex(sideX, 1.02, a.z)], '#78a99d')
        for (let z = a.z + 1; z < b.z - 1; z += 1.6) this.worldFace([vertex(sideX, 1.32, z), vertex(sideX, 1.32, z + .68), vertex(sideX, 1.82, z + .68), vertex(sideX, 1.82, z)], '#7396aa')
      } else if (cover.id === 'plane-cockpit') {
        this.worldFace([vertex(a.x + .3, .94, frontZ), vertex(b.x - .3, .94, frontZ), vertex(b.x - .3, 1.45, frontZ), vertex(a.x + .3, 1.45, frontZ)], '#7fa5b5')
        this.worldFace([vertex((a.x + b.x) / 2 - .03, .94, frontZ), vertex((a.x + b.x) / 2 + .03, .94, frontZ), vertex((a.x + b.x) / 2 + .03, 1.45, frontZ), vertex((a.x + b.x) / 2 - .03, 1.45, frontZ)], '#dce9df')
      } else if (cover.id.includes('engine')) {
        const engine = this.project((a.x + b.x) / 2, .91, frontZ)
        if (engine.depth > .5) {
          this.ellipse(engine.x, engine.y, engine.scale * .46, engine.scale * .46, '#809d9e')
          this.ellipse(engine.x, engine.y, engine.scale * .34, engine.scale * .34, '#496d74')
          this.ellipse(engine.x, engine.y, engine.scale * .11, engine.scale * .11, '#cfdfd8')
        }
      } else if (cover.id.includes('wing') || cover.id.includes('fin')) {
        const stripeY = a.y + (b.y - a.y) * .38
        this.worldFace([vertex(a.x, stripeY, frontZ), vertex(b.x, stripeY, frontZ), vertex(b.x, stripeY + (b.y - a.y) * .23, frontZ), vertex(a.x, stripeY + (b.y - a.y) * .23, frontZ)], '#84b1a4')
      }
    }
    const label = this.project((a.x + b.x) / 2, a.y + (b.y - a.y) * .53, frontZ)
    const labelText = cover.label ?? (cover.type === 'fort' ? 'SNOW FORT' : ice ? 'ICE COVER' : '')
    if (labelText && label.depth > 1) {
      c.save(); c.font = `700 ${Math.min(16, Math.max(6, label.scale * .13))}px sans-serif`; c.textAlign = 'center'; c.fillStyle = ice ? '#669aaa' : '#86a2a3'
      c.fillText(labelText, label.x, label.y); c.restore()
    }
  }

  private drawHouse(p: ReturnType<SnowGame['project']>, index: number) {
    const c = this.ctx
    c.save(); c.translate(p.x, p.y); c.scale(p.scale, p.scale)
    this.ellipse(0, 0, 2.8, .35, '#aa94b02b')
    c.fillStyle = index % 2 ? '#9ebbc5' : '#dab0b6'; c.fillRect(-1.7, -2.4, 3.4, 2.4)
    c.fillStyle = '#bd8f9e'; c.fillRect(1.05, -3.8, .4, 1.4)
    this.polygon([[-2.1, -2.35], [0, -4.1], [2.1, -2.35]], '#be8f9f')
    this.polygon([[-2.25, -2.4], [0, -4.3], [2.25, -2.4], [1.7, -2.55], [0, -3.9], [-1.7, -2.55]], '#fff9ef')
    c.fillStyle = '#795b69'; c.beginPath(); c.roundRect(-.35, -1.3, .7, 1.3, [.35, .35, 0, 0]); c.fill()
    for (const x of [-1.1, .7]) {
      c.fillStyle = '#fff0b9'; c.fillRect(x, -1.65, .55, .7)
      c.strokeStyle = '#a88896'; c.lineWidth = .055; c.strokeRect(x, -1.65, .55, .7)
      c.beginPath(); c.moveTo(x + .275, -1.65); c.lineTo(x + .275, -.95); c.moveTo(x, -1.3); c.lineTo(x + .55, -1.3); c.stroke()
    }
    for (let i = 0; i < 9; i++) this.ellipse(-1.7 + i * .42, -2.32, .045, .065, ['#fbdb8e', '#c0e1b7', '#f2bac0'][i % 3])
    for (const x of [-2, 2]) {
      c.strokeStyle = '#fff'; c.lineWidth = .12; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, -1.55); c.stroke()
      c.strokeStyle = '#dc9f9c'; c.lineWidth = .06
      for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(x - .045, -i * .3); c.lineTo(x + .045, -i * .3 - .12); c.stroke() }
    }
    c.restore()
  }

  private drawCrystal(tree: Tree, p: ReturnType<SnowGame['project']>) {
    const c = this.ctx
    c.save(); c.translate(p.x, p.y); c.scale(p.scale * tree.size, p.scale * tree.size)
    this.ellipse(0, 0, .45, .09, '#aa9bc03b')
    const shades = tree.shade > .5 ? ['#adcde4', '#d3e5fa', '#8eaccd'] : ['#bdacd9', '#e1d5f4', '#a193c0']
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * .18, height = i === 1 ? 1 : .62
      this.polygon([[x - .12, 0], [x - .16, -height * .78], [x, -height], [x + .14, -height * .78], [x + .1, 0]], shades[0])
      this.polygon([[x, -height], [x + .14, -height * .78], [x + .1, 0], [x, -.03]], shades[1])
      c.strokeStyle = '#f6f4ffb0'; c.lineWidth = .008; c.beginPath(); c.moveTo(x, -height); c.lineTo(x, -.05); c.stroke()
    }
    c.restore()
  }

  private drawMonster(m: Monster, p: ReturnType<SnowGame['project']>) {
    const appearance = m.kind.replace("boss-", "")
    const isBoss = m.kind.startsWith("boss-")
    const type = MONSTER_TYPES[m.kind]
    const c = this.ctx, s = p.scale * type.scale, color = palettes[m.color]
    const hop = m.frozen ? 0 : Math.abs(Math.sin(this.time * (appearance === 'hopper' ? 5 : 2) + m.phase)) * (appearance === 'hopper' ? .23 : .12)
    c.save(); c.translate(p.x, p.y)
    this.ellipse(0, .02 * s, .71 * s, .13 * s, '#718fa531')
    const windingUp = this.state.mode === 'playing' && !m.frozen && m.nextAttack - this.elapsed < .8
    if (windingUp) {
      c.strokeStyle = '#e9a87acc'; c.lineWidth = Math.max(1, s * .025)
      c.beginPath(); c.ellipse(0, .02 * s, .78 * s, .16 * s, 0, 0, TAU); c.stroke()
    }
    c.scale(s, s); c.translate(0, -hop)
    if (isBoss) {
      c.strokeStyle = this.bossEnraged(m) ? '#e9b089' : '#d5c5f0'; c.lineWidth = .025
      c.beginPath(); c.ellipse(0, .03, 1, .13, 0, 0, TAU); c.stroke()
    }
    if (m.wobble > 0) c.rotate(Math.sin(m.wobble * 22) * .08 * m.wobble)
    // Tiny boots and big, soft, rounded bodies.
    this.ellipse(-.29, -.12, .22, .14, color.dark); this.ellipse(.29, -.12, .22, .14, color.dark)
    const fur = c.createLinearGradient(-.5, -1.8, .5, 0)
    fur.addColorStop(0, color.light); fur.addColorStop(.5, color.body); fur.addColorStop(1, color.dark)
    c.fillStyle = fur; c.beginPath()
    if (appearance === 'yeti') { c.moveTo(-.66, -.22); c.bezierCurveTo(-.91, -.6, -.84, -1.7, -.36, -1.82); c.bezierCurveTo(.18, -2, .79, -1.7, .79, -.85); c.lineTo(.67, -.22); c.quadraticCurveTo(0, -.02, -.66, -.22) }
    else if (appearance === 'wizard') { c.moveTo(-.69, -.2); c.quadraticCurveTo(-.3, -1.1, -.48, -1.5); c.quadraticCurveTo(0, -1.97, .49, -1.5); c.quadraticCurveTo(.35, -.9, .69, -.2); c.quadraticCurveTo(0, .04, -.69, -.2) }
    else { c.moveTo(-.54, -.36); c.bezierCurveTo(-.81, -.8, -.61, -1.63, -.3, -1.75); c.bezierCurveTo(-.12, -1.87, .39, -1.78, .5, -1.53); c.bezierCurveTo(.65, -1.3, .77, -.67, .49, -.32); c.bezierCurveTo(.27, -.09, -.35, -.11, -.54, -.36) }
    c.fill()
    // Small fur tufts keep these monsters looking like fuzzy plush toys.
    this.polygon([[-.6, -.88], [-.76, -.96], [-.61, -1.05], [-.74, -1.17], [-.55, -1.15]], color.body)
    this.polygon([[.6, -.88], [.73, -.97], [.59, -1.06], [.7, -1.19], [.54, -1.15]], color.body)
    this.ellipse(0, -.58, .36, .32, color.belly)
    const wave = m.frozen ? 0 : Math.sin(this.time * 2.6 + m.phase) * .07
    c.save(); c.translate(-.54, -.85); c.rotate(-.5 + wave); this.ellipse(-.12, .08, .15, .31, color.body); this.ellipse(-.12, .27, .13, .12, color.light); c.restore()
    c.save(); c.translate(.52, -.94); c.rotate(-.6 + wave * 2); this.ellipse(.12, -.07, .15, .33, color.body); this.ellipse(.12, -.31, .14, .12, color.light); c.restore()
    // Each species has a distinct silhouette, outfit, and attack pattern.
    if (appearance === 'puff') {
    c.strokeStyle = '#fff3cf'; c.lineWidth = .12; c.lineCap = 'round'
    c.beginPath(); c.moveTo(-.4, -1.59); c.quadraticCurveTo(-.64, -1.75, -.51, -1.92); c.stroke()
    c.beginPath(); c.moveTo(.4, -1.57); c.quadraticCurveTo(.62, -1.72, .5, -1.9); c.stroke()
    c.fillStyle = color.hat; c.beginPath(); c.moveTo(-.33, -1.69); c.quadraticCurveTo(-.33, -2.08, .07, -2.02); c.quadraticCurveTo(.32, -2.02, .34, -1.7); c.closePath(); c.fill()
    c.strokeStyle = color.hat; c.lineWidth = .14; c.beginPath(); c.moveTo(-.35, -1.7); c.quadraticCurveTo(0, -1.76, .35, -1.7); c.stroke()
    this.ellipse(.07, -2.07, .12, .12, '#fff5df')
    c.strokeStyle = '#ffffff35'; c.lineWidth = .018
    for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(-.25 + i * .1, -1.75); c.lineTo(-.2 + i * .08, -1.93); c.stroke() }
    } else if (appearance === 'hopper') {
      for (const side of [-1, 1]) {
        c.save(); c.translate(side * .27, -1.63); c.rotate(side * .16)
        this.ellipse(0, -.42, .15, .58, color.body); this.ellipse(0, -.45, .07, .37, '#f3d2c1'); c.restore()
      }
      c.strokeStyle = '#83bdb4'; c.lineWidth = .13; c.lineCap = 'round'; c.beginPath(); c.moveTo(-.4, -.97); c.quadraticCurveTo(0, -.88, .4, -.97); c.stroke()
      this.polygon([[.2, -.95], [.4, -.95], [.39, -.49], [.22, -.58]], '#83bdb4')
    } else if (appearance === 'yeti') {
      this.polygon([[-.57, -1.55], [-.55, -1.88], [-.29, -1.8], [-.04, -2.04], [.11, -1.82], [.35, -1.96], [.57, -1.58], [.18, -1.69], [0, -1.52], [-.2, -1.7]], '#eff8f5')
      c.strokeStyle = '#729aaf'; c.lineWidth = .14; c.beginPath(); c.moveTo(-.65, -.52); c.quadraticCurveTo(0, -.38, .65, -.52); c.stroke()
      this.polygon([[-.15, -.55], [0, -.71], [.15, -.55], [0, -.37]], '#dfeaf2')
    } else {
      this.polygon([[-.65, -1.7], [-.11, -2.61], [.15, -2.46], [.51, -1.7]], '#8f85bd')
      c.strokeStyle = '#d8cf98'; c.lineWidth = .12; c.lineCap = 'round'; c.beginPath(); c.moveTo(-.61, -1.71); c.quadraticCurveTo(0, -1.83, .6, -1.71); c.stroke()
      c.font = '.24px sans-serif'; c.textAlign = 'center'; c.fillStyle = '#f4ecc0'; c.fillText('✧', -.06, -2.1)
      c.strokeStyle = '#9d8aaf'; c.lineWidth = .055; c.beginPath(); c.moveTo(-.9, -.1); c.lineTo(-.9, -1.8); c.stroke()
      this.ellipse(-.9, -1.85, .13, .16, '#ddf5ed'); this.ellipse(-.93, -1.9, .04, .05, '#fff')
    }
    if (isBoss) {
      this.polygon([[-.49, -1.98], [-.58, -2.36], [-.25, -2.19], [0, -2.51], [.25, -2.19], [.56, -2.36], [.46, -1.98]], '#ead294')
      this.ellipse(0, -2.15, .07, .08, this.bossEnraged(m) ? '#e8a398' : '#b6dfe8')
      if (this.bossEnraged(m)) { this.ellipse(-.91, -1.13, .12, .12, '#f6ead4'); this.ellipse(.91, -1.13, .12, .12, '#f6ead4') }
    }
    // Wide, curious eyes, rosy cheeks, and a smile. No scary teeth.
    const blink = !m.frozen && Math.sin(this.time * .9 + m.phase) > .995
    for (const eye of appearance === 'wizard' ? [0] : [-.22, .22]) {
      this.ellipse(eye, -1.36, appearance === 'wizard' ? .24 : .155, blink ? .025 : .19, '#fffef4')
      if (!blink) { this.ellipse(eye + Math.sin(this.time + m.phase) * .012, -1.34, appearance === 'wizard' ? .09 : .067, .087, '#334847'); this.ellipse(eye - .018, -1.38, .022, .027, '#fff') }
    }
    this.ellipse(-.37, -1.12, .09, .045, '#ef9d9b7d'); this.ellipse(.37, -1.12, .09, .045, '#ef9d9b7d')
    this.ellipse(0, -1.15, .06, .045, color.dark)
    c.strokeStyle = '#4e555b'; c.lineWidth = .026; c.beginPath(); c.moveTo(-.13, -1.04); c.quadraticCurveTo(0, -.9, .13, -1.04); c.stroke()
    if (!m.frozen) {
      const required = frostRequired(this.state.round, m.kind)
      c.fillStyle = '#ffffffb0'; c.beginPath(); c.roundRect(-.43, -2.93, .86, .075, .03); c.fill()
      c.fillStyle = '#74b9cc'; c.beginPath(); c.roundRect(-.43, -2.93, .86 * Math.min(1, m.hits / required), .075, .03); c.fill()
      c.font = '600 .115px sans-serif'; c.textAlign = 'center'; c.fillStyle = '#426b73'; c.fillText(`${Math.floor(m.hits)}/${required} frost`, 0, -3.03)
      c.font = '700 .13px sans-serif'; c.fillText(type.name, 0, -3.22)
      if (windingUp) {
        this.ellipse(.11, -3.48, .13, .13, '#f3c597')
        c.font = 'bold .18px sans-serif'; c.fillStyle = '#89634b'; c.fillText('!', .11, -3.42)
        this.ellipse(.73, -1.15, .16, .16, '#fffdf7')
      }
    }
    if (m.hits > 0 && !m.frozen) {
      this.ellipse(-.43, -.7, .17, .12, '#f6fcffbf'); this.ellipse(.22, -1.56, .16, .1, '#f6fcffcc')
    }
    if (m.frozen) {
      const pop = 1 + Math.max(0, .3 - (this.time - m.freezeTime)) * .25
      c.save(); c.scale(pop, pop)
      const ice = c.createLinearGradient(-.8, -2.3, .8, 0)
      ice.addColorStop(0, '#e4fbff9c'); ice.addColorStop(.5, '#b5e8f34a'); ice.addColorStop(1, '#7dc7e491')
      this.polygon([[-.83, -.12], [-.83, -2.14], [-.58, -2.37], [.67, -2.37], [.87, -2.13], [.87, -.12], [.63, .03], [-.58, .03]], ice)
      c.strokeStyle = '#efffffde'; c.lineWidth = .025; c.beginPath(); c.moveTo(-.83, -.12); c.lineTo(-.83, -2.14); c.lineTo(-.58, -2.37); c.lineTo(.67, -2.37); c.lineTo(.87, -2.13); c.lineTo(.87, -.12); c.lineTo(.63, .03); c.lineTo(-.58, .03); c.closePath(); c.stroke()
      this.polygon([[-.73, -2.08], [-.55, -2.24], [-.35, -2.24], [-.73, -1.24]], '#ffffff78')
      this.polygon([[.49, -2.24], [.72, -2.08], [.72, -.24], [.49, -.34]], '#e9ffff55')
      this.polygon([[-.7, -.5], [.3, -2.24], [.43, -2.24], [-.59, -.35]], '#fff5')
      c.restore()
      c.font = '.27px sans-serif'; c.textAlign = 'center'; c.fillStyle = '#6ba5b6'; c.fillText('✧', .05, -2.65)
    }
    c.restore()
    // Depth fog keeps the far end of the forest calm and soft.
    if (p.depth > 25) { c.save(); c.globalAlpha = Math.min(.23, (p.depth - 25) / 150); this.ellipse(p.x, p.y - s, s * .8, s * 1.3, '#eef7ed'); c.restore() }
  }

  private drawHands() {
    const c = this.ctx, w = this.width, h = this.height
    const scale = Math.min(w / 1100, h / 650) * (w < 650 ? 1.5 : 1)
    const bob = this.state.mode === 'playing' && this.moving ? Math.sin(this.time * 9) * 5 : Math.sin(this.time * 1.5) * 3
    c.save(); c.translate(w * (this.state.mode === 'ready' ? .76 : .67), h + 48 + bob); c.scale(scale, scale)
    const gear = getWeapon(this.state.weapon)
    const kick = gear.mode === 'hose' || gear.mode === 'beam' ? .06 : gear.splash > 0 ? 1.25 : 1
    if (this.throwAnim > 0) { c.translate(-Math.sin(this.throwAnim * Math.PI) * 70 * kick, -Math.sin(this.throwAnim * Math.PI) * 85 * kick); c.rotate(-Math.sin(this.throwAnim * Math.PI) * .3 * kick) }
    if (this.state.weapon !== 'snowball') {
      c.translate(50, -20); c.rotate(-.28)
      const cannon = gear.splash > 0
      const barrelWidth = cannon ? 104 : 67
      if (gear.mode === 'hose' || gear.mode === 'beam') {
        c.strokeStyle = '#436f76'; c.lineWidth = 23; c.beginPath(); c.moveTo(21, -40); c.bezierCurveTo(143, -32, 177, 58, 71, 115); c.stroke()
        c.strokeStyle = gear.color; c.lineWidth = 13; c.stroke()
      }
      c.fillStyle = '#426e73'; c.beginPath(); c.roundRect(-barrelWidth / 2, -185, barrelWidth, 250, 22); c.fill()
      c.fillStyle = gear.unlockLevel > 1 ? gear.color : cannon ? '#739e92' : '#a9bf9b'; c.beginPath(); c.roundRect(-barrelWidth / 2 + 8, -180, barrelWidth / 2, 240, 15); c.fill()
      c.fillStyle = '#eee9d1'; c.fillRect(-barrelWidth / 2 - 3, -102, barrelWidth + 6, 25)
      this.ellipse(0, -185, barrelWidth / 2 + 12, cannon ? 40 : 29, '#f7f1dd')
      this.ellipse(0, -185, barrelWidth / 2 + 3, cannon ? 31 : 22, '#4c7377')
      this.ellipse(0, -185, barrelWidth / 2 - 5, cannon ? 24 : 16, '#254e58')
      if (gear.mode === 'hose' || gear.mode === 'beam') {
        this.ellipse(0, -185, 28, 19, gear.color)
        for (let i = -1; i <= 1; i++) this.ellipse(i * 12, -185, 3, 5, '#3b818e')
      } else if (gear.mode === 'shotgun') {
        for (const x of [-20, 20]) { this.ellipse(x, -185, 18, 20, '#dfefff'); this.ellipse(x, -185, 12, 14, '#396474') }
      } else if (this.state.cooldown < .15) this.ellipse(-2, -189, cannon ? 37 : 18, cannon ? 24 : 13, gear.unlockLevel > 1 ? gear.color : '#ecfaf7')
      c.fillStyle = '#c9dba8'; c.beginPath(); c.roundRect(barrelWidth / 2 - 3, -43, 29, 67, 12); c.fill()
      c.font = 'bold 15px sans-serif'; c.fillStyle = '#f5f6dd'; c.textAlign = 'center'; c.fillText(`❄ ${gear.key || 'MAX'}`, 0, -30)
      // A mitten grips the side handle.
      this.ellipse(barrelWidth / 2 + 14, 13, 26, 39, '#527e72')
      c.restore(); return
    }
    c.rotate(-.2)
    // A quilted mitten and cuff make the first-person view unmistakable.
    c.fillStyle = '#497d77'; c.beginPath(); c.moveTo(12, 90); c.lineTo(-27, -40); c.quadraticCurveTo(-57, -76, -34, -108); c.quadraticCurveTo(-14, -125, 5, -97); c.lineTo(14, -78); c.lineTo(7, -139); c.quadraticCurveTo(2, -184, 45, -188); c.quadraticCurveTo(93, -190, 95, -145); c.lineTo(108, -66); c.lineTo(143, 65); c.closePath(); c.fill()
    c.fillStyle = '#659c90'; c.beginPath(); c.moveTo(33, -151); c.quadraticCurveTo(55, -170, 77, -149); c.lineTo(94, -52); c.lineTo(41, -44); c.closePath(); c.fill()
    c.strokeStyle = '#9dc4ad55'; c.lineWidth = 2
    for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(25, -121 + i * 17); c.lineTo(86, -135 + i * 17); c.stroke() }
    c.fillStyle = '#f2edda'; c.beginPath(); c.roundRect(1, -24, 119, 38, 9); c.fill()
    c.strokeStyle = '#c9ceb7'; c.lineWidth = 2
    for (let i = 0; i < 13; i++) { c.beginPath(); c.moveTo(8 + i * 8, -19); c.lineTo(13 + i * 8, 9); c.stroke() }
    if (this.throwAnim < .35) {
      const ball = c.createRadialGradient(6, -215, 8, 35, -185, 71)
      ball.addColorStop(0, '#fffef8'); ball.addColorStop(.55, '#f7fffc'); ball.addColorStop(1, '#bcdce6')
      this.ellipse(29, -179, 67, 65, ball)
      for (let i = 0; i < 15; i++) this.ellipse(29 + Math.cos(i * 2.4) * (20 + i * 2), -179 + Math.sin(i * 2.4) * (20 + i * 2), 1.5 + i % 2, 1, '#bddae644')
    }
    c.restore()
  }

  private drawShield() {
    if (this.state.mode === 'ready' || this.state.mode === 'levels') return
    const c = this.ctx, raised = this.state.shieldRaised
    const radius = Math.min(this.width * .18, this.height * .24)
    const bob = Math.sin(this.time * 1.7) * 3
    c.save(); c.translate(this.width * .24, this.height * (raised ? .7 : 1.12) + bob); c.rotate(raised ? -.18 : -.4); c.scale(.85, 1)
    const metal = c.createRadialGradient(-radius * .3, -radius * .4, 5, 0, 0, radius)
    metal.addColorStop(0, '#edf0e9'); metal.addColorStop(.3, '#c1d0cf'); metal.addColorStop(.7, '#9aafaf'); metal.addColorStop(1, '#69898d')
    this.ellipse(4, 6, radius, radius, '#46697042'); this.ellipse(0, 0, radius, radius, metal)
    c.strokeStyle = '#edf7ed'; c.lineWidth = Math.max(1, radius * .025); c.beginPath(); c.arc(0, 0, radius * .95, 0, TAU); c.stroke()
    for (const ring of [.35, .67, .82]) {
      c.strokeStyle = '#72919599'; c.lineWidth = Math.max(1, radius * .018); c.beginPath(); c.arc(0, 0, radius * ring, 0, TAU); c.stroke()
      c.strokeStyle = '#e4eeea99'; c.lineWidth = Math.max(1, radius * .008); c.beginPath(); c.arc(-2, -2, radius * ring, 0, TAU); c.stroke()
    }
    c.strokeStyle = '#839e9f'; c.lineWidth = Math.max(1, radius * .014)
    for (let rib = 0; rib < 12; rib++) {
      const angle = rib * TAU / 12
      c.beginPath(); c.moveTo(Math.cos(angle) * radius * .39, Math.sin(angle) * radius * .39); c.lineTo(Math.cos(angle) * radius * .78, Math.sin(angle) * radius * .78); c.stroke()
    }
    c.fillStyle = '#779395'; c.beginPath(); c.roundRect(-radius * .22, -radius * .12, radius * .44, radius * .2, radius * .045); c.fill()
    c.strokeStyle = '#e4ede4'; c.lineWidth = radius * .045; c.beginPath(); c.roundRect(-radius * .16, -radius * .09, radius * .32, radius * .17, radius * .04); c.stroke()
    for (const side of [-1, 1]) this.ellipse(side * radius * .26, 0, radius * .025, radius * .025, '#dce8df')
    c.fillStyle = '#51777b'; c.font = `700 ${radius * .07}px sans-serif`; c.textAlign = 'center'; c.fillText('SNOW PATROL', 0, -radius * .49)
    if (this.shieldFlash > 0) { c.strokeStyle = `rgba(255,249,202,${this.shieldFlash})`; c.lineWidth = radius * .04; c.beginPath(); c.arc(0, 0, radius * .98, 0, TAU); c.stroke() }
    c.restore()
  }

  private drawRadar() {
    // Offscreen markers point toward any remaining pals, even after turning around.
    const c = this.ctx
    for (const m of this.monsters) {
      if (m.frozen) continue
      const angle = Math.atan2(m.x - this.camera.x, m.z - this.camera.z) - this.camera.yaw
      const normalized = Math.atan2(Math.sin(angle), Math.cos(angle))
      const p = this.project(m.x, 1, m.z)
      if (p.depth > 0 && p.x > 30 && p.x < this.width - 30) continue
      const x = normalized > 0 ? this.width - 21 : 21
      c.save(); c.translate(x, this.height / 2); c.rotate(normalized > 0 ? 0 : Math.PI)
      this.polygon([[-5, -7], [4, 0], [-5, 7]], '#426e5e88'); c.restore()
    }
  }

  destroy() {
    this.dead = true; cancelAnimationFrame(this.frame); this.resizeObserver.disconnect()
    this.cleanups.forEach(cleanup => cleanup()); this.keys.clear()
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
    if (this.audio) void this.audio.close()
  }
}
