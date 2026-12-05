import nodemailer from 'nodemailer';
import { env } from '../../../shared/config/env.js';

function getTransport() {
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) {
    throw new Error('Email delivery is not configured; set SMTP_HOST, SMTP_USER, and SMTP_PASS');
  }

  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS }
  });
}

export async function sendCode(email: string, subject: string, code: string): Promise<void> {
  await getTransport().sendMail({
    from: env.SMTP_FROM,
    to: email,
    subject,
    text: `Your Social App verification code is ${code}. It expires in ${env.OTP_TTL_MINUTES} minutes.`
  });
}
