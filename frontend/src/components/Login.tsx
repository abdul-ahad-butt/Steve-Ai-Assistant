import { useState } from "react";
import { Shield, Lock, User as UserIcon, Eye, EyeOff, KeyRound, AlertTriangle, Cpu, CheckCircle } from "lucide-react";
import { api } from "../lib/api";
import type { User } from "../lib/api";

interface LoginProps {
  onLoginSuccess: (user: User) => void;
}

export const Login: React.FC<LoginProps> = ({ onLoginSuccess }) => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password.trim()) {
      setError("Please enter both username and password.");
      return;
    }

    setLoading(true);
    try {
      const data = await api.login(username.trim(), password);
      onLoginSuccess(data.user);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Authentication challenge failed.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden bg-cyber-950">
      {/* Background Cyber Grid Elements */}
      <div className="absolute inset-0 bg-[radial-gradient(#1e2e50_1px,transparent_1px)] [background-size:24px_24px] opacity-30 pointer-events-none" />
      <div className="absolute top-1/4 -left-32 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -right-32 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md z-10 animate-fade-in">
        {/* Terminal Header Bar */}
        <div className="glass-panel rounded-2xl overflow-hidden shadow-2xl border border-cyber-border/80">
          <div className="bg-cyber-900/90 px-5 py-3 border-b border-cyber-border flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <span className="w-3 h-3 rounded-full bg-rose-500/80 inline-block" />
              <span className="w-3 h-3 rounded-full bg-amber-500/80 inline-block" />
              <span className="w-3 h-3 rounded-full bg-emerald-500/80 inline-block" />
              <span className="ml-2 text-xs font-mono text-slate-400">auth.guard://edge-session</span>
            </div>
            <div className="flex items-center space-x-1.5 text-xs text-emerald-400 font-mono">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>GATEWAY ACTIVE</span>
            </div>
          </div>

          <div className="p-8">
            {/* Branding */}
            <div className="text-center mb-7">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-cyber-800 border border-cyber-border text-steve-cyan mb-4 shadow-glow-cyan">
                <Shield className="w-7 h-7 text-cyan-400" />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-white mb-1">
                Steve Edge Platform
              </h1>
              <p className="text-sm text-slate-400">
                Personal Assistant & Cyber Operations Portal
              </p>
              <div className="mt-2.5 inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono bg-cyber-850 border border-cyan-500/30 text-cyan-300">
                <Cpu className="w-3 h-3 text-cyan-400" />
                <span>Dual-Brain Engine · Mythos + Qwen2.5-Coder</span>
              </div>
            </div>

            {/* Error Message */}
            {error && (
              <div className="mb-5 p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/50 flex items-start space-x-3 text-rose-300 text-sm animate-fade-in">
                <AlertTriangle className="w-5 h-5 flex-shrink-0 text-rose-400 mt-0.5" />
                <div className="flex-1">
                  <p className="font-medium">Access Challenge Rejected</p>
                  <p className="text-xs text-rose-400/90 mt-0.5">{error}</p>
                </div>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-mono text-slate-400 uppercase tracking-wider mb-1.5">
                  Identity (Username)
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <UserIcon className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. steve_admin"
                    className="glass-input w-full pl-10 pr-4 py-2.5 rounded-xl text-sm text-white placeholder-slate-600 font-mono"
                    disabled={loading}
                    autoComplete="username"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-mono text-slate-400 uppercase tracking-wider mb-1.5">
                  Keyphrase (Password)
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••••••"
                    className="glass-input w-full pl-10 pr-10 py-2.5 rounded-xl text-sm text-white placeholder-slate-600 font-mono"
                    disabled={loading}
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-300 transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-3 px-4 rounded-xl font-medium text-sm text-cyber-950 bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 transition-all shadow-glow-cyan flex items-center justify-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {loading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-cyber-950 border-t-transparent rounded-full animate-spin" />
                    <span>Verifying Web Crypto Token...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>Authenticate & Enter</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Cryptographic Security Footer */}
          <div className="bg-cyber-900/60 px-6 py-3 border-t border-cyber-border text-center">
            <div className="flex items-center justify-center space-x-2 text-[11px] text-slate-500 font-mono">
              <CheckCircle className="w-3.5 h-3.5 text-emerald-400/80" />
              <span>Hardened PBKDF2-SHA256 • HMAC Signed JWT</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
