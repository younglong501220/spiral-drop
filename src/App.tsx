import { useState, useCallback } from 'react';
import HelixGame from './components/HelixGame';
import GameUI from './components/GameUI';
import { GameStats, GameTheme } from './types';
import { THEMES } from './utils/colors';

export default function App() {
  const [theme, setTheme] = useState<GameTheme>(THEMES[0]);
  const [stats, setStats] = useState<GameStats>({
    score: 0,
    highScore: 0,
    currentFloor: 0,
    totalFloors: 25,
    combo: 0,
    isSuperSmash: false,
    status: 'playing',
  });

  const handleStatsUpdate = useCallback((newStats: GameStats) => {
    setStats(newStats);
  }, []);

  const handleRestart = useCallback(() => {
    setStats((prev) => ({
      ...prev,
      status: 'playing',
      score: 0,
      currentFloor: 0,
      combo: 0,
      isSuperSmash: false,
    }));
  }, []);

  const handleThemeChange = useCallback((newTheme: GameTheme) => {
    setTheme(newTheme);
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden select-none bg-[#0f111e]">
      {/* 3D Spiral Drop Canvas */}
      <HelixGame
        theme={theme}
        onStatsUpdate={handleStatsUpdate}
        gameStatus={stats.status}
        onRestart={handleRestart}
      />

      {/* Game HUD and Modal Overlays */}
      <GameUI
        stats={stats}
        currentTheme={theme}
        onThemeChange={handleThemeChange}
        onRestart={handleRestart}
      />
    </main>
  );
}
