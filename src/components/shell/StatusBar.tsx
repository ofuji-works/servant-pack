import wifiIcon from "../../assets/skillroom/wifi.svg";
import cloudIcon from "../../assets/skillroom/cloud.svg";

export function StatusBar() {
  return (
    <footer className="status-bar">
      <div className="status-group">
        <img src={wifiIcon} alt="" />
        <span>同期済み</span>
        <Separator />
        <img src={cloudIcon} alt="" />
        <span className="status-strong">Skill Server</span>
      </div>
      <div className="status-group">
        <span>ローカル実行環境</span>
        <Separator />
        <span className="status-strong">Skillroom v0.9</span>
      </div>
    </footer>
  );
}

function Separator() {
  return (
    <span className="status-separator" aria-hidden>
      ·
    </span>
  );
}
