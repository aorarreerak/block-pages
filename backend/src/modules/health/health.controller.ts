import { Request, Response } from 'express';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { sendSuccess } from '../../utils/apiResponse';

export async function getHealth(_req: Request, res: Response) {
  let dbStatus: 'connected' | 'disconnected' | 'unconfigured' = 'unconfigured';

  if (env.DATABASE_URL) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbStatus = 'connected';
    } catch {
      dbStatus = 'disconnected';
    }
  }

  return sendSuccess(res, {
    status: 'ok',
    service: 'block-pages-backend',
    environment: env.NODE_ENV,
    database: dbStatus,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
}
