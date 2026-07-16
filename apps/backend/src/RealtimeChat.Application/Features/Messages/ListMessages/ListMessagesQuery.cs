namespace RealtimeChat.Application.Features.Messages.ListMessages;

public sealed record ListMessagesQuery(Guid ConversationId, string? Cursor, int Limit = 50);
