import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/auth';

export async function GET(request) {
  const authenticated = await isAdminRequest(request);
  return NextResponse.json({ authenticated });
}

