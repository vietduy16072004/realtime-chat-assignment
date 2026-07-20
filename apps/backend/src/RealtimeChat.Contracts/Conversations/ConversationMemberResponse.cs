namespace RealtimeChat.Contracts.Conversations;

public sealed record ConversationMemberResponse(
    Guid UserId,
    string Username,
    string Email,
    string Role,
    DateTimeOffset JoinedAt)
{
    public bool IsAiAssistant { get; init; }
}
