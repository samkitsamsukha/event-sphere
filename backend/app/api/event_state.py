from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select

from app.api.deps import DbSession, get_current_user
from app.models.event import Event, EventStatus
from app.models.event_state import EventRegistration, SavedEvent
from app.models.interaction import Interaction, InteractionType
from app.models.user import User
from app.schemas.event import EventResponse
from app.schemas.event_state import EventRegistrationState, SavedEventState
from app.services.recommendations import invalidate_profile_cache

router = APIRouter(prefix="/users", tags=["event state"])


async def lock_event(event_id: int, db: DbSession) -> Event:
    event = await db.scalar(select(Event).where(Event.id == event_id).with_for_update())
    if event is None:
        raise HTTPException(status_code=404, detail="Event not found")
    return event


async def get_published_event(event_id: int, db: DbSession) -> Event:
    event = await lock_event(event_id, db)
    if event.status != EventStatus.PUBLISHED:
        raise HTTPException(status_code=404, detail="Event not found")
    return event


@router.get("/me/saved-events", response_model=list[EventResponse])
async def list_saved_events(
    db: DbSession,
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[Event]:
    result = await db.execute(
        select(Event)
        .join(SavedEvent, SavedEvent.event_id == Event.id)
        .where(
            SavedEvent.user_id == current_user.id,
            Event.status == EventStatus.PUBLISHED,
        )
        .order_by(SavedEvent.created_at.desc())
    )
    return list(result.scalars().all())


@router.put(
    "/me/saved-events/{event_id}",
    response_model=SavedEventState,
    status_code=status.HTTP_200_OK,
)
async def save_event(
    event_id: int,
    db: DbSession,
    current_user: Annotated[User, Depends(get_current_user)],
) -> SavedEventState:
    await get_published_event(event_id, db)
    saved = await db.scalar(
        select(SavedEvent).where(
            SavedEvent.user_id == current_user.id,
            SavedEvent.event_id == event_id,
        )
    )
    if saved is None:
        db.add(SavedEvent(user_id=current_user.id, event_id=event_id))
        db.add(
            Interaction(
                user_id=current_user.id,
                event_id=event_id,
                interaction_type=InteractionType.SAVE,
            )
        )
        await db.commit()
        invalidate_profile_cache(current_user.id)
    else:
        await db.commit()
    return SavedEventState(event_id=event_id, saved=True)


@router.delete(
    "/me/saved-events/{event_id}",
    response_model=SavedEventState,
    status_code=status.HTTP_200_OK,
)
async def unsave_event(
    event_id: int,
    db: DbSession,
    current_user: Annotated[User, Depends(get_current_user)],
) -> SavedEventState:
    await lock_event(event_id, db)
    saved = await db.scalar(
        select(SavedEvent).where(
            SavedEvent.user_id == current_user.id,
            SavedEvent.event_id == event_id,
        )
    )
    if saved is not None:
        await db.delete(saved)
    await db.commit()
    return SavedEventState(event_id=event_id, saved=False)


@router.get("/me/registrations", response_model=list[EventResponse])
async def list_registrations(
    db: DbSession,
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[Event]:
    result = await db.execute(
        select(Event)
        .join(EventRegistration, EventRegistration.event_id == Event.id)
        .where(
            EventRegistration.user_id == current_user.id,
            Event.status == EventStatus.PUBLISHED,
        )
        .order_by(EventRegistration.created_at.desc())
    )
    return list(result.scalars().all())


@router.put(
    "/me/registrations/{event_id}",
    response_model=EventRegistrationState,
    status_code=status.HTTP_200_OK,
)
async def register_interest(
    event_id: int,
    db: DbSession,
    current_user: Annotated[User, Depends(get_current_user)],
) -> EventRegistrationState:
    event = await get_published_event(event_id, db)
    registration = await db.scalar(
        select(EventRegistration).where(
            EventRegistration.user_id == current_user.id,
            EventRegistration.event_id == event_id,
        )
    )
    if registration is not None:
        await db.commit()
        return EventRegistrationState(event_id=event_id, registered=True)

    if event.capacity is not None:
        registration_count = await db.scalar(
            select(func.count())
            .select_from(EventRegistration)
            .where(EventRegistration.event_id == event_id)
        )
        if registration_count >= event.capacity:
            raise HTTPException(status_code=409, detail="This event is full")

    db.add(EventRegistration(user_id=current_user.id, event_id=event_id))
    db.add(
        Interaction(
            user_id=current_user.id,
            event_id=event_id,
            interaction_type=InteractionType.REGISTER,
        )
    )
    await db.commit()
    invalidate_profile_cache(current_user.id)
    return EventRegistrationState(event_id=event_id, registered=True)


@router.delete(
    "/me/registrations/{event_id}",
    response_model=EventRegistrationState,
    status_code=status.HTTP_200_OK,
)
async def unregister_interest(
    event_id: int,
    db: DbSession,
    current_user: Annotated[User, Depends(get_current_user)],
) -> EventRegistrationState:
    await lock_event(event_id, db)
    registration = await db.scalar(
        select(EventRegistration).where(
            EventRegistration.user_id == current_user.id,
            EventRegistration.event_id == event_id,
        )
    )
    if registration is not None:
        await db.delete(registration)
    await db.commit()
    return EventRegistrationState(event_id=event_id, registered=False)
