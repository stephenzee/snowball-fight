import { useEffect, useRef } from 'react'
import type { GameState } from './game'
import { bossForLevel, LEVEL_COUNT, levelRules, MONSTER_TYPES, upgradeForLevel } from './rules'
import { levelAvailable } from './progress'

function Landscape({ level }: { level: number }) {
  const { setting } = levelRules(level)
  return <svg viewBox="0 0 220 84" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="220" height="84" fill={setting.sky}/><circle cx="171" cy="23" r="12" fill="#fffae3"/><path d="m0 66 37-33 28 20 35-32 39 35 37-23 44 28v23H0Z" fill={setting.mountain[0]}/><path d="m0 75 49-21 47 17 46-19 78 24v8H0Z" fill={setting.mountain[2]}/>{setting.type === 'forest' ? [18, 42, 172, 201].map((x, i) => <g key={x}><path d={`m${x} ${32 + i % 2 * 8}-17 36h34Z`} fill="#7fa397"/><path d={`m${x} ${32 + i % 2 * 8}-12 26h24Z`} fill="#f4faf1"/></g>) : setting.type === 'village' ? <><path d="M19 52h38v28H19Zm135-1h40v29h-40Z" fill="#d5a4ac"/><path d="m14 54 24-22 24 22Zm134-1 27-24 25 24Z" fill="#fff9ef"/><path d="M28 63h8v10h-8Zm17 0h8v10h-8Zm118-1h8v10h-8Zm19 0h8v10h-8Z" fill="#fff0b9"/></> : setting.type === 'aurora' ? <><path d="M-10 27Q60-12 119 26T240 15M-10 40Q65 0 123 39T240 28" fill="none" stroke="#c3ffdc" strokeWidth="5" opacity=".5"/><path d="m0 80 50-6 44 6 55-8 71 8" fill="none" stroke="#9cc8df" strokeWidth="3"/></> : <>{[15, 40, 177, 202].map((x, i) => <path key={x} d={`m${x - 8} 80 1-${25 + i % 2 * 14} 7-10 9 10v${25 + i % 2 * 14}Z`} fill={i % 2 ? '#d8caed' : '#bbdeec'}/>)}</>}<path d="M0 82q55-8 110 0t110 0" fill="none" stroke="#fff" strokeWidth="7"/></svg>
}

export default function LevelMap({ state, onStart, onResume, onHome }: { state: GameState; onStart: (level: number) => void; onResume: () => void; onHome: () => void }) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => { title.current?.focus() }, [])
  return <div className="modal-scrim level-map-scrim"><div className="level-map" role="dialog" aria-modal="true" aria-labelledby="level-map-title">
    <div className="level-map-heading"><div><span className="eyebrow">YOUR WINTER ADVENTURE</span><h2 ref={title} id="level-map-title" tabIndex={-1}>Pick your next snow day.</h2><p>{state.canResume ? `Level ${state.round} is paused. Resume it, or choose another available level.` : 'Clear each snow day to unlock the next. Revisit your favorites anytime.'}</p></div><button className="map-close" aria-label={state.canResume ? 'Resume current level' : 'Close level map'} onClick={state.canResume ? onResume : onHome}>×</button></div>
    <div className="map-progress"><span>{state.completedLevels.length} / {LEVEL_COUNT} levels cleared</span><div><i style={{ width: `${state.completedLevels.length / LEVEL_COUNT * 100}%` }}/></div><span>2 frosty bosses</span></div>
    <div className="level-grid">{Array.from({ length: LEVEL_COUNT }, (_, i) => i + 1).map(level => {
      const completed = state.completedLevels.includes(level), available = levelAvailable(level, state.completedLevels), current = state.canResume && state.round === level
      const boss = bossForLevel(level)
      return <button key={level} className={`level-card ${completed ? 'cleared' : 'unbeaten'} ${available ? 'available' : 'locked'} ${current ? 'current' : ''}`} disabled={!available} data-completed={completed} aria-label={available ? `Play level ${level}: ${levelRules(level).setting.name}` : `Level ${level}: ${levelRules(level).setting.name} (locked)`} onClick={() => { if (current) onResume(); else onStart(level) }}>
        <div className="level-landscape"><Landscape level={level}/><span className="level-number">{String(level).padStart(2, '0')}</span><span className="level-status">{completed ? '✓ CLEARED' : current ? 'PAUSED' : available ? 'UP NEXT' : 'LOCKED'}</span>{boss && <span className="boss-tag">★ BOSS</span>}</div>
        <div className="level-card-copy"><strong>{levelRules(level).setting.name}</strong><span>{boss ? MONSTER_TYPES[boss].name : level > 4 ? 'The snowstorm returns' : levelRules(level).setting.subtitle.split('.')[0]}</span><small>{current ? 'Resume this level →' : completed ? 'Replay this level ↗' : available ? 'Start this snow day →' : `Clear level ${level - 1} to unlock`}</small></div>
      </button>
    })}</div>
    <div className="level-map-footer"><span>Color comes back when a level is cleared.</span><div className="map-footer-actions">{state.canResume && <button className="secondary-button" onClick={onHome}>Leave level &amp; go home</button>}<button className="primary-button" onClick={state.canResume ? onResume : onHome}>{state.canResume ? `Resume level ${state.round}` : 'Back to home'} <span aria-hidden="true">→</span></button></div></div>
    {state.completedLevels.length > 0 && state.completedLevels.length < LEVEL_COUNT && <p className="map-reward-note">Next weapon upgrade: {upgradeForLevel(Math.min(LEVEL_COUNT, state.completedLevels.length + 2)).name}. Progress saves in this browser.</p>}
  </div></div>
}
