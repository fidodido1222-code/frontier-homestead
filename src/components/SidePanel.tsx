import React, { useState } from 'react';
import {
  BUILDING_MAP,
  LIVESTOCK,
  LIVESTOCK_MAP,
  MAP_ZONES,
  MAP_ZONE_MAP,
  RESOURCES,
  RESOURCE_MAP,
  STAGES,
  STAGE_MAP,
  WORKERS,
  WORKER_MAP,
} from '../config';
import {
  getBuildingLivestockCapacity,
  getBuildingLivestockOccupancy,
  getBuildingRepairCost,
  getBuildingUpgradeCost,
  getLowestUpgradeableDefense,
  getStageDefenseProgress,
} from '../game/actions';
import {
  canUnlockZone,
  DerivedStats,
  GameState,
  getInventoryCount,
  hasMaterials,
  isZoneUnlocked,
} from '../game/state';

export type SideTab =
  | 'inventory'
  | 'ranch'
  | 'workers'
  | 'trade'
  | 'tech'
  | 'map';

interface SidePanelProps {
  state: GameState;
  derived: DerivedStats;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onSellResource: (id: string, amount: number) => void;
  onBuyLivestock: (configId: string, buildingId?: string) => void;
  onFeedAll: () => void;
  onCollectAll: () => void;
  onProcessGoods: (livestockId: string) => void;
  onHireWorker: (configId: string) => void;
  onUpgradeWorker: (workerId: string) => void;
  onFulfillOrder: (orderId: string) => void;
  onRefreshOrders: () => void;
  onAdvanceStage: () => void;
  onUnlockZone: (zoneId: string) => void;
  onRepairBuilding: (buildingId: string) => void;
  onUpgradeBuilding: (buildingId: string) => void;
}

export const SidePanel: React.FC<SidePanelProps> = ({
  state,
  derived,
  isMobileOpen,
  onCloseMobile,
  onSellResource,
  onBuyLivestock,
  onFeedAll,
  onCollectAll,
  onProcessGoods,
  onHireWorker,
  onUpgradeWorker,
  onFulfillOrder,
  onRefreshOrders,
  onAdvanceStage,
  onUnlockZone,
  onRepairBuilding,
  onUpgradeBuilding,
}) => {
  const [tab, setTab] = useState<SideTab>('ranch');
  const [selectedZoneId, setSelectedZoneId] = useState<string>('fertile_meadow');

  const tabs: { id: SideTab; label: string }[] = [
    { id: 'inventory', label: '📦倉庫' },
    { id: 'ranch', label: '🐄牧場' },
    { id: 'workers', label: '👷員工' },
    { id: 'trade', label: '🤝交易' },
    { id: 'tech', label: '🔬科技' },
    { id: 'map', label: '🗺️地圖' },
  ];

  const renderMaterialList = (
    mats: { resourceId: string; amount: number }[]
  ) =>
    mats.map((m) => {
      const res = RESOURCE_MAP[m.resourceId];
      const have = getInventoryCount(state, m.resourceId);
      const ok = have >= m.amount;
      return (
        <span
          key={m.resourceId}
          style={{
            color: ok ? '#86efac' : '#fca5a5',
            fontSize: 11,
            marginRight: 6,
          }}
        >
          {res?.sprite.icon}
          {res?.name} {have}/{m.amount}
        </span>
      );
    });

  return (
    <aside className={`side-panel ${isMobileOpen ? 'drawer-open' : ''}`}>
      <div className="drawer-head">
        <strong>🏡 莊園管理選單</strong>
        <button onClick={onCloseMobile}>✕ 收合</button>
      </div>
      <div className="side-tabs">
        {tabs.map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? 'btn-active' : ''}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="side-content">
        {tab === 'inventory' && (
          <>
            <div className="panel-card">
              <div className="card-row">
                <strong>物資儲備 ({derived.storageUsed} / 無上限 ∞)</strong>
                <span className="muted">可於市集快速變現</span>
              </div>
            </div>
            {RESOURCES.map((res) => {
              const qty = getInventoryCount(state, res.id);
              return (
                <div key={res.id} className="panel-card">
                  <div className="card-row">
                    <span>
                      {res.sprite.icon} <strong>{res.name}</strong>{' '}
                      <span className="muted">({res.baseValue}G)</span>
                    </span>
                    <span style={{ fontWeight: 700 }}>x {qty}</span>
                  </div>
                  <div className="card-row">
                    <span className="muted">{res.description}</span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        disabled={qty <= 0}
                        onClick={() => onSellResource(res.id, 1)}
                      >
                        賣1
                      </button>
                      <button
                        disabled={qty <= 0}
                        onClick={() => onSellResource(res.id, qty)}
                      >
                        全賣
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </>
        )}

        {tab === 'ranch' && (
          <>
            <div className="panel-card">
              <div className="card-row">
                <strong>牧場快捷操作</strong>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="btn-primary" onClick={onFeedAll}>
                    🌿 全部餵食
                  </button>
                  <button className="btn-success" onClick={onCollectAll}>
                    🧺 全部收取
                  </button>
                </div>
              </div>
              <span className="muted">
                飼料庫存：牧草 {getInventoryCount(state, 'pasture_grass')} ｜ 小麥{' '}
                {getInventoryCount(state, 'wheat')} ｜ 玉米{' '}
                {getInventoryCount(state, 'corn')}
              </span>
            </div>

            <div className="panel-card">
              <strong>購買幼畜（自動配對可用畜舍）</strong>
              {LIVESTOCK.map((cfg) => {
                const locked = state.stage < cfg.unlockStage;
                const reqBld = BUILDING_MAP[cfg.requiredBuildingId];
                return (
                  <div
                    key={cfg.id}
                    className="card-row"
                    style={{
                      paddingTop: 6,
                      borderTop: '1px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {cfg.sprite.spriteUrl ? (
                        <img
                          src={cfg.sprite.spriteUrl}
                          alt={cfg.name}
                          className="avatar-thumb"
                        />
                      ) : null}
                      <div>
                        <div>
                          {!cfg.sprite.spriteUrl && `${cfg.sprite.icon} `}
                          <strong>{cfg.name}</strong> ({cfg.buyCost}G)
                        </div>
                        <div className="muted">
                          需{reqBld?.name}｜產出 {RESOURCE_MAP[cfg.primaryProduct.resourceId]?.name}
                          {cfg.bonusProduct
                            ? ` / ${RESOURCE_MAP[cfg.bonusProduct.resourceId]?.name}`
                            : ''}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {cfg.processedOutput && (
                        <button
                          onClick={() => onProcessGoods(cfg.id)}
                          title={`加工為${RESOURCE_MAP[cfg.processedOutput.outputResourceId]?.name}`}
                        >
                          🧀 加工
                        </button>
                      )}
                      <button
                        className="btn-success"
                        disabled={locked || state.gold < cfg.buyCost}
                        onClick={() => onBuyLivestock(cfg.id)}
                      >
                        購入
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="panel-card">
              <strong>防禦城牆與箭塔資源強化 (∞)</strong>
              <span className="muted">
                城牆與箭塔皆消耗實質資源（木材／石材／鐵礦）進行強化，無上限升級！
              </span>
              {(['wall', 'tower'] as const).map((kind) => {
                const targetBld = getLowestUpgradeableDefense(state, kind);
                const cost = targetBld ? getBuildingUpgradeCost(targetBld) : null;
                const canAfford = Boolean(
                  targetBld &&
                    cost &&
                    state.gold >= cost.gold &&
                    hasMaterials(state, cost.materials)
                );
                const label = kind === 'wall' ? '🧱 強化最弱城牆' : '🗼 強化最弱箭塔';
                return (
                  <div
                    key={kind}
                    style={{
                      paddingTop: 5,
                      borderTop: '1px solid rgba(255,255,255,0.08)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                    }}
                  >
                    <div className="card-row">
                      <span>
                        {label}
                        {targetBld
                          ? ` (Lv.${targetBld.level}➜${targetBld.level + 1})`
                          : ' (尚未建造)'}
                      </span>
                      <button
                        className="btn-primary"
                        disabled={!canAfford}
                        onClick={() => targetBld && onUpgradeBuilding(targetBld.id)}
                      >
                        {cost
                          ? cost.gold > 0
                            ? `⬆️ ${cost.gold}G`
                            : '⬆️ 消耗資源強化'
                          : '無目標'}
                      </button>
                    </div>
                    {cost && (
                      <div style={{ fontSize: 11 }}>
                        {renderMaterialList(cost.materials)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="panel-card">
              <strong>畜牧舍與防禦設施維護</strong>
              {state.buildings
                .filter(
                  (b) =>
                    BUILDING_MAP[b.configId]?.category === 'livestock' ||
                    b.configId === 'watch_tower' ||
                    b.status !== 'active'
                )
                .map((b) => {
                  const cfg = BUILDING_MAP[b.configId];
                  if (!cfg) return null;
                  const cap = getBuildingLivestockCapacity(b);
                  const occ = getBuildingLivestockOccupancy(state, b.id);
                  const repairCost = getBuildingRepairCost(b);
                  const upgCost = getBuildingUpgradeCost(b);
                  return (
                    <div
                      key={b.id}
                      style={{
                        paddingTop: 6,
                        borderTop: '1px solid rgba(255,255,255,0.08)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      <div className="card-row">
                        <span>
                          {cfg.sprite.icon} {cfg.name} Lv.{b.level}
                          {cfg.infiniteUpgrade ? ' ∞' : ''}
                          {cap > 0 ? ` (${occ}/${cap})` : ''}
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            color:
                              b.status === 'ruined'
                                ? '#f87171'
                                : b.status === 'damaged'
                                ? '#fbbf24'
                                : '#86efac',
                          }}
                        >
                          HP {b.hp}/{b.maxHp}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {b.hp < b.maxHp && (
                          <button
                            className="btn-primary"
                            onClick={() => onRepairBuilding(b.id)}
                          >
                            🔧 修復 ({repairCost.gold}G)
                          </button>
                        )}
                        {upgCost && b.status !== 'ruined' && (
                          <button
                            disabled={
                              state.gold < upgCost.gold ||
                              !hasMaterials(state, upgCost.materials)
                            }
                            onClick={() => onUpgradeBuilding(b.id)}
                          >
                            ⬆️{' '}
                            {upgCost.gold > 0
                              ? `${upgCost.gold}G`
                              : upgCost.materials
                                  .map(
                                    (m) =>
                                      `${RESOURCE_MAP[m.resourceId]?.sprite.icon ?? ''}${m.amount}`
                                  )
                                  .join(' ')}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>

            {state.livestock.length > 0 && (
              <div className="panel-card">
                <strong>場上家畜明細 ({state.livestock.length})</strong>
                {state.livestock.map((a) => {
                  const cfg = LIVESTOCK_MAP[a.configId];
                  return (
                    <div
                      key={a.id}
                      className="card-row"
                      style={{ fontSize: 11 }}
                    >
                      <span>
                        {cfg?.sprite.icon} {cfg?.name} · 飽食 {Math.round(a.hunger)}%
                      </span>
                      <span>
                        HP {Math.round(a.hp)}/{a.maxHp}{' '}
                        {a.readyProducts.length > 0 ? '✨可收' : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === 'workers' && (
          <>
            <div className="panel-card">
              <div className="card-row">
                <strong>
                  員工招募 ({state.workers.length}/{derived.workerCap})
                </strong>
                <span className="muted">週期薪資：{derived.totalWagePerCycle}G</span>
              </div>
              {WORKERS.map((wCfg) => {
                const locked = state.stage < wCfg.unlockStage;
                return (
                  <div
                    key={wCfg.id}
                    style={{
                      paddingTop: 6,
                      borderTop: '1px solid rgba(255,255,255,0.08)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div className="card-row">
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {wCfg.sprite.spriteUrl ? (
                          <img
                            src={wCfg.sprite.spriteUrl}
                            alt={wCfg.name}
                            className="avatar-thumb"
                          />
                        ) : (
                          wCfg.sprite.icon
                        )}{' '}
                        <strong>{wCfg.name}</strong>
                      </span>
                      <button
                        className="btn-success"
                        disabled={
                          locked ||
                          state.workers.length >= derived.workerCap ||
                          state.gold < wCfg.hireCost
                        }
                        onClick={() => onHireWorker(wCfg.id)}
                      >
                        雇用 ({wCfg.hireCost}G)
                      </button>
                    </div>
                    <div className="muted">
                      {wCfg.description}（薪資 {wCfg.wagePerCycle}G/週期
                      {locked ? ` · 需階段 ${wCfg.unlockStage}` : ''}）
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="panel-card">
              <strong>在職員工與裝備強化</strong>
              {state.workers.length === 0 && (
                <span className="muted">尚未雇用任何員工</span>
              )}
              {state.workers.map((w) => {
                const cfg = WORKER_MAP[w.configId];
                const gear = cfg?.gearTiers.find((t) => t.tier === w.gearTier);
                const nextGear = cfg?.gearTiers.find(
                  (t) => t.tier === w.gearTier + 1
                );
                return (
                  <div
                    key={w.id}
                    style={{
                      paddingTop: 6,
                      borderTop: '1px solid rgba(255,255,255,0.08)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div className="card-row">
                      <span>
                        {cfg?.sprite.icon} <strong>{w.name}</strong>
                      </span>
                      <span className="muted">
                        [{w.stateLabel}] 士氣 {w.morale}%
                      </span>
                    </div>
                    <div className="card-row">
                      <span className="muted">
                        裝備：{gear?.name} (T{w.gearTier})
                      </span>
                      {nextGear ? (
                        <button
                          className="btn-primary"
                          disabled={
                            state.gold < nextGear.upgradeCostGold ||
                            !hasMaterials(state, nextGear.upgradeCostMaterials)
                          }
                          onClick={() => onUpgradeWorker(w.id)}
                        >
                          升級 {nextGear.name} ({nextGear.upgradeCostGold}G)
                        </button>
                      ) : (
                        <span className="muted">已滿階</span>
                      )}
                    </div>
                    {nextGear && nextGear.upgradeCostMaterials.length > 0 && (
                      <div>{renderMaterialList(nextGear.upgradeCostMaterials)}</div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {tab === 'trade' && (
          <>
            <div className="panel-card">
              <div className="card-row">
                <strong>居民委託訂單</strong>
                <button onClick={onRefreshOrders}>🔄 刷新 (10G)</button>
              </div>
              <span className="muted">
                目前交易加成：×{derived.tradeBonusMultiplier.toFixed(2)}（解鎖河岸貿易前哨站可再 +25%）
              </span>
            </div>

            {state.orders.map((order) => {
              const ready = hasMaterials(state, order.requirements);
              const bonusGold = Math.round(
                order.rewardGold * derived.tradeBonusMultiplier
              );
              return (
                <div key={order.id} className="panel-card">
                  <div className="card-row">
                    <strong>
                      {order.villagerIcon} {order.villagerName}
                    </strong>
                    <span className="muted">
                      剩 {Math.max(0, Math.ceil(order.expiresInSec))}s
                    </span>
                  </div>
                  <div>{renderMaterialList(order.requirements)}</div>
                  <div className="card-row">
                    <span style={{ color: '#fbbf24', fontSize: 12 }}>
                      報酬：+{bonusGold}G / +{order.rewardRep}⭐聲望
                    </span>
                    <button
                      className="btn-success"
                      disabled={!ready}
                      onClick={() => onFulfillOrder(order.id)}
                    >
                      交付訂單
                    </button>
                  </div>
                </div>
              );
            })}
          </>
        )}

        {tab === 'tech' && (
          <>
            {(() => {
              const curStage = STAGE_MAP[state.stage] ?? STAGE_MAP[1];
              const nextStage = STAGE_MAP[state.stage + 1];
              return (
                <>
                  <div className="panel-card">
                    <strong>{curStage.name}</strong>
                    <span className="muted">{curStage.description}</span>
                    <div className="muted">
                      目前加成：玩家攻擊 +{curStage.playerDamageBonus} ｜ 採集速度 ×
                      {curStage.playerGatherSpeedMult} ｜ 圍牆耐久 ×
                      {curStage.wallHpMultiplier}
                    </div>
                  </div>

                  {nextStage ? (
                    (() => {
                      const defProg = getStageDefenseProgress(state, nextStage);
                      return (
                        <div className="panel-card">
                          <strong>下一階段：{nextStage.name}</strong>
                          <span className="muted">{nextStage.description}</span>
                          <div
                            style={{
                              fontSize: 11,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 3,
                              padding: '5px 7px',
                              borderRadius: 6,
                              background: 'rgba(255,255,255,0.05)',
                            }}
                          >
                            <strong style={{ fontSize: 11, color: '#fde047' }}>
                              防禦建設前置門檻（需循序強化城牆與箭塔）：
                            </strong>
                            <span
                              style={{
                                color:
                                  defProg.wallsReady >= defProg.wallsNeeded
                                    ? '#86efac'
                                    : '#fca5a5',
                              }}
                            >
                              🧱 城牆達 Lv.{defProg.wallLevel}：
                              {defProg.wallsReady}/{defProg.wallsNeeded}
                            </span>
                            <span
                              style={{
                                color:
                                  defProg.towersReady >= defProg.towersNeeded
                                    ? '#86efac'
                                    : '#fca5a5',
                              }}
                            >
                              🗼 箭塔達 Lv.{defProg.towerLevel}：
                              {defProg.towersReady}/{defProg.towersNeeded}
                            </span>
                          </div>
                          <div style={{ fontSize: 11 }}>
                            <div>
                              金幣：{state.gold}/{nextStage.requiredGold}G ｜ 聲望：
                              {state.reputation}/{nextStage.requiredReputation}⭐
                            </div>
                            <div style={{ marginTop: 4 }}>
                              {renderMaterialList(nextStage.requiredMaterials)}
                            </div>
                          </div>
                          <div className="muted">
                            解鎖內容：{nextStage.unlocksSummary.join('、')}
                          </div>
                          <button
                            className="btn-primary"
                            disabled={
                              !defProg.satisfied ||
                              state.gold < nextStage.requiredGold ||
                              state.reputation < nextStage.requiredReputation ||
                              !hasMaterials(state, nextStage.requiredMaterials)
                            }
                            onClick={onAdvanceStage}
                          >
                            {defProg.satisfied
                              ? `🌟 升級至 Stage ${nextStage.stage}`
                              : '🔒 請先強化城牆與箭塔達標'}
                          </button>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="panel-card">
                      <strong>🎉 已達成最高科技階段（Stage {STAGES.length}）</strong>
                    </div>
                  )}
                </>
              );
            })()}
          </>
        )}

        {tab === 'map' && (
          <>
            <div className="panel-card">
              <div className="card-row">
                <strong>🏰 核心主城集中防禦（城牆與箭塔守護中央主城）</strong>
                <span
                  style={{
                    fontSize: 11,
                    color: '#fde047',
                    fontWeight: 700,
                  }}
                >
                  5×5 大世界
                </span>
              </div>
              <div className="zone-grid">
                {[...MAP_ZONES]
                  .sort((a, b) =>
                    a.gridY !== b.gridY
                      ? a.gridY - b.gridY
                      : a.gridX - b.gridX
                  )
                  .map((z) => {
                    const unlocked = isZoneUnlocked(state, z.id);
                    const check = canUnlockZone(state, z.id);
                    const isCore = z.ring === 'core';
                    const ringTag = isCore
                      ? '主城心'
                      : z.ring === 'inner'
                      ? '近郊資源'
                      : '荒野區';
                    return (
                      <div
                        key={z.id}
                        className={`zone-cell ${
                          isCore ? 'zone-cell-town' : ''
                        } ${selectedZoneId === z.id ? 'selected' : ''}`}
                        style={{
                          gridColumn: z.gridX + 1,
                          gridRow: z.gridY + 1,
                          ...(isCore
                            ? {
                                borderColor: '#fbbf24',
                                boxShadow: '0 0 0 1px rgba(251, 191, 36, 0.55)',
                              }
                            : {}),
                        }}
                        onClick={() => setSelectedZoneId(z.id)}
                      >
                        <div style={{ fontSize: 13 }}>{z.sprite.icon}</div>
                        <div style={{ fontSize: 10, fontWeight: 700 }}>
                          {z.name}
                        </div>
                        <div
                          style={{
                            fontSize: 9,
                            color: unlocked
                              ? '#86efac'
                              : check.allowed
                              ? '#fbbf24'
                              : '#94a3b8',
                          }}
                        >
                          {ringTag} ·{' '}
                          {unlocked
                            ? '已開放'
                            : check.allowed
                            ? '可解鎖'
                            : '未解鎖'}
                        </div>
                      </div>
                    );
                  })}
              </div>
              <span className="muted">
                所有城牆、6 座防禦箭塔與物資建物皆集中守護中央「核心農牧區」；其餘 24 個區塊專供資源採集、狩獵與頭目進攻。
              </span>
            </div>

            {(() => {
              const z = MAP_ZONE_MAP[selectedZoneId];
              if (!z) return null;
              const unlocked = isZoneUnlocked(state, z.id);
              const check = canUnlockZone(state, z.id);
              return (
                <div className="panel-card">
                  <div className="card-row">
                    <strong>
                      {z.sprite.icon} {z.name}
                    </strong>
                    <span className="muted">
                      {z.allowBuilding ? '可建造／擴建' : '採集與狩獵區'}
                    </span>
                  </div>
                  <span className="muted">{z.description}</span>
                  <div className="muted">
                    資源：
                    {z.resourceNodes
                      .map((r) => `${r.icon}${RESOURCE_MAP[r.resourceId]?.name}`)
                      .join('、') || '無'}
                  </div>
                  {!unlocked && (
                    <>
                      <div style={{ fontSize: 11 }}>
                        解鎖條件：Stage {z.requiredStage} · 金幣 {z.unlockCostGold}G
                      </div>
                      <div>{renderMaterialList(z.unlockCostMaterials)}</div>
                      <button
                        className="btn-success"
                        disabled={!check.allowed}
                        onClick={() => onUnlockZone(z.id)}
                      >
                        {check.allowed
                          ? `🗺️ 解鎖 ${z.name}`
                          : `無法解鎖（${check.reason}）`}
                      </button>
                    </>
                  )}
                </div>
              );
            })()}
          </>
        )}
      </div>
    </aside>
  );
};
