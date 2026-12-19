import { BlockType, PageRole, UserRole } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../app';
import { prisma } from '../config/prisma';
import { signAccessToken } from '../utils/jwt';
import { clearTestDatabase, createTestUser } from './testDb';

// Minimal genuine binary headers for JPG, PNG, and WebP
const VALID_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const VALID_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const VALID_WEBP = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);

describe('Phase 4C: Optimistic Locking, Revision History & Image Upload', () => {
  let adminToken: string;
  let ownerToken: string;
  let ownerId: string;
  let editorToken: string;
  let editorId: string;
  let viewerToken: string;
  let viewerId: string;
  let outsiderToken: string;
  let privatePageId: string;
  let sharedPageId: string;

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

    const privatePage = await prisma.page.create({
      data: { title: 'Private Source Page', ownerId },
    });
    privatePageId = privatePage.id;

    const sharedPage = await prisma.page.create({
      data: { title: 'Shared Destination Page', ownerId },
    });
    sharedPageId = sharedPage.id;

    await prisma.pagePermission.createMany({
      data: [
        { pageId: sharedPageId, userId: editorId, role: PageRole.EDITOR },
        { pageId: sharedPageId, userId: viewerId, role: PageRole.VIEWER },
      ],
    });
  });

  afterAll(async () => {
    await clearTestDatabase();
    await prisma.$disconnect();
  });

  it('prevents lost updates on concurrent PATCH with same version (1 succeeds, 1 gets 409) and enforces stale version on Move/Delete/Restore', async () => {
    const created = await request(app)
      .post(`/api/pages/${sharedPageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, data: { text: 'Initial' } });
    const blockId = created.body.data.id as string;

    // Concurrent updates with version: 1
    const [u1, u2] = await Promise.all([
      request(app)
        .patch(`/api/blocks/${blockId}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ data: { text: 'Owner edit' }, version: 1 }),
      request(app)
        .patch(`/api/blocks/${blockId}`)
        .set('Authorization', `Bearer ${editorToken}`)
        .send({ data: { text: 'Editor edit' }, version: 1 }),
    ]);

    const statuses = [u1.status, u2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const conflict = u1.status === 409 ? u1 : u2;
    expect(conflict.body.error.code).toBe('VERSION_CONFLICT');
    expect(conflict.body.error.details.currentVersion).toBe(2);

    // Stale version on Move -> 409
    const staleMove = await request(app)
      .post(`/api/blocks/${blockId}/move`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ position: 'top', version: 1 });
    expect(staleMove.status).toBe(409);
    expect(staleMove.body.error.details.currentVersion).toBe(2);

    // Missing version on Delete -> 400
    const missingVerDel = await request(app)
      .delete(`/api/blocks/${blockId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(missingVerDel.status).toBe(400);

    // Stale version on Delete -> 409
    const staleDel = await request(app)
      .delete(`/api/blocks/${blockId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ version: 1 });
    expect(staleDel.status).toBe(409);

    // Valid Delete with version: 2 -> 200 (version becomes 3)
    const okDel = await request(app)
      .delete(`/api/blocks/${blockId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ version: 2 });
    expect(okDel.status).toBe(200);
    expect(okDel.body.data.version).toBe(3);

    // Stale version on Restore -> 409
    const staleRestore = await request(app)
      .post(`/api/blocks/${blockId}/restore`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ version: 2 });
    expect(staleRestore.status).toBe(409);
    expect(staleRestore.body.error.details.currentVersion).toBe(3);

    // Valid Restore via If-Match header -> 200 (version becomes 4)
    const okRestore = await request(app)
      .post(`/api/blocks/${blockId}/restore`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('If-Match', '"3"');
    expect(okRestore.status).toBe(200);
    expect(okRestore.body.data.version).toBe(4);
  });

  it('prevents cycles during concurrent mutual toggle moves across separate parent containers', async () => {
    const p1 = await request(app)
      .post(`/api/pages/${sharedPageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TOGGLE, data: { title: 'P1', collapsed: false } });
    const p2 = await request(app)
      .post(`/api/pages/${sharedPageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TOGGLE, data: { title: 'P2', collapsed: false } });

    const a = await request(app)
      .post(`/api/pages/${sharedPageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TOGGLE, parentId: p1.body.data.id, data: { title: 'A', collapsed: false } });
    const b = await request(app)
      .post(`/api/pages/${sharedPageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TOGGLE, parentId: p2.body.data.id, data: { title: 'B', collapsed: false } });

    // Simultaneously try to move A inside B AND B inside A
    const [m1, m2] = await Promise.all([
      request(app)
        .post(`/api/blocks/${a.body.data.id}/move`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ targetParentId: b.body.data.id, version: 1 }),
      request(app)
        .post(`/api/blocks/${b.body.data.id}/move`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ targetParentId: a.body.data.id, version: 1 }),
    ]);

    const statuses = [m1.status, m2.status].sort();
    expect(statuses).toEqual([200, 400]);
    const rejected = m1.status === 400 ? m1 : m2;
    expect(rejected.body.error.code).toBe('CIRCULAR_REFERENCE');

    // Verify no cycle exists in DB
    const [aDb, bDb] = await Promise.all([
      prisma.block.findUniqueOrThrow({ where: { id: a.body.data.id } }),
      prisma.block.findUniqueOrThrow({ where: { id: b.body.data.id } }),
    ]);
    expect(aDb.parentId === bDb.id && bDb.parentId === aDb.id).toBe(false);
  });

  it('lists paginated Revision History, works on soft-deleted blocks, and prevents cross-page information leakage', async () => {
    // 1. Create & edit block on PRIVATE Page A (Viewer has NO access to Page A)
    const created = await request(app)
      .post(`/api/pages/${privatePageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: BlockType.TEXT, data: { text: 'Top Secret Private Draft' } });
    const blockId = created.body.data.id as string;

    await request(app)
      .patch(`/api/blocks/${blockId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ data: { text: 'Sanitized Ready For Sharing' }, version: 1 });

    // 2. Move block from Private Page A -> Shared Page B
    await request(app)
      .post(`/api/blocks/${blockId}/move`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ targetPageId: sharedPageId, version: 2 });

    // 3. Soft delete block on Page B (version 3 -> 4)
    await request(app)
      .delete(`/api/blocks/${blockId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ version: 3 });

    // Outsider -> 403
    const outsiderRev = await request(app)
      .get(`/api/blocks/${blockId}/revisions`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(outsiderRev.status).toBe(403);

    // Owner sees all 4 revisions unredacted (CREATE, UPDATE, MOVE, DELETE) with pagination
    const ownerRevPage1 = await request(app)
      .get(`/api/blocks/${blockId}/revisions?page=1&limit=2`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerRevPage1.status).toBe(200);
    expect(ownerRevPage1.body.meta).toEqual({ page: 1, limit: 2, total: 4, totalPages: 2 });
    expect(ownerRevPage1.body.data[0].action).toBe('DELETE');
    expect(ownerRevPage1.body.data[0].editedBy.username).toBe('owner_user');
    expect(ownerRevPage1.body.data[1].action).toBe('MOVE');
    expect(ownerRevPage1.body.data[1].beforeData.pageId).toBe(privatePageId);

    // Super Admin also sees all 4 revisions
    const adminRev = await request(app)
      .get(`/api/blocks/${blockId}/revisions`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminRev.status).toBe(200);
    expect(adminRev.body.meta.total).toBe(4);

    // Viewer on Shared Page B (NO access to Private Page A):
    // - Must NOT see CREATE or UPDATE that occurred on Private Page A
    // - Sees DELETE and MOVE, with MOVE.beforeData REDACTED so Private Page A's ID/content never leaks!
    const viewerRev = await request(app)
      .get(`/api/blocks/${blockId}/revisions`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(viewerRev.status).toBe(200);
    expect(viewerRev.body.meta.total).toBe(2);
    expect(viewerRev.body.data.map((r: { action: string }) => r.action)).toEqual(['DELETE', 'MOVE']);
    expect(viewerRev.body.data[1].beforeData).toEqual({
      redacted: true,
      reason: 'SOURCE_PAGE_UNAUTHORIZED',
    });
    expect(JSON.stringify(viewerRev.body)).not.toContain('Top Secret Private Draft');
    expect(JSON.stringify(viewerRev.body)).not.toContain(privatePageId);
  });

  it('validates image uploads (JPG/PNG/WebP, <=5MB, magic bytes, permissions) and enforces upload-only & authorized Image block references', async () => {
    // 1. Valid JPG, PNG, WebP uploads (Mock provider in test env)
    const jpgRes = await request(app)
      .post('/api/uploads/images')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('pageId', sharedPageId)
      .attach('file', VALID_JPEG, { filename: 'photo.jpg', contentType: 'image/jpeg' });
    expect(jpgRes.status).toBe(201);
    expect(jpgRes.body.data.mimeType).toBe('image/jpeg');

    const pngRes = await request(app)
      .post('/api/uploads/images')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('pageId', sharedPageId)
      .attach('file', VALID_PNG, { filename: 'diagram.png', contentType: 'image/png' });
    expect(pngRes.status).toBe(201);
    expect(pngRes.body.data.mimeType).toBe('image/png');

    const webpRes = await request(app)
      .post('/api/uploads/images')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('pageId', sharedPageId)
      .attach('file', VALID_WEBP, { filename: 'banner.webp', contentType: 'image/webp' });
    expect(webpRes.status).toBe(201);
    expect(webpRes.body.data.mimeType).toBe('image/webp');

    // 2. Reject oversized file (> 5 MB) -> 413
    const oversized = Buffer.concat([VALID_PNG, Buffer.alloc(5 * 1024 * 1024 + 100)]);
    const overRes = await request(app)
      .post('/api/uploads/images')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('pageId', sharedPageId)
      .attach('file', oversized, { filename: 'huge.png', contentType: 'image/png' });
    expect(overRes.status).toBe(413);

    // 3. Reject invalid MIME type -> 400
    const badMimeRes = await request(app)
      .post('/api/uploads/images')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('pageId', sharedPageId)
      .attach('file', Buffer.from('<svg></svg>'), {
        filename: 'evil.svg',
        contentType: 'image/svg+xml',
      });
    expect(badMimeRes.status).toBe(400);
    expect(badMimeRes.body.error.code).toBe('INVALID_FILE_TYPE');

    // 4. Reject spoofed file signature (HTML disguised as PNG) -> 400
    const spoofedRes = await request(app)
      .post('/api/uploads/images')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('pageId', sharedPageId)
      .attach('file', Buffer.from('<script>alert(1)</script>'), {
        filename: 'spoof.png',
        contentType: 'image/png',
      });
    expect(spoofedRes.status).toBe(400);
    expect(spoofedRes.body.error.code).toBe('INVALID_FILE_SIGNATURE');

    // 5. Unauthorized upload (Viewer & Outsider -> 403, Guest -> 401)
    expect(
      (
        await request(app)
          .post('/api/uploads/images')
          .field('pageId', sharedPageId)
          .attach('file', VALID_PNG, { filename: 'a.png', contentType: 'image/png' })
      ).status
    ).toBe(401);

    expect(
      (
        await request(app)
          .post('/api/uploads/images')
          .set('Authorization', `Bearer ${viewerToken}`)
          .field('pageId', sharedPageId)
          .attach('file', VALID_PNG, { filename: 'a.png', contentType: 'image/png' })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .post('/api/uploads/images')
          .set('Authorization', `Bearer ${outsiderToken}`)
          .field('pageId', sharedPageId)
          .attach('file', VALID_PNG, { filename: 'a.png', contentType: 'image/png' })
      ).status
    ).toBe(403);

    // 6. Image block MUST reject arbitrary external URLs -> 400 IMAGE_NOT_UPLOADED
    const externalImg = await request(app)
      .post(`/api/pages/${sharedPageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.IMAGE,
        data: { url: 'https://external.example.com/untrusted.png', alt: 'External' },
      });
    expect(externalImg.status).toBe(400);
    expect(externalImg.body.error.code).toBe('IMAGE_NOT_UPLOADED');

    // 7. Editor CANNOT create a new block referencing Owner's uploaded asset -> 403 UNAUTHORIZED_ASSET_REFERENCE
    const stolenAsset = await request(app)
      .post(`/api/pages/${sharedPageId}/blocks`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({
        type: BlockType.IMAGE,
        data: { assetId: pngRes.body.data.id, alt: 'Stolen' },
      });
    expect(stolenAsset.status).toBe(403);
    expect(stolenAsset.body.error.code).toBe('UNAUTHORIZED_ASSET_REFERENCE');

    // 8. Owner creates Image block with uploaded asset -> 201, then moves across pages preserving valid reference
    const validImgBlock = await request(app)
      .post(`/api/pages/${sharedPageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: BlockType.IMAGE,
        data: { assetId: pngRes.body.data.id, alt: 'Diagram', caption: 'v1' },
      });
    expect(validImgBlock.status).toBe(201);
    expect(validImgBlock.body.data.data.url).toBe(pngRes.body.data.url);

    // Editor CAN update alt/caption of that existing Image block without re-uploading
    const editorCaptionUpdate = await request(app)
      .patch(`/api/blocks/${validImgBlock.body.data.id}`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({
        data: { assetId: pngRes.body.data.id, alt: 'Diagram', caption: 'v2 by editor' },
        version: 1,
      });
    expect(editorCaptionUpdate.status).toBe(200);

    // Cross-page move preserves asset reference intact
    const movedImg = await request(app)
      .post(`/api/blocks/${validImgBlock.body.data.id}/move`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ targetPageId: privatePageId, version: 2 });
    expect(movedImg.status).toBe(200);
    expect(movedImg.body.data.data.assetId).toBe(pngRes.body.data.id);
    expect(movedImg.body.data.data.url).toBe(pngRes.body.data.url);
  });
});
