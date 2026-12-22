// Tailscale CLI wrapper: reads MagicDNS FQDN and Serve status, manages Pi Roam's private HTTPS Serve rule,
// and opens/closes Tailscale Serve/Funnel port forwards.
// Injectable runner makes every code path deterministic in unit tests without touching the host's live Tailscale state.

import { execFile } from "node:child_process";

/** Ports that Tailscale Funnel allows for public internet forwarding (443 is reserved for Pi Roam itself). */
export const FUNNEL_PORTS: ReadonlySet<number> = new Set([8443, 10000]);

/** Result of invoking the `tailscale` CLI. */
export type CliResult = {
	readonly stdout: string;
	readonly stderr: string;
};

/** Executes `tailscale <args>`; rejects with an Error containing stderr on failure. */
export type TailscaleRunner = (args: readonly string[], signal?: AbortSignal) => Promise<CliResult>;

/** One active Tailscale Serve HTTPS port parsed from `tailscale serve status --json`. */
export type ServedPort = {
	readonly port: number;
	readonly proxy: string;
	readonly funnel: boolean;
};

/** Snapshot of Tailscale's local node and Serve status. */
export type TailscaleStatus =
	| {
			readonly kind: "ready";
			/** Lowercase MagicDNS FQDN without trailing dot (e.g. `my-box.tail12345.ts.net`). */
			readonly fqdn: string;
			/** Host name Pi Roam is served on (`fqdn` for 443, or `fqdn:port` for custom HTTPS port). */
			readonly piHost: string;
			/** The HTTPS port Tailscale Serve uses for Pi Roam, if detected. */
			readonly piServePort: number | undefined;
			/** All currently active Tailscale Serve HTTPS ports on this node. */
			readonly servedPorts: ReadonlyMap<number, ServedPort>;
	  }
	| {
			readonly kind: "unavailable";
			readonly reason: "cliMissing" | "unavailable" | "noMagicDns";
			readonly details: string;
	  };

/** Timeout per `tailscale` CLI invocation. */
const CLI_TIMEOUT_MS = 15_000;

/** Default runner invoking `tailscale` directly without a shell window on Windows. */
export const defaultRunner: TailscaleRunner = (args, signal) =>
	new Promise((resolve, reject) => {
		execFile(
			"tailscale",
			args,
			{ timeout: CLI_TIMEOUT_MS, windowsHide: true, encoding: "utf8", signal },
			(error, stdout, stderr) => {
				if (error === null) return resolve({ stdout, stderr });
				const message = stderr.trim() || error.message;
				const err = new Error(`tailscale ${args.join(" ")}: ${message}`);
				(err as NodeJS.ErrnoException).code = (error as NodeJS.ErrnoException).code;
				reject(err);
			},
		);
	});

/** Reads Tailscale node status and Serve rules, detecting which HTTPS host serves `piPort`. */
export async function readTailscaleStatus(
	piPort: number | undefined,
	run: TailscaleRunner = defaultRunner,
	signal?: AbortSignal,
): Promise<TailscaleStatus> {
	let rawStatus: string;
	try {
		rawStatus = (await run(["status", "--json"], signal)).stdout;
	} catch (error) {
		const code = (error as NodeJS.ErrnoException | undefined)?.code;
		return {
			kind: "unavailable",
			reason: code === "ENOENT" ? "cliMissing" : "unavailable",
			details: error instanceof Error ? error.message : String(error),
		};
	}

	let parsed: {
		readonly BackendState?: unknown;
		readonly Self?: { readonly DNSName?: unknown; readonly Online?: unknown };
	};
	try {
		parsed = JSON.parse(rawStatus) as typeof parsed;
	} catch (error) {
		return {
			kind: "unavailable",
			reason: "unavailable",
			details: `Could not parse tailscale status JSON: ${error instanceof Error ? error.message : String(error)}`,
		};
	}

	if (parsed.BackendState !== "Running" || parsed.Self?.Online === false) {
		return {
			kind: "unavailable",
			reason: "unavailable",
			details: `Tailscale backend state is ${String(parsed.BackendState ?? "unknown")}.`,
		};
	}

	const rawDns = typeof parsed.Self?.DNSName === "string" ? parsed.Self.DNSName.trim() : "";
	const fqdn = rawDns.replace(/\.+$/, "").toLowerCase();
	if (fqdn === "") {
		return {
			kind: "unavailable",
			reason: "noMagicDns",
			details: "Self.DNSName is empty in tailscale status.",
		};
	}

	const servedPorts = await readServedPorts(run, signal);
	const piServePort = findPiServePort(servedPorts, piPort);
	const piHost = piServePort === undefined || piServePort === 443 ? fqdn : `${fqdn}:${piServePort}`;
	return { kind: "ready", fqdn, piHost, piServePort, servedPorts };
}

/** Parses `tailscale serve status --json` into a map of HTTPS port -> proxy target and Funnel flag. */
export async function readServedPorts(
	run: TailscaleRunner = defaultRunner,
	signal?: AbortSignal,
): Promise<Map<number, ServedPort>> {
	const ports = new Map<number, ServedPort>();
	let raw: string;
	try {
		raw = (await run(["serve", "status", "--json"], signal)).stdout.trim();
	} catch {
		return ports;
	}
	if (raw === "" || raw === "{}") return ports;

	let parsed: {
		readonly Web?: Record<string, { readonly Handlers?: Record<string, { readonly Proxy?: unknown }> }>;
		readonly AllowFunnel?: Record<string, unknown>;
	};
	try {
		parsed = JSON.parse(raw) as typeof parsed;
	} catch {
		return ports;
	}

	const funnel = parsed.AllowFunnel ?? {};
	for (const [hostPort, web] of Object.entries(parsed.Web ?? {})) {
		const port = portOfHostPort(hostPort);
		if (port === undefined) continue;
		const rootProxy = web?.Handlers?.["/"]?.Proxy;
		const proxy = typeof rootProxy === "string" ? rootProxy : "";
		ports.set(port, { port, proxy, funnel: funnel[hostPort] === true });
	}
	return ports;
}

/**
 * Exposes Pi Roam's local HTTP server (`127.0.0.1:<piPort>`) strictly on the private tailnet via `tailscale serve`.
 * Never uses `tailscale funnel`.
 */
export async function openPiServe(
	servePort: number,
	piPort: number,
	run: TailscaleRunner = defaultRunner,
	signal?: AbortSignal,
): Promise<void> {
	await run(["serve", "--bg", `--https=${servePort}`, `http://127.0.0.1:${piPort}`], signal);
}

/** Removes a private `tailscale serve` HTTPS rule on `<servePort>`. */
export async function closePiServe(
	servePort: number,
	run: TailscaleRunner = defaultRunner,
	signal?: AbortSignal,
): Promise<void> {
	await run(["serve", `--https=${servePort}`, "off"], signal);
}

/** Opens a Tailscale Serve (private tailnet) or Funnel (public internet) HTTPS proxy to `127.0.0.1:<port>`. */
export async function openTailscalePort(
	port: number,
	isPublic: boolean,
	run: TailscaleRunner = defaultRunner,
	signal?: AbortSignal,
): Promise<void> {
	const command = isPublic ? "funnel" : "serve";
	await run([command, "--bg", `--https=${port}`, `http://127.0.0.1:${port}`], signal);
}

/** Closes a Tailscale Serve / Funnel HTTPS proxy on `<port>`. */
export async function closeTailscalePort(
	port: number,
	wasPublic: boolean,
	run: TailscaleRunner = defaultRunner,
	signal?: AbortSignal,
): Promise<void> {
	if (wasPublic) {
		await run(["funnel", `--https=${port}`, "off"], signal).catch(() => {});
	}
	await run(["serve", `--https=${port}`, "off"], signal).catch(() => {});
}

/** Finds which served HTTPS port proxies to Pi Roam's local listening port (`127.0.0.1:<piPort>`). */
export function findPiServePort(
	servedPorts: ReadonlyMap<number, ServedPort>,
	piPort: number | undefined,
): number | undefined {
	if (piPort === undefined) return undefined;
	for (const entry of servedPorts.values()) {
		if (matchesLoopbackPort(entry.proxy, piPort)) return entry.port;
	}
	return undefined;
}

/** Whether `proxy` targets loopback on `port` (`http://127.0.0.1:<port>` or `http://localhost:<port>`). */
export function matchesLoopbackPort(proxy: string, port: number): boolean {
	try {
		const url = new URL(proxy);
		const host = url.hostname.toLowerCase();
		if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1" && host !== "[::1]") return false;
		const resolvedPort = url.port === "" ? (url.protocol === "https:" ? 443 : 80) : Number(url.port);
		return resolvedPort === port;
	} catch {
		return false;
	}
}

/** Extracts the trailing `:port` from a Tailscale Serve Web key like `host.ts.net:8443`. */
function portOfHostPort(hostPort: string): number | undefined {
	const colon = hostPort.lastIndexOf(":");
	if (colon < 0) return undefined;
	const n = Number(hostPort.slice(colon + 1));
	return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : undefined;
}
