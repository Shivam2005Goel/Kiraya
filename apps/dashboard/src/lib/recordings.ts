// Call recordings are streamed through the dashboard, never linked from Twilio. specs/09-call-records.md

const API = "https://api.twilio.com/2010-04-01/Accounts";
const CALL_SID = /^CA[0-9a-f]{32}$/i;
const RECORDING_SID = /^RE[0-9a-f]{32}$/i;

export interface TwilioCreds {
  accountSid: string;
  authToken: string;
  fetchFn?: typeof fetch;
}

const auth = ({ accountSid, authToken }: TwilioCreds) => `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`;

/** The call's finished recording, looked up at Twilio by call SID. Null if there is none (yet). */
export async function findRecordingSid(creds: TwilioCreds, callSid: string): Promise<string | null> {
  if (!CALL_SID.test(callSid)) return null;
  const res = await (creds.fetchFn ?? fetch)(`${API}/${creds.accountSid}/Recordings.json?CallSid=${callSid}`, { headers: { authorization: auth(creds) } });
  if (!res.ok) return null;
  const { recordings = [] } = (await res.json()) as { recordings?: { sid: string; status: string }[] };
  const sid = recordings.find((r) => r.status === "completed")?.sid;
  return sid && RECORDING_SID.test(sid) ? sid : null;
}

/** The MP3 as a private, uncached response. `Range` is passed through so the player can seek. */
export async function streamRecording(creds: TwilioCreds, recordingSid: string, range: string | null): Promise<Response> {
  if (!RECORDING_SID.test(recordingSid)) return new Response(null, { status: 404 });
  const res = await (creds.fetchFn ?? fetch)(`${API}/${creds.accountSid}/Recordings/${recordingSid}.mp3`, {
    headers: { authorization: auth(creds), ...(range ? { range } : {}) },
  });
  if (!res.ok || !res.body) return new Response(null, { status: res.status === 416 ? 416 : 404 });
  const headers = new Headers({ "content-type": "audio/mpeg", "cache-control": "private, no-store", "accept-ranges": "bytes" });
  for (const h of ["content-length", "content-range"]) {
    const v = res.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new Response(res.body, { status: res.status, headers });
}
