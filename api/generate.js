const STYLES = require('./_styles.js');
const hits = {};
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(500).json({ error: 'সার্ভারে GEMINI_API_KEY সেট করা নেই' });
  const ip = (req.headers['x-forwarded-for'] || 'x').split(',')[0].trim();
  const k = ip + new Date().toISOString().slice(0, 10);
  hits[k] = (hits[k] || 0) + 1;
  if (hits[k] > (+process.env.DAILY_LIMIT || 20)) return res.status(429).json({ error: 'আজকের লিমিট শেষ, কাল আবার চেষ্টা করুন' });
  const b = req.body || {};
  const headline = String(b.headline || '').slice(0, 300);
  if (!headline.trim()) return res.status(400).json({ error: 'হেডলাইন দিন' });
  let st = STYLES.find(s => s[0] === b.style);
  if (!st) { const pool = STYLES.filter(s => s[0] !== b.last); st = pool[Math.floor(Math.random() * pool.length)]; }
  const f = x => String(x || '').slice(0, 200);
  const info = [['Brand', b.brand], ['Phone', b.phone], ['Website', b.web], ['Offer/extra', b.offer], ['Product/service', b.product]]
    .filter(x => f(x[1]).trim()).map(x => x[0] + ': ' + f(x[1])).join('\n');
  const instr = `You are a senior art director and AI image prompt engineer. Write ONE copy-ready English image-generation prompt for a 16:9 landscape (1920x1080) Facebook ad poster.
Use this style EXACTLY (copy its theme, layout, font style, background style, colors, mood, not any brand or logo): ${st[1]} - ${st[2]}.
Rules: start with "16:9 landscape Facebook ad poster, 1920x1080". Put the Bangla headline verbatim in double quotes, unchanged spelling. Describe the Bangla font as: modern Bangla display font (Hind Siliguri / Anek Bangla style), bold, clean, perfectly legible, correct Bangla conjuncts, no broken or garbled characters. If a product photo is attached, keep that product unchanged as the main subject and adapt the style around it; otherwise create a fitting subject from the product description and headline mood. Put contact details only where the style places them, copied exactly. Order: format -> background and palette -> main visual -> headline text, font, color, position -> supporting elements -> logo and contact placement -> lighting and quality (ultra sharp, 8K, professional ad design). End with a line "NEGATIVE PROMPT: blurry text, distorted Bangla letters, misspelled words, extra fingers, watermark, low quality, cluttered layout, real brand logos."
Output ONLY the prompt text, no explanation.
Bangla headline: "${headline}"
${info}`;
  const parts = [];
  if (b.image && /^[A-Za-z0-9+/=]+$/.test(b.image) && b.image.length < 3000000)
    parts.push({ inline_data: { mime_type: 'image/jpeg', data: b.image } });
  parts.push({ text: instr });
  const models = [process.env.MODEL || 'gemini-3.7-flash', 'gemini-3.5-flash-lite'];
  let lastErr = 'API error';
  for (const m of models) {
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + m + ':generateContent', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { maxOutputTokens: 4000 } })
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { lastErr = (m + ': ' + ((d.error && d.error.message) || r.status)).slice(0, 200); continue; }
      const text = ((((d.candidates || [])[0] || {}).content || {}).parts || []).map(p => p.text || '').join('\n').trim();
      if (!text) { lastErr = m + ': খালি উত্তর'; continue; }
      return res.status(200).json({ style: [st[0], st[1]], prompt: text });
    } catch (e) { lastErr = m + ': সংযোগ সমস্যা'; }
  }
  return res.status(502).json({ error: lastErr });
};
