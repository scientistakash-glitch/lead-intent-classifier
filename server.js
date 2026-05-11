import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import Anthropic from '@anthropic-ai/sdk'
import Groq, { toFile } from 'groq-sdk'

const app = express()
const port = process.env.PORT || 3001

app.use(cors())
app.use(express.json({ limit: '30mb' }))

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })

const SYSTEM_PROMPT = `You are a Lead Intent Classifier. Return ONLY a valid JSON object — no markdown fences, no explanation, no text before or after the JSON.

Score using this exact 3-signal model:

SIGNAL 1 — Intent Clarity (weight 40%):
  9-10: Specific product, pricing, fee, date, or deadline mentioned ("How much is the MBA program?", "I need this by Friday")
  7-8:  Comparing options or asking about competitors
  5-6:  Feature or process questions without purchase signals
  3-4:  General curiosity, no specific product interest
  0-2:  Unclear or off-topic

SIGNAL 2 — Sentiment + Urgency (weight 35%):
  9-10: Negative emotion paired with a deadline ("This is urgent and I have a visa deadline in 3 days")
  8-9:  Positive sentiment with action language ("I'm ready to proceed", "Let's enroll")
  5-6:  Neutral tone with at least one specific request
  2-4:  Neutral tone with vague or non-specific requests
  1-3:  Positive but purely exploratory — no action commitment

SIGNAL 3 — Engagement Depth (weight 25%):
  9-10: 8 or more messages in the thread
  6-8:  5 to 7 messages
  3-5:  3 to 4 messages
  0-2:  1 to 2 messages

FORMULA: need_intensity = round(((intent × 0.40) + (sentiment × 0.35) + (engagement × 0.25)) × 10)

CLASSIFICATION:
  HOT:  need_intensity 70–100
  WARM: need_intensity 40–69
  COLD: need_intensity 0–39

PERSONA OPTIONS (pick exactly one):
  "Ready to Buy" | "Evaluating Options" | "Just Browsing" | "Price Sensitive" | "High Intent, Needs Nurture"

Return this exact JSON shape:
{
  "classification": "HOT" | "WARM" | "COLD",
  "need_intensity": <integer 0–100>,
  "sub_scores": {
    "intent": <integer 0–10>,
    "sentiment": <integer 0–10>,
    "engagement": <integer 0–10>
  },
  "signals": {
    "positive": ["<signal>", ...],
    "negative": ["<signal>", ...]
  },
  "persona": "<one of the five persona strings>",
  "key_quote": "<most telling verbatim phrase from the conversation>",
  "summary": "<2–3 sentences describing the lead's situation and intent>",
  "suggested_followup": "<a complete, ready-to-send follow-up message tailored to this lead>"
}

Rules:
- The positive and negative arrays must each contain 1–4 short strings describing behavioral or linguistic signals.
- key_quote must be a verbatim excerpt from the conversation, not a paraphrase.
- suggested_followup must read as a natural message, not a template with placeholders.
- Verify the need_intensity arithmetic before returning.
- The input may be plain text, a WhatsApp/CRM export, or a JSON transcript object — analyze the conversation content regardless of format.`

const REQUIRED_KEYS = ['classification', 'need_intensity', 'sub_scores', 'signals', 'persona', 'key_quote', 'summary', 'suggested_followup']

function validateResult(obj) {
  if (!obj || typeof obj !== 'object') return false
  if (!REQUIRED_KEYS.every(k => k in obj)) return false
  if (!['intent', 'sentiment', 'engagement'].every(k => k in obj.sub_scores)) return false
  if (!['positive', 'negative'].every(k => k in obj.signals)) return false
  if (!['HOT', 'WARM', 'COLD'].includes(obj.classification)) return false
  if (typeof obj.need_intensity !== 'number') return false
  return true
}

function countTurns(text) {
  try {
    const obj = JSON.parse(text)
    if (Array.isArray(obj)) return obj.length
    const arr = obj.transcript ?? obj.messages ?? obj.turns ?? obj.conversation
    if (Array.isArray(arr)) return arr.length
    return Object.keys(obj).length
  } catch {
    return text.split('\n').filter(line => line.trim().length > 0).length
  }
}

function normalizeInput(conversation) {
  try {
    const parsed = JSON.parse(conversation)
    return JSON.stringify(parsed, null, 2)
  } catch {
    return conversation
  }
}

app.post('/api/classify', async (req, res) => {
  const { conversation } = req.body

  if (!conversation || typeof conversation !== 'string' || !conversation.trim()) {
    return res.status(400).json({ error: 'Missing or empty conversation field.' })
  }

  const normalized = normalizeInput(conversation.trim())
  const low_confidence = countTurns(normalized) < 6

  let message
  try {
    message = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: normalized }]
    })
  } catch (err) {
    return res.status(502).json({ error: `Anthropic API error: ${err.message}` })
  }

  const rawText = message.content[0]?.text ?? ''
  // Strip markdown fences if present
  const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()

  let parsed
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    return res.status(422).json({ error: 'Claude returned invalid JSON. Try again or shorten the input.' })
  }

  if (!validateResult(parsed)) {
    return res.status(422).json({ error: 'Claude response missing required fields. Try again.' })
  }

  res.json({ ...parsed, low_confidence, timestamp: new Date().toISOString() })
})

// Supported audio MIME types for Groq Whisper
const AUDIO_EXT_TO_MIME = {
  mp3: 'audio/mpeg', mp4: 'audio/mp4', m4a: 'audio/mp4',
  wav: 'audio/wav', webm: 'audio/webm', ogg: 'audio/ogg', aac: 'audio/aac', flac: 'audio/flac'
}

app.post('/api/transcribe', async (req, res) => {
  const { audio, mediaType, filename = 'audio.mp3' } = req.body

  if (!audio || !mediaType) {
    return res.status(400).json({ error: 'Missing audio or mediaType field.' })
  }
  if (!process.env.GROQ_API_KEY || process.env.GROQ_API_KEY === 'your_groq_api_key_here') {
    return res.status(503).json({ error: 'GROQ_API_KEY not configured. Get a free key at console.groq.com and add it to .env.' })
  }

  try {
    const buffer = Buffer.from(audio, 'base64')
    const file = await toFile(buffer, filename, { type: mediaType })

    const transcription = await groq.audio.transcriptions.create({
      file,
      model: 'whisper-large-v3-turbo',
      response_format: 'text',
    })

    // transcription is a plain string when response_format is 'text'
    const transcript = typeof transcription === 'string' ? transcription : transcription?.text ?? ''
    res.json({ transcript })
  } catch (err) {
    res.status(502).json({ error: `Transcription failed: ${err.message}` })
  }
})

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON in request body.' })
  }
  res.status(500).json({ error: 'Internal server error.' })
})

app.listen(port, () => {
  console.log(`[server] Listening on http://localhost:${port}`)
})
