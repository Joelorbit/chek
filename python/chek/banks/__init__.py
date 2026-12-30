"""Bank/wallet specific verifiers."""

from chek.banks.base import BankVerifier
from chek.banks.cbe import CBEVerifier
from chek.banks.telebirr import TelebirrVerifier
from chek.banks.boa import BOAVerifier
from chek.banks.mpesa import MPesaVerifier
from chek.banks.zemen import ZemenVerifier
from chek.banks.dashen import DashenVerifier
from chek.banks.awash import AwashVerifier
from chek.banks.cbebirr import CBEBirrVerifier
from chek.banks.siinqee import SiinqeeVerifier
from chek.banks.kaafiebirr import KaafiEbirrbankVerifier

VERIFIERS: dict[str, type[BankVerifier]] = {
    "cbe": CBEVerifier,
    "telebirr": TelebirrVerifier,
    "boa": BOAVerifier,
    "mpesa": MPesaVerifier,
    "zemen": ZemenVerifier,
    "dashen": DashenVerifier,
    "awash": AwashVerifier,
    "cbebirr": CBEBirrVerifier,
    "siinqee": SiinqeeVerifier,
    "kaafiebirr": KaafiEbirrbankVerifier,
}

__all__ = ["VERIFIERS", "BankVerifier"]
