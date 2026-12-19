import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../app';

describe('Health & OpenAPI endpoints', () => {
  it('GET /api/health returns 200 OK with service status payload', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      status: 'ok',
      service: 'block-pages-backend',
    });
    expect(typeof res.body.data.timestamp).toBe('string');
  });

  it('GET /api/docs.json returns OpenAPI 3.0 specification', async () => {
    const res = await request(app).get('/api/docs.json');

    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body.paths).toHaveProperty('/auth/register');
    expect(res.body.paths).toHaveProperty('/admin/users');
    expect(res.body.paths).toHaveProperty('/pages');
    expect(res.body.paths).toHaveProperty('/public/pages/{slug}');
    expect(res.body.paths).toHaveProperty('/pages/{pageId}/blocks');
    expect(res.body.paths).toHaveProperty('/blocks/{id}');
    expect(res.body.paths).toHaveProperty('/blocks/{id}/move');
    expect(res.body.paths).toHaveProperty('/pages/{pageId}/blocks/trash');
    expect(res.body.paths).toHaveProperty('/blocks/{id}/restore');
    expect(res.body.paths).toHaveProperty('/blocks/{id}/revisions');
    expect(res.body.paths).toHaveProperty('/uploads/images');
    expect(res.body.paths).toHaveProperty('/search');
    expect(res.body.paths).toHaveProperty('/pages/{pageId}/events');
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/unknown-route');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
