import {
  BUILDING_MAP,
  CROP_MAP,
  ENEMY_MAP,
  LIVESTOCK_MAP,
  MAP_ZONE_MAP,
  RESOURCE_MAP,
  STAGE_MAP,
  TILE_SIZE,
  WORKER_MAP,
  ZONE_COLS,
  ZONE_ROWS,
} from '../config';
import {
  addFloatingText,
  addInventory,
  addLog,
  BuildingInstance,
  canUnlockZone,
  computeDerivedStats,
  ConstructionSiteInstance,
  consumeInventory,
  consumeMaterials,
  FarmPlot,
  GameState,
  generateVillagerOrder,
  getBuildingCenter,
  getBuildingMaxHp,
  getInventoryCount,
  getPlotCenter,
  getZoneAtTile,
  getZoneBounds,
  hasMaterials,
  InteractivePad,
  isTileAreaFree,
  isTileInsideTownWalls,
  isZoneUnlocked,
  LivestockInstance,
  nextId,
  populateZoneResourceNodes,
  spawnStarterAnimalForBuilding,
  ToolMode,
} from './state';
import { ResourceStack, StageConfig } from '../config/types';
import { soundFx } from './sound';

export interface ActionResult {
  ok: boolean;
  message?: string;
}

export function getBuildingRepairCost(b: BuildingInstance): {
  gold: number;
  materials: ResourceStack[];
} {
  const cfg = BUILDING_MAP[b.configId];
  if (!cfg || b.hp >= b.maxHp) return { gold: 0, materials: [] };
  const damageRatio = Math.max(0.15, 1 - b.hp / b.maxHp);
  const ratio = cfg.repairCostRatio * damageRatio;
  const gold = Math.max(3, Math.round(cfg.costGold * ratio));
  const materials: ResourceStack[] = cfg.costMaterials
    .map((m) => ({
      resourceId: m.resourceId,
      amount: Math.max(1, Math.round(m.amount * ratio)),
    }))
    .filter((m) => m.amount > 0);
  return { gold, materials };
}

export function getBuildingUpgradeCost(b: BuildingInstance): {
  gold: number;
  materials: ResourceStack[];
} | null {
  const cfg = BUILDING_MAP[b.configId];
  if (!cfg) return null;
  if (!cfg.infiniteUpgrade && b.level >= cfg.maxLevel) return null;
  if (cfg.infiniteUpgrade) {
    // Wall & arrow tower upgrades strictly consume collected resources (wood/stone/ore)
    if (b.configId === 'wood_wall') {
      const mats: ResourceStack[] = [
        { resourceId: 'wood', amount: Math.max(4, Math.round(4 * (1 + b.level * 0.5))) },
        { resourceId: 'stone', amount: Math.max(2, Math.round(2 * (0.8 + b.level * 0.45))) },
      ];
      if (b.level >= 4) {
        mats.push({ resourceId: 'ore', amount: Math.max(1, b.level - 3) });
      }
      return { gold: 0, materials: mats };
    }
    if (b.configId === 'stone_wall') {
      const mats: ResourceStack[] = [
        { resourceId: 'stone', amount: Math.max(6, Math.round(6 * (1 + b.level * 0.5))) },
        { resourceId: 'wood', amount: Math.max(2, Math.round(2 * (0.8 + b.level * 0.4))) },
      ];
      if (b.level >= 2) {
        mats.push({ resourceId: 'ore', amount: Math.max(2, Math.round((b.level - 1) * 1.5)) });
      }
      return { gold: 0, materials: mats };
    }
    // watch_tower
    const mats: ResourceStack[] = [
      { resourceId: 'wood', amount: Math.max(10, Math.round(10 * (1 + b.level * 0.45))) },
      { resourceId: 'stone', amount: Math.max(6, Math.round(6 * (1 + b.level * 0.45))) },
    ];
    if (b.level >= 3) {
      mats.push({ resourceId: 'ore', amount: Math.max(1, Math.round((b.level - 2) * 1.5)) });
    }
    return { gold: 0, materials: mats };
  }
  const mult = Math.pow(cfg.upgradeCostMult, b.level);
  return {
    gold: Math.round(cfg.costGold * mult),
    materials: cfg.costMaterials.map((m) => ({
      resourceId: m.resourceId,
      amount: Math.max(1, Math.round(m.amount * mult)),
    })),
  };
}

export function tillPlot(
  state: GameState,
  tileX: number,
  tileY: number
): ActionResult {
  const check = isTileAreaFree(state, tileX, tileY, 1, 1);
  if (!check.ok) return { ok: false, message: check.reason };
  const targetZone = getZoneAtTile(tileX, tileY);
  if (!targetZone || targetZone.id !== 'core_farm') {
    return {
      ok: false,
      message: '所有城牆、箭塔與物資建物皆集中建於中央核心城鎮內！',
    };
  }
  if (!isTileInsideTownWalls(state, tileX, tileY, 1, 1, false)) {
    return {
      ok: false,
      message: '農田與物資設施必須位於中央核心城鎮城牆內！',
    };
  }
  if (state.gold < 4) return { ok: false, message: '開墾農地需要 4 金幣' };

  state.gold -= 4;
  state.plots.push({
    id: nextId(state, 'plot'),
    tileX,
    tileY,
    cropId: null,
    growthProgress: 0,
    watered: false,
    waterTimer: 0,
    status: 'active',
    hp: 60,
    maxHp: 60,
  });
  addFloatingText(
    state,
    tileX * TILE_SIZE + TILE_SIZE / 2,
    tileY * TILE_SIZE,
    '開墾完成',
    '#a9dfbf'
  );
  return { ok: true };
}

export function plantCrop(
  state: GameState,
  plotId: string,
  cropId: string
): ActionResult {
  const plot = state.plots.find((p) => p.id === plotId);
  const crop = CROP_MAP[cropId];
  if (!plot || !crop) return { ok: false, message: '找不到農田或作物' };
  if (plot.status !== 'active') {
    return { ok: false, message: '農田已受損，請先修復' };
  }
  if (plot.cropId) return { ok: false, message: '該農田已有作物' };
  if (state.stage < crop.unlockStage) {
    return { ok: false, message: `需先升級至階段 ${crop.unlockStage}` };
  }
  if (state.gold < crop.seedCost) {
    return { ok: false, message: `種子金幣不足 (${crop.seedCost})` };
  }

  state.gold -= crop.seedCost;
  plot.cropId = crop.id;
  plot.growthProgress = 0;
  const center = getPlotCenter(plot);
  addFloatingText(state, center.x, center.y - 10, `播種 ${crop.name}`, '#f9e79f');
  return { ok: true };
}

export function waterPlot(state: GameState, plotId: string): ActionResult {
  const plot = state.plots.find((p) => p.id === plotId);
  if (!plot) return { ok: false, message: '找不到農田' };
  if (plot.status !== 'active') return { ok: false, message: '農田已受損' };
  plot.watered = true;
  plot.waterTimer = 25;
  const center = getPlotCenter(plot);
  addFloatingText(state, center.x, center.y - 10, '💧 已澆水', '#85c1e9');
  return { ok: true };
}

export function harvestPlot(state: GameState, plotId: string): ActionResult {
  const plot = state.plots.find((p) => p.id === plotId);
  if (!plot || !plot.cropId) return { ok: false, message: '沒有可收成的作物' };
  if (plot.growthProgress < 1) return { ok: false, message: '作物尚未成熟' };
  const crop = CROP_MAP[plot.cropId];
  if (!crop) return { ok: false };

  const added = addInventory(state, crop.harvestResourceId, crop.harvestAmount);
  const center = getPlotCenter(plot);
  if (added <= 0) {
    addFloatingText(state, center.x, center.y - 12, '倉庫已滿！', '#e74c3c');
    return { ok: false, message: '倉庫已滿，請先出售、交付或加蓋倉庫' };
  }

  plot.cropId = null;
  plot.growthProgress = 0;
  soundFx.playGatherResource(crop.harvestResourceId);
  const res = RESOURCE_MAP[crop.harvestResourceId];
  addFloatingText(
    state,
    center.x,
    center.y - 12,
    `+${added} ${res?.name ?? crop.name}`,
    '#58d68d'
  );
  return { ok: true };
}

export function repairPlot(state: GameState, plotId: string): ActionResult {
  const plot = state.plots.find((p) => p.id === plotId);
  if (!plot) return { ok: false };
  if (plot.status === 'active' && plot.hp >= plot.maxHp) {
    return { ok: false, message: '農田狀況良好' };
  }
  if (!consumeInventory(state, 'wood', 1)) {
    return { ok: false, message: '修復農田需要 1 木材' };
  }
  plot.status = 'active';
  plot.hp = plot.maxHp;
  const center = getPlotCenter(plot);
  addFloatingText(state, center.x, center.y - 10, '🔧 農田已修復', '#82e0aa');
  return { ok: true };
}

export function placeBuilding(
  state: GameState,
  configId: string,
  tileX: number,
  tileY: number
): ActionResult {
  const cfg = BUILDING_MAP[configId];
  if (!cfg) return { ok: false, message: '無效的建築設定' };
  if (state.stage < cfg.unlockStage) {
    return { ok: false, message: `${cfg.name}需達到階段 ${cfg.unlockStage}` };
  }
  const check = isTileAreaFree(state, tileX, tileY, cfg.widthTiles, cfg.heightTiles);
  if (!check.ok) return { ok: false, message: check.reason };
  const targetZone = getZoneAtTile(tileX, tileY);
  if (!targetZone || targetZone.id !== 'core_farm') {
    return {
      ok: false,
      message: '所有城牆、箭塔與物資建物皆集中建於中央核心城鎮內！',
    };
  }
  const allowOnPerimeter = cfg.category === 'defense';
  if (
    !isTileInsideTownWalls(
      state,
      tileX,
      tileY,
      cfg.widthTiles,
      cfg.heightTiles,
      allowOnPerimeter
    )
  ) {
    return {
      ok: false,
      message: '所有物資建物必須蓋在中央核心城鎮城牆內！',
    };
  }
  if (state.gold < cfg.costGold) {
    return { ok: false, message: `金幣不足 (需 ${cfg.costGold})` };
  }
  if (!hasMaterials(state, cfg.costMaterials)) {
    return { ok: false, message: '建材不足' };
  }

  state.gold -= cfg.costGold;
  consumeMaterials(state, cfg.costMaterials);
  const maxHp = getBuildingMaxHp(cfg.id, 1, state.stage);
  const b: BuildingInstance = {
    id: nextId(state, 'bld'),
    configId: cfg.id,
    tileX,
    tileY,
    level: 1,
    hp: maxHp,
    maxHp,
    status: 'active',
    fireCooldown: 0,
  };
  state.buildings.push(b);
  spawnStarterAnimalForBuilding(state, b);

  // Mark any overlapping construction site completed
  for (const site of state.constructionSites) {
    if (site.completed) continue;
    const sCfg = BUILDING_MAP[site.buildingConfigId];
    const sw = sCfg?.widthTiles ?? 1;
    const sh = sCfg?.heightTiles ?? 1;
    const overlapX = tileX < site.tileX + sw && tileX + cfg.widthTiles > site.tileX;
    const overlapY = tileY < site.tileY + sh && tileY + cfg.heightTiles > site.tileY;
    if (overlapX && overlapY) {
      site.completed = true;
    }
  }

  const center = getBuildingCenter(b);
  addFloatingText(state, center.x, center.y - 16, `建造 ${cfg.name}`, '#f7dc6f');
  addLog(state, `已建造【${cfg.name}】`, 'success');
  return { ok: true };
}

export function getConstructionProgress(site: ConstructionSiteInstance): number {
  let totalReq = site.requiredGold;
  let totalPaid = site.paidGold;
  for (const m of site.requiredMaterials) {
    totalReq += m.amount * 5;
    totalPaid += (site.paidMaterials[m.resourceId] ?? 0) * 5;
  }
  if (totalReq <= 0) return 1;
  return Math.max(0, Math.min(1, totalPaid / totalReq));
}

export function getConstructionRemainingText(site: ConstructionSiteInstance): string {
  const parts: string[] = [];
  for (const m of site.requiredMaterials) {
    const rem = Math.max(0, m.amount - (site.paidMaterials[m.resourceId] ?? 0));
    if (rem > 0) {
      const res = RESOURCE_MAP[m.resourceId];
      parts.push(`${res?.sprite.icon ?? ''}${rem}`);
    }
  }
  const remGold = Math.max(0, site.requiredGold - site.paidGold);
  if (remGold > 0) parts.push(`🪙${remGold}`);
  return parts.join(' ');
}

const SURPLUS_SELL_IDS = [
  'cheese',
  'milk',
  'egg',
  'pumpkin',
  'wild_berry',
  'feather',
  'raw_hide',
  'meat',
  'pelt',
  'fang',
  'corn',
];

export function getFirstUpgradeableBuilding(
  state: GameState
): BuildingInstance | null {
  const candidates = state.buildings.filter(
    (b) => b.status !== 'ruined' && getBuildingUpgradeCost(b) !== null
  );
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const ca = getBuildingUpgradeCost(a)!;
    const cb = getBuildingUpgradeCost(b)!;
    const affA =
      state.gold >= ca.gold && hasMaterials(state, ca.materials) ? 0 : 1;
    const affB =
      state.gold >= cb.gold && hasMaterials(state, cb.materials) ? 0 : 1;
    if (affA !== affB) return affA - affB;
    if (a.level !== b.level) return a.level - b.level;
    return ca.gold - cb.gold;
  });
  return candidates[0];
}

export function getLowestUpgradeableDefense(
  state: GameState,
  kind: 'wall' | 'tower'
): BuildingInstance | null {
  const matches = state.buildings.filter((b) => {
    if (b.status === 'ruined') return false;
    if (kind === 'wall') {
      return b.configId === 'wood_wall' || b.configId === 'stone_wall';
    }
    return b.configId === 'watch_tower';
  });
  if (matches.length === 0) return null;

  matches.sort((a, b) => {
    if (a.level !== b.level) return a.level - b.level;
    const ca = getBuildingUpgradeCost(a)!;
    const cb = getBuildingUpgradeCost(b)!;
    return ca.gold - cb.gold;
  });
  return matches[0];
}

export function getStageDefenseProgress(
  state: GameState,
  targetStage: StageConfig
): {
  wallsReady: number;
  wallsNeeded: number;
  wallLevel: number;
  towersReady: number;
  towersNeeded: number;
  towerLevel: number;
  satisfied: boolean;
  missingParts: string[];
} {
  const wallsNeeded = targetStage.requiredWallCount ?? 0;
  const wallLevel = targetStage.requiredWallLevel ?? 1;
  const towersNeeded = targetStage.requiredTowerCount ?? 0;
  const towerLevel = targetStage.requiredTowerLevel ?? 1;

  const wallsReady = state.buildings.filter(
    (b) =>
      b.status !== 'ruined' &&
      (b.configId === 'wood_wall' || b.configId === 'stone_wall') &&
      b.level >= wallLevel
  ).length;

  const towersReady = state.buildings.filter(
    (b) =>
      b.status !== 'ruined' &&
      b.configId === 'watch_tower' &&
      b.level >= towerLevel
  ).length;

  const missingParts: string[] = [];
  if (wallsReady < wallsNeeded) {
    missingParts.push(
      `🧱Lv.${wallLevel}城牆(${wallsReady}/${wallsNeeded})`
    );
  }
  if (towersReady < towersNeeded) {
    missingParts.push(
      `🗼Lv.${towerLevel}箭塔(${towersReady}/${towersNeeded})`
    );
  }

  return {
    wallsReady,
    wallsNeeded,
    wallLevel,
    towersReady,
    towersNeeded,
    towerLevel,
    satisfied: missingParts.length === 0,
    missingParts,
  };
}

export function getInteractivePadStatus(
  state: GameState,
  pad: InteractivePad
): { title: string; ready: boolean; missingText: string } {
  if (pad.kind === 'stage_upgrade') {
    const nextStage = STAGE_MAP[state.stage + 1];
    if (!nextStage) {
      return { title: '🏰 已達最高階', ready: false, missingText: '已達最高科技階段' };
    }
    const defProg = getStageDefenseProgress(state, nextStage);
    const missing: string[] = [...defProg.missingParts];
    if (state.gold < nextStage.requiredGold) {
      missing.push(`🪙缺${nextStage.requiredGold - state.gold}G`);
    }
    if (state.reputation < nextStage.requiredReputation) {
      missing.push(`⭐聲望缺${nextStage.requiredReputation - state.reputation}`);
    }
    for (const m of nextStage.requiredMaterials) {
      const have = getInventoryCount(state, m.resourceId);
      if (have < m.amount) {
        const res = RESOURCE_MAP[m.resourceId];
        missing.push(`${res?.sprite.icon ?? ''}${res?.name ?? ''}缺${m.amount - have}`);
      }
    }
    return {
      title: `🏰 升S${nextStage.stage} 🪙${nextStage.requiredGold} ⭐${nextStage.requiredReputation}`,
      ready: missing.length === 0,
      missingText: missing.join('、'),
    };
  }

  if (pad.kind === 'building_upgrade') {
    const bld = getFirstUpgradeableBuilding(state);
    if (!bld) {
      return { title: '⬆️ 建築已滿級', ready: false, missingText: '無可升級建築' };
    }
    const cfg = BUILDING_MAP[bld.configId];
    const cost = getBuildingUpgradeCost(bld)!;
    const missing: string[] = [];
    if (state.gold < cost.gold) missing.push(`🪙缺${cost.gold - state.gold}G`);
    for (const m of cost.materials) {
      const have = getInventoryCount(state, m.resourceId);
      if (have < m.amount) {
        const res = RESOURCE_MAP[m.resourceId];
        missing.push(`${res?.sprite.icon ?? ''}${res?.name ?? ''}缺${m.amount - have}`);
      }
    }
    return {
      title: `⬆️ 加固${cfg?.name ?? ''} 🪙${cost.gold}`,
      ready: missing.length === 0,
      missingText: missing.join('、'),
    };
  }

  if (pad.kind === 'wall_upgrade' || pad.kind === 'tower_upgrade') {
    const kind = pad.kind === 'wall_upgrade' ? 'wall' : 'tower';
    const bld = getLowestUpgradeableDefense(state, kind);
    if (!bld) {
      return {
        title: kind === 'wall' ? '🧱 強化城牆 (先建造)' : '🗼 強化箭塔 (需先建箭塔)',
        ready: false,
        missingText:
          kind === 'wall' ? '尚無可強化的完整城牆' : '請先踩發光箭塔地基建造防禦箭塔',
      };
    }
    const cost = getBuildingUpgradeCost(bld)!;
    const missing: string[] = [];
    if (state.gold < cost.gold) missing.push(`🪙缺${cost.gold - state.gold}G`);
    for (const m of cost.materials) {
      const have = getInventoryCount(state, m.resourceId);
      if (have < m.amount) {
        const res = RESOURCE_MAP[m.resourceId];
        missing.push(`${res?.sprite.icon ?? ''}${res?.name ?? ''}缺${m.amount - have}`);
      }
    }
    const icon = kind === 'wall' ? '🧱' : '🗼';
    const shortName = kind === 'wall' ? '城牆' : '箭塔';
    const matBadge = cost.materials
      .map((m) => `${RESOURCE_MAP[m.resourceId]?.sprite.icon ?? ''}${m.amount}`)
      .join(' ');
    const goldBadge = cost.gold > 0 ? ` 🪙${cost.gold}` : '';
    return {
      title: `${icon} 強${shortName} Lv.${bld.level}➜${bld.level + 1} ${matBadge}${goldBadge}`,
      ready: missing.length === 0,
      missingText: missing.join('、'),
    };
  }

  if (pad.kind === 'worker_gear_upgrade') {
    const candidates = state.workers
      .map((w) => {
        const cfg = WORKER_MAP[w.configId];
        const nextTier = cfg?.gearTiers.find((t) => t.tier === w.gearTier + 1);
        return nextTier ? { w, nextTier } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.nextTier.tier - b.nextTier.tier);

    if (candidates.length === 0) {
      return {
        title: '⚒️ 強化員工 (需先雇員)',
        ready: false,
        missingText: state.workers.length === 0 ? '請先踩招募地墊雇用幫手' : '所有員工皆已滿階',
      };
    }
    const { nextTier } = candidates[0];
    const missing: string[] = [];
    if (state.gold < nextTier.upgradeCostGold) {
      missing.push(`🪙缺${nextTier.upgradeCostGold - state.gold}G`);
    }
    for (const m of nextTier.upgradeCostMaterials) {
      const have = getInventoryCount(state, m.resourceId);
      if (have < m.amount) {
        const res = RESOURCE_MAP[m.resourceId];
        missing.push(`${res?.sprite.icon ?? ''}${res?.name ?? ''}缺${m.amount - have}`);
      }
    }
    return {
      title: `⚒️ 強員工 🪙${nextTier.upgradeCostGold}`,
      ready: missing.length === 0,
      missingText: missing.join('、'),
    };
  }

  if (pad.kind === 'buy_chicken' || pad.kind === 'buy_cow') {
    const animalId = pad.kind === 'buy_chicken' ? 'chicken' : 'cow';
    const cfg = LIVESTOCK_MAP[animalId];
    const hasSlot = state.buildings.some(
      (b) =>
        b.configId === cfg.requiredBuildingId &&
        b.status !== 'ruined' &&
        getBuildingLivestockOccupancy(state, b.id) <
          getBuildingLivestockCapacity(b)
    );
    const missing: string[] = [];
    if (!hasSlot) {
      const bCfg = BUILDING_MAP[cfg.requiredBuildingId];
      missing.push(`需建${bCfg?.name ?? '畜舍'}或尚無空位`);
    }
    if (state.gold < cfg.buyCost) {
      missing.push(`🪙缺${cfg.buyCost - state.gold}G`);
    }
    return {
      title: `${cfg.sprite.icon} 買${cfg.name} 🪙${cfg.buyCost}`,
      ready: missing.length === 0,
      missingText: missing.join('、'),
    };
  }

  if (pad.kind === 'order_trade') {
    const readyOrder = state.orders.find((o) => hasMaterials(state, o.requirements));
    if (readyOrder) {
      return {
        title: `🤝 交大訂單 +${readyOrder.rewardGold}G`,
        ready: true,
        missingText: '',
      };
    }
    const first = state.orders[0];
    if (!first) {
      return { title: '🤝 居民大訂單', ready: false, missingText: '目前無訂單' };
    }
    const missing = first.requirements
      .map((r) => {
        const have = getInventoryCount(state, r.resourceId);
        if (have >= r.amount) return null;
        const res = RESOURCE_MAP[r.resourceId];
        return `${res?.sprite.icon ?? ''}${res?.name ?? ''}缺${r.amount - have}`;
      })
      .filter((x): x is string => x !== null);
    return {
      title: `🤝 大訂單 +${first.rewardGold}G`,
      ready: false,
      missingText: missing.join('、'),
    };
  }

  // quick_sell
  const sellableCount = SURPLUS_SELL_IDS.reduce(
    (sum, id) => sum + getInventoryCount(state, id),
    0
  );
  return {
    title: sellableCount > 0 ? `💰 餘貨換錢 (${sellableCount}件)` : '💰 餘貨換錢',
    ready: sellableCount > 0,
    missingText: sellableCount > 0 ? '' : '尚無雞蛋/牛奶/野果等餘貨可賣',
  };
}

export function getSurplusSellResourceIds(): string[] {
  return SURPLUS_SELL_IDS;
}

export function repairBuilding(
  state: GameState,
  buildingId: string
): ActionResult {
  const b = state.buildings.find((item) => item.id === buildingId);
  if (!b) return { ok: false, message: '找不到建築' };
  const cfg = BUILDING_MAP[b.configId];
  if (!cfg) return { ok: false };
  if (b.hp >= b.maxHp && b.status === 'active') {
    return { ok: false, message: '建築完好無需修復' };
  }

  const cost = getBuildingRepairCost(b);
  if (state.gold < cost.gold || !hasMaterials(state, cost.materials)) {
    return { ok: false, message: '修復所需金幣或建材不足' };
  }

  state.gold -= cost.gold;
  consumeMaterials(state, cost.materials);
  b.hp = b.maxHp;
  b.status = 'active';
  const center = getBuildingCenter(b);
  addFloatingText(state, center.x, center.y - 14, '🔧 已修復', '#58d68d');
  addLog(state, `已修復【${cfg.name}】並恢復運作`, 'success');
  return { ok: true };
}

export function repairAllDamaged(state: GameState): ActionResult {
  let repaired = 0;
  for (const b of state.buildings) {
    if (b.hp < b.maxHp || b.status !== 'active') {
      if (repairBuilding(state, b.id).ok) {
        repaired += 1;
      }
    }
  }
  for (const p of state.plots) {
    if (p.status !== 'active' || p.hp < p.maxHp) {
      if (repairPlot(state, p.id).ok) {
        repaired += 1;
      }
    }
  }
  if (repaired === 0) {
    return { ok: false, message: '沒有成功修復項目（無受損或資源不足）' };
  }
  return { ok: true, message: `已修復 ${repaired} 處設施` };
}

export function upgradeBuilding(
  state: GameState,
  buildingId: string
): ActionResult {
  const b = state.buildings.find((item) => item.id === buildingId);
  if (!b) return { ok: false, message: '找不到建築' };
  const cfg = BUILDING_MAP[b.configId];
  if (!cfg) return { ok: false };
  if (b.status === 'ruined') {
    return { ok: false, message: '請先修復廢墟後再進行加固升級' };
  }
  const cost = getBuildingUpgradeCost(b);
  if (!cost) return { ok: false, message: '已達最高等級' };
  if (state.gold < cost.gold || !hasMaterials(state, cost.materials)) {
    return { ok: false, message: '升級金幣或物資不足' };
  }

  state.gold -= cost.gold;
  consumeMaterials(state, cost.materials);
  b.level += 1;
  const newMaxHp = getBuildingMaxHp(cfg.id, b.level, state.stage);
  const delta = Math.max(0, newMaxHp - b.maxHp);
  b.maxHp = newMaxHp;
  b.hp = Math.min(b.maxHp, b.hp + delta + Math.round(b.maxHp * 0.25));
  b.status = b.hp < b.maxHp * 0.5 ? 'damaged' : 'active';
  const center = getBuildingCenter(b);
  addFloatingText(
    state,
    center.x,
    center.y - 16,
    `⬆️ Lv.${b.level}`,
    '#f4d03f'
  );
  addLog(state, `【${cfg.name}】加固升級至 Lv.${b.level}！`, 'success');
  return { ok: true };
}

export function getBuildingLivestockOccupancy(
  state: GameState,
  buildingId: string
): number {
  return state.livestock.filter((a) => a.buildingId === buildingId).length;
}

export function getBuildingLivestockCapacity(b: BuildingInstance): number {
  const cfg = BUILDING_MAP[b.configId];
  if (!cfg?.housingCapacity) return 0;
  return cfg.housingCapacity + (b.level - 1) * 2;
}

export function buyLivestock(
  state: GameState,
  livestockConfigId: string,
  buildingId?: string
): ActionResult {
  const cfg = LIVESTOCK_MAP[livestockConfigId];
  if (!cfg) return { ok: false, message: '無效家畜類型' };
  if (state.stage < cfg.unlockStage) {
    return { ok: false, message: `需先升級至階段 ${cfg.unlockStage}` };
  }
  if (state.gold < cfg.buyCost) {
    return { ok: false, message: `金幣不足 (需 ${cfg.buyCost})` };
  }

  const targetBuilding = state.buildings.find((b) => {
    if (buildingId && b.id !== buildingId) return false;
    if (b.configId !== cfg.requiredBuildingId) return false;
    if (b.status === 'ruined') return false;
    return (
      getBuildingLivestockOccupancy(state, b.id) < getBuildingLivestockCapacity(b)
    );
  });

  if (!targetBuilding) {
    const reqCfg = BUILDING_MAP[cfg.requiredBuildingId];
    return {
      ok: false,
      message: `沒有可用的${reqCfg?.name ?? '畜牧舍'}空位（或建築已毀壞）`,
    };
  }

  state.gold -= cfg.buyCost;
  const center = getBuildingCenter(targetBuilding);
  const animal: LivestockInstance = {
    id: nextId(state, 'ani'),
    configId: cfg.id,
    buildingId: targetBuilding.id,
    x: center.x + (Math.random() - 0.5) * 32,
    y: center.y + 14 + (Math.random() - 0.5) * 18,
    targetX: center.x + (Math.random() - 0.5) * 36,
    targetY: center.y + 16 + (Math.random() - 0.5) * 22,
    hp: cfg.maxHp,
    maxHp: cfg.maxHp,
    hunger: 85,
    mood: 90,
    productionTimer: cfg.productionIntervalSec * 0.5,
    readyProducts: [],
  };
  state.livestock.push(animal);
  addFloatingText(state, animal.x, animal.y - 12, `+1 ${cfg.name}`, '#f9e79f');
  addLog(state, `購入新${cfg.name}！`, 'success');
  return { ok: true };
}

export function feedLivestock(
  state: GameState,
  animalId: string
): ActionResult {
  const animal = state.livestock.find((a) => a.id === animalId);
  if (!animal) return { ok: false };
  const cfg = LIVESTOCK_MAP[animal.configId];
  if (!cfg) return { ok: false };

  const feedId = cfg.feedResourceIds.find((id) => getInventoryCount(state, id) > 0);
  if (!feedId) {
    return { ok: false, message: '倉庫飼料（牧草／穀物）不足' };
  }
  consumeInventory(state, feedId, 1);
  animal.hunger = Math.min(100, animal.hunger + cfg.feedRestoreAmount);
  animal.mood = Math.min(100, animal.mood + 18);
  animal.hp = Math.min(animal.maxHp, animal.hp + 12);
  addFloatingText(state, animal.x, animal.y - 12, '❤️ 飽足', '#f5b041');
  return { ok: true };
}

export function feedAllLivestock(state: GameState): ActionResult {
  let fed = 0;
  for (const a of state.livestock) {
    if (a.hunger < 80) {
      if (feedLivestock(state, a.id).ok) {
        fed += 1;
      }
    }
  }
  if (fed === 0) return { ok: false, message: '目前無需餵食或飼料不足' };
  return { ok: true, message: `已餵食 ${fed} 隻家畜` };
}

export function collectLivestock(
  state: GameState,
  animalId: string
): ActionResult {
  const animal = state.livestock.find((a) => a.id === animalId);
  if (!animal || animal.readyProducts.length === 0) {
    return { ok: false, message: '尚無可收取產物' };
  }
  let collectedAny = false;
  const remaining: ResourceStack[] = [];
  for (const stack of animal.readyProducts) {
    const added = addInventory(state, stack.resourceId, stack.amount);
    if (added > 0) {
      collectedAny = true;
      soundFx.playGatherResource(stack.resourceId);
      const res = RESOURCE_MAP[stack.resourceId];
      addFloatingText(
        state,
        animal.x,
        animal.y - 14,
        `+${added} ${res?.name ?? stack.resourceId}`,
        '#fdebd0'
      );
    }
    if (added < stack.amount) {
      remaining.push({ resourceId: stack.resourceId, amount: stack.amount - added });
    }
  }
  animal.readyProducts = remaining;
  if (!collectedAny) {
    return { ok: false, message: '倉庫空間已滿' };
  }
  return { ok: true };
}

export function collectAllLivestock(state: GameState): ActionResult {
  let count = 0;
  for (const a of state.livestock) {
    if (a.readyProducts.length > 0) {
      if (collectLivestock(state, a.id).ok) count += 1;
    }
  }
  if (count === 0) return { ok: false, message: '目前沒有可收取的畜牧產物' };
  return { ok: true, message: `已收取 ${count} 隻家畜的產物` };
}

export function processLivestockGoods(
  state: GameState,
  livestockConfigId: string
): ActionResult {
  const cfg = LIVESTOCK_MAP[livestockConfigId];
  if (!cfg?.processedOutput) return { ok: false, message: '此家畜無進階加工品' };
  const { inputResourceId, outputResourceId, ratio } = cfg.processedOutput;
  if (getInventoryCount(state, inputResourceId) < ratio) {
    const inRes = RESOURCE_MAP[inputResourceId];
    return { ok: false, message: `需要 ${ratio} 個${inRes?.name ?? inputResourceId}` };
  }
  consumeInventory(state, inputResourceId, ratio);
  const added = addInventory(state, outputResourceId, 1);
  if (added <= 0) {
    addInventory(state, inputResourceId, ratio);
    return { ok: false, message: '倉庫已滿' };
  }
  const outRes = RESOURCE_MAP[outputResourceId];
  addLog(state, `將 ${ratio} 份原料加工製成 1 份【${outRes?.name ?? outputResourceId}】`, 'success');
  return { ok: true };
}

export function hireWorker(
  state: GameState,
  workerConfigId: string
): ActionResult {
  const cfg = WORKER_MAP[workerConfigId];
  if (!cfg) return { ok: false, message: '找不到該員工職業設定' };
  if (state.stage < cfg.unlockStage) {
    return { ok: false, message: `需先升級至階段 ${cfg.unlockStage}` };
  }
  const stats = computeDerivedStats(state);
  if (state.workers.length >= stats.workerCap) {
    return { ok: false, message: `員工已達上限 (${stats.workerCap})，請加蓋酒館或升級階段` };
  }
  if (state.gold < cfg.hireCost) {
    return { ok: false, message: `雇用費不足 (需 ${cfg.hireCost} 金幣)` };
  }

  state.gold -= cfg.hireCost;
  const tavern = state.buildings.find(
    (b) => b.configId === 'tavern' && b.status !== 'ruined'
  );
  const spawnPos = tavern
    ? getBuildingCenter(tavern)
    : { x: state.player.x + 25, y: state.player.y + 25 };

  state.workers.push({
    id: nextId(state, 'wrk'),
    configId: cfg.id,
    name: `${cfg.name} #${state.workers.length + 1}`,
    x: spawnPos.x + (Math.random() - 0.5) * 24,
    y: spawnPos.y + 24,
    hp: cfg.maxHp,
    maxHp: cfg.maxHp,
    gearTier: 1,
    morale: 100,
    stateLabel: '待命',
    actionCooldown: 0,
    patrolIndex: 0,
    targetId: null,
  });
  addFloatingText(state, spawnPos.x, spawnPos.y - 16, `雇用 ${cfg.name}`, '#85c1e9');
  addLog(state, `新雇用【${cfg.name}】，將自動開始執行任務。`, 'success');
  return { ok: true };
}

export function upgradeWorkerGear(
  state: GameState,
  workerId: string
): ActionResult {
  const w = state.workers.find((item) => item.id === workerId);
  if (!w) return { ok: false };
  const cfg = WORKER_MAP[w.configId];
  if (!cfg) return { ok: false };
  const nextTier = cfg.gearTiers.find((t) => t.tier === w.gearTier + 1);
  if (!nextTier) return { ok: false, message: '裝備已達最高階' };

  if (
    state.gold < nextTier.upgradeCostGold ||
    !hasMaterials(state, nextTier.upgradeCostMaterials)
  ) {
    return { ok: false, message: '強化金幣或材料不足' };
  }

  state.gold -= nextTier.upgradeCostGold;
  consumeMaterials(state, nextTier.upgradeCostMaterials);
  w.gearTier = nextTier.tier;
  w.hp = w.maxHp;
  addFloatingText(state, w.x, w.y - 14, `⚒️ ${nextTier.name}`, '#f7dc6f');
  addLog(state, `${w.name} 裝備升級為【${nextTier.name}】！`, 'success');
  return { ok: true };
}

export function fulfillOrder(state: GameState, orderId: string): ActionResult {
  const idx = state.orders.findIndex((o) => o.id === orderId);
  if (idx === -1) return { ok: false, message: '訂單已不存在' };
  const order = state.orders[idx];
  if (!hasMaterials(state, order.requirements)) {
    return { ok: false, message: '倉庫物資不足以交付訂單' };
  }

  consumeMaterials(state, order.requirements);
  const stats = computeDerivedStats(state);
  const finalGold = Math.round(order.rewardGold * stats.tradeBonusMultiplier);
  state.gold += finalGold;
  state.reputation += order.rewardRep;
  state.orders.splice(idx, 1);
  state.orders.push(generateVillagerOrder(state));

  addFloatingText(
    state,
    state.player.x,
    state.player.y - 24,
    `+${finalGold}G +${order.rewardRep}聲望`,
    '#f4d03f'
  );
  addLog(
    state,
    `交付【${order.villagerName}】訂單，獲得 ${finalGold} 金幣與 ${order.rewardRep} 聲望！`,
    'success'
  );
  return { ok: true };
}

export function refreshOrders(state: GameState): ActionResult {
  if (state.gold < 10) return { ok: false, message: '刷新市集訂單需要 10 金幣' };
  state.gold -= 10;
  state.orders = [
    generateVillagerOrder(state),
    generateVillagerOrder(state),
    generateVillagerOrder(state),
  ];
  addLog(state, '已刷新村莊居民訂單清單。', 'info');
  return { ok: true };
}

export function sellResource(
  state: GameState,
  resourceId: string,
  amount: number
): ActionResult {
  const res = RESOURCE_MAP[resourceId];
  const have = getInventoryCount(state, resourceId);
  if (!res || have <= 0) return { ok: false };
  const qty = Math.min(amount, have);
  consumeInventory(state, resourceId, qty);
  const earned = qty * res.baseValue;
  state.gold += earned;
  addLog(state, `市集出售 ${qty} ${res.name}，獲得 ${earned} 金幣。`, 'info');
  return { ok: true };
}

export function advanceStage(state: GameState): ActionResult {
  const nextStageCfg = STAGE_MAP[state.stage + 1];
  if (!nextStageCfg) return { ok: false, message: '已達最高莊園階段' };
  const defProg = getStageDefenseProgress(state, nextStageCfg);
  if (!defProg.satisfied) {
    return {
      ok: false,
      message: `防禦建設未達標，需先強化：${defProg.missingParts.join('、')}`,
    };
  }
  if (state.gold < nextStageCfg.requiredGold) {
    return { ok: false, message: `金幣不足 (需 ${nextStageCfg.requiredGold})` };
  }
  if (state.reputation < nextStageCfg.requiredReputation) {
    return {
      ok: false,
      message: `村莊聲望不足 (需 ${nextStageCfg.requiredReputation})`,
    };
  }
  if (!hasMaterials(state, nextStageCfg.requiredMaterials)) {
    return { ok: false, message: '所需升級建材／戰利品不足' };
  }

  state.gold -= nextStageCfg.requiredGold;
  consumeMaterials(state, nextStageCfg.requiredMaterials);
  state.stage = nextStageCfg.stage;
  state.threat.nextRaidThreshold = nextStageCfg.raidTriggerThreat;

  // Scale wall maxHp dynamically for existing defense buildings
  for (const b of state.buildings) {
    const newMax = getBuildingMaxHp(b.configId, b.level, state.stage);
    if (newMax > b.maxHp) {
      const diff = newMax - b.maxHp;
      b.maxHp = newMax;
      if (b.status !== 'ruined') b.hp += diff;
    }
  }

  addFloatingText(
    state,
    state.player.x,
    state.player.y - 28,
    `🌟 莊園晉升 Stage ${state.stage}！`,
    '#f7dc6f'
  );
  addLog(
    state,
    `莊園升級為【${nextStageCfg.name}】！解鎖：${nextStageCfg.unlocksSummary.join('、')}`,
    'success'
  );
  return { ok: true };
}

export function unlockZone(state: GameState, zoneId: string): ActionResult {
  const check = canUnlockZone(state, zoneId);
  if (!check.allowed) return { ok: false, message: check.reason };
  const zone = MAP_ZONE_MAP[zoneId];
  if (!zone) return { ok: false };

  state.gold -= zone.unlockCostGold;
  consumeMaterials(state, zone.unlockCostMaterials);
  state.unlockedZoneIds.push(zone.id);
  populateZoneResourceNodes(state, zone);
  state.zoneSpawnTimers[zone.id] = {};
  for (const wp of zone.wildlifePool) {
    state.zoneSpawnTimers[zone.id][wp.enemyId] = wp.spawnIntervalSec * 0.5;
  }

  const bounds = getZoneBounds(zone);
  addFloatingText(
    state,
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
    `🗺️ 解鎖 ${zone.name}`,
    '#82e0aa'
  );
  addLog(state, `已開拓新區塊【${zone.name}】！`, 'success');
  return { ok: true };
}

export const BOSS_WAVE_INTERVAL = 3;
export const BOSS_MIN_COOLDOWN_SEC = 360;
export const RAID_PEACE_COOLDOWN_SEC = 180;

export function spawnRaidWave(
  state: GameState,
  customWave?: { enemyId: string; count: number }[]
): void {
  const stageCfg = STAGE_MAP[state.stage] ?? STAGE_MAP[1];
  state.threat.raidWaveNumber += 1;
  state.threat.raidActive = true;
  state.threat.raidWarningTimer = 0;

  const waveComp = [...(customWave ?? stageCfg.raidWaveComposition)];
  const bossOrder = ['alpha_wolf', 'iron_boar_king', 'warlord_chief', 'crimson_behemoth'];
  if (
    !customWave &&
    state.threat.raidWaveNumber >= BOSS_WAVE_INTERVAL &&
    state.threat.raidWaveNumber % BOSS_WAVE_INTERVAL === 0 &&
    (state.threat.bossCooldownTimer ?? 0) <= 0 &&
    !waveComp.some((g) => ENEMY_MAP[g.enemyId]?.isRaidBoss)
  ) {
    const bossIndex = Math.min(
      bossOrder.length - 1,
      Math.max(
        state.stage - 1,
        Math.floor(state.threat.raidWaveNumber / BOSS_WAVE_INTERVAL) - 1
      )
    );
    waveComp.push({ enemyId: bossOrder[bossIndex], count: 1 });
  }
  const scaleBonus = Math.floor((state.threat.raidWaveNumber - 1) * 0.5);

  // Pick spawn edges along unlocked zones bordering core_farm
  const unlockedZones = state.unlockedZoneIds
    .map((id) => MAP_ZONE_MAP[id])
    .filter(Boolean);

  const spawnedBossNames: string[] = [];

  for (const group of waveComp) {
    const eCfg = ENEMY_MAP[group.enemyId];
    if (!eCfg) continue;
    const totalCount = group.count + (!eCfg.isRaidBoss ? scaleBonus : 0);
    const bossHpScale = eCfg.isRaidBoss
      ? 1 + Math.max(0, state.threat.raidWaveNumber - 1) * 0.18
      : 1;
    const spawnHp = Math.round(eCfg.maxHp * bossHpScale);
    if (eCfg.isRaidBoss && !spawnedBossNames.includes(eCfg.name)) {
      spawnedBossNames.push(eCfg.name);
    }

    for (let i = 0; i < totalCount; i++) {
      const zone =
        unlockedZones.find((z) => z.id !== 'core_farm') ??
        unlockedZones[0] ??
        MAP_ZONE_MAP['core_farm'];
      const zb = getZoneBounds(zone);
      // Spawn near outer edge of the chosen unlocked zone
      const edgeSide = Math.random();
      let sx = zb.x + 28;
      let sy = zb.y + 30 + Math.random() * (zb.height - 60);
      if (edgeSide > 0.5) {
        sx = zb.x + 40 + Math.random() * (zb.width - 80);
        sy = zb.y + 28;
      }

      state.enemies.push({
        id: nextId(state, 'enm'),
        configId: eCfg.id,
        zoneId: zone.id,
        x: sx,
        y: sy,
        hp: spawnHp,
        maxHp: spawnHp,
        attackCooldown: 0.4,
        isRaidEnemy: true,
        targetLabel: eCfg.isRaidBoss ? '大頭目強襲' : '進犯莊園',
      });
    }
  }

  const step = Math.round(180 + state.stage * 80);
  state.threat.nextRaidThreshold =
    Math.max(state.threat.nextRaidThreshold, state.threat.currentScore) + step;
  if (spawnedBossNames.length > 0) {
    state.threat.bossCooldownTimer = BOSS_MIN_COOLDOWN_SEC;
  }
  soundFx.playRaidHorn();
  if (spawnedBossNames.length > 0) {
    addLog(
      state,
      `👹【大頭目降臨】${spawnedBossNames.join('、')} 率領第 ${state.threat.raidWaveNumber} 波大軍強襲莊園！`,
      'danger'
    );
  } else {
    addLog(
      state,
      `🚨 第 ${state.threat.raidWaveNumber} 波獸潮與掠奪者正式來襲！守住圍牆與畜舍！`,
      'danger'
    );
  }
}

export function triggerTestRaid(state: GameState): ActionResult {
  if (state.threat.raidWarningTimer > 0) {
    spawnRaidWave(state, [
      { enemyId: 'fox', count: 2 },
      { enemyId: 'wolf', count: 2 },
      { enemyId: 'raider', count: 2 },
    ]);
    return { ok: true, message: '已立即觸發測試入侵波次' };
  }

  state.threat.raidWarningTimer = 3;
  addLog(
    state,
    '⚠️ [測試預警] 偵測到大型獸潮／掠奪者集結中，3 秒後展開進攻！（再點一次可立即出兵）',
    'warn'
  );
  return { ok: true, message: '已啟動 3 秒入侵倒數' };
}

export function triggerBossRaid(state: GameState): ActionResult {
  const bossOrder = [
    'alpha_wolf',
    'iron_boar_king',
    'warlord_chief',
    'crimson_behemoth',
  ];
  const minIdx = Math.min(bossOrder.length - 1, Math.max(0, state.stage - 1));
  const cycleIdx = Math.min(
    bossOrder.length - 1,
    Math.max(minIdx, state.threat.raidWaveNumber % bossOrder.length)
  );
  const bossId = bossOrder[cycleIdx];
  const bossCfg = ENEMY_MAP[bossId];

  spawnRaidWave(state, [
    { enemyId: bossId, count: 1 },
    { enemyId: 'wolf', count: 2 },
    { enemyId: 'raider', count: 2 },
  ]);
  return {
    ok: true,
    message: `👹 大頭目【${bossCfg?.name ?? bossId}】展開強襲！`,
  };
}

export function handleCanvasClick(
  state: GameState,
  worldX: number,
  worldY: number,
  toolMode: ToolMode,
  selectedCropId: string,
  selectedBuildingId: string
): ActionResult {
  const tileX = Math.floor(worldX / TILE_SIZE);
  const tileY = Math.floor(worldY / TILE_SIZE);

  // Clamp check
  const zone = getZoneAtTile(tileX, tileY);
  if (!zone || !isZoneUnlocked(state, zone.id)) {
    return { ok: false, message: '此區塊尚未解鎖，請從右側「地圖」分頁解鎖' };
  }

  if (toolMode === 'till') {
    return tillPlot(state, tileX, tileY);
  }

  if (toolMode === 'build') {
    return placeBuilding(state, selectedBuildingId, tileX, tileY);
  }

  if (toolMode === 'plant') {
    const plot = state.plots.find((p) => p.tileX === tileX && p.tileY === tileY);
    if (!plot) {
      return { ok: false, message: '請先開墾農地後再播種' };
    }
    return plantCrop(state, plot.id, selectedCropId);
  }

  if (toolMode === 'repair') {
    const plot = state.plots.find((p) => p.tileX === tileX && p.tileY === tileY);
    if (plot && (plot.status !== 'active' || plot.hp < plot.maxHp)) {
      return repairPlot(state, plot.id);
    }
    const bld = findBuildingAtTile(state, tileX, tileY);
    if (bld) {
      if (bld.status !== 'active' || bld.hp < bld.maxHp) {
        return repairBuilding(state, bld.id);
      }
      return upgradeBuilding(state, bld.id);
    }
    return { ok: false, message: '請點擊受損建築／農田進行修復，或點擊完好建築升級' };
  }

  // 'interact' mode: smart context-sensitive click
  // 1. Attack nearby enemy if clicked near one
  const clickedEnemy = state.enemies.find(
    (e) => Math.hypot(e.x - worldX, e.y - worldY) <= 32
  );
  if (clickedEnemy) {
    const distToPlayer = Math.hypot(
      clickedEnemy.x - state.player.x,
      clickedEnemy.y - state.player.y
    );
    if (distToPlayer > state.player.attackRange + 50) {
      return { ok: false, message: '目標距離太遠，請先使用 WASD 靠近後再攻擊' };
    }
    if (state.player.attackCooldown > 0) return { ok: false };
    const stageCfg = STAGE_MAP[state.stage] ?? STAGE_MAP[1];
    const dmg = state.player.baseDamage + stageCfg.playerDamageBonus;
    clickedEnemy.hp -= dmg;
    state.player.attackCooldown = 0.45;
    state.player.attackSwingTimer = 0.25;
    state.player.facingAngle = Math.atan2(
      clickedEnemy.y - state.player.y,
      clickedEnemy.x - state.player.x
    );
    addFloatingText(state, clickedEnemy.x, clickedEnemy.y - 16, `-${dmg}`, '#ff6b6b');
    return { ok: true };
  }

  // 2. Collect or feed clicked livestock
  const clickedAnimal = state.livestock.find(
    (a) => Math.hypot(a.x - worldX, a.y - worldY) <= 26
  );
  if (clickedAnimal) {
    if (clickedAnimal.readyProducts.length > 0) {
      return collectLivestock(state, clickedAnimal.id);
    }
    return feedLivestock(state, clickedAnimal.id);
  }

  // 3. Gather clicked resource node
  const clickedNode = state.resourceNodes.find(
    (n) => !n.depleted && Math.hypot(n.x - worldX, n.y - worldY) <= 28
  );
  if (clickedNode) {
    const dist = Math.hypot(
      clickedNode.x - state.player.x,
      clickedNode.y - state.player.y
    );
    if (dist > 110) {
      return { ok: false, message: '請靠近資源點（110px 內）後點擊採集' };
    }
    const stageCfg = STAGE_MAP[state.stage] ?? STAGE_MAP[1];
    const amount = Math.max(
      1,
      Math.round(clickedNode.gatherAmount * stageCfg.playerGatherSpeedMult)
    );
    const added = addInventory(state, clickedNode.resourceId, amount);
    if (added <= 0) {
      return { ok: false, message: '倉庫已滿，無法繼續採集' };
    }
    clickedNode.depleted = true;
    clickedNode.respawnTimer = clickedNode.respawnSec;
    const res = RESOURCE_MAP[clickedNode.resourceId];
    addFloatingText(
      state,
      clickedNode.x,
      clickedNode.y - 14,
      `+${added} ${res?.name ?? ''}`,
      '#a9dfbf'
    );
    return { ok: true };
  }

  // 4. Interact with farm plot (repair -> harvest -> water -> plant)
  const plot: FarmPlot | undefined = state.plots.find(
    (p) => p.tileX === tileX && p.tileY === tileY
  );
  if (plot) {
    if (plot.status !== 'active') return repairPlot(state, plot.id);
    if (plot.cropId && plot.growthProgress >= 1) return harvestPlot(state, plot.id);
    if (plot.cropId && !plot.watered) return waterPlot(state, plot.id);
    if (!plot.cropId) return plantCrop(state, plot.id, selectedCropId);
    return waterPlot(state, plot.id);
  }

  // 5. Interact with damaged/ruined building
  const bld = findBuildingAtTile(state, tileX, tileY);
  if (bld && (bld.status !== 'active' || bld.hp < bld.maxHp)) {
    return repairBuilding(state, bld.id);
  }

  // 6. Otherwise swing attack at nearby enemies in front of cursor
  const angle = Math.atan2(worldY - state.player.y, worldX - state.player.x);
  state.player.facingAngle = angle;
  if (state.player.attackCooldown <= 0) {
    state.player.attackSwingTimer = 0.22;
    state.player.attackCooldown = 0.45;
    const stageCfg = STAGE_MAP[state.stage] ?? STAGE_MAP[1];
    const dmg = state.player.baseDamage + stageCfg.playerDamageBonus;
    for (const enemy of state.enemies) {
      if (Math.hypot(enemy.x - state.player.x, enemy.y - state.player.y) <= state.player.attackRange) {
        enemy.hp -= dmg;
        addFloatingText(state, enemy.x, enemy.y - 16, `-${dmg}`, '#ff6b6b');
      }
    }
  }

  void ZONE_COLS;
  void ZONE_ROWS;
  return { ok: true };
}

export function findBuildingAtTile(
  state: GameState,
  tileX: number,
  tileY: number
): BuildingInstance | undefined {
  return state.buildings.find((b) => {
    const cfg = BUILDING_MAP[b.configId];
    const bw = cfg?.widthTiles ?? 1;
    const bh = cfg?.heightTiles ?? 1;
    return (
      tileX >= b.tileX &&
      tileX < b.tileX + bw &&
      tileY >= b.tileY &&
      tileY < b.tileY + bh
    );
  });
}
