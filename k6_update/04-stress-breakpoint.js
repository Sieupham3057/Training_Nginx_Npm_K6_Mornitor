/**
 * 04 — Stress / Breakpoint Test
 *
 * Mục đích: Tìm điểm gãy (breaking point) của từng cấu hình server.
 * Chạy trên 1 server → ghi lại CCU tại điểm gãy.
 * Scale lên 2/3 server → điểm gãy phải dịch phải đáng kể.
 *
 * KHÔNG dùng để monitor production — chỉ dùng trong môi trường test.
 *
 * Chạy:
 *   k6 run --env BASE_URL=http://localhost:5000 \
 *          --env SERVER_LABEL=1_server \
 *          --out influxdb=http://localhost:8086/k6 \
 *          k6_update/04-stress-breakpoint.js
 *
 * Dấu hiệu breakpoint:
 *   - p(95) latency > 5 giây
 *   - error rate > 10%
 *   - throughput (RPS) đạt đỉnh rồi giảm dù CCU vẫn tăng
 *
 * Stages tăng đến 1000 CCU:
 *   50 → 100 → 200 → 400 → 600 → 800 → 1000 → cool-down
 *   Total ~32 min
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { Rate, Trend, Counter } from 'k6/metrics';
import papaparse from 'https://jslib.k6.io/papaparse/5.1.1/index.js';

// ─── Config ──────────────────────────────────────────────────────────────────

const BASE_URL     = __ENV.BASE_URL     || 'http://localhost:5000';
const SERVER_LABEL = __ENV.SERVER_LABEL || '1_server';

export const options = {
  stages: [
    { duration: '2m', target: 50   }, // khởi động nhẹ
    { duration: '3m', target: 100  }, // tải nhẹ — baseline
    { duration: '3m', target: 200  }, // tải vừa
    { duration: '3m', target: 400  }, // bắt đầu stress
    { duration: '3m', target: 600  }, // stress nặng
    { duration: '3m', target: 800  }, // ngưỡng nguy hiểm
    { duration: '3m', target: 1000 }, // thường break ở đây với 1 server
    { duration: '2m', target: 0    }, // cool-down — quan sát recovery
  ],
  tags: { server_label: SERVER_LABEL, test_type: 'stress_breakpoint' },
  thresholds: {
    // Ngưỡng rộng — không muốn test dừng sớm, cần quan sát đến cùng
    http_req_duration: ['p(95)<10000'],
    http_req_failed:   ['rate<0.5'],
  },
};

// ─── Custom metrics ───────────────────────────────────────────────────────────

const loginDuration       = new Trend('login_duration',       true);
const productDuration     = new Trend('product_list_duration', true);
const createOrderDuration = new Trend('create_order_duration', true);
const errorRate           = new Rate('error_rate');
const totalRequests       = new Counter('total_requests');

// ─── Shared data ──────────────────────────────────────────────────────────────

const users = new SharedArray('users', function () {
  const content = open('./data/users.csv').replace(/^﻿/, '');
  return papaparse.parse(content, { header: true, skipEmptyLines: true }).data
    .filter(u => u.username);
});

// ─── Setup ────────────────────────────────────────────────────────────────────

export function setup() {
  const res = http.get(`${BASE_URL}/health`);
  if (res.status !== 200) throw new Error(`API offline: ${BASE_URL}/health → ${res.status}`);
  console.log(`[STRESS] START | server_label=${SERVER_LABEL} | target_max=1000 CCU`);
  console.log('[STRESS] Quan sát: p95 latency, error rate, throughput plateau');
}

// ─── Main VU ──────────────────────────────────────────────────────────────────

export default function () {
  const user = users[__VU % users.length];
  const tags = { server_label: SERVER_LABEL };

  // Login — lightweight, test khả năng auth service chịu tải
  const loginStart = Date.now();
  const loginRes = http.post(
    `${BASE_URL}/api/Auth/login`,
    JSON.stringify({ username: user.username, password: user.password }),
    { headers: { 'Content-Type': 'application/json' }, tags: { ...tags, endpoint: 'login' } }
  );
  loginDuration.add(Date.now() - loginStart);
  totalRequests.add(1);

  const loginOk = check(loginRes, {
    'login 200':   (r) => r.status === 200,
    'login token': (r) => { const b = r.json(); return !!(b && (b.token || b.accessToken || b.access_token)); },
  });
  errorRate.add(!loginOk);

  if (!loginOk) { sleep(1); return; }

  const body  = loginRes.json();
  const token = body.token || body.accessToken || body.access_token;
  const h     = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  // Product list — read-heavy, tốt nhất để test throughput
  const prodStart = Date.now();
  const prodRes = http.get(
    `${BASE_URL}/api/Products?page=${Math.ceil(Math.random() * 5)}&pageSize=20`,
    { headers: h, tags: { ...tags, endpoint: 'product_list' } }
  );
  productDuration.add(Date.now() - prodStart);
  totalRequests.add(1);

  const prodOk = check(prodRes, { 'products 200': (r) => r.status === 200 });
  errorRate.add(!prodOk);

  sleep(Math.random() * 0.5 + 0.2); // minimal think time để tối đa áp lực

  // Create order — write-heavy, tốt nhất để test DB/transaction bottleneck
  const orderStart = Date.now();
  const orderRes = http.post(
    `${BASE_URL}/api/Orders`,
    JSON.stringify({ items: [{ productId: Math.floor(Math.random() * 50) + 1, quantity: 1 }] }),
    { headers: h, tags: { ...tags, endpoint: 'create_order' } }
  );
  createOrderDuration.add(Date.now() - orderStart);
  totalRequests.add(1);

  const orderOk = check(orderRes, {
    'order not 500': (r) => r.status !== 500,
    'order success': (r) => r.status === 200 || r.status === 201,
  });
  errorRate.add(!orderOk);

  // Think time ngắn — mục đích là gây áp lực tối đa
  sleep(Math.random() * 0.5 + 0.3);
}
