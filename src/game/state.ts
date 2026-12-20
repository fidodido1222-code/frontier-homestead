import {
  BUILDING_MAP,
  CONSTRUCTION_SITES,
  ENEMY_MAP,
  LIVESTOCK_MAP,
  MAP_GRID_COLS,
  MAP_GRID_ROWS,
  MAP_ZONES,
  MAP_ZONE_MAP,
  RESOURCES,
  RESOURCE_MAP,
  ResourceStack,
  STAGE_MAP,
  TILE_SIZE,
  ZONE_COLS,
  ZONE_ROWS,
} from '../config';
import { MapZoneConfig } from '../config/types';

export type BuildingStatus = 'active' | 'damaged' | 'ruined';
export type PlotStatus = 'active' | 'damaged';
export type ToolMode = 'interact' | 'till' | 'plant' | 'build' | 'repair';

export interface PlayerState {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
  baseDamage: number;
  attackRange: number;
  attackCooldown: number;
  gatherCooldown: number;
  buildCooldown: number;
  interactCooldown: number;
  regenDelayTimer: number;
  invulnTimer: number;
  facingAngle: number;
  attackSwingTimer: number;
  level: number;
  exp: number;
  expToNext: number;
  kills: number;
}

export interface ConstructionSiteInstance {
  id: string;
  configId: string;
  label: string;
  kind: 'building' | 'worker';
  workerConfigId?: string;
  zoneId: string;
  buildingConfigId: string;
  tileX: number;
  tileY: number;
  unlockStage: number;
  requiresCoreComplete?: boolean;
  requiresWallExpand?: boolean;
  requiredGold: number;
  paidGold: number;
  requiredMaterials: ResourceStack[];
  paidMaterials: Record<string, number>;
  completed: boolean;
}

export interface CashPile {
  id: string;
  x: number;
  y: number;
  amount: number;
}

export interface FlyingItem {
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  progress: number;
  color: string;
  kind: 'wood' | 'stone' | 'wheat' | 'egg' | 'milk' | 'cash';
}

export interface FarmPlot {
  id: string;
  tileX: number;
  tileY: number;
  cropId: string | null;
  growthProgress: number; // 0 to 1
  watered: boolean;
  waterTimer: number;
  status: PlotStatus;
  hp: number;
  maxHp: number;
}

export interface BuildingInstance {
  id: string;
  configId: string;
  tileX: number;
  tileY: number;
  level: number;
  hp: number;
  maxHp: number;
  status: BuildingStatus;
  fireCooldown: number;
}

export interface LivestockInstance {
  id: string;
  configId: string;
  buildingId: string;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  hp: number;
  maxHp: number;
  hunger: number; // 0-100
  mood: number; // 0-100
  productionTimer: number;
  readyProducts: ResourceStack[];
}

export interface WorkerInstance {
  id: string;
  configId: string;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  gearTier: number;
  morale: number; // 0-100
  stateLabel: string;
  actionCooldown: number;
  patrolIndex: number;
  targetId: string | null;
}

export interface ResourceNodeInstance {
  id: string;
  zoneId: string;
  resourceId: string;
  x: number;
  y: number;
  respawnSec: number;
  gatherAmount: number;
  icon: string;
  color: string;
  depleted: boolean;
  respawnTimer: number;
}

export interface EnemyInstance {
  id: string;
  configId: string;
  zoneId: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  attackCooldown: number;
  isRaidEnemy: boolean;
  targetLabel: string;
  lastHitBy?: 'player' | 'turret' | 'worker';
}

export interface Projectile {
  id: string;
  x: number;
  y: number;
  targetEnemyId: string;
  speed: number;
  damage: number;
  color: string;
}

export interface FloatingText {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  ttl: number;
  maxTtl: number;
}

export interface VillagerOrder {
  id: string;
  villagerName: string;
  villagerIcon: string;
  requirements: ResourceStack[];
  rewardGold: number;
  rewardRep: number;
  expiresInSec: number;
}

export interface ThreatState {
  currentScore: number;
  nextRaidThreshold: number;
  raidWarningTimer: number; // >0 means countdown active
  raidActive: boolean;
  raidWaveNumber: number;
  raidCooldownTimer: number; // guaranteed peaceful seconds after a raid ends
  bossCooldownTimer: number; // minimum seconds before another automatic Giant Boss can appear
}

export interface GameLogEntry {
  id: string;
  timeSec: number;
  text: string;
  tone: 'info' | 'success' | 'warn' | 'danger';
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  yaw: number;
}

export interface AmbientVillager {
  id: string;
  name: string;
  roleStyle: 'baker' | 'blacksmith' | 'merchant';
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  waitTimer: number;
  facingAngle: number;
  status: 'arriving' | 'waiting' | 'leaving';
  slotIndex: number;
  request: ResourceStack | null;
  rewardGold: number;
  rewardRep: number;
}

export type InteractivePadKind =
  | 'stage_upgrade'
  | 'building_upgrade'
  | 'wall_upgrade'
  | 'tower_upgrade'
  | 'worker_gear_upgrade'
  | 'buy_chicken'
  | 'buy_cow'
  | 'order_trade'
  | 'quick_sell';

export interface InteractivePad {
  id: string;
  kind: InteractivePadKind;
  label: string;
  tileX: number;
  tileY: number;
  color: string;
  icon: string;
}

export interface BorderPromptState {
  zoneId: string;
  zoneName: string;
  missingText: string;
  ttl: number;
}

export interface GameState {
  version: number;
  elapsedSec: number;
  speedMultiplier: number; // 0 = paused, 1 = normal, 2 = fast
  gold: number;
  reputation: number;
  stage: number;
  wallRingTier: 1 | 2;
  baseStorageCapacity: number;
  baseWorkerCap: number;
  wageCycleTimer: number;
  inventory: Record<string, number>;
  recentResourceGains: Record<string, { amount: number; ttl: number }>;
  borderPrompt: BorderPromptState | null;
  borderWarnCooldown: number;
  unlockedZoneIds: string[];
  player: PlayerState;
  plots: FarmPlot[];
  buildings: BuildingInstance[];
  constructionSites: ConstructionSiteInstance[];
  interactivePads: InteractivePad[];
  padCooldown: number;
  livestock: LivestockInstance[];
  workers: WorkerInstance[];
  resourceNodes: ResourceNodeInstance[];
  enemies: EnemyInstance[];
  ambientVillagers: AmbientVillager[];
  villagerSpawnTimer: number;
  sellCooldown: number;
  cashPiles: CashPile[];
  flyingItems: FlyingItem[];
  projectiles: Projectile[];
  floatingTexts: FloatingText[];
  orders: VillagerOrder[];
  threat: ThreatState;
  zoneSpawnTimers: Record<string, Record<string, number>>;
  logs: GameLogEntry[];
  camera: CameraState;
  nextEntitySeq: number;
}

export interface DerivedStats {
  storageCapacity: number;
  storageUsed: number;
  workerCap: number;
  threatScore: number;
  tradeBonusMultiplier: number;
  damagedCount: number;
  ruinedCount: number;
  totalWagePerCycle: number;
}

export function nextId(state: GameState, prefix: string): string {
  state.nextEntitySeq += 1;
  return `${prefix}_${state.nextEntitySeq}`;
}

export function addLog(
  state: GameState,
  text: string,
  tone: GameLogEntry['tone'] = 'info'
): void {
  state.logs.unshift({
    id: nextId(state, 'log'),
    timeSec: Math.floor(state.elapsedSec),
    text,
    tone,
  });
  if (state.logs.length > 40) {
    state.logs.length = 40;
  }
}

export function addFloatingText(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color = '#ffffff'
): void {
  state.floatingTexts.push({
    id: nextId(state, 'ft'),
    x,
    y,
    text,
    color,
    ttl: 1.15,
    maxTtl: 1.15,
  });
}

export function getWorldBounds(): { width: number; height: number } {
  return {
    width: MAP_GRID_COLS * ZONE_COLS * TILE_SIZE,
    height: MAP_GRID_ROWS * ZONE_ROWS * TILE_SIZE,
  };
}

export function getZoneBounds(zone: MapZoneConfig): {
  x: number;
  y: number;
  width: number;
  height: number;
  tileX: number;
  tileY: number;
} {
  const width = ZONE_COLS * TILE_SIZE;
  const height = ZONE_ROWS * TILE_SIZE;
  const tileX = zone.gridX * ZONE_COLS;
  const tileY = zone.gridY * ZONE_ROWS;
  return {
    x: tileX * TILE_SIZE,
    y: tileY * TILE_SIZE,
    width,
    height,
    tileX,
    tileY,
  };
}

export function getZoneAtWorldPos(x: number, y: number): MapZoneConfig | null {
  const gx = Math.floor(x / (ZONE_COLS * TILE_SIZE));
  const gy = Math.floor(y / (ZONE_ROWS * TILE_SIZE));
  return MAP_ZONES.find((z) => z.gridX === gx && z.gridY === gy) ?? null;
}

export function getZoneAtTile(tileX: number, tileY: number): MapZoneConfig | null {
  const gx = Math.floor(tileX / ZONE_COLS);
  const gy = Math.floor(tileY / ZONE_ROWS);
  return MAP_ZONES.find((z) => z.gridX === gx && z.gridY === gy) ?? null;
}

export function isZoneUnlocked(state: GameState, zoneId: string): boolean {
  return state.unlockedZoneIds.includes(zoneId);
}

export function isPositionInUnlockedZone(
  state: GameState,
  x: number,
  y: number
): boolean {
  const zone = getZoneAtWorldPos(x, y);
  return zone ? isZoneUnlocked(state, zone.id) : false;
}

export function canUnlockZone(
  state: GameState,
  zoneId: string
): { allowed: boolean; reason?: string } {
  const zone = MAP_ZONE_MAP[zoneId];
  if (!zone) return { allowed: false, reason: '找不到區塊設定' };
  if (isZoneUnlocked(state, zoneId)) {
    return { allowed: false, reason: '已解鎖' };
  }
  const hasAdjacent = MAP_ZONES.some(
    (z) =>
      isZoneUnlocked(state, z.id) &&
      Math.abs(z.gridX - zone.gridX) + Math.abs(z.gridY - zone.gridY) === 1
  );
  if (!hasAdjacent) {
    return { allowed: false, reason: '需先解鎖相鄰區塊' };
  }
  if (state.stage < zone.requiredStage) {
    return { allowed: false, reason: `需達到階段 ${zone.requiredStage}` };
  }
  if (state.gold < zone.unlockCostGold) {
    return { allowed: false, reason: `金幣不足 (${zone.unlockCostGold})` };
  }
  if (!hasMaterials(state, zone.unlockCostMaterials)) {
    return { allowed: false, reason: '所需物資不足' };
  }
  return { allowed: true };
}

export function getZoneMissingRequirements(
  state: GameState,
  zoneId: string
): { canUnlock: boolean; missingParts: string[]; isAdjacent: boolean } {
  const zone = MAP_ZONE_MAP[zoneId];
  if (!zone || isZoneUnlocked(state, zoneId)) {
    return { canUnlock: false, missingParts: [], isAdjacent: false };
  }
  const isAdjacent = MAP_ZONES.some(
    (z) =>
      isZoneUnlocked(state, z.id) &&
      Math.abs(z.gridX - zone.gridX) + Math.abs(z.gridY - zone.gridY) === 1
  );
  if (!isAdjacent) {
    return { canUnlock: false, missingParts: ['需先開通相鄰區塊'], isAdjacent: false };
  }
  const missingParts: string[] = [];
  if (state.stage < zone.requiredStage) {
    missingParts.push(`城堡階段 Stage ${zone.requiredStage}`);
  }
  if (state.gold < zone.unlockCostGold) {
    missingParts.push(`🪙金幣缺 ${zone.unlockCostGold - state.gold}G`);
  }
  for (const mat of zone.unlockCostMaterials) {
    const have = getInventoryCount(state, mat.resourceId);
    if (have < mat.amount) {
      const res = RESOURCE_MAP[mat.resourceId];
      missingParts.push(
        `${res?.sprite.icon ?? ''}${res?.name ?? mat.resourceId}缺 ${
          mat.amount - have
        }`
      );
    }
  }
  return {
    canUnlock: missingParts.length === 0,
    missingParts,
    isAdjacent: true,
  };
}

export function getInventoryCount(state: GameState, resourceId: string): number {
  return state.inventory[resourceId] ?? 0;
}

export function getStorageUsed(state: GameState): number {
  return Object.values(state.inventory).reduce((sum, v) => sum + Math.max(0, v), 0);
}

export function computeDerivedStats(state: GameState): DerivedStats {
  const stageCfg = STAGE_MAP[state.stage] ?? STAGE_MAP[1];
  let storageCapacity = state.baseStorageCapacity + stageCfg.baseStorageBonus;
  let workerCap = state.baseWorkerCap + stageCfg.baseWorkerCapBonus;
  let damagedCount = 0;
  let ruinedCount = 0;
  let buildingThreat = 0;

  for (const b of state.buildings) {
    const cfg = BUILDING_MAP[b.configId];
    if (!cfg) continue;
    if (b.status === 'damaged') damagedCount += 1;
    if (b.status === 'ruined') ruinedCount += 1;
    if (b.status !== 'ruined') {
      const levelBonus = 1 + (b.level - 1) * 0.5;
      if (cfg.storageBonus) {
        storageCapacity += Math.round(cfg.storageBonus * levelBonus);
      }
      if (cfg.workerCapBonus) {
        workerCap += cfg.workerCapBonus + (b.level - 1) * 2;
      }
    }
    buildingThreat += cfg.threatValue * b.level;
  }

  for (const p of state.plots) {
    if (p.status === 'damaged') damagedCount += 1;
  }

  const livestockThreat = state.livestock.reduce((sum, a) => {
    const cfg = LIVESTOCK_MAP[a.configId];
    return sum + (cfg?.threatValue ?? 8);
  }, 0);

  const workerThreat = state.workers.length * 10;
  const assetThreat =
    Math.min(200, Math.floor(Math.sqrt(Math.max(0, state.gold)) * 0.7)) +
    Math.min(120, Math.floor(getStorageUsed(state) / 35));
  const stageThreat = (state.stage - 1) * 45;
  const threatScore = Math.round(
    buildingThreat + livestockThreat + workerThreat + assetThreat + stageThreat
  );

  let tradeBonusMultiplier = 1;
  for (const zid of state.unlockedZoneIds) {
    const z = MAP_ZONE_MAP[zid];
    if (z?.tradeRewardBonus) {
      tradeBonusMultiplier += z.tradeRewardBonus;
    }
  }

  const totalWagePerCycle = state.workers.reduce((sum, w) => {
    const cfg = WORKER_MAP_SAFE(w.configId);
    return sum + (cfg?.wagePerCycle ?? 0);
  }, 0);

  return {
    storageCapacity,
    storageUsed: getStorageUsed(state),
    workerCap,
    threatScore,
    tradeBonusMultiplier,
    damagedCount,
    ruinedCount,
    totalWagePerCycle,
  };
}

// Local helper avoiding circular import pitfalls if needed
import { WORKERS } from '../config/workers';
function WORKER_MAP_SAFE(id: string) {
  return WORKERS.find((w) => w.id === id);
}

export function addInventory(
  state: GameState,
  resourceId: string,
  amount: number
): number {
  if (amount <= 0) return 0;
  state.inventory[resourceId] = (state.inventory[resourceId] ?? 0) + amount;
  if (!state.recentResourceGains) state.recentResourceGains = {};
  const prev = state.recentResourceGains[resourceId];
  state.recentResourceGains[resourceId] = {
    amount: (prev?.amount ?? 0) + amount,
    ttl: 2.4,
  };
  return amount;
}

export function consumeInventory(
  state: GameState,
  resourceId: string,
  amount: number
): boolean {
  if (getInventoryCount(state, resourceId) < amount) return false;
  state.inventory[resourceId] -= amount;
  return true;
}

export function hasMaterials(
  state: GameState,
  materials: ResourceStack[]
): boolean {
  return materials.every(
    (m) => getInventoryCount(state, m.resourceId) >= m.amount
  );
}

export function consumeMaterials(
  state: GameState,
  materials: ResourceStack[]
): boolean {
  if (!hasMaterials(state, materials)) return false;
  for (const m of materials) {
    consumeInventory(state, m.resourceId, m.amount);
  }
  return true;
}

export const WALL_MASK_N = 1;
export const WALL_MASK_E = 2;
export const WALL_MASK_S = 4;
export const WALL_MASK_W = 8;

export function isConnectableDefenseBuilding(configId: string): boolean {
  return (
    configId === 'wood_wall' ||
    configId === 'stone_wall' ||
    configId === 'watch_tower'
  );
}

export function getWallConnectionMask(
  buildings: BuildingInstance[],
  wall: BuildingInstance
): number {
  if (wall.status === 'ruined') return 0;
  const hasNeighborAt = (tx: number, ty: number): boolean =>
    buildings.some((other) => {
      if (other.id === wall.id || other.status === 'ruined') return false;
      if (!isConnectableDefenseBuilding(other.configId)) return false;
      const cfg = BUILDING_MAP[other.configId];
      const w = cfg?.widthTiles ?? 1;
      const h = cfg?.heightTiles ?? 1;
      return (
        tx >= other.tileX &&
        tx < other.tileX + w &&
        ty >= other.tileY &&
        ty < other.tileY + h
      );
    });
  let mask = 0;
  if (hasNeighborAt(wall.tileX, wall.tileY - 1)) mask |= WALL_MASK_N;
  if (hasNeighborAt(wall.tileX + 1, wall.tileY)) mask |= WALL_MASK_E;
  if (hasNeighborAt(wall.tileX, wall.tileY + 1)) mask |= WALL_MASK_S;
  if (hasNeighborAt(wall.tileX - 1, wall.tileY)) mask |= WALL_MASK_W;
  return mask;
}

export function getBuildingCenter(b: BuildingInstance): { x: number; y: number } {
  const cfg = BUILDING_MAP[b.configId];
  const w = (cfg?.widthTiles ?? 1) * TILE_SIZE;
  const h = (cfg?.heightTiles ?? 1) * TILE_SIZE;
  return {
    x: b.tileX * TILE_SIZE + w / 2,
    y: b.tileY * TILE_SIZE + h / 2,
  };
}

export function getPlotCenter(p: FarmPlot): { x: number; y: number } {
  return {
    x: p.tileX * TILE_SIZE + TILE_SIZE / 2,
    y: p.tileY * TILE_SIZE + TILE_SIZE / 2,
  };
}

export function getBuildingMaxHp(
  configId: string,
  level: number,
  stage: number
): number {
  const cfg = BUILDING_MAP[configId];
  if (!cfg) return 100;
  const stageCfg = STAGE_MAP[stage] ?? STAGE_MAP[1];
  const wallMult = cfg.category === 'defense' ? stageCfg.wallHpMultiplier : 1;
  return Math.round(cfg.maxHp * (1 + (level - 1) * 0.45) * wallMult);
}

export function isTileAreaFree(
  state: GameState,
  tileX: number,
  tileY: number,
  widthTiles: number,
  heightTiles: number
): { ok: boolean; reason?: string } {
  for (let dx = 0; dx < widthTiles; dx++) {
    for (let dy = 0; dy < heightTiles; dy++) {
      const tx = tileX + dx;
      const ty = tileY + dy;
      const zone = getZoneAtTile(tx, ty);
      if (!zone || !isZoneUnlocked(state, zone.id)) {
        return { ok: false, reason: '該區域尚未解鎖' };
      }
      if (!zone.allowBuilding) {
        return { ok: false, reason: `${zone.name}不可建造建築或開墾` };
      }
      if (state.plots.some((p) => p.tileX === tx && p.tileY === ty)) {
        return { ok: false, reason: '該格已有農田' };
      }
      for (const b of state.buildings) {
        const bCfg = BUILDING_MAP[b.configId];
        const bw = bCfg?.widthTiles ?? 1;
        const bh = bCfg?.heightTiles ?? 1;
        if (
          tx >= b.tileX &&
          tx < b.tileX + bw &&
          ty >= b.tileY &&
          ty < b.tileY + bh
        ) {
          return { ok: false, reason: '該處已有建築物' };
        }
      }
    }
  }
  return { ok: true };
}

export function populateZoneResourceNodes(
  state: GameState,
  zone: MapZoneConfig
): void {
  const bounds = getZoneBounds(zone);
  const expanded: Array<{
    resourceId: string;
    respawnSec: number;
    gatherAmount: number;
    icon: string;
    color: string;
  }> = [];
  for (const pool of zone.resourceNodes) {
    for (let i = 0; i < pool.count; i++) {
      expanded.push({
        resourceId: pool.resourceId,
        respawnSec: pool.respawnSec,
        gatherAmount: pool.gatherAmount,
        icon: pool.icon,
        color: pool.color,
      });
    }
  }
  if (expanded.length === 0) return;

  // Shuffle so wood/stone/ore/berries/grass distribute richly across the entire zone
  for (let i = expanded.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [expanded[i], expanded[j]] = [expanded[j], expanded[i]];
  }

  const pad = 26;
  const usableW = bounds.width - pad * 2;
  const usableH = bounds.height - pad * 2;
  const cols = Math.max(
    4,
    Math.ceil(Math.sqrt(expanded.length * (ZONE_COLS / ZONE_ROWS)))
  );
  const rows = Math.max(1, Math.ceil(expanded.length / cols));
  const cellW = usableW / cols;
  const cellH = usableH / rows;

  const spawnSafeX = bounds.x + 7.5 * TILE_SIZE;
  const spawnSafeY = bounds.y + 8.8 * TILE_SIZE;

  for (let idx = 0; idx < expanded.length; idx++) {
    const item = expanded[idx];
    const c = idx % cols;
    const r = Math.floor(idx / cols);
    const x =
      bounds.x + pad + (c + 0.25 + Math.random() * 0.5) * cellW;
    const y =
      bounds.y + pad + (r + 0.25 + Math.random() * 0.5) * cellH;

    if (zone.allowBuilding) {
      const tx = Math.floor(x / TILE_SIZE);
      const ty = Math.floor(y / TILE_SIZE);
      if (!isTileAreaFree(state, tx, ty, 1, 1).ok) continue;
      if (zone.id === 'core_farm') {
        // Keep spawn center and market checkout counter clear (beyond 78px auto-gather radius)
        if (Math.hypot(x - spawnSafeX, y - spawnSafeY) < 85) continue;
        const localTx = tx - bounds.tileX;
        const localTy = ty - bounds.tileY;
        if (localTx >= 4 && localTx <= 13 && localTy >= 2 && localTy <= 8) continue;
      }
    }

    state.resourceNodes.push({
      id: nextId(state, 'node'),
      zoneId: zone.id,
      resourceId: item.resourceId,
      x,
      y,
      respawnSec: item.respawnSec,
      gatherAmount: item.gatherAmount,
      icon: item.icon,
      color: item.color,
      depleted: false,
      respawnTimer: 0,
    });
  }
}

const VILLAGER_PROFILES = [
  { name: '麵包師艾瑪', icon: '👩‍🍳' },
  { name: '鐵匠巴頓', icon: '🧔' },
  { name: '藥草師露娜', icon: '🧝‍♀️' },
  { name: '商隊領隊卡爾', icon: '🤠' },
  { name: '酒館老闆老湯姆', icon: '🍺' },
];

export function getHeroExpForNextLevel(level: number): number {
  return Math.round(30 + (Math.max(1, level) - 1) * 18);
}

/**
 * Returns only resources that the player can genuinely collect, farm, ranch, process, or currently owns.
 * Prevents uncollectable demands like corn/pumpkin/ore/milk/cheese unless actually available.
 */
export function getCollectableResourceIds(state: GameState): string[] {
  const allowed = new Set<string>();

  // 1. Gatherable resource nodes present in currently unlocked zones
  for (const zid of state.unlockedZoneIds) {
    const z = MAP_ZONE_MAP[zid];
    if (!z) continue;
    for (const rn of z.resourceNodes) {
      allowed.add(rn.resourceId);
    }
    if (z.wildlifePool.length > 0) {
      allowed.add('meat');
      allowed.add('pelt');
    }
  }
  for (const node of state.resourceNodes) {
    if (isZoneUnlocked(state, node.zoneId)) {
      allowed.add(node.resourceId);
    }
  }

  // 2. Farming crops (auto-farming grows wheat; corn/pumpkin only if actively planted or already owned)
  if (state.plots.some((p) => p.status === 'active') || getInventoryCount(state, 'wheat') > 0) {
    allowed.add('wheat');
  }
  for (const plot of state.plots) {
    if (plot.cropId === 'corn' || plot.cropId === 'pumpkin') {
      allowed.add(plot.cropId);
    }
  }

  // 3. Livestock & processing outputs only when the corresponding facility/animal exists or stock > 0
  if (
    state.buildings.some((b) => b.configId === 'chicken_coop' && b.status !== 'ruined') ||
    state.livestock.some((a) => a.configId === 'chicken')
  ) {
    allowed.add('egg');
  }
  if (
    state.buildings.some((b) => b.configId === 'cow_barn' && b.status !== 'ruined') ||
    state.livestock.some((a) => a.configId === 'cow')
  ) {
    allowed.add('milk');
  }
  if (state.buildings.some((b) => b.configId === 'packing_machine' && b.status !== 'ruined')) {
    allowed.add('cheese');
  }

  // 4. Anything already held in inventory (>0) can be demanded except corn unless planted/owned
  for (const res of RESOURCES) {
    if (getInventoryCount(state, res.id) > 0) {
      allowed.add(res.id);
    }
  }

  const ordered = RESOURCES.map((r) => r.id).filter((id) => allowed.has(id));
  return ordered.length > 0 ? ordered : ['wheat', 'wood', 'pasture_grass', 'wild_berry'];
}

export function generateVillagerOrder(state: GameState): VillagerOrder {
  const profile =
    VILLAGER_PROFILES[Math.floor(Math.random() * VILLAGER_PROFILES.length)];

  const eligibleSet = new Set(getCollectableResourceIds(state));
  const candidates = RESOURCES.filter((r) => eligibleSet.has(r.id));

  const itemCount = state.stage >= 2 ? 2 : Math.random() < 0.55 ? 2 : 1;
  const pickedIds = new Set<string>();
  const requirements: ResourceStack[] = [];
  let baseGoldSum = 0;

  for (let i = 0; i < itemCount; i++) {
    const pool = candidates.filter((c) => !pickedIds.has(c.id));
    if (pool.length === 0) break;
    const res = pool[Math.floor(Math.random() * pool.length)];
    pickedIds.add(res.id);
    const qty =
      res.category === 'material' || res.category === 'crop'
        ? 3 + Math.floor(Math.random() * 4) + state.stage
        : 1 + Math.floor(Math.random() * 3);
    requirements.push({ resourceId: res.id, amount: qty });
    baseGoldSum += res.baseValue * qty;
  }

  const rewardGold = Math.max(25, Math.round(baseGoldSum * 1.45));
  const rewardRep = Math.max(2, Math.round(requirements.length * 2 + state.stage));

  return {
    id: nextId(state, 'order'),
    villagerName: profile.name,
    villagerIcon: profile.icon,
    requirements,
    rewardGold,
    rewardRep,
    expiresInSec: 150,
  };
}

export function getGuardPatrolWaypoints(state: GameState): { x: number; y: number }[] {
  const core = MAP_ZONE_MAP['core_farm'];
  const bounds = getZoneBounds(core);
  // Patrol around core farm perimeter and near walls
  const margin = 44;
  const points: { x: number; y: number }[] = [
    { x: bounds.x + margin, y: bounds.y + margin },
    { x: bounds.x + bounds.width - margin, y: bounds.y + margin },
    { x: bounds.x + bounds.width - margin, y: bounds.y + bounds.height - margin },
    { x: bounds.x + margin, y: bounds.y + bounds.height - margin },
  ];
  // If fertile_meadow is unlocked, extend eastern patrol point slightly
  if (isZoneUnlocked(state, 'fertile_meadow')) {
    const meadow = MAP_ZONE_MAP['fertile_meadow'];
    const mb = getZoneBounds(meadow);
    points.splice(2, 0, {
      x: mb.x + mb.width * 0.45,
      y: mb.y + mb.height * 0.5,
    });
  }
  return points;
}

export function getConstructionSiteCenter(site: ConstructionSiteInstance): {
  x: number;
  y: number;
} {
  const cfg =
    site.kind === 'worker' ? null : BUILDING_MAP[site.buildingConfigId];
  const w = (cfg?.widthTiles ?? 1) * TILE_SIZE;
  const h = (cfg?.heightTiles ?? 1) * TILE_SIZE;
  return {
    x: site.tileX * TILE_SIZE + w / 2,
    y: site.tileY * TILE_SIZE + h / 2,
  };
}

export const STARTER_WALL_OFFSETS: [number, number][] = [
  [1, 0],
  [2, 0],
  [3, 0],
  [1, 1],
  [1, 2],
  [1, 3],
  [1, 4],
  [1, 5],
  [1, 6],
  [1, 9],
  [1, 10],
  [1, 11],
  [1, 12],
  [1, 13],
  [1, 14],
  [1, 15],
  [2, 15],
  [3, 15],
];

export const CORE_REQUIRED_SITE_IDS = [
  'pad_cow_barn',
  'pad_packer',
  'tower_nw',
  'tower_sw',
  'tower_ne',
  'tower_se',
];

export function getCoreBuildProgress(state: GameState): {
  completed: number;
  total: number;
  readyForOuter: boolean;
} {
  const sites = (state.constructionSites ?? []).filter((s) =>
    CORE_REQUIRED_SITE_IDS.includes(s.configId)
  );
  if (sites.length === 0) {
    return {
      completed: CORE_REQUIRED_SITE_IDS.length,
      total: CORE_REQUIRED_SITE_IDS.length,
      readyForOuter: true,
    };
  }
  const completed = sites.filter((s) => s.completed).length;
  return {
    completed,
    total: sites.length,
    readyForOuter: completed >= sites.length,
  };
}

export function getTownWallBoundsTiles(wallRingTier: 1 | 2): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  if (wallRingTier === 2) {
    return {
      minX: 1 * ZONE_COLS,
      maxX: 4 * ZONE_COLS - 1,
      minY: 1 * ZONE_ROWS,
      maxY: 4 * ZONE_ROWS - 1,
    };
  }
  const coreBounds = getZoneBounds(MAP_ZONE_MAP['core_farm']);
  return {
    minX: coreBounds.tileX + 1,
    maxX: coreBounds.tileX + 16,
    minY: coreBounds.tileY,
    maxY: coreBounds.tileY + 15,
  };
}

export function isTileInsideTownWalls(
  state: GameState,
  tileX: number,
  tileY: number,
  widthTiles = 1,
  heightTiles = 1,
  allowOnPerimeter = false
): boolean {
  const b = getTownWallBoundsTiles(state.wallRingTier ?? 1);
  const pad = allowOnPerimeter ? 0 : 1;
  return (
    tileX >= b.minX + pad &&
    tileX + widthTiles - 1 <= b.maxX - pad &&
    tileY >= b.minY + pad &&
    tileY + heightTiles - 1 <= b.maxY - pad
  );
}

export function createConstructionSitesFromConfig(
  existing?: ConstructionSiteInstance[]
): ConstructionSiteInstance[] {
  const byConfig = new Map((existing ?? []).map((s) => [s.configId, s]));
  const result: ConstructionSiteInstance[] = [];
  for (const cfg of CONSTRUCTION_SITES) {
    const zone = MAP_ZONE_MAP[cfg.zoneId];
    const bCfg = BUILDING_MAP[cfg.buildingConfigId];
    const kind = cfg.kind ?? 'building';
    const wCfg =
      kind === 'worker' && cfg.workerConfigId
        ? WORKER_MAP_SAFE(cfg.workerConfigId)
        : undefined;
    if (!zone || (!bCfg && !wCfg)) continue;
    const zb = getZoneBounds(zone);
    const prev = byConfig.get(cfg.id);
    if (prev) {
      result.push({
        ...prev,
        label: cfg.label,
        kind,
        zoneId: cfg.zoneId,
        tileX: zb.tileX + cfg.offsetTileX,
        tileY: zb.tileY + cfg.offsetTileY,
        unlockStage: cfg.unlockStage,
        requiresCoreComplete: cfg.requiresCoreComplete,
        requiresWallExpand: cfg.requiresWallExpand,
      });
      continue;
    }
    const reqMats =
      kind === 'worker'
        ? (cfg.overrideMaterials ?? []).map((m) => ({
            resourceId: m.resourceId,
            amount: m.amount,
          }))
        : (cfg.overrideMaterials ?? bCfg?.costMaterials ?? []).map((m) => ({
            resourceId: m.resourceId,
            amount: m.amount,
          }));
    const paidMaterials: Record<string, number> = {};
    for (const m of reqMats) paidMaterials[m.resourceId] = 0;

    result.push({
      id: `site_${cfg.id}`,
      configId: cfg.id,
      label: cfg.label,
      kind,
      workerConfigId: cfg.workerConfigId,
      zoneId: cfg.zoneId,
      buildingConfigId: cfg.buildingConfigId,
      tileX: zb.tileX + cfg.offsetTileX,
      tileY: zb.tileY + cfg.offsetTileY,
      unlockStage: cfg.unlockStage,
      requiresCoreComplete: cfg.requiresCoreComplete,
      requiresWallExpand: cfg.requiresWallExpand,
      requiredGold:
        cfg.overrideGold ?? wCfg?.hireCost ?? bCfg?.costGold ?? 50,
      paidGold: 0,
      requiredMaterials: reqMats,
      paidMaterials,
      completed: false,
    });
  }
  return result;
}

export function getSellPadPosition(): { x: number; y: number } {
  const coreBounds = getZoneBounds(MAP_ZONE_MAP['core_farm']);
  return {
    x: coreBounds.x + 8.5 * TILE_SIZE,
    y: coreBounds.y + 5.2 * TILE_SIZE,
  };
}

export function getCashDropAreaPosition(index: number): { x: number; y: number } {
  const coreBounds = getZoneBounds(MAP_ZONE_MAP['core_farm']);
  const col = index % 3;
  const row = Math.floor(index / 3) % 3;
  return {
    x: coreBounds.x + (10.6 + col * 0.42) * TILE_SIZE,
    y: coreBounds.y + (5.2 + row * 0.42) * TILE_SIZE,
  };
}

export function spawnCashPile(
  state: GameState,
  x: number,
  y: number,
  amount: number
): void {
  if (amount <= 0) return;
  // Merge into nearby cash pile if very close to keep ground neat
  const nearby = state.cashPiles.find(
    (c) => Math.hypot(c.x - x, c.y - y) <= 14
  );
  if (nearby) {
    nearby.amount += amount;
    return;
  }
  state.cashPiles.push({
    id: nextId(state, 'cash'),
    x,
    y,
    amount,
  });
}

export function spawnFlyingItem(
  state: GameState,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  color: string,
  kind: FlyingItem['kind'] = 'wood'
): void {
  if (state.flyingItems.length > 48) return;
  state.flyingItems.push({
    id: nextId(state, 'fly'),
    fromX,
    fromY,
    toX,
    toY,
    progress: 0,
    color,
    kind,
  });
}

export function getMarketSlotPosition(slotIndex: number): { x: number; y: number } {
  const coreBounds = getZoneBounds(MAP_ZONE_MAP['core_farm']);
  const offsets = [
    { dx: 7.6, dy: 6.2 },
    { dx: 8.5, dy: 6.2 },
    { dx: 9.4, dy: 6.2 },
    { dx: 8.5, dy: 6.75 },
  ];
  const off = offsets[slotIndex % offsets.length];
  return {
    x: coreBounds.x + off.dx * TILE_SIZE,
    y: coreBounds.y + off.dy * TILE_SIZE,
  };
}

export function getMarketExitPosition(): { x: number; y: number } {
  const coreBounds = getZoneBounds(MAP_ZONE_MAP['core_farm']);
  return {
    x: coreBounds.x + 8.5 * TILE_SIZE,
    y: coreBounds.y + 15.2 * TILE_SIZE,
  };
}

export function spawnVisitingCustomer(
  state: GameState,
  slotIndex: number,
  startAtSlot = false
): AmbientVillager {
  const profiles: Array<{
    name: string;
    roleStyle: AmbientVillager['roleStyle'];
  }> = [
    { name: '麵包師艾瑪', roleStyle: 'baker' },
    { name: '鐵匠巴頓', roleStyle: 'blacksmith' },
    { name: '商隊旅人卡爾', roleStyle: 'merchant' },
  ];
  const prof = profiles[Math.floor(Math.random() * profiles.length)];

  const availableIds = getCollectableResourceIds(state);
  const chosenId =
    availableIds[Math.floor(Math.random() * availableIds.length)] ?? 'wheat';
  const res = RESOURCE_MAP[chosenId];
  const amount =
    chosenId === 'wheat' || chosenId === 'wood' || chosenId === 'pasture_grass'
      ? 2 + Math.floor(Math.random() * 3)
      : 1 + Math.floor(Math.random() * 2);

  const rewardGold = Math.max(18, Math.round((res?.baseValue ?? 8) * amount * 1.65));
  const rewardRep = Math.max(1, Math.ceil(amount / 2));

  const slotPos = getMarketSlotPosition(slotIndex);
  const exitPos = getMarketExitPosition();
  const spawnX = startAtSlot ? slotPos.x : exitPos.x + (Math.random() - 0.5) * 40;
  const spawnY = startAtSlot ? slotPos.y : exitPos.y;

  const villager: AmbientVillager = {
    id: nextId(state, 'vil'),
    name: prof.name,
    roleStyle: prof.roleStyle,
    x: spawnX,
    y: spawnY,
    targetX: slotPos.x,
    targetY: slotPos.y,
    waitTimer: 0,
    facingAngle: -Math.PI / 2,
    status: startAtSlot ? 'waiting' : 'arriving',
    slotIndex,
    request: { resourceId: chosenId, amount },
    rewardGold,
    rewardRep,
  };
  state.ambientVillagers.push(villager);
  return villager;
}

export function createInteractivePads(): InteractivePad[] {
  const coreBounds = getZoneBounds(MAP_ZONE_MAP['core_farm']);
  const ct = coreBounds.tileX;
  const cy = coreBounds.tileY;
  // Generously spaced (>= 3.2 tiles / 128px apart) so walking between pads never triggers by mistake
  return [
    {
      id: 'pad_stage_upgrade',
      kind: 'stage_upgrade',
      label: '升級莊園階段',
      tileX: ct + 10.0,
      tileY: cy + 1.2,
      color: '#a855f7',
      icon: '🏰',
    },
    {
      id: 'pad_worker_upgrade',
      kind: 'worker_gear_upgrade',
      label: '強化員工裝備',
      tileX: ct + 13.8,
      tileY: cy + 1.2,
      color: '#3b82f6',
      icon: '⚒️',
    },
    {
      id: 'pad_order_trade',
      kind: 'order_trade',
      label: '交付居民訂單',
      tileX: ct + 5.0,
      tileY: cy + 5.2,
      color: '#10b981',
      icon: '🤝',
    },
    {
      id: 'pad_quick_sell',
      kind: 'quick_sell',
      label: '農牧餘貨換錢',
      tileX: ct + 13.8,
      tileY: cy + 4.4,
      color: '#eab308',
      icon: '💰',
    },
    {
      id: 'pad_building_upgrade',
      kind: 'building_upgrade',
      label: '加固升級建築',
      tileX: ct + 2.6,
      tileY: cy + 10.2,
      color: '#f59e0b',
      icon: '⬆️',
    },
    {
      id: 'pad_buy_cow',
      kind: 'buy_cow',
      label: '購買乳牛',
      tileX: ct + 6.8,
      tileY: cy + 13.4,
      color: '#ec4899',
      icon: '🐄',
    },
    {
      id: 'pad_buy_chicken',
      kind: 'buy_chicken',
      label: '購買蛋雞',
      tileX: ct + 11.4,
      tileY: cy + 13.4,
      color: '#f97316',
      icon: '🐔',
    },
    {
      id: 'pad_wall_upgrade',
      kind: 'wall_upgrade',
      label: '強化城牆',
      tileX: ct + 14.8,
      tileY: cy + 8.6,
      color: '#ea580c',
      icon: '🧱',
    },
    {
      id: 'pad_tower_upgrade',
      kind: 'tower_upgrade',
      label: '強化箭塔',
      tileX: ct + 14.8,
      tileY: cy + 11.8,
      color: '#8b5cf6',
      icon: '🗼',
    },
  ];
}

export function getInteractivePadCenter(pad: InteractivePad): {
  x: number;
  y: number;
} {
  return {
    x: pad.tileX * TILE_SIZE + TILE_SIZE / 2,
    y: pad.tileY * TILE_SIZE + TILE_SIZE / 2,
  };
}

export function spawnStarterAnimalForBuilding(
  state: GameState,
  building: BuildingInstance
): void {
  const bCfg = BUILDING_MAP[building.configId];
  if (!bCfg?.allowedLivestockIds || bCfg.allowedLivestockIds.length === 0) return;
  const animalId = bCfg.allowedLivestockIds[0];
  const aCfg = LIVESTOCK_MAP[animalId];
  if (!aCfg) return;

  const existingCount = state.livestock.filter(
    (a) => a.buildingId === building.id
  ).length;
  const cap = bCfg.housingCapacity ?? 0;
  const targetStarter = building.configId === 'chicken_coop' ? 2 : 1;
  const toSpawn = Math.max(0, Math.min(targetStarter, cap - existingCount));
  const center = getBuildingCenter(building);

  for (let i = 0; i < toSpawn; i++) {
    state.livestock.push({
      id: nextId(state, 'ani'),
      configId: aCfg.id,
      buildingId: building.id,
      x: center.x + (i === 0 ? 8 : 16),
      y: center.y + 18,
      targetX: center.x + (i === 0 ? 12 : 4),
      targetY: center.y + 20,
      hp: aCfg.maxHp,
      maxHp: aCfg.maxHp,
      hunger: 88,
      mood: 92,
      productionTimer: Math.max(2, aCfg.productionIntervalSec * 0.45),
      readyProducts: [],
    });
  }
}

export function createInitialState(): GameState {
  const coreZone = MAP_ZONE_MAP['core_farm'];
  const coreBounds = getZoneBounds(coreZone);

  const inventory: Record<string, number> = {};
  for (const r of RESOURCES) {
    inventory[r.id] = 0;
  }
  inventory['wood'] = 42;
  inventory['stone'] = 18;
  inventory['pasture_grass'] = 14;
  inventory['wheat'] = 8;

  const state: GameState = {
    version: 1,
    elapsedSec: 0,
    speedMultiplier: 1,
    gold: 260,
    reputation: 0,
    stage: 1,
    wallRingTier: 1,
    baseStorageCapacity: 120,
    baseWorkerCap: 14,
    wageCycleTimer: 60,
    inventory,
    recentResourceGains: {},
    borderPrompt: null,
    borderWarnCooldown: 0,
    unlockedZoneIds: MAP_ZONES.filter((z) => z.unlockedByDefault).map((z) => z.id),
    player: {
      x: coreBounds.x + 7.5 * TILE_SIZE,
      y: coreBounds.y + 8.8 * TILE_SIZE,
      hp: 160,
      maxHp: 160,
      speed: 175,
      baseDamage: 24,
      attackRange: 105,
      attackCooldown: 0,
      gatherCooldown: 0,
      buildCooldown: 0,
      interactCooldown: 0,
      regenDelayTimer: 0,
      invulnTimer: 0,
      facingAngle: 0,
      attackSwingTimer: 0,
      level: 1,
      exp: 0,
      expToNext: getHeroExpForNextLevel(1),
      kills: 0,
    },
    plots: [],
    buildings: [],
    constructionSites: [],
    interactivePads: createInteractivePads(),
    padCooldown: 0,
    livestock: [],
    workers: [],
    resourceNodes: [],
    enemies: [],
    ambientVillagers: [],
    villagerSpawnTimer: 3,
    sellCooldown: 0,
    cashPiles: [],
    flyingItems: [],
    projectiles: [],
    floatingTexts: [],
    orders: [],
    threat: {
      currentScore: 0,
      nextRaidThreshold: STAGE_MAP[1].raidTriggerThreat,
      raidWarningTimer: 0,
      raidActive: false,
      raidWaveNumber: 0,
      raidCooldownTimer: 0,
      bossCooldownTimer: 0,
    },
    zoneSpawnTimers: {},
    logs: [],
    camera: {
      x: coreBounds.x + 7.5 * TILE_SIZE,
      y: coreBounds.y + 8.0 * TILE_SIZE,
      zoom: 1,
      yaw: 0,
    },
    nextEntitySeq: 1,
  };

  // Place starter buildings in core_farm
  const ct = coreBounds.tileX;
  const cy = coreBounds.tileY;

  const addStarterBuilding = (configId: string, tx: number, ty: number): BuildingInstance => {
    const maxHp = getBuildingMaxHp(configId, 1, 1);
    const b: BuildingInstance = {
      id: nextId(state, 'bld'),
      configId,
      tileX: tx,
      tileY: ty,
      level: 1,
      hp: maxHp,
      maxHp,
      status: 'active',
      fireCooldown: 0,
    };
    state.buildings.push(b);
    return b;
  };

  addStarterBuilding('warehouse', ct + 4, cy + 2);
  addStarterBuilding('tavern', ct + 7, cy + 2);
  const starterCoop = addStarterBuilding('chicken_coop', ct + 12, cy + 6);

  // Starter connected L-shaped western wooden frontier palisades (clean 2-tile West Gate at y = 7..8)
  for (const [ox, oy] of STARTER_WALL_OFFSETS) {
    addStarterBuilding('wood_wall', ct + ox, cy + oy);
  }

  // Config-driven walk-to-build construction pads (outer walls, arrow towers, ranch pads)
  state.constructionSites = createConstructionSitesFromConfig();

  // Starter 4 farm plots
  const starterPlots: [number, number, string | null, number][] = [
    [ct + 4, cy + 7, 'wheat', 0.5],
    [ct + 5, cy + 7, 'wheat', 0.25],
    [ct + 4, cy + 8, null, 0],
    [ct + 5, cy + 8, null, 0],
  ];
  for (const [tx, ty, cropId, progress] of starterPlots) {
    state.plots.push({
      id: nextId(state, 'plot'),
      tileX: tx,
      tileY: ty,
      cropId,
      growthProgress: progress,
      watered: cropId !== null,
      waterTimer: cropId !== null ? 22 : 0,
      status: 'active',
      hp: 60,
      maxHp: 60,
    });
  }

  // Starter chickens (2 hens, 1st hen starts with 1 fresh egg ready to collect!)
  const coopCenter = getBuildingCenter(starterCoop);
  const chickenCfg = LIVESTOCK_MAP['chicken'];
  state.livestock.push(
    {
      id: nextId(state, 'ani'),
      configId: 'chicken',
      buildingId: starterCoop.id,
      x: coopCenter.x - 12,
      y: coopCenter.y + 18,
      targetX: coopCenter.x + 14,
      targetY: coopCenter.y + 18,
      hp: chickenCfg.maxHp,
      maxHp: chickenCfg.maxHp,
      hunger: 88,
      mood: 92,
      productionTimer: 4,
      readyProducts: [{ resourceId: 'egg', amount: 1 }],
    },
    {
      id: nextId(state, 'ani'),
      configId: 'chicken',
      buildingId: starterCoop.id,
      x: coopCenter.x + 12,
      y: coopCenter.y + 20,
      targetX: coopCenter.x - 10,
      targetY: coopCenter.y + 18,
      hp: chickenCfg.maxHp,
      maxHp: chickenCfg.maxHp,
      hunger: 85,
      mood: 90,
      productionTimer: 7,
      readyProducts: [],
    }
  );

  // Populate unlocked zones' resource nodes & spawn timers
  for (const zid of state.unlockedZoneIds) {
    const zone = MAP_ZONE_MAP[zid];
    if (zone) {
      populateZoneResourceNodes(state, zone);
      state.zoneSpawnTimers[zid] = {};
      for (const wp of zone.wildlifePool) {
        state.zoneSpawnTimers[zid][wp.enemyId] = wp.spawnIntervalSec * 0.6;
      }
    }
  }

  // Nearby wood & stone nodes inside western yard for fast start
  state.resourceNodes.push(
    {
      id: nextId(state, 'node'),
      zoneId: 'core_farm',
      resourceId: 'wood',
      x: coreBounds.x + 3.2 * TILE_SIZE,
      y: coreBounds.y + 4.2 * TILE_SIZE,
      respawnSec: 8,
      gatherAmount: 5,
      icon: '🌳',
      color: '#27ae60',
      depleted: false,
      respawnTimer: 0,
    },
    {
      id: nextId(state, 'node'),
      zoneId: 'core_farm',
      resourceId: 'wood',
      x: coreBounds.x + 3.2 * TILE_SIZE,
      y: coreBounds.y + 6.2 * TILE_SIZE,
      respawnSec: 8,
      gatherAmount: 5,
      icon: '🌲',
      color: '#15803d',
      depleted: false,
      respawnTimer: 0,
    },
    {
      id: nextId(state, 'node'),
      zoneId: 'core_farm',
      resourceId: 'wood',
      x: coreBounds.x + 14.2 * TILE_SIZE,
      y: coreBounds.y + 2.8 * TILE_SIZE,
      respawnSec: 8,
      gatherAmount: 5,
      icon: '🌲',
      color: '#15803d',
      depleted: false,
      respawnTimer: 0,
    },
    {
      id: nextId(state, 'node'),
      zoneId: 'core_farm',
      resourceId: 'wood',
      x: coreBounds.x + 9.2 * TILE_SIZE,
      y: coreBounds.y + 13.8 * TILE_SIZE,
      respawnSec: 8,
      gatherAmount: 5,
      icon: '🌳',
      color: '#22c55e',
      depleted: false,
      respawnTimer: 0,
    },
    {
      id: nextId(state, 'node'),
      zoneId: 'core_farm',
      resourceId: 'stone',
      x: coreBounds.x + 3.2 * TILE_SIZE,
      y: coreBounds.y + 5.6 * TILE_SIZE,
      respawnSec: 9,
      gatherAmount: 4,
      icon: '🪨',
      color: '#7f8c8d',
      depleted: false,
      respawnTimer: 0,
    },
    {
      id: nextId(state, 'node'),
      zoneId: 'core_farm',
      resourceId: 'stone',
      x: coreBounds.x + 3.2 * TILE_SIZE,
      y: coreBounds.y + 8.2 * TILE_SIZE,
      respawnSec: 9,
      gatherAmount: 4,
      icon: '🪨',
      color: '#94a3b8',
      depleted: false,
      respawnTimer: 0,
    },
    {
      id: nextId(state, 'node'),
      zoneId: 'core_farm',
      resourceId: 'stone',
      x: coreBounds.x + 14.2 * TILE_SIZE,
      y: coreBounds.y + 6.2 * TILE_SIZE,
      respawnSec: 9,
      gatherAmount: 4,
      icon: '🪨',
      color: '#94a3b8',
      depleted: false,
      respawnTimer: 0,
    },
    {
      id: nextId(state, 'node'),
      zoneId: 'core_farm',
      resourceId: 'stone',
      x: coreBounds.x + 11.8 * TILE_SIZE,
      y: coreBounds.y + 12.2 * TILE_SIZE,
      respawnSec: 9,
      gatherAmount: 4,
      icon: '🪨',
      color: '#94a3b8',
      depleted: false,
      respawnTimer: 0,
    }
  );

  // Populate 3 initial villager orders
  for (let i = 0; i < 3; i++) {
    state.orders.push(generateVillagerOrder(state));
  }

  // Spawn 3 living visiting villagers waiting with resource demands in the market plaza
  for (let slot = 0; slot < 3; slot++) {
    spawnVisitingCustomer(state, slot, true);
  }

  const derived = computeDerivedStats(state);
  state.threat.currentScore = derived.threatScore;

  addLog(
    state,
    '歡迎來到邊境農牧莊園！靠近資源自動採集、靠近村民自動交貨賺金幣、走上發光建地自動築起外牆與箭塔，靠近敵人也會自動攻擊！',
    'success'
  );

  // Ensure RESOURCE_MAP & ENEMY_MAP imported references stay valid
  void RESOURCE_MAP;
  void ENEMY_MAP;

  return state;
}
