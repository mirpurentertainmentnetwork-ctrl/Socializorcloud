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

export async function parseJsonResponse<T>(res: Response, contextLabel: string): Promise<T> {
  const rawText = await res.text();
  const trimmed = rawText.trim();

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
