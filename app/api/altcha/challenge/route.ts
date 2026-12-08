import {
  createAltchaChallenge,
  isCaptchaEnabled,
} from '@/components/captcha/altcha';

// A GET handler that reads no request data is prerendered at build otherwise.
export const dynamic = 'force-dynamic';

export async function GET() {
  if (!isCaptchaEnabled()) {
    return new Response(null, { status: 404 });
  }
  return Response.json(await createAltchaChallenge(), {
    headers: { 'Cache-Control': 'no-store' },
  });
}
