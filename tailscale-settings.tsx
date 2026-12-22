// Settings UI for Global -> Tailscale (`itsaxon.tailscale.settings`):
// Shows live Tailscale MagicDNS status, Pi Roam's private HTTPS URL, This device port-forward readiness,
// a one-click Auto-Serve switch + HTTPS port input, and Sign in another device right on the same screen.

import { Button, CopyButton, Stack } from "@earendil-works/elanor-react";
import {
	CheckIcon,
	ErrorLine,
	InputRow,
	LanIcon,
	RefreshIcon,
	RowHeading,
	RowList,
	RowNote,
	SettingsEthernetIcon,
	SwitchRow,
	type ThingSettingsProps,
	useAction,
	useLockedFields,
	useMessages,
	ValueRow,
	WarningIcon,
} from "@earendil-works/pi-roam/v1/web";
import { SignInAnotherDevice } from "@earendil-works/pi-roam/v1/web/sign-in";
import { useEffect, useState } from "react";
import { TailscaleSettingsKind } from "./contract.ts";
import { messages } from "./messages.ts";

/** Fields read from `TailscaleSettingsKind` when opening Global -> Tailscale. */
export const SETTINGS_READ = ["autoServe", "servePort", "snapshot"] as const;

/** Native Pi Roam Settings screen for `itsaxon.tailscale`. */
export function TailscaleSettings({
	thing,
	held,
	readOnly,
}: ThingSettingsProps<typeof TailscaleSettingsKind, typeof SETTINGS_READ>) {
	const { autoServe, servePort, snapshot } = held.data;
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	const { t } = useMessages(messages);
	const locks = useLockedFields(TailscaleSettingsKind.name, thing);
	const [portDraft, setPortDraft] = useState(String(servePort));
	const [problem, setProblem] = useState<string>();

	useEffect(() => {
		setPortDraft(String(servePort));
	}, [servePort]);

	const fixed = (field: string) =>
		edit === undefined || locks === "loading" || locks?.fields.has(field) === true;

	const savePort = async () => {
		if (edit === undefined || fixed("servePort") || action.pending) return;
		const parsed = Number(portDraft.trim());
		if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
			setProblem(t("invalidServePort"));
			return;
		}
		setProblem(undefined);
		await action.run((ctx) => edit.setServePort(parsed, ctx));
	};

	const portChanged = portDraft.trim() !== String(servePort);
	const ready = snapshot.kind === "ready";
	const endpointDescription = snapshot.servingPi
		? autoServe
			? t("endpointAutoNote")
			: t("endpointManualNote")
		: t("endpointOffNote");

	return (
		<Stack align="stretch" gap="small" data-tailscale-settings="">
			<RowNote>{t("help")}</RowNote>

			<RowHeading>{t("statusHeading")}</RowHeading>
			<RowList>
				<ValueRow
					data={{ "data-tailscale-node": "" }}
					Icon={ready ? LanIcon : WarningIcon}
					label={t("nodeLabel")}
					description={ready && snapshot.fqdn !== null ? snapshot.fqdn : t("nodeUnavailable")}
					control={
						edit === undefined ? undefined : (
							<Button
								hierarchy="secondary"
								pending={action.pending}
								onClick={() => {
									setProblem(undefined);
									void action.run((ctx) => edit.refresh({}, ctx));
								}}
							>
								<RefreshIcon />
								{t("refresh")}
							</Button>
						)
					}
				/>
				<ValueRow
					data={{ "data-tailscale-endpoint": "" }}
					Icon={snapshot.servingPi ? CheckIcon : WarningIcon}
					label={t("endpointLabel")}
					description={
						snapshot.servingPi && snapshot.origin !== null
							? `${snapshot.origin} · ${endpointDescription}`
							: `${t("endpointNotServed")} · ${endpointDescription}`
					}
					control={
						snapshot.servingPi && snapshot.origin !== null ? <CopyButton value={snapshot.origin} /> : undefined
					}
				/>
				<ValueRow
					data={{ "data-tailscale-ports": "" }}
					Icon={SettingsEthernetIcon}
					label={t("portsLabel")}
					description={ready ? t("portsReady") : t("portsUnavailable")}
				/>
			</RowList>

			<RowHeading>{t("autoServeHeading")}</RowHeading>
			<RowList>
				<SwitchRow
					checked={autoServe}
					data={{ "data-tailscale-auto-serve": "" }}
					disabled={action.pending}
					label={t("autoServeLabel")}
					description={
						snapshot.piPort !== null
							? t("autoServeDescription", servePort, snapshot.piPort)
							: t("autoServeDescriptionNoPort")
					}
					onChange={
						fixed("autoServe")
							? undefined
							: (on) => {
									setProblem(undefined);
									void action.run((ctx) => edit!.setAutoServe(on, ctx));
								}
					}
				/>
				{fixed("servePort") ? (
					<ValueRow
						data={{ "data-tailscale-serve-port": "" }}
						label={t("servePortLabel")}
						description={String(servePort)}
					/>
				) : (
					<InputRow
						data={{ "data-tailscale-serve-port": "" }}
						label={t("servePortLabel")}
						placeholder={t("servePortPlaceholder")}
						value={portDraft}
						onChange={(value) => {
							setPortDraft(value);
							setProblem(undefined);
						}}
						onSubmit={() => void savePort()}
						end={
							<Button
								hierarchy="secondary"
								disabled={!portChanged}
								pending={action.pending}
								onClick={() => void savePort()}
							>
								{t("servePortSave")}
							</Button>
						}
					/>
				)}
			</RowList>
			<RowNote>{t("servePortNote")}</RowNote>
			<ErrorLine text={problem ?? action.error ?? snapshot.problem ?? undefined} />

			<RowHeading>{t("signInHeading")}</RowHeading>
			<SignInAnotherDevice />
		</Stack>
	);
}
