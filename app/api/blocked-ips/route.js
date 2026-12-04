import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import BlockedIP from '@/models/BlockedIP';
import { isAdminRequest } from '@/lib/auth';

export async function POST(request) {
  try {
    const isAdmin = await isAdminRequest(request);
    if (!isAdmin) {
      return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
    }

    const body = await request.json();
    const ip = typeof body?.ip === 'string' ? body.ip.trim() : '';
    const action = body?.action;

    if (!ip || (action !== 'block' && action !== 'unblock')) {
      return NextResponse.json({ error: 'Invalid IP or action.' }, { status: 400 });
    }

    await connectDB();

    if (action === 'block') {
      await BlockedIP.updateOne({ ip }, { $setOnInsert: { ip, createdAt: new Date() } }, { upsert: true });
    } else {
      await BlockedIP.deleteOne({ ip });
    }

    const blocked = action === 'block';

    // Notify any connected sockets with this IP in real time
    if (global._io) {
      for (const [, sock] of global._io.sockets.sockets) {
        if (sock.data?.ip === ip && !sock.data?.isAdmin) {
          sock.emit('ip_blocked', { blocked });
        }
      }
    }

    return NextResponse.json({ ip, blocked });
  } catch (err) {
    console.error('[API /blocked-ips POST]', err);
    return NextResponse.json({ error: 'Failed to update block status.' }, { status: 500 });
  }
}

