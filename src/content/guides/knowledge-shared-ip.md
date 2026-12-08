---
title: "共享 IP 是什么：共用出口与连带信誉"
h1: "共享IP：多人共用一个出口地址时会发生什么"
description: "解释共享 IP 的几种形态，包括代理出口共用与运营商级 NAT（RFC 6598 共享地址空间），分析共享信誉如何形成、实际限制有哪些，以及如何自查出口。"
section: knowledge
slug: shared-ip
published: 2026-12-07
updated: 2026-12-07
keywords: ["共享IP"]
tool: none
order: 6
sources:
  - name: "RFC 6598: IANA-Reserved IPv4 Prefix for Shared Address Space"
    url: "https://www.rfc-editor.org/rfc/rfc6598"
  - name: "RFC 6888: Common Requirements for Carrier-Grade NATs (CGNs)"
    url: "https://www.rfc-editor.org/rfc/rfc6888"
  - name: "IANA IPv4 Special-Purpose Address Registry"
    url: "https://www.iana.org/assignments/iana-ipv4-special-registry/iana-ipv4-special-registry.xhtml"
  - name: "Spamhaus：IP Reputation 介绍"
    url: "https://www.spamhaus.org/ip-reputation/"
related: ["/knowledge/dedicated-ip/", "/blog/dedicated-vs-shared-ip/", "/knowledge/ip-reputation/", "/ip-check/"]
---

## 共享 IP 的几种形态

“共享 IP”指多个用户或设备通过同一个公网地址访问互联网。常见形态有三类：

1. **代理与 VPN 出口共用。** 机场或 VPN 的一台服务器承载许多用户，所有流量以服务器的公网地址发出。
2. **运营商级 NAT（CGNAT）。** 家庭宽带或移动网络中，ISP 为多个用户分配内部地址，再统一转换为少量公网地址。
3. **办公与校园网络。** 单位内部所有终端经同一出口网关访问外网。

此外，网站托管中的“共享 IP”指多个网站部署在同一服务器地址上，与本文讨论的出口共享不是一回事。

## CGNAT 与 RFC 6598

IPv4 地址枯竭后，运营商广泛部署运营商级 NAT。为此，RFC 6598 从 IANA 保留了 `100.64.0.0/10` 作为“共享地址空间”，专门用于运营商内部网络与用户设备之间。IANA 特殊用途地址登记表中标注该网段**不可全局路由**。

如果你的路由器 WAN 口地址位于 `100.64.0.0` 至 `100.127.255.255` 之间，通常说明你处在 CGNAT 之后，检测网站看到的公网地址与很多其他用户相同。RFC 6888 对 CGN 设备提出了端口分配、日志等通用要求。

## 共享信誉如何形成

信誉数据库通常以 IP 地址或网段为单位记录行为，无法区分地址背后的具体用户。因此：

- 同一出口中任何一个用户的滥用行为，都可能导致整个地址被报告或列入黑名单；
- 地址被处置后，其他正常用户也会受到影响；
- 相反，出口用户多、流量大，本身也可能被平台的风控模型视为异常信号。

## 实际限制

| 场景 | 可能影响 |
|---|---|
| 网站访问频率控制 | 多人叠加后更易触发验证或限速 |
| 端口与入站连接 | CGNAT 下通常无法接受入站连接 |
| 地址白名单 | 共享出口不适合作为可信来源 |
| 问题定位 | 难以判断异常由谁的行为造成 |

共享也有优点：成本较低，且单个用户的流量与大量他人混合在一起。是否合适取决于用途：日常浏览通常影响不大，而需要固定来源地址的远程管理、接口白名单等场景，则更适合使用可核实的固定出口。

## IPv6 能否缓解共享问题

IPv6 地址空间充足，运营商通常会给每个家庭分配一个前缀，因而终端可以拥有独立的公网 IPv6 地址，较少依赖 NAT。但这并不意味着共享问题消失：

- 代理和 VPN 出口仍可能让大量用户共用同一 IPv6 地址或同一前缀；
- 部分信誉系统按前缀而非单个地址评估 IPv6，同一前缀内的行为会相互影响；
- 双栈环境中 IPv4 与 IPv6 出口可能不同，需要分别检查。

## 如何自查

在本站 [IP 检测工具](/ip-check/) 中查看出口地址的 ASN、网络类型与信誉信息；若想了解信誉数据的来源，可参阅 [IP 信誉知识页](/knowledge/ip-reputation/)。家庭网络用户可在路由器管理页面核对 WAN 地址是否位于共享地址空间。

## 研究限制与说明

- 用户侧无法直接得知同一出口的用户数量，任何“共享人数”的说法都需要服务商提供可核实的说明。
- 共享地址被列入黑名单，不代表当前使用者有过滥用行为。
- 检测结果只反映检测时刻；信誉记录会随时间增减。
- 本文仅解释网络原理，不提供任何规避平台限制的方法。
