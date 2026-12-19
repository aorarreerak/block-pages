import bcrypt from 'bcryptjs';
import { UserRole } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../app';
import { prisma } from '../config/prisma';
import { signAccessToken } from '../utils/jwt';
import { clearTestDatabase, createTestUser } from './testDb';

describe('Authentication API (/api/auth)', () => {
  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await clearTestDatabase();
    await prisma.$disconnect();
  });

  it('registers a new user with bcrypt-hashed password, GENERAL_USER role, and isActive=false', async () => {
    const res = await request(app).post('/api/auth/register').send({
      username: 'new_user_01',
      email: 'NewUser01@Example.com',
      password: 'StrongPassword123!',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      username: 'new_user_01',
      email: 'newuser01@example.com',
      role: UserRole.GENERAL_USER,
      isActive: false,
    });
    expect(res.body.data.passwordHash).toBeUndefined();

    const dbUser = await prisma.user.findUnique({ where: { email: 'newuser01@example.com' } });
    expect(dbUser).not.toBeNull();
    expect(dbUser!.passwordHash).not.toBe('StrongPassword123!');
    expect(await bcrypt.compare('StrongPassword123!', dbUser!.passwordHash)).toBe(true);
  });

  it('prevents privilege escalation & mass assignment on register', async () => {
    const res = await request(app).post('/api/auth/register').send({
      username: 'attacker01',
      email: 'attacker@example.com',
      password: 'StrongPassword123!',
      role: 'SUPER_ADMIN',
      isActive: true,
    });

    expect(res.status).toBe(201);
    expect(res.body.data.role).toBe(UserRole.GENERAL_USER);
    expect(res.body.data.isActive).toBe(false);
  });

  it('rejects invalid registration inputs (username length, email, password length)', async () => {
    const shortUsername = await request(app).post('/api/auth/register').send({
      username: 'abc',
      email: 'valid@example.com',
      password: 'StrongPassword123!',
    });
    expect(shortUsername.status).toBe(400);

    const longUsername = await request(app).post('/api/auth/register').send({
      username: 'a'.repeat(21),
      email: 'valid@example.com',
      password: 'StrongPassword123!',
    });
    expect(longUsername.status).toBe(400);

    const badEmail = await request(app).post('/api/auth/register').send({
      username: 'validuser',
      email: 'not-an-email',
      password: 'StrongPassword123!',
    });
    expect(badEmail.status).toBe(400);

    const shortPassword = await request(app).post('/api/auth/register').send({
      username: 'validuser',
      email: 'valid@example.com',
      password: '1234567',
    });
    expect(shortPassword.status).toBe(400);
  });

  it('rejects duplicate email registration (sequential and concurrent)', async () => {
    const first = await request(app).post('/api/auth/register').send({
      username: 'user_one',
      email: 'dup@example.com',
      password: 'StrongPassword123!',
    });
    expect(first.status).toBe(201);

    const second = await request(app).post('/api/auth/register').send({
      username: 'user_two',
      email: 'DUP@example.com',
      password: 'StrongPassword123!',
    });
    expect(second.status).toBe(409);

    const [r1, r2] = await Promise.all([
      request(app).post('/api/auth/register').send({
        username: 'race_one',
        email: 'race@example.com',
        password: 'StrongPassword123!',
      }),
      request(app).post('/api/auth/register').send({
        username: 'race_two',
        email: 'race@example.com',
        password: 'StrongPassword123!',
      }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);
  });

  it('rejects pending user login, then allows login after Super Admin activation', async () => {
    const admin = await createTestUser({
      username: 'superadmin',
      email: 'admin@test.local',
      password: 'AdminPassword123!',
      role: UserRole.SUPER_ADMIN,
      isActive: true,
    });

    const reg = await request(app).post('/api/auth/register').send({
      username: 'pending_user',
      email: 'pending@test.local',
      password: 'UserPassword123!',
    });
    expect(reg.status).toBe(201);
    const pendingUserId = reg.body.data.id;

    const pendingLogin = await request(app).post('/api/auth/login').send({
      email: 'pending@test.local',
      password: 'UserPassword123!',
    });
    expect(pendingLogin.status).toBe(403);
    expect(pendingLogin.body.error.code).toBe('ACCOUNT_INACTIVE');

    const adminToken = signAccessToken({ sub: admin.id, role: admin.role });
    const activateRes = await request(app)
      .patch(`/api/admin/users/${pendingUserId}/activate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: true });
    expect(activateRes.status).toBe(200);
    expect(activateRes.body.data.isActive).toBe(true);

    const activeLogin = await request(app).post('/api/auth/login').send({
      email: 'pending@test.local',
      password: 'UserPassword123!',
    });
    expect(activeLogin.status).toBe(200);
    expect(typeof activeLogin.body.data.token).toBe('string');
    expect(activeLogin.body.data.user.passwordHash).toBeUndefined();

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${activeLogin.body.data.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.email).toBe('pending@test.local');
    expect(meRes.body.data.passwordHash).toBeUndefined();
  });

  it('rejects invalid credentials, deleted user login, and invalid/expired JWT', async () => {
    const deletedUser = await createTestUser({
      username: 'deleted_usr',
      email: 'deleted@test.local',
      password: 'UserPassword123!',
      isActive: false,
      deletedAt: new Date(),
    });

    const wrongPass = await request(app).post('/api/auth/login').send({
      email: 'deleted@test.local',
      password: 'WrongPassword!',
    });
    expect(wrongPass.status).toBe(401);

    const deletedLogin = await request(app).post('/api/auth/login').send({
      email: 'deleted@test.local',
      password: 'UserPassword123!',
    });
    expect(deletedLogin.status).toBe(403);
    expect(deletedLogin.body.error.code).toBe('ACCOUNT_DELETED');

    const noToken = await request(app).get('/api/auth/me');
    expect(noToken.status).toBe(401);

    const badToken = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not.a.valid.jwt');
    expect(badToken.status).toBe(401);

    const expiredToken = signAccessToken(
      { sub: deletedUser.id, role: deletedUser.role },
      '-1s'
    );
    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expiredRes.status).toBe(401);
  });
});
