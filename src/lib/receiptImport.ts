/**
 * Client-side helpers for importing email receipts locally via:
 * - URL fragment `#import=...` (never sent to any server)
 * - PWA Web Share Target query params (`?share_title=...&share_text=...`)
 * - Desktop Bookmarklet
 * - Raw `.eml` file drop or pasted email text
 */

export interface ParsedEmlParts {
  from?: string;
  subject?: string;
  date?: string;
  body: string;
}

/**
 * Decodes simple quoted-printable sequences commonly found in `.eml` files.
 */
function decodeQuotedPrintable(input: string): string {
  return input
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex: string) => {
      try {
        return String.fromCharCode(parseInt(hex, 16));
      } catch {
        return _;
      }
    });
}

/**
 * Strips HTML tags and common entities into readable plain text.
 */
export function stripHtmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|tr|li|h[1-6]|table)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&euro;/gi, '€')
    .replace(/&pound;/gi, '£')
    .replace(/&yen;/gi, '¥')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Parses a raw `.eml` (RFC 5322) message or header-prefixed email text into structured fields.
 */
export function parseEmlContent(raw: string): ParsedEmlParts {
  const normalized = raw.replace(/\r\n/g, '\n');
  const headerSplit = normalized.indexOf('\n\n');

  let from: string | undefined;
  let subject: string | undefined;
  let date: string | undefined;
  let body = normalized;

  if (headerSplit !== -1) {
    const headerBlock = normalized.slice(0, headerSplit);
    const hasEmailHeaders = /^(?:from|subject|date|to|return-path|received|mime-version):/im.test(headerBlock);

    if (hasEmailHeaders) {
      // Unfold RFC 5322 folded headers
      const unfolded = headerBlock.replace(/\n[ \t]+/g, ' ');
      const fromMatch = unfolded.match(/^From:\s*(.+)$/im);
      const subjectMatch = unfolded.match(/^Subject:\s*(.+)$/im);
      const dateMatch = unfolded.match(/^Date:\s*(.+)$/im);

      from = fromMatch?.[1]?.trim();
      subject = subjectMatch?.[1]?.trim();
      date = dateMatch?.[1]?.trim();
      body = normalized.slice(headerSplit + 2);
    }
  } else {
    // Check inline headers at top of pasted text (e.g. Gmail print/copy format)
    const fromMatch = normalized.match(/^From:\s*(.+)$/im);
    const subjectMatch = normalized.match(/^Subject:\s*(.+)$/im);
    const dateMatch = normalized.match(/^Date:\s*(.+)$/im);
    if (fromMatch) from = fromMatch[1].trim();
    if (subjectMatch) subject = subjectMatch[1].trim();
    if (dateMatch) date = dateMatch[1].trim();
  }

  // Decode quoted-printable if detected
  if (/=3D|=\n/i.test(body)) {
    body = decodeQuotedPrintable(body);
  }

  // Strip HTML if body contains HTML markup
  if (/<(?:html|body|table|div|p|span|tr|td)\b/i.test(body)) {
    body = stripHtmlToText(body);
  }

  return {
    from,
    subject,
    date,
    body: body.trim(),
  };
}

/**
 * Extracts a receipt import payload from either:
 * 1. URL hash fragment `#import=<encoded>` (100% client-side, never sent to servers)
 * 2. PWA Web Share Target query params `?share_title=...&share_text=...&share_url=...`
 */
export function extractImportPayloadFromUrl(location: {
  hash: string;
  search: string;
}): { rawText: string; source: 'hash' | 'share_target' } | null {
  // 1. Check URL fragment `#import=...`
  if (location.hash && location.hash.startsWith('#import=')) {
    const encoded = location.hash.slice('#import='.length);
    if (encoded) {
      try {
        const decoded = decodeURIComponent(encoded).trim();
        if (decoded) {
          return { rawText: decoded, source: 'hash' };
        }
      } catch {
        // Fallback if already unencoded
        if (encoded.trim()) {
          return { rawText: encoded.trim(), source: 'hash' };
        }
      }
    }
  }

  // 2. Check PWA Web Share Target query params
  if (location.search) {
    const params = new URLSearchParams(location.search);
    const shareTitle = params.get('share_title')?.trim() || '';
    const shareText = params.get('share_text')?.trim() || '';
    const shareUrl = params.get('share_url')?.trim() || '';

    if (shareTitle || shareText) {
      const payload = JSON.stringify({
        source: 'email',
        subject: shareTitle || undefined,
        body: [shareText, shareUrl].filter(Boolean).join('\n'),
      });
      return { rawText: payload, source: 'share_target' };
    }
  }

  return null;
}

/**
 * Generates a 1-click desktop bookmarklet that scrapes the selected text (or visible email text)
 * on any webmail provider (Gmail, Outlook, iCloud, Fastmail, checkout pages) and opens
 * Budget Tracker with the text encoded in the client-side `#import=` URL fragment.
 */
export function buildReceiptBookmarklet(appUrl: string): string {
  const cleanUrl = appUrl.replace(/#.*$/, '').replace(/\?.*$/, '');
  const code = `(function(){var s=window.getSelection?String(window.getSelection()).trim():'';var b=(s||document.body.innerText||'').replace(/\\s+/g,' ').trim().slice(0,3200);if(!b){alert('No text found on this page to import.');return;}var p=JSON.stringify({source:'email',subject:document.title||'',body:b});window.open(${JSON.stringify(cleanUrl)}+'#import='+encodeURIComponent(p),'_blank');})();`;
  return `javascript:${code}`;
}
