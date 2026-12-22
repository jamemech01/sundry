const RETRY_DELAYS = [
  1000,
  2000,
  3000,
  5000,
  8000,
  10000,
  10000,
  10000,
  10000,
  10000,
  10000,
  10000,
];

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

// Render ignores wake-ups from the Vercel proxy, so call it from the browser
const BACKEND_URL = "https://sundry-api-s084.onrender.com";

function wakeBackend() {
  fetch(BACKEND_URL, { mode: "no-cors", cache: "no-store" }).catch(() => {});
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const method = (options.method ?? "GET").toUpperCase();
  const canRetry = method === "GET" || method === "HEAD";
  let response: Response | undefined;

  for (let attempt = 0; ; attempt++) {
    try {
      response = await fetch(`/api/${path.replace(/^\/+/, "")}`, {
        ...options,
        headers,
        cache: "no-store",
      });
    } catch (error) {
      if (
        !canRetry ||
        options.signal?.aborted ||
        !(error instanceof TypeError) ||
        attempt >= RETRY_DELAYS.length
      ) {
        throw error;
      }

      await new Promise((resolve) =>
        setTimeout(resolve, RETRY_DELAYS[attempt]),
      );
      continue;
    }

    if (
      canRetry &&
      isRetryableStatus(response.status) &&
      attempt < RETRY_DELAYS.length
    ) {
      wakeBackend();
      await new Promise((resolve) =>
        setTimeout(resolve, RETRY_DELAYS[attempt]),
      );
      continue;
    }

    break;
  }

  if (!response) {
    throw new Error("Backend is unavailable");
  }

  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      typeof data === "object" &&
      data !== null &&
      "message" in data
        ? data.message
        : `Request failed (${response.status})`;

    throw new Error(
      Array.isArray(message) ? message.join(", ") : String(message),
    );
  }

  return data as T;
}
