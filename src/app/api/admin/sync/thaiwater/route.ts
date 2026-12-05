import {NextResponse} from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// The former manual action only triggered the retired PostgreSQL sync.
export async function POST() {
  return NextResponse.json(
    {error: 'ThaiWater database sync has been retired; use the live water-quality endpoints.'},
    {status: 410, headers: {'Cache-Control': 'no-store'}},
  );
}
