export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Block Pages API',
    version: '1.0.0',
    description:
      'REST API for Block Pages (Complete Backend API: Health, Auth, Admin Users, Pages, Sharing, Public Pages, Blocks, Optimistic Locking, Revisions, Image Upload, Search & Real-time SSE).',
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
    '/pages/{pageId}/blocks': {
      post: {
        tags: ['Blocks'],
        summary: 'Create a block in a page (top, bottom, afterBlockId, beforeBlockId, or inside a toggle)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'pageId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['type', 'data'],
                properties: {
                  type: { type: 'string', enum: ['HEADING', 'TEXT', 'POST', 'IMAGE', 'CHECKLIST', 'TOGGLE'] },
                  data: { type: 'object', description: 'Type-specific block payload validated per PDF rules' },
                  parentId: { type: 'string', format: 'uuid', nullable: true },
                  position: { type: 'string', enum: ['top', 'bottom'], default: 'bottom' },
                  afterBlockId: { type: 'string', format: 'uuid', nullable: true },
                  beforeBlockId: { type: 'string', format: 'uuid', nullable: true },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Block created' },
          '400': { description: 'Validation error, invalid parent, cross-page parent, or max toggle depth (3) exceeded' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden (EDITOR/OWNER/SUPER_ADMIN required)' },
          '404': { description: 'Page or parent block not found' },
        },
      },
    },
    '/blocks/{id}': {
      get: {
        tags: ['Blocks'],
        summary: 'Read a single active block by ID (VIEWER+ / SUPER_ADMIN)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Block details' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '404': { description: 'Block not found' },
        },
      },
      patch: {
        tags: ['Blocks'],
        summary: 'Update block content data (EDITOR+ / SUPER_ADMIN; supports optional version optimistic lock)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['data'],
                properties: {
                  data: { type: 'object' },
                  version: { type: 'integer', minimum: 1, description: 'Optional optimistic lock version' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Block updated with incremented version' },
          '400': { description: 'Validation error' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '404': { description: 'Block not found' },
          '409': { description: 'Version conflict (optimistic lock mismatch)' },
        },
      },
      delete: {
        tags: ['Blocks'],
        summary: 'Soft delete a block along with all its active descendants (restorable within 7 days)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'Block and active descendants soft deleted' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '404': { description: 'Block not found' },
        },
      },
    },
    '/blocks/{id}/move': {
      post: {
        tags: ['Blocks'],
        summary: 'Move block (reorder, move into/out of toggle, or move across pages with subtree)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  targetPageId: { type: 'string', format: 'uuid' },
                  targetParentId: { type: 'string', format: 'uuid', nullable: true },
                  position: { type: 'string', enum: ['top', 'bottom'] },
                  afterBlockId: { type: 'string', format: 'uuid', nullable: true },
                  beforeBlockId: { type: 'string', format: 'uuid', nullable: true },
                  version: { type: 'integer', minimum: 1 },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Block moved' },
          '400': { description: 'Circular reference, max toggle depth exceeded, invalid parent or anchor' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden on source or destination page' },
          '404': { description: 'Block, destination page, or parent not found' },
          '409': { description: 'Version conflict' },
        },
      },
    },
    '/pages/{pageId}/blocks/trash': {
      get: {
        tags: ['Blocks'],
        summary: 'List soft-deleted root blocks within the 7-day restore window',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'pageId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: {
          '200': { description: 'List of restorable deleted blocks' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '404': { description: 'Page not found' },
        },
      },
    },
    '/blocks/{id}/restore': {
      post: {
        tags: ['Blocks'],
        summary: 'Restore a soft-deleted block (and its subtree deleted together) within 7 days (requires version)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['version'],
                properties: {
                  version: { type: 'integer', minimum: 1 },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Block restored to original position (or collision-safe adjacent slot)' },
          '400': { description: 'Block not deleted, not a delete root, missing version, or max depth exceeded' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '404': { description: 'Block not found' },
          '409': { description: 'Version conflict or original parent toggle unavailable' },
          '410': { description: 'Restore window of 7 days has expired' },
        },
      },
    },
    '/blocks/{id}/revisions': {
      get: {
        tags: ['Blocks'],
        summary: 'List paginated revision history of a block (includes soft-deleted blocks; redacts unauthorized cross-page source history)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1, minimum: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20, minimum: 1, maximum: 100 } },
        ],
        responses: {
          '200': { description: 'Paginated block revision history' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden' },
          '404': { description: 'Block not found' },
        },
      },
    },
    '/uploads/images': {
      post: {
        tags: ['Uploads'],
        summary: 'Upload JPG/PNG/WebP image (<= 5 MB) to Cloudinary after MIME and magic-byte verification',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['file', 'pageId'],
                properties: {
                  file: { type: 'string', format: 'binary' },
                  pageId: { type: 'string', format: 'uuid' },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Image uploaded and asset metadata recorded' },
          '400': { description: 'Invalid file type, spoofed signature, or missing pageId' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden (page edit permission required)' },
          '413': { description: 'File exceeds 5 MB limit' },
          '503': { description: 'Cloudinary credentials not configured' },
        },
      },
    },
    '/search': {
      get: {
        tags: ['Search'],
        summary: 'Permission-based search across all 6 block types (excludes deleted blocks and blocks under deleted parents)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'q', in: 'query', required: true, schema: { type: 'string', minLength: 1, maxLength: 100 }, example: 'architecture' },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1, minimum: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20, minimum: 1, maximum: 50 } },
          { name: 'pageId', in: 'query', schema: { type: 'string', format: 'uuid' }, description: 'Optional page filter (enforces page permission)' },
        ],
        responses: {
          '200': {
            description: 'Paginated search matches with pageId, pageTitle, blockId, blockType, and preview',
          },
          '400': { description: 'Missing or invalid query parameters' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden when pageId filter targets an unauthorized page' },
          '404': { description: 'Page not found when pageId filter does not exist' },
        },
      },
    },
    '/pages/{pageId}/events': {
      get: {
        tags: ['Realtime (SSE)'],
        summary: 'Subscribe to Server-Sent Events for real-time page and block updates (Authorization header required; query token forbidden)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'pageId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': {
            description: 'text/event-stream emitting connected, page:updated, block:created/updated/moved/moved_in/moved_out/deleted/restored, access_revoked, session_expired',
          },
          '400': { description: 'Invalid pageId or token passed in query string' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden (VIEWER+ or SUPER_ADMIN required)' },
          '404': { description: 'Page not found' },
        },
      },
    },
  },
};
