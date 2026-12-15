const tunes = {
  home: [523, 784],
  work: [659, 988],
  about: [698, 880],
  contact: [784, 1047],
  flip: [330, 523],
  on: [523, 659, 784, 1047],
  off: [392, 196],
} as const;

export function play(context: AudioContext, cue: keyof typeof tunes) {
  if (context.state === "suspended") void context.resume();
  const flip = cue === "flip";
  tunes[cue].forEach((hz, index) => {
    const start = context.currentTime + index * .065;
    const note = context.createOscillator();
    note.type = flip ? "sine" : "triangle";
    note.frequency.setValueAtTime(hz, start);
    if (flip) {
      // A pair of tiny pops with a soft, rounded attack.
      note.frequency.exponentialRampToValueAtTime(hz * 1.5, start + .028);
      note.frequency.exponentialRampToValueAtTime(hz * .85, start + .14);
    }
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(.085, start + .008);
    gain.gain.exponentialRampToValueAtTime(.0001, start + .23);
    note.connect(gain).connect(context.destination);
    note.start(start);
    note.stop(start + .24);
  });
}
