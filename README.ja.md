![proxy-doctor — 高速非同期プロキシベンチマーク CLI](assets/banner.png)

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

**`proxy-doctor`** は、ターミナルや CI/CD パイプラインから **HTTP**、**HTTPS**、**SOCKS5 (`socks5h://`)** プロキシの疎通確認・品質監査・ベンチマークを行う、高速かつプロバイダー非依存の非同期 CLI ツールです。

あらゆるプロキシリストを数秒で診断します。死活監視、`p50 / p95` レイテンシ、出口 IP・地域情報、ASN/ISP 属性、データセンター/ホスティング判定、透過プロキシヘッダー（`Via` / `Forwarded` / `X-Forwarded-For`）、および `socks5://` におけるローカル DNS 解決リスクの警告に対応。さらに**認証情報の自動マスキング機能**を備えており、ユーザー名やパスワードがログ・JSON・CSV に漏洩することはありません。

---

## 主な機能と診断チェック

- **Node.js / Python デュアルランタイム対応**：**Node.js 18+**（`@ipcrazy/proxy-doctor`）と **Python 3.10+**（`ipcrazy-proxy-doctor`）の両方で同一のフラグ・出力スキーマ・終了コードを提供します。
- **高並列非同期エンジン**：`--concurrency`（同時実行数）、`--timeout`（タイムアウト）、`--retries`（リトライ回数）、`--rounds`（動的レジデンシャルプールの IP ローテーション計測用の反復回数）を柔軟に設定可能です。
- **出口品質・設定診断リント**：
  - `DATACENTER_ASN` — レジデンシャルや ISP 回線を想定している場合に、クラウド・ホスティング・データセンター系 ASN の出口 IP を検出して警告します。
  - `TRANSPARENT_HEADER` — 診断エンドポイントから返された透過プロキシ転送ヘッダー（`Via`、`Forwarded`、`X-Forwarded-For`）を検出します。
  - `LOCAL_DNS_RISK` — `socks5://`（ローカル側で名前解決を行う設定）を検出し、プロキシ側でリモート DNS 解決を行う `socks5h://` への切り替えを推奨します。
  - **認証情報の自動マスキング** — ターミナル表、JSON、CSV、`HTTP 407` 認証エラー出力のすべてにおいて `user:pass` を自動的に `***` へ置換します。
- **CI/CD・自動化に最適**：整列されたカラー表示テーブル、構造化 `--json`、`--csv` 出力（ファイルまたは標準出力）、`--live-only` フィルタリング、標準入力パイプ（`-f -`）、`--min-pass-rate` 合格率ゲートをサポートします。

---

## インストール

### Node.js / npm（`npx` でインストール不要実行）

```bash
# インストールせずにそのまま実行
npx @ipcrazy/proxy-doctor --direct

# グローバルインストールする場合
npm install -g @ipcrazy/proxy-doctor
```

### Python / PyPI

```bash
# pip でインストール
pip install ipcrazy-proxy-doctor

# uvx で一時実行する場合
uvx --from ipcrazy-proxy-doctor proxy-doctor --direct
```

### ソースからインストール（開発用）

```bash
git clone https://github.com/ipcrazy-com/proxy-doctor.git
cd proxy-doctor
pip install -e ".[dev]"
```

---

## 対応プロキシ形式

CLI 引数、`--file`、または標準入力（`-f -`）から標準 URL および一般的な省略形式を受け付けます。空行と `#` で始まるコメント行は自動的に無視されます。

| 形式 | 例 | 説明 |
| --- | --- | --- |
| HTTP URL | `http://user:pass@proxy.example.com:8080` | 標準 HTTP プロキシ |
| HTTPS URL | `https://user:pass@proxy.example.com:8443` | TLS 暗号化 HTTP プロキシ |
| SOCKS5h URL | `socks5h://user:pass@static.ipcrazy.com:6616` | **推奨** — リモート DNS 解決 |
| SOCKS5 URL | `socks5://user:pass@static.ipcrazy.com:6616` | ローカル DNS 解決（`LOCAL_DNS_RISK` 警告が発生） |
| 認証付き省略形式 | `user:pass@host:port` | `--default-scheme` を適用（既定: `http`） |
| コロン区切り省略形式 | `host:port:user:pass` | 一般的なエクスポート形式（`--default-scheme` を適用） |
| 認証なし省略形式 | `host:port` | `--default-scheme` を適用（既定: `http`） |

> **ヒント：** `host:port:user:pass` 形式の SOCKS5 リストを一括検証する場合は、`--default-scheme socks5h` を指定してください。

---

## 実践レシピ

### 1. 直接接続のセルフテスト（設定不要）

プロキシを介さず、現在の出口 IP・ASN/ISP・ベースライン遅延を確認します。

```bash
proxy-doctor --direct
```

### 2. 単一の静的 ISP プロキシを診断

`socks5h://`（リモート DNS）を使用して出口 IP のクリーン度、地域、ASN、レイテンシを検証します。

```bash
proxy-doctor "socks5h://YOUR_USER:YOUR_PASS@static.ipcrazy.com:6616"
```

### 3. 動的レジデンシャルプロキシのローテーション計測（`--rounds 5`）

5 ラウンド連続でプローブし、ユニーク出口 IP 数と `p50 / p95` レイテンシを測定します。

```bash
proxy-doctor "socks5h://YOUR_USER:YOUR_PASS@gate.ipcrazy.com:2000" --rounds 5 --concurrency 5
```

### 4. プロキシリストファイルの一括テスト（`--file`）

`proxies.txt` を用意します（`#` コメント行と複数形式の混在に対応）：

```text
# 静的 ISP ノード
socks5h://user1:pass1@static.ipcrazy.com:6616
http://user2:pass2@proxy.example.com:8080

# 省略形式（--default-scheme を使用）
gate.ipcrazy.com:2000:user3:pass3
```

並列で一括監査を実行します：

```bash
proxy-doctor --file proxies.txt --concurrency 20 --timeout 10 --retries 1
```

### 5. 標準入力からのパイプ連携（`-f -`）

他コマンドやシークレット管理ツールからプロキシリストを直接流し込みます：

```bash
cat proxies.txt | proxy-doctor -f - --default-scheme socks5h --concurrency 20
```

### 6. 稼働中プロキシのみを JSON 出力（`--live-only --json`）

`LIVE` なプロキシだけを抽出し、`jq` や後続スクリプトへ連携します：

```bash
proxy-doctor --file proxies.txt --live-only --json
```

### 7. CSV レポートの出力（`--csv`）

ファイルへ保存するか、`--csv -` で標準出力へ直接ストリーム出力します：

```bash
# ファイルに保存（ターミナルにも集計表を表示）
proxy-doctor --file proxies.txt --concurrency 20 --csv report.csv

# 標準出力に CSV を直接出力
proxy-doctor --file proxies.txt --csv - > report.csv
```

### 8. CI/CD 合格率ゲート（`--min-pass-rate`）

生存率が 95% を下回った場合に終了コード `1` を返し、CI ジョブや定期ヘルスチェックを失敗させます：

```bash
proxy-doctor --file proxies.txt --concurrency 20 --retries 1 --min-pass-rate 95 --no-color
```

---

## ターミナル出力例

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

## CLI オプション一覧

| オプション | 既定値 | 説明 |
| --- | --- | --- |
| `proxies...` | — | 1 つ以上のプロキシ URL または省略形式（位置引数） |
| `-f, --file <path>` | — | 1 行 1 件のプロキシファイルを読み込み（`-` で標準入力） |
| `--direct` | `false` | プロキシを使わず直接接続を診断 |
| `--default-scheme <name>` | `http` | `://` を省略した場合の既定スキーム（`http`, `https`, `socks5`, `socks5h`） |
| `--check-url <url>` | `https://ipcrazy.com/api/tools/my-ip` | 診断用 JSON またはプレーンテキスト IP エンドポイント |
| `--fast` | `false` | 純粋な RTT 計測用に軽量エンドポイント `https://ipcrazy.com/api/v1/ip` を使用 |
| `-c, --concurrency <n>` | `10` | 最大同時実行数 |
| `-t, --timeout <sec>` | `12.0` | 1 リクエストあたりのタイムアウト秒数 |
| `-r, --retries <n>` | `0` | 一時的な通信エラー時のリトライ回数 |
| `--rounds <n>` | `1` | ローテーションと安定性計測のためリストを N 回反復実行 |
| `--live-only` | `false` | 疎通成功（`LIVE`）のエントリのみを出力 |
| `--json` | `false` | 構造化 JSON を標準出力に表示 |
| `--csv <path>` | — | 結果を CSV ファイルに保存（`-` で標準出力） |
| `--min-pass-rate <pct>` | — | 生存率が `<pct>`% 未満の場合に終了コード `1` で終了 |
| `--no-color` | `false` | ANSI カラー出力を無効化 |
| `-V, --version` | — | バージョン情報を表示して終了 |
| `-h, --help` | — | ヘルプを表示して終了 |

---

## 出力スキーマ（JSON / CSV）

### JSON 出力（`--json`）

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

### CSV カラム（`--csv`）

`ok`, `target`, `scheme`, `status_code`, `latency_ms`, `exit_ip`, `country`, `city`, `asn`, `isp`, `hosting`, `proxy_flag`, `warnings`, `error`

*（複数の `warnings` は `; ` 区切りで結合されます。`target` および `error` 内の認証情報は常にマスキングされます。）*

---

## トラブルシューティングと終了コード

### 終了コード

| コード | 意味 |
| --- | --- |
| `0` | 成功：1 つ以上のプロキシが `LIVE`（または `--min-pass-rate` の閾値を達成） |
| `1` | チェック失敗：`LIVE` なプロキシが 0 件、または `--min-pass-rate` を下回った |
| `2` | 構文・入力エラー：不正なオプション、`--file` が見つからない、または有効なターゲットが 0 件 |

### よくある問題と対処法

- **`HTTP 407 Proxy Authentication Required`**：ユーザー名・パスワード、またはプロバイダー側の IP ホワイトリストを確認してください。エラー文中の認証情報は自動的にマスクされます。
- **`LOCAL_DNS_RISK` 警告が表示される**：スキームを `socks5://` から `socks5h://` に変更し、DNS 名前解決をプロキシサーバー側で実行させてください。
- **`DATACENTER_ASN` 警告が表示される**：出口 IP がクラウドまたはホスティング事業者の ASN に属しています。クリーンな住宅回線やネイティブ ISP 出口が必要な場合は回線種別を見直してください。
- **高並列時にタイムアウトが多発する**：`-c` を下げる（例: `-c 10`）、`-t` を延ばす（例: `-t 20`）、または `-r 1` を併用してください。

---

## 無料ブラウザ診断ツール

実ブラウザでの WebRTC ICE 候補チェック、複数ソースの DNSBL ブラックリスト検査、対話型 DNS リークテストが必要な場合は、IPCrazy の 12 種類の無料 Web ツールをご利用ください：

- **[プロキシチェッカー](https://ipcrazy.com/tools/proxy-checker)** · **[IP & ASN 検索](https://ipcrazy.com/tools/ip-lookup)** · **[IP ブラックリスト確認](https://ipcrazy.com/tools/ip-blacklist-check)**
- **[DNS リークテスト](https://ipcrazy.com/tools/dns-leak-test)** · **[WebRTC リークテスト](https://ipcrazy.com/tools/webrtc-leak-test)** · **[IPv6 デュアルスタック確認](https://ipcrazy.com/tools/ipv6)**

すべてのツールを見る：**[ipcrazy.com/tools](https://ipcrazy.com/tools)**

---

開発・保守：**[IPCrazy](https://ipcrazy.com)** — グローバル動的レジデンシャル＆ネイティブ静的 ISP プロキシネットワーク（[ドキュメント](https://docs.ipcrazy.com) · [Web ツール](https://ipcrazy.com/tools) · [X @IPCrazy_com](https://x.com/IPCrazy_com) · `hi@ipcrazy.com`）
