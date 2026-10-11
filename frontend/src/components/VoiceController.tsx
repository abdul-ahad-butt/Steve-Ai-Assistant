import React from "react";
import { Mic, MicOff, Volume2, VolumeX, Square, Radio } from "lucide-react";

interface VoiceControllerProps {
  isListening: boolean;
  isSpeaking: boolean;
  autoRead: boolean;
  hasSTTSupport: boolean;
  hasTTSSupport: boolean;
  transcript?: string;
  onToggleListening: () => void;
  onToggleAutoRead: () => void;
  onStopSpeaking: () => void;
}

export const VoiceController: React.FC<VoiceControllerProps> = ({
  isListening,
  isSpeaking,
  autoRead,
  hasSTTSupport,
  hasTTSSupport,
  transcript,
  onToggleListening,
  onToggleAutoRead,
  onStopSpeaking,
}) => {
  return (
    <div className="flex items-center space-x-2">
      {/* Listening Indicator / Transcript Toast */}
      {isListening && (
        <div className="hidden sm:flex items-center space-x-2 px-3 py-1 rounded-lg bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-xs font-mono animate-pulse">
          <Radio className="w-3.5 h-3.5 text-emerald-400 animate-spin" />
          <span className="truncate max-w-[180px]">
            {transcript ? `"${transcript}"` : "Listening for voice..."}
          </span>
        </div>
      )}

      {/* TTS Active Speaking Stop Button */}
      {isSpeaking && (
        <button
          type="button"
          onClick={onStopSpeaking}
          className="p-2 rounded-xl bg-cyan-950/80 border border-cyan-500/50 text-cyan-300 hover:text-white transition-all flex items-center space-x-1.5 cursor-pointer shadow-glow-cyan"
          title="Stop Steve's Voice Playback"
        >
          <Square className="w-3.5 h-3.5 fill-cyan-400 text-cyan-400" />
          <span className="text-xs font-mono hidden md:inline">Mute Voice</span>
        </button>
      )}

      {/* Auto-Read Toggle */}
      {hasTTSSupport && (
        <button
          type="button"
          onClick={onToggleAutoRead}
          className={`p-2 rounded-xl border transition-colors cursor-pointer ${
            autoRead
              ? "bg-cyber-900 border-cyan-500/40 text-cyan-400 hover:text-cyan-300"
              : "bg-cyber-900/60 border-cyber-border text-slate-500 hover:text-slate-400"
          }`}
          title={autoRead ? "Steve Auto-Voice ON (Click to Mute)" : "Steve Auto-Voice OFF (Click to Enable)"}
        >
          {autoRead ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
        </button>
      )}

      {/* Microphone Capture Button */}
      {hasSTTSupport && (
        <button
          type="button"
          onClick={onToggleListening}
          className={`p-2.5 rounded-xl border transition-all cursor-pointer relative ${
            isListening
              ? "bg-emerald-500 text-cyber-950 border-emerald-400 shadow-glow-emerald"
              : "bg-cyber-900 border-cyber-border text-slate-300 hover:text-white hover:border-emerald-500/40"
          }`}
          title={isListening ? "Stop listening (Transcribing...)" : "Click to speak to Steve"}
        >
          {isListening ? (
            <MicOff className="w-4 h-4" />
          ) : (
            <Mic className="w-4 h-4 text-emerald-400" />
          )}
          {isListening && (
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-400 rounded-full animate-ping" />
          )}
        </button>
      )}
    </div>
  );
};
