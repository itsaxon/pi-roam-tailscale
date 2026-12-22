# Tailscale（Pi Roam 插件）

让 [Pi Roam](https://pi.dev) 完全运行在你私有的 [Tailscale](https://tailscale.com) Tailnet 上，**彻底脱离 Radius 账号**。支持自动放行 MagicDNS 域名、自动提供 HTTPS 公网入口（扫码登录其他设备 / 邀请链接 / 复制链接），以及基于 `tailscale serve` / `tailscale funnel` 的本机端口转发。

<p>
  <a href="./README.md">English</a> | <strong>简体中文</strong>
</p>

<p>
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg" />
  <img alt="Pi Roam Plugin" src="https://img.shields.io/badge/Pi%20Roam-v1.10%2B%20Plugin-orange.svg" />
  <img alt="Platforms" src="https://img.shields.io/badge/platforms-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey.svg" />
  <img alt="Zero Runtime Deps" src="https://img.shields.io/badge/runtime%20deps-0-brightgreen.svg" />
</p>

---

## 核心特性

- **无需修改官方源码**：纯第三方 Pi Roam 插件（`itsaxon.tailscale`），仅依赖公开的 `@earendil-works/pi-roam/v1*` 接口，**零第三方运行时依赖**。装完官方原版 Pi Roam 后直接加载即可使用。
- **自动 HTTP Host 放行**：自动轮询 `tailscale status --json` 与 `tailscale serve status --json`，识别当前设备的 MagicDNS 域名（及自定义的 Serve HTTPS 端口），自动注册到 Pi Roam HTTP 路由白名单，免去手动配置，不再报 `403`。
- **自动 HTTPS 公共入口**：自动向 Pi Roam 提供 `https://<设备名>.<tailnet>.ts.net`，使**扫码登录其他设备**、**邀请链接**、**复制链接**无需 Radius 即可正常工作；若你在 **Public address** 里手动配置了自定义域名，插件会自动让权，互不冲突。
- **本机端口转发（`This device`）**：原生实现 Pi Roam `ForwardCarrier`：
  - **`tailscale serve`（默认私有）**：支持任意端口，仅在你的私有 Tailnet 内通过 HTTPS 访问（如 Vite `5173`、Next.js `3000`）。
  - **`tailscale funnel`（可选公网）**：支持在 Tailscale Funnel 允许的端口（`8443`、`10000`）一键对外公开 HTTPS 预览。
- **多重安全防误操作**：自动保护 Pi Roam 自身端口（`8799`）、`443` 端口以及本机已存在的其他外部 `tailscale serve` 规则，绝不覆盖你原有的服务。
- **中英双语提示**：内置英文与简体中文（`zh-Hans`）界面错误提示。

## 工作原理

```mermaid
flowchart LR
    Client["手机 / 电脑（Tailnet 内）"] -- "HTTPS (443)" --> Serve["tailscale serve"]
    Serve -- "HTTP (127.0.0.1:8799)" --> Pi["官方 Pi Roam"]
    Plugin["itsaxon.tailscale 插件"] -- "读取状态 & 管理转发" --> Serve
    Plugin -- "自动放行 Host + 公共入口 + 端口转发" --> Pi
```

> **为什么必须通过 `tailscale serve`（HTTPS）访问，而不是直接打开 `http://100.x.x.x:8799`？**
> Pi Roam 底层路由出于安全校验（防 DNS Rebinding 与 CSRF），要求所有非本机回环（non-loopback）的请求必须匹配 `https://` Origin。使用 `tailscale serve` 可以自动签发可信 HTTPS 证书且仅限 Tailnet 私有访问，同时让 Pi Roam 安全地仅监听 `127.0.0.1:8799`。

---

## 效果截图

### 1. 作为独立插件在官方 Pi Roam 中启用（无需 Radius）
![在 Pi Roam 插件列表中启用 Tailscale 插件](./assets/plugins-list.png)

### 2. 自动放行 Tailscale MagicDNS 域名（零手动配置）
![Public address 页面自动显示 Tailscale 放行的域名](./assets/public-address.png)

### 3. 通过 Tailscale HTTPS 扫码登录其他设备 / 复制链接
![扫码登录其他设备弹窗自动生成 Tailscale HTTPS 链接与二维码](./assets/sign-in-device.png)

### 4. 本机端口转发（私有 Tailscale Serve & 公网 Tailscale Funnel）
![Port forwards 页面同时展示私有 5173 转发与公网 8443 Funnel 转发](./assets/port-forwards.png)

---

## 前置条件

1. 已安装并运行**官方 Pi Roam**（`v1.10.0+`）。
2. 在同一台主机（以及需要远程访问的手机/电脑）上已安装并登录 **Tailscale**。
3. 在 [Tailscale 管理控制台（DNS 设置）](https://login.tailscale.com/admin/dns) 中确认开启：
   - **MagicDNS**
   - **HTTPS Certificates**

---

## 快速开始（官方原版 Pi Roam，仅需 3 步）

无需拉取 Pi Roam 源码或手动编译，Pi Roam 会在运行时自动加载并编译 TypeScript 插件。

### 第 1 步：安装本插件

根据你的系统任选 **方式 A** 或 **方式 B**：

#### 方式 A：直接从 GitHub 一行安装（推荐 macOS / Linux）

```bash
pi-roam plugin install git:github.com/itsaxon/pi-roam-tailscale
```

也可以在网页端操作：打开 **Settings → Plugins → Add plugin**，输入 `git:github.com/itsaxon/pi-roam-tailscale` 并确认安装。

#### 方式 B：克隆到 Pi Roam 插件目录（全平台通用，强烈推荐 Windows Alpha 用户）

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

放进去后，打开 Pi Roam 网页 **Settings → Plugins** 点一下 **Apply**（或执行 `pi-roam restart`）即可生效。

> **为什么 Windows Alpha 推荐方式 B？**
> 官方 Windows Alpha 版本目前在使用 `pi-roam plugin install` 暂存插件时会创建目录符号链接（symlink），非管理员/未开开发者模式会报 `EPERM`。而直接克隆到 `$HOME\.config\pi\plugins\` 完全不走符号链接，**未修改的官方原版 Windows Pi Roam 也能零门槛直接加载**。

### 第 2 步：关闭内置的 Radius 插件

```bash
pi-roam plugin off pi.radius
```

或者直接在网页 **Settings → Plugins** 中将 **Radius** 开关关闭。

### 第 3 步：使用 `tailscale serve` 反代本地 Pi Roam

在运行 Pi Roam 的主机上执行（如果你修改了 Pi Roam 监听端口，把 `8799` 替换为你的实际端口）：

```bash
tailscale serve --bg --https=443 http://127.0.0.1:8799
```

检查规则是否生效：

```bash
tailscale serve status
```

现在，在同一 Tailnet 下的任何手机或电脑浏览器中打开 `https://<你的设备名>.<你的tailnet>.ts.net/` 即可直接访问！

> [!WARNING]
> **切勿对 Pi Roam 主入口端口（`443` / `8799`）开启 `tailscale funnel`！**
> `tailscale serve` 仅限你已登录的私有 Tailnet 内访问；`tailscale funnel` 会把端口直接暴露到公网，只应用于有明确对外预览需求的端口（`8443` / `10000`）。

#### 如果 443 端口已被其他服务占用

可以改用其他任意空闲 HTTPS 端口（例如 `9443`）：

```bash
tailscale serve --bg --https=9443 http://127.0.0.1:8799
```

本插件会自动从 `tailscale serve status --json` 检测到自定义端口，并自动放行与提供 `https://<你的设备名>.<你的tailnet>.ts.net:9443`。

---

## 端口转发说明与安全保护

在 Pi Roam 中进入 **Global → Agent tools → Port forwards**（或让 Agent 调用端口转发工具）即可管理本机端口转发：

| 模式 | 底层命令 | 允许端口 | 可见范围 |
| --- | --- | --- | --- |
| **私有（默认）** | `tailscale serve --bg --https=<port> http://127.0.0.1:<port>` | 任意空闲端口 | 仅限你的私有 Tailnet（HTTPS） |
| **公网（Public）** | `tailscale funnel --bg --https=<port> http://127.0.0.1:<port>` | `8443`、`10000` | 公网 HTTPS（需 Tailnet ACL 开启 Funnel） |

内置保护机制：
- 禁止转发 Pi Roam 自身端口（如 `8799`）。
- 禁止覆盖 `443` 端口及 Pi Roam 正在使用的 Serve 入口端口。
- 禁止覆盖本机原本已存在的其他外部 `tailscale serve` 规则。
- 串行化 CLI 写入队列，避免并发开关端口导致规则竞争冲突。

---

## 脱离 Radius 后的其余配套方案（可选）

关闭 `pi.radius` 后，其余依赖 Radius 的功能在官方原版 Pi Roam 下也可平滑替代：

- **本地目录备份**：在 `pi.json` 中配置 `kinds["pi.backup.backup"]` 开启本地目录自动备份（完整示例见 [`examples/pi.json.example`](./examples/pi.json.example)），再配合 Syncthing、OneDrive、iCloud 或 `restic` 同步到异地。
- **SSH Hosts（远程机器）**：macOS 与 Linux 官方原版 Pi Roam 已原生支持，直接填写 Tailscale IP 或 MagicDNS 域名即可连接。*（注：Windows 原生 SSH Hosts 仍在上游官方 `ERNDL-1059` 开发计划中。）*
- **自定义反向代理域名**：如果你有自己的公网域名，只需在 **Global → Public address** 中手动添加，本插件会自动让出 `PublicAddresses`，不会冲突。

完整 `pi.json` 配置参考请见 [`examples/pi.json.example`](./examples/pi.json.example)。

---

## 更新与卸载

### 更新插件
- **通过方式 A（`plugin install`）安装**：
  ```bash
  pi-roam plugin update
  ```
- **通过方式 B（`~/.config/pi/plugins/`）安装**：
  ```bash
  git -C ~/.config/pi/plugins/pi-roam-tailscale pull
  pi-roam apply
  ```

### 卸载插件
```bash
# 卸载插件（方式 A）
pi-roam plugin remove git:github.com/itsaxon/pi-roam-tailscale

# 若使用方式 B，直接删除 ~/.config/pi/plugins/pi-roam-tailscale 目录后执行 `pi-roam apply`

# 移除 Tailscale Serve 代理规则
tailscale serve --https=443 off
```

---

## 常见问题排查

- **打开 `.ts.net` 地址报 `403 Forbidden`**：
  1. 执行 `pi-roam plugin list` 确认 `itsaxon.tailscale` 已开启。
  2. 执行 `tailscale status --json` 确认 `"BackendState": "Running"` 且 `Self.DNSName` 不为空（需在后台开启 MagicDNS）。
  3. 确认访问的是 `https://`（走 `tailscale serve`），而非明文 `http://`。
- **提示「此设备上无法运行 tailscale 命令」**：
  确认 `tailscale` 可执行文件在启动 `pi-roam` 进程的 `PATH` 环境变量中（macOS App Store / 独立版用户请确保命令行 `tailscale` 已正确链接）。
- **端口转发切换为公网（Public）失败**：
  检查端口是否为 `8443` 或 `10000`，并在 Tailscale ACL 中确认已为该节点启用 Funnel 权限。
- **Windows Alpha 执行 `pi-roam plugin install` 报 `EPERM: symlink`**：
  改用上文 **方式 B**（克隆到 `$HOME\.config\pi\plugins\pi-roam-tailscale`）即可绕过符号链接问题。

---

## 本地开发与测试

```bash
# 使用官方工具校验插件清单、文档与结构
pi-roam plugin check .

# TypeScript 类型检查（需安装 @earendil-works/pi-roam 开发依赖）
npm run typecheck

# 运行单元测试（纯内存 Mock，不会修改本机真实 Tailscale 配置）
npm test
```

## 开源协议

[MIT](./LICENSE) © 2026 itsaxon
