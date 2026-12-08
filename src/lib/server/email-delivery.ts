import 'server-only';

import { sendResendEmail } from '@/lib/resend-email-core';
import { getEmailSettings } from './system-config';

export async function sendEmail(input: {
  to: string;
  subject: string;
  text: string;
}) {
  await sendResendEmail(getEmailSettings(), input);
}
