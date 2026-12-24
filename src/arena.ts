import type { Box } from './physics'

export type Cover = Box & { id: string; type: 'fort' | 'boulder' }

function cover(id: string, type: Cover['type'], x: number, z: number, width: number, depth: number, height: number): Cover {
  return { id, type, min: { x: x - width / 2, y: 0, z: z - depth / 2 }, max: { x: x + width / 2, y: height, z: z + depth / 2 } }
}

export const COVER: Cover[] = [
  cover('near-left', 'fort', -3.4, 4.7, 3.2, .9, 1.8),
  cover('near-right', 'boulder', 3.8, 6.6, 2.8, 1.5, 1.9),
  cover('middle-left', 'fort', -5.5, 14, 3.2, 1, 1.85),
  cover('far-right', 'boulder', 5.5, 20, 3.6, 1.8, 2.1),
  cover('back-center', 'fort', .5, 29, 3.8, 1, 1.9),
]
