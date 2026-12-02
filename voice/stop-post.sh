#!/bin/sh
# Claude Toolbox VOICE - ExecStopPost of the listener's service: it stopped. A clean stop (`voix stop`) says nothing more;
# any other end - a crash, an OOM kill, a restart loop given up - plays ONE pre-rendered sound in the HEADSET (F3: "the
# listener dying" is heard), and never in the room: the headset's sink gone, nothing plays. No Python, no GPU, no Piper.
[ "$SERVICE_RESULT" = "success" ] && exit 0
SOUND="${VOICE_CACHE:-$HOME/.cache/claude-toolbox-voice}/sounds/ecoute-arretee.wav"
[ -f "$SOUND" ] || exit 0
[ -n "$VOICE_SINK" ] || exit 0
pactl list short sinks 2>/dev/null | cut -f2 | grep -qxF "$VOICE_SINK" || exit 0
exec timeout 20 pw-play --target "$VOICE_SINK" "$SOUND"
