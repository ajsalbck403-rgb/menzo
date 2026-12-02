const nodemailer = require("nodemailer");

let transporter;

// Created on first use so .env is already loaded
function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });
  }
  return transporter;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function layout(title, bodyHtml) {
  return `
  <div style="background:#f8f7f3;padding:32px 16px;font-family:Arial,sans-serif;color:#171717;">
    <div style="max-width:440px;margin:0 auto;background:#ffffff;padding:32px;border:1px solid #dedbd2;">
      <p style="letter-spacing:4px;font-size:16px;margin:0 0 24px;font-family:Georgia,serif;">MENZO</p>
      <h2 style="font-family:Georgia,serif;font-weight:500;font-size:24px;margin:0 0 12px;">${title}</h2>
      ${bodyHtml}
      <p style="font-size:11px;color:#73776b;margin:28px 0 0;">If you did not request this, you can ignore this email.</p>
    </div>
  </div>`;
}

async function sendMail({ to, subject, text, html }) {
  await getTransporter().sendMail({
    from: `"MENZO" <${process.env.EMAIL_USER}>`,
    to,
    subject,
    text,
    html,
  });
}

function sendOtpEmail(to, name, otp) {
  return sendMail({
    to,
    subject: "Your MENZO verification code",
    text: `Hi ${name}, your MENZO verification code is ${otp}. It expires in 10 minutes.`,
    html: layout(
      "Verify your email",
      `<p style="font-size:14px;line-height:1.5;margin:0 0 20px;">Hi ${escapeHtml(name)}, use this code to verify your email. It expires in 10 minutes.</p>
       <p style="font-size:32px;letter-spacing:8px;font-weight:bold;margin:0;">${otp}</p>`
    ),
  });
}

function sendResetEmail(to, name, link) {
  return sendMail({
    to,
    subject: "Reset your MENZO password",
    text: `Hi ${name}, reset your MENZO password using this link (valid for 15 minutes): ${link}`,
    html: layout(
      "Reset your password",
      `<p style="font-size:14px;line-height:1.5;margin:0 0 20px;">Hi ${escapeHtml(name)}, click the button below to choose a new password. The link works for 15 minutes.</p>
       <a href="${link}" style="display:inline-block;background:#171717;color:#f8f7f3;text-decoration:none;padding:14px 24px;font-size:12px;letter-spacing:1px;text-transform:uppercase;">Reset password</a>`
    ),
  });
}

module.exports = { sendOtpEmail, sendResetEmail };