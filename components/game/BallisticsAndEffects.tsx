"use client";

import React, { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useGameStore } from "@/store/gameStore";
import { raycastMap, type RayBoxHit } from "@/lib/mapData";
import { soundEngine } from "@/lib/sound";
import {
  MAX_BURSTS,
  MAX_DECALS,
  MAX_EXPLOSIONS,
  MAX_FIREZONE_POOL,
  MAX_THROWABLE_POOL,
  MAX_TRACERS,
  runtimeState,
  spawnExplosion,
  spawnFireZone,
} from "@/lib/runtime";
import { WorldWeaponModel } from "./WeaponViewModel";

const SPARKS_PER_BURST = 6;

const _dummy = new THREE.Object3D();
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _step = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _throwHit: RayBoxHit = {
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

function PlantedC4Mesh() {
  const c4Planted = useGameStore((s) => s.c4Planted);
  const c4Position = useGameStore((s) => s.c4Position);
  const lightRef = useRef<THREE.PointLight>(null);
  const ledMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const nextBeepAt = useRef(0);

  useFrame((state) => {
    if (!c4Planted) {
      nextBeepAt.current = 0;
      return;
    }

    const timer = runtimeState.c4Timer;
    const ratio = Math.max(0, Math.min(1, timer / 40));
    const interval = 0.14 + ratio * 0.86;
    const now = state.clock.elapsedTime;

    if (now >= nextBeepAt.current) {
      nextBeepAt.current = now + interval;
      soundEngine.playC4CountdownBeep(timer < 10);
      if (lightRef.current) lightRef.current.intensity = 6;
      if (ledMatRef.current) ledMatRef.current.color.set("#ff1e1e");
    } else {
      if (lightRef.current) {
        lightRef.current.intensity = Math.max(0, lightRef.current.intensity - 0.5);
      }
      if (ledMatRef.current && lightRef.current && lightRef.current.intensity < 1) {
        ledMatRef.current.color.set("#450a0a");
      }
    }
  });

  if (!c4Planted || !c4Position) return null;

  return (
    <group position={[c4Position[0], c4Position[1] + 0.06, c4Position[2]]}>
      <WorldWeaponModel weaponId="C4" targetSize={0.38} />
      <mesh position={[0, 0.08, 0]}>
        <sphereGeometry args={[0.028, 8, 8]} />
        <meshBasicMaterial ref={ledMatRef} color="#ef4444" />
      </mesh>
      <pointLight ref={lightRef} position={[0, 0.2, 0]} color="#ef4444" distance={8} intensity={0} />
    </group>
  );
}

/**
 * Zero-GC pooled rendering for tracers, wall bullet-hole decals (max 30),
 * impact sparks/blood bursts, explosions, and throwables/fire zones.
 */
export function BallisticsAndEffects() {
  const droppedWeapons = useGameStore((s) => s.droppedWeapons);
  const c4DroppedPos = useGameStore((s) => s.c4DroppedPos);

  const tracerMeshRef = useRef<THREE.InstancedMesh>(null);
  const decalMeshRef = useRef<THREE.InstancedMesh>(null);
  const burstMeshRef = useRef<THREE.InstancedMesh>(null);
  const explosionGroupRef = useRef<THREE.Group>(null);
  const throwableGroupRef = useRef<THREE.Group>(null);
  const fireGroupRef = useRef<THREE.Group>(null);
  const lastFireTick = useRef(0);

  const geometries = useMemo(
    () => ({
      tracer: new THREE.CylinderGeometry(0.014, 0.014, 1, 4),
      decal: new THREE.CircleGeometry(0.065, 8),
      spark: new THREE.BoxGeometry(0.036, 0.036, 0.036),
    }),
    []
  );

  useEffect(() => {
    return () => {
      geometries.tracer.dispose();
      geometries.decal.dispose();
      geometries.spark.dispose();
    };
  }, [geometries]);

  useFrame((state, delta) => {
    const dt = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.05) : 0.016;
    const nowMs = performance.now();
    const elapsed = state.clock.elapsedTime;
    const store = useGameStore.getState();

    // 1. Pooled Bullet Tracers (max 32)
    if (tracerMeshRef.current) {
      const mesh = tracerMeshRef.current;
      for (let i = 0; i < MAX_TRACERS; i++) {
        const tr = runtimeState.tracers[i];
        if (!tr.active || nowMs - tr.createdAt > 110) {
          tr.active = false;
          _dummy.scale.set(0, 0, 0);
          _dummy.position.set(0, -100, 0);
          _dummy.updateMatrix();
          mesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        _dir.subVectors(tr.end, tr.start);
        const len = _dir.length();
        if (len < 0.01) {
          _dummy.scale.set(0, 0, 0);
          _dummy.updateMatrix();
          mesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        _mid.copy(tr.start).addScaledVector(_dir, 0.5);
        _dir.divideScalar(len);
        _quat.setFromUnitVectors(_up, _dir);
        _dummy.position.copy(_mid);
        _dummy.quaternion.copy(_quat);
        _dummy.scale.set(1, len, 1);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    // 2. Pooled Wall Bullet-Hole Decals (ring buffer, max 30)
    if (decalMeshRef.current && runtimeState.decalsDirty) {
      runtimeState.decalsDirty = false;
      const mesh = decalMeshRef.current;
      for (let i = 0; i < MAX_DECALS; i++) {
        const dc = runtimeState.decals[i];
        if (!dc.active) {
          _dummy.scale.set(0, 0, 0);
          _dummy.position.set(0, -100, 0);
          _dummy.updateMatrix();
          mesh.setMatrixAt(i, _dummy.matrix);
          continue;
        }
        _dummy.position.copy(dc.position).addScaledVector(dc.normal, 0.012);
        _quat.setFromUnitVectors(_zAxis, dc.normal);
        _dummy.quaternion.copy(_quat);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Pooled Sparks & Blood Hit Bursts
    if (burstMeshRef.current) {
      const mesh = burstMeshRef.current;
      let colorDirty = false;
      for (let b = 0; b < MAX_BURSTS; b++) {
        const burst = runtimeState.bursts[b];
        const age = (nowMs - burst.createdAt) / 1000;
        const alive = burst.active && age < 0.28;
        if (!alive) burst.active = false;

        for (let s = 0; s < SPARKS_PER_BURST; s++) {
          const idx = b * SPARKS_PER_BURST + s;
          if (!alive) {
            _dummy.scale.set(0, 0, 0);
            _dummy.position.set(0, -100, 0);
            _dummy.updateMatrix();
            mesh.setMatrixAt(idx, _dummy.matrix);
            continue;
          }
          // Deterministic scatter per sub-particle index (no allocation)
          const angle = s * 1.047 + b * 0.7;
          const speed = 1.6 + (s % 3) * 0.75;
          const vx = (burst.normal.x + Math.cos(angle) * 0.75) * speed;
          const vy = (burst.normal.y + 0.55 + (s % 2) * 0.4) * speed;
          const vz = (burst.normal.z + Math.sin(angle) * 0.75) * speed;

          _dummy.position.set(
            burst.position.x + vx * age,
            burst.position.y + vy * age - 5.2 * age * age,
            burst.position.z + vz * age
          );
          _dummy.rotation.set(age * 8, age * 6, 0);
          _scale.setScalar(Math.max(0.05, 1 - age / 0.28));
          _dummy.scale.copy(_scale);
          _dummy.updateMatrix();
          mesh.setMatrixAt(idx, _dummy.matrix);

          _color.set(
            burst.isBlood
              ? s % 2 === 0
                ? "#dc2626"
                : "#991b1b"
              : s % 2 === 0
                ? "#fde047"
                : "#fb923c"
          );
          mesh.setColorAt(idx, _color);
          colorDirty = true;
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (colorDirty && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    // 4. Pooled Explosions
    if (explosionGroupRef.current) {
      for (let i = 0; i < MAX_EXPLOSIONS; i++) {
        const ex = runtimeState.explosions[i];
        const grp = explosionGroupRef.current.children[i] as THREE.Group | undefined;
        if (!grp) continue;
        const age = (nowMs - ex.createdAt) / 1000;
        if (!ex.active || age > 0.95) {
          ex.active = false;
          grp.visible = false;
          continue;
        }
        grp.visible = true;
        grp.position.copy(ex.position);
        const p = Math.min(1, age / 0.9);
        const sphere = grp.children[0] as THREE.Mesh;
        const ring = grp.children[1] as THREE.Mesh;
        if (sphere) {
          sphere.scale.setScalar((0.6 + p * 4.2) * ex.scale);
          (sphere.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - p);
        }
        if (ring) {
          ring.scale.setScalar((0.8 + p * 7.5) * ex.scale);
          (ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.85 - p);
        }
      }
    }

    // 5. Simulate Pooled Throwables (HE Grenade & Molotov) in pure TS (zero allocations)
    const throwables = runtimeState.throwables;
    for (let i = 0; i < MAX_THROWABLE_POOL; i++) {
      const t = throwables[i];
      if (!t || !t.active) continue;

      t.velocity.y -= 15.5 * dt;
      _step.copy(t.velocity).multiplyScalar(dt);
      const speed = _step.length();
      let shatteredMolotov = false;

      if (speed > 0.0001) {
        _rayDir.copy(_step).divideScalar(speed);
        const hit = raycastMap(t.position, _rayDir, speed + 0.16, _throwHit);
        if (hit) {
          if (t.type === "Molotov" && hit.normal.y > 0.55) {
            soundEngine.playMolotovShatter();
            spawnFireZone(
              `fire_${nowMs}_${i}`,
              t.ownerId,
              t.ownerTeam,
              hit.point.x,
              hit.point.y + 0.05,
              hit.point.z,
              7.0
            );
            shatteredMolotov = true;
          } else {
            soundEngine.playGrenadeBounce();
            t.position.copy(hit.point).addScaledVector(hit.normal, 0.16);
            const dot = t.velocity.dot(hit.normal);
            t.velocity.addScaledVector(hit.normal, -2 * dot);
            t.velocity.multiplyScalar(0.55);
            if (Math.abs(t.velocity.y) < 0.8 && hit.normal.y > 0.5) t.velocity.y = 0;
          }
        } else {
          t.position.add(_step);
        }
      }

      if (!shatteredMolotov && t.position.y < 0.12) {
        if (t.type === "Molotov") {
          soundEngine.playMolotovShatter();
          spawnFireZone(
            `fire_${nowMs}_${i}`,
            t.ownerId,
            t.ownerTeam,
            t.position.x,
            0.05,
            t.position.z,
            7.0
          );
          shatteredMolotov = true;
        } else {
          t.position.y = 0.12;
          t.velocity.y = Math.abs(t.velocity.y) * 0.45;
          t.velocity.x *= 0.72;
          t.velocity.z *= 0.72;
        }
      }

      if (shatteredMolotov) {
        t.active = false;
        continue;
      }

      t.fuseLeft -= dt;
      if (t.fuseLeft <= 0) {
        if (t.type === "Hand_grenade") {
          soundEngine.playExplosion();
          spawnExplosion(t.position.x, t.position.y, t.position.z, 1.15);
          runtimeState.actors.forEach((actor) => {
            if (!actor.alive) return;
            const dist = Math.hypot(
              actor.position.x - t.position.x,
              actor.position.y + 0.9 - t.position.y,
              actor.position.z - t.position.z
            );
            if (dist < 11) {
              const dmg = Math.round(Math.max(8, (1 - dist / 11) * 98));
              store.applyDamage(
                actor.id,
                t.ownerId,
                dmg,
                Math.round(dmg * 0.25),
                "Hand_grenade",
                false
              );
            }
          });
        }
        t.active = false;
      }
    }

    if (throwableGroupRef.current) {
      for (let i = 0; i < MAX_THROWABLE_POOL; i++) {
        const grp = throwableGroupRef.current.children[i] as THREE.Group | undefined;
        if (!grp) continue;
        const item = throwables[i];
        if (!item || !item.active) {
          grp.visible = false;
        } else {
          grp.visible = true;
          grp.position.copy(item.position);
          grp.rotation.x += dt * 7;
          grp.rotation.z += dt * 5;
          const heMesh = grp.children[0];
          const mollyMesh = grp.children[1];
          if (heMesh) heMesh.visible = item.type === "Hand_grenade";
          if (mollyMesh) mollyMesh.visible = item.type === "Molotov";
        }
      }
    }

    // 6. Simulate Pooled Molotov Fire Zones (DoT every 350ms, zero allocations)
    const fires = runtimeState.fireZones;
    let hasActiveFire = false;
    for (let i = 0; i < MAX_FIREZONE_POOL; i++) {
      const fz = fires[i];
      if (!fz || !fz.active) continue;
      fz.timeLeft -= dt;
      if (fz.timeLeft <= 0) {
        fz.active = false;
      } else {
        hasActiveFire = true;
      }
    }

    if (hasActiveFire && elapsed - lastFireTick.current > 0.35) {
      lastFireTick.current = elapsed;
      for (let i = 0; i < MAX_FIREZONE_POOL; i++) {
        const fz = fires[i];
        if (!fz || !fz.active) continue;
        runtimeState.actors.forEach((actor) => {
          if (!actor.alive) return;
          const d = Math.hypot(
            actor.position.x - fz.position.x,
            actor.position.z - fz.position.z
          );
          if (d < 3.6 && Math.abs(actor.position.y - fz.position.y) < 2.2) {
            store.applyDamage(actor.id, fz.ownerId, 14, 0, "Molotov", false);
          }
        });
      }
    }

    if (fireGroupRef.current) {
      for (let i = 0; i < MAX_FIREZONE_POOL; i++) {
        const grp = fireGroupRef.current.children[i] as THREE.Group | undefined;
        if (!grp) continue;
        const fz = fires[i];
        if (!fz || !fz.active) {
          grp.visible = false;
        } else {
          grp.visible = true;
          grp.position.copy(fz.position);
          const fade = Math.min(1, fz.timeLeft / 1.2);
          for (let c = 0; c < grp.children.length - 1; c++) {
            const cone = grp.children[c];
            const flicker = 0.75 + Math.sin(elapsed * 14 + c * 1.3) * 0.3;
            cone.scale.set(0.8 * fade, 1.1 * flicker * fade, 0.8 * fade);
          }
        }
      }
    }
  });

  return (
    <group>
      {/* Pooled Bullet Tracers */}
      <instancedMesh
        ref={tracerMeshRef}
        args={[geometries.tracer, undefined, MAX_TRACERS]}
        frustumCulled={false}
      >
        <meshBasicMaterial color="#fde68a" transparent opacity={0.85} />
      </instancedMesh>

      {/* Pooled Wall Bullet-Hole Decals (Max 30) */}
      <instancedMesh
        ref={decalMeshRef}
        args={[geometries.decal, undefined, MAX_DECALS]}
        frustumCulled={false}
      >
        <meshBasicMaterial color="#1c1917" transparent opacity={0.88} depthWrite={false} />
      </instancedMesh>

      {/* Pooled Impact Sparks & Blood Hit Bursts */}
      <instancedMesh
        ref={burstMeshRef}
        args={[geometries.spark, undefined, MAX_BURSTS * SPARKS_PER_BURST]}
        frustumCulled={false}
      >
        <meshBasicMaterial color="#ffffff" />
      </instancedMesh>

      {/* Pooled Explosions */}
      <group ref={explosionGroupRef}>
        {Array.from({ length: MAX_EXPLOSIONS }).map((_, i) => (
          <group key={i} visible={false}>
            <mesh>
              <sphereGeometry args={[1, 14, 14]} />
              <meshBasicMaterial color="#fb923c" transparent opacity={0.9} depthWrite={false} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.1, 0]}>
              <ringGeometry args={[0.7, 1.0, 20]} />
              <meshBasicMaterial
                color="#fde047"
                transparent
                opacity={0.85}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          </group>
        ))}
      </group>

      {/* Pooled Flying Throwables */}
      <group ref={throwableGroupRef}>
        {Array.from({ length: MAX_THROWABLE_POOL }).map((_, i) => (
          <group key={i} visible={false}>
            <mesh>
              <sphereGeometry args={[0.09, 10, 10]} />
              <meshStandardMaterial color="#3f6212" roughness={0.5} />
            </mesh>
            <mesh>
              <cylinderGeometry args={[0.05, 0.06, 0.22, 8]} />
              <meshStandardMaterial color="#b45309" roughness={0.3} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Pooled Molotov Fire Zones */}
      <group ref={fireGroupRef}>
        {Array.from({ length: MAX_FIREZONE_POOL }).map((_, i) => (
          <group key={i} visible={false}>
            {Array.from({ length: 10 }).map((_, j) => {
              const ang = (j / 10) * Math.PI * 2;
              const rad = (j % 3) * 1.1 + 0.4;
              return (
                <mesh key={j} position={[Math.cos(ang) * rad, 0.45, Math.sin(ang) * rad]}>
                  <coneGeometry args={[0.45, 1.1, 5]} />
                  <meshBasicMaterial
                    color={j % 2 === 0 ? "#f97316" : "#facc15"}
                    transparent
                    opacity={0.8}
                    depthWrite={false}
                  />
                </mesh>
              );
            })}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
              <circleGeometry args={[3.5, 18]} />
              <meshBasicMaterial color="#ea580c" transparent opacity={0.35} depthWrite={false} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Dropped Weapons */}
      {droppedWeapons.map((dw) => (
        <group key={dw.id} position={dw.position} rotation={[0, 0.4, Math.PI / 2]}>
          <WorldWeaponModel weaponId={dw.weaponId} targetSize={0.55} />
        </group>
      ))}

      {/* Dropped C4 */}
      {c4DroppedPos && (
        <group position={c4DroppedPos}>
          <WorldWeaponModel weaponId="C4" targetSize={0.38} />
        </group>
      )}

      <PlantedC4Mesh />
    </group>
  );
}
