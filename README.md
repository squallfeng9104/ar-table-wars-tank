# Table Wars — 策略 AR 与关卡战役扩展版

基于 **Table Wars**（作者 Igor Sanz，[@mr_igor_sanz](https://twitter.com/mr_igor_sanz)）二次开发的桌面 AR / 虚拟桌面坦克策略游戏。

## 上游与同步备份说明

- 原作官方试玩源：`https://greenlightdash.pro/table-wars/`（原作游戏本体并未托管在 GitHub）。
- 原作作者在 GitHub 的官方仓库为特效引擎 Greenlight Forge：`https://github.com/wpsoul/greenlight-forge`（本仓库已配置为只读远程 `upstream`，供同步验证参考）。
- 原作纯净基线已固化在本仓库的 **`original`** 分支与标签 **`upstream-original-v1`**，可用于逐文件 diff 与上游同步核对。
- 主仓库（Gitee）：`https://gitee.com/squallfeng091/ar-table-wars-tank.git`
- GitHub 同步备份：`https://github.com/squallfeng9104/ar-table-wars-tank.git`

## 分支结构

| 分支 | 说明 |
| --- | --- |
| `original` | 未改造的 Table Wars 原始版本（俄语/中文硬编码双语、原始规则） |
| `main` | 稳定基线：策略 AR 技能体系、限次技能与 5 秒预置地雷、守点/摧毁指挥部战役、出战分编队、6 关关卡模式、中英切换、字体适配与指挥部胜负修复 |
| `feature/*` | 特性开发分支（肉鸽三选一提升卡、大型复杂地形地图、关卡重置等） |

## 本地运行

需要通过 HTTP 服务访问（ES Module 与 Web Worker 不能直接用 `file://` 加载）：

```bash
python -m http.server 8080
# 浏览器打开 http://localhost:8080/
```

无摄像头设备可直接点击「不开启摄像头游玩」进入虚拟桌面模式。
