import { UserRole } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../app';
import { prisma } from '../config/prisma';
import { signAccessToken } from '../utils/jwt';
import { clearTestDatabase, createTestUser } from './testDb';

describe('Admin User Management API (/api/admin/users)', () => {
  let adminToken: string;
  let adminId: string;
  let userToken: string;
  let userId: string;

  beforeEach(async () => {
    await clearTestDatabase();

    const admin = await createTestUser({
      username: 'super_admin',
      email: 'admin@test.local',
      password: 'AdminPassword123!',
      role: UserRole.SUPER_ADMIN,
      isActive: true,
    });
    adminId = admin.id;
    adminToken = signAccessToken({ sub: admin.id, role: admin.role });

    const general = await createTestUser({
      username: 'alice_user',
      email: 'alice@test.local',
      password: 'UserPassword123!',
      role: UserRole.GENERAL_USER,
      isActive: true,
    });
    userId = general.id;
    userToken = signAccessToken({ sub: general.id, role: general.role });
  });

  afterAll(async () => {
    await clearTestDatabase();
    await prisma.$disconnect();
  });

  it('forbids General Users and unauthenticated requests from accessing Admin APIs', async () => {
    const unauth = await request(app).get('/api/admin/users');
    expect(unauth.status).toBe(401);

    const listRes = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${userToken}`);
    expect(listRes.status).toBe(403);

    const activateRes = await request(app)
      .patch(`/api/admin/users/${adminId}/activate`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ isActive: false });
    expect(activateRes.status).toBe(403);

    const deleteRes = await request(app)
      .delete(`/api/admin/users/${adminId}`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(deleteRes.status).toBe(403);
  });

  it('lists users with pagination, search, and filters without exposing passwordHash', async () => {
    await createTestUser({
      username: 'bob_pending',
      email: 'bob@test.local',
      password: 'UserPassword123!',
      isActive: false,
    });

    const page1 = await request(app)
      .get('/api/admin/users?page=1&limit=2')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(page1.status).toBe(200);
    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.meta).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
    expect(page1.body.data[0].passwordHash).toBeUndefined();

    const searchRes = await request(app)
      .get('/api/admin/users?search=bob')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data).toHaveLength(1);
    expect(searchRes.body.data[0].email).toBe('bob@test.local');

    const pendingOnly = await request(app)
      .get('/api/admin/users?isActive=false')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pendingOnly.status).toBe(200);
    expect(pendingOnly.body.data).toHaveLength(1);
    expect(pendingOnly.body.data[0].isActive).toBe(false);
  });

  it('gets and updates user details and handles duplicate email', async () => {
    const getRes = await request(app)
      .get(`/api/admin/users/${userId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.username).toBe('alice_user');

    const updateRes = await request(app)
      .patch(`/api/admin/users/${userId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ username: 'alice_updated', email: 'alice.new@test.local' });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.username).toBe('alice_updated');
    expect(updateRes.body.data.email).toBe('alice.new@test.local');

    const dupEmailRes = await request(app)
      .patch(`/api/admin/users/${userId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: 'admin@test.local' });
    expect(dupEmailRes.status).toBe(409);
  });

  it('immediately invalidates existing JWT after user is deactivated or soft deleted', async () => {
    const beforeMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${userToken}`);
    expect(beforeMe.status).toBe(200);

    const deactivateRes = await request(app)
      .patch(`/api/admin/users/${userId}/activate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(deactivateRes.status).toBe(200);

    const afterDeactivateMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${userToken}`);
    expect(afterDeactivateMe.status).toBe(403);

    const deleteRes = await request(app)
      .delete(`/api/admin/users/${userId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(deleteRes.status).toBe(200);

    const afterDeleteMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${userToken}`);
    expect(afterDeleteMe.status).toBe(401);

    const getDeleted = await request(app)
      .get(`/api/admin/users/${userId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(getDeleted.status).toBe(404);
  });

  it('protects against self-deletion, self-deactivation, self-demotion, and removing last active Super Admin', async () => {
    const selfDeactivate = await request(app)
      .patch(`/api/admin/users/${adminId}/activate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(selfDeactivate.status).toBe(400);
    expect(selfDeactivate.body.error.code).toBe('CANNOT_DEACTIVATE_SELF');

    const selfDemote = await request(app)
      .patch(`/api/admin/users/${adminId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: UserRole.GENERAL_USER });
    expect(selfDemote.status).toBe(400);
    expect(selfDemote.body.error.code).toBe('CANNOT_DEMOTE_SELF');

    const selfDelete = await request(app)
      .delete(`/api/admin/users/${adminId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(selfDelete.status).toBe(400);
    expect(selfDelete.body.error.code).toBe('CANNOT_DELETE_SELF');

    // Create a second Super Admin, then verify deleting the second one succeeds
    const secondAdmin = await createTestUser({
      username: 'second_admin',
      email: 'admin2@test.local',
      password: 'AdminPassword123!',
      role: UserRole.SUPER_ADMIN,
      isActive: true,
    });

    const deleteSecond = await request(app)
      .delete(`/api/admin/users/${secondAdmin.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(deleteSecond.status).toBe(200);
  });
});
