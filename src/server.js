import 'dotenv/config';
import { connectDB } from '../config/db.config.js';
import redisClient, { connectRedis } from '../config/redis.config.js';
import app from './app.js';
import { setupGracefulShutdown } from './shutdown.js';

const PORT = process.env.PORT || 3000;

await connectDB();
connectRedis(); // not awaited: the service works without its cache

const server = app.listen(PORT, '0.0.0.0', () => console.log(`Product Service running on port ${PORT}`));
setupGracefulShutdown(server, async () => redisClient.destroy());
