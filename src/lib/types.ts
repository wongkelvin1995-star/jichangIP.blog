/** 全站共享的数据结构：检测状态、数据源结果、情报结果 */

export const CHECK_STATUSES = [
  'pending',
  'running',
  'pass',
  'hint',
  'risk',
  'unknown',
  'unsupported',
  'timeout',
  'not_configured',
] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];

export const STATUS_LABEL: Record<CheckStatus, string> = {
  pending: '等待检测',
  running: '正在检测',
  pass: '检测通过',
  hint: '存在提示',
  risk: '存在风险信号',
  unknown: '结果未知',
  unsupported: '暂不支持',
  timeout: '请求超时',
  not_configured: '数据源未配置',
};

/** 状态图标（文字符号，与颜色同时出现，不单靠颜色区分） */
export const STATUS_ICON: Record<CheckStatus, string> = {
  pending: '○',
  running: '◌',
  pass: '✓',
  hint: '!',
  risk: '✕',
  unknown: '?',
  unsupported: '–',
  timeout: '⧗',
  not_configured: '⚙',
};

export type ProviderId =
  | 'cloudflare'
  | 'ipinfo'
  | 'maxmind'
  | 'abuseipdb'
  | 'rdap'
  | 'tor'
  | 'dnsbl';

/** 单个数据源调用状态 */
export type ProviderState = 'ok' | 'not_configured' | 'timeout' | 'error' | 'rate_limited' | 'skipped';

export interface ProviderRun {
  id: ProviderId;
  name: string;
  state: ProviderState;
  latencyMs: number | null;
  message: string;
  /** 是否会把 IP 发送给第三方 */
  thirdParty: boolean;
  docs: string;
}

export interface GeoObservation {
  source: ProviderId;
  country: string | null;
  region: string | null;
  city: string | null;
}

export type IpTypeValue = 'residential' | 'mobile' | 'hosting' | 'business' | 'education' | 'unknown';

export const IP_TYPE_LABEL: Record<IpTypeValue, string> = {
  residential: '住宅 / 固定宽带',
  mobile: '移动网络',
  hosting: '数据中心 / 托管',
  business: '商业 / 企业网络',
  education: '教育 / 科研网络',
  unknown: '未知',
};

export interface IpTypeJudgement {
  value: IpTypeValue;
  basis: string[];
}

export interface RdapSummary {
  registry: string | null;
  handle: string | null;
  name: string | null;
  country: string | null;
  prefix: string | null;
  org: string | null;
  registered: string | null;
  lastChanged: string | null;
}

/** 规范化后的风险信号（评分引擎输入） */
export interface ReputationSignals {
  /** 历史滥用：null = 未覆盖 */
  abuse: { confidence: number; totalReports: number; distinctUsers: number; lastReportedAt: string | null } | null;
  /** 匿名网络：各子信号 null = 未覆盖 */
  anonymity: {
    tor: boolean | null;
    vpn: boolean | null;
    proxy: boolean | null;
    relay: boolean | null;
  };
  /** 托管网络：null = 未覆盖 */
  hosting: boolean | null;
  /** 黑名单：null = 未覆盖；数组为命中的名单 */
  blacklist: { checked: string[]; listed: string[] } | null;
}

export interface IntelligenceResult {
  subject: { ip: string; family: 4 | 6; mode: 'self' | 'manual' };
  observedAt: string;
  scoringVersion: string;
  providers: ProviderRun[];
  asn: { number: number | null; org: string | null; source: ProviderId | null };
  geo: GeoObservation[];
  rdap: RdapSummary | null;
  ipType: IpTypeJudgement;
  usageTypeRaw: string | null;
  signals: ReputationSignals;
}
