import { apiUrl } from "../data/contact-service.json";
interface WebsiteLead {
  odoo?: string;
  name: string;
  email: string;
  topic: string;
  company: string;
  message: string;
  website: string;
  captcha: string;
}

export async function submitWebsiteLead(
  data: WebsiteLead,
): Promise<"sent" | "verify" | "limited"> {
  const response = await fetch(apiUrl + "/contact", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(16000),
  });
  if (response.status === 403) return "verify";
  if (response.status === 429) return "limited";
  const body: unknown = await response.json();
  if (
    !response.ok ||
    !body ||
    typeof body !== "object" ||
    !("sent" in body) ||
    body.sent !== true
  )
    throw Error();
  return "sent";
}
