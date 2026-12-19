import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../app';

describe('GET /api/health', () => {
  it('returns 200 OK with service status payload', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      status: 'ok',
      service: 'block-pages-backend',
    });
    expect(typeof res.body.data.timestamp).toBe('string');
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/unknown-route');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
