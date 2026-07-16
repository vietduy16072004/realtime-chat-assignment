namespace RealtimeChat.Contracts.Messages;

public sealed class EditMessageRequest
{
    public string Text { get; init; } = string.Empty;
}
