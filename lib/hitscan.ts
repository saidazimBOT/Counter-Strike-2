import * as THREE from "three";
import { raycastMap, type RayBoxHit } from "./mapData";
import type { RuntimeActor } from "./runtime";
import type { Team } from "./weapons";

export interface HitscanResult {
  endPoint: THREE.Vector3;
  wallHit: { point: THREE.Vector3; normal: THREE.Vector3 } | null;
  actorHit: {
    actorId: string;
    hitbox: "head" | "body";
    distance: number;
    point: THREE.Vector3;
  } | null;
}

const _headCenter = new THREE.Vector3();
const _mapHit: RayBoxHit = {
  distance: 0,
  point: new THREE.Vector3(),
  normal: new THREE.Vector3(),
  box: {
    id: "",
    minX: 0,
    maxX: 0,
    minY: 0,
    maxY: 0,
    minZ: 0,
    maxZ: 0,
    material: "sandstone",
    color: "",
  },
};

const _endPoint = new THREE.Vector3();
const _wallPoint = new THREE.Vector3();
const _wallNormal = new THREE.Vector3();
const _actorPoint = new THREE.Vector3();
const _wallHitObj = { point: _wallPoint, normal: _wallNormal };
const _actorHitObj: NonNullable<HitscanResult["actorHit"]> = {
  actorId: "",
  hitbox: "body",
  distance: 0,
  point: _actorPoint,
};
const _hitscanResult: HitscanResult = {
  endPoint: _endPoint,
  wallHit: null,
  actorHit: null,
};

function intersectRaySphere(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  center: THREE.Vector3,
  radius: number
): number | null {
  const ocX = origin.x - center.x;
  const ocY = origin.y - center.y;
  const ocZ = origin.z - center.z;
  const b = ocX * dir.x + ocY * dir.y + ocZ * dir.z;
  const c = ocX * ocX + ocY * ocY + ocZ * ocZ - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : null;
}

function intersectRayBox(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number
): number | null {
  const invX = Math.abs(dir.x) > 1e-8 ? 1 / dir.x : 1e8;
  const invY = Math.abs(dir.y) > 1e-8 ? 1 / dir.y : 1e8;
  const invZ = Math.abs(dir.z) > 1e-8 ? 1 / dir.z : 1e8;

  const tx1 = (minX - origin.x) * invX;
  const tx2 = (maxX - origin.x) * invX;
  const ty1 = (minY - origin.y) * invY;
  const ty2 = (maxY - origin.y) * invY;
  const tz1 = (minZ - origin.z) * invZ;
  const tz2 = (maxZ - origin.z) * invZ;

  const tEnter = Math.max(
    tx1 < tx2 ? tx1 : tx2,
    ty1 < ty2 ? ty1 : ty2,
    tz1 < tz2 ? tz1 : tz2
  );
  const tExit = Math.min(
    tx1 > tx2 ? tx1 : tx2,
    ty1 > ty2 ? ty1 : ty2,
    tz1 > tz2 ? tz1 : tz2
  );

  if (tExit >= Math.max(0, tEnter) && tEnter >= 0) {
    return tEnter;
  }
  return null;
}

/**
 * Zero-GC hitscan raycast against all map boxes AND live RuntimeActor head/body hitboxes.
 * Note: returned `HitscanResult` uses shared scratch vectors — read its coordinates immediately.
 */
export function fireWeaponRaycast(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  maxRange: number,
  shooterId: string,
  shooterTeam: Team,
  actors: Map<string, RuntimeActor>
): HitscanResult {
  const mapHit = raycastMap(origin, dir, maxRange, _mapHit);
  let closestDist = mapHit ? mapHit.distance : maxRange;

  let hitActorId = "";
  let hitPart: "head" | "body" = "body";
  let hasActorHit = false;

  actors.forEach((actor) => {
    if (!actor.alive || actor.id === shooterId || actor.team === shooterTeam) return;

    const crouchOffset = actor.isCrouching ? 0.39 : 0;
    const baseX = actor.position.x;
    const baseY = actor.position.y;
    const baseZ = actor.position.z;

    // Head sphere hitbox (4x headshot damage)
    _headCenter.set(baseX, baseY + 1.54 - crouchOffset, baseZ);
    const tHead = intersectRaySphere(origin, dir, _headCenter, 0.22);
    if (tHead !== null && tHead < closestDist) {
      closestDist = tHead;
      hitActorId = actor.id;
      hitPart = "head";
      hasActorHit = true;
      return;
    }

    // Body + legs AABB hitbox
    const tBody = intersectRayBox(
      origin,
      dir,
      baseX - 0.34,
      baseX + 0.34,
      baseY,
      baseY + 1.36 - crouchOffset,
      baseZ - 0.34,
      baseZ + 0.34
    );
    if (tBody !== null && tBody < closestDist) {
      closestDist = tBody;
      hitActorId = actor.id;
      hitPart = "body";
      hasActorHit = true;
    }
  });

  if (hasActorHit) {
    _actorPoint.copy(origin).addScaledVector(dir, closestDist);
    _endPoint.copy(_actorPoint);
    _actorHitObj.actorId = hitActorId;
    _actorHitObj.hitbox = hitPart;
    _actorHitObj.distance = closestDist;
    _hitscanResult.actorHit = _actorHitObj;
    _hitscanResult.wallHit = null;
    return _hitscanResult;
  }

  if (mapHit) {
    _wallPoint.copy(mapHit.point);
    _wallNormal.copy(mapHit.normal);
    _endPoint.copy(mapHit.point);
    _hitscanResult.wallHit = _wallHitObj;
    _hitscanResult.actorHit = null;
    return _hitscanResult;
  }

  _endPoint.copy(origin).addScaledVector(dir, maxRange);
  _hitscanResult.wallHit = null;
  _hitscanResult.actorHit = null;
  return _hitscanResult;
}

/**
 * Checks if crosshair ray currently hovers over an alive enemy within 90m.
 */
export function raycastHoveredEnemy(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  shooterId: string,
  shooterTeam: Team,
  actors: Map<string, RuntimeActor>
): RuntimeActor | null {
  const res = fireWeaponRaycast(origin, dir, 90, shooterId, shooterTeam, actors);
  if (!res.actorHit) return null;
  return actors.get(res.actorHit.actorId) ?? null;
}
