import React, { useState } from 'react';

interface SaveModalProps {
  jsonText: string;
  onClose: () => void;
  onSaveNow: () => void;
  onImportJson: (raw: string) => { ok: boolean; error?: string };
  onResetGame: () => void;
}

export const SaveModal: React.FC<SaveModalProps> = ({
  jsonText,
  onClose,
  onSaveNow,
  onImportJson,
  onResetGame,
}) => {
  const [text, setText] = useState(jsonText);
  const [statusMsg, setStatusMsg] = useState<string>('');

  const handleDownload = () => {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `frontier-homestead-save.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('已下載 JSON 存檔檔案');
  };

  const handleImport = () => {
    const res = onImportJson(text);
    if (res.ok) {
      setStatusMsg('存檔匯入成功！');
      setTimeout(onClose, 500);
    } else {
      setStatusMsg(res.error ?? '匯入失敗');
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="card-row">
          <strong style={{ fontSize: 15 }}>💾 遊戲存檔管理（localStorage + JSON）</strong>
          <button onClick={onClose}>✕ 關閉</button>
        </div>
        <span className="muted">
          遊戲每 15 秒自動存檔於瀏覽器 localStorage。你也可複製或下載下方 JSON 備份，或貼上存檔匯入。
        </span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
        />
        {statusMsg && (
          <div style={{ fontSize: 12, color: '#fcd34d' }}>{statusMsg}</div>
        )}
        <div className="card-row" style={{ flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              className="btn-success"
              onClick={() => {
                onSaveNow();
                setStatusMsg('已立即儲存至 localStorage');
              }}
            >
              立即存檔
            </button>
            <button onClick={handleDownload}>⬇️ 下載 JSON</button>
            <button className="btn-primary" onClick={handleImport}>
              📥 匯入上方 JSON
            </button>
          </div>
          <button
            className="btn-danger"
            onClick={() => {
              onResetGame();
              onClose();
            }}
          >
            🗑️ 重置開局
          </button>
        </div>
      </div>
    </div>
  );
};
