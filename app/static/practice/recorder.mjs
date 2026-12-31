// Record the user's voice for one sentence. The recording stays in the page's
// memory: it is never uploaded or saved, and the microphone is released as
// soon as the recording stops.

const MAX_SECONDS = 90;
const TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];

export const canRecord = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);

// Resolves to {stop, finished}; `finished` resolves to a Blob, or null if
// nothing was recorded.
export async function startRecording() {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (err) {
    throw new Error(err.name === "NotAllowedError" ? "allow the microphone for this page, then try again"
      : err.name === "NotFoundError" ? "no microphone was found" : `the microphone could not start (${err.name})`);
  }
  const release = () => stream.getTracks().forEach((t) => t.stop());
  try {
    const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const pieces = [];
    recorder.ondataavailable = (ev) => { if (ev.data.size) pieces.push(ev.data); };
    const finished = new Promise((resolve) => {
      recorder.onstop = () => {
        clearTimeout(limit);
        release();
        resolve(pieces.length ? new Blob(pieces, { type: recorder.mimeType }) : null);
      };
    });
    const stop = () => { if (recorder.state !== "inactive") recorder.stop(); };
    const limit = setTimeout(stop, MAX_SECONDS * 1000);
    recorder.start();
    return { stop, finished };
  } catch (err) {
    release();
    throw err;
  }
}
