import { ENDPOINTS } from './endpoints.js';

const errorBody = {
  type: 'object',
  required: ['statusCode', 'message'],
  properties: {
    statusCode: { type: 'integer', example: 422 },
    message: { type: 'string', example: 'Please check the highlighted fields.' },
    errors: {
      type: 'array',
      items: { type: 'object', properties: { path: { type: 'string' }, message: { type: 'string' } } },
    },
  },
};

type Operation = Record<string, unknown>;

function operation(endpoint: (typeof ENDPOINTS)[number]): Operation {
  const params = [...endpoint.path.matchAll(/:(\w+)/g)].map((m) => ({
    name: m[1],
    in: 'path',
    required: true,
    schema: { type: 'string' },
  }));
  const status = String(endpoint.status ?? 200);
  return {
    tags: [endpoint.tag],
    summary: endpoint.summary,
    description: [
      `**Access:** ${endpoint.access}`,
      endpoint.input ? `**Input:** \`${endpoint.input}\`` : '',
      `**Returns:** \`${endpoint.output}\``,
      'Types are the frontend models (`src/contracts`, `docs/API_CONTRACT.md`).',
    ]
      .filter(Boolean)
      .join('\n\n'),
    parameters: params,
    ...(endpoint.access === 'public' ? { security: [] } : {}),
    ...(['post', 'put', 'patch'].includes(endpoint.method)
      ? {
          requestBody: endpoint.input?.startsWith('multipart')
            ? {
                content: {
                  'multipart/form-data': {
                    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
                  },
                },
              }
            : { content: { 'application/json': { schema: { type: 'object', description: endpoint.input ?? '{}' } } } },
        }
      : {}),
    responses: {
      [status]: { description: endpoint.output },
      '401': {
        description: 'Not signed in / session expired',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
      },
      '403': { description: 'Missing permission' },
      '404': { description: 'Not found' },
      '422': {
        description: 'Validation or business rule failed',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
      },
    },
  };
}

const paths: Record<string, Record<string, Operation>> = {
  '/health': {
    get: {
      tags: ['System'],
      summary: 'Liveness + database check (also at /api/health)',
      security: [],
      responses: { '200': { description: 'OK' }, '503': { description: 'Database unreachable' } },
    },
  },
};
for (const endpoint of ENDPOINTS) {
  const path = endpoint.path.replace(/:(\w+)/g, '{$1}');
  paths[path] = { ...paths[path], [endpoint.method]: operation(endpoint) };
}

export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'Smart Bazar API',
    version: '1.0.0',
    description:
      'Backend of the Smart Bazar storefront and admin panel. All money is whole Pakistani rupees. ' +
      'Admin routes need `Authorization: Bearer <accessToken>` from POST /auth/login. Errors are `{ statusCode, message, errors? }`.',
  },
  servers: [{ url: '/api' }, { url: '/api/v1' }],
  security: [{ bearerAuth: [] }],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: { Error: errorBody },
  },
  paths,
};
