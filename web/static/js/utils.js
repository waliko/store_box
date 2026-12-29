const EDGE_PUNCTUATION = ".,;:!?()[]{}\"'«»…/\\";

export const MAX_CONTENTS = 500;
export const BOXES_PER_PAGE = 9;
export const SEARCH_PER_PAGE = 6;

export function pluralize(count, one, few, many) {
  const value = Math.abs(Number(count)) || 0;
  const mod100 = value % 100;
  const mod10 = value % 10;
  if (mod100 > 10 && mod100 < 20) return many;
  if (mod10 > 1 && mod10 < 5) return few;
  if (mod10 === 1) return one;
  return many;
}

export function formatNumber(value) {
  return new Intl.NumberFormat("ru-RU").format(Number(value) || 0);
}

export function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(date)
    .replace(" г.", "");
}

export function formatBytes(value) {
  const bytes = Number(value) || 0;
  if (bytes >= 1024 * 1024) {
    const megabytes = bytes / (1024 * 1024);
    return `${Number.isInteger(megabytes) ? megabytes : megabytes.toFixed(1)} МБ`;
  }
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${bytes} Б`;
}

export function toneForLetter(letter) {
  let sum = 0;
  for (const char of String(letter || "?").toUpperCase()) {
    sum = (sum * 31 + char.codePointAt(0)) % 6;
  }
  return sum;
}

export function sortCategories(categories) {
  return [...categories].sort(
    (a, b) => a.letter.localeCompare(b.letter, "ru") || a.id - b.id,
  );
}

export function parsePositiveInt(value, fallback = 1) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function stripEdgePunctuation(word) {
  let start = 0;
  let end = word.length;
  while (start < end && EDGE_PUNCTUATION.includes(word[start])) start += 1;
  while (end > start && EDGE_PUNCTUATION.includes(word[end - 1])) end -= 1;
  return word.slice(start, end);
}

/**
 * Mirrors the server-side tokenization so that highlighted fragments match the
 * words the API actually searched for.
 */
export function searchTokens(query) {
  const normalized = String(query || "")
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll("ё", "е")
    .trim();
  const seen = new Set();
  const tokens = [];
  for (const rawWord of normalized.split(/\s+/)) {
    const word = stripEdgePunctuation(rawWord);
    if (word && !seen.has(word)) {
      seen.add(word);
      tokens.push(word);
    }
  }
  return tokens;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Returns a DocumentFragment with every occurrence of the search words wrapped
 * in <mark>. User-provided text is only ever inserted as text nodes.
 */
export function highlightText(text, tokens) {
  const fragment = document.createDocumentFragment();
  const source = String(text ?? "");
  if (!source) return fragment;
  const usable = tokens.filter(Boolean);
  if (!usable.length) {
    fragment.append(document.createTextNode(source));
    return fragment;
  }

  const sorted = [...new Set(usable)].sort((a, b) => b.length - a.length);
  const pattern = sorted
    .map((token) =>
      Array.from(token)
        .map((char) => {
          if (char === "е" || char === "ё") return "[её]";
          return escapeRegExp(char);
        })
        .join(""),
    )
    .join("|");

  let regex;
  try {
    regex = new RegExp(`(${pattern})`, "giu");
  } catch {
    fragment.append(document.createTextNode(source));
    return fragment;
  }

  const parts = source.split(regex);
  parts.forEach((part, index) => {
    if (!part) return;
    if (index % 2 === 1) {
      fragment.append(document.createElement("mark"));
      fragment.lastChild.textContent = part;
    } else {
      fragment.append(document.createTextNode(part));
    }
  });
  return fragment;
}
