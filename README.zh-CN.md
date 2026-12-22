# Tailscale（Pi Roam 插件）

让 [Pi Roam](https://pi.dev)（[`earendil-works/pi`](https://github.com/earendil-works/pi)）100% 运行在你私有的 [Tailscale](https://tailscale.com) Tailnet 上，彻底脱离 Radius —— **补齐脱离 Radius 后唯一缺失的 AI Agent 与本机端口转发能力（`ForwardCarrier`）**，提供 **一键自动配置 HTTPS `tailscale serve` 开关**，并自动完成 MagicDNS 域名放行与手机扫码登录。

<p>
  <a href="./README.md">English</a> | <strong>简体中文</strong> | <a href="https://itsaxon.github.io/pi-roam-tailscale/">在线文档页</a> | <a href="./llms.txt">llms.txt</a>
</p>

<p>
  <a href="https://github.com/itsaxon/pi-roam-tailscale/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/itsaxon/pi-roam-tailscale/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="https://github.com/itsaxon/pi-roam-tailscale/releases/latest"><img alt="Version" src="https://img.shields.io/badge/version-1.1.0-blue.svg" /></a>
  <a href="./LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg" /></a>
  <a href="https://github.com/earendil-works/pi"><img alt="Pi Roam Plugin" src="https://img.shields.io/badge/Pi%20Roam-v1.10%2B%20Plugin-orange.svg" /></a>
  <img alt="Platforms" src="https://img.shields.io/badge/platforms-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey.svg" />
  <img alt="Zero Runtime Deps" src="https://img.shields.io/badge/runtime%20deps-0-brightgreen.svg" />
</p>

---

## 为什么需要这个插件？（Pi Roam 脱离 Radius 自托管对比）

> **“我直接在终端手动跑一句 `tailscale serve`，再去 Global → Public address 填一下 `.ts.net` 域名，不就能用 Tailscale 访问 Pi Roam 了吗？”**

**如果只打开 Pi Roam 网页本身，手动填确实够用；但只要关掉 Radius，Pi Roam 的端口转发（`pi.ports`）和 AI Agent 自动预览功能就会彻底失效。**

在官方 Pi Roam 中，本机（`This device`）的端口转发载体（`pi.ports.carriers`）默认只由 `pi.radius` 插件提供。关闭 Radius 后，你在手机上让 AI Agent 写完一个网页、启动 `localhost:5173`，Agent 调用 `pi__ports__forwards__open({ port: 5173 })` 生成预览卡片时会直接报错不可用。

| 能力（在关闭 `pi.radius` 的前提下） | 手动 `tailscale serve` + `Public address` | 使用 `itsaxon.tailscale` 插件 |
| --- | --- | --- |
| **AI Agent 自动端口转发预览（`pi__ports__forwards__*`）** | ❌ **完全不可用**（依赖 Radius 载体） | ✅ **原生恢复**：基于 `tailscale serve` / `funnel` |
| **本机端口转发面板（`Global → Agent tools → Port forwards`）** | ❌ **不可用** | ✅ **任意端口私有 HTTPS** + 可选公网 Funnel（`8443`/`10000`） |
| 暴露 Pi Roam 私有 Tailscale HTTPS 入口 | 需手敲 `tailscale serve` + 手填域名 | ✅ **`Global → Tailscale` 一键开关**（全程免敲命令行） |
| 443 被占用时改用自定义端口（如 `9443`） | 需手动改 CLI 并同步修改 `Public address` | ✅ **网页端直接改端口**，自动迁移规则并同步放行 Host |
| 重启 / Tailscale 重置后的自动恢复 | ❌ 需手动重跑 | ✅ **后台自动保活修复** + 支持 `pi.json` 声明式配置 |
| 防止误覆盖本机已有其他 `tailscale serve` 服务 | ❌ 全靠人工注意 | ✅ **内置保护锁**：绝不覆盖 Pi 自身端口、`443` 及其他外部规则 |

---

## 效果截图

### 1. 原生 `Global → Tailscale` 设置页与一键 Auto-Serve 开关
拨动 **自动配置 Tailscale Serve（Auto-configure Tailscale Serve）** 开关，插件即自动配置并后台保活 `tailscale serve --bg --https=443 http://127.0.0.1:<piPort>`；同一页面直接查看 MagicDNS 状态、一键复制 HTTPS 地址、修改自定义端口以及生成手机扫码登录二维码：

![Global Tailscale 设置页与一键开启 Auto-Serve](./assets/tailscale-settings.png)

### 2. 脱离 Radius 后的本机与 AI Agent 端口转发
支持任意端口的 Tailnet 私有 HTTPS 转发（如 Vite `:5173`），也支持在 `8443` / `10000` 端口一键开启 Tailscale Funnel 公网预览：

![Port forwards 页面展示私有 Tailscale Serve 与公网 Funnel 转发](./assets/port-forwards.png)

### 3. 通过 Tailscale HTTPS 扫码登录其他设备
手机在同一 Tailnet 下直接扫码登录，完全不经过 Radius 云中继：

![扫码登录其他设备弹窗展示 Tailscale HTTPS 链接与二维码](./assets/sign-in-device.png)

<details>
<summary>展开查看更多截图：插件页启用状态 & Public address 自动放行</summary>

#### 作为独立插件在官方 Pi Roam 中启用
![在 Pi Roam 插件列表中启用 Tailscale 插件](./assets/plugins-list.png)

#### `Public address` 自动识别并放行 Tailscale MagicDNS 域名
![Public address 页面自动显示 Tailscale 放行的域名](./assets/public-address.png)

</details>

---

## 工作原理

```mermaid
flowchart LR
    Client["手机 / 电脑（Tailnet 内）"] -- "HTTPS (:443 或自定义端口)" --> Serve["tailscale serve"]
    Client -- "HTTPS (:5173 / :8443)" --> DevServe["tailscale serve / funnel"]
    Serve -- "HTTP (127.0.0.1:8799)" --> Pi["官方 Pi Roam"]
    DevServe -- "HTTP (127.0.0.1:5173)" --> App["本地开发服务"]
    Plugin["itsaxon.tailscale 插件"] -- "一键 Auto-Serve + ForwardCarrier" --> Serve
    Plugin -- "轮询状态 & 管理转发" --> DevServe
    Plugin -- "Http 放行 + PublicAddresses + pi.ports 载体" --> Pi
```

- **无需修改官方源码**：纯第三方 Pi Roam 插件，仅调用公开的 `@earendil-works/pi-roam/v1*` 接口，**零第三方运行时依赖**。装完官方原版 Pi Roam 即可直接使用。
- **为什么必须走 `tailscale serve`（HTTPS）而不是 `http://100.x.x.x:8799`？** Pi Roam 的 HTTP 安全校验层（防 DNS Rebinding 与 CSRF）要求所有非本机回环 Host 必须匹配 `https://` Origin。`tailscale serve` 在私有 Tailnet 内自动签发可信 HTTPS 证书，同时让 Pi Roam 安全地只监听 `127.0.0.1`。

---

## 前置条件

1. 已安装并运行**官方 Pi Roam**（`v1.10.0+`）。
2. 在同一台主机（以及需要远程访问的手机/电脑）上已安装并登录 **Tailscale**。
3. 在 [Tailscale 管理控制台（DNS 设置）](https://login.tailscale.com/admin/dns) 中确认开启：
   - **MagicDNS**
   - **HTTPS Certificates**

---

## 在官方 Pi Roam 上安装（macOS / Linux / Windows，3 步搞定）

### 第 1 步：安装本插件

#### 方式 A：直接从 GitHub 一行安装（推荐 macOS / Linux）

```bash
pi-roam plugin install git:github.com/itsaxon/pi-roam-tailscale
```

也可在网页端打开 **Settings → Plugins → Add plugin**，输入 `git:github.com/itsaxon/pi-roam-tailscale` 确认安装。

#### 方式 B：克隆到 Pi Roam 插件目录（全平台通用，推荐 Windows Alpha 用户）

**macOS / Linux：**
```bash
mkdir -p ~/.config/pi/plugins
git clone https://github.com/itsaxon/pi-roam-tailscale.git ~/.config/pi/plugins/pi-roam-tailscale
```

**Windows (PowerShell)：**
```powershell
New-Item -ItemType Directory -Force "$HOME\.config\pi\plugins" | Out-Null
git clone https://github.com/itsaxon/pi-roam-tailscale.git "$HOME\.config\pi\plugins\pi-roam-tailscale"
```

放进去后，打开 Pi Roam 网页 **Settings → Plugins** 点一下 **Apply**（或执行 `pi-roam apply`）即可生效。

> **为什么 Windows Alpha 推荐方式 B？**
> 官方 Windows Alpha 目前在执行 `pi-roam plugin install` 时存在非管理员目录符号链接（`EPERM`）与 `spawn npm ENOENT` 问题。直接克隆到 `$HOME\.config\pi\plugins\` 可彻底绕过这两个问题，未修改的官方原版 Windows Pi Roam 也能零门槛直接加载。

### 第 2 步：关闭内置的 Radius 插件

```bash
pi-roam plugin off pi.radius
```

或者直接在网页 **Settings → Plugins** 中将 **Radius** 开关关闭。

### 第 3 步：在 `Global → Tailscale` 打开一键开关

1. 在 Pi Roam 左侧栏的 **Global** 下点击 **Tailscale**（如未展开请先点一下 Global 下的「显示全部」）。
2. 将 **自动配置 Tailscale Serve（Auto-configure Tailscale Serve）** 开关拨到 **开启**。
   - 如果你的机器上 `443` 端口已被其他服务占用，只需在下方 **HTTPS 端口** 改成空闲端口（例如 `9443`）、点 **保存**，再打开开关即可。
3. 直接在同一页面下方点击 **在其他设备上登录（Sign in another device）**，用手机扫二维码即可登录！

*（如果你习惯自己手动管理 `tailscale serve --bg --https=443 http://127.0.0.1:8799`，保持该开关关闭即可 —— 插件依然会自动检测已有规则、放行域名、提供 HTTPS 公共入口并完整驱动端口转发。）*

> [!WARNING]
> **切勿对 Pi Roam 主入口端口（`443` / `8799`）开启 `tailscale funnel`！**
> 本插件的自动 Serve 功能严格只使用私有 `tailscale serve`（仅限已登录的私有 Tailnet），**绝不会**为 Pi Roam 主入口开启 Funnel。Funnel 只应在 **Port forwards** 中按需用于明确的对外预览端口（`8443` / `10000`）。

---

## 声明式 `pi.json` 配置（无头服务器 / Dotfiles）

`itsaxon.tailscale.settings` 原生支持 Pi Roam 的 `policy.value` 配置机制，无头服务器可直接通过 `pi.json` 开启自动 Serve，无需打开网页点开关：

```json
{
  "plugins": {
    "off": ["pi.radius"],
    "sources": ["git:github.com/itsaxon/pi-roam-tailscale"]
  },
  "kinds": {
    "itsaxon.tailscale.settings": {
      "value": {
        "autoServe": true,
        "servePort": 443
      }
    }
  }
}
```

完整示例（含本地目录备份配置）请见 [`examples/pi.json.example`](./examples/pi.json.example)。

---

## AI Agent 端口转发与安全保护机制

在 **Global → Agent tools → Port forwards** 中手动开启，或由 AI Agent 调用 `pi__ports__forwards__open({ port: 5173 })` 自动开启本机端口转发：

| 模式 | 底层命令 | 允许端口 | 可见范围 |
| --- | --- | --- | --- |
| **私有（默认）** | `tailscale serve --bg --https=<port> http://127.0.0.1:<port>` | 任意空闲端口 | 仅限你的私有 Tailnet（HTTPS） |
| **公网（Public）** | `tailscale funnel --bg --https=<port> http://127.0.0.1:<port>` | `8443`、`10000` | 公网 HTTPS（需 Tailnet ACL 开启 Funnel） |

内置安全保护：
- 禁止转发或占用 Pi Roam 自身回环端口（如 `8799`）。
- 禁止覆盖 `443` 端口及 Pi Roam 正在使用/配置的 Serve 入口端口。
- 禁止覆盖或关闭本机原本指向其他应用的外部 `tailscale serve` 规则。
- 所有 `tailscale` CLI 写入操作串行排队，杜绝并发竞争。

---

## 脱离 Radius 后的其余配套方案（可选）

- **本地目录备份**：在 `pi.json` 中配置 `kinds["pi.backup.backup"]`（见 [`examples/pi.json.example`](./examples/pi.json.example)），再配合 Syncthing、OneDrive、iCloud 或 `restic` 同步到异地。
- **SSH Hosts（远程机器）**：macOS 与 Linux 官方原版 Pi Roam 已原生支持，直接填 Tailscale IP 或 MagicDNS 域名即可。*（注：Windows 原生 SSH Hosts 仍在上游 `ERNDL-1059` 计划中。）*
- **自定义反向代理域名**：如你在 **Global → Public address** 中手动添加了自定义域名，本插件会自动让出 `PublicAddresses`，互不冲突。

---

## 更新与卸载

### 更新
- **方式 A（`plugin install`）**：`pi-roam plugin update`
- **方式 B（`~/.config/pi/plugins/`）**：
  ```bash
  git -C ~/.config/pi/plugins/pi-roam-tailscale pull
  pi-roam apply
  ```

### 卸载
1. 在 **Global → Tailscale** 中先将 **自动配置 Tailscale Serve** 开关关闭（插件会自动清理自己创建的 Pi Roam Serve 规则，不会影响其他服务）。
2. 卸载插件：`pi-roam plugin remove git:github.com/itsaxon/pi-roam-tailscale`（方式 A），或删除 `~/.config/pi/plugins/pi-roam-tailscale` 后执行 `pi-roam apply`（方式 B）。

---

## 常见问题排查

- **打开 `.ts.net` 地址报 `403 Forbidden`**：
  1. 执行 `pi-roam plugin list` 确认 `itsaxon.tailscale` 已开启。
  2. 打开 **Global → Tailscale** 点击 **立即检测**，确认节点域名与 HTTPS 入口均显示正常。
  3. 确认访问的是 `https://` 而非明文 `http://`。
- **提示「此设备上无法运行 tailscale 命令」**：
  确保 `tailscale` 在启动 `pi-roam` 进程的 `PATH` 中（macOS 用户请确认已链接 `tailscale` 命令行工具）。
- **提示「端口 443 已被其他 Tailscale Serve 规则占用」**：
  说明本机已有其他服务用了 443 端口；在 **Global → Tailscale** 里把 **HTTPS 端口** 改为空闲端口（如 `9443`）保存后，再打开自动开关即可。
- **端口转发切换为公网（Public）失败**：
  确认端口为 `8443` 或 `10000`，且 Tailnet ACL 已对该节点启用 Funnel 权限。

---

## 相关生态、官方扩展点与链接

本插件完全基于官方公开的 `@earendil-works/pi-roam/v1*` 扩展接口构建，同时也是一份可直接参考的 Pi Roam 自定义网络载体插件实现：

| Pi Roam 官方扩展点 | 在 `itsaxon.tailscale` 中的作用 |
| --- | --- |
| `ForwardCarriers`（`@earendil-works/pi-roam/v1/server/ports`） | 通过 `tailscale serve` / `funnel` 驱动本机 `pi.ports` 与 AI Agent 的 `pi__ports__forwards__*` 工具 |
| `Http`（`@earendil-works/pi-roam/v1/server`） | 自动将当前设备的 Tailscale MagicDNS 域名与自定义 Serve 端口加入 HTTP 白名单 |
| `PublicAddresses`（`@earendil-works/pi-roam/v1/server`） | 自动提供 `https://<节点>.<tailnet>.ts.net` 用于扫码登录、邀请链接与复制链接 |
| `thingServer` + `policy.value`（`@earendil-works/pi-roam/v1/server`） | 提供 `Global → Tailscale` 原生设置项、实时状态与 `pi.json` 声明式配置支持 |
| `thingPage` + `Translations`（`@earendil-works/pi-roam/v1/web`） | 原生深浅色主题设置界面，内置英文与简体中文（`zh-Hans`）双语文案 |

### 官方项目与相关文档
- **插件落地页与 AI 智能体索引**：[itsaxon.github.io/pi-roam-tailscale](https://itsaxon.github.io/pi-roam-tailscale/) · [`llms.txt`](./llms.txt)
- **Pi 与 Pi Roam 官方仓库**：[`earendil-works/pi`](https://github.com/earendil-works/pi)（`apps/roam` 服务端与 `/v1` 插件 SDK）
- **Pi 官方网站与文档**：[pi.dev](https://pi.dev)
- **Pi 官方 Discord 社区**：[加入 Discord](https://discord.com/invite/3cU7Bz4UPx)
- **Tailscale 官方文档**：[Tailscale Serve](https://tailscale.com/kb/1312/serve) · [Tailscale Funnel](https://tailscale.com/kb/1223/funnel) · [MagicDNS](https://tailscale.com/kb/1081/magicdns)
- **本插件交流与反馈**：[GitHub Discussions](https://github.com/itsaxon/pi-roam-tailscale/discussions) · [Issues](https://github.com/itsaxon/pi-roam-tailscale/issues)

---

## 常见问答（FAQ）

- **Pi Roam 不用 Radius 怎么通过 Tailscale 远程访问？**
  在官方 Pi Roam 中安装 `itsaxon.tailscale` 插件，执行 `pi-roam plugin off pi.radius`，然后打开 **Global → Tailscale** 将 **自动配置 Tailscale Serve** 开关拨到开启即可。
- **为什么直接打开 `http://100.x.x.x:8799` 会报 `403 Forbidden`？**
  Pi Roam 对非本机回环 Host 强制要求 `https://` Origin 以防止 DNS Rebinding。通过 `tailscale serve` 提供私有 HTTPS 证书即可解决（本插件可一键自动配置并放行）。
- **关闭 Radius 后，为什么 AI Agent 的端口转发工具（`pi__ports__forwards__open`）会失效？**
  官方原版仅在 `pi.radius` 中内置了 `ForwardCarrier`。安装 `itsaxon.tailscale` 后会自动注册基于 Tailscale 的 `ForwardCarrier`，恢复任意端口私有 Tailscale Serve 与 `8443`/`10000` 公网 Funnel 转发。
- **开启自动配置 Tailscale Serve 会把 Pi Roam 暴露到公网吗？**
  不会。自动配置严格只使用私有 `tailscale serve`（仅限你已登录的私有 Tailnet 设备访问），绝不为 Pi Roam 主端口开启 Funnel。

---

## 本地开发与测试

```bash
# 校验插件清单、文档与结构
pi-roam plugin check .

# TypeScript 类型检查（需安装 @earendil-works/pi-roam 开发依赖）
npm run typecheck

# 运行单元测试（纯内存 Mock，不会修改本机真实 Tailscale 状态）
npm test
```

## 开源协议

[MIT](./LICENSE) © 2026 itsaxon
