"use client";

import React, { Component, Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { SkeletonUtils } from "three-stdlib";
import { useGameStore } from "@/store/gameStore";
import { LOBBY_PROP_MODEL_PATHS } from "@/lib/weapons";
import { runtimeState } from "@/lib/runtime";
import { CharacterModel } from "./CharacterModel";

export const LOBBY_ORIGIN_Y = 100;

const _propBox = new THREE.Box3();
const _propSize = new THREE.Vector3();
const _propCenter = new THREE.Vector3();

export function preloadLobbyProps() {
  if (typeof window === "undefined") return;
  for (const path of LOBBY_PROP_MODEL_PATHS) {
    useGLTF.preload(path);
  }
}

class PropErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

/**
 * Static normalized GLB prop placed cleanly with bottom at y = 0.
 * Never animates or moves (zero useFrame cost).
 */
function StaticLobbyProp({
  path,
  targetSize,
  position,
  rotation = [0, 0, 0],
}: {
  path: string;
  targetSize: number;
  position: [number, number, number];
  rotation?: [number, number, number];
}) {
  const gltf = useGLTF(path);

  const object = useMemo(() => {
    const clone = SkeletonUtils.clone(gltf.scene);
    clone.updateMatrixWorld(true);

    _propBox.setFromObject(clone);
    _propBox.getSize(_propSize);
    _propBox.getCenter(_propCenter);

    const maxDim = Math.max(_propSize.x, _propSize.y, _propSize.z, 0.001);
    const scale = targetSize / maxDim;

    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = false;
        child.receiveShadow = false;
        child.frustumCulled = false;
      }
    });

    const wrapper = new THREE.Group();
    clone.scale.setScalar(scale);
    clone.position.set(
      -_propCenter.x * scale,
      -_propBox.min.y * scale,
      -_propCenter.z * scale
    );
    wrapper.add(clone);
    return wrapper;
  }, [gltf.scene, targetSize]);

  return <primitive object={object} position={position} rotation={rotation} />;
}

function createLobbyGroundTextures() {
  if (typeof document === "undefined") return { ground: null, road: null };

  // Asphalt / concrete courtyard texture
  const gc = document.createElement("canvas");
  gc.width = 256;
  gc.height = 256;
  const gctx = gc.getContext("2d");
  if (gctx) {
    gctx.fillStyle = "#26303d";
    gctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1800; i++) {
      gctx.fillStyle = Math.random() > 0.5 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.08)";
      gctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
    }
    gctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    gctx.lineWidth = 2;
    for (let g = 0; g < 256; g += 64) {
      gctx.beginPath();
      gctx.moveTo(g, 0);
      gctx.lineTo(g, 256);
      gctx.stroke();
      gctx.beginPath();
      gctx.moveTo(0, g);
      gctx.lineTo(256, g);
      gctx.stroke();
    }
  }
  const groundTex = new THREE.CanvasTexture(gc);
  groundTex.wrapS = THREE.RepeatWrapping;
  groundTex.wrapT = THREE.RepeatWrapping;
  groundTex.repeat.set(22, 22);
  groundTex.colorSpace = THREE.SRGBColorSpace;

  // City asphalt street with subtle dashed center line
  const rc = document.createElement("canvas");
  rc.width = 256;
  rc.height = 256;
  const rctx = rc.getContext("2d");
  if (rctx) {
    rctx.fillStyle = "#202733";
    rctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1200; i++) {
      rctx.fillStyle = Math.random() > 0.5 ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.08)";
      rctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    rctx.fillStyle = "rgba(245, 158, 11, 0.55)";
    rctx.fillRect(40, 122, 72, 10);
    rctx.fillRect(156, 122, 72, 10);
  }
  const roadTex = new THREE.CanvasTexture(rc);
  roadTex.wrapS = THREE.RepeatWrapping;
  roadTex.wrapT = THREE.RepeatWrapping;
  roadTex.repeat.set(14, 1);
  roadTex.colorSpace = THREE.SRGBColorSpace;

  return { ground: groundTex, road: roadTex };
}

interface GreenBuildingSpec {
  pos: [number, number, number];
  rotY: number;
  size: number;
}

// 3D Building Green structures surrounding the Lobby yard & street perimeter
const LOBBY_GREEN_BUILDINGS: GreenBuildingSpec[] = [
  // Left street perimeter (facing inward/forward toward yard)
  { pos: [-14.5, -0.04, -5.5], rotY: Math.PI / 2, size: 12.5 },
  { pos: [-15.5, -0.04, -15.5], rotY: Math.PI / 2.3, size: 14.5 },
  { pos: [-15.0, -0.04, -25.5], rotY: Math.PI / 3, size: 16.0 },
  // Right street perimeter (facing inward/forward toward yard)
  { pos: [14.5, -0.04, -6.0], rotY: -Math.PI / 2, size: 13.0 },
  { pos: [15.5, -0.04, -16.0], rotY: -Math.PI / 2.3, size: 15.0 },
  { pos: [15.0, -0.04, -26.0], rotY: -Math.PI / 3, size: 16.5 },
  // Background city skyline behind the Farmhouse (facing +Z toward camera)
  { pos: [-10.0, -0.04, -33.5], rotY: 0.08, size: 17.5 },
  { pos: [0.0, -0.04, -35.5], rotY: 0, size: 19.5 },
  { pos: [10.5, -0.04, -33.5], rotY: -0.08, size: 18.0 },
  { pos: [-21.5, -0.04, -33.0], rotY: 0.25, size: 20.0 },
  { pos: [21.5, -0.04, -33.0], rotY: -0.25, size: 20.0 },
];

const FERN_PLACEMENTS: {
  pos: [number, number, number];
  rotY: number;
  size: number;
}[] = [
  { pos: [-6.4, -0.04, -13.6], rotY: 0.4, size: 1.35 },
  { pos: [-1.1, -0.04, -15.2], rotY: 1.9, size: 1.25 },
  { pos: [1.4, -0.04, -15.6], rotY: 0.9, size: 1.45 },
  { pos: [6.2, -0.04, -15.4], rotY: 2.5, size: 1.55 },
  { pos: [-7.8, -0.04, -9.8], rotY: 1.2, size: 1.2 },
  { pos: [6.8, -0.04, -10.8], rotY: 2.8, size: 1.3 },
];

const STREETLAMP_XS = [-8.5, -2.0, 4.5, 10.5];

export function LobbyScene() {
  const screen = useGameStore((s) => s.screen);
  const splashDismissed = useGameStore((s) => s.splashDismissed);
  const playerTeam = useGameStore((s) => s.playerTeam);

  const { camera } = useThree();
  const agentPivotRef = useRef<THREE.Group>(null);
  const currentYawRef = useRef(Math.PI);

  const textures = useMemo(() => createLobbyGroundTextures(), []);

  useEffect(() => {
    return () => {
      textures.ground?.dispose();
      textures.road?.dispose();
    };
  }, [textures]);

  useEffect(() => {
    if (screen === "menu") {
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = 44;
        camera.updateProjectionMatrix();
      }
      camera.position.set(0, LOBBY_ORIGIN_Y + 1.26, 3.45);
      camera.lookAt(0, LOBBY_ORIGIN_Y + 0.94, 0);
    } else {
      if (camera instanceof THREE.PerspectiveCamera && camera.fov !== 74) {
        camera.fov = 74;
        camera.updateProjectionMatrix();
      }
    }
  }, [screen, camera]);

  useFrame((state, delta) => {
    if (screen !== "menu") return;
    const dt = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.05) : 0.016;
    const t = state.clock.elapsedTime;

    // Subtle heroic camera idle sway
    const targetCamX = Math.sin(t * 0.42) * 0.1;
    const targetCamY = LOBBY_ORIGIN_Y + 1.26 + Math.sin(t * 0.65) * 0.02;
    const targetCamZ = 3.45 + Math.cos(t * 0.35) * 0.05;

    camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX, dt * 4);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY, dt * 4);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetCamZ, dt * 4);
    camera.lookAt(0, LOBBY_ORIGIN_Y + 0.94, 0);

    // Smooth drag-to-rotate agent yaw
    if (agentPivotRef.current) {
      const desiredYaw = Math.PI + runtimeState.lobbyAgentYaw;
      currentYawRef.current = THREE.MathUtils.lerp(
        currentYawRef.current,
        desiredYaw,
        Math.min(1, dt * 12)
      );
      agentPivotRef.current.rotation.y = currentYawRef.current;
    }
  });

  const visible = screen === "menu" && splashDismissed;
  const accentColor = playerTeam === "CT" ? "#38bdf8" : "#f97316";
  const rimColor = playerTeam === "CT" ? "#60a5fa" : "#fb923c";

  return (
    <group position={[0, LOBBY_ORIGIN_Y, 0]} visible={visible}>
      {/* Warm CS2 Dusk City + Tactical Studio Lighting */}
      <hemisphereLight args={["#cbd5e1", "#1e293b", 1.35]} />
      <directionalLight position={[6, 11, 7]} intensity={2.1} color="#fff1dc" />
      <directionalLight position={[-8, 6, -4]} intensity={1.45} color={rimColor} />
      <pointLight position={[0, 2.7, 1.8]} intensity={3.0} distance={10} color="#fef3c7" />
      <pointLight position={[0, 0.35, -1.5]} intensity={3.2} distance={8} color={accentColor} />
      {/* Dedicated front/side light illuminating the Tank tracks, hull & Farmhouse yard */}
      <pointLight position={[-3.8, 3.2, -6.2]} intensity={16} distance={18} color="#fde68a" />
      <pointLight position={[3.2, 4.5, -14.5]} intensity={18} distance={24} color="#ffdfb3" />

      {/* Warm Sunset Horizon Glow Backdrop Band */}
      <mesh position={[0, 5.5, -56]}>
        <planeGeometry args={[140, 24]} />
        <meshBasicMaterial color="#334155" transparent opacity={0.45} />
      </mesh>
      <mesh position={[0, 1.2, -55]}>
        <planeGeometry args={[140, 5.5]} />
        <meshBasicMaterial color="#ea580c" transparent opacity={0.14} />
      </mesh>

      {/* Textured Courtyard Ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, -18]}>
        <planeGeometry args={[110, 110]} />
        <meshStandardMaterial
          map={textures.ground ?? undefined}
          color="#b8c4d4"
          roughness={0.85}
          metalness={0.12}
        />
      </mesh>

      {/* City Asphalt Road + Concrete Sidewalk Curbs in front of Farmhouse */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, -9.8]}>
        <planeGeometry args={[52, 5.8]} />
        <meshStandardMaterial
          map={textures.road ?? undefined}
          color="#d1d5db"
          roughness={0.88}
        />
      </mesh>
      <mesh position={[0, 0.01, -12.85]}>
        <boxGeometry args={[52, 0.08, 0.45]} />
        <meshStandardMaterial color="#64748b" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.01, -6.75]}>
        <boxGeometry args={[52, 0.08, 0.45]} />
        <meshStandardMaterial color="#64748b" roughness={0.8} />
      </mesh>

      {/* Low Concrete Yard Walls flanking the Farmhouse compound */}
      <mesh position={[-5.2, 0.55, -17.2]}>
        <boxGeometry args={[9.5, 1.15, 0.45]} />
        <meshStandardMaterial color="#475569" roughness={0.85} />
      </mesh>
      <mesh position={[10.5, 0.55, -17.2]}>
        <boxGeometry args={[7.5, 1.15, 0.45]} />
        <meshStandardMaterial color="#475569" roughness={0.85} />
      </mesh>

      {/* City Streetlamps along the Road */}
      {STREETLAMP_XS.map((lx) => (
        <group key={lx} position={[lx, -0.04, -12.85]}>
          <mesh position={[0, 2.2, 0]}>
            <cylinderGeometry args={[0.055, 0.08, 4.4, 8]} />
            <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.45} />
          </mesh>
          <mesh position={[0, 4.35, 0.35]}>
            <boxGeometry args={[0.16, 0.08, 0.8]} />
            <meshStandardMaterial color="#475569" metalness={0.5} roughness={0.4} />
          </mesh>
          <mesh position={[0, 4.28, 0.68]}>
            <sphereGeometry args={[0.11, 8, 8]} />
            <meshBasicMaterial color="#fde68a" />
          </mesh>
        </group>
      ))}

      {/* Hero Pedestal / Circular Tactical Dais */}
      <mesh position={[0, -0.02, 0]}>
        <cylinderGeometry args={[1.15, 1.28, 0.04, 48]} />
        <meshStandardMaterial color="#182131" roughness={0.4} metalness={0.75} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
        <ringGeometry args={[1.08, 1.14, 48]} />
        <meshBasicMaterial color={accentColor} transparent opacity={0.85} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]}>
        <ringGeometry args={[1.55, 1.58, 48]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.14} />
      </mesh>

      {/* Background Scenic Compound: Static Distant Farmhouse + Tank in Front/Beside + Ferns */}
      <PropErrorBoundary>
        <Suspense fallback={null}>
          {/* Static Farmhouse in the distance (never moves) */}
          <StaticLobbyProp
            path="/models/lobby-farmhouse.glb"
            targetSize={9.4}
            position={[3.4, -0.04, -19.8]}
            rotation={[0, -0.34, 0]}
          />

          {/* Tank positioned directly on the road in front & alongside the Farmhouse */}
          <StaticLobbyProp
            path="/models/lobby-tank.glb"
            targetSize={5.8}
            position={[-3.4, -0.03, -9.8]}
            rotation={[0, 0.56, 0]}
          />

          {/* Ferns scattered neatly around the farmhouse, yard walls, and street */}
          {FERN_PLACEMENTS.map((f, idx) => (
            <StaticLobbyProp
              key={idx}
              path="/models/lobby-fern.glb"
              targetSize={f.size}
              position={f.pos}
              rotation={[0, f.rotY, 0]}
            />
          ))}
          {/* 3D Building Green city structures surrounding the Lobby perimeter */}
          {LOBBY_GREEN_BUILDINGS.map((b, idx) => (
            <StaticLobbyProp
              key={`bg-${idx}`}
              path="/models/building-green.glb"
              targetSize={b.size}
              position={b.pos}
              rotation={[0, b.rotY, 0]}
            />
          ))}
        </Suspense>
      </PropErrorBoundary>

      {/* Live Selected Team 3D Agent (drag to rotate) */}
      <group ref={agentPivotRef} position={[0, 0, 0]} rotation={[0, Math.PI, 0]}>
        <CharacterModel
          key={playerTeam}
          team={playerTeam}
          weaponId={playerTeam === "CT" ? "AssaultRifle_02" : "AssaultRifle_01"}
          mode="lobby"
        />
      </group>
    </group>
  );
}
