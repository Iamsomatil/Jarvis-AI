// Retain a trailing fragment until a sentence is complete; bound long unpunctuated output.
export function splitSpeech(
  buffer: string,
  flush = false,
): { segments: string[]; rest: string } {
  const segments: string[] = [];
  let rest = buffer;
  while (rest.length) {
    const m = rest.match(/^([\s\S]*?[.!?](?:["')\]]?)(?:\s+|$))/);
    if (m) {
      segments.push(m[1].trim());
      rest = rest.slice(m[1].length);
    } else if (rest.length > 300) {
      let cut = rest.lastIndexOf(" ", 280);
      if (cut < 50) cut = 280;
      segments.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut);
    } else break;
  }
  if (flush && rest.trim()) {
    segments.push(rest.trim());
    rest = "";
  }
  return { segments: segments.filter(Boolean), rest };
}
