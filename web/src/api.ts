// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type J = any;

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public data: J) {
    super(message);
  }
}

/** رسالة عربية حقيقية لكل فشل HTTP — حتى رد Cloudflare/البروكسي غير JSON.
 *  كان أي 502/404 بلا حقل message يظهر رسالة غامضة تخفي السبب. */
export function httpErrorMessage(status: number, data: J): string {
  if (typeof data?.message === "string" && data.message.trim()) return data.message;
  // بعض مسارات البروكسي/الألعاب تضع النص العربي في error نفسه
  if (typeof data?.error === "string" && /[\u0600-\u06FF]/.test(data.error)) return data.error;
  if (status === 502 || status === 503)
    return "خادم البوت لا يستجيب الآن (502/503) — غالبًا البوت متوقف أو يُعيد التشغيل في الاستضافة. انتظر دقيقة ثم اضغط إعادة المحاولة؛ إن استمر، شغّل البوت من لوحة الاستضافة وتأكد أن النفق/الدومين يشير لمنفذ البوت العام.";
  if (status === 504)
    return "الخادم تأخر في الرد (504) — انتظر لحظات وحاول مرة واحدة. إن تكرر، أعد تشغيل البوت من الاستضافة.";
  if (status === 404)
    return "المسار المطلوب غير موجود على الخادم (404) — حدّث الصفحة؛ إن استمر، نسخة الموقع على الاستضافة قديمة/ناقصة وتحتاج تحديثًا كاملًا مع إعادة تشغيل.";
  if (status === 429) return "طلبات كثيرة في وقت قصير — انتظر قليلًا ثم حاول مجددًا.";
  if (status >= 500) return `عطل في خادم الموقع (رمز ${status}) وسُجّل عنده — حاول بعد لحظات؛ إن تكرر أعد تشغيل البوت من الاستضافة.`;
  return `تعذّر إكمال الطلب (رمز ${status}) — حدّث الصفحة وحاول مجددًا.`;
}

export async function api<T = J>(method: string, url: string, body?: unknown, timeoutMs = 20_000): Promise<T> {
  let res: Response;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    res = await fetch(url, {
      method,
      credentials: "same-origin",
      signal: ctrl.signal,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    if ((e as Error)?.name === "AbortError")
      throw new ApiError(0, "TIMEOUT", "انتهت مهلة الاتصال بالخادم — تحقق من الشبكة وحاول مجددًا.", {});
    throw new ApiError(0, "NETWORK", "تعذّر الاتصال بخادم البوت — تحقق من إنترنتك وأن البوت يعمل في الاستضافة، ثم حاول مجددًا.", {});
  } finally { clearTimeout(timer); }
  let data: J = {};
  try { data = await res.json(); } catch { /* فارغ */ }
  if (!res.ok) throw new ApiError(res.status, (typeof data.error === "string" && /^[A-Z_]+$/.test(data.error) ? data.error : "ERROR"), httpErrorMessage(res.status, data), data);
  return data as T;
}
export const get = <T = J>(u: string) => api<T>("GET", u);
export const post = <T = J>(u: string, b: unknown = {}, timeoutMs?: number) => api<T>("POST", u, b, timeoutMs);
export const patch = <T = J>(u: string, b: unknown) => api<T>("PATCH", u, b);
export const del = <T = J>(u: string) => api<T>("DELETE", u);

/** اشتراك SSE مع إغلاق نظيف. */
export function listen(url: string, handlers: Record<string, (d: J) => void>, onError?: () => void): () => void {
  const es = new EventSource(url, { withCredentials: true });
  for (const [name, fn] of Object.entries(handlers)) {
    es.addEventListener(name, (e) => { try { fn(JSON.parse((e as MessageEvent).data)); } catch { /* تجاهل */ } });
  }
  es.onerror = () => onError?.();
  return () => es.close();
}

export const fmtDate = (ts?: number | null) =>
  ts ? new Date(ts).toLocaleString("ar", { dateStyle: "medium", timeStyle: "short" }) : "—";
export const fmtTime = (ts: number) => new Date(ts).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" });
