try {
  process.loadEnvFile();
} catch {
  // .env file optional in production where env vars are injected
}

const http = require('http');
const next = require('next');
const { Server } = require('socket.io');

const dev = process.env.NODE_ENV !== 'production';
const hostname = '0.0.0.0';
const port = parseInt(process.env.PORT || '3000', 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(async () => {
  const { connectDB } = await import('./lib/mongodb.js');
  const { default: Message } = await import('./models/Message.js');
  const { default: Settings, getChatSettings } = await import('./models/Settings.js');
  const { default: BlockedIP } = await import('./models/BlockedIP.js');
  const {
    COOKIE_NAME,
    parseCookieHeader,
    verifyAdminToken,
    checkRateLimit,
    normalizeIP,
  } = await import('./lib/auth.js');
  const { validateAndSanitizeMessage } = await import('./lib/validation.js');

  await connectDB();
  await getChatSettings();

  const server = http.createServer((req, res) => {
    handle(req, res);
  });

  const io = new Server(server, {
    path: '/socket.io',
    cors: {
      origin: true,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  global._io = io;

  global._getOnlineUsers = () => {
    const map = new Map();
    for (const [, sock] of io.sockets.sockets) {
      const ip = sock.data?.ip || 'unknown';
      const existing = map.get(ip) || { ip, connections: 0, isAdmin: false };
      existing.connections += 1;
      if (sock.data?.isAdmin) existing.isAdmin = true;
      map.set(ip, existing);
    }
    return Array.from(map.values());
  };

  io.use(async (socket, nextMiddleware) => {
    try {
      const cookieHeader = socket.handshake.headers.cookie || '';
      const token = parseCookieHeader(cookieHeader, COOKIE_NAME);
      socket.data.isAdmin = await verifyAdminToken(token);
      socket.data.ip = normalizeIP(
        socket.handshake.headers['x-forwarded-for'] || socket.handshake.address
      );
      nextMiddleware();
    } catch {
      socket.data.isAdmin = false;
      socket.data.ip = 'unknown';
      nextMiddleware();
    }
  });

  io.on('connection', async (socket) => {
    io.emit('user_connected', { connectedUsers: io.engine.clientsCount });

    if (!socket.data.isAdmin && socket.data.ip) {
      const isBlocked = await BlockedIP.exists({ ip: socket.data.ip });
      if (isBlocked) {
        socket.emit('ip_blocked', { blocked: true });
      }
    }

    socket.on('new_message', async (data, ack) => {
      const respond = typeof ack === 'function' ? ack : () => {};
      try {
        const isAdmin = Boolean(socket.data.isAdmin);

        if (!isAdmin) {
          const isBlocked = await BlockedIP.exists({ ip: socket.data.ip });
          if (isBlocked) {
            socket.emit('ip_blocked', { blocked: true });
            return respond({
              ok: false,
              error: 'You have been blocked from this chat by the admin.',
            });
          }

          const ip = socket.data.ip || socket.id;
          const rl = checkRateLimit(`sock_msg:${ip}`, 20, 10_000);
          if (!rl.allowed) {
            return respond({
              ok: false,
              error: `Too many messages. Please wait ${rl.retryAfterSeconds}s.`,
            });
          }

          const settings = await getChatSettings();
          if (!settings.publicChatEnabled) {
            return respond({
              ok: false,
              error: 'Chat is temporarily disabled by the admin.',
            });
          }
        }

        const validation = validateAndSanitizeMessage(data?.message);
        if (!validation.valid) {
          return respond({ ok: false, error: validation.error });
        }

        const sendAsAdmin = Boolean(socket.data.isAdmin && data?.asAdmin === true);
        const description =
          sendAsAdmin && typeof data?.description === 'string'
            ? data.description.trim().slice(0, 200)
            : '';

        const doc = await Message.create({
          message: validation.message,
          isAdmin: sendAsAdmin,
          description,
          createdAt: new Date(),
        });

        const payload = {
          _id: doc._id.toString(),
          message: doc.message,
          isAdmin: doc.isAdmin,
          description: doc.description || '',
          createdAt: doc.createdAt.toISOString(),
        };

        io.emit('receive_message', payload);
        respond({ ok: true, message: payload });
      } catch (err) {
        console.error('[Socket new_message]', err);
        respond({ ok: false, error: 'Failed to send message.' });
      }
    });

    socket.on('admin_status_update', async (data, ack) => {
      const respond = typeof ack === 'function' ? ack : () => {};
      try {
        if (!socket.data.isAdmin) {
          return respond({ ok: false, error: 'Unauthorized.' });
        }
        if (typeof data?.publicChatEnabled !== 'boolean') {
          return respond({ ok: false, error: 'Invalid status value.' });
        }

        const updated = await Settings.findOneAndUpdate(
          { key: 'global' },
          {
            $set: {
              publicChatEnabled: data.publicChatEnabled,
              updatedAt: new Date(),
            },
          },
          { upsert: true, new: true }
        ).lean();

        const statusPayload = {
          publicChatEnabled: updated.publicChatEnabled,
          updatedAt: updated.updatedAt,
        };

        io.emit('chat_status_changed', statusPayload);
        respond({ ok: true, ...statusPayload });
      } catch (err) {
        console.error('[Socket admin_status_update]', err);
        respond({ ok: false, error: 'Failed to update chat status.' });
      }
    });

    socket.on('disconnect', () => {
      io.emit('user_disconnected', { connectedUsers: io.engine.clientsCount });
    });
  });

  server.listen(port, hostname, () => {
    console.log(`> Ready on http://localhost:${port}`);
  });
});

