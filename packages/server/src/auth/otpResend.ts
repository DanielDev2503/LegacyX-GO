import {
  fetchWithTimeout,
  getErrorMessage,
  getUpstreamHttpTimeoutMs,
  isTimeoutError,
  readResponseTextSafe
} from '../upstreamHttp.js';

export async function sendSupabaseVerificationResend(params: {
  supabaseUrl: string;
  headers: Record<string, string>;
  email: string;
}): Promise<{
  success: boolean;
  emailDelivered?: boolean;
  statusCode?: number;
  error?: string;
}> {
  let supResendRes: Response;
  try {
    supResendRes = await fetchWithTimeout(
      `${params.supabaseUrl}/auth/v1/resend`,
      {
        method: 'POST',
        headers: params.headers,
        body: JSON.stringify({
          type: 'signup',
          email: params.email
        })
      },
      getUpstreamHttpTimeoutMs()
    );
  } catch (err: unknown) {
    console.warn('[AuthService] Supabase resend error:', err);
    return {
      success: false,
      error: isTimeoutError(err)
        ? 'Tiempo de espera agotado al reenviar el código.'
        : getErrorMessage(err) || 'No se pudo reenviar el código.'
    };
  }

  if (supResendRes.status === 429) {
    return {
      success: false,
      statusCode: 429,
      error: 'Por seguridad, debes esperar 60 segundos antes de reenviar el código.'
    };
  }

  if (!supResendRes.ok) {
    const errText = await readResponseTextSafe(supResendRes).catch(() => '');
    console.warn(`[AuthService] Supabase resend failed (${supResendRes.status}): ${errText}`);
    return {
      success: false,
      error: 'No se pudo reenviar el código de verificación. Inténtalo nuevamente en unos minutos.'
    };
  }

  return {
    success: true,
    emailDelivered: true
  };
}
