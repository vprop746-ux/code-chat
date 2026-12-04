import { NextResponse } from 'next/server';
import {
  COOKIE_NAME,
  verifyAdminPassword,
  signAdminToken,
  checkRateLimit,
} from '@/lib/auth';

export async function POST(request) {
  try {
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    const rl = checkRateLimit(`login:${ip}`, 5, 15 * 60 * 1000);

    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many login attempts. Try again in ${rl.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const body = await request.json();
    const password = body?.password;

    const valid = await verifyAdminPassword(password);
    if (!valid) {
      return NextResponse.json({ error: 'Incorrect password.' }, { status: 401 });
    }

    const token = await signAdminToken();
    const response = NextResponse.json({ authenticated: true });

    response.cookies.set(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24, // 24 hours
    });

    return response;
  } catch (err) {
    console.error('[API /auth/login POST]', err);
    return NextResponse.json({ error: 'Authentication failed.' }, { status: 500 });
  }
}

