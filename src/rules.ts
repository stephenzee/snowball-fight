export type WeaponId = 'rifle' | 'grenade' | 'rocket'
export const WEAPON_IDS: WeaponId[] = ['rifle', 'grenade', 'rocket']
export type Weapon = {
  id: WeaponId; name: string; key: string; detail: string; cooldown: number; speed: number
  radius: number; damage: number; splash: number; gravity: number; tier: number
  mode: 'direct' | 'lob'; color: string; heat: number; range: number; lifetime: number
}

export function weaponsForLevel(level: number): Weapon[] {
  const tier = Math.max(1, Math.min(LEVEL_COUNT, Math.floor(level))), index = tier - 1
  const rifleDamage = [2.5, 4, 5, 7, 9, 12, 15, 18][index]
  const grenadeDamage = [10, 16, 24, 36, 52, 76, 108, 144][index]
  const rocketDamage = [5, 8, 13, 20, 30, 42, 57, 76][index]
  return [
    { id: 'rifle', name: 'Frost Rifle', key: '1', detail: `Mk ${tier} · ${rifleDamage} frost · precise follow-up shots`, cooldown: .48, speed: 100, radius: .065, damage: rifleDamage, splash: 0, gravity: 0, tier, mode: 'direct', color: '#d5f6ff', heat: 8, range: 85, lifetime: .85 },
    { id: 'grenade', name: 'Snow Grenade Launcher', key: '2', detail: `Mk ${tier} · ${grenadeDamage} frost · aim at the snow`, cooldown: 1.25, speed: 25, radius: .24, damage: grenadeDamage, splash: 3.2, gravity: 18, tier, mode: 'lob', color: '#c9f379', heat: 26, range: 32, lifetime: 5 },
    { id: 'rocket', name: 'Snow Rocket Launcher', key: '3', detail: `Mk ${tier} · ${rocketDamage} frost · 120 m straight flight`, cooldown: 1.65, speed: 48, radius: .2, damage: rocketDamage, splash: 2.4, gravity: 0, tier, mode: 'direct', color: '#ffd399', heat: 30, range: 120, lifetime: 2.5 },
  ]
}

export function getWeapon(id: WeaponId, level = 1): Weapon {
  return weaponsForLevel(level).find(weapon => weapon.id === id)!
}

export function upgradeForLevel(level: number) {
  const [rifle, grenade, rocket] = weaponsForLevel(level)
  return { name: `Frost kit Mk ${rifle.tier}`, detail: `Rifle ${rifle.damage} · Grenades ${grenade.damage} · Rockets ${rocket.damage} frost` }
}

export type MonsterKind = 'puff' | 'hopper' | 'yeti' | 'wizard' | 'boss-yeti' | 'boss-wizard'
export const MONSTER_TYPES = {
  puff: { name: 'Puff', scale: 1, frost: 1, moveSpeed: 1, range: 1, attack: 1, projectileSpeed: 1, damage: 1, pellets: 1, color: 0 },
  hopper: { name: 'Hopper', scale: .74, frost: .8, moveSpeed: 2.2, range: 1.8, attack: .8, projectileSpeed: 1.3, damage: 1, pellets: 1, color: 2 },
  yeti: { name: 'Yeti', scale: 1.4, frost: 2.5, moveSpeed: .5, range: .55, attack: 1.4, projectileSpeed: .8, damage: 2, pellets: 1, color: 3 },
  wizard: { name: 'Snow Wizard', scale: 1.05, frost: 1.5, moveSpeed: .85, range: 1.2, attack: 1.15, projectileSpeed: 1, damage: 1, pellets: 3, color: 4 },
  'boss-yeti': { name: 'Baron Brr', scale: 2.1, frost: 12, moveSpeed: .7, range: 1.3, attack: .65, projectileSpeed: 1.1, damage: 2, pellets: 3, color: 3 },
  'boss-wizard': { name: 'Queen Flurry', scale: 2.05, frost: 16, moveSpeed: 1.1, range: 2, attack: .55, projectileSpeed: 1.15, damage: 2, pellets: 5, color: 4 },
} satisfies Record<MonsterKind, object>

export function frostRequired(level: number, kind: MonsterKind) {
  return Math.ceil(levelRules(level).frostNeeded * MONSTER_TYPES[kind].frost)
}

export const LEVEL_COUNT = 8
export const AIM_ASSIST_ANGLE = Math.PI / 60
export const HEAT_CAPACITY = 100
export const HEAT_GAIN_SCALE = .85
export const HEAT_RECOVERY = 22
export const HEAT_COOL_DELAY = .25
export const OVERHEAT_RECOVER_AT = 30
export function bossForLevel(level: number): MonsterKind | null {
  return level === 4 ? 'boss-yeti' : level === LEVEL_COUNT ? 'boss-wizard' : null
}

export function splashDamage(damage: number, distance: number, radius: number) {
  return distance > radius ? 0 : damage * (.25 + .75 * Math.max(0, 1 - distance / radius))
}

export const SETTINGS = [
  { name: 'Frosty Forest', subtitle: 'Pine trees, powder snow & playful rivals.', sky: '#acd7e5', haze: '#e2f0ec', ground: '#d9eaf0', mountain: ['#bdd9db', '#cce2df', '#d9ebe5'], weather: '−4° · FRESH POWDER', type: 'forest' },
  { name: 'Peppermint Village', subtitle: 'A sweet little town with a feisty snow crew.', sky: '#edc2be', haze: '#fff0db', ground: '#eedfe8', mountain: ['#d7bacd', '#e7d0d9', '#f0e1df'], weather: '−6° · SUGAR-DUSTED STREETS', type: 'village' },
  { name: 'Aurora Lake', subtitle: 'Northern lights. Quick feet. Cooler monsters.', sky: '#344e80', haze: '#9cc6d2', ground: '#b6d5e6', mountain: ['#657ca4', '#829fba', '#accad7'], weather: '−12° · A LITTLE SLIPPERY', type: 'aurora' },
  { name: 'Crystal Caverns', subtitle: 'Glowing crystals & the chilliest crew yet.', sky: '#9687be', haze: '#d4d8ef', ground: '#d4d3ed', mountain: ['#aca4d1', '#bdbade', '#d5d4e8'], weather: '−16° · EXTRA FROSTY', type: 'cave' },
]

export function levelRules(level: number) {
  const safeLevel = Math.max(1, Math.floor(level))
  return {
    setting: SETTINGS[(safeLevel - 1) % SETTINGS.length],
    total: Math.min(12, 5 + safeLevel),
    frostNeeded: [6, 10, 16, 23, 34, 48, 64, 84][Math.min(LEVEL_COUNT, safeLevel) - 1],
    movementSpeed: .55 + Math.min(safeLevel - 1, 12) * .12,
    movementRange: .65 + Math.min(safeLevel - 1, 8) * .17,
    attackInterval: Math.max(1.7, 6.5 - (safeLevel - 1) * .65),
    projectileSpeed: 7 + Math.min(safeLevel - 1, 15) * 1.3,
  }
}
