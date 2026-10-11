"""
Steve Knowledge Distillation & Training Pipeline (Engine Side)
Manages synthetic instruction dataset collection for local fine-tuning of Gemma-4-12b-it.
"""

import os
import json
import logging
from typing import List, Dict, Any, Optional

logger = logging.getLogger("steve_distill")
DATASET_DIR = os.path.join(os.path.dirname(__file__), "dataset")
DATASET_FILE = os.path.join(DATASET_DIR, "train_dataset.jsonl")


def ensure_dataset_dir() -> str:
    """Ensures the dataset directory exists and returns the path."""
    os.makedirs(DATASET_DIR, exist_ok=True)
    if not os.path.exists(DATASET_FILE):
        with open(DATASET_FILE, "w", encoding="utf-8") as f:
            pass
    return DATASET_FILE


def append_training_pairs(pairs: List[Dict[str, str]], topic: str = "general") -> int:
    """
    Appends validated instruction-tuning pairs to train_dataset.jsonl.
    Each pair format: {"instruction": str, "input": str, "output": str, "topic": str}
    """
    ensure_dataset_dir()
    added_count = 0
    with open(DATASET_FILE, "a", encoding="utf-8") as f:
        for p in pairs:
            instruction = (p.get("instruction") or "").strip()
            output = (p.get("output") or "").strip()
            if not instruction or not output:
                continue
            entry = {
                "instruction": instruction,
                "input": (p.get("input") or "").strip(),
                "output": output,
                "topic": topic.strip() or "general",
            }
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")
            added_count += 1

    logger.info(f"[DISTILL] Successfully committed {added_count} training pairs for topic '{topic}'")
    return added_count


def get_dataset_statistics() -> Dict[str, Any]:
    """Returns dataset summary metrics and topic distribution."""
    ensure_dataset_dir()
    total_pairs = 0
    topics: Dict[str, int] = {}
    samples: List[Dict[str, Any]] = []

    try:
        with open(DATASET_FILE, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    data = json.loads(line)
                    total_pairs += 1
                    t = data.get("topic", "general")
                    topics[t] = topics.get(t, 0) + 1
                    if len(samples) < 5:
                        samples.append(data)
                except json.JSONDecodeError:
                    continue
    except Exception as e:
        logger.error(f"[DISTILL] Error reading dataset: {e}")

    return {
        "total_pairs": total_pairs,
        "topics_count": len(topics),
        "topic_distribution": topics,
        "sample_entries": samples,
        "file_path": os.path.abspath(DATASET_FILE),
    }
