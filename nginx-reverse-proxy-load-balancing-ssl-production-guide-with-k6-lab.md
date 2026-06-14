# Hướng dẫn Production: Thay Nginx Proxy Manager bằng Nginx thuần, SSL, Reverse Proxy và Load Balancing

> Tài liệu này tổng hợp toàn bộ phần thực hành chuyển từ **Nginx Proxy Manager (NPM)** sang **Nginx thuần** để quản lý domain, SSL, reverse proxy, load balancing nhiều backend API và thêm nhiều website/API khác nhau.

---

## Mục lục

- [1. Mô hình tổng quan](#1-mô-hình-tổng-quan)
  - [1.1. Mô hình cũ với NPM](#11-mô-hình-cũ-với-npm)
  - [1.2. Mô hình mới với Nginx thuần](#12-mô-hình-mới-với-nginx-thuần)
- [2. Điều kiện bắt buộc trước khi cấu hình](#2-điều-kiện-bắt-buộc-trước-khi-cấu-hình)
  - [2.1. Server Nginx](#21-server-nginx)
  - [2.2. Router port forwarding](#22-router-port-forwarding)
  - [2.3. Cloudflare DNS](#23-cloudflare-dns)
- [3. Dừng NPM nếu đang chạy](#3-dừng-npm-nếu-đang-chạy)
- [4. Cài Nginx thuần](#4-cài-nginx-thuần)
- [5. Cấu trúc thư mục Nginx trên Ubuntu](#5-cấu-trúc-thư-mục-nginx-trên-ubuntu)
- [6. Lưu ý rất quan trọng về file trong `sites-available`](#6-lưu-ý-rất-quan-trọng-về-file-trong-sites-available)

---

**Phần A — Cấu hình banking-api với Load Balancing**

- [7. Mục tiêu](#7-mục-tiêu)
- [8. Tạo file cấu hình banking-api](#8-tạo-file-cấu-hình-banking-api)
- [9. Enable banking-api site](#9-enable-banking-api-site)
- [10. Test HTTP trước khi xin SSL](#10-test-http-trước-khi-xin-ssl)
- [11. Xin SSL cho banking-api](#11-xin-ssl-cho-banking-api)
- [12. Nếu certificate đã tồn tại](#12-nếu-certificate-đã-tồn-tại)
- [13. Test sau khi có SSL](#13-test-sau-khi-có-ssl)

---

**Phần B — Biết request đang vào backend nào**

- [14. Dùng response header từ Nginx](#14-dùng-response-header-từ-nginx)
- [15. Dùng Chrome DevTools](#15-dùng-chrome-devtools)
- [16. Tạo endpoint `/server-info` trong ASP.NET Core](#16-tạo-endpoint-server-info-trong-aspnet-core)

---

**Phần C — Thêm website/API mới giống như Add Proxy Host trong NPM**

- [17. Tư duy tương đương NPM](#17-tư-duy-tương-đương-npm)
- [18. Ví dụ thêm domain shopee-api](#18-ví-dụ-thêm-domain-shopee-api)

---

**Phần D — Production Hardening**

- [21. Cấu hình log format có upstream](#21-cấu-hình-log-format-có-upstream)
- [22. Load balancing nâng cao](#22-load-balancing-nâng-cao)
  - [22.1. Round robin mặc định](#221-round-robin-mặc-định)
  - [22.2. Weighted load balancing](#222-weighted-load-balancing)
  - [22.3. Sticky theo IP client](#223-sticky-theo-ip-client)
  - [22.4. Failover cơ bản](#224-failover-cơ-bản)
- [23. Security headers cơ bản](#23-security-headers-cơ-bản)
- [24. Giới hạn upload body size](#24-giới-hạn-upload-body-size)
- [25. WebSocket support](#25-websocket-support)
- [26. ASP.NET Core phía sau reverse proxy](#26-aspnet-core-phía-sau-reverse-proxy)

---

**Phần E — Cloudflare 521 và checklist xử lý lỗi**

- [27. Ý nghĩa lỗi Cloudflare 521](#27-ý-nghĩa-lỗi-cloudflare-521)
- [28. Checklist xử lý 521](#28-checklist-xử-lý-521)
  - [28.1. Kiểm tra Nginx config](#281-kiểm-tra-nginx-config)
  - [28.2. Kiểm tra service](#282-kiểm-tra-service)
  - [28.3. Kiểm tra port 80/443](#283-kiểm-tra-port-80443)
  - [28.4. Kiểm tra firewall Ubuntu](#284-kiểm-tra-firewall-ubuntu)
  - [28.5. Kiểm tra router](#285-kiểm-tra-router)
  - [28.6. Kiểm tra DNS Cloudflare](#286-kiểm-tra-dns-cloudflare)
- [29. Lệnh debug nhanh khi lỗi](#29-lệnh-debug-nhanh-khi-lỗi)

---

**Phần F — File cấu hình mẫu sau khi Certbot cài SSL**

- [30. banking-api sau SSL](#30-banking-api-sau-ssl)
- [31. shopee-api sau SSL](#31-shopee-api-sau-ssl)

---

**Phần G — Quy trình chuẩn khi thêm domain mới**

- [32. Checklist thêm domain mới](#32-checklist-thêm-domain-mới)

---

**Phần H — Các lệnh vận hành thường dùng**

- [33. Kiểm tra config](#33-kiểm-tra-config)
- [34. Reload không downtime](#34-reload-không-downtime)
- [35. Restart Nginx](#35-restart-nginx)
- [36. Xem trạng thái Nginx](#36-xem-trạng-thái-nginx)
- [37. Xem port đang listen](#37-xem-port-đang-listen)
- [38. Xem log lỗi](#38-xem-log-lỗi)
- [39. Xem log access của site](#39-xem-log-access-của-site)
- [40. Liệt kê certificate](#40-liệt-kê-certificate)
- [41. Test gia hạn SSL](#41-test-gia-hạn-ssl)
- [42. Cài lại certificate đã có vào Nginx](#42-cài-lại-certificate-đã-có-vào-nginx)
- [43. Xóa certificate không dùng nữa](#43-xóa-certificate-không-dùng-nữa)

---

**Phần I — Best practices production**

- [44. Quy tắc đặt file](#44-quy-tắc-đặt-file)
- [45. Quy tắc thêm domain](#45-quy-tắc-thêm-domain)
- [46. Không expose backend trực tiếp ra internet](#46-không-expose-backend-trực-tiếp-ra-internet)
- [47. Không chỉnh file Certbot lung tung nếu chưa hiểu](#47-không-chỉnh-file-certbot-lung-tung-nếu-chưa-hiểu)
- [48. Thứ tự chuẩn khi deploy production](#48-thứ-tự-chuẩn-khi-deploy-production)
- [49. Test backend từ Nginx server](#49-test-backend-từ-nginx-server)
- [50. Checklist cuối cùng cho lab của anh](#50-checklist-cuối-cùng-cho-lab-của-anh)
- [51. Tóm tắt tư duy cần nhớ](#51-tóm-tắt-tư-duy-cần-nhớ)
- [52. Bộ lệnh nhanh hay dùng nhất](#52-bộ-lệnh-nhanh-hay-dùng-nhất)
- [Kết luận](#kết-luận)

---

**Uninstall Nginx**

- [Cách 1: Gỡ Nginx nhưng giữ config](#cách-1-gỡ-nginx-nhưng-giữ-config)
- [Cách 2: Gỡ sạch Nginx và xóa config](#cách-2-gỡ-sạch-nginx-và-xóa-config)

---

**Phần J — Thực hành K6 Load Test**

- [J.1. Các endpoint dùng để test](#j1-các-endpoint-dùng-để-test)
- [J.2. Chuẩn bị Nginx cho test 1 backend](#j2-chuẩn-bị-nginx-cho-test-1-backend)
- [J.3. Chuẩn bị Nginx cho test 2 backend](#j3-chuẩn-bị-nginx-cho-test-2-backend)
- [J.4. Nên test qua Cloudflare hay test trực tiếp Nginx?](#j4-nên-test-qua-cloudflare-hay-test-trực-tiếp-nginx)
- [J.5. Tạo thư mục K6 lab](#j5-tạo-thư-mục-k6-lab)
- [J.6. Script K6 read-only load test](#j6-script-k6-read-only-load-test)
- [J.7. Chạy test lần 1 với 1 backend](#j7-chạy-test-lần-1-với-1-backend)
- [J.8. Chạy test lần 2 với 2 backend](#j8-chạy-test-lần-2-với-2-backend)
- [J.9. Xem Nginx log để biết request chia về backend nào](#j9-xem-nginx-log-để-biết-request-chia-về-backend-nào)
- [J.10. Test failover: đang chạy thì tắt VM 192.168.1.51](#j10-test-failover-đang-chạy-thì-tắt-vm-192168151)
- [J.11. Script K6 mixed test có register/login/read](#j11-script-k6-mixed-test-có-registerloginread)
- [J.12. Tăng tải dần để tìm điểm gãy](#j12-tăng-tải-dần-để-tìm-điểm-gãy)
- [J.13. Mẫu bảng so sánh kết quả](#j13-mẫu-bảng-so-sánh-kết-quả)
- [J.14. Checklist trước khi chạy test thật](#j14-checklist-trước-khi-chạy-test-thật)
- [J.15. Cách đọc nhanh kết quả K6](#j15-cách-đọc-nhanh-kết-quả-k6)

---

## 1. Mô hình tổng quan

### 1.1. Mô hình cũ với NPM

```text
Internet
   ↓
Cloudflare DNS
   ↓
Router NAT / Port Forwarding
   ↓
Nginx Proxy Manager - 192.168.1.100
   ↓
Backend API - 192.168.1.50:5065
```

Trong NPM, mỗi lần thêm domain mới, anh vào giao diện rồi thêm **Proxy Host**.

---

### 1.2. Mô hình mới với Nginx thuần

```text
Internet
   ↓
Cloudflare DNS
   ↓
Router NAT / Port Forwarding 80/443
   ↓
Nginx Server - 192.168.1.100
   ↓
Backend Services
   ├── banking-api.ngiveup.org  → 192.168.1.50:5065 / 192.168.1.51:5065
   └── shopee-api.ngiveup.org   → 192.168.1.53:8080
```

Nginx thuần sẽ thay NPM làm cả 3 việc:

```text
1. Reverse proxy theo domain
2. SSL termination với Let's Encrypt
3. Load balancing nhiều backend
```

---

## 2. Điều kiện bắt buộc trước khi cấu hình

### 2.1. Server Nginx

Server dùng làm reverse proxy:

```text
192.168.1.100
```

Server này phải mở được port:

```text
80/tcp
443/tcp
```

---

### 2.2. Router port forwarding

Trên router, forward:

```text
Public port 80  → 192.168.1.100:80
Public port 443 → 192.168.1.100:443
```

Không forward trực tiếp về backend `192.168.1.50`, `192.168.1.51`, `192.168.1.53`.

Backend chỉ được gọi nội bộ bởi Nginx.

---

### 2.3. Cloudflare DNS

Với mỗi domain/subdomain, tạo DNS record trỏ về public IP nhà anh.

Ví dụ:

```text
Type: A
Name: banking-api
Content: <PUBLIC_IP_NHA_ANH>
Proxy status: Proxied hoặc DNS only
```

Thêm domain khác:

```text
Type: A
Name: shopee-api
Content: <PUBLIC_IP_NHA_ANH>
Proxy status: Proxied hoặc DNS only
```

Nếu dùng Cloudflare proxy màu cam, SSL/TLS nên để:

```text
Full hoặc Full (strict)
```

Sau khi Certbot đã cấp SSL thành công trên Nginx origin, nên dùng:

```text
Full (strict)
```

---

## 3. Dừng NPM nếu đang chạy

Nếu trước đó anh chạy NPM bằng Docker trên server `192.168.1.100`, cần dừng để giải phóng port `80` và `443`.

```bash
cd ~/npm
docker compose down
```

Kiểm tra port:

```bash
sudo ss -lntp | grep -E ':80|:443'
```

Nếu NPM đã dừng thì không còn container chiếm port `80`, `443`.

---

## 4. Cài Nginx thuần

Trên server `192.168.1.100`:

```bash
sudo apt update
sudo apt install nginx -y
```

Kiểm tra service:

```bash
sudo systemctl status nginx
```

Bật Nginx tự chạy khi reboot:

```bash
sudo systemctl enable nginx
```

Test local:

```bash
curl -I http://localhost
```

---

## 5. Cấu trúc thư mục Nginx trên Ubuntu

Ubuntu thường dùng cấu trúc:

```text
/etc/nginx/nginx.conf
/etc/nginx/sites-available/
/etc/nginx/sites-enabled/
```

Ý nghĩa:

```text
sites-available/  : nơi lưu file cấu hình site/domain
sites-enabled/    : nơi chứa symlink những site đang bật
```

Mỗi domain nên có 1 file riêng:

```text
/etc/nginx/sites-available/banking-api.conf
/etc/nginx/sites-available/shopee-api.conf
```

Enable site bằng cách tạo symlink:

```bash
sudo ln -s /etc/nginx/sites-available/banking-api.conf /etc/nginx/sites-enabled/banking-api.conf
```

Disable site:

```bash
sudo rm -f /etc/nginx/sites-enabled/banking-api.conf
```

---

## 6. Lưu ý rất quan trọng về file trong `sites-available`

Nếu cấu hình nằm trong:

```text
/etc/nginx/sites-available/*.conf
```

thì **không được viết**:

```nginx
events {
    worker_connections 1024;
}

http {
    ...
}
```

Vì file trong `sites-available` đã được include bên trong block `http` của `/etc/nginx/nginx.conf`.

Nếu thêm `events {}` hoặc `http {}` vào file site, Nginx có thể báo lỗi:

```text
"events" directive is not allowed here
```

hoặc:

```text
"http" directive is not allowed here
```

File site chỉ nên chứa:

```nginx
upstream ...
server ...
```

---

# Phần A — Cấu hình banking-api với Load Balancing

## 7. Mục tiêu

Domain:

```text
banking-api.ngiveup.org
```

Forward tới 2 backend API:

```text
192.168.1.50:5065
192.168.1.51:5065
```

Mô hình:

```text
banking-api.ngiveup.org
   ↓
Nginx 192.168.1.100
   ↓
upstream api_backend
   ├── 192.168.1.50:5065
   └── 192.168.1.51:5065
```

---

## 8. Tạo file cấu hình banking-api

```bash
sudo nano /etc/nginx/sites-available/banking-api.conf
```

Nội dung production cơ bản:

```nginx
# [BẮT BUỘC khi load balance] Khai báo nhóm backend servers
# Tên "banking_api_backend" tự đặt — phải khớp với proxy_pass bên dưới
upstream banking_api_backend {
    # [NÊN CÓ] max_fails=3: sau 3 lần lỗi liên tiếp → đánh dấu backend tạm thời down
    # fail_timeout=10s: trong 10 giây tiếp theo sẽ không gửi request vào backend đó
    # Đây là passive health check — Nginx chỉ biết backend fail khi có request thật bị lỗi
    server 192.168.1.50:5065 max_fails=3 fail_timeout=10s;
    server 192.168.1.51:5065 max_fails=3 fail_timeout=10s;

    # [NÊN CÓ] Giữ tối đa 32 TCP connection sẵn sàng tái sử dụng (connection pool)
    # Tránh tốn thời gian TCP handshake cho mỗi request mới → tăng hiệu năng
    # Yêu cầu phải dùng proxy_http_version 1.1 và proxy_set_header Connection "" bên dưới
    keepalive 32;
}

server {
    # [BẮT BUỘC] Nginx lắng nghe port 80 (HTTP)
    listen 80;

    # [BẮT BUỘC] Chỉ xử lý request có Host header khớp với domain này
    # Nếu server có nhiều domain, mỗi domain có 1 server block riêng với server_name khác nhau
    server_name banking-api.ngiveup.org;

    # [NÊN CÓ] Ghi log ra file riêng theo từng domain để dễ debug và tách biệt
    # Nếu không khai báo, log sẽ vào /var/log/nginx/access.log và error.log chung
    access_log /var/log/nginx/banking-api-access.log;
    error_log  /var/log/nginx/banking-api-error.log;

    # [NÊN CÓ] Thời gian timeout khi Nginx giao tiếp với backend
    # Nếu backend chậm hơn giới hạn này → Nginx trả 504 Gateway Timeout cho client
    proxy_connect_timeout 60s;  # Tối đa 60s để thiết lập kết nối TCP tới backend
    proxy_send_timeout    60s;  # Tối đa 60s để gửi xong toàn bộ request tới backend
    proxy_read_timeout    60s;  # Tối đa 60s chờ backend gửi lại response

    location / {
        # [BẮT BUỘC] Chuyển tiếp request đến upstream group đã khai báo ở trên
        proxy_pass http://banking_api_backend;

        # [BẮT BUỘC khi dùng keepalive] HTTP/1.1 mới hỗ trợ keepalive
        # Mặc định Nginx dùng HTTP/1.0 với backend → không tái sử dụng connection được
        proxy_http_version 1.1;

        # [BẮT BUỘC khi dùng keepalive] Xóa header Connection để upstream keepalive hoạt động
        # HTTP/1.1 mặc định có "Connection: keep-alive" — cần clear để Nginx tự quản lý pool
        # ⚠️  KHÔNG dùng dòng này nếu route cần WebSocket — WebSocket cần "Connection: upgrade"
        proxy_set_header Connection "";

        # --- Forwarded Headers: cho backend biết thông tin request gốc ---

        # [NÊN CÓ] Truyền hostname gốc của request (banking-api.ngiveup.org)
        # Nếu không set: backend nhận được tên upstream thay vì domain thật
        # ASP.NET dùng giá trị này để tạo link, redirect đúng domain
        proxy_set_header Host              $host;

        # [NÊN CÓ] IP thật của client (chỉ 1 IP duy nhất)
        # Dùng khi backend cần IP client để: rate limiting, audit log, geo-block
        proxy_set_header X-Real-IP         $remote_addr;

        # [NÊN CÓ] Chuỗi IP nếu request qua nhiều proxy/CDN
        # Ví dụ khi qua Cloudflare: "203.0.113.1, 162.158.x.x" — IP thật client ở đầu
        # $proxy_add_x_forwarded_for = ghép IP Nginx vào sau chuỗi X-Forwarded-For cũ
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;

        # [NÊN CÓ] Cho backend biết client dùng http hay https
        # Quan trọng để ASP.NET redirect đúng scheme, tạo cookie Secure đúng chỗ
        proxy_set_header X-Forwarded-Proto $scheme;

        # [TÙY TRƯỜNG HỢP] Host gốc của request — thường trùng với $host
        # Cần thiết khi backend có logic kiểm tra Host header chặt chẽ
        proxy_set_header X-Forwarded-Host  $host;

        # [TÙY TRƯỜNG HỢP] Port gốc của request (80 hoặc 443)
        # Hữu ích khi backend cần tạo URL đầy đủ bao gồm port
        proxy_set_header X-Forwarded-Port  $server_port;

        # [TÙY TRƯỜNG HỢP — dùng để debug] Hiển thị backend nào nhận request trong response header
        # Nhìn thấy khi curl -I hoặc Chrome DevTools → Network → Headers
        # ⚠️  Nên BỎ trên production thật vì lộ IP nội bộ; giữ lại trong môi trường lab/staging
        add_header X-Upstream-Addr   $upstream_addr always;
        add_header X-Upstream-Status $upstream_status always;
    }
}

# [TÙY TRƯỜNG HỢP — nên có] Server block nội bộ cho health check và monitoring
# Chạy trên port 8080 — KHÔNG forward port này ra internet, chỉ dùng trong LAN
server {
    listen 8080;
    server_name _;  # "_" = catch-all, khớp mọi hostname vì chỉ dùng nội bộ

    # Endpoint đơn giản để monitoring tool (Zabbix, Prometheus...) kiểm tra Nginx còn sống
    location /nginx-health {
        add_header Content-Type text/plain;
        return 200 "nginx ok\n";
    }

    # Trang trạng thái Nginx: hiển thị số active connections, requests đang xử lý
    location /nginx-status {
        stub_status on;          # Module built-in của Nginx, không cần cài thêm
        allow 127.0.0.1;         # Chỉ cho phép truy cập từ localhost
        allow 192.168.1.0/24;    # Và từ toàn bộ dải mạng LAN
        deny all;                # Chặn tất cả IP còn lại
    }
}
```

---

## 9. Enable banking-api site

```bash
sudo ln -s /etc/nginx/sites-available/banking-api.conf /etc/nginx/sites-enabled/banking-api.conf
```

Nếu default site không dùng nữa:

```bash
sudo rm -f /etc/nginx/sites-enabled/default
```

Kiểm tra:

```bash
ls -l /etc/nginx/sites-enabled
```

Test config:

```bash
sudo nginx -t
```

Reload:

```bash
sudo systemctl reload nginx
```

---

## 10. Test HTTP trước khi xin SSL

```bash
curl -I http://banking-api.ngiveup.org/swagger/index.html
```

Nếu trả về `200`, `301`, `302`, hoặc response từ app, nghĩa là HTTP đã thông.

Không nên xin SSL khi HTTP chưa chạy được.

---

## 11. Xin SSL cho banking-api

Cài Certbot:

```bash
sudo apt install certbot python3-certbot-nginx -y
```

Câu lệnh xin SSL chuẩn:

```bash
sudo certbot --nginx \
  -d banking-api.ngiveup.org \
  --email sieupham3057@gmail.com \
  --agree-tos \
  --redirect \
  --no-eff-email
```

Ý nghĩa:

```text
--nginx       Certbot tự tìm server block và cài SSL vào Nginx
-d            Domain cần cấp SSL
--email       Email nhận cảnh báo gia hạn/hết hạn certificate
--agree-tos   Đồng ý điều khoản Let's Encrypt
--redirect    Tự redirect HTTP sang HTTPS
--no-eff-email Không chia sẻ email với EFF
```

---

## 12. Nếu certificate đã tồn tại

Khi Certbot báo:

```text
Certificate not yet due for renewal

1: Attempt to reinstall this existing certificate
2: Renew & replace the certificate
```

Chọn:

```text
1
```

Vì certificate đã có, chỉ cần reinstall vào Nginx config. Không chọn `2` nếu chưa cần, để tránh rate limit.

---

## 13. Test sau khi có SSL

```bash
sudo nginx -t
sudo systemctl reload nginx
```

Test HTTPS:

```bash
curl -I https://banking-api.ngiveup.org/swagger/index.html
```

Test HTTP redirect sang HTTPS:

```bash
curl -I http://banking-api.ngiveup.org/swagger/index.html
```

Kỳ vọng:

```text
HTTP/1.1 301 Moved Permanently
Location: https://banking-api.ngiveup.org/swagger/index.html
```

Kiểm tra auto-renew:

```bash
sudo certbot renew --dry-run
```

---

# Phần B — Biết request đang vào backend nào

## 14. Dùng response header từ Nginx

Trong `location /`, thêm:

```nginx
add_header X-Upstream-Addr   $upstream_addr always;
add_header X-Upstream-Status $upstream_status always;
```

Sau đó reload:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

Test:

```bash
curl -I https://banking-api.ngiveup.org/swagger/index.html
```

Kết quả có thể thấy:

```text
X-Upstream-Addr: 192.168.1.50:5065
X-Upstream-Status: 200
```

Gọi nhiều lần:

```bash
curl -I https://banking-api.ngiveup.org/swagger/index.html
curl -I https://banking-api.ngiveup.org/swagger/index.html
curl -I https://banking-api.ngiveup.org/swagger/index.html
```

Nếu round robin hoạt động, backend sẽ luân phiên:

```text
192.168.1.50:5065
192.168.1.51:5065
192.168.1.50:5065
192.168.1.51:5065
```

---

## 15. Dùng Chrome DevTools

Mở Chrome:

```text
F12 → Network → Reload trang Swagger → click request index.html → Headers
```

Tìm:

```text
X-Upstream-Addr
X-Upstream-Status
```

---

## 16. Tạo endpoint `/server-info` trong ASP.NET Core

Trong `Program.cs`:

```csharp
app.MapGet("/server-info", () => new
{
    MachineName = Environment.MachineName,
    HostName = System.Net.Dns.GetHostName(),
    Time = DateTime.Now
});
```

Test:

```bash
curl https://banking-api.ngiveup.org/server-info
curl https://banking-api.ngiveup.org/server-info
curl https://banking-api.ngiveup.org/server-info
```

Nếu 2 backend là 2 VM/container khác nhau, `MachineName` hoặc `HostName` sẽ khác nhau.

---

# Phần C — Thêm website/API mới giống như Add Proxy Host trong NPM

## 17. Tư duy tương đương NPM

Trong NPM:

```text
Add Proxy Host
```

Trong Nginx thuần:

```text
Tạo thêm 1 file .conf trong /etc/nginx/sites-available/
```

Mapping tương đương:

```text
NPM Domain Names          = server_name domain;
NPM Forward Hostname/IP   = proxy_pass http://ip:port;
NPM SSL tab               = certbot --nginx -d domain
```

---

## 18. Ví dụ thêm domain shopee-api

Domain:

```text
shopee-api.ngiveup.org
```

Backend:

```text
192.168.1.53:8080
```

Tạo file:

```bash
sudo nano /etc/nginx/sites-available/shopee-api.conf
```

Nội dung:

```nginx
server {
    listen 80;                              # [BẮT BUỘC] Lắng nghe HTTP
    server_name shopee-api.ngiveup.org;     # [BẮT BUỘC] Domain của site này

    access_log /var/log/nginx/shopee-api-access.log;  # [NÊN CÓ] Log riêng theo domain
    error_log  /var/log/nginx/shopee-api-error.log;

    proxy_connect_timeout 60s;  # [NÊN CÓ] Timeout kết nối tới backend
    proxy_send_timeout    60s;  # [NÊN CÓ] Timeout gửi request
    proxy_read_timeout    60s;  # [NÊN CÓ] Timeout chờ response — tăng nếu backend xử lý lâu

    location / {
        # [BẮT BUỘC] Forward thẳng tới 1 backend cụ thể (không dùng upstream vì chỉ có 1 server)
        proxy_pass http://192.168.1.53:8080;

        proxy_http_version 1.1;      # [NÊN CÓ] Dùng HTTP/1.1 để hỗ trợ keepalive
        proxy_set_header Connection "";  # [NÊN CÓ] Cần khi dùng HTTP/1.1 keepalive

        proxy_set_header Host              $host;   # [NÊN CÓ] Truyền domain thật vào backend
        proxy_set_header X-Real-IP         $remote_addr;  # [NÊN CÓ] IP client thật
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;  # [NÊN CÓ] Chuỗi IP qua proxy
        proxy_set_header X-Forwarded-Proto $scheme;       # [NÊN CÓ] http hay https
        proxy_set_header X-Forwarded-Host  $host;         # [TÙY TRƯỜNG HỢP]
        proxy_set_header X-Forwarded-Port  $server_port;  # [TÙY TRƯỜNG HỢP]
    }
}
```

Enable:

```bash
sudo ln -s /etc/nginx/sites-available/shopee-api.conf /etc/nginx/sites-enabled/shopee-api.conf
```

Test:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

Test HTTP:

```bash
curl -I http://shopee-api.ngiveup.org
```

Xin SSL:

```bash
sudo certbot --nginx \
  -d shopee-api.ngiveup.org \
  --email sieupham3057@gmail.com \
  --agree-tos \
  --redirect \
  --no-eff-email
```

Test HTTPS:

```bash
curl -I https://shopee-api.ngiveup.org
```

---

# Phần D — Production Hardening

## 21. Cấu hình log format có upstream

Mở file chính:

```bash
sudo nano /etc/nginx/nginx.conf
```

Trong block `http { ... }`, thêm:

```nginx
# [NÊN CÓ] Định nghĩa log format tùy chỉnh có thêm thông tin upstream
# Đặt trong block http{} của /etc/nginx/nginx.conf, không đặt trong file site
log_format upstreamlog '$remote_addr - $host "$request" '
                       'status=$status '
                       'upstream_addr=$upstream_addr '          # IP:port của backend đã nhận request
                       'upstream_status=$upstream_status '      # HTTP status code backend trả về
                       'request_time=$request_time '            # Tổng thời gian xử lý (giây) tính từ phía client
                       'upstream_response_time=$upstream_response_time '  # Thời gian backend xử lý (không tính network tới client)
                       'xff="$http_x_forwarded_for"';           # Header X-Forwarded-For nếu có (từ Cloudflare)
```

Sau đó trong từng site, khai báo dùng format vừa định nghĩa:

```nginx
# [NÊN CÓ] Dùng format upstreamlog thay vì format mặc định để log có đủ thông tin debug
access_log /var/log/nginx/banking-api-access.log upstreamlog;
```

Reload:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

Xem log:

```bash
sudo tail -f /var/log/nginx/banking-api-access.log
```

Ví dụ log:

```text
status=200 upstream_addr=192.168.1.50:5065 upstream_status=200
status=200 upstream_addr=192.168.1.51:5065 upstream_status=200
```

---

## 22. Load balancing nâng cao

### 22.1. Round robin mặc định

```nginx
upstream banking_api_backend {
    # [MẶC ĐỊNH] Không cần khai báo gì thêm — Nginx tự chia đều theo vòng tròn
    # Request 1 → .50, Request 2 → .51, Request 3 → .50, ...
    # Phù hợp khi 2 server có cùng cấu hình và hiệu năng tương đương
    server 192.168.1.50:5065;
    server 192.168.1.51:5065;
}
```

Request chia đều:

```text
Request 1 → 192.168.1.50
Request 2 → 192.168.1.51
Request 3 → 192.168.1.50
Request 4 → 192.168.1.51
```

---

### 22.2. Weighted load balancing

Nếu muốn server `.50` nhận nhiều tải hơn:

```nginx
upstream banking_api_backend {
    # [TÙY TRƯỜNG HỢP] weight: số lượng "phần" tải mỗi server nhận
    # .50 nhận 2 request, .51 nhận 1 request, rồi lặp lại
    # Dùng khi một server mạnh hơn (RAM/CPU nhiều hơn) — muốn phân phối tải theo tỷ lệ
    server 192.168.1.50:5065 weight=2;
    server 192.168.1.51:5065 weight=1;
}
```

Tỷ lệ gần đúng:

```text
192.168.1.50 nhận 2 phần
192.168.1.51 nhận 1 phần
```

---

### 22.3. Sticky theo IP client

```nginx
upstream banking_api_backend {
    # [TÙY TRƯỜNG HỢP] ip_hash: hash IP client để cùng 1 client luôn vào cùng 1 backend
    # Dùng khi app có session lưu trong bộ nhớ (in-memory session) — không chia sẻ session giữa backends
    # ⚠️  Nếu đi qua Cloudflare proxy (màu cam): IP client Nginx thấy là IP của Cloudflare
    #     → ip_hash sẽ không hoạt động đúng, tất cả request bị gom vào 1 backend
    #     → Cần đọc header CF-Connecting-IP hoặc X-Real-IP để lấy IP thật của client
    ip_hash;
    server 192.168.1.50:5065;
    server 192.168.1.51:5065;
}
```

Cùng một client IP sẽ thường vào cùng một backend.

Lưu ý: Nếu đi qua Cloudflare, IP client thật có thể cần xử lý thêm với Cloudflare real IP.

---

### 22.4. Failover cơ bản

```nginx
upstream banking_api_backend {
    # [NÊN CÓ] Passive health check — phát hiện backend lỗi dựa trên request thực tế
    # max_fails=3: sau 3 lần trả lỗi (kết nối bị từ chối, timeout, 5xx) trong fail_timeout giây
    #              → đánh dấu backend này là "unavailable"
    # fail_timeout=10s: trong 10 giây tiếp theo KHÔNG gửi request vào backend đó
    #                   sau 10 giây sẽ thử lại 1 request để kiểm tra backend đã hồi phục chưa
    server 192.168.1.50:5065 max_fails=3 fail_timeout=10s;
    server 192.168.1.51:5065 max_fails=3 fail_timeout=10s;
}
```

Lưu ý quan trọng:

```text
max_fails=3        Lỗi 3 lần thì tạm coi backend fail
fail_timeout=10s   Trong 10 giây tạm không gửi request vào backend đó
```

Nginx Open Source không có active health check chi tiết như Nginx Plus. Nó chủ yếu dùng passive health check dựa trên lỗi khi proxy request.

> **Active vs Passive health check:**
> - **Passive** (Nginx free): chỉ biết backend chết khi có request thật bị lỗi
> - **Active** (Nginx Plus / module thêm): Nginx chủ động gọi `/health` định kỳ để kiểm tra, không cần đợi request thật

---

## 23. Security headers cơ bản

Có thể thêm trong block `server` HTTPS:

```nginx
# [NÊN CÓ] Ngăn site bị nhúng vào <iframe> trên domain khác → chống Clickjacking
# SAMEORIGIN: chỉ cho phép iframe cùng domain; DENY: cấm hoàn toàn; ALLOW-FROM: cho phép domain cụ thể
add_header X-Frame-Options "SAMEORIGIN" always;

# [NÊN CÓ] Ngăn browser tự đoán (sniff) kiểu file khác với Content-Type được khai báo
# Ví dụ: ngăn browser chạy file .txt như JavaScript → chống MIME type confusion attack
add_header X-Content-Type-Options "nosniff" always;

# [NÊN CÓ] Kiểm soát thông tin Referer được gửi khi click link ra ngoài domain
# strict-origin-when-cross-origin: gửi full URL nếu cùng origin, chỉ gửi origin nếu khác origin
add_header Referrer-Policy "strict-origin-when-cross-origin" always;

# [TÙY TRƯỜNG HỢP] Content-Security-Policy (CSP) — KHÔNG thêm vào đây nếu chưa hiểu rõ
# CSP quá chặt có thể làm Swagger UI, Redoc, JS/CSS từ CDN bị chặn hoàn toàn
# add_header Content-Security-Policy "default-src 'self'" always;
```

Với API/Swagger, cẩn thận khi thêm CSP vì có thể làm Swagger UI lỗi nếu cấu hình quá chặt.

---

## 24. Giới hạn upload body size

Nếu API cần upload file:

```nginx
client_max_body_size 20M;
```

Đặt trong `server` hoặc `location`.

Ví dụ:

```nginx
server {
    listen 80;
    server_name banking-api.ngiveup.org;

    # [TÙY TRƯỜNG HỢP] Giới hạn kích thước body của request
    # Mặc định Nginx giới hạn 1MB — cần tăng nếu API có upload file
    # Đặt ở server level: áp dụng cho tất cả location trong server block này
    # Đặt ở location level: chỉ áp dụng cho endpoint cụ thể (ví dụ chỉ /upload)
    client_max_body_size 20M;

    location / {
        proxy_pass http://banking_api_backend;
    }
}
```

---

## 25. WebSocket support

Nếu app dùng WebSocket hoặc SignalR, thêm:

```nginx
proxy_http_version 1.1;
proxy_set_header Upgrade $http_upgrade;
proxy_set_header Connection "upgrade";
```

Cấu hình mẫu:

```nginx
location / {
    proxy_pass http://banking_api_backend;

    proxy_http_version 1.1;  # [BẮT BUỘC cho WebSocket] WebSocket yêu cầu HTTP/1.1

    # [BẮT BUỘC cho WebSocket] Truyền header Upgrade để browser và backend thỏa thuận nâng cấp kết nối
    # $http_upgrade = giá trị header Upgrade từ client (thường là "websocket")
    proxy_set_header Upgrade $http_upgrade;

    # [BẮT BUỘC cho WebSocket] Báo cho backend biết đây là yêu cầu upgrade connection
    # ⚠️  Dùng "upgrade" ở đây, KHÔNG dùng "" — ngược lại với config keepalive thông thường
    proxy_set_header Connection "upgrade";

    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Không nên dùng đồng thời:

```nginx
proxy_set_header Connection "";
```

với WebSocket route, vì WebSocket cần `Connection: upgrade`.

---

## 26. ASP.NET Core phía sau reverse proxy

Trong ASP.NET Core, nếu cần app nhận đúng scheme HTTPS, IP client, host, nên bật Forwarded Headers.

Ví dụ trong `Program.cs`:

```csharp
using Microsoft.AspNetCore.HttpOverrides;

var builder = WebApplication.CreateBuilder(args);

builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders =
        ForwardedHeaders.XForwardedFor |
        ForwardedHeaders.XForwardedProto |
        ForwardedHeaders.XForwardedHost;

    options.KnownNetworks.Clear();
    options.KnownProxies.Clear();
});

var app = builder.Build();

app.UseForwardedHeaders();
```

Đặt `UseForwardedHeaders()` sớm, trước authentication/authorization nếu có.

---

# Phần E — Cloudflare 521 và checklist xử lý lỗi

## 27. Ý nghĩa lỗi Cloudflare 521

Lỗi:

```text
521 Web server is down
```

Nghĩa là:

```text
Browser → Cloudflare: OK
Cloudflare → Origin Server: Không connect được
```

Thường do:

```text
1. Nginx không chạy
2. Nginx không listen port 80/443
3. Router chưa forward 80/443 đúng về 192.168.1.100
4. Firewall chặn 80/443
5. Public IP trên Cloudflare sai
6. Nginx config lỗi nên reload/start fail
```

---

## 28. Checklist xử lý 521

### 28.1. Kiểm tra Nginx config

```bash
sudo nginx -t
```

Nếu fail, sửa lỗi trước.

---

### 28.2. Kiểm tra service

```bash
sudo systemctl status nginx
```

Nếu chưa chạy:

```bash
sudo systemctl start nginx
```

Xem log nếu lỗi:

```bash
sudo journalctl -u nginx -n 100 --no-pager
```

---

### 28.3. Kiểm tra port 80/443

```bash
sudo ss -lntp | grep -E ':80|:443'
```

Kỳ vọng:

```text
LISTEN 0 511 0.0.0.0:80
LISTEN 0 511 0.0.0.0:443
```

---

### 28.4. Kiểm tra firewall Ubuntu

```bash
sudo ufw status
```

Nếu UFW bật:

```bash
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw reload
```

---

### 28.5. Kiểm tra router

Router phải forward:

```text
80  → 192.168.1.100:80
443 → 192.168.1.100:443
```

Không forward sang backend API.

---

### 28.6. Kiểm tra DNS Cloudflare

Domain phải trỏ tới public IP hiện tại của nhà anh.

Có thể kiểm tra từ máy local:

```bash
nslookup banking-api.ngiveup.org
```

Hoặc dùng Cloudflare dashboard kiểm tra record.

---

## 29. Lệnh debug nhanh khi lỗi

Khi gặp lỗi, chạy nguyên cụm:

```bash
sudo nginx -t
sudo systemctl status nginx --no-pager
sudo ss -lntp | grep -E ':80|:443'
sudo tail -n 50 /var/log/nginx/error.log
ls -l /etc/nginx/sites-available
ls -l /etc/nginx/sites-enabled
```

---

# Phần F — File cấu hình mẫu sau khi Certbot cài SSL

Sau khi chạy Certbot, file có thể thành dạng như sau.

## 30. banking-api sau SSL

```nginx
upstream banking_api_backend {
    server 192.168.1.50:5065 max_fails=3 fail_timeout=10s;
    server 192.168.1.51:5065 max_fails=3 fail_timeout=10s;
    keepalive 32;
}

# Server block chính — xử lý HTTPS (port 443)
server {
    server_name banking-api.ngiveup.org;

    access_log /var/log/nginx/banking-api-access.log;
    error_log  /var/log/nginx/banking-api-error.log;

    proxy_connect_timeout 60s;
    proxy_send_timeout    60s;
    proxy_read_timeout    60s;

    location / {
        proxy_pass http://banking_api_backend;
        proxy_http_version 1.1;
        proxy_set_header Connection "";

        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        # [QUAN TRỌNG sau SSL] $scheme ở đây sẽ là "https" — backend nhận đúng scheme
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host  $host;
        proxy_set_header X-Forwarded-Port  $server_port;

        add_header X-Upstream-Addr   $upstream_addr always;
        add_header X-Upstream-Status $upstream_status always;
    }

    # --- Các dòng dưới do Certbot tự thêm vào — KHÔNG xóa hay sửa thủ công ---

    listen 443 ssl;  # [BẮT BUỘC] Lắng nghe HTTPS trên port 443

    # [BẮT BUỘC] Đường dẫn tới certificate và private key do Certbot cấp
    # fullchain.pem = certificate của domain + certificate chain của Let's Encrypt
    ssl_certificate /etc/letsencrypt/live/banking-api.ngiveup.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/banking-api.ngiveup.org/privkey.pem;

    # [BẮT BUỘC] File cấu hình SSL tối ưu của Certbot: TLS version, cipher suite, HSTS...
    # Xem nội dung: cat /etc/letsencrypt/options-ssl-nginx.conf
    include /etc/letsencrypt/options-ssl-nginx.conf;

    # [BẮT BUỘC] Diffie-Hellman parameters — tăng bảo mật cho key exchange
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;
}

# Server block phụ — redirect HTTP → HTTPS
server {
    listen 80;
    server_name banking-api.ngiveup.org;
    # [BẮT BUỘC] 301 Permanent Redirect: chuyển toàn bộ HTTP request sang HTTPS
    # $host = domain, $request_uri = đường dẫn + query string gốc (giữ nguyên URL)
    return 301 https://$host$request_uri;
}
```

---

## 31. shopee-api sau SSL

```nginx
# Server block HTTPS (port 443) — do Certbot chỉnh sửa từ config HTTP ban đầu
server {
    server_name shopee-api.ngiveup.org;

    access_log /var/log/nginx/shopee-api-access.log;
    error_log  /var/log/nginx/shopee-api-error.log;

    proxy_connect_timeout 60s;
    proxy_send_timeout    60s;
    proxy_read_timeout    60s;

    location / {
        proxy_pass http://192.168.1.53:8080;  # Forward tới 1 backend duy nhất (không cần upstream)
        proxy_http_version 1.1;
        proxy_set_header Connection "";

        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host  $host;
        proxy_set_header X-Forwarded-Port  $server_port;
    }

    # --- Certbot managed — không chỉnh thủ công ---
    listen 443 ssl;
    ssl_certificate /etc/letsencrypt/live/shopee-api.ngiveup.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/shopee-api.ngiveup.org/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;  # TLS config tối ưu
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;    # DH parameters
}

# Server block HTTP — chỉ để redirect sang HTTPS, không xử lý gì khác
server {
    listen 80;
    server_name shopee-api.ngiveup.org;
    return 301 https://$host$request_uri;  # Permanent redirect giữ nguyên đường dẫn gốc
}
```

---

# Phần G — Quy trình chuẩn khi thêm domain mới

## 32. Checklist thêm domain mới

Ví dụ muốn thêm:

```text
new-api.ngiveup.org → 192.168.1.60:8080
```

### Bước 1: Tạo DNS trên Cloudflare

```text
A record: new-api → Public IP nhà anh
```

### Bước 2: Tạo file Nginx

```bash
sudo nano /etc/nginx/sites-available/new-api.conf
```

Nội dung:

```nginx
# Template tối giản khi thêm domain mới — chỉ HTTP, chưa có SSL
# Certbot sẽ thêm SSL và tạo redirect block sau khi chạy certbot --nginx
server {
    listen 80;                          # [BẮT BUỘC] HTTP port
    server_name new-api.ngiveup.org;    # [BẮT BUỘC] Domain mới cần thêm

    # [TÙY CHỌN — nên thêm] Log riêng để dễ debug từ ngày đầu
    # access_log /var/log/nginx/new-api-access.log;
    # error_log  /var/log/nginx/new-api-error.log;

    location / {
        proxy_pass http://192.168.1.60:8080;  # [BẮT BUỘC] IP:port của backend mới

        proxy_http_version 1.1;       # [NÊN CÓ] HTTP/1.1 cho keepalive
        proxy_set_header Connection "";  # [NÊN CÓ] Đi kèm với keepalive

        proxy_set_header Host              $host;                    # [NÊN CÓ]
        proxy_set_header X-Real-IP         $remote_addr;             # [NÊN CÓ]
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;  # [NÊN CÓ]
        proxy_set_header X-Forwarded-Proto $scheme;                  # [NÊN CÓ]
        proxy_set_header X-Forwarded-Host  $host;                    # [TÙY TRƯỜNG HỢP]
        proxy_set_header X-Forwarded-Port  $server_port;             # [TÙY TRƯỜNG HỢP]
    }
}
```

### Bước 3: Enable site

```bash
sudo ln -s /etc/nginx/sites-available/new-api.conf /etc/nginx/sites-enabled/new-api.conf
```

### Bước 4: Test và reload

```bash
sudo nginx -t
sudo systemctl reload nginx
```

### Bước 5: Test HTTP

```bash
curl -I http://new-api.ngiveup.org
```

### Bước 6: Xin SSL

```bash
sudo certbot --nginx \
  -d new-api.ngiveup.org \
  --email sieupham3057@gmail.com \
  --agree-tos \
  --redirect \
  --no-eff-email
```

### Bước 7: Test HTTPS

```bash
curl -I https://new-api.ngiveup.org
```

---

# Phần H — Các lệnh vận hành thường dùng

## 33. Kiểm tra config

```bash
sudo nginx -t
```

## 34. Reload không downtime

```bash
sudo systemctl reload nginx
```

## 35. Restart Nginx

```bash
sudo systemctl restart nginx
```

## 36. Xem trạng thái Nginx

```bash
sudo systemctl status nginx
```

## 37. Xem port đang listen

```bash
sudo ss -lntp | grep -E ':80|:443|:8080'
```

## 38. Xem log lỗi

```bash
sudo tail -f /var/log/nginx/error.log
```

## 39. Xem log access của site

```bash
sudo tail -f /var/log/nginx/banking-api-access.log
sudo tail -f /var/log/nginx/shopee-api-access.log
```

## 40. Liệt kê certificate

```bash
sudo certbot certificates
```

## 41. Test gia hạn SSL

```bash
sudo certbot renew --dry-run
```

## 42. Cài lại certificate đã có vào Nginx

```bash
sudo certbot install --cert-name banking-api.ngiveup.org
```

## 43. Xóa certificate không dùng nữa

```bash
sudo certbot delete --cert-name old-domain.ngiveup.org
```

---

# Phần I — Best practices production

## 44. Quy tắc đặt file

Nên đặt file rõ ràng theo domain:

```text
banking-api.conf
shopee-api.conf
jira.conf
grafana.conf
keycloak.conf
```

Không nên đặt tên file lệch với domain, ví dụ:

```text
shoppe-api.conf nhưng server_name lại là shopee-api.ngiveup.org
```

Vì dễ gây nhầm, symlink sai, Certbot không match được.

---

## 45. Quy tắc thêm domain

Mỗi domain riêng nên có:

```text
1 file config riêng
1 access log riêng
1 error log riêng
1 cert riêng
```

Ví dụ:

```text
/etc/nginx/sites-available/banking-api.conf
/var/log/nginx/banking-api-access.log
/var/log/nginx/banking-api-error.log
/etc/letsencrypt/live/banking-api.ngiveup.org/
```

---

## 46. Không expose backend trực tiếp ra internet

Không nên NAT router kiểu:

```text
Public 5065 → 192.168.1.50:5065
Public 8080 → 192.168.1.53:8080
```

Nên chỉ expose:

```text
Public 80  → Nginx
Public 443 → Nginx
```

Backend service chỉ mở trong LAN/private network.

---

## 47. Không chỉnh file Certbot lung tung nếu chưa hiểu

Certbot sẽ thêm comment:

```nginx
# managed by Certbot
```

Không nên xóa các dòng SSL này nếu không cần:

```nginx
ssl_certificate ...
ssl_certificate_key ...
include /etc/letsencrypt/options-ssl-nginx.conf;
ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;
```

Nếu muốn sửa proxy logic, thường chỉ sửa trong block:

```nginx
location / {
    ...
}
```

---

## 48. Thứ tự chuẩn khi deploy production

```text
1. Deploy backend service nội bộ
2. Test backend từ Nginx server bằng curl IP:PORT
3. Tạo DNS Cloudflare
4. Tạo file Nginx HTTP port 80
5. nginx -t
6. reload nginx
7. Test HTTP domain
8. Xin SSL bằng Certbot
9. Test HTTPS
10. Test auto-renew
11. Bật monitoring/log
```

---

## 49. Test backend từ Nginx server

Trước khi cấu hình proxy, luôn test backend nội bộ:

```bash
curl -I http://192.168.1.50:5065/swagger/index.html
curl -I http://192.168.1.51:5065/swagger/index.html
curl -I http://192.168.1.53:8080
```

Nếu Nginx server không gọi được backend IP/port, cấu hình domain cũng sẽ lỗi.

---

## 50. Checklist cuối cùng cho lab của anh

### Banking API

```text
Domain: banking-api.ngiveup.org
Nginx: 192.168.1.100
Backend 1: 192.168.1.50:5065
Backend 2: 192.168.1.51:5065
SSL: Let's Encrypt Certbot
LB: Nginx upstream round robin
```

Test:

```bash
curl -I https://banking-api.ngiveup.org/swagger/index.html
curl -I https://banking-api.ngiveup.org/swagger/index.html
curl -I https://banking-api.ngiveup.org/swagger/index.html
```

Xem backend:

```text
X-Upstream-Addr: 192.168.1.50:5065
X-Upstream-Addr: 192.168.1.51:5065
```

---

### Shopee API / Website

```text
Domain: shopee-api.ngiveup.org
Nginx: 192.168.1.100
Backend: 192.168.1.53:8080
SSL: Let's Encrypt Certbot
```

Test:

```bash
curl -I https://shopee-api.ngiveup.org
```

---

# 51. Tóm tắt tư duy cần nhớ

```text
Cloudflare chỉ trỏ domain về public IP.
Router chỉ forward 80/443 về Nginx.
Nginx quyết định domain nào đi vào backend nào.
Certbot cấp SSL theo server_name trong Nginx.
Mỗi domain nên là 1 file .conf riêng.
Load balancing dùng upstream.
Muốn biết request vào backend nào thì dùng $upstream_addr.
```

Tương đương với NPM:

```text
NPM Add Proxy Host = tạo file /etc/nginx/sites-available/domain.conf
NPM Forward Host   = proxy_pass http://ip:port
NPM SSL            = certbot --nginx -d domain
NPM Save           = nginx -t && systemctl reload nginx
```

---

## 52. Bộ lệnh nhanh hay dùng nhất

```bash
# Test config
sudo nginx -t

# Reload Nginx
sudo systemctl reload nginx

# Xem service
sudo systemctl status nginx

# Xem port
sudo ss -lntp | grep -E ':80|:443'

# Xin SSL
sudo certbot --nginx \
  -d your-domain.ngiveup.org \
  --email sieupham3057@gmail.com \
  --agree-tos \
  --redirect \
  --no-eff-email

# Test SSL renew
sudo certbot renew --dry-run

# Xem cert hiện có
sudo certbot certificates

# Xem log lỗi
sudo tail -f /var/log/nginx/error.log
```

---

# Kết luận

Với NPM, anh thao tác bằng giao diện. Với Nginx thuần, anh thao tác bằng file cấu hình.

Cách làm production nên theo nguyên tắc:

```text
1 domain = 1 file config
1 public entrypoint = Nginx 80/443
Backend không public trực tiếp
SSL tự động bằng Certbot
Load balancing bằng upstream
Log rõ upstream để debug
```

Khi đã quen, Nginx thuần sẽ linh hoạt hơn NPM rất nhiều, đặc biệt khi anh cần load balancing, custom header, logging, timeout, WebSocket, hardening và automation bằng script.


# Uninstall Nginx

## Cách 1: Gỡ Nginx nhưng giữ config

`Dùng khi anh muốn gỡ tạm, sau này cài lại vẫn còn config trong /etc/nginx.`

``` text
sudo systemctl stop nginx
sudo apt remove nginx nginx-common nginx-core -y
sudo apt autoremove -y
```

## Cách 2: Gỡ sạch Nginx và xóa config

Dùng khi anh muốn xóa hẳn Nginx khỏi máy.

`Trước tiên backup config nếu cần:`

``` text
sudo tar -czvf ~/nginx-backup-$(date +%F).tar.gz /etc/nginx /var/log/nginx
```

Sau đó gỡ sạch:

``` text
sudo systemctl stop nginx
sudo apt purge nginx nginx-common nginx-core -y
sudo apt autoremove --purge -y
```

Xóa thư mục còn sót nếu muốn sạch hoàn toàn:

``` text
sudo rm -rf /etc/nginx
sudo rm -rf /var/log/nginx
sudo rm -rf /var/cache/nginx
sudo rm -rf /var/www/html
```

Kiểm tra còn nginx không:

``` text
nginx -v
which nginx
dpkg -l | grep nginx
```

Kiểm tra port 80/443 còn ai chiếm không:
``` text
sudo ss -lntp | grep -E ':80|:443'
```

Nếu anh cũng muốn gỡ Certbot SSL

Nếu chỉ gỡ Nginx thì không bắt buộc gỡ Certbot. Nhưng nếu muốn xóa luôn Let's Encrypt/Certbot:
``` text
sudo apt purge certbot python3-certbot-nginx -y
sudo apt autoremove --purge -y
```

Xóa certificate đã xin:

``` text
sudo rm -rf /etc/letsencrypt
sudo rm -rf /var/lib/letsencrypt
sudo rm -rf /var/log/letsencrypt
``` 

`Lệnh gỡ sạch nhanh nhất`

``` text
sudo systemctl stop nginx
sudo apt purge nginx nginx-common nginx-core -y
sudo apt autoremove --purge -y
sudo rm -rf /etc/nginx /var/log/nginx /var/cache/nginx
```
Nếu anh đang định quay lại dùng Nginx Proxy Manager Docker, sau khi gỡ Nginx thuần xong chỉ cần đảm bảo port 80/443 trống rồi chạy lại NPM.

---

# Phần J — Thực hành K6 Load Test: So sánh 1 Backend VM và Scale 2 Backend VM

Phần này dùng để thực hành kịch bản:

```text
Case A: Chỉ chạy 1 backend API
banking-api.ngiveup.org → Nginx → 192.168.1.50:5065

Case B: Scale lên 2 backend API
banking-api.ngiveup.org → Nginx → 192.168.1.50:5065
                                  → 192.168.1.51:5065

Case C: Đang chạy 2 backend thì tắt VM 192.168.1.51 để test failover
```

Mục tiêu:

```text
1. Chứng minh 1 VM backend chịu tải đến một mức nào đó sẽ chậm/lỗi.
2. Scale thêm backend thứ 2 với cùng lượng user/request thì p95/p99 giảm, failed rate giảm.
3. Tắt 1 backend khi đang chạy để quan sát Nginx failover.
4. Dùng K6 + Nginx upstream log để kết luận hệ thống có scale tốt hay không.
```

---

## J.1. Các endpoint dùng để test

Dựa trên Swagger của ShopApi, các endpoint phù hợp để load test gồm:

```text
GET  /health
GET  /api/Products?page=1&pageSize=20
GET  /api/Categories
GET  /api/Orders?page=1&pageSize=10

POST /api/Auth/register
POST /api/Auth/login
POST /api/Products
POST /api/Orders
```

Khuyến nghị thực hành theo thứ tự:

```text
1. Read-only test trước: /health, /api/Products, /api/Categories, /api/Orders
2. Mixed test sau: có register/login/read
3. Không nên bắt đầu bằng POST tạo nhiều dữ liệu vì dễ gây lỗi 400/409 do dữ liệu trùng.
```

---

## J.2. Chuẩn bị Nginx cho test 1 backend

Mở file:

```bash
sudo nano /etc/nginx/sites-available/banking-api.conf
```

Sửa upstream chỉ còn backend `.50`:

```nginx
upstream banking_api_backend {
    # [TÙY TRƯỜNG HỢP] least_conn: gửi request vào backend đang có ít connection nhất
    # Tốt hơn round robin khi các request có thời gian xử lý không đều nhau
    # (round robin có thể dồn nhiều request chậm vào cùng 1 server)
    least_conn;

    server 192.168.1.50:5065 max_fails=3 fail_timeout=10s;
    # server 192.168.1.51:5065 max_fails=3 fail_timeout=10s;  # ← Comment lại để test chỉ 1 backend

    keepalive 32;
}
```

Trong `location /`, nên có:

```nginx
location / {
    proxy_pass http://banking_api_backend;

    proxy_http_version 1.1;
    proxy_set_header Connection "";

    proxy_set_header Host              $host;
    proxy_set_header X-Real-IP         $remote_addr;
    proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host  $host;
    proxy_set_header X-Forwarded-Port  $server_port;

    # [NÊN CÓ cho production] Tự động thử backend khác nếu backend hiện tại lỗi
    # error: lỗi kết nối TCP; timeout: quá thời gian; http_502/503/504: backend trả lỗi
    proxy_next_upstream error timeout http_502 http_503 http_504;

    # [NÊN CÓ] Tối đa thử lại 2 lần (tính cả lần đầu)
    # Tránh vòng lặp vô tận khi tất cả backend đều lỗi
    proxy_next_upstream_tries 2;

    add_header X-Upstream-Addr   $upstream_addr always;
    add_header X-Upstream-Status $upstream_status always;
}
```

Reload:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

Test:

```bash
curl -I https://banking-api.ngiveup.org/health
curl -I https://banking-api.ngiveup.org/swagger/index.html
```

---

## J.3. Chuẩn bị Nginx cho test 2 backend

Khi muốn test scale, bật lại backend `.51`:

```nginx
upstream banking_api_backend {
    least_conn;  # Gửi vào backend ít connection nhất — phù hợp hơn round robin cho load test

    # Bật lại cả 2 backend để test scale horizontal
    server 192.168.1.50:5065 max_fails=3 fail_timeout=10s;
    server 192.168.1.51:5065 max_fails=3 fail_timeout=10s;

    keepalive 32;
}
```

Reload:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

Kiểm tra Nginx chia tải:

```bash
for i in {1..10}; do
  curl -kI https://banking-api.ngiveup.org/health | grep -i X-Upstream
done
```

Kỳ vọng thấy luân phiên hoặc phân phối giữa:

```text
X-Upstream-Addr: 192.168.1.50:5065
X-Upstream-Addr: 192.168.1.51:5065
```

---

## J.4. Nên test qua Cloudflare hay test trực tiếp Nginx?

Nếu test qua domain bật Cloudflare proxy màu cam:

```text
k6 → Cloudflare → Router → Nginx → Backend
```

Kết quả có thể bị ảnh hưởng bởi Cloudflare.

Nếu muốn đo backend/Nginx thật hơn, có 2 cách:

### Cách 1: Tạm chuyển Cloudflare DNS sang DNS only

Trong Cloudflare DNS record, tắt proxy màu cam, chuyển sang:

```text
DNS only
```

### Cách 2: Test trực tiếp Nginx LAN bằng Host header

Nếu chạy K6 từ mạng LAN:

```bash
curl -k https://192.168.1.100/health -H "Host: banking-api.ngiveup.org"
```

Khi chạy K6:

```bash
BASE_URL=https://192.168.1.100 \
HOST_HEADER=banking-api.ngiveup.org \
k6 run --insecure-skip-tls-verify banking-read-load-test.js
```

---

## J.5. Tạo thư mục K6 lab

```bash
mkdir -p ~/k6-lab
cd ~/k6-lab
```

---

## J.6. Script K6 read-only load test

Tạo file:

```bash
nano ~/k6-lab/banking-read-load-test.js
```

Nội dung:

```javascript
import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Rate } from 'k6/metrics';

export const errorRate = new Rate('custom_error_rate');

const BASE_URL = __ENV.BASE_URL || 'https://banking-api.ngiveup.org';
const HOST_HEADER = __ENV.HOST_HEADER || '';

function headers() {
  const h = {
    'Accept': 'application/json',
  };

  if (HOST_HEADER) {
    h['Host'] = HOST_HEADER;
  }

  return h;
}

export const options = {
  scenarios: {
    load_test: {
      executor: 'ramping-vus',
      stages: [
        { duration: '30s', target: 20 },
        { duration: '1m', target: 50 },
        { duration: '2m', target: 100 },
        { duration: '2m', target: 150 },
        { duration: '1m', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<1000', 'p(99)<2000'],
  },
};

export default function () {
  const params = {
    headers: headers(),
    timeout: '30s',
  };

  group('health', () => {
    const res = http.get(`${BASE_URL}/health`, params);

    const ok = check(res, {
      'health status is 200': (r) => r.status === 200,
    });

    errorRate.add(!ok);
  });

  group('products list', () => {
    const page = Math.floor(Math.random() * 5) + 1;
    const res = http.get(`${BASE_URL}/api/Products?page=${page}&pageSize=20`, params);

    const ok = check(res, {
      'products status is 200': (r) => r.status === 200,
    });

    errorRate.add(!ok);
  });

  group('categories list', () => {
    const res = http.get(`${BASE_URL}/api/Categories`, params);

    const ok = check(res, {
      'categories status is 200': (r) => r.status === 200,
    });

    errorRate.add(!ok);
  });

  group('orders list', () => {
    const page = Math.floor(Math.random() * 5) + 1;
    const res = http.get(`${BASE_URL}/api/Orders?page=${page}&pageSize=10`, params);

    const ok = check(res, {
      'orders status is 200 or 401': (r) => r.status === 200 || r.status === 401,
    });

    errorRate.add(!ok);
  });

  sleep(Math.random() * 2 + 1);
}
```

Script này phù hợp để so sánh 1 backend và 2 backend vì chủ yếu là đọc dữ liệu, ít làm thay đổi database.

---

## J.7. Chạy test lần 1 với 1 backend

Đảm bảo upstream chỉ còn `.50`.

Chạy qua domain:

```bash
cd ~/k6-lab

BASE_URL=https://banking-api.ngiveup.org \
k6 run banking-read-load-test.js
```

Hoặc chạy trực tiếp Nginx LAN, bỏ qua Cloudflare:

```bash
cd ~/k6-lab

BASE_URL=https://192.168.1.100 \
HOST_HEADER=banking-api.ngiveup.org \
k6 run --insecure-skip-tls-verify banking-read-load-test.js
```

Ghi lại kết quả:

```text
Case A - 1 backend

Max VUs:
http_reqs:
http_req_failed:
http_req_duration avg:
http_req_duration p95:
http_req_duration p99:
checks:
CPU backend .50:
RAM backend .50:
```

---

## J.8. Chạy test lần 2 với 2 backend

Bật lại backend `.51` trong upstream:

```nginx
upstream banking_api_backend {
    least_conn;

    server 192.168.1.50:5065 max_fails=3 fail_timeout=10s;
    server 192.168.1.51:5065 max_fails=3 fail_timeout=10s;

    keepalive 32;
}
```

Reload:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

Chạy lại đúng cùng script, cùng số user, cùng thời gian:

```bash
cd ~/k6-lab

BASE_URL=https://banking-api.ngiveup.org \
k6 run banking-read-load-test.js
```

Ghi lại kết quả:

```text
Case B - 2 backend

Max VUs:
http_reqs:
http_req_failed:
http_req_duration avg:
http_req_duration p95:
http_req_duration p99:
checks:
CPU backend .50:
RAM backend .50:
CPU backend .51:
RAM backend .51:
```

Kỳ vọng khi scale tốt:

```text
p95 giảm
p99 giảm
http_req_failed giảm
RPS tăng hoặc ổn định hơn
CPU mỗi backend thấp hơn so với chạy 1 backend
Nginx log thấy request chia sang cả .50 và .51
```

---

## J.9. Xem Nginx log để biết request chia về backend nào

Theo dõi log realtime:

```bash
sudo tail -f /var/log/nginx/banking-api-access.log
```

Nếu log format có upstream, sẽ thấy:

```text
upstream_addr=192.168.1.50:5065 upstream_status=200
upstream_addr=192.168.1.51:5065 upstream_status=200
```

Đếm request vào backend `.50`:

```bash
sudo grep "upstream_addr=192.168.1.50" /var/log/nginx/banking-api-access.log | wc -l
```

Đếm request vào backend `.51`:

```bash
sudo grep "upstream_addr=192.168.1.51" /var/log/nginx/banking-api-access.log | wc -l
```

Theo dõi realtime chỉ dòng upstream:

```bash
sudo tail -f /var/log/nginx/banking-api-access.log | grep --line-buffered "upstream_addr"
```

Nếu muốn xóa log trước mỗi lần test để đếm cho sạch:

```bash
sudo truncate -s 0 /var/log/nginx/banking-api-access.log
sudo truncate -s 0 /var/log/nginx/banking-api-error.log
```

---

## J.10. Test failover: đang chạy thì tắt VM 192.168.1.51

Bật 2 backend trong upstream:

```nginx
upstream banking_api_backend {
    least_conn;

    server 192.168.1.50:5065 max_fails=3 fail_timeout=10s;
    server 192.168.1.51:5065 max_fails=3 fail_timeout=10s;

    keepalive 32;
}
```

Tạo file failover test:

```bash
cp ~/k6-lab/banking-read-load-test.js ~/k6-lab/banking-failover-test.js
nano ~/k6-lab/banking-failover-test.js
```

Sửa stages thành:

```javascript
stages: [
  { duration: '1m', target: 50 },
  { duration: '5m', target: 100 },
  { duration: '1m', target: 0 },
],
```

Chạy:

```bash
BASE_URL=https://banking-api.ngiveup.org \
k6 run banking-failover-test.js
```

Trong lúc K6 đang chạy, tắt VM `.51`.

Nếu API chạy systemd trên `.51`:

```bash
sudo systemctl stop your-api-service
```

Nếu API chạy Docker trên `.51`:

```bash
docker stop <container_name>
```

Nếu dùng VMware, có thể shutdown/power off VM `192.168.1.51`.

Quan sát K6:

```text
http_req_failed có tăng không?
p95/p99 có tăng không?
Có 502/504 không?
Sau vài giây hệ thống có ổn định lại không?
```

Quan sát Nginx log:

```bash
sudo tail -f /var/log/nginx/error.log
sudo tail -f /var/log/nginx/banking-api-access.log
```

Nếu failover tốt, ban đầu có thể có lỗi nhẹ, sau đó Nginx sẽ dồn traffic sang `.50`.

---

## J.11. Script K6 mixed test có register/login/read

Chỉ chạy script này sau khi read-only test đã ổn.

Tạo file:

```bash
nano ~/k6-lab/banking-mixed-load-test.js
```

Nội dung:

```javascript
import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Rate } from 'k6/metrics';

export const errorRate = new Rate('custom_error_rate');

const BASE_URL = __ENV.BASE_URL || 'https://banking-api.ngiveup.org';
const HOST_HEADER = __ENV.HOST_HEADER || '';

const TEST_USERNAME = __ENV.TEST_USERNAME || 'k6user';
const TEST_PASSWORD = __ENV.TEST_PASSWORD || 'K6@Password123';
const TEST_EMAIL = __ENV.TEST_EMAIL || 'k6user@example.com';

function baseHeaders() {
  const h = {
    'Accept': 'application/json',
    'Content-Type': 'application/json',
  };

  if (HOST_HEADER) {
    h['Host'] = HOST_HEADER;
  }

  return h;
}

function authHeaders(token) {
  const h = baseHeaders();

  if (token) {
    h['Authorization'] = `Bearer ${token}`;
  }

  return h;
}

export const options = {
  scenarios: {
    mixed_load: {
      executor: 'ramping-vus',
      stages: [
        { duration: '30s', target: 20 },
        { duration: '1m', target: 50 },
        { duration: '2m', target: 100 },
        { duration: '2m', target: 150 },
        { duration: '1m', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<1500', 'p(99)<3000'],
  },
};

export function setup() {
  const unique = Date.now();

  const username = `${TEST_USERNAME}_${unique}`;
  const email = `k6_${unique}_${TEST_EMAIL}`;
  const password = TEST_PASSWORD;

  const registerPayload = JSON.stringify({
    username,
    email,
    password,
  });

  http.post(`${BASE_URL}/api/Auth/register`, registerPayload, {
    headers: baseHeaders(),
    timeout: '30s',
  });

  const loginPayload = JSON.stringify({
    username,
    password,
  });

  const loginRes = http.post(`${BASE_URL}/api/Auth/login`, loginPayload, {
    headers: baseHeaders(),
    timeout: '30s',
  });

  let token = '';

  try {
    const body = loginRes.json();
    token = body.token || body.accessToken || body.access_token || '';
  } catch (e) {
    token = '';
  }

  return {
    token,
  };
}

export default function (data) {
  const token = data.token;

  group('health', () => {
    const res = http.get(`${BASE_URL}/health`, {
      headers: baseHeaders(),
      timeout: '30s',
    });

    const ok = check(res, {
      'health 200': (r) => r.status === 200,
    });

    errorRate.add(!ok);
  });

  group('products list', () => {
    const page = Math.floor(Math.random() * 5) + 1;

    const res = http.get(`${BASE_URL}/api/Products?page=${page}&pageSize=20`, {
      headers: authHeaders(token),
      timeout: '30s',
    });

    const ok = check(res, {
      'products 200 or 401': (r) => r.status === 200 || r.status === 401,
    });

    errorRate.add(!ok);
  });

  group('categories list', () => {
    const res = http.get(`${BASE_URL}/api/Categories`, {
      headers: authHeaders(token),
      timeout: '30s',
    });

    const ok = check(res, {
      'categories 200 or 401': (r) => r.status === 200 || r.status === 401,
    });

    errorRate.add(!ok);
  });

  group('orders list', () => {
    const page = Math.floor(Math.random() * 5) + 1;

    const res = http.get(`${BASE_URL}/api/Orders?page=${page}&pageSize=10`, {
      headers: authHeaders(token),
      timeout: '30s',
    });

    const ok = check(res, {
      'orders 200 or 401': (r) => r.status === 200 || r.status === 401,
    });

    errorRate.add(!ok);
  });

  sleep(Math.random() * 2 + 1);
}
```

Chạy:

```bash
BASE_URL=https://banking-api.ngiveup.org \
k6 run banking-mixed-load-test.js
```

---

## J.12. Tăng tải dần để tìm điểm gãy

Sau khi test 150 VUs ổn, tăng dần:

```javascript
stages: [
  { duration: '1m', target: 100 },
  { duration: '2m', target: 200 },
  { duration: '2m', target: 300 },
  { duration: '2m', target: 500 },
  { duration: '1m', target: 0 },
],
```

Không nên nhảy ngay lên 1000 VUs. Tăng theo bậc:

```text
50 → 100 → 200 → 300 → 500 → 800 → 1000
```

Mỗi lần ghi lại:

```text
VUs:
RPS:
http_req_failed:
p95:
p99:
CPU backend .50:
CPU backend .51:
RAM backend .50:
RAM backend .51:
DB CPU/RAM:
Nginx error log:
```

---

## J.13. Mẫu bảng so sánh kết quả

```markdown
| Case | Backend | Max VUs | http_reqs | Failed % | p95 | p99 | Ghi chú |
|------|---------|---------|-----------|----------|-----|-----|--------|
| A | 1 VM .50 | 150 | ... | ... | ... | ... | CPU .50 cao |
| B | 2 VM .50+.51 | 150 | ... | ... | ... | ... | tải chia đều |
| C | 2 VM, tắt .51 giữa test | 100 | ... | ... | ... | ... | failover |
```

Ví dụ kết luận:

```text
Nếu cùng 150 VUs:

1 backend:
    p95 = 1800ms
    failed = 8%

2 backend:
    p95 = 700ms
    failed = 0.5%

Kết luận:
    Scale horizontal có hiệu quả.
```

Nếu scale lên 2 backend mà không cải thiện, kiểm tra các nguyên nhân:

```text
1. Database là bottleneck
2. API bị lock dữ liệu
3. SQL connection pool hết
4. Nginx chưa chia tải thật
5. Backend .51 không reachable
6. K6 tạo dữ liệu trùng gây 400/409
7. JWT/login fail
8. Docker/VM bị giới hạn CPU/RAM
9. Cloudflare/proxy bên ngoài ảnh hưởng kết quả
```

---

## J.14. Checklist trước khi chạy test thật

Trên Nginx server:

```bash
curl -I http://192.168.1.50:5065/health
curl -I http://192.168.1.51:5065/health
curl -I https://banking-api.ngiveup.org/health
```

Xem upstream:

```bash
for i in {1..10}; do
  curl -kI https://banking-api.ngiveup.org/health | grep -i X-Upstream
done
```

Xem log realtime:

```bash
sudo tail -f /var/log/nginx/banking-api-access.log
```

Chạy K6:

```bash
cd ~/k6-lab
BASE_URL=https://banking-api.ngiveup.org k6 run banking-read-load-test.js
```

Thứ tự lab khuyến nghị:

```text
1. Read-only test với 1 VM
2. Read-only test với 2 VM
3. Mixed login/read test với 1 VM
4. Mixed login/read test với 2 VM
5. Failover test: đang chạy thì tắt VM .51
```

---

## J.15. Cách đọc nhanh kết quả K6

Các metric quan trọng:

```text
http_reqs
    Tổng số request K6 gửi được.

http_req_failed
    Tỷ lệ request lỗi.
    Production thường muốn rất thấp, ví dụ < 1%.
    Lab có thể đặt threshold < 5%.

http_req_duration
    Thời gian xử lý request từ góc nhìn client.
    Cần chú ý p95 và p99 hơn avg.

p95
    95% request nhanh hơn giá trị này.
    Ví dụ p95=800ms nghĩa là 95% request hoàn thành dưới 800ms.

p99
    99% request nhanh hơn giá trị này.
    p99 cao cho thấy có tail latency, thường do DB, lock, GC, connection pool hoặc backend quá tải.

vus
    Số virtual users đang chạy.

iterations
    Số vòng lặp scenario đã hoàn thành.
```

Kết luận đúng không chỉ nhìn CPU/RAM, mà phải nhìn cùng lúc:

```text
1. K6 p95/p99/failed rate
2. Nginx upstream log
3. Backend CPU/RAM
4. Database CPU/RAM/connection
5. Error log của API
```


