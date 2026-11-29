"""Optional REST-only Lyzr wording client with strict numeric output checks."""

import logging
import re
from decimal import Decimal, InvalidOperation
from typing import Any
from urllib.parse import quote

import httpx

logger = logging.getLogger(__name__)
LYZR_API_ROOT = "https://agent-prod.studio.lyzr.ai/v3/agent"
NUMBER_PATTERN = re.compile(r"(?<![\w.])[+-]?\d+(?:\.\d+)?")
UNSUPPORTED_CLAIM_PATTERN = re.compile(
    r"\b(price|cost|mechanic|technician|distance|kilometers?|miles?|part\s+number)\b|[$₹]",
    re.IGNORECASE,
)


class LyzrClient:
    """Invoke one configured Lyzr agent with only four approved values."""

    def __init__(
        self,
        api_key: str | None,
        agent_id: str | None,
        client: httpx.Client | None = None,
    ) -> None:
        self._api_key = api_key.strip() if api_key else ""
        self._agent_id = agent_id.strip() if agent_id else ""
        self._client = client or httpx.Client(timeout=20.0)
        self._owns_client = client is None

    @property
    def enabled(self) -> bool:
        return bool(self._api_key and self._agent_id)

    @property
    def mode_label(self) -> str:
        return "Mode: Lyzr" if self.enabled else "Mode: template"

    def close(self) -> None:
        if self._owns_client:
            self._client.close()

    @staticmethod
    def _numbers(text: str) -> list[Decimal]:
        numbers = []
        for token in NUMBER_PATTERN.findall(text):
            try:
                numbers.append(Decimal(token))
            except InvalidOperation as error:
                raise ValueError("Text contains an invalid numeric value.") from error
        return numbers

    @classmethod
    def numbers_are_supported(
        cls, response_text: str, supplied_values: tuple[str, ...]
    ) -> bool:
        allowed = set()
        for value in supplied_values:
            allowed.update(cls._numbers(value))
        return all(number in allowed for number in cls._numbers(response_text))

    def draft(
        self,
        *,
        health_score: float,
        likely_fault: str,
        repair_window: str,
        language: str,
        fallback: str,
    ) -> tuple[str, str, str | None]:
        if not self.enabled:
            return fallback, "template", None

        score_text = "{0:.3f}".format(health_score)
        payload = {
            "message": (
                "Write a concise owner advisory in language code {language}. "
                "Use only these facts and do not add numbers. Include the "
                "likely-fault label and repair-window text verbatim. Do not "
                "invent parts, prices, mechanics, distances, or schedules: "
                "health_score={health_score}; likely_fault={likely_fault}; "
                "repair_window={repair_window}. Ask the owner to approve or "
                "decline. Do not claim a confirmed diagnosis or control a machine."
            ).format(
                language=language,
                health_score=score_text,
                likely_fault=likely_fault,
                repair_window=repair_window,
            ),
            "session_id": "dhwani-demo",
        }
        endpoint = "{0}/{1}/chat".format(
            LYZR_API_ROOT, quote(self._agent_id, safe="")
        )
        try:
            response = self._client.post(
                endpoint,
                headers={
                    "x-api-key": self._api_key,
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            response.raise_for_status()
            body = response.json()
        except httpx.HTTPError as error:
            logger.warning("Lyzr request failed; using fixed template: %s", error)
            return fallback, "template", "lyzr_request_failed"
        except ValueError as error:
            logger.warning("Lyzr returned invalid JSON; using fixed template: %s", error)
            return fallback, "template", "lyzr_invalid_json"

        reply = self._extract_reply(body)
        if reply is None:
            logger.warning("Lyzr response had no text; using fixed template.")
            return fallback, "template", "lyzr_missing_text"
        if (
            likely_fault not in reply
            or repair_window not in reply
            or UNSUPPORTED_CLAIM_PATTERN.search(reply)
        ):
            logger.warning(
                "Lyzr reply changed approved facts; using fixed template."
            )
            return fallback, "template", "lyzr_changed_approved_facts"
        if not self.numbers_are_supported(
            reply, (score_text, repair_window)
        ):
            logger.warning(
                "Lyzr reply included an unsupported number; using fixed template."
            )
            return fallback, "template", "lyzr_unsupported_number"
        return reply, "Lyzr", None

    @staticmethod
    def _extract_reply(body: Any) -> str | None:
        if isinstance(body, str):
            return body.strip() or None
        if isinstance(body, dict):
            for key in ("response", "message", "text", "output"):
                value = body.get(key)
                if isinstance(value, str) and value.strip():
                    return value.strip()
        return None
