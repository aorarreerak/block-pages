import { performance } from 'perf_hooks';
import { BlockType, PageRole, UserRole } from '@prisma/client';
import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import { signAccessToken } from '../src/utils/jwt';
import { clearTestDatabase, createTestUser } from '../src/__tests__/testDb';

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(2));
}

async function measure(label: string, runs: number, fn: () => Promise<void>) {
  // Warmup
  await fn();
  const times: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    await fn();
    times.push(performance.now() - t0);
  }
  const avg = Number((times.reduce((a, b) => a + b, 0) / times.length).toFixed(2));
  console.log(
    JSON.stringify({
      metric: label,
      runs,
      p50Ms: percentile(times, 50),
      p95Ms: percentile(times, 95),
      avgMs: avg,
    })
  );
}

async function main() {
  await clearTestDatabase();

  const owner = await createTestUser({
    username: 'perf_owner',
    email: 'perf_owner@test.local',
    password: 'Password123!',
    role: UserRole.GENERAL_USER,
    isActive: true,
  });
  const editor = await createTestUser({
    username: 'perf_editor',
    email: 'perf_editor@test.local',
    password: 'Password123!',
    role: UserRole.GENERAL_USER,
    isActive: true,
  });
  const outsider = await createTestUser({
    username: 'perf_outsider',
    email: 'perf_outsider@test.local',
    password: 'Password123!',
    role: UserRole.GENERAL_USER,
    isActive: true,
  });

  const ownerToken = signAccessToken({ sub: owner.id, role: owner.role });
  const editorToken = signAccessToken({ sub: editor.id, role: editor.role });

  // Seed 30 pages
  const ownedPages: string[] = [];
  for (let i = 0; i < 15; i++) {
    const p = await prisma.page.create({
      data: { title: `Owned Page ${i + 1}`, ownerId: owner.id },
    });
    ownedPages.push(p.id);
  }
  for (let i = 0; i < 10; i++) {
    const p = await prisma.page.create({
      data: { title: `Shared Page ${i + 1}`, ownerId: owner.id },
    });
    await prisma.pagePermission.create({
      data: { pageId: p.id, userId: editor.id, role: PageRole.EDITOR },
    });
    ownedPages.push(p.id);
  }
  for (let i = 0; i < 5; i++) {
    await prisma.page.create({
      data: { title: `Private Outsider Page ${i + 1}`, ownerId: outsider.id },
    });
  }

  // Seed 200 blocks in largePage (100 root blocks + 20 toggles with 5 children each)
  const largePageId = ownedPages[0];
  let order = 1024;
  const rootIds: string[] = [];
  for (let i = 0; i < 100; i++) {
    const b = await prisma.block.create({
      data: {
        pageId: largePageId,
        parentId: null,
        type: i % 5 === 0 ? BlockType.HEADING : BlockType.TEXT,
        data:
          i % 5 === 0
            ? { level: 2, text: `Performance Section ${i + 1}` }
            : { text: `Performance benchmark paragraph ${i + 1} with searchable token perf_hit_${i % 10}` },
        searchText: `Performance benchmark paragraph ${i + 1} perf_hit_${i % 10}`,
        sortOrder: order,
        createdById: owner.id,
      },
    });
    rootIds.push(b.id);
    order += 1024;
  }

  for (let t = 0; t < 20; t++) {
    const toggle = await prisma.block.create({
      data: {
        pageId: largePageId,
        parentId: null,
        type: BlockType.TOGGLE,
        data: { title: `Toggle Group ${t + 1}`, collapsed: false },
        searchText: `Toggle Group ${t + 1}`,
        sortOrder: order,
        createdById: owner.id,
      },
    });
    order += 1024;
    for (let c = 0; c < 4; c++) {
      await prisma.block.create({
        data: {
          pageId: largePageId,
          parentId: toggle.id,
          type: BlockType.TEXT,
          data: { text: `Nested child ${c + 1} under toggle ${t + 1} perf_hit_nested` },
          searchText: `Nested child ${c + 1} under toggle ${t + 1} perf_hit_nested`,
          sortOrder: (c + 1) * 1024,
          createdById: owner.id,
        },
      });
    }
  }

  // Seed 10 blocks in 15 other pages (150 more blocks -> 350 total)
  for (let pIdx = 1; pIdx <= 15; pIdx++) {
    const pid = ownedPages[pIdx];
    for (let bIdx = 0; bIdx < 10; bIdx++) {
      await prisma.block.create({
        data: {
          pageId: pid,
          parentId: null,
          type: BlockType.TEXT,
          data: { text: `Cross-page content ${pIdx}-${bIdx} perf_hit_multi` },
          searchText: `Cross-page content ${pIdx}-${bIdx} perf_hit_multi`,
          sortOrder: (bIdx + 1) * 1024,
          createdById: owner.id,
        },
      });
    }
  }

  // Create a block moved across 6 pages to benchmark listBlockRevisions
  const movedRes = await request(app)
    .post(`/api/pages/${ownedPages[0]}/blocks`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ type: 'TEXT', data: { text: 'Cross-page revision target' } });
  const movedBlockId = movedRes.body.data.id as string;
  let movedVer = movedRes.body.data.version as number;
  for (let m = 1; m <= 6; m++) {
    const mv = await request(app)
      .post(`/api/blocks/${movedBlockId}/move`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ targetPageId: ownedPages[m], position: 'bottom', version: movedVer });
    movedVer = mv.body.data.version;
  }

  console.log('=== API LATENCY BENCHMARK (30 pages, 350+ blocks) ===');
  await measure('GET /api/pages (paginated)', 15, async () => {
    const res = await request(app)
      .get('/api/pages?page=1&limit=20')
      .set('Authorization', `Bearer ${ownerToken}`);
    if (res.status !== 200) throw new Error(`Status ${res.status}`);
  });

  await measure('GET /api/pages/:id (200-block tree)', 15, async () => {
    const res = await request(app)
      .get(`/api/pages/${largePageId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    if (res.status !== 200) throw new Error(`Status ${res.status}`);
  });

  await measure('POST /api/pages/:id/blocks (append bottom to 200-block page)', 15, async () => {
    const res = await request(app)
      .post(`/api/pages/${largePageId}/blocks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: 'TEXT', data: { text: 'Benchmark append block' }, position: 'bottom' });
    if (res.status !== 201) throw new Error(`Status ${res.status}`);
  });

  let moveTargetVer = 1;
  await measure('POST /api/blocks/:id/move (reorder in 200-block page)', 15, async () => {
    const res = await request(app)
      .post(`/api/blocks/${rootIds[5]}/move`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ afterBlockId: rootIds[10], version: moveTargetVer });
    if (res.status !== 200) throw new Error(`Status ${res.status}`);
    moveTargetVer = res.body.data.version;
  });

  await measure('GET /api/search?q=perf_hit (350+ blocks, editor)', 15, async () => {
    const res = await request(app)
      .get('/api/search?q=perf_hit&page=1&limit=20')
      .set('Authorization', `Bearer ${editorToken}`);
    if (res.status !== 200) throw new Error(`Status ${res.status}`);
  });

  await measure('GET /api/blocks/:id/revisions (6 cross-page moves)', 15, async () => {
    const res = await request(app)
      .get(`/api/blocks/${movedBlockId}/revisions?page=1&limit=20`)
      .set('Authorization', `Bearer ${ownerToken}`);
    if (res.status !== 200) throw new Error(`Status ${res.status}`);
  });

  console.log('=== EXPLAIN ANALYZE: Block Tree Read ===');
  const treePlan = await prisma.$queryRawUnsafe<Array<{ 'QUERY PLAN': string }>>(
    `EXPLAIN ANALYZE SELECT id, parent_id, sort_order FROM blocks WHERE page_id = '${largePageId}'::uuid AND deleted_at IS NULL ORDER BY sort_order ASC, created_at ASC`
  );
  treePlan.forEach((r) => console.log(r['QUERY PLAN']));

  console.log('=== EXPLAIN ANALYZE: Top/Bottom Sibling Lookup ===');
  const bottomPlan = await prisma.$queryRawUnsafe<Array<{ 'QUERY PLAN': string }>>(
    `EXPLAIN ANALYZE SELECT id, sort_order FROM blocks WHERE page_id = '${largePageId}'::uuid AND parent_id IS NULL AND deleted_at IS NULL ORDER BY sort_order DESC LIMIT 1`
  );
  bottomPlan.forEach((r) => console.log(r['QUERY PLAN']));

  await clearTestDatabase();
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
