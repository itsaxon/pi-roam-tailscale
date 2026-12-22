// Public contract of `itsaxon.tailscale`: the seeded Tailscale settings thing (`itsaxon.tailscale.settings`).

import { bool, type IdOf, int, lit, method, nul, obj, type Static, str, union, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { tailscalePlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

/** Valid TCP/HTTPS port number (`1..65535`). */
export const ServePort = int({ min: 1, max: 65535 });

/** Live Tailscale connection & Serve snapshot shown in Settings. */
export const TailscaleSnapshot = obj({
	kind: union([lit("ready"), lit("unavailable")]),
	fqdn: union([str(), nul()]),
	origin: union([str(), nul()]),
	servingPi: bool(),
	activeServePort: union([int(), nul()]),
	piPort: union([int(), nul()]),
	problem: union([str(), nul()]),
});

export type TailscaleSnapshot = Static<typeof TailscaleSnapshot>;

/**
 * The seeded Tailscale settings thing (`itsaxon.tailscale.settings`):
 * - Displays live Tailscale MagicDNS status, active Pi Roam HTTPS address, and `This device` port-forward readiness.
 * - Lets an Admin toggle automatic `tailscale serve` management and choose the HTTPS port (`443` by default).
 */
export const TailscaleSettingsKind = tailscalePlugin.thing("settings", {
	version: 1,
	seed: { name: "Tailscale", input: {} },
	input: obj({}),
	state: {
		autoServe: bool(),
		servePort: ServePort,
		snapshot: TailscaleSnapshot,
	},
	methods: {
		/** Enables or disables automatic `tailscale serve` management for Pi Roam's HTTPS endpoint. */
		setAutoServe: method(bool(), TailscaleSnapshot),
		/** Changes the HTTPS port (`1..65535`, default `443`) used by automatic `tailscale serve`. */
		setServePort: method(ServePort, TailscaleSnapshot),
		/** Re-polls Tailscale status and reconciles automatic Serve if enabled. */
		refresh: method(obj({}), TailscaleSnapshot),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["autoServe", "servePort", "snapshot"], atLeast: viewer },
		edit: { label: messages.message("tickEdit"), gives: ["read", "setAutoServe", "setServePort", "refresh"] },
	},
});

export type TailscaleSettingsId = IdOf<typeof TailscaleSettingsKind>;
export const TailscaleSettingsId = str<TailscaleSettingsId>();
