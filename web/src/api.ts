const BASE = "/api";

export type Stats = {
  botsActive?: number;
  botsTotal?: number;
  placesAvailable?: number;
  commandsLoaded?: number;
  connection?: string;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    ...init,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(String((json as { error?: string }).error || `خطأ ${res.status}`));
  return json as T;
}

export function getStats(): Promise<Stats> {
  return request<Stats>("/stats");
}

export function registerSubBot(phone: string): Promise<{ uid: string | null; message?: string }> {
  return request<{ uid: string | null; message?: string }>("/subbots/register", {
    method: "POST",
    body: JSON.stringify({ phone: phone.replace(/\D/g, "") }),
  });
}

export function sendVerification(phone: string, code: string): Promise<void> {
  return request<void>("/send-verification", {
    method: "POST",
    body: JSON.stringify({ phone: phone.replace(/\D/g, ""), code }),
  });
}

export type BridgeEvent = { type: string; uid?: string; pairCode?: string; at?: number };

export function subscribeBridgeEvents(handlers: Record<string, (payload: BridgeEvent) => void>): () => void {
  const source = new EventSource(`${BASE}/events`);
  const bound: Array<[string, (event: MessageEvent) => void]> = [];
  for (const [type, handler] of Object.entries(handlers)) {
    const listener = (event: MessageEvent) => {
      try {
        handler(JSON.parse(event.data) as BridgeEvent);
      } catch {}
    };
    source.addEventListener(type, listener as EventListener);
    bound.push([type, listener]);
  }
  return () => {
    for (const [type, listener] of bound) source.removeEventListener(type, listener as EventListener);
    source.close();
  };
}
