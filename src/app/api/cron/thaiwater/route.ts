import {NextResponse} from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// This endpoint used to persist ThaiWater snapshots in PostgreSQL.
// Live data is available from the water-quality routes without a sync job.
export async function GET() {
  return NextResponse.json(
    {error: 'ThaiWater database sync has been retired; use the live water-quality endpoints.'},
    {status: 410, headers: {'Cache-Control': 'no-store'}},
  );
}
