# Backbone Probe（光缆 · 全球骨干网探针）

面向妙妙屋 X（MiaoMiaoWuX）独立服务器探针的**非官方社区增强版**，主打 **「光缆 · Backbone」** 全球海缆 3D 拓扑主题、星环延迟雷达、长周期延迟/丢包双轴统计与**隐私优先的实时访客线路探测**，同时完整保留并兼容原版全部 15 套内置主题。

> 基于 [mmwx-probe](https://github.com/mmwx-group/mmwx-probe) 与 [jiwo-probe](https://github.com/chnnic/jiwo-probe) 二次开发，遵循原项目 [MSAL-1.0](LICENSE) 非商业开源协议，仅用于个人、学习与非商业用途。

## 界面预览

> 所有预览截图均由 **100% 虚构演示数据**（虚构节点名、RFC 5737 文档测试 IP）本地渲染生成，不连接任何真实主控或第三方接口。

| 3D 昼夜光缆地球（太阳晨昏线 · 城市灯火 · 3D 流量光柱） | 3D 星环延迟雷达（三网核心 · 亚太 / 美西 / 家宽三轨） |
|---|---|
| ![3D 光缆地球](docs/screenshots/backbone-globe.png) | ![3D 星环雷达](docs/screenshots/backbone-radar.png) |

| 隐私优先 · 实时访客 IP 与所走线路探测 |
|---|
| ![实时访客线路](docs/screenshots/backbone-visitor.png) |

## 核心特性

### 1. 四套实时网络拓扑视图
- **3D 球体**：真实天文太阳昼夜晨昏线 + 4K 夜半球城市灯火、球面大圆 SLERP 体积发光光桥、每台节点独立的 3D 实时流量光柱、顺滑 GPU 粒子星河与轨道刻度环，支持全屏无死角鼠标/触控板旋转缩放与 `Shift/Alt + 点击` 光缆断线演练。
- **星环雷达**：以中国三网核心为圆心，按延迟与节点角色自动分层渲染内轨（亚太专线/低延迟）、中轨（美西三网优化）与外轨（原生家宽/落地只桥接上游中转）。
- **2D 平面 & 链路星图**：支持 2D 全球海缆平面视图与节点转发链拓扑图，一键切换。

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

1. **在妙妙屋 X 主控生成探针密钥**：进入主控 `系统设置 → 探针`，启用探针并生成「独立探针访问密钥」（立即保存）。
2. **Fork 本仓库**到你自己的 GitHub 账号下。
3. **在 Cloudflare 导入仓库部署**：
   - 进入 **Workers & Pages → Create application → Import a repository**，选择你 Fork 的仓库。
   - 填写构建设置：
     - Project name：`backbone-probe`（须与 [wrangler.jsonc](wrangler.jsonc) 的 `name` 一致）
     - Production branch：`main`
     - Build command：`npm run build`
     - Deploy command：`./scripts/deploy.sh`
     - Preview command：`npx wrangler versions upload`
4. **配置环境变量（Runtime Variables and Secrets）**：
   - 首次部署后进入 Worker 的 **Settings → Variables and Secrets**，修改以下两项：
     - `MMWX_ORIGIN`：你的妙妙屋 X 主控公网 HTTPS 地址（例如 `https://panel.example.com`，末尾不带 `/`）
     - `PROBE_TOKEN`（Secret 类型）：第 1 步生成的只读探针访问密钥
   - 保存后重新触发一次 **Deploy** 即可访问。
5. **切换默认主题**：
   - 未配置主题时默认加载 **`光缆 · Backbone`**；如你的主控显式下发了其他主题，可在主控探针外观填 `backbone`，或直接点击页面右上角主题图标切换（共保留 15 套内置主题）。

## 本地开发与校验

```bash
npm ci
npm run typecheck
npm test
npm run build
```

## 改动清单与致谢

本项目为非官方社区版本，基于上游 [mmwx-probe](https://github.com/mmwx-group/mmwx-probe) 与 [jiwo-probe](https://github.com/chnnic/jiwo-probe) 增强开发，主要新增与改动：

- 新增 `src/backbone/` 整套 **「光缆 · Backbone」** 主题（3D 球体、星环雷达、2D 平面、链路星图、长周期双轴详情抽屉与实时访客线路引擎 `visitor-trace.ts`）。
- 扩展 `worker/index.ts` 中同源 `GET /api/visitor` 的 Cloudflare 边缘遥测字段（`asn`、`colo`、`tcp_rtt_ms`、`http_protocol`、`tls_version`），保持严格同源无存储。
- 新增通用服务器资源分类（`src/server-categories.ts`）与动态转发链展示补齐（`src/forward-enrich.ts`），无任何硬编码私有节点。
- 保留原项目所有许可校验机制、版权声明与 [MSAL-1.0 开源协议](LICENSE)。
