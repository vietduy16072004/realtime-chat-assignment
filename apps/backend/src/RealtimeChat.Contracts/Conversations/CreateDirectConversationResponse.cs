namespace RealtimeChat.Contracts.Conversations;

public sealed record CreateDirectConversationResponse(
    ConversationDetailResponse Conversation,
    bool WasCreated);
