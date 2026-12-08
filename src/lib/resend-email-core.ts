export type ResendSettings = {
  resendApiKey: string;
  fromAddress: string;
};

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
};

export async function sendResendEmail(
  settings: ResendSettings,
  email: OutgoingEmail,
  fetcher: typeof fetch = fetch,
) {
  if (!settings.resendApiKey || !settings.fromAddress) {
    throw new Error('EMAIL_DELIVERY_NOT_CONFIGURED');
  }

  const response = await fetcher('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${settings.resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: settings.fromAddress,
      to: [email.to],
      subject: email.subject,
      text: email.text,
    }),
  });

  if (!response.ok) {
    throw new Error(`RESEND_EMAIL_SEND_FAILED_${response.status}`);
  }
}
