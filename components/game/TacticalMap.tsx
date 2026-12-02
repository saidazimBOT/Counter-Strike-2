"use client";

import React, { Component, Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useGLTF } from "@react-three/drei";
import {
  BARRIER_FENCE_PLACEMENTS,
  BUY_ZONES,
  CONCRETE_BARRIER_PLACEMENTS,
  DOOR_ROUND_PLACEMENTS,
  MAP_BOXES,
  MAP_HALF_SIZE,
  PLANT_ZONES,
  SANDBAG_PLACEMENTS,
  TIN_BARRICADE_PLACEMENTS,
  type ArenaPropPlacement,
  type BoxMaterialType,
} from "@/lib/mapData";

const NOOP_RAYCAST = () => {};
const _bBox = new THREE.Box3();
const _bSize = new THREE.Vector3();
const _bCenter = new THREE.Vector3();

class MapPropErrorBoundary extends Component<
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

const ARENA_PERIMETER_BUILDINGS: {
  pos: [number, number, number];
  rotY: number;
  size: number;
}[] = [
  // North edge (outside z = -46, facing +Z inward)
  { pos: [-34, 0, -55], rotY: 0, size: 17 },
  { pos: [-17, 0, -56], rotY: 0.05, size: 19 },
  { pos: [0, 0, -55], rotY: 0, size: 18 },
  { pos: [17, 0, -56], rotY: -0.05, size: 19 },
  { pos: [34, 0, -55], rotY: 0, size: 17 },
  // South edge (outside z = +46, facing -Z inward)
  { pos: [-34, 0, 55], rotY: Math.PI, size: 17 },
  { pos: [-17, 0, 56], rotY: Math.PI - 0.05, size: 19 },
  { pos: [0, 0, 55], rotY: Math.PI, size: 18 },
  { pos: [17, 0, 56], rotY: Math.PI + 0.05, size: 19 },
  { pos: [34, 0, 55], rotY: Math.PI, size: 17 },
  // West edge (outside x = -46, facing +X inward)
  { pos: [-55, 0, -34], rotY: Math.PI / 2, size: 17 },
  { pos: [-56, 0, -17], rotY: Math.PI / 2, size: 19 },
  { pos: [-55, 0, 0], rotY: Math.PI / 2, size: 18 },
  { pos: [-56, 0, 17], rotY: Math.PI / 2, size: 19 },
  { pos: [-55, 0, 34], rotY: Math.PI / 2, size: 17 },
  // East edge (outside x = +46, facing -X inward)
  { pos: [55, 0, -34], rotY: -Math.PI / 2, size: 17 },
  { pos: [56, 0, -17], rotY: -Math.PI / 2, size: 19 },
  { pos: [55, 0, 0], rotY: -Math.PI / 2, size: 18 },
  { pos: [56, 0, 17], rotY: -Math.PI / 2, size: 19 },
  { pos: [55, 0, 34], rotY: -Math.PI / 2, size: 17 },
];

function ArenaPerimeterBuildings() {
  const gltf = useGLTF("/models/building-green.glb");

  const instances = useMemo(() => {
    gltf.scene.updateMatrixWorld(true);
    _bBox.setFromObject(gltf.scene);
    _bBox.getSize(_bSize);
    _bBox.getCenter(_bCenter);
    const maxDim = Math.max(_bSize.x, _bSize.y, _bSize.z, 0.001);

    return ARENA_PERIMETER_BUILDINGS.map((spec) => {
      const clone = gltf.scene.clone(true);
      const scale = spec.size / maxDim;
      clone.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = false;
          obj.receiveShadow = false;
          obj.frustumCulled = false;
          obj.raycast = NOOP_RAYCAST;
        }
      });
      clone.scale.setScalar(scale);
      clone.position.set(
        -_bCenter.x * scale,
        -_bBox.min.y * scale,
        -_bCenter.z * scale
      );
      const group = new THREE.Group();
      group.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
      group.rotation.y = spec.rotY;
      group.add(clone);
      return group;
    });
  }, [gltf.scene]);

  return (
    <group>
      {instances.map((obj, idx) => (
        <primitive key={idx} object={obj} />
      ))}
    </group>
  );
}

function ArenaBarrierFences() {
  const gltf = useGLTF("/models/barrier-fence.glb");

  const instances = useMemo(() => {
    gltf.scene.updateMatrixWorld(true);
    _bBox.setFromObject(gltf.scene);
    _bBox.getSize(_bSize);
    _bBox.getCenter(_bCenter);
    const baseWidth = Math.max(_bSize.x, 0.001);
    const baseHeight = Math.max(_bSize.y, 0.001);

    return BARRIER_FENCE_PLACEMENTS.map((spec) => {
      const clone = gltf.scene.clone(true);
      const sx = spec.width / baseWidth;
      const sy = spec.height / baseHeight;
      const sz = Math.max(sx, sy);
      clone.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = false;
          obj.receiveShadow = false;
          obj.frustumCulled = false;
          obj.raycast = NOOP_RAYCAST;
        }
      });
      clone.scale.set(sx, sy, sz);
      clone.position.set(
        -_bCenter.x * sx,
        -_bBox.min.y * sy,
        -_bCenter.z * sz
      );
      const group = new THREE.Group();
      group.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
      group.rotation.y = spec.rotY;
      group.add(clone);
      return group;
    });
  }, [gltf.scene]);

  return (
    <group>
      {instances.map((obj, idx) => (
        <primitive key={idx} object={obj} />
      ))}
    </group>
  );
}

const CASTLE_GATE_PLACEMENTS: { pos: [number, number, number]; rotY: number }[] = [
  { pos: [0, 0, -43.95], rotY: 0 },
  { pos: [0, 0, 43.95], rotY: Math.PI },
];

function ArenaCastleGates() {
  const gltf = useGLTF("/models/castle-gate.glb");

  const instances = useMemo(() => {
    gltf.scene.updateMatrixWorld(true);
    _bBox.setFromObject(gltf.scene);
    _bBox.getSize(_bSize);
    _bBox.getCenter(_bCenter);
    const scale = 16 / Math.max(_bSize.x, 0.001);

    return CASTLE_GATE_PLACEMENTS.map((spec) => {
      const clone = gltf.scene.clone(true);
      clone.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = false;
          obj.receiveShadow = false;
          obj.frustumCulled = false;
          obj.raycast = NOOP_RAYCAST;
        }
      });
      clone.scale.setScalar(scale);
      clone.position.set(
        -_bCenter.x * scale,
        -_bBox.min.y * scale,
        -_bCenter.z * scale
      );
      const group = new THREE.Group();
      group.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
      group.rotation.y = spec.rotY;
      group.add(clone);
      return group;
    });
  }, [gltf.scene]);

  return (
    <group>
      {instances.map((obj, idx) => (
        <primitive key={idx} object={obj} />
      ))}
    </group>
  );
}

function createProceduralTexture(kind: BoxMaterialType | "sand_floor" | "site_a" | "site_b") {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  if (kind === "site_a" || kind === "site_b") {
    ctx.clearRect(0, 0, 256, 256);
    ctx.strokeStyle = "rgba(239, 68, 68, 0.9)";
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, 232, 232);
    ctx.fillStyle = "rgba(239, 68, 68, 0.16)";
    ctx.fillRect(12, 12, 232, 232);
    ctx.fillStyle = "rgba(239, 68, 68, 0.92)";
    ctx.font = "bold 148px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(kind === "site_a" ? "A" : "B", 128, 134);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  if (kind === "sand_floor") {
    ctx.fillStyle = "#d9c297";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3200; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const shade = Math.random() > 0.5 ? "rgba(180,150,105,0.22)" : "rgba(240,224,190,0.22)";
      ctx.fillStyle = shade;
      ctx.fillRect(x, y, 3, 3);
    }
    // Subtle sandstone tiles
    ctx.strokeStyle = "rgba(150, 125, 88, 0.16)";
    ctx.lineWidth = 2;
    for (let g = 0; g < 256; g += 64) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, g);
      ctx.lineTo(256, g);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(22, 22);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  if (kind === "crate") {
    ctx.fillStyle = "#9b6b3b";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "#6e4620";
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 242, 242);
    // Diagonal plank
    ctx.beginPath();
    ctx.moveTo(12, 12);
    ctx.lineTo(244, 244);
    ctx.stroke();
    ctx.lineWidth = 3;
    for (let y = 32; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
  } else if (kind === "wood_door") {
    ctx.fillStyle = "#6d4525";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "#472a13";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 248, 248);
    for (let x = 24; x < 256; x += 28) {
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
  } else if (kind === "metal") {
    ctx.fillStyle = "#415a70";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "#2b3e4f";
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 246);
    for (let y = 32; y < 256; y += 44) {
      ctx.fillStyle = "#54728c";
      ctx.fillRect(14, y, 228, 12);
    }
  } else {
    // sandstone / concrete
    ctx.fillStyle = kind === "concrete" ? "#b7a78d" : "#d4b789";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? "rgba(0,0,0,0.04)" : "rgba(255,255,255,0.05)";
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 4, 4);
    }
    ctx.strokeStyle = "rgba(110, 88, 56, 0.22)";
    ctx.lineWidth = 2;
    for (let y = 0; y < 256; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const ROCK_GRID_N = 12;
const ROCK_TILE_COUNT = ROCK_GRID_N * ROCK_GRID_N;

/**
 * Tiles Rock Path Square Thin across the entire 92x92 Dust2 floor
 * using a single InstancedMesh (1 draw call) for locked 60+ FPS.
 */
function ArenaRockPathFloor() {
  const gltf = useGLTF("/models/rock-path.glb");
  const instRef = useRef<THREE.InstancedMesh>(null);

  const { geometry, material, tileInfo } = useMemo(() => {
    gltf.scene.updateMatrixWorld(true);
    let foundMesh: THREE.Mesh | null = null;
    gltf.scene.traverse((obj) => {
      if (!foundMesh && (obj as THREE.Mesh).isMesh) {
        foundMesh = obj as THREE.Mesh;
      }
    });
    if (!foundMesh) return { geometry: null, material: null, tileInfo: null };

    const mesh = foundMesh as THREE.Mesh;
    const geom = mesh.geometry.clone();
    geom.applyMatrix4(mesh.matrixWorld);
    geom.computeBoundingBox();
    const box = geom.boundingBox!;
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const cellSpan = (MAP_HALF_SIZE * 2) / ROCK_GRID_N;
    const sx = cellSpan / Math.max(size.x, 0.001);
    const sz = cellSpan / Math.max(size.z, 0.001);
    const sy = 0.032 / Math.max(size.y, 0.001);

    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    return {
      geometry: geom,
      material: mat,
      tileInfo: { sx, sy, sz, cx: center.x, maxY: box.max.y, cz: center.z, cellSpan },
    };
  }, [gltf.scene]);

  useEffect(() => {
    const inst = instRef.current;
    if (!inst || !tileInfo) return;

    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let gx = 0; gx < ROCK_GRID_N; gx++) {
      for (let gz = 0; gz < ROCK_GRID_N; gz++) {
        const wx = -MAP_HALF_SIZE + (gx + 0.5) * tileInfo.cellSpan;
        const wz = -MAP_HALF_SIZE + (gz + 0.5) * tileInfo.cellSpan;
        const rotStep = ((gx * 7 + gz * 13) % 4) * (Math.PI / 2);

        dummy.position.set(
          wx - tileInfo.cx * tileInfo.sx,
          0.012 - tileInfo.maxY * tileInfo.sy,
          wz - tileInfo.cz * tileInfo.sz
        );
        dummy.rotation.set(0, rotStep, 0);
        dummy.scale.set(tileInfo.sx, tileInfo.sy, tileInfo.sz);
        dummy.updateMatrix();
        inst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
  }, [tileInfo]);

  useEffect(() => {
    return () => {
      geometry?.dispose();
    };
  }, [geometry]);

  if (!geometry || !material) return null;

  return (
    <instancedMesh
      ref={instRef}
      args={[geometry, material, ROCK_TILE_COUNT]}
      frustumCulled={false}
      raycast={NOOP_RAYCAST}
    />
  );
}

function InstancedMeshPart({
  geometry,
  material,
  matrices,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  matrices: THREE.Matrix4[];
}) {
  const ref = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const inst = ref.current;
    if (!inst) return;
    for (let i = 0; i < matrices.length; i++) {
      inst.setMatrixAt(i, matrices[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
  }, [matrices]);

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, matrices.length]}
      frustumCulled={false}
      raycast={NOOP_RAYCAST}
    />
  );
}

/**
 * Renders any static GLB prop list (walls, crates, sandbags, barriers, doors)
 * using one InstancedMesh per sub-mesh for locked 60+ FPS.
 */
function InstancedGLBPropLayer({
  path,
  placements,
  uprightZUp = false,
}: {
  path: string;
  placements: ArenaPropPlacement[];
  uprightZUp?: boolean;
}) {
  const gltf = useGLTF(path);

  const { parts, matrices } = useMemo(() => {
    gltf.scene.updateMatrixWorld(true);
    const fixMat = uprightZUp
      ? new THREE.Matrix4()
          .makeRotationY(Math.PI / 2)
          .multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2))
      : null;

    const totalBox = new THREE.Box3();
    const extracted: { geometry: THREE.BufferGeometry; material: THREE.Material }[] = [];

    gltf.scene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = Array.isArray(m.material) ? m.material[0] : m.material;
      if (!mat) return;
      const geom = m.geometry.clone();
      geom.applyMatrix4(m.matrixWorld);
      if (fixMat) geom.applyMatrix4(fixMat);
      geom.computeBoundingBox();
      if (geom.boundingBox) totalBox.union(geom.boundingBox);
      extracted.push({ geometry: geom, material: mat });
    });

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    totalBox.getSize(size);
    totalBox.getCenter(center);

    const baseW = Math.max(size.x, 0.001);
    const baseH = Math.max(size.y, 0.001);
    const baseD = Math.max(size.z, 0.001);

    const dummy = new THREE.Object3D();
    const offset = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const euler = new THREE.Euler();

    const matList = placements.map((p) => {
      const sx = p.width / baseW;
      const sy = p.height / baseH;
      const sz = p.depth / baseD;
      euler.set(0, p.rotY, 0);
      q.setFromEuler(euler);
      offset.set(-center.x * sx, -totalBox.min.y * sy, -center.z * sz).applyQuaternion(q);
      dummy.position.set(p.pos[0] + offset.x, p.pos[1] + offset.y, p.pos[2] + offset.z);
      dummy.quaternion.copy(q);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      return dummy.matrix.clone();
    });

    return { parts: extracted, matrices: matList };
  }, [gltf.scene, placements, uprightZUp]);

  useEffect(() => {
    return () => {
      parts.forEach((p) => p.geometry.dispose());
    };
  }, [parts]);

  if (placements.length === 0 || parts.length === 0) return null;

  return (
    <group>
      {parts.map((part, idx) => (
        <InstancedMeshPart
          key={idx}
          geometry={part.geometry}
          material={part.material}
          matrices={matrices}
        />
      ))}
    </group>
  );
}

const WALL_PLACEMENTS: ArenaPropPlacement[] = [];
const CRATE_PLACEMENTS: ArenaPropPlacement[] = [];

for (const b of MAP_BOXES) {
  if (b.hidden) continue;
  const w = b.maxX - b.minX;
  const h = b.maxY - b.minY;
  const d = b.maxZ - b.minZ;
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;

  if (b.material === "crate") {
    CRATE_PLACEMENTS.push({
      id: b.id,
      pos: [cx, b.minY, cz],
      rotY: 0,
      width: w,
      height: h,
      depth: d,
    });
  } else if (b.material === "sandstone") {
    const alongX = w >= d;
    const span = alongX ? w : d;
    const thickness = alongX ? d : w;
    const rotY = alongX ? 0 : Math.PI / 2;
    const segCount = Math.max(1, Math.round(span / 4.5));
    const segLen = span / segCount;

    for (let i = 0; i < segCount; i++) {
      const off = -span / 2 + segLen * (i + 0.5);
      WALL_PLACEMENTS.push({
        id: `${b.id}_s${i}`,
        pos: [alongX ? cx + off : cx, b.minY, alongX ? cz : cz + off],
        rotY,
        width: segLen,
        height: h,
        depth: thickness,
      });
    }
  }
}

export function TacticalMap() {
  const textures = useMemo(() => {
    return {
      sand_floor: createProceduralTexture("sand_floor"),
      sandstone: createProceduralTexture("sandstone"),
      crate: createProceduralTexture("crate"),
      wood_door: createProceduralTexture("wood_door"),
      metal: createProceduralTexture("metal"),
      concrete: createProceduralTexture("concrete"),
      site_a: createProceduralTexture("site_a"),
      site_b: createProceduralTexture("site_b"),
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(textures).forEach((tex) => tex?.dispose());
    };
  }, [textures]);

  return (
    <group>
      {/* Sunlit Dust2 Crisp Baked-Style Lighting (No heavy shadow maps) */}
      <hemisphereLight args={["#fff6e3", "#b89563", 1.05]} />
      <directionalLight position={[35, 58, 25]} intensity={1.35} color="#fff6e0" />
      <directionalLight position={[-30, 32, -25]} intensity={0.45} color="#cfe4f7" />

      {/* Desert Floor Base + 3D Rock Path Stone Tiles */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.025, 0]}>
        <planeGeometry args={[MAP_HALF_SIZE * 2 + 40, MAP_HALF_SIZE * 2 + 40]} />
        <meshStandardMaterial
          map={textures.sand_floor ?? undefined}
          color={textures.sand_floor ? "#ffffff" : "#d6be93"}
          roughness={0.92}
        />
      </mesh>
      <MapPropErrorBoundary>
        <Suspense fallback={null}>
          <ArenaRockPathFloor />
        </Suspense>
      </MapPropErrorBoundary>

      {/* Painted Bombsite Ground Zones (A & B) */}
      {PLANT_ZONES.map((zone) => (
        <mesh
          key={zone.id}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[zone.center[0], 0.035, zone.center[2]]}
        >
          <planeGeometry args={[zone.maxX - zone.minX, zone.maxZ - zone.minZ]} />
          <meshBasicMaterial
            map={zone.id === "A" ? textures.site_a ?? undefined : textures.site_b ?? undefined}
            transparent
            opacity={0.95}
            depthWrite={false}
          />
        </mesh>
      ))}

      {/* Subtle Buy Zone outlines at T and CT Spawn */}
      {(["T", "CT"] as const).map((team) => {
        const bz = BUY_ZONES[team];
        const w = bz.maxX - bz.minX;
        const d = bz.maxZ - bz.minZ;
        const cx = (bz.minX + bz.maxX) / 2;
        const cz = (bz.minZ + bz.maxZ) / 2;
        return (
          <mesh
            key={team}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[cx, 0.015, cz]}
          >
            <planeGeometry args={[w, d]} />
            <meshBasicMaterial
              color={team === "T" ? "#f59e0b" : "#38bdf8"}
              transparent
              opacity={0.07}
              depthWrite={false}
            />
          </mesh>
        );
      })}

      {/* All Remaining Authoritative Map Boxes (Concrete Catwalk/Roof) */}
      {MAP_BOXES.map((b) => {
        if (b.hidden || b.material === "sandstone" || b.material === "crate") return null;
        const w = b.maxX - b.minX;
        const h = b.maxY - b.minY;
        const d = b.maxZ - b.minZ;
        const cx = (b.minX + b.maxX) / 2;
        const cy = (b.minY + b.maxY) / 2;
        const cz = (b.minZ + b.maxZ) / 2;
        const tex =
          b.material === "wood_door"
            ? textures.wood_door
            : b.material === "metal"
              ? textures.metal
              : b.material === "concrete"
                ? textures.concrete
                : textures.sandstone;

        return (
          <mesh key={b.id} position={[cx, cy, cz]}>
            <boxGeometry args={[w, h, d]} />
            <meshStandardMaterial
              map={tex ?? undefined}
              color={b.color}
              roughness={b.material === "metal" ? 0.45 : 0.85}
              metalness={b.material === "metal" ? 0.5 : 0.05}
            />
          </mesh>
        );
      })}
      {/* Surrounding 3D Green-Roof Buildings, Walls, Crates, Sandbags, Barriers, Doors & Gates */}
      <MapPropErrorBoundary>
        <Suspense fallback={null}>
          <InstancedGLBPropLayer path="/models/wall-quaternius.glb" placements={WALL_PLACEMENTS} />
          <InstancedGLBPropLayer path="/models/crate-quaternius.glb" placements={CRATE_PLACEMENTS} />
          <InstancedGLBPropLayer path="/models/door-round.glb" placements={DOOR_ROUND_PLACEMENTS} />
          <InstancedGLBPropLayer path="/models/sandbag-wall.glb" placements={SANDBAG_PLACEMENTS} />
          <InstancedGLBPropLayer
            path="/models/concrete-barrier.glb"
            placements={CONCRETE_BARRIER_PLACEMENTS}
          />
          <InstancedGLBPropLayer
            path="/models/tin-barricade.glb"
            placements={TIN_BARRICADE_PLACEMENTS}
            uprightZUp
          />
          <ArenaPerimeterBuildings />
          <ArenaBarrierFences />
          <ArenaCastleGates />
        </Suspense>
      </MapPropErrorBoundary>
    </group>
  );
}
