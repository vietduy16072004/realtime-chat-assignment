namespace RealtimeChat.Contracts.Realtime;

public static class RealtimeEventNames
{
    public const string MessageCreated = "message.created";
    public const string MessageUpdated = "message.updated";
    public const string MessageDeleted = "message.deleted";
    public const string MessageReceiptUpdated = "message.receipt-updated";
    public const string ConversationCreated = "conversation.created";
    public const string ConversationUpdated = "conversation.updated";
    public const string ConversationRemoved = "conversation.removed";
    public const string PresenceChanged = "presence.changed";
}
