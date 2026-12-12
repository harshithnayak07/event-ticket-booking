"""Run migrations against a database selected from application settings."""

from alembic import context
from alembic.util import CommandError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import Settings
from app.database import database_sessions
from app.models import Base


def migrate(connection, version_table_schema=None):
    context.configure(
        connection=connection,
        target_metadata=Base.metadata,
        compare_server_default=True,
        version_table_schema=version_table_schema,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations():
    # A programmatic caller owns and verifies an externally managed connection.
    connection = context.config.attributes.get("connection")
    if connection is not None:
        migrate(connection, context.config.attributes.get("version_table_schema"))
        return

    target = context.get_x_argument(as_dictionary=True).get("database", "app")
    if target not in {"app", "test"}:
        raise CommandError("Use -x database=app or -x database=test.")

    settings = Settings()
    database_url = settings.test_database_url if target == "test" else settings.database_url
    if database_url is None:
        variable = "TEST_DATABASE_URL" if target == "test" else "DATABASE_URL"
        raise CommandError(f"{variable} must be configured.")

    if context.is_offline_mode():
        context.configure(url=str(database_url), target_metadata=Base.metadata, literal_binds=True)
        with context.begin_transaction():
            context.run_migrations()
        return

    try:
        with database_sessions(database_url) as sessions, sessions.begin() as session:
            connection = session.connection()
            if target == "test":
                if settings.database_url is None:
                    raise CommandError("DATABASE_URL is required to verify test database isolation.")
                with database_sessions(settings.database_url) as app_sessions, app_sessions() as app:
                    application_database = app.scalar(text("SELECT current_database()"))
                if connection.scalar(text("SELECT current_database()")) == application_database:
                    raise CommandError("The test database must have a different name from the application database.")
            migrate(connection)
    except SQLAlchemyError as error:
        sqlstate = getattr(getattr(error, "orig", None), "sqlstate", None)
        detail = f", SQLSTATE {sqlstate}" if sqlstate else ""
        raise CommandError(f"Database migration operation failed ({type(error).__name__}{detail}).") from None


run_migrations()
