import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import { UnauthorizedError } from '../lib/errors.js';
import { errorResponseSchema } from '../schemas/common.schemas.js';

// Кличемо НА КОРЕНІ (не через app.register), щоб декоратор був глобальним.
// Через register він застряг би в дочірньому контексті (інкапсуляція Fastify).
export function registerAuth(app: FastifyInstance) {
  app.decorate(
    'authenticate',
    async (request: FastifyRequest, _reply: FastifyReply) => {
      try {
        await request.jwtVerify();
      } catch {
        throw new UnauthorizedError('Invalid or missing token');
      }

      const token = request.headers.authorization?.split(' ')[1];

      if (token) {
        const isBlacklisted = await app.redis.get(`blacklist:${token}`);

        if (isBlacklisted) {
          throw new UnauthorizedError('Token is invalidated');
        }
      }
    },
  );
}

/**
 * Робить захищеними всі роути, зареєстровані ПІСЛЯ виклику в цьому плагіні.
 *
 * `onRequest`, а не `preHandler`: перевірка токена йде ДО валідації схеми.
 * Інакше анонім із кривим body отримує 400 з деталями схеми замість 401.
 * Гвардія членства лишається в `preHandler` — їй потрібні вже провалідовані params.
 */
export function requireAuth(app: FastifyInstance) {
  app.addHook('onRequest', app.authenticate);

  // Кожен захищений роут може віддати 401 — оголошуємо один раз тут, а не в кожному.
  // Мутуємо `schema` на місці: swagger тримає посилання саме на цей обʼєкт.
  app.addHook('onRoute', (route) => {
    if (!route.schema) return;
    const response = isObject(route.schema.response)
      ? route.schema.response
      : {};
    route.schema.response = { 401: errorResponseSchema, ...response };
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
