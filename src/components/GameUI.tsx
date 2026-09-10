import { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  Trophy,
  Volume2,
  VolumeX,
  RotateCcw,
  Palette,
  Flame,
  Zap,
} from 'lucide-react';
import { GameStats, GameTheme } from '../types';
import { sound } from '../utils/audio';
import { THEMES } from '../utils/colors';

interface GameUIProps {
  stats: GameStats;
  currentTheme: GameTheme;
  onThemeChange: (theme: GameTheme) => void;
  onRestart: () => void;
}

export default function GameUI({
  stats,
  currentTheme,
  onThemeChange,
  onRestart,
}: GameUIProps) {
  const [isMuted, setIsMuted] = useState(!sound.enabled);
  const [showThemeMenu, setShowThemeMenu] = useState(false);

  // Trigger celebratory confetti on victory
  useEffect(() => {
    if (stats.status === 'victory') {
      confetti({
        particleCount: 120,
        spread: 80,
        origin: { y: 0.6 },
        colors: ['#1dd1a1', '#ffe600', '#ff416c', '#54a0ff'],
      });
      const timer = setTimeout(() => {
        confetti({
          particleCount: 80,
          angle: 60,
          spread: 60,
          origin: { x: 0 },
        });
        confetti({
          particleCount: 80,
          angle: 120,
          spread: 60,
          origin: { x: 1 },
        });
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [stats.status]);

  const handleToggleMute = () => {
    const enabled = sound.toggleMute();
    setIsMuted(!enabled);
  };

  const progressPercent = Math.min(
    100,
    Math.round((stats.currentFloor / stats.totalFloors) * 100)
  );

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 md:p-6 overflow-hidden select-none">
      {/* Top Header & Progress */}
      <div className="w-full max-w-md mx-auto flex flex-col items-center gap-3">
        {/* Controls bar: Theme selector, Mute toggle, High score */}
        <div className="w-full flex items-center justify-between text-white/90 text-sm">
          {/* Best Score */}
          <div className="flex items-center gap-1.5 bg-black/40 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/10 shadow-sm">
            <Trophy className="w-4 h-4 text-amber-400" />
            <span className="text-xs text-zinc-300 font-medium tracking-wide">BEST</span>
            <span className="font-bold text-amber-400 font-mono">{stats.highScore}</span>
          </div>

          {/* Action Buttons */}
          <div className="pointer-events-auto flex items-center gap-2">
            {/* Theme Toggle Button */}
            <div className="relative">
              <button
                id="theme-toggle-button"
                onClick={() => setShowThemeMenu((prev) => !prev)}
                className="p-2 rounded-full bg-black/40 backdrop-blur-md border border-white/10 hover:bg-white/10 transition-colors text-white"
                title="切換色彩主題"
              >
                <Palette className="w-4 h-4" />
              </button>

              {showThemeMenu && (
                <div className="absolute right-0 top-11 bg-zinc-900/95 backdrop-blur-md border border-white/15 rounded-xl p-1.5 shadow-xl min-w-[160px] z-50 flex flex-col gap-1">
                  {THEMES.map((theme) => (
                    <button
                      key={theme.id}
                      onClick={() => {
                        onThemeChange(theme);
                        setShowThemeMenu(false);
                      }}
                      className={`text-left px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center justify-between ${
                        currentTheme.id === theme.id
                          ? 'bg-white/20 text-white font-semibold'
                          : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span>{theme.name}</span>
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/20"
                        style={{ backgroundColor: `#${theme.safe.toString(16).padStart(6, '0')}` }}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Audio Toggle */}
            <button
              id="audio-mute-button"
              onClick={handleToggleMute}
              className="p-2 rounded-full bg-black/40 backdrop-blur-md border border-white/10 hover:bg-white/10 transition-colors text-white"
              title={isMuted ? '開啟音效' : '靜音'}
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-zinc-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
            </button>
          </div>
        </div>

        {/* Floor Progress Bar */}
        <div className="w-full bg-black/40 backdrop-blur-md px-3 py-2 rounded-2xl border border-white/10 shadow-sm flex items-center gap-3">
          <span className="text-xs font-bold text-zinc-300 min-w-[20px]">1</span>
          <div className="flex-1 h-2 bg-white/15 rounded-full overflow-hidden relative">
            <div
              className="h-full bg-gradient-to-r from-cyan-400 via-amber-400 to-emerald-400 transition-all duration-300 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <span className="text-xs font-bold text-emerald-400 min-w-[20px] text-right">
            {stats.totalFloors}
          </span>
        </div>

        {/* Score Display */}
        <div className="flex flex-col items-center mt-1">
          <span className="text-[11px] font-semibold tracking-widest text-white/60 uppercase">
            Score
          </span>
          <div className="text-5xl md:text-6xl font-black text-white tracking-tight drop-shadow-[0_4px_12px_rgba(0,0,0,0.6)] font-mono">
            {stats.score}
          </div>
        </div>

        {/* Combo & Super Smash Banner */}
        {stats.isSuperSmash ? (
          <div className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-gradient-to-r from-orange-500 via-red-500 to-amber-500 text-white text-xs font-black tracking-wider uppercase animate-pulse shadow-[0_0_20px_rgba(255,80,0,0.7)] border border-yellow-300/60">
            <Flame className="w-4 h-4 text-yellow-200 fill-yellow-300 animate-bounce" />
            <span>🔥 破壞衝刺 SUPER SMASH!</span>
          </div>
        ) : stats.combo >= 2 ? (
          <div className="flex items-center gap-1 px-3 py-1 rounded-full bg-cyan-500/80 text-cyan-50 text-xs font-bold tracking-wide border border-cyan-300/40 shadow-md">
            <Zap className="w-3.5 h-3.5 text-yellow-300 fill-yellow-300" />
            <span>{stats.combo}x COMBO 連擊!</span>
          </div>
        ) : null}
      </div>

      {/* Bottom control hints */}
      {stats.status === 'playing' && (
        <div className="w-full text-center pb-2">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-black/40 backdrop-blur-md border border-white/10 text-white/70 text-xs font-medium animate-pulse">
            <span>滑鼠/觸控拖曳 或 A/D 旋轉塔身</span>
            <span className="text-amber-400">·</span>
            <span className="text-amber-300">連穿3層觸發破壞衝刺</span>
          </div>
        </div>
      )}

      {/* Game Over or Victory Modal */}
      {stats.status !== 'playing' && (
        <div className="pointer-events-auto absolute inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-sm bg-zinc-900/90 border border-white/15 rounded-3xl p-6 md:p-8 flex flex-col items-center text-center shadow-2xl">
            {/* Title */}
            {stats.status === 'victory' ? (
              <div className="flex flex-col items-center">
                <div className="w-16 h-16 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center mb-3">
                  <Trophy className="w-8 h-8 text-emerald-400" />
                </div>
                <h1 className="text-2xl md:text-3xl font-black text-emerald-400 tracking-wide mb-1">
                  🏆 通關成功!
                </h1>
                <p className="text-zinc-400 text-xs mb-5">完美征服所有螺旋階層！</p>
              </div>
            ) : (
              <div className="flex flex-col items-center">
                <div className="w-16 h-16 rounded-full bg-red-500/20 border border-red-400/40 flex items-center justify-center mb-3">
                  <span className="text-3xl">💀</span>
                </div>
                <h1 className="text-2xl md:text-3xl font-black text-red-400 tracking-wide mb-1">
                  GAME OVER
                </h1>
                <p className="text-zinc-400 text-xs mb-5">撞擊到了危險區域！</p>
              </div>
            )}

            {/* Score Summary Box */}
            <div className="w-full bg-black/40 border border-white/10 rounded-2xl p-4 mb-6 flex items-center justify-around">
              <div className="flex flex-col items-center">
                <span className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                  本次得分
                </span>
                <span className="text-3xl font-black text-white font-mono mt-0.5">
                  {stats.score}
                </span>
              </div>
              <div className="h-8 w-px bg-white/10" />
              <div className="flex flex-col items-center">
                <span className="text-[11px] font-semibold text-amber-400 uppercase tracking-wider flex items-center gap-1">
                  <Trophy className="w-3 h-3" /> 最高紀錄
                </span>
                <span className="text-3xl font-black text-amber-400 font-mono mt-0.5">
                  {stats.highScore}
                </span>
              </div>
            </div>

            {/* Restart Button */}
            <button
              id="game-restart-button"
              onClick={onRestart}
              className="w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-red-500 via-rose-500 to-amber-500 hover:from-red-600 hover:to-amber-600 active:scale-95 text-white font-bold text-base shadow-lg shadow-red-500/30 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-5 h-5" />
              <span>再玩一次 (Space / Enter)</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
