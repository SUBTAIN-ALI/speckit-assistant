import { NextRequest, NextResponse } from 'next/server';
import { isSessionConnected } from '@/server/wsRelay';

export async function GET(req: NextRequest) {
  const sessionId = req.cookies.get('sr-session')?.value;

  if (!sessionId) {
    return NextResponse.json({ status: 'no-session' });
  }

  const connected = isSessionConnected(sessionId);

  return NextResponse.json({
    status: connected ? 'connected' : 'disconnected',
    sessionId,
  });
}
