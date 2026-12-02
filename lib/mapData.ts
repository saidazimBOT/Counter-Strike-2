import * as THREE from "three";
import type { Team } from "./weapons";

export type BoxMaterialType = "sandstone" | "crate" | "wood_door" | "metal" | "concrete" | "ramp";

export interface MapBox {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  material: BoxMaterialType;
  color: string;
  tag?: string;
  /** Skip rendering sandstone box (e.g., replaced visually by a 3D barrier fence GLB) */
  hidden?: boolean;
  /** Allow hitscan bullets & AI sightlines through upper chain-link fence mesh */
  transparentToShots?: boolean;
}

export interface BarrierFencePlacement {
  id: string;
  pos: [number, number, number];
  rotY: number;
  width: number;
  height: number;
}

export interface ArenaPropPlacement {
  id: string;
  pos: [number, number, number];
  rotY: number;
  width: number;
  height: number;
  depth: number;
}

export interface SiteZone {
  id: "A" | "B";
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  center: [number, number, number];
}

export interface Waypoint {
  id: string;
  pos: [number, number, number];
  neighbors: string[];
  area: "T_SPAWN" | "CT_SPAWN" | "MID" | "A_LONG" | "A_SHORT" | "A_SITE" | "B_TUNNELS" | "B_SITE";
}

export const MAP_HALF_SIZE = 46;

export const PLANT_ZONES: SiteZone[] = [
  {
    id: "A",
    label: "A SITE",
    minX: 23,
    maxX: 35,
    minZ: -31,
    maxZ: -19,
    center: [29, 0, -25],
  },
  {
    id: "B",
    label: "B SITE",
    minX: -35,
    maxX: -23,
    minZ: -31,
    maxZ: -19,
    center: [-29, 0, -25],
  },
];

export const BUY_ZONES: Record<Team, { minX: number; maxX: number; minZ: number; maxZ: number }> = {
  T: { minX: -16, maxX: 16, minZ: 28, maxZ: 45 },
  CT: { minX: -16, maxX: 16, minZ: -45, maxZ: -28 },
};

export const SPAWN_POINTS: Record<Team, [number, number, number][]> = {
  T: [
    [0, 0, 39],
    [-4, 0, 40],
    [4, 0, 40],
    [-7, 0, 37],
    [7, 0, 37],
  ],
  CT: [
    [0, 0, -39],
    [-4, 0, -40],
    [4, 0, -40],
    [-7, 0, -37],
    [7, 0, -37],
  ],
};

function box(
  id: string,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  material: BoxMaterialType,
  color: string,
  tag?: string,
  hidden = false,
  transparentToShots = false
): MapBox {
  return {
    id,
    minX: cx - w / 2,
    maxX: cx + w / 2,
    minY: cy - h / 2,
    maxY: cy + h / 2,
    minZ: cz - d / 2,
    maxZ: cz + d / 2,
    material,
    color,
    tag,
    hidden,
    transparentToShots,
  };
}

export const BARRIER_FENCE_PLACEMENTS: BarrierFencePlacement[] = [];
export const SANDBAG_PLACEMENTS: ArenaPropPlacement[] = [];
export const CONCRETE_BARRIER_PLACEMENTS: ArenaPropPlacement[] = [];
export const TIN_BARRICADE_PLACEMENTS: ArenaPropPlacement[] = [];
export const DOOR_ROUND_PLACEMENTS: ArenaPropPlacement[] = [];

function registerTacticalProp(
  target: ArenaPropPlacement[],
  id: string,
  cx: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  rotY = 0
): MapBox {
  target.push({ id, pos: [cx, 0, cz], rotY, width: w, height: h, depth: d });
  const cw = Math.abs(Math.cos(rotY)) * w + Math.abs(Math.sin(rotY)) * d;
  const cd = Math.abs(Math.sin(rotY)) * w + Math.abs(Math.cos(rotY)) * d;
  return box(`${id}_col`, cx, h / 2, cz, cw, h, cd, "concrete", "#64748b", undefined, true, false);
}

function registerWallDoor(
  id: string,
  cx: number,
  cz: number,
  rotY: number,
  w = 2.6,
  h = 3.8,
  d = 0.6
): void {
  DOOR_ROUND_PLACEMENTS.push({ id, pos: [cx, 0, cz], rotY, width: w, height: h, depth: d });
}

/**
 * Creates collision boxes for a wall opening filled with 3D chain-link barrier fences:
 * - Solid low concrete base (y: 0..0.95) blocks both movement and shots
 * - Invisible upper blocker (y: 0.95..wallHeight) blocks walking/jumping while letting shots & vision through mesh
 */
function registerFenceOpening(
  id: string,
  cx: number,
  cz: number,
  span: number,
  thickness: number,
  wallHeight: number,
  axis: "x" | "z",
  panels = 1,
  fenceHeight = 3.4
): MapBox[] {
  const w = axis === "x" ? span : thickness;
  const d = axis === "z" ? span : thickness;
  const panelSpan = span / panels;
  const rotY = axis === "x" ? 0 : Math.PI / 2;

  for (let i = 0; i < panels; i++) {
    const offset = -span / 2 + panelSpan * (i + 0.5);
    BARRIER_FENCE_PLACEMENTS.push({
      id: `${id}_p${i}`,
      pos: [axis === "x" ? cx + offset : cx, 0, axis === "z" ? cz + offset : cz],
      rotY,
      width: panelSpan,
      height: fenceHeight,
    });
  }

  return [
    box(`${id}_base`, cx, 0.48, cz, w, 0.96, d, "concrete", "#64748b", undefined, true, false),
    box(
      `${id}_mesh`,
      cx,
      0.96 + (wallHeight - 0.96) / 2,
      cz,
      w,
      wallHeight - 0.96,
      d,
      "concrete",
      "#64748b",
      undefined,
      true,
      true
    ),
  ];
}

export const MAP_BOXES: MapBox[] = [
  // === OUTER PERIMETER WALLS WITH TACTICAL FENCE OPENINGS & SPAWN CASTLE GATES ===
  // North wall (CT Spawn backdrop at z = -45, x: -46..46) with Castle Gate at center & 2 fence windows
  box("wall_north_1", -35, 3.5, -45, 22, 7, 2, "sandstone", "#d4b483"),
  ...registerFenceOpening("fence_north_1", -20, -45, 8, 1.4, 7, "x", 2, 3.6),
  box("wall_north_2", -12, 3.5, -45, 8, 7, 2, "sandstone", "#d4b483"),
  box("ct_castle_gate_col", 0, 2.95, -43.95, 16, 5.9, 2.7, "concrete", "#64748b", undefined, true, false),
  box("wall_north_3", 12, 3.5, -45, 8, 7, 2, "sandstone", "#d4b483"),
  ...registerFenceOpening("fence_north_3", 20, -45, 8, 1.4, 7, "x", 2, 3.6),
  box("wall_north_4", 35, 3.5, -45, 22, 7, 2, "sandstone", "#d4b483"),

  // South wall (T Spawn backdrop at z = 45, x: -46..46) with Castle Gate at center & 2 fence windows
  box("wall_south_1", -35, 3.5, 45, 22, 7, 2, "sandstone", "#d4b483"),
  ...registerFenceOpening("fence_south_1", -20, 45, 8, 1.4, 7, "x", 2, 3.6),
  box("wall_south_2", -12, 3.5, 45, 8, 7, 2, "sandstone", "#d4b483"),
  box("t_castle_gate_col", 0, 2.95, 43.95, 16, 5.9, 2.7, "concrete", "#64748b", undefined, true, false),
  box("wall_south_3", 12, 3.5, 45, 8, 7, 2, "sandstone", "#d4b483"),
  ...registerFenceOpening("fence_south_3", 20, 45, 8, 1.4, 7, "x", 2, 3.6),
  box("wall_south_4", 35, 3.5, 45, 22, 7, 2, "sandstone", "#d4b483"),

  // West wall (x = -45, z: -44..44) with 3 fence windows
  box("wall_west_1", -45, 3.5, -34, 2, 7, 20, "sandstone", "#cfb07e"),
  ...registerFenceOpening("fence_west_1", -45, -20, 8, 1.4, 7, "z", 2, 3.6),
  box("wall_west_2", -45, 3.5, -10, 2, 7, 12, "sandstone", "#cfb07e"),
  ...registerFenceOpening("fence_west_2", -45, 0, 8, 1.4, 7, "z", 2, 3.6),
  box("wall_west_3", -45, 3.5, 10, 2, 7, 12, "sandstone", "#cfb07e"),
  ...registerFenceOpening("fence_west_3", -45, 20, 8, 1.4, 7, "z", 2, 3.6),
  box("wall_west_4", -45, 3.5, 34, 2, 7, 20, "sandstone", "#cfb07e"),

  // East wall (x = 45, z: -44..44) with 3 fence windows
  box("wall_east_1", 45, 3.5, -34, 2, 7, 20, "sandstone", "#cfb07e"),
  ...registerFenceOpening("fence_east_1", 45, -20, 8, 1.4, 7, "z", 2, 3.6),
  box("wall_east_2", 45, 3.5, -10, 2, 7, 12, "sandstone", "#cfb07e"),
  ...registerFenceOpening("fence_east_2", 45, 0, 8, 1.4, 7, "z", 2, 3.6),
  box("wall_east_3", 45, 3.5, 10, 2, 7, 12, "sandstone", "#cfb07e"),
  ...registerFenceOpening("fence_east_3", 45, 20, 8, 1.4, 7, "z", 2, 3.6),
  box("wall_east_4", 45, 3.5, 34, 2, 7, 20, "sandstone", "#cfb07e"),

  // === T SPAWN & SOUTH LANE SEPARATORS ===
  // Barrier separating T Spawn from B-Tunnels entry (doorway x: -24..-16)
  box("t_west_wall", -14, 2.75, 30, 6, 5.5, 2, "sandstone", "#d6b888"),
  box("t_east_wall", 16, 2.75, 30, 8, 5.5, 2, "sandstone", "#d6b888"),
  // Decorative arch/cover in T spawn
  box("t_spawn_crate", -8, 0.75, 34, 2.6, 1.5, 2.2, "crate", "#9c6b3b"),
  box("t_spawn_crate2", 9, 1.1, 35, 2.2, 2.2, 2.2, "crate", "#8c5e32"),

  // === MID LANE DIVIDERS ===
  // West Mid wall (separates Mid from B Tunnels, gap at z: 12..22 for Upper Tunnels->Mid)
  box("mid_west_wall_s", -17, 2.75, 24, 2, 5.5, 8, "sandstone", "#cbb084"),
  // Split big mid_west_wall_n (z: -16..8) with a 5m barrier fence opening at z: -6..-1
  box("mid_west_wall_n1", -17, 2.75, -11, 2, 5.5, 10, "sandstone", "#cbb084"),
  ...registerFenceOpening("fence_mid_west", -17, -3.5, 5, 1.2, 5.5, "z", 1, 3.4),
  box("mid_west_wall_n2", -17, 2.75, 3.5, 2, 5.5, 9, "sandstone", "#cbb084"),
  // Gap between Mid/CT and B Site at x = -17, z: -30..-22 (B Doors)
  box("b_doors_wall_s", -17, 2.75, -18, 2, 5.5, 6, "sandstone", "#cbb084"),
  // Split b_doors_wall_n (z: -44..-30) with a 5m barrier fence opening at z: -39.5..-34.5
  box("b_doors_wall_n1", -17, 2.75, -41.75, 2, 5.5, 4.5, "sandstone", "#cbb084"),
  ...registerFenceOpening("fence_b_north", -17, -37, 5, 1.2, 5.5, "z", 1, 3.4),
  box("b_doors_wall_n2", -17, 2.75, -32.25, 2, 5.5, 4.5, "sandstone", "#cbb084"),
  box("b_door_panel_l", -17, 2.0, -29.2, 0.4, 4.0, 2.0, "wood_door", "#6e4726", undefined, true),
  box("b_door_panel_r", -17, 2.0, -21.8, 0.4, 4.0, 2.0, "wood_door", "#6e4726", undefined, true),

  // East Mid wall (separates Mid from A Long, gap at z: 16..24 and A Short ramp)
  box("mid_east_wall_s", 17, 2.75, 25, 2, 5.5, 10, "sandstone", "#cbb084"),
  // Split big mid_east_wall_m (z: -11..11) with a 5m barrier fence opening at z: -2.5..2.5
  box("mid_east_wall_m1", 17, 2.75, -6.75, 2, 5.5, 8.5, "sandstone", "#cbb084"),
  ...registerFenceOpening("fence_mid_east", 17, 0, 5, 1.2, 5.5, "z", 1, 3.4),
  box("mid_east_wall_m2", 17, 2.75, 6.75, 2, 5.5, 8.5, "sandstone", "#cbb084"),
  // A Site / CT divider wall (open at z: -40..-31 for CT->A, and z: -23..-13 for Cat->A)
  box("a_ct_pillar", 17, 2.75, -27, 2, 5.5, 7, "sandstone", "#cbb084"),

  // === MID DOUBLE DOORS (z = -10) ===
  // Split mid_doors_west (x: -16..-3) & mid_doors_east (x: 3..16) with 4.5m barrier fence windows
  box("mid_doors_west_1", -14.25, 2.75, -10, 3.5, 5.5, 1.8, "sandstone", "#d2b483"),
  ...registerFenceOpening("fence_mid_door_w", -10.25, -10, 4.5, 1.2, 5.5, "x", 1, 3.4),
  box("mid_doors_west_2", -5.5, 2.75, -10, 5, 5.5, 1.8, "sandstone", "#d2b483"),

  box("mid_doors_east_1", 5.5, 2.75, -10, 5, 5.5, 1.8, "sandstone", "#d2b483"),
  ...registerFenceOpening("fence_mid_door_e", 10.25, -10, 4.5, 1.2, 5.5, "x", 1, 3.4),
  box("mid_doors_east_2", 14.25, 2.75, -10, 3.5, 5.5, 1.8, "sandstone", "#d2b483"),
  // Classic tilted/offset wooden double doors leaving center peek slit (rendered with 3D Door Round)
  box("mid_door_left", -2.2, 2.2, -10.2, 2.6, 4.4, 0.45, "wood_door", "#6f4827", undefined, true),
  box("mid_door_right", 2.2, 2.2, -9.4, 2.6, 4.4, 0.45, "wood_door", "#6f4827", undefined, true),

  // Mid cover: Xbox (jumpable 1.25m!) & Top Mid crates
  box("mid_xbox", -1, 0.625, 2, 2.6, 1.25, 2.6, "crate", "#9e6d3d", "jumpable"),
  box("mid_top_crate_r", 6.5, 0.75, 17, 2.4, 1.5, 2.4, "crate", "#8c5f34"),
  box("mid_top_crate_l", -7.5, 1.0, 15, 2.2, 2.0, 2.2, "crate", "#996a3b"),
  box("ct_mid_crate", 3.5, 0.75, -24, 2.4, 1.5, 2.2, "crate", "#8c5f34"),

  // === A SHORT / CATWALK ===
  // Stepped platform along x: 8..16, z: -18..6
  box("cat_step1", 12, 0.25, 5.5, 7, 0.5, 3.0, "concrete", "#b9aa90"),
  box("cat_step2", 12, 0.5, 2.5, 7, 1.0, 3.0, "concrete", "#b9aa90"),
  box("cat_platform", 12, 0.75, -6, 7, 1.5, 14, "concrete", "#c2b398"),
  box("cat_step_down", 12, 0.4, -14.5, 7, 0.8, 3.0, "concrete", "#b9aa90"),
  box("cat_cover_box", 10.5, 2.15, -8, 1.8, 1.3, 1.8, "crate", "#9c6b3b"),

  // === A LONG & LONG DOORS ===
  // Long Doors wall at z = 12, doorway x: 28..35 (split big sides with 4.5m fence windows)
  box("a_long_wall_w1", 19, 2.75, 12, 2, 5.5, 2, "sandstone", "#d4b483"),
  ...registerFenceOpening("fence_a_long_w", 22.25, 12, 4.5, 1.2, 5.5, "x", 1, 3.4),
  box("a_long_wall_w2", 25.75, 2.75, 12, 2.5, 5.5, 2, "sandstone", "#d4b483"),

  box("a_long_wall_e1", 37, 2.75, 12, 2, 5.5, 2, "sandstone", "#d4b483"),
  ...registerFenceOpening("fence_a_long_e", 40.25, 12, 4.5, 1.2, 5.5, "x", 1, 3.4),
  box("a_long_wall_e2", 43.25, 2.75, 12, 1.5, 5.5, 2, "sandstone", "#d4b483"),
  box("a_long_door_l", 27.5, 2.0, 12.2, 2.2, 4.0, 0.4, "wood_door", "#6e4726", undefined, true),
  box("a_long_door_r", 35.5, 2.0, 11.6, 2.2, 4.0, 0.4, "wood_door", "#6e4726", undefined, true),
  // A Long cover boxes & Pit wall (a_long_blue_box rendered with 3D Tin Barricade)
  box("a_long_blue_box", 30, 0.9, 20, 2.6, 1.8, 2.4, "metal", "#3d5a73", undefined, true),
  box("a_long_car_cover", 39.5, 0.7, 0, 2.8, 1.4, 3.6, "crate", "#8c5e32", "jumpable"),
  box("a_long_cross_box", 24, 0.65, -2, 2.4, 1.3, 2.2, "crate", "#9c6b3b", "jumpable"),

  // === A SITE COVER ===
  box("a_site_double_1", 28, 1.15, -22, 2.4, 2.3, 2.4, "crate", "#9e6d3d"),
  box("a_site_double_2", 30.5, 0.625, -22, 2.2, 1.25, 2.2, "crate", "#8d5f35", "jumpable"),
  box("a_site_goose", 38.5, 1.0, -34, 3.2, 2.0, 2.4, "crate", "#9c6b3b"),
  box("a_site_ramp_box", 35, 0.7, -15, 2.5, 1.4, 2.5, "crate", "#8c5f34"),

  // === B TUNNELS ===
  // B Tunnels outer/inner walls & roof (with 5m fence opening in entry wall & B Site wall)
  box("b_tun_entry_w1", -42.5, 2.75, 16, 3, 5.5, 2, "sandstone", "#c8aa7e"),
  ...registerFenceOpening("fence_b_tun", -38.5, 16, 5, 1.2, 5.5, "x", 1, 3.4),
  box("b_tun_entry_w2", -34, 2.75, 16, 4, 5.5, 2, "sandstone", "#c8aa7e"),
  // Tunnel divider creating dark tunnel room (z: -10..10)
  box("b_tun_pillar", -24, 2.75, 2, 4, 5.5, 6, "sandstone", "#bfa074"),
  // Tunnel Roof
  box("b_tun_roof", -31, 4.9, 1, 26, 0.8, 22, "concrete", "#94846b"),
  // Tunnel cover crate
  box("b_tun_crate", -37, 0.7, 4, 2.2, 1.4, 2.4, "crate", "#8c5f34"),
  // B Site Entrance wall (z = -15) with doorway x: -34..-25 + 4.5m fence window
  box("b_ent_wall_w1", -43, 2.75, -15, 2, 5.5, 2, "sandstone", "#d4b483"),
  ...registerFenceOpening("fence_b_ent_w", -39.75, -15, 4.5, 1.2, 5.5, "x", 1, 3.4),
  box("b_ent_wall_w2", -36.25, 2.75, -15, 2.5, 5.5, 2, "sandstone", "#d4b483"),
  box("b_ent_wall_e", -20.5, 2.75, -15, 7, 5.5, 2, "sandstone", "#d4b483"),

  // === B SITE COVER ===
  box("b_site_default_1", -28, 1.1, -22, 2.4, 2.2, 2.4, "crate", "#9e6d3d"),
  box("b_site_default_2", -25.6, 0.625, -22, 2.2, 1.25, 2.2, "crate", "#8c5f34", "jumpable"),
  box("b_site_back_box", -38, 0.9, -35, 3.0, 1.8, 2.4, "crate", "#9c6b3b"),
  box("b_site_car", -39, 0.65, -24, 2.6, 1.3, 3.2, "metal", "#455a64", "jumpable", true),
  box("b_site_window_box", -22, 0.65, -34, 2.2, 1.3, 2.2, "crate", "#8c5f34", "jumpable"),

  // === CT SPAWN COVER ===
  box("ct_spawn_box", -3, 0.8, -36, 2.6, 1.6, 2.2, "crate", "#8c5f34"),
  box("ct_spawn_box2", 7, 1.0, -34, 2.2, 2.0, 2.2, "crate", "#9c6b3b"),

  // === TACTICAL SANDBAG WALLS AT BASES & SITES ===
  registerTacticalProp(SANDBAG_PLACEMENTS, "sb_t_left", -5.5, 32.5, 3.8, 1.2, 1.4, 0),
  registerTacticalProp(SANDBAG_PLACEMENTS, "sb_t_right", 5.5, 32.5, 3.8, 1.2, 1.4, 0),
  registerTacticalProp(SANDBAG_PLACEMENTS, "sb_t_flank_l", -11.8, 39.2, 3.6, 1.2, 1.4, 0.42),
  registerTacticalProp(SANDBAG_PLACEMENTS, "sb_t_flank_r", 11.8, 39.2, 3.6, 1.2, 1.4, -0.42),
  registerTacticalProp(SANDBAG_PLACEMENTS, "sb_ct_left", -6.0, -32.0, 3.8, 1.2, 1.4, Math.PI),
  registerTacticalProp(SANDBAG_PLACEMENTS, "sb_ct_right", 6.0, -32.0, 3.8, 1.2, 1.4, Math.PI),
  registerTacticalProp(SANDBAG_PLACEMENTS, "sb_ct_flank_l", -11.8, -39.2, 3.6, 1.2, 1.4, -0.42),
  registerTacticalProp(SANDBAG_PLACEMENTS, "sb_ct_flank_r", 11.8, -39.2, 3.6, 1.2, 1.4, 0.42),
  registerTacticalProp(SANDBAG_PLACEMENTS, "sb_a_site", 21.8, -32.8, 3.6, 1.2, 1.4, 0.35),
  registerTacticalProp(SANDBAG_PLACEMENTS, "sb_b_site", -33.5, -33.5, 3.6, 1.2, 1.4, -0.35),

  // === CONCRETE BARRIERS AT KEY LANES ===
  registerTacticalProp(CONCRETE_BARRIER_PLACEMENTS, "cb_mid_w", -4.2, 9.0, 2.5, 1.15, 0.95, 0.15),
  registerTacticalProp(CONCRETE_BARRIER_PLACEMENTS, "cb_mid_e", 4.5, 8.5, 2.5, 1.15, 0.95, -0.15),
  registerTacticalProp(CONCRETE_BARRIER_PLACEMENTS, "cb_long_1", 28.5, 6.0, 2.5, 1.15, 0.95, 0.3),
  registerTacticalProp(CONCRETE_BARRIER_PLACEMENTS, "cb_long_2", 36.2, -5.0, 2.5, 1.15, 0.95, -0.25),
  registerTacticalProp(CONCRETE_BARRIER_PLACEMENTS, "cb_ct_mid", 4.8, -18.5, 2.5, 1.15, 0.95, 0.2),
  registerTacticalProp(CONCRETE_BARRIER_PLACEMENTS, "cb_a_short", 21.5, -19.5, 2.5, 1.15, 0.95, Math.PI / 2),
  registerTacticalProp(CONCRETE_BARRIER_PLACEMENTS, "cb_b_tun", -24.5, -10.5, 2.5, 1.15, 0.95, 0.25),
  registerTacticalProp(CONCRETE_BARRIER_PLACEMENTS, "cb_b_site", -32.5, -29.5, 2.5, 1.15, 0.95, -0.2),

  // === TIN BARRICADES ===
  registerTacticalProp(TIN_BARRICADE_PLACEMENTS, "tb_a_long_blue", 30.0, 20.0, 2.6, 1.8, 0.8, 0.15),
  registerTacticalProp(TIN_BARRICADE_PLACEMENTS, "tb_a_long_n", 38.5, -12.5, 2.6, 1.7, 0.8, -0.35),
  registerTacticalProp(TIN_BARRICADE_PLACEMENTS, "tb_b_car", -39.0, -24.0, 2.8, 1.4, 0.8, Math.PI / 2),
  registerTacticalProp(TIN_BARRICADE_PLACEMENTS, "tb_b_site_e", -21.5, -31.0, 2.5, 1.7, 0.8, 0.4),
  registerTacticalProp(TIN_BARRICADE_PLACEMENTS, "tb_t_b_entry", -14.5, 22.0, 2.5, 1.7, 0.8, 0.25),
  registerTacticalProp(TIN_BARRICADE_PLACEMENTS, "tb_t_a_entry", 13.5, 21.0, 2.5, 1.7, 0.8, -0.25),
];

// Decorative + doorway Round Doors embedded in walls
registerWallDoor("door_mid_l", -2.2, -10.2, 0, 2.6, 4.3, 0.55);
registerWallDoor("door_mid_r", 2.2, -9.4, 0, 2.6, 4.3, 0.55);
registerWallDoor("door_b_l", -17, -29.2, Math.PI / 2, 2.1, 4.0, 0.55);
registerWallDoor("door_b_r", -17, -21.8, Math.PI / 2, 2.1, 4.0, 0.55);
registerWallDoor("door_along_l", 27.5, 12.2, 0, 2.2, 4.0, 0.55);
registerWallDoor("door_along_r", 35.5, 11.6, 0, 2.2, 4.0, 0.55);
registerWallDoor("door_wall_t_w", -14, 30, 0, 2.5, 3.8, 2.2);
registerWallDoor("door_wall_t_e", 16, 30, 0, 2.5, 3.8, 2.2);
registerWallDoor("door_wall_mid_ws", -17, 24, Math.PI / 2, 2.5, 3.8, 2.2);
registerWallDoor("door_wall_mid_es", 17, 25, Math.PI / 2, 2.5, 3.8, 2.2);
registerWallDoor("door_wall_a_ct", 17, -27, Math.PI / 2, 2.5, 3.8, 2.2);
registerWallDoor("door_wall_b_ent", -20.5, -15, 0, 2.5, 3.8, 2.2);

export const BOT_WAYPOINTS: Waypoint[] = [
  { id: "t_spawn", pos: [0, 0, 38], neighbors: ["t_mid", "t_long", "t_b_entry"], area: "T_SPAWN" },
  { id: "t_mid", pos: [0, 0, 24], neighbors: ["t_spawn", "mid_south", "t_b_entry", "t_long"], area: "MID" },
  { id: "t_long", pos: [26, 0, 26], neighbors: ["t_spawn", "t_mid", "a_long_doors"], area: "A_LONG" },
  { id: "a_long_doors", pos: [31.5, 0, 12], neighbors: ["t_long", "a_long_mid"], area: "A_LONG" },
  { id: "a_long_mid", pos: [32, 0, -4], neighbors: ["a_long_doors", "a_site_ramp", "a_site_plant"], area: "A_LONG" },
  { id: "a_site_ramp", pos: [28, 0, -14], neighbors: ["a_long_mid", "a_site_plant", "cat_north"], area: "A_SITE" },
  { id: "a_site_plant", pos: [29, 0, -25], neighbors: ["a_long_mid", "a_site_ramp", "a_ct_link", "cat_north"], area: "A_SITE" },
  { id: "a_ct_link", pos: [21, 0, -35], neighbors: ["a_site_plant", "ct_spawn"], area: "CT_SPAWN" },

  { id: "mid_south", pos: [2, 0, 12], neighbors: ["t_mid", "mid_center", "cat_south"], area: "MID" },
  { id: "cat_south", pos: [12, 0.5, 6], neighbors: ["mid_south", "cat_mid"], area: "A_SHORT" },
  { id: "cat_mid", pos: [12, 1.5, -6], neighbors: ["cat_south", "cat_north"], area: "A_SHORT" },
  { id: "cat_north", pos: [14, 0, -17], neighbors: ["cat_mid", "a_site_ramp", "a_site_plant", "ct_mid"], area: "A_SHORT" },

  { id: "mid_center", pos: [0, 0, -4], neighbors: ["mid_south", "mid_doors", "b_tun_upper"], area: "MID" },
  { id: "mid_doors", pos: [0, 0, -11], neighbors: ["mid_center", "ct_mid"], area: "MID" },
  { id: "ct_mid", pos: [0, 0, -26], neighbors: ["mid_doors", "ct_spawn", "b_doors", "cat_north"], area: "CT_SPAWN" },
  { id: "ct_spawn", pos: [0, 0, -38], neighbors: ["ct_mid", "a_ct_link", "b_ct_link"], area: "CT_SPAWN" },

  { id: "t_b_entry", pos: [-21, 0, 24], neighbors: ["t_spawn", "t_mid", "b_tun_upper"], area: "B_TUNNELS" },
  { id: "b_tun_upper", pos: [-31, 0, 10], neighbors: ["t_b_entry", "mid_center", "b_tun_exit"], area: "B_TUNNELS" },
  { id: "b_tun_exit", pos: [-30, 0, -14], neighbors: ["b_tun_upper", "b_site_plant"], area: "B_TUNNELS" },
  { id: "b_site_plant", pos: [-29, 0, -25], neighbors: ["b_tun_exit", "b_doors", "b_ct_link"], area: "B_SITE" },
  { id: "b_doors", pos: [-17, 0, -25], neighbors: ["b_site_plant", "ct_mid"], area: "B_SITE" },
  { id: "b_ct_link", pos: [-22, 0, -36], neighbors: ["b_site_plant", "ct_spawn"], area: "CT_SPAWN" },
];

export const WAYPOINT_MAP: Record<string, Waypoint> = Object.fromEntries(
  BOT_WAYPOINTS.map((w) => [w.id, w])
);

export function isPointInPlantZone(x: number, z: number): "A" | "B" | null {
  for (const zone of PLANT_ZONES) {
    if (x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ) {
      return zone.id;
    }
  }
  return null;
}

export function isPointInBuyZone(x: number, z: number, team: Team): boolean {
  const bz = BUY_ZONES[team];
  return x >= bz.minX && x <= bz.maxX && z >= bz.minZ && z <= bz.maxZ;
}

/**
 * Resolves player cylinder/AABB collision against all MAP_BOXES with smooth wall sliding
 * and automatic small step-up (e.g. Catwalk stairs up to 0.55m).
 */
export function resolvePlayerCollision(
  pos: THREE.Vector3,
  vel: THREE.Vector3,
  radius = 0.42,
  height = 1.75
): { grounded: boolean } {
  let grounded = false;
  const maxStepUp = 0.58;

  // Floor plane
  if (pos.y <= 0) {
    pos.y = 0;
    if (vel.y < 0) vel.y = 0;
    grounded = true;
  }

  for (const b of MAP_BOXES) {
    const pMinX = pos.x - radius;
    const pMaxX = pos.x + radius;
    const pMinZ = pos.z - radius;
    const pMaxZ = pos.z + radius;
    const pMinY = pos.y;
    const pMaxY = pos.y + height;

    if (pMaxX <= b.minX || pMinX >= b.maxX || pMaxZ <= b.minZ || pMinZ >= b.maxZ) {
      continue;
    }

    // Check vertical overlap
    if (pMaxY <= b.minY || pMinY >= b.maxY) {
      continue;
    }

    // Step-up check: if player's feet are just slightly below box top
    const stepDiff = b.maxY - pMinY;
    if (stepDiff > 0 && stepDiff <= maxStepUp && vel.y <= 2.5) {
      pos.y = b.maxY;
      if (vel.y < 0) vel.y = 0;
      grounded = true;
      continue;
    }

    // Compute penetration depths on each axis
    const overlapLeft = pMaxX - b.minX;
    const overlapRight = b.maxX - pMinX;
    const overlapFront = pMaxZ - b.minZ;
    const overlapBack = b.maxZ - pMinZ;
    const overlapBottom = pMaxY - b.minY;
    const overlapTop = b.maxY - pMinY;

    const minOverlapX = Math.min(overlapLeft, overlapRight);
    const minOverlapZ = Math.min(overlapFront, overlapBack);
    const minOverlapY = Math.min(overlapBottom, overlapTop);

    if (minOverlapY < minOverlapX && minOverlapY < minOverlapZ) {
      if (overlapTop < overlapBottom) {
        pos.y = b.maxY;
        if (vel.y < 0) vel.y = 0;
        grounded = true;
      } else {
        pos.y = b.minY - height;
        if (vel.y > 0) vel.y = 0;
      }
    } else if (minOverlapX < minOverlapZ) {
      if (overlapLeft < overlapRight) {
        pos.x = b.minX - radius;
      } else {
        pos.x = b.maxX + radius;
      }
      vel.x = 0;
    } else {
      if (overlapFront < overlapBack) {
        pos.z = b.minZ - radius;
      } else {
        pos.z = b.maxZ + radius;
      }
      vel.z = 0;
    }
  }

  return { grounded };
}

export interface RayBoxHit {
  distance: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  box: MapBox;
}

const FLOOR_BOX: MapBox = {
  id: "floor",
  minX: -MAP_HALF_SIZE,
  maxX: MAP_HALF_SIZE,
  minY: -0.5,
  maxY: 0,
  minZ: -MAP_HALF_SIZE,
  maxZ: MAP_HALF_SIZE,
  material: "sandstone",
  color: "#d6be93",
};

const _scratchLosDir = new THREE.Vector3();
const _scratchLosHit: RayBoxHit = {
  distance: 0,
  point: new THREE.Vector3(),
  normal: new THREE.Vector3(),
  box: FLOOR_BOX,
};

/**
 * Zero-GC analytical ray-AABB intersection against all map walls/crates + floor (y=0).
 * Writes result into `out` if provided, avoiding per-ray heap allocation.
 */
export function raycastMap(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  maxDistance = 200,
  out?: RayBoxHit
): RayBoxHit | null {
  let closestDist = maxDistance;
  let hitBox: MapBox | null = null;
  let nx = 0;
  let ny = 0;
  let nz = 0;

  // Floor plane y = 0
  if (dir.y < -1e-6 && origin.y > 0) {
    const t = -origin.y / dir.y;
    if (t >= 0 && t < closestDist) {
      closestDist = t;
      hitBox = FLOOR_BOX;
      nx = 0;
      ny = 1;
      nz = 0;
    }
  }

  const invX = Math.abs(dir.x) > 1e-8 ? 1 / dir.x : 1e8;
  const invY = Math.abs(dir.y) > 1e-8 ? 1 / dir.y : 1e8;
  const invZ = Math.abs(dir.z) > 1e-8 ? 1 / dir.z : 1e8;

  for (let i = 0; i < MAP_BOXES.length; i++) {
    const b = MAP_BOXES[i];
    if (b.transparentToShots) continue;
    const tx1 = (b.minX - origin.x) * invX;
    const tx2 = (b.maxX - origin.x) * invX;
    const tminX = tx1 < tx2 ? tx1 : tx2;
    const tmaxX = tx1 > tx2 ? tx1 : tx2;

    const ty1 = (b.minY - origin.y) * invY;
    const ty2 = (b.maxY - origin.y) * invY;
    const tminY = ty1 < ty2 ? ty1 : ty2;
    const tmaxY = ty1 > ty2 ? ty1 : ty2;

    const tz1 = (b.minZ - origin.z) * invZ;
    const tz2 = (b.maxZ - origin.z) * invZ;
    const tminZ = tz1 < tz2 ? tz1 : tz2;
    const tmaxZ = tz1 > tz2 ? tz1 : tz2;

    const tEnter = Math.max(tminX, tminY, tminZ);
    const tExit = Math.min(tmaxX, tmaxY, tmaxZ);

    if (tExit >= Math.max(0, tEnter) && tEnter < closestDist && tEnter >= 0) {
      closestDist = tEnter;
      hitBox = b;
      if (tEnter === tminX) {
        nx = dir.x > 0 ? -1 : 1;
        ny = 0;
        nz = 0;
      } else if (tEnter === tminY) {
        nx = 0;
        ny = dir.y > 0 ? -1 : 1;
        nz = 0;
      } else {
        nx = 0;
        ny = 0;
        nz = dir.z > 0 ? -1 : 1;
      }
    }
  }

  if (!hitBox) return null;

  const target = out ?? {
    distance: 0,
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    box: hitBox,
  };
  target.distance = closestDist;
  target.point.set(
    origin.x + dir.x * closestDist,
    origin.y + dir.y * closestDist,
    origin.z + dir.z * closestDist
  );
  target.normal.set(nx, ny, nz);
  target.box = hitBox;
  return target;
}

export function hasLineOfSight(a: THREE.Vector3, b: THREE.Vector3): boolean {
  _scratchLosDir.subVectors(b, a);
  const dist = _scratchLosDir.length();
  if (dist < 0.05) return true;
  _scratchLosDir.divideScalar(dist);
  const hit = raycastMap(a, _scratchLosDir, dist - 0.15, _scratchLosHit);
  return hit === null;
}

/**
 * BFS shortest path across BOT_WAYPOINTS
 */
export function findWaypointPath(startId: string, goalId: string): string[] {
  if (startId === goalId) return [startId];
  const queue: string[][] = [[startId]];
  const visited = new Set<string>([startId]);

  while (queue.length > 0) {
    const path = queue.shift()!;
    const last = path[path.length - 1];
    const wp = WAYPOINT_MAP[last];
    if (!wp) continue;
    for (const nextId of wp.neighbors) {
      if (nextId === goalId) return [...path, nextId];
      if (!visited.has(nextId)) {
        visited.add(nextId);
        queue.push([...path, nextId]);
      }
    }
  }
  return [goalId];
}

export function getNearestWaypoint(pos: THREE.Vector3): Waypoint {
  let best = BOT_WAYPOINTS[0];
  let bestDist = Infinity;
  for (const wp of BOT_WAYPOINTS) {
    const dx = wp.pos[0] - pos.x;
    const dz = wp.pos[2] - pos.z;
    const d = dx * dx + dz * dz;
    if (d < bestDist) {
      bestDist = d;
      best = wp;
    }
  }
  return best;
}
