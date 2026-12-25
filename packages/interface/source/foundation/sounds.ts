/**
 * The sounds of Chatten. They are computed, so there are no recordings of anybody else.
 */

// The names of the sounds.
import type { Chime } from "@chatten/desk-protocol";

/** One part of a sound. */
interface SoundPart {

  /** The shape of the wave. */
  readonly shape: OscillatorType;

  /** The pitch at the start. */
  readonly startFrequency: number;

  /** The pitch at the end. */
  readonly endFrequency: number;

  /** When the part starts, in seconds. */
  readonly startTime: number;

  /** How long the part is, in seconds. */
  readonly duration: number;

  /** How loud the part is. */
  readonly volume: number;
}

/** The volume to which a part fades. The native function cannot reach zero. */
const SILENCE = 0.0001;

/** The parts of each sound. */
const SOUND_PARTS: Readonly<Record<Chime, readonly SoundPart[]>> = {
  "door-open": [
    { shape: "sawtooth", startFrequency: 90, endFrequency: 210, startTime: 0, duration: 0.28, volume: 0.05 },
    { shape: "sawtooth", startFrequency: 140, endFrequency: 260, startTime: 0.16, duration: 0.24, volume: 0.04 },
    { shape: "square", startFrequency: 900, endFrequency: 500, startTime: 0.42, duration: 0.04, volume: 0.05 },
  ],
  "door-close": [
    { shape: "sawtooth", startFrequency: 220, endFrequency: 110, startTime: 0, duration: 0.2, volume: 0.04 },
    { shape: "square", startFrequency: 120, endFrequency: 45, startTime: 0.2, duration: 0.16, volume: 0.16 },
    { shape: "triangle", startFrequency: 80, endFrequency: 35, startTime: 0.22, duration: 0.26, volume: 0.3 },
  ],
  "message-in": [
    { shape: "triangle", startFrequency: 659, endFrequency: 659, startTime: 0, duration: 0.12, volume: 0.22 },
    { shape: "triangle", startFrequency: 988, endFrequency: 988, startTime: 0.09, duration: 0.26, volume: 0.22 },
  ],
  "message-out": [{ shape: "triangle", startFrequency: 740, endFrequency: 988, startTime: 0, duration: 0.11, volume: 0.14 }],
};

/** Plays the sounds. */
const audioContext = new AudioContext();

/**
 * Plays one part.
 *
 * @param part The part.
 * @returns Nothing.
 */
function playPart(part: SoundPart): void {

  // Compute the times on the clock of the sound card.
  const startTime = audioContext.currentTime + part.startTime;

  // The part is silent afterwards.
  const endTime = startTime + part.duration;

  // The oscillator makes the tone.
  const oscillator = new OscillatorNode(audioContext, { type: part.shape, frequency: part.startFrequency });

  // The gain makes it fade.
  const gain = new GainNode(audioContext, { gain: part.volume });

  // Start with the first pitch.
  oscillator.frequency.setValueAtTime(part.startFrequency, startTime);

  // Slide to the last pitch.
  oscillator.frequency.exponentialRampToValueAtTime(part.endFrequency, endTime);

  // Start loud.
  gain.gain.setValueAtTime(part.volume, startTime);

  // Fade out.
  gain.gain.exponentialRampToValueAtTime(SILENCE, endTime);

  // Connect both with the speakers.
  oscillator.connect(gain).connect(audioContext.destination);

  // Start in time.
  oscillator.start(startTime);

  // Stop in time.
  oscillator.stop(endTime);
}

/**
 * Plays a sound.
 *
 * @param chime The name of the sound.
 * @returns Nothing.
 */
export function playChime(chime: Chime): void {

  // The parts overlap.
  SOUND_PARTS[chime].forEach(playPart);
}
