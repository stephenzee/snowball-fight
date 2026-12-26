import { useEffect, useRef, useState } from 'react'
import { SnowGame } from './game'
import type { GameState } from './game'
import { getWeapon, LEVEL_COUNT, levelRules, upgradeForLevel, weaponsForLevel } from './rules'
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
  return <svg viewBox="0 0 44 30" width="38" height="27" fill="none" aria-hidden="true">{weapon === 'rifle' ? <>
    <rect x="13" y="10" width="22" height="10" rx="3" fill="#a6cbd3" stroke="currentColor" strokeWidth="1.3"/><path d="M3 12h12v6H3zM17 20h6l-2 7h-6Z" fill="#d9e7ce" stroke="currentColor" strokeWidth="1.2"/><rect x="19" y="5" width="12" height="4" rx="2" fill="#d6f6ff" stroke="currentColor"/>
  </> : weapon === 'rocket' ? <><path d="M5 12h30v10H5z" fill="#dfbb91" stroke="currentColor" strokeWidth="1.4"/><path d="m34 10 7 7-7 7zM13 22l-2 6h7l2-6" fill="#d7e5d1" stroke="currentColor"/><path d="M8 7h20" stroke="#ca9057" strokeWidth="2"/><circle cx="32" cy="17" r="3" fill="#fff2cd"/></> : <><rect x="10" y="11" width="25" height="12" rx="4" fill="#b9d6a6" stroke="currentColor" strokeWidth="1.3"/><ellipse cx="10" cy="17" rx="4" ry="7" fill="#edf2d7" stroke="currentColor"/><circle cx="10" cy="17" r="2.5" fill="#739a82"/><path d="M8 7Q18-3 31 5" stroke="#89ab70" strokeWidth="1.5" strokeDasharray="2 3"/><path d="m23 23-2 5h-6l2-5" fill="#d9e7ce" stroke="currentColor"/></>}</svg>
}

const initial: GameState = { mode: 'ready', frozen: 0, total: 6, score: 0, seconds: 0, round: 1, combo: 0, toast: '', muted: false, hearts: 5, weapon: 'rifle', weaponHeat: { rifle: 0, grenade: 0, rocket: 0 }, grenadesInFlight: 0, cooldown: 0, autoFire: true, heat: 0, overheated: false, outOfRange: false, boss: null, completedLevels: [], canResume: false, shieldRaised: false, shieldEnergy: 100, shieldBroken: false, elevation: 0 }

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engine = useRef<SnowGame | null>(null)
  const [state, setState] = useState<GameState>(initial)
  const [help, setHelp] = useState(false)
  const rules = levelRules(state.round)
  const selectedWeapon = getWeapon(state.weapon, state.round)
  const availableWeapons = weaponsForLevel(state.round)
  const nextUpgrade = upgradeForLevel(state.round + 1)
  const campaignComplete = state.mode === 'won' && state.round === LEVEL_COUNT

  useEffect(() => {
    const game = new SnowGame(canvasRef.current!, setState)
    engine.current = game
    return () => { game.destroy(); engine.current = null }
  }, [])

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
      <canvas ref={canvasRef} className="game-canvas" tabIndex={0} aria-label={`${rules.setting.name} arena. Move with WASD and look with the mouse or IJKL. Assisted auto-fire is ${state.autoFire ? 'on' : 'off'}. F toggles auto-fire. Q cycles weapons. 1 selects the rifle, 2 grenades, 3 rockets. Dodge monster snowballs and freeze every monster.`} />
      <div className="scene-vignette" />

      <div className="game-top">
        <div className="location"><span className="location-icon"><Snowflake size={19} /></span><div>{rules.setting.name.toUpperCase()}<span>{rules.setting.subtitle}</span></div></div>
        <div className="round-progress"><span className="round-label">LEVEL {state.round}/{LEVEL_COUNT}</span><span className="progress-label"><Snowflake size={17} /><strong>{state.frozen}</strong><span>/ {state.total} frozen</span></span><div className="progress-track"><div style={{ width: `${state.frozen / state.total * 100}%` }} /></div></div>
        <div className="top-actions"><button className={`auto-fire-button ${state.autoFire ? 'enabled' : ''}`} aria-label={state.autoFire ? 'Disable auto-fire' : 'Enable auto-fire'} aria-pressed={state.autoFire} onClick={() => engine.current?.toggleAutoFire()}><span /> Auto {state.autoFire ? 'on' : 'off'} <kbd>F</kbd></button><button className="icon-button" onClick={() => engine.current?.toggleSound()} aria-label={state.muted ? 'Turn sound on' : 'Mute sound'}><Icon name={state.muted ? 'muted' : 'sound'} /></button><button className="icon-button" disabled={state.mode === 'ready' || state.mode === 'won' || state.mode === 'lost'} onClick={() => engine.current?.togglePause()} aria-label={state.mode === 'paused' ? 'Resume game' : 'Pause game'}><Icon name={state.mode === 'paused' ? 'play' : 'pause'} /></button></div>
      </div>

      {state.mode === 'ready' && <div className="intro-panel">
        <span className="eyebrow"><span /> A LITTLE WINTER MISCHIEF</span>
        <h1>Ready, set,<br /><span>snowball.</span></h1>
        <p>Hoppers, Yetis, and two very frosty bosses.<br />Aim carefully. Dodge snowballs. Keep your cool.<br className="desktop-break" /> Precise rifle. Lobbed grenades. Long-range snow rockets.</p>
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
        <div className={`snowball-indicator ${state.overheated ? 'gear-overheated' : ''}`}><WeaponIcon weapon={state.weapon}/><div><strong>{selectedWeapon.name}</strong><span>{selectedWeapon.detail}</span><b className="weapon-status">{state.shieldRaised ? 'Lower your shield to fire' : state.overheated ? 'Cooling · Q swaps weapons' : state.cooldown > .1 ? 'Reloading…' : 'Ready to fire'}</b><div className="weapon-cooldown"><i style={{ width: `${(1 - state.cooldown) * 100}%` }}/></div><div className="heat-gauge" role="meter" aria-label="Weapon heat" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(state.heat)}><i style={{ width: `${state.heat}%` }}/></div><small>{Math.round(state.heat)}% HEAT · each weapon cools separately</small></div><b>∞</b></div>
        {state.outOfRange && <div className="range-hint" role="status">Move closer · {selectedWeapon.name} reaches {selectedWeapon.range} m</div>}

        {state.weapon === 'grenade' && <div className="aim-guide">Aim at a monster or the snow · 90 m reach · 6 m blast radius</div>}
        {state.grenadesInFlight > 0 && <div className="grenade-feedback" role="status"><span /> GRENADE AWAY · {state.grenadesInFlight} in flight</div>}
        <div className="weapon-kit" role="group" aria-label="Choose a weapon">{availableWeapons.map(weapon => <button key={weapon.id} aria-label={`Equip ${weapon.name}`} aria-pressed={state.weapon === weapon.id} className={state.weapon === weapon.id ? 'selected' : ''} onClick={() => engine.current?.selectWeapon(weapon.id)}><kbd>{weapon.key}</kbd><WeaponIcon weapon={weapon.id}/><span>{weapon.name}<small>{weapon.id === 'rifle' ? 'PRECISE FOLLOW-UP SHOTS' : weapon.id === 'grenade' ? 'OVER COVER + SPLASH' : 'LONG RANGE + BLAST'}</small><i className="weapon-slot-heat" role="meter" aria-label={`${weapon.name} heat`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(state.weaponHeat[weapon.id])}><b style={{ width: `${state.weaponHeat[weapon.id]}%` }}/></i></span></button>)}</div>
      </>}

      {(state.mode === 'paused' || state.mode === 'won' || state.mode === 'lost') && <div className="modal-scrim"><div className="game-modal">
        <div className="modal-flake"><Snowflake size={40} /></div>
        <span className="eyebrow">{campaignComplete ? 'ALL EIGHT LEVELS CLEARED' : state.mode === 'won' ? `LEVEL ${state.round} COMPLETE` : state.mode === 'lost' ? 'THE SNOW PALS GOT YOU' : 'A QUICK COCOA BREAK'}</span>
        <h2>{campaignComplete ? 'Snowday champion!' : state.mode === 'won' ? 'Ice to meet you!' : state.mode === 'lost' ? 'A little too chilly!' : 'Stay frosty.'}</h2>
        <p>{campaignComplete ? 'Baron Brr and Queen Flurry are on ice. You brought the whole snowstorm to a very cool finish.' : state.mode === 'won' ? `Next stop: ${levelRules(state.round + 1).setting.name}. Tougher monsters await. Your lives and gear refill!` : state.mode === 'lost' ? 'Warm up, watch your heat, and try this level again. Yetis and bosses pack a heavier snowball.' : 'Your snow pals will wait. They’re cool like that.'}</p>
        {state.mode === 'won' && !campaignComplete && <div className="unlock-reward"><WeaponIcon weapon="rifle"/><WeaponIcon weapon="grenade"/><WeaponIcon weapon="rocket"/><div><span>FROST KIT UPGRADED</span><strong>{nextUpgrade.name}</strong><small>{nextUpgrade.detail}</small></div></div>}
        {state.mode === 'won' && <div className="result-stats"><div><strong>{state.score.toLocaleString()}</strong><span>happy little points</span></div><div><strong>{time}</strong><span>time well spent</span></div></div>}
        <button className="primary-button" onClick={campaignComplete ? () => engine.current?.restartCampaign() : state.mode === 'won' ? () => engine.current?.nextRound() : state.mode === 'lost' ? () => engine.current?.retryLevel() : () => engine.current?.resume()}>{campaignComplete ? 'Play again' : state.mode === 'won' ? `On to level ${state.round + 1}` : state.mode === 'lost' ? 'Try this level again' : 'Back to the snow'}<Icon name={campaignComplete || state.mode === 'lost' ? 'reset' : 'arrow'} /></button>
        <button className="secondary-button modal-levels-button" onClick={() => engine.current?.showLevels()}>{state.mode === 'paused' ? 'Leave level / level map' : 'View all levels'}</button>
      </div></div>}

      {state.mode === 'levels' && <LevelMap state={state} onStart={level => engine.current?.startLevel(level)} onResume={() => engine.current?.resume()} onHome={() => engine.current?.returnHome()}/>}

      {help && <div className="modal-scrim" onClick={() => setHelp(false)}><div className="game-modal help-modal" role="dialog" aria-modal="true" aria-label="How to play" onClick={event => event.stopPropagation()}><Snowflake size={36}/><h2>Keep your cool.</h2><p><strong>WASD / arrows</strong> to move, mouse or <strong>IJKL</strong> to aim. <strong>F</strong> toggles auto-fire; <strong>click / Space</strong> fires manually.</p><p><strong>1: Frost Rifle</strong> fires accurate straight shots. Keep landing hits to freeze a monster. <strong>2: Snow Grenade Launcher</strong> has a 90 m reach and 6 m blast radius. It lobs over cover: point at the snow where you want the blast ring, then click / Space. Look down for closer throws. Bright trails and an in-flight marker track your grenades. <strong>3: Snow Rocket Launcher</strong> fires straight up to 120 m with a smaller blast and a slower reload.</p><p><strong>Q, scroll, or middle-click</strong> cycles the three weapons. Each cools independently, so swap while one recovers. All three upgrade each level.</p><p><strong>E / right mouse</strong> raises your lid. <strong>Esc</strong> opens the level map; <strong>P</strong> pauses. Retreat with <strong>S</strong> to the broken igloo or Snow Mail plane. Far behind-left, follow the marked snow ramp to the <strong>3 m sniper hide</strong>. Its walls and rear roof protect you; fire over the front wall or lob grenades from the open forward deck. Clear eight levels and two bosses!</p><p className="touch-help">Touch: move with the arrows, drag to aim, and tap a weapon button. Auto-fire handles the trigger.</p><button className="primary-button" onClick={() => setHelp(false)}>Got it <Icon name="arrow"/></button></div></div>}

      <div className="game-bottom"><span className="arena-note"><span />{state.mode === 'ready' ? 'A cozy little adventure, from your point of view.' : state.elevation > 2.8 ? 'SNIPER HIDE · 3 m UP · Fire over the front wall; lob from the open deck.' : 'Retreat with S: broken igloo left, plane right, raised sniper hide far left.'}</span><span className="weather"><Snowflake size={15} /> {rules.setting.weather}</span></div>

      {state.mode === 'playing' && <div className="touch-controls"><div className="dpad">{(['forward', 'left', 'back', 'right'] as const).map((direction, i) => <button key={direction} className={`dpad-${direction}`} aria-label={`Move ${direction}`} onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); engine.current?.touchMove(direction, true) }} onPointerUp={() => engine.current?.touchMove(direction, false)} onPointerCancel={() => engine.current?.touchMove(direction, false)}>{['↑', '←', '↓', '→'][i]}</button>)}</div><button className="touch-throw" aria-label="Throw snowball" onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); engine.current?.setFiring(true) }} onPointerUp={() => engine.current?.setFiring(false)} onPointerCancel={() => engine.current?.setFiring(false)}><span className="snowball-dot" /></button></div>}
    </section>

    <footer className="site-footer"><div className="control-hints"><span><kbd>W</kbd><span className="key-stack"><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span> Move around</span><span><svg width="17" height="21" viewBox="0 0 17 21" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><rect x="1" y="1" width="15" height="19" rx="7" /><path d="M8.5 1v7M1 8h15" /></svg> Look · auto-fire</span><span><kbd>Q</kbd> Swap <kbd>F</kbd> Auto-fire</span></div><button className="help-button" onClick={() => { if (state.mode === 'playing') engine.current?.pause(); setHelp(!help) }}><span>?</span> How to play</button><span className="footer-message">Made for the <span>fun</span> of it. <Snowflake size={16} /></span></footer>
    </main>
}
