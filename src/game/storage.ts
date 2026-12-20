import { MAP_ZONE_MAP, RESOURCES, RESOURCE_MAP, TILE_SIZE, WORKER_MAP } from '../config';
import {
  computeDerivedStats,
  createConstructionSitesFromConfig,
  createInitialState,
  createInteractivePads,
  GameState,
  getBuildingMaxHp,
  getCollectableResourceIds,
  getHeroExpForNextLevel,
  getZoneAtTile,
  getZoneAtWorldPos,
  getZoneBounds,
  nextId,
  STARTER_WALL_OFFSETS,
} from './state';

export const SAVE_STORAGE_KEY = 'frontier_homestead_save_v1';

function normalizeState(raw: Partial<GameState>): GameState {
  const base = createInitialState();
  const mergedInventory: Record<string, number> = { ...base.inventory };
  if (raw.inventory && typeof raw.inventory === 'object') {
    for (const r of RESOURCES) {
      if (typeof raw.inventory[r.id] === 'number') {
        mergedInventory[r.id] = Math.max(0, raw.inventory[r.id]);
      }
    }
    for (const [k, v] of Object.entries(raw.inventory)) {
      if (typeof v === 'number') mergedInventory[k] = Math.max(0, v);
    }
  }

  // Always center walls, arrow towers, and town buildings strictly inside core_farm (wallRingTier: 1)
  const safeStage = Math.max(1, raw.stage ?? 1);
  const rawBuildings = Array.isArray(raw.buildings) ? raw.buildings : base.buildings;
  const oldWalls = rawBuildings.filter(
    (b) => b.configId === 'wood_wall' || b.configId === 'stone_wall'
  );
  const inheritedLevel =
    oldWalls.length > 0
      ? Math.max(
          1,
          Math.ceil(oldWalls.reduce((sum, w) => sum + w.level, 0) / oldWalls.length)
        )
      : 1;
  const resolvedBuildings = rawBuildings.filter((b) => {
    const z = getZoneAtTile(b.tileX, b.tileY);
    return z?.id === 'core_farm';
  });

  // Restore starter connected L-shaped western core_farm walls if migrating from a wallRingTier: 2 save
  const hasCoreWall = resolvedBuildings.some(
    (b) => b.configId === 'wood_wall' || b.configId === 'stone_wall'
  );
  if (!hasCoreWall) {
    const coreBounds = getZoneBounds(MAP_ZONE_MAP['core_farm']);
    const restoredHp = getBuildingMaxHp('wood_wall', inheritedLevel, safeStage);
    for (const [ox, oy] of STARTER_WALL_OFFSETS) {
      const tx = coreBounds.tileX + ox;
      const ty = coreBounds.tileY + oy;
      if (resolvedBuildings.some((b) => b.tileX === tx && b.tileY === ty)) continue;
      resolvedBuildings.push({
        id: `bld_core_wall_${ox}_${oy}`,
        configId: 'wood_wall',
        tileX: tx,
        tileY: ty,
        level: inheritedLevel,
        hp: restoredHp,
        maxHp: restoredHp,
        status: 'active',
        fireCooldown: 0,
      });
    }
  }

  const resolvedSites = createConstructionSitesFromConfig(
    Array.isArray(raw.constructionSites) ? raw.constructionSites : undefined
  ).map((site) => {
    const hasBuildingOnTile = resolvedBuildings.some(
      (b) => b.tileX === site.tileX && b.tileY === site.tileY
    );
    if (
      site.zoneId === 'core_farm' &&
      (site.buildingConfigId === 'wood_wall' ||
        site.buildingConfigId === 'stone_wall') &&
      !hasBuildingOnTile
    ) {
      return { ...site, completed: false };
    }
    if (site.kind === 'building' && !site.completed && hasBuildingOnTile) {
      return { ...site, completed: true };
    }
    return site;
  });

  let safePlayerX =
    typeof raw.player?.x === 'number' && Number.isFinite(raw.player.x)
      ? raw.player.x
      : base.player.x;
  let safePlayerY =
    typeof raw.player?.y === 'number' && Number.isFinite(raw.player.y)
      ? raw.player.y
      : base.player.y;
  const savedZones = Array.isArray(raw.unlockedZoneIds)
    ? raw.unlockedZoneIds
    : base.unlockedZoneIds;
  const pZone = getZoneAtWorldPos(safePlayerX, safePlayerY);
  if (!pZone || !savedZones.includes(pZone.id)) {
    safePlayerX = base.player.x;
    safePlayerY = base.player.y;
  }
  const safeCamX =
    typeof raw.camera?.x === 'number' && Number.isFinite(raw.camera.x)
      ? raw.camera.x
      : safePlayerX;
  const safeCamY =
    typeof raw.camera?.y === 'number' && Number.isFinite(raw.camera.y)
      ? raw.camera.y
      : safePlayerY;

  const safeLevel = Math.max(1, raw.player?.level ?? 1);
  const safeWorkers = Array.isArray(raw.workers)
    ? raw.workers.filter((w) => {
        const wCfg = WORKER_MAP[w.configId];
        return Boolean(wCfg) && wCfg.aiBehavior !== 'guard';
      })
    : base.workers;

  const normalized: GameState = {
    ...base,
    ...raw,
    wallRingTier: 1,
    inventory: mergedInventory,
    player: {
      ...base.player,
      ...(raw.player ?? {}),
      x: safePlayerX,
      y: safePlayerY,
      regenDelayTimer: raw.player?.regenDelayTimer ?? 0,
      invulnTimer: raw.player?.invulnTimer ?? 0,
      level: safeLevel,
      exp: Math.max(0, raw.player?.exp ?? 0),
      expToNext:
        typeof raw.player?.expToNext === 'number' && raw.player.expToNext > 0
          ? raw.player.expToNext
          : getHeroExpForNextLevel(safeLevel),
      kills: Math.max(0, raw.player?.kills ?? 0),
    },
    baseWorkerCap: Math.max(14, raw.baseWorkerCap ?? 14),
    recentResourceGains: {},
    borderPrompt: null,
    borderWarnCooldown: 0,
    threat: {
      ...base.threat,
      ...(raw.threat ?? {}),
      raidCooldownTimer: Math.max(0, raw.threat?.raidCooldownTimer ?? 0),
      bossCooldownTimer: Math.max(0, raw.threat?.bossCooldownTimer ?? 0),
    },
    camera: {
      ...base.camera,
      ...(raw.camera ?? {}),
      x: safeCamX,
      y: safeCamY,
      yaw: raw.camera?.yaw ?? 0,
    },
    unlockedZoneIds: Array.isArray(raw.unlockedZoneIds)
      ? raw.unlockedZoneIds
      : base.unlockedZoneIds,
    plots: Array.isArray(raw.plots) ? raw.plots : base.plots,
    buildings: resolvedBuildings,
    constructionSites: resolvedSites,
    interactivePads: createInteractivePads(),
    padCooldown: 0,
    livestock: Array.isArray(raw.livestock) ? raw.livestock : base.livestock,
    workers: safeWorkers,
    resourceNodes: Array.isArray(raw.resourceNodes)
      ? raw.resourceNodes
      : base.resourceNodes,
    enemies: Array.isArray(raw.enemies) ? raw.enemies : [],
    ambientVillagers: Array.isArray(raw.ambientVillagers)
      ? raw.ambientVillagers.map((v, idx) => ({
          ...v,
          status: v.status ?? 'waiting',
          slotIndex: v.slotIndex ?? idx % 4,
          request: v.request ?? { resourceId: 'wheat', amount: 2 },
          rewardGold: v.rewardGold ?? 24,
          rewardRep: v.rewardRep ?? 2,
        }))
      : base.ambientVillagers,
    villagerSpawnTimer:
      typeof raw.villagerSpawnTimer === 'number' ? raw.villagerSpawnTimer : 3,
    sellCooldown: typeof raw.sellCooldown === 'number' ? raw.sellCooldown : 0,
    cashPiles: Array.isArray(raw.cashPiles) ? raw.cashPiles : [],
    flyingItems: [],
    projectiles: Array.isArray(raw.projectiles) ? raw.projectiles : [],
    floatingTexts: [],
    orders: Array.isArray(raw.orders) ? raw.orders : base.orders,
    logs: Array.isArray(raw.logs) ? raw.logs : base.logs,
    zoneSpawnTimers:
      raw.zoneSpawnTimers && typeof raw.zoneSpawnTimers === 'object'
        ? raw.zoneSpawnTimers
        : base.zoneSpawnTimers,
  };

  // Recompute calmer wealth-capped threat score & give legacy saves a peaceful breather
  normalized.threat.currentScore = computeDerivedStats(normalized).threatScore;
  if (!normalized.threat.raidActive) {
    if (normalized.threat.nextRaidThreshold <= normalized.threat.currentScore) {
      normalized.threat.nextRaidThreshold =
        normalized.threat.currentScore + Math.round(180 + normalized.stage * 80);
    }
    if (
      (normalized.threat.raidWaveNumber ?? 0) >= 1 &&
      raw.threat?.bossCooldownTimer === undefined
    ) {
      normalized.threat.raidCooldownTimer = Math.max(
        normalized.threat.raidCooldownTimer,
        120
      );
      normalized.threat.bossCooldownTimer = Math.max(
        normalized.threat.bossCooldownTimer,
        300
      );
    }
  }

  // Top up guaranteed core_farm stone nodes for existing saves low on stone supply
  const coreStoneNodes = normalized.resourceNodes.filter(
    (n) => n.zoneId === 'core_farm' && n.resourceId === 'stone'
  );
  if (coreStoneNodes.length < 10) {
    const coreBounds = getZoneBounds(MAP_ZONE_MAP['core_farm']);
    const guaranteedStoneCoords: [number, number][] = [
      [3.2, 5.6],
      [3.2, 8.2],
      [14.2, 6.2],
      [11.8, 12.2],
    ];
    for (const [ox, oy] of guaranteedStoneCoords) {
      const sx = coreBounds.x + ox * TILE_SIZE;
      const sy = coreBounds.y + oy * TILE_SIZE;
      const existsNearby = normalized.resourceNodes.some(
        (n) =>
          n.resourceId === 'stone' && Math.hypot(n.x - sx, n.y - sy) <= 24
      );
      if (!existsNearby) {
        normalized.resourceNodes.push({
          id: nextId(normalized, 'node'),
          zoneId: 'core_farm',
          resourceId: 'stone',
          x: sx,
          y: sy,
          respawnSec: 9,
          gatherAmount: 4,
          icon: '🪨',
          color: '#94a3b8',
          depleted: false,
          respawnTimer: 0,
        });
      }
    }
  }

  // Replace any uncollectable customer/order demands from legacy saves (e.g. 'corn')
  const collectable = getCollectableResourceIds(normalized);
  const collectableSet = new Set(collectable);
  const fallbackPool = collectable.filter((id) => id !== 'corn' && id !== 'pumpkin');
  const pickCollectable = (idx: number) =>
    (fallbackPool.length > 0 ? fallbackPool : collectable)[
      idx % Math.max(1, fallbackPool.length || collectable.length)
    ] ?? 'wheat';

  normalized.ambientVillagers = normalized.ambientVillagers.map((v, idx) => {
    if (!v.request || collectableSet.has(v.request.resourceId)) return v;
    const replacementId = pickCollectable(idx);
    const res = RESOURCE_MAP[replacementId];
    return {
      ...v,
      request: { resourceId: replacementId, amount: v.request.amount },
      rewardGold: Math.max(18, Math.round((res?.baseValue ?? 8) * v.request.amount * 1.65)),
    };
  });

  normalized.orders = normalized.orders.map((order, oIdx) => {
    const fixedReqs = order.requirements.map((req, rIdx) => {
      if (collectableSet.has(req.resourceId)) return req;
      return { resourceId: pickCollectable(oIdx + rIdx), amount: req.amount };
    });
    return { ...order, requirements: fixedReqs };
  });

  return normalized;
}

export function saveGame(state: GameState): boolean {
  try {
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadGame(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GameState>;
    if (!parsed || typeof parsed !== 'object' || !parsed.player) {
      return null;
    }
    return normalizeState(parsed);
  } catch {
    return null;
  }
}

export function clearSavedGame(): void {
  try {
    localStorage.removeItem(SAVE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function exportSaveJson(state: GameState): string {
  return JSON.stringify(state, null, 2);
}

export function importSaveJson(rawJson: string): {
  ok: boolean;
  state?: GameState;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawJson) as Partial<GameState>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.gold !== 'number') {
      return { ok: false, error: '無效的存檔格式：缺少必要欄位' };
    }
    return { ok: true, state: normalizeState(parsed) };
  } catch (err) {
    return {
      ok: false,
      error: `JSON 解析失敗：${err instanceof Error ? err.message : '格式錯誤'}`,
    };
  }
}
