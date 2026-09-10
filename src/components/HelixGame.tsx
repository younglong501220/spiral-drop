import { useEffect, useRef, useCallback } from 'react';
import * as THREE from 'three';
import { FloorData, GameStats, GameTheme, ShatterParticle } from '../types';
import { sound } from '../utils/audio';

interface HelixGameProps {
  theme: GameTheme;
  onStatsUpdate: (stats: GameStats) => void;
  gameStatus: 'playing' | 'gameover' | 'victory';
  onRestart: () => void;
}

const SLICES_PER_FLOOR = 12;
const SLICE_ANGLE = (Math.PI * 2) / SLICES_PER_FLOOR;
const TOTAL_FLOORS = 25;
const FLOOR_DISTANCE = 3.2;
const POLE_RADIUS = 0.8;
const PLATFORM_RADIUS = 2.4;
const PLATFORM_THICKNESS = 0.3;
const BALL_RADIUS = 0.26;
const BALL_DIST = 1.6;
const GRAVITY = -26;
const BOUNCE_FORCE = 9.0;
const SMASH_BOUNCE_FORCE = 10.5;

export default function HelixGame({
  theme,
  onStatsUpdate,
  gameStatus,
  onRestart,
}: HelixGameProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // References to keep game loop and Three.js state persistent
  const threeRefs = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    towerGroup: THREE.Group;
    ball: THREE.Mesh;
    ballGlow: THREE.PointLight;
    ballMat: THREE.MeshStandardMaterial;
    floorsData: FloorData[];
    shatterParticles: ShatterParticle[];
    fireParticles: { mesh: THREE.Mesh; life: number; maxLife: number; vx: number; vy: number; vz: number }[];
    fireParticleGroup: THREE.Group;
    ballVelocityY: number;
    score: number;
    highScore: number;
    highestFloorPassed: number;
    consecutiveFalls: number;
    isSuperSmash: boolean;
    isGameOver: boolean;
    isDragging: boolean;
    lastPointerX: number;
    towerRotationSpeed: number;
    keys: { left: boolean; right: boolean };
    cameraShake: number;
    animFrameId: number;
    lastTime: number;
  } | null>(null);

  // Update high score helper
  const getSavedHighScore = (): number => {
    try {
      return parseInt(localStorage.getItem('helix_jump_high_score') || '0', 10);
    } catch {
      return 0;
    }
  };

  const saveHighScore = (newScore: number) => {
    try {
      localStorage.setItem('helix_jump_high_score', newScore.toString());
    } catch {
      // Ignore
    }
  };

  // Create Paint Splatter on platform surface
  const createPaintSplat = useCallback((floorY: number, towerGroup: THREE.Group, colorHex: number) => {
    const splatGroup = new THREE.Group();
    // Angle on tower where ball is located
    const currentAngle = (-towerGroup.rotation.y) % (Math.PI * 2);
    const localX = -BALL_DIST * Math.sin(currentAngle);
    const localZ = BALL_DIST * Math.cos(currentAngle);
    const localY = floorY + PLATFORM_THICKNESS / 2 + 0.005;

    splatGroup.position.set(localX, localY, localZ);

    // Central irregular circle
    const mainGeo = new THREE.CircleGeometry(0.18 + Math.random() * 0.06, 12);
    const splatMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const mainMesh = new THREE.Mesh(mainGeo, splatMat);
    mainMesh.rotation.x = -Math.PI / 2;
    splatGroup.add(mainMesh);

    // Droplets around
    const dropletCount = 4 + Math.floor(Math.random() * 4);
    for (let d = 0; d < dropletCount; d++) {
      const dropRadius = 0.03 + Math.random() * 0.04;
      const dropDist = 0.2 + Math.random() * 0.18;
      const dropAngle = Math.random() * Math.PI * 2;
      const dropGeo = new THREE.CircleGeometry(dropRadius, 8);
      const dropMesh = new THREE.Mesh(dropGeo, splatMat);
      dropMesh.rotation.x = -Math.PI / 2;
      dropMesh.position.set(
        Math.cos(dropAngle) * dropDist,
        0,
        Math.sin(dropAngle) * dropDist
      );
      splatGroup.add(dropMesh);
    }

    towerGroup.add(splatGroup);
  }, []);

  // Spawn shatter particle debris when floor is broken
  const spawnFloorShatter = useCallback((floor: FloorData, scene: THREE.Scene, shatterList: ShatterParticle[]) => {
    sound.playShatter();
    const count = 28;
    const geometry = new THREE.BoxGeometry(0.28, 0.22, 0.35);

    for (let p = 0; p < count; p++) {
      const angle = (p / count) * Math.PI * 2 + Math.random() * 0.2;
      const dist = POLE_RADIUS + Math.random() * (PLATFORM_RADIUS - POLE_RADIUS);
      const px = Math.cos(angle) * dist;
      const pz = Math.sin(angle) * dist;
      const py = floor.y + (Math.random() - 0.5) * PLATFORM_THICKNESS;

      const mat = new THREE.MeshStandardMaterial({
        color: Math.random() > 0.4 ? theme.safe : theme.deadly,
        roughness: 0.4,
      });
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.position.set(px, py, pz);

      const speed = 4.5 + Math.random() * 4.0;
      const upward = 3.0 + Math.random() * 4.0;

      scene.add(mesh);
      shatterList.push({
        mesh,
        velocity: {
          x: Math.cos(angle) * speed,
          y: upward,
          z: Math.sin(angle) * speed,
        },
        rotVelocity: {
          x: (Math.random() - 0.5) * 12,
          y: (Math.random() - 0.5) * 12,
          z: (Math.random() - 0.5) * 12,
        },
        lifetime: 0,
        maxLife: 1.0 + Math.random() * 0.4,
      });
    }
  }, [theme.safe, theme.deadly]);

  // Generate Floors
  const generateFloors = useCallback((towerGroup: THREE.Group): FloorData[] => {
    const floorsData: FloorData[] = [];

    for (let i = 0; i < TOTAL_FLOORS; i++) {
      const floorY = -i * FLOOR_DISTANCE;
      const floorObj: FloorData = {
        floorIndex: i,
        y: floorY,
        sectors: [],
        meshes: [],
        splatsGroup: new THREE.Group(),
      };
      towerGroup.add(floorObj.splatsGroup);

      // Determine sector types
      if (i === 0) {
        // Starting floor: guaranteed safe with 2 gaps
        for (let s = 0; s < SLICES_PER_FLOOR; s++) {
          if (s === 2 || s === 3) floorObj.sectors.push(0);
          else floorObj.sectors.push(1);
        }
      } else if (i === TOTAL_FLOORS - 1) {
        // Goal floor
        for (let s = 0; s < SLICES_PER_FLOOR; s++) {
          floorObj.sectors.push(3);
        }
      } else {
        // Intermediate floors
        const gapCount = Math.floor(Math.random() * 2) + 2; // 2 or 3 gaps
        const deadCount = Math.min(
          5,
          Math.floor(Math.random() * 2) + (i > 12 ? 3 : i > 5 ? 2 : 1)
        );

        const sectorTypes: (0 | 1 | 2 | 3)[] = new Array(SLICES_PER_FLOOR).fill(1);

        // Gap positioning
        const gapStart = Math.floor(Math.random() * SLICES_PER_FLOOR);
        for (let g = 0; g < gapCount; g++) {
          sectorTypes[(gapStart + g) % SLICES_PER_FLOOR] = 0;
        }

        // Deadly obstacles
        let placedDead = 0;
        let attempts = 0;
        while (placedDead < deadCount && attempts < 40) {
          attempts++;
          const randIdx = Math.floor(Math.random() * SLICES_PER_FLOOR);
          if (sectorTypes[randIdx] === 1) {
            sectorTypes[randIdx] = 2;
            placedDead++;
          }
        }
        floorObj.sectors = sectorTypes;
      }

      // Generate 3D Sector Meshes
      for (let s = 0; s < SLICES_PER_FLOOR; s++) {
        const type = floorObj.sectors[s];
        if (type === 0) continue;

        let color = theme.safe;
        if (type === 2) color = theme.deadly;
        if (type === 3) color = theme.goal;

        const sliceGeo = new THREE.CylinderGeometry(
          PLATFORM_RADIUS,
          PLATFORM_RADIUS,
          PLATFORM_THICKNESS,
          8,
          1,
          false,
          -SLICE_ANGLE * 0.48,
          SLICE_ANGLE * 0.96
        );

        const sliceMat = new THREE.MeshStandardMaterial({
          color: color,
          roughness: 0.35,
          metalness: 0.1,
        });

        const sliceMesh = new THREE.Mesh(sliceGeo, sliceMat);
        sliceMesh.rotation.y = s * SLICE_ANGLE;
        sliceMesh.position.y = floorY;
        sliceMesh.receiveShadow = true;
        towerGroup.add(sliceMesh);
        floorObj.meshes.push(sliceMesh);
      }

      floorsData.push(floorObj);
    }

    return floorsData;
  }, [theme.safe, theme.deadly, theme.goal]);

  // Build the whole 3D world
  const buildWorld = useCallback((scene: THREE.Scene) => {
    const towerGroup = new THREE.Group();
    scene.add(towerGroup);

    // Center Pole
    const towerHeight = (TOTAL_FLOORS + 3) * FLOOR_DISTANCE;
    const poleGeo = new THREE.CylinderGeometry(POLE_RADIUS, POLE_RADIUS, towerHeight, 36);
    const poleMat = new THREE.MeshStandardMaterial({
      color: theme.pole,
      roughness: 0.5,
      metalness: 0.15,
    });
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = -towerHeight / 2 + FLOOR_DISTANCE;
    towerGroup.add(pole);

    // Ball
    const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 32, 24);
    const ballMat = new THREE.MeshStandardMaterial({
      color: theme.ball,
      roughness: 0.15,
      metalness: 0.2,
      emissive: 0x000000,
      emissiveIntensity: 0.2,
    });
    const ball = new THREE.Mesh(ballGeo, ballMat);
    ball.position.set(0, 0.8, BALL_DIST);
    ball.castShadow = true;
    scene.add(ball);

    // Ball fire point light
    const ballGlow = new THREE.PointLight(theme.fire, 0, 4);
    ball.add(ballGlow);

    // Fire particle group for streak
    const fireParticleGroup = new THREE.Group();
    scene.add(fireParticleGroup);

    // Floors
    const floorsData = generateFloors(towerGroup);

    return { towerGroup, ball, ballGlow, ballMat, floorsData, fireParticleGroup };
  }, [theme, generateFloors]);

  // Reset/Restart Game
  const resetGame = useCallback(() => {
    if (!threeRefs.current) return;
    const refs = threeRefs.current;
    const { scene } = refs;

    // Clear scene children
    while (scene.children.length > 0) {
      scene.remove(scene.children[0]);
    }

    // Rebuild lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.9);
    dirLight.position.set(6, 14, 9);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.bias = -0.001;
    scene.add(dirLight);

    const backLight = new THREE.DirectionalLight(0x445588, 0.4);
    backLight.position.set(-6, -5, -6);
    scene.add(backLight);

    // Rebuild world objects
    const world = buildWorld(scene);
    refs.towerGroup = world.towerGroup;
    refs.ball = world.ball;
    refs.ballGlow = world.ballGlow;
    refs.ballMat = world.ballMat;
    refs.floorsData = world.floorsData;
    refs.fireParticleGroup = world.fireParticleGroup;
    refs.shatterParticles = [];
    refs.fireParticles = [];

    // Reset physics state
    refs.ballVelocityY = 0;
    refs.towerRotationSpeed = 0;
    refs.score = 0;
    refs.highestFloorPassed = 0;
    refs.consecutiveFalls = 0;
    refs.isSuperSmash = false;
    refs.isGameOver = false;
    refs.cameraShake = 0;

    refs.camera.position.set(0, 3, 7.5);
    refs.camera.lookAt(0, 0, 0);

    onStatsUpdate({
      score: 0,
      highScore: refs.highScore,
      currentFloor: 0,
      totalFloors: TOTAL_FLOORS,
      combo: 0,
      isSuperSmash: false,
      status: 'playing',
    });
  }, [buildWorld, onStatsUpdate]);

  // Main Three.js Lifecycle
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // 1. Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(theme.background);
    scene.fog = new THREE.FogExp2(theme.fog, 0.032);

    // 2. Camera
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 120);
    camera.position.set(0, 3, 7.5);
    camera.lookAt(0, 0, 0);

    // 3. Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 4. Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.9);
    dirLight.position.set(6, 14, 9);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.bias = -0.001;
    scene.add(dirLight);

    const backLight = new THREE.DirectionalLight(0x445588, 0.4);
    backLight.position.set(-6, -5, -6);
    scene.add(backLight);

    // 5. World
    const world = buildWorld(scene);
    const savedHighScore = getSavedHighScore();

    // 6. Setup refs
    const state = {
      scene,
      camera,
      renderer,
      towerGroup: world.towerGroup,
      ball: world.ball,
      ballGlow: world.ballGlow,
      ballMat: world.ballMat,
      floorsData: world.floorsData,
      shatterParticles: [] as ShatterParticle[],
      fireParticles: [] as { mesh: THREE.Mesh; life: number; maxLife: number; vx: number; vy: number; vz: number }[],
      fireParticleGroup: world.fireParticleGroup,
      ballVelocityY: 0,
      score: 0,
      highScore: savedHighScore,
      highestFloorPassed: 0,
      consecutiveFalls: 0,
      isSuperSmash: false,
      isGameOver: false,
      isDragging: false,
      lastPointerX: 0,
      towerRotationSpeed: 0,
      keys: { left: false, right: false },
      cameraShake: 0,
      animFrameId: 0,
      lastTime: performance.now(),
    };
    threeRefs.current = state;

    onStatsUpdate({
      score: 0,
      highScore: savedHighScore,
      currentFloor: 0,
      totalFloors: TOTAL_FLOORS,
      combo: 0,
      isSuperSmash: false,
      status: 'playing',
    });

    // Event Handlers
    const handlePointerDown = (e: PointerEvent) => {
      if (state.isGameOver) return;
      state.isDragging = true;
      state.lastPointerX = e.clientX;
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!state.isDragging || state.isGameOver) return;
      const deltaX = e.clientX - state.lastPointerX;
      state.lastPointerX = e.clientX;
      // Multiplier tuned for smooth snappy response
      state.towerRotationSpeed = deltaX * 0.008;
    };

    const handlePointerUp = () => {
      state.isDragging = false;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
        state.keys.left = true;
      }
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
        state.keys.right = true;
      }
      if (e.key === ' ' || e.key === 'Enter') {
        if (state.isGameOver) {
          onRestart();
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
        state.keys.left = false;
      }
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
        state.keys.right = false;
      }
    };

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('resize', handleResize);

    // Geometry for fire trail particles
    const fireParticleGeo = new THREE.SphereGeometry(0.08, 8, 8);

    // --- Main Game Loop ---
    const loop = () => {
      state.animFrameId = requestAnimationFrame(loop);

      const now = performance.now();
      const dt = Math.min((now - state.lastTime) / 1000, 0.08);
      state.lastTime = now;

      // 1. Tower Rotation Input & Inertia
      if (state.keys.left) state.towerRotationSpeed += 0.09;
      if (state.keys.right) state.towerRotationSpeed -= 0.09;

      state.towerGroup.rotation.y += state.towerRotationSpeed;
      state.towerRotationSpeed *= 0.88; // Friction damping

      // 2. Ball Gravity & Position
      state.ballVelocityY += GRAVITY * dt;
      const prevBallY = state.ball.position.y;
      state.ball.position.y += state.ballVelocityY * dt;

      // Elastic squash-and-stretch restoration
      state.ball.scale.x += (1 - state.ball.scale.x) * 0.18;
      state.ball.scale.y += (1 - state.ball.scale.y) * 0.18;
      state.ball.scale.z += (1 - state.ball.scale.z) * 0.18;

      // 3. Super Smash Fire Trail
      if (state.isSuperSmash) {
        // Spawn 2 flame particles per frame
        for (let fp = 0; fp < 2; fp++) {
          const fMat = new THREE.MeshBasicMaterial({
            color: Math.random() > 0.3 ? theme.fire : 0xffdd00,
            transparent: true,
            opacity: 0.9,
          });
          const fMesh = new THREE.Mesh(fireParticleGeo, fMat);
          fMesh.position.copy(state.ball.position);
          fMesh.position.x += (Math.random() - 0.5) * 0.15;
          fMesh.position.z += (Math.random() - 0.5) * 0.15;
          fMesh.position.y += (Math.random() - 0.5) * 0.15;
          state.fireParticleGroup.add(fMesh);

          state.fireParticles.push({
            mesh: fMesh,
            life: 0,
            maxLife: 0.35 + Math.random() * 0.15,
            vx: (Math.random() - 0.5) * 0.5,
            vy: 1.5 + Math.random() * 2,
            vz: (Math.random() - 0.5) * 0.5,
          });
        }
      }

      // Update fire particles
      for (let i = state.fireParticles.length - 1; i >= 0; i--) {
        const p = state.fireParticles[i];
        p.life += dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        const progress = p.life / p.maxLife;
        const s = (1 - progress) * 1.4;
        p.mesh.scale.set(s, s, s);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - progress;

        if (p.life >= p.maxLife) {
          state.fireParticleGroup.remove(p.mesh);
          p.mesh.geometry.dispose();
          (p.mesh.material as THREE.Material).dispose();
          state.fireParticles.splice(i, 1);
        }
      }

      // 4. Update Shatter Debris
      for (let i = state.shatterParticles.length - 1; i >= 0; i--) {
        const p = state.shatterParticles[i];
        p.lifetime += dt;
        p.velocity.y += GRAVITY * 0.8 * dt;
        p.mesh.position.x += p.velocity.x * dt;
        p.mesh.position.y += p.velocity.y * dt;
        p.mesh.position.z += p.velocity.z * dt;
        p.mesh.rotation.x += p.rotVelocity.x * dt;
        p.mesh.rotation.y += p.rotVelocity.y * dt;
        p.mesh.rotation.z += p.rotVelocity.z * dt;

        const progress = p.lifetime / p.maxLife;
        const s = Math.max(0.01, 1 - progress);
        p.mesh.scale.set(s, s, s);

        if (p.lifetime >= p.maxLife) {
          state.scene.remove(p.mesh);
          p.mesh.geometry.dispose();
          (p.mesh.material as THREE.Material).dispose();
          state.shatterParticles.splice(i, 1);
        }
      }

      // 5. Continuous Collision Detection (CCD)
      if (state.ballVelocityY < 0 && !state.isGameOver) {
        // Calculate the sector directly beneath the ball (Z=BALL_DIST, X=0)
        let currentAngle = (-state.towerGroup.rotation.y) % (Math.PI * 2);
        if (currentAngle < 0) currentAngle += Math.PI * 2;
        const currentSector =
          Math.floor((currentAngle + SLICE_ANGLE / 2) / SLICE_ANGLE) % SLICES_PER_FLOOR;

        for (let i = 0; i < state.floorsData.length; i++) {
          const floor = state.floorsData[i];
          if (floor.shattered) continue; // Skip already destroyed floor

          const topSurface = floor.y + PLATFORM_THICKNESS / 2;
          const ballBottom = state.ball.position.y - BALL_RADIUS;
          const prevBallBottom = prevBallY - BALL_RADIUS;

          // Did ball pass through or hit this floor surface?
          if (prevBallBottom >= topSurface && ballBottom <= topSurface) {
            const sectorType = floor.sectors[currentSector];

            if (sectorType === 0) {
              // PASSED THROUGH EMPTY GAP!
              if (i > state.highestFloorPassed) {
                state.highestFloorPassed = i;
                state.consecutiveFalls += 1;

                // Points with combo multiplier
                const points = 10 * state.consecutiveFalls;
                state.score += points;
                if (state.score > state.highScore) {
                  state.highScore = state.score;
                  saveHighScore(state.highScore);
                }

                sound.playPass(state.consecutiveFalls);

                // Activate Super Smash when passing 3 or more floors consecutively!
                if (state.consecutiveFalls >= 3 && !state.isSuperSmash) {
                  state.isSuperSmash = true;
                  state.ballMat.color.setHex(theme.fire);
                  state.ballMat.emissive.setHex(theme.fire);
                  state.ballMat.emissiveIntensity = 0.8;
                  state.ballGlow.intensity = 2.5;
                  sound.playSuperSmashReady();
                }

                onStatsUpdate({
                  score: state.score,
                  highScore: state.highScore,
                  currentFloor: i,
                  totalFloors: TOTAL_FLOORS,
                  combo: state.consecutiveFalls,
                  isSuperSmash: state.isSuperSmash,
                  status: 'playing',
                });
              }
            } else if (state.isSuperSmash) {
              // SUPER SMASH BREAKTHROUGH! Smashes right through ANY sector (safe or deadly)!
              floor.shattered = true;
              // Remove meshes from towerGroup
              floor.meshes.forEach((mesh) => state.towerGroup.remove(mesh));
              floor.meshes = [];
              state.towerGroup.remove(floor.splatsGroup);

              // Explosion particles & sound
              spawnFloorShatter(floor, state.scene, state.shatterParticles);
              state.cameraShake = 0.35;

              // Bonus score
              state.score += 60;
              if (state.score > state.highScore) {
                state.highScore = state.score;
                saveHighScore(state.highScore);
              }

              // After smashing, give an energetic bounce and reset super smash mode
              state.ball.position.y = topSurface + BALL_RADIUS;
              state.ballVelocityY = SMASH_BOUNCE_FORCE;
              state.ball.scale.set(1.45, 0.45, 1.45);

              // Reset super smash aura
              state.isSuperSmash = false;
              state.consecutiveFalls = 0;
              state.ballMat.color.setHex(theme.ball);
              state.ballMat.emissive.setHex(0x000000);
              state.ballMat.emissiveIntensity = 0.2;
              state.ballGlow.intensity = 0;

              onStatsUpdate({
                score: state.score,
                highScore: state.highScore,
                currentFloor: i,
                totalFloors: TOTAL_FLOORS,
                combo: 0,
                isSuperSmash: false,
                status: 'playing',
              });

              break;
            } else if (sectorType === 1) {
              // SAFE PLATFORM BOUNCE!
              state.ball.position.y = topSurface + BALL_RADIUS;
              state.ballVelocityY = BOUNCE_FORCE;

              // Squash animation
              state.ball.scale.set(1.35, 0.55, 1.35);

              // Paint Splat on platform surface
              createPaintSplat(floor.y, state.towerGroup, theme.ball);

              // Reset combo streak
              state.consecutiveFalls = 0;
              state.isSuperSmash = false;
              state.ballMat.color.setHex(theme.ball);
              state.ballMat.emissive.setHex(0x000000);
              state.ballMat.emissiveIntensity = 0.2;
              state.ballGlow.intensity = 0;

              sound.playBounce();

              onStatsUpdate({
                score: state.score,
                highScore: state.highScore,
                currentFloor: i,
                totalFloors: TOTAL_FLOORS,
                combo: 0,
                isSuperSmash: false,
                status: 'playing',
              });

              break;
            } else if (sectorType === 2) {
              // DEADLY SECTOR: GAME OVER!
              state.isGameOver = true;
              state.ball.scale.set(1.6, 0.3, 1.6);
              state.ballMat.color.setHex(theme.deadly);
              state.cameraShake = 0.4;
              sound.playGameOver();

              onStatsUpdate({
                score: state.score,
                highScore: state.highScore,
                currentFloor: i,
                totalFloors: TOTAL_FLOORS,
                combo: 0,
                isSuperSmash: false,
                status: 'gameover',
              });

              break;
            } else if (sectorType === 3) {
              // GOAL SECTOR: VICTORY!
              state.isGameOver = true;
              state.ball.position.y = topSurface + BALL_RADIUS;
              state.ballVelocityY = BOUNCE_FORCE * 0.7;
              state.ball.scale.set(1.4, 0.6, 1.4);
              sound.playVictory();

              // Big bonus for completion
              state.score += 200;
              if (state.score > state.highScore) {
                state.highScore = state.score;
                saveHighScore(state.highScore);
              }

              onStatsUpdate({
                score: state.score,
                highScore: state.highScore,
                currentFloor: TOTAL_FLOORS,
                totalFloors: TOTAL_FLOORS,
                combo: 0,
                isSuperSmash: false,
                status: 'victory',
              });

              break;
            }
          }
        }
      }

      // 6. Camera Follow & Shake
      const targetCamY = state.ball.position.y + 2.6;
      if (state.camera.position.y > targetCamY) {
        state.camera.position.y += (targetCamY - state.camera.position.y) * 0.12;
      }

      let shakeX = 0;
      let shakeY = 0;
      if (state.cameraShake > 0) {
        shakeX = (Math.random() - 0.5) * state.cameraShake;
        shakeY = (Math.random() - 0.5) * state.cameraShake;
        state.cameraShake = Math.max(0, state.cameraShake - dt * 1.5);
      }

      state.camera.position.x = shakeX;
      state.camera.lookAt(0, state.camera.position.y - 2.6 + shakeY, 0);

      // 7. Render
      state.renderer.render(state.scene, state.camera);
    };

    state.animFrameId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(state.animFrameId);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
      if (container) {
        container.innerHTML = '';
      }
    };
  }, [theme, onStatsUpdate, buildWorld, createPaintSplat, spawnFloorShatter, onRestart]);

  // Expose restart trigger
  useEffect(() => {
    if (gameStatus === 'playing' && threeRefs.current?.isGameOver) {
      resetGame();
    }
  }, [gameStatus, resetGame]);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing touch-none select-none overflow-hidden"
    />
  );
}
