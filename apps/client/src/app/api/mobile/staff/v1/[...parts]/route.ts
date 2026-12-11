import { mobileStaffRequest } from '../../../../../../lib/mobile-staff-route';

export const dynamic = 'force-dynamic';
interface Context { params: Promise<{ parts: string[] }> }
async function handle(request: Request, context: Context): Promise<Response> {
  return mobileStaffRequest(request, (await context.params).parts);
}
export { handle as GET, handle as POST, handle as DELETE, handle as OPTIONS };
