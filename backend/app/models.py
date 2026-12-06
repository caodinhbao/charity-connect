"""Import mọi model để `Base.metadata` đầy đủ (Alembic autogenerate dùng file này).

Khi thêm model mới ở module nào, thêm một dòng import vào đây.
"""

from app.core.db import Base
from app.modules.audit.models import AuditLog
from app.modules.auth.models import User, UserRole
from app.modules.campaigns.models import Campaign, CampaignNeededItem, CampaignStatus
from app.modules.donations.models import (
    Donation,
    DonationStatus,
    InKindPledge,
    InKindStatus,
    PaymentCallback,
)
from app.modules.finance.models import Expense, ExpenseStatus
from app.modules.rag.models import RagChunk, RagDocument
from app.modules.profiles.models import BeneficiaryProfile, ProfileDocument, ProfileStatus
from app.modules.verification.models import Decision, VerificationDecision

__all__ = [
    "Base",
    "AuditLog",
    "User",
    "UserRole",
    "BeneficiaryProfile",
    "ProfileDocument",
    "ProfileStatus",
    "Decision",
    "VerificationDecision",
    "Campaign",
    "CampaignNeededItem",
    "CampaignStatus",
    "Donation",
    "DonationStatus",
    "PaymentCallback",
    "InKindPledge",
    "InKindStatus",
    "Expense",
    "ExpenseStatus",
    "RagDocument",
    "RagChunk",
]
