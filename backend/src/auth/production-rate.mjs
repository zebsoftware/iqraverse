import {createHmac} from 'node:crypto';
// Global + per-account budgets shared by replicas. No forwarded IP is trusted.
// Global cap also bounds the number of per-identity rows; remove expired windows.
const budgets={google:[60,8],'google-account':[60,8],register:[20,3],login:[60,8],refresh:[180,30],logout:[120,20],'verify-email':[30,8],'resend-verification':[20,2],'forgot-password':[20,2],'reset-password':[20,5],'mock-recovery':[20,5]};
export async function takeAuthBudget(prisma,operation,identity,secret){
 const b=budgets[operation];if(!b)throw Error('Unknown auth operation');
 return prisma.$transaction(async tx=>{
  // Shared advisory lock keeps global and individual counters atomic and bounded.
  await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(37123002)`;
  const {bucket}=(await tx.$queryRaw`SELECT date_trunc('minute',clock_timestamp()) AS bucket`)[0];
  await tx.$executeRaw`DELETE FROM auth_rate_windows WHERE window_start < ${bucket}::timestamptz`;
  async function increment(key,limit){
   const rows=await tx.$queryRaw`INSERT INTO auth_rate_windows (operation, identity_key, window_start, attempts)
     VALUES (${operation},${key},${bucket}::timestamptz,1)
     ON CONFLICT (operation,identity_key,window_start) DO UPDATE SET attempts=auth_rate_windows.attempts+1
     WHERE auth_rate_windows.attempts < ${limit} RETURNING attempts`;
   return rows.length===1;
  }
  if(!await increment('global',b[0]))return false;
  if(typeof identity!=='string'||!identity)return true;
  const key=createHmac('sha256',secret).update(identity).digest('hex');
  return increment(key,b[1]);
 },{timeout:5000});
}
