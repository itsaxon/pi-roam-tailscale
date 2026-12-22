# Changelog

All notable changes to this plugin are documented in this file.

## [1.1.0] - 2026-12-22

### Added
- **Global → Tailscale settings screen** (`itsaxon.tailscale.settings`): live status overview of your Tailscale MagicDNS node, Pi Roam HTTPS endpoint (with one-click copy), `This device` port-forward readiness, and embedded **Sign in another device** QR code & link.
- **One-switch Auto-Serve (`autoServe`)**: toggle automatic private `tailscale serve --bg --https=<port> http://127.0.0.1:<piPort>` directly in Pi Roam Settings — zero terminal commands required, with background self-healing on startup/poll and strict protection against overwriting foreign Serve rules (never uses Funnel for Pi Roam's main endpoint).
- **Configurable HTTPS port (`servePort`)**: defaults to `443` and supports switching to any free HTTPS port (e.g. `9443`) right from the UI when `443` is already used by another service.
- **Declarative `pi.json` policy support**: configure `autoServe` and `servePort` under `kinds["itsaxon.tailscale.settings"].value` for headless servers and dotfiles.
- Expanded unit test suite covering Auto-Serve lifecycle, port migration, foreign rule protection, and background reconciliation.

## [1.0.0] - 2026-12-22

### Added
- Automatic Tailscale MagicDNS host admission in Pi Roam's HTTP router via `tailscale status --json` and `tailscale serve status --json` (supports default HTTPS port `443` and custom `tailscale serve` HTTPS ports).
- Automatic HTTPS `PublicAddresses` contribution for **Sign in another device** QR codes, **Invite links**, and **Copy link**, yielding cleanly whenever manual hosts are configured in `pi.public-address`.
- Native `ForwardCarrier` for **This device** (`pi.ports`) backed by `tailscale serve` (private HTTPS inside your tailnet on any port) and optional `tailscale funnel` (public internet access on ports `8443` and `10000`).
- Safety guards preventing port forwarding from overwriting Pi Roam's own listening port, port `443`, or any pre-existing external Tailscale Serve rules.
- English and Simplified Chinese (`zh-Hans`) user-facing error messages.
