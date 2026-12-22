// Unit tests for `itsaxon.tailscale`: CLI parsing, ForwardCarrier lifecycle, and Auto-Serve manager.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type Reference, type Watchable } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { ForwardId, MachineForwards, Opened } from "@earendil-works/pi-roam/v1/ports";
import { forwardOf, tailscaleDeviceCarrier } from "../carrier.ts";
import { createServeManager } from "../serve-manager.ts";
import type { StoredForward, StoredSettings, TailscaleForwardsStore } from "../store.ts";
import {
	findPiServePort,
	matchesLoopbackPort,
	readServedPorts,
	readTailscaleStatus,
	type TailscaleRunner,
	type TailscaleStatus,
} from "../tailscale-cli.ts";

const SAMPLE_FQDN = "my-box.tail12345.ts.net";

const STATUS_JSON = JSON.stringify({
	BackendState: "Running",
	Self: {
		DNSName: `${SAMPLE_FQDN}.`,
		Online: true,
	},
});

const SERVE_JSON = JSON.stringify({
	TCP: { "443": { HTTPS: true }, "9443": { HTTPS: true } },
	Web: {
		[`${SAMPLE_FQDN}:443`]: {
			Handlers: { "/": { Proxy: "http://127.0.0.1:8799" } },
		},
		[`${SAMPLE_FQDN}:9443`]: {
			Handlers: { "/": { Proxy: "http://127.0.0.1:18080" } },
		},
	},
});

const MACHINE = "this-device" as MachineId;
const OPENED: Opened = { kind: "person", person: "owner" as never };

describe("tailscale-cli parsing", () => {
	it("parses FQDN, detects Pi Roam serve port 443, and preserves external ports", async () => {
		const runner: TailscaleRunner = async (args) => {
			if (args[0] === "status") return { stdout: STATUS_JSON, stderr: "" };
			if (args[0] === "serve" && args[1] === "status") return { stdout: SERVE_JSON, stderr: "" };
			throw new Error(`unexpected args: ${args.join(" ")}`);
		};
		const status = await readTailscaleStatus(8799, runner);
		assert.equal(status.kind, "ready");
		if (status.kind !== "ready") assert.fail("expected ready");
		assert.equal(status.fqdn, SAMPLE_FQDN);
		assert.equal(status.piHost, SAMPLE_FQDN);
		assert.equal(status.piServePort, 443);
		assert.equal(status.servedPorts.size, 2);
		assert.equal(status.servedPorts.get(9443)?.proxy, "http://127.0.0.1:18080");
	});

	it("detects a custom HTTPS serve port for Pi Roam", async () => {
		const customServe = JSON.stringify({
			Web: {
				"box.tail123.ts.net:9443": {
					Handlers: { "/": { Proxy: "http://127.0.0.1:8799" } },
				},
			},
		});
		const ports = await readServedPorts(async () => ({ stdout: customServe, stderr: "" }));
		assert.equal(findPiServePort(ports, 8799), 9443);
		assert.equal(matchesLoopbackPort("http://localhost:8799", 8799), true);
		assert.equal(matchesLoopbackPort("http://192.168.1.5:8799", 8799), false);
	});

	it("reports unavailable when Tailscale is stopped", async () => {
		const runner: TailscaleRunner = async () => ({
			stdout: JSON.stringify({ BackendState: "Stopped", Self: { DNSName: "x.ts.net.", Online: false } }),
			stderr: "",
		});
		const status = await readTailscaleStatus(8799, runner);
		assert.equal(status.kind, "unavailable");
		if (status.kind !== "unavailable") assert.fail("expected unavailable");
		assert.equal(status.reason, "unavailable");
	});
});

describe("tailscaleDeviceCarrier", () => {
	function makeHarness() {
		const calls: string[][] = [];
		const served = new Map<number, { port: number; proxy: string; funnel: boolean }>([
			[443, { port: 443, proxy: "http://127.0.0.1:8799", funnel: false }],
			[9443, { port: 9443, proxy: "http://127.0.0.1:18080", funnel: false }],
		]);
		const rows = new Map<ForwardId, StoredForward>();
		let seq = 0;

		const run: TailscaleRunner = async (args) => {
			calls.push([...args]);
			if (args[0] === "serve" && args[1] === "--bg") {
				const port = Number(args[2]!.replace("--https=", ""));
				served.set(port, { port, proxy: args[3]!, funnel: false });
				return { stdout: "", stderr: "" };
			}
			if (args[0] === "funnel" && args[1] === "--bg") {
				const port = Number(args[2]!.replace("--https=", ""));
				served.set(port, { port, proxy: args[3]!, funnel: true });
				return { stdout: "", stderr: "" };
			}
			if ((args[0] === "serve" || args[0] === "funnel") && args[2] === "off") {
				const port = Number(args[1]!.replace("--https=", ""));
				served.delete(port);
				return { stdout: "", stderr: "" };
			}
			return { stdout: "", stderr: "" };
		};

		const store = {
			findByPort: async ({ port }: { port: number }) => [...rows.values()].find((r) => r.port === port) ?? null,
			findById: async ({ forward }: { forward: ForwardId }) => rows.get(forward) ?? null,
			upsert: async ({
				port,
				name,
				public: isPublic,
				opened,
			}: {
				port: number;
				name?: string;
				public?: boolean;
				opened: Opened;
			}) => {
				const existing = [...rows.values()].find((r) => r.port === port);
				if (existing) {
					const updated = { ...existing, name: name ?? existing.name, public: isPublic ?? existing.public };
					rows.set(existing.forward, updated);
					return updated;
				}
				const forward = `tsfwd${++seq}` as ForwardId;
				const created: StoredForward = { forward, port, name: name ?? "", public: isPublic ?? false, opened };
				rows.set(forward, created);
				return created;
			},
			setPublic: async ({ forward, public: isPublic }: { forward: ForwardId; public: boolean }) => {
				const found = rows.get(forward);
				if (!found) throw new Error("missing");
				const updated = { ...found, public: isPublic };
				rows.set(forward, updated);
				return updated;
			},
			remove: async ({ forward }: { forward: ForwardId }) => {
				rows.delete(forward);
				return null;
			},
		} as unknown as Reference<typeof TailscaleForwardsStore>;

		const status = (): TailscaleStatus => ({
			kind: "ready",
			fqdn: SAMPLE_FQDN,
			piHost: SAMPLE_FQDN,
			piServePort: 443,
			servedPorts: new Map(served),
		});

		const forwards = {
			get value(): MachineForwards {
				return {
					status: { kind: "ready" },
					forwards: [...rows.values()].map((r) => forwardOf(r, SAMPLE_FQDN)),
				};
			},
		} as unknown as Watchable<MachineForwards>;

		const carrier = tailscaleDeviceCarrier({
			forwards,
			store,
			status,
			piPort: () => 8799,
			reservedServePort: () => 443,
			refresh: async () => status(),
			run,
		});
		return { carrier, calls, served, rows };
	}

	it("opens private Tailnet HTTPS forwards, protects Pi Roam and external serve ports, and closes cleanly", async () => {
		const { carrier, calls, served } = makeHarness();

		// Protects Pi Roam's own port, port 443, and pre-existing :9443.
		await assert.rejects(carrier.open(MACHINE, { port: 8799, opened: OPENED }, context), /own port/);
		await assert.rejects(carrier.open(MACHINE, { port: 443, opened: OPENED }, context), /reserved/);
		await assert.rejects(carrier.open(MACHINE, { port: 9443, opened: OPENED }, context), /already used/);

		// Opens a private Tailnet HTTPS forward on port 5173.
		const opened = await carrier.open(MACHINE, { port: 5173, name: "Vite", opened: OPENED }, context);
		assert.equal(opened.port, 5173);
		assert.equal(opened.name, "Vite");
		assert.equal(opened.public, false);
		assert.equal(opened.url, `https://${SAMPLE_FQDN}:5173`);
		assert.equal(opened.publicUrl, null);
		assert.deepEqual(calls.at(-1), ["serve", "--bg", "--https=5173", "http://127.0.0.1:5173"]);

		// Rejects making non-Funnel port 5173 public.
		await assert.rejects(carrier.setPublic(MACHINE, { forward: opened.forward, public: true }, context), /8443 and 10000/);

		// Supports Funnel on port 8443 and downgrading back to private Serve.
		const pub = await carrier.open(MACHINE, { port: 8443, name: "Demo", public: true, opened: OPENED }, context);
		assert.equal(pub.public, true);
		assert.equal(pub.publicUrl, `https://${SAMPLE_FQDN}:8443`);
		assert.deepEqual(calls.at(-1), ["funnel", "--bg", "--https=8443", "http://127.0.0.1:8443"]);

		const priv = await carrier.setPublic(MACHINE, { forward: pub.forward, public: false }, context);
		assert.equal(priv.public, false);
		assert.equal(priv.publicUrl, null);

		// Closes cleanly without touching :9443 or :443.
		await carrier.close(MACHINE, opened.forward, context);
		await carrier.close(MACHINE, pub.forward, context);
		assert.equal(served.has(5173), false);
		assert.equal(served.has(8443), false);
		assert.equal(served.has(9443), true);
		assert.equal(served.has(443), true);
	});
});

describe("TailscaleServeManager (Auto-Serve)", () => {
	function makeServeHarness(initialServed: [number, string][] = []) {
		const calls: string[][] = [];
		const served = new Map<number, { port: number; proxy: string; funnel: boolean }>(
			initialServed.map(([port, proxy]) => [port, { port, proxy, funnel: false }]),
		);
		let stored: StoredSettings = { autoServe: false, servePort: 443, managedServePort: null };
		let lastProblem: string | null = null;

		const run: TailscaleRunner = async (args) => {
			calls.push([...args]);
			if (args[0] === "serve" && args[1] === "--bg") {
				const port = Number(args[2]!.replace("--https=", ""));
				served.set(port, { port, proxy: args[3]!, funnel: false });
				return { stdout: "", stderr: "" };
			}
			if (args[0] === "serve" && args[2] === "off") {
				const port = Number(args[1]!.replace("--https=", ""));
				served.delete(port);
				return { stdout: "", stderr: "" };
			}
			return { stdout: "", stderr: "" };
		};

		const refreshStatus = async (): Promise<TailscaleStatus> => {
			const piServePort = findPiServePort(served, 8799);
			const piHost = piServePort === undefined || piServePort === 443 ? SAMPLE_FQDN : `${SAMPLE_FQDN}:${piServePort}`;
			return {
				kind: "ready",
				fqdn: SAMPLE_FQDN,
				piHost,
				piServePort,
				servedPorts: new Map(served),
			};
		};

		const manager = createServeManager({
			settings: {
				read: () => stored,
				save: async (patch) => {
					stored = { ...stored, ...patch };
					return stored;
				},
			},
			piPort: () => 8799,
			refreshStatus,
			setReconcileProblem: (problem) => {
				lastProblem = problem;
			},
			run,
		});

		return {
			manager,
			calls,
			served,
			getStored: () => stored,
			getProblem: () => lastProblem,
		};
	}

	it("toggles Auto-Serve ON/OFF, switches custom HTTPS port cleanly, and self-heals on reconcile", async () => {
		const { manager, calls, served, getStored } = makeServeHarness([[7000, "http://127.0.0.1:18080"]]);

		// Turn ON Auto-Serve (default port 443).
		const on = await manager.setAutoServe(true, context);
		assert.equal(on.servingPi, true);
		assert.equal(on.activeServePort, 443);
		assert.equal(on.origin, `https://${SAMPLE_FQDN}`);
		assert.equal(getStored().autoServe, true);
		assert.equal(getStored().managedServePort, 443);
		assert.deepEqual(calls.at(-1), ["serve", "--bg", "--https=443", "http://127.0.0.1:8799"]);

		// Refuse switching to an external app's port (7000) or Pi Roam's own port (8799).
		await assert.rejects(manager.setServePort(7000, context), /already used/);
		await assert.rejects(manager.setServePort(8799, context), /loopback port/);
		assert.equal(served.get(7000)?.proxy, "http://127.0.0.1:18080");

		// Switch HTTPS port to 9443 while ON: opens 9443 and closes old managed 443.
		const moved = await manager.setServePort(9443, context);
		assert.equal(moved.servingPi, true);
		assert.equal(moved.activeServePort, 9443);
		assert.equal(moved.origin, `https://${SAMPLE_FQDN}:9443`);
		assert.equal(served.has(443), false);
		assert.equal(served.get(9443)?.proxy, "http://127.0.0.1:8799");
		assert.equal(served.get(7000)?.proxy, "http://127.0.0.1:18080");

		// Simulate Tailscale Serve reset: reconcile() self-heals port 9443 automatically.
		served.delete(9443);
		const healed = await manager.reconcile(context);
		assert.equal(healed.servingPi, true);
		assert.equal(healed.activeServePort, 9443);
		assert.equal(served.get(9443)?.proxy, "http://127.0.0.1:8799");

		// Turn OFF Auto-Serve: removes only Pi Roam's 9443 rule, never touches external :7000.
		const off = await manager.setAutoServe(false, context);
		assert.equal(off.servingPi, false);
		assert.equal(getStored().autoServe, false);
		assert.equal(served.has(9443), false);
		assert.equal(served.get(7000)?.proxy, "http://127.0.0.1:18080");
	});

	it("refuses clobbering an existing foreign rule on port 443 and reports non-fatal reconcile conflict", async () => {
		const { manager, served, getProblem } = makeServeHarness([[443, "http://127.0.0.1:3000"]]);

		// Turning ON on occupied port 443 fails cleanly without touching :443.
		await assert.rejects(manager.setAutoServe(true, context), /already used/);
		assert.equal(served.get(443)?.proxy, "http://127.0.0.1:3000");

		// Picking a free port 9443 and enabling works cleanly.
		await manager.setServePort(9443, context);
		const enabled = await manager.setAutoServe(true, context);
		assert.equal(enabled.activeServePort, 9443);
		assert.equal(served.get(443)?.proxy, "http://127.0.0.1:3000");

		// If another app later takes over 9443, reconcile records a warning without overwriting it.
		served.set(9443, { port: 9443, proxy: "http://127.0.0.1:9999", funnel: false });
		const snap = await manager.reconcile(context);
		assert.equal(snap.servingPi, false);
		assert.match(getProblem() ?? "", /already used/);
		assert.equal(served.get(9443)?.proxy, "http://127.0.0.1:9999");
	});
});
