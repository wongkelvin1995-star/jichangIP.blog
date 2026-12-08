---
title: "DNS 泄漏与 WebRTC 泄漏分别是什么"
description: "DNS 泄漏与 WebRTC 泄漏的产生机制不同，检测方法和误判场景也不同。本文解释解析器位置、ICE 候选地址、mDNS 主机候选，以及在线检测能证明和不能证明什么。"
summary: "DNS 泄漏关注域名查询经由哪个解析器发出，WebRTC 泄漏关注浏览器在建立实时连接时暴露了哪些网络地址。两者都容易被误读：解析器位置不同不一定是泄漏，没有看到公网候选地址也不能证明没有泄漏。"
author: kevin
published: 2026-12-07
updated: 2026-12-07
category: "网络实验室"
order: 10
relatedTools: ["/tools/dns-leak/", "/tools/webrtc/", "/ip-check/"]
related: ["ai-tools-connection-troubleshooting", "airport-ip-check-guide", "why-ip-scores-differ"]
sources:
  - name: "RFC 8445：Interactive Connectivity Establishment (ICE)"
    url: "https://www.rfc-editor.org/rfc/rfc8445"
  - name: "RFC 8489：Session Traversal Utilities for NAT (STUN)"
    url: "https://www.rfc-editor.org/rfc/rfc8489"
  - name: "RFC 8828：WebRTC IP Address Handling Requirements"
    url: "https://www.rfc-editor.org/rfc/rfc8828"
  - name: "MDN：RTCIceCandidate.type"
    url: "https://developer.mozilla.org/en-US/docs/Web/API/RTCIceCandidate/type"
  - name: "IETF Draft：Using Multicast DNS to protect privacy when exposing ICE candidates"
    url: "https://datatracker.ietf.org/doc/html/draft-ietf-mmusic-mdns-ice-candidates"
  - name: "RFC 7871：Client Subnet in DNS Queries"
    url: "https://www.rfc-editor.org/rfc/rfc7871"
---

## 两种“泄漏”关注的对象不同

| 项目 | DNS 泄漏 | WebRTC 泄漏 |
|---|---|---|
| 涉及的协议 | DNS 域名解析 | ICE / STUN / TURN |
| 暴露的内容 | 访问了哪些域名、由哪个解析器处理 | 本机或 NAT 映射后的 IP 地址 |
| 触发条件 | 任何需要解析域名的访问 | 网页调用 WebRTC 接口 |
| 主要控制位置 | 系统、浏览器的 DNS 设置 | 浏览器的 WebRTC 策略 |

通常所说的“泄漏”，是指流量或地址信息没有按用户预期的路径发送。判断是否泄漏，前提是先明确“预期路径”是什么，否则很容易误判。

## DNS 泄漏的机制

访问网站前，设备需要把域名解析成 IP 地址。这个查询会发给某个递归解析器：可能是运营商的、公共 DNS 的，也可能是浏览器内置的加密 DNS（DoH）。如果用户预期所有查询都走某条网络路径，而实际上有一部分查询绕过了这条路径直接发给本地运营商，就是常说的 DNS 泄漏。

### 解析器位置不同，不一定是泄漏

在线 DNS 检测看到的是“最终向权威服务器发起查询的解析器出口地址”。以下情况都会让它与出口 IP 不在同一地区，但都不属于泄漏：

- 使用了全球任播（Anycast）的公共 DNS，实际服务节点由路由决定；
- 解析服务商的出口节点与用户所在地不在同一城市甚至同一国家；
- 网络路径本身就设计为由远端统一解析。

RFC 7871 定义的 ECS（客户端子网）扩展也说明，解析器位置与用户位置本来就可能不同，所以才需要额外携带子网信息。判断泄漏应看“解析器是否属于预期路径”，而不是“解析器是否与出口 IP 同地区”。

## WebRTC 泄漏的机制

WebRTC 用于浏览器内的音视频和数据直连。为了穿越 NAT，浏览器会按 ICE（RFC 8445）收集多种候选地址：

- **host**：本机网卡地址；
- **srflx**（服务器反射）：通过 STUN（RFC 8489）服务器看到的 NAT 映射地址，通常是公网地址；
- **relay**：TURN 中继分配的地址。

网页无需用户授权即可发起候选收集。如果 srflx 地址与浏览网页时的出口 IP 不同，说明 WebRTC 的 UDP 流量没有走预期路径，这就是 WebRTC 泄漏的典型表现。

### mDNS 主机候选

现代浏览器默认把 host 候选替换为随机生成的 `xxxx.local` 形式的 mDNS 名称，以避免直接暴露内网地址。因此看到 `.local` 候选属于正常现象，不代表泄漏。RFC 8828 也描述了浏览器在隐私与连通性之间可选择的几种地址处理模式。

### 没有公网候选，不等于没有泄漏

检测页没有返回 srflx 地址，可能只是因为：STUN 请求被防火墙拦截、UDP 被限制、浏览器策略暂时阻止了收集、检测在候选收集完成前就结束了。这些情况都属于“未检测到”，而不是“确认无泄漏”。换一个网络环境或浏览器配置后，结果可能不同。

## 本站检测工具的思路与限制

[DNS 泄漏检测](/tools/dns-leak/) 的思路是让浏览器解析一次性的测试域名，再观察是哪些解析器出口发起了查询；[WebRTC 检测](/tools/webrtc/) 则在浏览器内收集 ICE 候选，并与当前出口 IP 对比。具体检测项与展示方式以工具页说明为准。

它们共同的限制是：

- 只能反映检测当时、当前浏览器的情况；
- 结果依赖浏览器策略与网络条件，超时或被拦截的项目会标为不可检测；
- 在本站环境一致性评分中，DNS 占 25%、WebRTC 占 20%，不可检测项不计为通过。

完整的出口、DNS、WebRTC 等综合检查可使用 [IP 检测工具](/ip-check/)。

## 浏览器设置的一般原则

- 保持浏览器为最新版本，默认的 mDNS 保护和地址处理策略会随版本更新；
- 检查浏览器与系统的 DNS 设置是否一致，避免一部分走 DoH、一部分走系统解析；
- 如不需要网页音视频通话，可在浏览器隐私设置或其官方说明中了解 WebRTC 相关选项；
- 修改设置后重新检测，并在不同时间重复确认。

## 常见问答

**问：DNS 检测显示的解析器在另一个国家，我该担心吗？**
答：先确认这个解析器是不是你配置或预期使用的。如果是，就不是泄漏。

**问：WebRTC 检测只看到 `.local`，说明很安全吗？**
答：只能说明主机地址被 mDNS 隐藏了，还要看是否有与出口 IP 不一致的公网候选。

## 研究限制与说明

- 本文描述的是通用协议机制，各浏览器的具体实现与默认策略会随版本变化。
- 在线检测只能证明“检测到了什么”，不能证明“不存在什么”；未知、超时、未检测不能视为通过。
- DNS 与 WebRTC 检测结果不代表账号安全、匿名性或任何平台的访问结果。
