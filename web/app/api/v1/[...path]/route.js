import { studentProxy } from '../../../../lib/student-proxy.mjs';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = (request) => studentProxy(request);
export const POST = GET;
export const PUT = GET;
export const PATCH = GET;
