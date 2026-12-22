# Tailscale

Run [Pi Roam](https://pi.dev) ([`earendil-works/pi`](https://github.com/earendil-works/pi)) 100% over your private [Tailscale](https://tailscale.com) tailnet without Radius — restoring **AI agent & `This device` port forwarding (`ForwardCarrier`)**, adding **one-switch automatic HTTPS `tailscale serve`**, and automating MagicDNS host admission & device sign-in QR links.

<p>
  <strong>English</strong> | <a href="./README.zh-CN.md">简体中文</a> | <a href="https://itsaxon.github.io/pi-roam-tailscale/">Docs Site</a> | <a href="./llms.txt">llms.txt</a>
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

## Why Use This Plugin? (Self-Hosting Pi Roam Without Radius)

> *"Can't I already reach Pi Roam over Tailscale by running `tailscale serve` manually and pasting my `.ts.net` domain into **Global → Public address**?"*

**For basic Web UI access, yes — but turning off Radius breaks Port Forwards (`pi.ports`) completely.**

In official Pi Roam, `This device` port forwarding is only carried by the `pi.radius` plugin (`pi.ports.carriers`). Without Radius, neither you nor your AI agents can call `pi__ports__forwards__open({ port: 5173 })` to turn a local dev server into a clickable HTTPS preview card on your phone.

| Capability (with `pi.radius` turned off) | Manual `tailscale serve` + `Public address` | With `itsaxon.tailscale` |
| --- | --- | --- |
| **AI Agent port forwarding (`pi__ports__forwards__*`)** | ❌ **Unavailable** (requires Radius carrier) | ✅ **Works natively** via `tailscale serve` & `funnel` |
| **`This device` Port Forwards panel (`pi.ports`)** | ❌ **Unavailable** without Radius | ✅ **Private HTTPS on any port** + optional public Funnel (`8443`/`10000`) |
| Expose Pi Roam over private Tailscale HTTPS | Manual `tailscale serve` CLI + manual host entry | ✅ **One switch in `Global → Tailscale`** (zero CLI commands) |
| Custom HTTPS port (e.g. `9443` when `443` is busy) | Edit CLI + update `Public address` manually | ✅ **Change in UI** — migrates Serve rule & updates host admission automatically |
| Self-healing after reboot / Tailscale Serve reset | ❌ Manual | ✅ **Automatic background reconciliation** + `pi.json` policy support |
| Protection against overwriting other Serve rules | ❌ Easy to clobber by mistake | ✅ **Built-in guards** protect Pi's port, `443`, and external Serve rules |

---

## Screenshots

### 1. Native `Global → Tailscale` Settings & One-Switch Auto-Serve
Flip **Auto-configure Tailscale Serve** ON to automatically configure and maintain `tailscale serve --bg --https=443 http://127.0.0.1:<piPort>` — complete with live MagicDNS status, HTTPS copy button, custom port selector, and **Sign in another device** on the same screen:

![Global Tailscale settings panel with Auto-Serve enabled](./assets/tailscale-settings.png)

### 2. AI Agent & `This device` Port Forwards Without Radius
Agents and owners can open private Tailnet HTTPS forwards on any port (e.g. Vite `:5173`) or public Tailscale Funnel previews on `8443` / `10000`:

![Port forwards panel showing private Tailscale Serve and public Tailscale Funnel forwards](./assets/port-forwards.png)

### 3. Sign In Another Device via Tailscale HTTPS QR Code & Link
Scan directly from your phone on the same tailnet — no Radius relay involved:

![Sign in another device modal with Tailscale HTTPS URL and QR code](./assets/sign-in-device.png)

<details>
<summary>More screenshots: Plugins list & automatic Public address admission</summary>

#### Enabled as a First-Class Pi Roam Plugin
![Tailscale plugin enabled in Pi Roam Plugins](./assets/plugins-list.png)

#### Automatic MagicDNS Host Admission in `Public address`
![Public address showing automatic Tailscale host admission](./assets/public-address.png)

</details>

---

## How It Works

```mermaid
flowchart LR
    Client["Phone / Laptop (Tailnet)"] -- "HTTPS (:443 or custom)" --> Serve["tailscale serve"]
    Client -- "HTTPS (:5173 / :8443)" --> DevServe["tailscale serve / funnel"]
    Serve -- "HTTP (127.0.0.1:8799)" --> Pi["Official Pi Roam"]
    DevServe -- "HTTP (127.0.0.1:5173)" --> App["Local Dev Server"]
    Plugin["itsaxon.tailscale plugin"] -- "Auto-Serve + ForwardCarrier" --> Serve
    Plugin -- "status & serve JSON" --> DevServe
    Plugin -- "Http Hosts + PublicAddresses + pi.ports Carrier" --> Pi
```

- **Zero Core Modifications**: Pure third-party Pi Roam plugin using only public `@earendil-works/pi-roam/v1*` APIs and **zero runtime npm dependencies**. Works directly on official Pi Roam without rebuilding from source.
- **Why `tailscale serve` (HTTPS) instead of `http://100.x.x.x:8799`?** Pi Roam's HTTP admission layer requires non-loopback hosts to match an `https://` Origin (DNS rebinding & CSRF protection). `tailscale serve` terminates trusted TLS certificates automatically inside your private tailnet while keeping Pi Roam bound safely to `127.0.0.1`.

---

## Prerequisites

1. **Official Pi Roam** (`v1.10.0+`) installed on your host.
2. **Tailscale** installed, signed in, and connected on the same host (and on any phone/laptop you want to access Pi Roam from).
3. In the [Tailscale Admin Console](https://login.tailscale.com/admin/dns):
   - Enable **MagicDNS**
   - Enable **HTTPS Certificates**

---

## Install on Official Pi Roam (macOS, Linux & Windows — Zero Tailscale CLI Commands!)

### Step 1: Install the Plugin

#### Method A: Install directly from GitHub (macOS / Linux)

```bash
pi-roam plugin install git:github.com/itsaxon/pi-roam-tailscale
```

Or install from the Web UI: open **Settings → Plugins → Add plugin**, enter `git:github.com/itsaxon/pi-roam-tailscale`, and confirm.

#### Method B: Clone into Pi Roam's Plugins Folder (All Platforms — Recommended for Windows Alpha)

**macOS / Linux:**
```bash
mkdir -p ~/.config/pi/plugins
git clone https://github.com/itsaxon/pi-roam-tailscale.git ~/.config/pi/plugins/pi-roam-tailscale
```

**Windows (PowerShell):**
```powershell
New-Item -ItemType Directory -Force "$HOME\.config\pi\plugins" | Out-Null
git clone https://github.com/itsaxon/pi-roam-tailscale.git "$HOME\.config\pi\plugins\pi-roam-tailscale"
```

Then open **Settings → Plugins** in Pi Roam and click **Apply** (or run `pi-roam apply`).

> **Why Method B on Windows Alpha?**
> Current official Windows Alpha builds hit non-admin symlink (`EPERM`) and `spawn npm ENOENT` issues during `pi-roam plugin install`. Placing the plugin directly in `$HOME\.config\pi\plugins\` avoids both issues completely and works out of the box on unpatched official Windows builds.

### Step 2: Disable the Built-In Radius Plugin

```bash
pi-roam plugin off pi.radius
```

Or toggle **Radius** off in **Settings → Plugins**.

### Step 3: Flip ONE Switch in `Global → Tailscale`

1. Open **Global → Tailscale** in Pi Roam's left sidebar (click **Show all things** under Global if hidden).
2. Turn **Auto-configure Tailscale Serve** **ON**.
   - If port `443` is already used by another service on your machine, enter another free port (e.g. `9443`) in **HTTPS port**, click **Save**, then turn the switch **ON**.
3. Click **Sign in another device** right below on the same page and scan the QR code on your phone!

*(Prefer managing Tailscale Serve yourself? Leave the switch OFF and run `tailscale serve --bg --https=443 http://127.0.0.1:8799` manually — the plugin still auto-detects your Serve rule, admits the host, supplies the HTTPS public address, and powers Port Forwards.)*

> [!WARNING]
> **Never expose Pi Roam's main port (`443` / `8799`) via `tailscale funnel`.**
> Auto-Serve strictly uses private `tailscale serve` (authenticated tailnet only) and **never** enables Funnel for Pi Roam itself. Funnel should only be enabled intentionally on preview ports (`8443` / `10000`) inside **Port forwards**.

---

## Declarative `pi.json` Configuration (Headless Servers & Dotfiles)

`itsaxon.tailscale.settings` supports Pi Roam's `policy.value` configuration files, so you can enable Auto-Serve declaratively in `pi.json` without clicking the UI:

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

See [`examples/pi.json.example`](./examples/pi.json.example) for a full example including local folder backups.

---

## How AI Agent Port Forwarding Works Over Tailscale

When you or an AI agent opens a port forward on **This device** (`Global → Agent tools → Port forwards` or `pi__ports__forwards__open({ port: 5173 })`):

| Mode | Underlying Command | Allowed Ports | Visibility |
| --- | --- | --- | --- |
| **Private (default)** | `tailscale serve --bg --https=<port> http://127.0.0.1:<port>` | Any free port | Your private Tailnet only (HTTPS) |
| **Public** | `tailscale funnel --bg --https=<port> http://127.0.0.1:<port>` | `8443`, `10000` | Public Internet (HTTPS, requires Funnel ACL) |

Built-in protections:
- Refuses to forward or serve on Pi Roam's own loopback port (e.g. `8799`).
- Refuses to overwrite port `443` or Pi Roam's active/configured Serve port.
- Refuses to overwrite or close any external `tailscale serve` rule pointing to another local app.
- Serializes all `tailscale` CLI mutations so concurrent calls never race.

---

## Replacing Other Radius Features (Optional)

- **Local Folder Backup**: Configure `kinds["pi.backup.backup"]` in `pi.json` (see [`examples/pi.json.example`](./examples/pi.json.example)) and sync the folder with Syncthing, OneDrive, iCloud, or `restic`.
- **SSH Hosts**: Supported natively on macOS & Linux in official Pi Roam using Tailscale IPs or MagicDNS hostnames. *(SSH hosts on Windows are tracked upstream under `ERNDL-1059`.)*
- **Custom Domain Override**: If you manually add a custom domain in **Global → Public address**, this plugin automatically yields `PublicAddresses` without conflict.

---

## Updating & Uninstalling

### Update
- **Method A (`plugin install`)**: `pi-roam plugin update`
- **Method B (`~/.config/pi/plugins/`)**:
  ```bash
  git -C ~/.config/pi/plugins/pi-roam-tailscale pull
  pi-roam apply
  ```

### Uninstall
1. Turn **Auto-configure Tailscale Serve** **OFF** in **Global → Tailscale** (this cleanly removes Pi Roam's managed `tailscale serve` rule without touching your other apps).
2. Remove the plugin: `pi-roam plugin remove git:github.com/itsaxon/pi-roam-tailscale` (Method A) or delete `~/.config/pi/plugins/pi-roam-tailscale` and run `pi-roam apply` (Method B).

---

## Troubleshooting

- **`403 Forbidden` when opening the `.ts.net` URL**:
  1. Confirm `itsaxon.tailscale` is enabled in `pi-roam plugin list`.
  2. Open **Global → Tailscale** and click **Check now** — verify your node FQDN and HTTPS address show as active.
  3. Confirm you are opening `https://...`, not plain `http://`.
- **"The tailscale command could not be run on this device"**:
  Ensure `tailscale` is on the `PATH` of the process running `pi-roam` (on macOS, ensure the CLI wrapper is linked in `/usr/local/bin/tailscale` or `/opt/homebrew/bin/tailscale`).
- **"Port 443 is already used by another Tailscale Serve rule"**:
  Another app on your host already uses `:443`. In **Global → Tailscale**, set **HTTPS port** to another port (such as `9443`), click **Save**, then enable **Auto-configure Tailscale Serve**.
- **Funnel fails when toggling a forward to Public**:
  Verify Funnel is enabled in your tailnet ACL policy and the port is `8443` or `10000`.

---

## Official Pi Roam APIs & Ecosystem Links

This plugin is a standalone community extension built strictly on official `@earendil-works/pi-roam/v1*` extension points — it can also serve as a clean reference implementation for building custom Pi Roam network carriers:

| Official Pi Roam Extension Point | Role in `itsaxon.tailscale` |
| --- | --- |
| `ForwardCarriers` (`@earendil-works/pi-roam/v1/server/ports`) | Powers `pi.ports` (`This device`) & AI agent `pi__ports__forwards__*` tools via `tailscale serve` / `tailscale funnel` |
| `Http` (`@earendil-works/pi-roam/v1/server`) | Automatically admits your Tailscale MagicDNS FQDN (and custom Serve port) in Pi Roam's HTTP router |
| `PublicAddresses` (`@earendil-works/pi-roam/v1/server`) | Supplies `https://<node>.<tailnet>.ts.net` for **Sign in another device**, invite links, and **Copy link** |
| `thingServer` + `policy.value` (`@earendil-works/pi-roam/v1/server`) | Seeds `Global → Tailscale` (`itsaxon.tailscale.settings`) with reactive live status and declarative `pi.json` support |
| `thingPage` + `Translations` (`@earendil-works/pi-roam/v1/web`) | Native dark/light Settings UI with built-in English & Simplified Chinese (`zh-Hans`) messages |

### Related Official Projects & Docs
- **Plugin Docs Site & AI Index**: [itsaxon.github.io/pi-roam-tailscale](https://itsaxon.github.io/pi-roam-tailscale/) · [`llms.txt`](./llms.txt)
- **Official Pi & Pi Roam Monorepo**: [`earendil-works/pi`](https://github.com/earendil-works/pi) (`apps/roam` — server, built-in plugins, and `/v1` plugin SDK)
- **Pi Official Website & Documentation**: [pi.dev](https://pi.dev)
- **Pi Community Discord**: [Join Discord](https://discord.com/invite/3cU7Bz4UPx)
- **Tailscale Documentation**: [Tailscale Serve](https://tailscale.com/kb/1312/serve) · [Tailscale Funnel](https://tailscale.com/kb/1223/funnel) · [MagicDNS](https://tailscale.com/kb/1081/magicdns)
- **Questions & Feedback for this Plugin**: [GitHub Discussions](https://github.com/itsaxon/pi-roam-tailscale/discussions) · [Issues](https://github.com/itsaxon/pi-roam-tailscale/issues)

---

## FAQ

- **How do I run Pi Roam over Tailscale without a Radius account?**
  Install `itsaxon.tailscale` on official Pi Roam, run `pi-roam plugin off pi.radius`, then open **Global → Tailscale** and flip **Auto-configure Tailscale Serve** ON.
- **Why does accessing `http://100.x.x.x:8799` return `403 Forbidden`?**
  Pi Roam requires non-loopback hosts to match a trusted `https://` Origin for DNS rebinding protection. Use private HTTPS via `tailscale serve` (configured and admitted automatically by this plugin).
- **Why do AI agent port forwards (`pi__ports__forwards__open`) fail when Radius is off?**
  Official Pi Roam only ships a `ForwardCarrier` inside `pi.radius`. Installing `itsaxon.tailscale` registers a native Tailscale `ForwardCarrier` so both AI agents and the **Port forwards** panel work over private Tailscale Serve (any port) and optional public Funnel (`8443`, `10000`).
- **Does Auto-Serve expose Pi Roam to the public internet?**
  No. Auto-Serve strictly uses private `tailscale serve` inside your authenticated tailnet and never enables `tailscale funnel` for Pi Roam's main port.

---

## Development & Testing

```bash
# Validate plugin manifest, docs, and structure
pi-roam plugin check .

# Type-check (requires @earendil-works/pi-roam installed as devDependency)
npm run typecheck

# Run unit tests (mocked Tailscale runner — never mutates host Tailscale state)
npm test
```

## License

[MIT](./LICENSE) © 2026 itsaxon
