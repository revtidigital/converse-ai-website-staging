import crypto from "node:crypto";

const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar";
const IST_OFFSET = "+05:30";

interface ServiceAccountCreds {
  clientEmail: string;
  privateKey: string;
  calendarId: string;
}

function getCalendarCreds(): ServiceAccountCreds | null {
  const calendarId = process.env.GOOGLE_CALENDAR_ID?.trim();
  if (!calendarId) return null;

  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    try {
      const parsed = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON) as {
        client_email?: string;
        private_key?: string;
      };
      if (parsed.client_email && parsed.private_key) {
        return {
          clientEmail: parsed.client_email,
          privateKey: parsed.private_key.replace(/\\n/g, "\n"),
          calendarId,
        };
      }
    } catch {
      return null;
    }
  }

  const clientEmail = process.env.GOOGLE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  if (!clientEmail || !privateKey) return null;

  return { clientEmail, privateKey, calendarId };
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

async function getGoogleAccessToken(creds: ServiceAccountCreds): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64Url(
    JSON.stringify({
      iss: creds.clientEmail,
      scope: CALENDAR_SCOPE,
      aud: "https://oauth2.googleapis.com/token",
      exp: now + 3600,
      iat: now,
    }),
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsigned);
  const signature = base64Url(signer.sign(creds.privateKey));
  const assertion = `${unsigned}.${signature}`;

  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`Google OAuth failed (${resp.status}): ${errText}`);
  }
  const json = (await resp.json()) as { access_token?: string };
  if (!json.access_token) throw new Error("Missing Google access_token");
  return json.access_token;
}

/**
 * Generates 30-min candidate business slots (10:00 to 18:30 IST) for a YYYY-MM-DD date.
 */
export function buildCandidateSlots(
  dateStr: string,
  busyRanges: Array<{ start: string; end: string }>,
): string[] {
  const slots: string[] = [];
  for (let hour = 10; hour <= 18; hour++) {
    for (const min of [0, 30]) {
      if (hour === 18 && min === 30) continue;
      const hh = String(hour).padStart(2, "0");
      const mm = String(min).padStart(2, "0");
      const startMs = Date.parse(`${dateStr}T${hh}:${mm}:00${IST_OFFSET}`);
      const endMs = startMs + 30 * 60 * 1000;
      const overlaps = busyRanges.some((b) => {
        const bStart = Date.parse(b.start);
        const bEnd = Date.parse(b.end);
        return startMs < bEnd && endMs > bStart;
      });
      if (!overlaps) {
        slots.push(`${hh}:${mm}`);
      }
    }
  }
  return slots;
}

export async function checkCalendarAvailability(dateStr: string): Promise<{
  configured: boolean;
  date: string;
  timezone: string;
  availableSlots: string[];
  note?: string;
}> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error("Date must be in YYYY-MM-DD format.");
  }

  const creds = getCalendarCreds();
  if (!creds) {
    return {
      configured: false,
      date: dateStr,
      timezone: "Asia/Kolkata",
      availableSlots: [],
      note: "Google Calendar API credentials are not configured on the server; direct the user to pick a slot in the on-screen Google Calendar widget.",
    };
  }

  const accessToken = await getGoogleAccessToken(creds);
  const timeMin = `${dateStr}T00:00:00${IST_OFFSET}`;
  const timeMax = `${dateStr}T23:59:59${IST_OFFSET}`;

  const fbResp = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      timeMin,
      timeMax,
      timeZone: "Asia/Kolkata",
      items: [{ id: creds.calendarId }],
    }),
  });

  if (!fbResp.ok) {
    const errText = await fbResp.text().catch(() => "");
    throw new Error(`Calendar freeBusy failed (${fbResp.status}): ${errText}`);
  }

  const fbJson = (await fbResp.json()) as {
    calendars?: Record<string, { busy?: Array<{ start: string; end: string }> }>;
  };
  const busy = fbJson.calendars?.[creds.calendarId]?.busy || [];
  const availableSlots = buildCandidateSlots(dateStr, busy);

  return {
    configured: true,
    date: dateStr,
    timezone: "Asia/Kolkata",
    availableSlots,
  };
}

export async function bookCalendarSlot(params: {
  fullName: string;
  email: string;
  date: string;
  time: string;
  phone?: string;
  notes?: string;
}): Promise<{
  configured: boolean;
  booked: boolean;
  eventId?: string;
  htmlLink?: string;
  startIso?: string;
  note?: string;
}> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
    throw new Error("Date must be YYYY-MM-DD.");
  }
  if (!/^\d{2}:\d{2}$/.test(params.time)) {
    throw new Error("Time must be HH:MM (24-hour IST, e.g. 14:30).");
  }

  const creds = getCalendarCreds();
  if (!creds) {
    return {
      configured: false,
      booked: false,
      note: "Google Calendar API credentials are not configured on the server; lead is saved and the on-screen Google Calendar scheduler can be used.",
    };
  }

  const accessToken = await getGoogleAccessToken(creds);
  const startIso = `${params.date}T${params.time}:00${IST_OFFSET}`;
  const endMs = Date.parse(startIso) + 30 * 60 * 1000;
  const endDate = new Date(endMs);
  // Format end in IST (+05:30)
  const istEnd = new Date(endMs + 330 * 60 * 1000).toISOString().slice(0, 19) + IST_OFFSET;

  const eventBody = {
    summary: `Converse AI Demo — ${params.fullName}`,
    description: [
      `Booked via Converse AI Voice Agent`,
      `Name: ${params.fullName}`,
      `Email: ${params.email}`,
      params.phone ? `Phone: ${params.phone}` : null,
      params.notes ? `Notes: ${params.notes}` : null,
      `End UTC: ${endDate.toISOString()}`,
    ]
      .filter(Boolean)
      .join("\n"),
    start: { dateTime: startIso, timeZone: "Asia/Kolkata" },
    end: { dateTime: istEnd, timeZone: "Asia/Kolkata" },
    attendees: [{ email: params.email, displayName: params.fullName }],
  };

  const evResp = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      creds.calendarId,
    )}/events?sendUpdates=all`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(eventBody),
    },
  );

  if (!evResp.ok) {
    const errText = await evResp.text().catch(() => "");
    throw new Error(`Calendar event creation failed (${evResp.status}): ${errText}`);
  }

  const evJson = (await evResp.json()) as { id?: string; htmlLink?: string };
  return {
    configured: true,
    booked: true,
    eventId: evJson.id,
    htmlLink: evJson.htmlLink,
    startIso,
  };
}
