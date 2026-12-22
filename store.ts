// Persistent store of This device's Tailscale port forwards (`TailscaleForwardsStore`).
// One row per forwarded port, matching Pi Roam's `Forward` contract (`@earendil-works/pi-roam/v1/ports`).

import { randomInt } from "node:crypto";
import {
	bool,
	eq,
	type FacetHost,
	int,
	invalid,
	json,
	method,
	nul,
	obj,
	opt,
	type PiRoamPrincipal,
	queries,
	query,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { ForwardId, ForwardName, Opened, Port } from "@earendil-works/pi-roam/v1/ports";
import { messages } from "./messages.ts";
import { tailscalePlugin } from "./plugin.ts";

/** Maximum simultaneous Tailscale forwards managed by this plugin. */
export const MAX_FORWARDS = 50;

/** One stored forward row. */
export const StoredForward = obj({
	forward: ForwardId,
	port: Port,
	name: str(),
	public: bool(),
	opened: Opened,
});

export type StoredForward = Static<typeof StoredForward>;

const Rows = tailscalePlugin.table("forwards", {
	version: 1,
	columns: {
		forward: str<ForwardId>(),
		port: int(),
		name: str(),
		public: bool(),
		opened: json(Opened, { version: 1 }),
	},
	key: ["forward"],
	indexes: { by_port: ["port", "forward"] },
});

/** Local store contract for Tailscale-managed forwards. */
export const TailscaleForwardsStore = tailscalePlugin.local("forwards-store", {
	version: 1,
	params: {},
	members: {
		forwards: queries(StoredForward, { all: obj({}) }),
		findByPort: method(obj({ port: Port }), union([StoredForward, nul()])),
		findById: method(obj({ forward: ForwardId }), union([StoredForward, nul()])),
		upsert: method(obj({ port: Port, name: opt(ForwardName), public: opt(bool()), opened: Opened }), StoredForward),
		setPublic: method(obj({ forward: ForwardId, public: bool() }), StoredForward),
		remove: method(obj({ forward: ForwardId }), nul()),
	},
});

const byPort = (_args: Record<never, never>) => query(Rows).orderBy((row) => row.port, "asc");

/** Serves `TailscaleForwardsStore` on `host`. */
export function serveForwardsStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(TailscaleForwardsStore, (_params, self) => {
		const rows = self.table(Rows);
		return {
			forwards: self.queries(rows, { map: (row) => row }, { all: byPort }),
			findByPort: ({ port }, ctx) =>
				self.tx(async (tx) => {
					const [found] = (await tx.page(rows, query(Rows).where((row) => eq(row.port, port)), 1)).items;
					return found ?? null;
				}, ctx),
			findById: ({ forward }, ctx) =>
				self.tx(async (tx) => (await tx.get(rows, { forward })) ?? null, ctx),
			upsert: ({ port, name, public: isPublic, opened }, ctx) =>
				self.tx(async (tx) => {
					const [found] = (await tx.page(rows, query(Rows).where((row) => eq(row.port, port)), 1)).items;
					if (found !== undefined) {
						const changed = { ...found, name: name ?? found.name, public: isPublic ?? found.public };
						tx.update(rows, { forward: found.forward }, { name: changed.name, public: changed.public });
						return changed;
					}
					const taken = new Set<string>();
					for await (const row of tx.rows(rows, byPort({}))) taken.add(row.forward);
					if (taken.size >= MAX_FORWARDS) throw tooMany();
					const row: StoredForward = {
						forward: newId(taken),
						port,
						name: name ?? "",
						public: isPublic ?? false,
						opened,
					};
					tx.put(rows, row);
					return row;
				}, ctx),
			setPublic: ({ forward, public: isPublic }, ctx) =>
				self.tx(async (tx) => {
					const found = await tx.get(rows, { forward });
					if (found === undefined) throw noForward(forward);
					tx.update(rows, { forward }, { public: isPublic });
					return { ...found, public: isPublic };
				}, ctx),
			remove: ({ forward }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(rows, { forward });
					return null;
				}, ctx),
		};
	});
}

const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const ID_LENGTH = 10;

function newId(taken: ReadonlySet<string>): ForwardId {
	for (;;) {
		let id = "";
		for (let i = 0; i < ID_LENGTH; i++) id += ID_ALPHABET[randomInt(ID_ALPHABET.length)];
		if (!taken.has(id)) return id as ForwardId;
	}
}

export function noForward(forward: ForwardId): Error {
	return invalid("args", `tailscale: this device has no forward ${forward}`, {
		message: messages.message("noForward"),
	});
}

function tooMany(): Error {
	return invalid("args", `tailscale: this device already has ${MAX_FORWARDS} forwards`, {
		message: messages.message("tooManyForwards", MAX_FORWARDS),
	});
}
