import emailjs from '@emailjs/browser';

export const OTP_EXPIRY_MS = 5 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;

export interface SendRecoveryOtpResult {
  mode: 'emailjs' | 'test';
  testOtpCode?: string;
}

export function getEmailJsConfig() {
  const serviceId = (import.meta.env.VITE_EMAILJS_SERVICE_ID ?? '').trim();
  const templateId = (import.meta.env.VITE_EMAILJS_TEMPLATE_ID ?? '').trim();
  const publicKey = (import.meta.env.VITE_EMAILJS_PUBLIC_KEY ?? '').trim();
  return { serviceId, templateId, publicKey };
}

export function isEmailJsConfigured(): boolean {
  const { serviceId, templateId, publicKey } = getEmailJsConfig();
  return Boolean(serviceId && templateId && publicKey);
}

/**
 * Generates a cryptographically random 6-digit numeric OTP (100000 - 999999)
 * using rejection sampling over Web Crypto API to avoid modulo bias.
 */
export function generateSixDigitOtp(): string {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const range = 900000;
    const maxUnbiased = Math.floor(0xffffffff / range) * range;
    const buf = new Uint32Array(1);
    let value = 0;
    do {
      window.crypto.getRandomValues(buf);
      value = buf[0];
    } while (value >= maxUnbiased);
    return String(100000 + (value % range));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export async function sendRecoveryOtpEmail(
  toGmail: string,
  otpCode: string
): Promise<SendRecoveryOtpResult> {
  const { serviceId, templateId, publicKey } = getEmailJsConfig();

  if (!serviceId || !templateId || !publicKey) {
    return {
      mode: 'test',
      testOtpCode: otpCode,
    };
  }

  await emailjs.send(
    serviceId,
    templateId,
    {
      to_email: toGmail,
      otp_code: otpCode,
      app_name: 'DakBox',
    },
    { publicKey }
  );

  return {
    mode: 'emailjs',
  };
}
