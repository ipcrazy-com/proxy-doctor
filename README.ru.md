![proxy-doctor — Быстрая асинхронная CLI-утилита для тестирования прокси](assets/banner.png)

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

**`proxy-doctor`** — быстрая, независимая от провайдеров асинхронная CLI-утилита для проверки, аудита и бенчмаркинга **HTTP**, **HTTPS** и **SOCKS5 (`socks5h://`)** прокси из терминала или CI/CD-пайплайна.

Проверьте любой пул прокси за считанные секунды: доступность, перцентили задержки `p50 / p95`, выходной IP и геолокация, принадлежность к ASN/ISP, пометка дата-центров/хостингов, заголовки прозрачных прокси (`Via` / `Forwarded` / `X-Forwarded-For`) и предупреждения о локальном DNS-разрешении при использовании `socks5://` — с **автоматическим скрытием учётных данных**, чтобы логины и пароли никогда не попадали в логи, JSON или CSV.

---

## Возможности и диагностические проверки

- **Идентичная работа в Node.js и Python**: пакеты для **Node.js 18+** (`@ipcrazy/proxy-doctor`) и **Python 3.10+** (`ipcrazy-proxy-doctor`) имеют полностью совпадающие флаги, схемы вывода и коды возврата.
- **Высокопроизводительный асинхронный движок**: настраиваемые `--concurrency` (параллелизм), `--timeout` (таймаут), `--retries` (повторы) и `--rounds` (многократный прогон для оценки ротации уникальных IP в динамических резидентских пулах).
- **Встроенные проверки чистоты выхода и конфигурации**:
  - `DATACENTER_ASN` — помечает выходные IP, принадлежащие облачным провайдерам, хостингам или дата-центрам, если ожидается резидентский или ISP-трафик.
  - `TRANSPARENT_HEADER` — фиксирует утечку прокси-заголовков (`Via`, `Forwarded`, `X-Forwarded-For`), возвращённых диагностическим сервером.
  - `LOCAL_DNS_RISK` — предупреждает об использовании `socks5://` (где DNS-запросы выполняются локально) и рекомендует перейти на `socks5h://` для удалённого разрешения DNS на стороне прокси.
  - **Автоматическая редакция учётных данных** — заменяет `user:pass` на `***` в таблицах терминала, JSON, CSV и сообщениях об ошибке `HTTP 407`.
- **Готовность к CI/CD и автоматизации**: выровненные ANSI-таблицы, машиночитаемый `--json`, экспорт `--csv` (в файл или stdout), фильтрация `--live-only`, чтение из stdin (`-f -`) и порог прохождения `--min-pass-rate`.

---

## Установка

### Node.js / npm (запуск без установки через `npx`)

```bash
# Мгновенный запуск без установки
npx @ipcrazy/proxy-doctor --direct

# Или глобальная установка
npm install -g @ipcrazy/proxy-doctor
```

### Python / PyPI

```bash
# Установка через pip
pip install ipcrazy-proxy-doctor

# Или разовый запуск через uvx
uvx --from ipcrazy-proxy-doctor proxy-doctor --direct
```

### Из исходников (для разработки)

```bash
git clone https://github.com/ipcrazy-com/proxy-doctor.git
cd proxy-doctor
pip install -e ".[dev]"
```

---

## Поддерживаемые форматы прокси

`proxy-doctor` принимает полные URL и популярные сокращённые форматы через аргументы CLI, `--file` или stdin (`-f -`). Пустые строки и комментарии `#` пропускаются автоматически.

| Формат | Пример | Примечание |
| --- | --- | --- |
| Полный HTTP URL | `http://user:pass@proxy.example.com:8080` | Стандартный HTTP-прокси |
| Полный HTTPS URL | `https://user:pass@proxy.example.com:8443` | HTTP-прокси поверх TLS |
| Полный SOCKS5h URL | `socks5h://user:pass@static.ipcrazy.com:6616` | **Рекомендуется** — удалённое разрешение DNS |
| Полный SOCKS5 URL | `socks5://user:pass@static.ipcrazy.com:6616` | Локальный DNS (вызовет предупреждение `LOCAL_DNS_RISK`) |
| Краткий с авторизацией | `user:pass@host:port` | Применяется `--default-scheme` (по умолчанию `http`) |
| Формат с двоеточиями | `host:port:user:pass` | Распространённый формат выгрузки; применяется `--default-scheme` |
| Без авторизации | `host:port` | Применяется `--default-scheme` (по умолчанию `http`) |

> **Совет:** при проверке списков в формате `host:port:user:pass` для SOCKS5 добавляйте флаг `--default-scheme socks5h`.

---

## Практические сценарии

### 1. Самопроверка прямого подключения (без настройки)

Проверьте ваш текущий выходной IP, ASN/ISP и базовую задержку без прокси:

```bash
proxy-doctor --direct
```

### 2. Аудит одного статического ISP-прокси

Проверьте чистоту выходного IP, геолокацию, ASN и задержку по `socks5h://` (удалённый DNS):

```bash
proxy-doctor "socks5h://YOUR_USER:YOUR_PASS@static.ipcrazy.com:6616"
```

### 3. Бенчмарк ротации динамических резидентских прокси (`--rounds 5`)

Выполните 5 раундов проверки ротируемого шлюза, чтобы измерить разнообразие уникальных выходных IP и `p50 / p95` задержки:

```bash
proxy-doctor "socks5h://YOUR_USER:YOUR_PASS@gate.ipcrazy.com:2000" --rounds 5 --concurrency 5
```

### 4. Пакетная проверка списка из файла (`--file`)

Создайте файл `proxies.txt` (поддерживаются комментарии `#` и смешанные форматы):

```text
# Статические ISP-узлы
socks5h://user1:pass1@static.ipcrazy.com:6616
http://user2:pass2@proxy.example.com:8080

# Краткий формат (использует --default-scheme)
gate.ipcrazy.com:2000:user3:pass3
```

Запустите параллельную проверку:

```bash
proxy-doctor --file proxies.txt --concurrency 20 --timeout 10 --retries 1
```

### 5. Передача прокси через `stdin` (`-f -`)

Перенаправляйте список прокси из других утилит, менеджеров секретов или скриптов:

```bash
cat proxies.txt | proxy-doctor -f - --default-scheme socks5h --concurrency 20
```

### 6. Только рабочие прокси в формате JSON (`--live-only --json`)

Отфильтруйте рабочие прокси и передайте их в `jq` или последующую автоматизацию:

```bash
proxy-doctor --file proxies.txt --live-only --json
```

### 7. Экспорт отчёта в CSV (`--csv`)

Сохраните полный отчёт на диск или выведите CSV напрямую в stdout через `--csv -`:

```bash
# Сохранение в файл (таблица сводки также отобразится в терминале)
proxy-doctor --file proxies.txt --concurrency 20 --csv report.csv

# Прямой вывод CSV в stdout
proxy-doctor --file proxies.txt --csv - > report.csv
```

### 8. Контроль качества в CI/CD (`--min-pass-rate`)

Завершите шаг пайплайна с кодом `1`, если доля рабочих прокси опустилась ниже 95%:

```bash
proxy-doctor --file proxies.txt --concurrency 20 --retries 1 --min-pass-rate 95 --no-color
```

---

## Пример вывода в терминале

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

## Справочник параметров CLI

| Флаг | По умолчанию | Описание |
| --- | --- | --- |
| `proxies...` | — | Один или несколько URL прокси либо сокращённых записей |
| `-f, --file <path>` | — | Читать прокси построчно из файла (`-` для чтения из stdin) |
| `--direct` | `false` | Проверить прямое сетевое подключение без прокси |
| `--default-scheme <name>` | `http` | Протокол по умолчанию, если не указан `://` (`http`, `https`, `socks5`, `socks5h`) |
| `--check-url <url>` | `https://ipcrazy.com/api/tools/my-ip` | Диагностический JSON или текстовый IP-эндпоинт |
| `--fast` | `false` | Использовать минимальный текстовый эндпоинт `https://ipcrazy.com/api/v1/ip` для замера чистого RTT |
| `-c, --concurrency <n>` | `10` | Максимальное число одновременных проверок |
| `-t, --timeout <sec>` | `12.0` | Таймаут на один запрос в секундах |
| `-r, --retries <n>` | `0` | Количество повторов при временных сетевых сбоях |
| `--rounds <n>` | `1` | Повторить список `N` раз для оценки ротации и стабильности |
| `--live-only` | `false` | Выводить только рабочие (`LIVE`) записи в таблице, JSON и CSV |
| `--json` | `false` | Вывести структурированный JSON в stdout |
| `--csv <path>` | — | Записать результаты в CSV-файл (`-` для вывода в stdout) |
| `--min-pass-rate <pct>` | — | Вернуть код `1`, если `summary.pass_rate_pct` ниже `<pct>` |
| `--no-color` | `false` | Отключить ANSI-цвета в терминале |
| `-V, --version` | — | Показать версию CLI и выйти |
| `-h, --help` | — | Показать справку и выйти |

---

## Схемы вывода (JSON и CSV)

### Формат JSON (`--json`)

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

### Колонки CSV (`--csv`)

`ok`, `target`, `scheme`, `status_code`, `latency_ms`, `exit_ip`, `country`, `city`, `asn`, `isp`, `hosting`, `proxy_flag`, `warnings`, `error`

*(Несколько значений в `warnings` разделяются через `; `. Учётные данные в `target` и `error` всегда скрыты.)*

---

## Устранение неполадок и коды возврата

### Коды возврата

| Код | Значение |
| --- | --- |
| `0` | Успешно: хотя бы один прокси в статусе `LIVE` (или достигнут порог `--min-pass-rate`) |
| `1` | Проверка не пройдена: нет ни одного рабочего прокси либо процент ниже `--min-pass-rate` |
| `2` | Ошибка параметров или ввода: неверный флаг, отсутствует файл `--file` или нет валидных целей |

### Частые проблемы

- **`HTTP 407 Proxy Authentication Required`**: проверьте логин, пароль или белый список IP у провайдера. Учётные данные автоматически удаляются из текста ошибки.
- **Предупреждение `LOCAL_DNS_RISK`**: замените `socks5://` на `socks5h://`, чтобы разрешение DNS выполнялось на прокси-сервере, а не на локальной машине.
- **Предупреждение `DATACENTER_ASN`**: выходной IP принадлежит дата-центру или хостингу. Если вашим задачам требуются чистые резидентские или нативные ISP-адреса, переключитесь на соответствующий пул.
- **Таймауты при высоком параллелизме**: снизьте `-c` (например, `-c 10`), увеличьте `-t` (например, `-t 20`) или добавьте `-r 1` для повторов.

---

## Бесплатная браузерная диагностика

Нужна проверка WebRTC ICE-кандидатов, сканирование по чёрным спискам DNSBL или интерактивный тест утечек DNS прямо в браузере? Воспользуйтесь 12 бесплатными веб-инструментами IPCrazy:

- **[Proxy Checker](https://ipcrazy.com/tools/proxy-checker)** · **[IP Lookup & ASN](https://ipcrazy.com/tools/ip-lookup)** · **[IP Blacklist Check](https://ipcrazy.com/tools/ip-blacklist-check)**
- **[DNS Leak Test](https://ipcrazy.com/tools/dns-leak-test)** · **[WebRTC Leak Test](https://ipcrazy.com/tools/webrtc-leak-test)** · **[IPv6 Dual-Stack Test](https://ipcrazy.com/tools/ipv6)**

Все инструменты доступны на **[ipcrazy.com/tools](https://ipcrazy.com/tools)**.

---

Поддерживается **[IPCrazy](https://ipcrazy.com)** — глобальная сеть динамических резидентских и нативных статических ISP-прокси ([Документация](https://docs.ipcrazy.com) · [Веб-инструменты](https://ipcrazy.com/tools) · [X @IPCrazy_com](https://x.com/IPCrazy_com) · `hi@ipcrazy.com`).
