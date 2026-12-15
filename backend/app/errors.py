class DomainError(Exception):
    status_code = 400
    code = "domain_error"

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


class NotFoundError(DomainError):
    status_code = 404
    code = "not_found"


class AuthError(DomainError):
    status_code = 401
    code = "unauthorized"


class ForbiddenError(DomainError):
    status_code = 403
    code = "forbidden"


class EventCodeTakenError(DomainError):
    status_code = 409
    code = "event_code_taken"


class SoldOutError(DomainError):
    status_code = 409
    code = "sold_out"


class NotEnoughSeatsError(DomainError):
    status_code = 422
    code = "not_enough_seats"


class PastEventError(DomainError):
    status_code = 422
    code = "past_event"


class InvalidGeofenceError(DomainError):
    status_code = 422
    code = "invalid_geofence"


class InvalidTicketCountError(DomainError):
    status_code = 422
    code = "invalid_ticket_count"


class AlreadyCancelledError(DomainError):
    status_code = 422
    code = "already_cancelled"


class AlreadyBookedError(DomainError):
    status_code = 409
    code = "already_waitlisted"


class NoHoldError(DomainError):
    status_code = 404
    code = "no_active_hold"
