import type { Box } from './physics'

export type Cover = Box & { id: string; type: 'fort' | 'boulder' | 'igloo' | 'plane'; label?: string }

export const ARENA_BOUNDS = { minX: -28, maxX: 28, minZ: -46, maxZ: 40 }
export const RETREAT_LANDMARKS = {
  igloo: { x: -10, z: -19, name: 'Broken igloo' },
  plane: { x: 11, z: -24, name: 'Snow Mail plane' },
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
]
