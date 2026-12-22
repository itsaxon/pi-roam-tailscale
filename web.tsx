// Web facet of `itsaxon.tailscale`: registers the Global -> Tailscale Settings screen and English + Simplified Chinese messages.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { LanIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { TailscaleSettingsKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { SETTINGS_READ, TailscaleSettings } from "./tailscale-settings.tsx";

const zhHans = {
	namespace: messages.namespace,
	locale: "zh-Hans",
	messages: {
		kindTitle: "Tailscale",
		tickRead: "查看 Tailscale 状态与设置",
		tickEdit: "修改 Tailscale Serve 设置",
		help: "使用私有 Tailscale Tailnet 替代 Radius 组网：为 AI Agent 与本机提供端口转发载体（ForwardCarrier）、自动放行 MagicDNS 域名，并可一键自动管理 Pi Roam 的私有 HTTPS Tailscale Serve 入口。",
		statusHeading: "运行状态",
		nodeLabel: "Tailscale 节点",
		nodeUnavailable: "未连接",
		refresh: "立即检测",
		endpointLabel: "Pi Roam HTTPS 入口",
		endpointNotServed: "尚未通过 Tailscale Serve 暴露",
		endpointActive: (port: number) => `已通过 Tailscale Serve 启用（HTTPS 端口 ${port}）`,
		endpointManualNote: "检测到本机已有指向此 Pi 的 Tailscale Serve 规则。",
		endpointAutoNote: "由本插件自动管理并保活（仅限私有 Tailnet 访问）。",
		endpointOffNote: "开启下方「自动配置 Tailscale Serve」开关，或手动执行 tailscale serve。",
		portsLabel: "本机端口转发（This device）",
		portsReady: "已就绪 · 支持任意端口私有 Tailscale Serve 与 8443/10000 公网 Funnel",
		portsUnavailable: "连接 Tailscale 并启用 MagicDNS 后可用",
		autoServeHeading: "自动 HTTPS Serve",
		autoServeLabel: "自动配置 Tailscale Serve",
		autoServeDescription: (servePort: number, piPort: number) =>
			`自动执行并维护 tailscale serve --bg --https=${servePort} http://127.0.0.1:${piPort}（仅限私有 Tailnet，绝不开启 Funnel）。`,
		autoServeDescriptionNoPort: "自动为此 Pi 配置并维护私有 Tailscale Serve HTTPS 入口（绝不开启 Funnel）。",
		servePortLabel: "HTTPS 端口",
		servePortPlaceholder: "443",
		servePortSave: "保存",
		servePortNote: "默认 443 端口可直接通过 https://<节点>.ts.net 访问；如 443 已被其他服务占用，可改用如 9443。",
		invalidServePort: "请输入 1 到 65535 之间的有效端口号。",
		signInHeading: "在其他设备上登录",
		unavailable: "此设备上的 Tailscale 未连接。",
		noMagicDns: "当前 Tailnet 未启用 Tailscale MagicDNS。",
		cliMissing: "此设备上无法运行 tailscale 命令。",
		piPortUnknown: "Pi Roam 本地监听端口尚未就绪，请稍后重试。",
		ownPort: (port: number) => `端口 ${port} 是 Pi Roam 自身端口，不能转发。`,
		ownServePort: (port: number) => `端口 ${port} 是 Pi Roam 自身回环端口，不能作为 HTTPS Serve 端口。`,
		reservedPort: (port: number) => `端口 ${port} 已保留给 Pi Roam 的 Tailscale Serve 入口。`,
		portInUse: (port: number) => `端口 ${port} 已被其他 Tailscale Serve 规则占用。`,
		funnelPorts: (port: number) =>
			`Tailscale Funnel 仅支持 8443 和 10000 端口的公网转发（不支持 ${port}）。保持私有模式可在任意端口于 Tailnet 内通过 HTTPS 访问。`,
		funnelFailed: "无法启用 Tailscale Funnel 公网访问（请检查 Tailnet ACL 是否允许 Funnel）。",
		serveFailed: (port: number) => `无法为端口 ${port} 开启 Tailscale Serve。`,
		noForward: "该端口转发已不存在。",
		tooManyForwards: (max: number) => `此设备已有 ${max} 个端口转发，请先关闭一个。`,
		policyFailed: "无法应用 pi.json 中的 Tailscale 配置。",
	},
};

export default defineFacet((_host, self) => {
	thingPage(self, TailscaleSettingsKind, {
		title: messages.message("kindTitle"),
		icon: LanIcon,
		views: [],
		configuration: true,
		settings: { component: TailscaleSettings, read: SETTINGS_READ },
	});
	self.contribute(Translations, [...messages.translations, zhHans]);
});
