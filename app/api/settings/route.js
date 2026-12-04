import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import Settings, { getChatSettings } from '@/models/Settings';
import Message from '@/models/Message';
import BlockedIP from '@/models/BlockedIP';
import { isAdminRequest, getRequestIP } from '@/lib/auth';

export async function GET(request) {
  try {
    await connectDB();
    const settings = await getChatSettings();
    const isAdmin = await isAdminRequest(request);

    if (!isAdmin) {
      const ip = getRequestIP(request);
      const isBlocked = Boolean(await BlockedIP.exists({ ip }));
      return NextResponse.json({
        publicChatEnabled: settings.publicChatEnabled,
        updatedAt: settings.updatedAt,
        isBlocked,
      });
    }

    const [totalMessages, totalAdminMessages, blockedDocs] = await Promise.all([
      Message.countDocuments(),
      Message.countDocuments({ isAdmin: true }),
      BlockedIP.find().sort({ createdAt: -1 }).lean(),
    ]);

    const connectedUsers = global._io ? global._io.engine.clientsCount : 0;
    const onlineUsers = global._getOnlineUsers ? global._getOnlineUsers() : [];
    const blockedIPs = blockedDocs.map((b) => b.ip);

    return NextResponse.json({
      publicChatEnabled: settings.publicChatEnabled,
      updatedAt: settings.updatedAt,
      stats: {
        totalMessages,
        totalAdminMessages,
        connectedUsers,
      },
      onlineUsers,
      blockedIPs,
    });
  } catch (err) {
    console.error('[API /settings GET]', err);
    return NextResponse.json({ error: 'Failed to load settings.' }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const isAdmin = await isAdminRequest(request);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
    }

    await connectDB();
    const body = await request.json();

    if (typeof body?.publicChatEnabled !== 'boolean') {
      return NextResponse.json(
        { error: 'publicChatEnabled must be a boolean.' },
        { status: 400 }
      );
    }

    const updated = await Settings.findOneAndUpdate(
      { key: 'global' },
      {
        $set: {
          publicChatEnabled: body.publicChatEnabled,
          updatedAt: new Date(),
        },
      },
      { upsert: true, new: true }
    ).lean();

    if (global._io) {
      global._io.emit('chat_status_changed', {
        publicChatEnabled: updated.publicChatEnabled,
        updatedAt: updated.updatedAt,
      });
    }

    return NextResponse.json({
      publicChatEnabled: updated.publicChatEnabled,
      updatedAt: updated.updatedAt,
    });
  } catch (err) {
    console.error('[API /settings PATCH]', err);
    return NextResponse.json({ error: 'Failed to update settings.' }, { status: 500 });
  }
}

