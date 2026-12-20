import { ConstructionSiteConfig } from './types';

/**
 * Config-driven walk-to-build and walk-to-hire pads:
 * ALL fortress walls, arrow towers, warehouses, ranching facilities, and helper pads
 * are centered strictly inside the Core Town (`core_farm`, 18×16).
 */
export const CONSTRUCTION_SITES: ConstructionSiteConfig[] = [
  // ================= CORE FARM (18×16): Continuous Perimeter Walls (4 clean 2-tile Gates: N/S x=8..9, W/E y=7..8) =================
  // North Wall Wing & NE Corner (connects to starter NW palisade at (3, 0))
  { id: 'wall_n_4', label: '北側城牆', zoneId: 'core_farm', offsetTileX: 4, offsetTileY: 0, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_n_5', label: '北側城牆', zoneId: 'core_farm', offsetTileX: 5, offsetTileY: 0, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_n_6', label: '北側城牆', zoneId: 'core_farm', offsetTileX: 6, offsetTileY: 0, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_n_7', label: '北側城牆', zoneId: 'core_farm', offsetTileX: 7, offsetTileY: 0, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_n_10', label: '北側城牆', zoneId: 'core_farm', offsetTileX: 10, offsetTileY: 0, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_n_11', label: '北側城牆', zoneId: 'core_farm', offsetTileX: 11, offsetTileY: 0, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_n_12', label: '北側城牆', zoneId: 'core_farm', offsetTileX: 12, offsetTileY: 0, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_n_13', label: '北側城牆', zoneId: 'core_farm', offsetTileX: 13, offsetTileY: 0, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_n_14', label: '北側城牆', zoneId: 'core_farm', offsetTileX: 14, offsetTileY: 0, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_n_15', label: '北側城牆', zoneId: 'core_farm', offsetTileX: 15, offsetTileY: 0, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_ne_16', label: '東北角城牆', zoneId: 'core_farm', offsetTileX: 16, offsetTileY: 0, buildingConfigId: 'wood_wall', unlockStage: 1 },

  // South Wall Wing & SE Corner (connects to starter SW palisade at (3, 15))
  { id: 'wall_s_4', label: '南側城牆', zoneId: 'core_farm', offsetTileX: 4, offsetTileY: 15, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_s_5', label: '南側城牆', zoneId: 'core_farm', offsetTileX: 5, offsetTileY: 15, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_s_6', label: '南側城牆', zoneId: 'core_farm', offsetTileX: 6, offsetTileY: 15, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_s_7', label: '南側城牆', zoneId: 'core_farm', offsetTileX: 7, offsetTileY: 15, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_s_10', label: '南側城牆', zoneId: 'core_farm', offsetTileX: 10, offsetTileY: 15, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_s_11', label: '南側城牆', zoneId: 'core_farm', offsetTileX: 11, offsetTileY: 15, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_s_12', label: '南側城牆', zoneId: 'core_farm', offsetTileX: 12, offsetTileY: 15, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_s_13', label: '南側城牆', zoneId: 'core_farm', offsetTileX: 13, offsetTileY: 15, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_s_14', label: '南側城牆', zoneId: 'core_farm', offsetTileX: 14, offsetTileY: 15, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_s_15', label: '南側城牆', zoneId: 'core_farm', offsetTileX: 15, offsetTileY: 15, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_se_16', label: '東南角城牆', zoneId: 'core_farm', offsetTileX: 16, offsetTileY: 15, buildingConfigId: 'wood_wall', unlockStage: 1 },

  // East Wall Wing (along x=16, leaving clean 2-tile East Gate at y=7..8)
  { id: 'wall_e_1', label: '東側城牆', zoneId: 'core_farm', offsetTileX: 16, offsetTileY: 1, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_e_2', label: '東側城牆', zoneId: 'core_farm', offsetTileX: 16, offsetTileY: 2, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_e_3', label: '東側城牆', zoneId: 'core_farm', offsetTileX: 16, offsetTileY: 3, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_e_4', label: '東側城牆', zoneId: 'core_farm', offsetTileX: 16, offsetTileY: 4, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_e_5', label: '東側城牆', zoneId: 'core_farm', offsetTileX: 16, offsetTileY: 5, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_e_6', label: '東側城牆', zoneId: 'core_farm', offsetTileX: 16, offsetTileY: 6, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_e_9', label: '東側城牆', zoneId: 'core_farm', offsetTileX: 16, offsetTileY: 9, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_e_10', label: '東側城牆', zoneId: 'core_farm', offsetTileX: 16, offsetTileY: 10, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_e_11', label: '東側城牆', zoneId: 'core_farm', offsetTileX: 16, offsetTileY: 11, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_e_12', label: '東側城牆', zoneId: 'core_farm', offsetTileX: 16, offsetTileY: 12, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_e_13', label: '東側城牆', zoneId: 'core_farm', offsetTileX: 16, offsetTileY: 13, buildingConfigId: 'wood_wall', unlockStage: 1 },
  { id: 'wall_e_14', label: '東側城牆', zoneId: 'core_farm', offsetTileX: 16, offsetTileY: 14, buildingConfigId: 'wood_wall', unlockStage: 1 },

  // Core Farm 6 Defense Arrow Towers (4 fortress corners + 2 north/south gate bastion towers)
  { id: 'tower_nw', label: '西北箭塔', zoneId: 'core_farm', offsetTileX: 2, offsetTileY: 1, buildingConfigId: 'watch_tower', unlockStage: 1 },
  { id: 'tower_sw', label: '西南箭塔', zoneId: 'core_farm', offsetTileX: 2, offsetTileY: 13, buildingConfigId: 'watch_tower', unlockStage: 1 },
  { id: 'tower_ne', label: '東北箭塔', zoneId: 'core_farm', offsetTileX: 15, offsetTileY: 1, buildingConfigId: 'watch_tower', unlockStage: 1 },
  { id: 'tower_se', label: '東南箭塔', zoneId: 'core_farm', offsetTileX: 15, offsetTileY: 13, buildingConfigId: 'watch_tower', unlockStage: 1 },
  { id: 'tower_gate_n', label: '北門箭塔', zoneId: 'core_farm', offsetTileX: 7, offsetTileY: 1, buildingConfigId: 'watch_tower', unlockStage: 1 },
  { id: 'tower_gate_s', label: '南門箭塔', zoneId: 'core_farm', offsetTileX: 7, offsetTileY: 14, buildingConfigId: 'watch_tower', unlockStage: 1 },

  // Core Farm Ranch, Processing & All Non-Patrolling Production Helper Pads (generously spaced >= 2 tiles apart)
  { id: 'pad_cow_barn', label: '擴建牛棚', zoneId: 'core_farm', offsetTileX: 3, offsetTileY: 12, buildingConfigId: 'cow_barn', unlockStage: 1 },
  { id: 'pad_packer', label: '自動打包機', zoneId: 'core_farm', offsetTileX: 7, offsetTileY: 7, buildingConfigId: 'packing_machine', unlockStage: 1 },
  { id: 'pad_sprinkler', label: '自動灑水器', zoneId: 'core_farm', offsetTileX: 6, offsetTileY: 7, buildingConfigId: 'sprinkler', unlockStage: 2 },

  { id: 'hire_gatherer_pad', label: '雇伐木採集工', kind: 'worker', workerConfigId: 'gatherer', zoneId: 'core_farm', offsetTileX: 2, offsetTileY: 3, buildingConfigId: 'tavern', unlockStage: 1, overrideGold: 70, overrideMaterials: [] },
  { id: 'hire_lumberjack_pad_1', label: '雇專職伐木工', kind: 'worker', workerConfigId: 'lumberjack', zoneId: 'core_farm', offsetTileX: 2, offsetTileY: 7, buildingConfigId: 'tavern', unlockStage: 1, overrideGold: 55, overrideMaterials: [] },
  { id: 'hire_lumberjack_pad_2', label: '雇專職伐木工', kind: 'worker', workerConfigId: 'lumberjack', zoneId: 'core_farm', offsetTileX: 6, offsetTileY: 11, buildingConfigId: 'tavern', unlockStage: 1, overrideGold: 55, overrideMaterials: [] },
  { id: 'hire_farmer_pad', label: '雇農夫幫手', kind: 'worker', workerConfigId: 'farmer', zoneId: 'core_farm', offsetTileX: 2, offsetTileY: 5, buildingConfigId: 'tavern', unlockStage: 1, overrideGold: 65, overrideMaterials: [] },
  { id: 'hire_rancher_pad', label: '雇牧場管理員', kind: 'worker', workerConfigId: 'rancher', zoneId: 'core_farm', offsetTileX: 2, offsetTileY: 9, buildingConfigId: 'tavern', unlockStage: 1, overrideGold: 75, overrideMaterials: [] },
  { id: 'hire_miner_pad', label: '雇採石礦工', kind: 'worker', workerConfigId: 'miner', zoneId: 'core_farm', offsetTileX: 12, offsetTileY: 4, buildingConfigId: 'tavern', unlockStage: 1, overrideGold: 70, overrideMaterials: [] },
  { id: 'hire_miner_pad_2', label: '雇採石礦工', kind: 'worker', workerConfigId: 'miner', zoneId: 'core_farm', offsetTileX: 15, offsetTileY: 6, buildingConfigId: 'tavern', unlockStage: 1, overrideGold: 70, overrideMaterials: [] },
  { id: 'hire_stonecutter_pad_1', label: '雇專職採石工', kind: 'worker', workerConfigId: 'stonecutter', zoneId: 'core_farm', offsetTileX: 13, offsetTileY: 11, buildingConfigId: 'tavern', unlockStage: 1, overrideGold: 60, overrideMaterials: [] },
  { id: 'hire_stonecutter_pad_2', label: '雇專職採石工', kind: 'worker', workerConfigId: 'stonecutter', zoneId: 'core_farm', offsetTileX: 8, offsetTileY: 11, buildingConfigId: 'tavern', unlockStage: 1, overrideGold: 60, overrideMaterials: [] },
  { id: 'hire_artisan_pad', label: '雇修復工匠', kind: 'worker', workerConfigId: 'artisan', zoneId: 'core_farm', offsetTileX: 10, offsetTileY: 4, buildingConfigId: 'tavern', unlockStage: 2, overrideGold: 115, overrideMaterials: [] },
];
