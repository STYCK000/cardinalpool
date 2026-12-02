import nodemailer from 'nodemailer';
import { ALLOWED_EMAIL_DOMAINS } from '../config/constants';
import { env } from '../config/env';
import { escapeHtml } from '../utils/validation';

export interface EmailValidationResult {
  valid: boolean;
  inferredRole?: 'STUDENT' | 'FACULTY';
  reason?: string;
}

/**
 * Strictly validates that an email belongs to Mapúa University:
 *   - Students: @mymail.mapua.edu.ph
 *   - Faculty / Employees: @mapua.edu.ph
 */
export function validateMapuaEmail(email: string): EmailValidationResult {
  const normalized = email.trim().toLowerCase();
  const parts = normalized.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: 'Invalid email address format.' };
  }

  const domain = parts[1];
  if (domain === ALLOWED_EMAIL_DOMAINS.STUDENT) {
    return { valid: true, inferredRole: 'STUDENT' };
  }
  if (domain === ALLOWED_EMAIL_DOMAINS.FACULTY) {
    return { valid: true, inferredRole: 'FACULTY' };
  }

  return {
    valid: false,
    reason:
      'Access is restricted to Mapúa University students (@mymail.mapua.edu.ph) and faculty (@mapua.edu.ph).',
  };
}

const transporter = nodemailer.createTransport({
  host: env.smtpHost,
  port: env.smtpPort,
  secure: env.smtpSecure,
  ...(env.smtpUser && env.smtpPass
    ? { auth: { user: env.smtpUser, pass: env.smtpPass } }
    : {}),
});

export async function sendVerificationEmail(params: {
  to: string;
  fullName: string;
  token: string;
  otp?: string;
}): Promise<{ verificationUrl: string; delivered: boolean }> {
  const verificationUrl = `${env.frontendUrl}/verify-email?token=${encodeURIComponent(params.token)}`;
  const safeName = escapeHtml(params.fullName);
  const safeOtp = params.otp ? escapeHtml(params.otp) : '';
  const otpBlock = safeOtp
    ? `<div style="margin: 20px 0; padding: 16px; background: #131111; color: #F5B841; border-radius: 10px; text-align: center; font-family: monospace; font-size: 28px; font-weight: 700; letter-spacing: 0.25em;">${safeOtp}</div>`
    : '';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, Inter, Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
      <div style="background: #8F161D; color: #FFFFFF; padding: 20px 24px;">
        <h2 style="margin: 0; font-size: 20px;">CardiRide — Mapúa University Carpool</h2>
      </div>
      <div style="padding: 24px; color: #1F2937;">
        <p>Hi <strong>${safeName}</strong>,</p>
        <p>Welcome to CardiRide! Enter the 6-digit verification code below or click the link to verify your Mapúa University institutional email and activate your <strong>100 Cardinal Tickets</strong> welcome balance.</p>
        ${otpBlock}
        <p style="margin: 24px 0;">
          <a href="${verificationUrl}" style="background: #8F161D; color: #FFFFFF; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: 600;">
            Verify Institutional Email
          </a>
        </p>
        <p style="font-size: 13px; color: #6B7280;">Or copy this link into your browser:<br/>${escapeHtml(verificationUrl)}</p>
        <p style="font-size: 12px; color: #6B7280; margin-top: 24px;">This code expires in 30 minutes. All rides serve Mapúa University Intramuros (658 Muralla St).</p>
      </div>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: env.emailFrom,
      to: params.to,
      subject: 'Verify your Mapúa University email for CardiRide',
      html,
    });
    return { verificationUrl, delivered: true };
  } catch (err) {
    if (!env.isProduction) {
      console.warn('[EmailService] SMTP unavailable in dev; verification link:', verificationUrl);
    } else {
      console.error('[EmailService] Production SMTP delivery failed for verification email:', (err as Error).message);
    }
    return { verificationUrl, delivered: false };
  }
}

export async function sendPasswordResetEmail(params: {
  to: string;
  fullName: string;
  otp: string;
}): Promise<{ delivered: boolean }> {
  const safeName = escapeHtml(params.fullName);
  const safeOtp = escapeHtml(params.otp);
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, Inter, Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
      <div style="background: #8F161D; color: #FFFFFF; padding: 20px 24px;">
        <h2 style="margin: 0; font-size: 20px;">CardiRide — Password Reset Code</h2>
      </div>
      <div style="padding: 24px; color: #1F2937;">
        <p>Hi <strong>${safeName}</strong>,</p>
        <p>We received a request to reset your CardiRide password. Enter this 6-digit code in the app to choose a new password:</p>
        <div style="margin: 20px 0; padding: 16px; background: #131111; color: #F5B841; border-radius: 10px; text-align: center; font-family: monospace; font-size: 28px; font-weight: 700; letter-spacing: 0.25em;">${safeOtp}</div>
        <p style="font-size: 13px; color: #6B7280;">This code expires in 15 minutes and can only be attempted 5 times. If you did not request a password reset, you can safely ignore this email.</p>
      </div>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: env.emailFrom,
      to: params.to,
      subject: 'Your CardiRide password reset code',
      html,
    });
    return { delivered: true };
  } catch (err) {
    if (!env.isProduction) {
      console.warn('[EmailService] SMTP unavailable in dev; password reset OTP generated for', params.to);
    } else {
      console.error('[EmailService] Production SMTP delivery failed for password reset:', (err as Error).message);
    }
    return { delivered: false };
  }
}
