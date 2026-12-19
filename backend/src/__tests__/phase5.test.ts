import http from 'http';
import { AddressInfo } from 'net';
import { BlockType, PageRole, UserRole } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../app';
import { prisma } from '../config/prisma';
import { sseHub } from '../modules/realtime/sseHub';
import { signAccessToken } from '../utils/jwt';
import { clearTestDatabase, createTestUser } from './testDb';

interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

interface SseConnection {
  events: SseEvent[];
  closed: Promise<void>;
  close: () => void;
  waitForEvent: (eventName: string, timeoutMs?: number) => Promise<SseEvent>;
}

function connectSse(port: number, pageId: string, token: string): Promise<SseConnection> {
  return new Promise((resolve, reject) => {
    const events: SseEvent[] = [];
    const waiters: Array<{ eventName: string; resolve: (ev: SseEvent) => void }> = [];
    let buffer = '';
    let resolveClosed!: () => void;
    const closed = new Promise<void>((r) => {
      resolveClosed = r;
    });

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: `/api/pages/${pageId}/events`,
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/event-stream',
        },
      },
      (res) => {
        if (res.statusCode !== 200) {
          reject(new Error(`Expected 200 SSE response, got ${res.statusCode}`));
          return;
        }

        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          buffer += chunk;
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';

          for (const frame of frames) {
            const lines = frame.split('\n');
            let eventName = 'message';
            let dataStr = '';
            for (const line of lines) {
              if (line.startsWith('event:')) {
                eventName = line.slice('event:'.length).trim();
              } else if (line.startsWith('data:')) {
                dataStr += line.slice('data:'.length).trim();
              }
            }
            if (dataStr) {
              const parsed = JSON.parse(dataStr) as Record<string, unknown>;
              const ev: SseEvent = { event: eventName, data: parsed };
              events.push(ev);

              for (let i = waiters.length - 1; i >= 0; i--) {
                if (waiters[i].eventName === eventName) {
                  waiters[i].resolve(ev);
                  waiters.splice(i, 1);
                }
              }
            }
          }
        });

        res.on('end', () => resolveClosed());
        res.on('close', () => resolveClosed());

        resolve({
          events,
          closed,
          close: () => req.destroy(),
          waitForEvent: (eventName: string, timeoutMs = 4000) => {
            const existing = events.find((e) => e.event === eventName);
            if (existing) return Promise.resolve(existing);
            return new Promise<SseEvent>((resWait, rejWait) => {
              const timer = setTimeout(
                () => rejWait(new Error(`Timed out waiting for SSE event "${eventName}"`)),
                timeoutMs
              );
              waiters.push({
                eventName,
                resolve: (ev) => {
                  clearTimeout(timer);
                  resWait(ev);
                },
              });
            });
          },
        });
      }
    );

    req.on('error', (err) => {
      // Ignore abort errors after manual close
      if ((err as NodeJS.ErrnoException).code !== 'ECONNRESET') {
        reject(err);
      }
      resolveClosed();
    });

    req.end();
  });
}

describe('Phase 5: Permission-Based Search & Real-time SSE', () => {
  let server: http.Server;
  let serverPort: number;

  let adminToken: string;
  let ownerToken: string;
  let ownerId: string;
  let viewerAToken: string;
  let viewerAId: string;
  let viewerBToken: string;
  let viewerBId: string;
  let outsiderToken: string;

  let pageAId: string;
  let pageBId: string;
  let privatePageId: string;

  beforeAll(async () => {
    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    serverPort = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await clearTestDatabase();
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await clearTestDatabase();

    const admin = await createTestUser({
      username: 'super_admin',
      email: 'admin@test.local',
      password: 'Password123!',
      role: UserRole.SUPER_ADMIN,
      isActive: true,
    });
    adminToken = signAccessToken({ sub: admin.id, role: admin.role });

    const owner = await createTestUser({
      username: 'owner_user',
      email: 'owner@test.local',
      password: 'Password123!',
      role: UserRole.GENERAL_USER,
      isActive: true,
    });
    ownerId = owner.id;
    ownerToken = signAccessToken({ sub: owner.id, role: owner.role });

    const viewerA = await createTestUser({
      username: 'viewer_a',
      email: 'viewera@test.local',
      password: 'Password123!',
      role: UserRole.GENERAL_USER,
      isActive: true,
    });
    viewerAId = viewerA.id;
    viewerAToken = signAccessToken({ sub: viewerA.id, role: viewerA.role });

    const viewerB = await createTestUser({
      username: 'viewer_b',
      email: 'viewerb@test.local',
      password: 'Password123!',
      role: UserRole.GENERAL_USER,
      isActive: true,
    });
    viewerBId = viewerB.id;
    viewerBToken = signAccessToken({ sub: viewerB.id, role: viewerB.role });

    const outsider = await createTestUser({
      username: 'outsider_usr',
      email: 'outsider@test.local',
      password: 'Password123!',
      role: UserRole.GENERAL_USER,
      isActive: true,
    });
    outsiderToken = signAccessToken({ sub: outsider.id, role: outsider.role });

    const pageA = await prisma.page.create({ data: { title: 'Page Alpha', ownerId } });
    const pageB = await prisma.page.create({ data: { title: 'Page Beta', ownerId } });
    const priv = await prisma.page.create({ data: { title: 'Private Vault', ownerId } });
    pageAId = pageA.id;
    pageBId = pageB.id;
    privatePageId = priv.id;

    await prisma.pagePermission.createMany({
      data: [
        { pageId: pageAId, userId: viewerAId, role: PageRole.VIEWER },
        { pageId: pageBId, userId: viewerBId, role: PageRole.VIEWER },
      ],
    });
  });

  it('searches across all 6 block types with DB-level permissions, excludes deleted blocks/parents, supports pagination/pageId filter, and prevents SQL/wildcard injection', async () => {
    // Seed all 6 block types containing "QuantumNeedle" in Page A
    await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.HEADING, data: { level: 1, text: 'QuantumNeedle Heading' } });

    await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, data: { text: 'Body with QuantumNeedle text' } });

    await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.POST,
        data: { title: 'Post', body: 'Details', tags: ['QuantumNeedle'] },
      });

    const asset = await prisma.uploadedAsset.create({
      data: {
        uploadedById: ownerId,
        publicId: 'search-img-1',
        url: 'https://res.cloudinary.com/mock/image/upload/search-1.png',
        mimeType: 'image/png',
        sizeBytes: 2048,
      },
    });
    await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.IMAGE,
        data: { assetId: asset.id, alt: 'Diagram', caption: 'QuantumNeedle caption' },
      });

    await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.CHECKLIST,
        data: { items: [{ text: 'Check QuantumNeedle task', done: false }] },
      });

    await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.TOGGLE,
        data: { title: 'QuantumNeedle Toggle', collapsed: false },
      });

    // Soft-deleted block in Page A -> must NOT appear
    const toDelete = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, data: { text: 'Deleted QuantumNeedle block' } });
    await request(app)
      .delete(`/api/blocks/${toDelete.body.data.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ version: 1 });

    // Orphan active child under soft-deleted toggle -> must NOT appear
    const delToggle = await prisma.block.create({
      data: {
        pageId: pageAId,
        type: BlockType.TOGGLE,
        data: { title: 'Deleted parent', collapsed: false },
        searchText: 'Deleted parent',
        sortOrder: 90000,
        createdById: ownerId,
        deletedAt: new Date(),
      },
    });
    await prisma.block.create({
      data: {
        pageId: pageAId,
        parentId: delToggle.id,
        type: BlockType.TEXT,
        data: { text: 'Hidden QuantumNeedle child' },
        searchText: 'Hidden QuantumNeedle child',
        sortOrder: 1024,
        createdById: ownerId,
      },
    });

    // Private Vault page block (Viewer A has NO access; Super Admin & Owner DO)
    await request(app)
      .post(`/api/pages/${privatePageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, data: { text: 'Secret QuantumNeedle Vault' } });

    // Validation: empty keyword -> 400
    expect(
      (await request(app).get('/api/search?q=').set('Authorization', `Bearer ${ownerToken}`)).status
    ).toBe(400);

    // Viewer A sees ONLY the 6 active blocks in Page A (never Private Vault or deleted)
    const viewerASearch = await request(app)
      .get('/api/search?q=quantumneedle&page=1&limit=4')
      .set('Authorization', `Bearer ${viewerAToken}`);
    expect(viewerASearch.status).toBe(200);
    expect(viewerASearch.body.meta).toEqual({
      q: 'quantumneedle',
      page: 1,
      limit: 4,
      total: 6,
      totalPages: 2,
    });
    expect(viewerASearch.body.data[0]).toMatchObject({
      pageId: pageAId,
      pageTitle: 'Page Alpha',
    });
    expect(typeof viewerASearch.body.data[0].preview).toBe('string');

    // Outsider sees 0 results
    const outsiderSearch = await request(app)
      .get('/api/search?q=QuantumNeedle')
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(outsiderSearch.status).toBe(200);
    expect(outsiderSearch.body.meta.total).toBe(0);

    // Super Admin sees all 7 (6 in Page A + 1 in Private Vault)
    const adminSearch = await request(app)
      .get('/api/search?q=QuantumNeedle')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminSearch.status).toBe(200);
    expect(adminSearch.body.meta.total).toBe(7);

    // Page Filter: authorized page works; unauthorized page returns 403 (IDOR prevention)
    const filteredOk = await request(app)
      .get(`/api/search?q=QuantumNeedle&pageId=${privatePageId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(filteredOk.status).toBe(200);
    expect(filteredOk.body.meta.total).toBe(1);

    const filteredForbidden = await request(app)
      .get(`/api/search?q=QuantumNeedle&pageId=${privatePageId}`)
      .set('Authorization', `Bearer ${viewerAToken}`);
    expect(filteredForbidden.status).toBe(403);

    // SQL / LIKE wildcard injection safety
    const wildcardSearch = await request(app)
      .get(`/api/search?q=${encodeURIComponent("%' OR 1=1 --")}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(wildcardSearch.status).toBe(200);
    expect(wildcardSearch.body.meta.total).toBe(0);
  });

  it('enforces SSE auth/permissions, rejects query tokens, emits isolated post-commit events, and disconnects on revoke/deactivate', async () => {
    // 1. Auth & security checks
    expect((await request(app).get(`/api/pages/${pageAId}/events`)).status).toBe(401);

    // Reject JWT passed in query string
    const queryTokenRes = await request(app)
      .get(`/api/pages/${pageAId}/events?token=${viewerAToken}`)
      .set('Authorization', `Bearer ${viewerAToken}`);
    expect(queryTokenRes.status).toBe(400);
    expect(queryTokenRes.body.error.code).toBe('TOKEN_IN_QUERY_FORBIDDEN');

    // Unauthorized user -> 403
    const forbiddenSse = await request(app)
      .get(`/api/pages/${pageAId}/events`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(forbiddenSse.status).toBe(403);

    // 2. Connect Viewer A to Page A, and Viewer B to Page B
    const connA = await connectSse(serverPort, pageAId, viewerAToken);
    const connB = await connectSse(serverPort, pageBId, viewerBToken);

    try {
      const connectedA = await connA.waitForEvent('connected');
      expect(connectedA.data.pageId).toBe(pageAId);
      await connB.waitForEvent('connected');

      // 3. Create, Update, Cross-Page Move, Delete, Restore -> verify post-commit isolated events
      const created = await request(app)
        .post(`/api/pages/${pageAId}/blocks`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ type: BlockType.TEXT, data: { text: 'Live block' } });
      const blockId = created.body.data.id as string;

      const evCreated = await connA.waitForEvent('block:created');
      expect(evCreated.data.blockId).toBe(blockId);

      // Update block (v1 -> v2)
      await request(app)
        .patch(`/api/blocks/${blockId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ data: { text: 'Live block v2' }, version: 1 });
      const evUpdated = await connA.waitForEvent('block:updated');
      expect(evUpdated.data.version).toBe(2);

      // Stale update (409) must NOT emit any event
      const countBeforeConflict = connA.events.length;
      const staleRes = await request(app)
        .patch(`/api/blocks/${blockId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ data: { text: 'Should fail' }, version: 1 });
      expect(staleRes.status).toBe(409);
      expect(connA.events.length).toBe(countBeforeConflict);

      // Cross-page Move (Page A -> Page B): isolated events without cross-page leakage!
      await request(app)
        .post(`/api/blocks/${blockId}/move`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ targetPageId: pageBId, version: 2 });

      const evMovedOut = await connA.waitForEvent('block:moved_out');
      expect(evMovedOut.data.pageId).toBe(pageAId);
      expect(JSON.stringify(evMovedOut.data)).not.toContain(pageBId);

      const evMovedIn = await connB.waitForEvent('block:moved_in');
      expect(evMovedIn.data.pageId).toBe(pageBId);
      expect(JSON.stringify(evMovedIn.data)).not.toContain(pageAId);

      // Delete & Restore on Page B
      await request(app)
        .delete(`/api/blocks/${blockId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ version: 3 });
      const evDeleted = await connB.waitForEvent('block:deleted');
      expect(evDeleted.data.blockId).toBe(blockId);

      await request(app)
        .post(`/api/blocks/${blockId}/restore`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ version: 4 });
      const evRestored = await connB.waitForEvent('block:restored');
      expect(evRestored.data.blockId).toBe(blockId);

      // 4. Revoke Viewer A's permission on Page A -> immediate access_revoked & cleanup
      await request(app)
        .delete(`/api/pages/${pageAId}/permissions/${viewerAId}`)
        .set('Authorization', `Bearer ${ownerToken}`);
      const evRevokedA = await connA.waitForEvent('access_revoked');
      expect(evRevokedA.data.reason).toBe('PERMISSION_REVOKED');
      await connA.closed;
      expect(sseHub.getClientCount(pageAId)).toBe(0);

      // 5. Deactivate Viewer B -> immediate access_revoked & cleanup
      await request(app)
        .patch(`/api/admin/users/${viewerBId}/activate`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isActive: false });
      const evRevokedB = await connB.waitForEvent('access_revoked');
      expect(evRevokedB.data.reason).toBe('USER_DEACTIVATED');
      await connB.closed;
      expect(sseHub.getClientCount()).toBe(0);
    } finally {
      connA.close();
      connB.close();
    }
  });
});
