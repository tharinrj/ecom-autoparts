const nodemailer = require('nodemailer');
const mailConfig = require('../config/mail');

function isProd() {
  return String(process.env.NODE_ENV || '').toLowerCase() === 'production';
}

function createTransporter() {
  if (!mailConfig.isConfigured()) return null;

  return nodemailer.createTransport(mailConfig.getMailConfig());
}

function logMailBody({ text, html }) {
  const body = text || (html && html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(head|script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/<br\b[^>]*>|<\/(?:p|div|li|h[1-6]|tr)\s*>/gi, '\n')
    .replace(/<\/?[a-z](?:[^>'"]|"[^"]*"|'[^']*')*>|<!doctype[^>]*>/gi, '')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .trim());

  if (body) console.log(body);
}

async function sendMail({ to, subject, text, html }) {
  const transporter = createTransporter();

  // Dev-safe fallback: log emails if SMTP isn't configured.
  if (!transporter) {
    if (isProd()) {
      throw new Error(mailConfig.describeMissing());
    }
    logMailBody({ text, html });
    return { delivered: false };
  }

  try {
    await transporter.sendMail({
      from: mailConfig.getFromAddress(),
      to,
      subject,
      text,
      html,
    });
  } catch (err) {
    // Configured-but-broken SMTP (revoked credentials, host unreachable) used to be
    // indistinguishable from a working mailbox: signup would hand the user an OTP screen
    // for a code nobody could read. Outside production, fall back to the same log path we
    // use when SMTP is absent so the flow stays completable locally.
    if (isProd()) throw err;
    logMailBody({ text, html });
    return { delivered: false };
  }

  if (!isProd()) logMailBody({ text, html });
  return { delivered: true };
}

async function sendSignupOtpEmail({ to, otp, minutesValid = 10 }) {
  const AccountTemplates = require('./emails/templates/AccountTemplates');
  const subject = 'Your AutoMatrix verification code';
  const text =
    `Your verification code is: ${otp}\n\n` +
    `This code expires in ${minutesValid} minutes.\n\n` +
    `If you didn't request this, you can ignore this email.`;

  const html = AccountTemplates.accountVerificationTemplate({
    customerName: 'Customer',
    otp: otp,
    minutesValid: minutesValid
  });

  return sendMail({ to, subject, text, html });
}

// Sent once the emailed OTP has been confirmed, so it doubles as proof to the customer
// that the address they registered with actually receives our mail.
async function sendWelcomeEmail({ to, customerName }) {
  const AccountTemplates = require('./emails/templates/AccountTemplates');
  const name = customerName || 'there';
  const subject = 'Welcome to AutoMatrix - your account is ready';
  const text =
    `Hi ${name},\n\n` +
    `Your AutoMatrix account is verified and ready to use. You can sign in with this ` +
    `email address and start browsing parts right away.\n\n` +
    `Happy motoring,\nThe AutoMatrix team`;

  const html = AccountTemplates.welcomeTemplate({ customerName: name });

  return sendMail({ to, subject, text, html });
}

async function sendPasswordReset(email, resetLink) {
  const subject = 'Password Reset Request';
  const html = `
            <h1>Password Reset</h1>
            <p>You requested a password reset. Click the link below to reset your password:</p>
            <a href="${resetLink}">${resetLink}</a>
            <p>This link is valid for 1 hour.</p>
            <p>If you didn't request this, please ignore this email.</p>
        `;
  return sendMail({ to: email, subject, html });
}

module.exports = {
  sendMail,
  sendSignupOtpEmail,
  sendWelcomeEmail,
  sendPasswordReset,
};
