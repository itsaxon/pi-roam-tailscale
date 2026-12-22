// Web facet of `itsaxon.tailscale`: registers English and Simplified Chinese messages for port-forward errors.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";

const zhHans = {
	namespace: messages.namespace,
	locale: "zh-Hans",
	messages: {
		unavailable: "此设备上的 Tailscale 未连接。",
		noMagicDns: "当前 Tailnet 未启用 Tailscale MagicDNS。",
		cliMissing: "此设备上无法运行 tailscale 命令。",
		ownPort: (port: number) => `端口 ${port} 是 Pi Roam 自身端口，不能转发。`,
		reservedPort: (port: number) => `端口 ${port} 已保留给 Pi Roam 的 Tailscale Serve 入口。`,
		portInUse: (port: number) => `端口 ${port} 已被其他 Tailscale Serve 规则占用。`,
		funnelPorts: (port: number) =>
			`Tailscale Funnel 仅支持 8443 和 10000 端口的公网转发（不支持 ${port}）。保持私有模式可在任意端口于 Tailnet 内通过 HTTPS 访问。`,
		funnelFailed: "无法启用 Tailscale Funnel 公网访问（请检查 Tailnet ACL 是否允许 Funnel）。",
		serveFailed: (port: number) => `无法为端口 ${port} 开启 Tailscale Serve。`,
		noForward: "该端口转发已不存在。",
		tooManyForwards: (max: number) => `此设备已有 ${max} 个端口转发，请先关闭一个。`,
	},
};

export default defineFacet((_host, self) => {
	self.contribute(Translations, [...messages.translations, zhHans]);
});
