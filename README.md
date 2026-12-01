# Backbone Probe（光缆 · 全球骨干网探针）

面向主流 VPS 探针后端（**妙妙屋 X / Komari / 哪吒监控 v1 & v0 / ServerStatus-Rust**）的独立服务器探针前端，主打 **「光缆 · Backbone」** 全球海缆 3D 拓扑主题、星环延迟雷达、长周期延迟/丢包双轴统计与**隐私优先的实时访客线路探测**，同时完整保留并兼容全部 15 套内置主题。

> 基于 [mmwx-probe](https://github.com/mmwx-group/mmwx-probe) 与 [jiwo-probe](https://github.com/chnnic/jiwo-probe) 二次开发，遵循原项目 [MSAL-1.0](LICENSE) 非商业开源协议，仅用于个人、学习与非商业用途。

## 支持的主流探针后端（零改代码，改环境变量即切换）

所有后端统一在 Cloudflare Worker 的 `ProbeHub` 边缘层完成协议转换，**自动复用** 3 秒共享轮询、WebSocket 增量推送、30 分钟冷启动兜底快照与 30 天累计流量日估算，15 套主题（含「光缆 · Backbone」3D 地球 / 星环雷达 / 实时访客线路）全部开箱即用：

| 后端探针 | `PROBE_BACKEND` | `PROBE_ORIGIN`（或 `MMWX_ORIGIN`） | `PROBE_TOKEN` | 实时状态 / 流量 / 延迟历史支持 |
|---|---|---|---|---|
| **妙妙屋 X（MMWX）** | `mmwx`（默认可省略） | 妙妙屋主控 HTTPS 地址 | **必填**（系统设置 → 探针生成） | 全量：实时状态、转发链、三网延迟与 7 天历史、系统曲线 |
| **Komari Monitor** | `komari` | Komari 面板 HTTPS 地址 | 公开面板留空即可（私有可填 Bearer） | 节点状态（RPC2 + REST/WS 兼容）、到期/续费、流量限额、`/api/records/ping` 延迟历史与 `/api/records/load` 系统曲线 |
| **哪吒监控 Nezha v1** | `nezha`（或 `nezha-v1`） | 哪吒 v1 面板 HTTPS 地址 | 公开面板留空即可 | 实时状态（`/api/v1/ws/server`）、站点名、自动解析 `public_note` 账单/流量配额/三网回程路由、`/api/v1/service/{id}` 延迟曲线 |
| **哪吒监控 Nezha v0** | `nezha-v0` | 哪吒 v0 面板 HTTPS 地址 | **必填**（后台 API Token） | 实时状态（`/api/v1/server/details`）、系统信息、网络速率与累计流量 |
| **ServerStatus-Rust / Hotaru / cppla** | `serverstatus`（或 `ssr`） | 面板地址或完整 `.../json/stats.json` | 公开面板留空即可 | 实时状态、自动 KiB/MiB 换算、原生电信/联通/移动三网延迟与丢包（`189/10010/10086`） |

> 提示：公开部署的 **Komari / 哪吒 v1 / ServerStatus** 均无需填写 `PROBE_TOKEN`（首次自动部署预建的 `待填写` 占位值可直接保留不动）。

## 界面预览

> 所有预览截图均由 **100% 虚构演示数据**（虚构节点名、RFC 5737 文档测试 IP）本地渲染生成，不连接任何真实主控或第三方接口。

| 3D 昼夜光缆地球（太阳晨昏线 · 城市灯火 · 3D 流量光柱） | 3D 星环延迟雷达（三网核心 · 亚太 / 美西 / 家宽三轨） |
|---|---|
| ![3D 光缆地球](docs/screenshots/backbone-globe.png) | ![3D 星环雷达](docs/screenshots/backbone-radar.png) |

| 隐私优先 · 实时访客 IP 与所走线路探测 |
|---|
| ![实时访客线路](docs/screenshots/backbone-visitor.png) |

## 核心特性

### 1. 全球多洲自适应的四套实时拓扑视图
- **3D 昼夜光缆地球**：内置覆盖**六大洲 85+ 国家、65+ 国际 IXP/机房城市、100+ 全球 Cloudflare 边缘 PoP** 与全球真实海缆走廊（跨太平洋 / 跨大西洋 / 欧亚苏伊士 / EllaLink 南大西洋 / Southern Cross 大洋洲 / 2Africa 非洲 / 泛欧主干）。地球与 2D 平面图**根据你的实际服务器分布自动居中对焦**（纯欧洲机群自动对准欧洲、欧美机群自动对准北大西洋、亚美机群自动对准太平洋），非中国线路机群不会强行生成虚拟深圳节点，所有孤立地区节点自动就近入网。
- **3D 延迟星环雷达**：按实际延迟与节点角色自动三轨分层（近端核心 / 跨洲骨干 / 远端与家宽落地），轨道标题随你的真实机群地区自动生成。
- **2D 平面 & 链路星图**：支持 2D 全球海缆平面视图（按机群重心自动切换太平洋/大西洋中央子午线，避免跨缝撕裂）与节点转发链拓扑图，底部一键快速跳转至你的各大洲主力枢纽。

### 2. 隐私优先的实时访客线路检测（`访客线路` 镜片）
- **纯同源 Cloudflare 边缘遥测**：`GET /api/visitor` 直接读取 Cloudflare 边缘 `request.cf` 实时返回当前访客自己的 IP、ASN、运营商、归属地、实际命中的 CF 边缘 PoP（内置 70+ 全球/大陆机场代码坐标）、TCP RTT 与 HTTP/3 / TLS 协议——**不落盘、不记录、不跨访客共享**。
- **默认安全脱敏**：访客 IP 默认打码显示（如 `198.51.•••.•••`），方便截图分享；点击「显示IP」可随时展开完整地址。
- **零默认第三方外发**：国内直连分流对比（`双测`）默认关闭，仅在访客主动点击开启后才发起对比请求，自动识别是否处于代理分流状态。
- **自动线路与机群转发链判定**：
  - 大陆直连访问时按真实 ASN 区分电信 163 (`AS4134`) / CN2 (`AS4809`) / 联通 4837 (`AS4837`) / 9929 (`AS9929/10099`) / 移动 CMNET (`AS9808/5604x`) / 教育网 / 广电，并提示机群中对应运营商的优选线路。
  - 通过机群内节点或家宽落地访问时，按 ASN / ISP / 地区动态匹配在线机群与 `forward` 转发链，实时点亮完整上游转发路径。

### 3. 长周期延迟与丢包分析 + 通用自动分类
- 详情抽屉接入主控原生 `/api/series`（支持 `1 小时 / 6 小时 / 24 小时 / 3 天 / 7 天`），提供延迟曲线 + 丢包柱状图双轴同图、每日 `20:00–23:30 UTC+8` 晚高峰色带、闲时 vs 晚高峰对比与单运营商独奏筛选。
- 原生家宽与普通落地节点自动标注「走中转落地 · 仅作探测参考」，避免将不鼓励直连的家宽误判为直连劣化。
- 顶栏自带**一键隐私脱敏模式**（眼睛图标），可隐藏所有真实节点名、商家名与转发链名称；所有分类与地理匹配均为纯通用规则，零私有节点硬编码。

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
   - **如果你用 Komari / 哪吒 v1 / ServerStatus-Rust**（免密钥）：
     - 新增 `PROBE_BACKEND`：填 `komari` / `nezha` / `serverstatus`
     - 新增 `PROBE_ORIGIN`（或直接修改预建的 `MMWX_ORIGIN`）：填你的面板 HTTPS 地址（如 `https://status.example.com`）
   - **如果你用哪吒 v0**：
     - 新增 `PROBE_BACKEND`：填 `nezha-v0`
     - 新增 `PROBE_ORIGIN`：填哪吒 v0 面板 HTTPS 地址
     - 修改 `PROBE_TOKEN`（Secret）：填哪吒 v0 后台 API Token
   - **如果你用妙妙屋 X**：
     - 修改 `MMWX_ORIGIN`：填妙妙屋 X 主控 HTTPS 地址（末尾不带 `/`）
     - 修改 `PROBE_TOKEN`（Secret）：填主控 `系统设置 → 探针` 生成的独立探针访问密钥
   - 保存后重新触发一次 **Deploy** 即可访问。
4. **切换主题**：
   - 默认加载 **`光缆 · Backbone`**；点击页面右上角主题图标可随时切换全部 15 套内置主题。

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
- 新增 `src/backbone/` 整套 **「光缆 · Backbone」** 主题（3D 球体、星环雷达、2D 平面、链路星图、长周期双轴详情抽屉与实时访客线路引擎 `visitor-trace.ts`）。
- 扩展 `worker/index.ts` 中同源 `GET /api/visitor` 的 Cloudflare 边缘遥测字段（`asn`、`colo`、`tcp_rtt_ms`、`http_protocol`、`tls_version`），保持严格同源无存储。
- 新增通用服务器资源分类（`src/server-categories.ts`）与动态转发链展示补齐（`src/forward-enrich.ts`），无任何硬编码私有节点。
- 保留原项目所有许可校验机制、版权声明与 [MSAL-1.0 开源协议](LICENSE)。
