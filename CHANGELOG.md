# Changelog

All notable changes to this plugin are documented in this file.

## [1.0.0] - 2026-12-22

### Added
- Automatic Tailscale MagicDNS host admission in Pi Roam's HTTP router via `tailscale status --json` and `tailscale serve status --json` (supports default HTTPS port `443` and custom `tailscale serve` HTTPS ports).
- Automatic HTTPS `PublicAddresses` contribution for **Sign in another device** QR codes, **Invite links**, and **Copy link**, yielding cleanly whenever manual hosts are configured in `pi.public-address`.
- Native `ForwardCarrier` for **This device** (`pi.ports`) backed by `tailscale serve` (private HTTPS inside your tailnet on any port) and optional `tailscale funnel` (public internet access on ports `8443` and `10000`).
- Safety guards preventing port forwarding from overwriting Pi Roam's own listening port, port `443`, or any pre-existing external Tailscale Serve rules.
- English and Simplified Chinese (`zh-Hans`) user-facing error messages.
