/**
 * 02 — Baseline Test (1 Server)
 *
 * Mục đích: Đo hiệu năng nền tảng trên 1 server với tải cố định.
 * Kết quả này là "điểm tham chiếu" để so sánh sau khi scale.
 *
 * Chạy (1 server):
 *   k6 run --env BASE_URL=http://localhost:5000 --env SERVER_LABEL=1_server \
 *          --out influxdb=http://localhost:8086/k6 \
 *          k6_update/02-baseline-single-server.js
 *
 * Chạy lại sau khi scale (để so sánh):
 *   k6 run --env BASE_URL=http://nginx-proxy:80 --env SERVER_LABEL=2_servers \
 *          --out influxdb=http://localhost:8086/k6 \
 *          k6_update/02-baseline-single-server.js
 *
 * Xem kết quả trong Grafana: lọc theo tag server_label
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { SharedArray } from 'k6/data';
import { Rate, Trend, Counter } from 'k6/metrics';
import papaparse from 'https://jslib.k6.io/papaparse/5.1.1/index.js';

// ─── Config ──────────────────────────────────────────────────────────────────

const BASE_URL      = __ENV.BASE_URL      || 'http://localhost:5000';
const SERVER_LABEL  = __ENV.SERVER_LABEL  || '1_server'; // tag để phân biệt kết quả

export const options = {
  // 100 CCU cố định trong 10 phút — tải ổn định, không ramp
  scenarios: {
    constant_load: {
      executor:           'constant-vus',
      vus:                100,
      duration:           '10m',
      gracefulStop:       '30s',
      tags:               { server_label: SERVER_LABEL, test_type: 'baseline' },
    },
  },
  thresholds: {
    http_req_duration:       ['p(95)<2000', 'p(99)<4000'],
    http_req_failed:         ['rate<0.02'],
    'login_duration':        ['p(95)<1500'],
    'product_list_duration': ['p(95)<1000'],
    'create_order_duration': ['p(95)<2000'],
  },
};

// ─── Custom metrics ───────────────────────────────────────────────────────────

const loginDuration       = new Trend('login_duration',       true);
const productListDuration = new Trend('product_list_duration', true);
const productDetailDuration = new Trend('product_detail_duration', true);
const createOrderDuration = new Trend('create_order_duration', true);
const loginFailRate       = new Rate('login_fail_rate');
const totalRequests       = new Counter('total_requests');

// ─── Shared data ──────────────────────────────────────────────────────────────

const users = new SharedArray('users', function () {
  const content = open('./data/users.csv').replace(/^﻿/, '');
  return papaparse.parse(content, { header: true, skipEmptyLines: true }).data
    .filter(u => u.username);
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function loginAndGetToken(username, password) {
  const start = Date.now();
  const res = http.post(
    `${BASE_URL}/api/Auth/login`,
    JSON.stringify({ username, password }),
    {
      headers: { 'Content-Type': 'application/json' },
      tags:    { endpoint: 'login', server_label: SERVER_LABEL },
    }
  );
  loginDuration.add(Date.now() - start);
  totalRequests.add(1);

  const ok = check(res, {
    'login 200':   (r) => r.status === 200,
    'login token': (r) => { const b = r.json(); return !!(b && (b.token || b.accessToken || b.access_token)); },
  });
  loginFailRate.add(!ok);
  if (!ok) return null;

  const b = res.json();
  return b.token || b.accessToken || b.access_token;
}

// ─── Main VU ──────────────────────────────────────────────────────────────────

export function setup() {
  const res = http.get(`${BASE_URL}/health`);
  if (res.status !== 200) throw new Error(`API offline: ${BASE_URL}/health → ${res.status}`);
  console.log(`[BASELINE] START | server_label=${SERVER_LABEL} | target=100 CCU | duration=10m`);
}

export default function () {
  const user    = users[__VU % users.length];
  let   token;

  // ── 1. Login ─────────────────────────────────────────────────────────────────
  group('1_login', () => {
    token = loginAndGetToken(user.username, user.password);
  });
  if (!token) { sleep(2); return; }

  const h = {
    Authorization:  `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
  const tags = { server_label: SERVER_LABEL };

  // ── 2. Danh sách sản phẩm ───────────────────────────────────────────────────
  group('2_product_list', () => {
    const page  = Math.floor(Math.random() * 5) + 1;
    const start = Date.now();
    const res   = http.get(`${BASE_URL}/api/Products?page=${page}&pageSize=20`, { headers: h, tags });
    productListDuration.add(Date.now() - start);
    totalRequests.add(1);
    check(res, { 'products 200': (r) => r.status === 200 });
    sleep(Math.random() * 1.5 + 0.5);
  });

  // ── 3. Chi tiết sản phẩm ────────────────────────────────────────────────────
  group('3_product_detail', () => {
    const id    = Math.floor(Math.random() * 50) + 1;
    const start = Date.now();
    const res   = http.get(`${BASE_URL}/api/Products/${id}`, { headers: h, tags });
    productDetailDuration.add(Date.now() - start);
    totalRequests.add(1);
    check(res, { 'product detail 200 or 404': (r) => r.status === 200 || r.status === 404 });
    sleep(Math.random() + 0.5);
  });

  // ── 4. Tạo đơn hàng ─────────────────────────────────────────────────────────
  group('4_create_order', () => {
    const id    = Math.floor(Math.random() * 50) + 1;
    const start = Date.now();
    const res   = http.post(
      `${BASE_URL}/api/Orders`,
      JSON.stringify({ items: [{ productId: id, quantity: Math.ceil(Math.random() * 3) }] }),
      { headers: h, tags }
    );
    createOrderDuration.add(Date.now() - start);
    totalRequests.add(1);
    check(res, {
      'order success':  (r) => r.status === 200 || r.status === 201,
      'order not 500':  (r) => r.status !== 500,
    });
    sleep(1);
  });

  // ── 5. Xem danh sách đơn hàng ───────────────────────────────────────────────
  group('5_orders_list', () => {
    const res = http.get(`${BASE_URL}/api/Orders?page=1&pageSize=10`, { headers: h, tags });
    totalRequests.add(1);
    check(res, { 'orders 200': (r) => r.status === 200 });
  });

  sleep(Math.random() * 2 + 1);
}
