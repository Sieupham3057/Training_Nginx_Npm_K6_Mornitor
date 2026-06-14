# K6 Performance Test Suite — ShopApi

**Mục tiêu:** Đo và so sánh hiệu năng ShopApi trên 1 server vs. sau khi scale (2, 3 servers sau Nginx load balancer).

---

## Cấu trúc thư mục

```
k6_update/
├── data/
│   └── users.csv                   # 100 test users (loadtest_001 → loadtest_100)
├── 01-smoke-test.js                # Xác nhận flow đúng trước khi test
├── 02-baseline-single-server.js    # 100 CCU cố định 10 phút — đo baseline
├── 03-load-ramp-comparison.js      # Script so sánh chính: 50→100→200→300 CCU
├── 04-stress-breakpoint.js         # Tìm điểm gãy: 50→1000 CCU
└── 05-soak-test.js                 # 100 CCU trong 30 phút — phát hiện leak
```

---

## Biến môi trường

| Biến | Default | Mô tả |
|------|---------|-------|
| `BASE_URL` | `http://localhost:5000` | URL của API hoặc Nginx proxy |
| `SERVER_LABEL` | `1_server` | Tag phân biệt kết quả trong Grafana (`1_server`, `2_servers`, `3_servers`) |
| `SOAK_CCU` | `100` | Chỉ cho script 05 — số CCU khi soak |
| `SOAK_DURATION` | `30m` | Chỉ cho script 05 — thời gian soak |

---

## Quy trình test so sánh (1 server → scale)

### Bước 1 — Chạy smoke test để xác nhận API hoạt động

```bash
k6 run --env BASE_URL=http://localhost:5000 k6_update/01-smoke-test.js
```

### Bước 2 — Đo baseline trên 1 server

```bash
k6 run \
  --env BASE_URL=http://localhost:5000 \
  --env SERVER_LABEL=1_server \
  --out influxdb=http://localhost:8086/k6 \
  k6_update/02-baseline-single-server.js
```

### Bước 3 — Chạy load ramp test trên 1 server (kịch bản so sánh)

```bash
k6 run \
  --env BASE_URL=http://localhost:5000 \
  --env SERVER_LABEL=1_server \
  --out influxdb=http://localhost:8086/k6 \
  k6_update/03-load-ramp-comparison.js
```

### Bước 4 — Scale Nginx lên 2 backends, chạy lại cùng script

Cập nhật nginx.conf để upstream có 2 server, sau đó:

```bash
k6 run \
  --env BASE_URL=http://nginx-lb:80 \
  --env SERVER_LABEL=2_servers \
  --out influxdb=http://localhost:8086/k6 \
  k6_update/03-load-ramp-comparison.js
```

### Bước 5 — Scale lên 3 backends

```bash
k6 run \
  --env BASE_URL=http://nginx-lb:80 \
  --env SERVER_LABEL=3_servers \
  --out influxdb=http://localhost:8086/k6 \
  k6_update/03-load-ramp-comparison.js
```

### Bước 6 — Tìm điểm gãy của từng cấu hình

```bash
# Trên 1 server
k6 run --env SERVER_LABEL=1_server --out influxdb=http://localhost:8086/k6 k6_update/04-stress-breakpoint.js

# Trên 3 server (sau khi scale)
k6 run --env BASE_URL=http://nginx-lb:80 --env SERVER_LABEL=3_servers --out influxdb=http://localhost:8086/k6 k6_update/04-stress-breakpoint.js
```

---

## So sánh kết quả trong Grafana

Trong Grafana, filter theo tag `server_label` để overlay 3 đường trên cùng chart:

- `1_server` — đường đỏ (baseline)
- `2_servers` — đường vàng
- `3_servers` — đường xanh

**Metrics cần xem:**

| Metric | Tên trong InfluxDB | Kỳ vọng khi scale |
|--------|-------------------|-------------------|
| p(95) latency | `http_req_duration{quantile="0.95"}` | Giảm ≥ 30% mỗi lần scale |
| Throughput (RPS) | `http_reqs` (rate) | Tăng tuyến tính |
| Error rate | `http_req_failed` | Không tăng |
| Login p(95) | `login_duration{quantile="0.95"}` | Giảm |
| Order p(95) | `create_order_duration{quantile="0.95"}` | Giảm rõ nhất |

---

## Diễn giải kết quả

### Scale linear (lý tưởng)
```
1 server:  p95 = 800ms,  max RPS = 500
2 servers: p95 = 420ms,  max RPS = 980   ← ~2x improvement
3 servers: p95 = 280ms,  max RPS = 1450  ← ~3x improvement
```

### Scale kém (bottleneck ngoài backend)
```
1 server:  p95 = 800ms,  max RPS = 500
2 servers: p95 = 750ms,  max RPS = 530   ← bottleneck ở DB hoặc Nginx
3 servers: p95 = 740ms,  max RPS = 545   ← scale thêm không giúp được
```
→ Khi scale kém: kiểm tra DB connection pool, Nginx worker_processes, upstream keepalive.

---

## Chạy với Docker

```bash
docker run --rm -i \
  -v ${PWD}/k6_update:/scripts \
  --add-host=host.docker.internal:host-gateway \
  grafana/k6 run \
  --env BASE_URL=http://host.docker.internal:5000 \
  --env SERVER_LABEL=1_server \
  /scripts/03-load-ramp-comparison.js
```

---

## Thứ tự chạy khuyến nghị

```
01-smoke          → xác nhận API OK
02-baseline       → ghi lại baseline 1 server
03-load-ramp      × 3 lần (1_server / 2_servers / 3_servers)  ← so sánh chính
04-stress         × 3 lần  ← tìm breaking point từng config
05-soak           × 1 lần trên config final  ← kiểm tra ổn định dài hạn
```
