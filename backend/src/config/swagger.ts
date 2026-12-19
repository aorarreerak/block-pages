export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Block Pages API',
    version: '1.0.0',
    description:
      'REST API for Block Pages (Phase 1–3: Health, Auth, Admin Users, Page Management, Sharing & Public Pages).',
  },
  servers: [{ url: '/api', description: 'API Base Path' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    schemas: {
      SafeUser: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          username: { type: 'string', minLength: 4, maxLength: 20 },
          email: { type: 'string', format: 'email' },
          role: { type: 'string', enum: ['SUPER_ADMIN', 'GENERAL_USER'] },
          isActive: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            properties: {
              code: { type: 'string' },
              message: { type: 'string' },
              details: {},
            },
          },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Check backend and database health',
        responses: {
          '200': { description: 'Service is healthy' },
        },
      },
    },
    '/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a new user (defaults to GENERAL_USER, isActive=false)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['username', 'email', 'password'],
                properties: {
                  username: { type: 'string', minLength: 4, maxLength: 20, example: 'john_doe' },
                  email: { type: 'string', format: 'email', example: 'john@example.com' },
                  password: { type: 'string', minLength: 8, example: 'StrongPass123!' },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'User registered (pending Super Admin activation)' },
          '400': { description: 'Validation error' },
          '409': { description: 'Email already registered' },
          '429': { description: 'Too many requests' },
        },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Authenticate with email and password to receive a JWT',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', format: 'email', example: 'alice@blockpages.local' },
                  password: { type: 'string', example: 'YourPassword123!' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Login successful, returns JWT token and user profile' },
          '400': { description: 'Validation error' },
          '401': { description: 'Invalid email or password' },
          '403': { description: 'Account is inactive or deleted' },
          '429': { description: 'Too many requests' },
        },
      },
    },
    '/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Get current authenticated user profile',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Current user profile' },
          '401': { description: 'Missing, invalid, or expired token' },
          '403': { description: 'Account is inactive' },
        },
      },
    },
    '/admin/users': {
      get: {
        tags: ['Admin Users'],
        summary: 'List users with pagination, search, and filters (SUPER_ADMIN only)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1, minimum: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 10, minimum: 1, maximum: 100 } },
          { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Search by username or email' },
          { name: 'isActive', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
          { name: 'role', in: 'query', schema: { type: 'string', enum: ['SUPER_ADMIN', 'GENERAL_USER'] } },
        ],
        responses: {
          '200': { description: 'Paginated list of users' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden (SUPER_ADMIN required)' },
        },
      },
    },
    '/admin/users/{id}': {
      get: {
        tags: ['Admin Users'],
        summary: 'Get user details by ID (SUPER_ADMIN only)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'User details' },
          '400': { description: 'Invalid UUID' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '404': { description: 'User not found' },
        },
      },
      patch: {
        tags: ['Admin Users'],
        summary: 'Update user details (SUPER_ADMIN only)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  username: { type: 'string', minLength: 4, maxLength: 20 },
                  email: { type: 'string', format: 'email' },
                  role: { type: 'string', enum: ['SUPER_ADMIN', 'GENERAL_USER'] },
                  isActive: { type: 'boolean' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Updated user' },
          '400': { description: 'Validation error or self/last-admin safeguard triggered' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '404': { description: 'User not found' },
          '409': { description: 'Duplicate email' },
        },
      },
      delete: {
        tags: ['Admin Users'],
        summary: 'Soft delete a user (SUPER_ADMIN only)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'User soft deleted' },
          '400': { description: 'Cannot delete self or last active Super Admin' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '404': { description: 'User not found' },
        },
      },
    },
    '/admin/users/{id}/activate': {
      patch: {
        tags: ['Admin Users'],
        summary: 'Activate or deactivate a user account (SUPER_ADMIN only)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['isActive'],
                properties: {
                  isActive: { type: 'boolean' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Updated activation status' },
          '400': { description: 'Cannot deactivate self or last active Super Admin' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '404': { description: 'User not found' },
        },
      },
    },
    '/pages': {
      post: {
        tags: ['Pages'],
        summary: 'Create a new page (caller becomes OWNER)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['title'],
                properties: {
                  title: { type: 'string', minLength: 1, maxLength: 255, example: 'Engineering Handbook' },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Page created' },
          '400': { description: 'Validation error' },
          '401': { description: 'Unauthorized' },
        },
      },
      get: {
        tags: ['Pages'],
        summary: 'List accessible pages with pagination, search, and scope filter',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1, minimum: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 10, minimum: 1, maximum: 100 } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'scope', in: 'query', schema: { type: 'string', enum: ['all', 'owned', 'shared'], default: 'all' } },
        ],
        responses: {
          '200': { description: 'Paginated list of accessible pages' },
          '401': { description: 'Unauthorized' },
        },
      },
    },
    '/pages/{id}': {
      get: {
        tags: ['Pages'],
        summary: 'Get page by ID with ordered nested block tree (excludes deleted blocks)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Page details with ordered nested block tree' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden (no access to page)' },
          '404': { description: 'Page not found' },
        },
      },
      patch: {
        tags: ['Pages'],
        summary: 'Update page title (Editor/Owner/Super Admin) or publish status (Owner/Super Admin)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  title: { type: 'string', minLength: 1, maxLength: 255 },
                  isPublished: { type: 'boolean' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Page updated' },
          '400': { description: 'Validation error' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '404': { description: 'Page not found' },
        },
      },
      delete: {
        tags: ['Pages'],
        summary: 'Delete page (Owner or Super Admin only)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Page deleted' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '404': { description: 'Page not found' },
        },
      },
    },
    '/pages/{id}/permissions': {
      get: {
        tags: ['Page Sharing'],
        summary: 'List users who have shared access to a page (Owner or Super Admin)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'List of page permissions' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '404': { description: 'Page not found' },
        },
      },
      post: {
        tags: ['Page Sharing'],
        summary: 'Share a page with another active user as EDITOR or VIEWER (Owner or Super Admin)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['role'],
                properties: {
                  userId: { type: 'string', format: 'uuid' },
                  email: { type: 'string', format: 'email' },
                  role: { type: 'string', enum: ['EDITOR', 'VIEWER'] },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Page shared' },
          '400': { description: 'Validation error, self-sharing, or inactive target user' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '404': { description: 'Page or target user not found' },
          '409': { description: 'Duplicate sharing permission' },
        },
      },
    },
    '/pages/{id}/permissions/{userId}': {
      patch: {
        tags: ['Page Sharing'],
        summary: 'Update a shared user role between EDITOR and VIEWER (Owner or Super Admin)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'userId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['role'],
                properties: {
                  role: { type: 'string', enum: ['EDITOR', 'VIEWER'] },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Permission updated' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '404': { description: 'Page or permission not found' },
        },
      },
      delete: {
        tags: ['Page Sharing'],
        summary: 'Revoke a user access to a page (Owner or Super Admin)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'userId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': { description: 'Permission revoked' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '404': { description: 'Page or permission not found' },
        },
      },
    },
    '/public/pages/{slug}': {
      get: {
        tags: ['Public Pages'],
        summary: 'Read a published page by public slug without authentication (read-only)',
        parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Published page with sanitized ordered block tree' },
          '404': { description: 'Published page not found or unpublished' },
        },
      },
    },
  },
};
