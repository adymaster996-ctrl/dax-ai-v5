// ---------- Offline replies: simple built-in answers used when there's no internet ----------
(() => {
  function evalMath(str) {
    const clean = str.replace(/\s/g, "");
    const tk = clean.match(/\d+\.?\d*|\.\d+|[()+\-*/^%]/g);
    if (!tk || tk.join("").length !== clean.length) return null;
    let i = 0;
    const peek = () => tk[i], next = () => tk[i++];
    function expr() { let v = term(); while (peek() === "+" || peek() === "-") { const o = next(), r = term(); v = o === "+" ? v + r : v - r; } return v; }
    function term() { let v = pow(); while (peek() === "*" || peek() === "/" || peek() === "%") { const o = next(), r = pow(); v = o === "*" ? v * r : o === "/" ? v / r : v % r; } return v; }
    function pow() { const b = unary(); if (peek() === "^") { next(); return Math.pow(b, pow()); } return b; }
    function unary() { if (peek() === "-") { next(); return -unary(); } if (peek() === "+") { next(); return unary(); } return atom(); }
    function atom() {
      const t = next();
      if (t === "(") { const v = expr(); if (next() !== ")") throw 0; return v; }
      if (t === undefined || !/^[\d.]/.test(t)) throw 0;
      return parseFloat(t);
    }
    try { const v = expr(); return i === tk.length && isFinite(v) ? v : null; } catch { return null; }
  }

  function mathFrom(raw) {
    let s = raw.toLowerCase()
      .replace(/\b(what is|what's|whats|calculate|calc|compute|solve|please|equals?)\b/g, " ")
      .replace(/\bplus\b/g, "+").replace(/\bminus\b/g, "-")
      .replace(/\b(times|multiplied by)\b/g, "*").replace(/\b(divided by|over)\b/g, "/")
      .replace(/[×]/g, "*").replace(/[÷]/g, "/").replace(/(\d)\s*x\s*(?=\d)/g, "$1*")
      .replace(/[?=]/g, " ").trim();
    if (!/\d/.test(s) || !/[+\-*/^%]/.test(s) || !/^[\d\s+\-*/().%^]+$/.test(s)) return null;
    const v = evalMath(s);
    return v === null ? null : String(+v.toFixed(10));
  }

  const OFFLINE_NOTE = "I'm offline right now, so I can only handle the basics. Ask me that again when you're back online.";

  window.daxOfflineReply = function (raw, hasPhoto) {
    if (hasPhoto) return "I can’t read photos or files while I’m offline. Send it again when you’re back online.";
    const t = raw.toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, " ").replace(/\s+/g, " ").trim();
    const m = mathFrom(raw);
    if (m !== null) return `That's ${m}.`;
    if (/\b(what time|current time|time is it|the time)\b/.test(t))
      return `It's ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} on your device.`;
    if (/\b(what day|what's the date|whats the date|what is the date|today's date|todays date|the date|what date)\b/.test(t))
      return `Today is ${new Date().toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" })}.`;
    if (/^(hi+|hello+|hey+|yo|sup|hola|howdy|good (morning|afternoon|evening))( there| dax| dax ai)?$/.test(t))
      return "Hi! I'm Dax AI. I'm offline right now, but I'm still here for the basics, and I'll answer everything once you're back online.";
    if (/\bhow are you\b|\bhow's it going\b|\bhows it going\b|\bwhat's up\b|\bwhats up\b/.test(t))
      return "I'm doing fine, thanks for asking! I'm in offline mode, so my answers are simple until the internet is back.";
    if (/\b(thanks|thank you|thx|ty)\b/.test(t)) return "You're welcome!";
    if (/\b(bye|goodbye|see you|goodnight|good night|cya)\b/.test(t)) return "Bye! Talk to you soon.";
    if (/\b(who are you|your name|what are you)\b/.test(t)) return "I'm Dax AI, your personal AI chat. Offline I can only do the basics, but online I use Gemini to answer anything.";
    if (/\b(help|what can you do)\b/.test(t))
      return "Offline I can say hi, tell you the time and date, and do simple maths like 12 * 7. For anything else I need the internet. Your offline chats are saved and synced when you're back online.";
    return OFFLINE_NOTE;
  };
})();
