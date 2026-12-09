export class PreviewAuthCookieError extends Error {
  constructor(
    message = 'Browser security cookies are blocked or expired in this embedded preview. Reload the page or open the app in a new tab, then retry.'
  ) {
    super(message);
    this.name = 'PreviewAuthCookieError';
  }
}

function stripHtmlAndTruncate(raw: string, maxLen = 140): string {
  const withoutTags = raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (withoutTags.length <= maxLen) return withoutTags;
  return `${withoutTags.slice(0, maxLen)}…`;
}

function isCookieCheckOrAuthHtml(res: Response, bodyText: string): boolean {
  const url = (res.url || '').toLowerCase();
  if (url.includes('__cookie_check.html') || url.includes('applet-auth-bridge')) {
    return true;
  }
  const lower = bodyText.toLowerCase();
  return (
    lower.includes('action required to load your app') ||
    lower.includes('blocking a required security cookie') ||
    (lower.includes('<title>cookie check</title>') && lower.includes('<html'))
  );
}

function isWarmupHtml(bodyText: string): boolean {
  const lower = bodyText.toLowerCase();
  return lower.includes('<title>starting server...</title>') && lower.includes('<html');
}

export async function parseJsonResponse<T>(res: Response, contextLabel: string): Promise<T> {
  if (res.type === 'opaqueredirect' || res.status === 0) {
    throw new PreviewAuthCookieError();
  }

  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (isCookieCheckOrAuthHtml(res, trimmed)) {
    throw new PreviewAuthCookieError();
  }

  if (isWarmupHtml(trimmed)) {
    throw new Error(`${contextLabel}: Server is still starting up. Please wait a moment and retry.`);
  }

  if (!trimmed) {
    if (!res.ok) {
      throw new Error(`${contextLabel} failed with HTTP ${res.status} (empty response).`);
    }
    throw new Error(`${contextLabel} returned an empty response.`);
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const snippet = stripHtmlAndTruncate(trimmed);
    if (res.status === 404) {
      throw new Error(
        `${contextLabel} failed (HTTP 404): Backend route or resource not found${snippet ? ` — "${snippet}"` : ''}.`
      );
    }
    if (res.status === 413) {
      throw new Error(`${contextLabel} failed (HTTP 413): Payload exceeds server request size limit.`);
    }
    if (res.status >= 502 && res.status <= 504) {
      throw new Error(
        `${contextLabel} temporarily unavailable (HTTP ${res.status}). Please retry in a moment.`
      );
    }
    throw new Error(
      `${contextLabel} returned an unexpected non-JSON response (HTTP ${res.status})${
        snippet ? `: "${snippet}"` : '.'
      }`
    );
  }
}
