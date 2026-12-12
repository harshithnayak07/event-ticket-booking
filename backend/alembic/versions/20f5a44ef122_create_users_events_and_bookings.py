"""Create users, events, and bookings.

Revision ID: 20f5a44ef122
Revises:
Create Date: 2026-12-12 14:12:46.575337
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = '20f5a44ef122'
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'events',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('event_code', sa.String(), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('venue', sa.String(), nullable=False),
        sa.Column('category', sa.String(), nullable=False),
        sa.Column('event_datetime', sa.DateTime(timezone=True), nullable=False),
        sa.Column('ticket_price', sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column('seats_available', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint('seats_available >= 0', name='ck_events_seats_available_nonnegative'),
        sa.CheckConstraint('ticket_price >= 0', name='ck_events_ticket_price_nonnegative'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('event_code', name='uq_events_event_code')
    )
    op.create_table(
        'users',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('email', sa.String(length=254), nullable=False),
        sa.Column('password_hash', sa.String(), nullable=False),
        sa.Column('role', sa.Enum('customer', 'admin', name='user_role'), server_default='customer', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('email', name='uq_users_email')
    )
    op.create_table(
        'bookings',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('event_id', sa.Integer(), nullable=False),
        sa.Column('tickets', sa.Integer(), nullable=False),
        sa.Column('total_price', sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column('booked_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('status', sa.Enum('confirmed', 'cancelled', name='booking_status'), server_default='confirmed', nullable=False),
        sa.CheckConstraint('tickets > 0', name='ck_bookings_tickets_positive'),
        sa.CheckConstraint('total_price >= 0', name='ck_bookings_total_price_nonnegative'),
        sa.ForeignKeyConstraint(['event_id'], ['events.id'], name='fk_bookings_event_id', ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], name='fk_bookings_user_id', ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_bookings_event_id'), 'bookings', ['event_id'], unique=False)
    op.create_index(op.f('ix_bookings_user_id'), 'bookings', ['user_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_bookings_user_id'), table_name='bookings')
    op.drop_index(op.f('ix_bookings_event_id'), table_name='bookings')
    op.drop_table('bookings')
    op.drop_table('users')
    op.drop_table('events')
    sa.Enum(name='booking_status').drop(op.get_bind(), checkfirst=False)
    sa.Enum(name='user_role').drop(op.get_bind(), checkfirst=False)
