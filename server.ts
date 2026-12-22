// Server facet of `itsaxon.tailscale`:
// 1. Serves `TailscaleSettingsKind` (`itsaxon.tailscale.settings`, seeded in Global) with live Tailscale status,
//    one-switch automatic `tailscale serve` management, custom HTTPS port selection, and `pi.json` policy support.
// 2. Automatically admits the node's Tailscale MagicDNS host in `Http` (`hosts`).
// 3. Contributes the Tailscale HTTPS origin to `PublicAddresses` when `pi.public-address` has no manual host names.
// 4. Contributes a `ForwardCarrier` for `ThisDevice` (`pi.ports`) backed by `tailscale serve` / `tailscale funnel`,
//    enabling both Web UI port forwards and AI agent `pi__ports__forwards__*` preview links without Radius.

import {
	arr,
	BACKGROUND_CONTEXT,
	bool,
	contribute,
	defineFacet,
	int,
	isChordError,
	lit,
	mapShared,
	method,
	nul,
	obj,
	reportError,
	type Static,
	str,
	union,
	until,
	untilAborted,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import type { Forward, MachineForwards } from "@earendil-works/pi-roam/v1/ports";
import { type PublicAddressId, PublicAddressKind } from "@earendil-works/pi-roam/v1/public-address";
import {
	type Applied,
	type Converted,
	type FieldInput,
	Http,
	OneThing,
	PublicAddresses,
	ServerRuntime,
	Things,
	thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { ForwardCarriers } from "@earendil-works/pi-roam/v1/server/ports";
import { forwardOf, tailscaleDeviceCarrier } from "./carrier.ts";
import { ServePort, TailscaleSettingsKind, TailscaleSnapshot } from "./contract.ts";
import { messages } from "./messages.ts";
import { tailscalePlugin } from "./plugin.ts";
import { createServeManager, snapshotOf } from "./serve-manager.ts";
import {
	MAX_FORWARDS,
	serveForwardsStore,
	serveSettingsStore,
	type StoredForward,
	TailscaleForwardsStore,
	TailscaleSettingsStore,
} from "./store.ts";
import { readTailscaleStatus, type ServedPort, type TailscaleStatus } from "./tailscale-cli.ts";

/** How often to refresh Tailscale status and reconcile Auto-Serve in the background. */
const POLL_MS = 30_000;

const INITIAL_STATUS: TailscaleStatus = {
	kind: "unavailable",
	reason: "unavailable",
	details: "Checking Tailscale status…",
};

const READY_STATUS: MachineForwards["status"] = { kind: "ready" };

const WireServedPort = obj({ port: int(), proxy: str(), funnel: bool() });

const WireTailscaleStatus = union([
	obj({
		kind: lit("ready"),
		fqdn: str(),
		piHost: str(),
		piServePort: union([int(), nul()]),
		servedPorts: arr(WireServedPort),
	}),
	obj({
		kind: lit("unavailable"),
		reason: union([lit("cliMissing"), lit("unavailable"), lit("noMagicDns")]),
		details: str(),
	}),
]);

type WireTailscaleStatus = Static<typeof WireTailscaleStatus>;

function toWireStatus(status: TailscaleStatus): WireTailscaleStatus {
	if (status.kind !== "ready") return status;
	return {
		kind: "ready",
		fqdn: status.fqdn,
		piHost: status.piHost,
		piServePort: status.piServePort ?? null,
		servedPorts: [...status.servedPorts.values()],
	};
}

function fromWireStatus(wire: WireTailscaleStatus): TailscaleStatus {
	if (wire.kind !== "ready") return wire;
	const servedPorts = new Map<number, ServedPort>();
	for (const entry of wire.servedPorts) servedPorts.set(entry.port, entry);
	return {
		kind: "ready",
		fqdn: wire.fqdn,
		piHost: wire.piHost,
		piServePort: wire.piServePort ?? undefined,
		servedPorts,
	};
}

/** Shared server-side singleton service coordinating Tailscale polling, Auto-Serve, and live status. */
const TailscaleService = tailscalePlugin.local("service", {
	version: 1,
	params: {},
	members: {
		status: WireTailscaleStatus,
		snapshot: TailscaleSnapshot,
		autoServe: bool(),
		servePort: ServePort,
		setAutoServe: method(bool(), TailscaleSnapshot),
		setServePort: method(ServePort, TailscaleSnapshot),
		refresh: method(obj({}), TailscaleSnapshot),
		readLiveStatus: method(obj({}), WireTailscaleStatus),
	},
});

const POLICY_FIELDS = { autoServe: bool(), servePort: ServePort };
const WRITTEN: Applied = { kind: "written" };

function convertField<T>(input: FieldInput | undefined): Converted<T> | undefined {
	if (input === undefined) return undefined;
	if (input.kind === "invalid") return { kind: "leftOut", why: input.why };
	return { kind: "converted", value: input.value as T };
}

async function applyStep(run: () => Promise<unknown>): Promise<Applied> {
	try {
		await run();
		return WRITTEN;
	} catch (error) {
		return {
			kind: "failed",
			why: messages.message("policyFailed"),
			retry: !isChordError(error, "forbidden"),
		};
	}
}

export default defineFacet((host) => {
	serveForwardsStore(host);
	serveSettingsStore(host);

	host.serve(TailscaleService, (_params, self) => {
		const runtime = self.registry(ServerRuntime);
		const settingsStore = self.get(TailscaleSettingsStore, {});
		const status = self.writable<TailscaleStatus>(INITIAL_STATUS);
		const reconcileProblem = self.writable<string | null>(null);

		const piPort = () => runtime.value.listening()?.port;

		const refreshStatus = async (signal?: AbortSignal): Promise<TailscaleStatus> => {
			const next = await readTailscaleStatus(piPort(), undefined, signal);
			status.set(next);
			return next;
		};

		const manager = createServeManager({
			settings: {
				read: () => settingsStore.config.value,
				save: (patch, ctx) => settingsStore.save(patch, ctx),
			},
			piPort,
			refreshStatus,
			setReconcileProblem: (problem) => reconcileProblem.set(problem),
		});

		self.onLive(async (ctx) => {
			// Wait briefly for initial settings load, then check status and reconcile Auto-Serve if enabled.
			await until(settingsStore.config, () => true, ctx).catch(() => {});
			await manager.reconcile(ctx).catch((error: unknown) => reportError("itsaxon.tailscale: status check", error, ctx));

			const timer = setInterval(() => {
				void manager.reconcile(ctx).catch((error: unknown) => reportError("itsaxon.tailscale: status poll", error, ctx));
			}, POLL_MS);
			timer.unref();

			try {
				await untilAborted(ctx);
			} finally {
				clearInterval(timer);
			}
		});

		return {
			status: self.derive([status], ([now]) => toWireStatus(now)),
			snapshot: self.derive([status, reconcileProblem], ([now, problem]) => snapshotOf(now, piPort(), problem)),
			autoServe: self.derive([settingsStore.config], ([s]) => s.autoServe),
			servePort: self.derive([settingsStore.config], ([s]) => s.servePort),
			setAutoServe: (enabled, ctx) => manager.setAutoServe(enabled, ctx),
			setServePort: (port, ctx) => manager.setServePort(port, ctx),
			refresh: (_args, ctx) => manager.reconcile(ctx),
			readLiveStatus: async (_args, ctx) => toWireStatus(await refreshStatus(ctx.abortSignal)),
		};
	});

	// Seeded Global -> Tailscale settings thing with optional `pi.json` declarative policy support.
	thingServer(host, TailscaleSettingsKind, {
		implement: ({ self }) => {
			const service = self.get(TailscaleService, {});
			return {
				autoServe: () => service.autoServe,
				servePort: () => service.servePort,
				snapshot: () => service.snapshot,
				setAutoServe: (enabled, ctx) => service.setAutoServe(enabled, ctx),
				setServePort: (port, ctx) => service.setServePort(port, ctx),
				refresh: (args, ctx) => service.refresh(args, ctx),
			};
		},
		policy: {
			value: {
				fields: POLICY_FIELDS,
				convert: async (_id, inputs) => ({
					...(inputs.autoServe === undefined ? {} : { autoServe: convertField<boolean>(inputs.autoServe) }),
					...(inputs.servePort === undefined ? {} : { servePort: convertField<number>(inputs.servePort) }),
				}),
				read: async (_id, ctx) => {
					const settingsStore = await ctx.get(TailscaleSettingsStore, {});
					const current = await until(settingsStore.config, () => true, ctx);
					return { autoServe: current.autoServe, servePort: current.servePort };
				},
				apply: async (_id, values, ctx) => {
					const service = await ctx.get(TailscaleService, {});
					const answers: { autoServe?: Applied; servePort?: Applied } = {};
					if (values.autoServe === false) {
						answers.autoServe = await applyStep(() => service.setAutoServe(false, ctx));
					}
					if (values.servePort !== undefined) {
						answers.servePort = await applyStep(() => service.setServePort(values.servePort!, ctx));
					}
					if (values.autoServe === true) {
						answers.autoServe = await applyStep(() => service.setAutoServe(true, ctx));
					}
					return answers;
				},
				messages,
			},
			lock: { withholds: [] },
		},
	});

	// Host-lifetime contributions: HTTP host admission, PublicAddresses, and This device ForwardCarrier.
	contribute(host, tailscalePlugin.id("runtime"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const service = self.get(TailscaleService, {});
		const store = self.get(TailscaleForwardsStore, {});
		const things = self.get(Things, {});
		const publicAddressId = self.get(OneThing, { kind: PublicAddressKind.name }).thing;
		const manualHosts = self.writable<readonly string[]>([]);

		const piPort = () => runtime.value.listening()?.port;

		self.onLive(async (ctx) => {
			let stopHosts: (() => void) | undefined;
			const followManualHosts = async (id: string) => {
				stopHosts?.();
				stopHosts = undefined;
				if (id === "") {
					manualHosts.set([]);
					return;
				}
				const ac = new AbortController();
				stopHosts = () => ac.abort();
				const scoped = withAbortSignal(ac.signal, ctx);
				try {
					const pi = await things.pi({}, scoped);
					const ref = await ctx.get(PublicAddressKind.contract, {
						workspace: pi,
						thing: id as PublicAddressId,
					});
					if (ref.hosts === undefined) {
						manualHosts.set([]);
						return;
					}
					const watch = await ref.hosts.watch(scoped);
					manualHosts.set(watch.value);
					watch.start(async (call: { readonly kind: string; readonly value?: readonly string[] }) => {
						if (call.kind === "value" && call.value !== undefined) manualHosts.set(call.value);
					});
					stopHosts = () => {
						void watch.stop();
						ac.abort();
					};
				} catch {
					if (!ac.signal.aborted) manualHosts.set([]);
				}
			};

			const idWatch = await publicAddressId.watch(ctx);
			void followManualHosts(idWatch.value);
			idWatch.start(async (call) => {
				if (call.kind === "value") void followManualHosts(call.value);
			});

			try {
				await untilAborted(ctx);
			} finally {
				stopHosts?.();
				void idWatch.stop();
			}
		});

		// 1. Admit this node's Tailscale MagicDNS host (and custom serve port if non-443) in Chord HTTP.
		self.contribute(
			Http,
			self.derive([service.status, service.autoServe, service.servePort], ([now, autoServe, servePort]) => {
				if (now.kind !== "ready") return { hosts: [] };
				const admitted = new Set<string>([now.fqdn, now.piHost]);
				if (autoServe && servePort !== 443) admitted.add(`${now.fqdn}:${servePort}`);
				return { hosts: [...admitted] };
			}),
		);

		// 2. Supply the Tailscale HTTPS public address unless the user configured explicit hosts in `pi.public-address`.
		self.contribute(
			PublicAddresses,
			self.derive([service.status, manualHosts], ([now, manual]) => {
				if (now.kind !== "ready" || manual.length > 0) return null;
				return { kind: "host", origin: `https://${now.piHost}` };
			}),
		);

		// 3. Carry This device's port forwards via `tailscale serve` / `tailscale funnel`.
		const rows = self.liveQuery(store.forwards.all, {}, { first: MAX_FORWARDS });
		const stored = self.derive([rows], ([{ rows: now }]) => now);
		let mapper:
			| { readonly fqdn: string | undefined; readonly map: (rows: readonly StoredForward[]) => Forward[] }
			| undefined;
		const forwards = self.derive([stored, service.status], ([now, state]): MachineForwards => {
			const fqdn = state.kind === "ready" ? state.fqdn : undefined;
			if (mapper === undefined || mapper.fqdn !== fqdn) {
				mapper = { fqdn, map: mapShared((row: StoredForward) => forwardOf(row, fqdn)) };
			}
			const active = mapper;
			const forwardStatus: MachineForwards["status"] =
				state.kind === "ready"
					? READY_STATUS
					: {
							kind: "unavailable",
							problem: { message: messages.message(state.reason), details: state.details },
						};
			return { status: forwardStatus, forwards: active.map(now) };
		});

		self.contribute(ForwardCarriers, [
			tailscaleDeviceCarrier({
				forwards,
				store,
				status: () => fromWireStatus(service.status.value),
				piPort,
				reservedServePort: () => (service.autoServe.value ? service.servePort.value : undefined),
				refresh: async () => {
					const fresh = await readTailscaleStatus(piPort());
					// Trigger service refresh asynchronously so Settings snapshot stays in sync.
					void service.readLiveStatus({}, BACKGROUND_CONTEXT).catch(() => {});
					return fresh;
				},
			}),
		]);
	});
});
