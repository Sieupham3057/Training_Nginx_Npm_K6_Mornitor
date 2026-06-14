/**
 * 05 — Soak Test (Long-Duration Stability)
 *
 * Mục đích: Phát hiện vấn đề dài hạn mà load test ngắn không thể thấy:
 *   - Memory leak (RAM tăng dần không dừng)
 *   - Connection pool exhaustion
 *   - DB connection leak
 *   - Latency creep (latency tăng từ từ theo thời gian)
 *   - Garbage collection pressure
 *
 * Chạy với 100 CCU trong 30 phút — tải vừa nhưng kéo dài.
 *
 * Chạy:
 *   k6 run --env BASE_URL=http://localhost:5000 \
 *          --env SERVER_LABEL=1_server \
 *          --out influxdb=http://localhost:8086/k6 \
 *          k6_update/05-soak-test.js
 *
 * Khi đọc kết quả trong Grafana:
 *   - Nếu p95 latency TĂNG đều theo thời gian → memory/connection leak
 *   - Nếu p95 phẳng suốt → server ổn định
 *   - So sánh p95 ở phút 1 vs phút 30
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { SharedArray } from 'k6/data';
import { Rate, Trend, Counter } from 'k6/metrics';
import papaparse from 'https://jslib.k6.io/papaparse/5.1.1/index.js';

// ─── Config ──────────────────────────────────────────────────────────────────

const BASE_URL     = __ENV.BASE_URL     || 'http://localhost:5000';
const SERVER_LABEL = __ENV.SERVER_LABEL || '1_server';
const SOAK_CCU     = parseInt(__ENV.SOAK_CCU || '100');
const SOAK_DURATION = __ENV.SOAK_DURATION || '30m';

export const options = {
  stages: [
    { duration: '3m',          target: SOAK_CCU }, // ramp up chậm
    { duration: SOAK_DURATION, target: SOAK_CCU }, // giữ tải ổn định — quan sát dài hạn
    { duration: '2m',          target: 0         }, // ramp down
  ],
  tags: { server_label: SERVER_LABEL, test_type: 'soak' },
  thresholds: {
    // Quan trọng: latency không được tăng vượt ngưỡng này BẤT KỲ LÚC NÀO trong soak
    http_req_duration:        ['p(95)<3000', 'p(99)<5000'],
    http_req_failed:          ['rate<0.02'],
    'login_duration':         ['p(95)<2000'],
    'product_list_duration':  ['p(95)<1500'],
    'create_order_duration':  ['p(95)<3000'],
  },
};

// ─── Custom metrics ───────────────────────────────────────────────────────────

const loginDuration         = new Trend('login_duration',          true);
const productListDuration   = new Trend('product_list_duration',   true);
const productDetailDuration = new Trend('product_detail_duration', true);
const createOrderDuration   = new Trend('create_order_duration',   true);
const ordersListDuration    = new Trend('orders_list_duration',    true);
const loginFailRate         = new Rate('login_fail_rate');
const totalRequests         = new Counter('total_requests');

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
  console.log(`[SOAK] START | server_label=${SERVER_LABEL} | CCU=${SOAK_CCU} | duration=${SOAK_DURATION}`);
  console.log('[SOAK] Theo dõi: latency creep, memory leak, connection pool exhaustion');
}

// ─── Main VU ──────────────────────────────────────────────────────────────────

export default function () {
  const user = users[__VU % users.length];
  const tags = { server_label: SERVER_LABEL };
  let token;

  // ── 1. Login (mỗi iteration đều login để test session handling) ───────────────
  group('1_login', () => {
    const start = Date.now();
    const res = http.post(
      `${BASE_URL}/api/Auth/login`,
      JSON.stringify({ username: user.username, password: user.password }),
      { headers: { 'Content-Type': 'application/json' }, tags: { ...tags, endpoint: 'login' } }
    );
    loginDuration.add(Date.now() - start);
    totalRequests.add(1);

    const ok = check(res, {
      'login 200':   (r) => r.status === 200,
      'login token': (r) => { const b = r.json(); return !!(b && (b.token || b.accessToken || b.access_token)); },
    });
    loginFailRate.add(!ok);
    if (!ok) return;

    const b = res.json();
    token = b.token || b.accessToken || b.access_token;
  });

  if (!token) { sleep(3); return; }

  const h = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  // ── 2. Categories (cache-friendly read) ──────────────────────────────────────
  group('2_categories', () => {
    const res = http.get(`${BASE_URL}/api/Categories`, { headers: h, tags: { ...tags, endpoint: 'categories' } });
    totalRequests.add(1);
    check(res, { 'categories 200': (r) => r.status === 200 });
    sleep(0.5);
  });

  // ── 3. Products list ─────────────────────────────────────────────────────────
  group('3_product_list', () => {
    const page  = Math.floor(Math.random() * 5) + 1;
    const start = Date.now();
    const res   = http.get(
      `${BASE_URL}/api/Products?page=${page}&pageSize=20`,
      { headers: h, tags: { ...tags, endpoint: 'product_list' } }
    );
    productListDuration.add(Date.now() - start);
    totalRequests.add(1);
    check(res, { 'products 200': (r) => r.status === 200 });
    sleep(Math.random() * 2 + 1);
  });

  // ── 4. Product detail ────────────────────────────────────────────────────────
  group('4_product_detail', () => {
    const id    = Math.floor(Math.random() * 50) + 1;
    const start = Date.now();
    const res   = http.get(
      `${BASE_URL}/api/Products/${id}`,
      { headers: h, tags: { ...tags, endpoint: 'product_detail' } }
    );
    productDetailDuration.add(Date.now() - start);
    totalRequests.add(1);
    check(res, { 'product detail ok': (r) => r.status === 200 || r.status === 404 });
    sleep(Math.random() + 0.5);
  });

  // ── 5. Create order (write — phát hiện transaction/DB leak) ─────────────────
  group('5_create_order', () => {
    const start = Date.now();
    const res   = http.post(
      `${BASE_URL}/api/Orders`,
      JSON.stringify({ items: [{ productId: Math.floor(Math.random() * 50) + 1, quantity: 1 }] }),
      { headers: h, tags: { ...tags, endpoint: 'create_order' } }
    );
    createOrderDuration.add(Date.now() - start);
    totalRequests.add(1);
    check(res, {
      'order success': (r) => r.status === 200 || r.status === 201,
      'order not 500': (r) => r.status !== 500,
    });
    sleep(1);
  });

  // ── 6. View orders ───────────────────────────────────────────────────────────
  group('6_orders_list', () => {
    const start = Date.now();
    const res   = http.get(
      `${BASE_URL}/api/Orders?page=1&pageSize=10`,
      { headers: h, tags: { ...tags, endpoint: 'orders_list' } }
    );
    ordersListDuration.add(Date.now() - start);
    totalRequests.add(1);
    check(res, { 'orders 200': (r) => r.status === 200 });
  });

  // Think time dài hơn — soak test không cần đẩy tải tối đa
  sleep(Math.random() * 4 + 3);
}
