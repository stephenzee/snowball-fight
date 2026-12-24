import { useEffect, useRef, useState } from 'react'
import { SnowGame } from './game'
import type { GameState } from './game'
import { getWeapon, LEVEL_COUNT, levelRules, unlockedWeapon, weaponsForLevel } from './rules'
import type { WeaponId } from './rules'
import LevelMap from './LevelMap'
import { nextUnbeatenLevel } from './progress'

function Snowflake({ size = 24 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true"><g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M16 3v26M5 9.5l22 13M5 22.5l22-13M11 5l5 5 5-5M11 27l5-5 5 5M4 15l7-1-1-7M28 17l-7 1 1 7M4 17l7 1-1 7M28 15l-7-1 1-7"/></g></svg>
}

function Icon({ name }: { name: 'sound' | 'muted' | 'pause' | 'play' | 'arrow' | 'reset' }) {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{name === 'pause' ? <><path d="M8 5v14M16 5v14" /></> : name === 'play' ? <path d="m9 5 10 7-10 7Z" /> : name === 'arrow' ? <path d="M4 12h15m-6-6 6 6-6 6" /> : name === 'reset' ? <><path d="M4 10a8 8 0 1 1 1 8M4 4v6h6" /></> : <><path d="m11 5-6 5H2v4h3l6 5Z" />{name === 'sound' ? <><path d="M15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14" /></> : <path d="m16 9 6 6m0-6-6 6" />}</>}</svg>
}

function WeaponIcon({ weapon }: { weapon: WeaponId }) {
  const gear = getWeapon(weapon)
  if (gear.mode === 'hose' || gear.mode === 'beam') return <svg viewBox="0 0 40 30" width="34" height="26" fill="none" aria-hidden="true"><path d="M24 15c12 0 10 12 3 12" stroke="#759e9a" strokeWidth="3" strokeLinecap="round"/><rect x="13" y="10" width="17" height="10" rx="3" fill={gear.color} stroke="currentColor" strokeWidth="1.4"/><path d="m13 8-5-3v20l5-3Z" fill="#deefe0" stroke="currentColor" strokeWidth="1.3"/><path d="M4 9H0m4 6H0m4 6H0" stroke="#99d8dd" strokeWidth="2" strokeLinecap="round"/></svg>
  if (gear.mode === 'shotgun') return <svg viewBox="0 0 40 30" width="34" height="26" fill="none" aria-hidden="true"><path d="m22 20-3 7h-6l2-7" fill="#bad4b7" stroke="currentColor"/><path d="M8 8h24v5H8zM8 17h24v5H8z" fill="#b9e6ff" stroke="currentColor" strokeWidth="1.4"/><path d="M5 7v16M0 5l3 3m-3 7h3m-3 10 3-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/></svg>
  if (gear.unlockLevel > 1) return <svg viewBox="0 0 40 30" width="34" height="26" fill="none" aria-hidden="true"><rect x="12" y="11" width="23" height="12" rx="4" fill={gear.color} stroke="currentColor"/><circle cx="11" cy="15" r="10" fill={gear.color} stroke="currentColor" strokeWidth="1.5"/><path d="M11 9v12m-5-9 10 6m-10 0 10-6" stroke="#fff" strokeWidth="1.8" strokeLinecap="round"/></svg>
  return <svg viewBox="0 0 40 30" width="34" height="26" fill="none" aria-hidden="true">{weapon === 'snowball' ? <><circle cx="20" cy="15" r="11" fill="#eff8f8" stroke="currentColor" strokeWidth="1.4" /><path d="M14 13a6 6 0 0 1 6-5" stroke="white" strokeWidth="3" strokeLinecap="round" /><circle cx="24" cy="20" r="1" fill="currentColor" /></> : <><path d="m9 24 3-8h17l-2 8Z" fill="#bad4b7" stroke="currentColor" strokeWidth="1.3" /><rect x="7" y="8" width={weapon === 'cannon' ? 27 : 23} height={weapon === 'cannon' ? 12 : 8} rx="4" fill="#87b7ab" stroke="currentColor" strokeWidth="1.4" /><ellipse cx={weapon === 'cannon' ? 8 : 9} cy={weapon === 'cannon' ? 14 : 12} rx="4" ry={weapon === 'cannon' ? 7 : 5} fill="#f8f9e8" stroke="currentColor" strokeWidth="1.3" />{weapon === 'cannon' ? <circle cx="8" cy="14" r="3" fill="#c3e6e6" /> : <path d="M29 10h6m-6 5h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}</>}</svg>
}

const initial: GameState = { mode: 'ready', frozen: 0, total: 6, score: 0, seconds: 0, round: 1, combo: 0, toast: '', muted: false, hearts: 5, weapon: 'snowball', cooldown: 0, autoFire: true, heat: 0, overheated: false, outOfRange: false, boss: null, completedLevels: [], canResume: false, shieldRaised: false, shieldEnergy: 100, shieldBroken: false }

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engine = useRef<SnowGame | null>(null)
  const weaponBar = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<GameState>(initial)
  const [help, setHelp] = useState(false)
  const rules = levelRules(state.round)
  const selectedWeapon = getWeapon(state.weapon)
  const availableWeapons = weaponsForLevel(state.round)
  const nextWeapon = unlockedWeapon(state.round + 1)
  const campaignComplete = state.mode === 'won' && state.round === LEVEL_COUNT

  useEffect(() => {
    const game = new SnowGame(canvasRef.current!, setState)
    engine.current = game
    return () => { game.destroy(); engine.current = null }
  }, [])

  useEffect(() => {
    const bar = weaponBar.current, button = bar?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
    if (bar && button) bar.scrollTo({ left: button.offsetLeft - (bar.clientWidth - button.offsetWidth) / 2, behavior: 'smooth' })
  }, [state.weapon, state.mode])

  useEffect(() => {
    if (!help) return
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopImmediatePropagation(); setHelp(false) } }
    window.addEventListener('keydown', close, true)
    return () => window.removeEventListener('keydown', close, true)
  }, [help])

  const start = () => { setHelp(false); engine.current?.start() }
  const time = `${Math.floor(state.seconds / 60).toString().padStart(2, '0')}:${Math.floor(state.seconds % 60).toString().padStart(2, '0')}`

  return <main className="app">
    <header className="site-header">
      <a className="brand" href={import.meta.env.BASE_URL} aria-label="Snowday home"><span className="brand-icon"><Snowflake size={29} /></span><span>snowday<span className="brand-dot">®</span></span></a>
      <div className="club-name">THE MONSTER FREEZE CLUB<span>Est. this winter. Open to everyone.</span></div>
      <div className="header-note"><button className="levels-header-button" aria-label="Open level map" onClick={() => { setHelp(false); engine.current?.showLevels() }}>Level map <span>{state.completedLevels.length}/8</span></button><span className="friendly-note"><span className="status-dot" />Playful monsters. Real snowballs.</span></div>
    </header>

    <section className={`game-shell mode-${state.mode}`} aria-label="First-person snowball fight">
      <canvas ref={canvasRef} className="game-canvas" tabIndex={0} aria-label={`${rules.setting.name} arena. Move with WASD and look with the mouse or IJKL. Assisted auto-fire is ${state.autoFire ? 'on' : 'off'}. F toggles auto-fire. Q cycles unlocked weapons. Dodge monster snowballs and freeze every monster.`} />
      <div className="scene-vignette" />

      <div className="game-top">
        <div className="location"><span className="location-icon"><Snowflake size={19} /></span><div>{rules.setting.name.toUpperCase()}<span>{rules.setting.subtitle}</span></div></div>
        <div className="round-progress"><span className="round-label">LEVEL {state.round}/{LEVEL_COUNT}</span><span className="progress-label"><Snowflake size={17} /><strong>{state.frozen}</strong><span>/ {state.total} frozen</span></span><div className="progress-track"><div style={{ width: `${state.frozen / state.total * 100}%` }} /></div></div>
        <div className="top-actions"><button className={`auto-fire-button ${state.autoFire ? 'enabled' : ''}`} aria-label={state.autoFire ? 'Disable auto-fire' : 'Enable auto-fire'} aria-pressed={state.autoFire} onClick={() => engine.current?.toggleAutoFire()}><span /> Auto {state.autoFire ? 'on' : 'off'} <kbd>F</kbd></button><button className="icon-button" onClick={() => engine.current?.toggleSound()} aria-label={state.muted ? 'Turn sound on' : 'Mute sound'}><Icon name={state.muted ? 'muted' : 'sound'} /></button><button className="icon-button" disabled={state.mode === 'ready' || state.mode === 'won' || state.mode === 'lost'} onClick={() => engine.current?.togglePause()} aria-label={state.mode === 'paused' ? 'Resume game' : 'Pause game'}><Icon name={state.mode === 'paused' ? 'play' : 'pause'} /></button></div>
      </div>

      {state.mode === 'ready' && <div className="intro-panel">
        <span className="eyebrow"><span /> A LITTLE WINTER MISCHIEF</span>
        <h1>Ready, set,<br /><span>snowball.</span></h1>
        <p>Hoppers, Yetis, and two very frosty bosses.<br />Aim carefully. Dodge snowballs. Keep your cool.<br className="desktop-break" /> Clear each level. Unlock even cooler gear.</p>
        <div className="intro-actions"><button className="primary-button" onClick={start}>{state.completedLevels.length > 0 ? `Play level ${nextUnbeatenLevel(state.completedLevels)}` : 'Let’s play'} <Icon name="arrow" /></button><button className="secondary-button" onClick={() => engine.current?.showLevels()}>Choose a level</button></div>
        <span className="intro-footnote">8 levels. 2 bosses. A whole lot of snow.</span>
        <div className="monster-name"><span className="tiny-face">•ᴗ•</span> Meet your new snow pals <span>↗</span></div>
      </div>}

      {state.mode === 'playing' && <>
        <div className={`life-meter ${state.hearts <= 2 ? 'low-life' : ''}`} role="meter" aria-label="Player life" aria-valuemin={0} aria-valuemax={5} aria-valuenow={state.hearts}><span>STAY TOASTY</span><div>{Array.from({ length: 5 }, (_, i) => <svg key={i} width="21" height="20" viewBox="0 0 24 24" fill={i < state.hearts ? 'currentColor' : 'transparent'} stroke="currentColor" strokeWidth="1.6" className={i >= state.hearts ? 'empty-heart' : ''} aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" /></svg>)}</div><small>{state.hearts}/5 lives · dodge their snowballs!</small></div>
        <div className={`shield-control ${state.shieldRaised ? 'shield-active' : ''}`}><button onClick={() => engine.current?.toggleShield()} aria-label={state.shieldRaised ? 'Lower trash can lid shield' : 'Raise trash can lid shield'} aria-pressed={state.shieldRaised} disabled={state.shieldBroken}><svg viewBox="0 0 28 28" width="23" height="23" fill="none" aria-hidden="true"><circle cx="14" cy="14" r="11" fill="#bed0ca" stroke="currentColor"/><circle cx="14" cy="14" r="8" stroke="currentColor" opacity=".5"/><rect x="10" y="12" width="8" height="4" rx="1.5" stroke="currentColor"/></svg><span>{state.shieldBroken ? 'Lid recovering…' : state.shieldRaised ? 'Lower lid to fire' : 'Raise trash lid'}<small>{state.shieldRaised ? 'FRONT PROTECTED' : 'E / RIGHT MOUSE'}</small></span><kbd>E</kbd></button><div className="shield-energy" role="meter" aria-label="Shield stamina" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(state.shieldEnergy)}><i style={{ width: `${state.shieldEnergy}%` }}/></div></div>
        <div className="crosshair" aria-hidden="true"><span /><i /><b /></div>
        <div className="score-card"><span>GOOD CHILLS COLLECTED</span><strong>{state.score.toLocaleString()}<small>pts</small></strong><span className="score-time">{time} <i /> {state.autoFire ? 'Aim close. We’ll pull the trigger.' : 'Manual fire · click or Space'}</span></div>
        {state.boss && <div className={`boss-meter ${state.boss.phase === 2 ? 'phase-two' : ''}`} role="meter" aria-label={`${state.boss.name} frost meter`} aria-valuemin={0} aria-valuemax={state.boss.max} aria-valuenow={state.boss.frost}><div><span>★ {state.boss.name}</span><small>PHASE {state.boss.phase} · {state.boss.phase === 1 ? 'FROST ARMOR' : 'SNOWSTORM MODE'}</small></div><div className="boss-track"><i style={{ width: `${(1 - state.boss.frost / state.boss.max) * 100}%` }} /></div><small>{state.boss.max - state.boss.frost} frost armor remaining</small></div>}
        <div className={`hit-toast ${state.toast ? 'visible' : ''}`} role="status">{state.toast}</div>
        {state.combo > 1 && <div className="combo-badge">{state.combo}× FROSTY STREAK</div>}
        <div className={`snowball-indicator ${state.overheated ? 'gear-overheated' : ''}`}><WeaponIcon weapon={state.weapon} /><div>{state.shieldRaised ? 'Shield up · lower to fire' : state.overheated && selectedWeapon.heat > 0 ? 'Cooling down…' : state.cooldown > .1 ? 'Packing more snow…' : 'Ready to fire.'}<span>{selectedWeapon.detail}</span><div className="weapon-cooldown"><i style={{ width: `${(1 - state.cooldown) * 100}%` }} /></div><div className="heat-gauge" role="meter" aria-label="Weapon heat" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(state.heat)}><i style={{ width: `${state.heat}%` }} /></div><small>{Math.round(state.heat)}% HEAT {state.overheated ? '· use snowballs to cool' : '· short bursts work best'}</small></div><b>∞</b></div>
        {state.outOfRange && <div className="range-hint" role="status">Move closer · ice hose reaches 30 m</div>}
        <div className="quick-weapon-switch" role="group" aria-label="Quick weapon switch"><button aria-label="Previous weapon" onClick={() => engine.current?.cycleWeapon(-1)}>‹</button><span><strong>{selectedWeapon.name}</strong><small>SCROLL TO SWITCH · WHEEL CLICK TO SWAP</small></span><button aria-label="Next weapon" onClick={() => engine.current?.cycleWeapon(1)}>›</button></div>
        <div className="weapon-bar" ref={weaponBar} role="group" aria-label="Choose a weapon">{availableWeapons.map(weapon => <button key={weapon.id} aria-label={`Equip ${weapon.name}`} aria-pressed={state.weapon === weapon.id} className={state.weapon === weapon.id ? 'selected' : ''} onClick={() => engine.current?.selectWeapon(weapon.id)}><kbd>{weapon.key || 'Q'}</kbd><WeaponIcon weapon={weapon.id} /><span>{weapon.name}<small>{weapon.mode === 'hose' ? 'CONTINUOUS SPRAY' : weapon.mode === 'beam' ? 'PIERCING RAY' : weapon.mode === 'shotgun' ? '7 ICY SHARDS' : weapon.splash > 0 ? `${weapon.damage} FROST · SPLASH` : weapon.id === 'flurry' ? 'RAPID FIRE' : 'CLASSIC'}</small></span></button>)}<div className="next-weapon-teaser"><WeaponIcon weapon={nextWeapon.id}/><span>{state.round < LEVEL_COUNT ? `Clear level ${state.round}` : "FINAL SHOWDOWN"}<strong>{state.round < LEVEL_COUNT ? `Unlock ${nextWeapon.name}` : "Defeat Queen Flurry"}</strong></span></div></div>
      </>}

      {(state.mode === 'paused' || state.mode === 'won' || state.mode === 'lost') && <div className="modal-scrim"><div className="game-modal">
        <div className="modal-flake"><Snowflake size={40} /></div>
        <span className="eyebrow">{campaignComplete ? 'ALL EIGHT LEVELS CLEARED' : state.mode === 'won' ? `LEVEL ${state.round} COMPLETE` : state.mode === 'lost' ? 'THE SNOW PALS GOT YOU' : 'A QUICK COCOA BREAK'}</span>
        <h2>{campaignComplete ? 'Snowday champion!' : state.mode === 'won' ? 'Ice to meet you!' : state.mode === 'lost' ? 'A little too chilly!' : 'Stay frosty.'}</h2>
        <p>{campaignComplete ? 'Baron Brr and Queen Flurry are on ice. You brought the whole snowstorm to a very cool finish.' : state.mode === 'won' ? `Next stop: ${levelRules(state.round + 1).setting.name}. Tougher monsters await. Your lives and gear refill!` : state.mode === 'lost' ? 'Warm up, watch your heat, and try this level again. Yetis and bosses pack a heavier snowball.' : 'Your snow pals will wait. They’re cool like that.'}</p>
        {state.mode === 'won' && !campaignComplete && <div className="unlock-reward"><WeaponIcon weapon={nextWeapon.id}/><div><span>NEW WEAPON EARNED</span><strong>{nextWeapon.name}</strong><small>{nextWeapon.detail}</small></div></div>}
        {state.mode === 'won' && <div className="result-stats"><div><strong>{state.score.toLocaleString()}</strong><span>happy little points</span></div><div><strong>{time}</strong><span>time well spent</span></div></div>}
        <button className="primary-button" onClick={campaignComplete ? () => engine.current?.restartCampaign() : state.mode === 'won' ? () => engine.current?.nextRound() : state.mode === 'lost' ? () => engine.current?.retryLevel() : () => engine.current?.resume()}>{campaignComplete ? 'Play again' : state.mode === 'won' ? `On to level ${state.round + 1}` : state.mode === 'lost' ? 'Try this level again' : 'Back to the snow'}<Icon name={campaignComplete || state.mode === 'lost' ? 'reset' : 'arrow'} /></button>
        <button className="secondary-button modal-levels-button" onClick={() => engine.current?.showLevels()}>{state.mode === 'paused' ? 'Leave level / level map' : 'View all levels'}</button>
      </div></div>}

      {state.mode === 'levels' && <LevelMap state={state} onStart={level => engine.current?.startLevel(level)} onResume={() => engine.current?.resume()} onHome={() => engine.current?.returnHome()}/>}

      {help && <div className="modal-scrim" onClick={() => setHelp(false)}><div className="game-modal help-modal" role="dialog" aria-modal="true" aria-label="How to play" onClick={event => event.stopPropagation()}><Snowflake size={36} /><h2>Keep your cool.</h2><p><strong>WASD / arrows</strong> to move, mouse or <strong>IJKL</strong> to look. Auto-fire only triggers close to the crosshair. <strong>F</strong> toggles it; manual <strong>click / Space</strong> always works.</p><p><strong>Scroll</strong> switches weapons; <strong>middle-click</strong> swaps to the last one. <strong>Q / Shift+Q</strong> also cycles gear. Number keys select it. Use short bursts: powerful weapons build <strong>heat</strong>. When overheated, switch to ordinary snowballs while cooling. The <strong>ice hose reaches 30 m</strong>, freezes and slows targets.</p><p><strong>Puffs</strong> are light, <strong>Hoppers</strong> are quick, <strong>Yetis</strong> are tough and take two lives per hit, and <strong>Snow Wizards</strong> fire spreads. Watch each monster’s frost meter.</p><p>Clear <strong>8 levels</strong>. Face <strong>Baron Brr on level 4</strong> and <strong>Queen Flurry on level 8</strong>. Bosses have frost armor and a faster second phase. Five lives refill each level. <strong>Esc</strong> opens the level map; <strong>P</strong> pauses. <strong>E</strong> toggles your trash-lid shield, or hold right mouse. Lower it to fire. Hold <strong>S</strong> to retreat; a broken igloo and a downed Snow Mail plane offer shelter behind the start.</p><p className="touch-help">Touch: arrows to move, drag to aim, tap gear to equip it. Keep monsters close to the crosshair for auto-fire.</p><button className="primary-button" onClick={() => setHelp(false)}>Got it <Icon name="arrow" /></button></div></div>}

      <div className="game-bottom"><span className="arena-note"><span />{state.mode === 'ready' ? 'A cozy little adventure, from your point of view.' : 'Retreat with S: broken igloo behind-left, plane behind-right.'}</span><span className="weather"><Snowflake size={15} /> {rules.setting.weather}</span></div>

      {state.mode === 'playing' && <div className="touch-controls"><div className="dpad">{(['forward', 'left', 'back', 'right'] as const).map((direction, i) => <button key={direction} className={`dpad-${direction}`} aria-label={`Move ${direction}`} onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); engine.current?.touchMove(direction, true) }} onPointerUp={() => engine.current?.touchMove(direction, false)} onPointerCancel={() => engine.current?.touchMove(direction, false)}>{['↑', '←', '↓', '→'][i]}</button>)}</div><button className="touch-throw" aria-label="Throw snowball" onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); engine.current?.setFiring(true) }} onPointerUp={() => engine.current?.setFiring(false)} onPointerCancel={() => engine.current?.setFiring(false)}><span className="snowball-dot" /></button></div>}
    </section>

    <footer className="site-footer"><div className="control-hints"><span><kbd>W</kbd><span className="key-stack"><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span> Move around</span><span><svg width="17" height="21" viewBox="0 0 17 21" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><rect x="1" y="1" width="15" height="19" rx="7" /><path d="M8.5 1v7M1 8h15" /></svg> Look · auto-fire</span><span><kbd>Q</kbd> Gear <kbd>F</kbd> Auto-fire</span></div><button className="help-button" onClick={() => { if (state.mode === 'playing') engine.current?.pause(); setHelp(!help) }}><span>?</span> How to play</button><span className="footer-message">Made for the <span>fun</span> of it. <Snowflake size={16} /></span></footer>
    </main>
}
