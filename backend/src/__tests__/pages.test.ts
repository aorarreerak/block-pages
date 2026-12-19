import { BlockType, PageRole, UserRole } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../app';
import { prisma } from '../config/prisma';
import { signAccessToken } from '../utils/jwt';
import { clearTestDatabase, createTestUser } from './testDb';

describe('Page Management, Sharing & Public Pages API (Phase 3)', () => {
  let adminToken: string;
  let ownerToken: string;
  let ownerId: string;
  let editorToken: string;
  let editorId: string;
  let viewerToken: string;
  let viewerId: string;
  let outsiderToken: string;
  let inactiveUserId: string;
  let deletedUserId: string;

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
      username: 'page_owner',
      email: 'owner@test.local',
      password: 'Password123!',
      role: UserRole.GENERAL_USER,
      isActive: true,
    });
    ownerId = owner.id;
    ownerToken = signAccessToken({ sub: owner.id, role: owner.role });

    const editor = await createTestUser({
      username: 'page_editor',
      email: 'editor@test.local',
      password: 'Password123!',
      role: UserRole.GENERAL_USER,
      isActive: true,
    });
    editorId = editor.id;
    editorToken = signAccessToken({ sub: editor.id, role: editor.role });

    const viewer = await createTestUser({
      username: 'page_viewer',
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

    const inactive = await createTestUser({
      username: 'inactive_usr',
      email: 'inactive@test.local',
      password: 'Password123!',
      role: UserRole.GENERAL_USER,
      isActive: false,
    });
    inactiveUserId = inactive.id;

    const deleted = await createTestUser({
      username: 'deleted_usr',
      email: 'deleted@test.local',
      password: 'Password123!',
      role: UserRole.GENERAL_USER,
      isActive: false,
      deletedAt: new Date(),
    });
    deletedUserId = deleted.id;
  });

  afterAll(async () => {
    await clearTestDatabase();
    await prisma.$disconnect();
  });

  it('supports Page CRUD and permission-scoped pagination', async () => {
    const p1 = await request(app)
      .post('/api/pages')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Architecture Notes' });
    expect(p1.status).toBe(201);
    expect(p1.body.data).toMatchObject({
      title: 'Architecture Notes',
      ownerId,
      isPublished: false,
      publicSlug: null,
      myRole: 'OWNER',
    });

    const p2 = await request(app)
      .post('/api/pages')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Sprint Roadmap' });
    expect(p2.status).toBe(201);

    const p3 = await request(app)
      .post('/api/pages')
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ title: 'Outsider Secret Page' });
    expect(p3.status).toBe(201);

    // Owner sees only their 2 pages (paginated)
    const ownerList = await request(app)
      .get('/api/pages?page=1&limit=1')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerList.status).toBe(200);
    expect(ownerList.body.data).toHaveLength(1);
    expect(ownerList.body.meta).toEqual({
      page: 1,
      limit: 1,
      total: 2,
      totalPages: 2,
    });

    // Outsider sees only their 1 page (cannot see owner's pages)
    const outsiderList = await request(app)
      .get('/api/pages')
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(outsiderList.status).toBe(200);
    expect(outsiderList.body.meta.total).toBe(1);
    expect(outsiderList.body.data[0].title).toBe('Outsider Secret Page');

    // Super Admin sees all 3 pages
    const adminList = await request(app)
      .get('/api/pages')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminList.status).toBe(200);
    expect(adminList.body.meta.total).toBe(3);

    // Owner deletes their own page
    const delRes = await request(app)
      .delete(`/api/pages/${p2.body.data.id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(delRes.status).toBe(200);

    const afterDel = await request(app)
      .get(`/api/pages/${p2.body.data.id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(afterDel.status).toBe(404);
  });

  it('enforces full Permission Matrix, prevents IDOR, and supports Super Admin override', async () => {
    const createRes = await request(app)
      .post('/api/pages')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Team Wiki' });
    const pageId = createRes.body.data.id as string;

    // Share with Editor & Viewer
    const shareEd = await request(app)
      .post(`/api/pages/${pageId}/permissions`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: editorId, role: PageRole.EDITOR });
    expect(shareEd.status).toBe(201);

    const shareVw = await request(app)
      .post(`/api/pages/${pageId}/permissions`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'viewer@test.local', role: PageRole.VIEWER });
    expect(shareVw.status).toBe(201);

    // Guest (unauthenticated) -> 401
    expect((await request(app).get(`/api/pages/${pageId}`)).status).toBe(401);

    // Outsider (IDOR attempt) -> 403 on every operation
    expect(
      (await request(app).get(`/api/pages/${pageId}`).set('Authorization', `Bearer ${outsiderToken}`))
        .status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/pages/${pageId}`)
          .set('Authorization', `Bearer ${outsiderToken}`)
          .send({ title: 'Hacked' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/pages/${pageId}`)
          .set('Authorization', `Bearer ${outsiderToken}`)
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/pages/${pageId}/permissions`)
          .set('Authorization', `Bearer ${outsiderToken}`)
      ).status
    ).toBe(403);

    // Viewer: read OK, edit/publish/share/delete -> 403
    const viewerRead = await request(app)
      .get(`/api/pages/${pageId}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(viewerRead.status).toBe(200);
    expect(viewerRead.body.data.myRole).toBe('VIEWER');

    expect(
      (
        await request(app)
          .patch(`/api/pages/${pageId}`)
          .set('Authorization', `Bearer ${viewerToken}`)
          .send({ title: 'Viewer Edit' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/pages/${pageId}`)
          .set('Authorization', `Bearer ${viewerToken}`)
      ).status
    ).toBe(403);

    // Editor: read OK, update title OK, publish/share/delete -> 403
    const editorUpdate = await request(app)
      .patch(`/api/pages/${pageId}`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ title: 'Team Wiki v2' });
    expect(editorUpdate.status).toBe(200);
    expect(editorUpdate.body.data.title).toBe('Team Wiki v2');

    const editorPublish = await request(app)
      .patch(`/api/pages/${pageId}`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ isPublished: true });
    expect(editorPublish.status).toBe(403);

    expect(
      (
        await request(app)
          .post(`/api/pages/${pageId}/permissions`)
          .set('Authorization', `Bearer ${editorToken}`)
          .send({ email: 'outsider@test.local', role: PageRole.VIEWER })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .delete(`/api/pages/${pageId}`)
          .set('Authorization', `Bearer ${editorToken}`)
      ).status
    ).toBe(403);

    // Super Admin: can read, update, publish, and delete another user's page
    const adminPublish = await request(app)
      .patch(`/api/pages/${pageId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Team Wiki (Admin Approved)', isPublished: true });
    expect(adminPublish.status).toBe(200);
    expect(adminPublish.body.data.isPublished).toBe(true);
    expect(adminPublish.body.data.myRole).toBe('SUPER_ADMIN');

    const adminDelete = await request(app)
      .delete(`/api/pages/${pageId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminDelete.status).toBe(200);
  });

  it('handles sharing safeguards, permission updates, and immediate access loss on revoke', async () => {
    const createRes = await request(app)
      .post('/api/pages')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Shared Spec' });
    const pageId = createRes.body.data.id as string;

    // Self-sharing rejected
    const selfShare = await request(app)
      .post(`/api/pages/${pageId}/permissions`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: ownerId, role: PageRole.EDITOR });
    expect(selfShare.status).toBe(400);

    // Sharing to inactive user rejected
    const inactiveShare = await request(app)
      .post(`/api/pages/${pageId}/permissions`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: inactiveUserId, role: PageRole.VIEWER });
    expect(inactiveShare.status).toBe(400);

    // Sharing to deleted user rejected
    const deletedShare = await request(app)
      .post(`/api/pages/${pageId}/permissions`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: deletedUserId, role: PageRole.VIEWER });
    expect(deletedShare.status).toBe(404);

    // Share as VIEWER
    const shareRes = await request(app)
      .post(`/api/pages/${pageId}/permissions`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: viewerId, role: PageRole.VIEWER });
    expect(shareRes.status).toBe(201);

    // Duplicate sharing rejected (409)
    const dupShare = await request(app)
      .post(`/api/pages/${pageId}/permissions`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: viewerId, role: PageRole.EDITOR });
    expect(dupShare.status).toBe(409);

    // List permissions
    const listPerms = await request(app)
      .get(`/api/pages/${pageId}/permissions`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(listPerms.status).toBe(200);
    expect(listPerms.body.data).toHaveLength(1);
    expect(listPerms.body.data[0].role).toBe(PageRole.VIEWER);

    // Upgrade VIEWER -> EDITOR
    const upgradeRes = await request(app)
      .patch(`/api/pages/${pageId}/permissions/${viewerId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ role: PageRole.EDITOR });
    expect(upgradeRes.status).toBe(200);
    expect(upgradeRes.body.data.role).toBe(PageRole.EDITOR);

    // Now upgraded user can edit title
    const editedByUpgraded = await request(app)
      .patch(`/api/pages/${pageId}`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ title: 'Edited After Upgrade' });
    expect(editedByUpgraded.status).toBe(200);

    // Revoke permission
    const revokeRes = await request(app)
      .delete(`/api/pages/${pageId}/permissions/${viewerId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(revokeRes.status).toBe(200);

    // Immediately loses access to page
    const afterRevokeGet = await request(app)
      .get(`/api/pages/${pageId}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(afterRevokeGet.status).toBe(403);

    const afterRevokeList = await request(app)
      .get('/api/pages')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(afterRevokeList.status).toBe(200);
    expect(afterRevokeList.body.meta.total).toBe(0);
  });

  it('returns ordered nested block tree excluding deleted blocks, and enforces publish/unpublish public read-only', async () => {
    const createRes = await request(app)
      .post('/api/pages')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Public Guide' });
    const pageId = createRes.body.data.id as string;

    // Seed block tree fixtures directly into block_pages_test
    const rootToggle = await prisma.block.create({
      data: {
        pageId,
        type: BlockType.TOGGLE,
        data: { title: 'Section 1', collapsed: false },
        sortOrder: 1024,
        createdById: ownerId,
      },
    });

    const rootHeading = await prisma.block.create({
      data: {
        pageId,
        type: BlockType.HEADING,
        data: { level: 1, text: 'Overview' },
        sortOrder: 2048,
        createdById: ownerId,
      },
    });

    // Soft-deleted root block (must be excluded)
    const deletedToggle = await prisma.block.create({
      data: {
        pageId,
        type: BlockType.TOGGLE,
        data: { title: 'Deleted Toggle', collapsed: true },
        sortOrder: 512,
        createdById: ownerId,
        deletedAt: new Date(),
      },
    });

    // Orphan child under soft-deleted toggle (must also be excluded)
    await prisma.block.create({
      data: {
        pageId,
        parentId: deletedToggle.id,
        type: BlockType.TEXT,
        data: { text: 'Child of deleted toggle' },
        sortOrder: 1024,
        createdById: ownerId,
      },
    });

    // Nested children inside rootToggle (intentionally created out of sortOrder)
    const childSecond = await prisma.block.create({
      data: {
        pageId,
        parentId: rootToggle.id,
        type: BlockType.TEXT,
        data: { text: 'Second child' },
        sortOrder: 2048,
        createdById: ownerId,
      },
    });

    const childToggleL2 = await prisma.block.create({
      data: {
        pageId,
        parentId: rootToggle.id,
        type: BlockType.TOGGLE,
        data: { title: 'Nested Level 2', collapsed: false },
        sortOrder: 1024,
        createdById: ownerId,
      },
    });

    const grandChild = await prisma.block.create({
      data: {
        pageId,
        parentId: childToggleL2.id,
        type: BlockType.CHECKLIST,
        data: { items: [{ text: 'Verify tree', done: true }] },
        sortOrder: 1024,
        createdById: ownerId,
      },
    });

    // Soft-deleted child inside rootToggle (must be excluded)
    await prisma.block.create({
      data: {
        pageId,
        parentId: rootToggle.id,
        type: BlockType.TEXT,
        data: { text: 'Soft deleted child' },
        sortOrder: 512,
        createdById: ownerId,
        deletedAt: new Date(),
      },
    });

    // Authenticated GET /api/pages/:id verifies ordered nested tree & exclusion
    const authPage = await request(app)
      .get(`/api/pages/${pageId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(authPage.status).toBe(200);
    expect(authPage.body.data.blocks.map((b: { id: string }) => b.id)).toEqual([
      rootToggle.id,
      rootHeading.id,
    ]);
    expect(authPage.body.data.blocks[0].children.map((b: { id: string }) => b.id)).toEqual([
      childToggleL2.id,
      childSecond.id,
    ]);
    expect(
      authPage.body.data.blocks[0].children[0].children.map((b: { id: string }) => b.id)
    ).toEqual([grandChild.id]);

    // Publish page
    const publishRes = await request(app)
      .patch(`/api/pages/${pageId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ isPublished: true });
    expect(publishRes.status).toBe(200);
    const slug = publishRes.body.data.publicSlug as string;
    expect(slug).toMatch(/^public-guide-[a-f0-9]{8}$/);

    // Public user reads without authentication
    const publicRes = await request(app).get(`/api/public/pages/${slug}`);
    expect(publicRes.status).toBe(200);
    expect(publicRes.body.data.title).toBe('Public Guide');
    expect(publicRes.body.data.owner).toEqual({ id: ownerId, username: 'page_owner' });
    // Ensure sensitive/internal fields are NOT leaked
    expect(publicRes.body.data.owner.email).toBeUndefined();
    expect(publicRes.body.data.permissions).toBeUndefined();
    expect(publicRes.body.data.blocks[0].createdById).toBeUndefined();
    expect(publicRes.body.data.blocks.map((b: { id: string }) => b.id)).toEqual([
      rootToggle.id,
      rootHeading.id,
    ]);

    // Public user cannot modify the page
    const publicEdit = await request(app)
      .patch(`/api/pages/${pageId}`)
      .send({ title: 'Tampered' });
    expect(publicEdit.status).toBe(401);

    // Unpublish page -> old public URL returns 404
    const unpublishRes = await request(app)
      .patch(`/api/pages/${pageId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ isPublished: false });
    expect(unpublishRes.status).toBe(200);

    const afterUnpublish = await request(app).get(`/api/public/pages/${slug}`);
    expect(afterUnpublish.status).toBe(404);
  });
});
