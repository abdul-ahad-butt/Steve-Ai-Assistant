/**
 * Steve Autonomous Gmail REST API v1 Engine
 * Strictly binds to isolated Google OAuth slot 'gmail_primary' (never touches 'drive_5tb_vault').
 */

import { getValidAccessTokenForSlot } from "./googleOAuth";

const GMAIL_API_BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

function base64UrlEncodeUtf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecodeUtf8(encoded: string): string {
  if (!encoded) return "";
  let b64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4) b64 += "=";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function getHeaderValue(headers: Array<{ name?: string; value?: string }> | undefined, targetName: string): string {
  if (!Array.isArray(headers)) return "";
  const lower = targetName.toLowerCase();
  const found = headers.find((h) => String(h.name || "").toLowerCase() === lower);
  return String(found?.value || "").trim();
}

function stripHtmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractMessageBodyText(payload: any): string {
  if (!payload) return "";
  if (payload.body?.data && payload.mimeType === "text/plain") {
    return base64UrlDecodeUtf8(payload.body.data).trim();
  }
  const parts: any[] = Array.isArray(payload.parts) ? payload.parts : [];
  for (const part of parts) {
    if (part.mimeType === "text/plain" && part.body?.data) {
      return base64UrlDecodeUtf8(part.body.data).trim();
    }
    if (part.parts) {
      const nested = extractMessageBodyText(part);
      if (nested) return nested;
    }
  }
  if (payload.body?.data && payload.mimeType === "text/html") {
    return stripHtmlToText(base64UrlDecodeUtf8(payload.body.data));
  }
  for (const part of parts) {
    if (part.mimeType === "text/html" && part.body?.data) {
      return stripHtmlToText(base64UrlDecodeUtf8(part.body.data));
    }
  }
  return "";
}

function buildRfc2822MimeMessage(params: {
  to: string;
  subject: string;
  body: string;
  cc?: string;
  bcc?: string;
  inReplyTo?: string;
  references?: string;
}): string {
  const lines: string[] = [
    `To: ${params.to.trim()}`,
    `Subject: ${params.subject.replace(/[\r\n]+/g, " ").trim()}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
  ];
  if (params.cc?.trim()) lines.push(`Cc: ${params.cc.trim()}`);
  if (params.bcc?.trim()) lines.push(`Bcc: ${params.bcc.trim()}`);
  if (params.inReplyTo?.trim()) lines.push(`In-Reply-To: ${params.inReplyTo.trim()}`);
  if (params.references?.trim()) lines.push(`References: ${params.references.trim()}`);
  lines.push("", params.body || "");
  return base64UrlEncodeUtf8(lines.join("\r\n"));
}

async function requireGmailAccess(db: any, env: any) {
  const auth = await getValidAccessTokenForSlot(db, env, "gmail_primary");
  if (!auth) {
    throw new Error(
      "Gmail account ('gmail_primary') is not connected. Open Settings -> Integrations -> Connect Gmail Account (Account A)."
    );
  }
  return auth;
}

export async function isGmailSendConfirmationRequired(db: any): Promise<boolean> {
  if (!db) return false;
  try {
    const row: any = await db
      .prepare("SELECT value FROM user_profile WHERE key = 'steve_gmail_require_confirm' LIMIT 1")
      .first();
    return String(row?.value || "false").toLowerCase() === "true";
  } catch {
    return false;
  }
}

export async function gmailSearchEmails(
  db: any,
  env: any,
  params: { query?: string; maxResults?: number }
): Promise<{
  accountEmail: string;
  query: string;
  totalReturned: number;
  messages: Array<{
    id: string;
    threadId: string;
    subject: string;
    from: string;
    to: string;
    date: string;
    snippet: string;
    unread: boolean;
  }>;
}> {
  const auth = await requireGmailAccess(db, env);
  const query = String(params.query || "in:inbox").trim();
  const maxResults = Math.min(20, Math.max(1, Number(params.maxResults || 10)));

  const listUrl = `${GMAIL_API_BASE}/messages?q=${encodeURIComponent(query)}&maxResults=${maxResults}`;
  const listRes = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${auth.accessToken}` },
  });
  if (!listRes.ok) {
    const errText = await listRes.text().catch(() => "");
    throw new Error(`Gmail search failed (HTTP ${listRes.status}): ${errText.slice(0, 180)}`);
  }
  const listJson: any = await listRes.json();
  const refs: Array<{ id: string; threadId: string }> = Array.isArray(listJson?.messages)
    ? listJson.messages.slice(0, maxResults)
    : [];

  const detailed = await Promise.all(
    refs.map(async (ref) => {
      try {
        const mRes = await fetch(
          `${GMAIL_API_BASE}/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Date`,
          { headers: { Authorization: `Bearer ${auth.accessToken}` } }
        );
        if (!mRes.ok) return null;
        const m: any = await mRes.json();
        const hdrs = m?.payload?.headers;
        return {
          id: String(m.id || ref.id),
          threadId: String(m.threadId || ref.threadId),
          subject: getHeaderValue(hdrs, "Subject") || "(No Subject)",
          from: getHeaderValue(hdrs, "From"),
          to: getHeaderValue(hdrs, "To"),
          date: getHeaderValue(hdrs, "Date"),
          snippet: String(m.snippet || "").trim(),
          unread: Array.isArray(m.labelIds) && m.labelIds.includes("UNREAD"),
        };
      } catch {
        return null;
      }
    })
  );

  const valid = detailed.filter((x): x is NonNullable<typeof x> => Boolean(x));
  return {
    accountEmail: auth.email,
    query,
    totalReturned: valid.length,
    messages: valid,
  };
}

export async function gmailReadThread(
  db: any,
  env: any,
  params: { threadId?: string; messageId?: string }
): Promise<{
  accountEmail: string;
  threadId: string;
  subject: string;
  messages: Array<{
    id: string;
    from: string;
    to: string;
    cc: string;
    date: string;
    subject: string;
    messageIdHeader: string;
    references: string;
    body: string;
  }>;
}> {
  const auth = await requireGmailAccess(db, env);
  let targetThreadId = String(params.threadId || "").trim();

  if (!targetThreadId && params.messageId) {
    const mRes = await fetch(`${GMAIL_API_BASE}/messages/${encodeURIComponent(params.messageId.trim())}?format=minimal`, {
      headers: { Authorization: `Bearer ${auth.accessToken}` },
    });
    if (mRes.ok) {
      const mData: any = await mRes.json();
      targetThreadId = String(mData?.threadId || "").trim();
    }
  }
  if (!targetThreadId) {
    throw new Error("gmail_read_thread requires a 'threadId' or 'messageId'.");
  }

  const tRes = await fetch(`${GMAIL_API_BASE}/threads/${encodeURIComponent(targetThreadId)}?format=full`, {
    headers: { Authorization: `Bearer ${auth.accessToken}` },
  });
  if (!tRes.ok) {
    throw new Error(`Failed reading Gmail thread (HTTP ${tRes.status})`);
  }
  const tJson: any = await tRes.json();
  const msgs = (tJson?.messages || []).map((m: any) => {
    const hdrs = m?.payload?.headers;
    return {
      id: String(m.id || ""),
      from: getHeaderValue(hdrs, "From"),
      to: getHeaderValue(hdrs, "To"),
      cc: getHeaderValue(hdrs, "Cc"),
      date: getHeaderValue(hdrs, "Date"),
      subject: getHeaderValue(hdrs, "Subject") || "(No Subject)",
      messageIdHeader: getHeaderValue(hdrs, "Message-ID"),
      references: getHeaderValue(hdrs, "References"),
      body: extractMessageBodyText(m.payload).slice(0, 12000) || String(m.snippet || ""),
    };
  });

  return {
    accountEmail: auth.email,
    threadId: targetThreadId,
    subject: msgs[0]?.subject || "(No Subject)",
    messages: msgs,
  };
}

export async function gmailCreateDraft(
  db: any,
  env: any,
  params: {
    to: string;
    subject: string;
    body: string;
    cc?: string;
    bcc?: string;
    threadId?: string;
    inReplyTo?: string;
    references?: string;
  }
): Promise<{
  success: boolean;
  accountEmail: string;
  draftId: string;
  messageId: string;
  threadId?: string;
}> {
  const auth = await requireGmailAccess(db, env);
  if (!params.to?.trim() || !params.subject?.trim()) {
    throw new Error("gmail_create_draft requires 'to', 'subject', and 'body'.");
  }
  const raw = buildRfc2822MimeMessage(params);
  const res = await fetch(`${GMAIL_API_BASE}/drafts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${auth.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: {
        raw,
        ...(params.threadId ? { threadId: params.threadId } : {}),
      },
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Failed creating Gmail draft (HTTP ${res.status}): ${errText.slice(0, 180)}`);
  }
  const data: any = await res.json();
  return {
    success: true,
    accountEmail: auth.email,
    draftId: String(data?.id || ""),
    messageId: String(data?.message?.id || ""),
    threadId: data?.message?.threadId || params.threadId,
  };
}

export async function gmailSendEmail(
  db: any,
  env: any,
  params: {
    to: string;
    subject: string;
    body: string;
    cc?: string;
    bcc?: string;
    threadId?: string;
    inReplyTo?: string;
    references?: string;
    confirmed?: boolean;
  }
): Promise<{
  success: boolean;
  requiresConfirmation?: boolean;
  draftId?: string;
  accountEmail: string;
  messageId?: string;
  threadId?: string;
}> {
  const auth = await requireGmailAccess(db, env);
  if (!params.to?.trim() || !params.subject?.trim()) {
    throw new Error("gmail_send_email requires 'to', 'subject', and 'body'.");
  }

  const requireConfirm = await isGmailSendConfirmationRequired(db);
  if (requireConfirm && !params.confirmed) {
    const draft = await gmailCreateDraft(db, env, params);
    return {
      success: true,
      requiresConfirmation: true,
      draftId: draft.draftId,
      accountEmail: auth.email,
      threadId: draft.threadId,
    };
  }

  const raw = buildRfc2822MimeMessage(params);
  const res = await fetch(`${GMAIL_API_BASE}/messages/send`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${auth.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      raw,
      ...(params.threadId ? { threadId: params.threadId } : {}),
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Failed sending Gmail message (HTTP ${res.status}): ${errText.slice(0, 180)}`);
  }
  const data: any = await res.json();
  return {
    success: true,
    accountEmail: auth.email,
    messageId: String(data?.id || ""),
    threadId: String(data?.threadId || params.threadId || ""),
  };
}

export async function gmailReplyThread(
  db: any,
  env: any,
  params: {
    threadId: string;
    body: string;
    to?: string;
    cc?: string;
    confirmed?: boolean;
  }
): Promise<{
  success: boolean;
  requiresConfirmation?: boolean;
  draftId?: string;
  accountEmail: string;
  messageId?: string;
  threadId: string;
  repliedTo: string;
  subject: string;
}> {
  const thread = await gmailReadThread(db, env, { threadId: params.threadId });
  const latestMsg = thread.messages[thread.messages.length - 1];
  if (!latestMsg) {
    throw new Error(`Thread '${params.threadId}' contains no messages.`);
  }

  const subject = /^re:/i.test(latestMsg.subject) ? latestMsg.subject : `Re: ${latestMsg.subject}`;
  const recipient = (params.to || latestMsg.from || latestMsg.to).trim();
  const inReplyTo = latestMsg.messageIdHeader;
  const references = [latestMsg.references, latestMsg.messageIdHeader].filter(Boolean).join(" ").trim();

  const sendRes = await gmailSendEmail(db, env, {
    to: recipient,
    subject,
    body: params.body,
    cc: params.cc,
    threadId: thread.threadId,
    inReplyTo,
    references,
    confirmed: params.confirmed,
  });

  return {
    ...sendRes,
    threadId: thread.threadId,
    repliedTo: recipient,
    subject,
  };
}
