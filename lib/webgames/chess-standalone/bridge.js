/**
 * 🔱 MUSASHI BOT · chess-standalone/bridge.js
 * جسر اختياري يربط واجهة الشطرنج المستقلة بملف لاعب البوت.
 * - يعمل فقط عند فتح الصفحة برابط موقّع (?t=...) — بدون توكن يبقى التخلي عنه صامتاً تماماً.
 * - لا يعدّل منطق اللعبة إطلاقاً: يكتفي بالاستماع لحدث musashi-chess:game-over
 *   وإرسال النتيجة إلى /api/chess/result بنفس عقد صفحة الشطرنج الأصلية.
 */
(() => {
  if (window.__musashiChessBridge) return;
  window.__musashiChessBridge = true;

  const qs = new URLSearchParams(location.search);
  const TOKEN = String(qs.get("t") || "").trim();
  if (!TOKEN) return;

  // نبض حيّ — نفس نمط صفحة الشطرنج الأصلية (يمنع إلغاء الطاولة النصية أثناء اللعب عبر الويب)
  setInterval(() => {
    try {
      fetch("/api/games/heartbeat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ game: "chess", token: TOKEN }),
      }).catch(() => {});
    } catch {}
  }, 60000);

  // تحويل نتيجة المحرك ("w" | "b" | "draw") إلى منظور اللاعب ("win" | "loss" | "draw")
  const describe = (detail) => {
    if (!detail || detail.mode !== "bot" || !detail.over) return null;
    const pc = detail.playerColor === "black" ? "b" : "w";
    if (detail.result === "draw") return "draw";
    if (detail.result === pc) return "win";
    return "loss";
  };

  // جلسة لعب خادمية من فتح الصفحة — النتيجة بلا جلسة بعمر كافٍ لا تُصنَّف
  let sessionId = null;
  const startSession = () => {
    fetch("/api/games/session", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: TOKEN, game: "chess" }),
    }).then((r) => r.json()).then((d) => { sessionId = d?.ok ? d.sessionId : null; }).catch(() => {});
  };
  startSession();

  try {
    window.MusashiChess?.on?.("game-over", (ev) => {
      try {
        const detail = ev?.detail || {};
        const result = describe(detail);
        if (!result) return;
        fetch("/api/chess/result", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: TOKEN,
            result,
            level: Number(detail.level) || 2,
            moves: Array.isArray(detail.moves) ? detail.moves.length : 0,
            reason: String(detail.reason || ""),
            checkmate: detail.reason === "checkmate",
            sessionId: sessionId || "",
          }),
        }).catch(() => {}).finally(() => { sessionId = null; startSession(); });
      } catch {}
    });
  } catch {}
})();
