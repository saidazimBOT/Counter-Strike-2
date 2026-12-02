"use client";

import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useGameStore } from "@/store/gameStore";
import { AllWeaponsWarmupGroup } from "./WeaponViewModel";
import { AllCharactersWarmupGroup } from "./CharacterModel";

/**
 * Mounts behind the loading screen inside the main Three.js scene to compile
 * map, ballistics, both rigged character models (ct-swat.glb & t-soldier.glb),
 * and all 13 weapon shaders via gl.compile() during the 85%–99% loading phase.
 */
export function SceneWarmup() {
  const worldCompiled = useGameStore((s) => s.worldCompiled);
  const weaponsSettledRef = useRef(false);
  const charsSettledRef = useRef(false);
  const stepRef = useRef(0);

  useEffect(() => {
    useGameStore.getState().setPreloadState(72, "Building Map & Characters...");
  }, []);

  const checkAllSettled = () => {
    if (weaponsSettledRef.current && charsSettledRef.current) {
      useGameStore.getState().setPreloadState(85, "Compiling Shaders...");
    }
  };

  useFrame(({ gl, scene, camera }) => {
    const store = useGameStore.getState();
    if (store.worldCompiled) return;
    if (!weaponsSettledRef.current || !charsSettledRef.current) return;
    if (gl.getContext().isContextLost()) return;

    stepRef.current += 1;
    if (stepRef.current === 1) {
      store.setPreloadState(87, "Compiling Shaders...");
      gl.compile(scene, camera);
      return;
    }

    if (stepRef.current === 2) {
      gl.render(scene, camera);
      store.setPreloadState(96, "Compiling Shaders...");
      return;
    }

    if (stepRef.current >= 3) {
      store.setPreloadState(99, "Compiling Shaders...");
      store.markWorldCompiled();
    }
  });

  if (worldCompiled) return null;

  return (
    <group position={[0, 1.4, 36]}>
      {/* Warm up all 13 weapon GLTF meshes under world map lighting + fog */}
      <AllWeaponsWarmupGroup
        onAllSettled={() => {
          weaponsSettledRef.current = true;
          checkAllSettled();
        }}
      />

      {/* Warm up both CT SWAT & T Soldier rigged character GLBs */}
      <AllCharactersWarmupGroup
        onAllSettled={() => {
          charsSettledRef.current = true;
          checkAllSettled();
        }}
      />

      {/* Warm up representative fallback & utility materials */}
      <mesh position={[0, -5, 0]}>
        <boxGeometry args={[0.1, 0.1, 0.1]} />
        <meshStandardMaterial color="#a68b67" roughness={0.8} />
      </mesh>
      <mesh position={[0.2, -5, 0]}>
        <boxGeometry args={[0.1, 0.1, 0.1]} />
        <meshStandardMaterial color="#1e3a5f" roughness={0.8} />
      </mesh>
      <mesh position={[0.4, -5, 0]}>
        <sphereGeometry args={[0.05, 8, 8]} />
        <meshStandardMaterial color="#172554" roughness={0.45} metalness={0.3} />
      </mesh>
      <mesh position={[0.6, -5, 0]}>
        <coneGeometry args={[0.05, 0.1, 5]} />
        <meshBasicMaterial color="#f97316" transparent opacity={0.8} depthWrite={false} />
      </mesh>
      <mesh position={[0.8, -5, 0]}>
        <ringGeometry args={[0.05, 0.1, 12]} />
        <meshBasicMaterial
          color="#fde047"
          transparent
          opacity={0.85}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}
