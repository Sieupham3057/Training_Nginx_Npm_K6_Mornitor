# Hướng dẫn Production: Thay Nginx Proxy Manager bằng Nginx thuần, SSL, Reverse Proxy và Load Balancing

> Tài liệu này tổng hợp toàn bộ phần thực hành chuyển từ **Nginx Proxy Manager (NPM)** sang **Nginx thuần** để quản lý domain, SSL, reverse proxy, load balancing nhiều backend API và thêm nhiều website/API khác nhau.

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
upstream banking_api_backend {
    server 192.168.1.50:5065 max_fails=3 fail_timeout=10s;
    server 192.168.1.51:5065 max_fails=3 fail_timeout=10s;

    keepalive 32;
}

server {
    listen 80;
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
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host  $host;
        proxy_set_header X-Forwarded-Port  $server_port;

        add_header X-Upstream-Addr   $upstream_addr always;
        add_header X-Upstream-Status $upstream_status always;
    }
}

server {
    listen 8080;
    server_name _;

    location /nginx-health {
        add_header Content-Type text/plain;
        return 200 "nginx ok\n";
    }

    location /nginx-status {
        stub_status on;
        allow 127.0.0.1;
        allow 192.168.1.0/24;
        deny all;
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
    listen 80;
    server_name shopee-api.ngiveup.org;

    access_log /var/log/nginx/shopee-api-access.log;
    error_log  /var/log/nginx/shopee-api-error.log;

    proxy_connect_timeout 60s;
    proxy_send_timeout    60s;
    proxy_read_timeout    60s;

    location / {
        proxy_pass http://192.168.1.53:8080;

        proxy_http_version 1.1;
        proxy_set_header Connection "";

        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host  $host;
        proxy_set_header X-Forwarded-Port  $server_port;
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
log_format upstreamlog '$remote_addr - $host "$request" '
                       'status=$status '
                       'upstream_addr=$upstream_addr '
                       'upstream_status=$upstream_status '
                       'request_time=$request_time '
                       'upstream_response_time=$upstream_response_time '
                       'xff="$http_x_forwarded_for"';
```

Sau đó trong từng site:

```nginx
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
    server 192.168.1.50:5065 max_fails=3 fail_timeout=10s;
    server 192.168.1.51:5065 max_fails=3 fail_timeout=10s;
}
```

Ý nghĩa:

```text
max_fails=3        Lỗi 3 lần thì tạm coi backend fail
fail_timeout=10s   Trong 10 giây tạm không gửi request vào backend đó
```

Nginx Open Source không có active health check chi tiết như Nginx Plus. Nó chủ yếu dùng passive health check dựa trên lỗi khi proxy request.

---

## 23. Security headers cơ bản

Có thể thêm trong block `server` HTTPS:

```nginx
add_header X-Frame-Options "SAMEORIGIN" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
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

    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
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
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host  $host;
        proxy_set_header X-Forwarded-Port  $server_port;

        add_header X-Upstream-Addr   $upstream_addr always;
        add_header X-Upstream-Status $upstream_status always;
    }

    listen 443 ssl;
    ssl_certificate /etc/letsencrypt/live/banking-api.ngiveup.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/banking-api.ngiveup.org/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;
}

server {
    listen 80;
    server_name banking-api.ngiveup.org;
    return 301 https://$host$request_uri;
}
```

---

## 31. shopee-api sau SSL

```nginx
server {
    server_name shopee-api.ngiveup.org;

    access_log /var/log/nginx/shopee-api-access.log;
    error_log  /var/log/nginx/shopee-api-error.log;

    proxy_connect_timeout 60s;
    proxy_send_timeout    60s;
    proxy_read_timeout    60s;

    location / {
        proxy_pass http://192.168.1.53:8080;

        proxy_http_version 1.1;
        proxy_set_header Connection "";

        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host  $host;
        proxy_set_header X-Forwarded-Port  $server_port;
    }

    listen 443 ssl;
    ssl_certificate /etc/letsencrypt/live/shopee-api.ngiveup.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/shopee-api.ngiveup.org/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;
}

server {
    listen 80;
    server_name shopee-api.ngiveup.org;
    return 301 https://$host$request_uri;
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
server {
    listen 80;
    server_name new-api.ngiveup.org;

    location / {
        proxy_pass http://192.168.1.60:8080;

        proxy_http_version 1.1;
        proxy_set_header Connection "";

        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host  $host;
        proxy_set_header X-Forwarded-Port  $server_port;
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