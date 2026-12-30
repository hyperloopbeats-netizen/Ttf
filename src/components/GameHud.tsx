import { useEffect, useRef } from 'react';
import { getTitanClass } from '../game/titanClasses';
import type { HudSnapshot } from '../game/types';
import { TouchControls } from './TouchControls';

interface GameHudProps {
  hud: HudSnapshot;
  onBindRadar: (canvas: HTMLCanvasElement | null) => void;
  onToggleView: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  onMoveStick: (turn: number, forward: number) => void;
  onAimStick: (yaw: number, pitch: number) => void;
  onFireChange: (active: boolean) => void;
  onTriggerPlasma: () => void;
}

export function GameHud({
  hud,
  onBindRadar,
  onToggleView,
  onToggleMute,
  onTogglePause,
  onRestart,
  onMoveStick,
  onAimStick,
  onFireChange,
  onTriggerPlasma,
}: GameHudProps) {
  const radarRef = useRef<HTMLCanvasElement | null>(null);
  const hitMarkerRef = useRef<HTMLDivElement | null>(null);
  const damageFlashRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onBindRadar(radarRef.current);
    return () => onBindRadar(null);
  }, [onBindRadar]);

  // Brief hitmarker flash synced to hit ticks
  useEffect(() => {
    if (hud.hitMarkerTick === 0 || !hitMarkerRef.current) return;
    const el = hitMarkerRef.current;
    el.style.opacity = '1';
    el.style.transform = 'translate(-50%, -50%) scale(1.18)';
    const timer = window.setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translate(-50%, -50%) scale(1)';
    }, 105);
    return () => window.clearTimeout(timer);
  }, [hud.hitMarkerTick]);

  // Damage red vignette flash
  useEffect(() => {
    if (hud.damageFlashTick === 0 || !damageFlashRef.current) return;
    const el = damageFlashRef.current;
    el.style.opacity = '1';
    const timer = window.setTimeout(() => {
      el.style.opacity = '0';
    }, 160);
    return () => window.clearTimeout(timer);
  }, [hud.damageFlashTick]);

  const hpPct = Math.max(0, Math.round((hud.hp / hud.maxHp) * 100));
  const ghostPct = Math.max(0, Math.round((hud.ghostHp / hud.maxHp) * 100));
  const armorColor =
    hpPct > 55 ? 'bg-emerald-400' : hpPct > 28 ? 'bg-amber-400' : 'bg-red-500';
  const lowHpOpacity = hpPct < 35 ? (1 - hpPct / 35) * 0.48 : 0;

  return (
    <>
      {/* Atmospheric subtle vignette & low-HP peripheral alert */}
      <div className="hud-vignette fixed inset-0 z-10 pointer-events-none" />
      <div
        className="fixed inset-0 z-10 pointer-events-none transition-opacity duration-200"
        style={{
          opacity: lowHpOpacity,
          background:
            'radial-gradient(circle at center, transparent 44%, rgba(190, 28, 28, 0.72) 100%)',
        }}
      />

      {/* Red impact damage flash */}
      <div
        ref={damageFlashRef}
        className="fixed inset-0 z-20 pointer-events-none transition-opacity duration-150"
        style={{
          opacity: 0,
          background:
            'radial-gradient(circle at center, transparent 36%, rgba(220, 38, 38, 0.62) 100%)',
        }}
      />

      {/* 1st-Person Diegetic Cockpit Canopy Frame + Recursive Fractal Glass Cracks */}
      <div
        className="fixed inset-0 z-20 pointer-events-none transition-opacity duration-200"
        style={{ opacity: hud.viewMode === '1st' ? 1 : 0 }}
        aria-hidden="true"
      >
        <svg className="w-full h-full" viewBox="0 0 1600 900" preserveAspectRatio="none">
          <path
            d="M0,0 L1600,0 L1600,900 L0,900 Z M130,65 L1470,65 L1545,210 L1545,740 L1320,840 L280,840 L55,740 L55,210 Z"
            fill="rgba(16,14,12,0.88)"
            fillRule="evenodd"
          />
          <polygon points="130,65 182,65 122,840 55,740 55,210" fill="rgba(24,21,18,0.94)" />
          <polygon points="1470,65 1418,65 1478,840 1545,740 1545,210" fill="rgba(24,21,18,0.94)" />
          <line x1="130" y1="65" x2="345" y2="195" stroke="rgba(34,30,26,0.85)" strokeWidth="14" />
          <line x1="1470" y1="65" x2="1255" y2="195" stroke="rgba(34,30,26,0.85)" strokeWidth="14" />
          <line x1="120" y1="840" x2="365" y2="695" stroke="rgba(34,30,26,0.82)" strokeWidth="16" />
          <line x1="1480" y1="840" x2="1235" y2="695" stroke="rgba(34,30,26,0.82)" strokeWidth="16" />
          <path
            d="M130,65 L1470,65 L1545,210 L1545,740 L1320,840 L280,840 L55,740 L55,210 Z"
            fill="none"
            stroke="rgba(230,145,40,0.34)"
            strokeWidth="2"
          />
          {hud.canopyCrackPaths.map((crack, idx) => (
            <path
              key={idx}
              d={crack.d}
              fill="none"
              stroke="rgba(238, 248, 255, 0.92)"
              strokeWidth={crack.width}
              strokeOpacity={crack.opacity}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          <path
            d="M270,840 L490,782 L1110,782 L1330,840 L1330,900 L270,900 Z"
            fill="rgba(18,15,12,0.95)"
            stroke="rgba(230,145,40,0.24)"
            strokeWidth="2"
          />
        </svg>
      </div>

      {/* Main Perimeter HUD Layer (keeps center playfield & both bottom thumbstick corners clear!) */}
      <div
        className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4"
        style={{
          paddingTop: 'max(10px, env(safe-area-inset-top))',
          paddingLeft: 'max(10px, env(safe-area-inset-left))',
          paddingRight: 'max(10px, env(safe-area-inset-right))',
        }}
      >
        {/* TOP ROW */}
        <div className="flex items-start justify-between gap-2">
          {/* Top-Left: Compact Mission Stats + Live Tactical Minimap tucked below */}
          <div className="flex flex-col items-start gap-2">
            <div className="hud-frame rounded-md px-2.5 py-1.5 sm:px-3.5 sm:py-2 flex flex-col gap-1">
              <div className="flex items-baseline gap-2.5 sm:gap-4">
                <div>
                  <div className="text-[9px] sm:text-[10px] tracking-[0.16em] text-amber-400/90 font-mono-tech">
                    SCORE
                  </div>
                  <div className="text-base sm:text-xl font-bold leading-none text-amber-50 tabular-nums font-mono-tech">
                    {String(hud.score).padStart(4, '0')}
                  </div>
                </div>
                <div className="h-5 w-px bg-amber-500/25" />
                <div>
                  <div className="text-[9px] sm:text-[10px] tracking-[0.16em] text-amber-400/90 font-mono-tech">
                    RELAYS
                  </div>
                  <div className="text-base sm:text-xl font-bold leading-none text-orange-400 tabular-nums font-mono-tech">
                    {hud.relaysDestroyed}/{hud.relaysTotal}
                  </div>
                </div>
                <div className="h-5 w-px bg-amber-500/25" />
                <div>
                  <div className="text-[9px] sm:text-[10px] tracking-[0.16em] text-amber-400/90 font-mono-tech">
                    HOSTILES
                  </div>
                  <div className="text-base sm:text-xl font-bold leading-none text-red-400 tabular-nums font-mono-tech">
                    {String(hud.enemiesAlive).padStart(2, '0')}
                  </div>
                </div>
              </div>
              <div className="text-[10px] sm:text-[11px] font-mono-tech text-amber-100/80 truncate max-w-[205px] sm:max-w-[250px]">
                {hud.zoneName} · {hud.bearingDeg.toString().padStart(3, '0')}° {hud.cardinal}
              </div>
            </div>

            {/* Compact Live Tactical Terrain & A* Pathway Radar */}
            <div className="hud-frame rounded-md p-1 bg-[#181410]">
              <canvas
                ref={radarRef}
                width={108}
                height={108}
                className="block rounded-sm bg-[#181410] w-[78px] h-[78px] sm:w-[108px] sm:h-[108px]"
                aria-label="Tactical terrain radar showing cover, relays, and enemy patrol pathways"
              />
            </div>
          </div>

          {/* Top-Center: Boss Integrity Bar */}
          {hud.bossActive && (
            <div className="hud-frame rounded-md px-3 py-1.5 w-44 sm:w-80 text-center">
              <div className="flex justify-between text-[10px] sm:text-[11px] font-mono-tech text-red-300 mb-1">
                <span className="font-semibold tracking-wider truncate">{hud.bossName}</span>
                <span className="tabular-nums">{hud.bossHpPct}%</span>
              </div>
              <div className="w-full h-2 bg-black/70 overflow-hidden border border-red-500/40">
                <div
                  className="h-full bg-red-500 transition-transform duration-100 origin-left"
                  style={{ transform: `scaleX(${Math.max(0, hud.bossHpPct / 100)})` }}
                />
              </div>
            </div>
          )}

          {/* Top-Right: Compact Utility Square Buttons (View, Mute, Pause, Restart) */}
          <div className="flex items-center gap-1 sm:gap-1.5 pointer-events-auto">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleView();
              }}
              aria-label={`Switch camera view, currently ${hud.viewMode === '3rd' ? 'third person' : 'first person cockpit'}`}
              title="Toggle 3rd / 1st Person View (V)"
              className="hud-frame rounded-md h-9 sm:h-10 px-2.5 sm:px-3 flex items-center gap-1 text-[11px] sm:text-xs font-mono-tech text-amber-100 hover:bg-amber-500/25 active:scale-95 transition whitespace-nowrap cursor-pointer"
            >
              <span>{hud.viewMode === '3rd' ? '3RD' : '1ST'}</span>
              <span className="hidden sm:inline text-[10px] text-amber-400">V</span>
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              title="Mute / Unmute Audio (M)"
              className="hud-frame rounded-md w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center hover:bg-amber-500/25 active:scale-95 transition cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-none stroke-amber-200" strokeWidth="2">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="rgba(230,145,40,0.22)" />
                {hud.muted ? (
                  <>
                    <line x1="22" y1="9" x2="16" y2="15" stroke="#f87171" />
                    <line x1="16" y1="9" x2="22" y2="15" stroke="#f87171" />
                  </>
                ) : (
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14" stroke="#34d399" />
                )}
              </svg>
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
              aria-label="Pause game"
              title="Pause (P / Esc)"
              className="hud-frame rounded-md w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center hover:bg-amber-500/25 active:scale-95 transition cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-amber-200">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              aria-label="Restart mission"
              title="Restart (R)"
              className="hud-frame rounded-md w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center hover:bg-amber-500/25 active:scale-95 transition cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-none stroke-amber-200" strokeWidth="2">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <polyline points="3 3 3 8 8 8" />
              </svg>
            </button>
          </div>
        </div>

        {/* CENTER RETICLE (exact 50%/50%, shifts to lock-on color during directional auto-fire!) */}
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        >
          <div className={`relative w-12 h-12 sm:w-14 sm:h-14 transition-transform duration-75 ${hud.autoFireLocked ? 'scale-90' : 'scale-100'}`}>
            <div className={`absolute left-1/2 top-0 -translate-x-1/2 w-[2px] h-2.5 sm:h-3 ${hud.autoFireLocked ? 'bg-red-400' : 'bg-amber-400'}`} />
            <div className={`absolute left-1/2 bottom-0 -translate-x-1/2 w-[2px] h-2.5 sm:h-3 ${hud.autoFireLocked ? 'bg-red-400' : 'bg-amber-400'}`} />
            <div className={`absolute top-1/2 left-0 -translate-y-1/2 h-[2px] w-2.5 sm:w-3 ${hud.autoFireLocked ? 'bg-red-400' : 'bg-amber-400'}`} />
            <div className={`absolute top-1/2 right-0 -translate-y-1/2 h-[2px] w-2.5 sm:w-3 ${hud.autoFireLocked ? 'bg-red-400' : 'bg-amber-400'}`} />
            <div className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full ${hud.autoFireLocked ? 'bg-red-300' : 'bg-amber-300'}`} />
            {hud.autoFireLocked && (
              <div className="absolute inset-1 rounded-full border border-red-400/75" />
            )}
          </div>
          <div
            ref={hitMarkerRef}
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 transition-all duration-75"
            style={{ opacity: 0 }}
          >
            <svg
              viewBox="0 0 40 40"
              className="w-full h-full"
              stroke={hud.hitMarkerKill ? '#ef4444' : '#fde68a'}
              strokeWidth="2.8"
            >
              <line x1="6" y1="6" x2="14" y2="14" />
              <line x1="34" y1="6" x2="26" y2="14" />
              <line x1="6" y1="34" x2="14" y2="26" />
              <line x1="34" y1="34" x2="26" y2="26" />
            </svg>
          </div>
        </div>

        {/* Transient Event Banner (Relay Down / Boss / Cryo) */}
        {hud.bannerTitle && (
          <div className="fixed left-1/2 top-16 sm:top-20 -translate-x-1/2 text-center pointer-events-none px-2">
            <div className="text-[10px] sm:text-[11px] font-mono-tech tracking-[0.22em] text-amber-300 hud-text-shadow">
              {hud.bannerSub}
            </div>
            <div className="text-xl sm:text-3xl font-bold tracking-wider text-amber-50 hud-text-shadow whitespace-nowrap">
              {hud.bannerTitle}
            </div>
          </div>
        )}

        {/* BOTTOM-CENTER STATUS DOCK (sits cleanly between the two bottom-corner thumbsticks!) */}
        <div className="self-center flex items-end gap-1.5 lg:gap-3 mb-28 sm:mb-1 sm:-ml-12 lg:ml-0">
          {/* Compact Armor + Heat Strip */}
          <div className="hidden sm:flex items-center gap-1.5 lg:gap-2.5">
            <div className="hud-frame rounded-md px-2.5 py-1.5 lg:px-3 lg:py-2 w-32 lg:w-52">
              <div className="flex justify-between items-baseline mb-1">
                <span className="text-[9px] lg:text-[10px] font-mono-tech tracking-[0.14em] text-amber-300">
                  {hud.repairPadActive ? 'REPAIR' : 'ARMOR'}
                </span>
                <span className="text-[11px] lg:text-xs font-bold font-mono-tech tabular-nums text-amber-50">
                  {hpPct}%
                </span>
              </div>
              <div className="relative w-full h-1.5 lg:h-2 bg-black/70 overflow-hidden border border-amber-500/30">
                <div
                  className="absolute inset-y-0 left-0 bg-red-300/60 transition-transform duration-150 origin-left"
                  style={{ width: '100%', transform: `scaleX(${ghostPct / 100})` }}
                />
                <div
                  className={`absolute inset-y-0 left-0 ${armorColor} transition-transform duration-75 origin-left`}
                  style={{ width: '100%', transform: `scaleX(${hpPct / 100})` }}
                />
              </div>
              <div className="mt-1 flex justify-between text-[8px] lg:text-[9px] font-mono-tech text-amber-100/75 tabular-nums">
                <span>{hud.speed.toFixed(1)} m/s</span>
                <span>{hud.twistDeg > 0 ? `+${hud.twistDeg}` : hud.twistDeg}°</span>
              </div>
            </div>

            {/* Independent Legs/Waist Sync Diagram (lg+ so phone landscape stays airy) */}
            <div className="hidden lg:flex hud-frame-subtle rounded-md px-2 py-1 flex-col items-center">
              <svg width="48" height="48" viewBox="-46 -46 92 92" aria-label="Legs and torso alignment">
                <circle cx="0" cy="0" r="38" fill="rgba(12,10,8,0.72)" stroke="rgba(230,145,40,0.32)" strokeWidth="1.5" />
                <path d="M 0,0 L -14,-34 A 36 36 0 0 1 14,-34 Z" fill="rgba(230,145,40,0.22)" />
                <g transform={`rotate(${hud.twistDeg})`}>
                  <rect x="-12" y="-11" width="6" height="22" rx="1.5" fill="rgba(56,189,248,0.82)" />
                  <rect x="6" y="-11" width="6" height="22" rx="1.5" fill="rgba(56,189,248,0.82)" />
                  <polygon points="0,-30 -5,-19 5,-19" fill="#38bdf8" />
                </g>
                <polygon points="0,-10 13,-3 10,9 -10,9 -13,-3" fill="rgba(230,145,40,0.9)" stroke="#fff7ed" strokeWidth="1" />
              </svg>
              <div className="text-[8px] font-mono-tech text-amber-200/75 tracking-wider">
                LEGS/WAIST
              </div>
            </div>

            {/* Compact Weapon Heat + Auto Pods Meter */}
            <div className="hud-frame rounded-md px-2.5 py-1.5 lg:px-3 lg:py-2 w-28 lg:w-44">
              <div className="flex justify-between text-[9px] lg:text-[10px] font-mono-tech mb-1">
                <span className="text-amber-100 truncate pr-1">
                  {getTitanClass(hud.titanClass).name.toUpperCase()}
                </span>
                <span className={hud.overheated ? 'text-red-400' : hud.coolantBuffSec > 0 ? 'text-cyan-300' : hud.autoFireLocked ? 'text-red-300' : 'text-amber-300'}>
                  {hud.overheated ? 'LOCK' : hud.coolantBuffSec > 0 ? `CRYO ${hud.coolantBuffSec.toFixed(0)}s` : `${hud.heat}%`}
                </span>
              </div>
              <div className="w-full h-1.5 lg:h-2 bg-black/70 overflow-hidden border border-amber-500/30">
                <div
                  className={`h-full transition-transform duration-75 origin-left ${hud.overheated ? 'bg-red-500' : hud.coolantBuffSec > 0 ? 'bg-cyan-400' : 'bg-amber-400'}`}
                  style={{ width: '100%', transform: `scaleX(${hud.heat / 100})` }}
                />
              </div>
              <div className="mt-1 flex justify-between text-[8px] lg:text-[9px] font-mono-tech text-sky-200/80 tabular-nums">
                <span>AUTO</span>
                <span>{hud.plasmaCooldown <= 0 ? (hud.secondaryTargetInRange ? 'FIRE' : 'SCAN') : `${hud.plasmaCooldown.toFixed(1)}s`}</span>
              </div>
            </div>
          </div>

          {/* Narrow Phone Portrait (< sm): ultra-compact stacked Armor + Heat pill sitting cleanly above thumbsticks */}
          <div className="sm:hidden hud-frame rounded-md px-2.5 py-1.5 w-44 flex flex-col gap-1">
            <div className="flex justify-between text-[9px] font-mono-tech">
              <span className="text-amber-300">{hud.repairPadActive ? 'REPAIR' : 'ARMOR'}</span>
              <span className="text-amber-50 font-bold tabular-nums">{hpPct}%</span>
            </div>
            <div className="relative w-full h-1.5 bg-black/70 overflow-hidden border border-amber-500/30">
              <div className="absolute inset-y-0 left-0 bg-red-300/60 origin-left" style={{ width: '100%', transform: `scaleX(${ghostPct / 100})` }} />
              <div className={`absolute inset-y-0 left-0 ${armorColor} origin-left`} style={{ width: '100%', transform: `scaleX(${hpPct / 100})` }} />
            </div>
            <div className="flex justify-between text-[9px] font-mono-tech">
              <span className="text-amber-100/85">HEAT</span>
              <span className={hud.overheated ? 'text-red-400' : 'text-amber-300'}>
                {hud.overheated ? 'LOCK' : `${hud.heat}%`}
              </span>
            </div>
            <div className="w-full h-1.5 bg-black/70 overflow-hidden border border-amber-500/30">
              <div
                className={`h-full origin-left ${hud.overheated ? 'bg-red-500' : hud.coolantBuffSec > 0 ? 'bg-cyan-400' : 'bg-amber-400'}`}
                style={{ width: '100%', transform: `scaleX(${hud.heat / 100})` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Dual Bottom-Corner Mobile Thumbsticks + Ergonomic FIRE / PODS Action Arc */}
      <TouchControls
        overheated={hud.overheated}
        plasmaPct={hud.plasmaPct}
        plasmaCooldown={hud.plasmaCooldown}
        onMoveStick={onMoveStick}
        onAimStick={onAimStick}
        onFireChange={onFireChange}
        onTriggerPlasma={onTriggerPlasma}
      />
    </>
  );
}
