from chek.banks.base import BankVerifier
from chek.errors import UnsupportedBankError
from chek.result import VerificationResult


class SiinqeeVerifier(BankVerifier):
    """Siinqee Bank receipt verifier (not available in direct mode).

    Siinqee receipts are read by the chek server from
    receipts.siinqeebank.com:871/generate/{reference} (beta). The deprecated
    direct mode has no parser for them: use ``chek.ChekClient`` instead.
    """

    BANK_CODE = "siinqee"
    BANK_NAME = "Siinqee Bank"

    def verify(self, reference: str, **kwargs: object) -> VerificationResult:
        raise UnsupportedBankError(
            "Siinqee Bank is not supported by the deprecated direct mode. "
            "Use chek.ChekClient().verify('siinqee', reference) instead."
        )
