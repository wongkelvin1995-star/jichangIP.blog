---
title: "ASN查询：自治系统与RDAP解读"
h1: "这个地址属于哪个网络：自治系统号与注册数据查询"
description: "介绍自治系统号（ASN）、区域互联网注册管理机构与 RDAP 协议，说明本页查询工具如何经 IANA 引导文件定位注册数据，以及如何阅读组织名与地址前缀。"
section: tools
slug: asn
published: 2026-12-07
updated: 2026-12-07
keywords: ["ASN查询"]
tool: asn
order: 4
sources:
  - name: "RFC 1930：Guidelines for creation, selection, and registration of an AS"
    url: "https://www.rfc-editor.org/rfc/rfc1930"
  - name: "RFC 6793：BGP Support for Four-Octet AS Number Space"
    url: "https://www.rfc-editor.org/rfc/rfc6793"
  - name: "RFC 9082：RDAP Query Format"
    url: "https://www.rfc-editor.org/rfc/rfc9082"
  - name: "RFC 9083：JSON Responses for RDAP"
    url: "https://www.rfc-editor.org/rfc/rfc9083"
  - name: "RFC 9224：Finding the Authoritative RDAP Service"
    url: "https://www.rfc-editor.org/rfc/rfc9224"
  - name: "IANA RDAP Bootstrap（ASN）"
    url: "https://data.iana.org/rdap/asn.json"
  - name: "IANA Autonomous System (AS) Numbers"
    url: "https://www.iana.org/assignments/as-numbers/as-numbers.xhtml"
  - name: "NRO：Regional Internet Registries"
    url: "https://www.nro.net/about/rirs/"
  - name: "RFC 5398：AS Number Reservation for Documentation Use"
    url: "https://www.rfc-editor.org/rfc/rfc5398"
related: ["/ip-check/", "/knowledge/datacenter-ip/", "/knowledge/residential-ip/", "/knowledge/native-ip/", "/network-lab/exit-consistency/"]
---

## 什么是 ASN

互联网由成千上万个独立运营的网络组成，每个网络对外有统一的路由策略，这样的网络称为**自治系统**（Autonomous System，AS）。每个自治系统有一个唯一编号，即 **ASN**。RFC 1930 给出了 AS 的定义和申请原则。

ASN 最初是 16 位数字，后来随着网络数量增长扩展为 32 位（RFC 6793）。ASN 64496–64511 与 65536–65551 被保留用于文档和示例（RFC 5398），本页示例将使用这些编号。

知道一个 IP 属于哪个 ASN，就能大致了解它由谁运营：家庭宽带运营商、移动网络、云服务商、托管机房还是企业网络。

## ASN 由谁分配

IANA 负责全球编号资源的顶层管理，并把 ASN 和 IP 地址块分配给五个**区域互联网注册管理机构**（RIR）：

- **AFRINIC**：非洲地区
- **APNIC**：亚太地区
- **ARIN**：北美地区
- **LACNIC**：拉丁美洲及加勒比地区
- **RIPE NCC**：欧洲、中东及中亚部分地区

RIR 再把资源分配给运营商或组织，并维护对应的注册数据库。

## RDAP：结构化的注册数据查询

过去查询注册信息主要依靠 WHOIS，它返回的是格式不统一的纯文本。**RDAP**（注册数据访问协议）是其现代替代方案：

- RFC 9082 规定了查询格式，例如查询自治系统时使用 `autnum/<编号>` 路径；
- RFC 9083 规定了 JSON 响应格式，自治系统对象包含编号起止范围、名称、类型、国家、状态、关联实体、事件记录等字段；
- RFC 9224 规定了如何找到负责某个编号的 RDAP 服务。

## 本页工具如何工作

1. **读取 IANA 引导文件**：IANA 发布了 ASN 的 RDAP 引导文件（bootstrap），其中列出各个 ASN 区间分别由哪个 RIR 的 RDAP 服务负责；
2. **定位权威服务**：工具根据你输入的 ASN 或 IP，在引导文件中找到对应 RIR 的 RDAP 地址，并只访问白名单内的官方 HTTPS 服务；
3. **获取并整理数据**：向该 RIR 发起 RDAP 查询，提取组织名、注册国家、地址前缀、注册与更新时间等字段；
4. **补充数据源**：如果站点配置了其他数据提供方（例如路由前缀或网络类型数据），会一并展示，并注明来源；未配置的数据源显示为“数据源未配置”。

## 如何阅读查询结果

### 组织名称

RDAP 中的名称是注册时填写的组织信息，可能是公司法定名称、品牌名或简称。同一家公司可能持有多个 ASN，名称也可能因并购而与当前品牌不一致。

### 地址前缀

查询 IP 时，结果会显示它所属的地址段，例如 `203.0.113.0/24` 或 `2001:db8::/32`（均为文档示例）。前缀越短，覆盖的地址越多。注册数据里的分配块和实际在路由中宣告的前缀不一定相同。

### 注册国家

注册国家表示资源持有者的登记地，不等于地址的实际使用位置。一个在甲地注册的网络，完全可以在乙地部署服务器。注册国家与地理位置一致，也不能单独证明地址属于原生住宅网络。

### 网络类型的判断

例如 AS64500 若登记为某云服务商，可以推断其地址大概率用于托管服务。但托管网络有大量正当用途，不能直接等同于风险；运营商级 ASN 中也可能混有企业专线和托管业务。相关概念见 [机房 IP](/knowledge/datacenter-ip/) 与 [住宅 IP](/knowledge/residential-ip/)。

## 与其他检测项的配合

ASN 查询适合作为核查的起点：先确认地址属于哪个网络，再结合 [IP 检测工具](/ip-check/) 中的信誉信号、地理位置和出口一致性结果综合判断。比较两个出口（例如 IPv4 与 IPv6）是否同属一个运营者时，ASN 比城市级定位更可靠。

## 研究限制与说明

- RDAP 数据由各 RIR 及资源持有者维护，可能存在延迟、缺失或与实际使用不一致的情况。
- 引导文件会定期更新，本工具会缓存一段时间，极少数新分配的编号可能暂时查不到。
- 示例中的 ASN 与地址均为文档保留值，不对应真实网络。
- ASN 信息只能说明网络归属，不代表安全性，也不能预测任何平台的访问结果。
