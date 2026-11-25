export default async function before(m) {
  const triggers = {
    "موساشي": ["🔱", "⚔️", "⛩️", "🔥", "👑"],
    "musashi": ["🔱", "⚔️", "⛩️", "🟣", "🟡"]
  };

  const text = m.text?.trim()?.toLowerCase();
  const emojis = text ? triggers[text] : null;
  if (emojis) {
    const random = emojis[Math.floor(Math.random() * emojis.length)];
    await m.react?.(random);
  }
  
  return false;
}
