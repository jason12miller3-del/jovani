import express, { type Request, type Response } from 'express';
import {
  hashPassword,
  requireAuth,
  requireRole,
  signJwt,
  verifyPassword,
  type AuthRequest,
  type UserRole,
} from './auth.ts';
import { db } from './db.ts';
import { persistValidatedImage, uploadMiddleware } from './upload.ts';
import { pushToAdmins, pushToUser } from './ws.ts';

export const apiRouter = express.Router();

interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  phone: string;
  company: string;
  location: string;
  bio: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

function safeUser(row: UserRow) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    phone: row.phone,
    company: row.company,
    location: row.location,
    bio: row.bio,
    is_active: Boolean(row.is_active),
    created_at: row.created_at,
  };
}

function getPrimaryAdminId(): number {
  const admin = db
    .prepare(`SELECT id FROM users WHERE role = 'ADMIN' AND is_active = 1 ORDER BY id ASC LIMIT 1`)
    .get() as { id: number } | undefined;
  if (!admin) {
    throw new Error('No active brokerage administrator configured');
  }
  return admin.id;
}

function createNotification(
  userId: number,
  title: string,
  body: string,
  type: string,
  linkTab = ''
): void {
  const res = db
    .prepare(
      `INSERT INTO notifications (user_id, title, body, type, link_tab, is_read)
       VALUES (?, ?, ?, ?, ?, 0)`
    )
    .run(userId, title, body, type, linkTab);
  const notif = db
    .prepare(`SELECT * FROM notifications WHERE id = ?`)
    .get(Number(res.lastInsertRowid)) as Record<string, unknown>;
  pushToUser(userId, { type: 'notification:new', notification: notif });
}

function logActivity(actorId: number | null, action: string, summary: string): void {
  db.prepare(
    `INSERT INTO activity_logs (actor_id, action, summary) VALUES (?, ?, ?)`
  ).run(actorId, action, summary);
}

function getProductImages(productId: number) {
  return db
    .prepare(
      `SELECT id, image_url, is_primary, sort_order
       FROM product_images
       WHERE product_id = ?
       ORDER BY is_primary DESC, sort_order ASC, id ASC`
    )
    .all(productId) as Array<{
    id: number;
    image_url: string;
    is_primary: number;
    sort_order: number;
  }>;
}

function isSafeImageUrl(url: string): boolean {
  const trimmed = url.trim();
  return (
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://')
  );
}

// ---------------------------------------------------------------------------
// 1. Authentication & Profile Routes
// ---------------------------------------------------------------------------

apiRouter.get('/auth/status', (_req: Request, res: Response) => {
  const admin = db
    .prepare(`SELECT email, password_hash FROM users WHERE role = 'ADMIN' ORDER BY id ASC LIMIT 1`)
    .get() as { email: string; password_hash: string } | undefined;
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  const adminClaimRequired = Boolean(
    !envPasscode && (!admin || admin.password_hash === 'UNCLAIMED')
  );
  res.json({
    adminClaimRequired,
    adminEmailHint: admin?.email || 'broker@mercervale.com',
  });
});

apiRouter.post('/auth/admin-claim', (req: Request, res: Response) => {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode) {
    res.status(403).json({ error: 'Admin account is managed by environment passcode.' });
    return;
  }

  const { name, email, password } = req.body as {
    name?: string;
    email?: string;
    password?: string;
  };

  if (!password || password.length < 8) {
    res.status(400).json({ error: 'Admin password must be at least 8 characters.' });
    return;
  }

  const existingAdmin = db
    .prepare(`SELECT * FROM users WHERE role = 'ADMIN' ORDER BY id ASC LIMIT 1`)
    .get() as UserRow | undefined;

  if (existingAdmin && existingAdmin.password_hash !== 'UNCLAIMED') {
    res.status(403).json({
      error: 'Principal Broker Admin account has already been claimed. Please sign in.',
    });
    return;
  }

  const cleanEmail = (email || existingAdmin?.email || 'broker@mercervale.com')
    .trim()
    .toLowerCase();
  const cleanName = (name || existingAdmin?.name || 'Arthur Mercer').trim();
  const hashed = hashPassword(password);

  let adminRow: UserRow;
  if (existingAdmin) {
    db.prepare(
      `UPDATE users SET name = ?, email = ?, password_hash = ?, updated_at = datetime('now')
       WHERE id = ? AND password_hash = 'UNCLAIMED'`
    ).run(cleanName, cleanEmail, hashed, existingAdmin.id);
    adminRow = db
      .prepare(`SELECT * FROM users WHERE id = ?`)
      .get(existingAdmin.id) as unknown as UserRow;
  } else {
    const insertRes = db
      .prepare(
        `INSERT INTO users (name, email, password_hash, role, company, location)
         VALUES (?, ?, ?, 'ADMIN', 'Mercer & Vale Brokerage', 'London · Mayfair')`
      )
      .run(cleanName, cleanEmail, hashed);
    adminRow = db
      .prepare(`SELECT * FROM users WHERE id = ?`)
      .get(Number(insertRes.lastInsertRowid)) as unknown as UserRow;
  }

  const token = signJwt({
    id: adminRow.id,
    email: adminRow.email,
    name: adminRow.name,
    role: adminRow.role,
  });

  logActivity(adminRow.id, 'ADMIN_CLAIMED', `${adminRow.name} claimed Principal Broker access.`);
  res.status(201).json({ token, user: safeUser(adminRow) });
});

apiRouter.post('/auth/register', (req: Request, res: Response) => {
  const { name, email, password, role, phone, company, location } = req.body as {
    name?: string;
    email?: string;
    password?: string;
    role?: string;
    phone?: string;
    company?: string;
    location?: string;
  };

  if (!name || name.trim().length < 2) {
    res.status(400).json({ error: 'Full name is required (at least 2 characters).' });
    return;
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    res.status(400).json({ error: 'A valid email address is required.' });
    return;
  }
  if (!password || password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters.' });
    return;
  }
  if (role === 'ADMIN') {
    res.status(403).json({
      error: 'Administrator accounts cannot be self-registered.',
    });
    return;
  }
  if (role !== 'SELLER' && role !== 'BUYER') {
    res.status(400).json({ error: 'Role must be SELLER or BUYER.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const existing = db
    .prepare(`SELECT id FROM users WHERE email = ?`)
    .get(normalizedEmail) as { id: number } | undefined;
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const passwordHash = hashPassword(password);
  const insertRes = db
    .prepare(
      `INSERT INTO users (name, email, password_hash, role, phone, company, location)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      name.trim(),
      normalizedEmail,
      passwordHash,
      role,
      (phone || '').trim(),
      (company || '').trim(),
      (location || '').trim()
    );

  const userId = Number(insertRes.lastInsertRowid);
  const userRow = db
    .prepare(`SELECT * FROM users WHERE id = ?`)
    .get(userId) as unknown as UserRow;

  const token = signJwt({
    id: userRow.id,
    email: userRow.email,
    name: userRow.name,
    role: userRow.role,
  });

  createNotification(
    userRow.id,
    'Welcome to Mercer & Vale Brokerage',
    role === 'SELLER'
      ? 'Your consignor account is active. Submit asset details or message our Principal Broker directly.'
      : 'Your private buyer account is active. Save listings to your wishlist or submit acquisition inquiries through our broker desk.',
    'INFO',
    'overview'
  );

  logActivity(
    userRow.id,
    'USER_REGISTERED',
    `New ${role.toLowerCase()} account registered: ${userRow.name}.`
  );

  res.status(201).json({ token, user: safeUser(userRow) });
});

apiRouter.post('/auth/login', (req: Request, res: Response) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const userRow = db
    .prepare(`SELECT * FROM users WHERE email = ?`)
    .get(normalizedEmail) as UserRow | undefined;

  if (!userRow) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  if (!userRow.is_active) {
    res.status(403).json({ error: 'This account has been suspended by the broker.' });
    return;
  }

  let valid = false;
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (userRow.role === 'ADMIN' && envPasscode && password === envPasscode) {
    valid = true;
  } else {
    valid = verifyPassword(password, userRow.password_hash);
  }

  if (!valid) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = signJwt({
    id: userRow.id,
    email: userRow.email,
    name: userRow.name,
    role: userRow.role,
  });

  res.json({ token, user: safeUser(userRow) });
});

apiRouter.get('/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
  const userRow = db
    .prepare(`SELECT * FROM users WHERE id = ?`)
    .get(req.user!.sub) as UserRow | undefined;
  if (!userRow || !userRow.is_active) {
    res.status(404).json({ error: 'User account not found' });
    return;
  }
  res.json({ user: safeUser(userRow) });
});

apiRouter.patch('/auth/profile', requireAuth, (req: AuthRequest, res: Response) => {
  const { name, phone, company, location, bio, newPassword } = req.body as {
    name?: string;
    phone?: string;
    company?: string;
    location?: string;
    bio?: string;
    newPassword?: string;
  };

  const current = db
    .prepare(`SELECT * FROM users WHERE id = ?`)
    .get(req.user!.sub) as UserRow | undefined;
  if (!current) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  let nextHash = current.password_hash;
  if (newPassword && newPassword.trim().length > 0) {
    if (newPassword.trim().length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    nextHash = hashPassword(newPassword.trim());
  }

  db.prepare(
    `UPDATE users
     SET name = ?, phone = ?, company = ?, location = ?, bio = ?, password_hash = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    name?.trim() || current.name,
    phone !== undefined ? phone.trim() : current.phone,
    company !== undefined ? company.trim() : current.company,
    location !== undefined ? location.trim() : current.location,
    bio !== undefined ? bio.trim() : current.bio,
    nextHash,
    current.id
  );

  const updated = db
    .prepare(`SELECT * FROM users WHERE id = ?`)
    .get(current.id) as unknown as UserRow;
  res.json({ user: safeUser(updated) });
});

// ---------------------------------------------------------------------------
// 2. Public Marketplace Routes (Strictly NO seller contact info exposed)
// ---------------------------------------------------------------------------

apiRouter.get('/marketplace/categories', (_req: Request, res: Response) => {
  const rows = db
    .prepare(
      `SELECT category, COUNT(*) AS count
       FROM products
       WHERE is_published = 1
       GROUP BY category
       ORDER BY count DESC, category ASC`
    )
    .all() as Array<{ category: string; count: number }>;
  res.json({ categories: rows });
});

apiRouter.get('/marketplace/products', (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const availability =
    typeof req.query.availability === 'string' ? req.query.availability.trim() : '';
  const minPrice = req.query.minPrice ? Number(req.query.minPrice) : null;
  const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : null;
  const featured = req.query.featured === 'true';
  const sort = typeof req.query.sort === 'string' ? req.query.sort : 'newest';

  const where: string[] = ['p.is_published = 1'];
  const params: Array<string | number> = [];

  if (q) {
    where.push(
      `(p.title LIKE ? OR p.short_description LIKE ? OR p.description LIKE ? OR p.category LIKE ?)`
    );
    const pattern = `%${q}%`;
    params.push(pattern, pattern, pattern, pattern);
  }
  if (category && category !== 'ALL') {
    where.push(`p.category = ?`);
    params.push(category);
  }
  if (availability && availability !== 'ALL') {
    where.push(`p.availability = ?`);
    params.push(availability);
  }
  if (minPrice !== null && !Number.isNaN(minPrice)) {
    where.push(`p.price >= ?`);
    params.push(minPrice);
  }
  if (maxPrice !== null && !Number.isNaN(maxPrice)) {
    where.push(`p.price <= ?`);
    params.push(maxPrice);
  }
  if (featured) {
    where.push(`p.is_featured = 1`);
  }

  let orderBy = 'p.created_at DESC, p.id DESC';
  if (sort === 'price_asc') orderBy = 'p.price ASC';
  else if (sort === 'price_desc') orderBy = 'p.price DESC';

  // Explicitly omit seller_id & seller metadata so buyers/public NEVER access seller info
  const products = db
    .prepare(
      `SELECT p.id, p.title, p.short_description, p.description, p.category,
              p.price, p.condition_grade, p.provenance_notes, p.availability,
              p.is_featured, p.created_at, p.updated_at,
              u.name AS broker_name, u.company AS broker_company
       FROM products p
       JOIN users u ON u.id = p.admin_id
       WHERE ${where.join(' AND ')}
       ORDER BY ${orderBy}`
    )
    .all(...params) as Array<Record<string, unknown>>;

  const enriched = products.map((item) => ({
    ...item,
    images: getProductImages(Number(item.id)),
  }));

  res.json({ products: enriched });
});

apiRouter.get('/marketplace/products/:id', (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid product ID' });
    return;
  }

  const product = db
    .prepare(
      `SELECT p.id, p.title, p.short_description, p.description, p.category,
              p.price, p.condition_grade, p.provenance_notes, p.availability,
              p.is_featured, p.created_at, p.updated_at,
              u.name AS broker_name, u.company AS broker_company, u.location AS broker_location
       FROM products p
       JOIN users u ON u.id = p.admin_id
       WHERE p.id = ? AND p.is_published = 1`
    )
    .get(id) as Record<string, unknown> | undefined;

  if (!product) {
    res.status(404).json({ error: 'Published product not found' });
    return;
  }

  res.json({
    product: {
      ...product,
      images: getProductImages(id),
    },
  });
});

// ---------------------------------------------------------------------------
// 3. Validated Image Upload Endpoint
// ---------------------------------------------------------------------------

apiRouter.post(
  '/uploads',
  requireAuth,
  (req: AuthRequest, res: Response) => {
    uploadMiddleware.array('images', 6)(req, res, (err: unknown) => {
      if (err) {
        const message = err instanceof Error ? err.message : 'Upload failed';
        res.status(400).json({ error: message });
        return;
      }

      const files = req.files as Express.Multer.File[] | undefined;
      if (!files || files.length === 0) {
        res.status(400).json({ error: 'No image files provided' });
        return;
      }

      try {
        const urls = files.map((file) => persistValidatedImage(file.buffer));
        res.status(201).json({ urls });
      } catch (validationErr) {
        const message =
          validationErr instanceof Error ? validationErr.message : 'Invalid image file';
        res.status(400).json({ error: message });
      }
    });
  }
);

// ---------------------------------------------------------------------------
// 4. Conversations & Real-Time Messaging (Strict Admin Intermediary Enforcement)
// ---------------------------------------------------------------------------

apiRouter.get('/conversations', requireAuth, (req: AuthRequest, res: Response) => {
  const user = req.user!;

  let rows: Array<Record<string, unknown>>;
  if (user.role === 'ADMIN') {
    rows = db
      .prepare(
        `SELECT c.*,
                p_user.name AS participant_name,
                p_user.email AS participant_email,
                p_user.company AS participant_company,
                pr.title AS product_title,
                ss.product_name AS submission_title,
                (SELECT body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_message,
                (SELECT created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_message_at,
                (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id != ? AND m.is_read = 0) AS unread_count
         FROM conversations c
         JOIN users p_user ON p_user.id = c.participant_id
         LEFT JOIN products pr ON pr.id = c.product_id
         LEFT JOIN seller_submissions ss ON ss.id = c.submission_id
         ORDER BY COALESCE(last_message_at, c.updated_at) DESC`
      )
      .all(user.sub) as Array<Record<string, unknown>>;
  } else {
    // Sellers and Buyers ONLY see conversations where they are the participant with the Admin
    rows = db
      .prepare(
        `SELECT c.id, c.admin_id, c.participant_id, c.participant_role, c.subject,
                c.product_id,
                CASE WHEN c.participant_role = 'SELLER' THEN c.submission_id ELSE NULL END AS submission_id,
                c.created_at, c.updated_at,
                adm.name AS admin_name,
                adm.company AS admin_company,
                pr.title AS product_title,
                CASE WHEN c.participant_role = 'SELLER' THEN ss.product_name ELSE NULL END AS submission_title,
                (SELECT body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_message,
                (SELECT created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_message_at,
                (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id != ? AND m.is_read = 0) AS unread_count
         FROM conversations c
         JOIN users adm ON adm.id = c.admin_id
         LEFT JOIN products pr ON pr.id = c.product_id
         LEFT JOIN seller_submissions ss ON ss.id = c.submission_id
         WHERE c.participant_id = ? AND c.participant_role = ?
         ORDER BY COALESCE(last_message_at, c.updated_at) DESC`
      )
      .all(user.sub, user.sub, user.role) as Array<Record<string, unknown>>;
  }

  res.json({ conversations: rows });
});

apiRouter.post('/conversations', requireAuth, (req: AuthRequest, res: Response) => {
  const user = req.user!;
  const {
    participantId,
    targetUserId,
    subject,
    productId,
    submissionId,
  } = req.body as {
    participantId?: number;
    targetUserId?: number;
    subject?: string;
    productId?: number | null;
    submissionId?: number | null;
  };

  // Enforce strict anti-bypass rule for Sellers & Buyers
  if (user.role !== 'ADMIN') {
    if (targetUserId && Number(targetUserId) !== getPrimaryAdminId()) {
      res.status(403).json({
        error:
          'Forbidden: Direct buyer-seller messaging is prohibited. All inquiries must be directed to the brokerage administrator.',
      });
      return;
    }

    const adminId = getPrimaryAdminId();
    const cleanSubject = (subject || '').trim() || 'Brokerage Desk Inquiry';
    const cleanProductId = productId ? Number(productId) : null;
    const cleanSubmissionId =
      user.role === 'SELLER' && submissionId ? Number(submissionId) : null;

    if (cleanSubmissionId) {
      const sub = db
        .prepare(`SELECT id FROM seller_submissions WHERE id = ? AND seller_id = ?`)
        .get(cleanSubmissionId, user.sub);
      if (!sub) {
        res.status(403).json({ error: 'You can only reference your own submissions.' });
        return;
      }
    }

    const existing = db
      .prepare(
        `SELECT * FROM conversations
         WHERE admin_id = ? AND participant_id = ? AND participant_role = ?
           AND COALESCE(product_id, 0) = COALESCE(?, 0)
           AND COALESCE(submission_id, 0) = COALESCE(?, 0)
         LIMIT 1`
      )
      .get(
        adminId,
        user.sub,
        user.role,
        cleanProductId,
        cleanSubmissionId
      ) as Record<string, unknown> | undefined;

    if (existing) {
      res.json({ conversation: existing });
      return;
    }

    const insertRes = db
      .prepare(
        `INSERT INTO conversations (admin_id, participant_id, participant_role, subject, submission_id, product_id)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        adminId,
        user.sub,
        user.role,
        cleanSubject,
        cleanSubmissionId,
        cleanProductId
      );

    const created = db
      .prepare(`SELECT * FROM conversations WHERE id = ?`)
      .get(Number(insertRes.lastInsertRowid)) as Record<string, unknown>;
    res.status(201).json({ conversation: created });
    return;
  }

  // ADMIN creating a conversation with a specific SELLER or BUYER
  const targetId = Number(participantId);
  if (!targetId) {
    res.status(400).json({ error: 'participantId is required for broker conversations.' });
    return;
  }
  const targetUser = db
    .prepare(`SELECT id, role, name FROM users WHERE id = ?`)
    .get(targetId) as { id: number; role: UserRole; name: string } | undefined;

  if (!targetUser || targetUser.role === 'ADMIN') {
    res.status(400).json({ error: 'Target participant must be a Seller or Buyer.' });
    return;
  }

  const cleanProductId = productId ? Number(productId) : null;
  const cleanSubmissionId =
    targetUser.role === 'SELLER' && submissionId ? Number(submissionId) : null;

  const existing = db
    .prepare(
      `SELECT * FROM conversations
       WHERE admin_id = ? AND participant_id = ? AND participant_role = ?
         AND COALESCE(product_id, 0) = COALESCE(?, 0)
         AND COALESCE(submission_id, 0) = COALESCE(?, 0)
       LIMIT 1`
    )
    .get(
      user.sub,
      targetUser.id,
      targetUser.role,
      cleanProductId,
      cleanSubmissionId
    ) as Record<string, unknown> | undefined;

  if (existing) {
    res.json({ conversation: existing });
    return;
  }

  const cleanSubject =
    (subject || '').trim() || `Brokerage Desk · ${targetUser.name}`;
  const insertRes = db
    .prepare(
      `INSERT INTO conversations (admin_id, participant_id, participant_role, subject, submission_id, product_id)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      user.sub,
      targetUser.id,
      targetUser.role,
      cleanSubject,
      cleanSubmissionId,
      cleanProductId
    );

  const created = db
    .prepare(`SELECT * FROM conversations WHERE id = ?`)
    .get(Number(insertRes.lastInsertRowid)) as Record<string, unknown>;
  res.status(201).json({ conversation: created });
});

apiRouter.get(
  '/conversations/:id/messages',
  requireAuth,
  (req: AuthRequest, res: Response) => {
    const convId = Number(req.params.id);
    const user = req.user!;
    const conv = db
      .prepare(`SELECT * FROM conversations WHERE id = ?`)
      .get(convId) as
      | {
          id: number;
          admin_id: number;
          participant_id: number;
          participant_role: 'SELLER' | 'BUYER';
        }
      | undefined;

    if (!conv) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }

    const authorized =
      user.role === 'ADMIN' ||
      (conv.participant_id === user.sub && conv.participant_role === user.role);

    if (!authorized) {
      res.status(403).json({
        error: 'Forbidden: You are not permitted to access this conversation.',
      });
      return;
    }

    db.prepare(
      `UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ? AND is_read = 0`
    ).run(convId, user.sub);

    const otherId = user.role === 'ADMIN' ? conv.participant_id : conv.admin_id;
    pushToUser(otherId, {
      type: 'messages:read',
      conversationId: convId,
      readerId: user.sub,
    });

    const messages = db
      .prepare(
        `SELECT m.id, m.conversation_id, m.sender_id, m.body, m.product_id,
                CASE WHEN ? = 'BUYER' THEN NULL ELSE m.submission_id END AS submission_id,
                m.is_read, m.created_at,
                u.name AS sender_name, u.role AS sender_role,
                p.title AS product_title, p.price AS product_price
         FROM messages m
         JOIN users u ON u.id = m.sender_id
         LEFT JOIN products p ON p.id = m.product_id
         WHERE m.conversation_id = ?
         ORDER BY m.id ASC`
      )
      .all(user.role, convId) as Array<Record<string, unknown>>;

    res.json({ messages });
  }
);

apiRouter.post(
  '/conversations/:id/messages',
  requireAuth,
  (req: AuthRequest, res: Response) => {
    const convId = Number(req.params.id);
    const user = req.user!;
    const { body, productId, submissionId } = req.body as {
      body?: string;
      productId?: number | null;
      submissionId?: number | null;
    };

    if (!body || !body.trim()) {
      res.status(400).json({ error: 'Message body cannot be empty.' });
      return;
    }
    if (body.trim().length > 4000) {
      res.status(400).json({ error: 'Message exceeds 4000 characters.' });
      return;
    }

    const conv = db
      .prepare(`SELECT * FROM conversations WHERE id = ?`)
      .get(convId) as
      | {
          id: number;
          admin_id: number;
          participant_id: number;
          participant_role: 'SELLER' | 'BUYER';
        }
      | undefined;

    if (!conv) {
      res.status(404).json({ error: 'Conversation not found' });
      return;
    }

    const authorized =
      user.role === 'ADMIN' ||
      (conv.participant_id === user.sub && conv.participant_role === user.role);

    if (!authorized) {
      res.status(403).json({
        error:
          'Forbidden: Direct buyer-seller communication is prohibited. All messages must pass through the broker.',
      });
      return;
    }

    const cleanProdId = productId ? Number(productId) : null;
    const cleanSubId =
      user.role !== 'BUYER' && submissionId ? Number(submissionId) : null;

    const insertRes = db
      .prepare(
        `INSERT INTO messages (conversation_id, sender_id, body, product_id, submission_id, is_read)
         VALUES (?, ?, ?, ?, ?, 0)`
      )
      .run(convId, user.sub, body.trim(), cleanProdId, cleanSubId);

    db.prepare(
      `UPDATE conversations SET updated_at = datetime('now') WHERE id = ?`
    ).run(convId);

    const message = db
      .prepare(
        `SELECT m.*, u.name AS sender_name, u.role AS sender_role,
                p.title AS product_title, p.price AS product_price
         FROM messages m
         JOIN users u ON u.id = m.sender_id
         LEFT JOIN products p ON p.id = m.product_id
         WHERE m.id = ?`
      )
      .get(Number(insertRes.lastInsertRowid)) as Record<string, unknown>;

    const recipientId = user.role === 'ADMIN' ? conv.participant_id : conv.admin_id;
    createNotification(
      recipientId,
      `New message from ${user.name}`,
      body.trim().length > 90 ? `${body.trim().slice(0, 87)}...` : body.trim(),
      'MESSAGE',
      'messages'
    );

    const payload = { type: 'message:new', conversationId: convId, message };
    pushToUser(user.sub, payload);
    pushToUser(recipientId, payload);

    res.status(201).json({ message });
  }
);

// ---------------------------------------------------------------------------
// 5. Notifications Routes
// ---------------------------------------------------------------------------

apiRouter.get('/notifications', requireAuth, (req: AuthRequest, res: Response) => {
  const notifications = db
    .prepare(
      `SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50`
    )
    .all(req.user!.sub);
  res.json({ notifications });
});

apiRouter.patch(
  '/notifications/:id/read',
  requireAuth,
  (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    db.prepare(
      `UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`
    ).run(id, req.user!.sub);
    res.json({ success: true });
  }
);

apiRouter.post(
  '/notifications/read-all',
  requireAuth,
  (req: AuthRequest, res: Response) => {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(
      req.user!.sub
    );
    res.json({ success: true });
  }
);

// ---------------------------------------------------------------------------
// 6. Seller Dashboard Routes (Sellers CANNOT publish directly)
// ---------------------------------------------------------------------------

apiRouter.get(
  '/seller/overview',
  requireAuth,
  requireRole('SELLER'),
  (req: AuthRequest, res: Response) => {
    const sellerId = req.user!.sub;
    const stats = db
      .prepare(
        `SELECT
           COUNT(*) AS total_submissions,
           SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pending_submissions,
           SUM(CASE WHEN status = 'IN_NEGOTIATION' THEN 1 ELSE 0 END) AS negotiating_submissions,
           SUM(CASE WHEN status = 'ACCEPTED' THEN 1 ELSE 0 END) AS accepted_submissions,
           SUM(CASE WHEN status = 'PUBLISHED' THEN 1 ELSE 0 END) AS published_submissions,
           SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END) AS rejected_submissions
         FROM seller_submissions
         WHERE seller_id = ?`
      )
      .get(sellerId) as Record<string, number>;

    const unreadMessages = db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM messages m
         JOIN conversations c ON c.id = m.conversation_id
         WHERE c.participant_id = ? AND c.participant_role = 'SELLER'
           AND m.sender_id != ? AND m.is_read = 0`
      )
      .get(sellerId, sellerId) as { count: number };

    const unreadNotifs = db
      .prepare(
        `SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0`
      )
      .get(sellerId) as { count: number };

    const salesSummary = db
      .prepare(
        `SELECT COUNT(*) AS completed_sales, COALESCE(SUM(seller_payout), 0) AS total_payout
         FROM transactions
         WHERE seller_id = ? AND status = 'COMPLETED'`
      )
      .get(sellerId) as { completed_sales: number; total_payout: number };

    res.json({
      stats: {
        totalSubmissions: Number(stats.total_submissions || 0),
        pendingSubmissions: Number(stats.pending_submissions || 0),
        negotiatingSubmissions: Number(stats.negotiating_submissions || 0),
        acceptedSubmissions: Number(stats.accepted_submissions || 0),
        publishedSubmissions: Number(stats.published_submissions || 0),
        rejectedSubmissions: Number(stats.rejected_submissions || 0),
        unreadMessages: Number(unreadMessages.count || 0),
        unreadNotifications: Number(unreadNotifs.count || 0),
        completedSales: Number(salesSummary.completed_sales || 0),
        totalPayout: Number(salesSummary.total_payout || 0),
      },
    });
  }
);

apiRouter.get(
  '/seller/submissions',
  requireAuth,
  requireRole('SELLER'),
  (req: AuthRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT s.*, p.id AS published_product_id, p.availability AS product_availability,
                p.price AS listed_price, p.is_published AS product_is_published
         FROM seller_submissions s
         LEFT JOIN products p ON p.submission_id = s.id
         WHERE s.seller_id = ?
         ORDER BY s.id DESC`
      )
      .all(req.user!.sub) as Array<Record<string, unknown>>;

    const submissions = rows.map((row) => ({
      ...row,
      photos: JSON.parse((row.photos_json as string) || '[]'),
    }));
    res.json({ submissions });
  }
);

apiRouter.post(
  '/seller/submissions',
  requireAuth,
  requireRole('SELLER'),
  (req: AuthRequest, res: Response) => {
    const {
      productName,
      description,
      category,
      expectedPrice,
      additionalInfo,
      photos,
    } = req.body as {
      productName?: string;
      description?: string;
      category?: string;
      expectedPrice?: number;
      additionalInfo?: string;
      photos?: string[];
    };

    if (!productName || productName.trim().length < 3) {
      res.status(400).json({ error: 'Product name must be at least 3 characters.' });
      return;
    }
    if (!description || description.trim().length < 10) {
      res.status(400).json({ error: 'Detailed product description is required.' });
      return;
    }
    if (!category || !category.trim()) {
      res.status(400).json({ error: 'Category is required.' });
      return;
    }
    const price = Number(expectedPrice);
    if (Number.isNaN(price) || price <= 0) {
      res.status(400).json({ error: 'Expected selling price must be greater than 0.' });
      return;
    }

    const validPhotos = Array.isArray(photos)
      ? photos.filter((u) => typeof u === 'string' && isSafeImageUrl(u)).slice(0, 8)
      : [];

    const insertRes = db
      .prepare(
        `INSERT INTO seller_submissions (
           seller_id, product_name, description, category, expected_price,
           additional_info, photos_json, status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING')`
      )
      .run(
        req.user!.sub,
        productName.trim(),
        description.trim(),
        category.trim(),
        price,
        (additionalInfo || '').trim(),
        JSON.stringify(validPhotos)
      );

    const subId = Number(insertRes.lastInsertRowid);
    const created = db
      .prepare(`SELECT * FROM seller_submissions WHERE id = ?`)
      .get(subId) as Record<string, unknown>;

    const adminId = getPrimaryAdminId();
    createNotification(
      adminId,
      'New Consignment Submission',
      `${req.user!.name} submitted "${productName.trim()}" ($${price.toLocaleString()}) for review.`,
      'SUBMISSION',
      'submissions'
    );
    logActivity(
      req.user!.sub,
      'SUBMISSION_CREATED',
      `${req.user!.name} submitted "${productName.trim()}" for brokerage review.`
    );
    pushToAdmins({ type: 'submission:new', submissionId: subId });

    res.status(201).json({
      submission: { ...created, photos: validPhotos },
    });
  }
);

// ---------------------------------------------------------------------------
// 7. Buyer Dashboard Routes (Buyers NEVER access seller info)
// ---------------------------------------------------------------------------

apiRouter.get(
  '/buyer/overview',
  requireAuth,
  requireRole('BUYER'),
  (req: AuthRequest, res: Response) => {
    const buyerId = req.user!.sub;
    const wishlistCount = db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM wishlists w
         JOIN products p ON p.id = w.product_id
         WHERE w.buyer_id = ? AND p.is_published = 1`
      )
      .get(buyerId) as { count: number };

    const reqStats = db
      .prepare(
        `SELECT
           COUNT(*) AS total_requests,
           SUM(CASE WHEN status IN ('PENDING', 'UNDER_REVIEW', 'NEGOTIATING', 'APPROVED') THEN 1 ELSE 0 END) AS active_requests,
           SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed_purchases
         FROM purchase_requests
         WHERE buyer_id = ?`
      )
      .get(buyerId) as Record<string, number>;

    const unreadMessages = db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM messages m
         JOIN conversations c ON c.id = m.conversation_id
         WHERE c.participant_id = ? AND c.participant_role = 'BUYER'
           AND m.sender_id != ? AND m.is_read = 0`
      )
      .get(buyerId, buyerId) as { count: number };

    const unreadNotifs = db
      .prepare(
        `SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0`
      )
      .get(buyerId) as { count: number };

    res.json({
      stats: {
        wishlistCount: Number(wishlistCount.count || 0),
        totalRequests: Number(reqStats.total_requests || 0),
        activeRequests: Number(reqStats.active_requests || 0),
        completedPurchases: Number(reqStats.completed_purchases || 0),
        unreadMessages: Number(unreadMessages.count || 0),
        unreadNotifications: Number(unreadNotifs.count || 0),
      },
    });
  }
);

apiRouter.get(
  '/buyer/wishlist',
  requireAuth,
  requireRole('BUYER'),
  (req: AuthRequest, res: Response) => {
    // Never select seller_id
    const rows = db
      .prepare(
        `SELECT p.id, p.title, p.short_description, p.description, p.category,
                p.price, p.condition_grade, p.availability, p.is_featured, w.created_at AS saved_at
         FROM wishlists w
         JOIN products p ON p.id = w.product_id
         WHERE w.buyer_id = ? AND p.is_published = 1
         ORDER BY w.id DESC`
      )
      .all(req.user!.sub) as Array<Record<string, unknown>>;

    const items = rows.map((row) => ({
      ...row,
      images: getProductImages(Number(row.id)),
    }));
    res.json({ wishlist: items });
  }
);

apiRouter.post(
  '/buyer/wishlist/:productId',
  requireAuth,
  requireRole('BUYER'),
  (req: AuthRequest, res: Response) => {
    const productId = Number(req.params.productId);
    const product = db
      .prepare(`SELECT id FROM products WHERE id = ? AND is_published = 1`)
      .get(productId);
    if (!product) {
      res.status(404).json({ error: 'Published product not found' });
      return;
    }

    db.prepare(
      `INSERT OR IGNORE INTO wishlists (buyer_id, product_id) VALUES (?, ?)`
    ).run(req.user!.sub, productId);
    res.status(201).json({ success: true, productId });
  }
);

apiRouter.delete(
  '/buyer/wishlist/:productId',
  requireAuth,
  requireRole('BUYER'),
  (req: AuthRequest, res: Response) => {
    const productId = Number(req.params.productId);
    db.prepare(`DELETE FROM wishlists WHERE buyer_id = ? AND product_id = ?`).run(
      req.user!.sub,
      productId
    );
    res.json({ success: true });
  }
);

apiRouter.get(
  '/buyer/requests',
  requireAuth,
  requireRole('BUYER'),
  (req: AuthRequest, res: Response) => {
    // Never select seller_id or seller metadata
    const rows = db
      .prepare(
        `SELECT pr.id, pr.buyer_id, pr.product_id, pr.offered_price, pr.buyer_notes,
                pr.admin_notes, pr.status, pr.created_at, pr.updated_at,
                p.title AS product_title, p.price AS listed_price,
                p.category AS product_category, p.availability AS product_availability,
                adm.name AS broker_name
         FROM purchase_requests pr
         JOIN products p ON p.id = pr.product_id
         JOIN users adm ON adm.id = pr.admin_id
         WHERE pr.buyer_id = ?
         ORDER BY pr.id DESC`
      )
      .all(req.user!.sub) as Array<Record<string, unknown>>;

    const requests = rows.map((row) => ({
      ...row,
      product_images: getProductImages(Number(row.product_id)),
    }));
    res.json({ requests });
  }
);

apiRouter.post(
  '/buyer/requests',
  requireAuth,
  requireRole('BUYER'),
  (req: AuthRequest, res: Response) => {
    const { productId, offeredPrice, buyerNotes } = req.body as {
      productId?: number;
      offeredPrice?: number;
      buyerNotes?: string;
    };

    const prodId = Number(productId);
    if (!prodId) {
      res.status(400).json({ error: 'Valid productId is required.' });
      return;
    }

    const product = db
      .prepare(
        `SELECT id, admin_id, title, price, availability, is_published
         FROM products WHERE id = ? AND is_published = 1`
      )
      .get(prodId) as
      | {
          id: number;
          admin_id: number;
          title: string;
          price: number;
          availability: string;
          is_published: number;
        }
      | undefined;

    if (!product) {
      res.status(404).json({ error: 'Published listing not found.' });
      return;
    }
    if (product.availability === 'SOLD' || product.availability === 'UNAVAILABLE') {
      res.status(400).json({ error: 'This listing is no longer available for purchase.' });
      return;
    }

    const offer = offeredPrice ? Number(offeredPrice) : product.price;
    if (Number.isNaN(offer) || offer <= 0) {
      res.status(400).json({ error: 'Offered price must be greater than 0.' });
      return;
    }

    const insertRes = db
      .prepare(
        `INSERT INTO purchase_requests (
           buyer_id, product_id, admin_id, offered_price, buyer_notes, status
         ) VALUES (?, ?, ?, ?, ?, 'PENDING')`
      )
      .run(
        req.user!.sub,
        product.id,
        product.admin_id,
        offer,
        (buyerNotes || '').trim()
      );

    const requestId = Number(insertRes.lastInsertRowid);
    const created = db
      .prepare(`SELECT * FROM purchase_requests WHERE id = ?`)
      .get(requestId) as Record<string, unknown>;

    createNotification(
      product.admin_id,
      'New Purchase Request',
      `${req.user!.name} submitted a $${offer.toLocaleString()} request for "${product.title}".`,
      'REQUEST',
      'requests'
    );
    logActivity(
      req.user!.sub,
      'PURCHASE_REQUEST_CREATED',
      `${req.user!.name} submitted purchase request #${requestId} for "${product.title}".`
    );
    pushToAdmins({ type: 'request:new', requestId });

    res.status(201).json({ request: created });
  }
);

apiRouter.patch(
  '/buyer/requests/:id/cancel',
  requireAuth,
  requireRole('BUYER'),
  (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    const existing = db
      .prepare(`SELECT * FROM purchase_requests WHERE id = ? AND buyer_id = ?`)
      .get(id, req.user!.sub) as
      | { id: number; status: string; admin_id: number }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Purchase request not found.' });
      return;
    }
    if (existing.status === 'COMPLETED' || existing.status === 'REJECTED') {
      res.status(400).json({ error: 'Completed or rejected requests cannot be cancelled.' });
      return;
    }

    db.prepare(
      `UPDATE purchase_requests SET status = 'CANCELLED', updated_at = datetime('now') WHERE id = ?`
    ).run(id);

    createNotification(
      existing.admin_id,
      'Purchase Request Cancelled',
      `${req.user!.name} cancelled purchase request #${id}.`,
      'REQUEST',
      'requests'
    );
    res.json({ success: true });
  }
);

// ---------------------------------------------------------------------------
// 8. Admin / Principal Broker Routes
// ---------------------------------------------------------------------------

apiRouter.get(
  '/admin/overview',
  requireAuth,
  requireRole('ADMIN'),
  (req: AuthRequest, res: Response) => {
    const totalProducts = (
      db.prepare(`SELECT COUNT(*) AS count FROM products`).get() as { count: number }
    ).count;
    const publishedProducts = (
      db
        .prepare(`SELECT COUNT(*) AS count FROM products WHERE is_published = 1`)
        .get() as { count: number }
    ).count;
    const pendingSubmissions = (
      db
        .prepare(
          `SELECT COUNT(*) AS count FROM seller_submissions WHERE status IN ('PENDING', 'IN_NEGOTIATION')`
        )
        .get() as { count: number }
    ).count;
    const totalBuyers = (
      db
        .prepare(`SELECT COUNT(*) AS count FROM users WHERE role = 'BUYER'`)
        .get() as { count: number }
    ).count;
    const totalSellers = (
      db
        .prepare(`SELECT COUNT(*) AS count FROM users WHERE role = 'SELLER'`)
        .get() as { count: number }
    ).count;
    const pendingPurchaseRequests = (
      db
        .prepare(
          `SELECT COUNT(*) AS count FROM purchase_requests WHERE status IN ('PENDING', 'UNDER_REVIEW', 'NEGOTIATING', 'APPROVED')`
        )
        .get() as { count: number }
    ).count;
    const completedTransactions = (
      db
        .prepare(
          `SELECT COUNT(*) AS count FROM transactions WHERE status = 'COMPLETED'`
        )
        .get() as { count: number }
    ).count;
    const volumeRow = db
      .prepare(
        `SELECT COALESCE(SUM(final_price), 0) AS gross_volume,
                COALESCE(SUM(broker_commission), 0) AS total_commission
         FROM transactions WHERE status = 'COMPLETED'`
      )
      .get() as { gross_volume: number; total_commission: number };

    const recentMessages = db
      .prepare(
        `SELECT m.id, m.conversation_id, m.body, m.is_read, m.created_at,
                sender.name AS sender_name, sender.role AS sender_role,
                c.participant_role, c.subject
         FROM messages m
         JOIN users sender ON sender.id = m.sender_id
         JOIN conversations c ON c.id = m.conversation_id
         WHERE m.sender_id != ?
         ORDER BY m.id DESC
         LIMIT 6`
      )
      .all(req.user!.sub);

    const recentActivities = db
      .prepare(
        `SELECT a.*, u.name AS actor_name, u.role AS actor_role
         FROM activity_logs a
         LEFT JOIN users u ON u.id = a.actor_id
         ORDER BY a.id DESC
         LIMIT 8`
      )
      .all();

    res.json({
      metrics: {
        totalProducts: Number(totalProducts || 0),
        publishedProducts: Number(publishedProducts || 0),
        pendingSubmissions: Number(pendingSubmissions || 0),
        totalBuyers: Number(totalBuyers || 0),
        totalSellers: Number(totalSellers || 0),
        pendingPurchaseRequests: Number(pendingPurchaseRequests || 0),
        completedTransactions: Number(completedTransactions || 0),
        grossVolume: Number(volumeRow.gross_volume || 0),
        totalCommission: Number(volumeRow.total_commission || 0),
      },
      recentMessages,
      recentActivities,
    });
  }
);

apiRouter.get(
  '/admin/users',
  requireAuth,
  requireRole('ADMIN'),
  (req: Request, res: Response) => {
    const roleFilter = typeof req.query.role === 'string' ? req.query.role : '';
    const params: string[] = [];
    let where = `role IN ('SELLER', 'BUYER')`;
    if (roleFilter === 'SELLER' || roleFilter === 'BUYER') {
      where = `role = ?`;
      params.push(roleFilter);
    }

    const users = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.role, u.phone, u.company, u.location,
                u.bio, u.is_active, u.created_at,
                (SELECT COUNT(*) FROM seller_submissions s WHERE s.seller_id = u.id) AS submissions_count,
                (SELECT COUNT(*) FROM purchase_requests pr WHERE pr.buyer_id = u.id) AS requests_count
         FROM users u
         WHERE ${where}
         ORDER BY u.id DESC`
      )
      .all(...params);

    res.json({ users });
  }
);

apiRouter.patch(
  '/admin/users/:id/status',
  requireAuth,
  requireRole('ADMIN'),
  (req: AuthRequest, res: Response) => {
    const userId = Number(req.params.id);
    const { isActive } = req.body as { isActive?: boolean };
    const target = db
      .prepare(`SELECT id, role, name FROM users WHERE id = ?`)
      .get(userId) as { id: number; role: UserRole; name: string } | undefined;

    if (!target || target.role === 'ADMIN') {
      res.status(404).json({ error: 'Buyer or Seller account not found.' });
      return;
    }

    db.prepare(
      `UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(isActive ? 1 : 0, userId);

    logActivity(
      req.user!.sub,
      'USER_STATUS_UPDATED',
      `${target.name} (${target.role}) marked ${isActive ? 'Active' : 'Suspended'}.`
    );
    res.json({ success: true });
  }
);

apiRouter.get(
  '/admin/submissions',
  requireAuth,
  requireRole('ADMIN'),
  (_req: Request, res: Response) => {
    const rows = db
      .prepare(
        `SELECT s.*, u.name AS seller_name, u.email AS seller_email,
                u.phone AS seller_phone, u.company AS seller_company,
                p.id AS published_product_id
         FROM seller_submissions s
         JOIN users u ON u.id = s.seller_id
         LEFT JOIN products p ON p.submission_id = s.id
         ORDER BY s.id DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const submissions = rows.map((row) => ({
      ...row,
      photos: JSON.parse((row.photos_json as string) || '[]'),
    }));
    res.json({ submissions });
  }
);

apiRouter.patch(
  '/admin/submissions/:id',
  requireAuth,
  requireRole('ADMIN'),
  (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    const { status, agreedPrice, commissionRate, adminNotes } = req.body as {
      status?: string;
      agreedPrice?: number | null;
      commissionRate?: number;
      adminNotes?: string;
    };

    const existing = db
      .prepare(`SELECT * FROM seller_submissions WHERE id = ?`)
      .get(id) as
      | {
          id: number;
          seller_id: number;
          product_name: string;
          status: string;
          agreed_price: number | null;
          commission_rate: number;
          admin_notes: string;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Submission not found' });
      return;
    }

    const allowed = ['PENDING', 'IN_NEGOTIATION', 'ACCEPTED', 'REJECTED', 'PUBLISHED'];
    const nextStatus = status && allowed.includes(status) ? status : existing.status;
    const nextPrice =
      agreedPrice !== undefined && agreedPrice !== null
        ? Number(agreedPrice)
        : existing.agreed_price;
    const nextCommission =
      commissionRate !== undefined ? Number(commissionRate) : existing.commission_rate;
    const nextNotes =
      adminNotes !== undefined ? adminNotes.trim() : existing.admin_notes;

    db.prepare(
      `UPDATE seller_submissions
       SET reviewed_by_admin_id = ?, status = ?, agreed_price = ?, commission_rate = ?,
           admin_notes = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(req.user!.sub, nextStatus, nextPrice, nextCommission, nextNotes, id);

    createNotification(
      existing.seller_id,
      `Submission Update: ${existing.product_name}`,
      `Status changed to ${nextStatus.replace('_', ' ')}${
        nextPrice ? ` · Agreed valuation $${nextPrice.toLocaleString()}` : ''
      }.`,
      'SUBMISSION',
      'submissions'
    );
    logActivity(
      req.user!.sub,
      'SUBMISSION_REVIEWED',
      `Updated submission "${existing.product_name}" to ${nextStatus}.`
    );

    const updated = db
      .prepare(`SELECT * FROM seller_submissions WHERE id = ?`)
      .get(id) as Record<string, unknown>;
    res.json({
      submission: {
        ...updated,
        photos: JSON.parse((updated.photos_json as string) || '[]'),
      },
    });
  }
);

apiRouter.post(
  '/admin/submissions/:id/create-listing',
  requireAuth,
  requireRole('ADMIN'),
  (req: AuthRequest, res: Response) => {
    const subId = Number(req.params.id);
    const sub = db
      .prepare(`SELECT * FROM seller_submissions WHERE id = ?`)
      .get(subId) as
      | {
          id: number;
          seller_id: number;
          product_name: string;
          description: string;
          category: string;
          expected_price: number;
          agreed_price: number | null;
          photos_json: string;
        }
      | undefined;

    if (!sub) {
      res.status(404).json({ error: 'Submission not found' });
      return;
    }

    const existingProd = db
      .prepare(`SELECT id FROM products WHERE submission_id = ?`)
      .get(subId);
    if (existingProd) {
      res.status(409).json({ error: 'A listing has already been created from this submission.' });
      return;
    }

    const {
      title,
      shortDescription,
      description,
      category,
      price,
      conditionGrade,
      provenanceNotes,
      isPublished,
      isFeatured,
      images,
    } = req.body as {
      title?: string;
      shortDescription?: string;
      description?: string;
      category?: string;
      price?: number;
      conditionGrade?: string;
      provenanceNotes?: string;
      isPublished?: boolean;
      isFeatured?: boolean;
      images?: string[];
    };

    const finalPrice = Number(price || sub.agreed_price || sub.expected_price);
    const finalTitle = (title || sub.product_name).trim();
    const finalDesc = (description || sub.description).trim();
    const finalShort =
      (shortDescription || '').trim() ||
      (finalDesc.length > 120 ? `${finalDesc.slice(0, 117)}...` : finalDesc);
    const finalCategory = (category || sub.category).trim();
    const publishFlag = isPublished !== false ? 1 : 0;

    const subPhotos = JSON.parse(sub.photos_json || '[]') as string[];
    const finalImages =
      Array.isArray(images) && images.length > 0
        ? images.filter((u) => typeof u === 'string' && isSafeImageUrl(u))
        : subPhotos;

    const prodRes = db
      .prepare(
        `INSERT INTO products (
           submission_id, seller_id, admin_id, title, short_description, description,
           category, price, condition_grade, provenance_notes, availability, is_published, is_featured
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'AVAILABLE', ?, ?)`
      )
      .run(
        subId,
        sub.seller_id,
        req.user!.sub,
        finalTitle,
        finalShort,
        finalDesc,
        finalCategory,
        finalPrice,
        (conditionGrade || 'Broker Authenticated').trim(),
        (provenanceNotes || 'Consigned and verified via Mercer & Vale').trim(),
        publishFlag,
        isFeatured ? 1 : 0
      );

    const productId = Number(prodRes.lastInsertRowid);
    const insertImg = db.prepare(
      `INSERT INTO product_images (product_id, image_url, is_primary, sort_order)
       VALUES (?, ?, ?, ?)`
    );
    finalImages.forEach((url, idx) => {
      insertImg.run(productId, url, idx === 0 ? 1 : 0, idx);
    });

    db.prepare(
      `UPDATE seller_submissions
       SET status = ?, agreed_price = ?, reviewed_by_admin_id = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(publishFlag ? 'PUBLISHED' : 'ACCEPTED', finalPrice, req.user!.sub, subId);

    createNotification(
      sub.seller_id,
      publishFlag ? 'Listing Published to Marketplace' : 'Listing Created from Submission',
      `Your item "${finalTitle}" has been ${
        publishFlag ? 'published' : 'prepared as a broker listing'
      } at $${finalPrice.toLocaleString()}.`,
      'LISTING',
      'submissions'
    );
    logActivity(
      req.user!.sub,
      publishFlag ? 'LISTING_PUBLISHED' : 'LISTING_CREATED',
      `Created listing "${finalTitle}" ($${finalPrice.toLocaleString()}) from submission #${subId}.`
    );

    const product = db
      .prepare(`SELECT * FROM products WHERE id = ?`)
      .get(productId) as Record<string, unknown>;
    res.status(201).json({
      product: { ...product, images: getProductImages(productId) },
    });
  }
);

apiRouter.get(
  '/admin/products',
  requireAuth,
  requireRole('ADMIN'),
  (_req: Request, res: Response) => {
    const rows = db
      .prepare(
        `SELECT p.*, s.name AS seller_name, s.email AS seller_email, s.company AS seller_company
         FROM products p
         JOIN users s ON s.id = p.seller_id
         ORDER BY p.id DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const products = rows.map((row) => ({
      ...row,
      images: getProductImages(Number(row.id)),
    }));
    res.json({ products });
  }
);

apiRouter.post(
  '/admin/products',
  requireAuth,
  requireRole('ADMIN'),
  (req: AuthRequest, res: Response) => {
    const {
      sellerId,
      title,
      shortDescription,
      description,
      category,
      price,
      conditionGrade,
      provenanceNotes,
      availability,
      isPublished,
      isFeatured,
      images,
    } = req.body as {
      sellerId?: number;
      title?: string;
      shortDescription?: string;
      description?: string;
      category?: string;
      price?: number;
      conditionGrade?: string;
      provenanceNotes?: string;
      availability?: string;
      isPublished?: boolean;
      isFeatured?: boolean;
      images?: string[];
    };

    const sId = Number(sellerId);
    const seller = db
      .prepare(`SELECT id, role, name FROM users WHERE id = ? AND role = 'SELLER'`)
      .get(sId) as { id: number; role: UserRole; name: string } | undefined;

    if (!seller) {
      res.status(400).json({ error: 'A valid Seller must be selected for every listing.' });
      return;
    }
    if (!title || title.trim().length < 3 || !description || !category) {
      res.status(400).json({ error: 'Title, description, and category are required.' });
      return;
    }
    const cleanPrice = Number(price);
    if (Number.isNaN(cleanPrice) || cleanPrice <= 0) {
      res.status(400).json({ error: 'Price must be greater than 0.' });
      return;
    }

    const shortDesc =
      (shortDescription || '').trim() ||
      (description.trim().length > 120
        ? `${description.trim().slice(0, 117)}...`
        : description.trim());

    const prodRes = db
      .prepare(
        `INSERT INTO products (
           seller_id, admin_id, title, short_description, description, category,
           price, condition_grade, provenance_notes, availability, is_published, is_featured
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        seller.id,
        req.user!.sub,
        title.trim(),
        shortDesc,
        description.trim(),
        category.trim(),
        cleanPrice,
        (conditionGrade || 'Mint').trim(),
        (provenanceNotes || '').trim(),
        availability || 'AVAILABLE',
        isPublished ? 1 : 0,
        isFeatured ? 1 : 0
      );

    const productId = Number(prodRes.lastInsertRowid);
    const validImgs = Array.isArray(images)
      ? images.filter((u) => typeof u === 'string' && isSafeImageUrl(u))
      : [];

    const insertImg = db.prepare(
      `INSERT INTO product_images (product_id, image_url, is_primary, sort_order)
       VALUES (?, ?, ?, ?)`
    );
    validImgs.forEach((url, idx) => {
      insertImg.run(productId, url, idx === 0 ? 1 : 0, idx);
    });

    logActivity(
      req.user!.sub,
      'LISTING_CREATED',
      `Created official listing "${title.trim()}" ($${cleanPrice.toLocaleString()}) for ${seller.name}.`
    );

    const product = db
      .prepare(`SELECT * FROM products WHERE id = ?`)
      .get(productId) as Record<string, unknown>;
    res.status(201).json({
      product: { ...product, images: getProductImages(productId) },
    });
  }
);

apiRouter.patch(
  '/admin/products/:id',
  requireAuth,
  requireRole('ADMIN'),
  (req: AuthRequest, res: Response) => {
    const productId = Number(req.params.id);
    const existing = db
      .prepare(`SELECT * FROM products WHERE id = ?`)
      .get(productId) as Record<string, unknown> | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    const {
      title,
      shortDescription,
      description,
      category,
      price,
      conditionGrade,
      provenanceNotes,
      availability,
      isPublished,
      isFeatured,
      images,
    } = req.body as {
      title?: string;
      shortDescription?: string;
      description?: string;
      category?: string;
      price?: number;
      conditionGrade?: string;
      provenanceNotes?: string;
      availability?: string;
      isPublished?: boolean;
      isFeatured?: boolean;
      images?: string[];
    };

    const allowedAvail = ['AVAILABLE', 'RESERVED', 'SOLD', 'UNAVAILABLE'];
    const nextAvail =
      availability && allowedAvail.includes(availability)
        ? availability
        : (existing.availability as string);

    const nextPublished =
      isPublished !== undefined ? (isPublished ? 1 : 0) : Number(existing.is_published);
    const nextFeatured =
      isFeatured !== undefined ? (isFeatured ? 1 : 0) : Number(existing.is_featured);

    db.prepare(
      `UPDATE products
       SET title = ?, short_description = ?, description = ?, category = ?,
           price = ?, condition_grade = ?, provenance_notes = ?,
           availability = ?, is_published = ?, is_featured = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      title?.trim() || (existing.title as string),
      shortDescription !== undefined
        ? shortDescription.trim()
        : (existing.short_description as string),
      description?.trim() || (existing.description as string),
      category?.trim() || (existing.category as string),
      price !== undefined ? Number(price) : Number(existing.price),
      conditionGrade !== undefined
        ? conditionGrade.trim()
        : (existing.condition_grade as string),
      provenanceNotes !== undefined
        ? provenanceNotes.trim()
        : (existing.provenance_notes as string),
      nextAvail,
      nextPublished,
      nextFeatured,
      productId
    );

    if (Array.isArray(images)) {
      const validImgs = images.filter(
        (u) => typeof u === 'string' && isSafeImageUrl(u)
      );
      db.prepare(`DELETE FROM product_images WHERE product_id = ?`).run(productId);
      const insertImg = db.prepare(
        `INSERT INTO product_images (product_id, image_url, is_primary, sort_order)
         VALUES (?, ?, ?, ?)`
      );
      validImgs.forEach((url, idx) => {
        insertImg.run(productId, url, idx === 0 ? 1 : 0, idx);
      });
    }

    if (existing.submission_id && nextPublished === 1) {
      db.prepare(
        `UPDATE seller_submissions SET status = 'PUBLISHED', updated_at = datetime('now') WHERE id = ?`
      ).run(Number(existing.submission_id));
    }

    logActivity(
      req.user!.sub,
      'LISTING_UPDATED',
      `Updated listing "${title?.trim() || existing.title}" (${nextPublished ? 'Published' : 'Unpublished'} · ${nextAvail}).`
    );

    const updated = db
      .prepare(`SELECT * FROM products WHERE id = ?`)
      .get(productId) as Record<string, unknown>;
    res.json({
      product: { ...updated, images: getProductImages(productId) },
    });
  }
);

apiRouter.delete(
  '/admin/products/:id',
  requireAuth,
  requireRole('ADMIN'),
  (req: AuthRequest, res: Response) => {
    const productId = Number(req.params.id);
    const existing = db
      .prepare(`SELECT id, title FROM products WHERE id = ?`)
      .get(productId) as { id: number; title: string } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    const txExists = db
      .prepare(`SELECT id FROM transactions WHERE product_id = ? LIMIT 1`)
      .get(productId);
    if (txExists) {
      res.status(409).json({
        error:
          'This listing has a completed or active transaction record and cannot be deleted. Unpublish or mark it Unavailable instead.',
      });
      return;
    }

    db.prepare(`DELETE FROM products WHERE id = ?`).run(productId);
    logActivity(
      req.user!.sub,
      'LISTING_REMOVED',
      `Removed listing "${existing.title}".`
    );
    res.json({ success: true });
  }
);

apiRouter.get(
  '/admin/requests',
  requireAuth,
  requireRole('ADMIN'),
  (_req: Request, res: Response) => {
    const rows = db
      .prepare(
        `SELECT pr.*,
                b.name AS buyer_name, b.email AS buyer_email, b.phone AS buyer_phone, b.company AS buyer_company,
                p.title AS product_title, p.price AS listed_price, p.availability AS product_availability,
                s.id AS seller_id, s.name AS seller_name, s.email AS seller_email
         FROM purchase_requests pr
         JOIN users b ON b.id = pr.buyer_id
         JOIN products p ON p.id = pr.product_id
         JOIN users s ON s.id = p.seller_id
         ORDER BY pr.id DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const requests = rows.map((row) => ({
      ...row,
      product_images: getProductImages(Number(row.product_id)),
    }));
    res.json({ requests });
  }
);

apiRouter.patch(
  '/admin/requests/:id',
  requireAuth,
  requireRole('ADMIN'),
  (req: AuthRequest, res: Response) => {
    const reqId = Number(req.params.id);
    const { status, adminNotes, finalPrice, commissionRate } = req.body as {
      status?: string;
      adminNotes?: string;
      finalPrice?: number;
      commissionRate?: number;
    };

    const existing = db
      .prepare(
        `SELECT pr.*, p.title AS product_title, p.seller_id, p.price AS listed_price
         FROM purchase_requests pr
         JOIN products p ON p.id = pr.product_id
         WHERE pr.id = ?`
      )
      .get(reqId) as
      | {
          id: number;
          buyer_id: number;
          product_id: number;
          admin_id: number;
          offered_price: number;
          status: string;
          admin_notes: string;
          product_title: string;
          seller_id: number;
          listed_price: number;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Purchase request not found' });
      return;
    }

    const allowed = [
      'PENDING',
      'UNDER_REVIEW',
      'NEGOTIATING',
      'APPROVED',
      'COMPLETED',
      'REJECTED',
      'CANCELLED',
    ];
    const nextStatus = status && allowed.includes(status) ? status : existing.status;
    const nextNotes =
      adminNotes !== undefined ? adminNotes.trim() : existing.admin_notes;

    db.prepare(
      `UPDATE purchase_requests
       SET status = ?, admin_notes = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextStatus, nextNotes, reqId);

    // Reserve listing when approved
    if (nextStatus === 'APPROVED') {
      db.prepare(
        `UPDATE products SET availability = 'RESERVED', updated_at = datetime('now') WHERE id = ?`
      ).run(existing.product_id);
    }

    // Complete deal atomically: create/update transaction and mark product SOLD
    if (nextStatus === 'COMPLETED') {
      const dealPrice = Number(finalPrice || existing.offered_price || existing.listed_price);
      const rate = commissionRate !== undefined ? Number(commissionRate) : 12;
      const commission = Math.round(dealPrice * (rate / 100) * 100) / 100;
      const payout = Math.round((dealPrice - commission) * 100) / 100;

      const existingTx = db
        .prepare(`SELECT id FROM transactions WHERE purchase_request_id = ?`)
        .get(reqId) as { id: number } | undefined;

      if (existingTx) {
        db.prepare(
          `UPDATE transactions
           SET final_price = ?, broker_commission = ?, seller_payout = ?,
               status = 'COMPLETED', completed_at = datetime('now')
           WHERE id = ?`
        ).run(dealPrice, commission, payout, existingTx.id);
      } else {
        db.prepare(
          `INSERT INTO transactions (
             purchase_request_id, product_id, buyer_id, seller_id, admin_id,
             final_price, broker_commission, seller_payout, status, notes, completed_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?, datetime('now'))`
        ).run(
          reqId,
          existing.product_id,
          existing.buyer_id,
          existing.seller_id,
          req.user!.sub,
          dealPrice,
          commission,
          payout,
          nextNotes || 'Completed through Mercer & Vale brokerage settlement.'
        );
      }

      db.prepare(
        `UPDATE products SET availability = 'SOLD', updated_at = datetime('now') WHERE id = ?`
      ).run(existing.product_id);

      createNotification(
        existing.seller_id,
        'Consignment Sold',
        `Your consigned piece "${existing.product_title}" has been sold via brokerage settlement. Net payout: $${payout.toLocaleString()}.`,
        'TRANSACTION',
        'submissions'
      );
    }

    createNotification(
      existing.buyer_id,
      `Purchase Request #${reqId} Updated`,
      `Your acquisition request for "${existing.product_title}" is now ${nextStatus.replace('_', ' ')}.`,
      'REQUEST',
      'requests'
    );
    logActivity(
      req.user!.sub,
      'PURCHASE_REQUEST_UPDATED',
      `Updated purchase request #${reqId} ("${existing.product_title}") to ${nextStatus}.`
    );

    const updated = db
      .prepare(`SELECT * FROM purchase_requests WHERE id = ?`)
      .get(reqId);
    res.json({ request: updated });
  }
);

apiRouter.get(
  '/admin/transactions',
  requireAuth,
  requireRole('ADMIN'),
  (_req: Request, res: Response) => {
    const transactions = db
      .prepare(
        `SELECT t.*,
                p.title AS product_title, p.category AS product_category,
                b.name AS buyer_name, b.email AS buyer_email,
                s.name AS seller_name, s.email AS seller_email
         FROM transactions t
         JOIN products p ON p.id = t.product_id
         JOIN users b ON b.id = t.buyer_id
         JOIN users s ON s.id = t.seller_id
         ORDER BY t.id DESC`
      )
      .all();
    res.json({ transactions });
  }
);

apiRouter.patch(
  '/admin/transactions/:id',
  requireAuth,
  requireRole('ADMIN'),
  (req: AuthRequest, res: Response) => {
    const txId = Number(req.params.id);
    const { status, notes } = req.body as { status?: string; notes?: string };
    const allowed = ['PENDING_SETTLEMENT', 'ESCROW_FUNDED', 'COMPLETED', 'CANCELLED'];
    if (!status || !allowed.includes(status)) {
      res.status(400).json({ error: 'Invalid transaction status' });
      return;
    }

    const existing = db
      .prepare(`SELECT * FROM transactions WHERE id = ?`)
      .get(txId) as { id: number; product_id: number } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Transaction not found' });
      return;
    }

    db.prepare(
      `UPDATE transactions
       SET status = ?, notes = COALESCE(?, notes),
           completed_at = CASE WHEN ? = 'COMPLETED' THEN datetime('now') ELSE completed_at END
       WHERE id = ?`
    ).run(status, notes ?? null, status, txId);

    if (status === 'COMPLETED') {
      db.prepare(
        `UPDATE products SET availability = 'SOLD', updated_at = datetime('now') WHERE id = ?`
      ).run(existing.product_id);
    }

    logActivity(
      req.user!.sub,
      'TRANSACTION_UPDATED',
      `Transaction #${txId} updated to ${status}.`
    );
    res.json({ success: true });
  }
);

apiRouter.post(
  '/admin/notifications/broadcast',
  requireAuth,
  requireRole('ADMIN'),
  (req: AuthRequest, res: Response) => {
    const { targetRole, targetUserId, title, body } = req.body as {
      targetRole?: 'SELLER' | 'BUYER' | 'ALL';
      targetUserId?: number;
      title?: string;
      body?: string;
    };

    if (!title?.trim() || !body?.trim()) {
      res.status(400).json({ error: 'Notification title and message are required.' });
      return;
    }

    if (targetUserId) {
      createNotification(Number(targetUserId), title.trim(), body.trim(), 'BROKER_NOTICE');
      res.status(201).json({ sentCount: 1 });
      return;
    }

    let recipients: Array<{ id: number }>;
    if (targetRole === 'SELLER' || targetRole === 'BUYER') {
      recipients = db
        .prepare(`SELECT id FROM users WHERE role = ? AND is_active = 1`)
        .all(targetRole) as Array<{ id: number }>;
    } else {
      recipients = db
        .prepare(`SELECT id FROM users WHERE role IN ('SELLER', 'BUYER') AND is_active = 1`)
        .all() as Array<{ id: number }>;
    }

    for (const r of recipients) {
      createNotification(r.id, title.trim(), body.trim(), 'BROKER_NOTICE');
    }

    logActivity(
      req.user!.sub,
      'NOTIFICATION_BROADCAST',
      `Sent brokerage notice "${title.trim()}" to ${recipients.length} recipient(s).`
    );
    res.status(201).json({ sentCount: recipients.length });
  }
);
