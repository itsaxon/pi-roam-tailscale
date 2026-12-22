// User-facing messages for the Tailscale plugin.

import { tailscalePlugin } from "./plugin.ts";

export const messages = tailscalePlugin.messages({
	en: {
		unavailable: "Tailscale is not connected on this device.",
		noMagicDns: "Tailscale MagicDNS is not enabled for this tailnet.",
		cliMissing: "The tailscale command could not be run on this device.",
		ownPort: (port: number) => `Port ${port} is this Pi's own port and cannot be forwarded.`,
		reservedPort: (port: number) => `Port ${port} is reserved for Pi Roam's Tailscale Serve endpoint.`,
		portInUse: (port: number) => `Port ${port} is already used by another Tailscale Serve rule.`,
		funnelPorts: (port: number) =>
			`Tailscale Funnel only allows public forwarding on ports 8443 and 10000 (not ${port}). Keep it private to share inside your tailnet on any port.`,
		funnelFailed: "Could not enable Tailscale Funnel for public access (check that Funnel is enabled in your tailnet ACL).",
		serveFailed: (port: number) => `Tailscale Serve failed for port ${port}.`,
		noForward: "That port forward no longer exists.",
		tooManyForwards: (max: number) => `This device already has ${max} port forwards. Close one first.`,
	},
});
