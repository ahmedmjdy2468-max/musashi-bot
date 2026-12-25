const $ = (s) => document.querySelector(s);
const qs = new URLSearchParams(location.search);
const token = qs.get("t") || "";
const name = (qs.get("n") || "لاعب").slice(0, 24);
let room = null;
let selected = null;
let source = null;
let clockTimer = 0;
let lastOutcomeKey = "";
let outcomeTimer = 0;

const ui = {
  lobby: $("#lobby"), match: $("#match"), notice: $("#notice"), connection: $("#connection"),
  code: $("#roomCode"), invite: $("#invite"), inviteCode: $("#inviteCode"), board: $("#board"),
  status: $("#matchStatus"), blackName: $("#blackName"), whiteName: $("#whiteName"),
  blackClock: $("#blackClock"), whiteClock: $("#whiteClock"), chat: $("#chatLog"),
  acceptDraw: $("#acceptDraw"), declineDraw: $("#declineDraw"),
  outcome: $("#outcome"), outcomeIcon: $("#outcomeIcon"), outcomeTitle: $("#outcomeTitle"), outcomeDetail: $("#outcomeDetail"),
};
const glyph = { K:"♔",Q:"♕",R:"♖",B:"♗",N:"♘",P:"♙",k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟" };

function message(text) { ui.notice.textContent = text || ""; }
function isPlayer() { return Boolean(room && room.myIndex >= 0); }
function seatSecrets() { try { return JSON.parse(sessionStorage.getItem("musashi-seat-secrets") || "{}"); } catch { return {}; } }
async function post(payload) {
  const secrets = seatSecrets();
  const seatSecret = payload.seatSecret || secrets[payload.roomId] || secrets[payload.code] || undefined;
  const res = await fetch("/api/rooms", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ token, name, ...payload, ...(seatSecret ? { seatSecret } : {}) }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.error || "تعذر تنفيذ العملية.");
  if (data.seatSecret) {
    try {
      const all = seatSecrets();
      if (data.room?.id || data.roomId) all[data.room?.id || data.roomId] = data.seatSecret;
      if (data.room?.code || data.code) all[data.room?.code || data.code] = data.seatSecret;
      sessionStorage.setItem("musashi-seat-secrets", JSON.stringify(all));
    } catch {}
  }
  return data;
}
async function getRoom(id) {
  const res = await fetch(`/api/rooms/${encodeURIComponent(id)}?t=${encodeURIComponent(token)}`, { cache:"no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.error || "الغرفة غير متاحة.");
  return data.room;
}
function attach(roomId, code) {
  if (source) source.close();
  room = null; selected = null;
  ui.lobby.hidden = true; ui.match.hidden = false;
  $("#matchCode").textContent = code || roomId;
  sessionStorage.setItem("musashi-chess-room", JSON.stringify({ roomId, code }));
  const params = new URLSearchParams(location.search); params.set("room", code || roomId);
  history.replaceState(null, "", `${location.pathname}?${params}`);
  source = new EventSource(`/api/rooms/${encodeURIComponent(roomId)}/events?t=${encodeURIComponent(token)}`);
  source.addEventListener("open", () => { ui.connection.textContent = "متصل"; ui.connection.classList.add("live"); });
  source.addEventListener("state", (event) => { try { render(JSON.parse(event.data)); } catch {} });
  source.addEventListener("closed", () => { ui.connection.textContent = "أُغلقت الغرفة"; source.close(); });
  source.onerror = () => { ui.connection.textContent = "يعيد الاتصال…"; ui.connection.classList.remove("live"); };
}
function render(next) {
  if (room?.state?.fen && room.state.fen !== next.state?.fen) selected = null;
  room = next;
  const players = next.players || [];
  ui.whiteName.textContent = players.find((p) => p.me && next.myIndex === 0)?.name || players[0]?.name || "الأبيض";
  ui.blackName.textContent = players.find((p) => p.me && next.myIndex === 1)?.name || players[1]?.name || "بانتظار لاعب";
  const state = next.state || {};
  const reason = { checkmate:"كش مات", stalemate:"تعادل بالجمود", timeout:"انتهاء الوقت", resignation:"استسلام", agreement:"تعادل بالاتفاق", repetition:"تكرار النقلات", fifty:"قاعدة الخمسين نقلة", material:"قطع غير كافية" };
  const finished = next.status === "ended-round" || state.over || state.winner != null;
  const won = isPlayer() && state.winner === next.myIndex;
  const lost = isPlayer() && typeof state.winner === "number" && state.winner !== next.myIndex;
  ui.status.textContent = next.status === "waiting" ? "بانتظار اللاعب الثاني" : finished ? `${state.winner === "draw" ? "انتهت بالتعادل" : won ? "أنت الفائز" : lost ? "أنت الخاسر" : "انتهت المباراة"}${reason[state.reason] ? ` · ${reason[state.reason]}` : ""}` : next.myTurn ? "دورك الآن" : isPlayer() ? "دور الخصم" : "أنت مشاهد — اضغط «استعادة مقعدي» إن كان هذا حجرتك";
  showOutcome(next, { finished, won, lost, reason });
  drawClocks();
  drawBoard();
  drawChat();
  const offered = state.drawOffer;
  ui.acceptDraw.hidden = !(isPlayer() && offered && !offered.mine);
  ui.declineDraw.hidden = ui.acceptDraw.hidden;
  $("#offerDraw").disabled = !isPlayer() || next.status !== "playing" || state.over || Boolean(offered);
  $("#resign").disabled = !isPlayer() || next.status !== "playing" || state.over;
  $("#chatInput").disabled = !isPlayer();
  $("#chatForm button").disabled = !isPlayer();
  $("#reclaimSeat").hidden = isPlayer();
}
function showOutcome(next, result) {
  if (!result.finished) { ui.outcome.hidden = true; return; }
  const state = next.state || {};
  const key = `${next.id}:${state.round}:${state.winner}:${state.reason}:${(state.history || []).length}`;
  if (key === lastOutcomeKey) return;
  lastOutcomeKey = key;
  const tied = state.winner === "draw";
  ui.outcome.classList.remove("outcome-win", "outcome-loss", "outcome-draw", "outcome-spectator", "outcome-enter");
  const style = result.won ? "outcome-win" : result.lost ? "outcome-loss" : tied ? "outcome-draw" : "outcome-spectator";
  ui.outcome.classList.add(style);
  ui.outcomeIcon.textContent = result.won ? "🏆" : result.lost ? "⚔️" : tied ? "🤝" : "♟️";
  ui.outcomeTitle.textContent = result.won ? "مبروك! أنت الفائز" : result.lost ? "انتهت المباراة — أنت الخاسر" : tied ? "انتهت المباراة بالتعادل" : "انتهت المباراة";
  ui.outcomeDetail.textContent = result.reason[state.reason] || "أحسنت اللعب، نلتقي في مباراة أخرى.";
  ui.outcome.hidden = false;
  requestAnimationFrame(() => ui.outcome.classList.add("outcome-enter"));
  clearTimeout(outcomeTimer);
  outcomeTimer = setTimeout(() => { ui.outcome.hidden = true; }, 10000);
  if (isPlayer() && !tied) {
    try {
      const sfx = window.MusashiUI?.sfx;
      if (state.reason === "checkmate") sfx?.checkmate?.();
      else if (result.won) sfx?.win?.();
      else sfx?.lose?.();
      if (result.won) window.MusashiUI?.confetti?.(90);
    } catch {}
  }
}
function clockLeft(side) {
  const state = room?.state;
  if (!state?.clock) return 600000;
  const base = state.clock.remainingMs[side] || 0;
  if (state.clock.runningSince == null || state.turn !== side || room.status !== "playing") return base;
  return Math.max(0, Math.min(base, base - Math.max(0, Date.now() - state.clock.runningSince)));
}
function formatClock(ms) { const sec=Math.ceil(ms/1000); return `${String(Math.floor(sec/60)).padStart(2,"0")}:${String(sec%60).padStart(2,"0")}`; }
function drawClocks() {
  const turn=room?.state?.turn;
  for (const [side,el] of [[1,ui.blackClock],[0,ui.whiteClock]]) {
    el.textContent=formatClock(clockLeft(side)); el.classList.toggle("active",room?.status==="playing" && turn===side);
  }
}
function drawBoard() {
  const state = room?.state;
  if (!state?.board) return;
  const legal = state.legal || [];
  const canMove = isPlayer() && room.status === "playing" && room.myTurn;
  ui.board.replaceChildren();
  // لاعب الأسود يرى الرقعة مقلوبة: قطعه في الأسفل أمامه.
  const flip = room?.myIndex === 1;
  const order = flip ? state.board.map((_, i) => state.board.length - 1 - i) : state.board.map((_, i) => i);
  for (const index of order) {
    const piece = state.board[index];
    const squareName = `${"abcdefgh"[index%8]}${8-Math.floor(index/8)}`;
    const button = document.createElement("button");
    button.type="button"; button.className=`square ${Math.floor(index/8)%2===index%2?"light":"dark"}${piece?(piece===piece.toUpperCase()?" w":" b"):""}`;
    button.setAttribute("role","gridcell"); button.setAttribute("aria-label",`${squareName}${piece?` ${piece}`:""}`);
    button.textContent=piece?(glyph[piece]||""):"";
    const fromMoves = selected ? legal.filter((m)=>m.from===selected) : [];
    if (selected===squareName) button.classList.add("selected");
    if (fromMoves.some((m)=>m.to===squareName)) button.classList.add("legal");
    button.disabled=!canMove;
    button.addEventListener("click",()=>onSquare(squareName,piece));
    ui.board.append(button);
  }
}
async function onSquare(square,piece) {
  if (!room?.myTurn) return;
  const legal=room.state.legal||[];
  if (!selected) { if (!piece) return; if (!legal.some((m)=>m.from===square)) return; selected=square; drawBoard(); return; }
  const options=legal.filter((m)=>m.from===selected && m.to===square);
  if (!options.length) { selected=piece && legal.some((m)=>m.from===square)?square:null; drawBoard(); return; }
  const move=options.find((m)=>m.promo==="q")||options[0];
  try { const data=await post({op:"move",roomId:room.id,move:{from:move.from,to:move.to,promo:move.promo}}); render(data.room); }
  catch(err) { message(err.message); try { render(await getRoom(room.id)); } catch {} }
}
function drawChat() {
  ui.chat.replaceChildren();
  for (const item of room?.state?.chat||[]) {
    const row=document.createElement("div"); row.className="chat-item";
    const author=document.createElement("b"); author.textContent=item.name;
    const text=document.createTextNode(` ${item.text}`);
    const time=document.createElement("time"); time.textContent=new Date(item.at).toLocaleTimeString("ar",{hour:"2-digit",minute:"2-digit"});
    row.append(author,text,time); ui.chat.append(row);
  }
  ui.chat.scrollTop=ui.chat.scrollHeight;
}
async function act(action,messageText="") { try { const data=await post({op:"chess-action",roomId:room.id,action,message:messageText}); render(data.room); message(""); } catch(err) { message(err.message); } }
async function create() {
  try { const data=await post({op:"create",game:"chess"}); ui.invite.hidden=false; ui.inviteCode.textContent=data.code; attach(data.roomId,data.code); message("أرسل الرمز لصديقك، وليدخل من صفحة الشطرنج عبر رابط البوت الخاص به."); }
  catch(err) { message(err.message); }
}
async function byCode(watch=false) {
  const code=ui.code.value.trim().toUpperCase(); if(!code) return message("اكتب رمز الغرفة.");
  try {
    if (watch) {
      const found=await post({op:"lookup",code});
      attach(found.roomId || found.room.id, code);
      return;
    }
    let joined;
    try { joined=await post({op:"join",code}); }
    catch(err) {
      if(!/مكتملة/.test(err.message)) throw err;
      joined=await post({op:"join",code,reclaim:true}); message("تمت استعادة مقعدك.");
    }
    attach(joined.room.id, joined.room.code || code);
    render(joined.room);
  } catch(err) { message(err.message); }
}
async function resume() {
  if (!token) { message("افتح هذه الصفحة من رابط الشطرنج الذي أرسله لك البوت حتى تُعرَف هويتك."); return; }
  const code=qs.get("room");
  if(code){ui.code.value=code;await byCode(false);return;}
  try { const saved=JSON.parse(sessionStorage.getItem("musashi-chess-room")||"null"); if(saved?.roomId){const data=await post({op:"join",roomId:saved.roomId,reclaim:true});attach(saved.roomId,saved.code);render(data.room);} } catch {}
}

$("#createRoom").addEventListener("click",create);
$("#joinRoom").addEventListener("click",()=>byCode(false));
$("#watchRoom").addEventListener("click",()=>byCode(true));
$("#copyCode").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(ui.inviteCode.textContent);message("نُسخ رمز الغرفة.");}catch{message(`رمز الغرفة: ${ui.inviteCode.textContent}`);}});
$("#copyInvite").addEventListener("click",async()=>{try{await navigator.clipboard.writeText($("#matchCode").textContent);message("نُسخ رمز الغرفة. أرسله لصديقك ليدخل من رابط الشطرنج الخاص به.");}catch{message(`رمز الغرفة: ${$("#matchCode").textContent}`);}});
$("#offerDraw").addEventListener("click",()=>act("offer-draw"));
ui.acceptDraw.addEventListener("click",()=>act("accept-draw"));
ui.declineDraw.addEventListener("click",()=>act("decline-draw"));
$("#resign").addEventListener("click",()=>{if(confirm("هل تريد الاستسلام وإنهاء المباراة؟"))act("resign");});
$("#chatForm").addEventListener("submit",(event)=>{event.preventDefault();const input=$("#chatInput");const text=input.value.trim();if(text){input.value="";act("chat",text);}});
$("#closeOutcome").addEventListener("click",()=>{clearTimeout(outcomeTimer);ui.outcome.hidden=true;});
$("#reclaimSeat").addEventListener("click",async()=>{ if(!room) return; try { const data=await post({op:"join",roomId:room.id,reclaim:true}); render(data.room); message(data.reclaimed?"تمت استعادة مقعدك — أعد المحاولة.":""); } catch(err) { message(err.message); } });
clockTimer=setInterval(drawClocks,250);
resume();
