import React from 'react';
import { STAGE_MAP } from '../config';
import { DerivedStats, GameState } from '../game/state';

interface TopBarProps {
  state: GameState;
  derived: DerivedStats;
  muted: boolean;
  showActionBar: boolean;
  onSetSpeed: (speed: number) => void;
  onTriggerTestRaid: () => void;
  onTriggerBossRaid: () => void;
  onRepairAll: () => void;
  onOpenSaveModal: () => void;
  onRotateCamera: () => void;
  onToggleMute: () => void;
  onToggleActionBar: () => void;
  onTogglePanel: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  state,
  derived,
  muted,
  showActionBar,
  onSetSpeed,
  onTriggerTestRaid,
  onTriggerBossRaid,
  onRepairAll,
  onOpenSaveModal,
  onRotateCamera,
  onToggleMute,
  onToggleActionBar,
  onTogglePanel,
}) => {
  const stageCfg = STAGE_MAP[state.stage] ?? STAGE_MAP[1];
  const threatRatio = Math.min(
    100,
    Math.round(
      (state.threat.currentScore / Math.max(1, state.threat.nextRaidThreshold)) *
        100
    )
  );
  const needsRepair = derived.damagedCount + derived.ruinedCount;
  const raidCooldown = Math.ceil(Math.max(0, state.threat.raidCooldownTimer ?? 0));
  const raidCooldownLabel = `${Math.floor(raidCooldown / 60)}:${String(
    raidCooldown % 60
  ).padStart(2, '0')}`;

  return (
    <header className="top-bar">
      <div className="stat-group">
        <img
          src="./assets/char_player.png"
          alt="莊園主"
          className="hero-avatar"
          title="邊境農牧莊園主"
        />
        <div
          className="stat-pill"
          title={`主角戰鬥等級（擊殺敵人無限升級並提升血量與攻擊力）｜經驗 ${state.player.exp}/${state.player.expToNext}｜攻擊 ${state.player.baseDamage}`}
        >
          <span>⭐</span>
          <span>
            Lv.{state.player.level} ({state.player.exp}/{state.player.expToNext})
          </span>
        </div>
        <div className="stat-pill" title="主角體力（隨時間自動恢復，打怪升級無上限增加血量）">
          <span>❤️</span>
          <span>
            {Math.round(state.player.hp)}/{state.player.maxHp}
          </span>
        </div>
        <div className="stat-pill" title="金幣">
          <span>🪙</span>
          <span>{state.gold}G</span>
        </div>
        <div className="stat-pill" title="身上與倉庫總資源（攜帶無上限）">
          <span>📦</span>
          <span>{derived.storageUsed} (∞)</span>
        </div>
        <div className="stat-pill" title={stageCfg.description}>
          <span>🏰</span>
          <span>S{state.stage}</span>
        </div>
        <div
          className="threat-bar-wrap"
          title="威脅進度（達標且休整結束後觸發獸潮；大頭目每 3 波且間隔至少 6 分鐘才會降臨）"
        >
          <span>⚔️</span>
          <div className="threat-track">
            <div
              className="threat-fill"
              style={{
                width: `${threatRatio}%`,
                background:
                  threatRatio >= 85
                    ? '#ef4444'
                    : threatRatio >= 60
                    ? '#f59e0b'
                    : '#22c55e',
              }}
            />
          </div>
          <span>
            {state.threat.currentScore}/{state.threat.nextRaidThreshold}
          </span>
          {!state.threat.raidActive && raidCooldown > 0 && (
            <span
              style={{
                fontSize: 11,
                color: '#86efac',
                whiteSpace: 'nowrap',
                marginLeft: 2,
              }}
              title="和平休整倒數（結束前不會自動觸發下一波獸潮）"
            >
              🕊️ 休整 {raidCooldownLabel}
            </span>
          )}
        </div>
      </div>

      <div className="stat-group">
        {needsRepair > 0 && (
          <button className="btn-primary" onClick={onRepairAll}>
            🔧 修復 ({needsRepair})
          </button>
        )}
        <button
          className="btn-danger"
          onClick={onTriggerTestRaid}
          title="觸發測試入侵波次"
        >
          ⚡ 測試獸潮
        </button>
        <button
          className="btn-boss"
          onClick={onTriggerBossRaid}
          title="立即召喚大頭目與掠奪軍團強襲莊園"
        >
          👹 大頭目進攻
        </button>
        <button onClick={onRotateCamera} title="旋轉 3D 視角 (Q/E)">
          🔄
        </button>
        <button
          onClick={onToggleMute}
          title={muted ? '開啟音效' : '靜音'}
        >
          {muted ? '🔇' : '🔊'}
        </button>
        <button
          className={state.speedMultiplier === 2 ? 'btn-active' : ''}
          onClick={() => onSetSpeed(state.speedMultiplier === 2 ? 1 : 2)}
          title="切換 1x / 2x 遊戲速度"
        >
          {state.speedMultiplier === 2 ? '⏩2x' : '▶1x'}
        </button>
        <button
          className={showActionBar ? 'btn-active' : ''}
          onClick={onToggleActionBar}
          title="顯示／隱藏手動開墾建造工具列"
        >
          🛠️ 工具
        </button>
        <button onClick={onOpenSaveModal} title="存檔／匯出入／重置">
          💾
        </button>
        <button className="btn-primary" onClick={onTogglePanel}>
          📋 管理
        </button>
      </div>
    </header>
  );
};
