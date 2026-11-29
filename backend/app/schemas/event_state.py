from pydantic import BaseModel


class SavedEventState(BaseModel):
    event_id: int
    saved: bool


class EventRegistrationState(BaseModel):
    event_id: int
    registered: bool
