import React from 'react';
import { BUILDINGS, CROPS, RESOURCE_MAP } from '../config';
import { ToolMode } from '../game/state';

interface ActionBarProps {
  stage: number;
  toolMode: ToolMode;
  selectedCropId: string;
  selectedBuildingId: string;
  onSelectTool: (mode: ToolMode) => void;
  onSelectCrop: (id: string) => void;
  onSelectBuilding: (id: string) => void;
  onCenterCamera: () => void;
}

export const ActionBar: React.FC<ActionBarProps> = ({
  stage,
  toolMode,
  selectedCropId,
  selectedBuildingId,
  onSelectTool,
  onSelectCrop,
  onSelectBuilding,
  onCenterCamera,
}) => {
  return (
    <div className="action-bar">
      <div className="action-row">
        <button
          className={toolMode === 'interact' ? 'btn-active' : ''}
          onClick={() => onSelectTool('interact')}
        >
          🗡️ 互動／戰鬥
        </button>
        <button
          className={toolMode === 'till' ? 'btn-active' : ''}
          onClick={() => onSelectTool('till')}
        >
          ⛏️ 開墾 (4G)
        </button>
        <button
          className={toolMode === 'plant' ? 'btn-active' : ''}
          onClick={() => onSelectTool('plant')}
        >
          🌱 播種
        </button>
        <button
          className={toolMode === 'build' ? 'btn-active' : ''}
          onClick={() => onSelectTool('build')}
        >
          🏗️ 建造
        </button>
        <button
          className={toolMode === 'repair' ? 'btn-active' : ''}
          onClick={() => onSelectTool('repair')}
        >
          🔧 修復／升級
        </button>
        <button onClick={onCenterCamera}>🎯 回中心</button>
      </div>

      {toolMode === 'plant' && (
        <div className="action-row">
          {CROPS.map((crop) => {
            const locked = stage < crop.unlockStage;
            return (
              <button
                key={crop.id}
                disabled={locked}
                className={selectedCropId === crop.id ? 'btn-success' : ''}
                onClick={() => onSelectCrop(crop.id)}
                title={`${crop.description}（成長 ${crop.growthTimeSec}s）`}
              >
                {crop.sprite.icon} {crop.name} ({crop.seedCost}G)
                {locked ? ` [S${crop.unlockStage}]` : ''}
              </button>
            );
          })}
        </div>
      )}

      {toolMode === 'build' && (
        <div className="action-row">
          {BUILDINGS.map((b) => {
            const locked = stage < b.unlockStage;
            const matText = b.costMaterials
              .map((m) => `${RESOURCE_MAP[m.resourceId]?.sprite.icon ?? ''}${m.amount}`)
              .join(' ');
            return (
              <button
                key={b.id}
                disabled={locked}
                className={selectedBuildingId === b.id ? 'btn-primary' : ''}
                onClick={() => onSelectBuilding(b.id)}
                title={`${b.description}（費用 ${b.costGold}G ${matText}）`}
              >
                {b.sprite.icon} {b.name} ({b.costGold}G {matText})
                {locked ? ` [S${b.unlockStage}]` : ''}
              </button>
            );
          })}
        </div>
      )}

      <div className="muted desktop-hint">
        靠近自動採集／收成／交貨／築牆建塔／自動攻擊 · WASD 或搖桿移動 · Q/E 旋轉視角
      </div>
    </div>
  );
};
