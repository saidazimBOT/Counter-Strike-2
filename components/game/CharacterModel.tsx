"use client";

import React, { Component, Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { createPortal, useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { SkeletonUtils } from "three-stdlib";
import { CHARACTER_MODEL_PATHS, type Team, type WeaponId } from "@/lib/weapons";
import { WorldWeaponModel } from "./WeaponViewModel";

export interface CharacterAnimInput {
  alive: boolean;
  speed: number;
  isCrouching: boolean;
  lastShotAt: number;
  lastHitAt: number;
  reloadingUntil: number;
  pitch: number;
}

const NOOP_RAYCAST = () => {};
const _box = new THREE.Box3();
const _bodyBox = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();
const _bodyCenter = new THREE.Vector3();
const _worldScale = new THREE.Vector3();

// Cache HEAD availability probes so missing character GLBs never stall LoadingScreen
const availabilityCache = new Map<string, boolean>();
const availabilityPromises = new Map<string, Promise<boolean>>();

export function checkCharacterModelAvailable(path: string): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  const cached = availabilityCache.get(path);
  if (cached !== undefined) return Promise.resolve(cached);

  const existing = availabilityPromises.get(path);
  if (existing) return existing;

  const p = fetch(path, { method: "HEAD" })
    .then((res) => {
      const ok = res.ok;
      availabilityCache.set(path, ok);
      return ok;
    })
    .catch(() => {
      availabilityCache.set(path, false);
      return false;
    });
  availabilityPromises.set(path, p);
  return p;
}

export async function preloadAvailableCharacters(): Promise<void> {
  if (typeof window === "undefined") return;
  await Promise.all(
    CHARACTER_MODEL_PATHS.map(async (path) => {
      const exists = await checkCharacterModelAvailable(path);
      if (exists) {
        useGLTF.preload(path);
      }
    })
  );
}

function useModelAvailability(path: string): boolean {
  const [available, setAvailable] = useState<boolean>(() => availabilityCache.get(path) ?? false);

  useEffect(() => {
    let active = true;
    checkCharacterModelAvailable(path).then((ok) => {
      if (active) setAvailable(ok);
    });
    return () => {
      active = false;
    };
  }, [path]);

  return available;
}

interface ErrorBoundaryProps {
  fallback: React.ReactNode;
  children: React.ReactNode;
  resetKey: string;
  onError?: () => void;
}

class CharacterErrorBoundary extends Component<ErrorBoundaryProps, { hasError: boolean }> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    this.props.onError?.();
  }
  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function findObjectByNames(root: THREE.Object3D, names: string[]): THREE.Object3D | null {
  for (const name of names) {
    const exact = root.getObjectByName(name);
    if (exact) return exact;
  }
  const lowers = names.map((n) => n.toLowerCase());
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found) return;
    const lower = obj.name.toLowerCase();
    for (const target of lowers) {
      if (lower === target || lower.endsWith(target) || lower.includes(target)) {
        found = obj;
        return;
      }
    }
  });
  return found;
}

function findClipByNames(
  animations: THREE.AnimationClip[],
  candidates: string[]
): THREE.AnimationClip | null {
  for (const c of candidates) {
    const exact = animations.find((clip) => clip.name === c);
    if (exact) return exact;
  }
  for (const c of candidates) {
    const lower = c.toLowerCase();
    const partial = animations.find(
      (clip) =>
        clip.name.toLowerCase() === lower ||
        clip.name.toLowerCase().endsWith(lower) ||
        clip.name.toLowerCase().includes(lower)
    );
    if (partial) return partial;
  }
  return null;
}

/**
 * Clones a rigged GLTF scene via SkeletonUtils.clone and auto-normalizes it
 * with THREE.Box3 to exact 1.8 world units tall with feet at y = 0, facing -Z.
 */
function normalizeRiggedClone(
  source: THREE.Object3D,
  onBeforeMeasure?: (cloned: THREE.Object3D) => void
) {
  const cloned = SkeletonUtils.clone(source);
  onBeforeMeasure?.(cloned);
  cloned.updateMatrixWorld(true);

  _box.setFromObject(cloned);
  _box.getSize(_size);
  _box.getCenter(_center);

  // Center X/Z on the character body mesh ('Soldat') if present so a long rifle doesn't shift the pivot backward
  const bodyObj = cloned.getObjectByName("Soldat");
  if (bodyObj) {
    _bodyBox.setFromObject(bodyObj);
    _bodyBox.getCenter(_bodyCenter);
    _center.x = _bodyCenter.x;
    _center.z = _bodyCenter.z;
  }

  const height = Math.max(_size.y, 0.001);
  const normScale = 1.8 / height;

  cloned.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh || (obj as THREE.SkinnedMesh).isSkinnedMesh) {
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      // Never raycast against SkinnedMesh geometry — hitscan uses lightweight hitboxes
      mesh.raycast = NOOP_RAYCAST;
    }
  });

  const inner = new THREE.Group();
  inner.scale.setScalar(normScale);
  inner.position.set(-_center.x * normScale, -_box.min.y * normScale, -_center.z * normScale);
  inner.add(cloned);

  // Character GLBs face +Z by default; rotate 180 deg around Y so local forward is -Z
  const wrapper = new THREE.Group();
  wrapper.rotation.y = Math.PI;
  wrapper.add(inner);

  return { cloned, wrapper, normScale };
}

/**
 * Counter-Terrorist SWAT character (ct-swat.glb, 62-bone CharacterArmature)
 * driven by THREE.AnimationMixer with smooth clip crossfading + Wrist.R weapon attachment.
 */
function CTSwatRigged({
  weaponId,
  mode,
  animRef,
  hasC4,
}: {
  weaponId: WeaponId;
  mode: "lobby" | "match";
  animRef?: React.MutableRefObject<CharacterAnimInput>;
  hasC4?: boolean;
}) {
  const gltf = useGLTF("/models/ct-swat.glb");
  const rootRef = useRef<THREE.Group>(null);
  const muzzleRef = useRef<THREE.Mesh>(null);

  const { clonedRoot, wrapper, clips, wristBone, handScaleComp } = useMemo(() => {
    const { cloned, wrapper: normWrapper, normScale } = normalizeRiggedClone(gltf.scene);

    const idleClip =
      findClipByNames(gltf.animations, [
        "CharacterArmature|Idle_Gun",
        "CharacterArmature|Idle_Gun_Pointing",
        "Idle_Gun",
        "Idle",
      ]) ?? gltf.animations[0] ?? null;
    const walkClip = findClipByNames(gltf.animations, ["CharacterArmature|Walk", "Walk"]);
    const runClip = findClipByNames(gltf.animations, ["CharacterArmature|Run", "Run"]);
    const runShootClip = findClipByNames(gltf.animations, [
      "CharacterArmature|Run_Shoot",
      "Run_Shoot",
    ]);
    const shootClip = findClipByNames(gltf.animations, [
      "CharacterArmature|Gun_Shoot",
      "CharacterArmature|Idle_Gun_Shoot",
      "Gun_Shoot",
      "Idle_Gun_Shoot",
    ]);
    const hitClip = findClipByNames(gltf.animations, [
      "CharacterArmature|HitRecieve",
      "HitRecieve",
      "HitReceive",
    ]);
    const deathClip = findClipByNames(gltf.animations, ["CharacterArmature|Death", "Death"]);

    const wrist = findObjectByNames(cloned, ["Wrist.R", "RightHand", "Hand.R"]);
    let comp = 1 / Math.max(normScale, 0.001);
    if (wrist) {
      normWrapper.updateMatrixWorld(true);
      wrist.getWorldScale(_worldScale);
      const avg = (_worldScale.x + _worldScale.y + _worldScale.z) / 3;
      if (avg > 0.0001) comp = 1 / avg;
    }

    return {
      clonedRoot: cloned,
      wrapper: normWrapper,
      clips: {
        idle: idleClip,
        walk: walkClip,
        run: runClip,
        runShoot: runShootClip,
        shoot: shootClip,
        hit: hitClip,
        death: deathClip,
      },
      wristBone: wrist,
      handScaleComp: comp,
    };
  }, [gltf.scene, gltf.animations]);

  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionsRef = useRef<Record<string, THREE.AnimationAction | null>>({});
  const activeKeyRef = useRef<string>("idle");
  const lastHitHandledRef = useRef<number>(0);

  useEffect(() => {
    const animMixer = new THREE.AnimationMixer(clonedRoot);
    const actionMap: Record<string, THREE.AnimationAction | null> = {
      idle: clips.idle ? animMixer.clipAction(clips.idle) : null,
      walk: clips.walk ? animMixer.clipAction(clips.walk) : null,
      run: clips.run ? animMixer.clipAction(clips.run) : null,
      runShoot: clips.runShoot ? animMixer.clipAction(clips.runShoot) : null,
      shoot: clips.shoot ? animMixer.clipAction(clips.shoot) : null,
      hit: clips.hit ? animMixer.clipAction(clips.hit) : null,
      death: clips.death ? animMixer.clipAction(clips.death) : null,
    };

    if (actionMap.death) {
      actionMap.death.setLoop(THREE.LoopOnce, 1);
      actionMap.death.clampWhenFinished = true;
    }
    if (actionMap.hit) {
      actionMap.hit.setLoop(THREE.LoopOnce, 1);
      actionMap.hit.clampWhenFinished = false;
    }

    const startAction = actionMap[activeKeyRef.current] ?? actionMap.idle;
    if (startAction) {
      startAction.reset().play();
      animMixer.update(0);
    }

    mixerRef.current = animMixer;
    actionsRef.current = actionMap;

    return () => {
      animMixer.stopAllAction();
      animMixer.uncacheRoot(clonedRoot);
      mixerRef.current = null;
      actionsRef.current = {};
    };
  }, [clonedRoot, clips]);

  useFrame((_, delta) => {
    const mixer = mixerRef.current;
    const actions = actionsRef.current;
    if (!mixer) return;

    const dt = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.05) : 0.016;
    const input = animRef?.current;
    const nowMs = performance.now();

    if (mode === "lobby" || !input) {
      if (activeKeyRef.current !== "idle" && actions.idle) {
        actions[activeKeyRef.current]?.fadeOut(0.18);
        actions.idle.reset().fadeIn(0.18).play();
        activeKeyRef.current = "idle";
      }
      try {
        mixer.update(dt);
      } catch {
        // guard against unexpected animation clip errors
      }
      if (muzzleRef.current) muzzleRef.current.visible = false;
      return;
    }

    const isShooting = nowMs - input.lastShotAt < 180;
    const isHit = input.lastHitAt > lastHitHandledRef.current && nowMs - input.lastHitAt < 320;
    if (input.lastHitAt > lastHitHandledRef.current && !isHit) {
      lastHitHandledRef.current = input.lastHitAt;
    }

    let nextKey = "idle";
    if (!input.alive) {
      nextKey = "death";
    } else if (isHit && actions.hit) {
      nextKey = "hit";
    } else if (input.speed > 3.2) {
      nextKey = isShooting && actions.runShoot ? "runShoot" : actions.run ? "run" : "walk";
    } else if (input.speed > 0.35) {
      nextKey = isShooting && actions.runShoot ? "runShoot" : actions.walk ? "walk" : "run";
    } else if (isShooting && actions.shoot) {
      nextKey = "shoot";
    }

    if (!actions[nextKey]) nextKey = "idle";

    if (nextKey !== activeKeyRef.current) {
      const prevAction = actions[activeKeyRef.current];
      const nextAction = actions[nextKey];
      if (nextAction) {
        const fadeDur = nextKey === "death" || nextKey === "hit" ? 0.1 : 0.16;
        prevAction?.fadeOut(fadeDur);
        nextAction.reset().fadeIn(fadeDur).play();
        activeKeyRef.current = nextKey;
        if (nextKey === "hit") {
          lastHitHandledRef.current = input.lastHitAt;
        }
      }
    }

    if (rootRef.current) {
      const targetScaleY = input.alive && input.isCrouching ? 0.74 : 1.0;
      rootRef.current.scale.y = THREE.MathUtils.lerp(
        rootRef.current.scale.y,
        targetScaleY,
        Math.min(1, dt * 12)
      );
    }

    try {
      mixer.update(dt);
    } catch {
      // guard against unexpected animation clip errors
    }

    if (muzzleRef.current) {
      muzzleRef.current.visible = input.alive && nowMs - input.lastShotAt < 75;
    }
  });

  return (
    <group ref={rootRef}>
      <primitive object={wrapper} />
      {wristBone &&
        createPortal(
          <group
            scale={handScaleComp}
            position={[0.02 * handScaleComp, 0.04 * handScaleComp, 0.03 * handScaleComp]}
            rotation={[Math.PI * 0.48, Math.PI, 0]}
          >
            <WorldWeaponModel weaponId={weaponId} targetSize={0.66} />
            <mesh ref={muzzleRef} position={[0, 0.04, -0.36]} visible={false}>
              <sphereGeometry args={[0.085, 6, 6]} />
              <meshBasicMaterial color="#fbbf24" />
            </mesh>
          </group>,
          wristBone
        )}
      {hasC4 && (
        <mesh position={[0, 1.08, 0.2]}>
          <boxGeometry args={[0.2, 0.26, 0.09]} />
          <meshStandardMaterial color="#b45309" roughness={0.7} />
        </mesh>
      )}
    </group>
  );
}

/**
 * Soldier character (t-soldier.glb, 49-bone Armature with Soldat, M4, M4 Amo).
 * Plays Armature|Standing base pose via AnimationMixer + procedural bone animation in useFrame.
 * Also serves as CT rigged soldier with navy tactical tint if ct-swat.glb is absent.
 */
function TSoldierRigged({
  team = "T",
  mode,
  animRef,
  hasC4,
}: {
  team?: Team;
  mode: "lobby" | "match";
  animRef?: React.MutableRefObject<CharacterAnimInput>;
  hasC4?: boolean;
}) {
  const gltf = useGLTF("/models/t-soldier.glb");
  const rootRef = useRef<THREE.Group>(null);
  const muzzleRef = useRef<THREE.Mesh>(null);

  const walkPhaseRef = useRef(0);
  const speedSmoothRef = useRef(0);
  const deathProgressRef = useRef(0);
  const reloadStartRef = useRef<number>(0);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);

  const { clonedRoot, wrapper, standingClip, bones, restPose, m4AmoNode, magDropUnits } =
    useMemo(() => {
      const clip =
        findClipByNames(gltf.animations, ["Armature|Standing", "Standing", "Idle"]) ??
        gltf.animations[0] ??
        null;

      const { cloned, wrapper: normWrapper, normScale } = normalizeRiggedClone(
        gltf.scene,
        (c) => {
          // Pose once at t=0 for accurate Box3 measurement, then immediately uncache temporary mixer
          if (clip) {
            const tempMixer = new THREE.AnimationMixer(c);
            tempMixer.clipAction(clip).play();
            tempMixer.update(0);
            tempMixer.stopAllAction();
            tempMixer.uncacheRoot(c);
          }
        }
      );

      // Note: GLTFLoader sanitizes bone names by stripping dots (e.g. upleg.L -> uplegL)
      const foundBones = {
        hips: findObjectByNames(cloned, ["hips"]),
        spine: findObjectByNames(cloned, ["spine"]),
        chest: findObjectByNames(cloned, ["chest"]),
        uplegL: findObjectByNames(cloned, ["uplegL", "upleg.L"]),
        uplegR: findObjectByNames(cloned, ["uplegR", "upleg.R"]),
        legL: findObjectByNames(cloned, ["legL", "leg.L"]),
        legR: findObjectByNames(cloned, ["legR", "leg.R"]),
        armR: findObjectByNames(cloned, ["armR", "arm.R"]),
        forearmR: findObjectByNames(cloned, ["forearmR", "forearm.R"]),
        armL: findObjectByNames(cloned, ["armL", "arm.L"]),
        forearmL: findObjectByNames(cloned, ["forearmL", "forearm.L"]),
      };

      const m4Amo = findObjectByNames(cloned, ["M4_Amo", "M4 Amo", "M4Amo"]);

      const capturedRest = {
        hipsPosY: foundBones.hips ? foundBones.hips.position.y : 0,
        spineRotY: foundBones.spine ? foundBones.spine.rotation.y : 0,
        chestRotX: foundBones.chest ? foundBones.chest.rotation.x : 0,
        uplegLRotX: foundBones.uplegL ? foundBones.uplegL.rotation.x : 0,
        uplegRRotX: foundBones.uplegR ? foundBones.uplegR.rotation.x : 0,
        legLRotX: foundBones.legL ? foundBones.legL.rotation.x : 0,
        legRRotX: foundBones.legR ? foundBones.legR.rotation.x : 0,
        armRRotX: foundBones.armR ? foundBones.armR.rotation.x : 0,
        forearmRRotX: foundBones.forearmR ? foundBones.forearmR.rotation.x : 0,
        armLRotX: foundBones.armL ? foundBones.armL.rotation.x : 0,
        armLRotZ: foundBones.armL ? foundBones.armL.rotation.z : 0,
        forearmLRotX: foundBones.forearmL ? foundBones.forearmL.rotation.x : 0,
        amoPosY: m4Amo ? m4Amo.position.y : 0,
      };

      return {
        clonedRoot: cloned,
        wrapper: normWrapper,
        standingClip: clip,
        bones: foundBones,
        restPose: capturedRest,
        m4AmoNode: m4Amo,
        magDropUnits: Math.max(0.14, 0.18 / Math.max(normScale, 0.001)),
      };
    }, [gltf.scene, gltf.animations]);

  // Create mixer & optional CT tint materials inside useEffect so React 19 StrictMode remounts cleanly
  useEffect(() => {
    const animMixer = new THREE.AnimationMixer(clonedRoot);
    if (standingClip) {
      const action = animMixer.clipAction(standingClip);
      action.reset().play();
      animMixer.update(0);
    }
    mixerRef.current = animMixer;

    const restoredMeshes: { mesh: THREE.Mesh; origMat: THREE.Material | THREE.Material[] }[] = [];
    const allocatedMats: THREE.Material[] = [];

    if (team === "CT") {
      const ctTint = new THREE.Color("#5b8fd9");
      clonedRoot.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || obj.name === "M4" || obj.name === "M4_Amo" || obj.name === "M4 Amo") {
          return;
        }
        restoredMeshes.push({ mesh, origMat: mesh.material });
        const applyTint = (mat: THREE.Material): THREE.Material => {
          const c = mat.clone();
          if ("color" in c && (c as THREE.MeshStandardMaterial).color) {
            (c as THREE.MeshStandardMaterial).color.lerp(ctTint, 0.45);
          }
          allocatedMats.push(c);
          return c;
        };
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map(applyTint);
        } else if (mesh.material) {
          mesh.material = applyTint(mesh.material);
        }
      });
    }

    return () => {
      animMixer.stopAllAction();
      animMixer.uncacheRoot(clonedRoot);
      mixerRef.current = null;
      for (let i = 0; i < restoredMeshes.length; i++) {
        restoredMeshes[i].mesh.material = restoredMeshes[i].origMat;
      }
      for (let i = 0; i < allocatedMats.length; i++) {
        allocatedMats[i].dispose();
      }
    };
  }, [clonedRoot, standingClip, team]);

  useFrame((state, delta) => {
    const mixer = mixerRef.current;
    if (!mixer) return;
    const dt = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.05) : 0.016;
    const nowMs = performance.now();

    // Keep Standing pose updated; every bone below is assigned relative to restPose (zero drift)
    try {
      mixer.update(dt);
    } catch {
      // guard against animation errors on rapid state transitions
    }

    const input = animRef?.current;
    if (mode === "lobby" || !input) {
      // Subtle heroic idle breathing in Lobby (bounded around restPose, never accumulates)
      const breath = Math.sin(state.clock.elapsedTime * 1.8) * 0.02;
      if (bones.chest) bones.chest.rotation.x = restPose.chestRotX + breath;
      if (muzzleRef.current) muzzleRef.current.visible = false;
      return;
    }

    // Smooth Death fall-backward animation
    if (!input.alive) {
      deathProgressRef.current = Math.min(1, deathProgressRef.current + dt * 2.5);
      const dp = deathProgressRef.current;
      const eased = 1 - (1 - dp) * (1 - dp);
      if (rootRef.current) {
        rootRef.current.rotation.x = eased * (Math.PI / 2 - 0.06);
        rootRef.current.position.y = eased * 0.14;
      }
      if (muzzleRef.current) muzzleRef.current.visible = false;
      return;
    }

    // Reset death tilt on respawn
    if (deathProgressRef.current > 0) {
      deathProgressRef.current = 0;
      if (rootRef.current) {
        rootRef.current.rotation.x = 0;
        rootRef.current.position.y = 0;
      }
    }

    if (rootRef.current) {
      const targetScaleY = input.isCrouching ? 0.74 : 1.0;
      rootRef.current.scale.y = THREE.MathUtils.lerp(
        rootRef.current.scale.y,
        targetScaleY,
        Math.min(1, dt * 12)
      );
    }

    // 1. Walking / Running procedural leg & torso cycle (localX on legs points -X, so -swing swings forward)
    speedSmoothRef.current = THREE.MathUtils.lerp(
      speedSmoothRef.current,
      input.speed,
      Math.min(1, dt * 12)
    );
    const spd = speedSmoothRef.current;
    const moveFactor = THREE.MathUtils.clamp(spd / 4.8, 0, 1.15);

    if (spd > 0.25) {
      walkPhaseRef.current += dt * THREE.MathUtils.clamp(spd * 2.35, 3.5, 13.5);
    }
    const phase = walkPhaseRef.current;
    const gaitAmp = Math.min(1, moveFactor);
    const swing = Math.sin(phase) * 0.46 * gaitAmp;
    const kneeL = Math.max(0, -Math.sin(phase)) * 0.58 * gaitAmp;
    const kneeR = Math.max(0, Math.sin(phase)) * 0.58 * gaitAmp;

    if (bones.uplegL) bones.uplegL.rotation.x = restPose.uplegLRotX - swing;
    if (bones.uplegR) bones.uplegR.rotation.x = restPose.uplegRRotX + swing;
    if (bones.legL) bones.legL.rotation.x = restPose.legLRotX + kneeL;
    if (bones.legR) bones.legR.rotation.x = restPose.legRRotX + kneeR;
    if (bones.hips) {
      bones.hips.position.y = restPose.hipsPosY + Math.abs(Math.sin(phase)) * 0.45 * gaitAmp;
    }
    if (bones.spine) {
      bones.spine.rotation.y = restPose.spineRotY + Math.cos(phase) * 0.07 * gaitAmp;
    }

    // 2. Shooting sharp recoil kickback (bounded relative to restPose)
    const shotAgeMs = nowMs - input.lastShotAt;
    let recoilCurve = 0;
    if (shotAgeMs >= 0 && shotAgeMs < 150) {
      recoilCurve = Math.sin((shotAgeMs / 150) * Math.PI);
    }
    if (bones.chest) bones.chest.rotation.x = restPose.chestRotX - recoilCurve * 0.09;
    if (bones.armR) bones.armR.rotation.x = restPose.armRRotX - recoilCurve * 0.18;
    if (bones.forearmR) bones.forearmR.rotation.x = restPose.forearmRRotX - recoilCurve * 0.22;

    // 3. Reloading (1.8s smooth magazine reach & insert)
    if (nowMs < input.reloadingUntil) {
      if (reloadStartRef.current === 0 || input.reloadingUntil - reloadStartRef.current > 2600) {
        reloadStartRef.current = nowMs;
      }
      const elapsedReload = Math.min(1.8, (nowMs - reloadStartRef.current) / 1000);
      const rp = elapsedReload / 1.8;
      const reachCurve = Math.sin(rp * Math.PI);
      if (bones.armL) {
        bones.armL.rotation.x = restPose.armLRotX + reachCurve * 0.35 - recoilCurve * 0.14;
        bones.armL.rotation.z = restPose.armLRotZ - reachCurve * 0.24;
      }
      if (bones.forearmL) {
        bones.forearmL.rotation.x = restPose.forearmLRotX + reachCurve * 0.42;
      }
      if (m4AmoNode) {
        const magDrop = rp < 0.45 ? rp / 0.45 : rp < 0.6 ? 1 : Math.max(0, 1 - (rp - 0.6) / 0.35);
        m4AmoNode.position.y = restPose.amoPosY - magDrop * magDropUnits;
      }
    } else {
      reloadStartRef.current = 0;
      if (bones.armL) {
        bones.armL.rotation.x = restPose.armLRotX - recoilCurve * 0.14;
        bones.armL.rotation.z = restPose.armLRotZ;
      }
      if (bones.forearmL) {
        bones.forearmL.rotation.x = restPose.forearmLRotX;
      }
      if (m4AmoNode) m4AmoNode.position.y = restPose.amoPosY;
    }

    // Muzzle flash near M4 barrel
    if (muzzleRef.current) {
      muzzleRef.current.visible = shotAgeMs >= 0 && shotAgeMs < 75;
    }
  });

  return (
    <group ref={rootRef}>
      <primitive object={wrapper} />
      <mesh ref={muzzleRef} position={[0.03, 1.33, -0.78]} visible={false} raycast={NOOP_RAYCAST}>
        <sphereGeometry args={[0.075, 6, 6]} />
        <meshBasicMaterial color="#fbbf24" />
      </mesh>
      {hasC4 && (
        <mesh position={[0, 1.08, 0.2]} raycast={NOOP_RAYCAST}>
          <boxGeometry args={[0.2, 0.26, 0.09]} />
          <meshStandardMaterial color="#b45309" roughness={0.7} />
        </mesh>
      )}
    </group>
  );
}

/**
 * Procedural tactical soldier fallback used when ct-swat.glb or t-soldier.glb
 * is absent or fails to load, ensuring zero crashes and consistent 1.8m scale.
 */
export function ProceduralCharacterFallback({
  team,
  weaponId,
  mode,
  animRef,
  hasC4,
}: {
  team: Team;
  weaponId: WeaponId;
  mode: "lobby" | "match";
  animRef?: React.MutableRefObject<CharacterAnimInput>;
  hasC4?: boolean;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Mesh>(null);
  const rightLegRef = useRef<THREE.Mesh>(null);
  const weaponGroupRef = useRef<THREE.Group>(null);
  const muzzleRef = useRef<THREE.Mesh>(null);
  const walkPhase = useRef(0);
  const deathProgress = useRef(0);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const input = animRef?.current;

    if (mode === "lobby" || !input) {
      if (rootRef.current) {
        rootRef.current.rotation.x = 0;
        rootRef.current.position.y = Math.sin(state.clock.elapsedTime * 1.6) * 0.012;
      }
      if (muzzleRef.current) muzzleRef.current.visible = false;
      return;
    }

    if (!input.alive) {
      deathProgress.current = Math.min(1, deathProgress.current + dt * 2.8);
      const eased = 1 - (1 - deathProgress.current) * (1 - deathProgress.current);
      if (rootRef.current) {
        rootRef.current.rotation.x = eased * (Math.PI / 2 - 0.05);
        rootRef.current.position.y = eased * 0.14;
      }
      if (muzzleRef.current) muzzleRef.current.visible = false;
      return;
    }

    if (deathProgress.current > 0) {
      deathProgress.current = 0;
      if (rootRef.current) {
        rootRef.current.rotation.x = 0;
        rootRef.current.position.y = 0;
      }
    }

    if (rootRef.current) {
      const targetScaleY = input.isCrouching ? 0.74 : 1.0;
      rootRef.current.scale.y = THREE.MathUtils.lerp(
        rootRef.current.scale.y,
        targetScaleY,
        Math.min(1, dt * 14)
      );
    }

    if (input.speed > 0.35) {
      walkPhase.current += dt * Math.min(12, input.speed * 2.1);
    } else {
      walkPhase.current = THREE.MathUtils.lerp(walkPhase.current, 0, dt * 8);
    }
    const swing = Math.sin(walkPhase.current) * 0.45 * (input.speed > 0.35 ? 1 : 0);
    if (leftLegRef.current) leftLegRef.current.rotation.x = swing;
    if (rightLegRef.current) rightLegRef.current.rotation.x = -swing;
    if (headRef.current) {
      headRef.current.rotation.x = THREE.MathUtils.clamp(input.pitch, -0.7, 0.7);
    }

    const shotAge = performance.now() - input.lastShotAt;
    if (weaponGroupRef.current) {
      const kick = shotAge >= 0 && shotAge < 120 ? Math.sin((shotAge / 120) * Math.PI) * 0.07 : 0;
      weaponGroupRef.current.position.z = -0.4 + kick;
    }
    if (muzzleRef.current) {
      muzzleRef.current.visible = shotAge >= 0 && shotAge < 75;
    }
  });

  const isT = team === "T";
  const torsoColor = isT ? "#a68b67" : "#1e3a5f";
  const vestColor = isT ? "#4a3e2e" : "#0f172a";
  const pantsColor = isT ? "#7d684a" : "#1e293b";
  const skinColor = "#d9a982";
  const helmetColor = isT ? "#292524" : "#172554";

  return (
    <group ref={rootRef}>
      <mesh ref={leftLegRef} position={[-0.13, 0.42, 0]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.18, 0.78, 0.2]} />
        <meshStandardMaterial color={pantsColor} roughness={0.85} />
      </mesh>
      <mesh ref={rightLegRef} position={[0.13, 0.42, 0]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.18, 0.78, 0.2]} />
        <meshStandardMaterial color={pantsColor} roughness={0.85} />
      </mesh>
      <mesh position={[0, 1.06, 0]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.46, 0.56, 0.26]} />
        <meshStandardMaterial color={torsoColor} roughness={0.8} />
      </mesh>
      <mesh position={[0, 1.08, 0]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.48, 0.42, 0.29]} />
        <meshStandardMaterial color={vestColor} roughness={0.7} />
      </mesh>
      <mesh position={[-0.29, 1.08, -0.14]} rotation={[0.75, 0, 0.2]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.14, 0.46, 0.14]} />
        <meshStandardMaterial color={torsoColor} roughness={0.8} />
      </mesh>
      <mesh position={[0.27, 1.08, -0.16]} rotation={[0.9, 0, -0.15]} raycast={NOOP_RAYCAST}>
        <boxGeometry args={[0.14, 0.46, 0.14]} />
        <meshStandardMaterial color={torsoColor} roughness={0.8} />
      </mesh>
      <group ref={headRef} position={[0, 1.53, 0]}>
        <mesh raycast={NOOP_RAYCAST}>
          <sphereGeometry args={[0.165, 12, 12]} />
          <meshStandardMaterial color={isT ? "#2c2520" : skinColor} roughness={0.65} />
        </mesh>
        {!isT ? (
          <mesh position={[0, 0.05, 0]} raycast={NOOP_RAYCAST}>
            <sphereGeometry args={[0.185, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.6]} />
            <meshStandardMaterial color={helmetColor} roughness={0.45} metalness={0.3} />
          </mesh>
        ) : (
          <mesh position={[0, -0.02, -0.09]} raycast={NOOP_RAYCAST}>
            <boxGeometry args={[0.18, 0.08, 0.12]} />
            <meshStandardMaterial color="#1c1917" roughness={0.8} />
          </mesh>
        )}
        <mesh position={[0, 0.03, -0.155]} raycast={NOOP_RAYCAST}>
          <boxGeometry args={[0.2, 0.06, 0.04]} />
          <meshStandardMaterial color="#0f172a" roughness={0.2} metalness={0.8} />
        </mesh>
      </group>
      <group ref={weaponGroupRef} position={[0.22, 1.07, -0.4]}>
        <WorldWeaponModel weaponId={weaponId} targetSize={0.65} />
        <mesh ref={muzzleRef} position={[0, 0.04, -0.36]} visible={false}>
          <sphereGeometry args={[0.085, 6, 6]} />
          <meshBasicMaterial color="#fbbf24" />
        </mesh>
      </group>
      {hasC4 && (
        <mesh position={[0, 1.08, 0.19]} raycast={NOOP_RAYCAST}>
          <boxGeometry args={[0.22, 0.28, 0.1]} />
          <meshStandardMaterial color="#b45309" roughness={0.7} />
        </mesh>
      )}
    </group>
  );
}

/**
 * Unified 3D Character component for both Lobby & Match actors.
 * Automatically loads ct-swat.glb or t-soldier.glb when present in public/models/,
 * falling back cleanly if the model file is not yet available.
 */
export function CharacterModel({
  team,
  weaponId,
  mode,
  animRef,
  hasC4,
}: {
  team: Team;
  weaponId: WeaponId;
  mode: "lobby" | "match";
  animRef?: React.MutableRefObject<CharacterAnimInput>;
  hasC4?: boolean;
}) {
  const ctAvailable = useModelAvailability("/models/ct-swat.glb");
  const tAvailable = useModelAvailability("/models/t-soldier.glb");

  const fallback = (
    <ProceduralCharacterFallback
      team={team}
      weaponId={weaponId}
      mode={mode}
      animRef={animRef}
      hasC4={hasC4}
    />
  );

  if (team === "CT") {
    if (ctAvailable) {
      return (
        <CharacterErrorBoundary fallback={fallback} resetKey="/models/ct-swat.glb">
          <Suspense fallback={fallback}>
            <CTSwatRigged weaponId={weaponId} mode={mode} animRef={animRef} hasC4={hasC4} />
          </Suspense>
        </CharacterErrorBoundary>
      );
    }
    if (tAvailable) {
      return (
        <CharacterErrorBoundary fallback={fallback} resetKey="/models/t-soldier.glb-ct">
          <Suspense fallback={fallback}>
            <TSoldierRigged team="CT" mode={mode} animRef={animRef} hasC4={hasC4} />
          </Suspense>
        </CharacterErrorBoundary>
      );
    }
    return fallback;
  }

  if (!tAvailable) {
    return fallback;
  }

  return (
    <CharacterErrorBoundary fallback={fallback} resetKey="/models/t-soldier.glb">
      <Suspense fallback={fallback}>
        <TSoldierRigged team="T" mode={mode} animRef={animRef} hasC4={hasC4} />
      </Suspense>
    </CharacterErrorBoundary>
  );
}

function WarmupCharacterInstance({ path, onReady }: { path: string; onReady: () => void }) {
  const gltf = useGLTF(path);
  const { wrapper } = useMemo(() => normalizeRiggedClone(gltf.scene), [gltf.scene]);

  useEffect(() => {
    onReady();
  }, [onReady]);

  return <primitive object={wrapper} />;
}

/**
 * Pre-renders & compiles shaders for both ct-swat.glb and t-soldier.glb behind the loading screen.
 */
export function AllCharactersWarmupGroup({ onAllSettled }: { onAllSettled: () => void }) {
  const ctAvailable = useModelAvailability("/models/ct-swat.glb");
  const tAvailable = useModelAvailability("/models/t-soldier.glb");
  const settledRef = useRef(new Set<string>());
  const notifiedRef = useRef(false);

  const markSettled = React.useCallback(
    (path: string) => {
      settledRef.current.add(path);
      if (!notifiedRef.current && settledRef.current.size >= CHARACTER_MODEL_PATHS.length) {
        notifiedRef.current = true;
        onAllSettled();
      }
    },
    [onAllSettled]
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      checkCharacterModelAvailable("/models/ct-swat.glb"),
      checkCharacterModelAvailable("/models/t-soldier.glb"),
    ]).then(([ctOk, tOk]) => {
      if (cancelled) return;
      if (!ctOk) markSettled("/models/ct-swat.glb");
      if (!tOk) markSettled("/models/t-soldier.glb");
    });
    const t = setTimeout(() => {
      if (!notifiedRef.current) {
        notifiedRef.current = true;
        onAllSettled();
      }
    }, 5500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [markSettled, onAllSettled]);

  return (
    <group position={[0.4, -0.5, -1.5]} scale={0.05}>
      {ctAvailable && (
        <CharacterErrorBoundary
          fallback={null}
          resetKey="/models/ct-swat.glb"
          onError={() => markSettled("/models/ct-swat.glb")}
        >
          <Suspense fallback={null}>
            <WarmupCharacterInstance
              path="/models/ct-swat.glb"
              onReady={() => markSettled("/models/ct-swat.glb")}
            />
          </Suspense>
        </CharacterErrorBoundary>
      )}
      {tAvailable && (
        <CharacterErrorBoundary
          fallback={null}
          resetKey="/models/t-soldier.glb"
          onError={() => markSettled("/models/t-soldier.glb")}
        >
          <Suspense fallback={null}>
            <WarmupCharacterInstance
              path="/models/t-soldier.glb"
              onReady={() => markSettled("/models/t-soldier.glb")}
            />
          </Suspense>
        </CharacterErrorBoundary>
      )}
    </group>
  );
}
