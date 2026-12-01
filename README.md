# Backbone Probe（光缆 · 全球骨干网探针）

面向主流 VPS 探针后端（**妙妙屋 X / Komari / 哪吒监控 v1 & v0 / ServerStatus-Rust**）的独立开源服务器探针前端，主打 **「光缆 · Backbone」** 全球海缆 3D 拓扑主题、星环延迟雷达、全集群总览（日流量 / 账单残值 / 系统负载历史 / 24h 转发链 SLA 逐对矩阵）与**隐私优先的实时访客线路探测**，同时完整保留并兼容全部 15 套内置主题。

> 基于 [mmwx-probe](https://github.com/mmwx-group/mmwx-probe) 与 [jiwo-probe](https://github.com/chnnic/jiwo-probe) 二次开发，遵循原项目 [MSAL-1.0](LICENSE) 非商业开源协议，仅用于个人、学习与非商业用途。

## 支持的主流探针后端（零改代码，改环境变量即切换）

所有后端统一在 Cloudflare Worker 的 `ProbeHub` 边缘层完成协议转换，**自动复用** 3 秒共享轮询、WebSocket 增量推送、30 分钟冷启动兜底快照与 30 天累计流量日估算，15 套主题（含「光缆 · Backbone」全套 5 种视图）全部开箱即用：

| 后端探针 | `PROBE_BACKEND` | `PROBE_ORIGIN`（或 `MMWX_ORIGIN`） | `PROBE_TOKEN` | 实时状态 / 流量 / 延迟历史支持 |
|---|---|---|---|---|
| **妙妙屋 X（MMWX）** | `mmwx`（默认可省略） | 妙妙屋主控 HTTPS 地址 | **必填**（系统设置 → 探针生成） | 全量：实时状态、转发链 24h SLA 与逐对矩阵、三网延迟与 7 天历史、系统曲线、账单与解锁 |
| **Komari Monitor** | `komari` | Komari 面板 HTTPS 地址 | 公开面板留空即可（私有可填 Bearer） | 节点状态（RPC2 + REST/WS 兼容）、到期/续费、流量限额、`/api/records/ping` 延迟历史与 `/api/records/load` 系统曲线 |
| **哪吒监控 Nezha v1** | `nezha`（或 `nezha-v1`） | 哪吒 v1 面板 HTTPS 地址 | 公开面板留空即可 | 实时状态（`/api/v1/ws/server`）、站点名、自动解析 `public_note` 账单/流量配额/三网回程路由、`/api/v1/service/{id}` 延迟曲线 |
| **哪吒监控 Nezha v0** | `nezha-v0` | 哪吒 v0 面板 HTTPS 地址 | **必填**（后台 API Token） | 实时状态（`/api/v1/server/details`）、系统信息、网络速率与累计流量 |
| **ServerStatus-Rust / Hotaru / cppla** | `serverstatus`（或 `ssr`） | 面板地址或完整 `.../json/stats.json` | 公开面板留空即可 | 实时状态、自动 KiB/MiB 换算、原生电信/联通/移动三网延迟与丢包（`189/10010/10086`） |

> 提示：公开部署的 **Komari / 哪吒 v1 / ServerStatus** 均无需填写 `PROBE_TOKEN`（首次自动部署预建的 `待填写` 占位值可直接保留不动）。

## 界面预览

> 所有预览截图均由 **100% 虚构演示数据**（虚构节点名、RFC 5737 文档测试 IP）本地渲染生成，不连接任何真实主控或第三方接口。

| 3D 昼夜光缆地球（全球六大洲自动居中 · 断缆沙盘） | 3D 星环延迟雷达（近端核心 / 跨洲骨干 / 家宽落地） |
|---|---|
| ![3D 光缆地球](docs/screenshots/backbone-globe.png) | ![3D 星环雷达](docs/screenshots/backbone-radar.png) |

| 集群总览 Fleet Hub（深色 NOC · KPI / 卡片矩阵 / 连接曲线） | 浅色日间模式 & 英文双语（Cartographic Daylight + EN） |
|---|---|
| ![集群总览深色](docs/screenshots/backbone-fleet-hub.png) | ![浅色模式与英文切换](docs/screenshots/backbone-fleet-light.png) |

| 隐私优先 · 实时访客 IP 与所走线路探测 | 移动端优先自适应（窄屏默认总览 + 底部导航栏） |
|---|---|
| ![实时访客线路](docs/screenshots/backbone-visitor.png) | ![移动端界面](docs/screenshots/backbone-mobile.png) |

## 核心特性

### 1. 全球多洲自适应的 5 套视图 + 手机端优先体验
- **3D 昼夜光缆地球**：内置覆盖**六大洲 85+ 国家、65+ 国际 IXP/机房城市、100+ 全球 Cloudflare 边缘 PoP** 与全球真实海缆走廊（跨太平洋 / 跨大西洋 / 欧亚苏伊士 / EllaLink 南大西洋 / Southern Cross 大洋洲 / 2Africa 非洲 / 泛欧主干）。地球与 2D 平面图**根据你的实际服务器分布自动居中对焦**（纯欧洲机群自动对准欧洲、欧美机群自动对准北大西洋、亚美机群自动对准太平洋），非中国线路机群不会强行生成虚拟深圳节点，所有孤立地区节点自动就近入网。
- **3D 延迟星环雷达**：按实际延迟与节点角色自动三轨分层，轨道标题随你的真实机群地区自动生成。
- **2D 平面 & 链路星图**：2D 全球海缆平面视图自动切换太平洋/大西洋中央子午线避免撕裂；交互式链路星图实时展示三网入口、分段延迟与 24h SLA 状态条，支持点击节点/光缆做本地断缆绕行沙盘演练。
- **集群总览（Fleet Hub）**：
  - 顶部 5 格实时 KPI（在线率 & 集群健康分、实时总吞吐、周期累计/今日流量、月均成本/机群剩余总价值、14 天内到期预警）。
  - 内置 5 个子面板：**节点矩阵**（卡片/表格切换 + 地区/分类/多维排序 + 1h TCP/UDP 连接微缩曲线）、**日流量与配额**（7d/30d 每日上下行堆叠柱图 + 额度与吞吐排行）、**账单与剩余价值**（到期时间轴 + 月均/年化花费 + 每 TB 成本 + 直达续费链接）、**榜单与热力图**（4 维资源压力热力矩阵 + 4 组榜单）、**转发链监控**（72 格 24h 可用率条、`jitter_ms` 抖动、分叉选路、逐对延迟矩阵与端到端延迟/丢包趋势）。
- **移动端优先**：窄屏（`<= 760px`）自动默认进入 `集群总览` 并启用移动端底部导航栏（`总览 / 3D 球体 / 星环雷达 / 链路星图`）。

### 2. 隐私优先的实时访客线路检测（`访客线路` 镜片）
- **纯同源 Cloudflare 边缘遥测**：`GET /api/visitor` 直接读取 Cloudflare 边缘 `request.cf` 实时返回当前访客自己的 IP、ASN、运营商、归属地、实际命中的 CF 边缘 PoP、TCP RTT 与 HTTP/3 / TLS 协议——**不落盘、不记录、不跨访客共享**。
- **默认安全脱敏**：访客 IP 默认打码显示（如 `198.51.•••.•••`），方便截图分享；点击「显示IP」可随时展开完整地址。
- **零默认第三方外发**：国内直连分流对比（`双测`）默认关闭，仅在访客主动点击开启后才发起对比请求。
- **自动线路与机群转发链判定**：大陆直连按真实 ASN 区分电信 163 / CN2 / 联通 4837 / 9929 / 移动 CMNET / 教育网 / 广电；通过机群节点或家宽访问时自动匹配在线机群与 `forward` 转发链并高亮路径。

### 3. 单机深度详情页 + 日常体验细节
- **三网延迟与丢包双轴曲线**：接入 `/api/series`（`1h–7d`），提供延迟曲线 + 丢包柱状图同图、`20:00–23:30 UTC+8` 晚高峰色带、闲时 vs 晚高峰对比与单运营商独奏。
- **系统负载与连接历史曲线**：接入 `/api/series?metric=system`，支持 `CPU / 内存 / 硬盘 / TCP&UDP 连接数` 历史趋势。
- **单机日流量 + 账单残值 + 服务商 Logo + AI/流媒体解锁矩阵**一屏全览。
- **深色 / 浅色双模式 & 中 / 英双语**：顶栏一键切换深浅色与 `中 / EN`，状态持久化并实时联动详情页。
- **一键隐私脱敏（`?privacy=1`）**：打开或点击眼睛图标可立即隐藏所有真实节点名、商家名、站点名与转发链名称，适合发帖展示。
- **可选直达管理后台入口（`PROBE_ADMIN_URL` / `VITE_ADMIN_URL`）**：配置后顶栏展示「管理后台 / Admin」一键直达按钮（全主题同步生效）；未配置时保留 Passkey 登录。

## 快速部署（Cloudflare Workers，约 5 分钟）

探针完全运行在你自己的 Cloudflare Workers 免费额度中，无需在 VPS 安装额外程序：

1. **Fork 本仓库**到你自己的 GitHub 账号下。
2. **在 Cloudflare 导入仓库部署**：
   - 进入 **Workers & Pages → Create application → Import a repository**，选择你 Fork 的仓库。
   - 填写构建设置：
     - Project name：`backbone-probe`（须与 [wrangler.jsonc](wrangler.jsonc) 的 `name` 一致）
     - Production branch：`main`
     - Build command：`npm run build`
     - Deploy command：`./scripts/deploy.sh`
     - Preview command：`npx wrangler versions upload`
3. **配置环境变量（Settings → Variables and Secrets）**：
   - **Komari / 哪吒 v1 / ServerStatus-Rust**（公开面板免密钥）：
     - `PROBE_BACKEND`：填 `komari` / `nezha` / `serverstatus`
     - `PROBE_ORIGIN`（或直接修改预建的 `MMWX_ORIGIN`）：填面板 HTTPS 地址（如 `https://status.example.com`）
   - **哪吒 v0**：
     - `PROBE_BACKEND`：填 `nezha-v0`
     - `PROBE_ORIGIN`：填哪吒 v0 面板 HTTPS 地址
     - `PROBE_TOKEN`（Secret）：填后台 API Token
   - **妙妙屋 X**：
     - `MMWX_ORIGIN`：填妙妙屋 X 主控 HTTPS 地址（末尾不带 `/`）
     - `PROBE_TOKEN`（Secret）：填主控 `系统设置 → 探针` 生成的独立探针访问密钥
   - **可选显示变量**：
     - `PROBE_ADMIN_URL`：配置后右上角显示直达后台入口（支持相对路径如 `/login` 或 `https://...`）
     - `PROBE_DEFAULT_THEME`：默认 `backbone`，可改为任意内置主题名
     - `PROBE_NETWORK_SPEED_UNIT`：`bits`（默认）或 `bytes`
   - 保存后重新触发一次 **Deploy** 即可访问。

### 同域 Nginx 静态挂载（适合与妙妙屋等主控共存）

```bash
VITE_BASE=/probe/ VITE_DEFAULT_THEME=backbone VITE_ADMIN_URL=/login npm run build
```

将构建出的 `dist/` 挂到主控同域 `/probe/` 并反代 `/api/probe`、`/api/series`、`/api/forward`、`/api/stream`、`/api/provider-logo/` 即可零延迟同源访问。

## 本地开发与校验

```bash
npm ci
npm run typecheck
npm test
npm run build
```

## 改动清单与致谢

本项目为非官方社区版本，基于上游 [mmwx-probe](https://github.com/mmwx-group/mmwx-probe) 与 [jiwo-probe](https://github.com/chnnic/jiwo-probe) 增强开发，主要新增与改动：

- 新增 `worker/adapters.ts` 多后端协议适配层，支持 **Komari Monitor / 哪吒 v1 / 哪吒 v0 / ServerStatus-Rust** 与妙妙屋 X 无缝共用 `ProbeHub` 与全部 15 套前端主题。
- 新增 `src/backbone/` 整套 **「光缆 · Backbone」** 主题（全球多洲自适应 3D 球体、星环雷达、2D 平面、链路星图、全功能集群总览 `BackboneFleetOverview`、深度详情页 `BackboneServerDetail`、深浅双色、`backbone-i18n.ts` 中英双语与实时访客线路引擎 `visitor-trace.ts`）。
- 扩展 `worker/index.ts` 中同源 `GET /api/visitor` 的 Cloudflare 边缘遥测字段及 `/api/theme-config` 的可选 `PROBE_ADMIN_URL` 直达后台支持。
- 新增通用服务器资源分类（`src/server-categories.ts`）与动态转发链展示补齐（`src/forward-enrich.ts`），无任何硬编码私有节点。
- 保留原项目所有许可校验机制、版权声明与 [MSAL-1.0 开源协议](LICENSE)。
