namespace RealtimeChat.Application.Features.Conversations.CreateGroupConversation;

public sealed record CreateGroupConversationCommand(string Title, IReadOnlyCollection<Guid> MemberUserIds);
