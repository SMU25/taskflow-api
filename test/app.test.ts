import { describe, expect, it } from 'vitest';

import { api, app, createProject, seedWorkspace } from './helpers';

describe('cross-cutting HTTP behaviour', () => {
  describe('authentication runs before validation', () => {
    it('answers an anonymous request with a broken body with 401, not 400', async () => {
      const res = await api().post('/api/workspaces', {});

      expect(res.statusCode, res.body).toBe(401);
      // Анонім не повинен бачити деталей схеми.
      expect(res.json()).not.toHaveProperty('error.details');
    });

    it('answers an anonymous request with a malformed id with 401, not 400', async () => {
      const res = await api().get('/api/workspaces/not-a-uuid');

      expect(res.statusCode, res.body).toBe(401);
    });

    it('still validates for an authenticated user', async () => {
      const { owner } = await seedWorkspace();

      const res = await api(owner).post('/api/workspaces', {});

      expect(res.statusCode, res.body).toBe(400);
    });
  });

  it('answers an unknown route with the error envelope', async () => {
    const res = await api().get('/api/nope?secret=1');

    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({
      error: { code: 'NOT_FOUND', message: 'Route GET /api/nope not found' },
    });
  });

  it('does not expose deletedAt on projects inside the workspace detail', async () => {
    const { workspace, owner } = await seedWorkspace();
    await createProject(owner, workspace.id);

    const res = await api(owner).get(`/api/workspaces/${workspace.id}`);

    expect(res.json().projects).toHaveLength(1);
    expect(res.json().projects[0]).not.toHaveProperty('deletedAt');
  });

  it('documents 401 on every protected route', async () => {
    const res = await app.inject({ method: 'GET', url: '/docs/json' });
    const paths = res.json<{
      paths: Record<string, Record<string, { responses: object }>>;
    }>().paths;

    const operations = Object.entries(paths).flatMap(([path, methods]) =>
      Object.entries(methods).map(([method, op]) => ({
        route: `${method.toUpperCase()} ${path}`,
        has401: '401' in op.responses,
      })),
    );
    const isPublic = (route: string) =>
      route === 'POST /api/auth/register' || route === 'POST /api/auth/login';

    expect(operations.length).toBeGreaterThan(20);
    // Публічні пропускаємо: login має власний 401 (невірний пароль).
    for (const { route, has401 } of operations.filter(
      (o) => !isPublic(o.route),
    )) {
      expect(has401, route).toBe(true);
    }
  });
});
