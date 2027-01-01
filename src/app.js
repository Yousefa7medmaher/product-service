import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import productRoutes from '../routes/product.route.js';
import errorHandler, { notFoundHandler } from '../middleware/errorHandler.js';
import { handleMulterError } from '../middleware/multer.middleware.js';
import redisClient from '../config/redis.config.js';
import { metricsHandler, metricsMiddleware } from './metrics.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(metricsMiddleware);
app.use(cors({ origin: process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : '*' }));
app.use(express.json({ limit: '1mb' }));

// Liveness: is the process alive?
app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'product-service' }));

// Readiness: MongoDB is required. Redis is only a cache, so losing it makes
// the service slower, not broken, and must not take the pods out of traffic.
app.get('/ready', (_req, res) => {
  const mongo = mongoose.connection.readyState === 1;
  res.status(mongo ? 200 : 503).json({
    status: mongo ? 'ready' : 'not_ready',
    mongo,
    redis: redisClient.isReady,
  });
});

app.get('/metrics', metricsHandler);

app.use('/api/products', productRoutes);

app.use(notFoundHandler);
app.use(handleMulterError);
app.use(errorHandler);

export default app;
