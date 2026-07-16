using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Tests.Conversations;

internal sealed class FakeConversationRepository : IConversationRepository
{
    public Dictionary<Guid, Conversation> Conversations { get; } = [];
    public List<ConversationMember> Memberships { get; } = [];
    public Queue<Conversation?> DirectLookupResults { get; } = [];
    public int AddCount { get; private set; }

    public Task<Conversation?> GetDirectByKeyAsync(string directKey, CancellationToken cancellationToken)
    {
        if (DirectLookupResults.Count > 0) return Task.FromResult(DirectLookupResults.Dequeue());
        return Task.FromResult(Conversations.Values.SingleOrDefault(x => x.DirectKey == directKey));
    }

    public Task<Conversation?> GetTrackedAsync(Guid conversationId, CancellationToken cancellationToken) =>
        Task.FromResult(Conversations.GetValueOrDefault(conversationId));

    public Task<ConversationMember?> GetMembershipTrackedAsync(
        Guid conversationId, Guid userId, CancellationToken cancellationToken) =>
        Task.FromResult(Memberships.SingleOrDefault(x => x.ConversationId == conversationId && x.UserId == userId));

    public Task<IReadOnlyList<ConversationMember>> GetActiveMembershipsTrackedAsync(
        Guid conversationId, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<ConversationMember>>(Memberships
            .Where(x => x.ConversationId == conversationId && x.IsActive)
            .ToArray());

    public Task<ConversationReadModel?> GetDetailAsync(
        Guid conversationId, Guid currentUserId, CancellationToken cancellationToken) =>
        Task.FromResult(BuildModel(conversationId, currentUserId));

    public Task<IReadOnlyList<ConversationReadModel>> ListAsync(
        Guid currentUserId, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<ConversationReadModel>>(Conversations.Keys
            .Select(id => BuildModel(id, currentUserId))
            .Where(x => x is not null)
            .Cast<ConversationReadModel>()
            .ToArray());

    public Task AddAsync(
        Conversation conversation,
        IReadOnlyCollection<ConversationMember> members,
        CancellationToken cancellationToken)
    {
        AddCount++;
        Conversations.TryAdd(conversation.Id, conversation);
        foreach (var member in members)
        {
            if (!Memberships.Any(x => x.ConversationId == member.ConversationId && x.UserId == member.UserId))
                Memberships.Add(member);
        }
        return Task.CompletedTask;
    }

    public void Seed(Conversation conversation, params ConversationMember[] memberships)
    {
        Conversations[conversation.Id] = conversation;
        Memberships.AddRange(memberships);
    }

    private ConversationReadModel? BuildModel(Guid conversationId, Guid currentUserId)
    {
        if (!Conversations.TryGetValue(conversationId, out var conversation)) return null;
        var current = Memberships.SingleOrDefault(
            x => x.ConversationId == conversationId && x.UserId == currentUserId && x.IsActive);
        if (current is null) return null;
        var members = Memberships
            .Where(x => x.ConversationId == conversationId && x.IsActive)
            .Select(x => new ConversationMemberReadModel(
                x.UserId, $"user-{x.UserId:N}", $"{x.UserId:N}@example.test", x.Role, x.JoinedAt))
            .ToArray();
        return new ConversationReadModel(
            conversation.Id,
            conversation.Type,
            conversation.Title,
            conversation.CreatedAt,
            conversation.LastMessageAt,
            current.Role,
            members,
            null,
            0);
    }
}
