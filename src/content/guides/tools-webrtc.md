---
title: "WebRTC泄漏检测：候选地址原理说明"
h1: "浏览器实时通信会暴露哪些地址：ICE 候选与本地检测"
description: "介绍 WebRTC 的 ICE 候选类型（host、mDNS、srflx、relay）与 STUN 协议，说明本页检测如何在浏览器本地运行、如何与出口 IP 比对，以及它的局限。"
section: tools
slug: webrtc
published: 2026-12-07
updated: 2026-12-07
keywords: ["WebRTC泄漏检测"]
tool: webrtc
order: 3
sources:
  - name: "RFC 8445：Interactive Connectivity Establishment (ICE)"
    url: "https://www.rfc-editor.org/rfc/rfc8445"
  - name: "RFC 8489：Session Traversal Utilities for NAT (STUN)"
    url: "https://www.rfc-editor.org/rfc/rfc8489"
  - name: "RFC 8828：WebRTC IP Address Handling Requirements"
    url: "https://www.rfc-editor.org/rfc/rfc8828"
  - name: "IETF Draft：Using Multicast DNS to protect privacy when exposing ICE candidates"
    url: "https://datatracker.ietf.org/doc/html/draft-ietf-mmusic-mdns-ice-candidates"
  - name: "W3C：WebRTC: Real-Time Communication in Browsers"
    url: "https://www.w3.org/TR/webrtc/"
related: ["/ip-check/", "/tools/dns-leak/", "/network-lab/ipv4-ipv6/", "/blog/dns-leak-vs-webrtc-leak/", "/privacy/"]
---

## WebRTC 为什么会涉及 IP 地址

WebRTC 是浏览器内置的实时通信技术，视频会议、网页语音通话、点对点文件传输都依赖它。为了让两端尽可能直接连接，浏览器需要收集自己可用的网络地址，交给对方尝试连通。这套流程由 ICE（交互式连接建立，RFC 8445）定义。

问题在于：这些地址的收集过程有自己的网络路径，可能不经过网页流量所用的代理。因此，在网页请求显示为代理出口时，WebRTC 仍可能报告出另一组地址——这就是常说的“WebRTC 泄漏”。

## ICE 候选地址的几种类型

| 类型 | 含义 | 隐私关注点 |
|---|---|---|
| host | 本机网卡上的地址，包括内网地址、VPN 虚拟网卡地址 | 可能暴露内网结构或本机 IPv6 |
| mDNS | 用随机 `.local` 名称替代 host 地址 | 主流浏览器的默认保护手段，不直接暴露真实内网地址 |
| srflx | 服务器反射地址，经 STUN 服务器观察到的公网地址和端口 | 最值得关注，代表这条路径的实际公网出口 |
| relay | 通过 TURN 中继服务器分配的地址 | 是中继方的地址，不是用户自身地址 |

此外还有 peer-reflexive（对端反射）类型，在连通性检查过程中才会出现，本页检测不涉及。

关于 mDNS：IETF 曾有专门草案描述用多播 DNS 名称隐藏 host 候选地址的做法，该草案目前已过期，但主流浏览器普遍采用了类似机制。RFC 8828 则从规范层面讨论了浏览器在性能与隐私之间的几种地址处理模式。

## STUN 在其中的作用

STUN（RFC 8489）是一个很简单的协议：客户端向 STUN 服务器发送绑定请求，服务器在响应中通过 XOR-MAPPED-ADDRESS 属性告诉客户端“我看到你的请求来自哪个地址和端口”。这个地址就是 srflx 候选。

如果 STUN 请求走的是代理，srflx 应当与代理出口一致；如果绕过了代理，srflx 就会显示本地运营商分配的地址。

## 本页检测做了什么

1. **完全在浏览器本地运行**：页面在你的浏览器中创建一个 WebRTC 连接对象，配置一个 STUN 服务器，并触发候选地址收集；
2. **收集候选**：读取浏览器报告的所有候选，按类型分类展示；
3. **与出口比对**：把 srflx 候选中的公网地址，与本站检测到的网页出口 IP 进行比对；
4. **不上传候选数据**：候选地址只在你的浏览器中处理和展示，本站不会把它们上传或存储。STUN 请求本身会被 STUN 服务器看到，这是协议工作的必要条件。

比对结果的解读示例（地址均为文档示例）：

- 网页出口为 `203.0.113.8`，srflx 也是 `203.0.113.8`：两条路径一致；
- 网页出口为 `203.0.113.8`，srflx 为 `198.51.100.77`：WebRTC 走了不同出口，值得进一步核查代理设置；
- 只出现 mDNS 候选，没有 srflx：可能是浏览器策略、网络屏蔽 UDP 或 STUN 不可达，属于未知状态。

## 局限

- **未返回公网候选不等于不存在泄漏**。浏览器设置、扩展插件、防火墙或 STUN 不可达都可能导致收集不到 srflx，其他网站使用不同的 STUN 或 TURN 配置时结果可能不同；
- 本页只检测当前浏览器，不覆盖桌面客户端或手机 App；
- 一次检测只反映当前时刻的状态，代理规则或网络切换后需要重新检测；
- IPv6 候选是否出现取决于网络环境，相关背景见 [IPv4 与 IPv6 出口研究](/network-lab/ipv4-ipv6/)。

在环境一致性评分中，WebRTC 维度占 20%，无法检测时不计为通过。

## 研究限制与说明

- 本页检测在浏览器本地完成，候选数据不上传；STUN 服务器会看到请求来源，这是协议的固有特性，详见 [隐私政策](/privacy/)。
- 示例地址均为 IANA 文档保留地址。
- 本页用于理解自身网络状态，不提供任何浏览器指纹伪造或规避平台风控的方法。
- 检测结果不代表匿名性或账号安全。
