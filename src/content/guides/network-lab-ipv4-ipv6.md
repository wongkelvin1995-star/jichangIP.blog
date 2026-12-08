---
title: "IPv4与IPv6检测：双栈出口差异解读"
h1: "双栈网络下的两个出口：IPv4 与 IPv6 结果怎么看"
description: "说明双栈网络、Happy Eyeballs 机制与地址选择规则，分析 IPv4 与 IPv6 出口为何不同、代理不承载 IPv6 时的表现，以及如何阅读检测结果。"
section: network-lab
slug: ipv4-ipv6
published: 2026-12-07
updated: 2026-12-07
keywords: ["IPv4检测", "IPv6检测"]
tool: none
order: 4
sources:
  - name: "RFC 8305：Happy Eyeballs Version 2: Better Connectivity Using Concurrency"
    url: "https://www.rfc-editor.org/rfc/rfc8305"
  - name: "RFC 6724：Default Address Selection for IPv6"
    url: "https://www.rfc-editor.org/rfc/rfc6724"
  - name: "RFC 5737：IPv4 Address Blocks Reserved for Documentation"
    url: "https://www.rfc-editor.org/rfc/rfc5737"
  - name: "RFC 3849：IPv6 Address Prefix Reserved for Documentation"
    url: "https://www.rfc-editor.org/rfc/rfc3849"
related: ["/ip-check/", "/network-lab/exit-consistency/", "/tools/webrtc/", "/tools/asn/", "/methodology/"]
---

## 本页与检测工具的关系

IPv4 与 IPv6 出口的实际检测请使用本站 [IP 检测工具](/ip-check/)，它会分别尝试通过两个协议获取出口地址。本页是配套的背景说明，帮助读者理解为什么两个结果可能不同，以及如何解读。

## 什么是双栈网络

双栈（Dual Stack）指设备同时拥有 IPv4 和 IPv6 两套地址，并可以用任一协议访问网站。访问一个同时提供两种地址的网站时，系统需要决定用哪一个。

- **IPv4 地址**通常是运营商分配的共享地址，家庭网络中多台设备经过 NAT 共用一个公网出口，例如 `192.0.2.33`。
- **IPv6 地址**数量充足，很多网络会给每台设备分配全局可达的地址，例如 `2001:db8:10::5`。

以上均为 IANA 文档示例地址。

## 系统如何在两者之间选择

### 地址选择规则

RFC 6724 定义了默认地址选择规则：系统根据目标地址类型、作用域、前缀匹配和策略表对候选地址排序。一般情况下，原生 IPv6 会被优先尝试。

### Happy Eyeballs

如果一味优先 IPv6，而 IPv6 路径恰好不通，用户就会长时间等待。RFC 8305 描述的 Happy Eyeballs 第二版解决了这个问题：客户端并发发起 DNS 查询，优先尝试 IPv6 连接，若在较短的间隔内未成功，再交错发起 IPv4 连接，谁先建立就用谁。RFC 建议的连接尝试间隔默认值为 250 毫秒。

这意味着同一个网站，前后两次访问可能分别走了不同协议，取决于当时哪条路径更快。

## 为什么 IPv4 与 IPv6 出口不同

### 代理只承载 IPv4

这是最常见的情况。很多代理节点只有 IPv4 出口，客户端也可能只接管 IPv4 流量。如果系统仍有可用的原生 IPv6，访问支持 IPv6 的网站时流量会绕过代理，直接从本地运营商出去。结果就是：IPv4 显示代理出口，IPv6 显示本地网络。

### 两个协议由不同网络承载

即使不使用代理，部分运营商的 IPv4 与 IPv6 也可能经过不同的网关或转换设施，对应的 ASN 或地理位置会有差异。

### 代理节点同时提供双栈

部分节点同时提供 IPv4 与 IPv6 出口，二者通常属于同一运营者，但可能位于不同地址段，地理数据库给出的城市也可能不同。

## 如何阅读检测结果

| 观察结果 | 可能含义 |
|---|---|
| 两个协议出口属于同一 ASN | 两条路径大概率由同一网络承载 |
| IPv4 为代理出口，IPv6 为本地运营商 | 代理未接管 IPv6，流量存在分路 |
| 只有 IPv4，IPv6 显示不可用 | 本地或代理不支持 IPv6，或已被关闭 |
| IPv6 检测超时 | 状态未知，不能视为“没有 IPv6” |

判断时可以结合 [ASN 查询](/tools/asn/) 查看两个地址的网络归属，并参考 [出口一致性研究](/network-lab/exit-consistency/)。本站环境一致性评分中，IPv4 / IPv6 维度占 15%，不可检测时不计为通过。

## 关于 WebRTC 中的 IPv6

浏览器的 WebRTC 也可能收集 IPv6 候选地址。即使网页请求走的是代理，WebRTC 仍可能暴露本地 IPv6，这部分可以在 [WebRTC 检测](/tools/webrtc/) 中单独观察。

## 自查时的记录建议

为了让结果可比较，建议每次检测时记录以下信息：检测时间、所用设备与浏览器、代理客户端是否开启及其模式（全局或分流）、系统是否启用 IPv6、两个协议各自的出口地址与 ASN。换节点或改设置后再测一次，对照前后差异，比只看单次结果更能说明问题。如果只关心某一个协议，也应确认另一个协议的状态是“不可用”还是“检测超时”，二者含义不同。

## 研究限制与说明

- 本页所用地址均为 RFC 5737 与 RFC 3849 保留的文档示例地址。
- 浏览器端检测受 Happy Eyeballs、缓存和连接复用影响，单次结果可能不代表长期状态。
- IPv4 与 IPv6 出口不同不一定是问题；是否需要调整，取决于用户自己的网络规划。
- 本页不提供任何规避平台规则或地区限制的方法。
