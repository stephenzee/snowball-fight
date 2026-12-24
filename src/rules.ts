export type WeaponId = 'snowball' | 'flurry' | 'cannon' | `unlock-${number}`
export type Weapon = {
  id: WeaponId; name: string; key: string; detail: string; cooldown: number; speed: number
  radius: number; damage: number; splash: number; gravity: number; unlockLevel: number
  mode: 'ball' | 'hose' | 'shotgun' | 'beam'; pellets: number; color: string; heat: number
}
export const WEAPONS: Weapon[] = [
  { id: 'snowball', name: 'Snowball', key: '1', detail: 'Never overheats · 1 frost', cooldown: .34, speed: 26, radius: .105, damage: 1, splash: 0, gravity: 3.2, unlockLevel: 1, mode: 'ball', pellets: 1, color: '#ffffff', heat: 0 },
  { id: 'flurry', name: 'Flurry blaster', key: '2', detail: 'Rapid fire · 1 frost', cooldown: .13, speed: 32, radius: .075, damage: 1, splash: 0, gravity: 2.5, unlockLevel: 1, mode: 'ball', pellets: 1, color: '#ffffff', heat: 4 },
  { id: 'cannon', name: 'Snowball cannon', key: '3', detail: '8 frost · heavy splash', cooldown: .75, speed: 38, radius: .34, damage: 8, splash: 3, gravity: 1.8, unlockLevel: 1, mode: 'ball', pellets: 1, color: '#d6f7ff', heat: 22 },
]

export function unlockedWeapon(level: number): Weapon {
  const common = { id: `unlock-${level}` as WeaponId, key: level <= 7 ? String(level + 2) : '', unlockLevel: level, speed: 40, radius: .17, gravity: 0, pellets: 1 }
  if (level === 2) return { ...common, name: 'Ice hose', detail: 'Short bursts · chilling spray', mode: 'hose', cooldown: .085, damage: 2, splash: 0, color: '#a9f4f2', heat: 4 }
  if (level === 3) return { ...common, name: 'Shard shotgun', detail: '7 icy shards · 6 frost each', mode: 'shotgun', cooldown: .85, damage: 6, splash: 0, pellets: 7, color: '#b9e6ff', heat: 19 }
  if (level === 4) return { ...common, name: 'Blizzard orb', detail: '50 frost · enormous blast', mode: 'ball', cooldown: .95, damage: 50, splash: 5, radius: .48, color: '#d7beff', heat: 38 }
  if (level === 5) return { ...common, name: 'Aurora beam', detail: 'Piercing ray · 9 frost per pulse', mode: 'beam', cooldown: .1, damage: 9, splash: 0, color: '#baf8c8', heat: 6 }
  return { ...common, name: level === 6 ? 'Avalanche launcher' : `Avalanche Mk ${level - 5}`, detail: `${Math.round(125 * 1.5 ** (level - 6))} frost · use in short bursts`, mode: 'ball', cooldown: .95, damage: Math.round(125 * 1.5 ** (level - 6)), splash: 6 + Math.min(5, level - 6), radius: .6, gravity: .8, color: '#e5d4ff', heat: 48 }
}

export function weaponsForLevel(level: number): Weapon[] {
  return [...WEAPONS, ...Array.from({ length: Math.max(0, Math.min(LEVEL_COUNT, Math.floor(level)) - 1) }, (_, i) => unlockedWeapon(i + 2))]
}

export function getWeapon(id: WeaponId): Weapon {
  return WEAPONS.find(weapon => weapon.id === id) ?? unlockedWeapon(Math.max(2, Number(id.split('-')[1]) || 2))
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
export const HOSE_RANGE = 30
export const HEAT_CAPACITY = 100
export const HEAT_GAIN_SCALE = .85
export const HEAT_RECOVERY = 18
export const OVERHEAT_RECOVER_AT = 25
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
