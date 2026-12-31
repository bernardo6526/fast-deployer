FROM redis:7-alpine

COPY deploy-app/deploy-queue/redis.conf /usr/local/etc/redis/redis.conf

EXPOSE 6379

CMD ["redis-server", "/usr/local/etc/redis/redis.conf"]
