/**
 * 16 项检测任务的定义，以及把真实观测结果映射为任务状态的纯函数（可单元测试）。
 * 原则：未知、超时、未配置、接口报错一律不得映射为 pass。
 */
import { IP_TYPE_LABEL, type CheckStatus, type IntelligenceResult, type ProviderRun, type ProviderState } from '../types';

export type TaskId =
  | 'exit' | 'geo' | 'asn' | 'rdap' | 'iptype' | 'native' | 'anon' | 'abuse'
  | 'blacklist' | 'ipfamily' | 'dns' | 'webrtc' | 'multiexit' | 'latency' | 'browser' | 'connectivity';

export interface TaskDef {
  id: TaskId;
  name: string;
  /** 是否属于目标地址的公开情报（手动查询模式下可用） */
  intel: boolean;
  limitation: string;
}

export const TASKS: TaskDef[] = [
  { id: 'exit', name: '出口 IP 检测', intel: false, limitation: '显示的是本站服务器实际观察到的地址；分流规则可能让其他网站看到不同出口。' },
  { id: 'geo', name: '多库地理定位', intel: true, limitation: '定位数据库给出的是估计位置，城市级精度有限；不同数据库可能共享上游数据。' },
  { id: 'asn', name: 'ASN 查询', intel: true, limitation: 'ASN 表示宣告该网段的网络，不直接说明地址的用途或使用者。' },
  { id: 'rdap', name: 'RDAP 注册资料', intel: true, limitation: '注册资料反映网段的分配与管理者，可能与实际使用地不同，且可能更新滞后。' },
  { id: 'iptype', name: 'IP 类型判断', intel: true, limitation: '类型来自数据源分类，各家定义不同；类型本身不代表恶意或安全。' },
  { id: 'native', name: '原生属性核查', intel: true, limitation: '注册国家与定位国家一致只是必要条件，不能单独证明该地址属于原生住宅网络。' },
  { id: 'anon', name: '匿名网络标记', intel: true, limitation: 'VPN / 代理 / Tor 标记说明数据库的归类，不等同于欺诈或恶意；未覆盖的子类不代表没有。' },
  { id: 'abuse', name: 'IP 滥用信誉', intel: true, limitation: '只反映统计期内向数据源提交的举报，没有举报不等于从未被滥用。' },
  { id: 'blacklist', name: 'IP 黑名单检查', intel: true, limitation: '只查询本站有合法查询权限的名单；未查询的名单不在结论范围内。' },
  { id: 'ipfamily', name: 'IPv4 / IPv6', intel: false, limitation: '需要分别只解析到 A / AAAA 记录的探针主机名；单栈网络无法得到另一协议结果是正常的。' },
  { id: 'dns', name: 'DNS 环境', intel: false, limitation: '解析器所在地与出口不同不一定是泄漏；需要自建权威 DNS 设施才能观测。' },
  { id: 'webrtc', name: 'WebRTC 检测', intel: false, limitation: '在浏览器本地执行；未返回公网候选地址不能证明不存在泄漏。' },
  { id: 'multiexit', name: '多出口一致性', intel: false, limitation: '需要多个受控检测端点；分流、负载均衡都可能造成不一致。' },
  { id: 'latency', name: '网络请求延迟', intel: false, limitation: '测量浏览器到本站边缘节点的往返时间，不代表到其他网站的延迟或带宽。' },
  { id: 'browser', name: '浏览器环境', intel: false, limitation: '语言与时区仅作为环境信息展示，不作为风险依据；全部在本地计算。' },
  { id: 'connectivity', name: '服务连通性', intel: false, limitation: '只判断公开资源在网络层是否可达，不代表账号可用、功能可用或符合服务条款。' },
];

export interface TaskState {
  status: CheckStatus;
  summary: string;
  details: string[];
}

export function providerStateToStatus(s: ProviderState): CheckStatus {
  switch (s) {
    case 'ok': return 'pass';
    case 'not_configured': return 'not_configured';
    case 'timeout': return 'timeout';
    case 'skipped': return 'unsupported';
    default: return 'unknown';
  }
}

const runOf = (intel: IntelligenceResult, id: ProviderRun['id']) => intel.providers.find((p) => p.id === id);

/** 多个数据源都没有结果时，给出最能说明原因的状态（未配置优先于未知） */
function missingStatus(runs: (ProviderRun | undefined)[]): { status: CheckStatus; reason: string } {
  const valid = runs.filter((r): r is ProviderRun => !!r && r.state !== 'skipped');
  if (valid.length === 0) return { status: 'unsupported', reason: '当前模式下没有可用的数据源' };
  if (valid.every((r) => r.state === 'not_configured')) return { status: 'not_configured', reason: valid.map((r) => `${r.name}：${r.message}`).join('；') };
  if (valid.some((r) => r.state === 'timeout')) return { status: 'timeout', reason: valid.filter((r) => r.state !== 'ok').map((r) => `${r.name}：${r.message}`).join('；') };
  return { status: 'unknown', reason: valid.filter((r) => r.state !== 'ok').map((r) => `${r.name}：${r.message}`).join('；') || '数据源未返回相关字段' };
}

const country = (c: string | null) => c ?? '未知';

export function deriveIntelTasks(intel: IntelligenceResult): Partial<Record<TaskId, TaskState>> {
  const out: Partial<Record<TaskId, TaskState>> = {};
  const geoRuns = [runOf(intel, 'cloudflare'), runOf(intel, 'ipinfo'), runOf(intel, 'maxmind'), runOf(intel, 'abuseipdb')];

  // 多库地理定位
  {
    const obs = intel.geo.filter((g) => g.country);
    const details = obs.map((g) => `${g.source}：${[g.country, g.region, g.city].filter(Boolean).join(' · ')}`);
    if (obs.length === 0) {
      const m = missingStatus(geoRuns);
      out.geo = { status: m.status, summary: '没有可用的定位来源', details: [m.reason] };
    } else if (obs.length === 1) {
      out.geo = { status: 'unknown', summary: `仅 1 个定位来源（${country(obs[0]!.country)}），无法交叉对比`, details };
    } else {
      const set = new Set(obs.map((g) => g.country));
      out.geo = set.size === 1
        ? { status: 'pass', summary: `${obs.length} 个来源国家一致：${[...set][0]}`, details }
        : { status: 'hint', summary: `来源之间国家不一致：${[...set].join(' / ')}`, details: [...details, '常见于新分配网段或广播网段，需结合 RDAP 判断。'] };
    }
  }

  // ASN
  if (intel.asn.number !== null) {
    out.asn = { status: 'pass', summary: `AS${intel.asn.number}${intel.asn.org ? ` · ${intel.asn.org}` : ''}`, details: [`来源：${intel.asn.source}`] };
  } else {
    const m = missingStatus([runOf(intel, 'cloudflare'), runOf(intel, 'ipinfo'), runOf(intel, 'maxmind')]);
    out.asn = { status: m.status, summary: '未取得 ASN', details: [m.reason] };
  }

  // RDAP
  {
    const run = runOf(intel, 'rdap');
    const r = intel.rdap;
    if (r) {
      out.rdap = {
        status: 'pass',
        summary: `${r.registry ?? ''} ${r.prefix ?? ''}`.trim() || '已取得注册资料',
        details: [
          `网段名称：${r.name ?? '—'}`,
          `注册组织：${r.org ?? '—'}`,
          `注册国家：${r.country ?? '—'}`,
          `注册时间：${r.registered?.slice(0, 10) ?? '—'}；最近变更：${r.lastChanged?.slice(0, 10) ?? '—'}`,
        ],
      };
    } else {
      const m = missingStatus([run]);
      out.rdap = { status: m.status, summary: '未取得 RDAP 资料', details: [m.reason] };
    }
  }

  // IP 类型
  {
    const t = intel.ipType;
    if (t.value === 'unknown') {
      const m = missingStatus([runOf(intel, 'ipinfo'), runOf(intel, 'maxmind'), runOf(intel, 'abuseipdb')]);
      out.iptype = { status: m.status === 'pass' ? 'unknown' : m.status, summary: '无法判断网络类型', details: [...t.basis, m.reason] };
    } else {
      const neutral = t.value === 'hosting' || t.value === 'business';
      out.iptype = {
        status: neutral ? 'hint' : 'pass',
        summary: IP_TYPE_LABEL[t.value],
        details: [...t.basis, ...(neutral ? ['托管 / 商业网络本身不代表风险，但部分平台可能要求额外验证。'] : [])],
      };
    }
  }

  // 原生属性
  {
    const regCountry = intel.rdap?.country ?? null;
    const geoCountry = intel.geo.find((g) => g.country)?.country ?? null;
    if (!regCountry || !geoCountry) {
      out.native = { status: 'unknown', summary: '缺少注册国家或定位国家，无法核查', details: [`注册国家：${regCountry ?? '—'}；定位国家：${geoCountry ?? '—'}`] };
    } else if (regCountry === geoCountry) {
      out.native = { status: 'pass', summary: `注册国家与定位国家一致（${regCountry}）`, details: ['这只满足“原生”的必要条件，不能单独证明是原生住宅网络。'] };
    } else {
      out.native = { status: 'hint', summary: `注册 ${regCountry} ≠ 定位 ${geoCountry}`, details: ['可能是在其他地区注册、在此地宣告使用的网段（常称“广播 IP”），也可能是定位数据库滞后。'] };
    }
  }

  // 匿名网络
  {
    const a = intel.signals.anonymity;
    const labels: Record<keyof typeof a, string> = { tor: 'Tor', vpn: 'VPN', proxy: '公开代理', relay: '隐私中继' };
    const keys = Object.keys(a) as (keyof typeof a)[];
    const covered = keys.filter((k) => a[k] !== null);
    const flagged = keys.filter((k) => a[k] === true);
    const details = keys.map((k) => `${labels[k]}：${a[k] === null ? '未覆盖' : a[k] ? '已标记' : '未标记'}`);
    if (flagged.length) out.anon = { status: 'risk', summary: `被标记为：${flagged.map((k) => labels[k]).join('、')}`, details };
    else if (covered.length === 0) {
      const m = missingStatus([runOf(intel, 'tor'), runOf(intel, 'ipinfo')]);
      out.anon = { status: m.status, summary: '匿名网络分类数据源不可用', details: [...details, m.reason] };
    } else if (covered.length < keys.length) out.anon = { status: 'hint', summary: `已覆盖 ${covered.map((k) => labels[k]).join('、')}，未发现标记；其余子类未覆盖`, details };
    else out.anon = { status: 'pass', summary: '已覆盖的匿名网络分类中未发现标记', details };
  }

  // 滥用
  {
    const ab = intel.signals.abuse;
    if (!ab) {
      const m = missingStatus([runOf(intel, 'abuseipdb')]);
      out.abuse = { status: m.status, summary: '未取得滥用记录', details: [m.reason] };
    } else {
      const details = [`置信度 ${ab.confidence}%`, `90 天内举报 ${ab.totalReports} 次，来自 ${ab.distinctUsers} 个举报者`, `最近举报：${ab.lastReportedAt?.slice(0, 10) ?? '无'}`];
      out.abuse = ab.confidence >= 25
        ? { status: 'risk', summary: `滥用置信度 ${ab.confidence}%`, details }
        : ab.confidence > 0 || ab.totalReports > 0
          ? { status: 'hint', summary: `存在少量举报（置信度 ${ab.confidence}%）`, details }
          : { status: 'pass', summary: '统计期内无举报记录', details };
    }
  }

  // 黑名单
  {
    const bl = intel.signals.blacklist;
    if (!bl) {
      const m = missingStatus([runOf(intel, 'dnsbl')]);
      out.blacklist = { status: m.status, summary: '未执行黑名单查询', details: [m.reason] };
    } else {
      out.blacklist = bl.listed.length
        ? { status: 'risk', summary: `命中 ${bl.listed.length} 个名单`, details: [`命中：${bl.listed.join('、')}`, `已查询：${bl.checked.join('、')}`] }
        : { status: 'pass', summary: `已查询 ${bl.checked.length} 个名单，未命中`, details: [`已查询：${bl.checked.join('、')}`] };
    }
  }

  return out;
}
