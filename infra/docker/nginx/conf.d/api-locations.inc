# Общие location'ы проксирования API; подключается в каждый server-блок через include
# (расширение .inc — чтобы nginx.conf не подхватил файл как самостоятельный конфиг).
# X-Forwarded-For перезаписывается, а не дополняется: значение от клиента до apps/api не доходит
# (по этому заголовку API считает лимиты на IP, см. apps/api/src/common/http/trusted-proxy.ts).
# Каждый фронт ходит в API по своему же origin (same-origin), поэтому CORS в compose-стеке не нужен.
#
# X-SSL-Client-Verify задаётся в КАЖДОМ location: по нему PharmacyApiKeyGuard решает, предъявлен ли
# клиентский сертификат. Без этой строки nginx пропускал бы заголовок, присланный самим клиентом.
# На порту 80 переменная пустая, и заголовок до API не доходит вовсе.

# Realtime WebSocket-канал: свой proxy_read_timeout, без limit_req (долгоживущее соединение).
location /api/v1/realtime {
    proxy_pass http://api_upstream;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $connection_upgrade;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-SSL-Client-Verify $ssl_client_verify;
    proxy_read_timeout 90s; # больше WS_HEARTBEAT_INTERVAL_MS (25s) с запасом на джиттер
}

# OTP-эндпоинты: дополнительный рубеж против перебора поверх лимитов apps/api.
location /api/v1/auth/otp/ {
    limit_req zone=auth_otp burst=5 nodelay;
    proxy_pass http://api_upstream;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-SSL-Client-Verify $ssl_client_verify;
}

# Остальной API: грубый лимит по IP; точные лимиты (userId/phone) — в @fastify/rate-limit.
location /api/ {
    limit_req zone=anon_global burst=20 nodelay;
    proxy_pass http://api_upstream;
    proxy_set_header Host $host; # по Host TenantResolutionMiddleware определяет тенанта
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-SSL-Client-Verify $ssl_client_verify;
}
