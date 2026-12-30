// Preserve plain transcripts without inventing timestamps.
export function recordingCaptions(text: string) {
  return /^WEBVTT(?:\s|$)/.test(text)
    ? text
    : /^(?:\d+\s+)?\d\d:\d\d:\d\d,\d{3}\s+-->/u.test(text)
      ? 'WEBVTT\n\n' + text.replace(/(\d\d:\d\d:\d\d),(\d{3})/g, '$1.$2')
      : null;
}
