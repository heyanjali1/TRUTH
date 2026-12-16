"""Abstract base provider for modular bibliometric data sources.

Allows plugging in OpenAlex, Scopus (when commercially licensed), Crossref,
or ORCID without rewriting the cleaning, ranking, or database import stages.
"""

from abc import ABC, abstractmethod
from typing import Any, Dict, List


class BibliometricProvider(ABC):
    """Interface for bibliometric data providers."""

    provider_code: str
    provider_name: str
    license_note: str

    @abstractmethod
    def check_availability(self) -> Dict[str, Any]:
        """Verify credentials, rate limits, and commercial licensing status."""

    @abstractmethod
    def fetch_indian_institutions(self, limit: int = 45) -> List[Dict[str, Any]]:
        """Fetch top research institutions located in India."""

    @abstractmethod
    def fetch_institution_researchers(
        self, institution_external_id: str, limit: int = 40
    ) -> List[Dict[str, Any]]:
        """Fetch researchers affiliated with a specific institution."""

    @abstractmethod
    def fetch_researcher_works(
        self, researcher_external_id: str, limit: int = 5
    ) -> List[Dict[str, Any]]:
        """Fetch representative works for a researcher."""
