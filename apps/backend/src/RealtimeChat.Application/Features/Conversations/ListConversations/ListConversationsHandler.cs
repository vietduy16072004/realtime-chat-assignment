using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Contracts.Conversations;

namespace RealtimeChat.Application.Features.Conversations.ListConversations;

public sealed class ListConversationsHandler(
    ICurrentUser currentUser,
    IConversationRepository conversations)
{
    public async Task<IReadOnlyList<ConversationSummaryResponse>> HandleAsync(CancellationToken cancellationToken)
    {
        var userId = ConversationSupport.GetCurrentUserId(currentUser);
        var models = await conversations.ListAsync(userId, cancellationToken);
        return models.Select(ConversationSupport.ToSummary).ToArray();
    }
}
