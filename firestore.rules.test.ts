/**
 * Phase 0 Payload-First Security TDD Spec
 * Verifies the "Dirty Dozen" adversarial payloads against firestore.rules.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  collection: 'folders' | 'contacts' | 'templates' | 'auditLogs';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email_verified: boolean } | null;
  docId?: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on Create',
    collection: 'contacts',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    docId: 'USR-0001',
    payload: {
      id: 'USR-0001',
      ownerId: 'userB',
      fullName: 'Victim',
      email: 'v@example.com',
      company: 'Acme',
      phone: '',
      role: '',
      folderIds: [],
      status: 'activo',
      notes: '',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Shadow / Ghost Field Injection',
    collection: 'folders',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    docId: 'CAR-001',
    payload: {
      id: 'CAR-001',
      ownerId: 'userA',
      name: 'Clientes',
      description: '',
      parentId: null,
      accentColor: '#1D4ED8',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified Email Write',
    collection: 'templates',
    operation: 'create',
    auth: { uid: 'userA', email_verified: false },
    docId: 'PLT-001',
    payload: {
      id: 'PLT-001',
      ownerId: 'userA',
      name: 'Bienvenida',
      subject: 'Hola',
      body: 'Mensaje',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-Tenant PII Read',
    collection: 'contacts',
    operation: 'get',
    auth: { uid: 'userB', email_verified: true },
    docId: 'USR-0001',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unfiltered List Scrape',
    collection: 'contacts',
    operation: 'list',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'ID Poisoning (>128 chars or illegal chars)',
    collection: 'folders',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    docId: 'bad$id/../../../x'.repeat(12),
    payload: {
      id: 'bad$id',
      ownerId: 'userA',
      name: 'X',
      description: '',
      parentId: null,
      accentColor: '#1D4ED8',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client Timestamp Forgery',
    collection: 'templates',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    docId: 'PLT-002',
    payload: {
      id: 'PLT-002',
      ownerId: 'userA',
      name: 'Forged',
      subject: 'Subj',
      body: 'Body',
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Immortal Field Mutation (ownerId / createdAt)',
    collection: 'contacts',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    docId: 'USR-0001',
    payload: {
      ownerId: 'userB',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Value Poisoning on Update (Invalid status / oversized string)',
    collection: 'contacts',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    docId: 'USR-0001',
    payload: {
      status: 'superadmin',
      fullName: 'A'.repeat(2000),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Array Overflow / Invalid Element Type in folderIds',
    collection: 'contacts',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    docId: 'USR-0001',
    payload: {
      folderIds: [12345],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Orphaned or Cross-Owner Parent Folder Reference',
    collection: 'folders',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    docId: 'CAR-009',
    payload: {
      id: 'CAR-009',
      ownerId: 'userA',
      name: 'Sub',
      description: '',
      parentId: 'CAR-NONEXISTENT',
      accentColor: '#1D4ED8',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Audit Log Tampering (Update / Delete)',
    collection: 'auditLogs',
    operation: 'delete',
    auth: { uid: 'userA', email_verified: true },
    docId: 'AUD-00001',
    expected: 'PERMISSION_DENIED',
  },
];
