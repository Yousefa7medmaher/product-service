import { createClient } from 'redis';

const redisClient = createClient({
  url: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
  // While Redis is down, fail commands at once instead of queueing them
  disableOfflineQueue: true,
  socket: {
    // Keep trying forever, at most every 10 seconds, so a Redis restart heals by itself
    reconnectStrategy: (retries) => Math.min(500 * 2 ** retries, 10_000),
  },
});

let down = false;
redisClient.on('error', (err) => {
  if (!down) console.warn('Redis unavailable, running without cache:', err.message || err.code);
  down = true;
});
redisClient.on('ready', () => {
  down = false;
  console.log('Redis ready');
});

export function connectRedis() {
  redisClient.connect().catch((err) => console.warn('Redis connect stopped:', err.message));
}

export default redisClient;
