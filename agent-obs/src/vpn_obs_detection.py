"""Phrase matching and Sentry trigger requests for the OBS worker."""

from __future__ import annotations

import json
import re
from typing import Iterable
from urllib.error import HTTPError

from vpn_obs_state import open_vpn_request, save_session


def normalize(text: str) -> str:
    return " ".join(re.findall(r"\w+", text.casefold(), flags=re.UNICODE))


def find_phrases(text: str, phrases: Iterable[str]) -> list[str]:
    normalized = normalize(text)
    if not normalized:
        return []
    padded = f" {normalized} "
    return [phrase for phrase in phrases if f" {normalize(phrase)} " in padded]


def phrase_occurrences(segment, phrases):
    phrase_list = list(phrases)
    text_matches = find_phrases(segment.text, phrase_list)
    tokens = [
        (token, word.start, word.end)
        for word in (getattr(segment, "words", None) or [])
        for token in normalize(word.word).split()
    ]
    if not tokens:
        occurrences = [(phrase, segment.start, segment.end) for phrase in text_matches]
        return occurrences, len(text_matches), 0, len(text_matches)

    words = [token[0] for token in tokens]
    occurrences = []
    for phrase in phrase_list:
        expected = normalize(phrase).split()
        if not expected:
            continue
        for start in range(len(words) - len(expected) + 1):
            cursor = start
            for word in expected:
                if words[cursor:cursor + 1] == [word]:
                    cursor += 1
                elif (
                    len(word) >= 3
                    and word.isascii()
                    and word.isalpha()
                    and words[cursor:cursor + len(word)] == list(word)
                ):
                    cursor += len(word)
                else:
                    break
            else:
                occurrences.append((phrase, tokens[start][1], tokens[cursor - 1][2]))
    word_matched_phrases = {phrase for phrase, _, _ in occurrences}
    timestamp_fallbacks = [phrase for phrase in text_matches if phrase not in word_matched_phrases]
    occurrences.extend(
        (phrase, segment.start, segment.end)
        for phrase in timestamp_fallbacks
    )
    return (
        sorted(occurrences, key=lambda match: match[1]),
        len(text_matches),
        len(word_matched_phrases),
        len(timestamp_fallbacks),
    )


def emit_event(event_type, **fields):
    print(json.dumps({"type": event_type, **fields}, ensure_ascii=False), flush=True)


def emit_segment(segment, args, phrases, phrase_records, session, started, captured):
    occurrences, text_matches, word_matches, timestamp_fallbacks = phrase_occurrences(segment, phrases)
    scan_metrics = {
        "textPhraseMatches": text_matches,
        "wordTimestampPhraseMatches": word_matches,
        "wordTimestampFallbacks": timestamp_fallbacks,
    }
    if not occurrences:
        return scan_metrics

    matches = list(dict.fromkeys(phrase for phrase, _, _ in occurrences))
    captured_at, monotonic_at = captured
    emit_event(
        "trigger_matched",
        phrases=matches,
        timestampFallbacks=timestamp_fallbacks,
        capturedAt=captured_at,
        localOffsetSeconds=round(monotonic_at - started),
        segmentStartSeconds=segment.start,
        segmentEndSeconds=segment.end,
    )

    records_by_text = {row["text"]: row for row in phrase_records}
    matched = [
        (records_by_text[phrase], start, end)
        for phrase, start, end in occurrences
        if phrase in records_by_text
    ]
    if len(matched) > 10:
        matched = matched[:9] + matched[-1:]

    request_body = json.dumps(
        {
            "segmentCapturedAt": captured_at,
            "segmentDurationSeconds": args.segment_seconds,
            "detections": [
                {
                    "phraseId": row["id"],
                    "phraseVersion": row["version"],
                    "segmentStartSeconds": start,
                    "segmentEndSeconds": end,
                }
                for row, start, end in matched
            ],
        }
    ).encode("utf-8")
    try:
        response = open_vpn_request(
            f"{args.sentry_url.rstrip('/')}/api/v1/channels/{args.channel_id}/clips/trigger",
            data=request_body,
            method="POST",
            session=session,
            on_refresh=save_session,
        )
        with response:
            json.loads(response.read())
        emit_event("clip_requested", phrases=matches)
    except HTTPError as error:
        with error:
            try:
                code = json.load(error).get("code")
            except (AttributeError, OSError, ValueError):
                code = None
        emit_event("clip_request_failed", phrases=matches, code=code)
    except (OSError, ValueError):
        emit_event("clip_request_failed", phrases=matches)
    return scan_metrics
