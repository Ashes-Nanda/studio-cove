"use server";

import { waitlistSchema, type WaitlistInput } from "./waitlist-schema";

const NOTION_API_URL = "https://api.notion.com/v1";
const NOTION_VERSION = "2022-06-28";
const DEFAULT_WAITLIST_DATABASE_ID = "369cae9d-bc58-80fd-bcf0-feb160b8165f";

function formatInstagramUrl(value: string): string {
  const cleaned = value.trim().replace(/^@+/, "");
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  if (/^(?:www\.)?instagram\.com\//i.test(cleaned)) return `https://${cleaned}`;
  return `https://instagram.com/${encodeURIComponent(cleaned)}`;
}

async function writeToNotion(data: WaitlistInput) {
  const NOTION_API_KEY = process.env.NOTION_API_KEY;
  const databaseId = process.env.NOTION_WAITLIST_DATABASE_ID || DEFAULT_WAITLIST_DATABASE_ID;

  if (!NOTION_API_KEY || !databaseId) {
    console.warn("[waitlist] Notion not yet configured. Submission stored to logs only.", {
      ...data,
      missing: {
        NOTION_API_KEY: !NOTION_API_KEY,
        NOTION_WAITLIST_DATABASE_ID: !databaseId,
      },
    });
    return { delivered: false as const };
  }

  const phoneDigits = data.number.replace(/\D/g, "");
  const phoneNumber = phoneDigits ? Number(phoneDigits) : null;

  const res = await fetch(`${NOTION_API_URL}/pages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${NOTION_API_KEY}`,
      "Notion-Version": NOTION_VERSION,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      parent: { database_id: databaseId },
      properties: {
        Name: { title: [{ text: { content: data.name } }] },
        "Phone Number": {
          number: phoneNumber !== null && Number.isSafeInteger(phoneNumber) ? phoneNumber : null,
        },
        "Company Name": { rich_text: [{ text: { content: data.companyName } }] },
        "Company Instagram Handle": {
          url: formatInstagramUrl(data.companyInstagram),
        },
        "Services you are looking for": {
          rich_text: [{ text: { content: data.service } }],
        },
      },
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Notion API failed [${res.status}]: ${body}`);
  }
  return { delivered: true as const };
}

export async function submitWaitlist(input: unknown) {
  // Honeypot: the hidden "website" field is only ever filled by bots; fake success so they move on.
  if ((input as { website?: unknown } | null)?.website)
    return { ok: true as const, delivered: false };
  const parsed = waitlistSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      delivered: false,
      error: parsed.error.issues[0]?.message ?? "Invalid submission.",
    };
  }
  try {
    const result = await writeToNotion(parsed.data);
    return { ok: true as const, delivered: result.delivered };
  } catch (err) {
    console.error("[waitlist] submission failed", err);
    return {
      ok: false as const,
      delivered: false,
      error: "We couldn't reach the studio inbox. Please email us instead.",
    };
  }
}
