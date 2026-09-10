export type SectorType = 0 | 1 | 2 | 3; // 0: empty gap, 1: safe, 2: deadly, 3: goal

export interface FloorData {
  floorIndex: number;
  y: number;
  sectors: SectorType[];
  meshes: any[];
  splatsGroup: any;
  shattered?: boolean;
}

export interface ShatterParticle {
  mesh: any;
  velocity: { x: number; y: number; z: number };
  rotVelocity: { x: number; y: number; z: number };
  lifetime: number;
  maxLife: number;
}

export interface TrailParticle {
  mesh: any;
  lifetime: number;
  maxLife: number;
  baseScale: number;
}

export interface GameTheme {
  id: string;
  name: string;
  background: number;
  fog: number;
  pole: number;
  ball: number;
  safe: number;
  deadly: number;
  goal: number;
  fire: number;
}

export interface GameStats {
  score: number;
  highScore: number;
  currentFloor: number;
  totalFloors: number;
  combo: number;
  isSuperSmash: boolean;
  status: 'playing' | 'gameover' | 'victory';
}
