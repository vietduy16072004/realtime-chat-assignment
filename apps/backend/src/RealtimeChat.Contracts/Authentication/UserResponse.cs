namespace RealtimeChat.Contracts.Authentication;

public sealed record UserResponse(
    Guid Id,
    string Email,
    string Username,
    string Status,
    DateTimeOffset CreatedAt);
