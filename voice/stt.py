"""Claude Toolbox VOICE - speech to text: 16 kHz s16le mono PCM on stdin, one JSON line per phrase on stdout.

Run by voice.mjs, never by hand: `venv/bin/python -I voice/stt.py`. The listener writes the microphone's PCM into this
process's stdin (zeros while the agent speaks: F8), and reads the phrases from its stdout. Nothing else goes anywhere:
no file, no log line with a word in it, no core dump (F13). stderr carries counts and exception NAMES only.

  {"type": "ready", "load_ms": ...}
  {"type": "phrase", "text": ..., "start": s, "end": s, "level_db": ..., "avg_logprob": ..., "no_speech_prob": ..., "stt_ms": ...}
  {"type": "error", "why": "<exception class>"}    Whisper failed on a phrase: the listener says so (F3)
  {"type": "eof"}                                   stdin closed

The phrase cutter is Silero VAD v6 (the copy faster-whisper ships), run window by window (512 samples, 32 ms).
"""
import ctypes, json, os, sys, time

# F13: this process holds what was heard - no core dump of it (apport files one under /var/crash otherwise, M13)
try:
    ctypes.CDLL(None).prctl(4, 0, 0, 0, 0)  # PR_SET_DUMPABLE = 4, 0
except Exception:
    pass

RATE = 16000
WIN = 512                                              # Silero's window at 16 kHz
CTX = 64                                               # the context it carries from the window before
THRESH = float(os.environ.get("VOICE_VAD_ON", "0.5"))   # speech starts at this probability
NEG = float(os.environ.get("VOICE_VAD_OFF", "0.35"))    # and is silence below this
END_MS = int(os.environ.get("VOICE_VAD_END_MS", "700"))  # a phrase ends after this much silence (M5: not measured on the owner's pauses)
MIN_MS = 250                                           # shorter is a click, not a phrase
PRE_MS = 300                                           # kept before the start: the first consonant of "Chef"
MAX_S = 25                                             # a phrase longer than this is cut (Whisper reads 30 s at most)


def emit(o):
    sys.stdout.write(json.dumps(o, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def main():
    t0 = time.time()
    import numpy as np
    from faster_whisper import WhisperModel
    from faster_whisper.vad import get_vad_model

    cache = os.environ.get("VOICE_CACHE") or os.path.expanduser("~/.cache/claude-toolbox-voice")
    model_path = os.environ.get("VOICE_MODEL") or os.path.join(cache, "models", "large-v3-turbo")
    model = WhisperModel(model_path, device=os.environ.get("VOICE_DEVICE", "cuda"),
                         compute_type=os.environ.get("VOICE_COMPUTE", "int8_float16"))
    beam = int(os.environ.get("VOICE_BEAM", "5"))
    vad = get_vad_model().session
    emit({"type": "ready", "load_ms": int((time.time() - t0) * 1000)})

    h = np.zeros((1, 1, 128), dtype="float32")
    c = np.zeros((1, 1, 128), dtype="float32")
    ctx = np.zeros(CTX, dtype="float32")
    pre = []                                           # the last PRE_MS of windows, before speech
    seg = None                                         # windows of the phrase being heard
    silent = 0                                         # samples of silence at its end
    pos = 0                                            # samples read so far
    seg_start = 0
    pre_n = max(1, PRE_MS * RATE // 1000 // WIN)
    end_n = END_MS * RATE // 1000
    stdin = sys.stdin.buffer

    def finish():
        nonlocal seg, silent
        if seg is None:
            return
        keep = len(seg) * WIN - max(0, silent - 200 * RATE // 1000)
        audio = np.concatenate(seg)[:max(keep, 0)]
        start = seg_start / RATE
        seg, silent = None, 0
        if len(audio) < MIN_MS * RATE // 1000:
            return
        level = float(20 * np.log10(np.sqrt(np.mean(audio * audio)) + 1e-9))
        t = time.time()
        try:
            parts, info = model.transcribe(audio, language="fr", beam_size=beam, vad_filter=False,
                                           condition_on_previous_text=False, without_timestamps=True)
            parts = list(parts)
        except Exception as e:                         # the NAME only: its message may quote the input
            emit({"type": "error", "why": type(e).__name__})
            return
        text = "".join(p.text for p in parts).strip()
        lp = min((p.avg_logprob for p in parts), default=-10.0)
        ns = max((p.no_speech_prob for p in parts), default=1.0)
        emit({"type": "phrase", "text": text, "start": round(start, 3), "end": round(start + len(audio) / RATE, 3),
              "level_db": round(level, 1), "avg_logprob": round(lp, 3), "no_speech_prob": round(ns, 3),
              "stt_ms": int((time.time() - t) * 1000)})

    buf = b""
    while True:
        chunk = stdin.read1(65536) if hasattr(stdin, "read1") else stdin.read(4096)
        if not chunk:
            break
        buf += chunk
        while len(buf) >= WIN * 2:
            win = np.frombuffer(buf[:WIN * 2], dtype=np.int16).astype(np.float32) / 32768.0
            buf = buf[WIN * 2:]
            x = np.concatenate([ctx, win]).reshape(1, CTX + WIN).astype(np.float32)
            out, h, c = vad.run(None, {"input": x, "h": h, "c": c})
            ctx = win[-CTX:]
            p = float(np.asarray(out).reshape(-1)[0])
            if seg is None:
                pre.append(win)
                if len(pre) > pre_n:
                    pre.pop(0)
                if p >= THRESH:
                    seg = list(pre)
                    seg_start = pos + WIN - len(pre) * WIN
                    pre, silent = [], 0
            else:
                seg.append(win)
                silent = silent + WIN if p < NEG else 0
                if silent >= end_n or len(seg) * WIN >= MAX_S * RATE:
                    finish()
            pos += WIN
    finish()
    emit({"type": "eof"})


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        sys.stderr.write("stt: stopped on %s\n" % type(e).__name__)
        sys.exit(1)
