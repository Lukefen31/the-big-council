"""Exceptions raised by the bigcouncil client."""

from typing import Any, Optional


class BigCouncilError(Exception):
    """Base class for every error raised by this package."""


class NetworkError(BigCouncilError):
    """The request never got a usable HTTP response (DNS, TLS, timeout, bad JSON)."""


class APIError(BigCouncilError):
    """The API answered with an HTTP error status."""

    def __init__(
        self,
        status: int,
        code: str,
        message: str,
        body: Any = None,
        retry_after: Optional[float] = None,
    ) -> None:
        super().__init__(f"HTTP {status} {code}: {message}")
        self.status = status
        self.code = code
        self.message = message
        self.body = body
        self.retry_after = retry_after


class AuthenticationError(APIError):
    """401 or 403: missing, invalid or insufficient token."""


class NotFoundError(APIError):
    """404: the study or resource does not exist."""


class RateLimitError(APIError):
    """429: slow down. ``retry_after`` holds the server hint in seconds, if any."""


class StudyTimeoutError(BigCouncilError):
    """``ask()`` gave up polling before the study closed."""

    def __init__(self, study_id: str, last: Any = None) -> None:
        super().__init__(f"Study {study_id} did not close before the polling deadline.")
        self.study_id = study_id
        self.last = last
