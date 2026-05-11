import Groq, { toFile } from 'groq-sdk'

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' })

  const { audio, mediaType, filename = 'audio.mp3' } = req.body ?? {}

  if (!audio || !mediaType) {
    return res.status(400).json({ error: 'Missing audio or mediaType field.' })
  }
  if (!process.env.GROQ_API_KEY) {
    return res.status(503).json({ error: 'GROQ_API_KEY not configured.' })
  }

  try {
    const buffer = Buffer.from(audio, 'base64')
    const file = await toFile(buffer, filename, { type: mediaType })

    const transcription = await groq.audio.transcriptions.create({
      file,
      model: 'whisper-large-v3-turbo',
      response_format: 'text',
    })

    const transcript = typeof transcription === 'string' ? transcription : transcription?.text ?? ''
    res.json({ transcript })
  } catch (err) {
    res.status(502).json({ error: `Transcription failed: ${err.message}` })
  }
}
