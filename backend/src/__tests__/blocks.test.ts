import { BlockType, PageRole, UserRole } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../app';
import { prisma } from '../config/prisma';
import { signAccessToken } from '../utils/jwt';
import { clearTestDatabase, createTestUser } from './testDb';

describe('Block Engine Phase 4A: CRUD, Validation, Nesting & Ordering', () => {
  let adminToken: string;
  let ownerToken: string;
  let ownerId: string;
  let editorToken: string;
  let editorId: string;
  let viewerToken: string;
  let viewerId: string;
  let outsiderToken: string;
  let pageId: string;
  let otherPageId: string;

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

    const editor = await createTestUser({
      username: 'editor_user',
      email: 'editor@test.local',
      password: 'Password123!',
      role: UserRole.GENERAL_USER,
      isActive: true,
    });
    editorId = editor.id;
    editorToken = signAccessToken({ sub: editor.id, role: editor.role });

    const viewer = await createTestUser({
      username: 'viewer_user',
      email: 'viewer@test.local',
      password: 'Password123!',
      role: UserRole.GENERAL_USER,
      isActive: true,
    });
    viewerId = viewer.id;
    viewerToken = signAccessToken({ sub: viewer.id, role: viewer.role });

    const outsider = await createTestUser({
      username: 'outsider_usr',
      email: 'outsider@test.local',
      password: 'Password123!',
      role: UserRole.GENERAL_USER,
      isActive: true,
    });
    outsiderToken = signAccessToken({ sub: outsider.id, role: outsider.role });

    const page = await prisma.page.create({
      data: { title: 'Main Page', ownerId },
    });
    pageId = page.id;

    const otherPage = await prisma.page.create({
      data: { title: 'Other Page', ownerId },
    });
    otherPageId = otherPage.id;

    await prisma.pagePermission.createMany({
      data: [
        { pageId, userId: editorId, role: PageRole.EDITOR },
        { pageId, userId: viewerId, role: PageRole.VIEWER },
      ],
    });
  });

  afterAll(async () => {
    await clearTestDatabase();
    await prisma.$disconnect();
  });

  it('creates, reads, and updates all 6 block types with server-managed Post metadata and revisions', async () => {
    // 1. Heading
    const heading = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.HEADING, data: { level: 1, text: 'Welcome' } });
    expect(heading.status).toBe(201);
    expect(heading.body.data.version).toBe(1);

    // 2. Text
    const text = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, data: { text: 'Hello world paragraph' } });
    expect(text.status).toBe(201);

    // 3. Post (attempts to spoof authorName/createdAt must be ignored)
    const post = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.POST,
        data: {
          title: 'Release 1.0',
          body: 'Notes here',
          tags: ['backend', 'release'],
          authorName: 'spoofed_author',
          createdAt: '2000-01-01T00:00:00.000Z',
        },
      });
    expect(post.status).toBe(201);
    expect(post.body.data.data.authorName).toBe('owner_user');
    expect(post.body.data.data.createdAt).not.toBe('2000-01-01T00:00:00.000Z');
    const originalPostCreatedAt = post.body.data.data.createdAt;

    // 4. Image (with uploaded asset reference)
    const asset = await prisma.uploadedAsset.create({
      data: {
        uploadedById: ownerId,
        publicId: 'block-pages/sample-1',
        url: 'https://res.cloudinary.com/demo/image/upload/sample.webp',
        mimeType: 'image/webp',
        sizeBytes: 102400,
      },
    });
    const image = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.IMAGE,
        data: {
          url: asset.url,
          alt: 'Architecture',
          caption: 'Diagram',
          assetId: asset.id,
        },
      });
    expect(image.status).toBe(201);

    // 5. Checklist
    const checklist = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.CHECKLIST,
        data: {
          items: [
            { text: 'Design schema', done: true },
            { text: 'Write tests', done: false },
          ],
        },
      });
    expect(checklist.status).toBe(201);

    // 6. Toggle
    const toggle = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.TOGGLE,
        data: { title: 'More Details', collapsed: false },
      });
    expect(toggle.status).toBe(201);

    // Read single block
    const readPost = await request(app)
      .get(`/api/blocks/${post.body.data.id}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(readPost.status).toBe(200);
    expect(readPost.body.data.data.title).toBe('Release 1.0');

    // Update Post by Editor -> preserves original authorName & createdAt, increments version
    const updatedPost = await request(app)
      .patch(`/api/blocks/${post.body.data.id}`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({
        data: {
          title: 'Release 1.1',
          body: 'Updated notes',
          tags: ['backend'],
          authorName: 'forged_editor',
        },
        version: 1,
      });
    expect(updatedPost.status).toBe(200);
    expect(updatedPost.body.data.version).toBe(2);
    expect(updatedPost.body.data.data.authorName).toBe('owner_user');
    expect(updatedPost.body.data.data.createdAt).toBe(originalPostCreatedAt);

    // Verify revision records created for Phase 4C continuity
    const revisions = await prisma.blockRevision.findMany({
      where: { blockId: post.body.data.id },
      orderBy: { version: 'asc' },
    });
    expect(revisions.map((r) => r.action)).toEqual(['CREATE', 'UPDATE']);
  });

  it('enforces PDF content validation rules and boundary cases across all 6 types', async () => {
    // Heading boundaries: level 1..3, text <= 200
    expect(
      (
        await request(app)
          .post(`/api/pages/${pageId}/blocks`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ type: BlockType.HEADING, data: { level: 0, text: 'Bad' } })
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post(`/api/pages/${pageId}/blocks`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ type: BlockType.HEADING, data: { level: 4, text: 'Bad' } })
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post(`/api/pages/${pageId}/blocks`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ type: BlockType.HEADING, data: { level: 3, text: 'a'.repeat(200) } })
      ).status
    ).toBe(201);

    expect(
      (
        await request(app)
          .post(`/api/pages/${pageId}/blocks`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ type: BlockType.HEADING, data: { level: 1, text: 'a'.repeat(201) } })
      ).status
    ).toBe(400);

    // Text boundary: <= 10,000
    expect(
      (
        await request(app)
          .post(`/api/pages/${pageId}/blocks`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ type: BlockType.TEXT, data: { text: 'x'.repeat(10000) } })
      ).status
    ).toBe(201);

    expect(
      (
        await request(app)
          .post(`/api/pages/${pageId}/blocks`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ type: BlockType.TEXT, data: { text: 'x'.repeat(10001) } })
      ).status
    ).toBe(400);

    // Post boundaries: title required, tags <= 5
    expect(
      (
        await request(app)
          .post(`/api/pages/${pageId}/blocks`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ type: BlockType.POST, data: { title: '', body: 'Body', tags: [] } })
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post(`/api/pages/${pageId}/blocks`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({
            type: BlockType.POST,
            data: { title: 'Valid', body: 'Body', tags: ['1', '2', '3', '4', '5'] },
          })
      ).status
    ).toBe(201);

    expect(
      (
        await request(app)
          .post(`/api/pages/${pageId}/blocks`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({
            type: BlockType.POST,
            data: { title: 'Too many tags', body: 'Body', tags: ['1', '2', '3', '4', '5', '6'] },
          })
      ).status
    ).toBe(400);

    // Image invalid URL & invalid assetId
    expect(
      (
        await request(app)
          .post(`/api/pages/${pageId}/blocks`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ type: BlockType.IMAGE, data: { url: 'not-a-url', alt: '', caption: '' } })
      ).status
    ).toBe(400);

    expect(
      (
        await request(app)
          .post(`/api/pages/${pageId}/blocks`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({
            type: BlockType.IMAGE,
            data: {
              url: 'https://res.cloudinary.com/demo/image/upload/x.png',
              assetId: '00000000-0000-4000-8000-000000000001',
            },
          })
      ).status
    ).toBe(400);

    // Checklist boundaries: <= 50 items
    const fiftyItems = Array.from({ length: 50 }, (_, i) => ({
      text: `Item ${i + 1}`,
      done: false,
    }));
    expect(
      (
        await request(app)
          .post(`/api/pages/${pageId}/blocks`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ type: BlockType.CHECKLIST, data: { items: fiftyItems } })
      ).status
    ).toBe(201);

    const fiftyOneItems = [...fiftyItems, { text: 'Item 51', done: false }];
    expect(
      (
        await request(app)
          .post(`/api/pages/${pageId}/blocks`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ type: BlockType.CHECKLIST, data: { items: fiftyOneItems } })
      ).status
    ).toBe(400);
  });

  it('enforces max 3-level toggle nesting and rejects invalid, non-toggle, deleted, and cross-page parents', async () => {
    const t1 = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TOGGLE, data: { title: 'Level 1', collapsed: false } });
    expect(t1.status).toBe(201);

    const t2 = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.TOGGLE,
        parentId: t1.body.data.id,
        data: { title: 'Level 2', collapsed: false },
      });
    expect(t2.status).toBe(201);

    const t3 = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.TOGGLE,
        parentId: t2.body.data.id,
        data: { title: 'Level 3', collapsed: false },
      });
    expect(t3.status).toBe(201);

    // Non-toggle inside Level 3 Toggle -> allowed
    const leafInsideL3 = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.TEXT,
        parentId: t3.body.data.id,
        data: { text: 'Leaf inside depth 3 toggle' },
      });
    expect(leafInsideL3.status).toBe(201);

    // Level 4 Toggle -> REJECTED
    const t4 = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.TOGGLE,
        parentId: t3.body.data.id,
        data: { title: 'Level 4 Forbidden', collapsed: false },
      });
    expect(t4.status).toBe(400);
    expect(t4.body.error.code).toBe('MAX_TOGGLE_DEPTH_EXCEEDED');

    // Non-toggle parent -> REJECTED
    const underText = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.TEXT,
        parentId: leafInsideL3.body.data.id,
        data: { text: 'Cannot nest under text' },
      });
    expect(underText.status).toBe(400);
    expect(underText.body.error.code).toBe('PARENT_NOT_TOGGLE');

    // Cross-page parent -> REJECTED
    const otherPageToggle = await prisma.block.create({
      data: {
        pageId: otherPageId,
        type: BlockType.TOGGLE,
        data: { title: 'Other Page Toggle', collapsed: false },
        sortOrder: 1024,
        createdById: ownerId,
      },
    });
    const crossPage = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.TEXT,
        parentId: otherPageToggle.id,
        data: { text: 'Cross page child' },
      });
    expect(crossPage.status).toBe(400);
    expect(crossPage.body.error.code).toBe('CROSS_PAGE_PARENT');

    // Deleted parent -> REJECTED
    const deletedToggle = await prisma.block.create({
      data: {
        pageId,
        type: BlockType.TOGGLE,
        data: { title: 'Deleted Toggle', collapsed: false },
        sortOrder: 4096,
        createdById: ownerId,
        deletedAt: new Date(),
      },
    });
    const underDeleted = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.TEXT,
        parentId: deletedToggle.id,
        data: { text: 'Under deleted' },
      });
    expect(underDeleted.status).toBe(400);
    expect(underDeleted.body.error.code).toBe('INVALID_PARENT');
  });

  it('orders root and child blocks accurately (first, last, between) without rewriting unaffected siblings, and triggers local rebalance when gap is exhausted', async () => {
    const b1 = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, data: { text: 'First' } });
    const b2 = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, data: { text: 'Last' }, position: 'bottom' });
    const bTop = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, data: { text: 'Very First' }, position: 'top' });
    const bMid = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.TEXT,
        data: { text: 'Middle' },
        afterBlockId: b1.body.data.id,
      });

    // Verify existing siblings kept their exact original sortOrders (O(1) insert)
    const b1After = await prisma.block.findUniqueOrThrow({ where: { id: b1.body.data.id } });
    const b2After = await prisma.block.findUniqueOrThrow({ where: { id: b2.body.data.id } });
    expect(b1After.sortOrder.toString()).toBe(b1.body.data.sortOrder);
    expect(b2After.sortOrder.toString()).toBe(b2.body.data.sortOrder);

    const pageRes = await request(app)
      .get(`/api/pages/${pageId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(pageRes.body.data.blocks.map((b: { id: string }) => b.id)).toEqual([
      bTop.body.data.id,
      b1.body.data.id,
      bMid.body.data.id,
      b2.body.data.id,
    ]);

    // Child ordering inside Toggle + Rebalance test when gap <= MIN_ORDER_GAP
    const toggle = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TOGGLE, data: { title: 'Container', collapsed: false } });
    const toggleId = toggle.body.data.id as string;

    const c1 = await prisma.block.create({
      data: {
        pageId,
        parentId: toggleId,
        type: BlockType.TEXT,
        data: { text: 'Tight A' },
        sortOrder: '1.000000000000000',
        createdById: ownerId,
      },
    });
    const c2 = await prisma.block.create({
      data: {
        pageId,
        parentId: toggleId,
        type: BlockType.TEXT,
        data: { text: 'Tight B' },
        sortOrder: '1.000000000000500', // gap = 5e-13 <= 1e-12 triggers local rebalance
        createdById: ownerId,
      },
    });

    const cBetween = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.TEXT,
        parentId: toggleId,
        afterBlockId: c1.id,
        data: { text: 'Between Tight' },
      });
    expect(cBetween.status).toBe(201);

    const updatedPage = await request(app)
      .get(`/api/pages/${pageId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    const toggleNode = updatedPage.body.data.blocks.find(
      (b: { id: string }) => b.id === toggleId
    );
    expect(toggleNode.children.map((c: { id: string }) => c.id)).toEqual([
      c1.id,
      cBetween.body.data.id,
      c2.id,
    ]);
  });

  it('prevents sortOrder collisions during concurrent inserts', async () => {
    const anchor = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, data: { text: 'Anchor' } });
    const tail = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, data: { text: 'Tail' } });

    const concurrentBetween = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        request(app)
          .post(`/api/pages/${pageId}/blocks`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({
            type: BlockType.TEXT,
            afterBlockId: anchor.body.data.id,
            data: { text: `Concurrent ${i}` },
          })
      )
    );

    for (const res of concurrentBetween) {
      expect(res.status).toBe(201);
    }

    const allBlocks = await prisma.block.findMany({
      where: { pageId, parentId: null, deletedAt: null },
      orderBy: { sortOrder: 'asc' },
    });

    expect(allBlocks).toHaveLength(8);
    expect(allBlocks[0].id).toBe(anchor.body.data.id);
    expect(allBlocks[allBlocks.length - 1].id).toBe(tail.body.data.id);

    const uniqueOrders = new Set(allBlocks.map((b) => b.sortOrder.toString()));
    expect(uniqueOrders.size).toBe(8);
  });

  it('enforces Permission Matrix and prevents IDOR on Block endpoints', async () => {
    // Guest -> 401
    expect(
      (
        await request(app)
          .post(`/api/pages/${pageId}/blocks`)
          .send({ type: BlockType.TEXT, data: { text: 'Guest' } })
      ).status
    ).toBe(401);

    // Outsider -> 403
    expect(
      (
        await request(app)
          .post(`/api/pages/${pageId}/blocks`)
          .set('Authorization', `Bearer ${outsiderToken}`)
          .send({ type: BlockType.TEXT, data: { text: 'Outsider' } })
      ).status
    ).toBe(403);

    // Viewer -> cannot create (403)
    expect(
      (
        await request(app)
          .post(`/api/pages/${pageId}/blocks`)
          .set('Authorization', `Bearer ${viewerToken}`)
          .send({ type: BlockType.TEXT, data: { text: 'Viewer' } })
      ).status
    ).toBe(403);

    // Editor -> can create (201)
    const createdByEditor = await request(app)
      .post(`/api/pages/${pageId}/blocks`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ type: BlockType.TEXT, data: { text: 'Editor block' } });
    expect(createdByEditor.status).toBe(201);
    const blockId = createdByEditor.body.data.id as string;

    // Outsider -> cannot read or update (403 IDOR prevention)
    expect(
      (
        await request(app)
          .get(`/api/blocks/${blockId}`)
          .set('Authorization', `Bearer ${outsiderToken}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/blocks/${blockId}`)
          .set('Authorization', `Bearer ${outsiderToken}`)
          .send({ data: { text: 'Hacked' }, version: 1 })
      ).status
    ).toBe(403);

    // Viewer -> can read (200), cannot update (403)
    expect(
      (
        await request(app)
          .get(`/api/blocks/${blockId}`)
          .set('Authorization', `Bearer ${viewerToken}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch(`/api/blocks/${blockId}`)
          .set('Authorization', `Bearer ${viewerToken}`)
          .send({ data: { text: 'Viewer edit' }, version: 1 })
      ).status
    ).toBe(403);

    // Super Admin -> can read and update (200)
    const adminUpdate = await request(app)
      .patch(`/api/blocks/${blockId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ data: { text: 'Super Admin edit' }, version: 1 });
    expect(adminUpdate.status).toBe(200);
    expect(adminUpdate.body.data.data.text).toBe('Super Admin edit');
  });
});
