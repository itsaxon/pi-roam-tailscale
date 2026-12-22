// ForwardCarrier implementation for This device backed by `tailscale serve` / `tailscale funnel`.
// Protects Pi Roam's own port, port 443, configured Auto-Serve port, and any pre-existing external Tailscale Serve rule.

import { invalid, type Reference, type Watchable } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { Forward, MachineForwards } from "@earendil-works/pi-roam/v1/ports";
import type { ForwardCarrier } from "@earendil-works/pi-roam/v1/server/ports";
import { messages } from "./messages.ts";
import { noForward, type StoredForward, type TailscaleForwardsStore } from "./store.ts";
import {
	closeTailscalePort,
	defaultRunner,
	FUNNEL_PORTS,
	openTailscalePort,
	type TailscaleRunner,
	type TailscaleStatus,
} from "./tailscale-cli.ts";

export type CarrierParts = {
	readonly forwards: Watchable<MachineForwards>;
	readonly store: Reference<typeof TailscaleForwardsStore>;
	readonly status: () => TailscaleStatus;
	readonly piPort: () => number | undefined;
	readonly reservedServePort?: () => number | undefined;
	readonly refresh: () => Promise<TailscaleStatus>;
	readonly run?: TailscaleRunner;
};

/** Builds a `ForwardCarrier` for `ThisDevice` driven by Tailscale Serve/Funnel. */
export function tailscaleDeviceCarrier(parts: CarrierParts): ForwardCarrier {
	const { forwards, store, piPort, reservedServePort, refresh } = parts;
	const run = parts.run ?? defaultRunner;
	// Serialize Tailscale Serve mutations so concurrent calls never race CLI writes.
	let queue: Promise<unknown> = Promise.resolve();
	const serialized = <T>(step: () => Promise<T>): Promise<T> => {
		const next = queue.catch(() => {}).then(step);
		queue = next;
		return next;
	};

	return {
		kind: ThisDevice.name,
		follow: async (_machine, observer, context) => {
			const watch = await forwards.watch(context);
			watch.start(async (call, ctx) => observer.advance(call, ctx));
			return { value: watch.value, detach: () => void watch.stop() };
		},
		read: async () => forwards.value,
		open: (_machine, { port, name, public: wantPublic, opened }, context) =>
			serialized(async () => {
				const state = await refresh();
				if (state.kind !== "ready") {
					throw invalid("args", `tailscale: cannot forward port ${port}: ${state.details}`, {
						message: messages.message(state.reason),
					});
				}
				if (port === piPort()) {
					throw invalid("args", `tailscale: port ${port} is Pi Roam's own port`, {
						message: messages.message("ownPort", port),
					});
				}
				const configuredServe = reservedServePort?.();
				if (port === 443 || port === state.piServePort || (configuredServe !== undefined && port === configuredServe)) {
					throw invalid("args", `tailscale: port ${port} is reserved for Pi Roam's Tailscale Serve endpoint`, {
						message: messages.message("reservedPort", port),
					});
				}

				const existing = await store.findByPort({ port }, context);
				const isPublic = wantPublic ?? existing?.public ?? false;

				// Never clobber an external Tailscale Serve rule (e.g. another local app on :9443).
				if (existing === null && state.servedPorts.has(port)) {
					throw invalid("args", `tailscale: port ${port} is already used by another Tailscale Serve rule`, {
						message: messages.message("portInUse", port),
					});
				}

				if (isPublic && !FUNNEL_PORTS.has(port)) {
					throw invalid("args", `tailscale: Funnel only supports ports 8443 and 10000 (got ${port})`, {
						message: messages.message("funnelPorts", port),
					});
				}

				// If downgrading an existing forward from Funnel to private Serve, disable Funnel first.
				if (existing !== null && existing.public && !isPublic) {
					await closeTailscalePort(port, true, run, context.abortSignal);
				}

				try {
					await openTailscalePort(port, isPublic, run, context.abortSignal);
				} catch (error) {
					const detail = error instanceof Error ? error.message : String(error);
					throw invalid("args", `tailscale: failed to open port ${port}: ${detail}`, {
						message: isPublic ? messages.message("funnelFailed") : messages.message("serveFailed", port),
					});
				}

				const row = await store.upsert({ port, opened, ...(name === undefined ? {} : { name }), public: isPublic }, context);
				await refresh();
				return forwardOf(row, state.fqdn);
			}),
		setPublic: (_machine, { forward, public: isPublic }, context) =>
			serialized(async () => {
				const existing = await store.findById({ forward }, context);
				if (existing === null) throw noForward(forward);
				const state = await refresh();
				if (state.kind !== "ready") {
					throw invalid("args", `tailscale: cannot update forward ${forward}: ${state.details}`, {
						message: messages.message(state.reason),
					});
				}
				if (isPublic && !FUNNEL_PORTS.has(existing.port)) {
					throw invalid("args", `tailscale: Funnel only supports ports 8443 and 10000 (got ${existing.port})`, {
						message: messages.message("funnelPorts", existing.port),
					});
				}
				if (existing.public !== isPublic) {
					if (existing.public && !isPublic) {
						await closeTailscalePort(existing.port, true, run, context.abortSignal);
					}
					try {
						await openTailscalePort(existing.port, isPublic, run, context.abortSignal);
					} catch (error) {
						const detail = error instanceof Error ? error.message : String(error);
						throw invalid("args", `tailscale: failed to update port ${existing.port}: ${detail}`, {
							message: isPublic ? messages.message("funnelFailed") : messages.message("serveFailed", existing.port),
						});
					}
				}
				const row = await store.setPublic({ forward, public: isPublic }, context);
				await refresh();
				return forwardOf(row, state.fqdn);
			}),
		close: (_machine, forward, context) =>
			serialized(async () => {
				const existing = await store.findById({ forward }, context);
				if (existing === null) return;
				await closeTailscalePort(existing.port, existing.public, run, context.abortSignal);
				await store.remove({ forward }, context);
				await refresh();
			}),
	};
}

/** Converts a stored forward row into Pi Roam's `Forward` shape using the node's Tailscale FQDN. */
export function forwardOf(row: StoredForward, fqdn: string | undefined): Forward {
	const url = fqdn === undefined ? null : `https://${fqdn}:${row.port}`;
	return {
		...row,
		url,
		publicUrl: row.public ? url : null,
	};
}
