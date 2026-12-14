#!/usr/bin/env python3
"""Собирает questions.js из pdd_russia (категория A,B)."""
import json
import re
from pathlib import Path

SRC = Path(__file__).parent / "_pdd_src" / "questions" / "A_B" / "tickets"
OUT = Path(__file__).parent / "questions.js"


def ticket_num(name: str) -> int:
    m = re.search(r"(\d+)", name)
    return int(m.group(1)) if m else 0


def fix_image(path: str) -> str | None:
    if not path or "no_image" in path:
        return None
    # ./images/A_B/foo.jpg -> images/A_B/foo.jpg
    return path.replace("./", "")


def main():
    all_q = []
    for fp in sorted(SRC.glob("*.json"), key=lambda p: ticket_num(p.stem)):
        tnum = ticket_num(fp.stem)
        data = json.loads(fp.read_text(encoding="utf-8"))
        for i, item in enumerate(data, start=1):
            answers = [a["answer_text"] for a in item["answers"]]
            correct = next(
                (j for j, a in enumerate(item["answers"]) if a["is_correct"]), 0
            )
            topics = item.get("topic") or ["Разное"]
            topic = topics[0] if topics else "Разное"
            # В экзамене «опорные» вопросы — 1-й в каждом блоке из 5 (как в типовой логике ГИБДД)
            critical = i in (1, 6, 11, 16)
            all_q.append(
                {
                    "id": item.get("id") or f"t{tnum}-q{i}",
                    "ticket": tnum,
                    "num": i,
                    "topic": topic,
                    "critical": critical,
                    "text": item["question"],
                    "image": fix_image(item.get("image", "")),
                    "answers": answers,
                    "correct": correct,
                    "explain": item.get("answer_tip") or "",
                }
            )

    topics_map: dict[str, int] = {}
    for q in all_q:
        topics_map[q["topic"]] = topics_map.get(q["topic"], 0) + 1
    topics = sorted(topics_map.items(), key=lambda x: (-x[1], x[0]))

    payload = {
        "version": 1,
        "ticketCount": 40,
        "questionsPerTicket": 20,
        "total": len(all_q),
        "topics": [{"name": n, "count": c} for n, c in topics],
        "questions": all_q,
    }

    js = (
        "/* Авто-сборка из pdd_russia — категория B */\n"
        "window.PDD_DATA = "
        + json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )
    OUT.write_text(js, encoding="utf-8")
    print(f"Wrote {len(all_q)} questions to {OUT}")


if __name__ == "__main__":
    main()