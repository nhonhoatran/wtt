/** Reads real mail from Mailpit's HTTP API; the worker delivers asynchronously, so every read polls. */
const mailpitUrl = () => (process.env.MAILPIT_API_URL ?? 'http://127.0.0.1:8025').replace(/\/+$/, '');

export type MailpitMessage = { ID: string; Subject: string; Text: string; HTML: string; To: Array<{ Address: string }> };

async function mailpit(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`${mailpitUrl()}${path}`, init);
  if (!response.ok) throw new Error(`Mailpit ${init?.method ?? 'GET'} ${path} answered ${response.status}`);
  return response;
}

/** Messages addressed to `to` whose subject contains `subjectPart`, oldest first. */
async function findMails(to: string, subjectPart: string): Promise<MailpitMessage[]> {
  const search = await mailpit(`/api/v1/search?${new URLSearchParams({ query: `to:"${to}"` })}`);
  const { messages } = await search.json() as { messages: Array<{ ID: string; Subject: string }> };
  const matching = messages.filter((message) => message.Subject.includes(subjectPart)).reverse();
  return Promise.all(matching.map(async ({ ID }) => (await (await mailpit(`/api/v1/message/${ID}`)).json()) as MailpitMessage));
}

/** Polls up to `timeoutMs` for the `count`-th matching mail (1 = first); returns it or throws. */
export async function waitForMail(to: string, subjectPart: string, { count = 1, timeoutMs = 15_000 } = {}): Promise<MailpitMessage> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const mails = await findMails(to, subjectPart);
    if (mails.length >= count) return mails[count - 1]!;
    if (Date.now() >= deadline) throw new Error(`No mail #${count} to ${to} with subject containing "${subjectPart}" within ${timeoutMs}ms (found ${mails.length})`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/** First `#token=` link in the plain-text body. */
export function linkFrom(message: MailpitMessage): string {
  const match = /https?:\/\/[^\s<>"]+#token=[^\s<>"]+/.exec(message.Text);
  if (!match) throw new Error(`No token link in mail "${message.Subject}"`);
  return match[0];
}

/** Removes every message addressed to `to` (cleanup; failures are surfaced). */
export async function deleteMailsTo(to: string): Promise<void> {
  await mailpit(`/api/v1/search?${new URLSearchParams({ query: `to:"${to}"` })}`, { method: 'DELETE' });
}
