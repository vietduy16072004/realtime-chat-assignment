namespace RealtimeChat.Contracts.Messages;

public sealed record SendTextMessageResponse(MessageResponse Message, bool WasCreated);
