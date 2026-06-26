const http = require("http");
const fs = require("fs");
const path = require("path");
const nodemailer = require("nodemailer");
require("dotenv").config();

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, "public");

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml"
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 10000) {
        reject(new Error("Request body is too large."));
        req.destroy();
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function cleanField(value, maxLength) {
  return String(value || "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, maxLength);
}

function validateLead(input) {
  const lead = {
    username: cleanField(input.username, 80),
    email: cleanField(input.email, 120),
    phone: cleanField(input.phone, 40)
  };

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email);
  const phoneOk = /^[+()\-\s0-9]{7,40}$/.test(lead.phone);

  if (!lead.username || !emailOk || !phoneOk) {
    return { error: "Please provide a valid username, email, and phone number." };
  }

  return { lead };
}

async function sendTelegram(lead) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return { skipped: true };

  const text = [
    "New Homeland Grant signup",
    `Username: ${lead.username}`,
    `Email: ${lead.email}`,
    `Phone: ${lead.phone}`
  ].join("\n");

  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      disable_web_page_preview: true
    })
  });

  if (!response.ok) {
    throw new Error(`Telegram notification failed with status ${response.status}.`);
  }

  return { sent: true };
}

async function sendEmailGmail(lead) {
  const gmailUser = String(process.env.GMAIL_USER || "").trim();
  const gmailPass = String(process.env.GMAIL_PASS || "").trim().replace(/\s+/g, "");
  const recipient = String(process.env.EMAIL_TO || gmailUser).trim();

  if (!gmailUser || !gmailPass) return { skipped: true };

  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: {
      user: gmailUser,
      pass: gmailPass
    }
  });

  try {
    await transporter.verify();
  } catch (error) {
    throw new Error(`Gmail authentication failed: ${error.message}`);
  }

  const info = await transporter.sendMail({
    from: gmailUser,
    to: recipient,
    subject: "New Homeland Grant signup",
    text: [
      "New Homeland Grant signup",
      `Username: ${lead.username}`,
      `Email: ${lead.email}`,
      `Phone: ${lead.phone}`
    ].join("\n"),
    html: `
      <h3>New Homeland Grant signup</h3>
      <p><strong>Username:</strong> ${lead.username}</p>
      <p><strong>Email:</strong> ${lead.email}</p>
      <p><strong>Phone:</strong> ${lead.phone}</p>
    `
  });

  return { sent: true, messageId: info.messageId };
}

async function sendEmailWebhook(lead) {
  const webhookUrl = process.env.EMAIL_WEBHOOK_URL;
  if (!webhookUrl) return { skipped: true };

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: process.env.EMAIL_WEBHOOK_TOKEN
        ? `Bearer ${process.env.EMAIL_WEBHOOK_TOKEN}`
        : ""
    },
    body: JSON.stringify({
      subject: "New Homeland Grant signup",
      username: lead.username,
      email: lead.email,
      phone: lead.phone
    })
  });

  if (!response.ok) {
    throw new Error(`Email webhook failed with status ${response.status}.`);
  }

  return { sent: true };
}

async function handleSignup(req, res) {
  try {
    const rawBody = await readRequestBody(req);
    const parsed = JSON.parse(rawBody || "{}");
    const { lead, error } = validateLead(parsed);

    if (error) {
      sendJson(res, 422, { ok: false, message: error });
      return;
    }

    console.log("Signup data before sending:", lead);

    const deliveries = await Promise.allSettled([
      sendTelegram(lead),
      sendEmailGmail(lead),
      sendEmailWebhook(lead)
    ]);
    const sent = deliveries.some((delivery) => delivery.status === "fulfilled" && delivery.value.sent);
    const failed = deliveries.find((delivery) => delivery.status === "rejected");

    if (failed) {
      console.error(failed.reason);
    }

    if (!sent && !process.env.TELEGRAM_BOT_TOKEN && !process.env.EMAIL_WEBHOOK_URL && !process.env.GMAIL_USER && !process.env.GMAIL_PASS) {
      console.log("Signup received. Configure TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID, EMAIL_WEBHOOK_URL, or GMAIL_USER + GMAIL_PASS to forward it:", lead);
      sendJson(res, 202, {
        ok: true,
        message: "Signup received locally. Configure Telegram, Gmail, or webhook delivery on the server."
      });
      return;
    }

    if (!sent) {
      sendJson(res, 502, {
        ok: false,
        message: "Your signup was received, but notification delivery failed. Please try again shortly."
      });
      return;
    }

    sendJson(res, 200, { ok: true, message: "Your grant access request has been submitted." });
  } catch (error) {
    console.error(error);
    sendJson(res, 400, { ok: false, message: "We could not process that signup request." });
  }
}

function serveStatic(req, res) {
  const requestedUrl = new URL(req.url, `http://${req.headers.host}`);
  const pathname = requestedUrl.pathname === "/" ? "/index.html" : requestedUrl.pathname;
  const resolvedPath = path.normalize(path.join(PUBLIC_DIR, pathname));

  if (!resolvedPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(resolvedPath, (error, content) => {
    if (error) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    const contentType = mimeTypes[path.extname(resolvedPath).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": contentType });
    res.end(content);
  });
}

const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/api/signup") {
    handleSignup(req, res);
    return;
  }

  if (req.method === "GET" || req.method === "HEAD") {
    serveStatic(req, res);
    return;
  }

  sendJson(res, 405, { ok: false, message: "Method not allowed." });
});

server.listen(PORT, () => {
  console.log(`Homeland Grant site running at http://localhost:${PORT}`);
});
