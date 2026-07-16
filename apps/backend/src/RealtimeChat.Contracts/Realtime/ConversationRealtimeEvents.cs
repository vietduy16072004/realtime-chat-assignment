using RealtimeChat.Contracts.Conversations;

namespace RealtimeChat.Contracts.Realtime;

public sealed record ConversationCreatedRealtimeEvent(Guid ConversationId, ConversationDetailResponse Conversation);
public sealed record ConversationUpdatedRealtimeEvent(Guid ConversationId, ConversationDetailResponse Conversation);
public sealed record ConversationRemovedRealtimeEvent(Guid ConversationId);
public sealed record UserPresenceChangedRealtimeEvent(Guid UserId, bool IsOnline, DateTimeOffset OccurredAt);
