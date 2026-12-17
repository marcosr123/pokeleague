FROM nginx:1.29-alpine
RUN mkdir -p /etc/nginx/snippets
COPY apps/gateway/nginx.conf /etc/nginx/conf.d/default.conf
COPY apps/gateway/proxy-headers.conf /etc/nginx/snippets/proxy-headers.conf
