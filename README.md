# Table Wars — 策略 AR 与关卡战役扩展版

基于 **Table Wars**（作者 Igor Sanz，[@mr_igor_sanz](https://twitter.com/mr_igor_sanz)）二次开发的桌面 AR / 虚拟桌面坦克策略游戏。

## 技术栈与目录结构

**无前端框架、无构建步骤**：纯原生 HTML + CSS + ES Modules，运行时只依赖本地 `4/vendor/` 的 Three.js；联机后端为 Node.js 原生 `http` + 内置 `ws`，零 npm 依赖。

```
index.html                 单机 / 战役 / 英雄模式入口（<base href="4/">）
mp.html                    联机入口（window.TW_MP = 1，额外加载 js/mp.js）
4/css/app.css              两个入口共享的全部样式
4/js/                      游戏模块：UI 控制、Three.js 渲染、纯逻辑、AR 扫描、联机客户端
4/vendor/                  Three.js、WebXR 与 SLAM 本地依赖
4/lib/ 4/models/ 4/props/  深度模型、载具与道具资产
multiplayer/server.js      房间管理与 WebSocket 中继（默认 8770 端口）
multiplayer/vendor/ws/     内置打包的 ws 库
```

分层约定：`battle.js / field.js / skills.js / maps.js / perks.js / levels.js / fair.js` 为纯逻辑层，不依赖 DOM 或 Three.js，可在 Node 直接单测；`game.js / render.js / models.js / fx.js / demo.js / hero.js` 负责 3D 渲染；`main.js` 管菜单、HUD 与触控；`mp.js` 由 `mp.html` 单独加载，采用房主权威模拟 + 语义指令同步。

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
| `main` | 稳定基线：策略 AR 技能体系、限次技能与 5 秒预置地雷、守点/摧毁指挥部战役、出战分编队、8 关关卡与肉鸽提升、中英切换、字体适配、指挥部胜负修复、联机模式、单车统帅、战备手册（技能与坦克说明） |
| `feature/multiplayer` | 联机模式：邀请制 3 人房间、PvP 1v1 / 三方混战 / 协作、独立相机与房主权威同步 |
| `feature/hero-tank` | 在联机分支之上叠加「单车统帅」英雄模式（AI 接管全局、手动单车、1P/3P 视角），并扩展到战役与联机 |
| `feature/campaign-expansion` | 肉鸽三选一提升卡、6 张大型复杂地形、积木质感、关卡重置（已并入 `main`） |

分支关系：`main` 自 `32aca5d` 起依次以 `--no-ff` 合并 `feature/multiplayer`、`feature/hero-tank`，保留两条分支的独立提交与合并记录。单机与联机是同一分支下的两个 HTML 入口，主菜单已互链，并在两个入口提供「技能与坦克说明」战备手册。

## 本地运行

需要通过 HTTP 服务访问（ES Module 与 Web Worker 不能直接用 `file://` 加载）：

```bash
npm start                    # 单机 / 战役：http://127.0.0.1:8080/
npm run mp                   # 联机（含静态托管）：http://<局域网 IP>:8770/mp.html
npm run check                # 核心模块语法检查
```

无摄像头设备可直接点击「不开启摄像头游玩」进入虚拟桌面模式。联机服务默认监听 `0.0.0.0:8770`，可用 `PORT` / `HOST` 环境变量覆盖；房间邀请码通过 `/mp.html?code=XXXXXX` 分享。
