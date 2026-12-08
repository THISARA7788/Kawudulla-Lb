const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST || 'sandbox.smtp.mailtrap.io',
  port: parseInt(process.env.EMAIL_PORT, 10) || 2525,
  secure: parseInt(process.env.EMAIL_PORT, 10) === 465,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASSWORD,
  },
});

/**
 * Wraps email body content in a clean Kawudulla Library HTML layout.
 */
const buildLibraryEmailHtml = ({ title, greeting, bodyHtml, footerNote }) => `
  <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 580px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; background: #ffffff;">
    <div style="background: linear-gradient(135deg, #881337, #be123c); color: #ffffff; padding: 20px 24px;">
      <h2 style="margin: 0; font-size: 19px;">Kawudulla Library Management System</h2>
      <p style="margin: 4px 0 0; font-size: 13px; opacity: 0.9;">${title}</p>
    </div>
    <div style="padding: 24px; color: #1e293b; font-size: 14px; line-height: 1.6;">
      <p style="margin-top: 0;">Hello <strong>${greeting}</strong>,</p>
      ${bodyHtml}
      ${footerNote ? `<p style="margin-top: 18px; font-size: 12.5px; color: #64748b;">${footerNote}</p>` : ''}
    </div>
    <div style="background: #f8fafc; padding: 12px 24px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; text-align: center;">
      This is an automated message from Kawudulla Library Management System.
    </div>
  </div>
`;

/**
 * Sends an email safely without ever throwing or blocking the API response.
 */
const sendEmail = async ({ to, subject, html, text }) => {
  if (!to || !process.env.EMAIL_USER || !process.env.EMAIL_PASSWORD) {
    return false;
  }
  try {
    await transporter.sendMail({
      from: `"Kawudulla Library System" <${process.env.EMAIL_USER}>`,
      to,
      subject,
      text,
      html,
    });
    return true;
  } catch (err) {
    console.error(`Email send failed (${subject} -> ${to}):`, err.message);
    return false;
  }
};

module.exports = { sendEmail, buildLibraryEmailHtml };
