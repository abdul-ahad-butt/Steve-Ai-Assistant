import React, { useState, useEffect } from "react";
import { Award, CheckCircle2, RefreshCw, BarChart2, ShieldCheck, Code, Globe, MessageSquare, Search } from "lucide-react";
import { api } from "../lib/api";
import type { EvalResultsResponse } from "../lib/api";

export const EvalsTab: React.FC = () => {
  const [data, setData] = useState<EvalResultsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getEvalResults();
      if (res.success && res.data) {
        setData(res.data);
      } else {
        setError("Benchmark evaluations data not found.");
      }
    } catch (e: any) {
      setError(e.message || "Failed to load evaluation benchmarks.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    api
      .getEvalResults()
      .then((res) => {
        if (!active) return;
        if (res.success && res.data) {
          setData(res.data);
          setError(null);
        } else {
          setError("Benchmark evaluations data not found.");
        }
      })
      .catch((e: any) => {
        if (active) setError(e?.message || "Failed to load evaluation benchmarks.");
      });
    return () => {
      active = false;
    };
  }, []);

  const getScoreColor = (score: number) => {
    if (score >= 4.5) return "text-emerald-400 border-emerald-500/40 bg-emerald-500/10";
    if (score >= 4.0) return "text-cyan-400 border-cyan-500/40 bg-cyan-500/10";
    if (score >= 3.0) return "text-amber-400 border-amber-500/40 bg-amber-500/10";
    return "text-rose-400 border-rose-500/40 bg-rose-500/10";
  };

  const getCategoryIcon = (cat: string) => {
    switch (cat.toLowerCase()) {
      case "casual":
        return <MessageSquare className="w-4 h-4 text-purple-400" />;
      case "coding":
        return <Code className="w-4 h-4 text-cyan-400" />;
      case "cybersecurity":
        return <ShieldCheck className="w-4 h-4 text-emerald-400" />;
      case "web-research":
        return <Globe className="w-4 h-4 text-amber-400" />;
      default:
        return <BarChart2 className="w-4 h-4 text-slate-400" />;
    }
  };

  const filteredDetails = (data?.details || []).filter((item) => {
    if (activeCategory !== "all" && item.category !== activeCategory) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        item.prompt.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.notes && item.notes.toLowerCase().includes(q))
      );
    }
    return true;
  });

  return (
    <div className="flex flex-col h-full bg-cyber-950 p-4 sm:p-6 overflow-y-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 mb-4 border-b border-cyber-border/60 gap-3">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center space-x-2">
            <Award className="w-5 h-5 text-cyan-400" />
            <span>Evaluation Benchmark Suite</span>
          </h2>
          <p className="text-xs text-slate-400">
            Automated regression defense & 4-dimensional rubric scoring across 40 production test directives.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="p-2 rounded-xl bg-cyber-900 border border-cyber-border text-slate-300 hover:text-white text-xs font-mono flex items-center space-x-1.5 transition-colors cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-cyan-400" : ""}`} />
          <span>Refresh Benchmark</span>
        </button>
      </div>

      {error ? (
        <div className="glass-card p-6 rounded-2xl border border-rose-500/30 text-rose-300 text-xs font-mono space-y-2">
          <div className="font-semibold flex items-center gap-2">
            <span>⚠️ Engine Disconnected</span>
            <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[10px]">LOCAL BRIDGE REQUIRED</span>
          </div>
          <p className="text-slate-300">{error}</p>
          <div className="p-3 bg-cyber-900/80 rounded-xl border border-cyber-border mt-2 text-[11px] text-slate-400">
            Tip: Run <code className="text-cyan-300">npx cloudflared tunnel --url http://127.0.0.1:8000</code> on your computer to bridge the local Gemma engine to Cloudflare.
          </div>
        </div>
      ) : !data ? (
        <div className="text-slate-500 font-mono text-xs py-8 text-center">
          Loading benchmark results...
        </div>
      ) : (
        <div className="space-y-6">
          {(data as any).offline && (
            <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300 text-xs font-mono flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span>⚡ Local Engine Offline</span>
                <span className="text-slate-400">|</span>
                <span className="text-slate-300">Connect Gemma via Cloudflare Tunnel to execute live evaluations.</span>
              </div>
              <code className="text-cyan-300 text-[11px] bg-cyber-900 px-2 py-1 rounded border border-cyber-border">
                cloudflared tunnel --url http://127.0.0.1:8000
              </code>
            </div>
          )}
          {/* Top Score Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            {/* Overall Aggregate */}
            <div className="glass-card p-4 rounded-xl border border-cyan-500/40 bg-cyan-950/20 sm:col-span-2 lg:col-span-1 flex flex-col justify-between">
              <div>
                <span className="text-[11px] font-mono text-slate-400 block mb-1">Overall Benchmark</span>
                <div className="flex items-baseline space-x-2">
                  <span className="text-3xl font-black text-cyan-300 font-mono">
                    {data.overall_score.toFixed(2)}
                  </span>
                  <span className="text-xs text-slate-400 font-mono">/ 5.0</span>
                </div>
              </div>
              <div className="mt-3 pt-2 border-t border-cyan-500/20 flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span>{data.total_prompts} Test Prompts</span>
                <span className="text-emerald-400 flex items-center space-x-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Validated</span>
                </span>
              </div>
            </div>

            {/* Categories */}
            {Object.entries(data.categories || {}).map(([catKey, catVal]) => (
              <div
                key={catKey}
                onClick={() => setActiveCategory(catKey === activeCategory ? "all" : catKey)}
                className={`glass-card p-4 rounded-xl border transition-all cursor-pointer ${
                  activeCategory === catKey
                    ? "border-cyan-400 bg-cyber-900/90 shadow-glow-cyan"
                    : "border-cyber-border hover:border-cyber-border/80"
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center space-x-1.5 capitalize font-semibold text-xs text-slate-200">
                    {getCategoryIcon(catKey)}
                    <span>{catKey}</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${getScoreColor(
                      catVal.average_score
                    )}`}
                  >
                    {catVal.average_score.toFixed(2)}
                  </span>
                </div>

                <div className="space-y-1 font-mono text-[10px] text-slate-400 pt-1">
                  {Object.entries(catVal.metrics || {}).map(([mKey, mVal]) => (
                    <div key={mKey} className="flex justify-between items-center">
                      <span className="capitalize">{mKey}:</span>
                      <span className="text-slate-200 font-bold">{mVal.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Test Cases Table Section */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center space-x-2">
                <span className="text-xs font-mono text-slate-400">Category Filter:</span>
                <button
                  type="button"
                  onClick={() => setActiveCategory("all")}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono cursor-pointer transition-colors ${
                    activeCategory === "all"
                      ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-bold"
                      : "bg-cyber-900 text-slate-400 hover:text-white border border-cyber-border"
                  }`}
                >
                  All ({data.details?.length || 0})
                </button>
                {Object.keys(data.categories || {}).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setActiveCategory(c)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-mono capitalize cursor-pointer transition-colors ${
                      activeCategory === c
                        ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-bold"
                        : "bg-cyber-900 text-slate-400 hover:text-white border border-cyber-border"
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>

              <div className="relative min-w-[220px]">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  placeholder="Search test prompt or notes..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-cyber-900 border border-cyber-border text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            {/* Test Details List */}
            <div className="space-y-2">
              {filteredDetails.map((det) => (
                <div
                  key={det.id}
                  className="glass-card p-3 rounded-xl border border-cyber-border text-xs font-mono flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center space-x-2 mb-1">
                      <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-cyber-800 text-cyan-300 border border-cyan-500/30">
                        {det.category}
                      </span>
                      <span className="text-slate-400 text-[11px]">#{det.id}</span>
                      <span className="text-white font-semibold truncate">{det.prompt}</span>
                    </div>
                    {det.notes && (
                      <p className="text-[11px] text-slate-400 font-sans">{det.notes}</p>
                    )}
                  </div>

                  <div className="flex items-center space-x-3 flex-shrink-0">
                    <div className="hidden md:flex items-center space-x-2 text-[10px] text-slate-400">
                      {det.metrics &&
                        Object.entries(det.metrics).map(([k, v]) => (
                          <span key={k} className="bg-cyber-900 px-1.5 py-0.5 rounded border border-cyber-border">
                            {k[0].toUpperCase()}: <b className="text-slate-200">{v.toFixed(1)}</b>
                          </span>
                        ))}
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded text-xs font-bold border ${getScoreColor(
                        det.score
                      )}`}
                    >
                      {det.score.toFixed(1)} / 5.0
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
