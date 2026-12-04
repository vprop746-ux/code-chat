import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import Message from '@/models/Message';
import { getChatSettings } from '@/models/Settings';
import BlockedIP from '@/models/BlockedIP';
import { isAdminRequest, checkRateLimit, getRequestIP } from '@/lib/auth';
import { validateAndSanitizeMessage } from '@/lib/validation';
import {
  getRecentMessages,
  setRecentMessages,
  pushRecentMessage,
  removeRecentMessage,
  clearRecentMessages,
} from '@/lib/recentCache';

export async function GET(request) {
  try {
    await connectDB();
    const isAdmin = await isAdminRequest(request);
    if (!isAdmin) {
      const ip = getRequestIP(request);
      const isBlocked = await BlockedIP.exists({ ip });
      if (isBlocked) {
        return NextResponse.json(
          { error: 'You have been blocked from this chat by the admin.', blocked: true },
          { status: 403 }
        );
      }
    }
    const { searchParams } = new URL(request.url);
    const before = searchParams.get('before');
    const limitParam = parseInt(searchParams.get('limit') || '50', 10);
    const limit = Math.min(Math.max(limitParam, 1), 100);

    // Instant in-memory delivery on single-server deployments (when Socket.IO is active).
    // On serverless (Vercel), always query MongoDB so lambdas never serve stale caches.
    if (!before && limit <= 10 && global._io) {
      const cached = getRecentMessages();
      if (cached) {
        return NextResponse.json({
          messages: cached.slice(-limit),
          hasMore: cached.length >= limit,
          nextCursor: cached.length > 0 ? cached[0].createdAt : null,
        });
      }
    }

    const query = {};
    if (before) {
      const beforeDate = new Date(before);
      if (!Number.isNaN(beforeDate.getTime())) {
        query.createdAt = { $lt: beforeDate };
      }
    }

    const docs = await Message.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .lean();

    const hasMore = docs.length > limit;
    const sliced = hasMore ? docs.slice(0, limit) : docs;
    // Reverse to chronological order (oldest -> newest)
    const messages = sliced.reverse().map((m) => ({
      _id: m._id.toString(),
      message: m.message,
      isAdmin: Boolean(m.isAdmin),
      description: m.description || '',
      createdAt: m.createdAt.toISOString(),
    }));

    const nextCursor = hasMore && messages.length > 0 ? messages[0].createdAt : null;

    if (!before && messages.length > 0) {
      setRecentMessages(messages);
    }

    return NextResponse.json({ messages, hasMore, nextCursor });
  } catch (err) {
    console.error('[API /messages GET]', err);
    return NextResponse.json({ error: 'Failed to load messages.' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const [, isAdmin] = await Promise.all([connectDB(), isAdminRequest(request)]);

    if (!isAdmin) {
      const ip = getRequestIP(request);
      const rl = checkRateLimit(`msg:${ip}`, 20, 10_000);
      if (!rl.allowed) {
        return NextResponse.json(
          { error: `Too many messages. Please wait ${rl.retryAfterSeconds}s.` },
          { status: 429 }
        );
      }

      const [isBlocked, settings] = await Promise.all([
        BlockedIP.exists({ ip }),
        getChatSettings(),
      ]);
      if (isBlocked) {
        return NextResponse.json(
          { error: 'You have been blocked from this chat by the admin.' },
          { status: 403 }
        );
      }
      if (!settings.publicChatEnabled) {
        return NextResponse.json(
          { error: 'Chat is temporarily disabled by the admin.' },
          { status: 403 }
        );
      }
    }

    const body = await request.json();
    const sendAsAdmin = Boolean(isAdmin && body?.asAdmin === true);
    const validation = validateAndSanitizeMessage(body?.message);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const description =
      sendAsAdmin && typeof body?.description === 'string'
        ? body.description.trim().slice(0, 200)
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

    pushRecentMessage(payload);

    if (global._io) {
      global._io.emit('receive_message', payload);
    }

    return NextResponse.json({ message: payload }, { status: 201 });
  } catch (err) {
    console.error('[API /messages POST]', err);
    return NextResponse.json({ error: 'Failed to send message.' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const isAdmin = await isAdminRequest(request);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const deleteAll = searchParams.get('all') === 'true';

    await connectDB();

    if (deleteAll) {
      await Message.deleteMany({});
      clearRecentMessages();
      if (global._io) {
        global._io.emit('all_messages_deleted');
      }
      return NextResponse.json({ deletedAll: true });
    }

    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Message ID is required.' }, { status: 400 });
    }

    const deleted = await Message.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json({ error: 'Message not found.' }, { status: 404 });
    }

    removeRecentMessage(id);

    if (global._io) {
      global._io.emit('message_deleted', { _id: id });
    }

    return NextResponse.json({ deleted: true, _id: id });
  } catch (err) {
    console.error('[API /messages DELETE]', err);
    return NextResponse.json({ error: 'Failed to delete message.' }, { status: 500 });
  }
}

