/** Pages Functions 环境变量与绑定（密钥只存在于服务端） */
export interface Env {
  SITE_ORIGIN?: string;
  ALLOWED_ORIGINS?: string;
  SCORING_VERSION?: string;

  IPINFO_TOKEN?: string;
  MAXMIND_ACCOUNT_ID?: string;
  MAXMIND_LICENSE_KEY?: string;
  /** geolite（GeoLite 免费 Web 服务）或 geoip2（付费 GeoIP2 Web 服务） */
  MAXMIND_SERVICE?: string;
  ABUSEIPDB_API_KEY?: string;
  /** Spamhaus Data Query Service 密钥 */
  SPAMHAUS_DQS_KEY?: string;
  /** 额外 DNSBL：`名称=zone` 逗号分隔，仅填写已确认使用条款允许的名单 */
  DNSBL_ZONES?: string;
  /** 设为 "false" 可停用 */
  ENABLE_TOR_LIST?: string;
  ENABLE_RDAP?: string;

  /** 自建 DNS 检测设施结果接口（https），见 docs/API-PROVIDER-SETUP.md */
  DNS_PROBE_RESULTS_URL?: string;
  DNS_PROBE_RESULTS_TOKEN?: string;

  /** 用于缓存键与限流键的 IP 哈希盐 */
  IP_HASH_SALT?: string;
  /** IndexNow 验证密钥 */
  INDEXNOW_KEY?: string;

  IP_CACHE?: KVNamespaceLike;
}

/** 只用到 KV 的 get/put，避免函数类型检查依赖完整绑定类型 */
export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export const enabled = (v: string | undefined, dflt = true) =>
  v === undefined || v === '' ? dflt : !['false', '0', 'no', 'off'].includes(v.toLowerCase());
