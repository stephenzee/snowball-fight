import type { Box } from './physics'

export type Cover = Box & { id: string; type: 'fort' | 'boulder' | 'igloo' | 'plane' | 'hide' | 'ramp'; label?: string }

export const SNIPER_HIDE = {
  minX: -20.5, maxX: -13.5, minZ: -40, maxZ: -32, height: 3,
  ramp: { minX: -23.5, maxX: -20.5, minZ: -34, maxZ: -20, topZ: -33 },
}

/** Walkable snow ramp and raised deck. Everything else remains at ground level. */
export function surfaceHeightAt(x: number, z: number) {
  const hide = SNIPER_HIDE, ramp = hide.ramp
  if (x >= hide.minX && x <= hide.maxX && z >= hide.minZ && z <= hide.maxZ) return hide.height
  if (x >= ramp.minX && x <= ramp.maxX && z >= ramp.minZ && z <= ramp.maxZ) {
    return hide.height * Math.min(1, (ramp.maxZ - z) / (ramp.maxZ - ramp.topZ))
  }
  return 0
}

export const ARENA_BOUNDS = { minX: -28, maxX: 28, minZ: -46, maxZ: 40 }
export const RETREAT_LANDMARKS = {
  igloo: { x: -10, z: -19, name: 'Broken igloo', labelY: 5.3 },
  plane: { x: 11, z: -24, name: 'Snow Mail plane', labelY: 5.3 },
  hide: { x: -17, z: -36, name: 'Sniper hide · ramp on left', labelY: 7 },
}

function cover(id: string, type: Cover['type'], x: number, z: number, width: number, depth: number, height: number): Cover {
  return { id, type, min: { x: x - width / 2, y: 0, z: z - depth / 2 }, max: { x: x + width / 2, y: height, z: z + depth / 2 } }
}

function iglooCover(): Cover[] {
  const { x, z } = RETREAT_LANDMARKS.igloo
  const walls = Array.from({ length: 12 }, (_, i) => i).filter(i => i !== 0 && i !== 1).map(i => {
    const angle = i * Math.PI / 6
    return cover(`igloo-wall-${i}`, 'igloo', x + Math.sin(angle) * 3.4, z + Math.cos(angle) * 3.4, 1.65, 1.65, i === 2 || i === 11 ? 1.4 : 2.3)
  })
  return [...walls,
    { id: 'igloo-roof', type: 'igloo', min: { x: x - 2.4, y: 2.3, z: z - 2.5 }, max: { x: x + 2.4, y: 2.7, z: z + .2 }, label: 'IGLOO REFUGE' },
    { id: 'igloo-crown', type: 'igloo', min: { x: x - 1.3, y: 2.7, z: z - 2.2 }, max: { x: x + 1.3, y: 3.1, z: z - .2 } },
    cover('igloo-rubble', 'igloo', x + 3.6, z + 3.4, 1.2, 1, .7),
  ]
}

function planeCover(): Cover[] {
  const { x, z } = RETREAT_LANDMARKS.plane
  return [
    { ...cover('plane-fuselage', 'plane', x, z, 2.6, 12, 2.2), label: 'SNOW MAIL' },
    cover('plane-cockpit', 'plane', x, z + 7, 2.3, 2, 1.7),
    { id: 'plane-main-wing', type: 'plane', min: { x: x - 7.2, y: 1.1, z: z - .6 }, max: { x: x + 7.2, y: 1.45, z: z + 1.9 } },
    { id: 'plane-tail-wing', type: 'plane', min: { x: x - 3.8, y: 1.5, z: z - 5.7 }, max: { x: x + 3.8, y: 1.8, z: z - 4 } },
    { id: 'plane-tail-fin', type: 'plane', min: { x: x - .2, y: 1.8, z: z - 5.5 }, max: { x: x + .2, y: 4.1, z: z - 2.8 }, label: '08' },
    cover('plane-engine-left', 'plane', x - 4.2, z + .4, 1.3, 2.8, 1.75),
    cover('plane-engine-right', 'plane', x + 4.2, z + .4, 1.3, 2.8, 1.75),
    cover('plane-broken-tip', 'plane', x - 8.3, z + 2.7, 2.1, 1.2, .35),
  ]
}

function sniperCover(): Cover[] {
  const h = SNIPER_HIDE, r = h.ramp
  const part = (id: string, min: Box['min'], max: Box['max'], label?: string): Cover => ({ id: `hide-${id}`, type: 'hide', min, max, label })
  const steps: Cover[] = Array.from({ length: 14 }, (_, index) => {
    const z = r.maxZ - index - 1
    return { id: `hide-ramp-${index}`, type: 'ramp', min: { x: r.minX, y: 0, z }, max: { x: r.maxX, y: surfaceHeightAt((r.minX + r.maxX) / 2, z), z: z + 1 }, label: index === 2 ? 'WALK UP TO HIDE' : undefined }
  })
  return [
    part('deck', { x: h.minX, y: 0, z: h.minZ }, { x: h.maxX, y: 3, z: h.maxZ }, 'SNIPER HIDE · 3 m'),
    part('front-wall', { x: h.minX, y: 3, z: -32.4 }, { x: h.maxX, y: 4.1, z: -32 }),
    part('east-wall', { x: -13.9, y: 3, z: h.minZ }, { x: h.maxX, y: 5.7, z: h.maxZ }),
    part('west-wall', { x: h.minX, y: 3, z: h.minZ }, { x: -20.1, y: 5.7, z: -34.5 }),
    part('back-wall', { x: h.minX, y: 3, z: h.minZ }, { x: h.maxX, y: 5.7, z: -39.6 }),
    part('rear-roof', { x: h.minX, y: 5.7, z: h.minZ }, { x: h.maxX, y: 6, z: -36.5 }, 'SHELTER'),
    ...steps,
  ]
}

export const COVER: Cover[] = [
  cover('near-left', 'fort', -3.4, 4.7, 3.2, .9, 1.8),
  cover('near-right', 'boulder', 3.8, 6.6, 2.8, 1.5, 1.9),
  cover('middle-left', 'fort', -5.5, 14, 3.2, 1, 1.85),
  cover('far-right', 'boulder', 5.5, 20, 3.6, 1.8, 2.1),
  cover('back-center', 'fort', .5, 29, 3.8, 1, 1.9),
  cover('retreat-left-step', 'fort', -5.4, -6.2, 2.8, .9, 1.8),
  cover('retreat-right-step', 'boulder', 5.2, -9, 2.8, 1.6, 1.9),
  cover('retreat-deep', 'fort', -1.5, -35, 3.6, 1, 1.9),
  ...iglooCover(),
  ...planeCover(),
  ...sniperCover(),
]
