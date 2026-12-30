"""Free, open-source Ethiopian bank/wallet receipt verification.

Use :class:`ChekClient`, which wraps the hosted chek REST API
(https://chek.shees.pro.et) and matches the other chek SDKs::

    from chek import ChekClient

    with ChekClient() as chek:
        result = chek.verify("cbe", "https://mbreciept.cbe.com.et/fHCxExampleRcpt01")
        if result.is_verified:   # the ONLY success signal
            print(result.amount, result.sender_name)

:func:`verify` (direct verification from your own machine) is deprecated:
its parsers lack the server's verification gate, host allowlist and parser
fixes. It now emits a :class:`DeprecationWarning`, runs a fail-closed
verification gate, and will be removed in the next major version. Since
1.5.0 it needs ``pip install "chek[direct] @ git+https://github.com/Joelorbit/chek.git#subdirectory=python"`` (beautifulsoup4, pdfplumber);
the API client needs only ``requests``.
"""

from chek._version import __version__
from chek.result import VerificationResult, VerificationStatus
from chek.registry import verify, supported_banks, DirectModeUnavailableError
from chek.client import ChekClient, DEFAULT_BASE_URL, MAX_BATCH_SIZE, RECOMMENDED_BATCH_CHUNK
from chek.client_types import (
    ChekClientError,
    ChekAPIError,
    ChekRateLimitError,
    ChekPayloadTooLargeError,
    ChekNetworkError,
    ChekTimeoutError,
    ClientVerifyResult,
    ClientBatchResult,
    ClientBankInfo,
    ClientReceiptFormat,
    ClientHealthCheck,
    ClientHealthStatus,
)

__all__ = [
    "__version__",
    # API client
    "ChekClient",
    "DEFAULT_BASE_URL",
    "MAX_BATCH_SIZE",
    "RECOMMENDED_BATCH_CHUNK",
    "ChekClientError",
    "ChekAPIError",
    "ChekRateLimitError",
    "ChekPayloadTooLargeError",
    "ChekNetworkError",
    "ChekTimeoutError",
    "ClientVerifyResult",
    "ClientBatchResult",
    "ClientBankInfo",
    "ClientReceiptFormat",
    "ClientHealthCheck",
    "ClientHealthStatus",
    # Direct verification (deprecated)
    "VerificationResult",
    "VerificationStatus",
    "verify",
    "supported_banks",
    "DirectModeUnavailableError",
]
