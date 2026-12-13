"""Registration and login HTTP endpoints."""

from collections.abc import Awaitable, Callable
from http import HTTPStatus
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.database import get_db
from app.models import User
from app.routers.dependencies import get_current_user
from app.schemas.auth import AccessToken, LoginRequest, RegisteredUser, RegisterRequest
from app.services.auth import DuplicateEmailError, authenticate_user, register_user


class AuthRoute(APIRoute):
    def get_route_handler(self) -> Callable[[Request], Awaitable[Response]]:
        route_handler = super().get_route_handler()

        async def handle(request: Request) -> Response:
            try:
                return await route_handler(request)
            except RequestValidationError:
                # The default validation response can include rejected credential values.
                raise HTTPException(
                    status_code=HTTPStatus.UNPROCESSABLE_ENTITY,
                    detail="Invalid authentication request.",
                ) from None

        return handle


router = APIRouter(prefix="/api/auth", tags=["auth"], route_class=AuthRoute)


@router.post("/register", response_model=RegisteredUser, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, session: Annotated[Session, Depends(get_db)]) -> User:
    try:
        return register_user(session, payload.name, payload.email, payload.password.get_secret_value())
    except DuplicateEmailError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Email is already registered."
        ) from None


@router.post("/login")
def login(
    payload: LoginRequest,
    request: Request,
    session: Annotated[Session, Depends(get_db)],
) -> AccessToken:
    user = authenticate_user(session, payload.email, payload.password.get_secret_value())
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return AccessToken(access_token=create_access_token(user.id, request.app.state.settings))


@router.get("/me", response_model=RegisteredUser)
def current_identity(
    user: Annotated[User, Depends(get_current_user)], response: Response
) -> User:
    response.headers["Cache-Control"] = "no-store"
    return user
