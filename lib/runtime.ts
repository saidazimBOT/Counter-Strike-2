import * as THREE from "three";
import type { Team, WeaponId, WeaponSlot } from "./weapons";

export interface RuntimeActor {
  id: string;
  name: string;
  team: Team;
  isBot: boolean;
  isLocal: boolean;
  alive: boolean;
  hp: number;
  armor: number;
  hasHelmet: boolean;
  hasDefuseKit: boolean;
  hasC4: boolean;
  weaponId: WeaponId;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  pitch: number;
  isCrouching: boolean;
  lastShotAt: number;
  lastHitAt: number;
  reloadingUntil: number;
  spottedUntil: number;
}

export interface PooledTracer {
  active: boolean;
  start: THREE.Vector3;
  end: THREE.Vector3;
  createdAt: number;
}

export interface PooledDecal {
  active: boolean;
  position: THREE.Vector3;
  normal: THREE.Vector3;
  createdAt: number;
}

export interface PooledBurst {
  active: boolean;
  position: THREE.Vector3;
  normal: THREE.Vector3;
  isBlood: boolean;
  createdAt: number;
}

export interface PooledExplosion {
  active: boolean;
  position: THREE.Vector3;
  scale: number;
  createdAt: number;
}

export interface SimThrowable {
  active: boolean;
  id: string;
  type: "Hand_grenade" | "Molotov";
  ownerId: string;
  ownerTeam: Team;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  fuseLeft: number;
}

export interface SimFireZone {
  active: boolean;
  id: string;
  ownerId: string;
  ownerTeam: Team;
  position: THREE.Vector3;
  timeLeft: number;
}

export const MAX_TRACERS = 20;
export const MAX_DECALS = 25;
export const MAX_BURSTS = 20;
export const MAX_EXPLOSIONS = 6;
export const MAX_THROWABLE_POOL = 8;
export const MAX_FIREZONE_POOL = 6;

function createTracers(): PooledTracer[] {
  return Array.from({ length: MAX_TRACERS }, () => ({
    active: false,
    start: new THREE.Vector3(),
    end: new THREE.Vector3(),
    createdAt: 0,
  }));
}

function createDecals(): PooledDecal[] {
  return Array.from({ length: MAX_DECALS }, () => ({
    active: false,
    position: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
    createdAt: 0,
  }));
}

function createBursts(): PooledBurst[] {
  return Array.from({ length: MAX_BURSTS }, () => ({
    active: false,
    position: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
    isBlood: false,
    createdAt: 0,
  }));
}

function createExplosions(): PooledExplosion[] {
  return Array.from({ length: MAX_EXPLOSIONS }, () => ({
    active: false,
    position: new THREE.Vector3(),
    scale: 1,
    createdAt: 0,
  }));
}

function createThrowables(): SimThrowable[] {
  return Array.from({ length: MAX_THROWABLE_POOL }, () => ({
    active: false,
    id: "",
    type: "Hand_grenade",
    ownerId: "",
    ownerTeam: "T",
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    fuseLeft: 0,
  }));
}

function createFireZones(): SimFireZone[] {
  return Array.from({ length: MAX_FIREZONE_POOL }, () => ({
    active: false,
    id: "",
    ownerId: "",
    ownerTeam: "T",
    position: new THREE.Vector3(),
    timeLeft: 0,
  }));
}

/**
 * Pure TypeScript 60+ FPS mutable engine state.
 * Never triggers React re-renders inside useFrame.
 */
export const runtimeState = {
  // Local player physics & camera
  playerPos: new THREE.Vector3(0, 0, 39),
  playerVel: new THREE.Vector3(0, 0, 0),
  yaw: 0,
  pitch: 0,
  grounded: true,
  crouching: false,
  walking: false,
  aiming: false,
  adsFactor: 0,
  eyeHeight: 1.7,
  moveSpeed: 0,
  recoilPitch: 0,
  recoilYaw: 0,
  shotKick: 0,
  shotIndex: 0,
  lastShotTime: 0,
  muzzleFlashUntil: 0,
  pistolAnimProgress: 0,
  equipAnimProgress: 1,
  reloadProgress: 0,
  reloadElapsed: 0,
  lobbyAgentYaw: 0,
  lastFootstepTime: 0,
  plantingHoldTime: 0,
  defusingHoldTime: 0,
  cameraShakeIntensity: 0,
  lastWeaponSlot: 2 as WeaponSlot,
  damageFlash: 0,
  hitmarkerUntil: 0,
  hitmarkerHeadshot: false,

  // High-frequency timers synced to Zustand only on integer second change
  roundTimeLeft: 115,
  buyTimeLeft: 8,
  c4Timer: 40,
  lastSyncedRoundSec: -1,
  lastSyncedBuySec: -1,
  lastSyncedC4Sec: -1,

  // PC & Mobile Inputs
  keys: new Set<string>(),
  mouseDownLeft: false,
  mouseDownRight: false,
  semiAutoLocked: false,
  burstRemaining: 0,
  nextBurstShotAt: 0,
  pointerLockActivatedAt: 0,
  mobileMoveX: 0,
  mobileMoveY: 0,
  mobileShoot: false,
  mobileJump: false,
  mobilePlantDefuse: false,
  lastNetSend: 0,

  // Live actors map mutated in-place (zero React churn)
  actors: new Map<string, RuntimeActor>(),

  // Pooled effects (fixed ring buffers — zero GC)
  tracers: createTracers(),
  tracerCursor: 0,
  decals: createDecals(),
  decalCursor: 0,
  decalsDirty: true,
  bursts: createBursts(),
  burstCursor: 0,
  explosions: createExplosions(),
  explosionCursor: 0,

  // Pooled throwables & fire zones (zero allocations inside useFrame)
  throwables: createThrowables(),
  throwableCursor: 0,
  fireZones: createFireZones(),
  fireZoneCursor: 0,

  // Imperative DOM callbacks registered by Hud.tsx (zero React state churn)
  hudCallbacks: {
    setCrosshairGap: null as ((gapPx: number) => void) | null,
    setFps: null as ((fps: number) => void) | null,
    setDamageFlash: null as ((opacity: number) => void) | null,
    setHitmarker: null as ((active: boolean, headshot: boolean) => void) | null,
    setActionProgress: null as ((kind: "reload" | "plant" | "defuse" | null, p: number) => void) | null,
  },
};

export function spawnTracer(
  sx: number,
  sy: number,
  sz: number,
  ex: number,
  ey: number,
  ez: number
) {
  const slot = runtimeState.tracers[runtimeState.tracerCursor];
  runtimeState.tracerCursor = (runtimeState.tracerCursor + 1) % MAX_TRACERS;
  slot.active = true;
  slot.start.set(sx, sy, sz);
  slot.end.set(ex, ey, ez);
  slot.createdAt = performance.now();
}

export function spawnDecal(
  px: number,
  py: number,
  pz: number,
  nx: number,
  ny: number,
  nz: number
) {
  const slot = runtimeState.decals[runtimeState.decalCursor];
  runtimeState.decalCursor = (runtimeState.decalCursor + 1) % MAX_DECALS;
  slot.active = true;
  slot.position.set(px, py, pz);
  slot.normal.set(nx, ny, nz).normalize();
  slot.createdAt = performance.now();
  runtimeState.decalsDirty = true;
}

export function spawnBurst(
  px: number,
  py: number,
  pz: number,
  nx: number,
  ny: number,
  nz: number,
  isBlood = false
) {
  const slot = runtimeState.bursts[runtimeState.burstCursor];
  runtimeState.burstCursor = (runtimeState.burstCursor + 1) % MAX_BURSTS;
  slot.active = true;
  slot.position.set(px, py, pz);
  slot.normal.set(nx, ny, nz).normalize();
  slot.isBlood = isBlood;
  slot.createdAt = performance.now();
}

export function spawnExplosion(px: number, py: number, pz: number, scale = 1) {
  const slot = runtimeState.explosions[runtimeState.explosionCursor];
  runtimeState.explosionCursor = (runtimeState.explosionCursor + 1) % MAX_EXPLOSIONS;
  slot.active = true;
  slot.position.set(px, py, pz);
  slot.scale = scale;
  slot.createdAt = performance.now();
}

export function spawnThrowable(
  id: string,
  type: "Hand_grenade" | "Molotov",
  ownerId: string,
  ownerTeam: Team,
  px: number,
  py: number,
  pz: number,
  vx: number,
  vy: number,
  vz: number,
  fuseLeft: number
) {
  const slot = runtimeState.throwables[runtimeState.throwableCursor];
  runtimeState.throwableCursor = (runtimeState.throwableCursor + 1) % MAX_THROWABLE_POOL;
  slot.active = true;
  slot.id = id;
  slot.type = type;
  slot.ownerId = ownerId;
  slot.ownerTeam = ownerTeam;
  slot.position.set(px, py, pz);
  slot.velocity.set(vx, vy, vz);
  slot.fuseLeft = fuseLeft;
}

export function spawnFireZone(
  id: string,
  ownerId: string,
  ownerTeam: Team,
  px: number,
  py: number,
  pz: number,
  timeLeft = 7.0
) {
  const slot = runtimeState.fireZones[runtimeState.fireZoneCursor];
  runtimeState.fireZoneCursor = (runtimeState.fireZoneCursor + 1) % MAX_FIREZONE_POOL;
  slot.active = true;
  slot.id = id;
  slot.ownerId = ownerId;
  slot.ownerTeam = ownerTeam;
  slot.position.set(px, py, pz);
  slot.timeLeft = timeLeft;
}

export function resetEffectsAndThrowables() {
  for (const t of runtimeState.tracers) t.active = false;
  for (const d of runtimeState.decals) d.active = false;
  for (const b of runtimeState.bursts) b.active = false;
  for (const e of runtimeState.explosions) e.active = false;
  for (const th of runtimeState.throwables) th.active = false;
  for (const fz of runtimeState.fireZones) fz.active = false;
  runtimeState.decalsDirty = true;
}

/**
 * Force-stops every weapon firing, burst, semi-auto lock, and ADS input state.
 * Optionally clears movement/interact keys on focus loss, pointer unlock, or menu transitions.
 */
export function stopAllFiring(clearMovement = false) {
  runtimeState.mouseDownLeft = false;
  runtimeState.mouseDownRight = false;
  runtimeState.mobileShoot = false;
  runtimeState.aiming = false;
  runtimeState.semiAutoLocked = false;
  runtimeState.burstRemaining = 0;
  runtimeState.nextBurstShotAt = 0;
  if (clearMovement) {
    runtimeState.keys.clear();
    runtimeState.mobileMoveX = 0;
    runtimeState.mobileMoveY = 0;
    runtimeState.mobileJump = false;
    runtimeState.mobilePlantDefuse = false;
  }
}

export function safeRequestPointerLock(el: Element | null | undefined) {
  if (!el || typeof el.requestPointerLock !== "function") return;
  try {
    const maybePromise = el.requestPointerLock() as unknown;
    if (
      maybePromise &&
      typeof (maybePromise as Promise<void>).catch === "function"
    ) {
      (maybePromise as Promise<void>).catch(() => {});
    }
  } catch {
    // Ignore browser SecurityError / WrongDocumentError on rapid Esc/click transitions
  }
}

export function safeExitPointerLock() {
  if (typeof document === "undefined" || !document.pointerLockElement) return;
  try {
    document.exitPointerLock?.();
  } catch {
    // ignore
  }
}
