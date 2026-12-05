import { createLineWebhookHandler, productionIntent } from '../../../../lib/line-bot';
import { assessLocation, formatAssessmentText } from '../../../../lib/water-assessment-service';

export const runtime = 'nodejs';
export const maxDuration = 60;

// A single warm invocation shares only best-effort in-memory duplicate suppression.
const handle = createLineWebhookHandler({
  secret: process.env.LINE_CHANNEL_SECRET,
  accessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN,
  assess: assessLocation,
  format: formatAssessmentText,
  interpret: productionIntent,
});

export async function POST(request: Request): Promise<Response> {
  return await handle(request);
}
