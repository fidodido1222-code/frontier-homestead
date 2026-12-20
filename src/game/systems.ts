import {
  BUILDING_MAP,
  CROPS,
  CROP_MAP,
  ENEMY_MAP,
  LIVESTOCK_MAP,
  MAP_ZONES,
  MAP_ZONE_MAP,
  RESOURCE_MAP,
  STAGE_MAP,
  TILE_SIZE,
  WORKER_MAP,
} from '../config';
import {
  advanceStage,
  buyLivestock,
  collectLivestock,
  feedLivestock,
  fulfillOrder,
  getFirstUpgradeableBuilding,
  getInteractivePadStatus,
  getLowestUpgradeableDefense,
  getSurplusSellResourceIds,
  harvestPlot,
  plantCrop,
  RAID_PEACE_COOLDOWN_SEC,
  repairBuilding,
  repairPlot,
  sellResource,
  spawnRaidWave,
  unlockZone,
  upgradeBuilding,
  upgradeWorkerGear,
  waterPlot,
} from './actions';
import {
  addFloatingText,
  addInventory,
  addLog,
  BuildingInstance,
  canUnlockZone,
  computeDerivedStats,
  consumeInventory,
  EnemyInstance,
  FarmPlot,
  GameState,
  generateVillagerOrder,
  getBuildingCenter,
  getBuildingMaxHp,
  getCashDropAreaPosition,
  getConstructionSiteCenter,
  getCoreBuildProgress,
  getHeroExpForNextLevel,
  getInteractivePadCenter,
  getInventoryCount,
  getMarketExitPosition,
  getMarketSlotPosition,
  getPlotCenter,
  getSellPadPosition,
  getWorldBounds,
  getZoneBounds,
  getZoneMissingRequirements,
  isPositionInUnlockedZone,
  isZoneUnlocked,
  LivestockInstance,
  nextId,
  spawnCashPile,
  spawnFlyingItem,
  spawnStarterAnimalForBuilding,
  spawnVisitingCustomer,
  WorkerInstance,
} from './state';
import { soundFx } from './sound';
import { EnemyTargetPriority, WorkerGearTier } from '../config/types';

export interface InputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  moveX?: number;
  moveY?: number;
  cameraYaw?: number;
}

function moveTowards(
  entity: { x: number; y: number },
  targetX: number,
  targetY: number,
  speed: number,
  dt: number
): number {
  const dx = targetX - entity.x;
  const dy = targetY - entity.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 1) {
    const step = Math.min(dist, speed * dt);
    entity.x += (dx / dist) * step;
    entity.y += (dy / dist) * step;
  }
  return dist;
}

function applyBuildingDamage(
  state: GameState,
  building: BuildingInstance,
  rawDamage: number
): void {
  const cfg = BUILDING_MAP[building.configId];
  const baseArmor = cfg?.armor ?? 0;
  const levelArmor =
    cfg?.category === 'defense' ? (building.level - 1) * 2 : 0;
  const armor = baseArmor + levelArmor;
  const actualDamage = Math.max(2, Math.round(rawDamage - armor * 0.5));
  const prevStatus = building.status;
  building.hp = Math.max(0, building.hp - actualDamage);

  if (building.hp <= 0) {
    building.status = 'ruined';
    if (prevStatus !== 'ruined') {
      const c = getBuildingCenter(building);
      addFloatingText(state, c.x, c.y - 16, '💥 建築毀壞！', '#e74c3c');
      addLog(
        state,
        `【${cfg?.name ?? '建築'}】遭到破壞並進入廢墟狀態，請儘速修復！`,
        'danger'
      );
    }
  } else if (building.hp < building.maxHp * 0.5) {
    building.status = 'damaged';
    if (prevStatus === 'active') {
      addLog(state, `【${cfg?.name ?? '建築'}】受損嚴重（耐久低於 50%）！`, 'warn');
    }
  }
}

function getWorkerGear(w: WorkerInstance): WorkerGearTier {
  const cfg = WORKER_MAP[w.configId];
  if (!cfg) {
    return {
      tier: 1,
      name: '基礎裝備',
      upgradeCostGold: 0,
      upgradeCostMaterials: [],
      speedMultiplier: 1,
      efficiencyMultiplier: 1,
      damageMultiplier: 1,
    };
  }
  return (
    cfg.gearTiers.find((t) => t.tier === w.gearTier) ?? cfg.gearTiers[0]
  );
}

export function grantHeroCombatExp(state: GameState, expGain: number): void {
  const p = state.player;
  p.kills = (p.kills ?? 0) + 1;
  p.exp = (p.exp ?? 0) + Math.max(1, expGain);
  if (!p.expToNext || p.expToNext <= 0) {
    p.expToNext = getHeroExpForNextLevel(p.level ?? 1);
  }
  let leveledUp = false;
  while (p.exp >= p.expToNext) {
    p.exp -= p.expToNext;
    p.level = (p.level ?? 1) + 1;
    p.expToNext = getHeroExpForNextLevel(p.level);
    const hpGain = 25;
    p.maxHp += hpGain;
    p.hp = Math.min(p.maxHp, p.hp + hpGain + 25);
    p.baseDamage += 4;
    leveledUp = true;
    addFloatingText(
      state,
      p.x,
      p.y - 34,
      `⭐ LV.${p.level} 血量+${hpGain}`,
      '#fde047'
    );
    addLog(
      state,
      `🌟 主角戰鬥升級至 Lv.${p.level}！最大血量提升至 ${p.maxHp}（攻擊力 ${p.baseDamage}，無上限成長）。`,
      'success'
    );
  }
  if (leveledUp) {
    soundFx.playBuildComplete();
  }
}

function tickPlayerAutoCombat(state: GameState): void {
  const p = state.player;
  if (p.attackCooldown > 0) return;

  const nearest = findNearest(
    p.x,
    p.y,
    state.enemies.filter((e) => e.hp > 0),
    (e) => e
  );
  if (!nearest || nearest.dist > p.attackRange) return;

  const stageCfg = STAGE_MAP[state.stage] ?? STAGE_MAP[1];
  const dmg = p.baseDamage + stageCfg.playerDamageBonus;
  nearest.item.hp -= dmg;
  nearest.item.lastHitBy = 'player';
  p.attackCooldown = 0.52;
  p.attackSwingTimer = 0.24;
  p.facingAngle = Math.atan2(nearest.item.y - p.y, nearest.item.x - p.x);
  soundFx.playHit();
  addFloatingText(state, nearest.item.x, nearest.item.y - 16, `-${dmg}`, '#ff6b6b');
}

function tickPlayerProximityActions(state: GameState): void {
  const p = state.player;

  // 1. Proximity Auto-Gather resource nodes (no clicking needed)
  if (p.gatherCooldown <= 0) {
    const node = findNearest(
      p.x,
      p.y,
      state.resourceNodes.filter(
        (n) => !n.depleted && isZoneUnlocked(state, n.zoneId)
      ),
      (n) => n
    );
    if (node && node.dist <= 78) {
      const stageCfg = STAGE_MAP[state.stage] ?? STAGE_MAP[1];
      const amount = Math.max(
        1,
        Math.round(node.item.gatherAmount * stageCfg.playerGatherSpeedMult)
      );
      const added = addInventory(state, node.item.resourceId, amount);
      if (added > 0) {
        node.item.depleted = true;
        node.item.respawnTimer = node.item.respawnSec;
        p.gatherCooldown = 0.16;
        p.attackSwingTimer = 0.2;
        soundFx.playGatherResource(node.item.resourceId);
        const res = RESOURCE_MAP[node.item.resourceId];
        spawnFlyingItem(
          state,
          node.item.x,
          node.item.y,
          p.x,
          p.y,
          res?.sprite.color ?? '#86efac',
          node.item.resourceId === 'stone' ? 'stone' : 'wood'
        );
        addFloatingText(
          state,
          node.item.x,
          node.item.y - 14,
          `+${added} ${res?.name ?? ''}`,
          '#a9dfbf'
        );
      }
    }
  }

  // 2. Proximity Auto-Farm, Auto-Ranch, and Auto-Repair
  if (p.interactCooldown <= 0) {
    const nearPlot = findNearest(p.x, p.y, state.plots, getPlotCenter);
    if (nearPlot && nearPlot.dist <= 46) {
      const plot = nearPlot.item;
      if (plot.status !== 'active') {
        if (repairPlot(state, plot.id).ok) p.interactCooldown = 0.45;
      } else if (plot.cropId && plot.growthProgress >= 1) {
        if (harvestPlot(state, plot.id).ok) p.interactCooldown = 0.4;
      } else if (plot.cropId && !plot.watered) {
        if (waterPlot(state, plot.id).ok) p.interactCooldown = 0.45;
      } else if (!plot.cropId) {
        const unlocked = CROPS.filter((c) => c.unlockStage <= state.stage);
        const firstCrop = unlocked[0];
        if (firstCrop && state.gold >= firstCrop.seedCost) {
          if (plantCrop(state, plot.id, firstCrop.id).ok) {
            p.interactCooldown = 0.45;
          }
        }
      }
    }

    // Pen-wide Livestock Auto-Collection & Auto-Feeding (within 90px of animal OR 95px of coop/barn)
    const nearbyPens = new Set(
      state.buildings
        .filter((b) => {
          const bCfg = BUILDING_MAP[b.configId];
          if (bCfg?.category !== 'livestock') return false;
          const bc = getBuildingCenter(b);
          return Math.hypot(bc.x - p.x, bc.y - p.y) <= 95;
        })
        .map((b) => b.id)
    );

    for (const animal of state.livestock) {
      const dist = Math.hypot(animal.x - p.x, animal.y - p.y);
      if (dist > 90 && !nearbyPens.has(animal.buildingId)) continue;

      if (animal.readyProducts.length > 0) {
        const firstProdId = animal.readyProducts[0].resourceId;
        if (collectLivestock(state, animal.id).ok) {
          const res = RESOURCE_MAP[firstProdId];
          spawnFlyingItem(
            state,
            animal.x,
            animal.y,
            p.x,
            p.y,
            res?.sprite.color ?? '#fde68a',
            firstProdId === 'milk' ? 'milk' : 'egg'
          );
          p.interactCooldown = 0.25;
        }
      } else if (animal.hunger < 60) {
        if (feedLivestock(state, animal.id).ok) {
          p.interactCooldown = 0.3;
        }
      }
    }

    const brokenBld = findNearest(
      p.x,
      p.y,
      state.buildings.filter((b) => b.status !== 'active' || b.hp < b.maxHp),
      getBuildingCenter
    );
    if (brokenBld && brokenBld.dist <= 68) {
      if (repairBuilding(state, brokenBld.item.id).ok) {
        p.interactCooldown = 0.6;
      }
    }
  }
}

function tickPlayerAutoBuild(state: GameState): void {
  const p = state.player;
  if (p.buildCooldown > 0 || !state.constructionSites) return;

  const activeSites = state.constructionSites.filter(
    (s) =>
      !s.completed &&
      s.unlockStage <= state.stage &&
      isZoneUnlocked(state, s.zoneId)
  );
  const nearest = findNearest(p.x, p.y, activeSites, getConstructionSiteCenter);
  if (!nearest || nearest.dist > 44) return;

  const site = nearest.item;
  if (site.requiresCoreComplete) {
    const prog = getCoreBuildProgress(state);
    if (!prog.readyForOuter) {
      state.borderPrompt = {
        zoneId: site.id,
        zoneName: site.label,
        missingText: `需先完成中央核心建築（牛棚/加工機/4箭塔 ${prog.completed}/${prog.total}）`,
        ttl: 1.4,
      };
      return;
    }
  }
  const center = getConstructionSiteCenter(site);
  let contributed = false;

  // Stream 1 needed material at a time
  for (const req of site.requiredMaterials) {
    const paid = site.paidMaterials[req.resourceId] ?? 0;
    if (paid < req.amount && getInventoryCount(state, req.resourceId) > 0) {
      consumeInventory(state, req.resourceId, 1);
      site.paidMaterials[req.resourceId] = paid + 1;
      const res = RESOURCE_MAP[req.resourceId];
      spawnFlyingItem(
        state,
        p.x,
        p.y,
        center.x,
        center.y,
        res?.sprite.color ?? '#fde68a',
        req.resourceId === 'stone' ? 'stone' : 'wood'
      );
      addFloatingText(
        state,
        center.x,
        center.y - 16,
        `-1 ${res?.sprite.icon ?? ''}`,
        '#fde68a'
      );
      contributed = true;
      break;
    }
  }

  // Or stream up to 5 gold toward construction
  if (!contributed && site.paidGold < site.requiredGold && state.gold > 0) {
    const chunk = Math.min(5, site.requiredGold - site.paidGold, state.gold);
    if (chunk > 0) {
      state.gold -= chunk;
      site.paidGold += chunk;
      spawnFlyingItem(state, p.x, p.y, center.x, center.y, '#22c55e', 'cash');
      addFloatingText(state, center.x, center.y - 16, `-${chunk}G`, '#fbbf24');
      contributed = true;
    }
  }

  if (contributed) {
    p.buildCooldown = 0.08;
    p.attackSwingTimer = 0.18;
    soundFx.playBuildTick();
  }

  // Check completion
  const matsDone = site.requiredMaterials.every(
    (req) => (site.paidMaterials[req.resourceId] ?? 0) >= req.amount
  );
  if (matsDone && site.paidGold >= site.requiredGold) {
    site.completed = true;
    soundFx.playBuildComplete();
    if (site.kind === 'worker' && site.workerConfigId) {
      const wCfg = WORKER_MAP[site.workerConfigId];
      if (wCfg) {
        state.workers.push({
          id: nextId(state, 'wrk'),
          configId: wCfg.id,
          name: `${wCfg.name} #${state.workers.length + 1}`,
          x: center.x,
          y: center.y,
          hp: wCfg.maxHp,
          maxHp: wCfg.maxHp,
          gearTier: 1,
          morale: 100,
          stateLabel: '待命',
          actionCooldown: 0,
          patrolIndex: 0,
          targetId: null,
        });
        addFloatingText(
          state,
          center.x,
          center.y - 22,
          `👷 ${site.label}報到！`,
          '#4ade80'
        );
        addLog(state, `踩上招募地墊，成功雇用【${wCfg.name}】！`, 'success');
      }
      return;
    }
    const cfg = BUILDING_MAP[site.buildingConfigId];
    if (cfg) {
      const maxHp = getBuildingMaxHp(cfg.id, 1, state.stage);
      const newBld: BuildingInstance = {
        id: nextId(state, 'bld'),
        configId: cfg.id,
        tileX: site.tileX,
        tileY: site.tileY,
        level: 1,
        hp: maxHp,
        maxHp,
        status: 'active',
        fireCooldown: 0,
      };
      state.buildings.push(newBld);
      spawnStarterAnimalForBuilding(state, newBld);
      addFloatingText(
        state,
        center.x,
        center.y - 22,
        `🏗️ ${site.label}完成！`,
        '#4ade80'
      );
      addLog(state, `走近自動建造完成【${site.label}（${cfg.name}）】！`, 'success');
      if (CORE_REQUIRED_SITE_IDS_CHECK(site.configId)) {
        const progAfter = getCoreBuildProgress(state);
        if (progAfter.readyForOuter) {
          addLog(
            state,
            '🏰 中央核心建築已全數完工！現在可向外環 16 區擴建長城與防禦箭塔！',
            'success'
          );
        }
      }
    }
  }
}

function CORE_REQUIRED_SITE_IDS_CHECK(configId: string): boolean {
  return (
    configId === 'pad_cow_barn' ||
    configId === 'pad_packer' ||
    configId === 'tower_nw' ||
    configId === 'tower_sw' ||
    configId === 'tower_ne' ||
    configId === 'tower_se'
  );
}

function tickPlayer(state: GameState, dt: number, input: InputState): void {
  const p = state.player;
  p.attackCooldown = Math.max(0, p.attackCooldown - dt);
  p.gatherCooldown = Math.max(0, p.gatherCooldown - dt);
  p.buildCooldown = Math.max(0, p.buildCooldown - dt);
  p.interactCooldown = Math.max(0, p.interactCooldown - dt);
  p.regenDelayTimer = Math.max(0, (p.regenDelayTimer ?? 0) - dt);
  p.invulnTimer = Math.max(0, (p.invulnTimer ?? 0) - dt);
  p.attackSwingTimer = Math.max(0, p.attackSwingTimer - dt);

  let vx = input.moveX ?? 0;
  let vy = input.moveY ?? 0;
  if (input.left) vx -= 1;
  if (input.right) vx += 1;
  if (input.up) vy -= 1;
  if (input.down) vy += 1;

  const rawLen = Math.hypot(vx, vy);
  if (rawLen > 0.05) {
    if (rawLen > 1) {
      vx /= rawLen;
      vy /= rawLen;
    }
    const yaw = input.cameraYaw ?? 0;
    if (yaw !== 0) {
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      // Align screen-relative joystick/WASD to 3D camera yaw
      const rx = vx * cosY + vy * sinY;
      const ry = -vx * sinY + vy * cosY;
      vx = rx;
      vy = ry;
    }

    const nx = vx * p.speed * dt;
    const ny = vy * p.speed * dt;
    p.facingAngle = Math.atan2(vy, vx);
    const wb = getWorldBounds();
    const candX = Math.max(20, Math.min(wb.width - 20, p.x + nx));
    const candY = Math.max(20, Math.min(wb.height - 20, p.y + ny));
    if (isPositionInUnlockedZone(state, candX, p.y)) p.x = candX;
    if (isPositionInUnlockedZone(state, p.x, candY)) p.y = candY;
  }

  // Continuous passive stamina/HP regeneration over time
  if (p.hp > 0 && p.hp < p.maxHp) {
    const regenRate = p.regenDelayTimer <= 0 ? 6.0 : 1.8;
    p.hp = Math.min(p.maxHp, p.hp + regenRate * dt);
  }

  tickPlayerAutoCombat(state);
  tickPlayerProximityActions(state);
  tickPlayerAutoBuild(state);
}

function tickFarmsAndNodes(state: GameState, dt: number): void {
  // Sprinklers auto-water plots in range
  const sprinklers = state.buildings.filter((b) => {
    const cfg = BUILDING_MAP[b.configId];
    return cfg?.sprinklerRadiusPx && b.status !== 'ruined';
  });

  for (const s of sprinklers) {
    const cfg = BUILDING_MAP[s.configId]!;
    const center = getBuildingCenter(s);
    const radius = (cfg.sprinklerRadiusPx ?? 140) * (1 + (s.level - 1) * 0.2);
    for (const plot of state.plots) {
      if (plot.status !== 'active' || plot.watered) continue;
      const pc = getPlotCenter(plot);
      if (Math.hypot(pc.x - center.x, pc.y - center.y) <= radius) {
        plot.watered = true;
        plot.waterTimer = 25;
      }
    }
  }

  for (const plot of state.plots) {
    if (plot.status !== 'active') continue;
    if (plot.watered) {
      plot.waterTimer -= dt;
      if (plot.waterTimer <= 0) {
        plot.watered = false;
        plot.waterTimer = 0;
      }
    }
    if (plot.cropId && plot.growthProgress < 1) {
      const crop = CROP_MAP[plot.cropId];
      if (crop) {
        const rate = plot.watered ? 1.0 : 0.3;
        plot.growthProgress = Math.min(
          1,
          plot.growthProgress + (dt / crop.growthTimeSec) * rate
        );
      }
    }
  }

  for (const node of state.resourceNodes) {
    if (node.depleted) {
      node.respawnTimer -= dt;
      if (node.respawnTimer <= 0) {
        node.depleted = false;
        node.respawnTimer = 0;
      }
    }
  }
}

function tickLivestock(state: GameState, dt: number): void {
  for (const animal of state.livestock) {
    const cfg = LIVESTOCK_MAP[animal.configId];
    const home = state.buildings.find((b) => b.id === animal.buildingId);
    if (!cfg) continue;

    // Gentle wandering around home building
    if (home) {
      const hc = getBuildingCenter(home);
      const dist = moveTowards(animal, animal.targetX, animal.targetY, 26, dt);
      if (dist <= 3 || Math.random() < 0.01) {
        animal.targetX = hc.x + (Math.random() - 0.5) * 64;
        animal.targetY = hc.y + 12 + (Math.random() - 0.5) * 40;
      }
    }

    // Hunger & Mood
    animal.hunger = Math.max(0, animal.hunger - cfg.hungerDecayPerSec * dt);
    if (animal.hunger <= 15) {
      animal.mood = Math.max(10, animal.mood - 2.2 * dt);
    } else if (animal.hunger >= 50) {
      animal.mood = Math.min(100, animal.mood + 1.4 * dt);
    }

    // Auto-graze from warehouse feed if animal gets very hungry so production doesn't silently stall
    if (animal.hunger < 20) {
      const feedId = cfg.feedResourceIds.find(
        (id) => getInventoryCount(state, id) > 0
      );
      if (feedId) {
        consumeInventory(state, feedId, 1);
        animal.hunger = Math.min(100, animal.hunger + cfg.feedRestoreAmount);
        animal.mood = Math.min(100, animal.mood + 15);
      }
    }

    // Production halts if home building is ruined
    if (home && home.status === 'ruined') continue;

    if (animal.hunger > 10 && animal.readyProducts.length < 8) {
      const speedFactor =
        (0.5 + (animal.mood / 100) * 0.65) *
        (home?.status === 'damaged' ? 0.65 : 1);
      animal.productionTimer -= dt * speedFactor;
      if (animal.productionTimer <= 0) {
        animal.productionTimer = cfg.productionIntervalSec;
        animal.readyProducts.push({
          resourceId: cfg.primaryProduct.resourceId,
          amount: cfg.primaryProduct.amount,
        });
        if (cfg.bonusProduct && Math.random() < cfg.bonusProduct.chance) {
          animal.readyProducts.push({
            resourceId: cfg.bonusProduct.resourceId,
            amount: cfg.bonusProduct.amount,
          });
        }
      }
    }
  }
}

function findNearest<T>(
  x: number,
  y: number,
  items: T[],
  getPos: (item: T) => { x: number; y: number }
): { item: T; dist: number } | null {
  let best: T | null = null;
  let bestDist = Infinity;
  for (const item of items) {
    const pos = getPos(item);
    const d = Math.hypot(pos.x - x, pos.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = item;
    }
  }
  return best ? { item: best, dist: bestDist } : null;
}

function tickWorkers(state: GameState, dt: number): void {
  // Wage cycle
  state.wageCycleTimer -= dt;
  if (state.wageCycleTimer <= 0) {
    state.wageCycleTimer = 60;
    const stats = computeDerivedStats(state);
    if (stats.totalWagePerCycle > 0) {
      if (state.gold >= stats.totalWagePerCycle) {
        state.gold -= stats.totalWagePerCycle;
        for (const w of state.workers) w.morale = 100;
        addLog(
          state,
          `已發放員工週期薪資 ${stats.totalWagePerCycle} 金幣，團隊士氣飽滿！`,
          'info'
        );
      } else {
        for (const w of state.workers) w.morale = 50;
        addLog(
          state,
          `金幣不足支付員工薪資 (${stats.totalWagePerCycle}G)！員工工作效率暫時下降 50%。`,
          'warn'
        );
      }
    }
  }

  for (const w of state.workers) {
    const cfg = WORKER_MAP[w.configId];
    if (!cfg) continue;
    const gear = getWorkerGear(w);
    const moraleMult = w.morale >= 80 ? 1.0 : 0.5;
    const moveSpeed = cfg.baseMoveSpeed * gear.speedMultiplier * moraleMult;
    const workRate = cfg.baseWorkPower * gear.efficiencyMultiplier * moraleMult;

    w.actionCooldown = Math.max(0, w.actionCooldown - dt * workRate);

    if (cfg.aiBehavior === 'farmer') {
      const mature = findNearest(
        w.x,
        w.y,
        state.plots.filter(
          (p) => p.status === 'active' && p.cropId && p.growthProgress >= 1
        ),
        getPlotCenter
      );
      if (mature) {
        w.stateLabel = '收成作物';
        const pos = getPlotCenter(mature.item);
        if (moveTowards(w, pos.x, pos.y, moveSpeed, dt) <= 24 && w.actionCooldown <= 0) {
          harvestPlot(state, mature.item.id);
          w.actionCooldown = 1.1;
        }
        continue;
      }

      const dry = findNearest(
        w.x,
        w.y,
        state.plots.filter(
          (p) => p.status === 'active' && p.cropId && !p.watered
        ),
        getPlotCenter
      );
      if (dry) {
        w.stateLabel = '農田澆水';
        const pos = getPlotCenter(dry.item);
        if (moveTowards(w, pos.x, pos.y, moveSpeed, dt) <= 24 && w.actionCooldown <= 0) {
          waterPlot(state, dry.item.id);
          w.actionCooldown = 1.0;
        }
        continue;
      }

      const empty = findNearest(
        w.x,
        w.y,
        state.plots.filter((p) => p.status === 'active' && !p.cropId),
        getPlotCenter
      );
      if (empty) {
        w.stateLabel = '自動播種';
        const pos = getPlotCenter(empty.item);
        if (moveTowards(w, pos.x, pos.y, moveSpeed, dt) <= 24 && w.actionCooldown <= 0) {
          const unlockedCrops = CROPS.filter((c) => c.unlockStage <= state.stage);
          const affordable = unlockedCrops.find((c) => state.gold >= c.seedCost);
          if (affordable) {
            plantCrop(state, empty.item.id, affordable.id);
          }
          w.actionCooldown = 1.2;
        }
        continue;
      }
      w.stateLabel = '巡視農田';
      continue;
    }

    if (cfg.aiBehavior === 'rancher') {
      const readyAnimal = findNearest(
        w.x,
        w.y,
        state.livestock.filter((a) => a.readyProducts.length > 0),
        (a) => a
      );
      if (readyAnimal) {
        w.stateLabel = '收取產物';
        if (
          moveTowards(w, readyAnimal.item.x, readyAnimal.item.y, moveSpeed, dt) <=
            26 &&
          w.actionCooldown <= 0
        ) {
          collectLivestock(state, readyAnimal.item.id);
          w.actionCooldown = 1.0;
        }
        continue;
      }

      const hungryAnimal = findNearest(
        w.x,
        w.y,
        state.livestock.filter((a) => {
          const lCfg = LIVESTOCK_MAP[a.configId];
          if (!lCfg || a.hunger >= 60) return false;
          return lCfg.feedResourceIds.some((id) => getInventoryCount(state, id) > 0);
        }),
        (a) => a
      );
      if (hungryAnimal) {
        w.stateLabel = '餵食家畜';
        if (
          moveTowards(
            w,
            hungryAnimal.item.x,
            hungryAnimal.item.y,
            moveSpeed,
            dt
          ) <= 26 &&
          w.actionCooldown <= 0
        ) {
          feedLivestock(state, hungryAnimal.item.id);
          w.actionCooldown = 1.1;
        }
        continue;
      }
      w.stateLabel = '照料牧場';
      continue;
    }

    if (cfg.aiBehavior === 'gatherer') {
      const allowedIds = cfg.gatherResourceIds;
      const availableNodes = state.resourceNodes.filter(
        (n) =>
          !n.depleted &&
          state.unlockedZoneIds.includes(n.zoneId) &&
          (!allowedIds || allowedIds.includes(n.resourceId))
      );
      const nearestNode = findNearest(w.x, w.y, availableNodes, (n) => n);
      if (nearestNode) {
        const res = RESOURCE_MAP[nearestNode.item.resourceId];
        w.stateLabel = `採集${res?.name ?? '資源'}`;
        if (
          moveTowards(w, nearestNode.item.x, nearestNode.item.y, moveSpeed, dt) <=
            26 &&
          w.actionCooldown <= 0
        ) {
          const amount = Math.max(
            1,
            Math.round(nearestNode.item.gatherAmount * gear.efficiencyMultiplier)
          );
          const added = addInventory(
            state,
            nearestNode.item.resourceId,
            amount
          );
          if (added > 0) {
            nearestNode.item.depleted = true;
            nearestNode.item.respawnTimer = nearestNode.item.respawnSec;
            addFloatingText(
              state,
              nearestNode.item.x,
              nearestNode.item.y - 12,
              `+${added} ${res?.name ?? ''}`,
              '#bb8fce'
            );
          }
          w.actionCooldown =
            w.configId === 'lumberjack' ||
            w.configId === 'stonecutter' ||
            w.configId === 'miner'
              ? 1.1
              : 1.8;
        }
        continue;
      }
      w.stateLabel = '等待資源再生';
      continue;
    }

    if (cfg.aiBehavior === 'artisan') {
      const brokenBuilding = findNearest(
        w.x,
        w.y,
        state.buildings.filter((b) => b.status !== 'active' || b.hp < b.maxHp),
        getBuildingCenter
      );
      if (brokenBuilding) {
        w.stateLabel = '修復建築';
        const pos = getBuildingCenter(brokenBuilding.item);
        if (moveTowards(w, pos.x, pos.y, moveSpeed, dt) <= 44 && w.actionCooldown <= 0) {
          repairBuilding(state, brokenBuilding.item.id);
          w.actionCooldown = 1.6;
        }
        continue;
      }

      const brokenPlot = findNearest(
        w.x,
        w.y,
        state.plots.filter((p) => p.status !== 'active' || p.hp < p.maxHp),
        getPlotCenter
      );
      if (brokenPlot) {
        w.stateLabel = '修復農田';
        const pos = getPlotCenter(brokenPlot.item);
        if (moveTowards(w, pos.x, pos.y, moveSpeed, dt) <= 28 && w.actionCooldown <= 0) {
          repairPlot(state, brokenPlot.item.id);
          w.actionCooldown = 1.4;
        }
        continue;
      }
      w.stateLabel = '巡檢設施';
    }
  }
}

function tickTurretsAndProjectiles(state: GameState, dt: number): void {
  for (const b of state.buildings) {
    const cfg = BUILDING_MAP[b.configId];
    if (!cfg?.turretStats || b.status === 'ruined') continue;
    const rateMult = b.status === 'damaged' ? 0.5 : 1;
    b.fireCooldown = Math.max(0, b.fireCooldown - dt * rateMult);
    if (b.fireCooldown > 0) continue;

    const center = getBuildingCenter(b);
    const range = cfg.turretStats.rangePx * (1 + Math.min(2.0, (b.level - 1) * 0.12));
    const target = findNearest(
      center.x,
      center.y,
      state.enemies.filter((e) => e.hp > 0),
      (e) => e
    );
    if (target && target.dist <= range) {
      b.fireCooldown = Math.max(
        0.28,
        cfg.turretStats.fireIntervalSec / (1 + (b.level - 1) * 0.12)
      );
      state.projectiles.push({
        id: nextId(state, 'prj'),
        x: center.x,
        y: center.y,
        targetEnemyId: target.item.id,
        speed: 360,
        damage: Math.round(cfg.turretStats.damage * (1 + (b.level - 1) * 0.4)),
        color: cfg.turretStats.projectileColor,
      });
    }
  }

  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const prj = state.projectiles[i];
    const target = state.enemies.find((e) => e.id === prj.targetEnemyId);
    if (!target || target.hp <= 0) {
      state.projectiles.splice(i, 1);
      continue;
    }
    const dist = moveTowards(prj, target.x, target.y, prj.speed, dt);
    if (dist <= 10) {
      target.hp -= prj.damage;
      addFloatingText(state, target.x, target.y - 14, `-${prj.damage}`, '#f7dc6f');
      state.projectiles.splice(i, 1);
    }
  }
}

function tickWildlifeAndThreat(state: GameState, dt: number): void {
  // Ambient wildlife spawning
  for (const zid of state.unlockedZoneIds) {
    const zone = MAP_ZONE_MAP[zid];
    if (!zone || zone.wildlifePool.length === 0) continue;
    if (!state.zoneSpawnTimers[zid]) state.zoneSpawnTimers[zid] = {};

    for (const wp of zone.wildlifePool) {
      const activeCount = state.enemies.filter(
        (e) => !e.isRaidEnemy && e.zoneId === zid && e.configId === wp.enemyId
      ).length;
      if (activeCount >= wp.maxActive) continue;

      const cur = state.zoneSpawnTimers[zid][wp.enemyId] ?? wp.spawnIntervalSec;
      const nextT = cur - dt;
      if (nextT <= 0) {
        state.zoneSpawnTimers[zid][wp.enemyId] = wp.spawnIntervalSec;
        const eCfg = ENEMY_MAP[wp.enemyId];
        if (eCfg) {
          const zb = getZoneBounds(zone);
          state.enemies.push({
            id: nextId(state, 'enm'),
            configId: eCfg.id,
            zoneId: zid,
            x: zb.x + 36 + Math.random() * (zb.width - 72),
            y: zb.y + 36 + Math.random() * (zb.height - 72),
            hp: eCfg.maxHp,
            maxHp: eCfg.maxHp,
            attackCooldown: 0.5,
            isRaidEnemy: false,
            targetLabel: '覓食中',
          });
        }
      } else {
        state.zoneSpawnTimers[zid][wp.enemyId] = nextT;
      }
    }
  }

  // Threat calculation & raid warning countdown
  const derived = computeDerivedStats(state);
  state.threat.currentScore = derived.threatScore;

  if (!state.threat.raidActive) {
    state.threat.raidCooldownTimer = Math.max(
      0,
      (state.threat.raidCooldownTimer ?? 0) - dt
    );
    state.threat.bossCooldownTimer = Math.max(
      0,
      (state.threat.bossCooldownTimer ?? 0) - dt
    );
  }

  if (
    !state.threat.raidActive &&
    (state.threat.raidCooldownTimer ?? 0) <= 0 &&
    state.threat.raidWarningTimer <= 0 &&
    state.threat.currentScore >= state.threat.nextRaidThreshold
  ) {
    state.threat.raidWarningTimer = 15;
    addLog(
      state,
      `⚠️ 莊園威脅值達到 ${state.threat.currentScore}！大型獸潮將於 15 秒後襲擊莊園，請備戰！`,
      'warn'
    );
  }

  if (state.threat.raidWarningTimer > 0) {
    state.threat.raidWarningTimer -= dt;
    if (state.threat.raidWarningTimer <= 0) {
      spawnRaidWave(state);
    }
  }
}

interface EnemyTargetRef {
  kind: EnemyTargetPriority;
  x: number;
  y: number;
  plot?: FarmPlot;
  building?: BuildingInstance;
  animal?: LivestockInstance;
  worker?: WorkerInstance;
}

function selectEnemyTarget(
  state: GameState,
  enemy: EnemyInstance
): EnemyTargetRef | null {
  const cfg = ENEMY_MAP[enemy.configId];
  if (!cfg) return null;

  // Aggressive enemies within close proximity engage the player directly
  const distToPlayer = Math.hypot(
    state.player.x - enemy.x,
    state.player.y - enemy.y
  );
  if (enemy.configId !== 'rabbit' && distToPlayer <= 95) {
    return { kind: 'player', x: state.player.x, y: state.player.y };
  }

  // Town outer walls block approaching enemies first before they reach inner targets
  const intactWalls = state.buildings.filter((b) => {
    const bc = BUILDING_MAP[b.configId];
    return bc?.category === 'defense' && b.status !== 'ruined';
  });
  const nearbyWall = findNearest(enemy.x, enemy.y, intactWalls, getBuildingCenter);
  if (nearbyWall && nearbyWall.dist <= 95) {
    const wPos = getBuildingCenter(nearbyWall.item);
    return {
      kind: 'walls',
      x: wPos.x,
      y: wPos.y,
      building: nearbyWall.item,
    };
  }

  // Raid enemies prioritize walls if blocking or close, plus configured priorities
  for (const prio of cfg.targetPriorities) {
    if (prio === 'livestock' && state.livestock.length > 0) {
      const preferred = cfg.preferredLivestockIds
        ? state.livestock.filter((a) =>
            cfg.preferredLivestockIds!.includes(a.configId)
          )
        : [];
      const pool = preferred.length > 0 ? preferred : state.livestock;
      const n = findNearest(enemy.x, enemy.y, pool, (a) => a);
      if (n) return { kind: 'livestock', x: n.item.x, y: n.item.y, animal: n.item };
    }
    if (prio === 'crops') {
      const planted = state.plots.filter(
        (p) => p.status === 'active' && p.cropId !== null
      );
      const n = findNearest(enemy.x, enemy.y, planted, getPlotCenter);
      if (n) {
        const pos = getPlotCenter(n.item);
        return { kind: 'crops', x: pos.x, y: pos.y, plot: n.item };
      }
    }
    if (prio === 'walls') {
      const walls = state.buildings.filter((b) => {
        const bc = BUILDING_MAP[b.configId];
        return bc?.category === 'defense' && b.status !== 'ruined';
      });
      const n = findNearest(enemy.x, enemy.y, walls, getBuildingCenter);
      if (n) {
        const pos = getBuildingCenter(n.item);
        return { kind: 'walls', x: pos.x, y: pos.y, building: n.item };
      }
    }
    if (prio === 'buildings') {
      const structs = state.buildings.filter((b) => {
        const bc = BUILDING_MAP[b.configId];
        return bc?.category !== 'defense' && b.status !== 'ruined';
      });
      const n = findNearest(enemy.x, enemy.y, structs, getBuildingCenter);
      if (n) {
        const pos = getBuildingCenter(n.item);
        return { kind: 'buildings', x: pos.x, y: pos.y, building: n.item };
      }
    }
    if (prio === 'workers' && state.workers.length > 0) {
      const n = findNearest(enemy.x, enemy.y, state.workers, (w) => w);
      if (n && (enemy.isRaidEnemy || n.dist < 240)) {
        return { kind: 'workers', x: n.item.x, y: n.item.y, worker: n.item };
      }
    }
    if (prio === 'player') {
      const dist = Math.hypot(
        state.player.x - enemy.x,
        state.player.y - enemy.y
      );
      if (enemy.isRaidEnemy || dist < 240) {
        return { kind: 'player', x: state.player.x, y: state.player.y };
      }
    }
  }

  return { kind: 'player', x: state.player.x, y: state.player.y };
}

function tickEnemies(state: GameState, dt: number): void {
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const enemy = state.enemies[i];
    const cfg = ENEMY_MAP[enemy.configId];
    if (!cfg) {
      state.enemies.splice(i, 1);
      continue;
    }

    // Handle defeat
    if (enemy.hp <= 0) {
      state.gold += cfg.bountyGold;
      state.reputation += cfg.bountyRep;
      if (cfg.isRaidBoss) {
        const pileVal = Math.max(25, Math.round(cfg.bountyGold * 0.4));
        for (const [ox, oy] of [
          [-18, 12],
          [18, 12],
          [0, -16],
        ]) {
          spawnCashPile(state, enemy.x + ox, enemy.y + oy, pileVal);
        }
      } else {
        spawnCashPile(state, enemy.x, enemy.y, Math.max(6, Math.round(cfg.bountyGold * 0.6)));
      }
      for (const drop of cfg.drops) {
        if (Math.random() <= drop.chance) {
          const qty =
            drop.minAmount +
            Math.floor(Math.random() * (drop.maxAmount - drop.minAmount + 1));
          addInventory(state, drop.resourceId, qty);
        }
      }
      const distToHero = Math.hypot(
        state.player.x - enemy.x,
        state.player.y - enemy.y
      );
      if (cfg.isRaidBoss || enemy.lastHitBy === 'player' || distToHero <= 160) {
        const expGain = cfg.isRaidBoss
          ? Math.max(90, Math.round(cfg.maxHp * 0.28 + cfg.bountyGold * 1.4))
          : Math.max(12, Math.round(cfg.maxHp * 0.45 + cfg.bountyGold * 1.2));
        grantHeroCombatExp(state, expGain);
      }
      if (cfg.isRaidBoss) {
        soundFx.playBuildComplete();
        addFloatingText(
          state,
          enemy.x,
          enemy.y - 24,
          `🏆 討伐頭目 +${cfg.bountyGold}G！`,
          '#fde047'
        );
        addLog(
          state,
          `🏆 成功討伐大頭目【${cfg.name}】！獲得 ${cfg.bountyGold}G、海量戰利品與巨額英雄經驗！`,
          'success'
        );
      } else {
        addFloatingText(
          state,
          enemy.x,
          enemy.y - 14,
          `擊敗 +${cfg.bountyGold}G`,
          '#f4d03f'
        );
      }
      state.enemies.splice(i, 1);
      continue;
    }

    enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);

    // If a guard or player is right next to enemy, retaliate occasionally
    const target = selectEnemyTarget(state, enemy);
    if (!target) continue;

    enemy.targetLabel =
      target.kind === 'walls'
        ? '破壞圍牆'
        : target.kind === 'buildings'
        ? '拆毀建築'
        : target.kind === 'livestock'
        ? '襲擊家畜'
        : target.kind === 'crops'
        ? '啃食農田'
        : '追擊';

    const dist = moveTowards(enemy, target.x, target.y, cfg.moveSpeed, dt);
    const reach =
      target.building || target.plot
        ? cfg.attackRangePx + TILE_SIZE * 0.45
        : cfg.attackRangePx;

    if (dist <= reach && enemy.attackCooldown <= 0) {
      enemy.attackCooldown = cfg.attackCooldownSec;

      if (target.building) {
        applyBuildingDamage(
          state,
          target.building,
          cfg.attackDamage * cfg.structureDamageMultiplier
        );
        if (cfg.isRaidBoss) {
          const splash = Math.round(
            cfg.attackDamage * cfg.structureDamageMultiplier * 0.45
          );
          for (const other of state.buildings) {
            if (other.id === target.building.id || other.status === 'ruined') continue;
            const oc = getBuildingCenter(other);
            if (Math.hypot(oc.x - target.x, oc.y - target.y) <= 90) {
              applyBuildingDamage(state, other, splash);
            }
          }
          addFloatingText(state, target.x, target.y - 20, '💥 頭目重擊！', '#f97316');
        }
      } else if (target.plot) {
        target.plot.hp -= Math.round(cfg.attackDamage * cfg.structureDamageMultiplier);
        if (target.plot.hp <= 0) {
          target.plot.hp = 0;
          target.plot.status = 'damaged';
          target.plot.cropId = null;
          target.plot.growthProgress = 0;
          addFloatingText(state, target.x, target.y - 10, '💥 農田遭毀', '#e74c3c');
        }
      } else if (target.animal) {
        target.animal.hp -= cfg.attackDamage;
        addFloatingText(
          state,
          target.animal.x,
          target.animal.y - 10,
          `-${cfg.attackDamage}`,
          '#e74c3c'
        );
        if (target.animal.hp <= 0) {
          const aIdx = state.livestock.findIndex((a) => a.id === target.animal!.id);
          if (aIdx !== -1) {
            const aCfg = LIVESTOCK_MAP[target.animal.configId];
            state.livestock.splice(aIdx, 1);
            addLog(state, `一隻【${aCfg?.name ?? '家畜'}】不幸遭到野生動物襲擊死亡！`, 'danger');
          }
        }
      } else if (target.worker) {
        target.worker.hp -= cfg.attackDamage;
        if (target.worker.hp <= 0) {
          // Worker retreats to tavern/player & recovers rather than permanent loss
          target.worker.hp = Math.round(target.worker.maxHp * 0.6);
          target.worker.x = state.player.x;
          target.worker.y = state.player.y;
          addLog(state, `${target.worker.name} 受傷撤回營地休整。`, 'warn');
        }
      } else {
        if ((state.player.invulnTimer ?? 0) > 0) {
          continue;
        }
        state.player.hp = Math.max(0, state.player.hp - cfg.attackDamage);
        state.player.regenDelayTimer = 2.0;
        soundFx.playPlayerHurt();
        addFloatingText(
          state,
          state.player.x,
          state.player.y - 24,
          `-${cfg.attackDamage} ❤️`,
          '#ef4444'
        );
        if (state.player.hp <= 0) {
          // Respawn player at village center & halve all carried resources
          const coreBounds = getZoneBounds(MAP_ZONE_MAP['core_farm']);
          const safeX = coreBounds.x + 7.5 * TILE_SIZE;
          const safeY = coreBounds.y + 8.8 * TILE_SIZE;
          state.player.hp = state.player.maxHp;
          state.player.x = safeX;
          state.player.y = safeY;
          state.player.invulnTimer = 3.0;
          state.player.regenDelayTimer = 0;
          state.camera.x = safeX;
          state.camera.y = safeY;

          // Push away any enemies right on top of the village spawn center
          for (const other of state.enemies) {
            const odx = other.x - safeX;
            const ody = other.y - safeY;
            const oDist = Math.hypot(odx, ody);
            if (oDist < 120) {
              const ang = oDist > 0.01 ? Math.atan2(ody, odx) : Math.PI;
              other.x = safeX + Math.cos(ang) * 140;
              other.y = safeY + Math.sin(ang) * 140;
            }
          }

          for (const resId of Object.keys(state.inventory)) {
            const cur = state.inventory[resId] ?? 0;
            if (cur > 0) {
              state.inventory[resId] = Math.floor(cur / 2);
            }
          }
          soundFx.playRespawn();
          addFloatingText(
            state,
            safeX,
            safeY - 26,
            '💀 體力耗盡返回村莊（所有資源減半）',
            '#f87171'
          );
          addLog(
            state,
            '💀 體力耗盡昏迷！已撤回村莊安全區，身上與倉庫所有資源減半。',
            'danger'
          );
        }
      }
    }
  }

  if (
    state.threat.raidActive &&
    !state.enemies.some((e) => e.isRaidEnemy)
  ) {
    state.threat.raidActive = false;
    state.threat.raidCooldownTimer = RAID_PEACE_COOLDOWN_SEC;
    addLog(
      state,
      `🎉 成功擊退第 ${state.threat.raidWaveNumber} 波入侵！莊園進入 3 分鐘和平休整期，別忘了檢查並修復受損圍牆與建築。`,
      'success'
    );
  }
}

function tickOrdersAndEffects(state: GameState, dt: number): void {
  for (let i = state.orders.length - 1; i >= 0; i--) {
    state.orders[i].expiresInSec -= dt;
    if (state.orders[i].expiresInSec <= 0) {
      state.orders.splice(i, 1);
    }
  }
  while (state.orders.length < 3) {
    state.orders.push(generateVillagerOrder(state));
  }

  for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
    const ft = state.floatingTexts[i];
    ft.ttl -= dt;
    ft.y -= 24 * dt;
    if (ft.ttl <= 0) {
      state.floatingTexts.splice(i, 1);
    }
  }
}

function tickAmbientVillagers(state: GameState, dt: number): void {
  if (!state.ambientVillagers) state.ambientVillagers = [];

  // Continuously invite new visiting villagers into open market slots (up to 4)
  state.villagerSpawnTimer = Math.max(0, (state.villagerSpawnTimer ?? 3) - dt);
  if (state.ambientVillagers.length < 4 && state.villagerSpawnTimer <= 0) {
    const usedSlots = new Set(state.ambientVillagers.map((v) => v.slotIndex));
    let openSlot = 0;
    while (usedSlots.has(openSlot) && openSlot < 4) openSlot += 1;
    if (openSlot < 4) {
      spawnVisitingCustomer(state, openSlot, false);
    }
    state.villagerSpawnTimer = 3.5;
  }

  const stats = computeDerivedStats(state);
  const exitPos = getMarketExitPosition();
  const sellPad = getSellPadPosition();
  const onSellPad =
    Math.hypot(state.player.x - sellPad.x, state.player.y - sellPad.y) <= 56;
  state.sellCooldown = Math.max(0, (state.sellCooldown ?? 0) - dt);

  // Serve closest waiting customers first so standing near a specific villager prioritizes them
  const waitingSorted = state.ambientVillagers
    .filter((v) => v.status === 'waiting' && v.request)
    .sort(
      (a, b) =>
        Math.hypot(state.player.x - a.x, state.player.y - a.y) -
        Math.hypot(state.player.x - b.x, state.player.y - b.y)
    );

  for (const v of waitingSorted) {
    if (!v.request) continue;
    const distToPlayer = Math.hypot(state.player.x - v.x, state.player.y - v.y);
    const canServeFromSell = onSellPad && state.sellCooldown <= 0;
    if (
      (distToPlayer <= 72 || canServeFromSell) &&
      getInventoryCount(state, v.request.resourceId) >= v.request.amount
    ) {
      consumeInventory(state, v.request.resourceId, v.request.amount);
      const earned = Math.round(v.rewardGold * stats.tradeBonusMultiplier);
      const cashBonus = Math.max(8, Math.round(earned * 0.45));
      state.gold += earned;
      state.reputation += v.rewardRep;
      state.sellCooldown = 0.32;

      const res = RESOURCE_MAP[v.request.resourceId];
      spawnFlyingItem(
        state,
        state.player.x,
        state.player.y,
        v.x,
        v.y,
        res?.sprite.color ?? '#fde047',
        'wheat'
      );
      const dropPos = getCashDropAreaPosition(state.cashPiles.length);
      spawnCashPile(state, dropPos.x, dropPos.y, cashBonus);
      soundFx.playCoin();

      addFloatingText(
        state,
        v.x,
        v.y - 20,
        `💰 +${earned}G（+地上鈔票）`,
        '#fde047'
      );
      addLog(
        state,
        `向【${v.name}】自動提供 ${v.request.amount} ${res?.name ?? ''}，獲得 ${earned} 金幣並堆出 ${cashBonus}G 地面鈔票堆！`,
        'success'
      );
      v.status = 'leaving';
      v.request = null;
      v.targetX = exitPos.x;
      v.targetY = exitPos.y;
    }
  }

  for (let i = state.ambientVillagers.length - 1; i >= 0; i--) {
    const v = state.ambientVillagers[i];

    if (v.status === 'arriving') {
      const slotPos = getMarketSlotPosition(v.slotIndex);
      v.targetX = slotPos.x;
      v.targetY = slotPos.y;
      const dist = moveTowards(v, v.targetX, v.targetY, 62, dt);
      v.facingAngle = Math.atan2(v.targetY - v.y, v.targetX - v.x);
      if (dist <= 5) {
        v.status = 'waiting';
        v.facingAngle = Math.PI / 2;
      }
      continue;
    }

    if (v.status === 'waiting') continue;

    // status === 'leaving'
    const distExit = moveTowards(v, v.targetX, v.targetY, 72, dt);
    v.facingAngle = Math.atan2(v.targetY - v.y, v.targetX - v.x);
    if (distExit <= 8) {
      state.ambientVillagers.splice(i, 1);
    }
  }
}

function tickProcessors(state: GameState, dt: number): void {
  for (const b of state.buildings) {
    const cfg = BUILDING_MAP[b.configId];
    if (!cfg?.processorStats || b.status === 'ruined') continue;
    b.fireCooldown = Math.max(0, b.fireCooldown - dt);
    if (b.fireCooldown > 0) continue;

    const ps = cfg.processorStats;
    const inputId = ps.inputResourceIds.find(
      (id) => getInventoryCount(state, id) >= 2
    );
    if (!inputId) continue;

    b.fireCooldown = ps.intervalSec;
    consumeInventory(state, inputId, 2);
    const added = addInventory(state, ps.outputResourceId, 1);
    const center = getBuildingCenter(b);
    if (added > 0) {
      const outRes = RESOURCE_MAP[ps.outputResourceId];
      spawnCashPile(state, center.x + 26, center.y + 18, 15);
      addFloatingText(
        state,
        center.x,
        center.y - 18,
        `🏭 +1 ${outRes?.name ?? '起司'} & +15G`,
        '#e9d5ff'
      );
    }
  }
}

function tickFlyingAndCash(state: GameState, dt: number): void {
  if (!state.flyingItems) state.flyingItems = [];
  if (!state.cashPiles) state.cashPiles = [];

  for (let i = state.flyingItems.length - 1; i >= 0; i--) {
    const f = state.flyingItems[i];
    f.progress += dt * 3.6;
    if (f.progress >= 1) {
      state.flyingItems.splice(i, 1);
    }
  }

  // Vacuum nearby floor cash piles into player
  for (let i = state.cashPiles.length - 1; i >= 0; i--) {
    const c = state.cashPiles[i];
    const dist = Math.hypot(state.player.x - c.x, state.player.y - c.y);
    if (dist <= 68) {
      state.gold += c.amount;
      spawnFlyingItem(
        state,
        c.x,
        c.y,
        state.player.x,
        state.player.y,
        '#22c55e',
        'cash'
      );
      addFloatingText(state, c.x, c.y - 14, `💵 +${c.amount}G`, '#4ade80');
      soundFx.playCoin();
      state.cashPiles.splice(i, 1);
    }
  }
}

function tickAutoUnlockAdjacentZones(state: GameState, dt: number): void {
  // Decay recent resource gain badges
  if (state.recentResourceGains) {
    for (const [resId, entry] of Object.entries(state.recentResourceGains)) {
      entry.ttl -= dt;
      if (entry.ttl <= 0) {
        delete state.recentResourceGains[resId];
      }
    }
  }

  state.borderWarnCooldown = Math.max(0, (state.borderWarnCooldown ?? 0) - dt);
  if (state.borderPrompt) {
    state.borderPrompt.ttl -= dt;
    if (state.borderPrompt.ttl <= 0) {
      state.borderPrompt = null;
    }
  }

  // Check if player walked near any locked adjacent zone boundary
  const px = state.player.x;
  const py = state.player.y;
  const triggerDist = 64;

  for (const zone of MAP_ZONES) {
    if (isZoneUnlocked(state, zone.id)) continue;
    const req = getZoneMissingRequirements(state, zone.id);
    if (!req.isAdjacent) continue;

    const zb = getZoneBounds(zone);
    const clampedX = Math.max(zb.x, Math.min(zb.x + zb.width, px));
    const clampedY = Math.max(zb.y, Math.min(zb.y + zb.height, py));
    const dist = Math.hypot(px - clampedX, py - clampedY);
    if (dist > triggerDist) continue;

    if (canUnlockZone(state, zone.id).allowed) {
      if (unlockZone(state, zone.id).ok) {
        soundFx.playBuildComplete();
        state.borderPrompt = null;
        addLog(state, `🗺️ 靠近邊界條件達成，自動開拓【${zone.name}】！`, 'success');
        break;
      }
    } else {
      const missingText = req.missingParts.join('、');
      state.borderPrompt = {
        zoneId: zone.id,
        zoneName: zone.name,
        missingText,
        ttl: 1.8,
      };
      if (state.borderWarnCooldown <= 0) {
        state.borderWarnCooldown = 2.4;
        addFloatingText(
          state,
          px,
          py - 28,
          `🔒 ${zone.name} 缺：${req.missingParts.join(' ')}`,
          '#fbbf24'
        );
      }
      break;
    }
  }
}

function tickInteractivePads(state: GameState, dt: number): void {
  state.padCooldown = Math.max(0, (state.padCooldown ?? 0) - dt);
  if (!state.interactivePads) return;

  const px = state.player.x;
  const py = state.player.y;

  for (const pad of state.interactivePads) {
    const center = getInteractivePadCenter(pad);
    const dist = Math.hypot(px - center.x, py - center.y);
    if (dist > 26) continue;

    const status = getInteractivePadStatus(state, pad);
    if (!status.ready) {
      state.borderPrompt = {
        zoneId: pad.id,
        zoneName: pad.label,
        missingText: status.missingText,
        ttl: 1.4,
      };
      return;
    }

    if (state.padCooldown > 0) return;

    if (pad.kind === 'stage_upgrade') {
      if (advanceStage(state).ok) {
        soundFx.playBuildComplete();
        state.padCooldown = 0.8;
      }
      return;
    }

    if (pad.kind === 'building_upgrade') {
      const bld = getFirstUpgradeableBuilding(state);
      if (bld && upgradeBuilding(state, bld.id).ok) {
        soundFx.playBuildComplete();
        state.padCooldown = 0.7;
      }
      return;
    }

    if (pad.kind === 'wall_upgrade' || pad.kind === 'tower_upgrade') {
      const kind = pad.kind === 'wall_upgrade' ? 'wall' : 'tower';
      const bld = getLowestUpgradeableDefense(state, kind);
      if (bld && upgradeBuilding(state, bld.id).ok) {
        soundFx.playBuildComplete();
        state.padCooldown = kind === 'wall' ? 0.35 : 0.4;
      }
      return;
    }

    if (pad.kind === 'worker_gear_upgrade') {
      const candidate = state.workers.find((w) => {
        const cfg = WORKER_MAP[w.configId];
        return Boolean(cfg?.gearTiers.find((t) => t.tier === w.gearTier + 1));
      });
      if (candidate && upgradeWorkerGear(state, candidate.id).ok) {
        soundFx.playBuildComplete();
        state.padCooldown = 0.7;
      }
      return;
    }

    if (pad.kind === 'buy_chicken') {
      if (buyLivestock(state, 'chicken').ok) {
        soundFx.playBuildComplete();
        state.padCooldown = 0.65;
      }
      return;
    }

    if (pad.kind === 'buy_cow') {
      if (buyLivestock(state, 'cow').ok) {
        soundFx.playBuildComplete();
        state.padCooldown = 0.65;
      }
      return;
    }

    if (pad.kind === 'order_trade') {
      const readyOrder = state.orders.find((o) =>
        o.requirements.every((r) => getInventoryCount(state, r.resourceId) >= r.amount)
      );
      if (readyOrder && fulfillOrder(state, readyOrder.id).ok) {
        const dropPos = getCashDropAreaPosition(state.cashPiles.length);
        spawnCashPile(state, dropPos.x, dropPos.y, 12);
        soundFx.playCoin();
        state.padCooldown = 0.65;
      }
      return;
    }

    if (pad.kind === 'quick_sell') {
      const sellId = getSurplusSellResourceIds().find(
        (id) => getInventoryCount(state, id) > 0
      );
      if (sellId) {
        const qty = Math.min(5, getInventoryCount(state, sellId));
        const goldBefore = state.gold;
        if (sellResource(state, sellId, qty).ok) {
          const gained = state.gold - goldBefore;
          spawnFlyingItem(state, px, py, center.x, center.y, '#fbbf24', 'cash');
          addFloatingText(state, center.x, center.y - 16, `💰 +${gained}G`, '#fde047');
          soundFx.playCoin();
          state.padCooldown = 0.4;
        }
      }
      return;
    }
  }
}

export function tickGameState(
  state: GameState,
  rawDt: number,
  input: InputState
): void {
  if (state.speedMultiplier <= 0) return;
  const dt = Math.min(0.1, rawDt) * state.speedMultiplier;
  state.elapsedSec += dt;

  tickPlayer(state, dt, input);
  tickAutoUnlockAdjacentZones(state, dt);
  tickInteractivePads(state, dt);
  tickFarmsAndNodes(state, dt);
  tickLivestock(state, dt);
  tickWorkers(state, dt);
  tickAmbientVillagers(state, dt);
  tickProcessors(state, dt);
  tickTurretsAndProjectiles(state, dt);
  tickWildlifeAndThreat(state, dt);
  tickEnemies(state, dt);
  tickFlyingAndCash(state, dt);
  tickOrdersAndEffects(state, dt);
}
