/**
 * 01 — Smoke Test
 *
 * Mục đích: Xác nhận toàn bộ flow hoạt động đúng TRƯỚC khi chạy load test.
 * Không kiểm tra performance — chỉ kiểm tra tính đúng đắn.
 *
 * Chạy:
 *   k6 run k6_update/01-smoke-test.js
 *   k6 run --env BASE_URL=http://localhost:5000 k6_update/01-smoke-test.js
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { SharedArray } from 'k6/data';
import papaparse from 'https://jslib.k6.io/papaparse/5.1.1/index.js';

export const options = {
  vus:      2,
  duration: '2m',
  thresholds: {
    http_req_failed:   ['rate<0.01'],    // 0% lỗi khi smoke
    http_req_duration: ['p(95)<5000'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:5000';

const users = new SharedArray('users', function () {
  const content = open('./data/users.csv').replace(/^﻿/, '');
  const rows = papaparse.parse(content, { header: true, skipEmptyLines: true }).data
    .filter(u => u.username);
  if (rows.length === 0) throw new Error('users.csv rỗng hoặc không có dòng hợp lệ');
  return rows;
});

export function setup() {
  const res = http.get(`${BASE_URL}/health`);
  if (res.status !== 200) {
    throw new Error(`[SMOKE] API không phản hồi tại ${BASE_URL}/health — HTTP ${res.status}`);
  }
  console.log(`[SMOKE] API online: ${BASE_URL}`);
}

// Đăng nhập và trả về JWT token
function loginAndGetToken(username, password) {
  const res = http.post(
    `${BASE_URL}/api/Auth/login`,
    JSON.stringify({ username, password }),
    { headers: { 'Content-Type': 'application/json' } }
  );

  const ok = check(res, {
    '[smoke] login 200':        (r) => r.status === 200,
    '[smoke] có token trong body': (r) => {
      const b = r.json();
      return !!(b && (b.token || b.accessToken || b.access_token));
    },
  });

  if (!ok) return null;
  const body = res.json();
  return body.token || body.accessToken || body.access_token;
}

export default function () {
  const user = users[__VU % users.length];

  let token;
  group('1_login', () => {
    token = loginAndGetToken(user.username, user.password);
    if (!token) console.error(`[SMOKE] Login thất bại: ${user.username}`);
  });

  if (!token) { sleep(2); return; }

  const headers = {
    Authorization:  `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  group('2_categories', () => {
    const res = http.get(`${BASE_URL}/api/Categories`, { headers });
    check(res, { '[smoke] categories 200': (r) => r.status === 200 });
    sleep(0.5);
  });

  group('3_products_list', () => {
    const res = http.get(`${BASE_URL}/api/Products?page=1&pageSize=20`, { headers });
    check(res, { '[smoke] products 200': (r) => r.status === 200 });
    sleep(0.5);
  });

  group('4_product_detail', () => {
    const res = http.get(`${BASE_URL}/api/Products/1`, { headers });
    check(res, { '[smoke] product detail 200 or 404': (r) => r.status === 200 || r.status === 404 });
    sleep(0.5);
  });

  group('5_create_order', () => {
    const res = http.post(
      `${BASE_URL}/api/Orders`,
      JSON.stringify({ items: [{ productId: 1, quantity: 1 }] }),
      { headers }
    );
    check(res, {
      '[smoke] order không 500': (r) => r.status !== 500,
      '[smoke] order 200 or 201': (r) => r.status === 200 || r.status === 201,
    });
    sleep(0.5);
  });

  group('6_orders_list', () => {
    const res = http.get(`${BASE_URL}/api/Orders?page=1&pageSize=10`, { headers });
    check(res, { '[smoke] orders 200': (r) => r.status === 200 });
  });

  sleep(2);
}
