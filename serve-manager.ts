// Automatic `tailscale serve` lifecycle manager for Pi Roam's own HTTPS endpoint.
// Strictly uses private `tailscale serve` (never `funnel`) and never overwrites or removes foreign Serve rules.

import { type Context, invalid } from "@earendil-works/pi-roam/v1";
import type { TailscaleSnapshot } from "./contract.ts";
import { messages } from "./messages.ts";
import type { StoredSettings } from "./store.ts";
import {
	closePiServe,
	defaultRunner,
	matchesLoopbackPort,
	openPiServe,
	type TailscaleRunner,
	type TailscaleStatus,
} from "./tailscale-cli.ts";

export type SettingsPersistence<C extends Context = Context> = {
	readonly read: () => StoredSettings;
	readonly save: (patch: Partial<StoredSettings>, ctx: C) => Promise<StoredSettings>;
};

export type ServeManagerParts<C extends Context = Context> = {
	readonly settings: SettingsPersistence<C>;
	readonly piPort: () => number | undefined;
	readonly refreshStatus: (signal?: AbortSignal) => Promise<TailscaleStatus>;
	readonly setReconcileProblem: (problem: string | null) => void;
	readonly run?: TailscaleRunner;
};

export type TailscaleServeManager<C extends Context = Context> = {
	readonly setAutoServe: (enabled: boolean, ctx: C) => Promise<TailscaleSnapshot>;
	readonly setServePort: (port: number, ctx: C) => Promise<TailscaleSnapshot>;
	readonly reconcile: (ctx: C) => Promise<TailscaleSnapshot>;
};

/** Converts live `TailscaleStatus`, Pi port, and optional reconcile warning into the UI snapshot shape. */
export function snapshotOf(
	status: TailscaleStatus,
	piPort: number | undefined,
	reconcileProblem: string | null,
): TailscaleSnapshot {
	if (status.kind !== "ready") {
		return {
			kind: "unavailable",
			fqdn: null,
			origin: null,
			servingPi: false,
			activeServePort: null,
			piPort: piPort ?? null,
			problem: status.details,
		};
	}
	return {
		kind: "ready",
		fqdn: status.fqdn,
		origin: `https://${status.piHost}`,
		servingPi: status.piServePort !== undefined,
		activeServePort: status.piServePort ?? null,
		piPort: piPort ?? null,
		problem: reconcileProblem,
	};
}

/** Creates a serialized manager for automatic `tailscale serve` configuration and background self-healing. */
export function createServeManager<C extends Context = Context>(parts: ServeManagerParts<C>): TailscaleServeManager<C> {
	const { settings, piPort, refreshStatus, setReconcileProblem } = parts;
	const run = parts.run ?? defaultRunner;

	let queue: Promise<unknown> = Promise.resolve();
	const serialized = <T>(step: () => Promise<T>): Promise<T> => {
		const next = queue.catch(() => {}).then(step);
		queue = next;
		return next;
	};

	const ensureServeRule = async (
		servePort: number,
		localPort: number,
		state: Extract<TailscaleStatus, { kind: "ready" }>,
		signal?: AbortSignal,
	): Promise<void> => {
		const existing = state.servedPorts.get(servePort);
		if (existing !== undefined) {
			if (matchesLoopbackPort(existing.proxy, localPort)) return;
			throw invalid("args", `tailscale: port ${servePort} is already used by another Tailscale Serve rule`, {
				message: messages.message("portInUse", servePort),
			});
		}
		try {
			await openPiServe(servePort, localPort, run, signal);
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			throw invalid("args", `tailscale: failed to serve Pi Roam on port ${servePort}: ${detail}`, {
				message: messages.message("serveFailed", servePort),
			});
		}
	};

	const closeIfPiOwned = async (
		servePort: number,
		localPort: number,
		state: Extract<TailscaleStatus, { kind: "ready" }>,
		signal?: AbortSignal,
	): Promise<void> => {
		const existing = state.servedPorts.get(servePort);
		if (existing === undefined || !matchesLoopbackPort(existing.proxy, localPort)) return;
		await closePiServe(servePort, run, signal);
	};

	return {
		setAutoServe: (enabled, ctx) =>
			serialized(async () => {
				const current = settings.read();
				const localPort = piPort();

				if (!enabled) {
					const state = await refreshStatus(ctx.abortSignal);
					if (state.kind === "ready" && localPort !== undefined) {
						const portToClose =
							current.managedServePort ?? (state.piServePort === current.servePort ? current.servePort : null);
						if (portToClose !== null) {
							await closeIfPiOwned(portToClose, localPort, state, ctx.abortSignal).catch(() => {});
						}
					}
					await settings.save({ autoServe: false, managedServePort: null }, ctx);
					setReconcileProblem(null);
					const after = await refreshStatus(ctx.abortSignal);
					return snapshotOf(after, localPort, null);
				}

				if (localPort === undefined) {
					throw invalid("args", "tailscale: Pi Roam listening port is not available yet", {
						message: messages.message("piPortUnknown"),
					});
				}
				if (current.servePort === localPort) {
					throw invalid("args", `tailscale: servePort ${current.servePort} equals Pi Roam loopback port`, {
						message: messages.message("ownServePort", current.servePort),
					});
				}
				const state = await refreshStatus(ctx.abortSignal);
				if (state.kind !== "ready") {
					throw invalid("args", `tailscale: cannot enable Auto-Serve: ${state.details}`, {
						message: messages.message(state.reason),
					});
				}

				await ensureServeRule(current.servePort, localPort, state, ctx.abortSignal);
				// If a previous managed port differs from current.servePort, clean it up safely.
				if (current.managedServePort !== null && current.managedServePort !== current.servePort) {
					await closeIfPiOwned(current.managedServePort, localPort, state, ctx.abortSignal).catch(() => {});
				}
				await settings.save({ autoServe: true, managedServePort: current.servePort }, ctx);
				setReconcileProblem(null);
				const after = await refreshStatus(ctx.abortSignal);
				return snapshotOf(after, localPort, null);
			}),

		setServePort: (port, ctx) =>
			serialized(async () => {
				if (!Number.isInteger(port) || port < 1 || port > 65535) {
					throw invalid("args", `tailscale: invalid HTTPS serve port ${port}`, {
						message: messages.message("invalidServePort"),
					});
				}
				const localPort = piPort();
				if (localPort !== undefined && port === localPort) {
					throw invalid("args", `tailscale: servePort ${port} equals Pi Roam loopback port`, {
						message: messages.message("ownServePort", port),
					});
				}

				const current = settings.read();
				if (!current.autoServe) {
					await settings.save({ servePort: port }, ctx);
					setReconcileProblem(null);
					const after = await refreshStatus(ctx.abortSignal);
					return snapshotOf(after, localPort, null);
				}

				if (localPort === undefined) {
					throw invalid("args", "tailscale: Pi Roam listening port is not available yet", {
						message: messages.message("piPortUnknown"),
					});
				}
				const state = await refreshStatus(ctx.abortSignal);
				if (state.kind !== "ready") {
					throw invalid("args", `tailscale: cannot change Serve port: ${state.details}`, {
						message: messages.message(state.reason),
					});
				}

				await ensureServeRule(port, localPort, state, ctx.abortSignal);
				const previousPort = current.managedServePort ?? (state.piServePort === current.servePort ? current.servePort : null);
				if (previousPort !== null && previousPort !== port) {
					await closeIfPiOwned(previousPort, localPort, state, ctx.abortSignal).catch(() => {});
				}
				await settings.save({ servePort: port, managedServePort: port }, ctx);
				setReconcileProblem(null);
				const after = await refreshStatus(ctx.abortSignal);
				return snapshotOf(after, localPort, null);
			}),

		reconcile: (ctx) =>
			serialized(async () => {
				const localPort = piPort();
				const current = settings.read();
				const state = await refreshStatus(ctx.abortSignal);

				if (!current.autoServe || state.kind !== "ready" || localPort === undefined) {
					if (!current.autoServe) setReconcileProblem(null);
					return snapshotOf(state, localPort, current.autoServe ? null : null);
				}

				if (current.servePort === localPort) {
					const problem = `Port ${current.servePort} is Pi Roam's own loopback port and cannot be used as the HTTPS Serve port.`;
					setReconcileProblem(problem);
					return snapshotOf(state, localPort, problem);
				}

				const existing = state.servedPorts.get(current.servePort);
				if (existing !== undefined && matchesLoopbackPort(existing.proxy, localPort)) {
					if (current.managedServePort !== current.servePort) {
						await settings.save({ managedServePort: current.servePort }, ctx).catch(() => {});
					}
					setReconcileProblem(null);
					return snapshotOf(state, localPort, null);
				}

				if (existing !== undefined) {
					const problem = `Port ${current.servePort} is already used by another Tailscale Serve rule (${existing.proxy || "external"}).`;
					setReconcileProblem(problem);
					return snapshotOf(state, localPort, problem);
				}

				try {
					await openPiServe(current.servePort, localPort, run, ctx.abortSignal);
					await settings.save({ managedServePort: current.servePort }, ctx).catch(() => {});
					setReconcileProblem(null);
					const after = await refreshStatus(ctx.abortSignal);
					return snapshotOf(after, localPort, null);
				} catch (error) {
					const problem = error instanceof Error ? error.message : String(error);
					setReconcileProblem(problem);
					return snapshotOf(state, localPort, problem);
				}
			}),
	};
}
