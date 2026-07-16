namespace RealtimeChat.Application.Features.Messages.SendTextMessage;

public sealed record SendTextMessageCommand(
    Guid ConversationId,
    Guid ClientMessageId,
    string Text,
    Guid? ReplyToMessageId);
