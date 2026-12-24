import { LEVEL_COUNT } from './rules.ts'

export const PROGRESS_KEY = 'snowday-completed-levels-v1'

export function parseCompletedLevels(raw: string | null): number[] {
  try {
    const value: unknown = JSON.parse(raw ?? '[]')
    return Array.isArray(value) ? [...new Set(value.filter((level): level is number => Number.isInteger(level) && level >= 1 && level <= LEVEL_COUNT))].sort((a, b) => a - b) : []
  } catch { return [] }
}

export function levelAvailable(level: number, completed: number[]) {
  return Number.isInteger(level) && level >= 1 && level <= LEVEL_COUNT && (level === 1 || completed.includes(level) || completed.includes(level - 1))
}

export function nextUnbeatenLevel(completed: number[]) {
  return Array.from({ length: LEVEL_COUNT }, (_, i) => i + 1).find(level => !completed.includes(level)) ?? 1
}
