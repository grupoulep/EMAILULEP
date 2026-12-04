import express from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import type { ClientStatus, ClientUser, EmailTemplate, Folder } from './src/types.ts';
import { db } from './server/database.ts';
import { dispatchEngine } from './server/dispatchEngine.ts';
import { sendEmailViaGmailApi } from './server/gmailSender.ts';

function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

const PORT = 3000;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // SSE stream for live 5-second queue & internal audit updates
  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const sendState = () => {
      res.write(`data: ${JSON.stringify(db.getState())}\n\n`);
    };

    sendState();
    dispatchEngine.on('state', sendState);

    const keepAlive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      dispatchEngine.off('state', sendState);
    });
  });

  // Full database state snapshot
  app.get('/api/state', (_req, res) => {
    res.json(db.getState());
  });

  // --- USERS CRUD & EXCEL BULK IMPORT ---
  app.post('/api/users', (req, res) => {
    const state = db.getState();
    const body = req.body as Partial<ClientUser> & { folderId?: string | null };
    const now = new Date().toISOString();

    const validFolderIds = new Set(state.folders.map((f) => f.id));
    const rawFolderIds = Array.isArray(body.folderIds)
      ? body.folderIds
      : body.folderId
        ? [body.folderId]
        : [];
    const normalizedFolderIds = Array.from(
      new Set(rawFolderIds.filter((id) => validFolderIds.has(String(id)))),
    );

    const newUser: ClientUser = {
      id: db.nextId(
        'USR',
        state.users.map((u) => u.id),
      ),
      fullName: String(body.fullName ?? '').trim(),
      email: String(body.email ?? '').trim(),
      company: String(body.company ?? '').trim(),
      phone: String(body.phone ?? '').trim(),
      role: String(body.role ?? '').trim(),
      department: String(body.department ?? '').trim(),
      city: String(body.city ?? '').trim(),
      country: String(body.country ?? '').trim(),
      address: String(body.address ?? '').trim(),
      documentId: String(body.documentId ?? '').trim(),
      customField1: String(body.customField1 ?? '').trim(),
      customField2: String(body.customField2 ?? '').trim(),
      customField3: String(body.customField3 ?? '').trim(),
      folderIds: normalizedFolderIds,
      status: (['activo', 'pendiente', 'inactivo'].includes(
        String(body.status),
      )
        ? body.status
        : 'activo') as ClientStatus,
      notes: String(body.notes ?? '').trim(),
      createdAt: now,
      updatedAt: now,
    };

    state.users.push(newUser);
    db.save();
    dispatchEngine.emitState();
    res.status(201).json(newUser);
  });

  app.put('/api/users/:id', (req, res) => {
    const state = db.getState();
    const user = state.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }

    const body = req.body as Partial<ClientUser> & { folderId?: string | null };
    if (body.fullName !== undefined) user.fullName = String(body.fullName);
    if (body.email !== undefined) user.email = String(body.email).trim();
    if (body.company !== undefined) user.company = String(body.company);
    if (body.phone !== undefined) user.phone = String(body.phone);
    if (body.role !== undefined) user.role = String(body.role);
    if (body.department !== undefined) user.department = String(body.department);
    if (body.city !== undefined) user.city = String(body.city);
    if (body.country !== undefined) user.country = String(body.country);
    if (body.address !== undefined) user.address = String(body.address);
    if (body.documentId !== undefined) user.documentId = String(body.documentId);
    if (body.customField1 !== undefined) user.customField1 = String(body.customField1);
    if (body.customField2 !== undefined) user.customField2 = String(body.customField2);
    if (body.customField3 !== undefined) user.customField3 = String(body.customField3);
    if (Array.isArray(body.folderIds)) {
      const validFolderIds = new Set(state.folders.map((f) => f.id));
      user.folderIds = Array.from(
        new Set(body.folderIds.filter((id) => validFolderIds.has(String(id)))),
      );
    } else if (body.folderId !== undefined) {
      user.folderIds = body.folderId ? [body.folderId] : [];
    }
    if (
      body.status !== undefined &&
      ['activo', 'pendiente', 'inactivo'].includes(body.status)
    ) {
      user.status = body.status;
    }
    if (body.notes !== undefined) user.notes = String(body.notes);
    user.updatedAt = new Date().toISOString();

    db.save();
    dispatchEngine.emitState();
    res.json(user);
  });

  app.delete('/api/users/:id', (req, res) => {
    const state = db.getState();
    const before = state.users.length;
    state.users = state.users.filter((u) => u.id !== req.params.id);
    if (state.users.length === before) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    db.save();
    dispatchEngine.emitState();
    res.json({ deleted: true });
  });

  app.post('/api/users/bulk-import', (req, res) => {
    const state = db.getState();
    const { rows, folderIds } = req.body as {
      rows: Array<Partial<ClientUser> & { folderId?: string | null }>;
      folderIds?: string[] | null;
    };

    if (!Array.isArray(rows) || rows.length === 0) {
      res.status(400).json({ error: 'No se recibieron registros para importar.' });
      return;
    }

    const resolveTokensToFolderIds = (tokens: string[]): string[] => {
      const resolved: string[] = [];
      for (const rawToken of tokens) {
        const token = rawToken.trim();
        if (!token) continue;
        const byId = state.folders.find((f) => f.id === token);
        const byName = state.folders.find(
          (f) => f.name.toLowerCase() === token.toLowerCase(),
        );
        const matchId = byId?.id ?? byName?.id;
        if (matchId && !resolved.includes(matchId)) {
          resolved.push(matchId);
        }
      }
      return resolved;
    };

    const overrideFolderIds = Array.isArray(folderIds)
      ? resolveTokensToFolderIds(folderIds)
      : null;

    const now = new Date().toISOString();
    const created: ClientUser[] = [];

    for (const row of rows) {
      const fullName = String(row.fullName ?? '').trim();
      const email = String(row.email ?? '').trim();
      if (!fullName && !email) continue;

      let resolvedFolders: string[] = [];
      if (overrideFolderIds !== null) {
        resolvedFolders = [...overrideFolderIds];
      } else if (Array.isArray(row.folderIds) && row.folderIds.length > 0) {
        resolvedFolders = resolveTokensToFolderIds(row.folderIds);
      } else if (row.folderId) {
        resolvedFolders = resolveTokensToFolderIds(
          String(row.folderId).split(/[,;]/),
        );
      }

      const nextUser: ClientUser = {
        id: db.nextId(
          'USR',
          state.users.map((u) => u.id),
        ),
        fullName: fullName || 'Sin nombre',
        email,
        company: String(row.company ?? '').trim(),
        phone: String(row.phone ?? '').trim(),
        role: String(row.role ?? '').trim(),
        department: String(row.department ?? '').trim(),
        city: String(row.city ?? '').trim(),
        country: String(row.country ?? '').trim(),
        address: String(row.address ?? '').trim(),
        documentId: String(row.documentId ?? '').trim(),
        customField1: String(row.customField1 ?? '').trim(),
        customField2: String(row.customField2 ?? '').trim(),
        customField3: String(row.customField3 ?? '').trim(),
        folderIds: resolvedFolders,
        status: (['activo', 'pendiente', 'inactivo'].includes(
          String(row.status).toLowerCase(),
        )
          ? String(row.status).toLowerCase()
          : 'activo') as ClientStatus,
        notes: String(row.notes ?? '').trim(),
        createdAt: now,
        updatedAt: now,
      };
      state.users.push(nextUser);
      created.push(nextUser);
    }

    db.save();
    dispatchEngine.emitState();
    res.status(201).json({ importedCount: created.length, users: created });
  });

  app.post('/api/users/assign-folder', (req, res) => {
    const state = db.getState();
    const { userIds, folderIds, mode = 'replace' } = req.body as {
      userIds: string[];
      folderIds: string[];
      mode?: 'replace' | 'add';
    };
    if (!Array.isArray(userIds) || userIds.length === 0) {
      res.status(400).json({ error: 'Debes seleccionar al menos un usuario.' });
      return;
    }

    const validFolderIds = new Set(state.folders.map((f) => f.id));
    const cleanTargetIds = Array.isArray(folderIds)
      ? Array.from(
          new Set(folderIds.filter((id) => validFolderIds.has(String(id)))),
        )
      : [];

    const now = new Date().toISOString();
    let updated = 0;
    for (const user of state.users) {
      if (userIds.includes(user.id)) {
        if (mode === 'add') {
          user.folderIds = Array.from(
            new Set([...user.folderIds, ...cleanTargetIds]),
          );
        } else {
          user.folderIds = [...cleanTargetIds];
        }
        user.updatedAt = now;
        updated += 1;
      }
    }

    db.save();
    dispatchEngine.emitState();
    res.json({ updated });
  });

  app.post('/api/users/bulk-delete', (req, res) => {
    const state = db.getState();
    const { userIds } = req.body as { userIds: string[] };
    if (!Array.isArray(userIds) || userIds.length === 0) {
      res.status(400).json({ error: 'Debes seleccionar al menos un usuario.' });
      return;
    }
    const idSet = new Set(userIds);
    const before = state.users.length;
    state.users = state.users.filter((u) => !idSet.has(u.id));
    db.save();
    dispatchEngine.emitState();
    res.json({ deletedCount: before - state.users.length });
  });

  // --- FOLDERS CRUD ---
  app.post('/api/folders', (req, res) => {
    const state = db.getState();
    const body = req.body as Partial<Folder>;
    const name = String(body.name ?? '').trim();
    if (!name) {
      res.status(400).json({ error: 'El nombre de la carpeta es obligatorio.' });
      return;
    }

    const now = new Date().toISOString();
    const folder: Folder = {
      id: db.nextId(
        'CAR',
        state.folders.map((f) => f.id),
      ),
      name,
      description: String(body.description ?? '').trim(),
      parentId: body.parentId || null,
      accentColor: String(body.accentColor || '#1D4ED8'),
      createdAt: now,
      updatedAt: now,
    };
    state.folders.push(folder);
    db.save();
    dispatchEngine.emitState();
    res.status(201).json(folder);
  });

  app.put('/api/folders/:id', (req, res) => {
    const state = db.getState();
    const folder = state.folders.find((f) => f.id === req.params.id);
    if (!folder) {
      res.status(404).json({ error: 'Carpeta no encontrada.' });
      return;
    }
    const body = req.body as Partial<Folder>;
    if (body.name !== undefined && String(body.name).trim()) {
      folder.name = String(body.name).trim();
    }
    if (body.description !== undefined) {
      folder.description = String(body.description).trim();
    }
    if (body.parentId !== undefined) {
      // Prevent circular nesting
      folder.parentId = body.parentId === folder.id ? null : body.parentId || null;
    }
    if (body.accentColor !== undefined) {
      folder.accentColor = String(body.accentColor);
    }
    folder.updatedAt = new Date().toISOString();
    db.save();
    dispatchEngine.emitState();
    res.json(folder);
  });

  app.delete('/api/folders/:id', (req, res) => {
    const state = db.getState();
    const targetId = req.params.id;
    const exists = state.folders.some((f) => f.id === targetId);
    if (!exists) {
      res.status(404).json({ error: 'Carpeta no encontrada.' });
      return;
    }

    state.folders = state.folders.filter((f) => f.id !== targetId);
    // Re-parent subfolders and detach users safely
    for (const f of state.folders) {
      if (f.parentId === targetId) f.parentId = null;
    }
    for (const u of state.users) {
      if (u.folderIds.includes(targetId)) {
        u.folderIds = u.folderIds.filter((id) => id !== targetId);
      }
    }

    db.save();
    dispatchEngine.emitState();
    res.json({ deleted: true });
  });

  // --- TEMPLATES CRUD (dedicated strictly to Plantillas module) ---
  app.post('/api/templates', (req, res) => {
    const state = db.getState();
    const body = req.body as Partial<EmailTemplate>;
    const name = String(body.name ?? '').trim();
    const subject = String(body.subject ?? '').trim();
    const content = String(body.body ?? '').trim();

    if (!name) {
      res.status(400).json({ error: 'Debes asignar un nombre a la plantilla.' });
      return;
    }
    if (!subject) {
      res.status(400).json({ error: 'El asunto del correo es obligatorio.' });
      return;
    }

    const now = new Date().toISOString();
    const template: EmailTemplate = {
      id: db.nextId(
        'PLT',
        state.templates.map((t) => t.id),
      ),
      name,
      subject,
      body: content,
      createdAt: now,
      updatedAt: now,
    };

    state.templates.push(template);
    db.save();
    dispatchEngine.emitState();
    res.status(201).json(template);
  });

  app.put('/api/templates/:id', (req, res) => {
    const state = db.getState();
    const template = state.templates.find((t) => t.id === req.params.id);
    if (!template) {
      res.status(404).json({ error: 'Plantilla no encontrada.' });
      return;
    }

    const body = req.body as Partial<EmailTemplate>;
    if (body.name !== undefined && String(body.name).trim()) {
      template.name = String(body.name).trim();
    }
    if (body.subject !== undefined) {
      template.subject = String(body.subject).trim();
    }
    if (body.body !== undefined) {
      template.body = String(body.body);
    }
    template.updatedAt = new Date().toISOString();

    db.save();
    dispatchEngine.emitState();
    res.json(template);
  });

  app.delete('/api/templates/:id', (req, res) => {
    const state = db.getState();
    const before = state.templates.length;
    state.templates = state.templates.filter((t) => t.id !== req.params.id);
    if (state.templates.length === before) {
      res.status(404).json({ error: 'Plantilla no encontrada.' });
      return;
    }
    db.save();
    dispatchEngine.emitState();
    res.json({ deleted: true });
  });

  // --- DISPATCH ENGINE ROUTES (5-second queue + internal audit + Gmail delivery) ---
  app.post('/api/dispatch/start', (req, res) => {
    try {
      const accessToken = extractBearerToken(req.headers.authorization);
      if (!accessToken) {
        res.status(401).json({
          error:
            'Conecta tu cuenta de Google Gmail en el bloque Conexión antes de enviar correos.',
        });
        return;
      }

      const {
        userIds = [],
        folderIds = [],
        templateId,
        includeSubfolders = true,
        senderEmail = null,
        users,
        folders,
        template,
      } = req.body as {
        userIds?: string[];
        folderIds?: string[];
        templateId: string;
        includeSubfolders?: boolean;
        senderEmail?: string | null;
        users?: ClientUser[];
        folders?: Folder[];
        template?: EmailTemplate | null;
      };

      const result = dispatchEngine.startCampaign({
        userIds,
        folderIds,
        templateId,
        includeSubfolders,
        accessToken,
        senderEmail,
        users,
        folders,
        template,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : 'No se pudo iniciar el envío.',
      });
    }
  });

  app.post('/api/dispatch/retry', (req, res) => {
    try {
      const accessToken = extractBearerToken(req.headers.authorization);
      if (!accessToken) {
        res.status(401).json({
          error:
            'Conecta tu cuenta de Google Gmail en el bloque Conexión antes de reenviar.',
        });
        return;
      }
      const {
        jobIds,
        senderEmail = null,
        users,
        folders,
        templates,
      } = req.body as {
        jobIds?: string[];
        senderEmail?: string | null;
        users?: ClientUser[];
        folders?: Folder[];
        templates?: EmailTemplate[];
      };
      const result = dispatchEngine.retryJobs(jobIds, accessToken, senderEmail, {
        users,
        folders,
        templates,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : 'No se pudo reintentar el envío.',
      });
    }
  });

  app.post('/api/dispatch/pause', (_req, res) => {
    dispatchEngine.pause();
    res.json({ ok: true });
  });

  app.post('/api/dispatch/resume', (req, res) => {
    try {
      const accessToken = extractBearerToken(req.headers.authorization);
      if (!accessToken) {
        res.status(401).json({
          error:
            'Conecta tu cuenta de Google Gmail en el bloque Conexión para reanudar.',
        });
        return;
      }
      const { senderEmail = null } = (req.body ?? {}) as {
        senderEmail?: string | null;
      };
      dispatchEngine.resume(accessToken, senderEmail);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : 'No se pudo reanudar la cola.',
      });
    }
  });

  app.post('/api/dispatch/cancel', (_req, res) => {
    dispatchEngine.cancelPending();
    res.json({ ok: true });
  });

  app.post('/api/dispatch/disconnect', (_req, res) => {
    dispatchEngine.clearSessionAuth();
    res.json({ ok: true });
  });

  app.post('/api/gmail/test-send', async (req, res) => {
    const accessToken = extractBearerToken(req.headers.authorization);
    if (!accessToken) {
      res.status(401).json({
        error: 'Conecta tu cuenta de Google Gmail antes de enviar una prueba.',
      });
      return;
    }

    const { to, subject, body, senderEmail = null } = (req.body ?? {}) as {
      to?: string;
      subject?: string;
      body?: string;
      senderEmail?: string | null;
    };

    const recipient = String(to ?? '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(recipient)) {
      res.status(400).json({
        error: 'Ingresa un correo electrónico de destino válido.',
      });
      return;
    }

    const result = await sendEmailViaGmailApi({
      accessToken,
      to: recipient,
      subject: String(subject ?? '').trim() || 'Prueba de conexión de correo',
      body:
        String(body ?? '').trim() ||
        'Correo de verificación enviado correctamente desde la cuenta conectada.',
      fromEmail: senderEmail,
    });

    if (!result.ok) {
      res.status(result.httpStatus === 401 ? 401 : 400).json({
        error: result.errorMessage || 'No se pudo enviar el correo de prueba.',
      });
      return;
    }

    res.json({ ok: true, messageId: result.messageId ?? 'OK' });
  });

  app.post('/api/dispatch/confirm-transit', (req, res) => {
    const { jobId, outcome } = req.body as {
      jobId: string;
      outcome?: 'entregado' | 'error';
    };
    const updated = dispatchEngine.confirmInTransitJob(
      jobId,
      outcome === 'error' ? 'error' : 'entregado',
    );
    if (!updated) {
      res.status(404).json({ error: 'Envío en tránsito no encontrado.' });
      return;
    }
    res.json(updated);
  });

  app.get('/api/audit', (_req, res) => {
    res.json(db.getState().auditLogs);
  });

  // Vite integration in dev vs static dist in prod
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
