import { normalizeLocaleCode, type SupportedLocaleCode } from '@legacyx/core';

export interface OtpEmailContent {
  locale: SupportedLocaleCode;
  subject: string;
  html: string;
}

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const TEMPLATES: Record<
  SupportedLocaleCode,
  {
    header: string;
    subjectPrefix: string;
    greeting: (safeUser: string) => string;
    footer: string;
  }
> = {
  es: {
    header: 'LEGACYX-GO // VERIFICACIÓN',
    subjectPrefix: 'Tu código de verificación LegacyX-GO:',
    greeting: (safeUser) =>
      `Hola <strong>${safeUser}</strong>, ingresa este código de 6 dígitos en la aplicación web para activar tu cuenta competitiva:`,
    footer: 'Válido durante 15 minutos. Si no solicitaste esta cuenta, puedes ignorar este mensaje.'
  },
  en: {
    header: 'LEGACYX-GO // VERIFICATION',
    subjectPrefix: 'Your LegacyX-GO verification code:',
    greeting: (safeUser) =>
      `Hi <strong>${safeUser}</strong>, enter this 6-digit code in the app to activate your competitive account:`,
    footer:
      'Valid for 15 minutes. If you did not request this account, you can safely ignore this email.'
  },
  pt: {
    header: 'LEGACYX-GO // VERIFICAÇÃO',
    subjectPrefix: 'Seu código de verificação LegacyX-GO:',
    greeting: (safeUser) =>
      `Olá <strong>${safeUser}</strong>, digite este código de 6 dígitos no aplicativo para ativar sua conta competitiva:`,
    footer: 'Válido por 15 minutos. Se você não solicitou esta conta, pode ignorar esta mensagem.'
  }
};

export function buildOtpVerificationEmail(
  username: string,
  code: string,
  rawLocale?: string | null
): OtpEmailContent {
  const locale = normalizeLocaleCode(rawLocale);
  const tpl = TEMPLATES[locale];
  const safeUser = escapeHtml(username);
  const safeCode = escapeHtml(code);
  const subject = `${tpl.subjectPrefix} ${safeCode}`;
  const html = `<div style="font-family:sans-serif;background:#090d14;color:#e6edf3;padding:24px;border:1px solid #00e5ff;border-radius:8px;max-width:480px;margin:0 auto">
      <h2 style="color:#00e5ff;margin:0 0 12px;letter-spacing:1px">${tpl.header}</h2>
      <p style="color:#cbd5e1;font-size:15px;line-height:1.5">${tpl.greeting(safeUser)}</p>
      <div style="font-size:36px;font-weight:700;letter-spacing:10px;color:#ffd700;margin:24px 0;background:#05070a;padding:16px;text-align:center;border-radius:6px;border:1px dashed #ffd700">${safeCode}</div>
      <p style="font-size:13px;color:#8b949e;margin:0">${tpl.footer}</p>
    </div>`;
  return { locale, subject, html };
}
