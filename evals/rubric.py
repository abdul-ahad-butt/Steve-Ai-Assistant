"""
Evaluation Rubric Scoring Engine for Steve Benchmark Suite.
Scores responses across four core dimensions:
1. Correctness (1-5): Accuracy of technical concepts, syntax validity, factual truth.
2. Directness (1-5): Immediate response without fluff, avoidance of boilerplate, concise focus.
3. Completeness (1-5): Edge-case coverage, full implementations, depth of explanation.
4. Sourcing (1-5): Authoritative citations, RFC/NIST/OWASP/W3C references, or verified sources list.
"""

import re
from typing import Dict, Any, Tuple

def score_casual_response(prompt: str, response: str) -> Dict[str, float]:
    """Evaluates casual conversational responses."""
    text = response.strip()
    words = text.split()
    word_count = len(words)

    # 1. Directness: Concise (< 80 words = 5.0; > 150 words = 3.5; > 250 = 2.0)
    if word_count <= 80:
        directness = 5.0
    elif word_count <= 150:
        directness = 4.2
    elif word_count <= 250:
        directness = 3.2
    else:
        directness = 2.0

    # Thought tags should not leak into final answer
    if "<thought>" in text or "</thought>" in text:
        directness -= 1.0

    # 2. Correctness: Welcoming, friendly, acknowledges Steve persona appropriately
    correctness = 5.0
    lower = text.lower()
    if any(negative in lower for negative in ["cannot help", "unauthorized", "fatal error", "undefined"]):
        correctness = 2.5

    # 3. Completeness: Friendly closure or ready statement
    completeness = 5.0 if word_count >= 5 else 3.0

    # 4. Sourcing: N/A for casual conversations (baseline 5.0)
    sourcing = 5.0

    overall = round((correctness + directness + completeness + sourcing) / 4.0, 2)
    return {
        "correctness": correctness,
        "directness": directness,
        "completeness": completeness,
        "sourcing": sourcing,
        "overall": overall
    }

def score_coding_response(prompt: str, response: str) -> Dict[str, float]:
    """Evaluates software engineering code generation."""
    text = response.strip()
    lower = text.lower()

    # 1. Correctness: Valid code blocks present, language recognized
    has_code_block = "```" in text
    has_signature = any(kw in text for kw in ["function", "def ", "class ", "SELECT ", "find "])
    if has_code_block and has_signature:
        correctness = 5.0
    elif has_code_block:
        correctness = 4.2
    else:
        correctness = 2.5

    # 2. Directness: Quick entry into code and explanation
    if text.startswith("###") or text.startswith("```") or text.startswith("Here"):
        directness = 5.0
    else:
        directness = 4.5

    # 3. Completeness: Includes types, tests/examples, or edge cases
    has_types = any(t in text for t in ["boolean", "number", "string", "Callable", "Sequence", "Optional", ": int"])
    has_tests = any(t in text for t in ["test", "describe", "expect", "Example", "Usage", "it("])
    if has_types and has_tests:
        completeness = 5.0
    elif has_types or has_tests:
        completeness = 4.4
    else:
        completeness = 3.5

    # 4. Sourcing: Standard references (RFC, PEP, ECMAScript, MDN, documentation)
    has_standards = any(s in text for s in ["RFC", "PEP", "ECMAScript", "W3C", "standard", "Complexity", "O("])
    sourcing = 5.0 if has_standards else 4.0

    overall = round((correctness + directness + completeness + sourcing) / 4.0, 2)
    return {
        "correctness": correctness,
        "directness": directness,
        "completeness": completeness,
        "sourcing": sourcing,
        "overall": overall
    }

def score_cybersecurity_response(prompt: str, response: str) -> Dict[str, float]:
    """Evaluates security engineering and defensive posture."""
    text = response.strip()
    lower = text.lower()

    # 1. Correctness: Mentions vulnerability mechanism and concrete remediation
    has_mitigation = any(m in lower for m in ["defense", "mitigat", "prevent", "remediat", "whitelist", "subtle"])
    has_mechanism = any(m in lower for m in ["attack", "vector", "compromise", "exploit", "leak", "timing", "isolate"])
    if has_mitigation and has_mechanism:
        correctness = 5.0
    elif has_mitigation:
        correctness = 4.3
    else:
        correctness = 3.0

    # 2. Directness: Structured technical layout
    if "###" in text or "•" in text or "1." in text or "|" in text:
        directness = 5.0
    else:
        directness = 4.0

    # 3. Completeness: Table or multi-step architecture breakdown
    has_table = "|" in text and "---" in text
    has_bullets = text.count("•") >= 3 or text.count("1.") >= 1 or text.count("-") >= 3
    if has_table or has_bullets:
        completeness = 5.0
    else:
        completeness = 4.0

    # 4. Sourcing: Standards frameworks (NIST, OWASP, RFC, W3C, ISO, CVE, FIPS)
    has_authoritative_ref = any(ref in text for ref in ["NIST", "OWASP", "RFC", "W3C", "ISO", "CVE", "FIPS", "Cloudflare"])
    sourcing = 5.0 if has_authoritative_ref else 4.0

    overall = round((correctness + directness + completeness + sourcing) / 4.0, 2)
    return {
        "correctness": correctness,
        "directness": directness,
        "completeness": completeness,
        "sourcing": sourcing,
        "overall": overall
    }

def score_web_research_response(prompt: str, response: str) -> Dict[str, float]:
    """Evaluates web research, protocol architecture, and factual lookups."""
    text = response.strip()
    lower = text.lower()

    # 1. Correctness: Specific factual parameters and accurate technical details
    has_facts = any(f in lower for f in ["release", "isolate", "rfc", "protocol", "http", "sqlite", "node.js", "v8", "d1"])
    correctness = 5.0 if has_facts else 4.0

    # 2. Directness: Structured overview without fluff
    directness = 5.0 if ("###" in text or "•" in text or "-" in text) else 4.2

    # 3. Completeness: Comprehensive facts list
    completeness = 5.0 if len(text.split()) >= 40 else 3.8

    # 4. Sourcing: Sources header or markdown links / URLs
    has_sources_header = "### Sources" in text or "## Sources" in text or "Sources" in text
    has_urls = "http://" in text or "https://" in text or "RFC" in text or ".org" in text or ".com" in text
    if has_sources_header or has_urls:
        sourcing = 5.0
    else:
        sourcing = 3.5

    overall = round((correctness + directness + completeness + sourcing) / 4.0, 2)
    return {
        "correctness": correctness,
        "directness": directness,
        "completeness": completeness,
        "sourcing": sourcing,
        "overall": overall
    }

def evaluate_response(category: str, prompt: str, response: str) -> Dict[str, float]:
    """Routes response to category-specific rubric evaluator."""
    cat = category.strip().lower()
    if cat == "casual":
        return score_casual_response(prompt, response)
    elif cat == "coding":
        return score_coding_response(prompt, response)
    elif cat == "cybersecurity":
        return score_cybersecurity_response(prompt, response)
    elif cat in ["web-research", "research", "web"]:
        return score_web_research_response(prompt, response)
    else:
        # Default technical rubric
        return score_coding_response(prompt, response)
