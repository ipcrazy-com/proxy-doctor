![proxy-doctor — 高性能异步代理基准测试 CLI](assets/banner.png)

**Language:** [English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Русский](README.ru.md)

# proxy-doctor

[![CI](https://github.com/ipcrazy-com/proxy-doctor/actions/workflows/ci.yml/badge.svg)](https://github.com/ipcrazy-com/proxy-doctor/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@ipcrazy/proxy-doctor?style=flat-square&color=cb3837)](https://www.npmjs.com/package/@ipcrazy/proxy-doctor)
[![PyPI](https://img.shields.io/pypi/v/ipcrazy-proxy-doctor?style=flat-square&color=3775a9)](https://pypi.org/project/ipcrazy-proxy-doctor/)
[![Node 18+](https://img.shields.io/badge/Node-18+-16a34a?style=flat-square)](https://nodejs.org/)
[![Python 3.10+](https://img.shields.io/badge/Python-3.10+-2563eb?style=flat-square)](https://www.python.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-059669?style=flat-square)](./LICENSE)
[![IPCrazy Tools](https://img.shields.io/badge/Web_Tools-ipcrazy.com/tools-0f172a?style=flat-square)](https://ipcrazy.com/tools)
[![X @IPCrazy_com](https://img.shields.io/badge/X-@IPCrazy__com-000000?style=flat-square&logo=x)](https://x.com/IPCrazy_com)

**`proxy-doctor`** 是一款快速、不绑定特定供应商的异步命令行工具，用于在终端或 CI/CD 流水线中检测、审计和压测 **HTTP**、**HTTPS** 和 **SOCKS5 (`socks5h://`)** 代理。

几秒内即可完成整个代理池体检：可用性、延迟分位数（`p50 / p95`）、出口 IP 与地理位置、ASN/ISP 归属、机房/托管商标记、透明代理头（`Via` / `Forwarded` / `X-Forwarded-For`）以及 `socks5://` 本地 DNS 解析告警——并内置**凭据自动脱敏**，确保账号密码不会泄露到终端日志、JSON 或 CSV 报表中。

---

## 核心特性与诊断规则

- **Node.js & Python 双栈一致**：同时发布于 **Node.js 18+**（`@ipcrazy/proxy-doctor`）与 **Python 3.10+**（`ipcrazy-proxy-doctor`），命令行参数、输出格式与退出码完全一致。
- **高并发异步引擎**：支持自定义 `--concurrency`（并发数）、`--timeout`（超时）、`--retries`（重试次数）和 `--rounds`（多轮检测，用于评估动态住宅代理池的出口 IP 轮换去重率）。
- **内置出口纯净度与配置诊断**：
  - `DATACENTER_ASN` — 当出口 IP 归属于云厂商或机房/托管 ASN 时发出提示，便于区分原生 ISP/住宅与数据中心出口。
  - `TRANSPARENT_HEADER` — 检测诊断端回显的透明代理转发头（`Via`、`Forwarded`、`X-Forwarded-For`）。
  - `LOCAL_DNS_RISK` — 检测到使用 `socks5://`（本地解析域名）时给出风险提示，建议改为 `socks5h://` 以在代理端完成远端 DNS 解析。
  - **凭据自动脱敏** — 在终端表格、JSON、CSV 报告以及 `HTTP 407` 认证错误日志中自动将 `user:pass` 掩码为 `***`。
- **CI/CD 与自动化友好**：对齐的彩色终端表格、结构化 `--json`、`--csv` 导出（文件或标准输出）、`--live-only` 仅保留存活节点、标准输入管道（`-f -`）以及 `--min-pass-rate` 通过率门禁。

---

## 安装方式

### Node.js / npm（支持 `npx` 免安装直接运行）

```bash
# 免安装直接运行
npx @ipcrazy/proxy-doctor --direct

# 或全局安装
npm install -g @ipcrazy/proxy-doctor
```

### Python / PyPI

```bash
# 使用 pip 安装
pip install ipcrazy-proxy-doctor

# 或使用 uvx 临时运行
uvx --from ipcrazy-proxy-doctor proxy-doctor --direct
```

### 从源码安装（开发模式）

```bash
git clone https://github.com/ipcrazy-com/proxy-doctor.git
cd proxy-doctor
pip install -e ".[dev]"
```

---

## 支持的代理格式

`proxy-doctor` 支持通过命令行参数、`--file` 文件或标准输入（`-f -`）传入完整 URL 与常见简写格式，并自动忽略空行及 `#` 注释行。

| 格式 | 示例 | 说明 |
| --- | --- | --- |
| 完整 HTTP URL | `http://user:pass@proxy.example.com:8080` | 标准 HTTP 代理 |
| 完整 HTTPS URL | `https://user:pass@proxy.example.com:8443` | TLS 加密 HTTP 代理 |
| 完整 SOCKS5h URL | `socks5h://user:pass@static.ipcrazy.com:6616` | **推荐** — 由代理端执行远端 DNS 解析 |
| 完整 SOCKS5 URL | `socks5://user:pass@static.ipcrazy.com:6616` | 本地 DNS 解析，会触发 `LOCAL_DNS_RISK` 告警 |
| 认证简写 | `user:pass@host:port` | 使用 `--default-scheme`（默认 `http`） |
| 冒号四段简写 | `host:port:user:pass` | 常见供应商导出格式；使用 `--default-scheme` |
| 无认证简写 | `host:port` | 使用 `--default-scheme`（默认 `http`） |

> **提示：** 当批量检测 `host:port:user:pass` 简写格式的 SOCKS5 列表时，请加上 `--default-scheme socks5h`。

---

## 实用场景示例

### 1. 本机直连自检（零配置）

不经过代理，直接检测当前网络的出口 IP、ASN/ISP 与基线延迟：

```bash
proxy-doctor --direct
```

### 2. 检测单个静态 ISP 代理

使用 `socks5h://`（远端 DNS）审计出口纯净度、地理位置、ASN 与延迟：

```bash
proxy-doctor "socks5h://YOUR_USER:YOUR_PASS@static.ipcrazy.com:6616"
```

### 3. 动态住宅代理多轮轮换压测（`--rounds 5`）

连续检测 5 轮，统计唯一出口 IP 数量与 `p50 / p95` 延迟分布：

```bash
proxy-doctor "socks5h://YOUR_USER:YOUR_PASS@gate.ipcrazy.com:2000" --rounds 5 --concurrency 5
```

### 4. 批量检测代理文件（`--file`）

准备 `proxies.txt`（支持 `#` 注释与混合格式）：

```text
# 静态 ISP 节点
socks5h://user1:pass1@static.ipcrazy.com:6616
http://user2:pass2@proxy.example.com:8080

# 四段简写格式（沿用 --default-scheme）
gate.ipcrazy.com:2000:user3:pass3
```

并发执行批量体检：

```bash
proxy-doctor --file proxies.txt --concurrency 20 --timeout 10 --retries 1
```

### 5. 通过标准输入管道传入（`-f -`）

从其他命令、密钥管理工具或过滤脚本直接流式传入代理列表：

```bash
cat proxies.txt | proxy-doctor -f - --default-scheme socks5h --concurrency 20
```

### 6. 仅输出存活节点的 JSON（`--live-only --json`）

过滤出可用代理并以 JSON 输出，方便配合 `jq` 或下游脚本处理：

```bash
proxy-doctor --file proxies.txt --live-only --json
```

### 7. 导出 CSV 报告（`--csv`）

写入本地 CSV 文件，或使用 `--csv -` 直接输出到标准输出：

```bash
# 保存为 CSV 文件（同时在终端展示汇总表）
proxy-doctor --file proxies.txt --concurrency 20 --csv report.csv

# 直接将 CSV 输出到标准输出
proxy-doctor --file proxies.txt --csv - > report.csv
```

### 8. CI/CD 通过率门禁（`--min-pass-rate`）

当代理池存活率低于 95% 时返回退出码 `1`，用于自动化巡检或发布门禁：

```bash
proxy-doctor --file proxies.txt --concurrency 20 --retries 1 --min-pass-rate 95 --no-color
```

---

## 终端输出示例

```text
STATUS  PROXY                            LATENCY  EXIT IP         GEO         ISP / ASN                NOTES
------  -------------------------------  -------  --------------  ----------  -----------------------  ---------
LIVE    socks5h://***@static.ipcrazy...  142 ms   203.0.113.42    US/Ashburn  AS7018 AT&T Services     Clean ISP
LIVE    socks5h://***@gate.ipcrazy.c...  268 ms   198.51.100.19   GB/London   AS2856 British Telecom   Clean ISP
FAIL    http://***@bad-proxy.example...  -        -               -           -                        HTTP 407 Proxy Authentication Required (credentials redacted)

Summary: 2/3 live (66.7%) | 2 unique exits | p50=205 ms | p95=262 ms
Web diagnostics & DNS/WebRTC leak tests: https://ipcrazy.com/tools
```

---

## 命令行参数完整列表

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `proxies...` | — | 一个或多个代理 URL 或简写条目（位置参数） |
| `-f, --file <path>` | — | 按行读取代理列表文件（传 `-` 表示读取标准输入 stdin） |
| `--direct` | `false` | 不使用代理，直接探测当前本机出口网络 |
| `--default-scheme <name>` | `http` | 未包含 `://` 时的默认协议（`http`、`https`、`socks5`、`socks5h`） |
| `--check-url <url>` | `https://ipcrazy.com/api/tools/my-ip` | 自定义 JSON 或纯文本 IP 诊断接口 |
| `--fast` | `false` | 使用极简纯文本接口 `https://ipcrazy.com/api/v1/ip` 测试纯 RTT 延迟 |
| `-c, --concurrency <n>` | `10` | 最大并发探测数 |
| `-t, --timeout <sec>` | `12.0` | 单次请求超时时间（秒） |
| `-r, --retries <n>` | `0` | 临时网络错误时的重试次数 |
| `--rounds <n>` | `1` | 重复探测列表的轮数，用于评估轮换与稳定性 |
| `--live-only` | `false` | 仅在表格、JSON、CSV 中输出通过（`LIVE`）的条目 |
| `--json` | `false` | 向标准输出打印结构化 JSON |
| `--csv <path>` | — | 将结果写入 CSV 文件（传 `-` 输出到标准输出） |
| `--min-pass-rate <pct>` | — | 当存活率低于 `<pct>`（百分比）时返回退出码 `1` |
| `--no-color` | `false` | 禁用终端 ANSI 颜色 |
| `-V, --version` | — | 显示版本号并退出 |
| `-h, --help` | — | 显示帮助信息并退出 |

---

## 输出数据结构（JSON & CSV）

### JSON 结构（`--json`）

```json
{
  "summary": {
    "total": 2,
    "live": 2,
    "dead": 0,
    "pass_rate_pct": 100.0,
    "unique_exits": 2,
    "min_ms": 142.3,
    "p50_ms": 205.2,
    "p95_ms": 261.8,
    "max_ms": 268.1
  },
  "results": [
    {
      "target": "socks5h://***@static.ipcrazy.com:6616",
      "scheme": "socks5h",
      "ok": true,
      "status_code": 200,
      "latency_ms": 142.3,
      "exit_ip": "203.0.113.42",
      "country": "US",
      "city": "Ashburn",
      "asn": "AS7018 AT&T Services",
      "isp": "AT&T Services",
      "hosting": false,
      "proxy_flag": false,
      "transparent_headers": [],
      "warnings": [],
      "error": ""
    }
  ]
}
```

### CSV 字段说明（`--csv`）

`ok`, `target`, `scheme`, `status_code`, `latency_ms`, `exit_ip`, `country`, `city`, `asn`, `isp`, `hosting`, `proxy_flag`, `warnings`, `error`

*（多条 `warnings` 以 `; ` 分隔；`target` 与 `error` 中的凭据均已自动脱敏。）*

---

## 故障排查与退出码

### 退出码说明

| 退出码 | 含义 |
| --- | --- |
| `0` | 成功：至少有 1 个代理存活（或满足 `--min-pass-rate` 阈值要求） |
| `1` | 检测未通过：无可用代理，或存活率低于 `--min-pass-rate` 设定值 |
| `2` | 参数或输入错误：无效的命令行选项、`--file` 文件不存在或未提供有效目标 |

### 常见问题

- **`HTTP 407 Proxy Authentication Required`**：请检查代理用户名、密码或 IP 白名单配置；错误日志中的凭据已被自动隐藏。
- **出现 `LOCAL_DNS_RISK` 提示**：请将协议从 `socks5://` 改为 `socks5h://`，使域名在代理服务器端完成解析。
- **出现 `DATACENTER_ASN` 提示**：当前出口 IP 归属于数据中心/云主机 ASN；若业务需要住宅或原生 ISP 出口，请切换对应线路。
- **高并发下频繁超时**：适当调低并发数（如 `-c 10`）、增大超时时间（如 `-t 20`），或开启重试（`-r 1`）。

---

## 免费浏览器端诊断工具

如需在真实浏览器中进行 WebRTC ICE 候选检测、多源 DNSBL 黑名单扫描或交互式 DNS 泄漏测试，可使用 IPCrazy 提供的 12 款免费在线工具：

- **[代理检测器](https://ipcrazy.com/tools/proxy-checker)** · **[IP 与 ASN 查询](https://ipcrazy.com/tools/ip-lookup)** · **[IP 黑名单检测](https://ipcrazy.com/tools/ip-blacklist-check)**
- **[DNS 泄漏测试](https://ipcrazy.com/tools/dns-leak-test)** · **[WebRTC 泄漏测试](https://ipcrazy.com/tools/webrtc-leak-test)** · **[IPv6 双栈测试](https://ipcrazy.com/tools/ipv6)**

访问全部工具：**[ipcrazy.com/tools](https://ipcrazy.com/tools)**。

### 官方开源 Chrome 代理切换插件（Manifest V3）

需要在 Chrome 浏览器中一键切换并验证 HTTP(S)/SOCKS5 代理？免费安装 **[IPCrazy Proxy（Chrome 应用商店）](https://chromewebstore.google.com/detail/ipcrazy-proxy/gconplafmabijincjjiocmlkbgilenoh)**（[功能介绍](https://ipcrazy.com/zh/chrome-extension) · [GitHub](https://github.com/ipcrazy-com/ipcrazy-proxy-extension)）— 免账号即可独立使用，支持 407 无弹窗自动鉴权、智能粘贴/CSV 批量导入与实时出口 IP 检测。

---

由 **[IPCrazy](https://ipcrazy.com)** 维护 — 全球动态住宅与原生静态 ISP 代理网络（[官方文档](https://docs.ipcrazy.com) · [Chrome 插件](https://chromewebstore.google.com/detail/ipcrazy-proxy/gconplafmabijincjjiocmlkbgilenoh) · [在线工具](https://ipcrazy.com/tools) · [X @IPCrazy_com](https://x.com/IPCrazy_com) · `hi@ipcrazy.com`）。
