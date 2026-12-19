import { BlockType, PageRole, UserRole } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../app';
import { prisma } from '../config/prisma';
import { signAccessToken } from '../utils/jwt';
import { clearTestDatabase, createTestUser } from './testDb';

describe('Block Engine Phase 4B: Movement, Soft Delete & 7-Day Restore', () => {
  let ownerToken: string;
  let ownerId: string;
  let editorToken: string;
  let editorId: string;
  let viewerToken: string;
  let viewerId: string;
  let outsiderToken: string;
  let pageAId: string;
  let pageBId: string;

  beforeEach(async () => {
    await clearTestDatabase();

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

    const pageA = await prisma.page.create({ data: { title: 'Page A', ownerId } });
    const pageB = await prisma.page.create({ data: { title: 'Page B', ownerId } });
    pageAId = pageA.id;
    pageBId = pageB.id;

    await prisma.pagePermission.createMany({
      data: [
        { pageId: pageAId, userId: editorId, role: PageRole.EDITOR },
        { pageId: pageAId, userId: viewerId, role: PageRole.VIEWER },
        { pageId: pageBId, userId: editorId, role: PageRole.VIEWER }, // Viewer ONLY on Page B
      ],
    });
  });

  afterAll(async () => {
    await clearTestDatabase();
    await prisma.$disconnect();
  });

  it('reorders within same parent, moves into/out of toggle, and moves between toggles without rewriting unaffected siblings', async () => {
    const b1 = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, data: { text: 'B1' } });
    const b2 = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, data: { text: 'B2' } });
    const b3 = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, data: { text: 'B3' } });

    // Move B3 between B1 and B2
    const moveMid = await request(app)
      .post(`/api/blocks/${b3.body.data.id}/move`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ afterBlockId: b1.body.data.id, version: 1 });
    expect(moveMid.status).toBe(200);
    expect(moveMid.body.data.version).toBe(2);

    // Unaffected siblings kept their exact original sortOrder
    const b1Db = await prisma.block.findUniqueOrThrow({ where: { id: b1.body.data.id } });
    const b2Db = await prisma.block.findUniqueOrThrow({ where: { id: b2.body.data.id } });
    expect(b1Db.sortOrder.toString()).toBe(b1.body.data.sortOrder);
    expect(b2Db.sortOrder.toString()).toBe(b2.body.data.sortOrder);

    // Create two toggles and move B3 into Toggle1 -> Toggle2 -> back to root
    const t1 = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TOGGLE, data: { title: 'Toggle 1', collapsed: false } });
    const t2 = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TOGGLE, data: { title: 'Toggle 2', collapsed: false } });

    const intoT1 = await request(app)
      .post(`/api/blocks/${b3.body.data.id}/move`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ targetParentId: t1.body.data.id, position: 'top', version: 2 });
    expect(intoT1.status).toBe(200);
    expect(intoT1.body.data.parentId).toBe(t1.body.data.id);

    const intoT2 = await request(app)
      .post(`/api/blocks/${b3.body.data.id}/move`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ targetParentId: t2.body.data.id, position: 'bottom', version: 3 });
    expect(intoT2.status).toBe(200);
    expect(intoT2.body.data.parentId).toBe(t2.body.data.id);

    const backToRoot = await request(app)
      .post(`/api/blocks/${b3.body.data.id}/move`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ targetParentId: null, position: 'top', version: 4 });
    expect(backToRoot.status).toBe(200);
    expect(backToRoot.body.data.parentId).toBeNull();

    const pageRes = await request(app)
      .get(`/api/pages/${pageAId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(pageRes.body.data.blocks[0].id).toBe(b3.body.data.id);
  });

  it('moves subtree atomically across pages and enforces source/destination permissions', async () => {
    const tRoot = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TOGGLE, data: { title: 'Movable Toggle', collapsed: false } });
    const tChild = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.TOGGLE,
        parentId: tRoot.body.data.id,
        data: { title: 'Child Toggle', collapsed: false },
      });
    const leaf = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.TEXT,
        parentId: tChild.body.data.id,
        data: { text: 'Deep Leaf' },
      });

    // Editor has EDITOR on Page A but only VIEWER on Page B -> 403
    const forbiddenCross = await request(app)
      .post(`/api/blocks/${tRoot.body.data.id}/move`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ targetPageId: pageBId, version: 1 });
    expect(forbiddenCross.status).toBe(403);

    // Outsider -> 403
    const outsiderMove = await request(app)
      .post(`/api/blocks/${tRoot.body.data.id}/move`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ targetPageId: pageBId, version: 1 });
    expect(outsiderMove.status).toBe(403);

    // Owner moves subtree from Page A -> Page B
    const crossMove = await request(app)
      .post(`/api/blocks/${tRoot.body.data.id}/move`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ targetPageId: pageBId, position: 'bottom', version: 1 });
    expect(crossMove.status).toBe(200);
    expect(crossMove.body.data.pageId).toBe(pageBId);

    // Verify all 3 blocks now belong to Page B
    const [rDb, cDb, lDb] = await Promise.all([
      prisma.block.findUniqueOrThrow({ where: { id: tRoot.body.data.id } }),
      prisma.block.findUniqueOrThrow({ where: { id: tChild.body.data.id } }),
      prisma.block.findUniqueOrThrow({ where: { id: leaf.body.data.id } }),
    ]);
    expect(rDb.pageId).toBe(pageBId);
    expect(cDb.pageId).toBe(pageBId);
    expect(lDb.pageId).toBe(pageBId);

    const pageARes = await request(app)
      .get(`/api/pages/${pageAId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(pageARes.body.data.blocks).toHaveLength(0);

    const pageBRes = await request(app)
      .get(`/api/pages/${pageBId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(pageBRes.body.data.blocks).toHaveLength(1);
    expect(pageBRes.body.data.blocks[0].children[0].children[0].id).toBe(leaf.body.data.id);
  });

  it('prevents cycles, enforces max 3-level toggle depth on move, and rolls back on failure', async () => {
    // Subtree A: depth 2 (A1 -> A2)
    const a1 = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TOGGLE, data: { title: 'A1', collapsed: false } });
    const a2 = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.TOGGLE,
        parentId: a1.body.data.id,
        data: { title: 'A2', collapsed: false },
      });

    // Cycle: move A1 into itself -> 400
    const selfCycle = await request(app)
      .post(`/api/blocks/${a1.body.data.id}/move`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ targetParentId: a1.body.data.id, version: 1 });
    expect(selfCycle.status).toBe(400);
    expect(selfCycle.body.error.code).toBe('CIRCULAR_REFERENCE');

    // Cycle: move A1 into its descendant A2 -> 400
    const descCycle = await request(app)
      .post(`/api/blocks/${a1.body.data.id}/move`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ targetParentId: a2.body.data.id, version: 1 });
    expect(descCycle.status).toBe(400);
    expect(descCycle.body.error.code).toBe('CIRCULAR_REFERENCE');

    // Subtree B: depth 2 (B1 -> B2)
    const b1 = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TOGGLE, data: { title: 'B1', collapsed: false } });
    const b2 = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.TOGGLE,
        parentId: b1.body.data.id,
        data: { title: 'B2', collapsed: false },
      });

    // Moving A1 (depth 2) into B2 (depth 2) would create depth 4 -> 400 & rollback!
    const depthExceeded = await request(app)
      .post(`/api/blocks/${a1.body.data.id}/move`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ targetParentId: b2.body.data.id, version: 1 });
    expect(depthExceeded.status).toBe(400);
    expect(depthExceeded.body.error.code).toBe('MAX_TOGGLE_DEPTH_EXCEEDED');

    // Verify rollback: A1 still at root with version 1
    const a1Db = await prisma.block.findUniqueOrThrow({ where: { id: a1.body.data.id } });
    expect(a1Db.parentId).toBeNull();
    expect(a1Db.version).toBe(1);

    // Moving A1 (depth 2) into B1 (depth 1) creates depth 3 -> allowed (200)
    const depth3Ok = await request(app)
      .post(`/api/blocks/${a1.body.data.id}/move`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ targetParentId: b1.body.data.id, version: 1 });
    expect(depth3Ok.status).toBe(200);
    expect(depth3Ok.body.data.parentId).toBe(b1.body.data.id);
  });

  it('handles concurrent cross-toggle moves without deadlocks or sortOrder collisions', async () => {
    const t1 = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TOGGLE, data: { title: 'T1', collapsed: false } });
    const t2 = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TOGGLE, data: { title: 'T2', collapsed: false } });

    const c1 = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, parentId: t1.body.data.id, data: { text: 'C1' } });
    const c2 = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, parentId: t2.body.data.id, data: { text: 'C2' } });

    // Opposite concurrent moves + concurrent inserts into both toggles
    const results = await Promise.all([
      request(app)
        .post(`/api/blocks/${c1.body.data.id}/move`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ targetParentId: t2.body.data.id, position: 'bottom', version: 1 }),
      request(app)
        .post(`/api/blocks/${c2.body.data.id}/move`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ targetParentId: t1.body.data.id, position: 'bottom', version: 1 }),
      request(app)
        .post(`/api/pages/${pageAId}/blocks`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ type: BlockType.TEXT, parentId: t1.body.data.id, data: { text: 'New T1' } }),
      request(app)
        .post(`/api/pages/${pageAId}/blocks`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ type: BlockType.TEXT, parentId: t2.body.data.id, data: { text: 'New T2' } }),
    ]);

    for (const r of results) {
      expect([200, 201]).toContain(r.status);
    }

    const t1Children = await prisma.block.findMany({
      where: { parentId: t1.body.data.id, deletedAt: null },
    });
    const t2Children = await prisma.block.findMany({
      where: { parentId: t2.body.data.id, deletedAt: null },
    });
    expect(new Set(t1Children.map((b) => b.sortOrder.toString())).size).toBe(2);
    expect(new Set(t2Children.map((b) => b.sortOrder.toString())).size).toBe(2);
  });

  it('soft deletes with descendants, restores within 7 days preserving separately deleted children, handles collision/unavailable parent/expiry, and logs revisions', async () => {
    const siblingKeep = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, data: { text: 'Keep me' } });
    const toggle = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TOGGLE, data: { title: 'Parent Toggle', collapsed: false } });
    const toggleId = toggle.body.data.id as string;
    const originalToggleOrder = toggle.body.data.sortOrder as string;

    const childPreDeleted = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, parentId: toggleId, data: { text: 'Deleted earlier' } });
    const childActive = await request(app)
      .post(`/api/pages/${pageAId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, parentId: toggleId, data: { text: 'Active child' } });

    // Viewer cannot delete -> 403
    expect(
      (
        await request(app)
          .delete(`/api/blocks/${toggleId}`)
          .set('Authorization', `Bearer ${viewerToken}`)
          .send({ version: 1 })
      ).status
    ).toBe(403);

    // 1. Delete childPreDeleted separately first
    const delPre = await request(app)
      .delete(`/api/blocks/${childPreDeleted.body.data.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ version: 1 });
    expect(delPre.status).toBe(200);

    // 2. Delete parent toggle (cascades ONLY to active children)
    const delToggle = await request(app)
      .delete(`/api/blocks/${toggleId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ version: 1 });
    expect(delToggle.status).toBe(200);
    expect(delToggle.body.data.deletedCount).toBe(2); // toggle + childActive

    // Deleted blocks hidden from Page Tree & GET /api/blocks/:id
    const pageAfterDel = await request(app)
      .get(`/api/pages/${pageAId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(pageAfterDel.body.data.blocks.map((b: { id: string }) => b.id)).toEqual([
      siblingKeep.body.data.id,
    ]);
    expect(
      (
        await request(app)
          .get(`/api/blocks/${toggleId}`)
          .set('Authorization', `Bearer ${ownerToken}`)
      ).status
    ).toBe(404);

    // Trying to restore childPreDeleted while its parent toggle is deleted -> 409 PARENT_UNAVAILABLE
    const restoreOrphan = await request(app)
      .post(`/api/blocks/${childPreDeleted.body.data.id}/restore`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ version: 2 });
    expect(restoreOrphan.status).toBe(409);
    expect(restoreOrphan.body.error.code).toBe('PARENT_UNAVAILABLE');

    // Trash endpoint lists deleted root blocks
    const trashRes = await request(app)
      .get(`/api/pages/${pageAId}/blocks/trash`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(trashRes.status).toBe(200);
    const trashToggle = trashRes.body.data.find((t: { id: string }) => t.id === toggleId);
    expect(trashToggle).toBeDefined();
    expect(trashToggle.descendantCount).toBe(1);

    // Simulate sortOrder collision at originalToggleOrder before restoring
    await prisma.block.create({
      data: {
        pageId: pageAId,
        type: BlockType.TEXT,
        data: { text: 'Occupies original slot' },
        sortOrder: originalToggleOrder,
        createdById: ownerId,
      },
    });

    // 3. Restore toggle -> succeeds with collision-safe sortOrder, restores childActive, does NOT restore childPreDeleted
    const restoreToggle = await request(app)
      .post(`/api/blocks/${toggleId}/restore`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ version: 2 });
    expect(restoreToggle.status).toBe(200);
    expect(restoreToggle.body.data.restoredCount).toBe(2);
    expect(restoreToggle.body.data.sortOrder).not.toBe(originalToggleOrder);

    const [childActiveDb, childPreDeletedDb] = await Promise.all([
      prisma.block.findUniqueOrThrow({ where: { id: childActive.body.data.id } }),
      prisma.block.findUniqueOrThrow({ where: { id: childPreDeleted.body.data.id } }),
    ]);
    expect(childActiveDb.deletedAt).toBeNull();
    expect(childPreDeletedDb.deletedAt).not.toBeNull();

    // Verify revision history captured CREATE, DELETE, RESTORE
    const revisions = await prisma.blockRevision.findMany({
      where: { blockId: toggleId },
      orderBy: { version: 'asc' },
    });
    expect(revisions.map((r) => r.action)).toEqual(['CREATE', 'DELETE', 'RESTORE']);

    // 4. Expired > 7 days restore rejected with 410
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await prisma.block.update({
      where: { id: childPreDeleted.body.data.id },
      data: { deletedAt: eightDaysAgo },
    });
    const expiredRestore = await request(app)
      .post(`/api/blocks/${childPreDeleted.body.data.id}/restore`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ version: 2 });
    expect(expiredRestore.status).toBe(410);
    expect(expiredRestore.body.error.code).toBe('RESTORE_WINDOW_EXPIRED');
  });
});
