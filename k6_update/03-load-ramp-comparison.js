/**
 * 03 — Load Ramp Test (Kịch bản so sánh chính)
 *
 * Mục đích: Script DUY NHẤT chạy trên 1 server rồi chạy lại trên N server
 *           với CÙNG profile tải → so sánh trực tiếp trong Grafana.
 *
 * Cách sử dụng:
 *   # Bước 1 — chạy trên 1 server
 *   k6 run --env BASE_URL=http://localhost:5000 \
 *          --env SERVER_LABEL=1_server \
 *          --out influxdb=http://localhost:8086/k6 \
 *          k6_update/03-load-ramp-comparison.js
 *
 *   # Bước 2 — scale nginx lên 2 backend, chạy lại
 *   k6 run --env BASE_URL=http://nginx-lb:80 \
 *          --env SERVER_LABEL=2_servers \
 *          --out influxdb=http://localhost:8086/k6 \
 *          k6_update/03-load-ramp-comparison.js
 *
 *   # Bước 3 — scale lên 3 backend
 *   k6 run --env BASE_URL=http://nginx-lb:80 \
 *          --env SERVER_LABEL=3_servers \
 *          --out influxdb=http://localhost:8086/k6 \
 *          k6_update/03-load-ramp-comparison.js
 *
 * Grafana: lọc theo tag server_label để overlay 3 đường cong trên cùng chart.
 *
 * Stages:
 *   Warm-up   : 2 min →  50 CCU
 *   Level 1   : 5 min    50 CCU (tải nhẹ — should be fine on any config)
 *   Ramp      : 2 min → 100 CCU
 *   Level 2   : 5 min   100 CCU (tải vừa)
 *   Ramp      : 2 min → 200 CCU
 *   Level 3   : 5 min   200 CCU (tải cao — điểm phân kỳ giữa 1 vs N server)
 *   Ramp      : 2 min → 300 CCU
 *   Level 4   : 5 min   300 CCU (tải rất cao)
 *   Cool-down : 2 min →   0 CCU
 *   Total: ~30 min
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { SharedArray } from 'k6/data';
import { Rate, Trend, Counter } from 'k6/metrics';
import papaparse from 'https://jslib.k6.io/papaparse/5.1.1/index.js';

// ─── Config ──────────────────────────────────────────────────────────────────

const BASE_URL     = __ENV.BASE_URL     || 'http://localhost:5000';
const SERVER_LABEL = __ENV.SERVER_LABEL || '1_server';

export const options = {
  stages: [
    { duration: '2m', target: 50  },  // warm-up
    { duration: '5m', target: 50  },  // hold — Level 1
    { duration: '2m', target: 100 },  // ramp
    { duration: '5m', target: 100 },  // hold — Level 2
    { duration: '2m', target: 200 },  // ramp
    { duration: '5m', target: 200 },  // hold — Level 3  ← điểm phân kỳ
    { duration: '2m', target: 300 },  // ramp
    { duration: '5m', target: 300 },  // hold — Level 4
    { duration: '2m', target: 0   },  // cool-down
  ],
  tags: { server_label: SERVER_LABEL, test_type: 'load_ramp' },
  thresholds: {
    http_req_duration:         ['p(95)<3000', 'p(99)<6000'],
    http_req_failed:           ['rate<0.05'],
    'login_duration':          ['p(95)<2000'],
    'product_list_duration':   ['p(95)<1500'],
    'product_detail_duration': ['p(95)<1000'],
    'create_order_duration':   ['p(95)<3000'],
    'login_fail_rate':         ['rate<0.03'],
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
  const rows = papaparse.parse(content, { header: true, skipEmptyLines: true }).data
    .filter(u => u.username);
  if (rows.length === 0) throw new Error('users.csv rỗng');
  return rows;
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

const reqTags = { server_label: SERVER_LABEL };

function loginAndGetToken(username, password) {
  const start = Date.now();
  const res = http.post(
    `${BASE_URL}/api/Auth/login`,
    JSON.stringify({ username, password }),
    { headers: { 'Content-Type': 'application/json' }, tags: { ...reqTags, endpoint: 'login' } }
  );
  loginDuration.add(Date.now() - start);
  totalRequests.add(1);

  const ok = check(res, {
    'login 200':    (r) => r.status === 200,
    'login token':  (r) => { const b = r.json(); return !!(b && (b.token || b.accessToken || b.access_token)); },
  });
  loginFailRate.add(!ok);
  if (!ok) { console.error(`Login fail [VU=${__VU}] user=${username} status=${res.status}`); return null; }

  const b = res.json();
  return b.token || b.accessToken || b.access_token;
}

// ─── Setup ────────────────────────────────────────────────────────────────────

export function setup() {
  const res = http.get(`${BASE_URL}/health`);
  if (res.status !== 200) throw new Error(`API offline: ${BASE_URL}/health → ${res.status}`);
  console.log(`[LOAD-RAMP] START | server_label=${SERVER_LABEL} | url=${BASE_URL}`);
  console.log('[LOAD-RAMP] Stages: 50→100→200→300 CCU | Total ~30 min');
}

// ─── Main VU ──────────────────────────────────────────────────────────────────

export default function () {
  const user = users[__VU % users.length];
  let token;

  // ── 1. Login ─────────────────────────────────────────────────────────────────
  group('1_login', () => {
    token = loginAndGetToken(user.username, user.password);
  });
  if (!token) { sleep(2); return; }

  const h = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  // ── 2. Browse categories (read-heavy, cache-friendly) ────────────────────────
  group('2_categories', () => {
    const res = http.get(`${BASE_URL}/api/Categories`, { headers: h, tags: { ...reqTags, endpoint: 'categories' } });
    totalRequests.add(1);
    check(res, { 'categories 200': (r) => r.status === 200 });
    sleep(0.5);
  });

  // ── 3. Browse products (random page, simulates real user) ────────────────────
  group('3_product_list', () => {
    const page  = Math.floor(Math.random() * 5) + 1;
    const catId = Math.random() < 0.3 ? `&categoryId=${Math.floor(Math.random() * 5) + 1}` : '';
    const start = Date.now();
    const res   = http.get(
      `${BASE_URL}/api/Products?page=${page}&pageSize=20${catId}`,
      { headers: h, tags: { ...reqTags, endpoint: 'product_list' } }
    );
    productListDuration.add(Date.now() - start);
    totalRequests.add(1);
    check(res, { 'products 200': (r) => r.status === 200 });
    sleep(Math.random() * 2 + 1); // think time: đọc danh sách
  });

  // ── 4. Product detail ────────────────────────────────────────────────────────
  group('4_product_detail', () => {
    const id    = Math.floor(Math.random() * 50) + 1;
    const start = Date.now();
    const res   = http.get(
      `${BASE_URL}/api/Products/${id}`,
      { headers: h, tags: { ...reqTags, endpoint: 'product_detail' } }
    );
    productDetailDuration.add(Date.now() - start);
    totalRequests.add(1);
    check(res, { 'product detail 200 or 404': (r) => r.status === 200 || r.status === 404 });
    sleep(Math.random() * 1.5 + 0.5);
  });

  // ── 5. Create order (write op — không cache được, stress test tốt nhất) ──────
  group('5_create_order', () => {
    const numItems = Math.random() < 0.7 ? 1 : 2; // 70% đặt 1 sản phẩm
    const items = Array.from({ length: numItems }, () => ({
      productId: Math.floor(Math.random() * 50) + 1,
      quantity:  Math.ceil(Math.random() * 3),
    }));

    const start = Date.now();
    const res = http.post(
      `${BASE_URL}/api/Orders`,
      JSON.stringify({ items }),
      { headers: h, tags: { ...reqTags, endpoint: 'create_order' } }
    );
    createOrderDuration.add(Date.now() - start);
    totalRequests.add(1);
    check(res, {
      'order success':  (r) => r.status === 200 || r.status === 201,
      'order not 500':  (r) => r.status !== 500,
    });
    sleep(1);
  });

  // ── 6. View own orders ───────────────────────────────────────────────────────
  group('6_orders_list', () => {
    const start = Date.now();
    const res   = http.get(
      `${BASE_URL}/api/Orders?page=1&pageSize=10`,
      { headers: h, tags: { ...reqTags, endpoint: 'orders_list' } }
    );
    ordersListDuration.add(Date.now() - start);
    totalRequests.add(1);
    check(res, { 'orders 200': (r) => r.status === 200 });
  });

  // Think time cuối iteration (giả lập user quyết định xong)
  sleep(Math.random() * 3 + 2);
}
