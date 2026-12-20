import http from 'http';
import jwt from 'jsonwebtoken';
import { PageRole, UserRole } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../app';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { sseHub } from '../modules/realtime/sseHub';
import { signAccessToken } from '../utils/jwt';
import { clearTestDatabase, createTestUser } from './testDb';

const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const MAX_5MB = 5 * 1024 * 1024;

describe('Phase 7: Upload Boundaries, SSE Expiry & Security Hardening', () => {
  let ownerId: string;
  let ownerToken: string;
  let viewerToken: string;
  let outsiderToken: string;
  let pageId: string;

  beforeEach(async () => {
    await clearTestDatabase();

    const owner = await createTestUser({
      username: 'p7_owner',
      email: 'p7_owner@test.local',
      password: 'Password123!',
      role: UserRole.GENERAL_USER,
      isActive: true,
    });
    ownerId = owner.id;
    ownerToken = signAccessToken({ sub: owner.id, role: owner.role });

    const viewer = await createTestUser({
      username: 'p7_viewer',
      email: 'p7_viewer@test.local',
      password: 'Password123!',
      role: UserRole.GENERAL_USER,
      isActive: true,
    });
    viewerToken = signAccessToken({ sub: viewer.id, role: viewer.role });

    const outsider = await createTestUser({
      username: 'p7_outsider',
      email: 'p7_outsider@test.local',
      password: 'Password123!',
      role: UserRole.GENERAL_USER,
      isActive: true,
    });
    outsiderToken = signAccessToken({ sub: outsider.id, role: outsider.role });

    const page = await prisma.page.create({
      data: { title: 'Phase 7 Audit Page', ownerId: owner.id },
    });
    pageId = page.id;

    await prisma.pagePermission.create({
      data: { pageId: page.id, userId: viewer.id, role: PageRole.VIEWER },
    });
  });

  afterAll(async () => {
    await clearTestDatabase();
  });

  it('accepts exact 5 MB PNG upload and rejects 5 MB + 1 byte, empty, corrupted, and spoofed files', async () => {
    // 1. Exact 5 MB boundary (PASS -> 201)
    const exact5Mb = Buffer.alloc(MAX_5MB, 0);
    PNG_HEADER.copy(exact5Mb, 0);
    const exactRes = await request(app)
      .post('/api/uploads/images')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('pageId', pageId)
      .attach('file', exact5Mb, { filename: 'exact5mb.png', contentType: 'image/png' });
    expect(exactRes.status).toBe(201);
    expect(exactRes.body.data.sizeBytes).toBe(MAX_5MB);
    expect(exactRes.body.data.mimeType).toBe('image/png');

    // 2. 5 MB + 1 byte (REJECT -> 413)
    const over5Mb = Buffer.alloc(MAX_5MB + 1, 0);
    PNG_HEADER.copy(over5Mb, 0);
    const overRes = await request(app)
      .post('/api/uploads/images')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('pageId', pageId)
      .attach('file', over5Mb, { filename: 'over5mb.png', contentType: 'image/png' });
    expect(overRes.status).toBe(413);
    expect(overRes.body.error.code).toBe('FILE_TOO_LARGE');

    // 3. Empty 0-byte file (REJECT -> 400 EMPTY_FILE)
    const emptyRes = await request(app)
      .post('/api/uploads/images')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('pageId', pageId)
      .attach('file', Buffer.alloc(0), { filename: 'empty.png', contentType: 'image/png' });
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body.error.code).toBe('EMPTY_FILE');

    // 4. Corrupted / truncated 6-byte file (REJECT -> 400 INVALID_FILE_SIGNATURE)
    const truncatedRes = await request(app)
      .post('/api/uploads/images')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('pageId', pageId)
      .attach('file', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]), {
        filename: 'truncated.png',
        contentType: 'image/png',
      });
    expect(truncatedRes.status).toBe(400);
    expect(truncatedRes.body.error.code).toBe('INVALID_FILE_SIGNATURE');

    // 5. Spoofed MIME/extension: PNG bytes declared as image/jpeg (REJECT -> 400)
    const mismatchRes = await request(app)
      .post('/api/uploads/images')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('pageId', pageId)
      .attach('file', PNG_HEADER, { filename: 'fake.jpg', contentType: 'image/jpeg' });
    expect(mismatchRes.status).toBe(400);
    expect(mismatchRes.body.error.code).toBe('INVALID_FILE_SIGNATURE');

    // 6. Fake extension carrying HTML/XSS payload (REJECT -> 400)
    const xssPayload = Buffer.from('<script>alert("xss")</script> padding bytes here');
    const xssRes = await request(app)
      .post('/api/uploads/images')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('pageId', pageId)
      .attach('file', xssPayload, { filename: 'evil.png', contentType: 'image/png' });
    expect(xssRes.status).toBe(400);
    expect(xssRes.body.error.code).toBe('INVALID_FILE_SIGNATURE');

    // 7. Unauthenticated, Viewer, and Outsider uploads rejected
    const unauthRes = await request(app)
      .post('/api/uploads/images')
      .field('pageId', pageId)
      .attach('file', PNG_HEADER, { filename: 'ok.png', contentType: 'image/png' });
    expect(unauthRes.status).toBe(401);

    const viewerRes = await request(app)
      .post('/api/uploads/images')
      .set('Authorization', `Bearer ${viewerToken}`)
      .field('pageId', pageId)
      .attach('file', PNG_HEADER, { filename: 'ok.png', contentType: 'image/png' });
    expect(viewerRes.status).toBe(403);

    const outsiderRes = await request(app)
      .post('/api/uploads/images')
      .set('Authorization', `Bearer ${outsiderToken}`)
      .field('pageId', pageId)
      .attach('file', PNG_HEADER, { filename: 'ok.png', contentType: 'image/png' });
    expect(outsiderRes.status).toBe(403);
  });

  it('terminates SSE stream with session_expired when JWT expires and allows clean reconnect', async () => {
    const server = app.listen(0);
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;

    try {
      const shortToken = jwt.sign({ sub: ownerId, role: UserRole.GENERAL_USER }, env.JWT_SECRET, {
        expiresIn: '1s',
      });

      const eventsReceived: string[] = [];
      await new Promise<void>((resolve, reject) => {
        const req = http.request(
          {
            hostname: '127.0.0.1',
            port,
            path: `/api/pages/${pageId}/events`,
            method: 'GET',
            headers: {
              Authorization: `Bearer ${shortToken}`,
              Accept: 'text/event-stream',
            },
          },
          (res) => {
            expect(res.statusCode).toBe(200);
            res.setEncoding('utf8');
            res.on('data', (chunk: string) => {
              eventsReceived.push(chunk);
            });
            res.on('end', () => resolve());
            res.on('error', reject);
          }
        );
        req.on('error', reject);
        req.end();
      });

      const joined = eventsReceived.join('');
      expect(joined).toContain('event: connected');
      expect(joined).toContain('event: session_expired');
      expect(joined).toContain('TOKEN_EXPIRED');
      expect(sseHub.getClientCount(pageId)).toBe(0);

      // Reconnect with fresh token succeeds
      await new Promise<void>((resolve, reject) => {
        const req = http.request(
          {
            hostname: '127.0.0.1',
            port,
            path: `/api/pages/${pageId}/events`,
            method: 'GET',
            headers: {
              Authorization: `Bearer ${ownerToken}`,
              Accept: 'text/event-stream',
            },
          },
          (res) => {
            expect(res.statusCode).toBe(200);
            res.setEncoding('utf8');
            res.on('data', (chunk: string) => {
              if (chunk.includes('event: connected')) {
                req.destroy();
                resolve();
              }
            });
          }
        );
        req.on('error', () => {
          // Expected on req.destroy()
        });
        req.end();
      });

      // Allow socket close handler to flush
      await new Promise((r) => setTimeout(r, 50));
      expect(sseHub.getClientCount(pageId)).toBe(0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('enforces security headers, SQLi safety in search, and zero PII leakage on public pages', async () => {
    // Security headers on API response
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers['x-content-type-options']).toBe('nosniff');
    expect(healthRes.headers['content-security-policy']).toBeDefined();

    // SQL injection payload in search
    const sqliRes = await request(app)
      .get('/api/search')
      .query({ q: "' OR 1=1; DROP TABLE blocks; --" })
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(sqliRes.status).toBe(200);
    expect(sqliRes.body.data).toEqual([]);

    // Regression: underscore character in search keyword must match literally (ESCAPE '\\')
    const blockWithUnderscore = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: 'TEXT', data: { text: 'Contains literal search_token_underscore_99' } });
    expect(blockWithUnderscore.status).toBe(201);

    const underscoreSearch = await request(app)
      .get('/api/search')
      .query({ q: 'search_token_underscore_99' })
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(underscoreSearch.status).toBe(200);
    expect(underscoreSearch.body.data).toHaveLength(1);
    expect(underscoreSearch.body.data[0].blockId).toBe(blockWithUnderscore.body.data.id);

    // Publish page and verify public response exposes zero internal PII/permissions
    const pubRes = await request(app)
      .patch(`/api/pages/${pageId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ isPublished: true });
    expect(pubRes.status).toBe(200);
    const slug = pubRes.body.data.publicSlug as string;

    const readPub = await request(app).get(`/api/public/pages/${slug}`);
    expect(readPub.status).toBe(200);
    expect(readPub.body.data.owner.email).toBeUndefined();
    expect(readPub.body.data.permissions).toBeUndefined();
  });
});
