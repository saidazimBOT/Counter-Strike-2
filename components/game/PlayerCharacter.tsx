"use client";

import React, { useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import type { ActorState } from "@/store/gameStore";
import { useGameStore } from "@/store/gameStore";
import { runtimeState } from "@/lib/runtime";
import { CharacterModel, type CharacterAnimInput } from "./CharacterModel";

export function PlayerCharacter({ actor }: { actor: ActorState }) {
  const groupRef = useRef<THREE.Group>(null);
  const headHitboxRef = useRef<THREE.Mesh>(null);
  const bodyHitboxRef = useRef<THREE.Mesh>(null);
  const prevPos = useRef(new THREE.Vector3(...actor.position));

  const animInputRef = useRef<CharacterAnimInput>({
    alive: actor.alive,
    speed: 0,
    isCrouching: actor.isCrouching,
    lastShotAt: actor.lastShotAt,
    lastHitAt: 0,
    reloadingUntil: 0,
    pitch: actor.pitch,
  });

  const localTeam = useGameStore((s) => s.playerTeam);

  useFrame((_, delta) => {
    const g = groupRef.current;
    if (!g) return;
    const dt = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.05) : 0.016;

    const live = runtimeState.actors.get(actor.id);
    if (
      !live ||
      !Number.isFinite(live.position.x) ||
      !Number.isFinite(live.position.y) ||
      !Number.isFinite(live.position.z)
    ) {
      g.visible = false;
      return;
    }
    g.visible = true;

    // Smoothly interpolate position & yaw from live runtimeState
    g.position.lerp(live.position, Math.min(1, dt * 18));

    let diff = live.yaw - g.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    g.rotation.y += diff * Math.min(1, dt * 18);

    const movedSpeed = live.position.distanceTo(prevPos.current) / Math.max(dt, 0.001);
    prevPos.current.copy(live.position);

    const anim = animInputRef.current;
    anim.alive = live.alive;
    anim.speed = live.alive ? movedSpeed : 0;
    anim.isCrouching = live.isCrouching;
    anim.lastShotAt = live.lastShotAt;
    anim.lastHitAt = live.lastHitAt;
    anim.reloadingUntil = live.reloadingUntil;
    anim.pitch = live.pitch;

    // Keep lightweight invisible hitboxes synced with crouch & alive state
    const crouchOffset = live.isCrouching ? 0.39 : 0;
    if (headHitboxRef.current) {
      headHitboxRef.current.visible = live.alive;
      headHitboxRef.current.position.set(0, 1.54 - crouchOffset, 0);
    }
    if (bodyHitboxRef.current) {
      bodyHitboxRef.current.visible = live.alive;
      const bodyH = 1.36 - crouchOffset;
      bodyHitboxRef.current.position.set(0, bodyH * 0.5, 0);
      bodyHitboxRef.current.scale.set(1, bodyH / 1.36, 1);
    }
  });

  return (
    <group ref={groupRef} position={actor.position}>
      {/* Rigged 3D Character (CT SWAT or T Soldier) with full skeletal animations */}
      <CharacterModel
        team={actor.team}
        weaponId={actor.weaponId}
        mode="match"
        animRef={animInputRef}
        hasC4={actor.hasC4}
      />

      {/* Lightweight Invisible Head & Body Hitbox Meshes (never raycast SkinnedMesh) */}
      <mesh
        ref={headHitboxRef}
        position={[0, 1.54, 0]}
        visible={false}
        userData={{ actorId: actor.id, hitbox: "head" }}
      >
        <sphereGeometry args={[0.22, 6, 6]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>
      <mesh
        ref={bodyHitboxRef}
        position={[0, 0.68, 0]}
        visible={false}
        userData={{ actorId: actor.id, hitbox: "body" }}
      >
        <boxGeometry args={[0.68, 1.36, 0.68]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      {/* Teammate Overhead Tag */}
      {actor.alive && actor.team === localTeam && (
        <Html position={[0, 2.08, 0]} center distanceFactor={14}>
          <div className="pointer-events-none select-none whitespace-nowrap rounded bg-slate-950/75 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-sky-300 border border-sky-500/30">
            {actor.name}
          </div>
        </Html>
      )}
    </group>
  );
}
