// Server facet of `itsaxon.tailscale`:
// 1. Polls local Tailscale MagicDNS FQDN and Serve rules.
// 2. Automatically admits the node's Tailscale host in `Http` (`hosts`) so HTTPS requests through `tailscale serve`
//    pass DNS rebinding checks with zero manual setup.
// 3. Contributes the Tailscale HTTPS origin to `PublicAddresses` when `pi.public-address` has no manual host names,
//    so device sign-in QR codes, invite links, and Copy link work seamlessly without Radius.
// 4. Contributes a `ForwardCarrier` for `ThisDevice` backed by `tailscale serve` / `tailscale funnel`.

import {
	contribute,
	defineFacet,
	mapShared,
	reportError,
	untilAborted,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import type { Forward, MachineForwards } from "@earendil-works/pi-roam/v1/ports";
import { type PublicAddressId, PublicAddressKind } from "@earendil-works/pi-roam/v1/public-address";
import {
	Http,
	OneThing,
	PublicAddresses,
	ServerRuntime,
	Things,
} from "@earendil-works/pi-roam/v1/server";
import { ForwardCarriers } from "@earendil-works/pi-roam/v1/server/ports";
import { forwardOf, tailscaleDeviceCarrier } from "./carrier.ts";
import { messages } from "./messages.ts";
import { tailscalePlugin } from "./plugin.ts";
import { MAX_FORWARDS, serveForwardsStore, type StoredForward, TailscaleForwardsStore } from "./store.ts";
import { readTailscaleStatus, type TailscaleStatus } from "./tailscale-cli.ts";

/** How often to refresh Tailscale status in the background. */
const POLL_MS = 30_000;

const INITIAL_STATUS: TailscaleStatus = {
	kind: "unavailable",
	reason: "unavailable",
	details: "Checking Tailscale status…",
};

const READY_STATUS: MachineForwards["status"] = { kind: "ready" };

export default defineFacet((host) => {
	serveForwardsStore(host);

	contribute(host, tailscalePlugin.id("runtime"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const store = self.get(TailscaleForwardsStore, {});
		const things = self.get(Things, {});
		const publicAddressId = self.get(OneThing, { kind: PublicAddressKind.name }).thing;
		const status = self.writable<TailscaleStatus>(INITIAL_STATUS);
		const manualHosts = self.writable<readonly string[]>([]);

		const piPort = () => runtime.value.listening()?.port;

		const refresh = async (): Promise<TailscaleStatus> => {
			const next = await readTailscaleStatus(piPort());
			status.set(next);
			return next;
		};

		// Refresh status on startup and periodically, and watch `pi.public-address` so we yield `PublicAddresses`
		// whenever the user configures manual host names there.
		self.onLive(async (ctx) => {
			await refresh().catch((error: unknown) => reportError("itsaxon.tailscale: status check", error, ctx));
			const timer = setInterval(() => {
				void refresh().catch((error: unknown) => reportError("itsaxon.tailscale: status poll", error, ctx));
			}, POLL_MS);
			timer.unref();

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
				clearInterval(timer);
				stopHosts?.();
				void idWatch.stop();
			}
		});

		// 1. Admit this node's Tailscale MagicDNS host (and custom serve port if non-443) in Chord HTTP.
		self.contribute(
			Http,
			self.derive([status], ([now]) => {
				if (now.kind !== "ready") return { hosts: [] };
				const hosts = now.piHost === now.fqdn ? [now.fqdn] : [now.piHost, now.fqdn];
				return { hosts };
			}),
		);

		// 2. Supply the Tailscale HTTPS public address unless the user configured explicit hosts in `pi.public-address`.
		self.contribute(
			PublicAddresses,
			self.derive([status, manualHosts], ([now, manual]) => {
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
		const forwards = self.derive([stored, status], ([now, state]): MachineForwards => {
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
				status: () => status.value,
				piPort,
				refresh,
			}),
		]);
	});
});
