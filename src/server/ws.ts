import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { verifyJwt, type AuthUserPayload } from './auth.ts';
import { db } from './db.ts';

interface AuthedSocket extends WebSocket {
  user?: AuthUserPayload;
  isAlive?: boolean;
}

const wss = new WebSocketServer({ noServer: true });
const userSockets = new Map<number, Set<AuthedSocket>>();

function addSocket(userId: number, ws: AuthedSocket): void {
  let set = userSockets.get(userId);
  if (!set) {
    set = new Set();
    userSockets.set(userId, set);
  }
  set.add(ws);
}

function removeSocket(userId: number, ws: AuthedSocket): void {
  const set = userSockets.get(userId);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) {
    userSockets.delete(userId);
  }
}

export function pushToUser(userId: number, event: Record<string, unknown>): void {
  const set = userSockets.get(userId);
  if (!set || set.size === 0) return;
  const payload = JSON.stringify(event);
  for (const client of set) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

export function pushToAdmins(event: Record<string, unknown>): void {
  const admins = db
    .prepare(`SELECT id FROM users WHERE role = 'ADMIN' AND is_active = 1`)
    .all() as Array<{ id: number }>;
  for (const admin of admins) {
    pushToUser(admin.id, event);
  }
}

export function handleUpgrade(
  request: IncomingMessage,
  socket: Duplex,
  head: Buffer
): void {
  const reqUrl = new URL(request.url || '/', 'http://localhost');
  if (reqUrl.pathname !== '/ws') {
    socket.destroy();
    return;
  }

  const token = reqUrl.searchParams.get('token');
  const payload = token ? verifyJwt(token) : null;
  if (!payload) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }

  wss.handleUpgrade(request, socket, head, (ws) => {
    const authedWs = ws as AuthedSocket;
    authedWs.user = payload;
    authedWs.isAlive = true;
    wss.emit('connection', authedWs, request);
  });
}

wss.on('connection', (ws: AuthedSocket) => {
  const user = ws.user;
  if (!user) {
    ws.close(1008, 'Unauthorized');
    return;
  }

  addSocket(user.sub, ws);
  ws.send(JSON.stringify({ type: 'connected', userId: user.sub, role: user.role }));

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    try {
      const data = JSON.parse(raw.toString()) as {
        type?: string;
        conversationId?: number;
        body?: string;
        productId?: number | null;
        submissionId?: number | null;
      };

      if (data.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong' }));
        return;
      }

      if (data.type === 'messages:read' && typeof data.conversationId === 'number') {
        const conv = db
          .prepare(`SELECT * FROM conversations WHERE id = ?`)
          .get(data.conversationId) as
          | {
              id: number;
              admin_id: number;
              participant_id: number;
              participant_role: 'SELLER' | 'BUYER';
            }
          | undefined;

        if (!conv) return;
        const isAllowed =
          (user.role === 'ADMIN' && conv.admin_id === user.sub) ||
          (user.role !== 'ADMIN' &&
            conv.participant_id === user.sub &&
            conv.participant_role === user.role);

        if (!isAllowed) return;

        db.prepare(
          `UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ? AND is_read = 0`
        ).run(conv.id, user.sub);

        const otherId =
          user.sub === conv.admin_id ? conv.participant_id : conv.admin_id;
        pushToUser(otherId, {
          type: 'messages:read',
          conversationId: conv.id,
          readerId: user.sub,
        });
        return;
      }

      if (data.type === 'message:send') {
        const conversationId = Number(data.conversationId);
        const body = typeof data.body === 'string' ? data.body.trim() : '';
        if (!conversationId || !body) {
          ws.send(JSON.stringify({ type: 'error', message: 'Invalid message payload' }));
          return;
        }
        if (body.length > 4000) {
          ws.send(JSON.stringify({ type: 'error', message: 'Message exceeds 4000 characters' }));
          return;
        }

        const conv = db
          .prepare(`SELECT * FROM conversations WHERE id = ?`)
          .get(conversationId) as
          | {
              id: number;
              admin_id: number;
              participant_id: number;
              participant_role: 'SELLER' | 'BUYER';
              subject: string;
            }
          | undefined;

        if (!conv) {
          ws.send(JSON.stringify({ type: 'error', message: 'Conversation not found' }));
          return;
        }

        // Strict communication rule enforcement:
        // Only ADMIN <-> SELLER or ADMIN <-> BUYER permitted.
        const isAuthorized =
          user.role === 'ADMIN' ||
          (conv.participant_id === user.sub && conv.participant_role === user.role);

        if (!isAuthorized) {
          ws.send(
            JSON.stringify({
              type: 'error',
              message:
                'Forbidden: Direct buyer-seller communication is prohibited. All messages must pass through the broker.',
            })
          );
          return;
        }

        const productId =
          typeof data.productId === 'number' && data.productId > 0
            ? data.productId
            : null;
        const submissionId =
          user.role !== 'BUYER' &&
          typeof data.submissionId === 'number' &&
          data.submissionId > 0
            ? data.submissionId
            : null;

        const insertRes = db
          .prepare(
            `INSERT INTO messages (conversation_id, sender_id, body, product_id, submission_id, is_read)
             VALUES (?, ?, ?, ?, ?, 0)`
          )
          .run(conv.id, user.sub, body, productId, submissionId);

        db.prepare(
          `UPDATE conversations SET updated_at = datetime('now') WHERE id = ?`
        ).run(conv.id);

        const createdMsg = db
          .prepare(
            `SELECT m.*, u.name AS sender_name, u.role AS sender_role
             FROM messages m
             JOIN users u ON u.id = m.sender_id
             WHERE m.id = ?`
          )
          .get(Number(insertRes.lastInsertRowid)) as Record<string, unknown>;

        const recipientId =
          user.role === 'ADMIN' ? conv.participant_id : conv.admin_id;

        const notifRes = db
          .prepare(
            `INSERT INTO notifications (user_id, title, body, type, link_tab, is_read)
             VALUES (?, ?, ?, 'MESSAGE', 'messages', 0)`
          )
          .run(
            recipientId,
            `New message from ${user.name}`,
            body.length > 90 ? `${body.slice(0, 87)}...` : body
          );

        const createdNotif = db
          .prepare(`SELECT * FROM notifications WHERE id = ?`)
          .get(Number(notifRes.lastInsertRowid)) as Record<string, unknown>;

        const eventPayload = {
          type: 'message:new',
          conversationId: conv.id,
          message: createdMsg,
        };

        pushToUser(user.sub, eventPayload);
        pushToUser(recipientId, eventPayload);
        pushToUser(recipientId, {
          type: 'notification:new',
          notification: createdNotif,
        });
      }
    } catch {
      ws.send(JSON.stringify({ type: 'error', message: 'Malformed WebSocket message' }));
    }
  });

  ws.on('close', () => {
    removeSocket(user.sub, ws);
  });
});

const heartbeat = setInterval(() => {
  for (const client of wss.clients) {
    const authed = client as AuthedSocket;
    if (authed.isAlive === false) {
      authed.terminate();
      continue;
    }
    authed.isAlive = false;
    authed.ping();
  }
}, 30000);

wss.on('close', () => {
  clearInterval(heartbeat);
});
