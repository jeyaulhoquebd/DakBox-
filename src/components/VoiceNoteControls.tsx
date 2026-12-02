import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play, Square, Trash2, Volume2, X } from 'lucide-react';
import {
  formatVoiceDuration,
  mapVoiceRecorderError,
  MAX_VOICE_DURATION_SECONDS,
  pickSupportedAudioMimeType,
  RecordedVoiceNote,
} from '../utils/voiceNotes';

export type VoiceRecorderStatus = 'idle' | 'recording' | 'recorded';

const PLAYBACK_SPEEDS = [1, 1.5, 2] as const;
type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

export function useVoiceRecorder() {
  const [status, setStatus] = useState<VoiceRecorderStatus>('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [recordedNote, setRecordedNote] = useState<RecordedVoiceNote | null>(
    null
  );
  const [recorderError, setRecorderError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const discardOnStopRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  const previewUrlRef = useRef<string | null>(null);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopMediaStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
  }, []);

  const revokePreviewUrl = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  const stopRecording = useCallback(() => {
    stopTimer();
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        stopMediaStream();
      }
    }
  }, [stopMediaStream, stopTimer]);

  const cancelOrClear = useCallback(() => {
    discardOnStopRef.current = true;
    stopTimer();
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // Ignore stop errors
      }
    }
    mediaRecorderRef.current = null;
    stopMediaStream();
    chunksRef.current = [];
    revokePreviewUrl();
    if (mountedRef.current) {
      setRecordedNote(null);
      setElapsedSeconds(0);
      setStatus('idle');
      setRecorderError(null);
    }
  }, [revokePreviewUrl, stopMediaStream, stopTimer]);

  const startRecording = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setRecorderError(
        'Voice recording is not supported in this browser.'
      );
      return;
    }

    // Reset any prior recording first
    discardOnStopRef.current = true;
    stopTimer();
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    stopMediaStream();
    revokePreviewUrl();
    setRecordedNote(null);
    setElapsedSeconds(0);
    setRecorderError(null);

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      if (mountedRef.current) {
        setRecorderError(mapVoiceRecorderError(err));
        setStatus('idle');
      }
      return;
    }

    if (!mountedRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    streamRef.current = stream;
    chunksRef.current = [];
    discardOnStopRef.current = false;

    const { mimeType, extension } = pickSupportedAudioMimeType();

    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
    } catch {
      try {
        recorder = new MediaRecorder(stream);
      } catch (err) {
        stopMediaStream();
        setRecorderError(mapVoiceRecorderError(err));
        setStatus('idle');
        return;
      }
    }

    mediaRecorderRef.current = recorder;
    startedAtRef.current = Date.now();

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onerror = () => {
      stopTimer();
      stopMediaStream();
      mediaRecorderRef.current = null;
      if (mountedRef.current) {
        setRecorderError('An error occurred while recording audio.');
        setStatus('idle');
      }
    };

    recorder.onstop = () => {
      stopTimer();
      stopMediaStream();
      mediaRecorderRef.current = null;

      if (discardOnStopRef.current || !mountedRef.current) {
        chunksRef.current = [];
        return;
      }

      const rawChunks = chunksRef.current;
      chunksRef.current = [];
      const resolvedMime =
        recorder.mimeType || mimeType || 'audio/webm';
      const resolvedExt = resolvedMime.includes('mp4')
        ? 'mp4'
        : extension;
      const blob = new Blob(rawChunks, { type: resolvedMime });

      if (blob.size <= 0) {
        setRecorderError('Recorded audio was empty. Please try again.');
        setStatus('idle');
        return;
      }

      const durationSeconds = Math.max(
        1,
        Math.min(
          MAX_VOICE_DURATION_SECONDS,
          Math.round((Date.now() - startedAtRef.current) / 1000)
        )
      );
      const previewUrl = URL.createObjectURL(blob);
      revokePreviewUrl();
      previewUrlRef.current = previewUrl;

      setRecordedNote({
        blob,
        previewUrl,
        mimeType: resolvedMime,
        extension: resolvedExt,
        durationSeconds,
      });
      setElapsedSeconds(durationSeconds);
      setStatus('recorded');
    };

    try {
      recorder.start(250);
    } catch (err) {
      stopMediaStream();
      mediaRecorderRef.current = null;
      setRecorderError(mapVoiceRecorderError(err));
      setStatus('idle');
      return;
    }

    setStatus('recording');
    timerRef.current = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
      if (!mountedRef.current) return;
      setElapsedSeconds(Math.min(MAX_VOICE_DURATION_SECONDS, elapsed));
      if (elapsed >= MAX_VOICE_DURATION_SECONDS) {
        stopRecording();
      }
    }, 200);
  }, [revokePreviewUrl, stopMediaStream, stopRecording, stopTimer]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      discardOnStopRef.current = true;
      stopTimer();
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== 'inactive'
      ) {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore unmount stop errors
        }
      }
      stopMediaStream();
      revokePreviewUrl();
    };
  }, [revokePreviewUrl, stopMediaStream, stopTimer]);

  return {
    status,
    elapsedSeconds,
    recordedNote,
    recorderError,
    dismissRecorderError: () => setRecorderError(null),
    startRecording,
    stopRecording,
    cancelRecording: cancelOrClear,
    clearVoiceNote: cancelOrClear,
  };
}

interface VoiceNoteTriggerButtonProps {
  status: VoiceRecorderStatus;
  elapsedSeconds: number;
  disabled?: boolean;
  compact?: boolean;
  onStart: () => void;
  onStop: () => void;
}

export function VoiceNoteTriggerButton({
  status,
  elapsedSeconds,
  disabled = false,
  compact = false,
  onStart,
  onStop,
}: VoiceNoteTriggerButtonProps) {
  const isRecording = status === 'recording';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        if (isRecording) {
          onStop();
        } else {
          void onStart();
        }
      }}
      title={
        isRecording
          ? 'Stop voice recording'
          : status === 'recorded'
            ? 'Record a new voice note'
            : 'Record a voice note (max 60s)'
      }
      aria-pressed={isRecording}
      className={`${
        compact ? 'min-h-[34px] px-2.5 py-1 text-xs' : 'min-h-[40px] px-3 sm:px-3.5 py-2 text-xs sm:text-sm'
      } inline-flex items-center gap-1.5 rounded-xl border font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer ${
        isRecording
          ? 'border-red-300 dark:border-red-500/50 bg-red-50 dark:bg-red-500/20 text-red-700 dark:text-red-200'
          : status === 'recorded'
            ? 'border-rose-200 dark:border-rose-500/40 bg-rose-50/80 dark:bg-rose-500/15 text-rose-700 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-500/25'
            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
      }`}
    >
      {isRecording ? (
        <>
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-600" />
          </span>
          <span className="font-mono tabular-nums">
            {formatVoiceDuration(elapsedSeconds)}
          </span>
          <Square className="h-3 w-3 fill-current" />
        </>
      ) : (
        <>
          <Mic className="h-4 w-4 text-rose-500 shrink-0" />
          <span>🎙️ Record Voice</span>
        </>
      )}
    </button>
  );
}

interface VoiceNotePlayerProps {
  url: string;
  durationSeconds?: number;
  variant?: 'default' | 'preview';
  label?: string;
}

export function VoiceNotePlayer({
  url,
  durationSeconds = 0,
  variant = 'default',
  label,
}: VoiceNotePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [mediaDuration, setMediaDuration] = useState<number>(durationSeconds);
  const [speed, setSpeed] = useState<PlaybackSpeed>(1);
  const [audioError, setAudioError] = useState<string | null>(null);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setMediaDuration(durationSeconds);
    setSpeed(1);
    setAudioError(null);
  }, [url, durationSeconds]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.playbackRate = speed;
    }
  }, [speed]);

  const effectiveDuration =
    Number.isFinite(mediaDuration) && mediaDuration > 0
      ? mediaDuration
      : Math.max(1, durationSeconds || 1);

  const progressPercent = Math.min(
    100,
    Math.max(0, (currentTime / effectiveDuration) * 100)
  );

  const handleTogglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    setAudioError(null);
    if (isPlaying) {
      audio.pause();
      return;
    }
    try {
      audio.playbackRate = speed;
      await audio.play();
    } catch {
      setAudioError('Unable to play this voice note in your browser.');
      setIsPlaying(false);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextTime = Number(e.target.value);
    setCurrentTime(nextTime);
    const audio = audioRef.current;
    if (audio && Number.isFinite(nextTime)) {
      audio.currentTime = nextTime;
    }
  };

  const handleCycleSpeed = () => {
    const currentIndex = PLAYBACK_SPEEDS.indexOf(speed);
    const nextSpeed =
      PLAYBACK_SPEEDS[(currentIndex + 1) % PLAYBACK_SPEEDS.length];
    setSpeed(nextSpeed);
  };

  return (
    <div
      className={`rounded-2xl border p-3.5 sm:p-4 transition-colors ${
        variant === 'preview'
          ? 'border-rose-200 dark:border-rose-500/30 bg-rose-50/60 dark:bg-rose-950/25'
          : 'border-slate-200 dark:border-slate-700/80 bg-gradient-to-br from-slate-50 via-white to-rose-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-rose-950/20 shadow-2xs'
      }`}
    >
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setMediaDuration(d);
          }
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setMediaDuration(d);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onPlay={() => {
          setIsPlaying(true);
          if (audioRef.current) {
            audioRef.current.playbackRate = speed;
          }
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onError={() => {
          setIsPlaying(false);
          setAudioError('Could not load audio file.');
        }}
      />

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void handleTogglePlay()}
          aria-label={isPlaying ? 'Pause voice note' : 'Play voice note'}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-600 text-white shadow-xs transition-all hover:bg-rose-700 active:scale-95 cursor-pointer"
        >
          {isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="h-4 w-4 fill-current translate-x-[1px]" />
          )}
        </button>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100 truncate">
              <Volume2 className="h-3.5 w-3.5 shrink-0 text-rose-500" />
              <span>{label || '🎙️ Voice Note'}</span>
            </span>
            <span className="font-mono text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
              {formatVoiceDuration(currentTime)} /{' '}
              {formatVoiceDuration(effectiveDuration)}
            </span>
          </div>

          <div className="relative flex items-center">
            <input
              type="range"
              min={0}
              max={effectiveDuration}
              step={0.05}
              value={Math.min(currentTime, effectiveDuration)}
              onChange={handleSeek}
              aria-label="Seek voice note progress"
              style={{
                background: `linear-gradient(to right, #e11d48 ${progressPercent}%, rgba(148, 163, 184, 0.35) ${progressPercent}%)`,
              }}
              className="h-1.5 w-full appearance-none rounded-full cursor-pointer accent-rose-600"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleCycleSpeed}
          aria-label={`Playback speed ${speed}x. Click to change speed.`}
          title="Toggle playback speed (1x / 1.5x / 2x)"
          className="min-h-[34px] min-w-[46px] shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 font-mono text-xs font-bold text-slate-700 dark:text-slate-200 shadow-2xs transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
        >
          {speed}x
        </button>
      </div>

      {audioError && (
        <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">
          {audioError}
        </p>
      )}
    </div>
  );
}

interface VoiceNoteComposerPanelProps {
  status: VoiceRecorderStatus;
  elapsedSeconds: number;
  recordedNote: RecordedVoiceNote | null;
  recorderError: string | null;
  uploadProgress: number | null;
  disabled?: boolean;
  onStop: () => void;
  onCancel: () => void;
  onDismissError: () => void;
}

export function VoiceNoteComposerPanel({
  status,
  elapsedSeconds,
  recordedNote,
  recorderError,
  uploadProgress,
  disabled = false,
  onStop,
  onCancel,
  onDismissError,
}: VoiceNoteComposerPanelProps) {
  if (status === 'idle' && !recorderError) return null;

  return (
    <div className="space-y-2">
      {recorderError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-red-200 dark:border-red-500/35 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:text-red-200"
        >
          <span>{recorderError}</span>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss microphone error"
            className="rounded-lg p-1 text-red-500 hover:bg-red-100 dark:hover:bg-red-900/40"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {status === 'recording' && (
        <div className="rounded-2xl border border-red-200 dark:border-red-500/40 bg-red-50/85 dark:bg-red-950/35 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-3 w-3 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-red-600" />
              </span>
              <span className="text-xs sm:text-sm font-semibold text-red-800 dark:text-red-200">
                Recording Voice Note...
              </span>
              <span className="rounded-md bg-red-100 dark:bg-red-500/25 px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-red-700 dark:text-red-200">
                {formatVoiceDuration(elapsedSeconds)} /{' '}
                {formatVoiceDuration(MAX_VOICE_DURATION_SECONDS)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onStop}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-red-600 px-3 py-1 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-red-700 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stop</span>
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-500/40 bg-white dark:bg-slate-900 px-3 py-1 text-xs font-medium text-red-700 dark:text-red-200 transition-colors hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                <span>Cancel</span>
              </button>
            </div>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-red-200/80 dark:bg-red-900/50">
            <div
              className="h-full rounded-full bg-red-600 transition-all duration-200"
              style={{
                width: `${Math.min(
                  100,
                  (elapsedSeconds / MAX_VOICE_DURATION_SECONDS) * 100
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {status === 'recorded' && recordedNote && (
        <div className="space-y-2">
          <div className="flex items-start gap-2">
            <div className="flex-1 min-w-0">
              <VoiceNotePlayer
                url={recordedNote.previewUrl}
                durationSeconds={recordedNote.durationSeconds}
                variant="preview"
                label="Preview Audio"
              />
            </div>
            <button
              type="button"
              disabled={disabled}
              onClick={onCancel}
              title="Cancel / remove voice note"
              aria-label="Cancel voice note"
              className="mt-1 inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 transition-colors hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-700 dark:hover:text-red-300 hover:border-red-200 dark:hover:border-red-500/35 disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Cancel</span>
            </button>
          </div>

          {uploadProgress !== null && (
            <div className="flex items-center gap-2 px-1 text-xs font-medium text-rose-700 dark:text-rose-300">
              <span>Uploading voice note to Cloudinary...</span>
              <span className="font-mono tabular-nums">{uploadProgress}%</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
