import { DEPLOY_ENV } from '@/constants/env';
import { handleBeacon } from './handler';

// Node.js runtime (Next 16 deprecates the Edge Runtime; on Vercel it runs as a Fluid compute function).
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The head script's cookieless beacons, load_abandon and automation_visit (see handler.ts). */
export function POST(request: Request) {
  return handleBeacon(request, {
    env: {
      secret: process.env.GA_MP_API_SECRET,
      measurementId: process.env.NEXT_PUBLIC_GOOGLE_ANALYTICS_ID,
      deployEnv: DEPLOY_ENV,
    },
  });
}
