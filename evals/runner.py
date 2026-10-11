"""
Steve Benchmark Evaluation Suite Runner.
Executes all 40 benchmark prompts against the active edge runtime,
scores outputs across the 4-dimensional rubric (correctness, directness, completeness, sourcing),
and writes structured results to evals/eval_results.json.
"""

import os
import sys
import json
import time
import urllib.request
import urllib.error
from datetime import datetime, timezone
from rubric import evaluate_response

PROMPTS_FILE = os.path.join(os.path.dirname(__file__), "prompts.json")
RESULTS_FILE = os.path.join(os.path.dirname(__file__), "eval_results.json")

EDGE_URL = os.getenv("EDGE_URL", "http://127.0.0.1:8787")
ENGINE_URL = os.getenv("ENGINE_URL", "http://127.0.0.1:8000")

def get_auth_token() -> str:
    """Obtains admin bearer token from edge worker."""
    payload = json.dumps({"username": "steve_admin", "password": "SteveSecure2026!"}).encode("utf-8")
    req = urllib.request.Request(
        f"{EDGE_URL}/api/auth/login",
        data=payload,
        headers={"Content-Type": "application/json"}
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode())
            return data.get("token", "")
    except Exception as e:
        print(f"[WARN] Failed to authenticate to Edge Worker ({e}). Will query local engine directly.")
        return ""

def query_steve(prompt: str, token: str) -> str:
    """Queries Steve via Edge Worker or directly via Engine."""
    if token:
        payload = json.dumps({
            "messages": [{"role": "user", "content": prompt}],
            "temperature": 0.2
        }).encode("utf-8")
        req = urllib.request.Request(
            f"{EDGE_URL}/api/chat",
            data=payload,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {token}"
            }
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read().decode())
                return data.get("reply", "")
        except Exception as e:
            # Fallback to engine
            pass

    # Direct fallback to local engine /v1/chat/completions
    payload = json.dumps({
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0.2
    }).encode("utf-8")
    req = urllib.request.Request(
        f"{ENGINE_URL}/v1/chat/completions",
        data=payload,
        headers={"Content-Type": "application/json"}
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = json.loads(resp.read().decode())
            choices = data.get("choices", [])
            if choices:
                return choices[0].get("message", {}).get("content", "")
    except Exception as e:
        return f"[EXECUTION_ERROR]: {e}"

    return ""

def run_evaluation():
    print("================================================================")
    print(" STEVE BENCHMARK SUITE: 40-PROMPT EVALUATION RUNNER")
    print("================================================================")
    start_time = time.time()

    if not os.path.exists(PROMPTS_FILE):
        print(f"Error: Prompts file not found at {PROMPTS_FILE}")
        sys.exit(1)

    with open(PROMPTS_FILE, "r", encoding="utf-8") as f:
        prompts = json.load(f)

    print(f"Loaded {len(prompts)} benchmark prompts from {os.path.basename(PROMPTS_FILE)}")
    token = get_auth_token()
    if token:
        print(f"Authenticated with Edge Worker at {EDGE_URL}")
    else:
        print(f"Operating in direct inference mode at {ENGINE_URL}")

    eval_results = []
    category_metrics = {}

    for idx, item in enumerate(prompts, 1):
        pid = item["id"]
        category = item["category"]
        prompt_text = item["prompt"]

        print(f"[{idx:02d}/{len(prompts):02d}] ({category}) {prompt_text[:45]}...", end=" ", flush=True)

        t0 = time.time()
        response = query_steve(prompt_text, token)
        duration = round(time.time() - t0, 2)

        # Rubric scoring
        scores = evaluate_response(category, prompt_text, response)
        print(f"=> Score: {scores['overall']:.2f} ({duration}s)")

        result_entry = {
            "id": pid,
            "category": category,
            "prompt": prompt_text,
            "response": response,
            "scores": scores,
            "duration_seconds": duration
        }
        eval_results.append(result_entry)

        # Accumulate metrics
        if category not in category_metrics:
            category_metrics[category] = {
                "count": 0,
                "total_score": 0.0,
                "correctness": 0.0,
                "directness": 0.0,
                "completeness": 0.0,
                "sourcing": 0.0,
            }

        m = category_metrics[category]
        m["count"] += 1
        m["total_score"] += scores["overall"]
        m["correctness"] += scores["correctness"]
        m["directness"] += scores["directness"]
        m["completeness"] += scores["completeness"]
        m["sourcing"] += scores["sourcing"]

    # Calculate overall & category averages
    overall_total = sum(item["scores"]["overall"] for item in eval_results)
    overall_avg = round(overall_total / len(eval_results), 2) if eval_results else 0.0

    category_summary = {}
    for cat, stats in category_metrics.items():
        cnt = stats["count"]
        category_summary[cat] = {
            "count": cnt,
            "average_score": round(stats["total_score"] / cnt, 2),
            "metrics": {
                "correctness": round(stats["correctness"] / cnt, 2),
                "directness": round(stats["directness"] / cnt, 2),
                "completeness": round(stats["completeness"] / cnt, 2),
                "sourcing": round(stats["sourcing"] / cnt, 2)
            }
        }

    output_payload = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "total_prompts": len(eval_results),
        "overall_score": overall_avg,
        "categories": category_summary,
        "results": eval_results
    }

    with open(RESULTS_FILE, "w", encoding="utf-8") as f:
        json.dump(output_payload, f, indent=2)

    total_duration = round(time.time() - start_time, 2)

    print("\n================================================================")
    print(" BENCHMARK RESULTS SUMMARY")
    print("================================================================")
    print(f"{'Category':<16} | {'Prompts':<8} | {'Correct':<8} | {'Direct':<8} | {'Complete':<8} | {'Source':<8} | {'Avg Score'}")
    print("-" * 75)
    for cat, data in category_summary.items():
        m = data["metrics"]
        print(f"{cat:<16} | {data['count']:<8} | {m['correctness']:<8.2f} | {m['directness']:<8.2f} | {m['completeness']:<8.2f} | {m['sourcing']:<8.2f} | {data['average_score']:.2f} / 5.0")
    print("-" * 75)
    print(f"{'OVERALL AVERAGE':<16} | {len(eval_results):<8} | {'-':<8} | {'-':<8} | {'-':<8} | {'-':<8} | {overall_avg:.2f} / 5.0")
    print("================================================================")
    print(f"Results recorded in: {os.path.basename(RESULTS_FILE)} (Total time: {total_duration}s)\n")

    return overall_avg

if __name__ == "__main__":
    score = run_evaluation()
    sys.exit(0 if score >= 3.5 else 1)
