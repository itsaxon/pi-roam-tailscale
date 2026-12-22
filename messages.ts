// User-facing messages for the Tailscale plugin (English base; Simplified Chinese in `web.tsx`).

import { tailscalePlugin } from "./plugin.ts";

export const messages = tailscalePlugin.messages({
	en: {
		kindTitle: "Tailscale",
		tickRead: "See Tailscale status and settings",
		tickEdit: "Change Tailscale Serve settings",
		help: "Replaces Radius networking with your private Tailscale tailnet: provides a ForwardCarrier so AI agents and Port forwards work on This device, admits your MagicDNS host automatically, and can manage Pi Roam's HTTPS Tailscale Serve rule with one switch.",
		statusHeading: "Status",
		nodeLabel: "Tailscale node",
		nodeUnavailable: "Not connected",
		refresh: "Check now",
		endpointLabel: "Pi Roam HTTPS address",
		endpointNotServed: "Not exposed via Tailscale Serve yet",
		endpointActive: (port: number) => `Active via Tailscale Serve (HTTPS port ${port})`,
		endpointManualNote: "Detected an existing Tailscale Serve rule for this Pi.",
		endpointAutoNote: "Managed automatically by this plugin (private to your tailnet).",
		endpointOffNote: "Turn on Auto-configure Tailscale Serve below, or run tailscale serve manually.",
		portsLabel: "Port forwards (This device)",
		portsReady: "Ready · Private Tailscale Serve (any port) & optional Funnel (8443, 10000)",
		portsUnavailable: "Unavailable until Tailscale is connected with MagicDNS enabled",
		autoServeHeading: "Automatic HTTPS Serve",
		autoServeLabel: "Auto-configure Tailscale Serve",
		autoServeDescription: (servePort: number, piPort: number) =>
			`Automatically run and maintain tailscale serve --bg --https=${servePort} http://127.0.0.1:${piPort} (private to your tailnet; never uses Funnel).`,
		autoServeDescriptionNoPort:
			"Automatically configure and maintain a private tailscale serve HTTPS endpoint for this Pi (never uses Funnel).",
		servePortLabel: "HTTPS port",
		servePortPlaceholder: "443",
		servePortSave: "Save",
		servePortNote:
			"Port 443 serves Pi Roam at https://<node>.ts.net. Pick another port (such as 9443) if 443 is already used by another service.",
		invalidServePort: "Enter a port number between 1 and 65535.",
		signInHeading: "Sign in from another device",
		unavailable: "Tailscale is not connected on this device.",
		noMagicDns: "Tailscale MagicDNS is not enabled for this tailnet.",
		cliMissing: "The tailscale command could not be run on this device.",
		piPortUnknown: "Pi Roam's local listening port is not ready yet. Try again in a moment.",
		ownPort: (port: number) => `Port ${port} is this Pi's own port and cannot be forwarded.`,
		ownServePort: (port: number) => `Port ${port} is this Pi's own loopback port and cannot be used as the HTTPS Serve port.`,
		reservedPort: (port: number) => `Port ${port} is reserved for Pi Roam's Tailscale Serve endpoint.`,
		portInUse: (port: number) => `Port ${port} is already used by another Tailscale Serve rule.`,
		funnelPorts: (port: number) =>
			`Tailscale Funnel only allows public forwarding on ports 8443 and 10000 (not ${port}). Keep it private to share inside your tailnet on any port.`,
		funnelFailed: "Could not enable Tailscale Funnel for public access (check that Funnel is enabled in your tailnet ACL).",
		serveFailed: (port: number) => `Tailscale Serve failed for port ${port}.`,
		noForward: "That port forward no longer exists.",
		tooManyForwards: (max: number) => `This device already has ${max} port forwards. Close one first.`,
		policyFailed: "Could not apply the Tailscale setting from pi.json.",
	},
});
