"use client";

import React, { Component, Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { createPortal, useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import {
  ALL_GLB_MODEL_PATHS,
  getBarrelToNegZRotationY,
  WEAPON_CONFIG,
  type BarrelAxis,
  type WeaponId,
} from "@/lib/weapons";
import { useGameStore } from "@/store/gameStore";
import { runtimeState } from "@/lib/runtime";

let preloadedTriggered = false;

export function triggerWeaponPreload() {
  if (preloadedTriggered || typeof window === "undefined") return;
  preloadedTriggered = true;

  for (const path of ALL_GLB_MODEL_PATHS) {
    useGLTF.preload(path);
  }
}

export function usePreloadWeaponModels() {
  useEffect(() => {
    triggerWeaponPreload();
  }, []);
}

interface ErrorBoundaryProps {
  fallback: React.ReactNode;
  children: React.ReactNode;
  resetKey: string;
  onError?: () => void;
}

class GLTFErrorBoundary extends Component<ErrorBoundaryProps, { hasError: boolean }> {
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

function WarmupWeaponMesh({ path, onReady }: { path: string; onReady: () => void }) {
  const gltf = useGLTF(path);
  const clone = useMemo(() => {
    const c = gltf.scene.clone(true);
    c.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.frustumCulled = false;
      }
    });
    return c;
  }, [gltf.scene]);

  useEffect(() => {
    onReady();
  }, [onReady]);

  return <primitive object={clone} />;
}

export function AllWeaponsWarmupGroup({ onAllSettled }: { onAllSettled: () => void }) {
  const settledSet = useRef(new Set<string>());
  const notifiedRef = useRef(false);

  const markSettled = React.useCallback(
    (path: string) => {
      settledSet.current.add(path);
      if (!notifiedRef.current && settledSet.current.size >= ALL_GLB_MODEL_PATHS.length) {
        notifiedRef.current = true;
        onAllSettled();
      }
    },
    [onAllSettled]
  );

  // Safety fallback in case a model stalls
  useEffect(() => {
    const t = setTimeout(() => {
      if (!notifiedRef.current) {
        notifiedRef.current = true;
        onAllSettled();
      }
    }, 6000);
    return () => clearTimeout(t);
  }, [onAllSettled]);

  return (
    <group position={[0, -0.35, -1.2]} scale={0.08}>
      {ALL_GLB_MODEL_PATHS.map((path) => (
        <GLTFErrorBoundary
          key={path}
          fallback={null}
          resetKey={path}
          onError={() => markSettled(path)}
        >
          <Suspense fallback={null}>
            <WarmupWeaponMesh path={path} onReady={() => markSettled(path)} />
          </Suspense>
        </GLTFErrorBoundary>
      ))}
    </group>
  );
}

interface ModularPistolNodes {
  slide: THREE.Object3D | null;
  trigger: THREE.Object3D | null;
  mag: THREE.Object3D | null;
  chamber: THREE.Object3D | null;
}

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();

/**
 * Auto-normalizes any loaded .glb weapon using THREE.Box3:
 * 1. Centers the pivot at (0, 0, 0).
 * 2. Scales longest dimension to `targetSize`.
 * 3. Rotates Y so the barrel ALWAYS points strictly forward (-Z) and handle points down (-Y).
 */
function useNormalizedGLTF(
  modelPath: string,
  targetSize: number,
  barrelAxis: BarrelAxis
) {
  const gltf = useGLTF(modelPath);

  const normalized = useMemo(() => {
    const clone = gltf.scene.clone(true);
    clone.updateMatrixWorld(true);

    _box.setFromObject(clone);
    _box.getSize(_size);
    _box.getCenter(_center);

    const maxDim = Math.max(_size.x, _size.y, _size.z, 0.0001);
    const normScale = targetSize / maxDim;

    clone.position.set(
      -_center.x * normScale,
      -_center.y * normScale,
      -_center.z * normScale
    );
    clone.scale.setScalar(normScale);

    const nodes: ModularPistolNodes = {
      slide: null,
      trigger: null,
      mag: null,
      chamber: null,
    };

    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = false;
        child.receiveShadow = false;
        child.frustumCulled = false;
      }
      const lower = child.name.toLowerCase();
      if (!nodes.slide && (child.name === "Slide" || lower.includes("slide"))) nodes.slide = child;
      if (!nodes.trigger && (child.name === "Trigger" || lower.includes("trigger"))) {
        nodes.trigger = child;
      }
      if (!nodes.mag && (child.name === "Mag" || lower.includes("mag"))) nodes.mag = child;
      if (!nodes.chamber && (child.name === "Chamber" || lower.includes("chamber"))) {
        nodes.chamber = child;
      }
    });

    // Orient barrel strictly along -Z (away from camera), handle down (-Y)
    const wrapper = new THREE.Group();
    wrapper.rotation.y = getBarrelToNegZRotationY(barrelAxis);
    wrapper.add(clone);

    return {
      wrapper,
      nodes,
      slideRestX: nodes.slide ? nodes.slide.position.x : 0,
      triggerRestX: nodes.trigger ? nodes.trigger.position.x : 0,
      magRestY: nodes.mag ? nodes.mag.position.y : 0,
      chamberRestX: nodes.chamber ? nodes.chamber.position.x : 0,
    };
  }, [gltf.scene, targetSize, barrelAxis]);

  return normalized;
}

function NormalizedGLTFInstance({
  modelPath,
  targetSize,
  barrelAxis,
  animatePistol = false,
}: {
  modelPath: string;
  targetSize: number;
  barrelAxis: BarrelAxis;
  animatePistol?: boolean;
}) {
  const {
    wrapper,
    nodes,
    slideRestX,
    triggerRestX,
    magRestY,
    chamberRestX,
  } = useNormalizedGLTF(modelPath, targetSize, barrelAxis);

  useFrame(() => {
    const reloading = useGameStore.getState().reloading;
    const p = runtimeState.pistolAnimProgress;

    if (animatePistol) {
      // In ModularPistol raw local space, +X is barrel forward and +Y is up
      let slideKick = Math.sin(p * Math.PI) * 0.25;
      if (nodes.trigger) {
        nodes.trigger.position.x = triggerRestX - Math.sin(p * Math.PI) * 0.06;
      }
      if (nodes.chamber) {
        nodes.chamber.position.x = chamberRestX - Math.sin(p * Math.PI) * 0.1;
      }

      // Reload animation: Mag drops out & snaps back + slide racks at end
      if (nodes.mag) {
        if (reloading) {
          const rp = runtimeState.reloadProgress;
          let dropFactor = 0;
          if (rp < 0.4) {
            dropFactor = rp / 0.4;
          } else if (rp < 0.6) {
            dropFactor = 1;
          } else if (rp < 0.86) {
            dropFactor = 1 - (rp - 0.6) / 0.26;
          }
          nodes.mag.position.y = magRestY - dropFactor * 0.72;

          if (rp > 0.86) {
            const rack = Math.sin(((rp - 0.86) / 0.14) * Math.PI);
            slideKick = Math.max(slideKick, rack * 0.28);
          }
        } else {
          nodes.mag.position.y = magRestY;
        }
      }

      if (nodes.slide) {
        nodes.slide.position.x = slideRestX - slideKick;
      }
      return;
    }

    // Non-pistol weapons with a Mag mesh also drop & insert magazine on reload
    if (nodes.mag) {
      if (reloading) {
        const rp = runtimeState.reloadProgress;
        let dropFactor = 0;
        if (rp < 0.35) dropFactor = rp / 0.35;
        else if (rp < 0.6) dropFactor = 1;
        else if (rp < 0.88) dropFactor = 1 - (rp - 0.6) / 0.28;
        nodes.mag.position.y = magRestY - dropFactor * 0.55;
      } else {
        nodes.mag.position.y = magRestY;
      }
    }
  });

  return <primitive object={wrapper} />;
}

export function ProceduralWeaponFallback({ weaponId }: { weaponId: WeaponId }) {
  if (weaponId === "C4") {
    return (
      <group>
        <mesh>
          <boxGeometry args={[0.16, 0.07, 0.14]} />
          <meshStandardMaterial color="#5c5346" roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.04, 0]}>
          <boxGeometry args={[0.09, 0.015, 0.06]} />
          <meshStandardMaterial color="#1e293b" roughness={0.4} />
        </mesh>
      </group>
    );
  }

  if (weaponId === "Hand_grenade" || weaponId === "Molotov") {
    return (
      <mesh>
        <sphereGeometry args={[0.06, 10, 10]} />
        <meshStandardMaterial
          color={weaponId === "Molotov" ? "#92400e" : "#365314"}
          roughness={0.5}
        />
      </mesh>
    );
  }

  const isPistol = WEAPON_CONFIG[weaponId].category === "pistol";
  const length = isPistol ? 0.24 : 0.6;
  return (
    <group>
      <mesh>
        <boxGeometry args={[0.045, 0.065, length * 0.6]} />
        <meshStandardMaterial color="#27272a" roughness={0.45} metalness={0.7} />
      </mesh>
      <mesh position={[0, 0.012, -length * 0.38]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.012, 0.012, length * 0.45, 8]} />
        <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.85} />
      </mesh>
      <mesh position={[0, -0.065, length * 0.15]} rotation={[0.2, 0, 0]}>
        <boxGeometry args={[0.035, 0.1, 0.04]} />
        <meshStandardMaterial color="#334155" roughness={0.75} />
      </mesh>
    </group>
  );
}

/**
 * Shared world-space normalized weapon renderer (barrel always faces -Z)
 * used for 3rd-person bots, dropped weapons, planted C4, and flying throwables.
 */
export function WorldWeaponModel({
  weaponId,
  targetSize,
}: {
  weaponId: WeaponId;
  targetSize?: number;
}) {
  const def = WEAPON_CONFIG[weaponId];
  const fallback = <ProceduralWeaponFallback weaponId={weaponId} />;

  return (
    <GLTFErrorBoundary fallback={fallback} resetKey={def.modelPath}>
      <Suspense fallback={fallback}>
        <NormalizedGLTFInstance
          modelPath={def.modelPath}
          targetSize={targetSize ?? def.viewModel.targetSize}
          barrelAxis={def.viewModel.barrelAxis}
        />
      </Suspense>
    </GLTFErrorBoundary>
  );
}

/**
 * Dedicated First-Person Viewmodel rendered in an isolated Three.js scene with
 * depth-buffer clearing (`gl.clearDepth()`) so weapons NEVER clip into walls or crates.
 */
export function WeaponViewModel() {
  usePreloadWeaponModels();

  const { size, camera } = useThree();
  const vmScene = useMemo(() => new THREE.Scene(), []);
  const vmCamera = useMemo(() => {
    const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.01, 10);
    cam.position.set(0, 0, 0);
    return cam;
  }, []);

  const weaponPivotRef = useRef<THREE.Group>(null);
  const muzzleRef = useRef<THREE.Group>(null);
  const prevYaw = useRef(0);
  const prevPitch = useRef(0);
  const swayX = useRef(0);
  const swayY = useRef(0);
  const lastWeaponId = useRef<WeaponId | null>(null);

  const activeSlot = useGameStore((s) => s.activeSlot);
  const slots = useGameStore((s) => s.slots);
  const reloading = useGameStore((s) => s.reloading);
  const alive = useGameStore((s) => s.alive);
  const screen = useGameStore((s) => s.screen);
  const playerTeam = useGameStore((s) => s.playerTeam);
  const viewmodelCompiled = useGameStore((s) => s.viewmodelCompiled);

  const vmWarmupSettledRef = useRef(false);
  const vmWarmupStepRef = useRef(0);

  const weaponId: WeaponId = slots[activeSlot] ?? slots[2] ?? "ModularPistol";
  const def = WEAPON_CONFIG[weaponId];

  useEffect(() => {
    if (lastWeaponId.current !== weaponId) {
      lastWeaponId.current = weaponId;
      runtimeState.equipAnimProgress = 0;
    }
  }, [weaponId]);

  useEffect(() => {
    vmCamera.aspect = size.width / Math.max(1, size.height);
    vmCamera.updateProjectionMatrix();
  }, [size.width, size.height, vmCamera]);

  // Render priority 1: draws main world scene, clears depth, then draws crisp viewmodel
  useFrame((state, delta) => {
    const dt = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.05) : 0.016;
    const { gl, scene } = state;
    if (gl.getContext().isContextLost()) return;

    if (runtimeState.equipAnimProgress < 1) {
      runtimeState.equipAnimProgress = Math.min(1, runtimeState.equipAnimProgress + dt * 5.0);
    }
    if (runtimeState.pistolAnimProgress > 0) {
      runtimeState.pistolAnimProgress = Math.max(0, runtimeState.pistolAnimProgress - dt * 10.0);
    }
    if (runtimeState.shotKick > 0) {
      runtimeState.shotKick = Math.max(0, runtimeState.shotKick - dt * 11.5);
    }

    const canAds =
      !reloading &&
      alive &&
      (def.category === "rifle" ||
        def.category === "smg" ||
        def.category === "sniper" ||
        def.category === "shotgun" ||
        def.category === "pistol");
    const targetAds = runtimeState.aiming && canAds ? 1 : 0;
    runtimeState.adsFactor = THREE.MathUtils.lerp(runtimeState.adsFactor, targetAds, dt * 14);

    if (screen === "playing" && camera instanceof THREE.PerspectiveCamera) {
      const targetWorldFov = THREE.MathUtils.lerp(74, def.viewModel.adsFov, runtimeState.adsFactor);
      if (Math.abs(camera.fov - targetWorldFov) > 0.05) {
        camera.fov = targetWorldFov;
        camera.updateProjectionMatrix();
      }
      const targetVmFov = THREE.MathUtils.lerp(66, Math.max(48, def.viewModel.adsFov), runtimeState.adsFactor);
      if (Math.abs(vmCamera.fov - targetVmFov) > 0.05) {
        vmCamera.fov = targetVmFov;
        vmCamera.updateProjectionMatrix();
      }
    }

    // Sway & movement bob
    const dyaw = runtimeState.yaw - prevYaw.current;
    const dpitch = runtimeState.pitch - prevPitch.current;
    prevYaw.current = runtimeState.yaw;
    prevPitch.current = runtimeState.pitch;

    const swayScale = 1 - runtimeState.adsFactor * 0.72;
    swayX.current = THREE.MathUtils.lerp(
      swayX.current,
      THREE.MathUtils.clamp(dyaw * 0.42 * swayScale, -0.032, 0.032),
      dt * 12
    );
    swayY.current = THREE.MathUtils.lerp(
      swayY.current,
      THREE.MathUtils.clamp(-dpitch * 0.42 * swayScale, -0.032, 0.032),
      dt * 12
    );

    const speedFactor = THREE.MathUtils.clamp(runtimeState.moveSpeed / 6.2, 0, 1) * swayScale;
    const t = state.clock.elapsedTime;
    const bobX = Math.cos(t * 9.5) * 0.01 * speedFactor;
    const bobY = Math.abs(Math.sin(t * 9.5)) * 0.012 * speedFactor;

    const recoilKick = Math.min(
      0.088,
      runtimeState.recoilPitch * 0.26 + runtimeState.shotKick * 0.048
    );
    const recoilRotX = recoilKick * 1.45 + runtimeState.shotKick * 0.072;
    const equipDip = (1 - runtimeState.equipAnimProgress) * -0.16;
    const reloadWave = reloading ? Math.sin(runtimeState.reloadProgress * Math.PI) : 0;
    const reloadDip = reloadWave * -0.115;
    const reloadRoll = reloadWave * 0.42;
    const reloadYaw = reloadWave * 0.16;

    const baseX = THREE.MathUtils.lerp(
      def.viewModel.position[0],
      def.viewModel.adsPosition[0],
      runtimeState.adsFactor
    );
    const baseY = THREE.MathUtils.lerp(
      def.viewModel.position[1],
      def.viewModel.adsPosition[1],
      runtimeState.adsFactor
    );
    const baseZ = THREE.MathUtils.lerp(
      def.viewModel.position[2],
      def.viewModel.adsPosition[2],
      runtimeState.adsFactor
    );

    if (weaponPivotRef.current) {
      weaponPivotRef.current.position.set(
        baseX + swayX.current + bobX,
        baseY + swayY.current - bobY + equipDip + reloadDip,
        baseZ + recoilKick
      );
      weaponPivotRef.current.rotation.set(
        def.viewModel.rotation[0] + recoilRotX,
        def.viewModel.rotation[1] + reloadYaw,
        def.viewModel.rotation[2] + reloadRoll
      );
    }

    const showFlash = performance.now() < runtimeState.muzzleFlashUntil;
    if (muzzleRef.current) {
      muzzleRef.current.visible =
        showFlash && def.category !== "c4" && def.category !== "grenade";
      if (showFlash) {
        muzzleRef.current.rotation.z = Math.random() * Math.PI * 2;
      }
    }

    // Pass 1: World scene
    gl.autoClear = true;
    gl.render(scene, camera);

    // Warm up ALL weapon meshes/materials in vmScene during the loading screen
    const storeNow = useGameStore.getState();
    if (!storeNow.viewmodelCompiled && vmWarmupSettledRef.current) {
      vmWarmupStepRef.current += 1;
      if (vmWarmupStepRef.current === 1) {
        storeNow.setPreloadState(88, "Compiling Shaders...");
        gl.compile(vmScene, vmCamera);
      } else if (vmWarmupStepRef.current === 2) {
        gl.autoClear = false;
        gl.clearDepth();
        gl.render(vmScene, vmCamera);
        gl.autoClear = true;
        storeNow.setPreloadState(94, "Compiling Shaders...");
      } else if (vmWarmupStepRef.current >= 3) {
        storeNow.markViewmodelCompiled();
      }
      return;
    }

    // Pass 2: Dedicated depth-cleared viewmodel pass
    const hideForSniperScope = def.category === "sniper" && runtimeState.adsFactor > 0.65;
    if (screen === "playing" && alive && !hideForSniperScope) {
      gl.autoClear = false;
      gl.clearDepth();
      gl.render(vmScene, vmCamera);
      gl.autoClear = true;
    }
  }, 1);

  const isAnimatedPistol = weaponId === "ModularPistol" || weaponId === "Pistol_1";
  const fallback = <ProceduralWeaponFallback weaponId={weaponId} />;
  const sleeveColor = playerTeam === "CT" ? "#1e3a5f" : "#6b573e";
  const gloveColor = playerTeam === "CT" ? "#0f172a" : "#292524";
  const skinColor = "#d9a982";
  const showTwoHandGrip =
    def.category === "rifle" ||
    def.category === "smg" ||
    def.category === "sniper" ||
    def.category === "shotgun";

  return createPortal(
    <>
      <hemisphereLight args={["#fff8ea", "#8b7355", 1.15]} />
      <directionalLight position={[2.5, 4.5, 3]} intensity={1.35} color="#fff7e6" />
      {!viewmodelCompiled && (
        <AllWeaponsWarmupGroup
          onAllSettled={() => {
            vmWarmupSettledRef.current = true;
          }}
        />
      )}
      <group ref={weaponPivotRef} position={def.viewModel.position} rotation={def.viewModel.rotation}>
        <GLTFErrorBoundary fallback={fallback} resetKey={def.modelPath}>
          <Suspense fallback={fallback}>
            <NormalizedGLTFInstance
              modelPath={def.modelPath}
              targetSize={def.viewModel.targetSize}
              barrelAxis={def.viewModel.barrelAxis}
              animatePistol={isAnimatedPistol}
            />
          </Suspense>
        </GLTFErrorBoundary>

        {/* Tactical First-Person Gloved Hands & Forearms */}
        <group>
          {/* Right Hand / Forearm on Grip */}
          <mesh position={[0.04, -0.1, 0.22]} rotation={[0.45, -0.18, 0.1]}>
            <boxGeometry args={[0.068, 0.068, 0.28]} />
            <meshStandardMaterial color={sleeveColor} roughness={0.82} />
          </mesh>
          <mesh position={[0.01, -0.055, 0.095]} rotation={[0.22, -0.08, 0]}>
            <boxGeometry args={[0.056, 0.054, 0.095]} />
            <meshStandardMaterial color={gloveColor} roughness={0.65} />
          </mesh>
          {playerTeam === "T" && (
            <mesh position={[0.01, -0.05, 0.048]}>
              <boxGeometry args={[0.052, 0.044, 0.032]} />
              <meshStandardMaterial color={skinColor} roughness={0.65} />
            </mesh>
          )}

          {/* Left Support Forearm & Hand for Two-Handed Weapons / Pistol */}
          <mesh
            position={showTwoHandGrip ? [-0.14, -0.11, 0.08] : [-0.08, -0.12, 0.18]}
            rotation={showTwoHandGrip ? [0.22, -0.52, -0.18] : [0.35, -0.35, -0.15]}
          >
            <boxGeometry args={[0.064, 0.064, 0.3]} />
            <meshStandardMaterial color={sleeveColor} roughness={0.82} />
          </mesh>
          <mesh
            position={showTwoHandGrip ? [-0.025, -0.055, -0.11] : [-0.01, -0.075, 0.095]}
            rotation={[0.15, -0.22, 0]}
          >
            <boxGeometry args={[0.056, 0.048, 0.09]} />
            <meshStandardMaterial color={gloveColor} roughness={0.65} />
          </mesh>
        </group>

        {/* Crisp Muzzle Flash */}
        <group ref={muzzleRef} position={def.viewModel.muzzleLocalOffset} visible={false}>
          <mesh>
            <planeGeometry args={[0.14, 0.14]} />
            <meshBasicMaterial
              color="#fbbf24"
              transparent
              opacity={0.92}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 4]}>
            <planeGeometry args={[0.11, 0.11]} />
            <meshBasicMaterial
              color="#fef08a"
              transparent
              opacity={0.95}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </group>
      </group>
    </>,
    vmScene
  );
}
