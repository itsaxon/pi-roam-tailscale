# Tailscale

Run [Pi Roam](https://pi.dev) completely over your private [Tailscale](https://tailscale.com) tailnet — no Radius account required. Automatic MagicDNS host admission, automatic HTTPS public address for device sign-in and invites, and native `tailscale serve` / `tailscale funnel` port forwarding for **This device**.

<p>
  <strong>English</strong> | <a href="./README.zh-CN.md">简体中文</a>
</p>

<p>
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg" />
  <img alt="Pi Roam Plugin" src="https://img.shields.io/badge/Pi%20Roam-v1.10%2B%20Plugin-orange.svg" />
  <img alt="Platforms" src="https://img.shields.io/badge/platforms-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey.svg" />
  <img alt="Zero Runtime Deps" src="https://img.shields.io/badge/runtime%20deps-0-brightgreen.svg" />
</p>

---

## Features

- **Zero Core Modifications**: Pure third-party Pi Roam plugin (`itsaxon.tailscale`) using only public `@earendil-works/pi-roam/v1*` APIs with **zero runtime dependencies**. Works directly on official Pi Roam without rebuilding from source.
- **Automatic HTTP Host Admission**: Polls `tailscale status --json` and `tailscale serve status --json` to detect your node's MagicDNS FQDN (and custom Serve HTTPS port if non-`443`), admitting it automatically in Pi Roam's HTTP router so requests never hit DNS-rebinding `403` errors.
- **Automatic HTTPS Public Address**: Supplies `https://<node>.<tailnet>.ts.net` for **Sign in another device** QR codes, **Invite links**, and **Copy link**. Automatically yields if you manually configure custom domains in **Public address**.
- **Native Port Forwarding (`This device`)**: Implements Pi Roam's `ForwardCarrier` via:
  - **`tailscale serve`** — private HTTPS inside your tailnet on any port (e.g. Vite `5173`, Next.js `3000`).
  - **`tailscale funnel`** — optional public internet HTTPS forwarding on Funnel-supported ports (`8443`, `10000`).
- **Safe by Default**: Never touches Pi Roam's own listening port (`8799`), port `443`, or any pre-existing external `tailscale serve` rules you already run on the same host.
- **Bilingual UI Messages**: Built-in English and Simplified Chinese (`zh-Hans`) translations for all error and status messages.

## How It Works

```mermaid
flowchart LR
    Client["Phone / Laptop (Tailnet)"] -- "HTTPS (443)" --> Serve["tailscale serve"]
    Serve -- "HTTP (127.0.0.1:8799)" --> Pi["Official Pi Roam"]
    Plugin["itsaxon.tailscale plugin"] -- "status & serve JSON" --> Serve
    Plugin -- "Admit Host + PublicAddress + Port Forwards" --> Pi
```

> **Why `tailscale serve` (HTTPS) instead of `http://100.x.x.x:8799`?**
> Pi Roam's HTTP admission layer requires non-loopback hosts to match an `https://` Origin for security (DNS rebinding & CSRF protection). `tailscale serve` terminates trusted TLS certificates automatically inside your private tailnet while keeping Pi Roam bound safely to `127.0.0.1:8799`.

---

## Screenshots

### 1. Enabled as a First-Class Pi Roam Plugin (No Radius Needed)
![Tailscale plugin enabled in Pi Roam Plugins](./assets/plugins-list.png)

### 2. Automatic MagicDNS Host Admission (Zero Manual Host Setup)
![Public address showing automatic Tailscale host admission](./assets/public-address.png)

### 3. Sign In Another Device via Tailscale HTTPS QR Code & Link
![Sign in another device modal with Tailscale HTTPS URL and QR code](./assets/sign-in-device.png)

### 4. Native Port Forwards on `This device` (Tailscale Serve & Funnel)
![Port forwards panel showing private Tailscale Serve and public Tailscale Funnel forwards](./assets/port-forwards.png)

---

## Prerequisites

1. **Official Pi Roam** (`v1.10.0+`) installed and running on your host.
2. **Tailscale** installed, signed in, and connected on the same host (and on any phone/laptop you want to access Pi Roam from).
3. In the [Tailscale Admin Console](https://login.tailscale.com/admin/dns):
   - Enable **MagicDNS**
   - Enable **HTTPS Certificates**

---

## Quick Start (3 Steps on Official Pi Roam)

No source code compilation is required. Pi Roam loads and compiles TypeScript plugins directly at runtime.

### Step 1: Install the Plugin

Choose **Method A** (macOS / Linux) or **Method B** (works on macOS, Linux, and unpatched Windows Alpha):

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

Then open **Settings → Plugins** in Pi Roam and click **Apply** (or run `pi-roam restart`).

> **Why Method B on Windows Alpha?**
> Current official Windows Alpha builds create a directory symlink when staging `pi-roam plugin install` sources, which can fail with `EPERM` unless Developer Mode or Administrator privileges are enabled. Placing the plugin directly in `$HOME\.config\pi\plugins\` avoids symlinks completely and works out of the box on unpatched official Windows builds.

### Step 2: Disable the Built-In Radius Plugin

```bash
pi-roam plugin off pi.radius
```

Or toggle **Radius** off in **Settings → Plugins**.

### Step 3: Expose Pi Roam Privately via `tailscale serve`

Run on the machine hosting Pi Roam (replace `8799` if you configured a custom port):

```bash
tailscale serve --bg --https=443 http://127.0.0.1:8799
```

Verify the active route:

```bash
tailscale serve status
```

Now open `https://<your-node>.<your-tailnet>.ts.net/` from any device on your tailnet!

> [!WARNING]
> **Never run `tailscale funnel` on Pi Roam's main port (`443` / `8799`).**
> `tailscale serve` keeps Pi Roam strictly private inside your authenticated tailnet. `tailscale funnel` exposes endpoints to the public internet and should only ever be used intentionally on preview ports (`8443` / `10000`).

#### Using a Custom HTTPS Port (if `443` is already in use)

If another service on your host already uses Tailscale Serve port `443`, pick any free HTTPS port (e.g. `9443`):

```bash
tailscale serve --bg --https=9443 http://127.0.0.1:8799
```

The plugin automatically detects the non-`443` port from `tailscale serve status --json` and advertises `https://<your-node>.<your-tailnet>.ts.net:9443`.

---

## Port Forwarding Rules & Safety Guards

When you open a port forward on **This device** (from **Global → Agent tools → Port forwards** or via an agent tool):

| Mode | Underlying Command | Allowed Ports | Visibility |
| --- | --- | --- | --- |
| **Private (default)** | `tailscale serve --bg --https=<port> http://127.0.0.1:<port>` | Any free port | Your private Tailnet only (HTTPS) |
| **Public** | `tailscale funnel --bg --https=<port> http://127.0.0.1:<port>` | `8443`, `10000` | Public Internet (HTTPS, requires Funnel ACL) |

Built-in protections:
- Refuses to forward Pi Roam's own listening port (e.g. `8799`).
- Refuses to overwrite port `443` or Pi Roam's detected Serve port.
- Refuses to overwrite any pre-existing `tailscale serve` rule that was not created by this plugin.
- Serializes all `tailscale` CLI writes so concurrent requests never race.

---

## Replacing Other Radius Features (Optional)

Once `pi.radius` is turned off, here is how to cover the remaining features on official Pi Roam:

- **Local Folder Backup**: Add a `kinds["pi.backup.backup"]` block to your `pi.json` (see [`examples/pi.json.example`](./examples/pi.json.example)). You can sync that local backup folder with Syncthing, OneDrive, iCloud, or `restic`.
- **SSH Hosts**: Works natively on macOS & Linux in official Pi Roam (connect over Tailscale IPs or MagicDNS hostnames). *(Note: SSH hosts on Windows are still tracked upstream under `ERNDL-1059`.)*
- **Custom Domain Override**: If you prefer your own reverse proxy domain, add it under **Global → Public address** — this plugin detects manual hosts and automatically yields `PublicAddresses` without conflict.

See [`examples/pi.json.example`](./examples/pi.json.example) for a complete declarative `pi.json` reference.

---

## Updating & Uninstalling

### Update
- **Installed via Method A (`plugin install`)**:
  ```bash
  pi-roam plugin update
  ```
- **Installed via Method B (`~/.config/pi/plugins/`)**:
  ```bash
  git -C ~/.config/pi/plugins/pi-roam-tailscale pull
  pi-roam apply
  ```

### Uninstall
```bash
# Remove plugin (Method A)
pi-roam plugin remove git:github.com/itsaxon/pi-roam-tailscale

# Or delete folder (Method B), then run `pi-roam apply`

# Remove the Tailscale Serve proxy rule
tailscale serve --https=443 off
```

---

## Troubleshooting

- **`403 Forbidden` when opening the `.ts.net` URL**:
  1. Ensure `itsaxon.tailscale` is enabled in `pi-roam plugin list`.
  2. Check `tailscale status --json` reports `"BackendState": "Running"` and a non-empty `Self.DNSName`.
  3. Confirm you are visiting `https://...` (via `tailscale serve`), not plain `http://`.
- **"The tailscale command could not be run on this device"**:
  Make sure the `tailscale` CLI is on the `PATH` of the process launching `pi-roam` (on macOS, install the CLI wrapper or ensure `/Applications/Tailscale.app/Contents/MacOS/Tailscale` is linked as `tailscale`).
- **Tailscale Funnel fails when toggling a forward to Public**:
  Verify Funnel is enabled in your tailnet ACL policy and that the port is `8443` or `10000`.
- **Windows Alpha `EPERM: operation not permitted, symlink`**:
  Use **Method B** (`git clone` into `$HOME\.config\pi\plugins\pi-roam-tailscale`) instead of `pi-roam plugin install`.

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
