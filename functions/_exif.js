// Reads the date a JPEG photo was taken from its EXIF data (DateTimeOriginal, else DateTime). Returns "YYYY-MM-DD" or null.
// PNG and WebP, screenshots and photos re-sent through apps that strip metadata have none, so the member is then asked for the month and year.
export function exifDate(b) {
  try {
    if (b[0] !== 0xff || b[1] !== 0xd8) return null;
    let i = 2;
    while (i + 4 < b.length && b[i] === 0xff) {
      const marker = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
      if (marker === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66) return fromTiff(b, i + 10);
      if (marker === 0xda || len < 2) break;
      i += 2 + len;
    }
  } catch {}
  return null;
}
function fromTiff(b, t) {
  const le = b[t] === 0x49;
  const u16 = o => le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1];
  const u32 = o => (le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3])) >>> 0;
  const ascii = (o, n) => String.fromCharCode(...b.slice(o, o + n)).replace(/\0.*$/, "");
  const tags = ifd => { const out = {}; const n = u16(ifd); for (let k = 0; k < n && k < 200; k++) { const e = ifd + 2 + k * 12; out[u16(e)] = { type: u16(e + 2), count: u32(e + 4), val: e + 8 }; } return out; };
  const read = tg => ascii(tg.count > 4 ? t + u32(tg.val) : tg.val, tg.count);
  const ifd0 = tags(t + u32(t + 4));
  let s = null;
  if (ifd0[0x8769]) { const ex = tags(t + u32(ifd0[0x8769].val)); if (ex[0x9003]) s = read(ex[0x9003]); else if (ex[0x9004]) s = read(ex[0x9004]); }
  if (!s && ifd0[0x0132]) s = read(ifd0[0x0132]);
  const m = s && /^(\d{4}):(\d{2}):(\d{2})/.exec(s);
  if (!m || m[1] < "1990") return null;
  const d = `${m[1]}-${m[2]}-${m[3]}`;
  return isNaN(Date.parse(d)) ? null : d;
}
