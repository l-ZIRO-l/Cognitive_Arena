import { Router } from 'express';
import { insertDemoInquiry } from '../db.ts';

export const inquiriesRouter = Router();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[0-9+\-().\s]{5,30}$/;

// In-memory sliding-window rate limiter per client IP (5 requests / 15 min)
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_REQUESTS = 5;
const ipHits = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;

  // Periodic cleanup to keep memory bounded
  if (ipHits.size > 500) {
    for (const [key, timestamps] of ipHits.entries()) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        ipHits.delete(key);
      } else {
        ipHits.set(key, fresh);
      }
    }
  }

  const recent = (ipHits.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_MAX_REQUESTS) {
    ipHits.set(ip, recent);
    return true;
  }

  recent.push(now);
  ipHits.set(ip, recent);
  return false;
}

/**
 * POST /api/inquiries
 * Public walk-in / organization head demo request endpoint.
 * Persists validated submissions into SQLite `demo_inquiries` for Owner review.
 */
inquiriesRouter.post('/', (req, res) => {
  try {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        error: 'Too many demo requests from this connection. Please wait a few minutes and try again.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const rawName = typeof body?.name === 'string' ? body.name.trim() : '';
    const rawEmail = typeof body?.email === 'string' ? body.email.trim() : '';
    const rawPhone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const rawDescription = typeof body?.description === 'string' ? body.description.trim() : '';

    if (rawName.length < 2 || rawName.length > 100) {
      res.status(400).json({ error: 'Please enter your name (2 to 100 characters).' });
      return;
    }

    if (!EMAIL_PATTERN.test(rawEmail) || rawEmail.length > 160) {
      res.status(400).json({ error: 'Please enter a valid work or personal email address.' });
      return;
    }

    if (rawPhone.length > 0 && !PHONE_PATTERN.test(rawPhone)) {
      res.status(400).json({
        error: 'Phone number may only include digits, spaces, +, -, and parentheses (5–30 characters).',
      });
      return;
    }

    if (rawDescription.length < 10 || rawDescription.length > 1500) {
      res.status(400).json({
        error: 'Please share a brief note about your organization or demo goals (10 to 1,500 characters).',
      });
      return;
    }

    const inquiry = insertDemoInquiry({
      name: rawName,
      email: rawEmail,
      phone: rawPhone,
      description: rawDescription,
    });

    res.status(201).json({
      ok: true,
      inquiry: {
        id: inquiry.id,
        createdAt: inquiry.createdAt,
      },
    });
  } catch (error) {
    console.error('Demo inquiry submission failed:', error);
    res.status(500).json({ error: 'Unable to submit your demo request right now. Please try again.' });
  }
});
