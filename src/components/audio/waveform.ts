/**
 * The playlist's waveform of a track: downloaded and decoded at most once per page visit, whatever the playlist does.
 * The playlist mounts only while it is open (PERF-07), and WaveSurfer, left to fetch the track itself, tied the
 * download to the open playlist: closing it aborted the download, and every open started the whole track (5.7 MB for
 * Heartbeat) from the first byte again. The HTTP cache cannot be counted on either: the player's own <audio> reads the
 * same file in ranges, and beside it a second fetch went to the network again (measured in Chromium).
 *
 * So the download and the decode belong to this module, not to the row: a close leaves them running, and the row
 * builds its WaveSurfer from what they leave. That is the peaks and the duration only (two 8,000-point channels,
 * 64 kB); the decoded audio (15 MB for Heartbeat, even at 8 kHz) is dropped as soon as the peaks are taken from it.
 */
type Waveform = { peaks: Float32Array[]; duration: number };

// WaveSurfer's own defaults: it decodes at 8 kHz and exports 8,000 points of its first two channels.
const SAMPLE_RATE = 8000;
const POINTS = 8000;
const CHANNELS = 2;

const waveforms = new Map<string, Promise<Waveform>>();

/**
 * The loudest sample of each of `points` equal stretches, with its sign, as WaveSurfer's exportPeaks takes them, so a
 * waveform drawn from the peaks has the bars it had when drawn from the whole decoded track.
 */
export function peaksOf(channel: Float32Array, points = POINTS): Float32Array {
  const peaks = new Float32Array(Math.min(points, channel.length));
  const stretch = channel.length / peaks.length;
  for (let j = 0; j < peaks.length; j++) {
    let peak = 0;
    for (let i = Math.floor(j * stretch), end = Math.ceil((j + 1) * stretch); i < end; i++) {
      if (Math.abs(channel[i]) > Math.abs(peak)) peak = channel[i];
    }
    peaks[j] = peak;
  }
  return peaks;
}

async function download(url: string): Promise<Waveform> {
  // No abort signal: the playlist closing must not stop it.
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to fetch ${url}: ${response.status}`);
  const data = await response.arrayBuffer();
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  try {
    const audio = await context.decodeAudioData(data);
    const peaks: Float32Array[] = [];
    for (let i = 0; i < Math.min(CHANNELS, audio.numberOfChannels); i++) peaks.push(peaksOf(audio.getChannelData(i)));
    return { peaks, duration: audio.duration };
  } finally {
    void context.close();
  }
}

/** The track's waveform: the one download of this page visit, started now or already under way or done. */
export function loadWaveform(url: string): Promise<Waveform> {
  let waveform = waveforms.get(url);
  if (!waveform) {
    const started = download(url);
    // A failed download is forgotten, so the next open of the playlist tries again.
    started.catch(() => {
      if (waveforms.get(url) === started) waveforms.delete(url);
    });
    waveforms.set(url, started);
    waveform = started;
  }
  return waveform;
}
