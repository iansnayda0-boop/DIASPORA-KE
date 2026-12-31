import { describe, expect, it } from 'vitest';
import {
  codecLabel,
  codecQuery,
  describePlaybackProblem,
  normalizeVideoFile,
  parseMp4Moov,
  videoMimeForFileName,
} from './videoCompat';

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function asciiBytes(text: string): Uint8Array {
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

function box(type: string, ...payload: Uint8Array[]): Uint8Array {
  const body = concatBytes(...payload);
  const out = new Uint8Array(8 + body.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, out.length);
  out.set(asciiBytes(type), 4);
  out.set(body, 8);
  return out;
}

function fullBoxHeader(entryCount = 1): Uint8Array {
  const out = new Uint8Array(8);
  const view = new DataView(out.buffer);
  view.setUint32(4, entryCount);
  return out;
}

function sampleEntry(fourcc: string): Uint8Array {
  const out = new Uint8Array(16);
  const view = new DataView(out.buffer);
  view.setUint32(0, 16);
  out.set(asciiBytes(fourcc), 4);
  return out;
}

function trak(handler: string, fourcc: string): Uint8Array {
  const hdlr = box('hdlr', new Uint8Array(8), asciiBytes(handler), new Uint8Array(12));
  const stsd = box('stsd', fullBoxHeader(1), sampleEntry(fourcc));
  const stbl = box('stbl', stsd);
  const minf = box('minf', stbl);
  const mdia = box('mdia', hdlr, minf);
  return box('trak', mdia);
}

function moovWith(videoFourcc: string, audioFourcc: string | null): Uint8Array {
  const ftyp = box('ftyp', asciiBytes('isom'), new Uint8Array(4));
  const tracks = [trak('vide', videoFourcc)];
  if (audioFourcc) tracks.push(trak('soun', audioFourcc));
  return concatBytes(ftyp, box('moov', ...tracks));
}

describe('MP4 codec inspection', () => {
  it('reads H.264 video and AAC audio from the moov atom', () => {
    expect(parseMp4Moov(moovWith('avc1', 'mp4a'))).toEqual({
      videoCodec: 'h264',
      audioCodec: 'aac',
    });
  });

  it('detects HEVC (H.265) video inside an MP4 file', () => {
    expect(parseMp4Moov(moovWith('hvc1', null))).toEqual({
      videoCodec: 'hevc',
      audioCodec: null,
    });
    expect(parseMp4Moov(moovWith('hev1', 'mp4a')).videoCodec).toBe('hevc');
  });

  it('detects VP9 and AV1 video', () => {
    expect(parseMp4Moov(moovWith('vp09', null)).videoCodec).toBe('vp9');
    expect(parseMp4Moov(moovWith('av01', null)).videoCodec).toBe('av1');
  });

  it('returns empty codecs when there is no moov atom', () => {
    expect(parseMp4Moov(new Uint8Array([0, 0, 0, 8, 102, 116, 121, 112]))).toEqual({
      videoCodec: null,
      audioCodec: null,
    });
  });
});

describe('video file classification', () => {
  it('infers a video MIME type from the extension when the picker gives none', () => {
    const empty = new File(['x'], 'holiday.MOV', { type: '' });
    expect(normalizeVideoFile(empty)?.type).toBe('video/quicktime');
    const generic = new File(['x'], 'clip.mkv', { type: 'application/octet-stream' });
    expect(normalizeVideoFile(generic)?.type).toBe('video/x-matroska');
    const already = new File(['x'], 'clip.mp4', { type: 'video/mp4' });
    expect(normalizeVideoFile(already)).toBe(already);
  });

  it('rejects files that are not videos', () => {
    expect(normalizeVideoFile(new File(['x'], 'notes.txt', { type: 'text/plain' }))).toBeNull();
    expect(normalizeVideoFile(new File(['x'], 'photo.jpg', { type: 'image/jpeg' }))).toBeNull();
  });

  it('maps extensions to MIME types', () => {
    expect(videoMimeForFileName('a.mp4')).toBe('video/mp4');
    expect(videoMimeForFileName('a.3GP')).toBe('video/3gpp');
    expect(videoMimeForFileName('a.unknown')).toBeNull();
  });
});

describe('playback problem messages', () => {
  it('explains HEVC MP4 problems without telling the user to pick an MP4', () => {
    const problem = describePlaybackProblem({
      container: 'mp4',
      containerLabel: 'MP4',
      videoCodec: 'hevc',
      audioCodec: 'aac',
    });
    expect(problem.reason).toBe('unsupported-codec');
    expect(problem.canConvert).toBe(true);
    expect(problem.message).toContain('HEVC (H.265)');
    expect(problem.message).not.toContain('Choose an MP4 or WebM');
    expect(problem.message).toContain('Convert');
  });

  it('recommends conversion for MKV/AVI containers', () => {
    const problem = describePlaybackProblem({
      container: 'other',
      containerLabel: 'MKV',
      videoCodec: null,
      audioCodec: null,
    });
    expect(problem.reason).toBe('needs-conversion');
    expect(problem.canConvert).toBe(true);
    expect(problem.message).toContain('MKV');
  });

  it('marks unreadable files as not convertible', () => {
    const damaged = describePlaybackProblem({
      container: 'mp4',
      containerLabel: 'MP4',
      videoCodec: null,
      audioCodec: null,
    });
    expect(damaged.reason).toBe('unreadable');
    expect(damaged.canConvert).toBe(false);
    const unknown = describePlaybackProblem({
      container: 'unknown',
      containerLabel: 'video',
      videoCodec: null,
      audioCodec: null,
    });
    expect(unknown.canConvert).toBe(false);
  });

  it('uses clear codec labels and codec queries', () => {
    expect(codecLabel('hevc')).toBe('HEVC (H.265)');
    expect(codecLabel('h264')).toBe('H.264 (AVC)');
    expect(
      codecQuery({
        container: 'mp4',
        containerLabel: 'MP4',
        videoCodec: 'h264',
        audioCodec: 'aac',
      }),
    ).toBe('video/mp4; codecs="avc1.42E01E, mp4a.40.2"');
    expect(
      codecQuery({
        container: 'webm',
        containerLabel: 'WebM',
        videoCodec: 'vp9',
        audioCodec: 'opus',
      }),
    ).toBe('video/webm; codecs="vp9, opus"');
  });
});
