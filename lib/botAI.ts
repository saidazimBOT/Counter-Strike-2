import * as THREE from "three";
import {
  findWaypointPath,
  getNearestWaypoint,
  hasLineOfSight,
  isPointInPlantZone,
  MAP_HALF_SIZE,
  PLANT_ZONES,
  resolvePlayerCollision,
  WAYPOINT_MAP,
} from "./mapData";
import { calculateDamage, WEAPON_CONFIG, type WeaponId } from "./weapons";
import { fireWeaponRaycast } from "./hitscan";
import { soundEngine } from "./sound";
import {
  runtimeState,
  spawnBurst,
  spawnDecal,
  spawnTracer,
  type RuntimeActor,
} from "./runtime";
import { useGameStore, type ActorState, type BotDifficulty } from "@/store/gameStore";

interface BotBrain {
  path: string[];
  pathIndex: number;
  goalId: string;
  lastShotAt: number;
  reactionDelayLeft: number;
  targetEnemyId: string | null;
  nextLosScanAt: number;
  strafeDir: number;
  strafeSwapAt: number;
  coverTimer: number;
  plantTime: number;
  defuseTime: number;
  boughtForRound: number;
  magAmmo: number;
  reloadingUntil: number;
  lastPos: THREE.Vector3;
  stuckTimer: number;
}

const botBrains = new Map<string, BotBrain>();
let roundSitePlan: "A" | "B" = "A";
let lastSeenRound = 0;

// Pre-allocated scratch vectors (zero GC in 60Hz loop)
const _botEye = new THREE.Vector3();
const _enemyEye = new THREE.Vector3();
const _aimPoint = new THREE.Vector3();
const _aimDir = new THREE.Vector3();
const _shotDir = new THREE.Vector3();
const _strafeVel = new THREE.Vector3();
const _toWp = new THREE.Vector3();
const _moveVel = new THREE.Vector3();
const _zeroVel = new THREE.Vector3();

export function resetBotBrains() {
  botBrains.clear();
  lastSeenRound = 0;
}

function getDifficultyParams(diff: BotDifficulty) {
  switch (diff) {
    case "easy":
      return {
        reaction: 0.55,
        spread: 0.11,
        fireRateScale: 0.5,
        headChance: 0.06,
        moveSpeed: 3.6,
        strafeSpeed: 1.5,
      };
    case "hard":
      return {
        reaction: 0.13,
        spread: 0.02,
        fireRateScale: 0.96,
        headChance: 0.36,
        moveSpeed: 5.55,
        strafeSpeed: 2.75,
      };
    case "medium":
    default:
      return {
        reaction: 0.28,
        spread: 0.05,
        fireRateScale: 0.78,
        headChance: 0.18,
        moveSpeed: 4.65,
        strafeSpeed: 2.15,
      };
  }
}

function assignBotGoal(actor: RuntimeActor, c4Planted: boolean, c4Site: "A" | "B" | null): string {
  if (actor.team === "CT") {
    if (c4Planted && c4Site) {
      return c4Site === "A" ? "a_site_plant" : "b_site_plant";
    }
    const ctPosts = ["a_site_plant", "a_long_mid", "cat_north", "mid_doors", "b_site_plant"];
    const idx =
      Math.abs(actor.id.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0)) % ctPosts.length;
    return ctPosts[idx];
  } else {
    if (c4Planted && c4Site) {
      return c4Site === "A" ? "a_site_plant" : "b_site_plant";
    }
    if (actor.hasC4) {
      return roundSitePlan === "A" ? "a_site_plant" : "b_site_plant";
    }
    const tPosts =
      roundSitePlan === "A"
        ? ["a_long_mid", "cat_north", "a_site_ramp", "a_site_plant"]
        : ["b_tun_exit", "b_site_plant", "mid_center"];
    const idx =
      Math.abs(actor.id.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0)) % tPosts.length;
    return tPosts[idx];
  }
}

function botBuyGear(actor: ActorState): ActorState {
  let money = actor.money;
  let weaponId: WeaponId = actor.weaponId;
  let armor = actor.armor;
  let hasHelmet = actor.hasHelmet;
  let hasDefuseKit = actor.hasDefuseKit;

  if (actor.team === "T") {
    if (money >= 4750 && Math.random() < 0.18) {
      weaponId = "Sniper_1";
      money -= 4750;
    } else if (money >= 3700) {
      weaponId = "AssaultRifle_01";
      money -= 2700;
      armor = 100;
      hasHelmet = true;
      money -= 1000;
    } else if (money >= 2700) {
      weaponId = "AssaultRifle_01";
      money -= 2700;
    } else if (money >= 2050) {
      weaponId = "AssaultRifle2_1";
      money -= 2050;
    } else if (money >= 1250) {
      weaponId = Math.random() > 0.5 ? "SMG_1" : "Shotgun_3";
      money -= weaponId === "SMG_1" ? 1250 : 1050;
    } else if (money >= 700 && weaponId === "ModularPistol") {
      weaponId = "Pistol_1";
      money -= 700;
    }
  } else {
    if (money >= 4750 && Math.random() < 0.18) {
      weaponId = "Sniper_1";
      money -= 4750;
    } else if (money >= 4100) {
      weaponId = "AssaultRifle_02";
      money -= 3100;
      armor = 100;
      hasHelmet = true;
      money -= 1000;
    } else if (money >= 3100) {
      weaponId = "AssaultRifle_02";
      money -= 3100;
    } else if (money >= 2550) {
      weaponId = "AssaultRifle_03";
      money -= 2550;
    } else if (money >= 1750) {
      weaponId = "SMG_2";
      money -= 1750;
    } else if (money >= 1050) {
      weaponId = "Shotgun_3";
      money -= 1050;
    } else if (money >= 700 && weaponId === "ModularPistol") {
      weaponId = "Pistol_1";
      money -= 700;
    }
    if (!hasDefuseKit && money >= 400) {
      hasDefuseKit = true;
      money -= 400;
    }
  }

  return { ...actor, money, weaponId, armor, hasHelmet, hasDefuseKit };
}

export function stepBotsAI(rawDt: number, elapsed: number) {
  const dt = Number.isFinite(rawDt) ? Math.min(Math.max(rawDt, 0), 0.05) : 0.016;
  const store = useGameStore.getState();
  if (store.mode !== "bots" || store.screen !== "playing") return;
  if (store.phase === "round_end" || store.phase === "match_end") return;

  if (store.round !== lastSeenRound) {
    lastSeenRound = store.round;
    roundSitePlan = Math.random() > 0.5 ? "A" : "B";
    botBrains.clear();
  }

  const diffParams = getDifficultyParams(store.difficulty);
  const nowMs = performance.now();
  let buyUpdates: Record<string, ActorState> | null = null;
  let botIdx = 0;

  runtimeState.actors.forEach((actor) => {
    if (!actor || !actor.isBot || !actor.alive) return;
    if (
      !Number.isFinite(actor.position.x) ||
      !Number.isFinite(actor.position.y) ||
      !Number.isFinite(actor.position.z)
    ) {
      actor.position.set(0, 0, actor.team === "T" ? 39 : -39);
    }
    botIdx += 1;

    let brain = botBrains.get(actor.id);
    if (!brain) {
      const startWp = getNearestWaypoint(actor.position);
      const goalId = assignBotGoal(actor, store.c4Planted, store.c4Site);
      brain = {
        path: findWaypointPath(startWp.id, goalId),
        pathIndex: 0,
        goalId,
        lastShotAt: 0,
        reactionDelayLeft: diffParams.reaction,
        targetEnemyId: null,
        // Stagger initial LOS scan across bots so they never all raycast on the same frame
        nextLosScanAt: elapsed + (botIdx % 5) * 0.04,
        strafeDir: Math.random() > 0.5 ? 1 : -1,
        strafeSwapAt: elapsed + 1.5,
        coverTimer: 0,
        plantTime: 0,
        defuseTime: 0,
        boughtForRound: 0,
        magAmmo: WEAPON_CONFIG[actor.weaponId]?.magazineSize ?? 15,
        reloadingUntil: 0,
        lastPos: actor.position.clone(),
        stuckTimer: 0,
      };
      botBrains.set(actor.id, brain);
    }

    // Buy phase shopping (once per round)
    if (store.phase === "buy") {
      if (brain.boughtForRound !== store.round) {
        brain.boughtForRound = store.round;
        const storeActor = store.actors[actor.id];
        if (storeActor) {
          const bought = botBuyGear(storeActor);
          actor.weaponId = bought.weaponId;
          actor.armor = bought.armor;
          actor.hasHelmet = bought.hasHelmet;
          actor.hasDefuseKit = bought.hasDefuseKit;
          brain.magAmmo = WEAPON_CONFIG[bought.weaponId]?.magazineSize ?? 15;
          if (!buyUpdates) buyUpdates = { ...store.actors };
          buyUpdates[actor.id] = bought;
        }
      }
      return;
    }

    _botEye.set(
      actor.position.x,
      actor.position.y + (actor.isCrouching ? 1.15 : 1.55),
      actor.position.z
    );

    // Pick up dropped C4 if T bot & nobody carrying
    if (actor.team === "T" && !store.c4Planted && store.c4DroppedPos) {
      let someoneCarrying = false;
      runtimeState.actors.forEach((other) => {
        if (other.alive && other.hasC4) someoneCarrying = true;
      });
      if (!someoneCarrying) {
        const d = Math.hypot(
          actor.position.x - store.c4DroppedPos[0],
          actor.position.z - store.c4DroppedPos[2]
        );
        if (d < 1.8) {
          actor.hasC4 = true;
          const storeActor = store.actors[actor.id];
          if (storeActor) {
            useGameStore.setState({
              c4DroppedPos: null,
              actors: { ...store.actors, [actor.id]: { ...storeActor, hasC4: true } },
            });
          } else {
            useGameStore.setState({ c4DroppedPos: null });
          }
        }
      }
    }

    // Throttled 200ms AI line-of-sight scan (zero lag)
    if (elapsed >= brain.nextLosScanAt) {
      brain.nextLosScanAt = elapsed + 0.2;
      let visibleEnemy: RuntimeActor | null = null;
      let visibleDist = 75;

      runtimeState.actors.forEach((other) => {
        if (!other.alive || other.team === actor.team) return;
        _enemyEye.set(
          other.position.x,
          other.position.y + (other.isCrouching ? 1.15 : 1.54),
          other.position.z
        );
        const dist = _botEye.distanceTo(_enemyEye);
        if (dist < visibleDist && hasLineOfSight(_botEye, _enemyEye)) {
          visibleDist = dist;
          visibleEnemy = other;
        }
      });

      if (visibleEnemy) {
        const ve = visibleEnemy as RuntimeActor;
        if (brain.targetEnemyId !== ve.id) {
          brain.targetEnemyId = ve.id;
          brain.reactionDelayLeft = diffParams.reaction;
        }
        ve.spottedUntil = Math.max(ve.spottedUntil, nowMs + 2000);
      } else {
        brain.targetEnemyId = null;
      }
    }

    // Check if tracked target is still alive
    const targetEnemy = brain.targetEnemyId
      ? runtimeState.actors.get(brain.targetEnemyId) ?? null
      : null;

    if (targetEnemy && targetEnemy.alive) {
      const dx = targetEnemy.position.x - actor.position.x;
      const dz = targetEnemy.position.z - actor.position.z;
      const dist = Math.hypot(dx, dz);
      const aimY = targetEnemy.position.y + (targetEnemy.isCrouching ? 1.05 : 1.38);
      const targetYaw = Math.atan2(-dx, -dz);
      const targetPitch = Math.atan2(aimY - _botEye.y, Math.max(0.1, dist));

      let yawDiff = targetYaw - actor.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      actor.yaw += yawDiff * Math.min(1, dt * 10);
      actor.pitch = targetPitch;

      // Tactical strafing & occasional crouch-peek
      if (elapsed > brain.strafeSwapAt) {
        brain.strafeDir *= -1;
        brain.strafeSwapAt = elapsed + 0.9 + Math.random() * 1.1;
      }
      actor.isCrouching = dist < 20 && store.difficulty === "hard" && (Math.floor(elapsed) % 3 === 0);

      const strafeSpeed = actor.isCrouching ? diffParams.strafeSpeed * 0.52 : diffParams.strafeSpeed;
      _strafeVel.set(
        Math.cos(actor.yaw) * brain.strafeDir * strafeSpeed,
        0,
        -Math.sin(actor.yaw) * brain.strafeDir * strafeSpeed
      );
      actor.position.addScaledVector(_strafeVel, dt);
      _zeroVel.set(0, 0, 0);
      resolvePlayerCollision(actor.position, _zeroVel);

      brain.reactionDelayLeft = Math.max(0, brain.reactionDelayLeft - dt);
      const weaponDef = WEAPON_CONFIG[actor.weaponId] ?? WEAPON_CONFIG.ModularPistol;
      const fireInterval = 1 / (weaponDef.fireRate * diffParams.fireRateScale);

      if (
        brain.reactionDelayLeft <= 0 &&
        nowMs > brain.reloadingUntil &&
        elapsed - brain.lastShotAt >= fireInterval
      ) {
        if (brain.magAmmo <= 0) {
          const reloadDurationMs = Math.max(1200, weaponDef.reloadTime * 1000);
          brain.reloadingUntil = nowMs + reloadDurationMs;
          actor.reloadingUntil = brain.reloadingUntil;
          brain.magAmmo = weaponDef.magazineSize;
        } else {
          brain.lastShotAt = elapsed;
          actor.lastShotAt = nowMs;
          brain.magAmmo -= 1;

          const aimAtHead = Math.random() < diffParams.headChance;
          _aimPoint.set(
            targetEnemy.position.x,
            targetEnemy.position.y +
              (aimAtHead ? 1.54 : 1.12) -
              (targetEnemy.isCrouching ? 0.36 : 0),
            targetEnemy.position.z
          );
          _aimDir.subVectors(_aimPoint, _botEye).normalize();
          const pellets = weaponDef.pellets;

          for (let p = 0; p < pellets; p++) {
            const spread = diffParams.spread + (pellets > 1 ? 0.04 : 0);
            _shotDir
              .copy(_aimDir)
              .set(
                _aimDir.x + (Math.random() - 0.5) * spread,
                _aimDir.y + (Math.random() - 0.5) * spread,
                _aimDir.z + (Math.random() - 0.5) * spread
              )
              .normalize();

            const res = fireWeaponRaycast(
              _botEye,
              _shotDir,
              weaponDef.range,
              actor.id,
              actor.team,
              runtimeState.actors
            );

            spawnTracer(
              _botEye.x,
              _botEye.y - 0.08,
              _botEye.z,
              res.endPoint.x,
              res.endPoint.y,
              res.endPoint.z
            );

            if (res.wallHit) {
              spawnDecal(
                res.wallHit.point.x,
                res.wallHit.point.y,
                res.wallHit.point.z,
                res.wallHit.normal.x,
                res.wallHit.normal.y,
                res.wallHit.normal.z
              );
              spawnBurst(
                res.wallHit.point.x,
                res.wallHit.point.y,
                res.wallHit.point.z,
                res.wallHit.normal.x,
                res.wallHit.normal.y,
                res.wallHit.normal.z,
                false
              );
            } else if (res.actorHit) {
              const hitTarget = runtimeState.actors.get(res.actorHit.actorId);
              if (hitTarget && hitTarget.alive) {
                spawnBurst(
                  res.actorHit.point.x,
                  res.actorHit.point.y,
                  res.actorHit.point.z,
                  -_shotDir.x,
                  0.2,
                  -_shotDir.z,
                  true
                );
                const { hpDamage, armorDamage } = calculateDamage(
                  weaponDef,
                  res.actorHit.hitbox,
                  hitTarget.armor,
                  hitTarget.hasHelmet,
                  res.actorHit.distance
                );
                useGameStore
                  .getState()
                  .applyDamage(
                    hitTarget.id,
                    actor.id,
                    hpDamage,
                    armorDamage,
                    weaponDef.id,
                    res.actorHit.hitbox === "head"
                  );
                if (hitTarget.id === store.localId) {
                  runtimeState.cameraShakeIntensity = Math.min(
                    0.6,
                    runtimeState.cameraShakeIntensity + 0.2
                  );
                }
              }
            }
          }

          const distToPlayer = actor.position.distanceTo(runtimeState.playerPos);
          const att = Math.max(0.05, 1 - distToPlayer / 55);
          soundEngine.playGunshot(weaponDef.id, att);
        }
      }
      return;
    }

    actor.isCrouching = false;

    // Check C4 planting for T carrier inside plant site
    if (actor.team === "T" && actor.hasC4 && !store.c4Planted) {
      const site = isPointInPlantZone(actor.position.x, actor.position.z);
      if (site) {
        brain.plantTime += dt;
        if (Math.floor((brain.plantTime - dt) * 1.5) !== Math.floor(brain.plantTime * 1.5)) {
          if (actor.position.distanceTo(runtimeState.playerPos) < 28) {
            soundEngine.playC4PlantBeep();
          }
        }
        if (brain.plantTime >= 3.0) {
          brain.plantTime = 0;
          useGameStore
            .getState()
            .plantC4(
              actor.id,
              [actor.position.x, actor.position.y, actor.position.z],
              site
            );
        }
        return;
      }
    }

    // Check C4 defusing for CT bot near planted C4
    if (actor.team === "CT" && store.c4Planted && store.c4Position) {
      const c4Dist = Math.hypot(
        actor.position.x - store.c4Position[0],
        actor.position.z - store.c4Position[2]
      );
      if (c4Dist < 2.6) {
        const required = actor.hasDefuseKit ? 5.0 : 10.0;
        if (brain.defuseTime === 0) {
          soundEngine.playDefuseStart();
        }
        brain.defuseTime += dt;
        if (brain.defuseTime >= required) {
          brain.defuseTime = 0;
          useGameStore.getState().defuseC4(actor.id);
        }
        return;
      }
    }

    // Update waypoint goal if needed (e.g., bomb planted)
    const desiredGoal = assignBotGoal(actor, store.c4Planted, store.c4Site);
    if (brain.goalId !== desiredGoal) {
      brain.goalId = desiredGoal;
      const nearest = getNearestWaypoint(actor.position);
      brain.path = findWaypointPath(nearest.id, desiredGoal);
      brain.pathIndex = 0;
    }

    // Move along waypoint path
    const wpId = brain.path[brain.pathIndex] ?? brain.goalId;
    const wp = WAYPOINT_MAP[wpId];
    if (wp) {
      _toWp.set(wp.pos[0] - actor.position.x, 0, wp.pos[2] - actor.position.z);
      const dist = _toWp.length();

      if (dist < 1.35) {
        if (brain.pathIndex < brain.path.length - 1) {
          brain.pathIndex += 1;
        } else if (actor.team === "CT" && !store.c4Planted) {
          const patrol = PLANT_ZONES[Math.random() > 0.5 ? 0 : 1];
          const patrolGoal = patrol.id === "A" ? "a_site_plant" : "b_site_plant";
          const nearest = getNearestWaypoint(actor.position);
          brain.goalId = patrolGoal;
          brain.path = findWaypointPath(nearest.id, patrolGoal);
          brain.pathIndex = 0;
        }
      } else {
        _toWp.divideScalar(dist);
        const speed = diffParams.moveSpeed;
        _moveVel.copy(_toWp).multiplyScalar(speed);
        actor.position.addScaledVector(_moveVel, dt);
        resolvePlayerCollision(actor.position, _moveVel);

        // Unstick nudge if blocked
        if (actor.position.distanceTo(brain.lastPos) < 0.015) {
          brain.stuckTimer += dt;
          if (brain.stuckTimer > 0.75) {
            actor.position.x += (Math.random() - 0.5) * 0.9;
            actor.position.z += (Math.random() - 0.5) * 0.9;
            _zeroVel.set(0, 0, 0);
            resolvePlayerCollision(actor.position, _zeroVel);
            brain.stuckTimer = 0;
          }
        } else {
          brain.stuckTimer = 0;
        }
        brain.lastPos.copy(actor.position);

        const moveYaw = Math.atan2(-_toWp.x, -_toWp.z);
        let yd = moveYaw - actor.yaw;
        while (yd > Math.PI) yd -= Math.PI * 2;
        while (yd < -Math.PI) yd += Math.PI * 2;
        actor.yaw += yd * Math.min(1, dt * 7);
        actor.pitch = 0;

        // Clamp bot within playable arena bounds
        const maxBound = MAP_HALF_SIZE - 1.3;
        actor.position.x = THREE.MathUtils.clamp(actor.position.x, -maxBound, maxBound);
        actor.position.z = THREE.MathUtils.clamp(actor.position.z, -maxBound, maxBound);
        if (actor.position.y < -0.5 || actor.position.y > 10) actor.position.y = 0;
      }
    }
  });

  if (buyUpdates) {
    useGameStore.setState({ actors: buyUpdates });
  }
}
