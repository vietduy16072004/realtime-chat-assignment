namespace RealtimeChat.Contracts.Messages;

public sealed record MessageSenderResponse(Guid UserId, string Username, string Email)
{
    public bool IsAiAssistant { get; init; }
}
